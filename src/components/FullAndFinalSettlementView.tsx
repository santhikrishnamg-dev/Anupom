import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useHR } from '../context/HRContext';
import { Employee, FinalSettlementRecord, SeparationRequest } from '../types';
import { CompanyLogo } from './CompanyLogo';
import { getTodayISO, hasMarkedLastWorkingDay } from '../utils/eosbCalculator';
import { isEmployeeRecordActive, roundQAR } from '../utils/qatarDateMoney';
import { getCompanyShortName } from '../utils/companyBrandSync';
import {
  printEOSBFinalSettlementVoucher,
  downloadEOSBFinalSettlementPDF
} from '../utils/eosbFinalSettlementVoucherUtils';
import { PdfDownloadIcon, ExcelDownloadIcon } from './FileDownloadIcons';
import { DraftEOSBReportModal } from './DraftEOSBReportModal';
import {
  Award,
  Calculator,
  CheckCircle2,
  CreditCard,
  Eye,
  FileText,
  Landmark,
  Loader2,
  Printer,
  Search,
  ShieldCheck,
  Trash2,
  TrendingDown,
  TrendingUp,
  UserCheck,
  UserX,
  ArrowUpRight,
  Calendar,
  Building2,
  Clock,
  ClipboardCheck,
  AlertTriangle,
  Sparkles,
  X
} from 'lucide-react';

interface FullAndFinalSettlementViewProps {
  onOpenEosbEngine?: () => void;
  onOpenPayroll?: () => void;
  onOpenSeparation?: () => void;
}

