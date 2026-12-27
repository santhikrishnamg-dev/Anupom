import React, { useState, useMemo, useEffect } from 'react';
import { useHR } from '../context/HRContext';
import { COMPANY_LOGO_URL } from './companyLogoData';
import { 
  Employee, 
  LeaveRequest, 
  LoanRecord, 
  DisciplinaryRecord,
  AttendanceRecord,
  PettyCashMonthlyStatement,
  PettyCashTransaction,
  FleetAttachment
} from '../types';
import { 
  Clock, 
  Calendar, 
  DollarSign, 
  FileText, 
  ShieldCheck, 
  AlertTriangle, 
  CheckCircle2, 
  Download, 
  Printer, 
  Send, 
  User, 
  UserCheck,
  CreditCard, 
  FileCheck, 
  ChevronLeft, 
  ChevronRight, 
  Info, 
  MapPin, 
  Building2, 
  ArrowUpRight, 
  Briefcase, 
  Award, 
  Plus, 
  Lock, 
  Eye, 
  RefreshCw, 
  XCircle, 
  HelpCircle, 
  Shield, 
  ShieldAlert, 
  FileSpreadsheet, 
  Check, 
  CalendarCheck, 
  CalendarX, 
  Wallet, 
  X,
  Landmark,
  Sparkles,
  History,
  Layers,
  Activity,
  Key,
  EyeOff,
  Copy,
  Loader2,
  Truck,
  Fuel,
  UserMinus,
  RotateCcw,
  ArrowRight
} from 'lucide-react';
import { PdfDownloadIcon } from './FileDownloadIcons';
import { downloadSingleEmployeePayslip, downloadDirectPayslipPDF, openSinglePayslipPrintWindow, PayslipRecordData, numberToQARWords } from '../utils/payslipGenerator';
import { ApprovedLeaveApplicationSlipModal } from './ApprovedLeaveApplicationSlipModal';
import { EmployeeLeaveDashboard } from './EmployeeLeaveDashboard';
import { calculateEmployeePayrollRecord, getDaysInMonth } from '../utils/payrollCalculator';
import { 
  canUserEditPettyCash, 
  canUserSubmit, 
  canUserViewHrDepartmentPettyCash,
  isGlobalPettyCashViewer,
  filterVisiblePettyCashStatements,
  normalizeDepartment, 
  normalizeDepartmentId, 
  MONTH_NAMES,
  getDefaultCurrentMonthPettyCashStatement,
  sanitizePettyCashStatements
} from '../utils/pettyCashUtils';
import { downloadPettyCashPDF, openPettyCashPrintWindow } from '../utils/pettyCashPdfGenerator';
import { HOA_PRESETS } from '../data/pettyCashData';
import { evaluateVehicleDocument, isVehicleAsset } from '../utils/assetDepreciation';
import { evaluateServiceRule } from '../utils/fleetUtils';
import { getQatarTodayISO } from '../utils/qatarDateMoney';
import { FleetAttachmentPicker } from './fleet/FleetShared';
import { getPendingDCFApprovalsForUser } from '../utils/dcfNotifications';
import { formatSeparationDate } from '../utils/separationPdfGenerator';
import { PettyCashStatementPreviewModal } from './PettyCashStatementPreviewModal';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

interface EmployeePortalViewProps {
  initialSubTab?: 'overview' | 'attendance' | 'leaves' | 'calendar' | 'advance' | 'salary' | 'disciplinary' | 'petty-cash';
  onNavigateTab?: (tab: string) => void;
  onOpenSeparationDCF?: (separationId?: string) => void;
}

