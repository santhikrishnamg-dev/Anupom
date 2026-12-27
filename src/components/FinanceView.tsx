import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useHR } from '../context/HRContext';
import { PettyCashMonthlyStatement, PettyCashTransaction } from '../types';
import { HOA_PRESETS, EMPLOYEE_EXPENSE_HOAS, isEmployeeRelatedHoa, extractQidFromText } from '../data/pettyCashData';
import { downloadPettyCashPDF, openPettyCashPrintWindow } from '../utils/pettyCashPdfGenerator';
import { 
  canUserEditPettyCash, 
  isPettyCashViewOnly, 
  canUserApproveGM, 
  canUserApproveFinance, 
  canUserSubmit, 
  normalizeDepartment, 
  normalizeDepartmentId,
  MONTH_NAMES,
  canUserViewHrDepartmentPettyCash,
  canUserViewPettyCashStatement,
  isGlobalPettyCashViewer,
  isSameDepartment,
  filterVisiblePettyCashStatements,
  getDefaultCurrentMonthPettyCashStatement
} from '../utils/pettyCashUtils';
import { PdfDownloadIcon, ExcelDownloadIcon } from './FileDownloadIcons';
import { 
  Landmark, 
  Receipt, 
  Calendar, 
  Plus, 
  Lock, 
  Unlock, 
  Printer, 
  Download, 
  FileSpreadsheet, 
  Search, 
  Filter, 
  Trash2, 
  Edit3, 
  CheckCircle2, 
  AlertCircle, 
  Clock, 
  ArrowRight, 
  ArrowLeft, 
  ChevronRight, 
  ChevronDown,
  Building2, 
  User,
  UserCheck, 
  CreditCard,
  ShieldCheck, 
  FileText, 
  TrendingUp, 
  TrendingDown, 
  DollarSign, 
  Sparkles, 
  HelpCircle,
  X,
  Upload,
  Layers,
  History,
  Check,
  BarChart3,
  CalendarDays,
  Wallet,
  Send,
  Eye,
  RotateCcw
} from 'lucide-react';
import { CompanyLogo } from './CompanyLogo';
import { VisaRenewalRequestView } from './VisaRenewalRequestView';
import { PettyCashStatementPreviewModal } from './PettyCashStatementPreviewModal';
import { getQatarTodayISO, parseISODateParts, roundQAR } from '../utils/qatarDateMoney';
import {
  DEFAULT_COMPANY_NAME_EN,
  getCompanyShortName,
  getCompanySlug,
} from '../utils/companyBrandSync';

interface FinanceViewProps {
  initialSubTab?: 'petty-cash' | 'visa-requests' | 'closures' | 'analytics';
  isActive?: boolean;
}