const formatMoney = (val: number) =>
  `QAR ${Number(val || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

export const FullAndFinalSettlementView: React.FC<FullAndFinalSettlementViewProps> = ({
  onOpenEosbEngine,
  onOpenPayroll,
  onOpenSeparation
}) => {
  const {
    employees,
    updateEmployee,
    company,
    loans,
    finalSettlements,
    addFinalSettlement,
    deleteFinalSettlement,
    separationRequests = [],
    calculateEOSBLiability,
    calculateAccruedLeave,
    getTotalEOSBLiability,
    currentUser
  } = useHR();

  const [activeTab, setActiveTab] = useState<'queue' | 'vouchers'>('queue');
  const [search, setSearch] = useState('');
  const [queueFilter, setQueueFilter] = useState<'PRIORITY' | 'ALL' | 'ELIGIBLE' | 'UNSETTLED' | 'SETTLED'>('PRIORITY');

  // Interactive Modal States
  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(null);
  const [linkedSeparation, setLinkedSeparation] = useState<SeparationRequest | null>(null);
  const [showSettlementModal, setShowSettlementModal] = useState(false);
  const [viewingSettlement, setViewingSettlement] = useState<FinalSettlementRecord | null>(null);
  const [settlementToDelete, setSettlementToDelete] = useState<FinalSettlementRecord | null>(null);
  const [showDraftModal, setShowDraftModal] = useState(false);
  const [selectedEmpIds, setSelectedEmpIds] = useState<Set<string>>(new Set());

  // Settlement Form State
  const [settlementDate, setSettlementDate] = useState(getTodayISO());
  const [lastWorkingDay, setLastWorkingDay] = useState(getTodayISO());
  const [reasonForLeaving, setReasonForLeaving] = useState<'Resignation' | 'Termination' | 'Contract Expiry' | 'Other'>('Resignation');
  const [proratedDays, setProratedDays] = useState<number>(0);
  const [otherAdditions, setOtherAdditions] = useState<number>(0);
  const [otherAdditionsNotes, setOtherAdditionsNotes] = useState('');
  const [otherDeductions, setOtherDeductions] = useState<number>(0);
  const [otherDeductionsNotes, setOtherDeductionsNotes] = useState('');
  const [settlementNotes, setSettlementNotes] = useState('');
  const [markInactiveOnIssue, setMarkInactiveOnIssue] = useState<boolean>(false);

  // Action feedback & Print/PDF spinners
  const [isPrintingVoucher, setIsPrintingVoucher] = useState(false);
  const [isDownloadingPDF, setIsDownloadingPDF] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4500);
  };

  // Map latest active separation request by employeeId
  const separationByEmpId = useMemo(() => {
    const map = new Map<string, SeparationRequest>();
    (separationRequests || []).forEach(req => {
      if (!req.employeeId) return;
      if (req.status === 'Rejected') return;
      const existing = map.get(req.employeeId);
      if (!existing) {
        map.set(req.employeeId, req);
      } else if (existing.status === 'Completed/Closed' && req.status !== 'Completed/Closed') {
        map.set(req.employeeId, req);
      }
    });
    return map;
  }, [separationRequests]);

  // Fast map of issued final settlements by employeeId or settlementId
  const settlementByEmpId = useMemo(() => {
    const map = new Map<string, FinalSettlementRecord>();
    (finalSettlements || []).forEach(fs => {
      if (fs.employeeId && !map.has(fs.employeeId)) {
        map.set(fs.employeeId, fs);
      }
    });
    return map;
  }, [finalSettlements]);

  // Lock background scroll + Escape closes open modals
  useEffect(() => {
    if (!showSettlementModal && !viewingSettlement && !settlementToDelete) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowSettlementModal(false);
        setViewingSettlement(null);
        setSettlementToDelete(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showSettlementModal, viewingSettlement, settlementToDelete]);

  // Live Engine KPI Totals
  const engineMetrics = useMemo(() => {
    const totalEOSB = getTotalEOSBLiability();
    let totalLeaveLiability = 0;
    let eligibleCount = 0;
    let priorityPendingCount = 0;

    employees.forEach(emp => {
      const calc = calculateEOSBLiability(emp);
      if (calc.isEligible) {
        eligibleCount += 1;
        totalLeaveLiability += calc.leaveSalaryAccruedQAR;
      }
      const sep = separationByEmpId.get(emp.id);
      const isSettled = Boolean(emp.eosbSettled || settlementByEmpId.has(emp.id));
      const isInactive = !isEmployeeRecordActive(emp);
      if (!isSettled && (sep || hasMarkedLastWorkingDay(emp) || isInactive)) {
        priorityPendingCount += 1;
      }
    });

    const totalLoansOutstanding = loans
      .filter(l => l.status === 'Active')
      .reduce((sum, l) => sum + (l.remainingBalance || 0), 0);

    const totalDisbursed = (finalSettlements || []).reduce(
      (sum, fs) => sum + (fs.netSettlementPayout || 0),
      0
    );

    return {
      totalEOSB,
      totalLeaveLiability,
      totalLoansOutstanding,
      eligibleCount,
      priorityPendingCount,
      settledCount: finalSettlements.length,
      totalDisbursed
    };
  }, [employees, loans, finalSettlements, separationByEmpId, settlementByEmpId, calculateEOSBLiability, getTotalEOSBLiability]);

  // Enrich workforce list with Separation + EOSB Engine + Loan Recovery state
  const workforceRows = useMemo(() => {
    const rows = employees.map(emp => {
      const sep = separationByEmpId.get(emp.id);
      const existingSettlement =
        finalSettlements.find(f => f.id === emp.finalSettlementId) ||
        settlementByEmpId.get(emp.id);
      const isSettled = Boolean(emp.eosbSettled || existingSettlement);
      const hasLwd = hasMarkedLastWorkingDay(emp);
      const isInactive = !isEmployeeRecordActive(emp);
      const sepLwd = sep?.actualLastWorkingDay || sep?.proposedLastWorkingDay;
      const calcDate = sepLwd || (hasLwd ? emp.lastWorkingDay : undefined);
      const eosbCalc = calculateEOSBLiability(emp, calcDate);
      const leaveCalc = calculateAccruedLeave(emp, calcDate);
      const leaveEncashment = eosbCalc.isEligible ? eosbCalc.leaveSalaryAccruedQAR : 0;
      const activeEmpLoans = loans.filter(l => l.employeeId === emp.id && l.status === 'Active');
      const pendingLoans = activeEmpLoans.reduce((sum, l) => sum + (l.remainingBalance || 0), 0);
      const proratedPreview = sep?.settlement?.pendingSalaryAmount || 0;
      const ticketPreview = sep?.settlement?.airTicketRepatriation || 0;
      const estNet = Math.max(
        0,
        Math.round((eosbCalc.totalGratuityQAR + leaveEncashment + proratedPreview + ticketPreview - pendingLoans) * 100) / 100
      );

      const isPriority = Boolean(sep || hasLwd || isInactive);
      const dcfRowsList = sep?.dcf?.rows ? Object.values(sep.dcf.rows) : [];
      const dcfClearedCount = dcfRowsList.filter(d => d.status === 'Cleared' || d.status === 'Not Applicable').length;
      const dcfTotalCount = dcfRowsList.length;

      return {
        emp,
        sep,
        existingSettlement,
        isSettled,
        hasLwd,
        isInactive,
        isPriority,
        eosbCalc,
        leaveCalc,
        leaveEncashment,
        activeEmpLoans,
        pendingLoans,
        estNet,
        dcfClearedCount,
        dcfTotalCount
      };
    });

    // Sort priority (unsettled separation/LWD first), then settled, then by empNo
    rows.sort((a, b) => {
      const score = (r: typeof a) => {
        if (r.isPriority && !r.isSettled) return 0;
        if (!r.isSettled && r.eosbCalc.isEligible) return 1;
        if (!r.isSettled) return 2;
        return 3;
      };
      const diff = score(a) - score(b);
      if (diff !== 0) return diff;
      return a.emp.empNo.localeCompare(b.emp.empNo, undefined, { numeric: true });
    });

    return rows;
  }, [employees, separationByEmpId, settlementByEmpId, finalSettlements, loans, calculateEOSBLiability, calculateAccruedLeave]);

  const filteredQueueRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workforceRows.filter(row => {
      const matchesSearch =
        !q ||
        row.emp.name.toLowerCase().includes(q) ||
        row.emp.empNo.toLowerCase().includes(q) ||
        (row.emp.qid || '').toLowerCase().includes(q) ||
        (row.emp.department || '').toLowerCase().includes(q) ||
        (row.emp.sponsor || '').toLowerCase().includes(q);
      if (!matchesSearch) return false;

      if (queueFilter === 'PRIORITY') {
        const hasAnyPriority = workforceRows.some(r => r.isPriority);
        return hasAnyPriority ? row.isPriority : true;
      }
      if (queueFilter === 'ELIGIBLE') return row.eosbCalc.isEligible;
      if (queueFilter === 'UNSETTLED') return !row.isSettled;
      if (queueFilter === 'SETTLED') return row.isSettled;
      return true;
    });
  }, [workforceRows, search, queueFilter]);

  const filteredHistory = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (finalSettlements || []).filter(fs => {
      if (!q) return true;
      return (
        fs.employeeName.toLowerCase().includes(q) ||
        fs.empNo.toLowerCase().includes(q) ||
        (fs.qid || '').toLowerCase().includes(q) ||
        (fs.department || '').toLowerCase().includes(q)
      );
    });
  }, [finalSettlements, search]);

  const toggleEmpSelection = (empId: string) => {
    setSelectedEmpIds(prev => {
      const next = new Set(prev);
      if (next.has(empId)) next.delete(empId);
      else next.add(empId);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    if (selectedEmpIds.size === filteredQueueRows.length && filteredQueueRows.length > 0) {
      setSelectedEmpIds(new Set());
    } else {
      setSelectedEmpIds(new Set(filteredQueueRows.map(r => r.emp.id)));
    }
  };

  const mapReason = (sepType?: string): 'Resignation' | 'Termination' | 'Contract Expiry' | 'Other' => {
    if (!sepType) return 'Resignation';
    const lower = sepType.toLowerCase();
    if (lower.includes('terminat')) return 'Termination';
    if (lower.includes('contract') || lower.includes('expiry')) return 'Contract Expiry';
    if (lower.includes('resign')) return 'Resignation';
    return 'Other';
  };

  const handleOpenSettlementModal = (emp: Employee) => {
    const today = getTodayISO();
    const sep = separationByEmpId.get(emp.id) || null;
    const sepLwd = sep?.actualLastWorkingDay || sep?.proposedLastWorkingDay;
    const initialLwd =
      sepLwd ||
      (hasMarkedLastWorkingDay(emp) ? String(emp.lastWorkingDay).trim().slice(0, 10) : today);

    // Pre-populate worked days in final month if Separation DCF recorded them or derive from LWD day
    const lwdDay = parseInt((initialLwd || '').split('-')[2] || '0', 10);
    const defaultProratedDays = sep?.settlement?.pendingSalaryDays ?? (lwdDay > 0 && lwdDay <= 31 ? lwdDay : 0);

    const sepTicketAndOther =
      (sep?.settlement?.airTicketRepatriation || 0) +
      (sep?.settlement?.noticePeriodPay || 0) +
      (sep?.settlement?.otherAdditions || 0);
    const sepOtherDeductions =
      (sep?.settlement?.deductionsAssetDamage || 0) +
      (sep?.settlement?.deductionsOther || 0);

    setSelectedEmp(emp);
    setLinkedSeparation(sep);
    setSettlementDate(today);
    setLastWorkingDay(initialLwd);
    setReasonForLeaving(mapReason(sep?.requestType));
    setProratedDays(defaultProratedDays);
    setOtherAdditions(sepTicketAndOther);
    setOtherAdditionsNotes(
      sep?.settlement?.airTicketRepatriation
        ? `Air Ticket / Repatriation (${sep.refNo})`
        : sep?.settlement?.otherAdditionsReason || ''
    );
    setOtherDeductions(sepOtherDeductions);
    setOtherDeductionsNotes(sep?.settlement?.deductionsOtherReason || '');
    setSettlementNotes(
      sep
        ? `Full & Final Settlement linked with Separation Ref ${sep.refNo} and EOSB Gratuity Engine.`
        : 'Full & Final Settlement calculated via EOSB Gratuity Engine under Qatar Labour Law No. 14.'
    );
    setMarkInactiveOnIssue(Boolean(sep));
    setModalError(null);
    setShowSettlementModal(true);
  };

  const handleMarkEmployeeInactive = (employeeId: string, lwd?: string) => {
    updateEmployee(employeeId, {
      status: 'Inactive',
      lastWorkingDay: lwd || getTodayISO()
    });
    showToast('Employee marked as Inactive in Employee Directory & Payroll.');
  };

  const handleCreateSettlement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmp) return;

    const effectiveLastDay = lastWorkingDay || settlementDate || getTodayISO();
    if (selectedEmp.doj && effectiveLastDay < selectedEmp.doj) {
      setModalError(`Last Working Day (${effectiveLastDay}) cannot be earlier than Date of Joining (${selectedEmp.doj}).`);
      return;
    }
    setModalError(null);

    const empForModalCalc: Employee = {
      ...selectedEmp,
      lastWorkingDay: effectiveLastDay,
      eosbSettled: false
    };
    const eosbCalc = calculateEOSBLiability(empForModalCalc, effectiveLastDay);
    const leaveCalc = calculateAccruedLeave(empForModalCalc, effectiveLastDay);

    const activeEmpLoans = loans.filter(l => l.employeeId === selectedEmp.id && l.status === 'Active');
    const pendingLoansTotal = roundQAR(activeEmpLoans.reduce((sum, l) => sum + Math.max(0, l.remainingBalance || 0), 0));
    const recoveredLoansList = activeEmpLoans.map(l => ({
      loanId: l.id,
      type: l.type,
      remainingBefore: l.remainingBalance,
      recoveredAmount: l.remainingBalance
    }));

    const gratuityDays = eosbCalc.gratuityDays;
    const gratuityAmount = eosbCalc.totalGratuityQAR;
    const unutilizedLeaveDays = leaveCalc.leaveBalance;
    const leaveEncashmentRate =
      eosbCalc.dailyBasicSalary || roundQAR((selectedEmp.basicSalary || 0) / 30);
    const leaveEncashmentAmount = eosbCalc.isEligible ? eosbCalc.leaveSalaryAccruedQAR : 0;

    const safeProratedDays = Math.min(31, Math.max(0, Number(proratedDays) || 0));
    const safeAdditions = roundQAR(Math.max(0, Number(otherAdditions) || 0));
    const safeDeductions = roundQAR(Math.max(0, Number(otherDeductions) || 0));
    const proratedSalaryAmount = roundQAR(((selectedEmp.grossSalary || 0) * safeProratedDays) / 30);

    const totalEntitlements =
      gratuityAmount + leaveEncashmentAmount + proratedSalaryAmount + safeAdditions;
    const totalDeductions = pendingLoansTotal + safeDeductions;
    const netSettlementPayout = Math.max(0, roundQAR(totalEntitlements - totalDeductions));

    const newRecord = addFinalSettlement(
      {
        employeeId: selectedEmp.id,
        employeeName: selectedEmp.name,
        empNo: selectedEmp.empNo,
        qid: selectedEmp.qid,
        department: selectedEmp.department,
        designation: selectedEmp.designation,
        doj: selectedEmp.doj,
        settlementDate,
        lastWorkingDay: effectiveLastDay,
        reasonForLeaving,
        serviceYearsFormatted: eosbCalc.serviceYearsFormatted,
        basicSalary: selectedEmp.basicSalary,
        dailyBasicSalary: eosbCalc.dailyBasicSalary,
        gratuityDays: Math.round(gratuityDays * 10) / 10,
        gratuityAmount,
        unutilizedLeaveDays,
        leaveEncashmentRate,
        leaveEncashmentAmount,
        pendingLoansDeduction: pendingLoansTotal,
        recoveredLoansList,
        proratedDays: safeProratedDays,
        proratedSalaryAmount,
        otherAdditions: safeAdditions,
        otherAdditionsNotes,
        otherDeductions: safeDeductions,
        otherDeductionsNotes,
        netSettlementPayout,
        status: 'Approved',
        approvedBy: currentUser?.name || 'HR & Finance Department',
        notes: settlementNotes
      },
      markInactiveOnIssue
    );

    setShowSettlementModal(false);
    setSelectedEmp(null);
    setLinkedSeparation(null);
    setViewingSettlement(newRecord);
    showToast(
      markInactiveOnIssue
        ? 'Full & Final Settlement issued and employee marked Inactive.'
        : 'Full & Final Settlement approved & synced with EOSB Gratuity Engine.'
    );
  };

  return (
    <div className="space-y-6">
      {toastMsg && (
        <div className="bg-emerald-950/85 border border-emerald-500/40 text-emerald-200 px-4 py-3 rounded-xl text-xs font-semibold flex items-center justify-between shadow-lg">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toastMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-emerald-300 hover:text-white p-1"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Header Banner + Direct Engine Cross-Links */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold uppercase tracking-wider">
            <Landmark className="w-4 h-4 shrink-0" />
            <span>Payroll &amp; Benefits • Linked with EOSB Gratuity Engine</span>
          </div>
          <h1 className="text-xl font-bold text-white tracking-tight">
            Full &amp; Final Settlement
          </h1>
          <p className="text-xs text-slate-400 max-w-2xl">
            End-of-service settlement desk synchronized with the Article 54 EOSB Gratuity Engine, Article 79 Leave Encashment, active loan recovery, final month pro-rated pay, and Separation DCF clearances.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenEosbEngine && (
            <button
              type="button"
              onClick={onOpenEosbEngine}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title="Open EOSB Gratuity Engine"
            >
              <Award className="w-3.5 h-3.5 shrink-0" />
              <span>EOSB Gratuity Engine</span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}
          {onOpenPayroll && (
            <button
              type="button"
              onClick={onOpenPayroll}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Calculator className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
              <span>Payroll &amp; WPS</span>
            </button>
          )}
          {onOpenSeparation && (
            <button
              type="button"
              onClick={onOpenSeparation}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Separation &amp; DCF</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowDraftModal(true)}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white border border-emerald-400/30 transition flex items-center gap-2 whitespace-nowrap shrink-0 shadow"
            title="Export customizable EOSB & Final Settlement draft projection to Excel"
          >
            <ExcelDownloadIcon size={16} />
            <span>Draft Projection Excel</span>
          </button>
        </div>
      </div>

      {/* KPI Financial Strip (1-level hierarchy, tabular-nums alignment) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
            <span>EOSB Engine Gratuity Pool</span>
            <Award className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-amber-300 font-mono tabular-nums mt-1.5">
            {formatMoney(engineMetrics.totalEOSB)}
          </p>
          <span className="text-[11px] text-slate-400 mt-1 block">
            {engineMetrics.eligibleCount} eligible staff (Art. 54 synced)
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
            <span>Leave Encashment Liability</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-400 font-mono tabular-nums mt-1.5">
            {formatMoney(engineMetrics.totalLeaveLiability)}
          </p>
          <span className="text-[11px] text-slate-400 mt-1 block">
            Article 79 accrued leave balances
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
            <span>Active Loan &amp; Advance Recovery</span>
            <TrendingDown className="w-4 h-4 text-rose-400" />
          </div>
          <p className="text-2xl font-bold text-rose-400 font-mono tabular-nums mt-1.5">
            {formatMoney(engineMetrics.totalLoansOutstanding)}
          </p>
          <span className="text-[11px] text-slate-400 mt-1 block">
            Deductible on settlement issuance
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-xs text-slate-400 font-medium">
            <span>Settled Clearance Vouchers</span>
            <FileText className="w-4 h-4 text-cyan-400" />
          </div>
          <p className="text-2xl font-bold text-cyan-300 font-mono tabular-nums mt-1.5">
            {formatMoney(engineMetrics.totalDisbursed)}
          </p>
          <span className="text-[11px] text-slate-400 mt-1 block">
            {engineMetrics.settledCount} issued • {engineMetrics.priorityPendingCount} pending LWD/DCF
          </span>
        </div>
      </div>

      {/* Primary View Switcher */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-1.5 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('queue')}
          className={`px-4 py-2 rounded-xl text-xs transition flex items-center gap-2 whitespace-nowrap shrink-0 ${
            activeTab === 'queue'
              ? 'bg-cyan-500/20 border border-cyan-400/40 text-white font-bold'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <Calculator className={`w-4 h-4 ${activeTab === 'queue' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Settlement Queue &amp; EOSB Link ({filteredQueueRows.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('vouchers')}
          className={`px-4 py-2 rounded-xl text-xs transition flex items-center gap-2 whitespace-nowrap shrink-0 ${
            activeTab === 'vouchers'
              ? 'bg-cyan-500/20 border border-cyan-400/40 text-white font-bold'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <FileText className={`w-4 h-4 ${activeTab === 'vouchers' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Issued Vouchers &amp; History ({finalSettlements.length})</span>
        </button>
      </div>

      {/* Search & Queue Filter Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            placeholder="Search employee by Name, Emp No, QID, Sponsor, Department..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>

        {activeTab === 'queue' && (
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'PRIORITY', label: 'Separation / LWD Queue' },
                { id: 'ALL', label: `All Workforce (${workforceRows.length})` },
                { id: 'ELIGIBLE', label: 'EOSB Eligible (1+ Yr)' },
                { id: 'UNSETTLED', label: 'Unsettled' },
                { id: 'SETTLED', label: `Settled (${engineMetrics.settledCount})` }
              ] as const
            ).map(f => (
              <button
                key={f.id}
                type="button"
                onClick={() => setQueueFilter(f.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition whitespace-nowrap shrink-0 ${
                  queueFilter === f.id
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold'
                    : 'bg-slate-800/80 text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Tab 1: Workforce & Separation Linked Settlement Queue */}
      {activeTab === 'queue' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
          <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Real-Time EOSB Gratuity Engine Settlement Ledger</span>
            </div>
            {selectedEmpIds.size > 0 && (
              <button
                type="button"
                onClick={() => setShowDraftModal(true)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-semibold transition whitespace-nowrap shrink-0"
              >
                Export {selectedEmpIds.size} Selected to Draft Excel
              </button>
            )}
          </div>

          {filteredQueueRows.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-300">No employees match the active settlement filter.</p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setQueueFilter('ALL');
                }}
                className="text-xs text-cyan-400 hover:underline font-medium"
              >
                Reset filters to view all employees
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-3 w-9 text-center">
                      <input
                        type="checkbox"
                        checked={filteredQueueRows.length > 0 && selectedEmpIds.size === filteredQueueRows.length}
                        onChange={toggleSelectAllVisible}
                        aria-label="Select all visible employees"
                        className="rounded border-slate-700 bg-slate-800 text-amber-500 cursor-pointer"
                      />
                    </th>
                    <th className="py-3 px-4">Employee &amp; Separation Link</th>
                    <th className="py-3 px-4">Tenure / Eligibility</th>
                    <th className="py-3 px-4 text-right">Art. 54 Gratuity</th>
                    <th className="py-3 px-4 text-right">Art. 79 Leave</th>
                    <th className="py-3 px-4 text-right">Loans Recovery</th>
                    <th className="py-3 px-4 text-right">Est. Net Payout</th>
                    <th className="py-3 px-4 text-center">Settlement Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredQueueRows.map(row => {
                    const {
                      emp,
                      sep,
                      existingSettlement,
                      isSettled,
                      eosbCalc,
                      leaveCalc,
                      leaveEncashment,
                      activeEmpLoans,
                      pendingLoans,
                      estNet,
                      dcfClearedCount,
                      dcfTotalCount
                    } = row;

                    return (
                      <tr key={emp.id} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-3 text-center">
                          <input
                            type="checkbox"
                            checked={selectedEmpIds.has(emp.id)}
                            onChange={() => toggleEmpSelection(emp.id)}
                            aria-label={`Select ${emp.name}`}
                            className="rounded border-slate-700 bg-slate-800 text-amber-500 cursor-pointer"
                          />
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-100">{emp.name}</div>
                          <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                            <span className="text-amber-400">{emp.empNo}</span> • {emp.department} • DOJ: {emp.doj}
                          </div>
                          {sep && (
                            <div className="text-[10px] text-cyan-300 mt-0.5 flex items-center gap-1.5">
                              <ClipboardCheck className="w-3 h-3 shrink-0" />
                              <span>
                                DCF {sep.refNo} ({sep.requestType}) • Cleared {dcfClearedCount}/{dcfTotalCount || 5} • LWD {sep.actualLastWorkingDay || sep.proposedLastWorkingDay}
                              </span>
                            </div>
                          )}
                          {!sep && eosbCalc.lastWorkingDayApplied && (
                            <div className="text-[10px] text-amber-400 mt-0.5 font-mono">
                              Marked LWD: {eosbCalc.lastWorkingDayApplied}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-mono font-semibold text-slate-200 tabular-nums">
                            {eosbCalc.serviceYearsFormatted}
                          </div>
                          <div className="text-[10px] mt-0.5 flex items-center gap-1">
                            {eosbCalc.isEligible ? (
                              <span className="text-emerald-400 font-medium flex items-center gap-1">
                                <ShieldCheck className="w-3 h-3" />
                                Eligible ({eosbCalc.gratuityDays.toFixed(1)}d)
                              </span>
                            ) : !eosbCalc.isAnupomSponsored ? (
                              <span className="text-rose-400 font-medium flex items-center gap-1">
                                <Building2 className="w-3 h-3" />
                                Non-{getCompanyShortName(company?.name)} Sponsor
                              </span>
                            ) : (
                              <span className="text-amber-400 font-medium flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                Under 1 Year Service
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-amber-300">
                          {eosbCalc.isEligible ? formatMoney(eosbCalc.totalGratuityQAR) : 'QAR 0.00'}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          <div className="font-semibold text-emerald-400">{formatMoney(leaveEncashment)}</div>
                          <div className="text-[10px] text-slate-400">{leaveCalc.leaveBalance.toFixed(1)} days</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums">
                          {pendingLoans > 0 ? (
                            <div>
                              <span className="font-semibold text-rose-400">- {formatMoney(pendingLoans)}</span>
                              <div className="text-[10px] text-rose-400/80">{activeEmpLoans.length} active loan(s)</div>
                            </div>
                          ) : (
                            <span className="text-slate-500">QAR 0.00</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-100">
                          {existingSettlement
                            ? formatMoney(existingSettlement.netSettlementPayout)
                            : formatMoney(estNet)}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {isSettled ? (
                            <button
                              type="button"
                              onClick={() => {
                                if (existingSettlement) setViewingSettlement(existingSettlement);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 text-[11px] font-semibold transition inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>View Voucher (Settled)</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenSettlementModal(emp)}
                              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold transition inline-flex items-center gap-1.5 shadow whitespace-nowrap shrink-0"
                            >
                              <Calculator className="w-3.5 h-3.5" />
                              <span>Raise F&amp;F Settlement</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Issued Final Settlement Vouchers & Directory Status */}
      {activeTab === 'vouchers' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
          <div className="p-4 border-b border-slate-800 flex items-center justify-between">
            <h2 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
              <FileText className="w-4 h-4 text-amber-400" />
              <span>Issued Full &amp; Final Settlement Vouchers ({filteredHistory.length})</span>
            </h2>
          </div>

          {filteredHistory.length === 0 ? (
            <div className="p-10 text-center text-slate-400 text-xs">
              No final settlement vouchers issued yet. Open the Settlement Queue tab to compute and approve a Full &amp; Final Settlement linked to the EOSB Gratuity Engine.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Voucher / LWD</th>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">Reason &amp; Tenure</th>
                    <th className="py-3 px-4 text-right">Gratuity</th>
                    <th className="py-3 px-4 text-right">Leave &amp; Pro-rata</th>
                    <th className="py-3 px-4 text-right">Loan Recovery</th>
                    <th className="py-3 px-4 text-right">Net Payout</th>
                    <th className="py-3 px-4 text-center">Directory Status</th>
                    <th className="py-3 px-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredHistory.map(fs => {
                    const emp = employees.find(e => e.id === fs.employeeId);
                    const isInactive = emp ? !isEmployeeRecordActive(emp) : false;

                    return (
                      <tr key={fs.id} className="hover:bg-slate-800/40 transition">
                        <td className="py-3 px-4 font-mono">
                          <div className="text-slate-200 font-semibold">{fs.settlementDate}</div>
                          {fs.lastWorkingDay && (
                            <div className="text-[10px] text-amber-400">LWD: {fs.lastWorkingDay}</div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-100">{fs.employeeName}</div>
                          <div className="text-[10px] font-mono text-amber-400">
                            {fs.empNo} • QID: {fs.qid}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-200">{fs.reasonForLeaving}</div>
                          <div className="text-[10px] font-mono text-slate-400">{fs.serviceYearsFormatted}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-300">
                          {formatMoney(fs.gratuityAmount)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-400">
                          {formatMoney((fs.leaveEncashmentAmount || 0) + (fs.proratedSalaryAmount || 0) + (fs.otherAdditions || 0))}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-400">
                          {formatMoney((fs.pendingLoansDeduction || 0) + (fs.otherDeductions || 0))}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-300">
                          {formatMoney(fs.netSettlementPayout)}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {!emp ? (
                            <span className="text-[11px] text-slate-500 font-medium">Archived</span>
                          ) : isInactive ? (
                            <span className="text-[11px] text-slate-400 font-medium">Inactive</span>
                          ) : (
                            <div className="flex flex-col items-center gap-1">
                              <span className="text-[11px] text-emerald-400 font-semibold">Active</span>
                              <button
                                type="button"
                                onClick={() => handleMarkEmployeeInactive(emp.id, fs.lastWorkingDay || fs.settlementDate)}
                                className="text-[10px] text-rose-400 hover:text-rose-300 underline font-medium"
                              >
                                Mark Inactive
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setViewingSettlement(fs)}
                              className="bg-slate-800 hover:bg-slate-700 text-amber-300 p-1.5 rounded-lg transition"
                              title="View Clearance Voucher"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await printEOSBFinalSettlementVoucher(fs, company);
                                } catch (err) {
                                  console.error('Print voucher error:', err);
                                }
                              }}
                              className="bg-slate-800 hover:bg-slate-700 text-amber-400 p-1.5 rounded-lg transition"
                              title="Print A4 Clearance Voucher"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await downloadEOSBFinalSettlementPDF(fs, company);
                                } catch (err) {
                                  console.error('PDF voucher error:', err);
                                }
                              }}
                              className="bg-slate-800 hover:bg-slate-700 text-rose-300 p-1.5 rounded-lg transition"
                              title="Download PDF Clearance Voucher"
                            >
                              <PdfDownloadIcon size={15} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setSettlementToDelete(fs)}
                              className="bg-slate-800 hover:bg-rose-950 text-rose-400 p-1.5 rounded-lg transition"
                              title="Delete Settlement Record"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Raise Full & Final Settlement Modal (Portal) */}
      {showSettlementModal && selectedEmp && (() => {
        const effectiveLastDay = lastWorkingDay || settlementDate || getTodayISO();
        const empForCalc: Employee = {
          ...selectedEmp,
          lastWorkingDay: effectiveLastDay,
          eosbSettled: false
        };
        const eosbCalc = calculateEOSBLiability(empForCalc, effectiveLastDay);
        const leaveCalc = calculateAccruedLeave(empForCalc, effectiveLastDay);

        const activeEmpLoans = loans.filter(l => l.employeeId === selectedEmp.id && l.status === 'Active');
        const pendingLoansTotal = activeEmpLoans.reduce((sum, l) => sum + (l.remainingBalance || 0), 0);

        const dailyBasicRate =
          eosbCalc.dailyBasicSalary || Math.round(((selectedEmp.basicSalary || 0) / 30) * 100) / 100;
        const leaveEncashmentAmount = eosbCalc.isEligible ? eosbCalc.leaveSalaryAccruedQAR : 0;

        const safeProratedDays = Math.min(31, Math.max(0, Number(proratedDays) || 0));
        const safeAdditions = Math.max(0, Number(otherAdditions) || 0);
        const safeDeductions = Math.max(0, Number(otherDeductions) || 0);
        const proratedSalaryAmount = roundQAR(((selectedEmp.grossSalary || 0) * safeProratedDays) / 30);

        const totalAdditions =
          eosbCalc.totalGratuityQAR + leaveEncashmentAmount + proratedSalaryAmount + safeAdditions;
        const totalDeductions = pendingLoansTotal + safeDeductions;
        const netSettlementAmount = Math.max(0, roundQAR(totalAdditions - totalDeductions));

        return createPortal(
          <div
            className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={e => {
              if (e.target === e.currentTarget) setShowSettlementModal(false);
            }}
          >
            <form
              onSubmit={handleCreateSettlement}
              className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-5"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2.5 text-amber-400">
                  <Calculator className="w-5 h-5 shrink-0" />
                  <div>
                    <h3 className="font-bold text-slate-100 text-sm uppercase tracking-wider">
                      Calculate &amp; Issue Full &amp; Final Settlement
                    </h3>
                    <p className="text-[11px] text-slate-400">
                      Synced with EOSB Gratuity Engine (Art. 54) &amp; Statutory Leave Balance (Art. 79)
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSettlementModal(false)}
                  className="text-slate-400 hover:text-white p-1"
                  aria-label="Close modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {modalError && (
                <div className="p-3 bg-rose-950/50 border border-rose-500/40 rounded-xl text-xs text-rose-200">
                  {modalError}
                </div>
              )}

              {linkedSeparation && (
                <div className="bg-cyan-950/30 border border-cyan-500/40 rounded-xl p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-cyan-200">
                    <ClipboardCheck className="w-4 h-4 text-cyan-400 shrink-0" />
                    <span>
                      Linked to Separation Ref <strong>{linkedSeparation.refNo}</strong> ({linkedSeparation.requestType} • Status: {linkedSeparation.status})
                    </span>
                  </div>
                  {linkedSeparation.dcf?.rows && (() => {
                    const rows = Object.values(linkedSeparation.dcf.rows);
                    const cleared = rows.filter(r => r.status === 'Cleared' || r.status === 'Not Applicable').length;
                    return (
                      <span className="text-[11px] font-mono text-cyan-300">
                        DCF Cleared: {cleared}/{rows.length}
                      </span>
                    );
                  })()}
                </div>
              )}

              {/* Employee Context Card */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-slate-400 text-[10px] block">Employee</span>
                  <span className="font-bold text-slate-100">{selectedEmp.name}</span>
                  <span className="text-[10px] text-amber-400 font-mono block">{selectedEmp.empNo}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Department</span>
                  <span className="text-slate-200 font-semibold">{selectedEmp.department}</span>
                  <span className="text-[10px] text-slate-400 block">{selectedEmp.designation}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Date of Joining</span>
                  <span className="font-mono text-cyan-300 font-bold">{selectedEmp.doj}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Continuous Service</span>
                  <span className="font-mono font-bold text-amber-300">{eosbCalc.serviceYearsFormatted}</span>
                </div>
              </div>

              {/* Settlement Dates & Reason */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="bg-amber-950/20 border border-amber-500/40 rounded-xl p-2.5">
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-amber-300 font-bold text-[11px] flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-amber-400" />
                      <span>Last Working Day</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setLastWorkingDay(getTodayISO())}
                      className="text-[10px] text-amber-400 underline hover:text-amber-300"
                    >
                      Today
                    </button>
                  </div>
                  <input
                    type="date"
                    value={lastWorkingDay}
                    onChange={e => setLastWorkingDay(e.target.value)}
                    className="w-full bg-slate-900 border border-amber-500/50 rounded-lg px-2.5 py-1.5 text-slate-100 font-mono text-xs font-semibold focus:outline-none"
                    required
                  />
                  <span className="text-[10px] text-slate-400 block mt-1">
                    EOSB computed {selectedEmp.doj} → {lastWorkingDay}
                  </span>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Settlement Voucher Date</label>
                  <input
                    type="date"
                    value={settlementDate}
                    onChange={e => setSettlementDate(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Reason for Leaving</label>
                  <select
                    value={reasonForLeaving}
                    onChange={e => setReasonForLeaving(e.target.value as any)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  >
                    <option value="Resignation">Resignation (Article 51/52)</option>
                    <option value="Termination">Termination without Cause (Article 49)</option>
                    <option value="Contract Expiry">Contract Completion Expiry</option>
                    <option value="Other">Other / Mutual Agreement</option>
                  </select>
                </div>
              </div>

              {/* Engine Line Items */}
              <div className="space-y-3">
                <div className="bg-slate-950/60 border border-amber-500/30 rounded-xl p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <Award className="w-4 h-4 text-amber-400" />
                      <span className="font-bold text-slate-100">1. EOSB Engine — Statutory Gratuity (Article 54)</span>
                    </div>
                    <span className="font-mono tabular-nums font-bold text-amber-300 text-sm">
                      + {formatMoney(eosbCalc.totalGratuityQAR)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Basic Salary QAR {(selectedEmp.basicSalary || 0).toLocaleString()} ÷ 30 = QAR {dailyBasicRate.toFixed(2)}/day • {eosbCalc.gratuityDays.toFixed(1)} statutory days ({eosbCalc.serviceYearsFormatted}).
                  </p>
                </div>

                <div className="bg-slate-950/60 border border-emerald-500/30 rounded-xl p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-emerald-400" />
                      <span className="font-bold text-slate-100">2. Unutilized Leave Encashment (Article 79)</span>
                    </div>
                    <span className="font-mono tabular-nums font-bold text-emerald-400 text-sm">
                      + {formatMoney(leaveEncashmentAmount)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Unutilized Balance: <strong className="text-amber-300">{leaveCalc.leaveBalance.toFixed(1)} days</strong> × Daily Basic Rate QAR {dailyBasicRate.toFixed(2)}.
                  </p>
                </div>

                <div className="bg-slate-950/60 border border-rose-500/30 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-rose-400" />
                      <span className="font-bold text-slate-100">3. Pending Loans &amp; Advances Recovery</span>
                    </div>
                    <span className="font-mono tabular-nums font-bold text-rose-400 text-sm">
                      - {formatMoney(pendingLoansTotal)}
                    </span>
                  </div>
                  {activeEmpLoans.length === 0 ? (
                    <p className="text-[11px] text-slate-500">No active loans or salary advances to deduct.</p>
                  ) : (
                    <div className="space-y-1 pt-1 border-t border-slate-800">
                      {activeEmpLoans.map(loan => (
                        <div key={loan.id} className="flex justify-between items-center text-[11px] text-slate-300 font-mono">
                          <span>• {loan.type} ({loan.reason || 'Disbursed'})</span>
                          <span className="text-rose-400 font-bold">{formatMoney(loan.remainingBalance)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Final Month Pro-Rata & Adjustments */}
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-3 text-xs">
                  <span className="font-bold text-slate-200 block">4. Final Month Pro-Rata Salary &amp; Manual Adjustments</span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-slate-400 mb-1 font-medium">Final Month Worked Days</label>
                      <input
                        type="number"
                        min="0"
                        max="31"
                        value={proratedDays}
                        onChange={e => setProratedDays(Math.min(31, Math.max(0, parseInt(e.target.value, 10) || 0)))}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono focus:outline-none"
                      />
                      <span className="text-[10px] text-emerald-400 mt-1 block font-mono">
                        + {formatMoney(proratedSalaryAmount)} (@ Gross/30)
                      </span>
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1 font-medium">Air Ticket / Other Additions</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={otherAdditions}
                        onChange={e => setOtherAdditions(Math.max(0, parseFloat(e.target.value) || 0))}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono focus:outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Additions note (optional)"
                        value={otherAdditionsNotes}
                        onChange={e => setOtherAdditionsNotes(e.target.value)}
                        className="w-full mt-1.5 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1 text-[11px] text-slate-200 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1 font-medium">Other Deductions (QAR)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={otherDeductions}
                        onChange={e => setOtherDeductions(Math.max(0, parseFloat(e.target.value) || 0))}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono focus:outline-none"
                      />
                      <input
                        type="text"
                        placeholder="Deduction note (optional)"
                        value={otherDeductionsNotes}
                        onChange={e => setOtherDeductionsNotes(e.target.value)}
                        className="w-full mt-1.5 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1 text-[11px] text-slate-200 focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Grand Net Payable Summary */}
                <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-amber-300 text-[11px] uppercase font-bold block">
                      Net Full &amp; Final Settlement Payable
                    </span>
                    <p className="text-slate-300 text-[11px]">
                      EOSB Gratuity + Leave Encashment + Final Pro-rata + Additions − Loans &amp; Deductions
                    </p>
                  </div>
                  <span className="text-2xl font-bold text-amber-300 font-mono tabular-nums">
                    {formatMoney(netSettlementAmount)}
                  </span>
                </div>

                {/* Inactive Status Checkbox */}
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 flex items-start gap-3">
                  <input
                    type="checkbox"
                    id="ffsMarkInactive"
                    checked={markInactiveOnIssue}
                    onChange={e => setMarkInactiveOnIssue(e.target.checked)}
                    className="mt-0.5 rounded border-slate-700 bg-slate-800 text-amber-500 w-4 h-4 cursor-pointer"
                  />
                  <label htmlFor="ffsMarkInactive" className="text-xs cursor-pointer select-none">
                    <span className="font-bold text-slate-200 block">
                      Mark Employee Inactive in Directory &amp; Payroll upon voucher issuance
                    </span>
                    <span className="text-[11px] text-slate-400 block mt-0.5">
                      Excludes employee from future monthly payroll cycles once Full &amp; Final Settlement is finalized.
                    </span>
                  </label>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowSettlementModal(false)}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-5 py-2 rounded-xl text-xs shadow flex items-center gap-2 whitespace-nowrap"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Approve &amp; Issue Final Settlement</span>
                </button>
              </div>
            </form>
          </div>,
          document.body
        );
      })()}

      {/* Clearance Voucher Preview Modal */}
      {viewingSettlement &&
        createPortal(
          <div
            className="fixed inset-0 bg-slate-950/90 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={e => {
              if (e.target === e.currentTarget) setViewingSettlement(null);
            }}
          >
            <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2 text-amber-400">
                  <Award className="w-5 h-5" />
                  <h3 className="font-bold text-slate-100 text-sm uppercase tracking-wider">
                    Full &amp; Final Settlement Voucher
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      setIsPrintingVoucher(true);
                      try {
                        await printEOSBFinalSettlementVoucher(viewingSettlement, company);
                      } catch (err) {
                        console.error('Print error:', err);
                      } finally {
                        setIsPrintingVoucher(false);
                      }
                    }}
                    disabled={isPrintingVoucher}
                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow whitespace-nowrap"
                  >
                    {isPrintingVoucher ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Printer className="w-3.5 h-3.5" />}
                    <span>{isPrintingVoucher ? 'Printing...' : 'Print Voucher'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setIsDownloadingPDF(true);
                      try {
                        await downloadEOSBFinalSettlementPDF(viewingSettlement, company);
                      } catch (err) {
                        console.error('PDF error:', err);
                      } finally {
                        setIsDownloadingPDF(false);
                      }
                    }}
                    disabled={isDownloadingPDF}
                    className="bg-rose-600 hover:bg-rose-500 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow whitespace-nowrap"
                  >
                    {isDownloadingPDF ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <PdfDownloadIcon size={15} />}
                    <span>{isDownloadingPDF ? 'Exporting...' : 'Download PDF'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewingSettlement(null)}
                    className="text-slate-400 hover:text-white p-1.5"
                    aria-label="Close voucher modal"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {(() => {
                const targetEmp = employees.find(e => e.id === viewingSettlement.employeeId);
                const isStillActive = isEmployeeRecordActive(targetEmp);
                return (
                  <div className="p-3 rounded-xl border border-slate-800 bg-slate-950/70 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2">
                      {isStillActive ? (
                        <UserCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <UserX className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <div>
                        <span className="font-bold text-slate-200">
                          Directory Status: {targetEmp ? targetEmp.status : 'Archived'}
                        </span>
                        <p className="text-[11px] text-slate-400">
                          {isStillActive
                            ? 'Employee remains active in Directory & Payroll until marked Inactive.'
                            : 'Employee is marked Inactive and excluded from subsequent payrolls.'}
                        </p>
                      </div>
                    </div>
                    {isStillActive && targetEmp && (
                      <button
                        type="button"
                        onClick={() =>
                          handleMarkEmployeeInactive(
                            targetEmp.id,
                            viewingSettlement.lastWorkingDay || viewingSettlement.settlementDate
                          )
                        }
                        className="bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        <span>Mark Inactive</span>
                      </button>
                    )}
                  </div>
                );
              })()}

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-6 text-slate-200 text-xs space-y-5">
                <div className="border-b border-slate-800 pb-4 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <CompanyLogo size={56} shape="rounded" className="shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-100 text-sm uppercase leading-tight">{company.name}</p>
                      {company.nameArabic && (
                        <p dir="rtl" className="text-[11px] font-semibold text-amber-300 text-left mt-0.5">
                          {company.nameArabic}
                        </p>
                      )}
                      <p className="text-[10px] text-slate-400 mt-1">
                        {company.address}, {company.city}, Qatar • CR No: {company.crNumber}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono text-amber-400 text-[11px] font-bold">
                      Ref: FS-{viewingSettlement.id.slice(-6).toUpperCase()}
                    </p>
                  </div>
                </div>

                <div className="text-center py-1.5 bg-amber-500/10 border border-amber-500/30 rounded-lg">
                  <h2 className="text-sm font-bold text-amber-300 uppercase tracking-wider">
                    Full &amp; Final Settlement Clearance Voucher
                  </h2>
                  <p className="text-[10px] text-slate-400">Qatar Labour Law No. 14 of 2004 Provisions</p>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-2 bg-slate-900 p-3 rounded-lg text-[11px] border border-slate-800">
                  <div>
                    <span className="text-slate-400">Employee:</span>{' '}
                    <strong className="text-white">{viewingSettlement.employeeName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Emp No:</span>{' '}
                    <strong className="text-amber-400 font-mono">{viewingSettlement.empNo}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">QID:</span>{' '}
                    <strong className="text-slate-200 font-mono">{viewingSettlement.qid}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Joining Date:</span>{' '}
                    <span className="text-slate-300 font-mono">{viewingSettlement.doj}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Last Working Day:</span>{' '}
                    <strong className="text-amber-400 font-mono">
                      {viewingSettlement.lastWorkingDay || viewingSettlement.settlementDate}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400">Service Tenure:</span>{' '}
                    <strong className="text-amber-300 font-mono">{viewingSettlement.serviceYearsFormatted}</strong>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border border-slate-800">
                  <table className="w-full min-w-[460px] text-left text-xs">
                  <thead className="bg-slate-900 text-slate-400 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="p-2 border-b border-slate-800">Component</th>
                      <th className="p-2 border-b border-slate-800 text-right">Days / Basis</th>
                      <th className="p-2 border-b border-slate-800 text-right">Amount (QAR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums text-[11px]">
                    <tr>
                      <td className="p-2 text-slate-200 font-sans">1. Article 54 Statutory Gratuity</td>
                      <td className="p-2 text-right text-slate-400">{viewingSettlement.gratuityDays} Days</td>
                      <td className="p-2 text-right text-amber-300 font-bold">
                        + {viewingSettlement.gratuityAmount.toFixed(2)}
                      </td>
                    </tr>
                    <tr>
                      <td className="p-2 text-slate-200 font-sans">2. Article 79 Leave Encashment</td>
                      <td className="p-2 text-right text-slate-400">
                        {viewingSettlement.unutilizedLeaveDays.toFixed(1)} Days
                      </td>
                      <td className="p-2 text-right text-emerald-400 font-bold">
                        + {viewingSettlement.leaveEncashmentAmount.toFixed(2)}
                      </td>
                    </tr>
                    {viewingSettlement.proratedDays > 0 && (
                      <tr>
                        <td className="p-2 text-slate-200 font-sans">3. Final Month Pro-rated Worked Days</td>
                        <td className="p-2 text-right text-slate-400">{viewingSettlement.proratedDays} Days</td>
                        <td className="p-2 text-right text-emerald-400 font-bold">
                          + {viewingSettlement.proratedSalaryAmount.toFixed(2)}
                        </td>
                      </tr>
                    )}
                    {viewingSettlement.otherAdditions > 0 && (
                      <tr>
                        <td className="p-2 text-slate-200 font-sans">
                          4. Additional Entitlements ({viewingSettlement.otherAdditionsNotes || 'Misc'})
                        </td>
                        <td className="p-2 text-right text-slate-400">-</td>
                        <td className="p-2 text-right text-emerald-400 font-bold">
                          + {viewingSettlement.otherAdditions.toFixed(2)}
                        </td>
                      </tr>
                    )}
                    {viewingSettlement.pendingLoansDeduction > 0 && (
                      <tr>
                        <td className="p-2 font-sans text-rose-300">5. Loans &amp; Advances Recovered</td>
                        <td className="p-2 text-right text-rose-400">Cleared</td>
                        <td className="p-2 text-right text-rose-400 font-bold">
                          - {viewingSettlement.pendingLoansDeduction.toFixed(2)}
                        </td>
                      </tr>
                    )}
                    {viewingSettlement.otherDeductions > 0 && (
                      <tr>
                        <td className="p-2 font-sans text-rose-300">
                          6. Other Deductions ({viewingSettlement.otherDeductionsNotes || 'Deductions'})
                        </td>
                        <td className="p-2 text-right text-rose-400">-</td>
                        <td className="p-2 text-right text-rose-400 font-bold">
                          - {viewingSettlement.otherDeductions.toFixed(2)}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  </table>
                </div>

                <div className="bg-amber-950/30 border border-amber-500/40 p-4 rounded-xl flex items-center justify-between">
                  <div>
                    <span className="text-amber-400 font-bold uppercase text-[10px] tracking-wider block">
                      Net Final Settlement Payout
                    </span>
                    <span className="text-[10px] text-slate-400">Approved by {viewingSettlement.approvedBy}</span>
                  </div>
                  <span className="text-xl font-bold text-amber-300 font-mono tabular-nums">
                    {formatMoney(viewingSettlement.netSettlementPayout)}
                  </span>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Confirm Delete Settlement Modal */}
      {settlementToDelete &&
        createPortal(
          <div
            className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={e => {
              if (e.target === e.currentTarget) setSettlementToDelete(null);
            }}
          >
            <div className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
              <div className="flex items-center gap-2.5 text-rose-400">
                <AlertTriangle className="w-5 h-5 shrink-0" />
                <h3 className="text-sm font-bold text-white">Delete Final Settlement Record?</h3>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Are you sure you want to remove the issued settlement voucher for{' '}
                <strong className="text-white">{settlementToDelete.employeeName}</strong> ({settlementToDelete.empNo})? Their EOSB settlement lock will be cleared so a revised voucher can be raised.
              </p>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setSettlementToDelete(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    deleteFinalSettlement(settlementToDelete.id);
                    showToast(`Removed settlement record for ${settlementToDelete.employeeName}.`);
                    setSettlementToDelete(null);
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
                >
                  Delete Record
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Draft Excel EOSB Future Date Projection Modal */}
      <DraftEOSBReportModal
        isOpen={showDraftModal}
        onClose={() => setShowDraftModal(false)}
        initialSelectedEmpIds={Array.from(selectedEmpIds)}
      />
    </div>
  );
};