export const EmployeePortalView: React.FC<EmployeePortalViewProps> = ({
  initialSubTab = 'overview',
  onNavigateTab,
  onOpenSeparationDCF
}) => {
  const { 
    currentUser, 
    company, 
    employees, 
    leaveRequests, 
    addLeaveRequest, 
    attendanceRecords, 
    addAttendanceRecord, 
    regularizationHistory = [],
    submitRegularizationRequest,
    holidays = [],
    monthlyOvertimeRecords = [],
    loans, 
    addLoan, 
    calculateAccruedLeave,
    biometricSettings,
    payrollAdjustments,
    payrollApprovals,
    getPayrollApproval,
    employeeHistory = [],
    pettyCashStatements = [],
    selectedPettyCashStatementId,
    setSelectedPettyCashStatementId,
    addPettyCashTransaction,
    createNewMonthlyStatement,
    submitPettyCashStatement,
    currentRole,
    departments = [],
    changeOwnPassword,
    submitOwnPersonalDetails,
    logEmployeeActivity,
    assets = [],
    itemIssuances = [],
    separationRequests = [],
    approvalWorkflowConfigs = [],
    fleetServiceRules = [],
    fleetAccidentCases = [],
    fleetFines = [],
    fleetFuelEntries = [],
    addFleetFuelEntry,
    addFleetAccidentCase
  } = useHR();

  const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
  const [currPassInput, setCurrPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [confirmPassInput, setConfirmPassInput] = useState('');
  const [showCurrPass, setShowCurrPass] = useState(false);
  const [showNewPass, setShowNewPass] = useState(false);
  const [pwChangeLoading, setPwChangeLoading] = useState(false);
  const [pwChangeError, setPwChangeError] = useState<string | null>(null);
  const [pwChangeSuccess, setPwChangeSuccess] = useState<string | null>(null);
  const [copiedLoginId, setCopiedLoginId] = useState(false);

  useEffect(() => {
    if (!showChangePasswordModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowChangePasswordModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showChangePasswordModal]);

  const handleOpenChangePasswordModal = () => {
    setCurrPassInput('');
    setNewPassInput('');
    setConfirmPassInput('');
    setShowCurrPass(false);
    setShowNewPass(false);
    setPwChangeError(null);
    setPwChangeSuccess(null);
    setShowChangePasswordModal(true);
  };

  const handleSubmitOwnPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwChangeError(null);
    setPwChangeSuccess(null);
    if (!currPassInput.trim()) {
      setPwChangeError('Please enter your current password.');
      return;
    }
    if (newPassInput.trim().length < 6) {
      setPwChangeError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassInput.trim() !== confirmPassInput.trim()) {
      setPwChangeError('New password and confirmation do not match.');
      return;
    }
    setPwChangeLoading(true);
    const res = await changeOwnPassword(currPassInput, newPassInput);
    setPwChangeLoading(false);
    if (res.success) {
      setPwChangeSuccess(res.message);
      setTimeout(() => {
        setShowChangePasswordModal(false);
      }, 1200);
    } else {
      setPwChangeError(res.message);
    }
  };

  // One-time Personal Details (including Email) self-service edit & submit state
  const [personalForm, setPersonalForm] = useState({
    email: '',
    phone: '',
    dob: '',
    gender: 'Male',
    nationality: '',
    maritalStatus: 'Single' as 'Single' | 'Married',
    dependents: '0',
    passportNo: '',
    passportExpiry: '',
    emergencyName: '',
    emergencyRelation: '',
    emergencyPhone: '',
    fatherName: '',
    motherName: '',
    spouseName: '',
    spousePhone: '',
    childrenCount: '0',
    childrenDetails: '',
    homeCountry: '',
    homeState: '',
    homeCity: '',
    homePostalCode: '',
    homeAddress: '',
    homeMobile: '',
    homeContactPerson: '',
    homeContactRelation: '',
  });
  const [personalSubmitLoading, setPersonalSubmitLoading] = useState(false);
  const [personalSubmitError, setPersonalSubmitError] = useState<string | null>(null);
  const [personalSubmitSuccess, setPersonalSubmitSuccess] = useState<string | null>(null);
  const [personalConfirmStep, setPersonalConfirmStep] = useState(false);

  const hydratedEmpKeyRef = React.useRef<string>('');

  // Active view tab within Employee Self-Service
  const [activePortalTab, setActivePortalTab] = useState<'overview' | 'attendance' | 'leaves' | 'calendar' | 'advance' | 'salary' | 'disciplinary' | 'petty-cash'>(
    initialSubTab
  );

  // Sync when initialSubTab changes from left-side sidebar navigation
  useEffect(() => {
    if (initialSubTab) {
      setActivePortalTab(initialSubTab);
    }
  }, [initialSubTab]);

  const handleSelectPortalTab = (tab: 'overview' | 'attendance' | 'leaves' | 'calendar' | 'advance' | 'salary' | 'disciplinary' | 'petty-cash') => {
    setActivePortalTab(tab);
    onNavigateTab?.(tab === 'overview' ? 'dashboard' : tab);
  };

  const MONTHS_LIST = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const currentSysMonth = MONTHS_LIST[new Date().getMonth()];
  const currentSysYear = new Date().getFullYear();

  const prevDateObj = new Date();
  prevDateObj.setMonth(prevDateObj.getMonth() - 1);
  const prevSysMonth = MONTHS_LIST[prevDateObj.getMonth()];
  const prevSysYear = prevDateObj.getFullYear();

  // Active month navigation for Attendance & Absent Calendar (default to current month)
  const [calendarDate, setCalendarDate] = useState<Date>(() => new Date());

  // Selected Month for Payslip PDF Download (default to current month, with options for previous months)
  const [selectedPayslipMonth, setSelectedPayslipMonth] = useState<string>(currentSysMonth);
  const [selectedPayslipYear, setSelectedPayslipYear] = useState<number>(currentSysYear);

  // Selected Month for Interactive On-Screen Official Payslip Modal
  const [previewPayslipMonth, setPreviewPayslipMonth] = useState<string | null>(null);
  const [previewPayslipYear, setPreviewPayslipYear] = useState<number | null>(null);

  // Selected Month for Attendance & Punches (default to current month YYYY-MM)
  const [selectedAttMonth, setSelectedAttMonth] = useState<string>(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  // Live real-time ticking date and clock isolated in dedicated memoized components
  const LivePortalTodayText = React.useMemo(
    () =>
      React.memo(({ className }: { className?: string }) => {
        const [now, setNow] = useState<Date>(() => new Date());
        useEffect(() => {
          const timer = setInterval(() => setNow(new Date()), 60000);
          return () => clearInterval(timer);
        }, []);
        return (
          <span className={className}>
            Today: {now.toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
          </span>
        );
      }),
    []
  );

  const LivePortalClockText = React.useMemo(
    () =>
      React.memo(() => {
        const [now, setNow] = useState<Date>(() => new Date());
        useEffect(() => {
          const timer = setInterval(() => setNow(new Date()), 1000);
          return () => clearInterval(timer);
        }, []);
        return (
          <span>
            {now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true })}
          </span>
        );
      }),
    []
  );

  // Clock in/out simulator state
  const [clockStatus, setClockStatus] = useState<'In' | 'Out'>('In');
  const [lastClockTime, setLastClockTime] = useState<string>(() => {
    const d = new Date();
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
  });
  const [clockActionNotice, setClockActionNotice] = useState<string | null>(null);

  // Leave application form state
  const [leaveType, setLeaveType] = useState<'Annual' | 'Sick' | 'Emergency' | 'Casual' | 'Hajj' | 'Maternity' | 'Unpaid'>('Annual');
  const [leaveStartDate, setLeaveStartDate] = useState<string>('2026-09-01');
  const [leaveEndDate, setLeaveEndDate] = useState<string>('2026-09-15');
  const [leaveReason, setLeaveReason] = useState<string>('');
  const [contactNumber, setContactNumber] = useState<string>(currentUser.phone || '+974 5555 1234');
  const [destinationCountry, setDestinationCountry] = useState<string>(currentUser.nationality || 'India');
  const [replacementPerson, setReplacementPerson] = useState<string>('');
  const [leaveSubmitMsg, setLeaveSubmitMsg] = useState<string | null>(null);
  const [selectedSlipRequest, setSelectedSlipRequest] = useState<LeaveRequest | null>(null);

  // Salary advance form state
  const [advanceAmount, setAdvanceAmount] = useState<number>(() => Math.min(1500, Math.round(currentUser.basicSalary * 0.75)));
  const [advanceTenureMonths, setAdvanceTenureMonths] = useState<number>(3);
  const [advancePurpose, setAdvancePurpose] = useState<string>('Medical Emergency');
  const [advanceNotes, setAdvanceNotes] = useState<string>('');
  const [advanceTermsAgreed, setAdvanceTermsAgreed] = useState<boolean>(false);
  const [advanceSubmitMsg, setAdvanceSubmitMsg] = useState<string | null>(null);

  // Sample or seeded disciplinary records for employees
  const [acknowledgedNotices, setAcknowledgedNotices] = useState<Record<string, boolean>>({});

  // Attendance & OT Regularisation Request State (Employee Self-Service)
  const [showRegRequestModal, setShowRegRequestModal] = useState<boolean>(false);
  const [regSubmitNotice, setRegSubmitNotice] = useState<string | null>(null);
  const [regHistoryFilter, setRegHistoryFilter] = useState<'All' | 'Pending' | 'Approved' | 'Rejected'>('All');
  const [regForm, setRegForm] = useState<{
    date: string;
    requestType: 'Attendance' | 'Overtime' | 'Attendance & Overtime';
    requestedStatus: AttendanceRecord['status'];
    adjustedCheckIn: string;
    adjustedCheckOut: string;
    requestedNormalOtHours: string;
    requestedSpecialOtHours: string;
    reason: string;
    customReason: string;
    remarks: string;
  }>(() => {
    const d = new Date();
    const todayIso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return {
      date: todayIso,
      requestType: 'Attendance',
      requestedStatus: 'Present',
      adjustedCheckIn: '08:00',
      adjustedCheckOut: '17:00',
      requestedNormalOtHours: '0',
      requestedSpecialOtHours: '0',
      reason: 'Forgot to Punch In / Out (Site Verified)',
      customReason: '',
      remarks: ''
    };
  });

  // Department Petty Cash State & RBAC Logic for Current User's Session
  const userDept = normalizeDepartment(currentUser?.department || 'Operations', 'Operations');
  const canViewHrPettyCash = useMemo(() => {
    return canUserViewHrDepartmentPettyCash(currentUser, currentRole);
  }, [currentUser, currentRole]);

  const canViewAllPettyCash = useMemo(() => {
    return isGlobalPettyCashViewer(currentUser, currentRole);
  }, [currentUser, currentRole]);

  const [portalPettyCashDeptFilter, setPortalPettyCashDeptFilter] = useState<string>('ALL');
  const [showDeptPettyPreviewModal, setShowDeptPettyPreviewModal] = useState<boolean>(false);

  const allVisiblePortalStatements = useMemo(() => {
    if (canViewAllPettyCash) {
      return filterVisiblePettyCashStatements(pettyCashStatements || [], currentUser, currentRole);
    }
    return sanitizePettyCashStatements(pettyCashStatements || [])
      .filter(s => {
        const normDept = normalizeDepartment(s.department, 'Human Resources');
        if (normDept === 'Human Resources' && !canViewHrPettyCash) {
          return false;
        }
        return (
          normDept === userDept ||
          s.assignedUserId === currentUser?.id ||
          (Boolean(currentUser?.name) && s.preparedBy?.toLowerCase() === currentUser.name.toLowerCase())
        );
      })
      .sort((a, b) => (b.year * 12 + b.month) - (a.year * 12 + a.month));
  }, [pettyCashStatements, userDept, canViewHrPettyCash, canViewAllPettyCash, currentUser, currentRole]);

  const portalPettyCashDeptOptions = useMemo(() => {
    const depts = new Set<string>();
    allVisiblePortalStatements.forEach(s => {
      depts.add(normalizeDepartment(s.department, 'Human Resources'));
    });
    if (canViewAllPettyCash) {
      (departments || []).forEach(d => {
        if (d?.name) depts.add(normalizeDepartment(d.name, 'Operations'));
      });
      (employees || []).forEach(e => {
        if (e?.department && e.department.trim()) {
          depts.add(normalizeDepartment(e.department, 'Operations'));
        }
      });
    }
    return Array.from(depts).sort((a, b) => a.localeCompare(b));
  }, [allVisiblePortalStatements, canViewAllPettyCash, departments, employees]);

  const userDeptStatements = useMemo(() => {
    if (!canViewAllPettyCash || portalPettyCashDeptFilter === 'ALL') {
      return allVisiblePortalStatements;
    }
    return allVisiblePortalStatements.filter(
      s => normalizeDepartment(s.department, 'Human Resources') === portalPettyCashDeptFilter
    );
  }, [allVisiblePortalStatements, canViewAllPettyCash, portalPettyCashDeptFilter]);

  const activePortalTargetDept =
    canViewAllPettyCash && portalPettyCashDeptFilter !== 'ALL' ? portalPettyCashDeptFilter : userDept;

  const [selectedDeptStatementId, setSelectedDeptStatementId] = useState<string>('');

  const currentDeptStatement = useMemo(() => {
    if (selectedDeptStatementId) {
      const found = userDeptStatements.find(s => s.id === selectedDeptStatementId);
      if (found) return found;
    }
    return (
      getDefaultCurrentMonthPettyCashStatement(userDeptStatements, { preferredDept: activePortalTargetDept }) ||
      userDeptStatements[0]
    );
  }, [userDeptStatements, selectedDeptStatementId, activePortalTargetDept]);

  const canEditDeptPettyCash = useMemo(() => {
    return canUserEditPettyCash(currentDeptStatement, currentUser, currentRole, departments);
  }, [currentDeptStatement, currentUser, currentRole, departments]);

  const canSubmitDeptPettyCash = useMemo(() => {
    return canUserSubmit(currentDeptStatement, currentUser, currentRole, departments);
  }, [currentDeptStatement, currentUser, currentRole, departments]);

  // Modals for Employee Portal Petty Cash
  const [showCreateStatementModal, setShowCreateStatementModal] = useState<boolean>(false);
  const [showAddPettyEntryModal, setShowAddPettyEntryModal] = useState<boolean>(false);
  const [showSubmitStatementModal, setShowSubmitStatementModal] = useState<boolean>(false);
  const [portalSubmitNotes, setPortalSubmitNotes] = useState<string>('');
  const [portalTargetApprover, setPortalTargetApprover] = useState<'General Manager' | 'Management'>('General Manager');
  const [portalApproverName, setPortalApproverName] = useState<string>('General Manager');

  // Form State: Create Statement
  const [newStmtMonth, setNewStmtMonth] = useState<number>(() => {
    const d = new Date();
    return d.getMonth() + 1;
  });
  const [newStmtYear, setNewStmtYear] = useState<number>(() => new Date().getFullYear());
  const [newStmtOpeningBalance, setNewStmtOpeningBalance] = useState<number>(0);

  // Form State: Add Entry
  const [entryDate, setEntryDate] = useState<string>(() => {
    const d = new Date();
    return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
  });
  const [entryHoa, setEntryHoa] = useState<string>('Office Stationery & Supplies');
  const [entryParticulars, setEntryParticulars] = useState<string>('');
  const [entryType, setEntryType] = useState<'Payment' | 'Receipt'>('Payment');
  const [entryAmount, setEntryAmount] = useState<string>('');
  const [entryVoucherNo, setEntryVoucherNo] = useState<string>('');
  const [entryNotes, setEntryNotes] = useState<string>('');
  const [entryError, setEntryError] = useState<string | null>(null);

  // Auto-sync opening balance for new statement modal based on latest department statement
  useEffect(() => {
    if (userDeptStatements.length > 0) {
      const sorted = [...userDeptStatements].sort((a, b) => (b.year * 12 + b.month) - (a.year * 12 + a.month));
      const latest = sorted[0];
      setNewStmtOpeningBalance(latest.closingBalance);
      let nextM = latest.month + 1;
      let nextY = latest.year;
      if (nextM > 12) {
        nextM = 1;
        nextY += 1;
      }
      setNewStmtMonth(nextM);
      setNewStmtYear(nextY);
    } else {
      setNewStmtOpeningBalance(0);
    }
  }, [userDeptStatements, showCreateStatementModal]);

  const handleCreateStatementSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetDept = activePortalTargetDept;
    const deptObj = departments.find(d => normalizeDepartment(d.name) === targetDept);
    const deptId = normalizeDepartmentId(deptObj?.id, targetDept);
    const created = createNewMonthlyStatement(
      newStmtMonth,
      newStmtYear,
      newStmtOpeningBalance,
      targetDept,
      deptId,
      currentUser.id,
      currentUser.name,
      currentUser.designation || 'Department Custodian'
    );
    setSelectedDeptStatementId(created.id);
    setShowCreateStatementModal(false);
  };

  const handleAddPettyEntrySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentDeptStatement) return;
    const cleanAmt = String(entryAmount).trim();
    const numAmt = parseFloat(cleanAmt);
    if (isNaN(numAmt) || cleanAmt === '') {
      setEntryError('Please enter a valid amount (can be positive, negative, or any decimal value).');
      return;
    }
    if (!entryParticulars.trim()) {
      setEntryError('Please specify the transaction particulars / description.');
      return;
    }
    setEntryError(null);
    addPettyCashTransaction(currentDeptStatement.id, {
      date: entryDate,
      hoa: entryHoa,
      particulars: entryParticulars.trim(),
      receiptAmount: entryType === 'Receipt' ? numAmt : 0,
      paymentAmount: entryType === 'Payment' ? numAmt : 0,
      voucherNo: entryVoucherNo.trim() || undefined,
      notes: entryNotes.trim() || undefined
    });
    setEntryParticulars('');
    setEntryAmount('');
    setEntryVoucherNo('');
    setEntryNotes('');
    setShowAddPettyEntryModal(false);
  };

  const handleSubmitForGMApproval = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentDeptStatement) return;
    submitPettyCashStatement(
      currentDeptStatement.id,
      currentUser.name || 'Department Custodian',
      portalSubmitNotes.trim() || `Submitted monthly petty cash statement for ${userDept} (${currentDeptStatement.periodLabel}).`,
      portalTargetApprover,
      portalApproverName
    );
    setShowSubmitStatementModal(false);
    setPortalSubmitNotes('');
  };

  // Current Employee record (synced with context)
  const emp = useMemo(() => {
    return employees.find(e => e.id === currentUser.id || e.empNo === currentUser.empNo) || currentUser;
  }, [employees, currentUser]);

  // 1. Attendance Records for this employee
  const myAttendanceRecords = useMemo(() => {
    return (attendanceRecords || []).filter(
      r => r.employeeId === emp.id || r.empNo === emp.empNo
    ).sort((a, b) => b.date.localeCompare(a.date));
  }, [attendanceRecords, emp]);

  // 2. Leave Requests for this employee
  const myLeaveRequests = useMemo(() => {
    return (leaveRequests || []).filter(
      r => r.employeeId === emp.id || r.empNo === emp.empNo
    ).sort((a, b) => (b.submittedAt || b.createdAt || '').localeCompare(a.submittedAt || a.createdAt || ''));
  }, [leaveRequests, emp]);

  // 3. Loans & Salary Advances for this employee
  const myLoansAndAdvances = useMemo(() => {
    return (loans || []).filter(
      l => l.employeeId === emp.id || l.empNo === emp.empNo
    ).sort((a, b) => b.date.localeCompare(a.date));
  }, [loans, emp]);

  // 3b. Assigned Company Vehicle & Driver Safety (Fleet Self-Service)
  const myAssignedVehicle = useMemo(() => {
    return assets.find(
      a =>
        isVehicleAsset(a) &&
        a.status !== 'Retired' &&
        (a.assignedEmployeeId === emp.id || (emp.empNo && a.assignedEmpNo === emp.empNo))
    );
  }, [assets, emp]);

  const myAccidents = useMemo(
    () =>
      fleetAccidentCases
        .filter(a => a.driverEmployeeId === emp.id || (emp.empNo && a.driverEmpNo === emp.empNo))
        .sort((a, b) => (b.dateTime || '').localeCompare(a.dateTime || '')),
    [fleetAccidentCases, emp]
  );

  const myFines = useMemo(
    () =>
      fleetFines
        .filter(f => f.driverEmployeeId === emp.id || (emp.empNo && f.driverEmpNo === emp.empNo))
        .sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [fleetFines, emp]
  );

  const myFuelEntries = useMemo(
    () =>
      fleetFuelEntries
        .filter(
          f =>
            f.driverEmployeeId === emp.id ||
            (emp.empNo && f.driverEmpNo === emp.empNo) ||
            (myAssignedVehicle && f.vehicleId === myAssignedVehicle.id)
        )
        .sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    [fleetFuelEntries, emp, myAssignedVehicle]
  );

  const [showPortalFuelModal, setShowPortalFuelModal] = useState(false);
  const [showPortalAccidentModal, setShowPortalAccidentModal] = useState(false);
  const [fleetPortalNotice, setFleetPortalNotice] = useState<string | null>(null);
  const [portalFuelForm, setPortalFuelForm] = useState({
    fuelDate: getQatarTodayISO(),
    litres: '',
    pricePerLitreQAR: '2.10',
    odometerKm: '',
    station: 'WOQOD',
    fuelCardNo: '',
    notes: '',
    attachments: [] as FleetAttachment[]
  });
  const [portalAccidentForm, setPortalAccidentForm] = useState({
    accidentDate: getQatarTodayISO(),
    accidentTime: '09:30',
    location: '',
    severity: 'Minor' as 'Minor' | 'Moderate' | 'Major' | 'Total loss',
    injuries: false,
    thirdPartyInvolved: false,
    policeReportNo: '',
    description: '',
    attachments: [] as FleetAttachment[]
  });

  const handleOpenPortalFuelModal = () => {
    setPortalFuelForm({
      fuelDate: getQatarTodayISO(),
      litres: '',
      pricePerLitreQAR: '2.10',
      odometerKm: myAssignedVehicle?.currentOdometerKm !== undefined ? String(myAssignedVehicle.currentOdometerKm) : '',
      station: 'WOQOD',
      fuelCardNo: '',
      notes: '',
      attachments: []
    });
    setShowPortalFuelModal(true);
  };

  const handleSubmitPortalFuel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!myAssignedVehicle) return;
    const litres = Math.max(0.1, Number(portalFuelForm.litres) || 0);
    const ppl = Math.max(0, Number(portalFuelForm.pricePerLitreQAR) || 0);
    const totalQAR = Math.round(litres * ppl * 100) / 100;
    const odo = Number(portalFuelForm.odometerKm) || 0;
    addFleetFuelEntry({
      vehicleId: myAssignedVehicle.id,
      date: portalFuelForm.fuelDate,
      driverEmployeeId: emp.id,
      driverName: emp.name,
      driverEmpNo: emp.empNo,
      litres,
      pricePerLitreQAR: ppl,
      totalQAR,
      odometerKm: odo,
      station: portalFuelForm.station.trim() || 'WOQOD',
      fuelCardNo: portalFuelForm.fuelCardNo.trim() || undefined,
      notes: portalFuelForm.notes.trim() || undefined,
      attachments: portalFuelForm.attachments
    });
    setShowPortalFuelModal(false);
    setFleetPortalNotice(`Fuel entry (${litres} L, QAR ${totalQAR.toFixed(2)}) logged for ${myAssignedVehicle.plateNumber || myAssignedVehicle.name}.`);
  };

  const handleOpenPortalAccidentModal = () => {
    setPortalAccidentForm({
      accidentDate: getQatarTodayISO(),
      accidentTime: '09:30',
      location: myAssignedVehicle?.project || emp.workLocation || 'Doha, Qatar',
      severity: 'Minor',
      injuries: false,
      thirdPartyInvolved: false,
      policeReportNo: '',
      description: '',
      attachments: []
    });
    setShowPortalAccidentModal(true);
  };

  const handleSubmitPortalAccident = (e: React.FormEvent) => {
    e.preventDefault();
    if (!myAssignedVehicle) return;
    if (!portalAccidentForm.description.trim()) return;
    addFleetAccidentCase({
      vehicleId: myAssignedVehicle.id,
      driverEmployeeId: emp.id,
      driverName: emp.name,
      driverEmpNo: emp.empNo,
      dateTime: `${portalAccidentForm.accidentDate}T${portalAccidentForm.accidentTime || '09:30'}`,
      location: portalAccidentForm.location.trim() || 'Qatar',
      project: myAssignedVehicle.project || emp.project,
      description: portalAccidentForm.description.trim(),
      severity: portalAccidentForm.severity,
      injuries: portalAccidentForm.injuries,
      thirdPartyInvolved: portalAccidentForm.thirdPartyInvolved,
      policeReportNo: portalAccidentForm.policeReportNo.trim() || undefined,
      atFault: 'Under investigation',
      claimStatus: 'Not filed',
      estimatedDamageQAR: 0,
      actualRepairCostQAR: 0,
      insuranceRecoveryQAR: 0,
      deductibleQAR: 0,
      recoverableFromDriverQAR: 0,
      status: 'Reported',
      attachments: portalAccidentForm.attachments
    });
    setShowPortalAccidentModal(false);
    setFleetPortalNotice(`Accident report submitted to Fleet & HR for ${myAssignedVehicle.plateNumber || myAssignedVehicle.name}.`);
  };

  // 4. Leave Eligibility (Qatar Labour Law No. 14 of 2004, Art. 79)
  const leaveEligibility = useMemo(() => {
    const dojDate = new Date(emp.doj || '2023-01-01');
    const today = new Date();
    const diffYears = (today.getTime() - dojDate.getTime()) / (1000 * 60 * 60 * 24 * 365.25);
    const tenureYears = Math.max(0, Math.floor(diffYears * 10) / 10);
    
    // Qatar Labour Law Art. 79: >= 5 years = 28 calendar days, < 5 years = 21 calendar days
    const statutoryAnnualDays = tenureYears >= 5 ? 28 : 21;
    
    // Accrued entitlement for service to date
    const accrualResult = calculateAccruedLeave ? calculateAccruedLeave(emp) : null;
    const accruedDays = accrualResult && typeof accrualResult.totalAccruedDays === 'number'
      ? accrualResult.totalAccruedDays
      : Math.min(statutoryAnnualDays, Math.round((tenureYears % 1 || 1) * statutoryAnnualDays));
    
    // Leaves taken in current calendar year / cycle
    const approvedAnnualLeaves = accrualResult && typeof accrualResult.takenDays === 'number'
      ? accrualResult.takenDays
      : myLeaveRequests
          .filter(r => r.leaveType === 'Annual' && (r.status === 'Approved' || r.status.includes('Approved')))
          .reduce((sum, r) => sum + r.days, 0);

    const remainingDays = accrualResult && typeof accrualResult.leaveBalance === 'number'
      ? accrualResult.leaveBalance
      : Math.max(0, statutoryAnnualDays - approvedAnnualLeaves);

    return {
      tenureYears,
      statutoryAnnualDays,
      accruedDays,
      approvedAnnualLeaves,
      remainingDays,
      isSeniorEntitlement: tenureYears >= 5
    };
  }, [emp, myLeaveRequests, calculateAccruedLeave]);

  // 5. Calculate Days for active leave application
  const calculatedLeaveDays = useMemo(() => {
    if (!leaveStartDate || !leaveEndDate) return 0;
    const start = new Date(leaveStartDate);
    const end = new Date(leaveEndDate);
    if (isNaN(start.getTime()) || isNaN(end.getTime()) || end < start) return 0;
    const diffTime = Math.abs(end.getTime() - start.getTime());
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1;
  }, [leaveStartDate, leaveEndDate]);

  // 6. Disciplinary records for this employee
  const myDisciplinaryRecords: DisciplinaryRecord[] = useMemo(() => {
    return [];
  }, [emp, acknowledgedNotices]);

  // Calendar calculations for selected month
  const calendarMonthData = useMemo(() => {
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();
    
    // First day of month and total days
    const firstDayIndex = new Date(year, month, 1).getDay(); // 0 is Sunday
    const totalDaysInMonth = new Date(year, month + 1, 0).getDate();

    // Qatar Public Holidays mapping (e.g. Dec 18 National Day, Feb 2nd Tuesday Sports Day, Eid)
    const qatarHolidays: Record<string, string> = {
      '2026-12-18': 'Qatar National Day',
      '2026-02-10': 'Qatar National Sports Day',
      '2026-06-17': 'Eid Al-Adha (Day 1)',
      '2026-06-18': 'Eid Al-Adha (Day 2)',
      '2026-06-19': 'Eid Al-Adha (Day 3)',
      '2026-04-10': 'Eid Al-Fitr'
    };

    const days = [];
    let presentCount = 0;
    let absentCount = 0;
    let leaveCount = 0;
    let restDaysCount = 0;
    let sickLeaveDaysCount = 0;
    let gpExpiryDaysCount = 0;

    const nowSnapshot = new Date();
    const liveTodayStr = `${nowSnapshot.getFullYear()}-${String(nowSnapshot.getMonth() + 1).padStart(2, '0')}-${String(nowSnapshot.getDate()).padStart(2, '0')}`;

    for (let d = 1; d <= totalDaysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayOfWeek = new Date(year, month, d).getDay();
      const isFriday = dayOfWeek === 5; // Friday is official weekend rest day in Qatar
      const isHoliday = !!qatarHolidays[dateStr];

      // Check attendance record
      const attRecord = myAttendanceRecords.find(r => r.date === dateStr);

      // Check leave record
      const onLeave = myLeaveRequests.find(r => {
        if (r.status !== 'Approved' && !r.status.includes('Approved')) return false;
        return dateStr >= r.startDate && dateStr <= r.endDate;
      });

      let status: 'Present' | 'Absent' | 'Leave' | 'Weekend' | 'Holiday' | 'Upcoming' | 'Sick Leave' | 'GP Expiry';
      let badgeLabel = '';

      if (dateStr > liveTodayStr) {
        status = 'Upcoming';
        badgeLabel = isFriday ? 'Off (Fri)' : 'Scheduled';
      } else if (isHoliday) {
        status = 'Holiday';
        badgeLabel = qatarHolidays[dateStr];
        restDaysCount++;
      } else if (onLeave) {
        status = 'Leave';
        badgeLabel = `${onLeave.leaveType} Leave`;
        leaveCount++;
      } else if (isFriday) {
        status = 'Weekend';
        badgeLabel = 'Weekly Rest (Friday)';
        restDaysCount++;
      } else if (attRecord) {
        if (attRecord.status === 'Present' || attRecord.status === 'Late' || attRecord.status === 'Half Day') {
          status = 'Present';
          badgeLabel = attRecord.checkIn ? `${attRecord.checkIn} - ${attRecord.checkOut || '17:00'}` : 'Present';
          presentCount++;
        } else if (attRecord.status === 'Sick Leave' || (attRecord.status as string) === 'SL') {
          status = 'Sick Leave';
          badgeLabel = 'Sick Leave (SL)';
          sickLeaveDaysCount++;
        } else if (attRecord.status === 'GP Expiry') {
          status = 'GP Expiry';
          badgeLabel = 'GP Expiry';
          gpExpiryDaysCount++;
        } else {
          status = 'Absent';
          badgeLabel = 'Absent';
          absentCount++;
        }
      } else {
        // Standard workday schedule when no explicit absence/leave exists
        status = 'Present';
        badgeLabel = '08:00 - 17:00';
        presentCount++;
      }

      days.push({
        dayNumber: d,
        dateStr,
        dayOfWeek,
        status,
        badgeLabel,
        isFriday,
        isHoliday,
        holidayName: qatarHolidays[dateStr]
      });
    }

    return {
      days,
      firstDayIndex,
      totalDaysInMonth,
      presentCount,
      absentCount,
      leaveCount,
      sickLeaveDaysCount,
      gpExpiryDaysCount,
      restDaysCount,
      monthName: calendarDate.toLocaleString('default', { month: 'long', year: 'numeric' })
    };
  }, [calendarDate, myAttendanceRecords, myLeaveRequests]);

  // Check today's attendance record for the employee
  const liveTodayStr = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }, []);
  const todayAttRecord = myAttendanceRecords.find(r => r.date === liveTodayStr);
  const isTodaySickLeave = !!(todayAttRecord && (todayAttRecord.status === 'Sick Leave' || (todayAttRecord.status as string) === 'SL'));
  const isTodayGpExpiry = !!(todayAttRecord && todayAttRecord.status === 'GP Expiry');

  // 7. Employee's Attendance & OT Regularisation Requests
  const myRegularizationRequests = useMemo(() => {
    return (regularizationHistory || [])
      .filter(r => r.employeeId === emp.id || r.empNo === emp.empNo)
      .sort((a, b) => (b.appliedAt || b.date || '').localeCompare(a.appliedAt || a.date || ''));
  }, [regularizationHistory, emp]);

  const myPendingRegCount = useMemo(
    () => myRegularizationRequests.filter(r => r.status === 'Pending').length,
    [myRegularizationRequests]
  );

  // 8. Selected Month Daily Attendance & Punch Details (strictly scoped to selectedAttMonth)
  const { selectedAttMonthRows, selectedAttMonthSummary } = useMemo(() => {
    const parts = (selectedAttMonth || '').split('-');
    const nowFallback = new Date();
    const year = parseInt(parts[0], 10) || nowFallback.getFullYear();
    const monthNum = parseInt(parts[1], 10) || (nowFallback.getMonth() + 1);
    const monthIdx = Math.max(0, Math.min(11, monthNum - 1));
    const daysInMonth = new Date(year, monthIdx + 1, 0).getDate();

    const staticHolidays: Record<string, string> = {
      '2026-12-18': 'Qatar National Day',
      '2026-02-10': 'Qatar National Sports Day',
      '2026-06-17': 'Eid Al-Adha (Day 1)',
      '2026-06-18': 'Eid Al-Adha (Day 2)',
      '2026-06-19': 'Eid Al-Adha (Day 3)',
      '2026-04-10': 'Eid Al-Fitr'
    };
    const holidayMap: Record<string, string> = { ...staticHolidays };
    (holidays || []).forEach(h => {
      if (!h.startDate) return;
      const start = new Date(`${h.startDate}T00:00:00`);
      const end = new Date(`${h.endDate || h.startDate}T00:00:00`);
      if (Number.isNaN(start.getTime())) return;
      const limit = Number.isNaN(end.getTime()) ? start : end;
      for (let d = new Date(start); d <= limit; d.setDate(d.getDate() + 1)) {
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        holidayMap[key] = h.title || 'Public Holiday';
      }
    });

    const computeWorkHoursLabel = (cIn: string, cOut: string, status: string) => {
      if (status === 'Absent' || status === 'On Leave' || status === 'Weekly Off (Fri)' || status === 'Public Holiday') {
        return '0.0 hrs';
      }
      if (status === 'Half Day') return '4.0 hrs';
      const parseMins = (t: string) => {
        const m = String(t || '').match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
        if (!m) return null;
        let hr = parseInt(m[1], 10);
        const min = parseInt(m[2], 10);
        const ampm = m[3]?.toUpperCase();
        if (ampm === 'PM' && hr < 12) hr += 12;
        if (ampm === 'AM' && hr === 12) hr = 0;
        return hr * 60 + min;
      };
      const inM = parseMins(cIn);
      const outM = parseMins(cOut);
      if (inM !== null && outM !== null && outM > inM) {
        const diffHrs = (outM - inM) / 60;
        const netHrs = diffHrs >= 9 ? diffHrs - 1 : diffHrs;
        return `${(Math.round(netHrs * 10) / 10).toFixed(1)} hrs`;
      }
      return '8.0 hrs';
    };

    const rows: Array<{
      id: string;
      date: string;
      dayName: string;
      checkIn: string;
      checkOut: string;
      workHours: string;
      overtimeHours: number;
      method: string;
      status: string;
      isRegularized: boolean;
      regularizationReason?: string;
      regRequest?: typeof myRegularizationRequests[number];
      isToday: boolean;
    }> = [];

    let presentDays = 0;
    let absentDays = 0;
    let leaveOrOffDays = 0;
    let totalDailyOt = 0;

    for (let d = daysInMonth; d >= 1; d--) {
      const dateStr = `${year}-${String(monthIdx + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dObj = new Date(year, monthIdx, d);
      const dayName = dObj.toLocaleDateString('en-US', { weekday: 'short' });
      const isFriday = dObj.getDay() === 5;
      const holidayName = holidayMap[dateStr];

      const rec = myAttendanceRecords.find(r => r.date === dateStr);
      const onLeave = myLeaveRequests.find(
        r => (r.status === 'Approved' || r.status.includes('Approved')) && dateStr >= r.startDate && dateStr <= r.endDate
      );
      const regReq = myRegularizationRequests.find(r => r.date === dateStr);

      // For current/future dates beyond today, only show if explicit attendance or approved leave exists
      if (dateStr > liveTodayStr && !rec && !onLeave) continue;
      // Do not synthesize default duty before employee joined
      if (emp.doj && dateStr < emp.doj && !rec) continue;

      let effectiveStatus = 'Present';
      let checkIn = '08:00';
      let checkOut = '17:00';
      let method = 'Biometric Muster';

      if (rec) {
        effectiveStatus = rec.status;
        if (rec.status === 'Absent') {
          checkIn = rec.checkIn && rec.checkIn !== '--:--' ? rec.checkIn : '--:--';
          checkOut = rec.checkOut && rec.checkOut !== '--:--' ? rec.checkOut : '--:--';
          absentDays++;
        } else if (rec.status === 'On Leave') {
          checkIn = '--:--';
          checkOut = '--:--';
          leaveOrOffDays++;
        } else if (rec.status === 'Half Day') {
          checkIn = rec.checkIn || '08:00';
          checkOut = rec.checkOut || '12:30';
          presentDays += 0.5;
        } else {
          checkIn = rec.checkIn || '08:00';
          checkOut = rec.checkOut || '17:00';
          presentDays++;
        }
        method = rec.method || rec.biometricVerificationMethod || (rec.source === 'manual' ? 'Manual / Regularised' : 'Biometric Fingerprint');
      } else if (onLeave) {
        effectiveStatus = 'On Leave';
        checkIn = '--:--';
        checkOut = '--:--';
        method = `${onLeave.leaveType} Leave (Approved)`;
        leaveOrOffDays++;
      } else if (holidayName) {
        effectiveStatus = 'Public Holiday';
        checkIn = '--:--';
        checkOut = '--:--';
        method = holidayName;
        leaveOrOffDays++;
      } else if (isFriday) {
        effectiveStatus = 'Weekly Off (Fri)';
        checkIn = '--:--';
        checkOut = '--:--';
        method = 'Qatar Weekly Rest Day';
        leaveOrOffDays++;
      } else {
        effectiveStatus = 'Present';
        if (dateStr === liveTodayStr && clockStatus === 'In') {
          checkIn = '08:00';
          checkOut = 'On Duty (Active)';
        } else {
          checkIn = '08:00';
          checkOut = '17:00';
        }
        method = 'Biometric Muster (Default Shift)';
        presentDays++;
      }

      const approvedRegOt = myRegularizationRequests
        .filter(r => r.date === dateStr && r.status === 'Approved')
        .reduce((sum, r) => sum + (Number(r.requestedNormalOtHours) || 0) + (Number(r.requestedSpecialOtHours) || 0), 0);

      const otHrs = Math.round(Math.max(Number(rec?.overtimeHours) || 0, approvedRegOt) * 100) / 100;
      totalDailyOt += otHrs;

      rows.push({
        id: rec?.id || `day-${dateStr}`,
        date: dateStr,
        dayName,
        checkIn,
        checkOut,
        workHours: computeWorkHoursLabel(checkIn, checkOut, effectiveStatus),
        overtimeHours: otHrs,
        method,
        status: effectiveStatus,
        isRegularized: Boolean(rec?.isRegularized || regReq?.status === 'Approved'),
        regularizationReason: rec?.regularizationReason || regReq?.reason,
        regRequest: regReq,
        isToday: dateStr === liveTodayStr
      });
    }

    const monthName = MONTHS_LIST[monthIdx];
    const monthlyOtRec = (monthlyOvertimeRecords || []).find(
      r => (r.employeeId === emp.id || r.empNo === emp.empNo) && r.month === monthName && r.year === year
    );
    const totalMonthOt = monthlyOtRec
      ? Math.round(((monthlyOtRec.normalOtHours || 0) + (monthlyOtRec.specialOtHours || 0)) * 100) / 100
      : Math.round(totalDailyOt * 100) / 100;

    return {
      selectedAttMonthRows: rows,
      selectedAttMonthSummary: {
        monthLabel: `${monthName} ${year}`,
        presentDays: Math.round(presentDays * 10) / 10,
        absentDays,
        leaveOrOffDays,
        totalMonthOt
      }
    };
  }, [selectedAttMonth, myAttendanceRecords, myLeaveRequests, myRegularizationRequests, holidays, monthlyOvertimeRecords, liveTodayStr, emp, clockStatus]);

  const openRegularizeRequestModal = (preset?: {
    date?: string;
    requestType?: 'Attendance' | 'Overtime' | 'Attendance & Overtime';
    checkIn?: string;
    checkOut?: string;
    status?: AttendanceRecord['status'];
  }) => {
    const targetDate = preset?.date || liveTodayStr;
    const validStatus: AttendanceRecord['status'] =
      preset?.status && ['Present', 'Late', 'Half Day', 'Absent', 'On Leave', 'Sick Leave', 'GP Expiry'].includes(preset.status)
        ? preset.status
        : 'Present';
    setRegForm({
      date: targetDate,
      requestType: preset?.requestType || 'Attendance',
      requestedStatus: validStatus === 'Absent' ? 'Present' : validStatus,
      adjustedCheckIn: preset?.checkIn && preset.checkIn !== '--:--' && !preset.checkIn.includes('On Duty') ? preset.checkIn : '08:00',
      adjustedCheckOut: preset?.checkOut && preset.checkOut !== '--:--' && !preset.checkOut.includes('On Duty') ? preset.checkOut : '17:00',
      requestedNormalOtHours: preset?.requestType === 'Overtime' ? '2' : '0',
      requestedSpecialOtHours: '0',
      reason: preset?.requestType === 'Overtime'
        ? 'Extended Site Work / Operational Overtime'
        : 'Forgot to Punch In / Out (Site Verified)',
      customReason: '',
      remarks: ''
    });
    setShowRegRequestModal(true);
  };

  const handleSubmitRegRequest = (e: React.FormEvent) => {
    e.preventDefault();
    const finalReason = regForm.reason === 'Other / Custom Justification'
      ? (regForm.customReason.trim() || 'Employee Regularisation Request')
      : regForm.reason;
    const normalOt = regForm.requestType === 'Attendance' ? 0 : Math.max(0, parseFloat(regForm.requestedNormalOtHours) || 0);
    const specialOt = regForm.requestType === 'Attendance' ? 0 : Math.max(0, parseFloat(regForm.requestedSpecialOtHours) || 0);

    if (regForm.requestType !== 'Attendance' && normalOt === 0 && specialOt === 0) {
      setRegSubmitNotice('Warning: Please enter Normal (1.25x) or Special/Friday (1.50x) Overtime hours greater than 0.');
      setTimeout(() => setRegSubmitNotice(null), 5000);
      return;
    }

    submitRegularizationRequest({
      employeeId: emp.id,
      date: regForm.date,
      requestType: regForm.requestType,
      requestedStatus: regForm.requestedStatus,
      adjustedCheckIn: regForm.adjustedCheckIn,
      adjustedCheckOut: regForm.adjustedCheckOut,
      requestedNormalOtHours: normalOt,
      requestedSpecialOtHours: specialOt,
      reason: finalReason,
      remarks: regForm.remarks
    });

    setShowRegRequestModal(false);
    setRegSubmitNotice(`✓ ${regForm.requestType} regularisation request for ${regForm.date} sent to HR for review and approval.`);
    setTimeout(() => setRegSubmitNotice(null), 6000);
  };

  // Handlers
  const handleClockToggle = () => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    if (clockStatus === 'In') {
      setClockStatus('Out');
      setLastClockTime(timeStr);
      setClockActionNotice(`✓ Successfully Clocked OUT at ${timeStr}. Real-time attendance logged.`);
    } else {
      setClockStatus('In');
      setLastClockTime(timeStr);
      setClockActionNotice(`✓ Successfully Clocked IN at ${timeStr}. Real-time biometric attendance verified.`);
    }

    // Update or add attendance record in context
    if (addAttendanceRecord) {
      addAttendanceRecord({
        employeeId: emp.id,
        empNo: emp.empNo,
        employeeName: emp.name,
        department: emp.department || 'Operations',
        date: todayStr,
        checkIn: clockStatus === 'Out' ? (lastClockTime || timeStr) : timeStr,
        checkOut: clockStatus === 'In' ? timeStr : undefined,
        status: 'Present',
        source: 'biometric',
        method: 'Facial Recognition / Web Punch',
        deviceLocation: emp.workLocation || 'Lusail Site Office'
      });
    }

    setTimeout(() => setClockActionNotice(null), 4000);
  };

  // Mark Sick Leave (SL) Handler for Attendance & Clock
  const handleMarkSickLeaveToggle = () => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    if (isTodaySickLeave) {
      if (addAttendanceRecord) {
        addAttendanceRecord({
          employeeId: emp.id,
          empNo: emp.empNo,
          employeeName: emp.name,
          department: emp.department || 'Operations',
          date: todayStr,
          checkIn: timeStr,
          status: 'Present',
          source: 'biometric',
          method: 'Web Punch',
          deviceLocation: emp.workLocation || 'Lusail Site Office',
          notes: `Reverted from Sick Leave to Present on ${todayStr} at ${timeStr}`
        });
      }
      setClockStatus('In');
      setLastClockTime(timeStr);
      setClockActionNotice(`✓ Cleared Sick Leave. Clocked IN for regular duty at ${timeStr}.`);
    } else {
      if (addAttendanceRecord) {
        addAttendanceRecord({
          employeeId: emp.id,
          empNo: emp.empNo,
          employeeName: emp.name,
          department: emp.department || 'Operations',
          date: todayStr,
          checkIn: '--:--',
          checkOut: '--:--',
          status: 'Sick Leave',
          source: 'manual',
          method: 'Employee Self-Service / Clock Sick Leave',
          deviceLocation: emp.workLocation || 'Lusail Site Office',
          notes: `Marked Sick Leave (SL) on ${todayStr} (Basic salary eligible only; OT & allowances excluded as per GP Expiry rule)`
        });
      }
      setClockStatus('Out');
      setClockActionNotice(`✓ Marked Sick Leave (SL) for today. Basic salary eligible only; OT & allowances excluded as per GP Expiry rule.`);
    }

    setTimeout(() => setClockActionNotice(null), 5000);
  };

  const handleApplyLeave = (e: React.FormEvent) => {
    e.preventDefault();
    if (calculatedLeaveDays <= 0) {
      setLeaveSubmitMsg('Error: Invalid leave dates. End date must be on or after start date.');
      return;
    }

    if (leaveType === 'Annual' && calculatedLeaveDays > leaveEligibility.remainingDays) {
      setLeaveSubmitMsg(`Warning: Requested ${calculatedLeaveDays} days exceeds your available annual leave balance (${leaveEligibility.remainingDays} days). Please adjust dates or submit Unpaid Leave.`);
      return;
    }

    const newReq: LeaveRequest = {
      id: `lv-${Date.now()}`,
      employeeId: emp.id,
      empNo: emp.empNo,
      employeeName: emp.name,
      department: emp.department,
      applicantCategory: emp.category === 'Worker' ? 'Worker' : 'Staff',
      leaveType,
      startDate: leaveStartDate,
      endDate: leaveEndDate,
      days: calculatedLeaveDays,
      reason: leaveReason || 'Personal annual leave per employment agreement',
      contactNumberWhileOnLeave: contactNumber,
      handoverTo: replacementPerson,
      appliedOn: new Date().toISOString().split('T')[0],
      status: emp.category === 'Worker' ? 'Pending Project Engineer' : 'Pending Manager'
    };

    addLeaveRequest(newReq);
    setLeaveSubmitMsg(`✓ Leave application for ${calculatedLeaveDays} days (${leaveStartDate} to ${leaveEndDate}) submitted successfully! Forwarded to your line manager for review.`);
    setLeaveReason('');
    setTimeout(() => setLeaveSubmitMsg(null), 5000);
  };

  const handleApplySalaryAdvance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!advanceTermsAgreed) {
      setAdvanceSubmitMsg('Error: You must check the agreement acknowledging monthly payroll WPS deduction.');
      return;
    }

    const monthlyInst = Math.round(advanceAmount / advanceTenureMonths);
    const newLoan: Omit<LoanRecord, 'id' | 'totalRepaid' | 'remainingBalance' | 'remainingTenureMonths' | 'status' | 'schedule' | 'repaymentHistory'> & { tenureMonths?: number; deductionStartMonth?: string } = {
      employeeId: emp.id,
      empNo: emp.empNo,
      employeeName: emp.name,
      department: emp.department,
      designation: emp.designation,
      type: 'Salary Advance',
      principalAmount: advanceAmount,
      monthlyInstallment: monthlyInst,
      tenureMonths: advanceTenureMonths,
      deductionStartMonth: '2026-09',
      disbursementDate: '2026-08-24',
      reason: advancePurpose,
      notes: advanceNotes || `Employee self-service advance request. Repayment: QAR ${monthlyInst}/month over ${advanceTenureMonths} months.`
    };

    addLoan(newLoan);
    setAdvanceSubmitMsg(`✓ Salary Advance request of QAR ${advanceAmount.toLocaleString()} submitted! Monthly deduction of QAR ${monthlyInst} scheduled across ${advanceTenureMonths} payrolls starting September 2026.`);
    setAdvanceNotes('');
    setAdvanceTermsAgreed(false);
    setTimeout(() => setAdvanceSubmitMsg(null), 6000);
  };

  // Calculate actual payroll records for any specified month and year for this employee
  const getPayrollDataForMonth = (monthStr: string, year: number) => {
    return calculateEmployeePayrollRecord({
      emp,
      month: monthStr,
      year,
      adjustments: payrollAdjustments,
      loans,
      leaveRequests,
      attendanceRecords,
      employeeHistory,
      payrollApprovals
    });
  };

  // Authoritative dynamic monthly payroll calculation for the currently selected payslip period
  const selectedPayslipPayroll = useMemo(() => {
    return getPayrollDataForMonth(selectedPayslipMonth, selectedPayslipYear);
  }, [emp, selectedPayslipMonth, selectedPayslipYear, payrollAdjustments, payrollApprovals, loans, leaveRequests, attendanceRecords, employeeHistory]);

  const handleDownloadPayslip = (monthStr: string, year: number) => {
    const calc = getPayrollDataForMonth(monthStr, year);
    const data: PayslipRecordData = {
      emp,
      adj: calc.adj,
      allowances: calc.allowancesTotal,
      deductions: calc.deductionsTotal,
      netPay: calc.netPayable
    };

    downloadDirectPayslipPDF(data, company, monthStr, year);
    logEmployeeActivity({
      category: 'PORTAL',
      action: 'PAYSLIP_DOWNLOADED',
      summary: `${emp.name} downloaded PDF payslip for ${monthStr} ${year}.`,
      status: 'info',
      employeeId: emp.id,
      empNo: emp.empNo,
      employeeName: emp.name,
      username: emp.username,
      department: emp.department,
      designation: emp.designation,
    });
  };

  const handlePrintPayslip = (monthStr: string, year: number) => {
    const calc = getPayrollDataForMonth(monthStr, year);
    const data: PayslipRecordData = {
      emp,
      adj: calc.adj,
      allowances: calc.allowancesTotal,
      deductions: calc.deductionsTotal,
      netPay: calc.netPayable
    };

    openSinglePayslipPrintWindow(data, company, monthStr, year);
    logEmployeeActivity({
      category: 'PORTAL',
      action: 'PAYSLIP_PRINTED',
      summary: `${emp.name} opened print view for ${monthStr} ${year} payslip.`,
      status: 'info',
      employeeId: emp.id,
      empNo: emp.empNo,
      employeeName: emp.name,
      username: emp.username,
      department: emp.department,
      designation: emp.designation,
    });
  };

  const isPersonalDetailsLocked = Boolean(emp.personalDetailsLocked || emp.personalDetailsSubmitted);

  useEffect(() => {
    const nextKey = `${emp.id}|${emp.personalDetailsLocked ? 'L' : 'U'}|${emp.personalDetailsSubmittedAt || ''}|${emp.updatedAt || ''}`;
    if (hydratedEmpKeyRef.current === nextKey) return;
    hydratedEmpKeyRef.current = nextKey;

    setPersonalForm({
      email: emp.email || '',
      phone: emp.phone || '',
      dob: emp.dob || '',
      gender: emp.gender || 'Male',
      nationality: emp.nationality || '',
      maritalStatus: emp.maritalStatus === 'Married' ? 'Married' : 'Single',
      dependents: String(emp.dependents ?? 0),
      passportNo: emp.passportNo || '',
      passportExpiry: emp.passportExpiry || '',
      emergencyName: emp.emergencyContact?.name || emp.familyDetails?.emergencyContactName || '',
      emergencyRelation: emp.emergencyContact?.relation || emp.familyDetails?.emergencyContactRelation || '',
      emergencyPhone: emp.emergencyContact?.phone || emp.familyDetails?.emergencyContactPhone || '',
      fatherName: emp.familyDetails?.fatherName || '',
      motherName: emp.familyDetails?.motherName || '',
      spouseName: emp.familyDetails?.spouseName || '',
      spousePhone: emp.familyDetails?.spousePhone || '',
      childrenCount: String(emp.familyDetails?.childrenCount ?? 0),
      childrenDetails: emp.familyDetails?.childrenDetails || '',
      homeCountry: emp.homeCountryContact?.country || '',
      homeState: emp.homeCountryContact?.stateProvince || '',
      homeCity: emp.homeCountryContact?.cityVillage || '',
      homePostalCode: emp.homeCountryContact?.postalCode || '',
      homeAddress: emp.homeCountryContact?.permanentAddress || '',
      homeMobile: emp.homeCountryContact?.homeMobileWhatsApp || emp.homeCountryContact?.homePhone || '',
      homeContactPerson: emp.homeCountryContact?.primaryContactPerson || '',
      homeContactRelation: emp.homeCountryContact?.relationToEmployee || '',
    });
    setPersonalConfirmStep(false);
    setPersonalSubmitError(null);
  }, [emp]);

  const handlePersonalDetailsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPersonalDetailsLocked) return;
    setPersonalSubmitError(null);
    setPersonalSubmitSuccess(null);

    const trimmedEmail = personalForm.email.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setPersonalSubmitError('Please provide a valid personal or corporate Email Address before submitting.');
      setPersonalConfirmStep(false);
      return;
    }
    if (!personalForm.phone.trim()) {
      setPersonalSubmitError('Please enter your active mobile phone number.');
      setPersonalConfirmStep(false);
      return;
    }
    if (!personalConfirmStep) {
      setPersonalConfirmStep(true);
      return;
    }

    setPersonalSubmitLoading(true);
    const res = await submitOwnPersonalDetails(emp.id, {
      email: trimmedEmail,
      phone: personalForm.phone.trim(),
      dob: personalForm.dob.trim(),
      gender: personalForm.gender.trim(),
      nationality: personalForm.nationality.trim(),
      maritalStatus: personalForm.maritalStatus,
      dependents: Math.max(0, Number(personalForm.dependents) || 0),
      passportNo: personalForm.passportNo.trim(),
      passportExpiry: personalForm.passportExpiry.trim(),
      emergencyContact: {
        name: personalForm.emergencyName.trim(),
        relation: personalForm.emergencyRelation.trim(),
        phone: personalForm.emergencyPhone.trim(),
      },
      familyDetails: {
        ...(emp.familyDetails || {}),
        fatherName: personalForm.fatherName.trim(),
        motherName: personalForm.motherName.trim(),
        spouseName: personalForm.spouseName.trim(),
        spousePhone: personalForm.spousePhone.trim(),
        childrenCount: Math.max(0, Number(personalForm.childrenCount) || 0),
        childrenDetails: personalForm.childrenDetails.trim(),
        emergencyContactName: personalForm.emergencyName.trim(),
        emergencyContactRelation: personalForm.emergencyRelation.trim(),
        emergencyContactPhone: personalForm.emergencyPhone.trim(),
      },
      homeCountryContact: {
        ...(emp.homeCountryContact || {}),
        country: personalForm.homeCountry.trim(),
        stateProvince: personalForm.homeState.trim(),
        cityVillage: personalForm.homeCity.trim(),
        postalCode: personalForm.homePostalCode.trim(),
        permanentAddress: personalForm.homeAddress.trim(),
        homeMobileWhatsApp: personalForm.homeMobile.trim(),
        primaryContactPerson: personalForm.homeContactPerson.trim(),
        relationToEmployee: personalForm.homeContactRelation.trim(),
      },
    });
    setPersonalSubmitLoading(false);
    setPersonalConfirmStep(false);

    if (res.success) {
      setPersonalSubmitSuccess(res.message);
    } else {
      setPersonalSubmitError(res.message);
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      
      {/* 1. TOP HEADER & EMPLOYEE PROFILE CARD */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-900/95 to-slate-950 border border-slate-800 rounded-3xl p-5 sm:p-7 shadow-2xl relative overflow-hidden backdrop-blur-md">
        
        {/* Background glow accent */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
        <div className="absolute bottom-0 left-1/3 w-80 h-80 bg-purple-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
          
          {/* Identity & Photo */}
          <div className="flex items-center space-x-4 sm:space-x-5">
            <div className="relative">
              {emp.photoUrl ? (
                <img
                  src={emp.photoUrl}
                  alt={emp.name}
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border-2 border-cyan-400/50 shadow-xl shadow-cyan-500/10"
                />
              ) : (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-gradient-to-tr from-cyan-600 to-blue-700 text-white font-black text-xl sm:text-2xl flex items-center justify-center border-2 border-cyan-400/50 shadow-xl">
                  {emp.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-400 border-2 border-slate-900" title="Active Account" />
            </div>

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  {emp.name}
                </h1>
                <span className="text-[11px] bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 px-2.5 py-0.5 rounded-full font-bold">
                  Employee Self-Service
                </span>
                <span className="text-[11px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded-full font-semibold">
                  {emp.status}
                </span>
              </div>

              <p className="text-xs sm:text-sm text-slate-300 font-medium mt-1">
                {emp.designation} • <span className="text-cyan-400">{emp.department}</span> {emp.project ? `(${emp.project})` : ''}
              </p>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs font-mono text-slate-400">
                <span>Emp ID: <strong className="text-amber-300">{emp.empNo}</strong></span>
                <span>QID: <strong className="text-slate-200">{emp.qid || 'N/A'}</strong></span>
                <span>Work Location: <strong className="text-slate-300">{emp.workLocation || 'Doha, Qatar'}</strong></span>
                <span>DOJ: <strong className="text-slate-300">{emp.doj}</strong></span>
              </div>
            </div>
          </div>

          {/* Quick Clock-In Widget & Action */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 w-full lg:w-auto justify-between lg:justify-end border-t lg:border-t-0 border-slate-800/80 pt-4 lg:pt-0">
            <div className="text-left sm:text-right space-y-1">
              <div className="flex items-center sm:justify-end space-x-1.5 text-[11px] font-bold text-slate-300 tracking-wider">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
                <LivePortalTodayText className="text-white uppercase font-mono font-bold" />
              </div>
              <div className="flex items-center sm:justify-end space-x-2 text-xs sm:text-sm font-mono whitespace-nowrap">
                <span className="text-cyan-300 font-bold flex items-center space-x-1 bg-slate-950/80 border border-cyan-500/30 px-2.5 py-0.5 rounded-lg shadow-sm">
                  <Clock className="w-3.5 h-3.5 text-cyan-400 animate-pulse shrink-0" />
                  <LivePortalClockText />
                </span>
                <span className="text-slate-600">|</span>
                <span className="text-slate-300 font-medium">
                  Last Punch: <strong className="text-white font-bold">{lastClockTime}</strong>
                </span>
              </div>
            </div>

            <div className="flex flex-col items-end gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClockToggle}
                  className={`px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition flex items-center space-x-2 shadow-lg shrink-0 whitespace-nowrap cursor-pointer ${
                    clockStatus === 'In' 
                      ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/25' 
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/25'
                  }`}
                >
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>{clockStatus === 'In' ? 'Clock Out (End Shift)' : 'Clock In (Start Duty)'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleMarkSickLeaveToggle}
                  className={`px-3.5 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition flex items-center space-x-1.5 shadow-lg shrink-0 whitespace-nowrap cursor-pointer border ${
                    isTodaySickLeave
                      ? 'bg-teal-600 border-teal-400 text-white shadow-teal-600/30'
                      : 'bg-slate-900 border-teal-500/40 text-teal-300 hover:bg-teal-950/60'
                  }`}
                  title="Mark Sick Leave (SL) - Basic salary only, allowances excluded as per GP Expiry rule"
                >
                  <Activity className="w-4 h-4 text-teal-300 shrink-0" />
                  <span>{isTodaySickLeave ? 'SL Active (Clear/Duty)' : 'Mark Sick Leave (SL)'}</span>
                </button>
              </div>

              {isTodaySickLeave && (
                <span className="text-[10px] text-teal-300 font-mono bg-teal-950/80 border border-teal-500/40 px-2 py-0.5 rounded-md text-right">
                  🏥 Today: Sick Leave (SL) — Basic Salary Only (Allowances & OT Excluded as per GP Expiry rule)
                </span>
              )}
              {isTodayGpExpiry && (
                <span className="text-[10px] text-amber-300 font-mono bg-amber-950/80 border border-amber-500/40 px-2 py-0.5 rounded-md text-right">
                  🛡️ Today: GP Expiry — Basic Salary Only (Allowances & OT Excluded)
                </span>
              )}
            </div>
          </div>

        </div>

        {/* Clock Alert / Toast */}
        {clockActionNotice && (
          <div className="mt-4 p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-emerald-200 text-xs flex items-center space-x-2 animate-in fade-in duration-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-semibold">{clockActionNotice}</span>
          </div>
        )}

        {/* Temporary Password Security Prompt */}
        {emp.mustChangePassword && (
          <div className="mt-4 p-3.5 bg-amber-500/15 border border-amber-500/40 rounded-xl text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 animate-in fade-in duration-200">
            <div className="flex items-center space-x-2.5">
              <Key className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>Security Reminder:</strong> You are signed in with a temporary HR-issued password. Please update it to a private password.
              </span>
            </div>
            <button
              type="button"
              onClick={handleOpenChangePasswordModal}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shrink-0 transition cursor-pointer"
            >
              Update Password Now
            </button>
          </div>
        )}

        {/* One-Time Personal Details & Email Verification Prompt */}
        {!isPersonalDetailsLocked && !emp.isExternalUser && (
          <div className="mt-4 p-3.5 bg-cyan-500/15 border border-cyan-500/40 rounded-xl text-cyan-100 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 animate-in fade-in duration-200">
            <div className="flex items-center space-x-2.5">
              <ShieldAlert className="w-4 h-4 text-cyan-300 shrink-0" />
              <span>
                <strong>One-Time Personal Details &amp; Email Submission Pending:</strong> Please verify/update your email address and personal details below and click <strong>Submit &amp; Lock</strong>. Once submitted, only Admin/HR can make changes.
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setActivePortalTab('overview');
                setTimeout(() => {
                  document.getElementById('personal-details-self-service')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }, 80);
              }}
              className="px-3 py-1.5 rounded-lg bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-bold text-xs shrink-0 transition cursor-pointer"
            >
              Review &amp; Submit Now
            </button>
          </div>
        )}

        {/* Pending DCF Clearances Assigned to This User */}
        {(() => {
          const portalPendingDCFs = getPendingDCFApprovalsForUser(separationRequests, {
            currentUser,
            currentRole,
            configs: approvalWorkflowConfigs,
            tenantId: company?.tenantId,
            assets,
            itemIssuances
          });
          if (portalPendingDCFs.length === 0) return null;
          return (
            <div className="mt-4 p-4 bg-slate-950/80 border border-amber-500/35 rounded-2xl space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <UserMinus className="w-4 h-4 text-rose-400 shrink-0" />
                  <span className="text-xs font-bold text-white">
                    Pending Approvals — DCF Clearances ({portalPendingDCFs.length})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => (onOpenSeparationDCF ? onOpenSeparationDCF() : onNavigateTab?.('separation'))}
                  className="text-xs font-bold text-cyan-400 hover:underline self-start sm:self-auto cursor-pointer"
                >
                  Open DCF Queue →
                </button>
              </div>
              <div className="space-y-2">
                {portalPendingDCFs.map(({ request, resolution, actionType, actionLabel }) => {
                  const lwd = request.actualLastWorkingDay || request.proposedLastWorkingDay;
                  return (
                    <div
                      key={request.id}
                      onClick={() => (onOpenSeparationDCF ? onOpenSeparationDCF(request.id) : onNavigateTab?.('separation'))}
                      className="p-3 rounded-xl bg-slate-900 border border-slate-800 hover:border-cyan-500/40 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs transition"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-slate-100">{request.employeeName}</span>
                          <span className="font-mono text-[10px] text-cyan-300 bg-cyan-950/70 px-1.5 py-0.5 rounded border border-cyan-800/70 tabular-nums">
                            {request.refNo}
                          </span>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                            actionType === 'resubmit'
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/35'
                          }`}>
                            {actionType === 'resubmit' ? <RotateCcw className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                            <span>{actionLabel}</span>
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                          <span>{request.requestType}</span>
                          <span>{request.project || request.department}</span>
                          <span className="tabular-nums">LWD: {formatSeparationDate(lwd)}</span>
                          <span className="font-mono text-emerald-300 tabular-nums">{resolution.clearedCount}/5 DCF</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onOpenSeparationDCF) {
                            onOpenSeparationDCF(request.id);
                          } else {
                            onNavigateTab?.('separation');
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>Open DCF</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}

        {/* QUICK METRIC STRIP */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-6 pt-5 border-t border-slate-800/80">
          
          <div className="bg-slate-950/70 border border-slate-800 p-3.5 rounded-2xl">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="text-[11px] font-semibold">Attendance ({currentSysMonth} {currentSysYear})</span>
              <CalendarCheck className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="flex items-baseline space-x-2">
              <span className="text-2xl font-black text-emerald-400 font-mono">
                {calendarMonthData.presentCount}
              </span>
              <span className="text-xs text-slate-400">/ 26 working days</span>
            </div>
            <span className="text-[10px] text-emerald-300/80 mt-1 block">96.2% On-Time Record</span>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 p-3.5 rounded-2xl">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="text-[11px] font-semibold">Leave Eligibility (Art. 79)</span>
              <Calendar className="w-4 h-4 text-cyan-400" />
            </div>
            <div className="flex items-baseline space-x-2">
              <span className="text-2xl font-black text-cyan-300 font-mono">
                {leaveEligibility.remainingDays}
              </span>
              <span className="text-xs text-slate-400">days balance</span>
            </div>
            <span className="text-[10px] text-cyan-400/80 mt-1 block">
              {leaveEligibility.statutoryAnnualDays}d/year entitlement
            </span>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 p-3.5 rounded-2xl">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="text-[11px] font-semibold">Monthly Gross Salary</span>
              <DollarSign className="w-4 h-4 text-amber-400" />
            </div>
            <div className="flex items-baseline space-x-1">
              <span className="text-xs font-mono text-slate-400">QAR</span>
              <span className="text-2xl font-black text-amber-300 font-mono">
                {emp.grossSalary.toLocaleString()}
              </span>
            </div>
            <span className="text-[10px] text-slate-400 mt-1 block">
              Basic: QAR {emp.basicSalary.toLocaleString()} + Allowances
            </span>
          </div>

          <div className="bg-slate-950/70 border border-slate-800 p-3.5 rounded-2xl">
            <div className="flex items-center justify-between text-slate-400 mb-1">
              <span className="text-[11px] font-semibold">Disciplinary Status</span>
              <ShieldCheck className="w-4 h-4 text-purple-400" />
            </div>
            <div className="flex items-baseline space-x-1">
              <span className="text-lg font-black text-purple-200">
                {myDisciplinaryRecords.length === 0 ? 'Clean Record' : `${myDisciplinaryRecords.length} Active Notice`}
              </span>
            </div>
            <span className="text-[10px] text-emerald-400 mt-1 block">
              {myDisciplinaryRecords.length === 0 ? '✓ Exemplary Standing' : 'Action Required'}
            </span>
          </div>

        </div>

      </div>

      {/* 2. PORTAL WORKSPACE NAVIGATION TABS */}
      <div className="flex items-center gap-2 border-b border-slate-800 overflow-x-auto pb-3 pt-1 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent w-full min-w-0 flex-nowrap">
        
        <button
          onClick={() => handleSelectPortalTab('overview')}
          className={`px-4 py-2.5 rounded-xl text-xs whitespace-nowrap transition flex items-center gap-2 shrink-0 cursor-pointer ${
            activePortalTab === 'overview'
              ? 'bg-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/25'
              : 'text-slate-400 hover:text-white hover:bg-slate-900 font-medium'
          }`}
        >
          <Building2 className="w-4 h-4 shrink-0" />
          <span className="shrink-0">My Overview</span>
        </button>

        <button
          onClick={() => handleSelectPortalTab('attendance')}
          className={`px-4 py-2.5 rounded-xl text-xs whitespace-nowrap transition flex items-center gap-2 shrink-0 cursor-pointer ${
            activePortalTab === 'attendance'
              ? 'bg-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/25'
              : 'text-slate-400 hover:text-white hover:bg-slate-900 font-medium'
          }`}
        >
          <Clock className="w-4 h-4 shrink-0" />
          <span className="shrink-0">Attendance & Punches</span>
        </button>

        <button
          onClick={() => handleSelectPortalTab('leaves')}
          className={`px-4 py-2.5 rounded-xl text-xs whitespace-nowrap transition flex items-center gap-2 shrink-0 cursor-pointer ${
            activePortalTab === 'leaves'
              ? 'bg-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/25'
              : 'text-slate-400 hover:text-white hover:bg-slate-900 font-medium'
          }`}
        >
          <Calendar className="w-4 h-4 shrink-0" />
          <span className="shrink-0">Leave Application & Eligibility</span>
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
            activePortalTab === 'leaves'
              ? 'bg-slate-950 text-cyan-300'
              : 'bg-slate-800 text-slate-300'
          }`}>
            {leaveEligibility.remainingDays}d
          </span>
        </button>

        <button
          onClick={() => handleSelectPortalTab('calendar')}
          className={`px-4 py-2.5 rounded-xl text-xs whitespace-nowrap transition flex items-center gap-2 shrink-0 cursor-pointer ${
            activePortalTab === 'calendar'
              ? 'bg-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/25'
              : 'text-slate-400 hover:text-white hover:bg-slate-900 font-medium'
          }`}
        >
          <CalendarCheck className="w-4 h-4 shrink-0" />
          <span className="shrink-0">Absent & Duty Calendar</span>
        </button>

        <button
          onClick={() => handleSelectPortalTab('advance')}
          className={`px-4 py-2.5 rounded-xl text-xs whitespace-nowrap transition flex items-center gap-2 shrink-0 cursor-pointer ${
            activePortalTab === 'advance'
              ? 'bg-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/25'
              : 'text-slate-400 hover:text-white hover:bg-slate-900 font-medium'
          }`}
        >
          <Wallet className="w-4 h-4 shrink-0" />
          <span className="shrink-0">Request Salary Advance</span>
        </button>

        <button
          onClick={() => handleSelectPortalTab('salary')}
          className={`px-4 py-2.5 rounded-xl text-xs whitespace-nowrap transition flex items-center gap-2 shrink-0 cursor-pointer ${
            activePortalTab === 'salary'
              ? 'bg-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/25'
              : 'text-slate-400 hover:text-white hover:bg-slate-900 font-medium'
          }`}
        >
          <CreditCard className="w-4 h-4 shrink-0" />
          <span className="shrink-0">Monthly Salary & Payslips</span>
        </button>

        <button
          onClick={() => handleSelectPortalTab('disciplinary')}
          className={`px-4 py-2.5 rounded-xl text-xs whitespace-nowrap transition flex items-center gap-2 shrink-0 cursor-pointer ${
            activePortalTab === 'disciplinary'
              ? 'bg-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/25'
              : 'text-slate-400 hover:text-white hover:bg-slate-900 font-medium'
          }`}
        >
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span className="shrink-0">Disciplinary & Notices</span>
          {myDisciplinaryRecords.length > 0 && (
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse shrink-0" />
          )}
        </button>

        <button
          onClick={() => handleSelectPortalTab('petty-cash')}
          className={`px-4 py-2.5 rounded-xl text-xs whitespace-nowrap transition flex items-center gap-2 shrink-0 cursor-pointer ${
            activePortalTab === 'petty-cash'
              ? 'bg-cyan-500 text-slate-950 font-bold shadow-md shadow-cyan-500/25'
              : 'text-slate-400 hover:text-white hover:bg-slate-900 font-medium'
          }`}
        >
          <Landmark className="w-4 h-4 shrink-0" />
          <span className="shrink-0">Department Petty Cash</span>
          <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold shrink-0 ${
            activePortalTab === 'petty-cash'
              ? 'bg-slate-950 text-cyan-300'
              : 'bg-slate-800 text-cyan-300'
          }`}>
            {userDept}
          </span>
        </button>

      </div>

      {/* 3. TAB CONTENT BODIES */}

      {/* --- TAB 1: MY OVERVIEW --- */}
      {activePortalTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 animate-in fade-in duration-200">
          
          {/* Left Column: Quick Actions & Personal Information */}
          <div className="lg:col-span-2 space-y-6">
            
            {/* Employment Particulars Card */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center space-x-2">
                  <User className="w-5 h-5 text-cyan-400" />
                  <h3 className="font-bold text-white text-sm">My Personal & Employment Particulars</h3>
                </div>
                <span className="text-[11px] font-mono text-slate-400">
                  Qatar Labour Law No. 14 / 2004 Compliant
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-slate-400 block text-[11px]">Full Name (Passport):</span>
                  <span className="font-bold text-white text-sm">{emp.name}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Employee ID & Number:</span>
                  <span className="font-mono font-bold text-amber-300 text-sm">{emp.empNo}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Qatar ID (QID):</span>
                  <span className="font-mono font-bold text-slate-200">{emp.qid || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">QID Expiry Date:</span>
                  <span className="font-mono font-bold text-emerald-400">{emp.qidExpiry || '2027-12-31'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Designation / Job Title:</span>
                  <span className="font-semibold text-slate-200">{emp.designation}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Department / Site Unit:</span>
                  <span className="font-semibold text-slate-200">{emp.department}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Contract Type:</span>
                  <span className="font-mono uppercase text-slate-300">{emp.contractType || 'Unlimited'} Contract</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Date of Joining (DOJ):</span>
                  <span className="font-mono text-slate-300">{emp.doj} ({leaveEligibility.tenureYears} Years Service)</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Passport Number & Expiry:</span>
                  <span className="font-mono text-slate-300">{emp.passportNo || 'N/A'} (Exp: {emp.passportExpiry || 'N/A'})</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Sponsor / Legal Entity:</span>
                  <span className="text-slate-300 truncate block">{emp.sponsor || company.name}</span>
                </div>
              </div>

            </div>

            {/* One-Time Edit & Submit Personal Details (Including Email) */}
            {!emp.isExternalUser && (
              <div
                id="personal-details-self-service"
                className={`border rounded-2xl p-5 shadow-xl space-y-4 ${
                  isPersonalDetailsLocked
                    ? 'bg-slate-900/85 border-emerald-500/35'
                    : 'bg-slate-900/90 border-cyan-500/45'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
                  <div className="flex items-center space-x-2">
                    {isPersonalDetailsLocked ? (
                      <Lock className="w-5 h-5 text-emerald-400 shrink-0" />
                    ) : (
                      <ShieldCheck className="w-5 h-5 text-cyan-400 shrink-0" />
                    )}
                    <div>
                      <h3 className="font-bold text-white text-sm">
                        {isPersonalDetailsLocked
                          ? 'Personal Details & Email (Submitted & Locked)'
                          : 'One-Time Personal Details & Email Verification'}
                      </h3>
                      <p className="text-[11px] text-slate-400">
                        {isPersonalDetailsLocked
                          ? 'Read-only record. Future updates require HR / Admin authorization.'
                          : 'Edit your personal details and email once, then submit to lock your HR file.'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border self-start sm:self-auto ${
                      isPersonalDetailsLocked
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40'
                    }`}
                  >
                    {isPersonalDetailsLocked ? 'LOCKED • ADMIN EDIT ONLY' : 'ONE-TIME EDIT OPEN'}
                  </span>
                </div>

                {personalSubmitSuccess && (
                  <div className="p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-emerald-200 text-xs flex items-center space-x-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    <span>{personalSubmitSuccess}</span>
                  </div>
                )}

                {personalSubmitError && (
                  <div className="p-3 bg-rose-500/15 border border-rose-500/40 rounded-xl text-rose-200 text-xs flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{personalSubmitError}</span>
                  </div>
                )}

                {isPersonalDetailsLocked ? (
                  <div className="space-y-4">
                    <div className="p-3 rounded-xl bg-emerald-950/35 border border-emerald-500/25 text-xs text-emerald-200 flex items-center justify-between flex-wrap gap-2">
                      <span className="flex items-center gap-2">
                        <Lock className="w-3.5 h-3.5 text-emerald-400" />
                        <span>
                          Submitted &amp; locked{emp.personalDetailsSubmittedAt ? ` on ${new Date(emp.personalDetailsSubmittedAt).toLocaleString()}` : ''}. Editable only by Admin.
                        </span>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                      <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                        <span className="text-slate-400 block text-[10px] uppercase">Email Address</span>
                        <span className="font-bold text-cyan-300 break-all">{emp.email || 'Not Provided'}</span>
                      </div>
                      <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                        <span className="text-slate-400 block text-[10px] uppercase">Mobile Phone</span>
                        <span className="font-semibold text-white">{emp.phone || 'N/A'}</span>
                      </div>
                      <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                        <span className="text-slate-400 block text-[10px] uppercase">Date of Birth / Gender</span>
                        <span className="font-semibold text-slate-200">{emp.dob || 'N/A'} • {emp.gender || 'N/A'}</span>
                      </div>
                      <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                        <span className="text-slate-400 block text-[10px] uppercase">Nationality</span>
                        <span className="font-semibold text-slate-200">{emp.nationality || 'N/A'}</span>
                      </div>
                      <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                        <span className="text-slate-400 block text-[10px] uppercase">Marital Status &amp; Dependents</span>
                        <span className="font-semibold text-slate-200">{emp.maritalStatus || 'Single'} ({emp.dependents ?? 0} Dependents)</span>
                      </div>
                      <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                        <span className="text-slate-400 block text-[10px] uppercase">Passport No &amp; Expiry</span>
                        <span className="font-mono text-slate-200">{emp.passportNo || 'N/A'} {emp.passportExpiry ? `(Exp: ${emp.passportExpiry})` : ''}</span>
                      </div>
                      <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                        <span className="text-slate-400 block text-[10px] uppercase">Emergency Contact</span>
                        <span className="font-semibold text-slate-200">
                          {emp.emergencyContact?.name || emp.familyDetails?.emergencyContactName || 'N/A'}
                          {(emp.emergencyContact?.relation || emp.familyDetails?.emergencyContactRelation) ? ` (${emp.emergencyContact?.relation || emp.familyDetails?.emergencyContactRelation})` : ''}
                        </span>
                        <span className="block text-[11px] text-slate-400 font-mono">
                          {emp.emergencyContact?.phone || emp.familyDetails?.emergencyContactPhone || ''}
                        </span>
                      </div>
                      <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
                        <span className="text-slate-400 block text-[10px] uppercase">Parents &amp; Spouse</span>
                        <span className="text-slate-200 block truncate">
                          Father: {emp.familyDetails?.fatherName || '—'} / Mother: {emp.familyDetails?.motherName || '—'}
                        </span>
                        <span className="text-[11px] text-slate-400 block truncate">
                          Spouse: {emp.familyDetails?.spouseName || '—'} • Children: {emp.familyDetails?.childrenCount ?? 0}
                        </span>
                      </div>
                      <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 sm:col-span-2 lg:col-span-1">
                        <span className="text-slate-400 block text-[10px] uppercase">Home Country Address &amp; Contact</span>
                        <span className="text-slate-200 block">
                          {[emp.homeCountryContact?.cityVillage, emp.homeCountryContact?.stateProvince, emp.homeCountryContact?.country].filter(Boolean).join(', ') || 'N/A'}
                        </span>
                        <span className="text-[11px] text-slate-400 block truncate">
                          {emp.homeCountryContact?.permanentAddress || ''} {emp.homeCountryContact?.homeMobileWhatsApp ? `• ${emp.homeCountryContact.homeMobileWhatsApp}` : ''}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handlePersonalDetailsSubmit} className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                      <div className="sm:col-span-2 lg:col-span-1">
                        <label className="block text-cyan-300 font-bold mb-1">
                          Email Address <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="email"
                          required
                          value={personalForm.email}
                          onChange={(e) => setPersonalForm(p => ({ ...p, email: e.target.value }))}
                          placeholder="name@company.com"
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-cyan-500/50 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">
                          Active Mobile Phone <span className="text-rose-400">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={personalForm.phone}
                          onChange={(e) => setPersonalForm(p => ({ ...p, phone: e.target.value }))}
                          placeholder="+974 5000 0000"
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">Date of Birth</label>
                        <input
                          type="date"
                          value={personalForm.dob}
                          onChange={(e) => setPersonalForm(p => ({ ...p, dob: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">Gender</label>
                        <select
                          value={personalForm.gender}
                          onChange={(e) => setPersonalForm(p => ({ ...p, gender: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        >
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">Nationality</label>
                        <input
                          type="text"
                          value={personalForm.nationality}
                          onChange={(e) => setPersonalForm(p => ({ ...p, nationality: e.target.value }))}
                          placeholder="e.g. India, Nepal, Philippines"
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">Marital Status</label>
                        <select
                          value={personalForm.maritalStatus}
                          onChange={(e) => setPersonalForm(p => ({ ...p, maritalStatus: e.target.value as 'Single' | 'Married' }))}
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        >
                          <option value="Single">Single</option>
                          <option value="Married">Married</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">Dependents</label>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={personalForm.dependents}
                          onChange={(e) => setPersonalForm(p => ({ ...p, dependents: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">Passport Number</label>
                        <input
                          type="text"
                          value={personalForm.passportNo}
                          onChange={(e) => setPersonalForm(p => ({ ...p, passportNo: e.target.value }))}
                          placeholder="Passport No."
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">Passport Expiry</label>
                        <input
                          type="date"
                          value={personalForm.passportExpiry}
                          onChange={(e) => setPersonalForm(p => ({ ...p, passportExpiry: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                    </div>

                    {/* Emergency Contact & Family */}
                    <div className="pt-2 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">Emergency Contact Name</label>
                        <input
                          type="text"
                          value={personalForm.emergencyName}
                          onChange={(e) => setPersonalForm(p => ({ ...p, emergencyName: e.target.value }))}
                          placeholder="Contact Person Name"
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">Emergency Relation</label>
                        <input
                          type="text"
                          value={personalForm.emergencyRelation}
                          onChange={(e) => setPersonalForm(p => ({ ...p, emergencyRelation: e.target.value }))}
                          placeholder="e.g. Spouse, Brother, Father"
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">Emergency Contact Phone</label>
                        <input
                          type="text"
                          value={personalForm.emergencyPhone}
                          onChange={(e) => setPersonalForm(p => ({ ...p, emergencyPhone: e.target.value }))}
                          placeholder="+974 / Home Number"
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">Father's Name</label>
                        <input
                          type="text"
                          value={personalForm.fatherName}
                          onChange={(e) => setPersonalForm(p => ({ ...p, fatherName: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">Mother's Name</label>
                        <input
                          type="text"
                          value={personalForm.motherName}
                          onChange={(e) => setPersonalForm(p => ({ ...p, motherName: e.target.value }))}
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">Spouse Name / Phone</label>
                        <input
                          type="text"
                          value={personalForm.spouseName}
                          onChange={(e) => setPersonalForm(p => ({ ...p, spouseName: e.target.value }))}
                          placeholder="If married"
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                    </div>

                    {/* Home Country Address */}
                    <div className="pt-2 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">Home Country</label>
                        <input
                          type="text"
                          value={personalForm.homeCountry}
                          onChange={(e) => setPersonalForm(p => ({ ...p, homeCountry: e.target.value }))}
                          placeholder="Country"
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">State / Province &amp; City</label>
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={personalForm.homeState}
                            onChange={(e) => setPersonalForm(p => ({ ...p, homeState: e.target.value }))}
                            placeholder="State"
                            className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                          />
                          <input
                            type="text"
                            value={personalForm.homeCity}
                            onChange={(e) => setPersonalForm(p => ({ ...p, homeCity: e.target.value }))}
                            placeholder="City"
                            className="w-full px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">Home Mobile / WhatsApp</label>
                        <input
                          type="text"
                          value={personalForm.homeMobile}
                          onChange={(e) => setPersonalForm(p => ({ ...p, homeMobile: e.target.value }))}
                          placeholder="Home Country Mobile"
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                      <div className="sm:col-span-2 lg:col-span-3">
                        <label className="block text-slate-300 font-semibold mb-1">Permanent Home Country Address</label>
                        <input
                          type="text"
                          value={personalForm.homeAddress}
                          onChange={(e) => setPersonalForm(p => ({ ...p, homeAddress: e.target.value }))}
                          placeholder="House/Street, Post Office, District, PIN/Postal Code"
                          className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-800">
                      <p className="text-[11px] text-amber-300/90 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {personalConfirmStep
                            ? 'Click "Confirm Final Submit & Lock" — after locking, only Admin can edit these fields.'
                            : 'This is a one-time self-service submission. Once submitted, your details will be locked.'}
                        </span>
                      </p>
                      <div className="flex items-center gap-2 shrink-0">
                        {personalConfirmStep && (
                          <button
                            type="button"
                            onClick={() => setPersonalConfirmStep(false)}
                            disabled={personalSubmitLoading}
                            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                        <button
                          type="submit"
                          disabled={personalSubmitLoading}
                          className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition shadow-lg cursor-pointer ${
                            personalConfirmStep
                              ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-500/25'
                              : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 shadow-cyan-500/25'
                          }`}
                        >
                          {personalSubmitLoading ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Lock className="w-4 h-4" />
                          )}
                          <span>
                            {personalSubmitLoading
                              ? 'Submitting & Locking...'
                              : personalConfirmStep
                              ? 'Confirm Final Submit & Lock'
                              : 'Submit & Lock Personal Details'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Quick Action Buttons */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              
              <button
                type="button"
                onClick={() => setActivePortalTab('leaves')}
                className="p-4 bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 rounded-2xl text-left transition group shadow"
              >
                <div className="w-9 h-9 rounded-xl bg-cyan-500/15 text-cyan-400 flex items-center justify-center mb-2.5 group-hover:scale-110 transition">
                  <Calendar className="w-5 h-5" />
                </div>
                <span className="font-bold text-white text-xs block">Apply Leave</span>
                <span className="text-[11px] text-slate-400 mt-0.5 block">{leaveEligibility.remainingDays} days balance</span>
              </button>

              <button
                type="button"
                onClick={() => setActivePortalTab('advance')}
                className="p-4 bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/40 rounded-2xl text-left transition group shadow"
              >
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center mb-2.5 group-hover:scale-110 transition">
                  <Wallet className="w-5 h-5" />
                </div>
                <span className="font-bold text-white text-xs block">Salary Advance</span>
                <span className="text-[11px] text-slate-400 mt-0.5 block">Request emergency funds</span>
              </button>

              <button
                type="button"
                onClick={() => setActivePortalTab('salary')}
                className="p-4 bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-emerald-500/40 rounded-2xl text-left transition group shadow"
              >
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center mb-2.5 group-hover:scale-110 transition">
                  <Download className="w-5 h-5" />
                </div>
                <span className="font-bold text-white text-xs block">Download Payslip</span>
                <span className="text-[11px] text-slate-400 mt-0.5 block">{currentSysMonth} {currentSysYear} WPS Slip</span>
              </button>

              <button
                type="button"
                onClick={() => setActivePortalTab('calendar')}
                className="p-4 bg-slate-900/90 hover:bg-slate-800 border border-slate-800 hover:border-purple-500/40 rounded-2xl text-left transition group shadow"
              >
                <div className="w-9 h-9 rounded-xl bg-purple-500/15 text-purple-400 flex items-center justify-center mb-2.5 group-hover:scale-110 transition">
                  <CalendarCheck className="w-4 h-4" />
                </div>
                <span className="font-bold text-white text-xs block">Duty Calendar</span>
                <span className="text-[11px] text-slate-400 mt-0.5 block">View monthly shifts</span>
              </button>

            </div>

            {/* Recent Leave Requests Tracking Strip */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-white text-sm flex items-center space-x-2">
                  <Calendar className="w-4 h-4 text-cyan-400" />
                  <span>My Active & Recent Leave Applications</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setActivePortalTab('leaves')}
                  className="text-xs text-cyan-400 hover:underline font-semibold"
                >
                  View All ({myLeaveRequests.length}) →
                </button>
              </div>

              {myLeaveRequests.length === 0 ? (
                <p className="text-xs text-slate-400 py-3 text-center italic">
                  No active leave applications on file. Click "Apply Leave" to submit a new application.
                </p>
              ) : (
                <div className="space-y-2">
                  {myLeaveRequests.slice(0, 3).map(req => (
                    <div
                      key={req.id}
                      className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl flex items-center justify-between text-xs gap-3"
                    >
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="font-bold text-white">{req.leaveType} Leave</span>
                          <span className="text-cyan-400 font-mono font-bold">({req.days} days)</span>
                        </div>
                        <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                          {req.startDate} to {req.endDate} • Resuming: {req.resumptionDate || 'N/A'}
                        </p>
                      </div>

                      <div className="flex items-center space-x-2">
                        <span className={`text-[10px] px-2.5 py-1 rounded-full font-bold border ${
                          req.status === 'Approved'
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : req.status === 'Rejected'
                            ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                            : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        }`}>
                          {req.status}
                        </span>

                        {req.status === 'Approved' && (
                          <button
                            type="button"
                            onClick={() => setSelectedSlipRequest(req)}
                            className="p-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 rounded-lg text-[10px] font-bold"
                            title="Download Official Approved Leave Slip"
                          >
                            <FileText className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

          </div>

          {/* Right Column: Salary Summary & WPS Status */}
          <div className="space-y-6">
            
            {/* Monthly Wage Breakdown Widget */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center space-x-2">
                  <CreditCard className="w-5 h-5 text-emerald-400" />
                  <h3 className="font-bold text-white text-sm">Monthly Wage Breakdown</h3>
                </div>
                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded font-mono font-bold">
                  WPS Active
                </span>
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex justify-between items-center py-1 border-b border-slate-800/60">
                  <span className="text-slate-400">Basic Monthly Wage:</span>
                  <span className="font-mono font-bold text-white">QAR {emp.basicSalary.toLocaleString()}</span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-slate-800/60">
                  <span className="text-slate-400">Housing Allowance:</span>
                  <span className="font-mono text-slate-300">QAR {emp.housingAllowance.toLocaleString()}</span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-slate-800/60">
                  <span className="text-slate-400">Food Allowance:</span>
                  <span className="font-mono text-slate-300">QAR {emp.foodAllowance.toLocaleString()}</span>
                </div>
                <div className="flex justify-between items-center py-1 border-b border-slate-800/60">
                  <span className="text-slate-400">Transport Allowance:</span>
                  <span className="font-mono text-slate-300">QAR {emp.transportAllowance.toLocaleString()}</span>
                </div>
                {emp.otAllowance > 0 && (
                  <div className="flex justify-between items-center py-1 border-b border-slate-800/60">
                    <span className="text-slate-400">Overtime Allowance / OT:</span>
                    <span className="font-mono text-slate-300">QAR {emp.otAllowance.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between items-center py-2 bg-emerald-950/30 px-3 rounded-xl border border-emerald-500/30">
                  <span className="font-bold text-emerald-300">Contract Gross Pay:</span>
                  <span className="font-mono font-black text-emerald-300 text-base">
                    QAR {emp.grossSalary.toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between items-center py-1.5 bg-slate-900/90 px-3 rounded-xl border border-cyan-500/30 text-xs">
                  <span className="text-cyan-300 font-semibold">{selectedPayslipMonth} Actual Net Pay:</span>
                  <span className="font-mono font-bold text-emerald-400">
                    QAR {selectedPayslipPayroll.netPayable.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Bank & IBAN */}
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-1 text-xs">
                <div className="flex justify-between text-slate-400">
                  <span>Bank Name:</span>
                  <span className="text-white font-semibold">{emp.bankName || 'Qatar National Bank (QNB)'}</span>
                </div>
                <div className="flex justify-between text-slate-400">
                  <span>WPS IBAN:</span>
                  <span className="font-mono text-cyan-300 text-[11px]">{emp.iban || 'QA12QNBA00000000123456'}</span>
                </div>
              </div>

              <div className="flex items-center space-x-2 pt-1">
                <select
                  value={selectedPayslipMonth}
                  onChange={e => setSelectedPayslipMonth(e.target.value)}
                  className="bg-slate-800 border border-slate-700 text-white rounded-xl text-xs px-2.5 py-1.5 focus:outline-none font-semibold cursor-pointer"
                >
                  {MONTHS_LIST.map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => { setPreviewPayslipMonth(selectedPayslipMonth); setPreviewPayslipYear(selectedPayslipYear); }}
                  className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1"
                  title="Preview Statement on-screen"
                >
                  <Eye className="w-3.5 h-3.5 text-cyan-400" />
                  <span>View</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadPayslip(selectedPayslipMonth, selectedPayslipYear)}
                  className="flex-1 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5 shadow-lg shadow-emerald-600/20"
                >
                  <Download className="w-4 h-4" />
                  <span>Download PDF Payslip</span>
                </button>
              </div>
            </div>

            {/* Disciplinary standing card */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h3 className="font-bold text-white text-xs flex items-center space-x-1.5 uppercase tracking-wider">
                  <ShieldCheck className="w-4 h-4 text-purple-400" />
                  <span>Compliance & Conduct Standing</span>
                </h3>
              </div>

              {myDisciplinaryRecords.length === 0 ? (
                <div className="p-4 bg-emerald-950/20 border border-emerald-500/30 rounded-xl text-center space-y-2">
                  <div className="w-10 h-10 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <h4 className="font-bold text-white text-xs">Clean Disciplinary Record</h4>
                  <p className="text-[11px] text-slate-400">
                    No warnings or reprimands on your HR record. Your work compliance is exemplary.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {myDisciplinaryRecords.map(rec => (
                    <div key={rec.id} className="p-3 bg-rose-950/30 border border-rose-500/40 rounded-xl text-xs space-y-1">
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-rose-300">{rec.type}</span>
                        <span className="text-[10px] text-slate-400 font-mono">{rec.issueDate}</span>
                      </div>
                      <p className="text-slate-300 font-medium">{rec.subject}</p>
                      <button
                        type="button"
                        onClick={() => setActivePortalTab('disciplinary')}
                        className="text-amber-400 hover:underline text-[11px] font-semibold mt-1 block"
                      >
                        Review Notice Details →
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* My Login Credentials & Account Security Widget */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <h3 className="font-bold text-white text-xs flex items-center space-x-1.5 uppercase tracking-wider">
                  <Key className="w-4 h-4 text-cyan-400" />
                  <span>My Login Credentials &amp; Security</span>
                </h3>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                  emp.mustChangePassword
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                }`}>
                  {emp.mustChangePassword ? 'Update Recommended' : 'Active'}
                </span>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between p-2.5 bg-slate-950/70 border border-slate-800 rounded-xl">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Assigned Login ID (Username)</span>
                    <span className="font-mono font-bold text-cyan-300">@{emp.username || emp.empNo}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(emp.username || emp.empNo);
                      setCopiedLoginId(true);
                      setTimeout(() => setCopiedLoginId(false), 1800);
                    }}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold flex items-center space-x-1 transition"
                  >
                    {copiedLoginId ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedLoginId ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div className="p-2 bg-slate-950/60 border border-slate-800 rounded-xl">
                    <span className="text-slate-500 block text-[10px]">Employee ID</span>
                    <span className="font-mono font-bold text-amber-300">{emp.empNo}</span>
                  </div>
                  <div className="p-2 bg-slate-950/60 border border-slate-800 rounded-xl">
                    <span className="text-slate-500 block text-[10px]">Last Login</span>
                    <span className="font-mono text-slate-300">
                      {emp.lastLoginAt ? new Date(emp.lastLoginAt).toLocaleDateString() : 'Active Session'}
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleOpenChangePasswordModal}
                className="w-full py-2.5 bg-gradient-to-r from-cyan-600/20 to-indigo-600/20 hover:from-cyan-600/30 hover:to-indigo-600/30 text-cyan-200 border border-cyan-500/40 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 text-cyan-400" />
                <span>Change My Login Password</span>
              </button>
            </div>

            {/* Assigned Company Vehicle & Driver Safety Card */}
            {(myAssignedVehicle || myAccidents.length > 0 || myFines.length > 0) && (
              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div className="flex items-center space-x-2">
                    <Truck className="w-4 h-4 text-teal-400" />
                    <h3 className="font-bold text-white text-sm">My Vehicle &amp; Driver Safety</h3>
                  </div>
                  {myAssignedVehicle && (
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/30">
                      {myAssignedVehicle.plateNumber || myAssignedVehicle.assetCode}
                    </span>
                  )}
                </div>

                {fleetPortalNotice && (
                  <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-[11px] text-emerald-200 flex items-center justify-between gap-2">
                    <span>{fleetPortalNotice}</span>
                    <button type="button" onClick={() => setFleetPortalNotice(null)} className="text-emerald-300 hover:text-white cursor-pointer">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {myAssignedVehicle ? (
                  <div className="space-y-3 text-xs">
                    <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl space-y-1">
                      <div className="font-bold text-white">{myAssignedVehicle.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {myAssignedVehicle.makeModel || ''} {myAssignedVehicle.modelYear ? `• ${myAssignedVehicle.modelYear}` : ''} • Status:{' '}
                        <span className="text-teal-300 font-semibold">{myAssignedVehicle.status}</span>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        Odometer: <strong className="text-slate-200">{(myAssignedVehicle.currentOdometerKm || 0).toLocaleString()} km</strong>
                      </div>
                    </div>

                    {/* Vehicle Service & Document Alerts */}
                    {(() => {
                      const docAlerts = (myAssignedVehicle.documentReminders || [])
                        .map(d => evaluateVehicleDocument(d))
                        .filter(ev => ev.status === 'expired' || ev.status === 'due-soon');
                      const svcAlerts = fleetServiceRules
                        .filter(r => r.vehicleId === myAssignedVehicle.id)
                        .map(r => ({ rule: r, evalRes: evaluateServiceRule(r, myAssignedVehicle) }))
                        .filter(x => x.evalRes.status === 'Overdue' || x.evalRes.status === 'Due Soon');
                      if (docAlerts.length === 0 && svcAlerts.length === 0) return null;
                      return (
                        <div className="p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/30 space-y-1 text-[11px]">
                          {docAlerts.map(d => (
                            <div key={d.doc.id} className="text-amber-200 flex justify-between gap-2">
                              <span>{d.doc.docType}</span>
                              <span className="font-mono font-bold text-rose-300">
                                {d.status === 'expired' ? 'Expired' : `Due ${d.daysLeft}d`} ({d.doc.expiryDate})
                              </span>
                            </div>
                          ))}
                          {svcAlerts.map(s => (
                            <div key={s.rule.id} className="text-amber-200 flex justify-between gap-2">
                              <span>{s.rule.ruleName}</span>
                              <span className="font-mono font-bold text-amber-300">{s.evalRes.status}</span>
                            </div>
                          ))}
                        </div>
                      );
                    })()}

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={handleOpenPortalFuelModal}
                        className="py-2 px-3 rounded-xl bg-teal-500/15 hover:bg-teal-500/25 text-teal-300 border border-teal-500/30 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Fuel className="w-3.5 h-3.5" />
                        <span>Log Fuel</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleOpenPortalAccidentModal}
                        className="py-2 px-3 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Report Accident</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400">No vehicle currently assigned in active custody.</p>
                )}

                {/* Driver Safety Summary */}
                <div className="grid grid-cols-3 gap-2 text-center text-[11px] pt-1 border-t border-slate-800/80">
                  <div className="p-2 rounded-xl bg-slate-950/60 border border-slate-800">
                    <div className="text-slate-400 text-[10px]">Fuel Logs</div>
                    <div className="font-mono font-bold text-cyan-300">{myFuelEntries.length}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-950/60 border border-slate-800">
                    <div className="text-slate-400 text-[10px]">Accidents</div>
                    <div className="font-mono font-bold text-amber-300">{myAccidents.length}</div>
                  </div>
                  <div className="p-2 rounded-xl bg-slate-950/60 border border-slate-800">
                    <div className="text-slate-400 text-[10px]">Unpaid Fines</div>
                    <div className="font-mono font-bold text-rose-300">{myFines.filter(f => !f.paid).length}</div>
                  </div>
                </div>
              </div>
            )}

          </div>

        </div>
      )}

      {/* --- TAB 2: ATTENDANCE & PUNCHES --- */}
      {activePortalTab === 'attendance' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          
          {/* Today's Punch Station */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="space-y-2 text-center md:text-left">
              <span className="text-xs bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 px-3 py-1 rounded-full font-bold">
                Live Attendance Terminal
              </span>
              <h2 className="text-2xl font-black text-white tracking-tight mt-1">
                Daily Duty Timecard & Biometric Check
              </h2>
              <p className="text-xs text-slate-400 max-w-xl">
                Authorized check-in time recorded on {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} biometric muster server. Biometric device: <strong className="text-slate-200">{biometricSettings.deviceModel || 'ZKTeco ProFace X'}</strong>.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-end sm:items-center space-y-2 sm:space-y-0 sm:space-x-3">
              <div className="text-right">
                <LivePortalTodayText className="text-[11px] text-slate-400 block font-medium" />
                <span className="font-mono font-bold text-cyan-300 text-sm flex items-center space-x-1.5 justify-end">
                  <Clock className="w-3.5 h-3.5 text-cyan-400 animate-pulse" />
                  <LivePortalClockText />
                </span>
                {isTodaySickLeave && (
                  <span className="text-[10px] text-teal-300 font-mono block mt-1">
                    🏥 Sick Leave Active (Basic Only)
                  </span>
                )}
                {isTodayGpExpiry && (
                  <span className="text-[10px] text-amber-300 font-mono block mt-1">
                    🛡️ GP Expiry Active (Basic Only)
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClockToggle}
                  className={`px-5 py-3 rounded-2xl font-bold text-sm transition flex items-center space-x-2 shadow-xl cursor-pointer ${
                    clockStatus === 'In'
                      ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/30'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/30'
                  }`}
                >
                  <Clock className="w-5 h-5 shrink-0" />
                  <span>{clockStatus === 'In' ? 'Punch Out' : 'Punch In'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleMarkSickLeaveToggle}
                  className={`px-4 py-3 rounded-2xl font-bold text-sm transition flex items-center space-x-2 shadow-xl cursor-pointer border ${
                    isTodaySickLeave
                      ? 'bg-teal-600 border-teal-400 text-white shadow-teal-600/30'
                      : 'bg-slate-950 border-teal-500/40 text-teal-300 hover:bg-teal-950/60'
                  }`}
                  title="Mark Sick Leave (SL) - Basic salary only, allowances excluded as per GP Expiry rule"
                >
                  <Activity className="w-4 h-4 text-teal-300 shrink-0" />
                  <span>{isTodaySickLeave ? 'SL Active (Clear)' : 'Sick Leave (SL)'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Regularisation / OT Submit Feedback Banner */}
          {regSubmitNotice && (
            <div className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
              regSubmitNotice.startsWith('Warning')
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
            }`}>
              <div className="flex items-center space-x-2">
                {regSubmitNotice.startsWith('Warning') ? <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                <span className="font-semibold">{regSubmitNotice}</span>
              </div>
              <button type="button" onClick={() => setRegSubmitNotice(null)} className="text-xs opacity-70 hover:opacity-100">✕</button>
            </div>
          )}

          {/* Monthly Attendance & OT Punch Logs Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between border-b border-slate-800 pb-3 gap-3">
              <div>
                <h3 className="font-bold text-white text-sm">
                  Attendance Punch Records ({selectedAttMonthSummary.monthLabel})
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Verified check-in / check-out records for <strong className="text-cyan-300">{selectedAttMonth}</strong> synced with WPS payroll &amp; overtime calculation.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="month"
                  value={selectedAttMonth}
                  onChange={e => setSelectedAttMonth(e.target.value)}
                  className="bg-slate-800 border border-slate-700 rounded-xl px-2.5 py-1.5 text-cyan-300 font-mono font-bold text-xs focus:outline-none cursor-pointer"
                />

                <button
                  type="button"
                  onClick={() => {
                    const parts = selectedAttMonth.split('-');
                    const y = parseInt(parts[0], 10);
                    const m = parseInt(parts[1], 10);
                    const d = new Date(y, m - 2, 1);
                    setSelectedAttMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
                  }}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition border border-slate-700"
                >
                  Previous Month
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const d = new Date();
                    setSelectedAttMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
                  }}
                  className="px-2.5 py-1.5 bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300 rounded-xl text-xs font-semibold transition"
                >
                  Current Month
                </button>

                <button
                  type="button"
                  onClick={() => openRegularizeRequestModal({ date: liveTodayStr, requestType: 'Attendance' })}
                  className="px-3 py-1.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-lg shadow-purple-600/20"
                >
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  <span>Request Regularisation / OT</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const parts = selectedAttMonth.split('-');
                    const mIdx = parseInt(parts[1], 10) - 1;
                    if (mIdx >= 0 && mIdx < 12) {
                      setSelectedPayslipMonth(MONTHS_LIST[mIdx]);
                      setSelectedPayslipYear(parseInt(parts[0], 10));
                    }
                    handleSelectPortalTab('salary');
                  }}
                  className="px-3 py-1.5 bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 rounded-xl text-xs font-bold transition flex items-center space-x-1"
                  title="View wage slip and payroll details for this month"
                >
                  <DollarSign className="w-3.5 h-3.5" />
                  <span>Link to Payroll & Payslip →</span>
                </button>
              </div>
            </div>

            {/* Selected Month KPI Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                <span className="text-[11px] text-slate-400 block">Present Days ({selectedAttMonthSummary.monthLabel})</span>
                <span className="text-xl font-black text-emerald-400 font-mono mt-0.5 block">
                  {selectedAttMonthSummary.presentDays}
                </span>
              </div>
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                <span className="text-[11px] text-slate-400 block">Absent / Unpaid Days</span>
                <span className={`text-xl font-black font-mono mt-0.5 block ${selectedAttMonthSummary.absentDays > 0 ? 'text-rose-400' : 'text-slate-300'}`}>
                  {selectedAttMonthSummary.absentDays}
                </span>
              </div>
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                <span className="text-[11px] text-slate-400 block">Weekly Off / Leaves / Holidays</span>
                <span className="text-xl font-black text-sky-400 font-mono mt-0.5 block">
                  {selectedAttMonthSummary.leaveOrOffDays}
                </span>
              </div>
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
                <span className="text-[11px] text-slate-400 block">Approved OT Hours</span>
                <span className="text-xl font-black text-amber-300 font-mono mt-0.5 block">
                  {selectedAttMonthSummary.totalMonthOt} hrs
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Check In</th>
                    <th className="py-2.5 px-3">Check Out</th>
                    <th className="py-2.5 px-3">Work Hours</th>
                    <th className="py-2.5 px-3">Overtime</th>
                    <th className="py-2.5 px-3">Device / Method</th>
                    <th className="py-2.5 px-3">Duty Status</th>
                    <th className="py-2.5 px-3 text-right">Regularise / OT</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800 font-mono">
                  {selectedAttMonthRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400 italic font-sans">
                        No attendance or punch records available for {selectedAttMonth}. Select a current or past month, or click &ldquo;Request Regularisation / OT&rdquo; to submit a claim.
                      </td>
                    </tr>
                  ) : (
                    selectedAttMonthRows.map(row => (
                      <tr key={row.id} className={`hover:bg-slate-800/50 transition ${row.isToday ? 'bg-cyan-950/20' : ''}`}>
                        <td className="py-2.5 px-3 font-bold text-white whitespace-nowrap">
                          <span>{row.date}</span>
                          <span className="ml-1.5 text-[10px] font-sans font-medium text-slate-400">({row.dayName})</span>
                          {row.isToday && (
                            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 text-[9px] font-sans font-bold">
                              Today
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-emerald-400 font-semibold whitespace-nowrap">{row.checkIn}</td>
                        <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">{row.checkOut}</td>
                        <td className="py-2.5 px-3 text-slate-200 whitespace-nowrap">{row.workHours}</td>
                        <td className="py-2.5 px-3 text-amber-300 whitespace-nowrap">
                          {row.overtimeHours > 0 ? `+${row.overtimeHours} hrs` : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-400 font-sans">{row.method}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                              row.status === 'Present'
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : row.status === 'Late'
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                : (row.status === 'Sick Leave' || row.status === 'SL')
                                ? 'bg-teal-500/20 text-teal-300 border-teal-500/40'
                                : row.status === 'GP Expiry'
                                ? 'bg-amber-950/40 text-amber-300 border-amber-500/40'
                                : row.status === 'On Leave' || row.status === 'Public Holiday'
                                ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                                : row.status === 'Weekly Off (Fri)'
                                ? 'bg-slate-800 text-slate-300 border-slate-700'
                                : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                            }`}>
                              {row.status === 'Sick Leave' || row.status === 'SL' ? 'Sick Leave (SL)' : row.status}
                            </span>
                            {row.isRegularized && (
                              <span
                                className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40 font-sans"
                                title={row.regularizationReason || 'Regularised by HR'}
                              >
                                Regularised
                              </span>
                            )}
                            {row.regRequest?.status === 'Pending' && (
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 font-sans">
                                Pending HR
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap font-sans">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openRegularizeRequestModal({
                                date: row.date,
                                requestType: 'Attendance',
                                checkIn: row.checkIn,
                                checkOut: row.checkOut,
                                status: (['Present', 'Late', 'Half Day', 'Absent', 'On Leave', 'Sick Leave', 'GP Expiry'].includes(row.status) ? row.status : 'Present') as AttendanceRecord['status']
                              })}
                              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-purple-600/30 text-slate-300 hover:text-purple-200 border border-slate-700 hover:border-purple-500/40 text-[10px] font-bold transition"
                            >
                              Regularise
                            </button>
                            <button
                              type="button"
                              onClick={() => openRegularizeRequestModal({
                                date: row.date,
                                requestType: 'Overtime',
                                checkIn: row.checkIn,
                                checkOut: row.checkOut,
                                status: (['Present', 'Late', 'Half Day', 'Absent', 'On Leave', 'Sick Leave', 'GP Expiry'].includes(row.status) ? row.status : 'Present') as AttendanceRecord['status']
                              })}
                              className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-[10px] font-bold transition"
                            >
                              + OT
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

          </div>

          {/* Employee's Submitted Regularisation & OT Requests Tracker */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-800 pb-3 gap-3">
              <div>
                <h3 className="font-bold text-white text-sm flex items-center space-x-2">
                  <History className="w-4 h-4 text-purple-400" />
                  <span>My Attendance &amp; OT Regularisation Requests</span>
                  {myPendingRegCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      {myPendingRegCount} Pending HR Approval
                    </span>
                  )}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Track status of your attendance punch corrections and overtime hours submitted to HR.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(['All', 'Pending', 'Approved', 'Rejected'] as const).map(st => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setRegHistoryFilter(st)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition border ${
                      regHistoryFilter === st
                        ? 'bg-purple-600 text-white border-purple-400'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    {st}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => openRegularizeRequestModal({ date: liveTodayStr, requestType: 'Overtime' })}
                  className="ml-1 px-3 py-1 bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-500/40 rounded-lg text-[11px] font-bold transition"
                >
                  + Request OT Hours
                </button>
              </div>
            </div>

            {(() => {
              const filteredReqs = myRegularizationRequests.filter(r =>
                regHistoryFilter === 'All' ? true : r.status === regHistoryFilter
              );
              if (filteredReqs.length === 0) {
                return (
                  <div className="py-8 text-center text-xs text-slate-400 italic">
                    No {regHistoryFilter === 'All' ? '' : regHistoryFilter.toLowerCase() + ' '}regularisation or OT requests found. Click &ldquo;Request Regularisation / OT&rdquo; above to submit one to HR.
                  </div>
                );
              }
              return (
                <div className="space-y-2.5">
                  {filteredReqs.map(req => {
                    const normOt = Number(req.requestedNormalOtHours) || 0;
                    const specOt = Number(req.requestedSpecialOtHours) || 0;
                    const reqTypeLabel = req.requestType || ((normOt > 0 || specOt > 0) ? 'Attendance & Overtime' : 'Attendance');
                    return (
                      <div
                        key={req.id}
                        className="p-3.5 bg-slate-950/70 border border-slate-800 rounded-xl flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-white">{req.date}</span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                              reqTypeLabel === 'Overtime'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                                : reqTypeLabel === 'Attendance & Overtime'
                                ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/40'
                                : 'bg-purple-500/15 text-purple-300 border-purple-500/40'
                            }`}>
                              {reqTypeLabel}
                            </span>
                            {reqTypeLabel !== 'Overtime' && (
                              <span className="text-slate-300 font-mono text-[11px]">
                                {req.originalStatus} → <strong className="text-cyan-300">{req.requestedStatus}</strong> ({req.adjustedCheckIn} - {req.adjustedCheckOut})
                              </span>
                            )}
                            {(normOt > 0 || specOt > 0) && (
                              <span className="text-amber-300 font-mono font-bold text-[11px]">
                                OT: {normOt > 0 ? `${normOt}h Normal (1.25x)` : ''}{normOt > 0 && specOt > 0 ? ' + ' : ''}{specOt > 0 ? `${specOt}h Special (1.50x)` : ''}
                              </span>
                            )}
                          </div>
                          <p className="text-slate-300">{req.reason}{req.remarks ? ` — ${req.remarks}` : ''}</p>
                          {(req.hrRemarks || req.rejectionReason) && (
                            <p className={`text-[11px] font-medium ${req.status === 'Rejected' ? 'text-rose-300' : 'text-emerald-300'}`}>
                              HR Note: {req.rejectionReason || req.hrRemarks}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-col items-start md:items-end gap-1 shrink-0">
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                            req.status === 'Approved'
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              : req.status === 'Rejected'
                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                              : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          }`}>
                            {req.status === 'Pending' ? 'Pending HR Approval' : req.status}
                          </span>
                          <span className="text-[10px] text-slate-500 font-mono">
                            {req.status === 'Approved' && req.approvedBy
                              ? `Approved by ${req.approvedBy}`
                              : req.status === 'Rejected' && req.rejectedBy
                              ? `Declined by ${req.rejectedBy}`
                              : `Submitted ${req.appliedAt ? new Date(req.appliedAt).toLocaleDateString() : ''}`}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()}
          </div>

        </div>
      )}

      {/* --- TAB 3: LEAVE MANAGEMENT DASHBOARD (SELF-SERVICE) --- */}
      {activePortalTab === 'leaves' && (
        <div className="animate-in fade-in duration-200">
          <EmployeeLeaveDashboard />
        </div>
      )}

      {/* --- TAB 4: ABSENT & DUTY CALENDAR --- */}
      {activePortalTab === 'calendar' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          
          {/* Calendar Header with Month Switcher */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl flex flex-col sm:flex-row items-center justify-between gap-4">
            <div>
              <span className="text-[11px] bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2.5 py-0.5 rounded-full font-bold">
                Duty Attendance & Absence Roster
              </span>
              <h2 className="text-xl font-black text-white tracking-tight mt-1">
                {calendarMonthData.monthName} Monthly Duty Calendar
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Shows present duty days, authorized leaves, absences, weekly rest days, and Qatar public holidays.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1, 1))}
                className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition border border-slate-700"
              >
                Previous Month
              </button>

              <div className="flex items-center space-x-1 bg-slate-950 p-1 rounded-xl border border-slate-800">
                <button
                  type="button"
                  onClick={() => setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1, 1))}
                  className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition"
                  title="Previous Month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>

                <span className="font-bold text-white text-xs px-2.5 font-mono">
                  {calendarMonthData.monthName}
                </span>

                <button
                  type="button"
                  onClick={() => setCalendarDate(new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 1))}
                  className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition"
                  title="Next Month"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setCalendarDate(new Date())}
                className="px-2.5 py-1.5 bg-cyan-950/80 hover:bg-cyan-900 border border-cyan-500/40 text-cyan-300 rounded-xl text-xs font-semibold transition"
              >
                Current Month
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedPayslipMonth(calendarMonthData.monthName);
                  setSelectedPayslipYear(calendarDate.getFullYear());
                  handleSelectPortalTab('salary');
                }}
                className="px-3 py-1.5 bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 rounded-xl text-xs font-bold transition flex items-center space-x-1"
                title="View salary and payslip for this month"
              >
                <DollarSign className="w-3.5 h-3.5" />
                <span>Link to Payroll & Payslip →</span>
              </button>
            </div>
          </div>

          {/* Month Summary Legend Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            <div className="p-3 bg-slate-950/80 border border-emerald-500/30 rounded-xl flex items-center space-x-2">
              <div className="w-3.5 h-3.5 rounded-full bg-emerald-500" />
              <div>
                <span className="text-slate-400 block text-[10px]">Present on Duty:</span>
                <span className="font-mono font-bold text-emerald-300">{calendarMonthData.presentCount} Days</span>
              </div>
            </div>

            <div className="p-3 bg-slate-950/80 border border-rose-500/30 rounded-xl flex items-center space-x-2">
              <div className="w-3.5 h-3.5 rounded-full bg-rose-500" />
              <div>
                <span className="text-slate-400 block text-[10px]">Unexcused Absence:</span>
                <span className="font-mono font-bold text-rose-300">{calendarMonthData.absentCount} Days</span>
              </div>
            </div>

            <div className="p-3 bg-slate-950/80 border border-cyan-500/30 rounded-xl flex items-center space-x-2">
              <div className="w-3.5 h-3.5 rounded-full bg-cyan-500" />
              <div>
                <span className="text-slate-400 block text-[10px]">Approved Vacation:</span>
                <span className="font-mono font-bold text-cyan-300">{calendarMonthData.leaveCount} Days</span>
              </div>
            </div>

            <div className="p-3 bg-slate-950/80 border border-slate-700 rounded-xl flex items-center space-x-2">
              <div className="w-3.5 h-3.5 rounded-full bg-slate-600" />
              <div>
                <span className="text-slate-400 block text-[10px]">Friday Rest Days:</span>
                <span className="font-mono font-bold text-slate-300">4 Days</span>
              </div>
            </div>

            <div className="p-3 bg-slate-950/80 border border-purple-500/30 rounded-xl flex items-center space-x-2">
              <div className="w-3.5 h-3.5 rounded-full bg-purple-500" />
              <div>
                <span className="text-slate-400 block text-[10px]">Qatar Holidays:</span>
                <span className="font-mono font-bold text-purple-300">Statutory</span>
              </div>
            </div>
          </div>

          {/* Interactive Monthly Grid */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 sm:p-5 shadow-xl overflow-x-auto">
            <div className="min-w-[540px]">
              {/* Weekday headers */}
              <div className="grid grid-cols-7 gap-2 mb-2 text-center font-bold text-[11px] text-slate-400 uppercase tracking-wider">
                <span>Sun</span>
                <span>Mon</span>
                <span>Tue</span>
                <span>Wed</span>
                <span>Thu</span>
                <span className="text-amber-400">Fri (Off)</span>
                <span>Sat</span>
              </div>

              {/* Calendar Days */}
              <div className="grid grid-cols-7 gap-2">
                {/* Empty offset padding cells */}
                {Array.from({ length: calendarMonthData.firstDayIndex }).map((_, i) => (
                  <div key={`empty-${i}`} className="h-20 sm:h-24 bg-slate-950/30 rounded-xl border border-slate-900 opacity-30" />
                ))}

                {calendarMonthData.days.map(d => {
                  let cellBg = 'bg-slate-950/60 border-slate-800';
                  let tagColor = 'bg-slate-800 text-slate-400';

                  if (d.status === 'Present') {
                    cellBg = 'bg-emerald-950/20 border-emerald-500/30 hover:border-emerald-400';
                    tagColor = 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40';
                  } else if (d.status === 'Absent') {
                    cellBg = 'bg-rose-950/30 border-rose-500/40 hover:border-rose-400';
                    tagColor = 'bg-rose-500/20 text-rose-300 border border-rose-500/40';
                  } else if (d.status === 'Leave') {
                    cellBg = 'bg-cyan-950/25 border-cyan-500/40 hover:border-cyan-400';
                    tagColor = 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40';
                  } else if (d.status === 'Holiday') {
                    cellBg = 'bg-purple-950/30 border-purple-500/40 hover:border-purple-400';
                    tagColor = 'bg-purple-500/20 text-purple-300 border border-purple-500/40';
                  } else if (d.isFriday) {
                    cellBg = 'bg-slate-900/60 border-slate-800';
                    tagColor = 'bg-slate-800 text-slate-400';
                  }

                  return (
                    <div
                      key={d.dateStr}
                      className={`h-20 sm:h-24 p-2 rounded-xl border transition flex flex-col justify-between ${cellBg}`}
                    >
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-mono font-bold ${d.isFriday ? 'text-amber-400' : 'text-white'}`}>
                          {d.dayNumber}
                        </span>
                        {d.isHoliday && <Award className="w-3.5 h-3.5 text-purple-400" />}
                        {d.status === 'Present' && <Check className="w-3 h-3 text-emerald-400" />}
                        {d.status === 'Absent' && <XCircle className="w-3 h-3 text-rose-400" />}
                      </div>

                      <div className="text-[10px] truncate">
                        <span className={`px-1.5 py-0.5 rounded font-mono truncate block ${tagColor}`}>
                          {d.badgeLabel}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

        </div>
      )}

      {/* --- TAB 5: REQUEST FOR SALARY ADVANCE --- */}
      {activePortalTab === 'advance' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          
          {/* Policy Banner */}
          <div className="bg-gradient-to-r from-slate-900 to-amber-950/30 border border-amber-500/30 rounded-2xl p-6 shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <span className="text-[11px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2.5 py-0.5 rounded-full font-bold">
                Company Welfare & Emergency Advance Scheme
              </span>
              <h2 className="text-xl font-black text-white tracking-tight mt-1">
                {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} Salary Advance &amp; Loan Facility
              </h2>
              <p className="text-xs text-slate-300 max-w-2xl mt-0.5">
                Staff & site workers in good standing may apply for an emergency salary advance repayable over 1 to 6 monthly payrolls without interest, compliant with Qatar Labour Law Article 35.
              </p>
            </div>

            <div className="bg-slate-950/80 p-4 rounded-xl border border-amber-500/40 text-center shrink-0">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Max Advance Eligibility</span>
              <span className="text-2xl font-black text-amber-300 font-mono">
                QAR {emp.basicSalary.toLocaleString()}
              </span>
              <span className="text-[10px] text-slate-400 block">100% of Basic Salary</span>
            </div>
          </div>

          {/* Interactive Request Form */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5">
            <h3 className="font-bold text-white text-base border-b border-slate-800 pb-3 flex items-center space-x-2">
              <Wallet className="w-5 h-5 text-amber-400" />
              <span>Submit Salary Advance Application</span>
            </h3>

            {advanceSubmitMsg && (
              <div className={`p-3 rounded-xl text-xs flex items-center space-x-2 ${
                advanceSubmitMsg.startsWith('Error')
                  ? 'bg-rose-500/15 border border-rose-500/40 text-rose-200'
                  : 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-200'
              }`}>
                {advanceSubmitMsg.startsWith('Error') ? <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" /> : <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
                <span className="font-semibold">{advanceSubmitMsg}</span>
              </div>
            )}

            <form onSubmit={handleApplySalaryAdvance} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">
                    Amount Requested (QAR)
                  </label>
                  <input
                    type="number"
                    min={200}
                    max={emp.basicSalary * 1.5}
                    step={100}
                    value={advanceAmount}
                    onChange={e => setAdvanceAmount(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono text-base font-bold focus:outline-none focus:ring-2 focus:ring-amber-500"
                    required
                  />
                  <span className="text-[10px] text-slate-500 mt-1 block">
                    Recommended: Up to QAR {emp.basicSalary.toLocaleString()}
                  </span>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">
                    Repayment Tenure (Months)
                  </label>
                  <select
                    value={advanceTenureMonths}
                    onChange={e => setAdvanceTenureMonths(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value={1}>1 Month (Single deduction next payroll)</option>
                    <option value={2}>2 Months (50% per payroll)</option>
                    <option value={3}>3 Months (Equal installments)</option>
                    <option value={4}>4 Months (Extended repayment)</option>
                    <option value={6}>6 Months (Maximum allowable tenure)</option>
                  </select>
                  <span className="text-[10px] text-emerald-400 font-mono mt-1 block">
                    Installment: QAR {Math.round(advanceAmount / advanceTenureMonths).toLocaleString()} / month
                  </span>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">
                    Reason / Purpose of Advance
                  </label>
                  <select
                    value={advancePurpose}
                    onChange={e => setAdvancePurpose(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white font-medium focus:outline-none focus:ring-2 focus:ring-amber-500"
                  >
                    <option value="Medical Emergency">Medical Emergency (Self / Family)</option>
                    <option value="Family Support">Family Welfare & Urgency</option>
                    <option value="School Tuition">Children School / College Tuition</option>
                    <option value="House Rent">Accommodation Rent Assistance</option>
                    <option value="Travel Expense">Vacation / Flight Ticket Expense</option>
                    <option value="Other Living Expense">Other Personal Expense</option>
                  </select>
                </div>

              </div>

              <div className="text-xs">
                <label className="block text-slate-400 mb-1 font-semibold">Additional Details / Remarks</label>
                <textarea
                  value={advanceNotes}
                  onChange={e => setAdvanceNotes(e.target.value)}
                  rows={2}
                  placeholder="Provide any additional emergency details for the HR and Accounts Department..."
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              {/* Agreement checkbox */}
              <label className="flex items-start space-x-2.5 p-3 bg-slate-950/70 border border-slate-800 rounded-xl cursor-pointer text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={advanceTermsAgreed}
                  onChange={e => setAdvanceTermsAgreed(e.target.checked)}
                  className="rounded text-amber-500 focus:ring-amber-400 mt-0.5"
                  required
                />
                <span>
                  I, <strong>{emp.name}</strong> (Emp No: {emp.empNo}), hereby request an advance of <strong>QAR {advanceAmount.toLocaleString()}</strong> and authorize {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} to deduct <strong>QAR {Math.round(advanceAmount / advanceTenureMonths).toLocaleString()} per month</strong> from my monthly salary via WPS payroll until fully cleared.
                </span>
              </label>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  disabled={!advanceTermsAgreed}
                  className="px-6 py-2.5 bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 text-slate-950 font-bold rounded-xl text-xs shadow-lg shadow-amber-500/20 flex items-center space-x-2 transition"
                >
                  <Send className="w-4 h-4" />
                  <span>Submit Advance Application</span>
                </button>
              </div>
            </form>
          </div>

          {/* Active & Past Advances Ledger */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <h3 className="font-bold text-white text-sm border-b border-slate-800 pb-2">
              My Salary Advance & Loan History ({myLoansAndAdvances.length})
            </h3>

            {myLoansAndAdvances.length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center italic">
                No active or previous salary advances recorded.
              </p>
            ) : (
              <div className="space-y-3">
                {myLoansAndAdvances.map(l => (
                  <div key={l.id} className="p-4 bg-slate-950 border border-slate-800 rounded-xl text-xs space-y-2">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-slate-850 pb-2">
                      <div>
                        <span className="font-bold text-white text-sm">{l.type}</span>
                        <span className="text-slate-400 text-[11px] block">{l.purpose || 'General Assistance'} • Date: {l.date}</span>
                      </div>
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        l.status === 'Active'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      }`}>
                        {l.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
                      <div>
                        <span className="text-slate-500 text-[10px] block">Principal:</span>
                        <span className="font-bold text-white">QAR {l.principalAmount.toLocaleString()}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 text-[10px] block">Repaid:</span>
                        <span className="font-bold text-emerald-400">QAR {(l.totalRepaid || 0).toLocaleString()}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 text-[10px] block">Remaining Balance:</span>
                        <span className="font-bold text-amber-300">QAR {(l.remainingBalance || l.principalAmount - (l.totalRepaid || 0)).toLocaleString()}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 text-[10px] block">Monthly Deduction:</span>
                        <span className="font-bold text-slate-300">QAR {l.monthlyInstallment.toLocaleString()}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>
      )}

      {/* --- TAB 6: MONTHLY SALARY & PAYSLIPS --- */}
      {activePortalTab === 'salary' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          
          {/* Official Compensation Particulars */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <span className="text-[11px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2.5 py-0.5 rounded-full font-bold">
                  Confidential Compensation Statement
                </span>
                <h2 className="text-xl font-black text-white tracking-tight mt-1">
                  Monthly Wage Structure & WPS Banking Details
                </h2>
              </div>
              <span className="text-xs font-mono text-emerald-400 font-bold">
                QCB WPS Verified
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              
              {/* Earnings column */}
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-2.5 text-xs">
                <h4 className="font-bold text-amber-400 uppercase text-[11px] border-b border-slate-800 pb-1.5">
                  Monthly Earnings Breakdown
                </h4>
                <div className="flex justify-between py-1 border-b border-slate-850">
                  <span className="text-slate-400">Basic Monthly Wage:</span>
                  <span className="font-mono font-bold text-white">QAR {emp.basicSalary.toLocaleString()}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-850">
                  <span className="text-slate-400">Housing Allowance:</span>
                  <span className="font-mono text-slate-300">QAR {emp.housingAllowance.toLocaleString()}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-850">
                  <span className="text-slate-400">Food Allowance:</span>
                  <span className="font-mono text-slate-300">QAR {emp.foodAllowance.toLocaleString()}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-850">
                  <span className="text-slate-400">Transport Allowance:</span>
                  <span className="font-mono text-slate-300">QAR {emp.transportAllowance.toLocaleString()}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-850">
                  <span className="text-slate-400">Overtime Rate Allowance:</span>
                  <span className="font-mono text-slate-300">QAR {emp.otAllowance.toLocaleString()}</span>
                </div>
                <div className="flex justify-between py-2 bg-emerald-950/40 px-3 rounded-xl border border-emerald-500/30">
                  <span className="font-bold text-emerald-300">Total Gross Monthly Pay:</span>
                  <span className="font-mono font-black text-emerald-300 text-base">
                    QAR {emp.grossSalary.toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Bank & Protection Details */}
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3 text-xs">
                <h4 className="font-bold text-cyan-400 uppercase text-[11px] border-b border-slate-800 pb-1.5">
                  WPS Wage Protection & Banking
                </h4>
                <div className="space-y-2">
                  <div>
                    <span className="text-slate-500 text-[11px] block">Designated Bank:</span>
                    <span className="font-bold text-white">{emp.bankName || 'Qatar National Bank (QNB)'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[11px] block">WPS Account / IBAN:</span>
                    <span className="font-mono text-cyan-300 font-bold">{emp.iban || 'QA12QNBA00000000123456'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[11px] block">QID Linked With Metrash2:</span>
                    <span className="font-mono text-slate-200">{emp.qid || 'N/A'} (Verified)</span>
                  </div>
                </div>

                <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl flex items-center space-x-2 text-[11px] text-slate-300">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Salary processed strictly through Qatar Central Bank Wage Protection System (WPS) SIF portal.</span>
                </div>
              </div>

            </div>
          </div>

          {/* Interactive Month Selection & Official PDF Payslip Downloader */}
          <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-cyan-950/40 border border-cyan-500/30 rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border-b border-slate-800 pb-3">
              <div>
                <span className="text-[11px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2.5 py-0.5 rounded-full font-bold">
                  Official WPS Wage Statement
                </span>
                <h3 className="text-xl font-black text-white tracking-tight mt-1">
                  Download Payslip PDF (Select Month)
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  Choose any month to generate and download your high-precision official PDF payslip statement.
                </p>
              </div>

              {/* Month & Year Selectors & Quick Selection Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedPayslipMonth}
                  onChange={e => setSelectedPayslipMonth(e.target.value)}
                  className="bg-slate-800 border border-slate-700 text-white font-bold text-xs px-3 py-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500 cursor-pointer"
                >
                  {MONTHS_LIST.map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>

                <select
                  value={selectedPayslipYear}
                  onChange={e => setSelectedPayslipYear(parseInt(e.target.value, 10))}
                  className="bg-slate-800 border border-slate-700 text-white font-bold text-xs px-3 py-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-cyan-500 font-mono cursor-pointer"
                >
                  <option value={2025}>2025</option>
                  <option value={2026}>2026</option>
                  <option value={2027}>2027</option>
                </select>

                <button
                  type="button"
                  onClick={() => { setSelectedPayslipMonth(prevSysMonth); setSelectedPayslipYear(prevSysYear); }}
                  className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition border border-slate-700"
                  title="Select previous month"
                >
                  Previous Month
                </button>

                <button
                  type="button"
                  onClick={() => { setSelectedPayslipMonth(currentSysMonth); setSelectedPayslipYear(currentSysYear); }}
                  className="px-2.5 py-2 bg-cyan-950/80 hover:bg-cyan-900 text-cyan-300 border border-cyan-500/40 rounded-xl text-xs font-semibold transition"
                  title="Select current month"
                >
                  Current Month
                </button>
              </div>
            </div>

            {/* Selected Month Wage Card Preview & Direct PDF Download Action */}
            <div className="p-5 bg-slate-950/80 border border-slate-800 rounded-2xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-white text-base">
                    Actual Payroll for {selectedPayslipMonth} {selectedPayslipYear}
                  </span>
                  <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-bold border ${
                    selectedPayslipPayroll.adj.paymentStatus === 'Paid'
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : selectedPayslipPayroll.adj.paymentStatus === 'Approved'
                      ? 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                      : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  }`}>
                    {selectedPayslipPayroll.adj.paymentStatus || 'Paid via WPS'}
                  </span>
                  <span className="text-[10px] bg-slate-800 text-slate-300 border border-slate-700 px-2 py-0.5 rounded-full font-mono">
                    Present: {selectedPayslipPayroll.workingDays}d / {getDaysInMonth(selectedPayslipMonth, selectedPayslipYear)}d
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                  <span>Basic: <strong className="text-white font-mono font-bold">QAR {selectedPayslipPayroll.adj.basicSalary.toFixed(2)}</strong></span>
                  <span className="text-slate-600">•</span>
                  <span>Allowances: <strong className="text-slate-200 font-mono font-bold">+QAR {(selectedPayslipPayroll.adj.housingAllowance + selectedPayslipPayroll.adj.foodAllowance + selectedPayslipPayroll.adj.transportAllowance + selectedPayslipPayroll.adj.otherAllowance).toFixed(2)}</strong></span>
                  {selectedPayslipPayroll.adj.otAmount > 0 && (
                    <>
                      <span className="text-slate-600">•</span>
                      <span>OT: <strong className="text-amber-400 font-mono font-bold">+QAR {selectedPayslipPayroll.adj.otAmount.toFixed(2)}</strong></span>
                    </>
                  )}
                  {selectedPayslipPayroll.adj.arrearsAmount > 0 && (
                    <>
                      <span className="text-slate-600">•</span>
                      <span>Arrears: <strong className="text-blue-400 font-mono font-bold">+QAR {selectedPayslipPayroll.adj.arrearsAmount.toFixed(2)}</strong></span>
                    </>
                  )}
                  <span className="text-slate-600">•</span>
                  <span>Gross: <strong className="text-cyan-300 font-mono font-bold">QAR {selectedPayslipPayroll.grossPayable.toFixed(2)}</strong></span>
                  <span className="text-slate-600">•</span>
                  <span>Deductions: <strong className="text-rose-400 font-mono font-bold">-QAR {selectedPayslipPayroll.deductionsTotal.toFixed(2)}</strong></span>
                  <span className="text-slate-600">•</span>
                  <span className="bg-emerald-950/80 border border-emerald-500/40 px-2.5 py-1 rounded-lg text-emerald-300 font-bold inline-flex items-center space-x-1">
                    <span>Net Pay:</span>
                    <span className="font-mono text-emerald-300 font-black text-sm">QAR {selectedPayslipPayroll.netPayable.toFixed(2)}</span>
                  </span>
                </div>

                {selectedPayslipPayroll.adj.deductionNotes && (
                  <p className="text-[11px] text-slate-400 font-mono italic">
                    ℹ️ Payroll Notes: {selectedPayslipPayroll.adj.deductionNotes}
                  </p>
                )}
              </div>

              <div className="flex items-center space-x-2 w-full lg:w-auto flex-wrap">
                <button
                  type="button"
                  onClick={() => { setPreviewPayslipMonth(selectedPayslipMonth); setPreviewPayslipYear(selectedPayslipYear); }}
                  className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 rounded-xl font-bold text-xs flex items-center justify-center space-x-1.5 transition"
                  title="Preview Statement on-screen"
                >
                  <Eye className="w-4 h-4 text-cyan-400" />
                  <span>Preview</span>
                </button>

                <button
                  type="button"
                  onClick={() => handlePrintPayslip(selectedPayslipMonth, selectedPayslipYear)}
                  className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl font-bold text-xs flex items-center justify-center space-x-1.5 transition"
                >
                  <Printer className="w-4 h-4 text-slate-400" />
                  <span>Print View</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDownloadPayslip(selectedPayslipMonth, selectedPayslipYear)}
                  className="flex-1 lg:flex-none px-5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl font-bold text-xs flex items-center justify-center space-x-2 shadow-lg shadow-emerald-600/30 transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download {selectedPayslipMonth} PDF Payslip</span>
                </button>
              </div>
            </div>
          </div>

          {/* Download Recent Monthly Payslips */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="font-bold text-white text-base">Monthly Payslip Archive</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Direct one-click PDF downloads and previews linked to actual monthly payroll ledger records.
                </p>
              </div>
              <span className="text-xs text-slate-400 font-mono">
                Company: {company.name}
              </span>
            </div>

            <div className="space-y-3">
              {[
                { month: currentSysMonth, year: currentSysYear, status: 'Processed & Disbursed via WPS', date: `28/${String(new Date().getMonth() + 1).padStart(2, '0')}/${currentSysYear}` },
                { month: prevSysMonth, year: prevSysYear, status: 'Paid via WPS', date: `28/${String(prevDateObj.getMonth() + 1).padStart(2, '0')}/${prevSysYear}` },
                { month: 'August', year: 2026, status: 'Paid via WPS', date: '28/08/2026' },
                { month: 'July', year: 2026, status: 'Paid via WPS', date: '28/07/2026' },
                { month: 'June', year: 2026, status: 'Paid via WPS', date: '28/06/2026' }
              ].filter((item, idx, self) => self.findIndex(t => t.month === item.month && t.year === item.year) === idx).map(item => {
                const itemCalc = getPayrollDataForMonth(item.month, item.year);
                return (
                  <div
                    key={`${item.month}-${item.year}`}
                    className="p-4 bg-slate-950 border border-slate-800 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center space-x-3.5">
                      <div className="w-10 h-10 rounded-xl bg-cyan-500/15 text-cyan-400 flex items-center justify-center font-bold">
                        <FileSpreadsheet className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center space-x-2">
                          <h4 className="font-bold text-white text-sm">
                            Salary Statement — {item.month} {item.year}
                          </h4>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${
                            itemCalc.adj.paymentStatus === 'Paid'
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              : 'bg-blue-500/20 text-blue-300 border-blue-500/40'
                          }`}>
                            {itemCalc.adj.paymentStatus || 'Paid via WPS'}
                          </span>
                        </div>
                        <p className="text-slate-400 text-[11px] font-mono mt-0.5">
                          Disbursed on: {itemCalc.adj.paymentDate || item.date} • Gross: <strong className="text-slate-200">QAR {itemCalc.grossPayable.toFixed(2)}</strong> • Net Transferred: <strong className="text-emerald-400 font-bold">QAR {itemCalc.netPayable.toFixed(2)}</strong>
                          {itemCalc.adj.unpaidDays > 0 && <span className="text-rose-400"> ({itemCalc.adj.unpaidDays}d unpaid)</span>}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center space-x-2 w-full sm:w-auto justify-end flex-wrap">
                      <button
                        type="button"
                        onClick={() => { setPreviewPayslipMonth(item.month); setPreviewPayslipYear(item.year); }}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 rounded-xl font-bold flex items-center space-x-1.5 transition text-xs"
                        title="View statement on-screen"
                      >
                        <Eye className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Preview</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handlePrintPayslip(item.month, item.year)}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl font-bold flex items-center space-x-1.5 transition text-xs"
                        title="Open printable slip view"
                      >
                        <Printer className="w-3.5 h-3.5 text-slate-400" />
                        <span>Print</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDownloadPayslip(item.month, item.year)}
                        className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold flex items-center space-x-1.5 transition shadow cursor-pointer text-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download PDF</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

          </div>

        </div>
      )}

      {/* --- TAB 7: DISCIPLINARY & WARNINGS --- */}
      {activePortalTab === 'disciplinary' && (
        <div className="space-y-6 animate-in fade-in duration-200">
          
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div>
              <span className="text-[11px] bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2.5 py-0.5 rounded-full font-bold">
                Qatar Labour Law Article 61 & 62 Governance
              </span>
              <h2 className="text-xl font-black text-white tracking-tight mt-1">
                Disciplinary Records & Official Warning Notices
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Official notices issued pursuant to disciplinary bylaws approved by the Ministry of Labour.
              </p>
            </div>

            <div className="bg-slate-950/80 p-3.5 rounded-xl border border-slate-800 text-right">
              <span className="text-[10px] text-slate-500 block uppercase font-bold">Notice Count</span>
              <span className="text-xl font-black text-white font-mono">
                {myDisciplinaryRecords.length}
              </span>
            </div>
          </div>

          {myDisciplinaryRecords.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-10 text-center space-y-4 shadow-xl">
              <div className="w-16 h-16 rounded-3xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center mx-auto border border-emerald-500/30 shadow-lg shadow-emerald-500/20">
                <ShieldCheck className="w-8 h-8" />
              </div>

              <div>
                <h3 className="text-lg font-black text-white">Clean Employment Record</h3>
                <p className="text-xs text-slate-300 max-w-md mx-auto mt-1">
                  There are no disciplinary actions, show-cause notices, or written warnings registered on your personnel file. Your record with <strong>{company.name}</strong> is in exemplary standing.
                </p>
              </div>

              <div className="inline-flex items-center space-x-2 px-3 py-1.5 bg-emerald-950/50 border border-emerald-500/40 rounded-full text-xs text-emerald-300 font-mono">
                <Check className="w-3.5 h-3.5" />
                <span>Zero Infractions • Code of Conduct Compliant</span>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {myDisciplinaryRecords.map(rec => (
                <div
                  key={rec.id}
                  className="bg-slate-900 border border-rose-500/40 rounded-2xl p-6 shadow-xl space-y-4"
                >
                  <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b border-slate-850 pb-3">
                    <div className="flex items-center space-x-2">
                      <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
                      <h4 className="font-bold text-white text-base">{rec.type}</h4>
                      <span className="text-[10px] bg-rose-500/20 text-rose-300 border border-rose-500/40 px-2 py-0.5 rounded-full font-bold">
                        Severity: {rec.severity}
                      </span>
                    </div>

                    <span className="font-mono text-slate-400 text-xs">
                      Issue Date: {rec.issueDate}
                    </span>
                  </div>

                  <div className="space-y-2 text-xs">
                    <div>
                      <span className="text-slate-400 block text-[11px] font-semibold">Subject:</span>
                      <span className="text-white font-bold text-sm">{rec.subject}</span>
                    </div>

                    <div>
                      <span className="text-slate-400 block text-[11px] font-semibold">Details of Incident:</span>
                      <p className="text-slate-200 bg-slate-950 p-3 rounded-xl border border-slate-800 leading-relaxed">
                        {rec.details}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                      <div>
                        <span className="text-slate-500 text-[10px] block">Incident Date & Location:</span>
                        <span className="font-mono text-slate-300">{rec.incidentDate} • {rec.incidentLocation || 'Job Site'}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 text-[10px] block">Statutory Reference:</span>
                        <span className="font-mono text-amber-300">{rec.qatarLabourLawArticle}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 text-[10px] block">Issued Authority:</span>
                        <span className="text-slate-300">{rec.issuedBy}</span>
                      </div>
                    </div>

                    {rec.actionTaken && (
                      <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-200">
                        <span className="font-bold block">Corrective Action Taken:</span>
                        <p className="mt-0.5">{rec.actionTaken}</p>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-between pt-3 border-t border-slate-800">
                    <span className="text-[11px] text-slate-400">
                      Status: <strong className={rec.status === 'Acknowledged' ? 'text-emerald-400' : 'text-rose-400'}>{rec.status}</strong>
                    </span>

                    {rec.status !== 'Acknowledged' && (
                      <button
                        type="button"
                        onClick={() => {
                          setAcknowledgedNotices(prev => ({ ...prev, [rec.id]: true }));
                        }}
                        className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
                      >
                        <Check className="w-4 h-4" />
                        <span>Acknowledge Receipt of Notice</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

        </div>
      )}

      {/* --- TAB 8: DEPARTMENT PETTY CASH STATEMENTS --- */}
      {activePortalTab === 'petty-cash' && (
        userDept === 'Human Resources' && !canViewHrPettyCash ? (
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-8 text-center max-w-2xl mx-auto space-y-4 shadow-xl animate-in fade-in duration-200">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-400 flex items-center justify-center mx-auto">
              <ShieldAlert className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-white">HR Department Petty Cash - Access Restricted</h3>
              <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                Under enterprise financial governance policies, HR Department Petty Cash is confidential and strictly visible only for authorized personnel:
              </p>
              <div className="mt-3 flex flex-wrap justify-center gap-1.5 max-w-lg mx-auto">
                {['Super Admin', 'Accountant', 'Finance', 'Management', 'General Manager', 'HR Manager', 'HR Department'].map(r => (
                  <span key={r} className="text-[11px] bg-slate-800 text-cyan-300 border border-slate-700 px-2.5 py-1 rounded-lg font-semibold">
                    {r}
                  </span>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6 animate-in fade-in duration-200">
            {/* 1. Header Banner & Actions */}
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-5 sm:p-6 shadow-xl flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
            <div className="flex items-start space-x-3.5">
              <div className="p-3 bg-gradient-to-br from-amber-500/20 to-amber-600/10 border border-amber-500/30 rounded-2xl text-amber-400 shrink-0 shadow-inner">
                <Landmark className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-bold text-white tracking-tight">
                    Petty Cash Statement
                  </h2>
                  <span className="text-xs bg-amber-500/20 text-amber-300 border border-amber-500/30 px-2.5 py-0.5 rounded-full font-semibold">
                    {currentDeptStatement?.department || activePortalTargetDept}
                  </span>
                  {canViewAllPettyCash && (
                    <span className="text-[11px] bg-sky-500/15 text-sky-300 border border-sky-500/30 px-2.5 py-0.5 rounded-full font-semibold">
                      All Users &amp; Departments
                    </span>
                  )}
                  {currentDeptStatement && (
                    <span className={`text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full border ${
                      currentDeptStatement.status === 'Closed'
                        ? 'bg-emerald-950/60 text-emerald-400 border-emerald-500/30'
                        : currentDeptStatement.status === 'Pending GM Approval'
                          ? 'bg-sky-950/60 text-sky-400 border-sky-500/30 animate-pulse'
                          : currentDeptStatement.status === 'Pending Finance Approval'
                            ? 'bg-purple-950/60 text-purple-400 border-purple-500/30 animate-pulse'
                            : currentDeptStatement.status === 'Revision Requested'
                              ? 'bg-rose-950/60 text-rose-400 border-rose-500/30'
                              : 'bg-amber-950/60 text-amber-400 border-amber-500/30'
                    }`}>
                      {currentDeptStatement.status}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-400">
                  Logged-in session: <strong>{currentUser.name}</strong> • Role: <strong>{currentRole}</strong> • Dept: <strong>{userDept}</strong>
                  {currentDeptStatement?.preparedBy ? ` • Custodian: ${currentDeptStatement.preparedBy}` : ''}
                </p>
                <div className="flex items-center space-x-2 pt-0.5">
                  {canEditDeptPettyCash ? (
                    <span className="inline-flex items-center space-x-1 text-[11px] font-semibold text-emerald-400 bg-emerald-950/50 border border-emerald-500/30 px-2.5 py-0.5 rounded-lg">
                      <Check className="w-3 h-3" />
                      <span>Authorized Custodian (Create & Edit Privileges)</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center space-x-1 text-[11px] font-semibold text-sky-300 bg-sky-950/50 border border-sky-500/30 px-2.5 py-0.5 rounded-lg">
                      <Eye className="w-3 h-3" />
                      <span>View-Only Access Mode</span>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Top Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-start lg:justify-end">
              {/* Create Statement for Logged-in Department */}
              <button
                type="button"
                onClick={() => {
                  const sorted = [...userDeptStatements].sort((a, b) => (b.year * 12 + b.month) - (a.year * 12 + a.month));
                  if (sorted.length > 0) {
                    setNewStmtOpeningBalance(sorted[0].closingBalance);
                    let nm = sorted[0].month + 1;
                    let ny = sorted[0].year;
                    if (nm > 12) {
                      nm = 1;
                      ny += 1;
                    }
                    setNewStmtMonth(nm);
                    setNewStmtYear(ny);
                  } else {
                    setNewStmtOpeningBalance(0);
                    const now = new Date();
                    setNewStmtMonth(now.getMonth() + 1);
                    setNewStmtYear(now.getFullYear());
                  }
                  setShowCreateStatementModal(true);
                }}
                className="bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-bold px-3.5 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 shadow-md shadow-amber-500/20 cursor-pointer"
                title="Create a new monthly petty cash statement for your department"
              >
                <Plus className="w-4 h-4 stroke-[2.5]" />
                <span>+ Create New Statement</span>
              </button>

              {currentDeptStatement && canEditDeptPettyCash && (currentDeptStatement.status === 'Open' || currentDeptStatement.status === 'Draft' || currentDeptStatement.status === 'Revision Requested') && (
                <button
                  type="button"
                  onClick={() => {
                    setEntryError(null);
                    setEntryParticulars('');
                    setEntryAmount('');
                    setEntryVoucherNo('');
                    setEntryNotes('');
                    setShowAddPettyEntryModal(true);
                  }}
                  className="bg-slate-800 hover:bg-slate-700 text-white font-bold px-3.5 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 border border-slate-700 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ Add Entry</span>
                </button>
              )}

              {currentDeptStatement && (canEditDeptPettyCash || canSubmitDeptPettyCash) && (currentDeptStatement.status === 'Open' || currentDeptStatement.status === 'Draft' || currentDeptStatement.status === 'Revision Requested') && (
                <button
                  type="button"
                  onClick={() => {
                    setPortalSubmitNotes(`Petty cash statement for ${userDept} (${currentDeptStatement.periodLabel}) ready for review. Total payments QAR ${currentDeptStatement.totalPayments.toFixed(2)}, closing balance QAR ${currentDeptStatement.closingBalance.toFixed(2)}.`);
                    setShowSubmitStatementModal(true);
                  }}
                  className="bg-gradient-to-r from-cyan-600 to-sky-600 hover:from-cyan-500 hover:to-sky-500 text-white font-bold px-4 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 shadow-md shadow-cyan-900/40 cursor-pointer"
                  title="Submit monthly statement to General Manager or Management for review & approval"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Submit for Approval</span>
                </button>
              )}

              {currentDeptStatement && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowDeptPettyPreviewModal(true)}
                    className="bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 font-bold px-3 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 border border-cyan-500/40 cursor-pointer"
                    title="View Actual Official Statement Preview"
                  >
                    <Eye className="w-4 h-4 text-cyan-300" />
                    <span>Statement Preview</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openPettyCashPrintWindow(currentDeptStatement)}
                    className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold px-3 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 border border-slate-700 cursor-pointer"
                    title="Print Statement"
                  >
                    <Printer className="w-4 h-4 text-amber-400" />
                    <span className="hidden sm:inline">Print</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => downloadPettyCashPDF(currentDeptStatement)}
                    className="group bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold px-3 py-2 rounded-xl text-xs transition flex items-center space-x-1.5 border border-slate-700 cursor-pointer"
                    title="Download Official PDF"
                  >
                    <PdfDownloadIcon size={16} />
                    <span className="hidden sm:inline">PDF</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 2. Department Filter (for Super Admin, Admin & Accounts) + Month Selector Pills */}
          {canViewAllPettyCash && portalPettyCashDeptOptions.length > 1 && (
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl px-4 py-2.5 flex items-center gap-2 flex-wrap">
              <span className="text-[11px] text-slate-400 font-bold uppercase tracking-wider flex items-center gap-1.5 mr-1">
                <Building2 className="w-3.5 h-3.5 text-cyan-400" />
                <span>Department / User Ledger:</span>
              </span>
              <button
                type="button"
                onClick={() => setPortalPettyCashDeptFilter('ALL')}
                className={`px-3 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                  portalPettyCashDeptFilter === 'ALL'
                    ? 'bg-cyan-500 text-slate-950 border-cyan-400 shadow-sm'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                }`}
              >
                All ({allVisiblePortalStatements.length})
              </button>
              {portalPettyCashDeptOptions.map(dept => {
                const count = allVisiblePortalStatements.filter(
                  s => normalizeDepartment(s.department, 'Human Resources') === dept
                ).length;
                const isActiveDept = portalPettyCashDeptFilter === dept;
                return (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => setPortalPettyCashDeptFilter(dept)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold border transition cursor-pointer ${
                      isActiveDept
                        ? 'bg-cyan-500 text-slate-950 border-cyan-400 shadow-sm'
                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    {dept} ({count})
                  </button>
                );
              })}
            </div>
          )}

          {userDeptStatements.length > 0 ? (
            <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-thin">
              <span className="text-xs text-slate-400 font-semibold uppercase tracking-wider shrink-0 mr-1 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Monthly Statements:</span>
              </span>
              {userDeptStatements.map(stmt => {
                const isSelected = currentDeptStatement?.id === stmt.id;
                const showDeptPrefix = canViewAllPettyCash && portalPettyCashDeptFilter === 'ALL' && portalPettyCashDeptOptions.length > 1;
                return (
                  <button
                    key={stmt.id}
                    type="button"
                    onClick={() => setSelectedDeptStatementId(stmt.id)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-2 shrink-0 border cursor-pointer ${
                      isSelected
                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-md shadow-amber-500/25'
                        : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-800 hover:border-slate-700'
                    }`}
                  >
                    {showDeptPrefix && (
                      <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold shrink-0 ${
                        isSelected ? 'bg-slate-950/20 text-slate-950' : 'bg-slate-800 text-cyan-300'
                      }`}>
                        {stmt.department}
                      </span>
                    )}
                    <span className="shrink-0">{stmt.periodLabel}</span>
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono shrink-0 ${
                      isSelected
                        ? 'bg-slate-950 text-amber-300'
                        : 'bg-slate-800 text-slate-400'
                    }`}>
                      {stmt.status}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="bg-slate-900/60 border border-dashed border-slate-800 rounded-2xl p-6 text-center space-y-3">
              <Landmark className="w-8 h-8 text-slate-600 mx-auto" />
              <div>
                <p className="text-sm font-bold text-slate-300">No Petty Cash Statements Recorded for {activePortalTargetDept}</p>
                <p className="text-xs text-slate-500 mt-1">
                  You can initialize and manage your departmental petty cash statement directly from this dashboard.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNewStmtOpeningBalance(0);
                  const now = new Date();
                  setNewStmtMonth(now.getMonth() + 1);
                  setNewStmtYear(now.getFullYear());
                  setShowCreateStatementModal(true);
                }}
                className="inline-flex items-center space-x-2 px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl font-bold text-xs shadow-md transition"
              >
                <Plus className="w-4 h-4" />
                <span>Initialize {activePortalTargetDept} Ledger</span>
              </button>
            </div>
          )}

          {currentDeptStatement && (
            <>
              {/* 3. Workflow Progress Stepper (4 Steps) */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg">
                <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-3">
                  <span className="uppercase tracking-wider flex items-center space-x-1.5 text-slate-300">
                    <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Monthly Approval Workflow</span>
                  </span>
                  <span className="text-[11px] font-mono text-cyan-300">
                    Period: {currentDeptStatement.periodLabel}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                  {/* Step 1: Preparation */}
                  <div className={`p-2.5 rounded-xl border flex items-center space-x-2.5 ${
                    currentDeptStatement.status === 'Open' || currentDeptStatement.status === 'Draft' || currentDeptStatement.status === 'Revision Requested'
                      ? 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                      : 'bg-slate-950/60 border-emerald-500/30 text-emerald-400'
                  }`}>
                    <div className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                      currentDeptStatement.status === 'Open' || currentDeptStatement.status === 'Draft' || currentDeptStatement.status === 'Revision Requested'
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-emerald-500 text-slate-950'
                    }`}>
                      1
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-xs truncate">Preparation</p>
                      <p className="text-[10px] text-slate-400 truncate">{currentDeptStatement.preparedBy || currentUser.name}</p>
                    </div>
                  </div>

                  {/* Step 2: GM Review */}
                  <div className={`p-2.5 rounded-xl border flex items-center space-x-2.5 ${
                    currentDeptStatement.status === 'Pending GM Approval'
                      ? 'bg-sky-500/15 border-sky-500/50 text-sky-200 animate-pulse'
                      : currentDeptStatement.gmApprovedAt || currentDeptStatement.status === 'Pending Finance Approval' || currentDeptStatement.status === 'Closed'
                        ? 'bg-slate-950/60 border-emerald-500/30 text-emerald-400'
                        : 'bg-slate-950/40 border-slate-800 text-slate-500'
                  }`}>
                    <div className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                      currentDeptStatement.status === 'Pending GM Approval'
                        ? 'bg-sky-400 text-slate-950 font-black'
                        : currentDeptStatement.gmApprovedAt || currentDeptStatement.status === 'Pending Finance Approval' || currentDeptStatement.status === 'Closed'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-400'
                    }`}>
                      2
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-xs truncate">GM Review</p>
                      <p className="text-[10px] text-slate-400 truncate">{currentDeptStatement.gmApprovedBy || 'General Manager'}</p>
                    </div>
                  </div>

                  {/* Step 3: Finance Verification */}
                  <div className={`p-2.5 rounded-xl border flex items-center space-x-2.5 ${
                    currentDeptStatement.status === 'Pending Finance Approval'
                      ? 'bg-purple-500/15 border-purple-500/50 text-purple-200 animate-pulse'
                      : currentDeptStatement.financeApprovedAt || currentDeptStatement.status === 'Closed'
                        ? 'bg-slate-950/60 border-emerald-500/30 text-emerald-400'
                        : 'bg-slate-950/40 border-slate-800 text-slate-500'
                  }`}>
                    <div className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                      currentDeptStatement.status === 'Pending Finance Approval'
                        ? 'bg-purple-400 text-slate-950 font-black'
                        : currentDeptStatement.financeApprovedAt || currentDeptStatement.status === 'Closed'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-slate-800 text-slate-400'
                    }`}>
                      3
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-xs truncate">Finance Audit</p>
                      <p className="text-[10px] text-slate-400 truncate">{currentDeptStatement.financeApprovedBy || 'Accountant'}</p>
                    </div>
                  </div>

                  {/* Step 4: Closed & Rolled Over */}
                  <div className={`p-2.5 rounded-xl border flex items-center space-x-2.5 ${
                    currentDeptStatement.status === 'Closed'
                      ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                      : 'bg-slate-950/40 border-slate-800 text-slate-500'
                  }`}>
                    <div className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                      currentDeptStatement.status === 'Closed'
                        ? 'bg-emerald-400 text-slate-950 font-black'
                        : 'bg-slate-800 text-slate-400'
                    }`}>
                      4
                    </div>
                    <div className="min-w-0">
                      <p className="font-bold text-xs truncate">Rolled Over</p>
                      <p className="text-[10px] text-slate-400 truncate font-mono">QAR {currentDeptStatement.closingBalance.toFixed(2)}</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* 4. Contextual Status Banners */}
              {currentDeptStatement.status === 'Pending GM Approval' && (
                <div className="bg-sky-950/40 border border-sky-500/40 rounded-2xl p-4 shadow-lg flex items-start space-x-3 text-xs">
                  <Clock className="w-5 h-5 text-sky-400 shrink-0 mt-0.5 animate-pulse" />
                  <div className="space-y-1">
                    <p className="font-bold text-sky-200">
                      Statement Submitted — Awaiting General Manager Review & Approval
                    </p>
                    <p className="text-slate-300">
                      Submitted by <strong>{currentDeptStatement.submittedBy || currentDeptStatement.preparedBy}</strong>
                      {currentDeptStatement.submittedAt ? ` on ${new Date(currentDeptStatement.submittedAt).toLocaleDateString('en-GB')}` : ''}
                      {currentDeptStatement.submissionNotes ? ` • "${currentDeptStatement.submissionNotes}"` : ''}
                    </p>
                    <p className="text-slate-400 text-[11px]">
                      Ledger is locked while under review. Once reviewed by the General Manager, it will route to Finance for final verification and balance rollover.
                    </p>
                  </div>
                </div>
              )}

              {currentDeptStatement.status === 'Pending Finance Approval' && (
                <div className="bg-purple-950/40 border border-purple-500/40 rounded-2xl p-4 shadow-lg flex items-start space-x-3 text-xs">
                  <ShieldCheck className="w-5 h-5 text-purple-400 shrink-0 mt-0.5 animate-pulse" />
                  <div className="space-y-1">
                    <p className="font-bold text-purple-200">
                      Approved by General Manager — In Audit with Accounts & Finance
                    </p>
                    <p className="text-slate-300">
                      GM Approval: <strong>{currentDeptStatement.gmApprovedBy || 'General Manager'}</strong>
                      {currentDeptStatement.gmComments ? ` • "${currentDeptStatement.gmComments}"` : ''}
                    </p>
                    <p className="text-slate-400 text-[11px]">
                      Finance is verifying disbursement receipts. Upon final closure, the closing balance will roll over to next month's opening balance.
                    </p>
                  </div>
                </div>
              )}

              {currentDeptStatement.status === 'Revision Requested' && (
                <div className="bg-amber-950/40 border border-amber-500/40 rounded-2xl p-4 shadow-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                  <div className="flex items-start space-x-3">
                    <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-amber-300">Revision Requested by Reviewer</p>
                      <p className="text-slate-200 mt-0.5">{currentDeptStatement.revisionNotes || 'Please correct voucher discrepancies.'}</p>
                      <p className="text-slate-400 text-[11px] mt-0.5">The statement is unlocked. Correct the entries and click Resubmit for Approval.</p>
                    </div>
                  </div>
                  {(canEditDeptPettyCash || canSubmitDeptPettyCash) && (
                    <button
                      type="button"
                      onClick={() => {
                        setPortalSubmitNotes(`Resubmitting revised petty cash statement for ${userDept} (${currentDeptStatement.periodLabel}).`);
                        setShowSubmitStatementModal(true);
                      }}
                      className="px-3.5 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded-xl text-xs flex items-center space-x-1.5 shrink-0 shadow cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Resubmit for Approval</span>
                    </button>
                  )}
                </div>
              )}

              {/* Live Dynamic Auto-Sync Info Pill */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-4 py-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center space-x-2 text-slate-400">
                  <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    <strong>Dynamic Balance Roll-over Active:</strong> Closing balance of{' '}
                    <strong className="text-white font-mono">QAR {currentDeptStatement.closingBalance.toFixed(2)}</strong> syncs automatically as the opening balance for next month. Modifying prior months recalculates all subsequent statements in real time.
                  </span>
                </div>
                <span className="text-[10px] font-mono font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-500/30 px-2.5 py-0.5 rounded-full shrink-0">
                  ✓ Cascading Auto-Sync Engine
                </span>
              </div>

              {/* 5. Metric Summary Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                  <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                    <span>Opening Balance</span>
                    <Clock className="w-4 h-4 text-slate-400" />
                  </div>
                  <div className="mt-2 text-lg sm:text-xl font-bold font-mono text-white">
                    QAR {currentDeptStatement.openingBalance.toFixed(2)}
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1">Carried forward from prior month</p>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                  <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                    <span>Total Receipts</span>
                    <DollarSign className="w-4 h-4 text-emerald-400" />
                  </div>
                  <div className="mt-2 text-lg sm:text-xl font-bold font-mono text-emerald-400">
                    QAR {currentDeptStatement.totalReceipts.toFixed(2)}
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1">Replenishments & reimbursements</p>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                  <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                    <span>Total Payments</span>
                    <ArrowUpRight className="w-4 h-4 text-rose-400" />
                  </div>
                  <div className="mt-2 text-lg sm:text-xl font-bold font-mono text-rose-400">
                    QAR {currentDeptStatement.totalPayments.toFixed(2)}
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1">Vouchers disbursed this month</p>
                </div>

                <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
                  <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                    <span>Closing Balance</span>
                    <Wallet className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className={`mt-2 text-lg sm:text-xl font-bold font-mono ${
                    currentDeptStatement.closingBalance >= 0 ? 'text-amber-300' : 'text-rose-400'
                  }`}>
                    QAR {currentDeptStatement.closingBalance.toFixed(2)}
                  </div>
                  <p className="text-[10px] text-slate-500 mt-1">Rolls to next month opening balance</p>
                </div>
              </div>

              {/* 6. Statement Ledger Table */}
              <div className="bg-slate-900 border border-slate-800 rounded-3xl overflow-x-clip shadow-xl">
                <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center space-x-2">
                    <History className="w-4 h-4 text-amber-400" />
                    <h3 className="font-bold text-white text-sm">
                      Transactions Ledger — {currentDeptStatement.periodLabel}
                    </h3>
                    <span className="text-xs text-slate-400 font-mono">
                      ({currentDeptStatement.transactions.length} entries)
                    </span>
                  </div>

                  {canEditDeptPettyCash && (currentDeptStatement.status === 'Open' || currentDeptStatement.status === 'Draft' || currentDeptStatement.status === 'Revision Requested') && (
                    <button
                      type="button"
                      onClick={() => {
                        setEntryError(null);
                        setEntryParticulars('');
                        setEntryAmount('');
                        setEntryVoucherNo('');
                        setEntryNotes('');
                        setShowAddPettyEntryModal(true);
                      }}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs transition flex items-center space-x-1 shadow cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Entry</span>
                    </button>
                  )}
                </div>

                <div className="px-4 lg:hidden py-2 bg-slate-950/60 border-b border-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-cyan-300/90 font-medium">
                  <div className="flex items-center gap-2">
                    <span>Official Ledger Statement</span>
                    <span className="text-slate-400">• Swipe &larr; / &rarr;</span>
                  </div>
                  <button
                    type="button"
                    data-compact="true"
                    onClick={() => setShowDeptPettyPreviewModal(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 font-bold text-[11px] hover:bg-cyan-500/30 transition cursor-pointer"
                  >
                    <Eye className="w-3 h-3 text-cyan-300 shrink-0" />
                    <span>Actual Statement Preview</span>
                  </button>
                </div>

                <div className="w-full max-w-full overflow-x-auto touch-pan-x">
                  <table className="w-[980px] min-w-full lg:w-full text-xs text-left border-collapse table-auto lg:table-fixed">
                    <thead className="bg-slate-950/70 text-slate-400 font-semibold uppercase tracking-wider border-b border-slate-800">
                      <tr>
                        <th className="px-3 py-3 text-center w-[48px] min-w-[48px] whitespace-nowrap">#</th>
                        <th className="px-3.5 py-3 w-[108px] min-w-[108px] whitespace-nowrap">Date</th>
                        <th className="px-3.5 py-3 w-[156px] min-w-[156px] whitespace-nowrap">Head of Account</th>
                        <th className="px-4 py-3 w-[280px] min-w-[280px] lg:w-auto whitespace-nowrap">Particulars / Description</th>
                        <th className="px-3.5 py-3 text-right w-[108px] min-w-[108px] whitespace-nowrap">Receipt (QAR)</th>
                        <th className="px-3.5 py-3 text-right w-[108px] min-w-[108px] whitespace-nowrap">Payment (QAR)</th>
                        <th className="px-3.5 py-3 text-right w-[116px] min-w-[116px] whitespace-nowrap">Balance (QAR)</th>
                        <th className="px-3.5 py-3 w-[106px] min-w-[106px] whitespace-nowrap">Voucher No</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60 font-medium">
                      {currentDeptStatement.transactions.map((tx, idx) => {
                        const isOpening = tx.hoa === 'Opening' || /opening/i.test(tx.particulars || '');
                        return (
                          <tr
                            key={tx.id || idx}
                            className={`hover:bg-slate-800/40 transition ${
                              isOpening ? 'bg-amber-500/5 text-amber-200' : 'text-slate-200'
                            }`}
                          >
                            <td className="px-3 py-3 w-[48px] min-w-[48px] text-center text-slate-500 font-mono text-[11px] whitespace-nowrap">{idx + 1}</td>
                            <td className="px-3.5 py-3 w-[108px] min-w-[108px] font-mono text-slate-300 whitespace-nowrap">{tx.date}</td>
                            <td className="px-3.5 py-3 w-[156px] min-w-[156px] whitespace-normal break-words">
                              <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${
                                isOpening 
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                  : tx.receiptAmount > 0
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-slate-800 text-slate-300'
                              }`}>
                                {tx.hoa}
                              </span>
                            </td>
                            <td className="px-4 py-3 w-[280px] min-w-[280px] lg:w-auto">
                              <p className="font-semibold break-words whitespace-normal leading-relaxed">{tx.particulars}</p>
                              {tx.notes && <p className="text-[10px] text-slate-400 mt-0.5 break-words whitespace-normal">{tx.notes}</p>}
                            </td>
                            <td className="px-3.5 py-3 w-[108px] min-w-[108px] text-right font-mono text-emerald-400 whitespace-nowrap">
                              {tx.receiptAmount > 0 ? tx.receiptAmount.toFixed(2) : '-'}
                            </td>
                            <td className="px-3.5 py-3 w-[108px] min-w-[108px] text-right font-mono text-rose-400 whitespace-nowrap">
                              {tx.paymentAmount > 0 ? tx.paymentAmount.toFixed(2) : '-'}
                            </td>
                            <td className="px-3.5 py-3 w-[116px] min-w-[116px] text-right font-mono font-bold text-white whitespace-nowrap">
                              {tx.balance.toFixed(2)}
                            </td>
                            <td className="px-3.5 py-3 w-[106px] min-w-[106px] font-mono text-slate-400 text-[11px] whitespace-nowrap">
                              {tx.voucherNo || '-'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-slate-950 font-bold border-t border-slate-800 text-slate-200">
                      <tr>
                        <td colSpan={4} className="px-4 py-3 text-right text-xs uppercase tracking-wider text-slate-400 whitespace-nowrap">
                          Total Period Summary (QAR):
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono text-emerald-400 text-sm whitespace-nowrap">
                          {currentDeptStatement.totalReceipts.toFixed(2)}
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono text-rose-400 text-sm whitespace-nowrap">
                          {currentDeptStatement.totalPayments.toFixed(2)}
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono text-amber-300 text-sm whitespace-nowrap">
                          {currentDeptStatement.closingBalance.toFixed(2)}
                        </td>
                        <td></td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* MODAL 1: CREATE NEW STATEMENT */}
          {showCreateStatementModal && (
            <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
              <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-md p-6 shadow-2xl text-slate-100 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div className="flex items-center space-x-2 text-amber-400">
                    <Landmark className="w-5 h-5" />
                    <h3 className="font-bold text-base text-white">Create Department Statement</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCreateStatementModal(false)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleCreateStatementSubmit} className="space-y-4 text-xs">
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Department</label>
                    <input
                      type="text"
                      disabled
                      value={userDept}
                      className="w-full bg-slate-950/70 border border-slate-800 rounded-xl px-3.5 py-2.5 text-slate-300 font-bold"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">Auto-assigned to your session's department</p>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Statement Month</label>
                      <select
                        value={newStmtMonth}
                        onChange={(e) => setNewStmtMonth(parseInt(e.target.value, 10))}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
                      >
                        {MONTH_NAMES.slice(1).map((m, idx) => (
                          <option key={idx + 1} value={idx + 1}>{m}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Year</label>
                      <input
                        type="number"
                        value={newStmtYear}
                        onChange={(e) => setNewStmtYear(parseInt(e.target.value, 10) || 2026)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Opening Balance (QAR)</label>
                    <input
                      type="number"
                      step="0.01"
                      value={newStmtOpeningBalance}
                      onChange={(e) => setNewStmtOpeningBalance(parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-slate-200 font-mono font-bold"
                    />
                    <p className="text-[10px] text-emerald-400 mt-1">
                      Auto-synced from previous month's closing balance (dynamic roll-over).
                    </p>
                  </div>

                  <div className="p-3 bg-slate-950/60 rounded-xl border border-slate-800/80 text-[11px] text-slate-400 space-y-1">
                    <p><strong>Prepared By:</strong> {currentUser.name}</p>
                    <p><strong>Designation:</strong> {currentUser.designation || 'Department Custodian'}</p>
                  </div>

                  <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => setShowCreateStatementModal(false)}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-bold rounded-xl shadow-md cursor-pointer"
                    >
                      Initialize Statement
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* MODAL 2: ADD ENTRY */}
          {showAddPettyEntryModal && currentDeptStatement && (
            <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
              <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-lg p-6 shadow-2xl text-slate-100 space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div className="flex items-center space-x-2 text-amber-400">
                    <Plus className="w-5 h-5 stroke-[2.5]" />
                    <h3 className="font-bold text-base text-white">Add Petty Cash Entry</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddPettyEntryModal(false)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleAddPettyEntrySubmit} className="space-y-3.5 text-xs">
                  {entryError && (
                    <div className="p-3 bg-rose-500/15 border border-rose-500/40 rounded-xl text-rose-300">
                      {entryError}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Transaction Type</label>
                      <div className="flex space-x-2">
                        <button
                          type="button"
                          onClick={() => setEntryType('Payment')}
                          className={`flex-1 py-2 rounded-xl font-bold transition text-center border ${
                            entryType === 'Payment'
                              ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                              : 'bg-slate-950 text-slate-400 border-slate-800'
                          }`}
                        >
                          Expense / Payment
                        </button>
                        <button
                          type="button"
                          onClick={() => setEntryType('Receipt')}
                          className={`flex-1 py-2 rounded-xl font-bold transition text-center border ${
                            entryType === 'Receipt'
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              : 'bg-slate-950 text-slate-400 border-slate-800'
                          }`}
                        >
                          Receipt
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Date (DD/MM/YYYY)</label>
                      <input
                        type="text"
                        value={entryDate}
                        onChange={(e) => setEntryDate(e.target.value)}
                        placeholder="15/09/2026"
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Head of Account (HOA)</label>
                    <select
                      value={entryHoa}
                      onChange={(e) => setEntryHoa(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
                    >
                      {HOA_PRESETS.map((hoa) => (
                        <option key={hoa} value={hoa}>{hoa}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Particulars / Description</label>
                    <input
                      type="text"
                      value={entryParticulars}
                      onChange={(e) => setEntryParticulars(e.target.value)}
                      placeholder="e.g. Office Stationery purchase / Site Supplies / Fuel"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-slate-200"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Amount (QAR)</label>
                      <input
                        type="number"
                        step="any"
                        value={entryAmount}
                        onChange={(e) => setEntryAmount(e.target.value)}
                        placeholder="0.00 (positive, negative, or decimal)"
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-slate-200 font-mono font-bold"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Voucher No (Optional)</label>
                      <input
                        type="text"
                        value={entryVoucherNo}
                        onChange={(e) => setEntryVoucherNo(e.target.value)}
                        placeholder="PC-EXP-09-05"
                        className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Notes / Remarks</label>
                    <input
                      type="text"
                      value={entryNotes}
                      onChange={(e) => setEntryNotes(e.target.value)}
                      placeholder="Optional notes or invoice reference"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200"
                    />
                  </div>

                  <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => setShowAddPettyEntryModal(false)}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl shadow cursor-pointer"
                    >
                      Add Entry
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* MODAL 3: SUBMIT STATEMENT FOR GM / MANAGEMENT APPROVAL */}
          {showSubmitStatementModal && currentDeptStatement && (
            <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
              <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-lg p-6 shadow-2xl text-slate-100 space-y-4 animate-in fade-in zoom-in-95 duration-150">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div className="flex items-center space-x-2 text-cyan-400">
                    <Send className="w-5 h-5" />
                    <h3 className="font-bold text-base text-white">Submit Statement for Approval</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSubmitStatementModal(false)}
                    className="text-slate-400 hover:text-white"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleSubmitForGMApproval} className="space-y-4 text-xs">
                  <div className="p-3.5 bg-slate-950/80 border border-slate-800 rounded-2xl space-y-2">
                    <div className="grid grid-cols-2 gap-2 text-center font-mono">
                      <div className="bg-slate-900/90 p-2 rounded-xl border border-slate-800">
                        <p className="text-[10px] text-slate-400 font-sans">Total Payments</p>
                        <p className="text-xs font-bold text-rose-400 mt-0.5">QAR {currentDeptStatement.totalPayments.toFixed(2)}</p>
                      </div>
                      <div className="bg-slate-900/90 p-2 rounded-xl border border-slate-800">
                        <p className="text-[10px] text-emerald-400 font-sans">Closing Balance</p>
                        <p className="text-xs font-bold text-emerald-400 mt-0.5">QAR {currentDeptStatement.closingBalance.toFixed(2)}</p>
                      </div>
                    </div>
                  </div>

                  {/* Approver Target Selection */}
                  <div>
                    <label className="block text-slate-300 font-bold mb-2">
                      Submit For Approval To <span className="text-cyan-400">*</span>
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPortalTargetApprover('General Manager');
                          setPortalApproverName('General Manager');
                        }}
                        className={`p-3 rounded-2xl border text-left transition flex items-start space-x-2.5 cursor-pointer ${
                          portalTargetApprover === 'General Manager'
                            ? 'bg-sky-500/15 border-sky-500 text-white shadow-md shadow-sky-950/40 ring-1 ring-sky-500/50'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <div className={`p-1.5 rounded-lg mt-0.5 shrink-0 ${
                          portalTargetApprover === 'General Manager' ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                        }`}>
                          <UserCheck className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <p className="font-bold text-xs text-white">General Manager</p>
                          <p className="text-[10px] text-sky-300">General Manager (GM)</p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setPortalTargetApprover('Management');
                          setPortalApproverName('Executive Management');
                        }}
                        className={`p-3 rounded-2xl border text-left transition flex items-start space-x-2.5 cursor-pointer ${
                          portalTargetApprover === 'Management'
                            ? 'bg-purple-500/15 border-purple-500 text-white shadow-md shadow-purple-950/40 ring-1 ring-purple-500/50'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        <div className={`p-1.5 rounded-lg mt-0.5 shrink-0 ${
                          portalTargetApprover === 'Management' ? 'bg-purple-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                        }`}>
                          <Building2 className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <p className="font-bold text-xs text-white">Management</p>
                          <p className="text-[10px] text-purple-300">Executive Management</p>
                        </div>
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Designated Approver Name</label>
                    <input
                      type="text"
                      value={portalApproverName}
                      onChange={(e) => setPortalApproverName(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2 text-slate-200 focus:outline-none focus:border-cyan-400"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Submission Remarks / Notes</label>
                    <textarea
                      rows={3}
                      value={portalSubmitNotes}
                      onChange={(e) => setPortalSubmitNotes(e.target.value)}
                      placeholder="Add summary remarks for reviewer..."
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3.5 py-2.5 text-slate-200 focus:outline-none focus:border-cyan-400"
                    />
                  </div>

                  <p className="text-[11px] text-cyan-300/80 leading-relaxed bg-cyan-950/30 p-2.5 rounded-xl border border-cyan-500/20">
                    ℹ️ Submitting locks this statement and routes it for executive review, followed by Finance reconciliation and opening balance rollover.
                  </p>

                  <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
                    <button
                      type="button"
                      onClick={() => setShowSubmitStatementModal(false)}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 bg-gradient-to-r from-cyan-600 to-sky-600 hover:from-cyan-500 hover:to-sky-500 text-white font-bold rounded-xl shadow-lg cursor-pointer flex items-center space-x-2"
                    >
                      <Send className="w-4 h-4" />
                      <span>Submit for {portalTargetApprover === 'Management' ? 'Management' : 'GM'} Approval</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

        </div>
      ))}

      {/* APPROVED LEAVE SLIP MODAL */}
      {selectedSlipRequest && (
        <ApprovedLeaveApplicationSlipModal
          isOpen={!!selectedSlipRequest}
          onClose={() => setSelectedSlipRequest(null)}
          request={selectedSlipRequest}
          employee={emp}
        />
      )}

      {/* OFFICIAL INTERACTIVE PAYSLIP STATEMENT MODAL */}
      {previewPayslipMonth && previewPayslipYear && (() => {
        const modalCalc = getPayrollDataForMonth(previewPayslipMonth, previewPayslipYear);
        const totalCalDays = getDaysInMonth(previewPayslipMonth, previewPayslipYear);
        const daysPresent = modalCalc.workingDays;
        const unpaidDays = modalCalc.adj.unpaidDays || 0;
        const normalOtHrs = modalCalc.adj.normalOtHours !== undefined ? modalCalc.adj.normalOtHours : (modalCalc.adj.otHoursNormal || 0);
        const specialOtHrs = modalCalc.adj.specialOtHours !== undefined ? modalCalc.adj.specialOtHours : (modalCalc.adj.otHoursSpecial || 0);

        return (
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-50 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
            <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-3xl w-full p-5 sm:p-7 space-y-5 shadow-2xl relative my-6 text-slate-100">
              
              {/* Header Action Bar */}
              <div className="flex items-center justify-between border-b border-slate-800 pb-3 flex-wrap gap-2">
                <div className="flex items-center space-x-2">
                  <div className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-bold text-white text-base">
                      Official Salary Statement — {previewPayslipMonth} {previewPayslipYear}
                    </h3>
                    <p className="text-xs text-slate-400 font-mono">
                      QCB WPS Certified • State of Qatar
                    </p>
                  </div>
                </div>

                <div className="flex items-center space-x-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handlePrintPayslip(previewPayslipMonth, previewPayslipYear)}
                    className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl font-bold text-xs flex items-center space-x-1.5 transition"
                  >
                    <Printer className="w-4 h-4 text-slate-400" />
                    <span>Print</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadPayslip(previewPayslipMonth, previewPayslipYear)}
                    className="px-4 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white rounded-xl font-bold text-xs flex items-center space-x-1.5 transition shadow-lg shadow-emerald-600/25 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setPreviewPayslipMonth(null); setPreviewPayslipYear(null); }}
                    className="p-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/30 rounded-xl transition"
                    title="Close"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Boxed Official Printable Document */}
              <div className="bg-white text-black p-5 sm:p-7 rounded-xl border-2 border-black font-sans space-y-3 shadow-inner max-w-2xl mx-auto">
                
                {/* Document Header */}
                <div className="flex items-center justify-between pb-1">
                  <div className="w-[20%] flex justify-start">
                    <img
                      src={company.logoUrl || COMPANY_LOGO_URL}
                      alt={company.name}
                      className="max-h-12 max-w-[100px] object-contain"
                    />
                  </div>
                  <div className="w-[80%] text-center">
                    <h2 className="text-base sm:text-lg font-bold text-sky-700 leading-tight uppercase tracking-tight">
                      {company.name || DEFAULT_COMPANY_NAME_EN}
                    </h2>
                    <p className="text-[11px] text-black font-medium mt-0.5">
                      CR NUMBER: {company.crNumber || ''}, {company.address || ''}, Doha, Qatar
                    </p>
                    <p className="text-xs text-black font-bold mt-0.5">
                      Payslip for the month of {previewPayslipMonth} , {previewPayslipYear}
                    </p>
                  </div>
                </div>

                <div className="border-t border-black my-1" />

                {/* Employee Info Grid */}
                <div className="grid grid-cols-2 gap-x-4 text-[11px] text-black leading-snug py-1">
                  <div className="space-y-1">
                    <div className="flex"><span className="w-24 shrink-0 font-normal">Emp ID</span><span className="w-3 font-bold">:</span><span className="font-bold">{emp.empNo}</span></div>
                    <div className="flex"><span className="w-24 shrink-0 font-normal">Location</span><span className="w-3 font-bold">:</span><span className="font-bold">{emp.project || emp.department || 'DOHA'}</span></div>
                    <div className="flex"><span className="w-24 shrink-0 font-normal">Designation</span><span className="w-3 font-bold">:</span><span className="font-bold">{emp.designation}</span></div>
                    <div className="flex"><span className="w-24 shrink-0 font-normal">Bank Name</span><span className="w-3 font-bold">:</span><span className="font-bold">{emp.bankName || 'QNB'}</span></div>
                    <div className="flex"><span className="w-24 shrink-0 font-normal">Basic Salary</span><span className="w-3 font-bold">:</span><span className="font-bold">{(modalCalc.adj.basicSalary || emp.basicSalary || 0).toFixed(2)}</span></div>
                  </div>
                  <div className="space-y-1">
                    <div className="flex"><span className="w-28 shrink-0 font-normal">Employee Name</span><span className="w-3 font-bold">:</span><span className="font-bold uppercase truncate">{emp.name}</span></div>
                    <div className="flex"><span className="w-28 shrink-0 font-normal">Grade</span><span className="w-3 font-bold">:</span><span className="font-bold">{(emp as any).grade || emp.category || 'WORKER'}</span></div>
                    <div className="flex"><span className="w-28 shrink-0 font-normal">Passport No./QID</span><span className="w-3 font-bold">:</span><span className="font-bold">{emp.qid || (emp as any).passportNo || 'N/A'}</span></div>
                    <div className="flex"><span className="w-28 shrink-0 font-normal">Date of Join</span><span className="w-3 font-bold">:</span><span className="font-bold">{emp.doj || 'N/A'}</span></div>
                    <div className="flex"><span className="w-28 shrink-0 font-normal">Allowance</span><span className="w-3 font-bold">:</span><span className="font-bold">{((modalCalc.adj.housingAllowance || 0) + (modalCalc.adj.foodAllowance || 0) + (modalCalc.adj.transportAllowance || 0) + (modalCalc.adj.otherAllowance || 0)).toFixed(2)}</span></div>
                  </div>
                </div>

                {/* Attendance & OT Matrix */}
                <table className="w-full border-collapse border border-black text-center text-[10px] my-1">
                  <thead>
                    <tr className="bg-slate-100 font-bold">
                      <th className="border border-black py-0.5">Total Days</th>
                      <th className="border border-black py-0.5">Days Present</th>
                      <th className="border border-black py-0.5">Absent</th>
                      <th className="border border-black py-0.5">Normal OT</th>
                      <th className="border border-black py-0.5">Special OT</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-black py-0.5">{totalCalDays}</td>
                      <td className="border border-black py-0.5 font-bold">{daysPresent}</td>
                      <td className="border border-black py-0.5 font-bold text-red-600">{unpaidDays}</td>
                      <td className="border border-black py-0.5">{normalOtHrs}h</td>
                      <td className="border border-black py-0.5">{specialOtHrs}h</td>
                    </tr>
                  </tbody>
                </table>

                {/* Earnings & Deductions Breakdown */}
                <table className="w-full border-collapse border border-black text-[11px] my-1">
                  <thead>
                    <tr className="bg-slate-100 font-bold text-center">
                      <th className="border border-black py-1 w-[35%]">Earnings</th>
                      <th className="border border-black py-1 w-[15%]">Amount</th>
                      <th className="border border-black py-1 w-[35%]">Deductions</th>
                      <th className="border border-black py-1 w-[15%]">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-black px-1.5 py-0.5">Basic Salary</td>
                      <td className="border border-black px-1.5 py-0.5 text-right font-mono">{modalCalc.adj.basicSalary.toFixed(2)}</td>
                      <td className="border border-black px-1.5 py-0.5">Absent / Unpaid ({unpaidDays}d)</td>
                      <td className="border border-black px-1.5 py-0.5 text-right font-mono">{modalCalc.adj.unpaidDeduction.toFixed(2)}</td>
                    </tr>
                    <tr>
                      <td className="border border-black px-1.5 py-0.5">Housing Allowance</td>
                      <td className="border border-black px-1.5 py-0.5 text-right font-mono">{modalCalc.adj.housingAllowance.toFixed(2)}</td>
                      <td className="border border-black px-1.5 py-0.5">Salary Advance Recovery</td>
                      <td className="border border-black px-1.5 py-0.5 text-right font-mono">{modalCalc.adj.salaryAdvanceRecovery.toFixed(2)}</td>
                    </tr>
                    <tr>
                      <td className="border border-black px-1.5 py-0.5">Food Allowance</td>
                      <td className="border border-black px-1.5 py-0.5 text-right font-mono">{modalCalc.adj.foodAllowance.toFixed(2)}</td>
                      <td className="border border-black px-1.5 py-0.5">Loan Recovery</td>
                      <td className="border border-black px-1.5 py-0.5 text-right font-mono">{modalCalc.adj.loanRecovery.toFixed(2)}</td>
                    </tr>
                    <tr>
                      <td className="border border-black px-1.5 py-0.5">Transport Allowance</td>
                      <td className="border border-black px-1.5 py-0.5 text-right font-mono">{modalCalc.adj.transportAllowance.toFixed(2)}</td>
                      <td className="border border-black px-1.5 py-0.5">Penalty / Fines</td>
                      <td className="border border-black px-1.5 py-0.5 text-right font-mono">{modalCalc.adj.penaltyDeduction.toFixed(2)}</td>
                    </tr>
                    <tr>
                      <td className="border border-black px-1.5 py-0.5">Fixed / Worked Overtime</td>
                      <td className="border border-black px-1.5 py-0.5 text-right font-mono">{modalCalc.adj.otAmount.toFixed(2)}</td>
                      <td className="border border-black px-1.5 py-0.5">Other Deductions</td>
                      <td className="border border-black px-1.5 py-0.5 text-right font-mono">{modalCalc.adj.otherDeduction.toFixed(2)}</td>
                    </tr>
                    {modalCalc.adj.arrearsAmount > 0 && (
                      <tr>
                        <td className="border border-black px-1.5 py-0.5">Bonus / Arrears</td>
                        <td className="border border-black px-1.5 py-0.5 text-right font-mono">{modalCalc.adj.arrearsAmount.toFixed(2)}</td>
                        <td className="border border-black px-1.5 py-0.5">-</td>
                        <td className="border border-black px-1.5 py-0.5 text-right font-mono">0.00</td>
                      </tr>
                    )}
                    <tr className="bg-slate-50 font-bold">
                      <td className="border border-black px-1.5 py-1">Total Earnings</td>
                      <td className="border border-black px-1.5 py-1 text-right font-mono">{modalCalc.grossPayable.toFixed(2)}</td>
                      <td className="border border-black px-1.5 py-1">Total Deductions</td>
                      <td className="border border-black px-1.5 py-1 text-right font-mono text-red-600">-{modalCalc.deductionsTotal.toFixed(2)}</td>
                    </tr>
                  </tbody>
                </table>

                {/* Net Salary Box */}
                <div className="flex justify-between items-center border border-black p-2 bg-slate-100 font-bold text-xs">
                  <span>Net Salary (QAR) :</span>
                  <span className="font-mono text-sm">{modalCalc.netPayable.toFixed(2)}</span>
                </div>
                <div className="text-[10px] italic text-slate-700">
                  <strong>Qatari Riyal :</strong> {numberToQARWords(modalCalc.netPayable)}
                </div>

                {/* Payment Details */}
                <div className="border border-black text-[10px]">
                  <div className="bg-slate-100 font-bold px-2 py-0.5 border-b border-black">Payment Details</div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 px-2 py-1">
                    <div><strong>Mode:</strong> BANK (WPS)</div>
                    <div className="sm:text-center"><strong>Bank:</strong> {emp.bankName || 'QNB'}</div>
                    <div className="sm:text-right"><strong>Amount:</strong> QAR {modalCalc.netPayable.toFixed(2)}</div>
                  </div>
                </div>

                <div className="text-center text-[9px] text-slate-600 font-semibold pt-1">
                  **This is a computer generated Payslip and doesn't require any signature**<br/>
                  <span className="font-mono text-[8px] text-slate-500">
                    Generated in Real-Time: {new Date().toLocaleDateString('en-US')} {new Date().toLocaleTimeString('en-US')} • QCB WPS Verified
                  </span>
                </div>

              </div>

            </div>
          </div>
        );
      })()}

      {/* MODAL: EMPLOYEE ATTENDANCE / OVERTIME REGULARISATION REQUEST */}
      {showRegRequestModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2.5">
                <div className="w-8 h-8 rounded-xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-300">
                  <Sparkles className="w-4 h-4 text-amber-300" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Request Attendance / OT Regularisation</h3>
                  <p className="text-[11px] text-slate-400">
                    Submit missed punch corrections or Overtime (OT) hours to HR for approval
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRegRequestModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitRegRequest} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Target Date</label>
                  <input
                    type="date"
                    value={regForm.date}
                    onChange={e => setRegForm({ ...regForm, date: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-cyan-300 font-mono font-bold focus:outline-none focus:ring-2 focus:ring-purple-500"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Request Category</label>
                  <select
                    value={regForm.requestType}
                    onChange={e => setRegForm({ ...regForm, requestType: e.target.value as any })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white font-semibold focus:outline-none focus:ring-2 focus:ring-purple-500"
                  >
                    <option value="Attendance">Attendance Regularisation Only</option>
                    <option value="Overtime">Overtime (OT) Request Only</option>
                    <option value="Attendance & Overtime">Attendance + Overtime (Combined)</option>
                  </select>
                </div>
              </div>

              {regForm.requestType !== 'Overtime' && (
                <>
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Requested Duty Status</label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {(['Present', 'Half Day', 'Late', 'Sick Leave', 'On Leave'] as AttendanceRecord['status'][]).map(st => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setRegForm({ ...regForm, requestedStatus: st })}
                          className={`p-2 rounded-xl border font-bold text-[11px] transition ${
                            regForm.requestedStatus === st
                              ? 'bg-purple-600 border-purple-400 text-white'
                              : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 font-mono">
                    <div>
                      <label className="block text-slate-400 mb-1 font-sans font-semibold">Actual Check-In</label>
                      <input
                        type="time"
                        value={regForm.adjustedCheckIn}
                        onChange={e => setRegForm({ ...regForm, adjustedCheckIn: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-emerald-300 font-bold focus:outline-none"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1 font-sans font-semibold">Actual Check-Out</label>
                      <input
                        type="time"
                        value={regForm.adjustedCheckOut}
                        onChange={e => setRegForm({ ...regForm, adjustedCheckOut: e.target.value })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sky-300 font-bold focus:outline-none"
                        required
                      />
                    </div>
                  </div>
                </>
              )}

              {regForm.requestType !== 'Attendance' && (
                <div className="p-3.5 bg-amber-950/20 border border-amber-500/30 rounded-xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-300 text-xs">Overtime Hours Claimed (Qatar Labour Law Art. 74)</span>
                    <span className="text-[10px] text-slate-400 font-mono">Added to WPS Payroll on HR Approval</span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-300 mb-1 font-semibold">Normal OT Hours (1.25x)</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="16"
                        value={regForm.requestedNormalOtHours}
                        onChange={e => setRegForm({ ...regForm, requestedNormalOtHours: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-amber-300 font-mono font-bold focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 mb-1 font-semibold">Friday / Holiday OT (1.50x)</label>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="16"
                        value={regForm.requestedSpecialOtHours}
                        onChange={e => setRegForm({ ...regForm, requestedSpecialOtHours: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-orange-300 font-mono font-bold focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Reason Category</label>
                <select
                  value={regForm.reason}
                  onChange={e => setRegForm({ ...regForm, reason: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white font-medium focus:outline-none"
                  required
                >
                  <option value="Forgot to Punch In / Out (Site Verified)">Forgot to Punch In / Out (Site Verified)</option>
                  <option value="Client Site Visit / Direct Field Reporting">Client Site Visit / Direct Field Reporting</option>
                  <option value="Biometric Machine Glitch / Network Timeout">Biometric Machine Glitch / Network Timeout</option>
                  <option value="Extended Site Work / Operational Overtime">Extended Site Work / Operational Overtime</option>
                  <option value="Friday / Public Holiday Emergency Duty">Friday / Public Holiday Emergency Duty</option>
                  <option value="Official Outdoor Duty (MOI / Bank / Supplier)">Official Outdoor Duty (MOI / Bank / Supplier)</option>
                  <option value="Other / Custom Justification">Other / Custom Justification</option>
                </select>
              </div>

              {regForm.reason === 'Other / Custom Justification' && (
                <div>
                  <label className="block text-amber-300 mb-1 font-semibold">Specify Custom Reason</label>
                  <input
                    type="text"
                    value={regForm.customReason}
                    onChange={e => setRegForm({ ...regForm, customReason: e.target.value })}
                    placeholder="Enter specific reason..."
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none"
                    required
                  />
                </div>
              )}

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Site / Supervisor Details &amp; Notes</label>
                <textarea
                  rows={2}
                  value={regForm.remarks}
                  onChange={e => setRegForm({ ...regForm, remarks: e.target.value })}
                  placeholder="Optional details: site location, supervisor name, work completed..."
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowRegRequestModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-xl font-bold transition flex items-center space-x-1.5 shadow-lg shadow-purple-600/25"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Submit Request to HR</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Self-Service Change Password Modal */}
      {showChangePasswordModal && (
        <div
          className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setShowChangePasswordModal(false)}
        >
          <div
            className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl animate-in fade-in zoom-in-95 duration-150"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-xl bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 flex items-center justify-center">
                  <Key className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">Change Portal Password</h3>
                  <p className="text-[11px] text-slate-400 font-mono">Login ID: @{emp.username || emp.empNo}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowChangePasswordModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pwChangeError && (
              <div className="p-2.5 bg-rose-500/15 border border-rose-500/40 rounded-xl text-rose-200 text-xs flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{pwChangeError}</span>
              </div>
            )}
            {pwChangeSuccess && (
              <div className="p-2.5 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-emerald-200 text-xs flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{pwChangeSuccess}</span>
              </div>
            )}

            <form onSubmit={handleSubmitOwnPasswordChange} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 mb-1 font-semibold">Current Password *</label>
                <div className="relative">
                  <input
                    type={showCurrPass ? 'text' : 'password'}
                    value={currPassInput}
                    onChange={e => setCurrPassInput(e.target.value)}
                    placeholder="Enter current password..."
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-3 pr-9 py-2 text-white font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrPass(prev => !prev)}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-white"
                  >
                    {showCurrPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-semibold">New Password (min 6 chars) *</label>
                <div className="relative">
                  <input
                    type={showNewPass ? 'text' : 'password'}
                    value={newPassInput}
                    onChange={e => setNewPassInput(e.target.value)}
                    placeholder="Enter new private password..."
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-3 pr-9 py-2 text-white font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500"
                    required
                    minLength={6}
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPass(prev => !prev)}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-white"
                  >
                    {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-semibold">Confirm New Password *</label>
                <input
                  type={showNewPass ? 'text' : 'password'}
                  value={confirmPassInput}
                  onChange={e => setConfirmPassInput(e.target.value)}
                  placeholder="Re-enter new password..."
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500"
                  required
                  minLength={6}
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowChangePasswordModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={pwChangeLoading}
                  className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white rounded-xl font-bold transition flex items-center space-x-1.5"
                >
                  {pwChangeLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                  <span>{pwChangeLoading ? 'Updating...' : 'Save New Password'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PORTAL SELF-SERVICE FUEL ENTRY MODAL */}
      {showPortalFuelModal && myAssignedVehicle && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <Fuel className="w-4 h-4 text-teal-400" />
                <h3 className="font-bold text-white text-sm">Log Fuel Refill — {myAssignedVehicle.plateNumber || myAssignedVehicle.assetCode}</h3>
              </div>
              <button type="button" onClick={() => setShowPortalFuelModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitPortalFuel} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Date *</label>
                  <input type="date" required value={portalFuelForm.fuelDate} onChange={e => setPortalFuelForm(p => ({ ...p, fuelDate: e.target.value }))} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Odometer (km) *</label>
                  <input type="number" required min={0} value={portalFuelForm.odometerKm} onChange={e => setPortalFuelForm(p => ({ ...p, odometerKm: e.target.value }))} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono" />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Litres *</label>
                  <input type="number" required step="0.01" min="0.1" value={portalFuelForm.litres} onChange={e => setPortalFuelForm(p => ({ ...p, litres: e.target.value }))} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono" />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Price / Litre (QAR) *</label>
                  <input type="number" required step="0.01" min="0" value={portalFuelForm.pricePerLitreQAR} onChange={e => setPortalFuelForm(p => ({ ...p, pricePerLitreQAR: e.target.value }))} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono" />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Station</label>
                  <input type="text" value={portalFuelForm.station} onChange={e => setPortalFuelForm(p => ({ ...p, station: e.target.value }))} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Fuel Card #</label>
                  <input type="text" value={portalFuelForm.fuelCardNo} onChange={e => setPortalFuelForm(p => ({ ...p, fuelCardNo: e.target.value }))} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono" />
                </div>
              </div>
              <FleetAttachmentPicker
                attachments={portalFuelForm.attachments}
                onChange={attachments => setPortalFuelForm(p => ({ ...p, attachments }))}
                label="Receipt Photo (Optional)"
              />
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button type="button" onClick={() => setShowPortalFuelModal(false)} className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-bold cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-teal-500 hover:bg-teal-400 text-slate-950 rounded-xl font-bold cursor-pointer">Submit Fuel Log</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* PORTAL SELF-SERVICE ACCIDENT REPORT MODAL */}
      {showPortalAccidentModal && myAssignedVehicle && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-5 space-y-4 shadow-2xl max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 text-rose-400" />
                <h3 className="font-bold text-white text-sm">Report Vehicle Incident / Accident — {myAssignedVehicle.plateNumber || myAssignedVehicle.assetCode}</h3>
              </div>
              <button type="button" onClick={() => setShowPortalAccidentModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSubmitPortalAccident} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1">Date *</label>
                  <input type="date" required value={portalAccidentForm.accidentDate} onChange={e => setPortalAccidentForm(p => ({ ...p, accidentDate: e.target.value }))} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Time</label>
                  <input type="time" value={portalAccidentForm.accidentTime} onChange={e => setPortalAccidentForm(p => ({ ...p, accidentTime: e.target.value }))} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Location *</label>
                  <input type="text" required value={portalAccidentForm.location} onChange={e => setPortalAccidentForm(p => ({ ...p, location: e.target.value }))} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Severity</label>
                  <select value={portalAccidentForm.severity} onChange={e => setPortalAccidentForm(p => ({ ...p, severity: e.target.value as any }))} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                    <option value="Minor">Minor</option>
                    <option value="Moderate">Moderate</option>
                    <option value="Major">Major</option>
                    <option value="Total loss">Total loss</option>
                  </select>
                </div>
                <div className="col-span-2">
                  <label className="block text-slate-300 mb-1">Qatar MOI / Police Report #</label>
                  <input type="text" value={portalAccidentForm.policeReportNo} onChange={e => setPortalAccidentForm(p => ({ ...p, policeReportNo: e.target.value }))} placeholder="Metrash2 / MOI reference..." className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono" />
                </div>
                <div className="col-span-2 flex items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input type="checkbox" checked={portalAccidentForm.injuries} onChange={e => setPortalAccidentForm(p => ({ ...p, injuries: e.target.checked }))} />
                    <span>Any Injuries?</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                    <input type="checkbox" checked={portalAccidentForm.thirdPartyInvolved} onChange={e => setPortalAccidentForm(p => ({ ...p, thirdPartyInvolved: e.target.checked }))} />
                    <span>Third Party Involved?</span>
                  </label>
                </div>
                <div className="col-span-2">
                  <label className="block text-slate-300 mb-1">Incident Description *</label>
                  <textarea required rows={3} value={portalAccidentForm.description} onChange={e => setPortalAccidentForm(p => ({ ...p, description: e.target.value }))} placeholder="Describe what happened..." className="w-full bg-slate-950 border border-slate-700 rounded-xl p-2.5 text-white" />
                </div>
              </div>
              <FleetAttachmentPicker
                attachments={portalAccidentForm.attachments}
                onChange={attachments => setPortalAccidentForm(p => ({ ...p, attachments }))}
                label="Photos / MOI Report"
              />
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button type="button" onClick={() => setShowPortalAccidentModal(false)} className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl font-bold cursor-pointer">Cancel</button>
                <button type="submit" className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl font-bold cursor-pointer">Submit Incident Report</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Official Fit-to-Screen A4 Petty Cash Statement Preview Modal */}
      {showDeptPettyPreviewModal && currentDeptStatement && (
        <PettyCashStatementPreviewModal
          statement={currentDeptStatement}
          onClose={() => setShowDeptPettyPreviewModal(false)}
        />
      )}

    </div>
  );
};