export const FinanceView: React.FC<FinanceViewProps> = ({ initialSubTab = 'petty-cash', isActive = true }) => {
  const {
    company,
    currentRole,
    currentUser,
    departments = [],
    employees = [],
    pettyCashStatements,
    selectedPettyCashStatementId,
    setSelectedPettyCashStatementId,
    activePettyCashStatement,
    addPettyCashTransaction,
    updatePettyCashTransaction,
    deletePettyCashTransaction,
    closePettyCashMonth,
    reopenPettyCashMonth,
    createNewMonthlyStatement,
    updatePettyCashStatement,
    submitPettyCashStatement,
    approvePettyCashByGM,
    approvePettyCashByFinance,
    requestPettyCashRevision,
    visaRequisitions = [],
    pushToFirebase,
    firebaseConnected,
    firebaseSyncing,
    lastFirebaseSyncAt,
    approvalWorkflowConfigs,
    getModuleStageApprover,
    canViewSalary
  } = useHR();

  const canViewFinancial = canViewSalary(currentRole, currentUser);
  const [activeSubTab, setActiveSubTab] = useState<'petty-cash' | 'visa-requests' | 'closures' | 'analytics'>(initialSubTab);
  const [cloudToast, setCloudToast] = useState<{ message: string; type: 'success' | 'info' | 'error' } | null>(null);

  const showCloudToast = (message: string, type: 'success' | 'info' | 'error' = 'success') => {
    setCloudToast({ message, type });
    setTimeout(() => setCloudToast(null), 4000);
  };

  useEffect(() => {
    if (initialSubTab) {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab]);

  // Department Filter State
  const [selectedDepartmentFilter, setSelectedDepartmentFilter] = useState<string>('ALL');

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedHoaFilter, setSelectedHoaFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'RECEIPTS' | 'PAYMENTS'>('ALL');

  // Modals State
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<PettyCashTransaction | null>(null);
  const [showCloseMonthModal, setShowCloseMonthModal] = useState(false);
  const [showNewMonthModal, setShowNewMonthModal] = useState(false);
  const [showPrintPreviewModal, setShowPrintPreviewModal] = useState(false);

  // Workflow Approval Modals State
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [submitNotes, setSubmitNotes] = useState('');
  const [submitTargetApprover, setSubmitTargetApprover] = useState<'General Manager' | 'Management'>('General Manager');
  const [submitApproverName, setSubmitApproverName] = useState('General Manager');
  const [submitPreparedBy, setSubmitPreparedBy] = useState('');
  const [showGMApprovalModal, setShowGMApprovalModal] = useState(false);
  const [gmComments, setGmComments] = useState('');
  const [showFinanceApprovalModal, setShowFinanceApprovalModal] = useState(false);
  const [financeComments, setFinanceComments] = useState('');
  const [showRevisionModal, setShowRevisionModal] = useState(false);
  const [revisionNotes, setRevisionNotes] = useState('');
  const [revisionRoleTarget, setRevisionRoleTarget] = useState<'GM' | 'Finance'>('GM');

  const qatarTodayParts = useMemo(
    () => parseISODateParts(getQatarTodayISO()) || { year: 2026, month: 9, day: 14 },
    []
  );

  // Form State for Add / Edit
  const [formDate, setFormDate] = useState(
    () => `${String(qatarTodayParts.day).padStart(2, '0')}/${String(qatarTodayParts.month).padStart(2, '0')}/${qatarTodayParts.year}`
  );
  const [formHoa, setFormHoa] = useState('Visa Renewal');
  const [formCustomHoa, setFormCustomHoa] = useState('');
  const [formParticulars, setFormParticulars] = useState('');
  const [formTxType, setFormTxType] = useState<'Payment' | 'Receipt'>('Payment');
  const [formAmount, setFormAmount] = useState<string>('');
  const [formVoucherNo, setFormVoucherNo] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Employee Selection & Auto-QID Integration State
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [empSearchInput, setEmpSearchInput] = useState<string>('');
  const [selectedEmpQid, setSelectedEmpQid] = useState<string>('');
  const [isEmployeeExpense, setIsEmployeeExpense] = useState<boolean>(true);
  const [showEmpDropdown, setShowEmpDropdown] = useState<boolean>(false);
  const [filterOnlyDueVisa, setFilterOnlyDueVisa] = useState<boolean>(true);

  // Close Month Form State
  const [closeClosedBy, setCloseClosedBy] = useState(currentUser?.name || 'Petty Cash Custodian');
  const [closeNotes, setCloseNotes] = useState('');

  // Delete Transaction Modal State (In-App Modal to avoid iframe window.confirm blocks)
  const [txToDelete, setTxToDelete] = useState<PettyCashTransaction | null>(null);
  const [showReopenConfirmModal, setShowReopenConfirmModal] = useState<boolean>(false);

  // New Month Form State
  const [newMonthNumber, setNewMonthNumber] = useState<number>(() => qatarTodayParts.month);
  const [newYearNumber, setNewYearNumber] = useState<number>(() => qatarTodayParts.year);
  const [newOpeningBalance, setNewOpeningBalance] = useState<number>(activePettyCashStatement?.closingBalance || 0);
  const [newDepartment, setNewDepartment] = useState<string>(
    currentUser?.department && currentUser.department.trim() ? currentUser.department : 'Human Resources'
  );

  // Dropdown ref for outside click handling
  const empDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showEmpDropdown) return;
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (empDropdownRef.current && !empDropdownRef.current.contains(event.target as Node)) {
        setShowEmpDropdown(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowEmpDropdown(false);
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
  }, [showEmpDropdown]);

  useEffect(() => {
    const anyOpen =
      Boolean(txToDelete) ||
      showReopenConfirmModal ||
      showRevisionModal ||
      showFinanceApprovalModal ||
      showGMApprovalModal ||
      showSubmitModal ||
      showPrintPreviewModal ||
      showNewMonthModal ||
      showCloseMonthModal ||
      showAddModal;
    if (!anyOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (txToDelete) setTxToDelete(null);
      else if (showReopenConfirmModal) setShowReopenConfirmModal(false);
      else if (showRevisionModal) setShowRevisionModal(false);
      else if (showFinanceApprovalModal) setShowFinanceApprovalModal(false);
      else if (showGMApprovalModal) setShowGMApprovalModal(false);
      else if (showSubmitModal) setShowSubmitModal(false);
      else if (showPrintPreviewModal) setShowPrintPreviewModal(false);
      else if (showNewMonthModal) setShowNewMonthModal(false);
      else if (showCloseMonthModal) setShowCloseMonthModal(false);
      else if (showAddModal) setShowAddModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    txToDelete,
    showReopenConfirmModal,
    showRevisionModal,
    showFinanceApprovalModal,
    showGMApprovalModal,
    showSubmitModal,
    showPrintPreviewModal,
    showNewMonthModal,
    showCloseMonthModal,
    showAddModal
  ]);

  // Helper for employee avatar initials
  const getEmpInitials = (name: string) => {
    if (!name) return 'EM';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  // Helper to highlight matching text in search results
  const renderHighlightedName = (name: string, query: string) => {
    if (!query || !query.trim()) return <span>{name}</span>;
    const cleanQ = query.trim().toLowerCase();
    
    // Check full query match first
    const idx = name.toLowerCase().indexOf(cleanQ);
    if (idx !== -1) {
      return (
        <span>
          {name.slice(0, idx)}
          <mark className="bg-amber-400 text-slate-950 font-bold px-1 py-0.5 rounded">
            {name.slice(idx, idx + cleanQ.length)}
          </mark>
          {name.slice(idx + cleanQ.length)}
        </span>
      );
    }

    // Check individual query words that match start of words in name
    const qWords = cleanQ.split(/\s+/).filter(w => w.length >= 2);
    for (const qw of qWords) {
      const qwIdx = name.toLowerCase().indexOf(qw);
      if (qwIdx !== -1) {
        return (
          <span>
            {name.slice(0, qwIdx)}
            <mark className="bg-amber-400 text-slate-950 font-bold px-1 py-0.5 rounded">
              {name.slice(qwIdx, qwIdx + qw.length)}
            </mark>
            {name.slice(qwIdx + qw.length)}
          </span>
        );
      }
    }

    return <span>{name}</span>;
  };

  // RBAC: Check if current user has privilege to view HR Department Petty Cash
  // Rules: HR department Petty Cash should ONLY be visible for Super Admin, Accountant, Finance, Management, General Manager, HR Manager and HR Department.
  const canViewHR = useMemo(() => {
    return canUserViewHrDepartmentPettyCash(currentUser, currentRole);
  }, [currentUser, currentRole]);

  // Visible Petty Cash Statements filtered according to RBAC
  const visiblePettyCashStatements = useMemo(() => {
    return filterVisiblePettyCashStatements(pettyCashStatements, currentUser, currentRole);
  }, [pettyCashStatements, currentUser, currentRole]);

  // Available departments in the system that the user is authorized to see
  const canViewAllDepts = useMemo(() => isGlobalPettyCashViewer(currentUser, currentRole), [currentUser, currentRole]);

  const departmentOptions = useMemo(() => {
    const list = new Set<string>();
    if (canViewHR) {
      list.add('Human Resources');
    }
    if (canViewAllDepts) {
      (departments || []).forEach(d => {
        const norm = normalizeDepartment(d.name);
        if (norm === 'Human Resources' && !canViewHR) return;
        if (d.name) list.add(norm);
      });
      (employees || []).forEach(emp => {
        const raw = (emp?.department || '').trim();
        if (!raw) return;
        const norm = normalizeDepartment(raw);
        if (norm === 'Human Resources' && !canViewHR) return;
        list.add(norm);
      });
    } else if (currentUser?.department && currentUser.department.trim()) {
      const userNorm = normalizeDepartment(currentUser.department);
      if (userNorm !== 'Human Resources' || canViewHR) {
        list.add(userNorm);
      }
    }
    (visiblePettyCashStatements || []).forEach(s => {
      const norm = normalizeDepartment(s.department, 'Human Resources');
      if (norm === 'Human Resources' && !canViewHR) return;
      if (s.department) list.add(norm);
    });
    return Array.from(list).sort((a, b) => a.localeCompare(b));
  }, [departments, employees, visiblePettyCashStatements, canViewHR, canViewAllDepts, currentUser?.department]);

  // If user cannot view HR and selected filter is 'Human Resources', auto-reset to first visible or 'ALL'
  useEffect(() => {
    if (!canViewHR && selectedDepartmentFilter === 'Human Resources') {
      setSelectedDepartmentFilter(departmentOptions[0] || 'ALL');
    }
  }, [canViewHR, selectedDepartmentFilter, departmentOptions]);

  // Statements filtered by Department (strictly 1 entry per department + month, sorted newest month first)
  const filteredStatementsByDept = useMemo(() => {
    const base = selectedDepartmentFilter === 'ALL'
      ? visiblePettyCashStatements
      : visiblePettyCashStatements.filter(s => normalizeDepartment(s.department) === selectedDepartmentFilter);

    const seen = new Set<string>();
    const deduped: PettyCashMonthlyStatement[] = [];
    const sorted = [...base].sort((a, b) => {
      const periodDiff = (Number(b.year || 0) * 12 + Number(b.month || 0)) - (Number(a.year || 0) * 12 + Number(a.month || 0));
      if (periodDiff !== 0) return periodDiff;
      return normalizeDepartment(a.department).localeCompare(normalizeDepartment(b.department));
    });
    sorted.forEach(s => {
      const dept = normalizeDepartment(s.department);
      const key = `${dept}::${s.year}-${String(s.month).padStart(2, '0')}`;
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(s);
      }
    });
    return deduped;
  }, [visiblePettyCashStatements, selectedDepartmentFilter]);

  const statementsGroupedByDept = useMemo(() => {
    const groups = new Map<string, PettyCashMonthlyStatement[]>();
    filteredStatementsByDept.forEach(st => {
      const dept = normalizeDepartment(st.department, 'Human Resources');
      if (!groups.has(dept)) groups.set(dept, []);
      groups.get(dept)!.push(st);
    });
    return Array.from(groups.entries());
  }, [filteredStatementsByDept]);

  // Whenever user opens Petty Cash, default-land on the current calendar month statement
  const pettyCashEnteredRef = useRef<boolean>(false);
  useEffect(() => {
    if (!isActive || activeSubTab !== 'petty-cash') {
      pettyCashEnteredRef.current = false;
      return;
    }
    if (pettyCashEnteredRef.current || visiblePettyCashStatements.length === 0) return;

    const preferredDept = selectedDepartmentFilter !== 'ALL'
      ? selectedDepartmentFilter
      : (canViewHR ? 'Human Resources' : currentUser?.department);
    const defaultCurrent = getDefaultCurrentMonthPettyCashStatement(visiblePettyCashStatements, {
      preferredDept
    });
    if (defaultCurrent && defaultCurrent.id !== selectedPettyCashStatementId) {
      setSelectedPettyCashStatementId(defaultCurrent.id);
    }
    pettyCashEnteredRef.current = true;
  }, [isActive, activeSubTab, visiblePettyCashStatements, selectedDepartmentFilter, canViewHR, currentUser?.department, selectedPettyCashStatementId, setSelectedPettyCashStatementId]);

  // Keep selected statement ID aligned with active department filter / sanitized list
  useEffect(() => {
    if (filteredStatementsByDept.length === 0) return;
    if (!filteredStatementsByDept.some(s => s.id === selectedPettyCashStatementId)) {
      const preferred = getDefaultCurrentMonthPettyCashStatement(filteredStatementsByDept, {
        preferredDept: selectedDepartmentFilter !== 'ALL' ? selectedDepartmentFilter : (canViewHR ? 'Human Resources' : currentUser?.department)
      }) || filteredStatementsByDept[0];
      if (preferred && preferred.id !== selectedPettyCashStatementId) {
        setSelectedPettyCashStatementId(preferred.id);
      }
    }
  }, [filteredStatementsByDept, selectedPettyCashStatementId, selectedDepartmentFilter, canViewHR, currentUser?.department, setSelectedPettyCashStatementId]);

  const isEmptyDepartmentSelection = selectedDepartmentFilter !== 'ALL' && filteredStatementsByDept.length === 0;

  // Active Statement Fallback (Strictly ensuring only visible statements are active, prioritizing current month)
  const currentStatement: PettyCashMonthlyStatement = useMemo(() => {
    // 1. Try matching selected statement within the active filtered list
    if (selectedPettyCashStatementId) {
      const inFiltered = filteredStatementsByDept.find(s => s.id === selectedPettyCashStatementId);
      if (inFiltered) return inFiltered;
    }
    // 2. If user specifically filtered to a department that has zero statements yet, do NOT fall back to HR
    if (isEmptyDepartmentSelection) {
      const m = qatarTodayParts.month;
      const y = qatarTodayParts.year;
      const safeDept = selectedDepartmentFilter;
      const deptId = normalizeDepartmentId(undefined, safeDept);
      return {
        id: `${y}-${String(m).padStart(2, '0')}-${deptId}`,
        month: m,
        year: y,
        periodLabel: `${MONTH_NAMES[m] || 'Month'} ${y}`,
        department: safeDept,
        departmentId: deptId,
        openingBalance: 0,
        totalReceipts: 0,
        totalPayments: 0,
        closingBalance: 0,
        status: 'Open',
        preparedBy: currentUser?.name || 'Department Custodian',
        preparedByDesignation: currentUser?.designation || 'Department Custodian',
        approvedBy: 'General Manager',
        approverDesignation: 'GM Operations',
        transactions: []
      };
    }
    // 3. If activePettyCashStatement is visible to the user and matches active dept filter
    if (
      activePettyCashStatement &&
      canUserViewPettyCashStatement(activePettyCashStatement, currentUser, currentRole) &&
      (selectedDepartmentFilter === 'ALL' || isSameDepartment(activePettyCashStatement.department, selectedDepartmentFilter))
    ) {
      return activePettyCashStatement;
    }
    // 4. Try matching selected statement from visible statements
    if (selectedPettyCashStatementId) {
      const matched = visiblePettyCashStatements.find(s => s.id === selectedPettyCashStatementId);
      if (matched) return matched;
    }
    // 5. Fallback to current calendar month or latest visible statement
    const defaultStmt = getDefaultCurrentMonthPettyCashStatement(
      filteredStatementsByDept.length > 0 ? filteredStatementsByDept : visiblePettyCashStatements,
      { preferredDept: selectedDepartmentFilter !== 'ALL' ? selectedDepartmentFilter : (canViewHR ? 'Human Resources' : currentUser?.department) }
    );
    if (defaultStmt) {
      return defaultStmt;
    }
    // 6. Fallback safe dummy for current Qatar month & user's own department
    const m = qatarTodayParts.month;
    const y = qatarTodayParts.year;
    const safeDept = canViewHR ? 'Human Resources' : normalizeDepartment(currentUser?.department || 'Operations', 'Operations');
    return {
      id: `${y}-${String(m).padStart(2, '0')}`,
      month: m,
      year: y,
      periodLabel: `${MONTH_NAMES[m] || 'Month'} ${y}`,
      department: safeDept,
      departmentId: normalizeDepartmentId(undefined, safeDept),
      openingBalance: 0,
      totalReceipts: 0,
      totalPayments: 0,
      closingBalance: 0,
      status: 'Open',
      preparedBy: currentUser?.name || 'Department Custodian',
      preparedByDesignation: currentUser?.designation || 'Staff',
      approvedBy: 'General Manager',
      approverDesignation: 'GM Operations',
      transactions: []
    };
  }, [activePettyCashStatement, filteredStatementsByDept, visiblePettyCashStatements, selectedPettyCashStatementId, selectedDepartmentFilter, isEmptyDepartmentSelection, currentUser, currentRole, canViewHR, qatarTodayParts]);

  const pettyCashGMApprover = useMemo(() => {
    return getModuleStageApprover('pettyCash', 'gmApproval', { department: currentStatement?.department }) ||
           getModuleStageApprover('pettyCash', 'gmApproval');
  }, [getModuleStageApprover, currentStatement?.department]);

  const pettyCashCustodianApprover = useMemo(() => {
    return getModuleStageApprover('pettyCash', 'custodian', { department: currentStatement?.department }) ||
           getModuleStageApprover('pettyCash', 'custodian');
  }, [getModuleStageApprover, currentStatement?.department]);

  const defaultGMName = pettyCashGMApprover?.name || 'General Manager';
  const defaultGMDesignation = pettyCashGMApprover?.designation || 'GM Operations';
  const defaultCustodianName = pettyCashCustodianApprover?.name || 'Department Custodian';
  const defaultCustodianDesignation = pettyCashCustodianApprover?.designation || 'Petty Cash Custodian';

  // RBAC Privileges & Approval Authority
  const canEdit = useMemo(() => {
    return canUserEditPettyCash(currentStatement, currentUser, currentRole, departments);
  }, [currentStatement, currentUser, currentRole, departments]);

  const isViewOnly = useMemo(() => {
    return isPettyCashViewOnly(currentStatement, currentUser, currentRole, departments);
  }, [currentStatement, currentUser, currentRole, departments]);

  const isGM = useMemo(() => {
    return canUserApproveGM(currentRole, currentUser, approvalWorkflowConfigs, currentStatement);
  }, [currentRole, currentUser, approvalWorkflowConfigs, currentStatement]);

  const isFinance = useMemo(() => {
    return canUserApproveFinance(currentRole, currentUser, approvalWorkflowConfigs, currentStatement);
  }, [currentRole, currentUser, approvalWorkflowConfigs, currentStatement]);

  const canSubmit = useMemo(() => {
    return canUserSubmit(currentStatement, currentUser, currentRole, departments);
  }, [currentStatement, currentUser, currentRole, departments]);

  // Synchronize new opening balance based on selected department for new statements
  useEffect(() => {
    const deptStmts = pettyCashStatements.filter(s => normalizeDepartment(s.department) === normalizeDepartment(newDepartment));
    if (deptStmts.length > 0) {
      const sorted = [...deptStmts].sort((a, b) => (b.year * 12 + b.month) - (a.year * 12 + a.month));
      setNewOpeningBalance(sorted[0].closingBalance);
      let nextM = sorted[0].month + 1;
      let nextY = sorted[0].year;
      if (nextM > 12) {
        nextM = 1;
        nextY += 1;
      }
      setNewMonthNumber(nextM);
      setNewYearNumber(nextY);
    } else {
      setNewOpeningBalance(0);
    }
  }, [newDepartment, pettyCashStatements]);

  // Unified employee list derived STRICTLY from the live employee directory (useHR employees)
  // Deduplicates strictly by normalized name and employee number so no employee appears twice or repeatedly
  // Real-time links QID Expiry Date, Visa Expiry Date, and Renewal Status
  const allEmployeesList = useMemo(() => {
    const seenNames = new Set<string>();
    const seenEmpNos = new Set<string>();
    const result: {
      id: string;
      empNo: string;
      name: string;
      qid: string;
      designation: string;
      department: string;
      qidExpiry: string;
      visaExpiry: string;
      effectiveExpiry: string;
      isRenewed: boolean;
    }[] = [];

    (employees || []).forEach(emp => {
      if (!emp || !emp.name || !emp.name.trim()) return;
      const cleanName = emp.name.trim();
      const normName = cleanName.toLowerCase();
      const cleanEmpNo = (emp.empNo || '').trim().toLowerCase();

      // Avoid showing one employee name 2 times or repeatedly
      if (seenNames.has(normName)) return;
      if (cleanEmpNo && seenEmpNos.has(cleanEmpNo)) return;

      seenNames.add(normName);
      if (cleanEmpNo) seenEmpNos.add(cleanEmpNo);

      const qExp = (emp.qidExpiry || '').trim();
      const vExp = (emp.visaExpiry || '').trim();
      const effExpiry = (qExp && vExp ? (qExp >= vExp ? qExp : vExp) : (qExp || vExp || ''));

      // Real-time renewal check:
      // If effective expiry is in 2027 or beyond, or after 2026-10-31, the visa/QID has already been renewed
      const year = parseInt(effExpiry.slice(0, 4), 10);
      const isRenewed = Boolean(effExpiry && (year >= 2027 || effExpiry >= '2026-11-01'));

      result.push({
        id: emp.id || `emp-${result.length + 1}`,
        empNo: emp.empNo || '',
        name: cleanName,
        qid: (emp.qid || '').trim(),
        designation: emp.designation || 'Staff',
        department: emp.department || '',
        qidExpiry: qExp,
        visaExpiry: vExp,
        effectiveExpiry: effExpiry,
        isRenewed
      });
    });

    return result.sort((a, b) => a.name.localeCompare(b.name));
  }, [employees]);

  // Suggested employees: Strictly match the typing name against the employee directory
  // Real-time link to QID Expiry: If HOA is Visa Renewal, exclude already-renewed employees by default
  const suggestedEmployees = useMemo(() => {
    const isVisaHoa = formHoa === 'Visa Renewal' || formHoa === 'QID Renewal & Fees';
    const q = empSearchInput.trim().toLowerCase();

    let baseList = allEmployeesList;
    if (isVisaHoa && filterOnlyDueVisa && !q) {
      // "if the visa expiry date updated in Employee directory means the visa/QID has been renewed and no need to show it for petty cash for visa requisition."
      baseList = allEmployeesList.filter(e => !e.isRenewed);
    }

    if (!q) {
      return baseList;
    }

    // Check if query is numeric (strictly QID or Employee ID search)
    const isNumeric = /^\d+$/.test(q);
    if (isNumeric) {
      const filtered = allEmployeesList.filter(e => 
        (e.qid && (e.qid === q || e.qid.startsWith(q))) || 
        (e.empNo && (e.empNo === q || e.empNo.startsWith(q)))
      );
      if (isVisaHoa && filterOnlyDueVisa) {
        return filtered.filter(e => !e.isRenewed);
      }
      return filtered;
    }

    const queryWords = q.split(/\s+/).filter(Boolean);

    // Strict name matching: only matches if the typed name strictly matches the employee's name words
    const matched = allEmployeesList.filter(e => {
      const fullName = (e.name || '').trim().toLowerCase();
      const nameWords = fullName.split(/\s+/).filter(Boolean);

      // 1. Exact full name match
      if (fullName === q) return true;

      // 2. Full name starts with query
      if (fullName.startsWith(q)) return true;

      // 3. Single-word query (e.g. "tariq", "nadia", "imran", "arjun")
      // Match ONLY if an individual name word (first or last name) starts with or equals the query
      if (queryWords.length === 1) {
        const single = queryWords[0];
        return nameWords.some(w => w === single || w.startsWith(single));
      }

      // 4. Multi-word query (e.g. "General Manager")
      // Every query word must match or start a word in the employee's name
      return queryWords.every(qw => 
        nameWords.some(nw => nw === qw || nw.startsWith(qw))
      );
    });

    return matched;
  }, [allEmployeesList, empSearchInput, formHoa, filterOnlyDueVisa]);

  // Quick pick employees derived strictly from the active employee directory
  // Real-time link to QID Expiry: For Visa Renewal, exclude already-renewed employees
  const quickPickEmployees = useMemo(() => {
    const isVisaHoa = formHoa === 'Visa Renewal' || formHoa === 'QID Renewal & Fees';
    const sourceList = (isVisaHoa && filterOnlyDueVisa)
      ? allEmployeesList.filter(e => !e.isRenewed)
      : allEmployeesList;

    const preferred = ['General Manager', 'Authorized Signatory', 'Imran Siddiqui', 'Arjun Menon'];
    const list: typeof allEmployeesList = [];
    
    preferred.forEach(name => {
      const found = sourceList.find(e => e.name.toLowerCase() === name.toLowerCase());
      if (found && !list.some(l => l.name.toLowerCase() === found.name.toLowerCase())) {
        list.push(found);
      }
    });

    // Fill up to 6 from directory if some preferred are not in sourceList
    sourceList.forEach(emp => {
      if (list.length >= 6) return;
      if (!list.some(l => l.name.toLowerCase() === emp.name.toLowerCase())) {
        list.push(emp);
      }
    });
    return list;
  }, [allEmployeesList, formHoa, filterOnlyDueVisa]);

  // Currently matched or selected employee from the directory
  const selectedEmployeeObj = useMemo(() => {
    if (selectedEmpId && selectedEmpId !== 'custom') {
      const byId = allEmployeesList.find(e => e.id === selectedEmpId);
      if (byId) return byId;
    }
    if (selectedEmpQid) {
      const byQid = allEmployeesList.find(e => e.qid === selectedEmpQid);
      if (byQid) return byQid;
    }
    if (empSearchInput.trim()) {
      const clean = empSearchInput.trim().toLowerCase();
      const byName = allEmployeesList.find(e => e.name.toLowerCase() === clean);
      if (byName) return byName;
    }
    return null;
  }, [allEmployeesList, selectedEmpId, selectedEmpQid, empSearchInput]);

  // Helper to build standardized narration with Employee Name, HOA, and QID
  const buildNarrationText = (name: string, qid: string, hoaVal: string, customHoaVal: string) => {
    const cleanName = name.trim();
    const cleanQid = (qid || '').trim().replace(/[^0-9]/g, '');
    if (!cleanName) return '';

    let hoaTag = hoaVal === 'CUSTOM' ? (customHoaVal.trim() || 'Expense') : hoaVal;
    if (hoaTag === 'Visa Renewal') {
      hoaTag = 'Visa Renewal';
    } else if (hoaTag === 'Medical Commission & Health Cards') {
      hoaTag = 'Medical Commission';
    } else if (hoaTag === 'QID Renewal & Fees') {
      hoaTag = 'QID Renewal';
    } else if (hoaTag === 'Emergency Medical / First Aid') {
      hoaTag = 'Medical Expense';
    } else if (hoaTag === 'Staff Transportation & Fuel') {
      hoaTag = 'Staff Transportation';
    }

    return cleanQid ? `${cleanName} ${hoaTag}-${cleanQid}` : `${cleanName} ${hoaTag}`;
  };

  // Select an employee and automatically populate QID and narration
  const handleSelectEmployee = (name: string, qid: string, empId?: string) => {
    const cleanName = name.trim();
    const foundEmp = allEmployeesList.find(e => 
      (empId && e.id === empId) || 
      e.name.toLowerCase() === cleanName.toLowerCase() || 
      (qid && e.qid === qid)
    );
    const finalName = foundEmp?.name || cleanName;
    const finalQid = foundEmp?.qid || qid || '';
    const finalId = foundEmp?.id || empId || '';

    setSelectedEmpId(finalId);
    setEmpSearchInput(finalName);
    setSelectedEmpQid(finalQid);

    const narration = buildNarrationText(finalName, finalQid, formHoa, formCustomHoa);
    if (narration) setFormParticulars(narration);
    setShowEmpDropdown(false);
  };

  // When user types in the employee name input (strictly updates input and opens dropdown)
  const handleEmpInputChange = (value: string) => {
    setEmpSearchInput(value);
    setShowEmpDropdown(true);

    const clean = value.trim().toLowerCase();
    if (!clean) {
      setSelectedEmpId('');
      setSelectedEmpQid('');
      setFormParticulars('');
      return;
    }

    // Exact full name match in directory
    const exactMatch = allEmployeesList.find(e => e.name.toLowerCase() === clean);
    if (exactMatch) {
      setSelectedEmpId(exactMatch.id);
      setSelectedEmpQid(exactMatch.qid);
      const narration = buildNarrationText(exactMatch.name, exactMatch.qid, formHoa, formCustomHoa);
      setFormParticulars(narration);
      return;
    }

    // When typing freely without exact match, update narration with typed name
    if (selectedEmpQid) {
      const narration = buildNarrationText(value, selectedEmpQid, formHoa, formCustomHoa);
      setFormParticulars(narration);
    } else {
      const narration = buildNarrationText(value, '', formHoa, formCustomHoa);
      setFormParticulars(narration);
    }
  };

  // When user enters or edits the QID input directly
  const handleEmpQidChange = (rawQid: string) => {
    const cleanQid = rawQid.replace(/[^0-9]/g, '');
    setSelectedEmpQid(cleanQid);
    const empName = empSearchInput.trim() || 'Employee';
    const narration = buildNarrationText(empName, cleanQid, formHoa, formCustomHoa);
    setFormParticulars(narration);
  };

  // Detect employee mentioned in particulars textarea
  const detectedEmployeeFromParticulars = useMemo(() => {
    if (!formParticulars || formParticulars.length < 3) return null;
    const lower = formParticulars.toLowerCase();
    
    // 1. Check exact full name
    for (const emp of allEmployeesList) {
      if (lower.includes(emp.name.toLowerCase())) {
        const hasQidAlready = Boolean(emp.qid && formParticulars.includes(emp.qid));
        return { employee: emp, hasQidAlready };
      }
    }

    // 2. Check individual name parts (>= 3 chars)
    const words = lower.split(/[^a-z0-9]+/).filter(w => w.length >= 3);
    for (const word of words) {
      if (['visa', 'renewal', 'fees', 'expense', 'petty', 'cash', 'transfer', 'month', 'card', 'staff', 'payment', 'custom'].includes(word)) {
        continue;
      }
      const matched = allEmployeesList.find(e => {
        const nameParts = e.name.toLowerCase().split(/\s+/);
        return nameParts.some(part => part === word || (part.length >= 4 && part.includes(word)));
      });
      if (matched) {
        const hasQidAlready = Boolean(matched.qid && formParticulars.includes(matched.qid));
        return { employee: matched, hasQidAlready };
      }
    }

    return null;
  }, [formParticulars, allEmployeesList]);

  const isClosed = currentStatement.status === 'Closed';

  // Can close or manage statement: Super Admin, General Manager, Finance/Payroll Officer, HR Admin
  const canManage = ['Super Admin', 'General Manager', 'Finance/Payroll Officer', 'HR Admin'].includes(currentRole);

  // Filtered transactions
  const filteredTransactions = useMemo(() => {
    return (currentStatement.transactions || []).filter(tx => {
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchPart = (tx.particulars || '').toLowerCase().includes(q);
        const matchHoa = (tx.hoa || '').toLowerCase().includes(q);
        const matchDate = (tx.date || '').includes(q);
        const matchVoucher = (tx.voucherNo || '').toLowerCase().includes(q);
        if (!matchPart && !matchHoa && !matchDate && !matchVoucher) return false;
      }

      // HOA Filter
      if (selectedHoaFilter !== 'ALL') {
        if ((tx.hoa || '').toLowerCase() !== selectedHoaFilter.toLowerCase()) return false;
      }

      // Type Filter
      if (typeFilter === 'RECEIPTS' && (!tx.receiptAmount || tx.receiptAmount <= 0)) return false;
      if (typeFilter === 'PAYMENTS' && (!tx.paymentAmount || tx.paymentAmount <= 0)) return false;

      return true;
    });
  }, [currentStatement.transactions, searchQuery, selectedHoaFilter, typeFilter]);

  // Handle open add modal
  const handleOpenAddModal = (presetHoa?: string | any) => {
    // Current Asia/Qatar day in DD/MM/YYYY aligned to statement month/year
    const liveParts = parseISODateParts(getQatarTodayISO()) || qatarTodayParts;
    const day = String(liveParts.day).padStart(2, '0');
    const month = String(currentStatement.month).padStart(2, '0');
    const dateStr = `${day}/${month}/${currentStatement.year}`;
    
    const initialHoa = (typeof presetHoa === 'string' && presetHoa.trim()) ? presetHoa.trim() : 'Visa Renewal';
    setFormDate(dateStr);
    setFormHoa(initialHoa);
    setFormCustomHoa('');
    setFormParticulars('');
    setFormTxType('Payment');
    setFormAmount('');
    setFormVoucherNo(`PC-${currentStatement.month}-${(currentStatement.transactions?.length || 0) + 1}`);
    setFormNotes('');
    setFormError(null);
    setEditingTransaction(null);

    // Employee auto-link state
    setSelectedEmpId('');
    setEmpSearchInput('');
    setSelectedEmpQid('');
    setIsEmployeeExpense(isEmployeeRelatedHoa(initialHoa));
    setShowEmpDropdown(false);
    setFilterOnlyDueVisa(true);

    setShowAddModal(true);
  };

  // Handle open edit modal
  const handleOpenEditModal = (tx: PettyCashTransaction) => {
    setEditingTransaction(tx);
    setFormDate(tx.date || '');
    const cleanHoa = typeof tx.hoa === 'string' && tx.hoa ? tx.hoa : 'Visa Renewal';
    if (HOA_PRESETS.includes(cleanHoa)) {
      setFormHoa(cleanHoa);
      setFormCustomHoa('');
    } else {
      setFormHoa('CUSTOM');
      setFormCustomHoa(cleanHoa);
    }
    const cleanPart = typeof tx.particulars === 'string' ? tx.particulars : (tx.particulars ? String(tx.particulars) : '');
    setFormParticulars(cleanPart);
    if (tx.receiptAmount !== undefined && tx.receiptAmount !== null && tx.receiptAmount !== 0) {
      setFormTxType('Receipt');
      setFormAmount(String(tx.receiptAmount));
    } else if (tx.paymentAmount !== undefined && tx.paymentAmount !== null && tx.paymentAmount !== 0) {
      setFormTxType('Payment');
      setFormAmount(String(tx.paymentAmount));
    } else {
      setFormTxType('Payment');
      setFormAmount(String(tx.paymentAmount ?? tx.receiptAmount ?? ''));
    }
    setFormVoucherNo(tx.voucherNo || '');
    setFormNotes(tx.notes || '');

    // Parse existing employee and QID if present in particulars
    const qidInTx = extractQidFromText(cleanPart);
    const matchedEmp = qidInTx 
      ? allEmployeesList.find(e => e.qid === qidInTx)
      : allEmployeesList.find(e => (cleanPart).toLowerCase().includes(e.name.toLowerCase()));

    if (matchedEmp) {
      setSelectedEmpId(matchedEmp.id);
      setEmpSearchInput(matchedEmp.name);
      setSelectedEmpQid(matchedEmp.qid);
      setIsEmployeeExpense(true);
    } else if (qidInTx) {
      setSelectedEmpId('custom');
      const nameGuess = (cleanPart).split(/Visa Renewal|Medical Commission|QID Renewal|Expense|-/i)[0]?.trim();
      setEmpSearchInput(nameGuess || '');
      setSelectedEmpQid(qidInTx);
      setIsEmployeeExpense(true);
    } else {
      setSelectedEmpId('');
      setEmpSearchInput('');
      setSelectedEmpQid('');
      setIsEmployeeExpense(isEmployeeRelatedHoa(cleanHoa));
    }
    setShowEmpDropdown(false);
    setFormError(null);

    setShowAddModal(true);
  };

  // Calculate prior balance and real-time entry balance for the Add/Edit modal
  const priorBalance = useMemo(() => {
    if (!editingTransaction) {
      return currentStatement.closingBalance;
    }
    const txIndex = (currentStatement.transactions || []).findIndex(t => t.id === editingTransaction.id);
    if (txIndex <= 0) {
      return 0;
    }
    return currentStatement.transactions[txIndex - 1]?.balance ?? currentStatement.openingBalance;
  }, [editingTransaction, currentStatement]);

  const numericAmount = parseFloat(formAmount) || 0;
  const isEditingOpening = Boolean(
    editingTransaction && (editingTransaction.hoa === 'Opening' || /opening balance/i.test(editingTransaction.particulars))
  );

  const calculatedEntryBalance = useMemo(() => {
    if (isEditingOpening) {
      return numericAmount;
    }
    if (formTxType === 'Receipt') {
      return priorBalance + numericAmount;
    } else {
      return priorBalance - numericAmount;
    }
  }, [isEditingOpening, priorBalance, numericAmount, formTxType]);

  // Submit Transaction
  const handleSaveTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanAmountStr = String(formAmount).trim();
    const rawAmountVal = parseFloat(cleanAmountStr);
    if (!Number.isFinite(rawAmountVal) || cleanAmountStr === '') {
      setFormError('Please enter a valid amount in QAR.');
      return;
    }
    if (!isEditingOpening && rawAmountVal <= 0) {
      setFormError('Receipt and disbursement amounts must be greater than QAR 0.00.');
      return;
    }
    if (isEditingOpening && rawAmountVal < 0) {
      setFormError('Opening balance cannot be negative.');
      return;
    }
    const amountVal = roundQAR(rawAmountVal);

    const safeFormHoa = typeof formHoa === 'string' && formHoa ? formHoa : 'Visa Renewal';
    const resolvedHoa = safeFormHoa === 'CUSTOM' ? (formCustomHoa.trim() || 'General Expense') : safeFormHoa;
    const finalParticulars = formParticulars.trim() || `${resolvedHoa} Disbursement`;
    
    // Auto-fallback date in Asia/Qatar if empty
    const liveParts = parseISODateParts(getQatarTodayISO()) || qatarTodayParts;
    const day = String(liveParts.day).padStart(2, '0');
    const month = String(currentStatement.month || liveParts.month).padStart(2, '0');
    const defaultDateStr = `${day}/${month}/${currentStatement.year || liveParts.year}`;
    const finalDate = formDate.trim() || defaultDateStr;

    const currentMonthStmtId = `${liveParts.year}-${String(liveParts.month).padStart(2, '0')}`;
    const targetStatementId = currentStatement.id || selectedPettyCashStatementId || currentMonthStmtId;

    if (editingTransaction) {
      updatePettyCashTransaction(targetStatementId, editingTransaction.id, {
        date: finalDate,
        hoa: resolvedHoa,
        particulars: finalParticulars,
        receiptAmount: formTxType === 'Receipt' ? amountVal : 0,
        paymentAmount: formTxType === 'Payment' ? amountVal : 0,
        voucherNo: formVoucherNo.trim() || undefined,
        notes: formNotes.trim() || undefined
      });
      showCloudToast(`Transaction updated & saved to Firebase Cloud! (${finalParticulars})`, 'success');
    } else {
      addPettyCashTransaction(targetStatementId, {
        date: finalDate,
        hoa: resolvedHoa,
        particulars: finalParticulars,
        receiptAmount: formTxType === 'Receipt' ? amountVal : 0,
        paymentAmount: formTxType === 'Payment' ? amountVal : 0,
        voucherNo: formVoucherNo.trim() || undefined,
        notes: formNotes.trim() || undefined,
        recordedBy: currentUser?.name || 'Petty Cash Custodian'
      });
      showCloudToast(`Transaction recorded & saved to Firebase Cloud! (${finalParticulars})`, 'success');
    }

    setShowAddModal(false);
    setEditingTransaction(null);
    setFormError(null);
  };

  // Delete transaction safely via in-app confirmation
  const handleConfirmDelete = () => {
    if (txToDelete) {
      const targetStatementId = txToDelete.statementId || currentStatement.id;
      deletePettyCashTransaction(targetStatementId, String(txToDelete.id));
      setTxToDelete(null);
      showCloudToast('Transaction removed & synchronized with Firebase Cloud!', 'info');
    }
  };

  // Confirm Close Month
  const handleConfirmCloseMonth = () => {
    const result = closePettyCashMonth(currentStatement.id, closeClosedBy, closeNotes);
    setShowCloseMonthModal(false);
    if (result && result.nextStatementId) {
      setSelectedPettyCashStatementId(result.nextStatementId);
    }
  };

  // Re-open month
  const handleReopenMonth = () => {
    reopenPettyCashMonth(currentStatement.id);
    setShowReopenConfirmModal(false);
  };

  // Create New Month
  // Create New Month
  const handleCreateNewMonth = (e: React.FormEvent) => {
    e.preventDefault();
    const normDept = normalizeDepartment(newDepartment);
    const deptObj = departments.find(d => isSameDepartment(d.name, normDept));
    const deptId = normalizeDepartmentId(deptObj?.id, normDept);
    const created = createNewMonthlyStatement(
      newMonthNumber,
      newYearNumber,
      newOpeningBalance,
      normDept,
      deptId,
      currentUser?.id,
      currentUser?.name,
      currentUser?.designation
    );
    setShowNewMonthModal(false);
    setSelectedDepartmentFilter(normDept);
    setSelectedPettyCashStatementId(created.id);
  };

  // Open Submit Modal with prefilled values
  const handleOpenSubmitModal = () => {
    const preparer = currentUser?.name || currentStatement.preparedBy || defaultCustodianName;
    setSubmitPreparedBy(preparer);
    setSubmitTargetApprover('General Manager');
    setSubmitApproverName(currentStatement.approvedBy || defaultGMName);
    setSubmitNotes(
      `Petty cash statement for ${currentStatement.department} (${currentStatement.periodLabel}) finalized. Total payments QAR ${currentStatement.totalPayments.toFixed(2)}, closing balance QAR ${currentStatement.closingBalance.toFixed(2)}. Submitted for review, endorsement and fund replenishment.`
    );
    setShowSubmitModal(true);
  };

  // Submit Statement for GM / Management Review & Approval
  const handleSubmitForApproval = (e: React.FormEvent) => {
    e.preventDefault();
    submitPettyCashStatement(
      currentStatement.id, 
      submitPreparedBy || currentUser?.name || currentStatement.preparedBy || 'Department Custodian', 
      submitNotes,
      submitTargetApprover,
      submitApproverName
    );
    setShowSubmitModal(false);
    setSubmitNotes('');
  };

  // GM Approval Action
  const handleGMApprove = (e: React.FormEvent) => {
    e.preventDefault();
    approvePettyCashByGM(currentStatement.id, currentUser?.name || 'General Manager', gmComments);
    setShowGMApprovalModal(false);
    setGmComments('');
  };

  // Finance / Accounts Final Verification & Closure Action
  const handleFinanceApprove = (e: React.FormEvent) => {
    e.preventDefault();
    const result = approvePettyCashByFinance(currentStatement.id, currentUser?.name || 'Finance Officer', financeComments);
    setShowFinanceApprovalModal(false);
    setFinanceComments('');
    if (result?.nextStatementId) {
      setSelectedPettyCashStatementId(result.nextStatementId);
    }
  };

  // Request Revision Action (by GM or Finance)
  const handleRequestRevision = (e: React.FormEvent) => {
    e.preventDefault();
    requestPettyCashRevision(
      currentStatement.id,
      currentUser?.name || currentRole,
      revisionRoleTarget === 'GM' ? 'General Manager' : 'Finance / Accounts',
      revisionNotes
    );
    setShowRevisionModal(false);
    setRevisionNotes('');
  };

  // Export to CSV
  const handleExportCSV = () => {
    const headers = ['Date', 'HOA', 'Particulars', 'Receipt (QAR)', 'Payment (QAR)', 'Balance (QAR)', 'Voucher #'];
    const rows = (currentStatement.transactions || []).map(t => [
      `"${typeof t.date === 'string' ? t.date : ''}"`,
      `"${(typeof t.hoa === 'string' ? t.hoa : '').replace(/"/g, '""')}"`,
      `"${(typeof t.particulars === 'string' ? t.particulars : '').replace(/"/g, '""')}"`,
      t.receiptAmount ? t.receiptAmount.toFixed(2) : '0.00',
      t.paymentAmount ? t.paymentAmount.toFixed(2) : '0.00',
      t.balance !== undefined ? t.balance.toFixed(2) : '',
      `"${typeof t.voucherNo === 'string' ? t.voucherNo : (t.voucherNo ? String(t.voucherNo) : '')}"`
    ]);

    const compDisplay = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
    const csvContent = [
      `"${compDisplay.toUpperCase()} - PETTY CASH STATEMENT"`,
      `"Department: ${currentStatement.department || 'Human Resources'}"`,
      `"Period: ${currentStatement.periodLabel}"`,
      `"Status: ${currentStatement.status}"`,
      `"Closing Balance: QAR ${currentStatement.closingBalance.toFixed(2)}"`,
      `"Prepared By: ${currentStatement.preparedBy}","Approved By: ${currentStatement.approvedBy} (${currentStatement.approverDesignation})"`,
      '',
      headers.join(','),
      ...rows.map(r => r.join(',')),
      '',
      `"","TOTALS","","${currentStatement.totalReceipts.toFixed(2)}","${currentStatement.totalPayments.toFixed(2)}","${currentStatement.closingBalance.toFixed(2)}",""`
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const deptSlug = (currentStatement.department || 'HR').replace(/[^a-zA-Z0-9]/g, '_');
    link.setAttribute('download', `${getCompanySlug(company?.name)}_Petty_Cash_${deptSlug}_${currentStatement.periodLabel.replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Analytics calculations
  const hoaBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    (currentStatement.transactions || []).forEach(t => {
      if (t.paymentAmount && t.paymentAmount > 0) {
        const cat = t.hoa || 'General';
        map[cat] = (map[cat] || 0) + t.paymentAmount;
      }
    });
    return Object.entries(map).sort((a, b) => b[1] - a[1]);
  }, [currentStatement.transactions]);

  return (
    <div className="space-y-6">
      
      {/* Top Breadcrumb & Page Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 -mt-8 -mr-8 w-64 h-64 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-center space-x-2 text-xs text-amber-400 font-semibold mb-1">
              <Landmark className="w-4 h-4" />
              <span>Finance & Accounts</span>
              <span>/</span>
              <span className="text-slate-300">Petty Cash Statement</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight flex items-center space-x-2.5">
              <span>PETTY CASH STATEMENT</span>
              <span className="text-xs bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2.5 py-0.5 rounded-full font-mono">
                {getCompanyShortName(company?.name)}
              </span>
              <span className="text-xs bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 px-2.5 py-0.5 rounded-full font-sans font-bold flex items-center space-x-1">
                <Building2 className="w-3 h-3" />
                <span>{currentStatement.department || 'Human Resources'}</span>
              </span>
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Department-specific monthly petty cash statements, disbursement vouchers, and automated month-end reconciliation ledger.
            </p>
          </div>

          {/* Quick Stats Pill & Cloud Live Indicator */}
          <div className="flex flex-wrap items-center gap-2.5 self-start md:self-auto bg-slate-950/80 border border-slate-800 p-2.5 rounded-xl">
            <div className={`px-3 py-1 rounded-lg text-right border ${
              currentStatement.closingBalance < 0
                ? 'bg-red-500/15 border-red-500/40'
                : 'bg-amber-500/10 border-amber-500/20'
            }`}>
              <p className={`text-[10px] font-medium uppercase ${
                currentStatement.closingBalance < 0 ? 'text-red-400' : 'text-amber-300/80'
              }`}>Current Balance</p>
              <p className={`text-base sm:text-lg font-bold font-mono ${
                currentStatement.closingBalance < 0 ? 'text-red-400' : 'text-amber-300'
              }`}>
                QAR {currentStatement.closingBalance.toFixed(2)}
              </p>
            </div>
            <div className="px-3 py-1 bg-slate-900 border border-slate-800 rounded-lg text-right hidden sm:block">
              <p className="text-[10px] text-slate-400 font-medium uppercase">Active Month</p>
              <p className="text-xs font-bold text-slate-200">
                {currentStatement.periodLabel}
              </p>
            </div>

            {/* Cloud Status Pill */}
            <div className="px-3 py-1 bg-slate-900/90 border border-slate-700/60 rounded-lg flex items-center space-x-2">
              <span className="relative flex h-2 w-2">
                <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${firebaseSyncing ? 'bg-amber-400' : 'bg-emerald-400'} opacity-75`}></span>
                <span className={`relative inline-flex rounded-full h-2 w-2 ${firebaseSyncing ? 'bg-amber-500' : 'bg-emerald-500'}`}></span>
              </span>
              <div className="text-left">
                <p className="text-[9px] uppercase tracking-wider text-slate-400 font-semibold">Firebase Cloud</p>
                <div className="flex items-center space-x-1.5">
                  <span className="text-[11px] font-bold text-emerald-300 font-mono">
                    {firebaseSyncing ? 'Syncing...' : 'Connected'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      pushToFirebase(true);
                      showCloudToast('Initiated live cloud synchronization for all petty cash statements!', 'info');
                    }}
                    title="Force refresh & sync with Firebase Cloud"
                    className="text-[10px] text-cyan-400 hover:text-cyan-300 underline font-mono cursor-pointer ml-1"
                  >
                    Sync
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sub-tabs Navigation (Home Menu Style) */}
        <div className="bg-slate-900/80 p-1.5 rounded-2xl border border-slate-800/90 backdrop-blur-xl flex flex-wrap items-center gap-1.5 mt-6 shadow-lg">
          <button
            onClick={() => setActiveSubTab('petty-cash')}
            className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs transition-all duration-200 shrink-0 ${
              activeSubTab === 'petty-cash'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <Receipt className={`w-3.5 h-3.5 transition-colors ${activeSubTab === 'petty-cash' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <span>Petty Cash Statement</span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
              activeSubTab === 'petty-cash' ? 'bg-cyan-400 text-slate-950 shadow-sm' : 'bg-slate-800/80 text-cyan-300 border border-slate-700/60'
            }`}>
              {currentStatement.periodLabel}
            </span>
          </button>

          <button
            onClick={() => setActiveSubTab('visa-requests')}
            className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs transition-all duration-200 shrink-0 ${
              activeSubTab === 'visa-requests'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <FileText className={`w-3.5 h-3.5 transition-colors ${activeSubTab === 'visa-requests' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <span>Visa / QID Renewal Requests</span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
              activeSubTab === 'visa-requests' ? 'bg-cyan-400 text-slate-950 shadow-sm' : 'bg-slate-800/80 text-cyan-300 border border-slate-700/60'
            }`}>
              Workflow
            </span>
          </button>

          {canViewFinancial && (
            <>
              <button
                onClick={() => setActiveSubTab('closures')}
                className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs transition-all duration-200 shrink-0 ${
                  activeSubTab === 'closures'
                    ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
                }`}
              >
                <History className={`w-3.5 h-3.5 transition-colors ${activeSubTab === 'closures' ? 'text-cyan-300' : 'text-slate-400'}`} />
                <span>Monthly Closures & Register</span>
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
                  activeSubTab === 'closures' ? 'bg-cyan-400 text-slate-950 shadow-sm' : 'bg-slate-800/80 text-cyan-300 border border-slate-700/60'
                }`}>
                  {filteredStatementsByDept.length} Months
                </span>
              </button>

              <button
                onClick={() => setActiveSubTab('analytics')}
                className={`flex items-center space-x-2 px-3.5 py-2 rounded-xl text-xs transition-all duration-200 shrink-0 ${
                  activeSubTab === 'analytics'
                    ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                    : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
                }`}
              >
                <BarChart3 className={`w-3.5 h-3.5 transition-colors ${activeSubTab === 'analytics' ? 'text-cyan-300' : 'text-slate-400'}`} />
                <span>Expense Breakdown</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* SUB-TAB 1: HR PETTY CASH STATEMENT */}
      {activeSubTab === 'petty-cash' && (
        <div className="space-y-6">

          {/* Department Filter Strip */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 shadow-md">
            <div className="flex items-center gap-2 overflow-x-auto pb-2 sm:pb-0 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent flex-nowrap min-w-0">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1.5 shrink-0 mr-1">
                <Building2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="shrink-0">Department:</span>
              </span>
              <button
                type="button"
                onClick={() => setSelectedDepartmentFilter('ALL')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition shrink-0 cursor-pointer ${
                  selectedDepartmentFilter === 'ALL'
                    ? 'bg-cyan-500 text-slate-950 shadow-sm font-bold'
                    : 'bg-slate-950/70 text-slate-300 hover:text-white border border-slate-800'
                }`}
              >
                All Departments ({visiblePettyCashStatements.length})
              </button>
              {departmentOptions.map(dept => {
                const count = visiblePettyCashStatements.filter(s => normalizeDepartment(s.department) === dept).length;
                return (
                  <button
                    key={dept}
                    type="button"
                    onClick={() => {
                      setSelectedDepartmentFilter(dept);
                      const deptStatements = visiblePettyCashStatements.filter(s => normalizeDepartment(s.department) === dept);
                      const latestInDept = getDefaultCurrentMonthPettyCashStatement(deptStatements, { preferredDept: dept });
                      if (latestInDept) {
                        setSelectedPettyCashStatementId(latestInDept.id);
                      }
                    }}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold transition shrink-0 cursor-pointer ${
                      selectedDepartmentFilter === dept
                        ? 'bg-cyan-500 text-slate-950 shadow-sm font-bold'
                        : 'bg-slate-950/70 text-slate-300 hover:text-white border border-slate-800'
                    }`}
                  >
                    {dept} ({count})
                  </button>
                );
              })}
            </div>

            {/* In-Session New Statement Creation Button */}
            {(canViewAllDepts || canEdit || ['Super Admin', 'Admin', 'HR Admin', 'Finance/Payroll Officer', 'Accounts', 'Department Manager', 'HOD', 'Project Manager', 'Project Engineer', 'Site In-Charge'].includes(String(currentRole))) && (
              <button
                type="button"
                onClick={() => {
                  const fallbackDept = canViewHR ? 'Human Resources' : (departmentOptions[0] || 'Operations');
                  setNewDepartment(
                    selectedDepartmentFilter !== 'ALL' 
                      ? selectedDepartmentFilter 
                      : (currentUser?.department && (canViewHR || normalizeDepartment(currentUser.department) !== 'Human Resources') ? normalizeDepartment(currentUser.department) : fallbackDept)
                  );
                  setShowNewMonthModal(true);
                }}
                className="bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-bold px-3.5 py-1.5 rounded-lg text-xs transition flex items-center space-x-1.5 shadow cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>+ New Statement</span>
              </button>
            )}
          </div>

          {isEmptyDepartmentSelection && (
            <div className="bg-slate-900/90 border border-amber-500/30 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md">
              <div className="flex items-start space-x-3">
                <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-400 shrink-0">
                  <Building2 className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-bold text-white">
                    No Petty Cash Statements Recorded Yet for {selectedDepartmentFilter}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Create the first monthly petty cash ledger for <strong className="text-amber-300">{selectedDepartmentFilter}</strong> to track receipts, expenses, and opening balance rollovers.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setNewDepartment(selectedDepartmentFilter);
                  setShowNewMonthModal(true);
                }}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3.5 py-2 rounded-lg text-xs transition flex items-center space-x-1.5 shadow cursor-pointer shrink-0"
              >
                <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                <span>Initialize {selectedDepartmentFilter} Statement</span>
              </button>
            </div>
          )}

          {/* Statement Period Selector & Action Toolbar */}
          <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-md">
            
            {/* Period Dropdown & Status Badges */}
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-bold text-slate-400 uppercase tracking-wider flex items-center space-x-1 shrink-0">
                <CalendarDays className="w-3.5 h-3.5 text-amber-400" />
                <span>Statement:</span>
              </label>

              <select
                value={currentStatement.id}
                onChange={(e) => setSelectedPettyCashStatementId(e.target.value)}
                className="bg-slate-950 border border-slate-700 text-slate-100 font-semibold text-xs rounded-lg px-3 py-1.5 focus:outline-none focus:border-amber-400 max-w-[280px] sm:max-w-[340px]"
              >
                {selectedDepartmentFilter === 'ALL' ? (
                  statementsGroupedByDept.map(([dept, stmts]) => (
                    <optgroup key={dept} label={dept}>
                      {stmts.map(st => (
                        <option key={st.id} value={st.id}>
                          {st.periodLabel} - {st.status} (QAR {st.closingBalance.toFixed(2)})
                        </option>
                      ))}
                    </optgroup>
                  ))
                ) : (
                  filteredStatementsByDept.map(st => (
                    <option key={st.id} value={st.id}>
                      {st.periodLabel} - {st.status} (QAR {st.closingBalance.toFixed(2)})
                    </option>
                  ))
                )}
              </select>

              {/* Status Badge */}
              {currentStatement.status === 'Closed' ? (
                <span className="inline-flex items-center space-x-1 text-[11px] font-bold bg-slate-800 text-emerald-400 border border-emerald-500/30 px-2.5 py-1 rounded-lg">
                  <Lock className="w-3 h-3 text-emerald-400" />
                  <span>Closed & Reconciled</span>
                </span>
              ) : currentStatement.status === 'Pending GM Approval' ? (
                <span className="inline-flex items-center space-x-1 text-[11px] font-bold bg-sky-950/70 text-sky-300 border border-sky-500/40 px-2.5 py-1 rounded-lg animate-pulse">
                  <Clock className="w-3 h-3 text-sky-400" />
                  <span>Pending GM Approval</span>
                </span>
              ) : currentStatement.status === 'Pending Finance Approval' ? (
                <span className="inline-flex items-center space-x-1 text-[11px] font-bold bg-purple-950/70 text-purple-300 border border-purple-500/40 px-2.5 py-1 rounded-lg animate-pulse">
                  <ShieldCheck className="w-3 h-3 text-purple-400" />
                  <span>Pending Finance Review</span>
                </span>
              ) : currentStatement.status === 'Revision Requested' ? (
                <span className="inline-flex items-center space-x-1 text-[11px] font-bold bg-amber-950/70 text-amber-300 border border-amber-500/40 px-2.5 py-1 rounded-lg">
                  <AlertCircle className="w-3 h-3 text-amber-400" />
                  <span>Revision Requested</span>
                </span>
              ) : (
                <span className="inline-flex items-center space-x-1 text-[11px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2.5 py-1 rounded-lg">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Active / Open</span>
                </span>
              )}

              {/* RBAC Mode Badge */}
              {isViewOnly ? (
                <span className="inline-flex items-center space-x-1 text-[11px] font-semibold bg-slate-800/80 text-slate-300 border border-slate-700 px-2.5 py-1 rounded-lg" title="You have view-only access to this department statement">
                  <Eye className="w-3 h-3 text-cyan-400" />
                  <span>View-Only</span>
                </span>
              ) : (
                <span className="inline-flex items-center space-x-1 text-[11px] font-semibold bg-cyan-950/40 text-cyan-300 border border-cyan-500/30 px-2.5 py-1 rounded-lg" title="Authorized department custodian / editor">
                  <UserCheck className="w-3 h-3 text-cyan-400" />
                  <span>Custodian Access</span>
                </span>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              {canEdit && (currentStatement.status === 'Open' || currentStatement.status === 'Draft' || currentStatement.status === 'Revision Requested') && (
                <>
                  <button
                    onClick={() => handleOpenAddModal()}
                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3 py-1.5 rounded-lg text-xs transition flex items-center space-x-1.5 shadow cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>Add Entry</span>
                  </button>

                  <button
                    onClick={() => handleOpenAddModal('Visa Renewal')}
                    className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-semibold px-3 py-1.5 rounded-lg text-xs transition flex items-center space-x-1.5 shadow cursor-pointer"
                    title="Add Visa Renewal or employee-related expense with automatic QID link"
                  >
                    <CreditCard className="w-3.5 h-3.5 text-amber-400" />
                    <span>+ Visa / Staff</span>
                  </button>
                </>
              )}

              {/* Monthly Submission Button - Accessible to anyone with canSubmit or canEdit */}
              {(canSubmit || canEdit) && (currentStatement.status === 'Open' || currentStatement.status === 'Draft' || currentStatement.status === 'Revision Requested') && (
                <button
                  onClick={handleOpenSubmitModal}
                  className="bg-gradient-to-r from-cyan-600 to-sky-600 hover:from-cyan-500 hover:to-sky-500 text-white font-bold px-3.5 py-1.5 rounded-lg text-xs transition flex items-center space-x-1.5 shadow-md shadow-cyan-950/40 cursor-pointer"
                  title="Submit monthly statement to General Manager or Management for review & approval"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Submit for Approval</span>
                </button>
              )}

              {/* GM Review Quick Action in Toolbar */}
              {currentStatement.status === 'Pending GM Approval' && isGM && (
                <button
                  onClick={() => {
                    setGmComments(`Approved monthly petty cash statement for ${currentStatement.department} (${currentStatement.periodLabel}). Forwarded to Finance for final verification.`);
                    setShowGMApprovalModal(true);
                  }}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3.5 py-1.5 rounded-lg text-xs transition flex items-center space-x-1.5 shadow cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>GM / Management Approve</span>
                </button>
              )}

              {/* Finance Approval Quick Action in Toolbar */}
              {currentStatement.status === 'Pending Finance Approval' && isFinance && (
                <button
                  onClick={() => {
                    setFinanceComments(`Verified and reconciled by Accounts & Finance. Closing balance QAR ${currentStatement.closingBalance.toFixed(2)} recorded and rolled over.`);
                    setShowFinanceApprovalModal(true);
                  }}
                  className="bg-purple-600 hover:bg-purple-500 text-white font-bold px-3.5 py-1.5 rounded-lg text-xs transition flex items-center space-x-1.5 shadow cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Finance Final Verification</span>
                </button>
              )}

              {/* Reopen action for Super Admin if statement is closed */}
              {isClosed && currentRole === 'Super Admin' && (
                <button
                  onClick={() => setShowReopenConfirmModal(true)}
                  className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-bold px-3 py-1.5 rounded-lg text-xs transition flex items-center space-x-1.5"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>Re-Open Month</span>
                </button>
              )}

              {/* Statement Preview (Actual A4 Paper Format) */}
              <button
                type="button"
                onClick={() => setShowPrintPreviewModal(true)}
                className="bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 font-bold px-3 py-1.5 rounded-lg text-xs transition flex items-center space-x-1.5 border border-cyan-500/40 shadow-sm cursor-pointer"
                title="View Actual Official Statement Preview (Fit to Screen)"
              >
                <Eye className="w-3.5 h-3.5 text-cyan-300" />
                <span>Statement Preview</span>
              </button>

              {/* Print Statement */}
              <button
                onClick={() => openPettyCashPrintWindow(currentStatement, company)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold px-2.5 py-1.5 rounded-lg text-xs transition flex items-center space-x-1.5 border border-slate-700"
                title="Print Official Statement Format"
              >
                <Printer className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline">Print</span>
              </button>

              {/* Download PDF */}
              <button
                onClick={() => downloadPettyCashPDF(currentStatement, company)}
                className="group bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold px-2.5 py-1.5 rounded-lg text-xs transition flex items-center space-x-1.5 border border-slate-700"
                title="Download Official PDF"
              >
                <PdfDownloadIcon size={16} />
                <span className="hidden sm:inline">PDF</span>
              </button>

              {/* Export Excel */}
              <button
                onClick={handleExportCSV}
                className="group bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold px-2.5 py-1.5 rounded-lg text-xs transition flex items-center space-x-1.5 border border-slate-700"
                title="Export Excel / CSV"
              >
                <ExcelDownloadIcon size={16} />
                <span className="hidden sm:inline">Excel</span>
              </button>
            </div>
          </div>

          {/* Interactive Workflow Progress Stepper (4 Steps) */}
          <div className="bg-slate-900/80 border border-slate-800/80 rounded-2xl p-4 shadow-lg backdrop-blur-md">
            <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-3">
              <span className="uppercase tracking-wider flex items-center space-x-1.5 text-slate-300">
                <ShieldCheck className="w-3.5 h-3.5 text-cyan-400" />
                <span>Monthly Petty Cash Approval Workflow</span>
              </span>
              <span className="text-[11px] font-mono text-cyan-300">
                Dept: {currentStatement.department || 'Human Resources'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              {/* Step 1: Preparation */}
              <div className={`p-2.5 rounded-xl border flex items-center space-x-2.5 ${
                currentStatement.status === 'Open' || currentStatement.status === 'Draft' || currentStatement.status === 'Revision Requested'
                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-300'
                  : 'bg-slate-950/60 border-emerald-500/30 text-emerald-400'
              }`}>
                <div className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                  currentStatement.status === 'Open' || currentStatement.status === 'Draft' || currentStatement.status === 'Revision Requested'
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-emerald-500 text-slate-950'
                }`}>
                  1
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-xs truncate">Preparation</p>
                  <p className="text-[10px] text-slate-400 truncate">{currentStatement.preparedBy || 'Custodian'}</p>
                </div>
              </div>

              {/* Step 2: GM Review */}
              <div className={`p-2.5 rounded-xl border flex items-center space-x-2.5 ${
                currentStatement.status === 'Pending GM Approval'
                  ? 'bg-sky-500/15 border-sky-500/50 text-sky-200 animate-pulse'
                  : currentStatement.gmApprovedAt || currentStatement.status === 'Pending Finance Approval' || currentStatement.status === 'Closed'
                    ? 'bg-slate-950/60 border-emerald-500/30 text-emerald-400'
                    : 'bg-slate-950/40 border-slate-800 text-slate-500'
              }`}>
                <div className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                  currentStatement.status === 'Pending GM Approval'
                    ? 'bg-sky-400 text-slate-950 font-black'
                    : currentStatement.gmApprovedAt || currentStatement.status === 'Pending Finance Approval' || currentStatement.status === 'Closed'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-400'
                }`}>
                  2
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-xs truncate">GM Review</p>
                  <p className="text-[10px] text-slate-400 truncate">{currentStatement.gmApprovedBy || 'General Manager'}</p>
                </div>
              </div>

              {/* Step 3: Finance Verification */}
              <div className={`p-2.5 rounded-xl border flex items-center space-x-2.5 ${
                currentStatement.status === 'Pending Finance Approval'
                  ? 'bg-purple-500/15 border-purple-500/50 text-purple-200 animate-pulse'
                  : currentStatement.financeApprovedAt || currentStatement.status === 'Closed'
                    ? 'bg-slate-950/60 border-emerald-500/30 text-emerald-400'
                    : 'bg-slate-950/40 border-slate-800 text-slate-500'
              }`}>
                <div className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                  currentStatement.status === 'Pending Finance Approval'
                    ? 'bg-purple-400 text-slate-950 font-black'
                    : currentStatement.financeApprovedAt || currentStatement.status === 'Closed'
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-slate-800 text-slate-400'
                }`}>
                  3
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-xs truncate">Finance Audit</p>
                  <p className="text-[10px] text-slate-400 truncate">{currentStatement.financeApprovedBy || 'Accountant'}</p>
                </div>
              </div>

              {/* Step 4: Closed & Rolled Over */}
              <div className={`p-2.5 rounded-xl border flex items-center space-x-2.5 ${
                currentStatement.status === 'Closed'
                  ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                  : 'bg-slate-950/40 border-slate-800 text-slate-500'
              }`}>
                <div className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
                  currentStatement.status === 'Closed'
                    ? 'bg-emerald-400 text-slate-950 font-black'
                    : 'bg-slate-800 text-slate-400'
                }`}>
                  4
                </div>
                <div className="min-w-0">
                  <p className="font-bold text-xs truncate">Reconciled & Rolled</p>
                  <p className="text-[10px] text-slate-400 truncate font-mono">QAR {currentStatement.closingBalance.toFixed(2)}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Contextual Approval Workflow Action Banners */}
          {currentStatement.status === 'Pending GM Approval' && (
            <div className="bg-gradient-to-r from-sky-950/70 via-slate-900 to-slate-900 border border-sky-500/40 rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-start space-x-3">
                <div className="p-2.5 bg-sky-500/15 border border-sky-500/30 rounded-xl text-sky-400 shrink-0 mt-0.5">
                  <Clock className="w-5 h-5 animate-pulse" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-white text-sm">
                      Awaiting {currentStatement.approverDesignation === 'Executive Management' ? 'Executive Management' : 'General Manager'} Review & Approval
                    </span>
                    <span className="text-[10px] bg-sky-500/20 text-sky-300 border border-sky-500/40 px-2 py-0.5 rounded-full font-mono">
                      Workflow Step 2
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    Submitted by <strong>{currentStatement.submittedBy || currentStatement.preparedBy}</strong>
                    {currentStatement.submittedAt ? ` on ${new Date(currentStatement.submittedAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Qatar' })}` : ''}
                    {currentStatement.approvedBy ? ` • Routing to: ${currentStatement.approvedBy}` : ''}
                    {currentStatement.submissionNotes ? ` • "${currentStatement.submissionNotes}"` : ''}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Statement transactions are currently locked. General Manager or Executive Management review is required before forwarding to Finance for final closure.
                  </p>
                </div>
              </div>

              {isGM ? (
                <div className="flex items-center space-x-2 shrink-0">
                  <button
                    onClick={() => {
                      setRevisionRoleTarget('GM');
                      setShowRevisionModal(true);
                    }}
                    className="px-3.5 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-bold rounded-xl text-xs transition"
                  >
                    Request Revision
                  </button>
                  <button
                    onClick={() => {
                      setGmComments(`Approved monthly petty cash statement for ${currentStatement.department} (${currentStatement.periodLabel}). Forwarded to Finance for final verification.`);
                      setShowGMApprovalModal(true);
                    }}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs transition flex items-center space-x-1.5 shadow-lg shadow-emerald-950/40"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Approve & Route to Finance</span>
                  </button>
                </div>
              ) : (
                <div className="text-xs text-slate-400 italic bg-slate-950/60 px-3 py-1.5 rounded-lg border border-slate-800">
                  Logged in user does not have GM approval authority.
                </div>
              )}
            </div>
          )}

          {currentStatement.status === 'Pending Finance Approval' && (
            <div className="bg-gradient-to-r from-purple-950/70 via-slate-900 to-slate-900 border border-purple-500/40 rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
              <div className="flex items-start space-x-3">
                <div className="p-2.5 bg-purple-500/15 border border-purple-500/30 rounded-xl text-purple-400 shrink-0 mt-0.5">
                  <ShieldCheck className="w-5 h-5 animate-pulse" />
                </div>
                <div className="space-y-1">
                  <div className="flex items-center space-x-2">
                    <span className="font-bold text-white text-sm">Approved by GM • Awaiting Finance & Accounts Audit</span>
                    <span className="text-[10px] bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2 py-0.5 rounded-full font-mono">
                      Workflow Step 3
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">
                    GM Endorsement: <strong>{currentStatement.gmApprovedBy || 'General Manager'}</strong>
                    {currentStatement.gmComments ? ` • "${currentStatement.gmComments}"` : ''}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Accountant / Finance Manager review required to verify disbursement vouchers, reconcile the closing balance (QAR {currentStatement.closingBalance.toFixed(2)}), and trigger balance roll-over.
                  </p>
                </div>
              </div>

              {isFinance ? (
                <div className="flex items-center space-x-2 shrink-0">
                  <button
                    onClick={() => {
                      setRevisionRoleTarget('Finance');
                      setShowRevisionModal(true);
                    }}
                    className="px-3.5 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 font-bold rounded-xl text-xs transition"
                  >
                    Return for Revision
                  </button>
                  <button
                    onClick={() => {
                      setFinanceComments(`Verified and reconciled by Accounts & Finance. Closing balance QAR ${currentStatement.closingBalance.toFixed(2)} recorded and rolled over.`);
                      setShowFinanceApprovalModal(true);
                    }}
                    className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-xl text-xs transition flex items-center space-x-1.5 shadow-lg shadow-purple-950/40"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Final Approve & Close Month</span>
                  </button>
                </div>
              ) : (
                <div className="text-xs text-slate-400 italic bg-slate-950/60 px-3 py-1.5 rounded-lg border border-slate-800">
                  Logged in user does not have Finance approval authority.
                </div>
              )}
            </div>
          )}

          {currentStatement.status === 'Revision Requested' && (
            <div className="bg-amber-950/40 border border-amber-500/40 rounded-2xl p-4 shadow-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start space-x-3">
                <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold text-white text-sm">Statement Revision Requested</p>
                  <p className="text-xs text-amber-300 font-medium">
                    Remarks: {currentStatement.revisionNotes || 'Please correct voucher discrepancies or missing particulars.'}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    The statement has been unlocked for the department custodian to add, update, or remove entries. When complete, click Resubmit for Approval.
                  </p>
                </div>
              </div>

              {(canSubmit || canEdit) && (
                <button
                  onClick={handleOpenSubmitModal}
                  className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white font-bold rounded-xl text-xs transition flex items-center space-x-1.5 shrink-0 shadow cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Resubmit for Approval</span>
                </button>
              )}
            </div>
          )}

          {/* Dynamic Cascading Recalculation Live Info Banner */}
          <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl px-4 py-2.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center space-x-2 text-slate-400">
              <Sparkles className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>Dynamic Balance Roll-over Active:</strong> Closing balance of{' '}
                <strong className="text-white font-mono">QAR {currentStatement.closingBalance.toFixed(2)}</strong> syncs automatically as the opening balance for next month. Modifying previous months cascades and recalculates all subsequent statements in real time.
              </span>
            </div>
            <span className="text-[10px] font-mono font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-500/30 px-2.5 py-0.5 rounded-full shrink-0">
              ✓ Cascading Auto-Sync Engine
            </span>
          </div>

          {/* Metric Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            
            {/* Opening Balance */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
                <span>Opening Balance</span>
                <Clock className="w-4 h-4 text-slate-400" />
              </div>
              <div className="mt-2">
                <p className="text-lg sm:text-xl font-bold text-white font-mono">
                  QAR {currentStatement.openingBalance.toFixed(2)}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Brought forward from previous month
                </p>
              </div>
            </div>

            {/* Total Receipts */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between text-emerald-400 text-xs font-semibold">
                <span>Petty Cash Receipts</span>
                <TrendingUp className="w-4 h-4 text-emerald-400" />
              </div>
              <div className="mt-2">
                <p className="text-lg sm:text-xl font-bold text-emerald-400 font-mono">
                  QAR {currentStatement.totalReceipts.toFixed(2)}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Total cash replenishment
                </p>
              </div>
            </div>

            {/* Total Payments */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col justify-between">
              <div className="flex items-center justify-between text-rose-400 text-xs font-semibold">
                <span>Total Disbursements</span>
                <TrendingDown className="w-4 h-4 text-rose-400" />
              </div>
              <div className="mt-2">
                <p className="text-lg sm:text-xl font-bold text-rose-400 font-mono">
                  QAR {currentStatement.totalPayments.toFixed(2)}
                </p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  Total petty cash expenses
                </p>
              </div>
            </div>

            {/* Closing Balance (Highlighted Box matching PDF) */}
            <div className={`border-2 rounded-xl p-4 flex flex-col justify-between relative overflow-hidden ${
              currentStatement.closingBalance < 0
                ? 'bg-red-500/10 border-red-500/50'
                : 'bg-amber-500/10 border-amber-500/40'
            }`}>
              <div className={`flex items-center justify-between text-xs font-bold ${
                currentStatement.closingBalance < 0 ? 'text-red-400' : 'text-amber-300'
              }`}>
                <span>Petty Cash Balance</span>
                <Receipt className={`w-4 h-4 ${currentStatement.closingBalance < 0 ? 'text-red-400' : 'text-amber-400'}`} />
              </div>
              <div className="mt-2">
                <p className={`text-xl sm:text-2xl font-black font-mono ${
                  currentStatement.closingBalance < 0 ? 'text-red-400' : 'text-amber-300'
                }`}>
                  QAR {currentStatement.closingBalance.toFixed(2)}
                </p>
                <p className={`text-[10px] mt-0.5 font-semibold ${
                  currentStatement.closingBalance < 0 ? 'text-red-300/90' : 'text-amber-400/80'
                }`}>
                  {currentStatement.closingBalance < 0 ? 'Deficit / Insufficient Balance' : 'Net in-hand closing balance'}
                </p>
              </div>
            </div>
          </div>

          {/* Search and Filters Bar */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="relative flex-1 w-full max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search description, QID, voucher or HOA..."
                className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto overflow-x-auto pb-1 sm:pb-0 flex-nowrap shrink-0">
              {/* Type Filter */}
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as any)}
                className="bg-slate-900 border border-slate-800 text-slate-200 text-xs rounded-xl px-3 py-2 focus:outline-none focus:border-amber-400 shrink-0"
              >
                <option value="ALL">All Transactions</option>
                <option value="RECEIPTS">Receipts Only</option>
                <option value="PAYMENTS">Payments Only</option>
              </select>

              {/* HOA Filter */}
              <select
                value={selectedHoaFilter}
                onChange={(e) => setSelectedHoaFilter(e.target.value)}
                className="bg-slate-900 border border-slate-800 text-slate-200 text-xs rounded-xl px-3 py-2 focus:outline-none focus:border-amber-400 max-w-[180px] truncate shrink-0"
              >
                <option value="ALL">All Categories (HOA)</option>
                {HOA_PRESETS.map(h => (
                  <option key={h} value={h}>{h}</option>
                ))}
              </select>
            </div>
          </div>

          {/* OFFICIAL PETTY CASH STATEMENT TABLE (Styled according to Midnight Glass Theme) */}
          <div className="bg-slate-900/90 border border-slate-800/90 rounded-2xl p-3.5 sm:p-6 md:p-8 shadow-2xl backdrop-blur-xl font-sans relative overflow-x-clip print:bg-white print:text-black print:border-slate-300 print:shadow-none">
            {/* Top specular glow line */}
            <div className="absolute top-0 left-0 right-0 h-px bg-gradient-to-r from-transparent via-cyan-400/40 to-transparent pointer-events-none" />
            
            {/* Header Block matching theme */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4 pb-3">
              <div className="w-full sm:w-[18%] flex justify-center sm:justify-start items-center">
                <div className="p-1 rounded-2xl bg-white border border-slate-200 shadow-md flex items-center justify-center shrink-0">
                  <CompanyLogo 
                    size={72} 
                    className="w-14 h-14 sm:w-20 sm:h-20" 
                    alt={`${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} Logo`}
                    shape="rounded"
                  />
                </div>
              </div>
              <div className="w-full sm:w-[82%] text-center">
                <h1 className="text-lg sm:text-2xl font-black text-white uppercase tracking-wider">
                  PETTY CASH STATEMENT
                </h1>
                <h2 className="text-xs sm:text-base font-extrabold text-cyan-400 leading-tight uppercase tracking-tight mt-1">
                  {(company?.name?.trim() || DEFAULT_COMPANY_NAME_EN).toUpperCase()}
                </h2>
                <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium mt-1">
                  CR NUMBER: {company?.crNumber || ''}, {company?.address || ''}
                </p>
                <div className="flex justify-center items-center flex-wrap gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-semibold mt-2.5">
                  <span className="border border-cyan-500/40 bg-cyan-950/40 text-cyan-300 font-bold px-2.5 sm:px-3 py-1 rounded-xl shadow-sm flex items-center space-x-1">
                    <Building2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Dept: {currentStatement.department || 'Human Resources'}</span>
                  </span>
                  <span className="border border-slate-700/80 bg-slate-800/80 text-slate-200 px-2.5 sm:px-3 py-1 rounded-xl shadow-sm">
                    Month Period: <strong className="text-cyan-300">{currentStatement.periodLabel}</strong>
                  </span>
                  <span className={`border px-2.5 sm:px-3 py-1 rounded-xl shadow-sm font-bold ${
                    currentStatement.status === 'Closed'
                      ? 'border-emerald-500/40 bg-emerald-950/40 text-emerald-300'
                      : 'border-cyan-500/40 bg-cyan-950/40 text-cyan-300'
                  }`}>
                    Status: {currentStatement.status.toUpperCase()}
                  </span>
                  <span className="border border-slate-700/80 bg-slate-800/80 text-slate-300 font-mono px-2.5 sm:px-3 py-1 rounded-xl shadow-sm">
                    Doc Ref: <span className="text-amber-400 font-bold">PC-{currentStatement.month}-{currentStatement.year}</span>
                  </span>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-800 my-4 shadow-sm" />

            {/* Info Strip & Prominent Balance Box */}
            <div className="flex flex-col sm:flex-row items-center justify-between py-2 gap-4 mb-3">
              <div className="text-xs text-slate-300 space-y-1 text-center sm:text-left">
                <p className="flex flex-wrap items-center justify-center sm:justify-start gap-x-3 gap-y-1 text-xs">
                  <span className="text-slate-400">Opening Balance: <strong className="text-white font-mono">QAR {currentStatement.openingBalance.toFixed(2)}</strong></span>
                  <span className="text-slate-600 hidden sm:inline">•</span>
                  <span className="text-emerald-400">Total Receipts: <strong className="text-emerald-300 font-mono">QAR {currentStatement.totalReceipts.toFixed(2)}</strong></span>
                  <span className="text-slate-600 hidden sm:inline">•</span>
                  <span className="text-rose-400">Total Payments: <strong className="text-rose-300 font-mono">QAR {currentStatement.totalPayments.toFixed(2)}</strong></span>
                </p>
                <p className="text-[11px] text-slate-400 font-medium">
                  State of Qatar Labour & Commercial Standard • Official Petty Cash Expense Register • Currency: QAR
                </p>
              </div>

              {/* Prominent Balance Box matching Midnight Glass styling */}
              <div className={`border-2 p-3 rounded-xl text-center w-full sm:w-auto min-w-[190px] shadow-lg transition-all ${
                currentStatement.closingBalance < 0
                  ? 'border-rose-500/50 bg-rose-950/40 text-rose-300 shadow-rose-950/30'
                  : 'border-cyan-400/50 bg-gradient-to-br from-slate-900 via-slate-950 to-slate-900 text-white shadow-[0_0_20px_rgba(6,182,212,0.18)]'
              }`}>
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-cyan-300 flex items-center justify-center space-x-1.5">
                  <Wallet className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Petty Cash Balance</span>
                </p>
                <p className={`text-xl sm:text-2xl font-black font-mono mt-1 ${
                  currentStatement.closingBalance < 0 ? 'text-rose-400' : 'text-white'
                }`}>
                  <span className="text-xs font-bold text-cyan-400 mr-1.5">QAR</span>
                  {currentStatement.closingBalance.toFixed(2)}
                </p>
                <p className="text-[9px] font-semibold text-slate-400 mt-0.5">
                  (AS PER ENTRY)
                </p>
              </div>
            </div>

            {/* Mobile horizontal scroll indicator & quick Statement Preview trigger */}
            <div className="mt-3 lg:hidden flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-cyan-300/90 px-1 print:hidden">
              <div className="flex items-center gap-2">
                <span>Official Ledger Statement</span>
                <span className="text-slate-400">• Swipe &larr; / &rarr;</span>
              </div>
              <button
                type="button"
                data-compact="true"
                onClick={() => setShowPrintPreviewModal(true)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 font-bold text-[11px] hover:bg-cyan-500/30 transition cursor-pointer"
              >
                <Eye className="w-3 h-3 text-cyan-300 shrink-0" />
                <span>Actual Statement Preview</span>
              </button>
            </div>

            {/* Statement Table styled to Midnight Glass theme */}
            <div className="mt-2 sm:mt-4 w-full max-w-full overflow-x-auto touch-pan-x rounded-xl border border-slate-800 shadow-xl bg-slate-950/60 backdrop-blur-md print:overflow-visible print:border-slate-300">
              <table className={`${!isClosed && canEdit ? 'w-[940px]' : 'w-[856px]'} min-w-full lg:w-full print:w-full print:min-w-0 border-collapse border border-slate-800 text-xs table-auto lg:table-fixed print:table-fixed`}>
                <thead>
                  <tr className="bg-slate-950/90 text-slate-200 font-bold border-b border-slate-800">
                    <th className="border border-slate-800 px-2.5 py-3 text-center w-[100px] min-w-[100px] text-cyan-300 whitespace-nowrap">Date</th>
                    <th className="border border-slate-800 px-2.5 py-3 text-center w-[135px] min-w-[135px] text-slate-300 whitespace-nowrap">HOA</th>
                    <th className="border border-slate-800 px-3.5 py-3 text-left w-[285px] min-w-[285px] lg:w-auto text-slate-200 whitespace-nowrap">Particulars</th>
                    <th className="border border-slate-800 px-2.5 py-3 text-right w-[102px] min-w-[102px] text-emerald-400 whitespace-nowrap">Receipt</th>
                    <th className="border border-slate-800 px-2.5 py-3 text-right w-[102px] min-w-[102px] text-rose-400 whitespace-nowrap">Payment</th>
                    <th className="border border-slate-800 px-2.5 py-3 text-right w-[132px] min-w-[132px] bg-cyan-950/30 text-cyan-300 whitespace-nowrap">
                      <div className="flex flex-col items-end">
                        <span className="text-cyan-300 font-bold">Balance</span>
                        <span className="text-[9px] font-normal text-slate-400 uppercase tracking-tighter">(As Per Entry)</span>
                      </div>
                    </th>
                    {!isClosed && canEdit && <th className="border border-slate-800 px-1.5 py-3 text-center w-[84px] min-w-[84px] text-slate-400 print:hidden whitespace-nowrap">Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {filteredTransactions.length === 0 ? (
                    <tr>
                      <td colSpan={isClosed ? 6 : 7} className="border border-slate-800 p-8 text-center text-slate-400 font-medium italic">
                        No transactions found for the selected criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredTransactions.map((tx, idx) => {
                      const isOpening = (tx.hoa === 'Opening' || /opening balance/i.test(tx.particulars)) && idx === 0;
                      return (
                        <tr key={tx.id} className="hover:bg-slate-850/60 transition-colors border-b border-slate-800">
                          {/* Date */}
                          <td className="border border-slate-800 px-2.5 py-2.5 w-[100px] min-w-[100px] text-center font-mono font-medium whitespace-nowrap text-slate-300 align-top">
                            {tx.date || '-'}
                          </td>

                          {/* HOA */}
                          <td className="border border-slate-800 px-2.5 py-2.5 w-[135px] min-w-[135px] text-center text-slate-300 font-semibold align-top break-words whitespace-normal">
                            {typeof tx.hoa === 'string' ? (tx.hoa || '-') : (tx.hoa ? String(tx.hoa) : '-')}
                          </td>

                          {/* Particulars with dynamic row height and safe word wrapping */}
                          <td className="border border-slate-800 px-3.5 py-2.5 w-[285px] min-w-[285px] lg:w-auto text-slate-100 font-medium align-top h-auto">
                            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 w-full">
                              <div className="min-w-0 flex-1 break-words whitespace-normal text-xs leading-relaxed">
                                {(() => {
                                  const text = typeof tx.particulars === 'string' ? tx.particulars : (tx.particulars ? String(tx.particulars) : '');
                                  const qidMatch = text.match(/-(\d{11})$/);
                                  if (qidMatch) {
                                    const qid = qidMatch[1];
                                    const prefix = text.slice(0, -12);
                                    return (
                                      <span className={isOpening ? 'font-bold text-white' : ''}>
                                        <span className="break-words text-slate-100">{prefix}</span>
                                        <span className="inline-flex items-center space-x-1 px-2 py-0.5 bg-amber-500/15 text-amber-300 border border-amber-500/30 rounded font-mono font-bold text-[10px] ml-1.5 align-middle shrink-0 shadow-sm">
                                          <CreditCard className="w-2.5 h-2.5 text-amber-400" />
                                          <span>QID: {qid}</span>
                                        </span>
                                      </span>
                                    );
                                  }
                                  return <span className={`break-words ${isOpening ? 'font-bold text-white' : 'text-slate-100'}`}>{text}</span>;
                                })()}
                              </div>
                              {tx.voucherNo && (
                                <span className="text-[10px] font-mono bg-slate-800 text-cyan-300 px-2 py-0.5 rounded border border-slate-700 shrink-0 self-start mt-0.5 shadow-sm whitespace-nowrap">
                                  {typeof tx.voucherNo === 'string' ? tx.voucherNo : String(tx.voucherNo)}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Receipt */}
                          <td className="border border-slate-800 px-2.5 py-2.5 w-[102px] min-w-[102px] text-right font-mono font-bold text-emerald-400 whitespace-nowrap align-top">
                            {tx.receiptAmount !== undefined && tx.receiptAmount !== null && tx.receiptAmount !== 0
                              ? (Number.isInteger(Number(tx.receiptAmount) * 100) ? Number(tx.receiptAmount).toFixed(2) : String(tx.receiptAmount))
                              : ''}
                          </td>

                          {/* Payment */}
                          <td className="border border-slate-800 px-2.5 py-2.5 w-[102px] min-w-[102px] text-right font-mono font-bold text-rose-400 whitespace-nowrap align-top">
                            {tx.paymentAmount !== undefined && tx.paymentAmount !== null && tx.paymentAmount !== 0
                              ? (Number.isInteger(Number(tx.paymentAmount) * 100) ? Number(tx.paymentAmount).toFixed(2) : String(tx.paymentAmount))
                              : ''}
                          </td>

                          {/* Balance */}
                          <td className={`border border-slate-800 px-2.5 py-2.5 w-[132px] min-w-[132px] text-right font-mono font-bold whitespace-nowrap align-top ${
                            (tx.balance !== undefined && tx.balance < 0)
                              ? 'text-rose-400 bg-rose-950/30'
                              : 'text-cyan-300 bg-cyan-950/25'
                          }`}>
                            <span className={`text-[10px] font-normal mr-1 ${
                              (tx.balance !== undefined && tx.balance < 0) ? 'text-rose-400/80' : 'text-slate-400'
                            }`}>QAR</span>
                            {tx.balance !== undefined 
                              ? (Number.isInteger(Number(tx.balance) * 100) ? Number(tx.balance).toFixed(2) : String(tx.balance))
                              : '-'}
                          </td>

                          {/* Row Actions */}
                          {!isClosed && canEdit && (
                            <td className="border border-slate-800 px-1.5 py-2 w-[84px] min-w-[84px] text-center whitespace-nowrap align-top print:hidden">
                              <div className="flex items-center justify-center space-x-1">
                                <button
                                  type="button"
                                  data-compact="true"
                                  onClick={() => handleOpenEditModal(tx)}
                                  className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center hover:bg-slate-800 rounded text-slate-400 hover:text-cyan-300 transition"
                                  title={isOpening ? "Edit Opening Balance" : "Edit entry (Date, HOA, Particulars, Amount, Voucher)"}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                {!isOpening && (
                                  <button
                                    type="button"
                                    data-compact="true"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setTxToDelete(tx);
                                    }}
                                    className="w-8 h-8 sm:w-7 sm:h-7 flex items-center justify-center hover:bg-rose-950/50 rounded text-slate-400 hover:text-rose-400 transition"
                                    title="Delete entry"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}

                  {/* Render simulated blank ledger lines to match the authentic paper layout if less than 8 rows */}
                  {Array.from({ length: Math.max(0, 8 - filteredTransactions.length) }).map((_, index) => (
                    <tr key={`blank-${index}`} className="border-b border-slate-800/60 h-7 text-transparent select-none">
                      <td className="border border-slate-800/60">&nbsp;</td>
                      <td className="border border-slate-800/60">&nbsp;</td>
                      <td className="border border-slate-800/60">&nbsp;</td>
                      <td className="border border-slate-800/60">&nbsp;</td>
                      <td className="border border-slate-800/60">&nbsp;</td>
                      <td className="border border-slate-800/60">&nbsp;</td>
                      {!isClosed && canEdit && <td className="border border-slate-800/60 print:hidden">&nbsp;</td>}
                    </tr>
                  ))}
                </tbody>

                {/* Totals Row */}
                <tfoot>
                  <tr className="bg-slate-950 text-white font-bold border-t-2 border-slate-700">
                    <td colSpan={3} className="border border-slate-800 px-4 py-3 text-right uppercase tracking-wider text-slate-300 text-xs whitespace-nowrap">
                      Totals (QAR):
                    </td>
                    <td className="border border-slate-800 px-3 py-3 text-right font-mono text-emerald-400 text-sm font-bold whitespace-nowrap">
                      {currentStatement.totalReceipts.toFixed(2)}
                    </td>
                    <td className="border border-slate-800 px-3 py-3 text-right font-mono text-rose-400 text-sm font-bold whitespace-nowrap">
                      {currentStatement.totalPayments.toFixed(2)}
                    </td>
                    <td className={`border border-slate-800 px-3 py-3 text-right font-mono font-black text-sm whitespace-nowrap ${
                      currentStatement.closingBalance < 0
                        ? 'text-rose-400 bg-rose-950/40'
                        : 'text-cyan-300 bg-cyan-950/40'
                    }`}>
                      {currentStatement.closingBalance.toFixed(2)}
                    </td>
                    {!isClosed && canEdit && <td className="border border-slate-800 print:hidden"></td>}
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Quick Ledger Helper & Add Row Action */}
            {!isClosed && canEdit && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 print:hidden pt-3 border-t border-slate-800/80">
                <div className="text-xs text-slate-400 font-medium flex items-center space-x-2">
                  <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0"></span>
                  <span>
                    Running balance is automatically computed and displayed per entry. Click <strong className="text-cyan-300">Edit</strong> on any entry to modify particulars, amount, or voucher.
                  </span>
                </div>
                <button
                  onClick={() => handleOpenAddModal()}
                  className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-xl flex items-center space-x-1.5 shadow-md transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add New Entry to Statement</span>
                </button>
              </div>
            )}

            {/* Signatures Section matching official format */}
            <div className="mt-8 sm:mt-12 pt-6 border-t border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-8">
              
              {/* Prepared By: Custodian */}
              <div className="min-w-[180px]">
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                  Prepared By (Custodian)
                </p>
                <div className="h-12 flex items-end">
                  <div className="w-44 border-b border-slate-700"></div>
                </div>
                <p className="text-sm font-bold text-white mt-2">
                  {currentStatement.preparedBy || 'Authorized Signatory'}
                </p>
                <p className="text-[11px] text-cyan-400 font-semibold">
                  {currentStatement.preparedByDesignation || 'HR Manager'} • {currentStatement.department || 'Human Resources'}
                </p>
              </div>

              {/* Reviewed / Approved By: GM Operations */}
              <div className="min-w-[180px]">
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                  Reviewed / Approved By (GM)
                </p>
                <div className="h-12 flex items-end">
                  <div className="w-44 border-b border-slate-700"></div>
                </div>
                <p className="text-sm font-bold text-white mt-2">
                  {currentStatement.gmApprovedBy || currentStatement.approvedBy || 'General Manager'}
                </p>
                <p className="text-[11px] text-cyan-400 font-medium">
                  {currentStatement.approverDesignation || 'GM Operations'}
                  {currentStatement.gmApprovedAt ? ` • Approved ${new Date(currentStatement.gmApprovedAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Qatar' })}` : ''}
                </p>
              </div>

              {/* Verified & Closed By: Finance / Accounts */}
              <div className="min-w-[180px]">
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                  Verified &amp; Reconciled By (Finance)
                </p>
                <div className="h-12 flex items-end">
                  <div className="w-44 border-b border-slate-700"></div>
                </div>
                <p className="text-sm font-bold text-white mt-2">
                  {currentStatement.financeApprovedBy || (currentStatement.status === 'Closed' ? 'Accounts & Finance' : 'Pending Verification')}
                </p>
                <p className="text-[11px] text-purple-400 font-medium">
                  Finance &amp; Accounts Division
                  {currentStatement.financeApprovedAt ? ` • Audited ${new Date(currentStatement.financeApprovedAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Qatar' })}` : ''}
                </p>
              </div>
            </div>

            {/* Document Footer */}
            <div className="mt-8 pt-4 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-1 text-center sm:text-left text-[11px] text-slate-500">
              <span>{company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} • Doha, Qatar</span>
              <span>Doc Ref: ATC-HR-PC-{currentStatement.year}-{String(currentStatement.month).padStart(2, '0')}</span>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB: HR PETTY CASH REQUEST FOR VISA/QID RENEWAL (TO ACCOUNTS THROUGH GM) */}
      {activeSubTab === 'visa-requests' && (
        <VisaRenewalRequestView
          onNavigateToPettyCash={(statementId) => {
            setSelectedPettyCashStatementId(statementId);
            setActiveSubTab('petty-cash');
          }}
        />
      )}

      {/* SUB-TAB 2: MONTHLY CLOSURES & REGISTER ARCHIVE */}
      {activeSubTab === 'closures' && (
        !canViewFinancial ? (
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-8 text-center space-y-2">
            <Lock className="w-8 h-8 text-amber-400 mx-auto" />
            <h3 className="text-sm font-bold text-white">Restricted Financial Ledger</h3>
            <p className="text-xs text-slate-400">Monthly closures & financial registers are visible only to HR / HR Manager, GM, Super Admin, and Management.</p>
          </div>
        ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-white flex items-center space-x-2">
                <History className="w-4 h-4 text-amber-400" />
                <span>Monthly Petty Cash Closure Register</span>
              </h2>
              <p className="text-xs text-slate-400">
                Audit history of closed and in-progress monthly statements with rollover closing balances.
              </p>
            </div>

            <button
              onClick={() => {
                const nextM = currentStatement.month === 12 ? 1 : currentStatement.month + 1;
                const nextY = currentStatement.month === 12 ? currentStatement.year + 1 : currentStatement.year;
                setNewMonthNumber(nextM);
                setNewYearNumber(nextY);
                setNewOpeningBalance(currentStatement.closingBalance);
                setShowNewMonthModal(true);
              }}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3 py-1.5 rounded-xl text-xs transition flex items-center space-x-1.5 shadow"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Initialize New Month</span>
            </button>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950/80 text-slate-400 uppercase tracking-wider font-semibold border-b border-slate-800">
                  <tr>
                    <th className="px-4 py-3">Month / Period</th>
                    <th className="px-4 py-3 text-right">Opening (QAR)</th>
                    <th className="px-4 py-3 text-right">Total Receipts</th>
                    <th className="px-4 py-3 text-right">Total Payments</th>
                    <th className="px-4 py-3 text-right">Closing Balance</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3">Prepared / Approved By</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {filteredStatementsByDept.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-500">
                        <Landmark className="w-8 h-8 mx-auto mb-2 text-slate-600" />
                        <p className="font-semibold text-slate-300">No Petty Cash Statements Recorded</p>
                        <p className="text-[11px] text-slate-500 mt-1">
                          {canViewHR
                            ? 'No statements found for the active filter.'
                            : 'HR Department Petty Cash is confidential and restricted to Super Admin, Accountant, Finance, Management, General Manager, HR Manager and HR Department.'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredStatementsByDept.map(st => (
                      <tr 
                        key={st.id} 
                        className={`hover:bg-slate-800/50 transition ${selectedPettyCashStatementId === st.id ? 'bg-amber-500/10' : ''}`}
                      >
                        <td className="px-4 py-3.5 font-bold text-slate-100 flex items-center space-x-2">
                          <Calendar className="w-3.5 h-3.5 text-amber-400" />
                          <span>{st.periodLabel}</span>
                          {selectedPettyCashStatementId === st.id && (
                            <span className="text-[10px] bg-amber-500/20 text-amber-300 px-1.5 py-0.2 rounded font-mono">
                              SELECTED
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-slate-300">
                          {st.openingBalance.toFixed(2)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-emerald-400 font-semibold">
                          {st.totalReceipts.toFixed(2)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-rose-400 font-semibold">
                          {st.totalPayments.toFixed(2)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono text-amber-300 font-bold">
                          {st.closingBalance.toFixed(2)}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          {st.status === 'Closed' ? (
                            <span className="inline-flex items-center space-x-1 text-[10px] font-bold bg-slate-800 text-emerald-400 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                              <Lock className="w-2.5 h-2.5" />
                              <span>Closed</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center space-x-1 text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                              <span>Open</span>
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3.5 text-slate-400">
                          <p className="text-slate-200 font-medium">{st.preparedBy || 'Authorized Signatory'} ({st.preparedByDesignation || 'HR Manager'})</p>
                          <p className="text-[10px] text-slate-500">Approver: {st.approvedBy || 'General Manager'}</p>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="flex items-center justify-end space-x-1.5">
                            <button
                              onClick={() => {
                                setSelectedPettyCashStatementId(st.id);
                                setActiveSubTab('petty-cash');
                              }}
                              className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 py-1 rounded-lg text-xs font-semibold transition"
                            >
                              Open Ledger
                            </button>
                            <button
                              onClick={() => downloadPettyCashPDF(st, company)}
                              className="group p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-rose-400 transition"
                              title="Download PDF"
                            >
                              <PdfDownloadIcon size={16} />
                            </button>
                            <button
                              onClick={() => openPettyCashPrintWindow(st, company)}
                              className="p-1 hover:bg-slate-800 rounded text-slate-400 hover:text-amber-400 transition"
                              title="Print Statement"
                            >
                              <Printer className="w-3.5 h-3.5" />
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
        </div>
        )
      )}

      {/* SUB-TAB 3: ANALYTICS & EXPENSE BREAKDOWN */}
      {activeSubTab === 'analytics' && (
        !canViewFinancial ? (
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-8 text-center space-y-2">
            <Lock className="w-8 h-8 text-amber-400 mx-auto" />
            <h3 className="text-sm font-bold text-white">Restricted Financial Analytics</h3>
            <p className="text-xs text-slate-400">Financial expense analytics are visible only to HR / HR Manager, GM, Super Admin, and Management.</p>
          </div>
        ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          
          {/* Category Breakdown */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl">
            <h3 className="text-sm font-bold text-white flex items-center space-x-2 mb-4">
              <BarChart3 className="w-4 h-4 text-amber-400" />
              <span>Disbursements by Head of Account (HOA) - {currentStatement.periodLabel}</span>
            </h3>

            {hoaBreakdown.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">No payment disbursements recorded for this month.</p>
            ) : (
              <div className="space-y-3">
                {hoaBreakdown.map(([cat, amt]) => {
                  const percentage = currentStatement.totalPayments > 0 
                    ? Math.round((amt / currentStatement.totalPayments) * 100) 
                    : 0;
                  return (
                    <div key={cat} className="space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="font-semibold text-slate-200">{cat}</span>
                        <span className="font-mono text-amber-400 font-bold">
                          QAR {amt.toFixed(2)} ({percentage}%)
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-gradient-to-r from-amber-500 to-amber-300 rounded-full transition-all duration-300"
                          style={{ width: `${percentage}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Reconciliation Audit Info */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Statement Audit & Compliance Card</span>
            </h3>

            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-slate-800/80">
                <span className="text-slate-400">Statement Reference:</span>
                <span className="font-mono text-slate-200 font-bold">ATC-PC-{currentStatement.id}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/80">
                <span className="text-slate-400">Closure Status:</span>
                <span className={currentStatement.status === 'Closed' ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                  {currentStatement.status.toUpperCase()}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/80">
                <span className="text-slate-400">Prepared By:</span>
                <span className="text-slate-200 font-medium">
                  {currentStatement.preparedBy} ({currentStatement.preparedByDesignation || 'HR Manager'})
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-800/80">
                <span className="text-slate-400">Approver:</span>
                <span className="text-slate-200 font-medium">{currentStatement.approvedBy} ({currentStatement.approverDesignation})</span>
              </div>
              {currentStatement.closedAt && (
                <div className="flex justify-between py-1 border-b border-slate-800/80">
                  <span className="text-slate-400">Closed Timestamp:</span>
                  <span className="font-mono text-slate-300">
                    {new Date(currentStatement.closedAt).toLocaleString('en-GB', { timeZone: 'Asia/Qatar' })} AST
                  </span>
                </div>
              )}
              {currentStatement.notes && (
                <div className="pt-1">
                  <span className="text-slate-400 block mb-1">Reconciliation Notes:</span>
                  <p className="text-slate-300 italic bg-slate-900 p-2 rounded border border-slate-800">
                    "{currentStatement.notes}"
                  </p>
                </div>
              )}
            </div>

            <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-amber-200/90 leading-relaxed">
              Petty cash statements must be closed on a monthly basis following physical cash verification and voucher sign-offs as per Qatar standard financial internal audit guidelines.
            </div>
          </div>
        </div>
        )
      )}

      {/* MODAL: ADD / EDIT PETTY CASH TRANSACTION */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-200 my-auto">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between bg-slate-950/80 shrink-0">
              <div className="flex items-center space-x-2">
                <Receipt className="w-4 h-4 text-amber-400" />
                <h3 className="font-bold text-sm text-white">
                  {editingTransaction ? 'Edit Petty Cash Transaction' : `Add Entry to ${currentStatement.periodLabel}`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTransaction} className="flex flex-col flex-1 min-h-0 overflow-hidden text-xs">
              <div className="p-5 space-y-4 overflow-y-auto flex-1">
                {formError && (
                  <div className="p-3 bg-red-950/80 border border-red-500 rounded-xl text-red-200 text-xs font-semibold flex items-center space-x-2">
                    <span>⚠️ {formError}</span>
                  </div>
                )}
                
                {/* Type Switcher */}
              <div>
                <label className="block text-slate-400 font-semibold mb-1.5">Transaction Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormTxType('Payment')}
                    className={`py-2 rounded-xl font-bold transition flex items-center justify-center space-x-1.5 ${
                      formTxType === 'Payment'
                        ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    <TrendingDown className="w-3.5 h-3.5" />
                    <span>Disbursement (Payment)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFormTxType('Receipt')}
                    className={`py-2 rounded-xl font-bold transition flex items-center justify-center space-x-1.5 ${
                      formTxType === 'Receipt'
                        ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>Replenishment (Receipt)</span>
                  </button>
                </div>
              </div>

              {/* Date & Voucher # */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Date (DD/MM/YYYY) *</label>
                  <input
                    type="text"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    placeholder="e.g. 10/09/2026"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Voucher / Ref #</label>
                  <input
                    type="text"
                    value={formVoucherNo}
                    onChange={(e) => setFormVoucherNo(e.target.value)}
                    placeholder="e.g. PC-09-03"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              {/* Head of Account (HOA) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-slate-400 font-semibold text-xs">Head of Account (HOA) *</label>
                  <button
                    type="button"
                    onClick={() => setIsEmployeeExpense(!isEmployeeExpense)}
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-lg border transition flex items-center space-x-1 ${
                      isEmployeeExpense 
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40' 
                        : 'bg-slate-800 text-slate-400 border-slate-700 hover:text-slate-200'
                    }`}
                  >
                    <User className="w-3 h-3" />
                    <span>{isEmployeeExpense ? 'Employee Expense (Linked)' : '+ Link Employee QID'}</span>
                  </button>
                </div>
                <select
                  value={formHoa}
                  onChange={(e) => {
                    const newHoa = e.target.value;
                    setFormHoa(newHoa);
                    if (isEmployeeRelatedHoa(newHoa)) {
                      setIsEmployeeExpense(true);
                    }
                    if (empSearchInput.trim()) {
                      const narration = buildNarrationText(empSearchInput, selectedEmpQid, newHoa, formCustomHoa);
                      setFormParticulars(narration);
                    }
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-400"
                >
                  {HOA_PRESETS.map(h => (
                    <option key={h} value={h}>{h}</option>
                  ))}
                  <option value="CUSTOM">+ Custom Head of Account...</option>
                </select>
                {formHoa === 'CUSTOM' && (
                  <input
                    type="text"
                    required
                    value={formCustomHoa}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormCustomHoa(val);
                      if (empSearchInput.trim()) {
                        const narration = buildNarrationText(empSearchInput, selectedEmpQid, 'CUSTOM', val);
                        setFormParticulars(narration);
                      }
                    }}
                    placeholder="Enter custom HOA name..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white mt-2 focus:outline-none focus:border-amber-400"
                  />
                )}
              </div>

              {/* Employee Selection & Automatic QID Population Card */}
              {isEmployeeExpense && (
                <div className="relative z-30 bg-slate-950/95 border border-amber-500/40 rounded-xl p-3.5 space-y-3.5 shadow-inner">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2 text-amber-300 font-semibold text-xs">
                      <CreditCard className="w-4 h-4 text-amber-400" />
                      <span>Employee & Qatar ID (QID) Directory Auto-Link</span>
                    </div>
                    <span className="text-[10px] text-amber-400/90 bg-amber-500/10 px-2 py-0.5 rounded-full border border-amber-500/30">
                      {allEmployeesList.length} Directory Employees Linked
                    </span>
                  </div>

                  {/* Quick Pick Site Personnel */}
                  {quickPickEmployees.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-[10px] text-slate-400 font-medium">
                          Quick Pick Site Personnel:
                        </label>
                        {(formHoa === 'Visa Renewal' || formHoa === 'QID Renewal & Fees') && (
                          <span className="text-[10px] text-emerald-400 font-medium">
                            Showing personnel due for renewal
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {quickPickEmployees.map(preset => (
                          <button
                            key={preset.id || preset.qid || preset.name}
                            type="button"
                            onClick={() => handleSelectEmployee(preset.name, preset.qid, preset.id)}
                            className={`text-[11px] px-2 py-1 rounded-lg border transition flex items-center space-x-1.5 ${
                              selectedEmpQid === preset.qid || empSearchInput.toLowerCase().includes(preset.name.toLowerCase())
                                ? 'bg-amber-500 text-slate-950 font-bold border-amber-400 shadow'
                                : 'bg-slate-900 hover:bg-slate-850 text-slate-300 border-slate-700 hover:border-slate-600'
                            }`}
                          >
                            <span className="w-4 h-4 rounded-full bg-slate-800 text-[9px] flex items-center justify-center font-bold text-amber-300">
                              {getEmpInitials(preset.name)}
                            </span>
                            <span>{preset.name}</span>
                            {preset.effectiveExpiry ? (
                              <span className={`font-mono text-[9px] ${preset.isRenewed ? 'text-emerald-400 font-semibold' : 'text-amber-400'}`}>
                                (QID Exp: {preset.effectiveExpiry})
                              </span>
                            ) : (
                              <span className="font-mono text-[9px] opacity-75">({preset.qid || 'No QID'})</span>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Full-width Employee Directory Search & Dropdown Picker */}
                  <div className="relative z-50" ref={empDropdownRef}>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-slate-300 text-[11px] font-semibold">
                        Search & Link Employee (Strict Employee Directory Match) *
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowEmpDropdown(prev => !prev)}
                        className="text-[10px] text-amber-400 hover:text-amber-300 flex items-center space-x-1"
                      >
                        <span>{showEmpDropdown ? 'Hide Employee List' : 'Browse All Employees'}</span>
                        <ChevronDown className={`w-3 h-3 transition-transform ${showEmpDropdown ? 'rotate-180' : ''}`} />
                      </button>
                    </div>

                    <div className="relative">
                      <Search className="w-4 h-4 text-amber-400 absolute left-3 top-2.5 pointer-events-none" />
                      <input
                        type="text"
                        value={empSearchInput}
                        onChange={(e) => handleEmpInputChange(e.target.value)}
                        onFocus={() => setShowEmpDropdown(true)}
                        placeholder="Type employee name (strict match against Employee Directory...)"
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-20 py-2 text-white font-medium text-xs focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/30 transition shadow-inner"
                      />
                      <div className="absolute right-2 top-1.5 flex items-center space-x-1">
                        {empSearchInput && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEmpId('');
                              setEmpSearchInput('');
                              setSelectedEmpQid('');
                              setFormParticulars('');
                              setShowEmpDropdown(true);
                            }}
                            className="p-1 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition"
                            title="Clear search"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowEmpDropdown(prev => !prev)}
                          className="p-1 rounded-md text-slate-400 hover:text-amber-400 hover:bg-slate-800 transition"
                          title="Toggle employee directory list"
                        >
                          <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showEmpDropdown ? 'rotate-180 text-amber-400' : ''}`} />
                        </button>
                      </div>
                    </div>

                    {/* Prominent High-Visibility Dropdown Suggestions (Always in forward view) */}
                    {showEmpDropdown && (
                      <div className="absolute left-0 right-0 top-full mt-1.5 z-[100] bg-slate-900 border border-amber-500/60 rounded-xl shadow-2xl overflow-hidden ring-1 ring-amber-500/30">
                        {/* Dropdown Header */}
                        <div className="px-3.5 py-2 bg-slate-950 border-b border-slate-800 flex items-center justify-between text-[11px]">
                          <div className="flex items-center space-x-1.5">
                            <User className="w-3.5 h-3.5 text-amber-400" />
                            <span className="font-semibold text-amber-300">
                              Workforce Directory ({suggestedEmployees.length} matching)
                            </span>
                          </div>
                          {(formHoa === 'Visa Renewal' || formHoa === 'QID Renewal & Fees') && (
                            <button
                              type="button"
                              onClick={() => setFilterOnlyDueVisa(prev => !prev)}
                              className="text-[10px] text-amber-300 hover:text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 px-2 py-0.5 rounded transition font-medium"
                            >
                              {filterOnlyDueVisa ? 'Filter: Due Only (Click for All)' : 'Filter: Showing All (Click for Due Only)'}
                            </button>
                          )}
                        </div>

                        {/* List Items */}
                        <div className="max-h-60 overflow-y-auto divide-y divide-slate-800/80">
                          {suggestedEmployees.length > 0 ? (
                            suggestedEmployees.map(emp => {
                              const isSelected = selectedEmpId === emp.id || (selectedEmpQid && emp.qid === selectedEmpQid);
                              return (
                                <button
                                  key={emp.id || emp.qid}
                                  type="button"
                                  onClick={() => handleSelectEmployee(emp.name, emp.qid, emp.id)}
                                  className={`w-full text-left px-3.5 py-2.5 hover:bg-amber-500/10 flex items-center justify-between transition group ${
                                    isSelected ? 'bg-amber-500/15 border-l-2 border-amber-400' : ''
                                  }`}
                                >
                                  <div className="flex items-center space-x-2.5 min-w-0">
                                    <div className="w-7 h-7 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-[10px] text-amber-300 shrink-0 group-hover:border-amber-400 group-hover:bg-amber-950/50">
                                      {getEmpInitials(emp.name)}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="flex items-center space-x-2">
                                        <span className="text-white font-semibold text-xs block group-hover:text-amber-400 truncate">
                                          {renderHighlightedName(emp.name, empSearchInput)}
                                        </span>
                                        {emp.empNo && (
                                          <span className="text-[10px] font-mono text-slate-400 bg-slate-800/80 px-1 rounded">
                                            #{emp.empNo}
                                          </span>
                                        )}
                                        {emp.isRenewed ? (
                                          <span className="text-[9px] font-bold text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.2 rounded">
                                            ✓ Renewed
                                          </span>
                                        ) : (
                                          <span className="text-[9px] font-bold text-amber-400 bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.2 rounded">
                                            Due
                                          </span>
                                        )}
                                      </div>
                                      <span className="text-[10px] text-slate-400 block truncate">
                                        {emp.designation || 'Staff'} {emp.department ? `• ${emp.department}` : ''}
                                      </span>
                                    </div>
                                  </div>

                                  <div className="flex items-center space-x-2 shrink-0 ml-3">
                                    <div className="text-right">
                                      {emp.qid ? (
                                        <span className="font-mono text-[11px] font-bold text-amber-400 bg-amber-950/60 border border-amber-600/40 px-2 py-0.5 rounded shadow-sm block">
                                          QID: {emp.qid}
                                        </span>
                                      ) : (
                                        <span className="text-[10px] text-slate-500 bg-slate-800 px-1.5 py-0.5 rounded block">
                                          No QID
                                        </span>
                                      )}
                                      {emp.effectiveExpiry && (
                                        <span className={`text-[9px] font-mono mt-0.5 block ${emp.isRenewed ? 'text-emerald-400' : 'text-amber-400'}`}>
                                          QID Exp: {emp.effectiveExpiry}
                                        </span>
                                      )}
                                    </div>
                                    {isSelected && (
                                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                                    )}
                                  </div>
                                </button>
                              );
                            })
                          ) : (
                            <div className="p-4 text-center">
                              <p className="text-slate-400 text-xs mb-1">
                                No employee in directory matching <strong className="text-white">"{empSearchInput}"</strong>
                              </p>
                              <p className="text-[11px] text-slate-500">
                                Strict Directory Linkage: Only registered employees from the Employee Directory can be linked.
                              </p>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Two Column Linked Status & QID Direct Input */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 relative z-10">
                    {/* Linked Directory Status */}
                    <div>
                      <label className="block text-slate-400 text-[11px] font-semibold mb-1">
                        Employee Link Status & Directory QID Expiry
                      </label>
                      {selectedEmpId || selectedEmpQid || selectedEmployeeObj ? (
                        <div className="bg-slate-900 border border-emerald-500/40 rounded-xl p-2.5 flex items-center justify-between text-xs">
                          <div className="flex items-center space-x-2 min-w-0">
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                            <div className="min-w-0">
                              <span className="font-semibold text-white truncate block">
                                {selectedEmployeeObj?.name || empSearchInput || 'Linked Employee'}
                              </span>
                              <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                                <span className="text-[10px] text-emerald-400 font-mono">
                                  Directory Linked {selectedEmployeeObj?.empNo ? `(#${selectedEmployeeObj.empNo})` : ''}
                                </span>
                                {selectedEmployeeObj?.effectiveExpiry && (
                                  <span className={`text-[10px] font-mono px-1.5 py-0.2 rounded border ${
                                    selectedEmployeeObj.isRenewed 
                                      ? 'text-emerald-300 bg-emerald-950/60 border-emerald-500/40' 
                                      : 'text-amber-300 bg-amber-950/60 border-amber-500/40'
                                  }`}>
                                    {selectedEmployeeObj.isRenewed ? '✓ QID Valid: ' : '⚠️ QID Exp: '}
                                    {selectedEmployeeObj.effectiveExpiry}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedEmpId('');
                              setEmpSearchInput('');
                              setSelectedEmpQid('');
                              setFormParticulars('');
                            }}
                            className="text-[10px] text-slate-400 hover:text-rose-400 bg-slate-800 hover:bg-rose-950/40 px-2 py-1 rounded border border-slate-700 hover:border-rose-700 transition shrink-0 ml-2"
                          >
                            Unlink
                          </button>
                        </div>
                      ) : (
                        <div className="bg-slate-900/60 border border-dashed border-slate-700 rounded-xl p-2.5 text-[11px] text-slate-400 flex items-center justify-between">
                          <span>Not linked yet. Search above to auto-link.</span>
                          <button
                            type="button"
                            onClick={() => setShowEmpDropdown(true)}
                            className="text-amber-400 hover:underline text-[10px] font-medium"
                          >
                            Browse list
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Qatar ID (QID) Input */}
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block text-slate-400 text-[11px] font-semibold">
                          Qatar ID (QID) (11 Digits) *
                        </label>
                        {selectedEmpQid && (
                          <span className={`text-[10px] font-mono ${selectedEmpQid.length === 11 ? 'text-emerald-400 font-bold' : 'text-amber-400'}`}>
                            {selectedEmpQid.length}/11 digits
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <CreditCard className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5" />
                        <input
                          type="text"
                          maxLength={11}
                          value={selectedEmpQid}
                          onChange={(e) => handleEmpQidChange(e.target.value)}
                          placeholder="e.g. 27335643394"
                          className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-amber-400 font-mono font-bold text-xs focus:outline-none focus:border-amber-400 tracking-wider"
                        />
                      </div>
                    </div>

                    {/* Real-time Notice if employee was already renewed in Employee Directory */}
                    {(formHoa === 'Visa Renewal' || formHoa === 'QID Renewal & Fees') && selectedEmployeeObj?.isRenewed && (
                      <div className="col-span-1 sm:col-span-2 bg-emerald-950/40 border border-emerald-500/40 rounded-xl p-2.5 text-xs text-emerald-300 flex items-start space-x-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold text-white">
                            Visa / QID Already Renewed in Employee Directory (Valid until {selectedEmployeeObj.effectiveExpiry})
                          </p>
                          <p className="text-[11px] text-emerald-300/80 mt-0.5">
                            The visa/QID for <strong>{selectedEmployeeObj.name}</strong> has already been renewed in the Employee Directory. There is no need to disburse or show petty cash for visa requisition for this employee.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Particulars (Narration) */}
              <div className="relative z-0">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-slate-400 font-semibold text-xs">Particulars / Narration *</label>
                  {selectedEmpQid && (
                    <span className="text-[10px] font-mono text-emerald-400">
                      Format: [Employee Name] [HOA]-[QID]
                    </span>
                  )}
                </div>
                <textarea
                  rows={2}
                  value={formParticulars}
                  onChange={(e) => {
                    const val = e.target.value;
                    setFormParticulars(val);
                    const qid = extractQidFromText(val);
                    if (qid && !selectedEmpQid) {
                      setSelectedEmpQid(qid);
                    }
                  }}
                  placeholder="e.g. Arjun Menon Visa Renewal-28935611223 or Transferred to Operations Petty Cash-Material Purchase"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-400 font-sans"
                />

                {/* Smart Detected Employee without QID suggestion */}
                {detectedEmployeeFromParticulars && !detectedEmployeeFromParticulars.hasQidAlready && (
                  <div className="mt-2 flex items-center justify-between bg-amber-500/15 border border-amber-500/40 rounded-xl px-3 py-2 text-xs text-amber-300">
                    <div className="flex items-center space-x-2">
                      <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>
                        Recognized employee <strong>{detectedEmployeeFromParticulars.employee.name}</strong>. Add Qatar QID (<strong>{detectedEmployeeFromParticulars.employee.qid}</strong>) automatically?
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const emp = detectedEmployeeFromParticulars.employee;
                        handleSelectEmployee(emp.name, emp.qid);
                      }}
                      className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-2.5 py-1 rounded-lg text-[11px] transition shadow ml-2 shrink-0"
                    >
                      + Auto-Add QID
                    </button>
                  </div>
                )}
              </div>

              {/* Amount */}
              <div className="relative z-0">
                <label className="block text-slate-400 font-semibold mb-1">
                  Amount in QAR ({formTxType}) *
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-slate-400 font-bold font-mono">QAR</span>
                  <input
                    type="number"
                    min={isEditingOpening ? '0' : '0.01'}
                    step="0.01"
                    required
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-14 pr-3 py-2 text-white font-mono font-bold text-sm focus:outline-none focus:border-amber-400"
                  />
                </div>
                <span className="text-[10px] text-slate-500 mt-0.5 block">
                  {isEditingOpening
                    ? 'Enter a non-negative QAR opening balance.'
                    : 'Enter a positive QAR amount greater than 0.00 (rounded to 2 decimals).'}
                </span>
              </div>

              {/* Live Balance as per Entry Calculator */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>{isEditingOpening ? 'Starting Balance' : 'Balance before this entry:'}</span>
                  <span className="font-mono font-semibold text-slate-200">
                    QAR {isEditingOpening ? '0.00' : priorBalance.toFixed(2)}
                  </span>
                </div>

                {!isEditingOpening && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={formTxType === 'Receipt' ? 'text-emerald-400 font-medium' : 'text-rose-400 font-medium'}>
                      {formTxType === 'Receipt' ? '+ Receipt (Replenishment):' : '- Payment (Disbursement):'}
                    </span>
                    <span className={`font-mono font-bold ${formTxType === 'Receipt' ? 'text-emerald-400' : 'text-rose-400'}`}>
                      {formTxType === 'Receipt' ? '+' : '-'} QAR {numericAmount.toFixed(2)}
                    </span>
                  </div>
                )}

                <div className="pt-2 border-t border-slate-800 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-200 text-xs block">Balance as per this Entry:</span>
                    <span className="text-[10px] text-slate-500">Live preview of entry running balance</span>
                  </div>
                  <div className="text-right">
                    <span className={`font-mono text-base font-black ${calculatedEntryBalance < 0 ? 'text-red-500' : 'text-slate-100'}`}>
                      QAR {calculatedEntryBalance.toFixed(2)}
                    </span>
                  </div>
                </div>

                {calculatedEntryBalance < 0 && (
                  <p className="text-[11px] text-red-400 font-medium mt-1 bg-red-950/40 p-2 rounded-lg border border-red-900/50">
                    ⚠️ Available balance is not sufficient: will result in a negative balance of QAR {calculatedEntryBalance.toFixed(2)} (shown in red color).
                  </p>
                )}
              </div>
              </div>

              {/* Modal Buttons - Pinned to bottom, ALWAYS visible */}
              <div className="flex items-center justify-end space-x-3 px-5 py-3.5 border-t border-slate-800 bg-slate-950/95 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold transition flex items-center space-x-1.5"
                >
                  <X className="w-4 h-4" />
                  <span>Cancel</span>
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black shadow-lg hover:shadow-amber-500/20 transition flex items-center space-x-2 cursor-pointer"
                >
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>{editingTransaction ? 'Save Changes' : 'Add to Statement'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: SUBMIT STATEMENT FOR APPROVAL (TO GM OR MANAGEMENT) */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
            {/* Header */}
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/90 shrink-0">
              <div className="flex items-center space-x-2.5 text-cyan-400">
                <div className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
                  <Send className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">
                    Submit Petty Cash Statement for Approval
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {currentStatement.department} • {currentStatement.periodLabel}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="text-slate-400 hover:text-white p-1.5 rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSubmitForApproval} className="flex-1 flex flex-col overflow-hidden">
              <div className="p-5 space-y-4 text-xs overflow-y-auto flex-1">
                {/* Statement Financial Metrics Pill */}
                <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-slate-400 border-b border-slate-800/80 pb-2">
                    <span className="font-semibold text-slate-300">Monthly Statement Summary</span>
                    <span className="font-mono text-[11px] bg-slate-800 px-2 py-0.5 rounded-full text-slate-300">
                      {currentStatement.transactions?.length || 0} Vouchers Recorded
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-center font-mono">
                    <div className="bg-slate-900/90 p-2 rounded-xl border border-slate-800/60">
                      <p className="text-[10px] text-slate-400 font-sans">Opening</p>
                      <p className="text-xs font-bold text-slate-200 mt-0.5">QAR {currentStatement.openingBalance.toFixed(2)}</p>
                    </div>
                    <div className="bg-slate-900/90 p-2 rounded-xl border border-slate-800/60">
                      <p className="text-[10px] text-emerald-400 font-sans">Receipts</p>
                      <p className="text-xs font-bold text-emerald-400 mt-0.5">+ QAR {currentStatement.totalReceipts.toFixed(2)}</p>
                    </div>
                    <div className="bg-slate-900/90 p-2 rounded-xl border border-slate-800/60">
                      <p className="text-[10px] text-rose-400 font-sans">Payments</p>
                      <p className="text-xs font-bold text-rose-400 mt-0.5">- QAR {currentStatement.totalPayments.toFixed(2)}</p>
                    </div>
                    <div className="bg-slate-900/90 p-2 rounded-xl border border-slate-800/60">
                      <p className="text-[10px] text-amber-400 font-sans">Closing Balance</p>
                      <p className="text-xs font-bold text-amber-300 mt-0.5">QAR {currentStatement.closingBalance.toFixed(2)}</p>
                    </div>
                  </div>
                </div>

                {/* Approver Target Selection: GM vs Management */}
                <div>
                  <label className="block text-slate-300 font-bold mb-2">
                    Submit For Approval To <span className="text-cyan-400">*</span>
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSubmitTargetApprover('General Manager');
                        setSubmitApproverName('General Manager');
                      }}
                      className={`p-3 rounded-2xl border text-left transition flex items-start space-x-3 cursor-pointer ${
                        submitTargetApprover === 'General Manager'
                          ? 'bg-sky-500/15 border-sky-500 text-white shadow-md shadow-sky-950/40 ring-1 ring-sky-500/50'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className={`p-2 rounded-xl mt-0.5 shrink-0 ${
                        submitTargetApprover === 'General Manager' ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                      }`}>
                        <UserCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="font-bold text-xs text-white">General Manager (GM)</p>
                        <p className="text-[11px] text-sky-300 font-medium mt-0.5">General Manager • GM Operations</p>
                        <p className="text-[10px] text-slate-400 mt-1">Official executive review & operations sign-off</p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSubmitTargetApprover('Management');
                        setSubmitApproverName('Executive Management');
                      }}
                      className={`p-3 rounded-2xl border text-left transition flex items-start space-x-3 cursor-pointer ${
                        submitTargetApprover === 'Management'
                          ? 'bg-purple-500/15 border-purple-500 text-white shadow-md shadow-purple-950/40 ring-1 ring-purple-500/50'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className={`p-2 rounded-xl mt-0.5 shrink-0 ${
                        submitTargetApprover === 'Management' ? 'bg-purple-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                      }`}>
                        <Building2 className="w-4 h-4" />
                      </div>
                      <div>
                        <p className="font-bold text-xs text-white">Executive Management</p>
                        <p className="text-[11px] text-purple-300 font-medium mt-0.5">Management / Managing Director</p>
                        <p className="text-[10px] text-slate-400 mt-1">Corporate management & board review</p>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Preparer & Designated Approver details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">
                      Submitted / Prepared By
                    </label>
                    <input
                      type="text"
                      value={submitPreparedBy}
                      onChange={(e) => setSubmitPreparedBy(e.target.value)}
                      placeholder="Custodian / Manager Name"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-cyan-400"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">
                      Designated Approver Name
                    </label>
                    <input
                      type="text"
                      value={submitApproverName}
                      onChange={(e) => setSubmitApproverName(e.target.value)}
                      placeholder="e.g. General Manager"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                </div>

                {/* Submission Remarks */}
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">
                    Submission Remarks / Notes for Reviewer
                  </label>
                  <textarea
                    rows={3}
                    value={submitNotes}
                    onChange={(e) => setSubmitNotes(e.target.value)}
                    placeholder="Enter summary remarks or special notes for GM / Management review..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-white focus:outline-none focus:border-cyan-400 leading-relaxed"
                  />
                </div>

                {/* Info Callout */}
                <div className="p-3 bg-cyan-950/30 border border-cyan-500/30 rounded-xl text-slate-300 flex items-start space-x-2.5">
                  <Clock className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
                  <p className="text-[11px] leading-relaxed">
                    Submitting locks all transaction lines for this statement and places it in{' '}
                    <strong className="text-cyan-300">Pending GM / Management Approval</strong> status. The reviewer can inspect all expense vouchers, request revisions, or endorse the statement to Finance for final audit and balance roll-over.
                  </p>
                </div>
              </div>

              {/* Actions Footer */}
              <div className="flex items-center justify-end space-x-3 px-5 py-3.5 border-t border-slate-800 bg-slate-950/95 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowSubmitModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold transition flex items-center space-x-1.5 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                  <span>Cancel</span>
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-sky-600 hover:from-cyan-500 hover:to-sky-500 text-white font-bold shadow-lg transition flex items-center space-x-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>Submit for {submitTargetApprover === 'Management' ? 'Management' : 'GM'} Approval</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: GM / MANAGEMENT APPROVAL */}
      {showGMApprovalModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm overflow-y-auto">
          <div className="bg-slate-900 border border-emerald-500/30 rounded-3xl w-full max-w-lg max-h-[90vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/90 shrink-0">
              <div className="flex items-center space-x-2.5 text-emerald-400">
                <div className="p-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">GM / Management Statement Endorsement</h3>
                  <p className="text-[11px] text-slate-400">{currentStatement.department} • {currentStatement.periodLabel}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGMApprovalModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleGMApprove} className="p-5 space-y-4 text-xs overflow-y-auto flex-1">
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-400">Submitted By:</span>
                  <span className="font-semibold text-white">{currentStatement.submittedBy || currentStatement.preparedBy}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Total Payments:</span>
                  <span className="font-mono font-bold text-rose-400">QAR {currentStatement.totalPayments.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Closing Balance:</span>
                  <span className="font-mono font-bold text-emerald-400">QAR {currentStatement.closingBalance.toFixed(2)}</span>
                </div>
                {currentStatement.submissionNotes && (
                  <div className="pt-2 border-t border-slate-800">
                    <span className="text-slate-400 block mb-0.5 font-medium">Submission Notes:</span>
                    <p className="text-slate-300 italic">{currentStatement.submissionNotes}</p>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Approved By (Executive Signatory)</label>
                <input
                  type="text"
                  defaultValue={currentUser?.name || currentStatement.approvedBy || 'General Manager'}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Approval Comments & Endorsement Remarks</label>
                <textarea
                  rows={3}
                  value={gmComments}
                  onChange={(e) => setGmComments(e.target.value)}
                  placeholder="Approved statement for reconciliation and budget disbursement..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-white focus:outline-none focus:border-emerald-400"
                />
              </div>

              <div className="p-3 bg-emerald-950/20 border border-emerald-500/30 rounded-xl text-slate-300">
                <p className="text-[11px] leading-relaxed">
                  ✓ Approving will endorse this petty cash statement and route it to Accounts & Finance for final audit and next month's opening balance rollover.
                </p>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowGMApprovalModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center space-x-1.5 shadow cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Endorse & Route to Finance</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: FINANCE AUDIT & RECONCILIATION APPROVAL */}
      {showFinanceApprovalModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm overflow-y-auto">
          <div className="bg-slate-900 border border-purple-500/30 rounded-3xl w-full max-w-lg max-h-[90vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/90 shrink-0">
              <div className="flex items-center space-x-2.5 text-purple-400">
                <div className="p-2 rounded-xl bg-purple-500/15 border border-purple-500/30 text-purple-300">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">Finance Verification & Final Closure</h3>
                  <p className="text-[11px] text-slate-400">{currentStatement.department} • {currentStatement.periodLabel}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowFinanceApprovalModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFinanceApprove} className="p-5 space-y-4 text-xs overflow-y-auto flex-1">
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-400">GM Endorsement:</span>
                  <span className="font-semibold text-emerald-400">{currentStatement.gmApprovedBy || 'General Manager'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Closing Balance to Roll Over:</span>
                  <span className="font-mono font-bold text-amber-300 text-sm">QAR {currentStatement.closingBalance.toFixed(2)}</span>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Audited By (Finance / Accounts Officer)</label>
                <input
                  type="text"
                  defaultValue={currentUser?.name || 'Finance Officer'}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-purple-400"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Audit & Reconciliation Remarks</label>
                <textarea
                  rows={3}
                  value={financeComments}
                  onChange={(e) => setFinanceComments(e.target.value)}
                  placeholder="Verified receipts, recorded in general ledger..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-white focus:outline-none focus:border-purple-400"
                />
              </div>

              <div className="p-3 bg-purple-950/20 border border-purple-500/30 rounded-xl text-slate-300">
                <p className="text-[11px] leading-relaxed">
                  ✓ Confirming will permanently close this statement and roll forward QAR {currentStatement.closingBalance.toFixed(2)} as the opening balance for next month.
                </p>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowFinanceApprovalModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold flex items-center space-x-1.5 shadow cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>Verify & Close Month</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REQUEST REVISION */}
      {showRevisionModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm overflow-y-auto">
          <div className="bg-slate-900 border border-amber-500/40 rounded-3xl w-full max-w-md max-h-[90vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/90 shrink-0">
              <div className="flex items-center space-x-2.5 text-amber-400">
                <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300">
                  <AlertCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">Request Statement Revision</h3>
                  <p className="text-[11px] text-slate-400">By {revisionRoleTarget === 'GM' ? 'GM / Management' : 'Finance / Accounts'}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowRevisionModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleRequestRevision} className="p-5 space-y-4 text-xs overflow-y-auto flex-1">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Revision Notes & Discrepancies <span className="text-amber-400">*</span>
                </label>
                <textarea
                  rows={4}
                  required
                  value={revisionNotes}
                  onChange={(e) => setRevisionNotes(e.target.value)}
                  placeholder="Specify why the statement is returned (e.g. missing receipt for voucher #104, incorrect particular description)..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3.5 py-2 text-white focus:outline-none focus:border-amber-400 leading-relaxed"
                />
              </div>

              <p className="text-[11px] text-amber-300/80 leading-relaxed">
                This will unlock the statement for the department custodian to edit vouchers, add missing receipts, and resubmit for approval.
              </p>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowRevisionModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center space-x-1.5 shadow cursor-pointer"
                >
                  <AlertCircle className="w-4 h-4" />
                  <span>Send Revision Request</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CLOSE MONTH STATEMENT */}
      {showCloseMonthModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/80 shrink-0">
              <div className="flex items-center space-x-2 text-purple-400">
                <Lock className="w-4 h-4" />
                <h3 className="font-bold text-sm text-white">
                  Close Monthly Statement - {currentStatement.periodLabel}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowCloseMonthModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs overflow-y-auto flex-1">
              <div className="p-3 bg-purple-500/10 border border-purple-500/30 rounded-xl space-y-1">
                <p className="font-bold text-purple-300">Monthly Statement Reconciliation Summary</p>
                <p className="text-slate-300 leading-relaxed">
                  Closing this month locks all {currentStatement.transactions.length} transactions and records the final closing balance of{' '}
                  <span className="font-mono font-bold text-amber-300">QAR {currentStatement.closingBalance.toFixed(2)}</span>.
                  The closing balance will automatically be carried forward as the opening balance for the subsequent month.
                </p>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-400">Opening Balance:</span>
                  <span className="font-mono font-bold text-slate-200">QAR {currentStatement.openingBalance.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Total Receipts:</span>
                  <span className="font-mono font-bold text-emerald-400">+ QAR {currentStatement.totalReceipts.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Total Payments:</span>
                  <span className="font-mono font-bold text-rose-400">- QAR {currentStatement.totalPayments.toFixed(2)}</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-800 font-bold">
                  <span className="text-amber-300">Final Closing Balance:</span>
                  <span className="font-mono text-amber-300 text-sm">QAR {currentStatement.closingBalance.toFixed(2)}</span>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Closed By (Officer)</label>
                <input
                  type="text"
                  value={closeClosedBy}
                  onChange={(e) => setCloseClosedBy(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-purple-400"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Reconciliation Notes / Remarks</label>
                <textarea
                  rows={2}
                  value={closeNotes}
                  onChange={(e) => setCloseNotes(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-purple-400"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowCloseMonthModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmCloseMonth}
                  className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold flex items-center space-x-1.5 shadow"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Confirm & Close Month</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: INITIALIZE NEW MONTH */}
      {showNewMonthModal && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/70">
              <div className="flex items-center space-x-2 text-amber-400">
                <Calendar className="w-4 h-4" />
                <h3 className="font-bold text-sm text-white">Initialize New Monthly Statement</h3>
              </div>
              <button
                onClick={() => setShowNewMonthModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateNewMonth} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Department</label>
                <select
                  value={normalizeDepartment(newDepartment)}
                  onChange={(e) => setNewDepartment(e.target.value)}
                  disabled={!canViewAllDepts && departmentOptions.length <= 1}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-400 disabled:opacity-70"
                >
                  {(departmentOptions.length > 0 ? departmentOptions : [normalizeDepartment(newDepartment)]).map(dept => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                  {!departmentOptions.includes(normalizeDepartment(newDepartment)) && (
                    <option value={normalizeDepartment(newDepartment)}>{normalizeDepartment(newDepartment)}</option>
                  )}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Month (1-12)</label>
                  <select
                    value={newMonthNumber}
                    onChange={(e) => setNewMonthNumber(parseInt(e.target.value, 10))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-400"
                  >
                    {['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((m, idx) => (
                      <option key={m} value={idx + 1}>{m}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Year</label>
                  <input
                    type="number"
                    value={newYearNumber}
                    onChange={(e) => setNewYearNumber(parseInt(e.target.value, 10))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Opening Balance (QAR)</label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-slate-400 font-bold font-mono">QAR</span>
                  <input
                    type="number"
                    step="any"
                    value={newOpeningBalance}
                    onChange={(e) => setNewOpeningBalance(parseFloat(e.target.value) || 0)}
                    placeholder="0.00 (any value / decimal)"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-14 pr-3 py-2 text-white font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>
                <p className="text-[10px] text-slate-500 mt-1">
                  Defaulted to previous month's closing balance (QAR {currentStatement.closingBalance.toFixed(2)}).
                </p>
              </div>

              <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowNewMonthModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 hover:bg-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold"
                >
                  Create Statement
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* IN-APP CONFIRMATION MODAL FOR DELETE TRANSACTION (Reliable in sandboxed iframes) */}
      {txToDelete && (
        <div 
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xs"
          onClick={() => setTxToDelete(null)}
        >
          <div 
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center space-x-3 text-rose-400 mb-4">
              <div className="p-2.5 bg-rose-500/10 rounded-xl border border-rose-500/20 text-rose-400">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-100">Delete Petty Cash Entry</h3>
                <p className="text-xs text-slate-400">This action cannot be undone.</p>
              </div>
            </div>

            <div className="bg-slate-950 rounded-xl p-3.5 border border-slate-800 mb-4 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Date:</span>
                <span className="font-mono font-medium text-slate-200">{txToDelete.date || '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">HOA:</span>
                <span className="font-semibold text-slate-200">{txToDelete.hoa || '-'}</span>
              </div>
              <div>
                <span className="text-slate-400">Particulars:</span>
                <p className="font-medium text-slate-200 mt-0.5 break-words leading-relaxed">{txToDelete.particulars}</p>
              </div>
              <div className="flex justify-between pt-1.5 border-t border-slate-800 font-mono">
                <span className="text-slate-400">Amount:</span>
                <span className={txToDelete.receiptAmount ? "text-emerald-400 font-bold" : "text-rose-400 font-bold"}>
                  {txToDelete.receiptAmount ? `+ QAR ${txToDelete.receiptAmount.toFixed(2)} (Receipt)` : `- QAR ${txToDelete.paymentAmount?.toFixed(2)} (Payment)`}
                </span>
              </div>
            </div>

            <p className="text-xs text-slate-400 mb-5">
              Running balances for this statement will be automatically recalculated upon deletion.
            </p>

            <div className="flex justify-end space-x-3">
              <button
                type="button"
                onClick={() => setTxToDelete(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-semibold transition flex items-center space-x-1.5 shadow-sm"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Entry</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IN-APP CONFIRMATION MODAL FOR RE-OPENING MONTH */}
      {showReopenConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center space-x-3 text-amber-400 mb-4">
              <div className="p-2.5 bg-amber-500/10 rounded-xl border border-amber-500/20 text-amber-400">
                <Unlock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-100">Re-Open Petty Cash Statement</h3>
                <p className="text-xs text-slate-400">Statement period: {currentStatement.periodLabel}</p>
              </div>
            </div>

            <p className="text-xs text-slate-300 mb-5 leading-relaxed">
              Re-opening will unlock this statement for adding, editing, and deleting transactions. Closing balances will be dynamically recalculated.
            </p>

            <div className="flex justify-end space-x-3">
              <button
                type="button"
                onClick={() => setShowReopenConfirmModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleReopenMonth}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-sm"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Confirm Re-Open</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Official Fit-to-Screen A4 Petty Cash Statement Preview Modal */}
      {showPrintPreviewModal && currentStatement && (
        <PettyCashStatementPreviewModal
          statement={currentStatement}
          transactions={filteredTransactions}
          onClose={() => setShowPrintPreviewModal(false)}
        />
      )}

      {/* Cloud Persistence Toast Notification */}
      {cloudToast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center space-x-2.5 px-4 py-3 bg-slate-900/95 border border-cyan-500/50 text-white rounded-xl shadow-2xl backdrop-blur-md animate-fade-in pointer-events-auto">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span className="text-xs font-medium text-slate-200">{cloudToast.message}</span>
        </div>
      )}

    </div>
  );
};

