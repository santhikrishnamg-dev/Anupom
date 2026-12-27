import React, { useState, useMemo } from 'react';
import { 
  Printer, 
  Download, 
  FileText, 
  CheckCircle2, 
  Clock, 
  AlertTriangle, 
  Users, 
  DollarSign, 
  Send, 
  Calendar, 
  Search, 
  Plus, 
  Trash2, 
  Eye, 
  ShieldCheck, 
  ArrowRight,
  RefreshCw,
  Info,
  Building2,
  Check,
  X,
  AlertCircle,
  Shield,
  Zap
} from 'lucide-react';
import { PdfDownloadIcon } from './FileDownloadIcons';
import { useHR } from '../context/HRContext';
import { Employee, VisaRenewalItem, VisaRenewalRequisition } from '../types';
import { 
  downloadVisaRenewalPDF, 
  openVisaRenewalPrintWindow, 
  printExpiringEmployeesList 
} from '../utils/visaRenewalPdfGenerator';
import { filterVisiblePettyCashStatements } from '../utils/pettyCashUtils';
import { authorizeWorkflowStageAction, isGenuineSuperAdminUser, DEFAULT_TENANT_ID } from '../utils/workflowApproverUtils';
import { addMonthsISO, diffDaysISO, getQatarTodayISO, parseISODateParts } from '../utils/qatarDateMoney';

import { COMPANY_LOGO_URL } from './companyLogoData';
import {
  DEFAULT_COMPANY_NAME_EN,
  getCompanyShortName,
  isCompanySponsoredEmployee,
} from '../utils/companyBrandSync';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

interface VisaRenewalRequestViewProps {
  onNavigateToPettyCash?: (statementId: string) => void;
}

export const VisaRenewalRequestView: React.FC<VisaRenewalRequestViewProps> = ({ onNavigateToPettyCash }) => {
  const { 
    employees, 
    currentUser, 
    currentRole,
    visaRequisitions, 
    createVisaRequisition, 
    updateVisaRequisition, 
    deleteVisaRequisition, 
    disburseVisaRequisition,
    updateEmployee,
    pettyCashStatements,
    selectedPettyCashStatementId,
    getModuleStageApprover,
    approvalWorkflowConfigs,
    company
  } = useHR();

  const visaGMApprover = getModuleStageApprover('visaRenewal', 'gmEndorsement');
  const visaHRApprover = getModuleStageApprover('visaRenewal', 'hrPreparation');

  const configuredVisaGM = visaGMApprover?.name || 'General Manager';
  const configuredVisaGMDesignation = visaGMApprover?.designation || 'GM Operations';
  const configuredVisaHR = visaHRApprover?.name || 'HR Manager';
  const configuredVisaHRDesignation = visaHRApprover?.designation || 'HR Manager';

  // Filter petty cash statements based on RBAC visibility (HR Petty Cash restricted)
  const visibleStatements = useMemo(() => {
    return filterVisiblePettyCashStatements(pettyCashStatements || [], currentUser, currentRole);
  }, [pettyCashStatements, currentUser, currentRole]);

  const qatarTodayISO = useMemo(() => getQatarTodayISO(), []);
  const qatarTodayParts = useMemo(
    () => parseISODateParts(qatarTodayISO) || { year: 2026, month: 9, day: 14 },
    [qatarTodayISO]
  );

  // Active target period state - Multi-Month Selection (defaults to current Qatar month/year)
  const [selectedMonths, setSelectedMonths] = useState<number[]>(() => [qatarTodayParts.month]);
  const [selectedYear, setSelectedYear] = useState<number>(() => qatarTodayParts.year);
  const [standardFee, setStandardFee] = useState<number>(1220); // Default Visa Renewal Fee: 1,220 QAR per head

  // Search & Filters for candidate employees
  const [searchQuery, setSearchQuery] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');

  // Selected employee IDs for inclusion in this requisition batch
  const [selectedEmpIds, setSelectedEmpIds] = useState<Set<string>>(new Set());

  // Custom fees per employee override { [empId]: fee }
  const [customFees, setCustomFees] = useState<Record<string, number>>({});
  const [customNotes, setCustomNotes] = useState<Record<string, string>>({});

  // Active selected requisition for preview/details modal
  const [previewRequisition, setPreviewRequisition] = useState<VisaRenewalRequisition | null>(null);

  // In-App Modals for Delete and Disburse (avoids window.alert/confirm inside iframe)
  const [reqToDelete, setReqToDelete] = useState<VisaRenewalRequisition | null>(null);
  const [reqToDisburse, setReqToDisburse] = useState<VisaRenewalRequisition | null>(null);
  const [disburseStatementId, setDisburseStatementId] = useState<string>(
    selectedPettyCashStatementId || qatarTodayISO.slice(0, 7)
  );

  React.useEffect(() => {
    if (!reqToDelete && !reqToDisburse && !previewRequisition) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (reqToDelete) setReqToDelete(null);
      else if (reqToDisburse) setReqToDisburse(null);
      else if (previewRequisition) setPreviewRequisition(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reqToDelete, reqToDisburse, previewRequisition]);

  // Success / Feedback notification banner
  const [feedbackMessage, setFeedbackMessage] = useState<{ type: 'success' | 'info' | 'error'; text: string } | null>(null);

  const showFeedback = (text: string, type: 'success' | 'info' | 'error' = 'success') => {
    setFeedbackMessage({ type, text });
    setTimeout(() => setFeedbackMessage(null), 5000);
  };

  // Helper to extract year and month from YYYY-MM-DD
  const parseDate = (dStr?: string) => {
    if (!dStr) return null;
    const parts = dStr.split('-');
    if (parts.length >= 3) {
      return {
        year: parseInt(parts[0], 10),
        month: parseInt(parts[1], 10),
        day: parseInt(parts[2], 10),
        dateObj: new Date(parts[0] + '-' + parts[1] + '-' + parts[2])
      };
    }
    return null;
  };

  // Helper 1: Sponsorship Rule - Only Company sponsored employees
  const isAnupomSponsored = (emp: Employee): boolean => {
    return isCompanySponsoredEmployee(emp, company);
  };

  // Helper 2: Active Status Rule - Inactive employees need not be considered
  const isActiveEmployee = (emp: Employee): boolean => {
    const status = (emp.status || '').trim().toLowerCase();
    return status !== 'inactive' && status !== 'terminated' && status !== 'resigned';
  };

  // Calculate days remaining to expiry in Asia/Qatar calendar days
  const getDaysRemaining = (expiryDateStr?: string) => {
    if (!expiryDateStr) return 999;
    const diff = diffDaysISO(qatarTodayISO, expiryDateStr);
    return diff === null ? 999 : diff;
  };

  // Real-time link to Employee Directory:
  // If either qidExpiry or visaExpiry was updated in Employee Directory to a renewed future date,
  // the latest date represents the employee's active renewed status.
  const getEffectiveExpiryDate = (emp: Employee): string => {
    const qExp = (emp.qidExpiry || '').trim();
    const vExp = (emp.visaExpiry || '').trim();
    if (qExp && vExp) {
      // Return latest date: if one has been renewed to 2027+, it takes precedence
      return qExp >= vExp ? qExp : vExp;
    }
    return qExp || vExp || '';
  };

  // Calculate count of expiring active Anupom employees for each of the 12 months in the selected year
  // REAL-TIME LINK: Employees whose QID/visa expiry was updated/renewed in Employee Directory are reflected immediately
  const monthlyExpiryCounts = useMemo(() => {
    const counts: Record<number, number> = {};
    for (let m = 1; m <= 12; m++) counts[m] = 0;

    employees.forEach(emp => {
      // Must be Anupom sponsored and Active
      if (!isAnupomSponsored(emp) || !isActiveEmployee(emp)) return;

      const effDateStr = getEffectiveExpiryDate(emp);
      const effDate = parseDate(effDateStr);
      if (!effDate) return;

      if (effDate.year === selectedYear && counts[effDate.month] !== undefined) {
        counts[effDate.month]++;
      }
    });

    return counts;
  }, [employees, selectedYear]);

  // Filter employees whose visa or QID expires in any of the selected Month(s) & Year
  // STRICT RULES:
  // 1. Only Anupom Trading & Contracting Company sponsored
  // 2. Only Active employees
  // 3. REAL-TIME LINK TO EMPLOYEE DIRECTORY:
  //    If the visa/QID expiry date was updated in Employee Directory, it means the visa/QID
  //    has been renewed and no need to show it for petty cash for visa requisition!
  const expiringEmployeesForPeriod = useMemo(() => {
    return employees.filter(emp => {
      // Rule 1: Sponsoring check
      if (!isAnupomSponsored(emp)) return false;

      // Rule 2: Active status check (exclude Inactive / Terminated / Resigned)
      if (!isActiveEmployee(emp)) return false;

      // Rule 3: Check effective expiry date matches any of selectedMonths in selectedYear
      const effDateStr = getEffectiveExpiryDate(emp);
      const effDate = parseDate(effDateStr);
      if (!effDate) return false;

      return effDate.year === selectedYear && selectedMonths.includes(effDate.month);
    });
  }, [employees, selectedMonths, selectedYear]);

  // Sync initial selection when months or year change
  React.useEffect(() => {
    const ids = new Set<string>();
    expiringEmployeesForPeriod.forEach(emp => ids.add(emp.id));
    setSelectedEmpIds(ids);
  }, [selectedMonths, selectedYear, expiringEmployeesForPeriod]);

  // Unique departments for filter dropdown
  const departments = useMemo(() => {
    const depts = new Set<string>();
    employees.forEach(e => {
      if (e.department) depts.add(e.department);
    });
    return Array.from(depts);
  }, [employees]);

  // Filtered list based on search and department
  const filteredExpiringEmployees = useMemo(() => {
    return expiringEmployeesForPeriod.filter(emp => {
      const matchesSearch = 
        !searchQuery ||
        emp.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        emp.empNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (emp.qid && emp.qid.includes(searchQuery)) ||
        (emp.passportNo && emp.passportNo.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchesDept = departmentFilter === 'ALL' || emp.department === departmentFilter;

      return matchesSearch && matchesDept;
    });
  }, [expiringEmployeesForPeriod, searchQuery, departmentFilter]);

  // Toggle single employee selection
  const toggleEmployeeSelection = (id: string) => {
    setSelectedEmpIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  // Toggle select all
  const toggleSelectAll = () => {
    if (selectedEmpIds.size === filteredExpiringEmployees.length) {
      setSelectedEmpIds(new Set());
    } else {
      const next = new Set<string>();
      filteredExpiringEmployees.forEach(e => next.add(e.id));
      setSelectedEmpIds(next);
    }
  };

  // Toggle month in multi-month selection
  const toggleMonth = (monthNum: number) => {
    setSelectedMonths(prev => {
      if (prev.includes(monthNum)) {
        // Keep at least one month selected
        if (prev.length === 1) return prev;
        return prev.filter(m => m !== monthNum).sort((a, b) => a - b);
      } else {
        return [...prev, monthNum].sort((a, b) => a - b);
      }
    });
  };

  // Select all 12 months
  const selectAllMonths = () => {
    setSelectedMonths([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  };

  // Set single month
  const setSingleMonth = (m: number) => {
    setSelectedMonths([m]);
  };

  // Set continuous month range (e.g. Q4 = 10..12)
  const setRangeMonths = (start: number, end: number) => {
    const list: number[] = [];
    for (let i = start; i <= end; i++) list.push(i);
    setSelectedMonths(list);
  };

  // Calculate total fee for current selection
  const totalBatchFee = useMemo(() => {
    let total = 0;
    selectedEmpIds.forEach(id => {
      const fee = customFees[id] !== undefined ? customFees[id] : standardFee;
      total += fee;
    });
    return total;
  }, [selectedEmpIds, customFees, standardFee]);

  // Dynamic Period label supporting single and multiple months
  const periodLabel = useMemo(() => {
    if (selectedMonths.length === 0) return `${selectedYear}`;
    if (selectedMonths.length === 1) {
      return `${MONTH_NAMES[selectedMonths[0] - 1]} ${selectedYear}`;
    }
    if (selectedMonths.length === 12) {
      return `Full Year ${selectedYear} (Jan - Dec)`;
    }
    const sorted = [...selectedMonths].sort((a, b) => a - b);
    const isConsecutive = sorted.every((m, i) => i === 0 || m === sorted[i - 1] + 1);
    if (isConsecutive) {
      return `${MONTH_NAMES[sorted[0] - 1]} - ${MONTH_NAMES[sorted[sorted.length - 1] - 1]} ${selectedYear}`;
    }
    return sorted.map(m => MONTH_NAMES[m - 1].slice(0, 3)).join(', ') + ` ${selectedYear}`;
  }, [selectedMonths, selectedYear]);

  // Dynamic Requisition Number
  const reqNumber = useMemo(() => {
    if (selectedMonths.length === 1) {
      return `TC/HR-PC/VISA/${selectedYear}/${String(selectedMonths[0]).padStart(2, '0')}`;
    }
    const sorted = [...selectedMonths].sort((a, b) => a - b);
    if (sorted.length <= 3) {
      return `TC/HR-PC/VISA/${selectedYear}/${sorted.map(m => String(m).padStart(2, '0')).join('-')}`;
    }
    return `TC/HR-PC/VISA/${selectedYear}/M${sorted[0]}-M${sorted[sorted.length - 1]}`;
  }, [selectedMonths, selectedYear]);

  // Build the active requisition object representation
  const currentBatchRequisition: VisaRenewalRequisition = useMemo(() => {
    const selectedEmps = employees.filter(e => selectedEmpIds.has(e.id));
    const items: VisaRenewalItem[] = selectedEmps.map(emp => {
      const fee = customFees[emp.id] !== undefined ? customFees[emp.id] : standardFee;
      const effDateStr = getEffectiveExpiryDate(emp) || qatarTodayISO;
      const days = getDaysRemaining(effDateStr);
      return {
        employeeId: emp.id,
        empNo: emp.empNo,
        name: emp.name,
        designation: emp.designation,
        department: emp.department,
        project: emp.project || emp.department,
        qid: emp.qid,
        passportNo: emp.passportNo,
        expiryDate: effDateStr,
        daysRemaining: days,
        renewalFee: fee,
        totalAmount: fee,
        status: 'Pending',
        notes: customNotes[emp.id] || `Standard MOI 1-yr RP renewal (${getCompanyShortName(company?.name)} sponsored)`
      };
    });

    const primaryMonth = selectedMonths[0] || qatarTodayParts.month;
    const formattedQatarDate = `${String(qatarTodayParts.day).padStart(2, '0')}/${String(qatarTodayParts.month).padStart(2, '0')}/${qatarTodayParts.year}`;

    return {
      id: `req-active-${selectedYear}-${selectedMonths.join('-')}`,
      reqNumber,
      month: primaryMonth,
      months: selectedMonths,
      year: selectedYear,
      periodLabel,
      date: formattedQatarDate,
      toDepartment: 'Accounts & Finance Department',
      throughManager: configuredVisaGM,
      throughDesignation: configuredVisaGMDesignation,
      fromDepartment: 'HR Department',
      preparedBy: configuredVisaHR,
      preparedByDesignation: configuredVisaHRDesignation,
      purpose: `Petty Cash Requisition for Qatar Residence Permit (QID) and Work Visa renewals for ${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} sponsored employees expiring in ${periodLabel}.`,
      items,
      totalEmployees: items.length,
      standardFeePerPerson: standardFee,
      totalAmount: totalBatchFee,
      status: 'Draft',
      notes: 'Recommended for immediate petty cash disbursement by Accounts to avoid MOI delay penalties.',
      createdAt: new Date().toISOString()
    };
  }, [
    employees, 
    selectedEmpIds, 
    customFees, 
    customNotes, 
    standardFee, 
    selectedMonths, 
    selectedYear, 
    periodLabel, 
    reqNumber, 
    totalBatchFee
  ]);

  // Stage Authorization Rules
  // "Super Admin should have approval for all stage."
  const isSuperAdmin = isGenuineSuperAdminUser(currentUser, currentRole);

  const canApproveAsGM = (req: VisaRenewalRequisition): boolean => {
    return authorizeWorkflowStageAction({
      moduleKey: 'visaRenewal',
      stageKey: 'gmEndorsement',
      currentUser,
      currentRole,
      configs: approvalWorkflowConfigs,
      assignedApprovers: (req as any).assignedApprovers,
      tenantId: (company?.tenantId || DEFAULT_TENANT_ID).toLowerCase(),
      fallbackRoles: ['General Manager']
    });
  };

  const canDisburse = (req: VisaRenewalRequisition): boolean => {
    if (isSuperAdmin) return true;
    if (currentRole === 'Finance/Payroll Officer') return true;
    return false;
  };

  const canMarkCompleted = (req: VisaRenewalRequisition): boolean => {
    return isSuperAdmin || currentRole === 'HR Admin' || currentRole === 'General Manager' || currentRole === 'Finance/Payroll Officer';
  };

  const canDelete = (req: VisaRenewalRequisition): boolean => {
    return isSuperAdmin || currentRole === 'HR Admin';
  };

  // 1. GM Approval Action
  const handleApproveAsGM = (req: VisaRenewalRequisition) => {
    const approverName = currentUser?.name 
      ? `${currentUser.name} (${isSuperAdmin ? 'Super Admin / GM Approval' : 'General Manager'})` 
      : (isSuperAdmin ? 'Super Admin Override' : `${configuredVisaGM} (General Manager)`);

    const updated: VisaRenewalRequisition = {
      ...req,
      status: 'Approved by GM',
      approvedByGM: approverName,
      approvedByGMAt: new Date().toISOString()
    };
    updateVisaRequisition(updated);
    if (previewRequisition && previewRequisition.id === req.id) {
      setPreviewRequisition(updated);
    }
    showFeedback(
      `Requisition ${req.reqNumber} endorsed & approved by ${isSuperAdmin ? 'Super Admin' : 'General Manager'}. Ready for Accounts petty cash disbursement.`,
      'success'
    );
  };

  // 2. Open Disburse Modal (Replaces window.confirm)
  const handleOpenDisburseModal = (req: VisaRenewalRequisition) => {
    setReqToDisburse(req);
    setDisburseStatementId(req.disbursementStatementId || selectedPettyCashStatementId || `${req.year}-${String(req.month).padStart(2, '0')}`);
  };

  // 3. Confirm Disburse Execution
  const handleConfirmDisburse = () => {
    if (!reqToDisburse) return;
    const targetReq = reqToDisburse;
    const targetStmtId = disburseStatementId || selectedPettyCashStatementId || `${targetReq.year}-${String(targetReq.month).padStart(2, '0')}`;
    const performer = currentUser?.name 
      ? `${currentUser.name} (${currentRole})` 
      : (isSuperAdmin ? 'Super Admin' : 'Accounts & Finance Department');

    disburseVisaRequisition(targetReq.id, targetStmtId, performer);

    // If previewRequisition is open, update its state too
    if (previewRequisition && previewRequisition.id === targetReq.id) {
      setPreviewRequisition(prev => prev ? {
        ...prev,
        status: 'Disbursed by Accounts',
        disbursedBy: performer,
        disbursedAt: new Date().toISOString(),
        disbursementStatementId: targetStmtId,
        items: prev.items.map(it => ({ ...it, status: 'Disbursed' }))
      } : null);
    }

    showFeedback(
      `Disbursement approved! QAR ${targetReq.totalAmount.toLocaleString()} posted to HR Petty Cash Statement (${targetStmtId}) under HOA "Visa Renewal".`,
      'success'
    );
    setReqToDisburse(null);
  };

  // 4. Open Delete Modal (Replaces window.confirm)
  const handleOpenDeleteModal = (req: VisaRenewalRequisition) => {
    setReqToDelete(req);
  };

  // 5. Confirm Delete Execution
  const handleConfirmDelete = () => {
    if (!reqToDelete) return;
    const reqNum = reqToDelete.reqNumber;
    deleteVisaRequisition(reqToDelete.id);
    if (previewRequisition && previewRequisition.id === reqToDelete.id) {
      setPreviewRequisition(null);
    }
    showFeedback(`Requisition ${reqNum} deleted successfully.`, 'info');
    setReqToDelete(null);
  };

  // 6. Mark Completed Action - Two-way sync: automatically updates QID & Visa Expiry Dates in Employee Directory by +1 year
  const handleMarkCompleted = (req: VisaRenewalRequisition) => {
    const performer = currentUser?.name ? `${currentUser.name} (${currentRole})` : `${currentRole}`;
    
    // Auto-update QID & Visa Expiry in Employee Directory by +12 months (leap-year safe)
    let updatedStaffCount = 0;
    req.items.forEach(it => {
      const curEmp = employees.find(e => e.id === it.employeeId);
      if (curEmp) {
        const curExp = getEffectiveExpiryDate(curEmp) || it.expiryDate || qatarTodayISO;
        const newExpStr = addMonthsISO(curExp, 12);
        if (newExpStr && newExpStr !== curExp) {
          updateEmployee(curEmp.id, { qidExpiry: newExpStr, visaExpiry: newExpStr });
          updatedStaffCount++;
        }
      }
    });

    const updated: VisaRenewalRequisition = {
      ...req,
      status: 'Completed',
      completedBy: performer,
      completedAt: new Date().toISOString(),
      items: req.items.map(item => ({ ...item, status: 'Renewed' }))
    };
    updateVisaRequisition(updated);
    if (previewRequisition && previewRequisition.id === req.id) {
      setPreviewRequisition(updated);
    }
    showFeedback(`Requisition ${req.reqNumber} marked as Completed. ${updatedStaffCount} employee QID/Visa expiry dates extended +1 year in Employee Directory and synced!`, 'success');
  };

  // Exclude employees that have already been renewed in Employee Directory from a saved requisition
  const handleExcludeRenewedEmployees = (req: VisaRenewalRequisition) => {
    const unrenewedItems = req.items.filter(it => {
      const liveEmp = employees.find(e => e.id === it.employeeId);
      if (!liveEmp) return true;
      const liveExp = getEffectiveExpiryDate(liveEmp);
      return liveExp <= it.expiryDate;
    });

    const removedCount = req.items.length - unrenewedItems.length;
    if (removedCount === 0) {
      showFeedback('All employees in this requisition have current pending renewal status.', 'info');
      return;
    }

    const newTotal = unrenewedItems.reduce((acc, it) => acc + it.totalAmount, 0);
    const updated: VisaRenewalRequisition = {
      ...req,
      items: unrenewedItems,
      totalEmployees: unrenewedItems.length,
      totalAmount: newTotal
    };

    updateVisaRequisition(updated);
    if (previewRequisition && previewRequisition.id === req.id) {
      setPreviewRequisition(updated);
    }
    showFeedback(`✓ Synced with Employee Directory! Removed ${removedCount} already-renewed employee(s). New Requisition Total: QAR ${newTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}.`, 'success');
  };

  // 7. Super Admin Quick Stage Change
  const handleSuperAdminChangeStatus = (req: VisaRenewalRequisition, newStatus: VisaRenewalRequisition['status']) => {
    const updated: VisaRenewalRequisition = {
      ...req,
      status: newStatus
    };
    updateVisaRequisition(updated);
    if (previewRequisition && previewRequisition.id === req.id) {
      setPreviewRequisition(updated);
    }
    showFeedback(`Super Admin: Status of ${req.reqNumber} updated to "${newStatus}".`, 'info');
  };

  // Handle Save / Submit Requisition to General Manager
  const handleSaveAndSubmitToGM = () => {
    if (selectedEmpIds.size === 0) {
      showFeedback('Please select at least one employee for the requisition batch.', 'error');
      return;
    }

    // Check if requisition for these months already exists
    const existing = visaRequisitions.find(r => 
      r.year === selectedYear && 
      ((r.months && r.months.length === selectedMonths.length && r.months.every(m => selectedMonths.includes(m))) ||
       (r.month === selectedMonths[0] && selectedMonths.length === 1))
    );

    if (existing) {
      const updated: VisaRenewalRequisition = {
        ...existing,
        items: currentBatchRequisition.items,
        totalEmployees: currentBatchRequisition.totalEmployees,
        totalAmount: currentBatchRequisition.totalAmount,
        standardFeePerPerson: standardFee,
        periodLabel: currentBatchRequisition.periodLabel,
        months: selectedMonths,
        status: 'Submitted to GM'
      };
      updateVisaRequisition(updated);
      showFeedback(`Requisition ${updated.reqNumber} updated and submitted to ${configuredVisaGM} (${configuredVisaGMDesignation}) for endorsement.`);
    } else {
      const saved = createVisaRequisition({
        ...currentBatchRequisition,
        status: 'Submitted to GM'
      });
      showFeedback(`New Requisition ${saved.reqNumber} created and submitted through General Manager to Accounts Department.`);
    }
  };

  // Handle Direct Print of Expiring Employees List for the Month
  const handlePrintExpiringList = () => {
    if (filteredExpiringEmployees.length === 0) {
      showFeedback(`No expiring employees found for ${periodLabel}.`, 'info');
      return;
    }

    const reportEmployees = filteredExpiringEmployees.map((e, idx) => {
      const effDate = getEffectiveExpiryDate(e) || '';
      return {
        sl: idx + 1,
        empNo: e.empNo,
        name: e.name,
        designation: e.designation,
        department: e.department,
        project: e.project || e.department,
        qid: e.qid,
        passportNo: e.passportNo,
        visaExpiry: effDate,
        qidExpiry: effDate,
        fee: customFees[e.id] !== undefined ? customFees[e.id] : standardFee
      };
    });

    printExpiringEmployeesList(periodLabel, reportEmployees, {
      preparedByName: configuredVisaHR,
      preparedByRole: configuredVisaHRDesignation,
      throughManagerName: configuredVisaGM,
      throughManagerRole: configuredVisaGMDesignation
    }, company);
  };

  // Handle PDF Download
  const handleDownloadPDF = async (reqToExport?: VisaRenewalRequisition) => {
    const target = reqToExport || currentBatchRequisition;
    if (target.items.length === 0) {
      showFeedback('Cannot export an empty requisition. Please select employees.', 'info');
      return;
    }
    await downloadVisaRenewalPDF(target, company);
    showFeedback(`PDF Requisition ${target.reqNumber} downloaded successfully.`);
  };

  // Handle Official Print Preview
  const handleOpenPrintPreview = async (reqToPrint?: VisaRenewalRequisition) => {
    const target = reqToPrint || currentBatchRequisition;
    if (target.items.length === 0) {
      showFeedback('Cannot print an empty requisition. Please select employees.', 'info');
      return;
    }
    await openVisaRenewalPrintWindow(target, company);
  };

  return (
    <div className="space-y-6">

      {/* Notification Banner */}
      {feedbackMessage && (
        <div className={`flex items-center justify-between p-4 rounded-xl animate-fadeIn shadow-md border ${
          feedbackMessage.type === 'error' 
            ? 'bg-rose-500/10 border-rose-500/30 text-rose-400' 
            : feedbackMessage.type === 'info'
            ? 'bg-sky-500/10 border-sky-500/30 text-sky-400'
            : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
        }`}>
          <div className="flex items-center space-x-3">
            {feedbackMessage.type === 'error' ? (
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
            ) : feedbackMessage.type === 'info' ? (
              <Info className="w-5 h-5 text-sky-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            )}
            <p className="text-sm font-semibold">{feedbackMessage.text}</p>
          </div>
          <button 
            onClick={() => setFeedbackMessage(null)}
            className="text-xs font-bold px-2 py-1 opacity-80 hover:opacity-100 transition"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* TOP HEADER & ROUTING WORKFLOW OVERVIEW */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl relative overflow-hidden">
        {/* Background accent glow */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          
          {/* Left: Requisition Title & Corporate Hierarchy */}
          <div className="flex items-start space-x-4">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0 shadow-inner">
              <FileText className="w-7 h-7 text-amber-400" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-amber-400 bg-amber-500/10 px-2.5 py-0.5 rounded-full border border-amber-500/20">
                  Official Requisition Workflow
                </span>
                <span className="text-[11px] font-mono text-slate-400 bg-slate-800/80 px-2 py-0.5 rounded-full border border-slate-700">
                  Ref: {reqNumber}
                </span>

                {/* Role & Super Admin Badge */}
                <span className="text-[11px] bg-slate-800 text-slate-300 px-2.5 py-0.5 rounded-full border border-slate-700 inline-flex items-center space-x-1">
                  <span className="text-slate-400">Role:</span>
                  <span className="font-bold text-amber-300">{currentRole}</span>
                </span>
                {isSuperAdmin && (
                  <span className="text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2.5 py-0.5 rounded-full inline-flex items-center space-x-1 shadow-sm">
                    <ShieldCheck className="w-3 h-3 text-purple-400" />
                    <span>Super Admin: Universal Approval at All Stages</span>
                  </span>
                )}
              </div>
              <h2 className="text-xl lg:text-2xl font-black text-white mt-1">
                HR Petty Cash Request for Visa / QID Renewal
              </h2>
              <p className="text-xs text-slate-400 mt-1 max-w-2xl leading-relaxed">
                Consolidated multi-month employee visa/QID expiry reports for {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} sponsored active staff, prepared by HR through the General Manager, and routed directly to Accounts for petty cash disbursement.
              </p>
            </div>
          </div>

          {/* Right: Quick Action Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={handlePrintExpiringList}
              className="flex items-center space-x-2 px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition border border-slate-700 shadow-sm"
              title="Print formatted list of all expiring employees for this period"
            >
              <Printer className="w-4 h-4 text-amber-400" />
              <span>Print Period List</span>
            </button>

            <button
              onClick={() => handleDownloadPDF()}
              className="group flex items-center space-x-2 px-4 py-2.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition shadow-sm"
              title={`Download official ${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} Requisition PDF`}
            >
              <PdfDownloadIcon size={18} />
              <span>Export PDF Requisition</span>
            </button>

            <button
              onClick={handleSaveAndSubmitToGM}
              className="flex items-center space-x-2 px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl text-xs font-black transition shadow-lg shadow-amber-500/20"
              title="Submit this requisition to GM for endorsement"
            >
              <Send className="w-4 h-4" />
              <span>Submit to GM</span>
            </button>
          </div>
        </div>

        {/* 3-STEP CORPORATE ROUTING FLOW BANNER */}
        <div className="mt-6 pt-5 border-t border-slate-800/90 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          
          {/* Step 1: FROM HR */}
          <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-3.5 flex items-center space-x-3">
            <div className="w-8 h-8 rounded-lg bg-sky-500/20 text-sky-400 flex items-center justify-center font-bold text-sm shrink-0">
              1
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold text-sky-400 tracking-wider">Originator</div>
              <div className="font-bold text-white">HR Department</div>
              <div className="text-[11px] text-slate-400">{configuredVisaHR} ({configuredVisaHRDesignation})</div>
            </div>
          </div>

          {/* Step 2: THROUGH GM */}
          <div className="bg-slate-800/60 border border-amber-500/30 rounded-xl p-3.5 flex items-center space-x-3 relative">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-sm shrink-0">
              2
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold text-amber-400 tracking-wider">Recommended Through</div>
              <div className="font-bold text-white">General Manager</div>
              <div className="text-[11px] text-slate-400">{configuredVisaGM} ({configuredVisaGMDesignation})</div>
            </div>
          </div>

          {/* Step 3: TO ACCOUNTS */}
          <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-3.5 flex items-center space-x-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-sm shrink-0">
              3
            </div>
            <div>
              <div className="text-[10px] uppercase font-bold text-emerald-400 tracking-wider">Recipient & Disbursement</div>
              <div className="font-bold text-white">Accounts & Finance Dept</div>
              <div className="text-[11px] text-slate-400">Petty Cash Advance & Ledger Posting</div>
            </div>
          </div>
        </div>
      </div>

      {/* REAL-TIME EMPLOYEE DIRECTORY SYNC BANNER */}
      <div className="bg-emerald-950/40 border border-emerald-500/30 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-md">
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
            <RefreshCw className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="text-xs font-black text-white uppercase tracking-wider">
                Real-Time Employee Directory Sync Active
              </span>
              <span className="text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded-full">
                Live Linked
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
              When an employee's QID or Visa Expiry Date is updated in the Employee Directory, the system immediately recognizes the visa/QID as renewed. The employee is automatically excluded from Petty Cash requests for that period in real time.
            </p>
          </div>
        </div>
        <div className="flex items-center space-x-2 self-start md:self-auto shrink-0">
          <span className="text-xs font-mono font-bold bg-emerald-900/50 border border-emerald-500/40 text-emerald-300 px-3 py-1 rounded-xl">
            {employees.length} Workforce Linked
          </span>
        </div>
      </div>

      {/* MULTI-MONTH SELECTOR & CONFIGURATION TOOLBAR */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
        
        {/* Top Controls: Year, Standard Fee & Sponsor Rules Badge */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            
            {/* Year Selector */}
            <div className="flex items-center space-x-2 bg-slate-800/90 border border-slate-700 rounded-xl px-3 py-1.5">
              <span className="text-xs text-slate-400 font-medium">Year:</span>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(parseInt(e.target.value, 10))}
                className="bg-transparent text-white font-bold text-xs focus:outline-none cursor-pointer"
              >
                {[qatarTodayParts.year - 1, qatarTodayParts.year, qatarTodayParts.year + 1, qatarTodayParts.year + 2].map(y => (
                  <option key={y} value={y} className="bg-slate-900 text-white">{y}</option>
                ))}
              </select>
            </div>

            {/* Default Visa Renewal Fee: 1,220 QAR */}
            <div className="flex items-center space-x-2 bg-slate-800/90 border border-slate-700 rounded-xl px-3 py-1.5">
              <DollarSign className="w-4 h-4 text-emerald-400" />
              <span className="text-xs text-slate-400 font-medium">Default Fee:</span>
              <div className="flex items-center space-x-1">
                <span className="text-xs text-slate-400 font-mono">QAR</span>
                <input
                  type="number"
                  value={standardFee}
                  onChange={(e) => setStandardFee(Math.max(0, Number(e.target.value) || 0))}
                  className="w-20 bg-slate-950 text-emerald-400 font-mono font-bold text-xs px-2 py-0.5 rounded border border-slate-700 focus:outline-none focus:border-amber-500"
                  title="Default Visa Renewal Fee (1,220 QAR per head)"
                />
              </div>
            </div>

            {/* Active Rule Verification Tag */}
            <div className="flex items-center space-x-1.5 text-[11px] bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 px-3 py-1.5 rounded-xl">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="font-semibold">{getCompanyShortName(company?.name)} Sponsored Only &bull; Inactive Excluded</span>
            </div>
          </div>

          {/* Quick Presets */}
          <div className="flex items-center gap-2 overflow-x-auto text-xs scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent w-full min-w-0 flex-nowrap pb-1">
            <span className="text-[10px] text-slate-500 uppercase tracking-wider font-bold shrink-0 mr-1">Presets:</span>
            <button
              onClick={() => {
                setSelectedYear(qatarTodayParts.year);
                setSingleMonth(qatarTodayParts.month);
              }}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition shrink-0 cursor-pointer ${
                selectedYear === qatarTodayParts.year && selectedMonths.length === 1 && selectedMonths.includes(qatarTodayParts.month)
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {MONTH_NAMES[qatarTodayParts.month - 1].slice(0, 3)} {qatarTodayParts.year}
            </button>
            {qatarTodayParts.month < 12 && (
              <button
                onClick={() => {
                  setSelectedYear(qatarTodayParts.year);
                  setSelectedMonths([qatarTodayParts.month, qatarTodayParts.month + 1]);
                }}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition shrink-0 cursor-pointer ${
                  selectedYear === qatarTodayParts.year &&
                  selectedMonths.length === 2 &&
                  selectedMonths.includes(qatarTodayParts.month) &&
                  selectedMonths.includes(qatarTodayParts.month + 1)
                    ? 'bg-amber-500 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {MONTH_NAMES[qatarTodayParts.month - 1].slice(0, 3)} - {MONTH_NAMES[qatarTodayParts.month].slice(0, 3)} (2 Mos)
              </button>
            )}
            <button
              onClick={() => setRangeMonths(10, 12)}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition shrink-0 cursor-pointer ${
                selectedMonths.length === 3 && selectedMonths.includes(10) && selectedMonths.includes(11) && selectedMonths.includes(12)
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              Q4 (Oct - Dec)
            </button>
            <button
              onClick={selectAllMonths}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition shrink-0 cursor-pointer ${
                selectedMonths.length === 12
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              All 12 Months
            </button>
          </div>
        </div>

        {/* 12-Month Multi-Select Ribbon */}
        <div className="space-y-2 pt-2 border-t border-slate-800">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Calendar className="w-3.5 h-3.5 text-amber-400" />
              <span className="text-xs font-bold text-white">
                Select Target Months ({selectedMonths.length} Selected &bull; {periodLabel}):
              </span>
            </div>
            <div className="flex items-center space-x-2 text-[11px]">
              <button
                onClick={selectAllMonths}
                className="text-amber-400 hover:underline font-semibold"
              >
                Select All
              </button>
              <span className="text-slate-600">&bull;</span>
              <button
                onClick={() => {
                  setSelectedYear(qatarTodayParts.year);
                  setSingleMonth(qatarTodayParts.month);
                }}
                className="text-slate-400 hover:text-white font-semibold"
              >
                Reset to {MONTH_NAMES[qatarTodayParts.month - 1].slice(0, 3)}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-1.5">
            {MONTH_NAMES.map((mName, idx) => {
              const monthNum = idx + 1;
              const isSelected = selectedMonths.includes(monthNum);
              const count = monthlyExpiryCounts[monthNum] || 0;

              return (
                <button
                  key={mName}
                  type="button"
                  onClick={() => toggleMonth(monthNum)}
                  className={`relative px-2 py-2 rounded-xl text-center transition flex flex-col items-center justify-center border ${
                    isSelected
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-black shadow-md shadow-amber-500/20 ring-1 ring-amber-400'
                      : 'bg-slate-800/70 hover:bg-slate-800 text-slate-300 border-slate-700/80 hover:border-slate-600'
                  }`}
                  title={`${mName} ${selectedYear}: ${count} active ${getCompanyShortName(company?.name)} employee(s) expiring`}
                >
                  <div className="flex items-center space-x-1">
                    <span className="text-xs uppercase font-extrabold tracking-tight">
                      {mName.slice(0, 3)}
                    </span>
                    {isSelected && <Check className="w-3 h-3 text-slate-950 stroke-[3]" />}
                  </div>
                  
                  {/* Badge showing expiring count */}
                  <span
                    className={`mt-1 text-[10px] font-mono px-1.5 py-0.2 rounded-full font-bold ${
                      isSelected
                        ? 'bg-slate-950/20 text-slate-950'
                        : count > 0
                        ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                        : 'bg-slate-900 text-slate-500'
                    }`}
                  >
                    {count} Exp
                  </span>
                </button>
              );
            })}
          </div>

          <div className="text-[11px] text-slate-400 flex items-center justify-between pt-1">
            <span>
              💡 Tip: Click any month to include or exclude it. Multiple months can be combined into one requisition.
            </span>
            <span className="text-amber-400 font-semibold">
              Currently Selected: {selectedMonths.map(m => MONTH_NAMES[m - 1].slice(0, 3)).join(', ')} ({selectedYear})
            </span>
          </div>
        </div>

        {/* METRICS SUMMARY CARDS */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-3 border-t border-slate-800">
          
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
            <div className="text-[10px] uppercase font-bold text-slate-400">Total Expiring in Period</div>
            <div className="text-xl font-black text-white mt-1 flex items-center space-x-2">
              <span>{expiringEmployeesForPeriod.length}</span>
              <span className="text-xs font-normal text-slate-400">Employees</span>
            </div>
            <div className="text-[10px] text-emerald-400 mt-0.5">{getCompanyShortName(company?.name)} Active Roster Only</div>
          </div>

          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
            <div className="text-[10px] uppercase font-bold text-amber-400">Selected for Requisition</div>
            <div className="text-xl font-black text-amber-400 mt-1 flex items-center space-x-2">
              <span>{selectedEmpIds.size}</span>
              <span className="text-xs font-normal text-slate-400">of {filteredExpiringEmployees.length}</span>
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">Checked for current batch</div>
          </div>

          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3">
            <div className="text-[10px] uppercase font-bold text-slate-400">Default Renewal Fee</div>
            <div className="text-xl font-black text-white mt-1 font-mono">
              QAR {standardFee.toLocaleString()}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">1,220 QAR per head (MOI 1-Yr)</div>
          </div>

          <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3">
            <div className="text-[10px] uppercase font-bold text-amber-400">Total Petty Cash Required</div>
            <div className="text-xl font-black text-amber-400 mt-1 font-mono">
              QAR {totalBatchFee.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
            <div className="text-[10px] text-amber-300/70 mt-0.5">Disbursement from Accounts</div>
          </div>
        </div>
      </div>

      {/* SEARCH, FILTER & TABLE ACTIONS */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden">
        
        {/* Table Toolbar */}
        <div className="p-4 border-b border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-900/90">
          
          <div className="flex items-center space-x-3">
            <h3 className="text-sm font-black text-white flex items-center space-x-2">
              <Users className="w-4 h-4 text-amber-400" />
              <span>Employees with Visa / QID Expiring in {periodLabel}</span>
              <span className="bg-amber-500/20 text-amber-400 text-xs px-2 py-0.5 rounded-full font-bold">
                {filteredExpiringEmployees.length} Found
              </span>
            </h3>
          </div>

          {/* Search & Department Filters */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search name, emp no, QID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-slate-950 text-white text-xs pl-8 pr-3 py-1.5 rounded-xl border border-slate-800 focus:outline-none focus:border-amber-500 w-52"
              />
            </div>

            <select
              value={departmentFilter}
              onChange={(e) => setDepartmentFilter(e.target.value)}
              className="bg-slate-950 text-white text-xs px-3 py-1.5 rounded-xl border border-slate-800 focus:outline-none focus:border-amber-500"
            >
              <option value="ALL">All Departments</option>
              {departments.map((d: any) => {
                const id = typeof d === 'object' && d !== null ? (d.id || d.name) : String(d);
                const name = typeof d === 'object' && d !== null ? (d.name || d.code || d.id) : String(d);
                return <option key={id} value={name}>{name}</option>;
              })}
            </select>

            <button
              onClick={toggleSelectAll}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-bold transition border border-slate-700"
            >
              {selectedEmpIds.size === filteredExpiringEmployees.length ? 'Deselect All' : 'Select All'}
            </button>
          </div>
        </div>

        {/* LIST OF EMPLOYEES TABLE */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/80 text-slate-400 uppercase tracking-wider text-[10px] font-bold border-b border-slate-800">
              <tr>
                <th className="py-3 px-4 w-12 text-center">
                  <input
                    type="checkbox"
                    checked={filteredExpiringEmployees.length > 0 && selectedEmpIds.size === filteredExpiringEmployees.length}
                    onChange={toggleSelectAll}
                    className="w-4 h-4 rounded text-amber-500 bg-slate-800 border-slate-700 focus:ring-amber-500 cursor-pointer"
                  />
                </th>
                <th className="py-3 px-3 w-12 text-center">Sl</th>
                <th className="py-3 px-4 w-24">Emp No</th>
                <th className="py-3 px-4">Employee Details</th>
                <th className="py-3 px-4">Department / Project</th>
                <th className="py-3 px-4">QID &amp; Passport</th>
                <th className="py-3 px-4 text-center">Expiry Date</th>
                <th className="py-3 px-4 text-center">Urgency</th>
                <th className="py-3 px-4 text-right">Fee (QAR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {filteredExpiringEmployees.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center">
                    <div className="max-w-sm mx-auto space-y-3">
                      <div className="w-12 h-12 rounded-full bg-slate-800/80 flex items-center justify-center mx-auto text-slate-500">
                        <Calendar className="w-6 h-6" />
                      </div>
                      <div className="font-bold text-white text-sm">
                        No employees found expiring in {periodLabel}
                      </div>
                      <p className="text-xs text-slate-400">
                        Try selecting another month from the top selector or use the quick preset pills (e.g. September 2026, October 2026).
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                filteredExpiringEmployees.map((emp, idx) => {
                  const isSelected = selectedEmpIds.has(emp.id);
                  const effectiveFee = customFees[emp.id] !== undefined ? customFees[emp.id] : standardFee;
                  const expiryDate = getEffectiveExpiryDate(emp) || '2026-09-30';
                  const days = getDaysRemaining(expiryDate);

                  return (
                    <tr 
                      key={emp.id} 
                      className={`transition hover:bg-slate-800/40 ${
                        isSelected ? 'bg-amber-500/5' : ''
                      }`}
                    >
                      {/* Checkbox */}
                      <td className="py-3 px-4 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleEmployeeSelection(emp.id)}
                          className="w-4 h-4 rounded text-amber-500 bg-slate-800 border-slate-700 focus:ring-amber-500 cursor-pointer"
                        />
                      </td>

                      {/* Sl */}
                      <td className="py-3 px-3 text-center text-slate-500 font-mono">
                        {idx + 1}
                      </td>

                      {/* Emp No */}
                      <td className="py-3 px-4 font-mono font-bold text-white">
                        {emp.empNo}
                      </td>

                      {/* Employee Details */}
                      <td className="py-3 px-4">
                        <div className="font-bold text-white">{emp.name}</div>
                        <div className="text-[11px] text-slate-400">{emp.designation}</div>
                        <div className="flex items-center space-x-1.5 mt-1">
                          <span className="inline-flex items-center space-x-0.5 text-[9px] font-bold text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                            <ShieldCheck className="w-2.5 h-2.5 mr-0.5" />
                            <span>{getCompanyShortName(company?.name)}</span>
                          </span>
                          <span className="text-[9px] font-semibold text-sky-400 bg-sky-500/10 px-1.5 py-0.5 rounded">
                            Active
                          </span>
                        </div>
                      </td>

                      {/* Department / Project */}
                      <td className="py-3 px-4">
                        <div className="text-slate-300 font-medium">{emp.project || emp.department}</div>
                        <div className="text-[10px] text-slate-500">{emp.department}</div>
                      </td>

                      {/* QID & Passport */}
                      <td className="py-3 px-4 font-mono">
                        <div className="text-sky-400 font-medium">QID: {emp.qid || 'N/A'}</div>
                        <div className="text-[10px] text-slate-400">PP: {emp.passportNo || 'N/A'}</div>
                      </td>

                      {/* Expiry Date */}
                      <td className="py-3 px-4 text-center font-mono">
                        <div className="font-bold text-white text-xs">{expiryDate}</div>
                        {parseDate(expiryDate) && (
                          <div className="inline-block mt-0.5 px-1.5 py-0.2 rounded text-[9px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/25">
                            {MONTH_NAMES[(parseDate(expiryDate)?.month || 1) - 1].slice(0, 3)} {parseDate(expiryDate)?.year}
                          </div>
                        )}
                      </td>

                      {/* Urgency Badge */}
                      <td className="py-3 px-4 text-center">
                        {days < 0 ? (
                          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-400 border border-rose-500/30">
                            <AlertTriangle className="w-3 h-3" />
                            <span>Expired ({Math.abs(days)}d ago)</span>
                          </span>
                        ) : days <= 15 ? (
                          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                            <Clock className="w-3 h-3" />
                            <span>In {days} days</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-400 border border-sky-500/30">
                            <span>In {days} days</span>
                          </span>
                        )}
                      </td>

                      {/* Renewal Fee (QAR) - Inline editable */}
                      <td className="py-3 px-4 text-right font-mono font-bold text-amber-400">
                        <input
                          type="number"
                          value={effectiveFee}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            setCustomFees(prev => ({ ...prev, [emp.id]: val }));
                          }}
                          className="w-24 bg-slate-950 text-right text-amber-400 font-mono font-bold px-2 py-1 rounded border border-slate-800 focus:outline-none focus:border-amber-500"
                        />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>

            {/* Table Footer Totals */}
            {filteredExpiringEmployees.length > 0 && (
              <tfoot className="bg-slate-950 font-bold text-white border-t-2 border-slate-700">
                <tr>
                  <td colSpan={6} className="py-3.5 px-4 text-right text-xs uppercase tracking-wider text-slate-400">
                    Total Requisition for {selectedEmpIds.size} Selected Employee(s):
                  </td>
                  <td colSpan={3} className="py-3.5 px-4 text-right font-mono text-base text-amber-400">
                    QAR {totalBatchFee.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>

      {/* SAVED REQUISITIONS REGISTER & HISTORY */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-black text-white flex items-center space-x-2">
              <FileText className="w-4 h-4 text-amber-400" />
              <span>HR Visa / QID Renewal Requisitions Register</span>
            </h3>
            <p className="text-xs text-slate-400">
              Track status of requisitions submitted to General Manager and disbursed by Accounts.
            </p>
          </div>

          <div className="flex items-center space-x-2">
            <span className="text-xs font-mono font-bold bg-slate-800 text-amber-400 px-3 py-1 rounded-lg border border-slate-700">
              {visaRequisitions.length} Requisitions Total
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-300">
            <thead className="bg-slate-950/80 text-slate-400 uppercase tracking-wider text-[10px] font-bold border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-3">Req Number</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Target Period</th>
                <th className="py-2.5 px-3 text-center">Staff</th>
                <th className="py-2.5 px-3 text-right">Total Amount</th>
                <th className="py-2.5 px-3 text-center">Status / Stage</th>
                <th className="py-2.5 px-3">Voucher / Disbursement</th>
                <th className="py-2.5 px-3 text-center">Stage Approvals</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {visaRequisitions.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500">
                    No requisitions saved yet. Use "Submit to GM" above to save your first monthly requisition.
                  </td>
                </tr>
              ) : (
                visaRequisitions.map((req) => (
                  <tr key={req.id} className="hover:bg-slate-800/40 transition">
                    
                    {/* Req Number */}
                    <td className="py-3 px-3 font-mono font-bold text-white">
                      {req.reqNumber}
                    </td>

                    {/* Date */}
                    <td className="py-3 px-3 text-slate-400">
                      {req.date}
                    </td>

                    {/* Period */}
                    <td className="py-3 px-3 font-bold text-slate-200">
                      {req.periodLabel}
                    </td>

                    {/* Total Employees */}
                    <td className="py-3 px-3 text-center font-mono">
                      <span className="bg-slate-800 px-2 py-0.5 rounded-full font-bold text-white">
                        {req.totalEmployees}
                      </span>
                      {(() => {
                        const renewedCount = req.items.filter(it => {
                          const live = employees.find(e => e.id === it.employeeId);
                          if (!live) return false;
                          const liveExp = getEffectiveExpiryDate(live);
                          return liveExp > it.expiryDate;
                        }).length;
                        if (renewedCount > 0 && req.status !== 'Completed') {
                          return (
                            <div className="mt-1">
                              <span className="text-[9px] font-bold text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.2 rounded-full whitespace-nowrap" title={`${renewedCount} employee(s) already renewed in Employee Directory`}>
                                ✓ {renewedCount} Renewed
                              </span>
                            </div>
                          );
                        }
                        return null;
                      })()}
                    </td>

                    {/* Total Amount */}
                    <td className="py-3 px-3 text-right font-mono font-bold text-amber-400">
                      QAR {req.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>

                    {/* Status */}
                    <td className="py-3 px-3 text-center">
                      {req.status === 'Completed' ? (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                          <Check className="w-3 h-3 text-purple-400" />
                          <span>Completed</span>
                        </span>
                      ) : req.status === 'Disbursed by Accounts' ? (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Disbursed</span>
                        </span>
                      ) : req.status === 'Approved by GM' ? (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/20 text-sky-400 border border-sky-500/30">
                          <ShieldCheck className="w-3 h-3" />
                          <span>GM Approved</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/30">
                          <Clock className="w-3 h-3" />
                          <span>Submitted to GM</span>
                        </span>
                      )}
                    </td>

                    {/* Voucher / Ledger */}
                    <td className="py-3 px-3 text-slate-400 font-mono text-[11px]">
                      {req.pettyCashVoucherNo ? (
                        <div>
                          <div className="text-emerald-400 font-bold">{req.pettyCashVoucherNo}</div>
                          <div className="text-[10px] text-slate-500">Stmt: {req.disbursementStatementId || '2026-09'}</div>
                        </div>
                      ) : req.status === 'Approved by GM' ? (
                        <span className="text-amber-400/90 italic text-[10px]">Awaiting Accounts Disburse</span>
                      ) : (
                        <span className="text-slate-500 italic text-[10px]">Pending GM Endorsement</span>
                      )}
                    </td>

                    {/* Stage Approvals Column - Super Admin has universal approval authority */}
                    <td className="py-3 px-3 text-center">
                      <div className="flex items-center justify-center space-x-1.5 flex-wrap gap-y-1">
                        
                        {/* 1. Stage 1: Submitted to GM -> GM Endorse button */}
                        {(req.status === 'Draft' || req.status === 'Submitted to GM') && (
                          <>
                            {canApproveAsGM(req) && (
                              <button
                                onClick={() => handleApproveAsGM(req)}
                                className="px-2.5 py-1 bg-sky-600 hover:bg-sky-500 text-white rounded-lg text-[10px] font-bold transition flex items-center space-x-1 shadow-sm"
                                title={isSuperAdmin ? "Super Admin: Approve and endorse as General Manager" : "General Manager: Endorse requisition"}
                              >
                                <ShieldCheck className="w-3 h-3" />
                                <span>{isSuperAdmin ? "Super Admin: GM Approve" : "Endorse GM"}</span>
                              </button>
                            )}

                            {/* Super Admin Direct Fast-Track Disburse */}
                            {isSuperAdmin && (
                              <button
                                onClick={() => handleOpenDisburseModal(req)}
                                className="px-2.5 py-1 bg-emerald-600/90 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-bold transition flex items-center space-x-1 shadow-sm"
                                title="Super Admin Override: Fast-track direct petty cash disbursement"
                              >
                                <Zap className="w-3 h-3 text-amber-300" />
                                <span>Fast Disburse</span>
                              </button>
                            )}

                            {!canApproveAsGM(req) && !isSuperAdmin && (
                              <span className="text-[10px] text-slate-500 italic">Pending GM</span>
                            )}
                          </>
                        )}

                        {/* 2. Stage 2: Approved by GM -> Disburse Button */}
                        {req.status === 'Approved by GM' && (
                          <>
                            {canDisburse(req) ? (
                              <button
                                onClick={() => handleOpenDisburseModal(req)}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-bold transition flex items-center space-x-1 shadow-sm"
                                title="Accounts Department / Super Admin: Disburse petty cash advance"
                              >
                                <DollarSign className="w-3 h-3" />
                                <span>Disburse</span>
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-400 italic">Ready for Accounts</span>
                            )}
                          </>
                        )}

                        {/* 3. Stage 3: Disbursed by Accounts -> Mark Completed Button */}
                        {req.status === 'Disbursed by Accounts' && (
                          <div className="flex items-center space-x-1">
                            {canMarkCompleted(req) && (
                              <button
                                onClick={() => handleMarkCompleted(req)}
                                className="px-2.5 py-1 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-[10px] font-bold transition flex items-center space-x-1 shadow-sm"
                                title="Mark completed once visas/QIDs are renewed with MOI"
                              >
                                <Check className="w-3 h-3" />
                                <span>Mark Completed</span>
                              </button>
                            )}
                          </div>
                        )}

                        {/* 4. Stage 4: Process Completed */}
                        {req.status === 'Completed' && (
                          <span className="text-[10px] text-purple-400 font-semibold flex items-center space-x-1">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Finalized</span>
                          </span>
                        )}

                        {/* Super Admin Universal Stage Controls */}
                        {isSuperAdmin && (
                          <select
                            value={req.status || 'Submitted to GM'}
                            onChange={(e) => handleSuperAdminChangeStatus(req, e.target.value as VisaRenewalRequisition['status'])}
                            className="bg-slate-800 border border-purple-500/40 text-[10px] text-purple-200 rounded px-1.5 py-0.5 font-semibold focus:outline-none"
                            title="Super Admin: Override Requisition Stage"
                          >
                            <option value="Submitted to GM">Stage: Submitted to GM</option>
                            <option value="Approved by GM">Stage: Approved by GM</option>
                            <option value="Disbursed by Accounts">Stage: Disbursed by Accounts</option>
                            <option value="Completed">Stage: Completed</option>
                          </select>
                        )}
                      </div>
                    </td>

                    {/* Document & Record Actions */}
                    <td className="py-3 px-3 text-right">
                      <div className="flex items-center justify-end space-x-1.5">
                        
                        {/* View Preview */}
                        <button
                          onClick={() => setPreviewRequisition(req)}
                          className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition"
                          title="View Requisition Document"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>

                        {/* Download PDF */}
                        <button
                          onClick={() => handleDownloadPDF(req)}
                          className="group p-1.5 bg-slate-800 hover:bg-slate-700 text-rose-400 rounded-lg transition border border-slate-700"
                          title="Export PDF"
                        >
                          <PdfDownloadIcon size={16} />
                        </button>

                        {/* Print */}
                        <button
                          onClick={() => handleOpenPrintPreview(req)}
                          className="p-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 rounded-lg transition border border-slate-700"
                          title="Print Document"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>

                        {/* Delete - In-App Confirmation Modal */}
                        {canDelete(req) && (
                          <button
                            onClick={() => handleOpenDeleteModal(req)}
                            className="p-1.5 bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 rounded-lg transition border border-slate-700 hover:border-rose-500/30"
                            title="Delete Requisition"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* DOCUMENT PREVIEW MODAL */}
      {previewRequisition && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white text-slate-900 rounded-2xl w-full max-w-4xl max-h-[90vh] overflow-y-auto shadow-2xl relative p-8">
            
            {/* Modal Controls */}
            <div className="flex flex-wrap items-center justify-between border-b pb-4 mb-6 gap-3">
              <div className="flex items-center space-x-3">
                <span className="px-2.5 py-1 rounded bg-sky-100 text-sky-800 font-mono text-xs font-bold">
                  {previewRequisition.reqNumber}
                </span>
                <span className="text-xs text-slate-600 font-bold bg-slate-100 px-2.5 py-1 rounded">
                  Status: {previewRequisition.status.toUpperCase()}
                </span>
              </div>

              {/* Stage Actions directly in Modal Header */}
              <div className="flex flex-wrap items-center gap-2">
                
                {/* GM Approval Action */}
                {(previewRequisition.status === 'Draft' || previewRequisition.status === 'Submitted to GM') && canApproveAsGM(previewRequisition) && (
                  <button
                    onClick={() => handleApproveAsGM(previewRequisition)}
                    className="px-3 py-1.5 bg-sky-600 hover:bg-sky-500 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{isSuperAdmin ? 'Super Admin: GM Approve' : 'Endorse as GM'}</span>
                  </button>
                )}

                {/* Disburse Action */}
                {(previewRequisition.status === 'Approved by GM' || (isSuperAdmin && previewRequisition.status !== 'Disbursed by Accounts' && previewRequisition.status !== 'Completed')) && canDisburse(previewRequisition) && (
                  <button
                    onClick={() => handleOpenDisburseModal(previewRequisition)}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    <span>{isSuperAdmin && previewRequisition.status === 'Submitted to GM' ? 'Super Admin: Fast Disburse' : 'Disburse Advance'}</span>
                  </button>
                )}

                {/* Mark Completed Action */}
                {previewRequisition.status === 'Disbursed by Accounts' && canMarkCompleted(previewRequisition) && (
                  <button
                    onClick={() => handleMarkCompleted(previewRequisition)}
                    className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Mark Completed</span>
                  </button>
                )}

                {/* Print */}
                <button
                  onClick={() => handleOpenPrintPreview(previewRequisition)}
                  className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition flex items-center space-x-1.5"
                >
                  <Printer className="w-3.5 h-3.5 text-slate-700" />
                  <span>Print</span>
                </button>

                {/* Download PDF */}
                <button
                  onClick={() => handleDownloadPDF(previewRequisition)}
                  className="group px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
                >
                  <PdfDownloadIcon size={16} />
                  <span>Download PDF</span>
                </button>

                {/* Delete in modal */}
                {canDelete(previewRequisition) && (
                  <button
                    onClick={() => handleOpenDeleteModal(previewRequisition)}
                    className="px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-xl text-xs font-bold transition flex items-center space-x-1.5"
                    title="Delete Requisition"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                )}

                {/* Close modal */}
                <button
                  onClick={() => setPreviewRequisition(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-xl text-xs font-bold"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Official Document Layout Preview */}
            <div className="space-y-6 text-xs text-slate-800 font-sans">
              
              {/* Header */}
              <div className="flex items-center justify-between border-b-2 border-sky-600 pb-4">
                <img 
                  src={company?.logo || COMPANY_LOGO_URL} 
                  alt={`${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} Logo`} 
                  className="w-16 h-16 object-contain"
                  crossOrigin="anonymous"
                />
                <div className="text-center flex-1 pr-16">
                  <h1 className="text-base font-black text-slate-900 tracking-wide uppercase">
                    HR PETTY CASH REQUISITION - VISA / QID RENEWAL
                  </h1>
                  <div className="text-xs font-bold text-sky-700 mt-0.5">
                    {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    CR NUMBER: {company?.crNumber || ''}, {company?.address || ''}
                  </div>
                  <div className="text-[11px] font-bold text-sky-700 mt-1">
                    Ref: {previewRequisition.reqNumber} &bull; Date: {previewRequisition.date} &bull; Period: {previewRequisition.periodLabel}
                  </div>
                </div>
              </div>

              {/* Routing Box */}
              <div className="bg-slate-50 border border-slate-300 rounded-lg p-4 space-y-2 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="font-bold text-slate-900">TO: </span>
                    <span className="text-slate-700">{previewRequisition.toDepartment}</span>
                  </div>
                  <div>
                    <span className="font-bold text-slate-900">THROUGH: </span>
                    <span className="text-slate-700">{previewRequisition.throughManager} ({previewRequisition.throughDesignation})</span>
                  </div>
                  <div>
                    <span className="font-bold text-slate-900">FROM: </span>
                    <span className="text-slate-700">{previewRequisition.fromDepartment} ({previewRequisition.preparedBy} - {previewRequisition.preparedByDesignation})</span>
                  </div>
                  <div>
                    <span className="font-bold text-slate-900">DATE: </span>
                    <span className="text-slate-700">{previewRequisition.date}</span>
                  </div>
                </div>
                <div className="pt-2 border-t border-slate-200">
                  <span className="font-bold text-slate-900">SUBJECT: </span>
                  <span className="font-bold text-sky-700">
                    Requisition for Petty Cash Disbursement for Visa & QID Renewals ({previewRequisition.periodLabel})
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 pt-1 leading-relaxed">
                  Please arrange to disburse the required petty cash amount of <strong>QAR {previewRequisition.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong> to the HR Department for processing the official Qatar Residence Permit (QID) and Work Visa renewals for the following <strong>{previewRequisition.totalEmployees} employee(s)</strong> whose visas expire in {previewRequisition.periodLabel}. Standard MOI renewal fee is QAR {previewRequisition.standardFeePerPerson.toFixed(2)} per person.
                </p>
              </div>

              {/* REAL-TIME DIRECTORY SYNC BANNER IN MODAL */}
              {(() => {
                const renewedItems = previewRequisition.items.filter(it => {
                  const live = employees.find(e => e.id === it.employeeId);
                  return live && getEffectiveExpiryDate(live) > it.expiryDate;
                });
                if (renewedItems.length > 0 && previewRequisition.status !== 'Completed') {
                  return (
                    <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      <div className="flex items-center space-x-2 text-emerald-900">
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                        <div>
                          <div className="font-bold">Real-Time Employee Directory Sync Notice:</div>
                          <div className="text-[11px] text-emerald-800">
                            {renewedItems.length} staff ({renewedItems.map(r => r.name).join(', ')}) have been renewed in Employee Directory. They no longer require petty cash.
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleExcludeRenewedEmployees(previewRequisition)}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold text-xs shrink-0 shadow-sm transition"
                      >
                        Exclude Renewed ({renewedItems.length}) &amp; Recalculate
                      </button>
                    </div>
                  );
                }
                return null;
              })()}

              {/* Table */}
              <table className="w-full border-collapse text-[10px]">
                <thead>
                  <tr className="bg-sky-700 text-white font-bold uppercase">
                    <th className="p-2 text-center w-8 border border-sky-700">Sl</th>
                    <th className="p-2 text-center w-16 border border-sky-700">Emp No</th>
                    <th className="p-2 text-left border border-sky-700">Employee Name</th>
                    <th className="p-2 text-left border border-sky-700">Designation</th>
                    <th className="p-2 text-left border border-sky-700">Department / Project</th>
                    <th className="p-2 text-center border border-sky-700">QID Number</th>
                    <th className="p-2 text-center border border-sky-700">Passport No</th>
                    <th className="p-2 text-center border border-sky-700">Expiry Date</th>
                    <th className="p-2 text-right border border-sky-700">Fee (QAR)</th>
                  </tr>
                </thead>
                <tbody>
                  {previewRequisition.items.map((it, idx) => {
                    const live = employees.find(e => e.id === it.employeeId);
                    const liveExp = live ? getEffectiveExpiryDate(live) : it.expiryDate;
                    const isRenewed = liveExp > it.expiryDate;

                    return (
                      <tr key={it.employeeId} className={idx % 2 === 1 ? 'bg-slate-50' : ''}>
                        <td className="p-2 text-center border border-slate-200">{idx + 1}</td>
                        <td className="p-2 text-center font-bold border border-slate-200">{it.empNo}</td>
                        <td className="p-2 font-bold text-slate-900 border border-slate-200">
                          <span>{it.name}</span>
                          {isRenewed && (
                            <span className="ml-1.5 inline-block text-[9px] font-bold text-emerald-700 bg-emerald-100 border border-emerald-300 px-1.5 py-0.5 rounded">
                              ✓ Renewed in Directory
                            </span>
                          )}
                        </td>
                        <td className="p-2 border border-slate-200">{it.designation}</td>
                        <td className="p-2 border border-slate-200">{it.project || it.department}</td>
                        <td className="p-2 text-center font-mono border border-slate-200">{it.qid}</td>
                        <td className="p-2 text-center font-mono border border-slate-200">{it.passportNo}</td>
                        <td className="p-2 text-center font-bold border border-slate-200">
                          {isRenewed ? (
                            <div>
                              <span className="text-emerald-700 font-bold">{liveExp}</span>
                              <div className="text-[9px] text-emerald-600 font-medium">Renewed in Dir</div>
                            </div>
                          ) : (
                            <span className="text-rose-700">{it.expiryDate}</span>
                          )}
                        </td>
                        <td className="p-2 text-right font-bold border border-slate-200">{it.totalAmount.toFixed(2)}</td>
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-100 font-bold border-t-2 border-slate-800">
                    <td colSpan={8} className="p-2 text-right border border-slate-200">
                      TOTAL FOR {previewRequisition.totalEmployees} EMPLOYEE(S):
                    </td>
                    <td className="p-2 text-right text-sky-800 font-mono text-xs border border-slate-200">
                      QAR {previewRequisition.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* 3-Tier Signature Blocks with Live Endorsements */}
              <div className="grid grid-cols-3 gap-4 pt-4">
                <div className="border border-slate-300 rounded p-3 bg-slate-50">
                  <div className="font-bold text-[10px] text-slate-900 pb-1 border-b border-slate-200 mb-2">
                    1. PREPARED BY (HR DEPARTMENT)
                  </div>
                  <div><strong>{previewRequisition.preparedBy}</strong></div>
                  <div className="text-[10px] text-slate-500">{previewRequisition.preparedByDesignation}</div>
                  <div className="mt-4 pt-1 border-t border-dashed border-slate-400 text-[9px] text-slate-600">
                    Requisition Date: {previewRequisition.date}
                  </div>
                </div>

                <div className="border border-slate-300 rounded p-3 bg-slate-50">
                  <div className="font-bold text-[10px] text-slate-900 pb-1 border-b border-slate-200 mb-2">
                    2. THROUGH (GENERAL MANAGER)
                  </div>
                  <div><strong>{previewRequisition.throughManager}</strong></div>
                  <div className="text-[10px] text-slate-500">{previewRequisition.throughDesignation}</div>
                  <div className="mt-4 pt-1 border-t border-dashed border-slate-400 text-[9px]">
                    {previewRequisition.status !== 'Draft' && previewRequisition.status !== 'Submitted to GM' ? (
                      <span className="text-emerald-700 font-bold">
                        ✓ Approved & Endorsed {previewRequisition.approvedByGM ? `(${previewRequisition.approvedByGM})` : ''}
                      </span>
                    ) : (
                      <span className="text-amber-700 font-semibold">Pending GM Endorsement</span>
                    )}
                  </div>
                </div>

                <div className="border border-slate-300 rounded p-3 bg-slate-50">
                  <div className="font-bold text-[10px] text-slate-900 pb-1 border-b border-slate-200 mb-2">
                    3. APPROVED & DISBURSED BY (ACCOUNTS)
                  </div>
                  <div><strong>Accounts & Finance Department</strong></div>
                  <div className="text-[10px] text-slate-500">
                    {previewRequisition.status === 'Disbursed by Accounts' || previewRequisition.status === 'Completed' ? (
                      <span className="text-emerald-700 font-bold">✓ Disbursed via Petty Cash</span>
                    ) : (
                      <span className="text-slate-500">Pending Cash Advance</span>
                    )}
                  </div>
                  <div className="mt-4 pt-1 border-t border-dashed border-slate-400 text-[9px] font-mono">
                    {previewRequisition.pettyCashVoucherNo ? (
                      <span className="text-emerald-800 font-bold">Voucher: {previewRequisition.pettyCashVoucherNo}</span>
                    ) : (
                      <span className="text-slate-500">Voucher: ___________________</span>
                    )}
                  </div>
                </div>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* DELETE REQUISITION MODAL */}
      {reqToDelete && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-4">
            <div className="flex items-center space-x-3 text-rose-400">
              <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/30 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5 text-rose-400" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Delete Requisition</h3>
                <p className="text-xs text-slate-400">Confirm permanent deletion from register</p>
              </div>
            </div>

            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 text-xs space-y-2 text-slate-300">
              <div className="flex justify-between">
                <span className="text-slate-500">Requisition Ref:</span>
                <span className="font-mono font-bold text-white">{reqToDelete.reqNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Period:</span>
                <span className="font-bold text-slate-200">{reqToDelete.periodLabel}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Employees:</span>
                <span className="font-mono font-bold text-white">{reqToDelete.totalEmployees} staff</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Amount:</span>
                <span className="font-mono font-bold text-amber-400">QAR {reqToDelete.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Current Status:</span>
                <span className="font-bold text-sky-400">{reqToDelete.status}</span>
              </div>
              {reqToDelete.pettyCashVoucherNo && (
                <div className="pt-2 border-t border-slate-800 text-[11px] text-amber-300/80 flex items-start space-x-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400 mt-0.5" />
                  <span>Notice: This requisition had voucher {reqToDelete.pettyCashVoucherNo} recorded in petty cash.</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setReqToDelete(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-lg shadow-rose-600/30"
              >
                <Trash2 className="w-4 h-4" />
                <span>Confirm Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DISBURSE PETTY CASH ADVANCE MODAL */}
      {reqToDisburse && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4">
            <div className="flex items-center space-x-3 text-emerald-400">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-500/30 flex items-center justify-center shrink-0">
                <DollarSign className="w-5 h-5 text-emerald-400" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Disburse Petty Cash Advance</h3>
                <p className="text-xs text-slate-400">Approve advance payment to HR for Visa & QID renewals</p>
              </div>
            </div>

            <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-4 text-xs space-y-2.5 text-slate-300">
              <div className="flex justify-between">
                <span className="text-slate-500">Requisition Ref:</span>
                <span className="font-mono font-bold text-white">{reqToDisburse.reqNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Target Period:</span>
                <span className="font-bold text-slate-200">{reqToDisburse.periodLabel}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Total Renewal Candidates:</span>
                <span className="font-mono font-bold text-white">{reqToDisburse.totalEmployees} employee(s)</span>
              </div>
              <div className="flex justify-between items-center pt-1 border-t border-slate-800/80">
                <span className="text-slate-400 font-bold">Disbursement Amount:</span>
                <span className="text-base font-mono font-black text-emerald-400">
                  QAR {reqToDisburse.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Head of Account (HOA):</span>
                <span className="font-semibold text-sky-400">Visa Renewal</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Approver / Disbursed By:</span>
                <span className="font-bold text-amber-300">{currentUser?.name || 'Authorized Signatory'} ({currentRole})</span>
              </div>

              {/* Petty Cash Target Statement Selector */}
              <div className="pt-2 border-t border-slate-800/80 space-y-1.5">
                <label className="block text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                  Post into HR Petty Cash Statement:
                </label>
                <select
                  value={disburseStatementId}
                  onChange={(e) => setDisburseStatementId(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 text-white rounded-lg px-3 py-2 text-xs font-semibold focus:outline-none focus:border-emerald-500"
                >
                  {visibleStatements.length === 0 ? (
                    <option value="">No authorized petty cash statements available</option>
                  ) : (
                    visibleStatements.map(stmt => (
                      <option key={stmt.id} value={stmt.id}>
                        [{stmt.department || 'HR'}] {stmt.periodLabel || stmt.id} (Status: {stmt.status})
                      </option>
                    ))
                  )}
                </select>
                <p className="text-[10px] text-slate-400">
                  Automatically creates an official voucher <code className="text-emerald-400 font-mono">PC-VISA-{reqToDisburse.year}...</code> and records a Payment entry under "Visa Renewal".
                </p>
              </div>
            </div>

            {/* Super Admin Notice if Super Admin is overriding GM approval */}
            {isSuperAdmin && reqToDisburse.status !== 'Approved by GM' && (
              <div className="p-2.5 bg-purple-500/10 border border-purple-500/30 rounded-xl text-purple-300 text-[11px] flex items-center space-x-2">
                <ShieldCheck className="w-4 h-4 shrink-0 text-purple-400" />
                <span>Super Admin Authority: Fast-track disbursement directly to petty cash.</span>
              </div>
            )}

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setReqToDisburse(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDisburse}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-lg shadow-emerald-600/30"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirm & Disburse Advance</span>
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
