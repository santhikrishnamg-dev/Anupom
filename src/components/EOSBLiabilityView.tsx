import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useHR } from '../context/HRContext';
import { FinalSettlementRecord, Employee, LoanRecord } from '../types';
import { CompanyLogo } from './CompanyLogo';
import { isAnupomSponsor, getTodayISO, hasMarkedLastWorkingDay } from '../utils/eosbCalculator';
import { isEmployeeRecordActive, roundQAR } from '../utils/qatarDateMoney';
import { DEFAULT_COMPANY_NAME_EN, getCompanyShortName } from '../utils/companyBrandSync';
import { 
  printEOSBFinalSettlementVoucher, 
  downloadEOSBFinalSettlementPDF 
} from '../utils/eosbFinalSettlementVoucherUtils';
import { PdfDownloadIcon, ExcelDownloadIcon } from './FileDownloadIcons';
import { DraftEOSBReportModal } from './DraftEOSBReportModal';
import { 
  Award, 
  ShieldCheck, 
  Search, 
  Info, 
  Calculator, 
  Plus, 
  FileText, 
  CheckCircle2, 
  Printer, 
  Calendar, 
  DollarSign, 
  CreditCard, 
  UserX, 
  UserCheck,
  Download,
  Loader2,
  Trash2, 
  Eye, 
  X,
  PiggyBank,
  AlertTriangle,
  ArrowRight,
  TrendingUp,
  TrendingDown,
  Building2,
  Clock,
  FileSpreadsheet,
  Sparkles,
  CheckSquare,
  Square
} from 'lucide-react';

export const EOSBLiabilityView: React.FC = () => {
  const { 
    employees, 
    updateEmployee,
    company,
    loans, 
    finalSettlements, 
    addFinalSettlement, 
    deleteFinalSettlement, 
    calculateEOSBLiability, 
    calculateAccruedLeave, 
    getTotalEOSBLiability 
  } = useHR();

  const [activeTab, setActiveTab] = useState<'workforce' | 'history'>('workforce');
  const [search, setSearch] = useState('');
  const [eligibilityFilter, setEligibilityFilter] = useState<'ALL' | 'ELIGIBLE' | 'UNDER_1_YR' | 'NON_ANUPOM'>('ALL');

  // Settlement Creation Modal state
  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(null);
  const [showSettlementModal, setShowSettlementModal] = useState(false);

  // Future Date Excel EOSB Draft Modal state & Row Selection
  const [showDraftModal, setShowDraftModal] = useState(false);
  const [selectedEmpIds, setSelectedEmpIds] = useState<Set<string>>(new Set());

  const toggleEmpSelection = (empId: string) => {
    setSelectedEmpIds(prev => {
      const next = new Set(prev);
      if (next.has(empId)) next.delete(empId);
      else next.add(empId);
      return next;
    });
  };

  const toggleSelectAllVisible = () => {
    if (selectedEmpIds.size === filteredEmployees.length && filteredEmployees.length > 0) {
      setSelectedEmpIds(new Set());
    } else {
      setSelectedEmpIds(new Set(filteredEmployees.map(e => e.id)));
    }
  };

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

  // Payslip/Voucher Print Preview State
  const [viewingSettlement, setViewingSettlement] = useState<FinalSettlementRecord | null>(null);
  const [isPrintingVoucher, setIsPrintingVoucher] = useState<boolean>(false);
  const [isDownloadingPDF, setIsDownloadingPDF] = useState<boolean>(false);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);
  const [settlementFormError, setSettlementFormError] = useState<string | null>(null);

  const totalEOSB = getTotalEOSBLiability();

  // Calculate total leave encashment liability across workforce (eligible Anupom Trading & Contracting Company with 1+ year service)
  const totalLeaveLiability = employees.reduce((sum, emp) => {
    const eosbCalc = calculateEOSBLiability(emp);
    if (!eosbCalc.isEligible) return sum;
    return sum + eosbCalc.leaveSalaryAccruedQAR;
  }, 0);

  // Combined Total EOSB Amount (Accrued Gratuity + Accrued Leave Salary)
  const totalCombinedEOSB = Math.round((totalEOSB + totalLeaveLiability) * 100) / 100;

  // Calculate total outstanding loans across workforce
  const totalLoansOutstanding = loans
    .filter(l => l.status === 'Active')
    .reduce((sum, l) => sum + l.remainingBalance, 0);

  // Workforce stats breakdown
  const stats = useMemo(() => {
    let eligibleCount = 0;
    let underOneYearCount = 0;
    let nonAnupomCount = 0;

    employees.forEach(emp => {
      const calc = calculateEOSBLiability(emp);
      if (calc.isEligible) {
        eligibleCount++;
      } else if (!calc.isAnupomSponsored) {
        nonAnupomCount++;
      } else {
        underOneYearCount++;
      }
    });

    return {
      total: employees.length,
      eligibleCount,
      underOneYearCount,
      nonAnupomCount
    };
  }, [employees, calculateEOSBLiability]);

  const filteredEmployees = employees.filter(emp => {
    const matchesSearch = 
      emp.name.toLowerCase().includes(search.toLowerCase()) ||
      emp.empNo.toLowerCase().includes(search.toLowerCase()) ||
      (emp.qid || '').includes(search) ||
      (emp.sponsor || '').toLowerCase().includes(search.toLowerCase()) ||
      (emp.department || '').toLowerCase().includes(search.toLowerCase());

    if (!matchesSearch) return false;

    const calc = calculateEOSBLiability(emp);
    if (eligibilityFilter === 'ELIGIBLE') return calc.isEligible;
    if (eligibilityFilter === 'UNDER_1_YR') return calc.isAnupomSponsored && !calc.hasCompletedOneYear;
    if (eligibilityFilter === 'NON_ANUPOM') return !calc.isAnupomSponsored;
    return true;
  });

  const filteredWorkforceTotals = useMemo(() => {
    let gratuity = 0;
    let leaveEncashment = 0;
    let pendingLoans = 0;
    let netPayout = 0;

    filteredEmployees.forEach(emp => {
      const eosbCalc = calculateEOSBLiability(emp);
      const activeEmpLoans = loans.filter(l => l.employeeId === emp.id && l.status === 'Active');
      const empLoansTotal = activeEmpLoans.reduce((sum, l) => sum + l.remainingBalance, 0);
      const leaveVal = eosbCalc.isEligible ? eosbCalc.leaveSalaryAccruedQAR : 0;
      const gratVal = eosbCalc.isEligible ? eosbCalc.totalGratuityQAR : 0;
      const netVal = Math.max(0, gratVal + leaveVal - empLoansTotal);

      gratuity += gratVal;
      leaveEncashment += leaveVal;
      pendingLoans += empLoansTotal;
      netPayout += netVal;
    });

    return {
      gratuity: Math.round(gratuity * 100) / 100,
      leaveEncashment: Math.round(leaveEncashment * 100) / 100,
      combinedEosb: Math.round((gratuity + leaveEncashment) * 100) / 100,
      pendingLoans: Math.round(pendingLoans * 100) / 100,
      netPayout: Math.round(netPayout * 100) / 100
    };
  }, [filteredEmployees, loans, calculateEOSBLiability]);

  const filteredHistory = finalSettlements.filter(fs => 
    fs.employeeName.toLowerCase().includes(search.toLowerCase()) ||
    fs.empNo.toLowerCase().includes(search.toLowerCase()) ||
    (fs.qid || '').includes(search)
  );

  // Lock page scroll + Escape closes open settlement modals
  useEffect(() => {
    if (!showSettlementModal && !viewingSettlement) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowSettlementModal(false);
        setViewingSettlement(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showSettlementModal, viewingSettlement]);

  const handleOpenSettlementModal = (emp: Employee) => {
    const today = getTodayISO();
    const initialLwd = hasMarkedLastWorkingDay(emp) ? String(emp.lastWorkingDay).trim().slice(0, 10) : today;
    setSelectedEmp(emp);
    setSettlementDate(today);
    setLastWorkingDay(initialLwd);
    setReasonForLeaving('Resignation');
    setProratedDays(0);
    setOtherAdditions(0);
    setOtherAdditionsNotes('');
    setOtherDeductions(0);
    setOtherDeductionsNotes('');
    setSettlementNotes('Final settlement processed per Qatar Labour Law provisions.');
    setMarkInactiveOnIssue(false);
    setSettlementFormError(null);
    setShowSettlementModal(true);
  };

  const handleMarkEmployeeInactive = (employeeId: string, lwd?: string) => {
    updateEmployee(employeeId, {
      status: 'Inactive',
      lastWorkingDay: lwd || getTodayISO()
    });
    setActionSuccessMsg('✓ Employee marked as Inactive in Employee Directory & Payroll.');
    setTimeout(() => setActionSuccessMsg(null), 4000);
  };

  const handleCreateSettlement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmp) return;

    const effectiveLastDay = lastWorkingDay || settlementDate || getTodayISO();
    if (selectedEmp.doj && effectiveLastDay < selectedEmp.doj) {
      setSettlementFormError(`Last Working Day (${effectiveLastDay}) cannot be earlier than Date of Joining (${selectedEmp.doj}).`);
      return;
    }
    setSettlementFormError(null);

    const empForModalCalc: Employee = { ...selectedEmp, lastWorkingDay: effectiveLastDay, eosbSettled: false };
    const eosbCalc = calculateEOSBLiability(empForModalCalc, effectiveLastDay);
    const leaveCalc = calculateAccruedLeave(empForModalCalc, effectiveLastDay);

    // Active pending loans for this employee
    const activeEmpLoans = loans.filter(l => l.employeeId === selectedEmp.id && l.status === 'Active');
    const pendingLoansTotal = roundQAR(activeEmpLoans.reduce((sum, l) => sum + Math.max(0, l.remainingBalance || 0), 0));
    const recoveredLoansList = activeEmpLoans.map(l => ({
      loanId: l.id,
      type: l.type,
      remainingBefore: l.remainingBalance,
      recoveredAmount: l.remainingBalance
    }));

    // Statutory Gratuity
    const gratuityDays = eosbCalc.gratuityDays;
    const gratuityAmount = eosbCalc.totalGratuityQAR;

    // Leave Encashment
    const unutilizedLeaveDays = leaveCalc.leaveBalance;
    const leaveEncashmentRate = eosbCalc.dailyBasicSalary || roundQAR((selectedEmp.basicSalary || 0) / 30);
    const leaveEncashmentAmount = eosbCalc.isEligible ? eosbCalc.leaveSalaryAccruedQAR : 0;

    // Pro-rated Salary (clamped 0..31) & clamped adjustments
    const safeProratedDays = Math.min(31, Math.max(0, Number(proratedDays) || 0));
    const safeAdditions = roundQAR(Math.max(0, Number(otherAdditions) || 0));
    const safeDeductions = roundQAR(Math.max(0, Number(otherDeductions) || 0));
    const proratedSalaryAmount = roundQAR((selectedEmp.grossSalary * safeProratedDays) / 30);

    // Net Final Payout
    const totalEntitlements = gratuityAmount + leaveEncashmentAmount + proratedSalaryAmount + safeAdditions;
    const totalDeductions = pendingLoansTotal + safeDeductions;
    const netSettlementPayout = Math.max(0, roundQAR(totalEntitlements - totalDeductions));

    const newRecord = addFinalSettlement({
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
      approvedBy: 'HR & Finance Department',
      notes: settlementNotes
    }, markInactiveOnIssue);

    setShowSettlementModal(false);
    setSelectedEmp(null);
    setViewingSettlement(newRecord);
    setActionSuccessMsg(
      markInactiveOnIssue 
        ? `✓ Final Settlement approved and employee marked Inactive.`
        : `✓ Final Settlement approved and issued. Employee remains Active in Directory & Payroll.`
    );
    setTimeout(() => setActionSuccessMsg(null), 5000);
  };

  return (
    <div className="space-y-6">
      
      {/* Action Notification Toast */}
      {actionSuccessMsg && (
        <div className="bg-emerald-950/80 border border-emerald-500/50 text-emerald-200 px-4 py-3 rounded-xl text-xs font-semibold flex items-center justify-between shadow-lg">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{actionSuccessMsg}</span>
          </div>
          <button 
            type="button" 
            onClick={() => setActionSuccessMsg(null)}
            className="text-emerald-400 hover:text-white font-mono text-xs ml-3"
          >
            ✕
          </button>
        </div>
      )}

      {/* Top Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-amber-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <Award className="w-4 h-4" />
            <span>Qatar Labour Law Article 54 & Article 79 Provisions</span>
          </div>
          <h1 className="text-xl font-bold text-white tracking-tight">End of Service Benefit (EOSB) & Final Settlement Engine</h1>
          <p className="text-xs text-slate-400 mt-1">
            Automated statutory gratuity calculation, unutilized leave balance encashment, and pending loan recovery.
          </p>
        </div>

        <div className="flex items-center space-x-3 flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowDraftModal(true)}
            className="group bg-gradient-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center space-x-2.5 shadow-lg shadow-emerald-950/40 border border-emerald-400/30"
            title="Generate customizable Excel EOSB draft report with future date projection"
          >
            <ExcelDownloadIcon size={18} className="drop-shadow-sm" />
            <div className="text-left">
              <span className="block leading-tight text-white">Excel Draft EOSB Report</span>
              <span className="text-[9.5px] font-normal text-emerald-100/90 leading-tight flex items-center space-x-1">
                <Sparkles className="w-2.5 h-2.5 inline text-cyan-200" />
                <span>Future Date Projection</span>
              </span>
            </div>
          </button>

          <div className="bg-amber-950/40 border border-amber-500/30 rounded-xl p-3 text-right">
            <p className="text-[10px] text-amber-400 font-bold uppercase tracking-wider">Total EOSB (Gratuity + Leave)</p>
            <p className="text-lg font-bold text-amber-300 font-mono mt-0.5">
              QAR {totalCombinedEOSB.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className="text-[10px] text-slate-400 font-mono mt-0.5">
              Gratuity QAR {totalEOSB.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} + Leave QAR {totalLeaveLiability.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
          </div>
        </div>
      </div>

      {/* Metric Cards Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Statutory Gratuity (Art. 54)</span>
            <Award className="w-4 h-4 text-sky-400" />
          </div>
          <p className="text-2xl font-bold text-sky-400 mt-1 font-mono">
            QAR {totalEOSB.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <span className="text-[10px] text-slate-400 mt-1 block">Accrued gratuity provision</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Unutilized Leave Encashment</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-400 mt-1 font-mono">
            QAR {totalLeaveLiability.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <span className="text-[10px] text-slate-400 mt-1 block">Accrued leave balance liability</span>
        </div>

        <div className="bg-slate-900 border border-amber-500/40 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-amber-300 font-semibold">Total EOSB Amount</span>
            <PiggyBank className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-amber-400 mt-1 font-mono">
            QAR {totalCombinedEOSB.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <span className="text-[10px] text-amber-200/80 mt-1 block">Accrued Gratuity + Leave Salary</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Pending Loans Recovery</span>
            <TrendingDown className="w-4 h-4 text-rose-400" />
          </div>
          <p className="text-2xl font-bold text-rose-400 mt-1 font-mono">
            QAR {totalLoansOutstanding.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <span className="text-[10px] text-slate-400 mt-1 block">Active loans/advances to deduct</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Issued Settlements</span>
            <FileText className="w-4 h-4 text-sky-400" />
          </div>
          <p className="text-2xl font-bold text-sky-400 mt-1 font-mono">{finalSettlements.length}</p>
          <span className="text-[10px] text-sky-300 mt-1 block font-medium">Clearance statements issued</span>
        </div>
      </div>

      {/* Navigation Sub-Tabs (Home Menu Style) */}
      <div className="bg-slate-900/80 p-1.5 rounded-2xl border border-slate-800/90 backdrop-blur-xl flex flex-wrap items-center gap-1.5 shadow-lg">
        <button
          onClick={() => setActiveTab('workforce')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2 ${
            activeTab === 'workforce' 
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]' 
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <Calculator className={`w-4 h-4 transition-colors ${activeTab === 'workforce' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Active Workforce EOSB & Final Settlement</span>
        </button>

        <button
          onClick={() => setActiveTab('history')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2 ${
            activeTab === 'history' 
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]' 
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <FileText className={`w-4 h-4 transition-colors ${activeTab === 'history' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Issued Final Settlement History ({finalSettlements.length})</span>
        </button>
      </div>

      {/* Search Input & Eligibility Filters */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex items-center space-x-3 flex-1">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            placeholder="Search employee by Name, QID, Emp No, Sponsor, Department..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none"
          />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center space-x-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setEligibilityFilter('ALL')}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition whitespace-nowrap ${
              eligibilityFilter === 'ALL'
                ? 'bg-slate-700 text-white font-bold'
                : 'bg-slate-800/80 text-slate-400 hover:text-slate-200'
            }`}
          >
            All Workforce ({stats.total})
          </button>

          <button
            type="button"
            onClick={() => setEligibilityFilter('ELIGIBLE')}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition whitespace-nowrap flex items-center space-x-1 ${
              eligibilityFilter === 'ELIGIBLE'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold'
                : 'bg-slate-800/80 text-slate-400 hover:text-emerald-300'
            }`}
          >
            <ShieldCheck className="w-3 h-3 text-emerald-400" />
            <span>Eligible ({stats.eligibleCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setEligibilityFilter('UNDER_1_YR')}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition whitespace-nowrap flex items-center space-x-1 ${
              eligibilityFilter === 'UNDER_1_YR'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold'
                : 'bg-slate-800/80 text-slate-400 hover:text-amber-300'
            }`}
          >
            <Clock className="w-3 h-3 text-amber-400" />
            <span>&lt; 1 Year Service ({stats.underOneYearCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setEligibilityFilter('NON_ANUPOM')}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition whitespace-nowrap flex items-center space-x-1 ${
              eligibilityFilter === 'NON_ANUPOM'
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold'
                : 'bg-slate-800/80 text-slate-400 hover:text-rose-300'
            }`}
          >
            <Building2 className="w-3 h-3 text-rose-400" />
            <span>Non-{getCompanyShortName(company?.name)} Sponsor ({stats.nonAnupomCount})</span>
          </button>
        </div>
      </div>

      {activeTab === 'workforce' && (
        <div className="space-y-6">
          
          {/* Selected Employees Action Banner */}
          {selectedEmpIds.size > 0 && (
            <div className="bg-gradient-to-r from-emerald-950/90 via-slate-900 to-emerald-950/90 border border-emerald-500/40 rounded-2xl p-4 flex items-center justify-between flex-wrap gap-3 shadow-xl">
              <div className="flex items-center space-x-3 text-xs text-emerald-200">
                <div className="w-8 h-8 rounded-xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center">
                  <CheckSquare className="w-4 h-4 text-emerald-400" />
                </div>
                <div>
                  <span className="font-bold text-sm text-white">
                    {selectedEmpIds.size} Employee{selectedEmpIds.size > 1 ? 's' : ''} Selected
                  </span>
                  <p className="text-[11px] text-emerald-300/80">
                    Ready to generate draft report or project future EOSB liability
                  </p>
                </div>
              </div>
              <div className="flex items-center space-x-2.5">
                <button
                  type="button"
                  onClick={() => setSelectedEmpIds(new Set())}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded-xl text-xs font-semibold transition"
                >
                  Clear Selection
                </button>
                <button
                  type="button"
                  onClick={() => setShowDraftModal(true)}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow-lg shadow-emerald-600/30"
                >
                  <ExcelDownloadIcon size={16} />
                  <span>Get Excel EOSB Draft for Selected ({selectedEmpIds.size})</span>
                </button>
              </div>
            </div>
          )}

          {/* Statutory Formula Explanation Box */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 text-xs text-slate-300 space-y-2">
            <div className="flex items-center space-x-2 font-bold text-amber-400">
              <ShieldCheck className="w-4 h-4" />
              <span>Qatar Article 54 & Article 79 Final Settlement Rules</span>
            </div>
            <p className="text-slate-400 leading-relaxed">
              • <strong>Gratuity (Art. 54)</strong>: Statutory minimum <strong>21 days</strong> (3 weeks) basic wage per year of continuous service after 1 completed year, pro-rated for partial years (no statutory ceiling).<br />
              • <strong>Unutilized Accrued Leave (Art. 79)</strong>: 21 days/yr (&lt;5 yrs service) or 28 days/yr (&ge;5 yrs service). Remaining days &times; (Basic Monthly Salary &divide; 30).<br />
              • <strong>Pending Loans & Advances Recovery</strong>: All active loan/advance balances automatically deducted from final settlement.
            </p>
          </div>

          {/* Gratuity Calculations & Raising Settlement Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={selectedEmpIds.size > 0 && selectedEmpIds.size === filteredEmployees.length}
                        onChange={toggleSelectAllVisible}
                        className="rounded border-slate-700 text-emerald-500 focus:ring-0 cursor-pointer"
                        title="Select or deselect all visible employees"
                      />
                    </th>
                    <th className="py-3 px-4">Emp No</th>
                    <th className="py-3 px-4">Employee Name & Sponsor</th>
                    <th className="py-3 px-4">Joining Date</th>
                    <th className="py-3 px-4">Continuous Service</th>
                    <th className="py-3 px-4">EOSB Status</th>
                    <th className="py-3 px-4 text-right">Gratuity (QAR)</th>
                    <th className="py-3 px-4 text-right">Leave Encashment</th>
                    <th className="py-3 px-4 text-right">Pending Loans</th>
                    <th className="py-3 px-4 text-right">Net Estimated Payout</th>
                    <th className="py-3 px-4 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredEmployees.map(emp => {
                    const eosbCalc = calculateEOSBLiability(emp);
                    const leaveCalc = calculateAccruedLeave(emp);

                    const activeEmpLoans = loans.filter(l => l.employeeId === emp.id && l.status === 'Active');
                    const pendingLoansTotal = activeEmpLoans.reduce((sum, l) => sum + l.remainingBalance, 0);

                    const leaveEncashmentValue = eosbCalc.isEligible ? eosbCalc.leaveSalaryAccruedQAR : 0;
                    const estimatedNetPayout = Math.max(0, eosbCalc.totalGratuityQAR + leaveEncashmentValue - pendingLoansTotal);

                    const isRowSelected = selectedEmpIds.has(emp.id);

                    return (
                      <tr key={emp.id} className={`hover:bg-slate-800/50 transition ${isRowSelected ? 'bg-emerald-950/20' : ''}`}>
                        <td className="py-3 px-3 text-center" onClick={e => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isRowSelected}
                            onChange={() => toggleEmpSelection(emp.id)}
                            className="rounded border-slate-700 text-emerald-500 focus:ring-0 cursor-pointer"
                            title={`Select ${emp.name}`}
                          />
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-amber-400">{emp.empNo}</td>
                        <td className="py-3 px-4 font-bold text-slate-100">
                          <div>
                            <span>{emp.name}</span>
                            <p className="text-[10px] text-slate-400 font-normal">{emp.designation} • {emp.department}</p>
                            <p className="text-[9px] text-slate-500 font-mono mt-0.5 flex items-center space-x-1">
                              <Building2 className="w-2.5 h-2.5" />
                              <span>Sponsor: {emp.sponsor || company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}</span>
                            </p>
                          </div>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-300">
                          <div>{emp.doj}</div>
                          {eosbCalc.lastWorkingDayApplied && (
                            <div className="text-[10px] text-amber-400 font-semibold mt-0.5">
                              LWD: {eosbCalc.lastWorkingDayApplied}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-slate-800 text-slate-200 border border-slate-700">
                            {eosbCalc.serviceYearsFormatted}
                          </span>
                          {eosbCalc.lastWorkingDayApplied && (
                            <div className="text-[9px] text-amber-400/90 font-mono mt-0.5">
                              Until {eosbCalc.lastWorkingDayApplied}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          {eosbCalc.isEligible ? (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                              <ShieldCheck className="w-3 h-3 text-emerald-400" />
                              <span>Eligible (Art. 54)</span>
                            </span>
                          ) : !eosbCalc.isAnupomSponsored ? (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-medium bg-rose-500/10 text-rose-300 border border-rose-500/30" title={`EOSB applies only to employees sponsored by ${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}`}>
                              <Building2 className="w-3 h-3 text-rose-400" />
                              <span>Non-{getCompanyShortName(company?.name)}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded text-[10px] font-medium bg-amber-500/10 text-amber-300 border border-amber-500/30" title="EOSB requires at least 1 full year of continuous service">
                              <Clock className="w-3 h-3 text-amber-400" />
                              <span>&lt; 1 Year Service</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-amber-300">
                          {eosbCalc.isEligible ? (
                            <span>QAR {eosbCalc.totalGratuityQAR.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                          ) : (
                            <div>
                              <span className="text-slate-500">QAR 0.00</span>
                              <div className="text-[9px] text-slate-600 font-normal font-sans">
                                {!eosbCalc.isAnupomSponsored ? 'External Sponsor' : 'Under 1 yr'}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-400">
                          <div>QAR {leaveEncashmentValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                          <div className="text-[9px] text-slate-500 font-normal">({leaveCalc.leaveBalance.toFixed(1)} days)</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-rose-400">
                          {pendingLoansTotal > 0 ? (
                            <div>
                              <span>QAR {pendingLoansTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                              <div className="text-[9px] text-rose-400/80 font-normal">{activeEmpLoans.length} active loan(s)</div>
                            </div>
                          ) : (
                            <span className="text-slate-500">QAR 0.00</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-amber-400 text-sm">
                          <div>QAR {estimatedNetPayout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                          {eosbCalc.lastWorkingDayApplied && (
                            <div className="text-[9px] text-amber-400/90 font-normal font-sans mt-0.5">
                              Until LWD {eosbCalc.lastWorkingDayApplied}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {(() => {
                            const matchingSettlement = finalSettlements.find(f => f.id === emp.finalSettlementId)
                              || finalSettlements.find(f => f.employeeId === emp.id);
                            const hasSettlement = Boolean(emp.eosbSettled || matchingSettlement);
                            const displayLwd = eosbCalc.lastWorkingDayApplied || matchingSettlement?.lastWorkingDay || emp.lastWorkingDay;
                            return (
                              <div className="flex flex-col items-center gap-1">
                                {hasSettlement ? (
                                  <button
                                    onClick={() => {
                                      if (matchingSettlement) setViewingSettlement(matchingSettlement);
                                    }}
                                    className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 px-2.5 py-1 rounded-lg text-[10px] font-bold transition flex items-center space-x-1 mx-auto shadow whitespace-nowrap"
                                  >
                                    <Calculator className="w-3 h-3" />
                                    <span>View Settlement (Locked)</span>
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => handleOpenSettlementModal(emp)}
                                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-2.5 py-1 rounded-lg text-[10px] font-bold transition flex items-center space-x-1 mx-auto shadow whitespace-nowrap"
                                  >
                                    <Calculator className="w-3 h-3" />
                                    <span>Raise Settlement</span>
                                  </button>
                                )}
                                {hasSettlement && (
                                  <span className="inline-flex items-center space-x-1 text-[9px] text-amber-400 font-semibold bg-amber-500/10 border border-amber-500/30 px-1.5 py-0.5 rounded">
                                    <CheckCircle2 className="w-2.5 h-2.5 text-amber-400" />
                                    <span>{(displayLwd ? `Locked @ LWD ${displayLwd}` : 'Settled')}</span>
                                  </span>
                                )}
                                {!hasSettlement && displayLwd && eosbCalc.lastWorkingDayApplied && (
                                  <span className="inline-flex items-center space-x-1 text-[9px] text-cyan-300 font-semibold bg-cyan-500/10 border border-cyan-500/30 px-1.5 py-0.5 rounded">
                                    <Clock className="w-2.5 h-2.5 text-cyan-400" />
                                    <span>{`LWD ${displayLwd}`}</span>
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                {filteredEmployees.length > 0 && (
                  <tfoot className="bg-slate-950/95 border-t-2 border-slate-700 text-xs font-bold">
                    <tr>
                      <td colSpan={6} className="py-3 px-4 text-slate-200">
                        <div className="flex flex-wrap items-center gap-3">
                          <span>Totals ({filteredEmployees.length} Staff)</span>
                          <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono text-[11px]">
                            Total EOSB (Gratuity + Leave Salary): QAR {filteredWorkforceTotals.combinedEosb.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-amber-300">
                        QAR {filteredWorkforceTotals.gratuity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-emerald-400">
                        QAR {filteredWorkforceTotals.leaveEncashment.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-rose-400">
                        QAR {filteredWorkforceTotals.pendingLoans.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-amber-400 text-sm">
                        QAR {filteredWorkforceTotals.netPayout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4"></td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'history' && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between">
              <h2 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                <FileText className="w-4 h-4 text-amber-400" />
                <span>Issued Final Settlement Clearance Statements ({finalSettlements.length})</span>
              </h2>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="p-8 text-center text-slate-500 text-xs">
                No final settlements issued yet. Select an employee from the workforce tab to calculate and raise a final settlement.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Settlement Date</th>
                      <th className="py-3 px-4">Emp No & Name</th>
                      <th className="py-3 px-4">Reason</th>
                      <th className="py-3 px-4">Service</th>
                      <th className="py-3 px-4 text-right">Gratuity</th>
                      <th className="py-3 px-4 text-right">Leave Encashment</th>
                      <th className="py-3 px-4 text-right">Loan Recovery</th>
                      <th className="py-3 px-4 text-right">Net Final Payout</th>
                      <th className="py-3 px-4 text-center">Directory Status</th>
                      <th className="py-3 px-4 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {filteredHistory.map(fs => (
                      <tr key={fs.id} className="hover:bg-slate-800/50 transition">
                        <td className="py-3 px-4 font-mono text-slate-300">
                          <div>{fs.settlementDate}</div>
                          {fs.lastWorkingDay && (
                            <div className="text-[10px] text-amber-400 font-sans">
                              LWD: {fs.lastWorkingDay}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-bold text-slate-100">
                          <div>{fs.employeeName}</div>
                          <div className="text-[10px] font-mono text-amber-400">{fs.empNo} • QID: {fs.qid}</div>
                        </td>
                        <td className="py-3 px-4">
                          <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-800 text-slate-200 border border-slate-700">
                            {fs.reasonForLeaving}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-300">{fs.serviceYearsFormatted}</td>
                        <td className="py-3 px-4 text-right font-mono text-amber-300">
                          QAR {fs.gratuityAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-emerald-400">
                          QAR {fs.leaveEncashmentAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-rose-400">
                          QAR {fs.pendingLoansDeduction.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold text-emerald-300 text-sm">
                          QAR {fs.netSettlementPayout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {(() => {
                            const emp = employees.find(e => e.id === fs.employeeId);
                            const isInactive = emp?.status === 'Inactive' || emp?.status === 'Terminated' || emp?.status === 'Resigned';
                            if (!emp) {
                              return <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-800 text-slate-400">Archived</span>;
                            }
                            if (isInactive) {
                              return (
                                <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-slate-800 text-slate-400 border border-slate-700">
                                  Inactive
                                </span>
                              );
                            }
                            return (
                              <div className="flex flex-col items-center gap-1">
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-950/80 text-emerald-300 border border-emerald-500/40">
                                  Active
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleMarkEmployeeInactive(emp.id, fs.lastWorkingDay || fs.settlementDate)}
                                  className="text-[9px] text-rose-400 hover:text-rose-300 underline font-medium"
                                  title="Mark employee inactive in directory and payroll"
                                >
                                  Mark Inactive
                                </button>
                              </div>
                            );
                          })()}
                        </td>
                        <td className="py-3 px-4 text-center">
                          <div className="flex items-center justify-center space-x-1.5">
                            <button
                              onClick={() => setViewingSettlement(fs)}
                              className="bg-slate-800 hover:bg-slate-700 text-amber-300 p-1.5 rounded-lg transition"
                              title="View Statement & Voucher"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await printEOSBFinalSettlementVoucher(fs, company);
                                } catch (e) {
                                  console.error(e);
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
                                } catch (e) {
                                  console.error(e);
                                }
                              }}
                              className="group bg-slate-800 hover:bg-slate-700 text-rose-300 p-1.5 rounded-lg transition"
                              title="Download PDF Clearance Voucher"
                            >
                              <PdfDownloadIcon size={16} />
                            </button>
                            <button
                              onClick={() => deleteFinalSettlement(fs.id)}
                              className="bg-slate-800 hover:bg-rose-950 text-rose-400 p-1.5 rounded-lg transition"
                              title="Delete Record"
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

      {/* Raise Final Settlement Modal */}
      {showSettlementModal && selectedEmp && (() => {
        const effectiveLastDay = lastWorkingDay || settlementDate || getTodayISO();
        const empForModalCalc: Employee = { ...selectedEmp, lastWorkingDay: effectiveLastDay, eosbSettled: false };
        const eosbCalc = calculateEOSBLiability(empForModalCalc, effectiveLastDay);
        const leaveCalc = calculateAccruedLeave(empForModalCalc, effectiveLastDay);

        const activeEmpLoans = loans.filter(l => l.employeeId === selectedEmp.id && l.status === 'Active');
        const pendingLoansTotal = activeEmpLoans.reduce((sum, l) => sum + l.remainingBalance, 0);

        const dailyBasicRate = eosbCalc.dailyBasicSalary || (Math.round(((selectedEmp.basicSalary || 0) / 30) * 100) / 100);
        const leaveEncashmentAmount = eosbCalc.isEligible ? eosbCalc.leaveSalaryAccruedQAR : 0;

        const safeProratedDays = Math.min(31, Math.max(0, Number(proratedDays) || 0));
        const safeAdditions = Math.max(0, Number(otherAdditions) || 0);
        const safeDeductions = Math.max(0, Number(otherDeductions) || 0);
        const proratedSalaryAmount = roundQAR((selectedEmp.grossSalary * safeProratedDays) / 30);

        const totalAdditions = eosbCalc.totalGratuityQAR + leaveEncashmentAmount + proratedSalaryAmount + safeAdditions;
        const totalDeductions = pendingLoansTotal + safeDeductions;
        const netSettlementAmount = Math.max(0, roundQAR(totalAdditions - totalDeductions));

        return createPortal(
          <div
            className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
            onClick={e => {
              if (e.target === e.currentTarget) setShowSettlementModal(false);
            }}
          >
            <form 
              onSubmit={handleCreateSettlement}
              className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-5"
            >
              {/* Header */}
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center space-x-2 text-amber-400">
                  <Calculator className="w-5 h-5" />
                  <div>
                    <h3 className="font-bold text-slate-100 text-sm uppercase tracking-wider">Raise Final Settlement Statement</h3>
                    <p className="text-[10px] text-slate-400 font-normal">Qatar Labour Law Art. 54 (Gratuity) & Art. 79 (Leave Encashment)</p>
                  </div>
                </div>
                <button 
                  type="button" 
                  onClick={() => setShowSettlementModal(false)}
                  className="text-slate-400 hover:text-white text-xs font-mono font-bold"
                  aria-label="Close settlement modal"
                >
                  ✕
                </button>
              </div>
              {settlementFormError && (
                <div className="p-3 bg-rose-950/50 border border-rose-500/40 rounded-xl text-xs text-rose-200">
                  {settlementFormError}
                </div>
              )}

              {/* Employee & Service Summary Card */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-slate-400 text-[10px] block">Employee Name</span>
                  <span className="font-bold text-slate-100">{selectedEmp.name}</span>
                  <span className="text-[10px] text-amber-400 font-mono block">{selectedEmp.empNo}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Department</span>
                  <span className="text-slate-200 font-semibold">{selectedEmp.department}</span>
                  <span className="text-[10px] text-slate-400 block">{selectedEmp.designation}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Date of Joining (DOJ)</span>
                  <span className="font-mono text-cyan-300 font-bold">{selectedEmp.doj}</span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] block">Continuous Service</span>
                  <span className="font-mono font-bold text-amber-300">{eosbCalc.serviceYearsFormatted}</span>
                </div>
              </div>

              {/* Settlement Form Details: Last Working Day & Settlement Date */}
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
                      className="text-[10px] text-amber-400/90 underline hover:text-amber-300"
                    >
                      Default Today
                    </button>
                  </div>
                  <input
                    type="date"
                    value={lastWorkingDay}
                    onChange={e => setLastWorkingDay(e.target.value)}
                    className="w-full bg-slate-900 border border-amber-500/50 rounded-lg px-2.5 py-1.5 text-slate-100 font-mono text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-amber-400"
                    required
                  />
                  <span className="text-[10px] text-slate-400 block mt-1">
                    Service duration calculated from <strong>{selectedEmp.doj}</strong> to <strong>{lastWorkingDay}</strong>
                  </span>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Settlement / Voucher Date</label>
                  <input
                    type="date"
                    value={settlementDate}
                    onChange={e => setSettlementDate(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                    required
                  />
                  <span className="text-[10px] text-slate-500 block mt-1">Date of voucher issuance</span>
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
                  <span className="text-[10px] text-slate-500 block mt-1">Grounds of separation</span>
                </div>
              </div>

              {/* Breakdown Sections */}
              <div className="space-y-3">
                
                {/* 1. Statutory Gratuity */}
                <div className="bg-slate-950/60 border border-amber-500/30 rounded-xl p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center space-x-2">
                      <Award className="w-4 h-4 text-amber-400" />
                      <span className="font-bold text-slate-100">1. Statutory Article 54 Gratuity</span>
                    </div>
                    <span className="font-mono font-bold text-amber-300 text-sm">
                      + QAR {eosbCalc.totalGratuityQAR.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Basic Salary QAR {selectedEmp.basicSalary.toLocaleString()} ÷ 30 = QAR {dailyBasicRate.toFixed(2)}/day rate. Service period: {eosbCalc.serviceYearsFormatted}.
                  </p>
                </div>

                {/* 2. Unutilized Leave Encashment */}
                <div className="bg-slate-950/60 border border-emerald-500/30 rounded-xl p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center space-x-2">
                      <TrendingUp className="w-4 h-4 text-emerald-400" />
                      <span className="font-bold text-slate-100">2. Unutilized Leave Encashment (Art. 79)</span>
                    </div>
                    <span className="font-mono font-bold text-emerald-400 text-sm">
                      + QAR {leaveEncashmentAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Accrued Unutilized Leave Balance: <span className="text-amber-300 font-bold">{leaveCalc.leaveBalance.toFixed(1)} Days</span> × Daily Basic Rate QAR {dailyBasicRate.toFixed(2)}.
                  </p>
                </div>

                {/* 3. Pending Loans & Advances Recovery */}
                <div className="bg-slate-950/60 border border-rose-500/30 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center space-x-2">
                      <CreditCard className="w-4 h-4 text-rose-400" />
                      <span className="font-bold text-slate-100">3. Pending Loans & Salary Advances Recovery</span>
                    </div>
                    <span className="font-mono font-bold text-rose-400 text-sm">
                      - QAR {pendingLoansTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  {activeEmpLoans.length === 0 ? (
                    <p className="text-[11px] text-slate-500">No active pending loans or salary advances found for this employee.</p>
                  ) : (
                    <div className="space-y-1 pt-1 border-t border-slate-800">
                      {activeEmpLoans.map(loan => (
                        <div key={loan.id} className="flex justify-between items-center text-[11px] text-slate-300 font-mono">
                          <span>• {loan.type} ({loan.reason || 'Disbursed'})</span>
                          <span className="text-rose-400 font-bold">QAR {loan.remainingBalance.toLocaleString()}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 4. Pro-rated Salary & Other Adjustments */}
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-3">
                  <span className="font-bold text-slate-200 text-xs block">4. Final Month Worked Days & Manual Adjustments</span>
                  
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <label className="block text-slate-400 mb-1 font-medium">Worked Days in Final Month</label>
                      <input
                        type="number"
                        min="0"
                        max="31"
                        value={proratedDays}
                        onChange={e => setProratedDays(Math.min(31, Math.max(0, parseInt(e.target.value, 10) || 0)))}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono focus:outline-none"
                      />
                      <span className="text-[10px] text-emerald-400 mt-0.5 block font-mono">
                        + QAR {proratedSalaryAmount.toFixed(2)}
                      </span>
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium">Other Additions (QAR)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={otherAdditions}
                        onChange={e => setOtherAdditions(Math.max(0, parseFloat(e.target.value) || 0))}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-100 font-mono focus:outline-none"
                        placeholder="0.00"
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
                        placeholder="0.00"
                      />
                    </div>
                  </div>
                </div>

                {/* Grand Total Net Settlement Banner */}
                <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-bold block">Final Settlement Net Payable Amount</span>
                    <p className="text-slate-300 text-[11px]">
                      Gratuity + Leave Encashment + Prorated Pay - Loans Recovery - Deductions
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-2xl font-bold text-amber-300 font-mono">
                      QAR {netSettlementAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>

                {/* Deactivation / Status Option */}
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3.5 flex items-start gap-3">
                  <input
                    type="checkbox"
                    id="markInactiveCheckbox"
                    checked={markInactiveOnIssue}
                    onChange={e => setMarkInactiveOnIssue(e.target.checked)}
                    className="mt-0.5 rounded border-slate-700 bg-slate-800 text-amber-500 focus:ring-amber-400 w-4 h-4 cursor-pointer"
                  />
                  <label htmlFor="markInactiveCheckbox" className="text-xs cursor-pointer select-none">
                    <span className="font-bold text-slate-200 block">Mark Employee as Inactive in Directory & Payroll upon settlement issuance</span>
                    <span className="text-[11px] text-slate-400 block mt-0.5">
                      Default: Unchecked. Employee will remain Active in Payroll & Employee Directory until manually marked Inactive.
                    </span>
                  </label>
                </div>

              </div>

              {/* Submit / Action Buttons */}
              <div className="flex justify-end space-x-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowSettlementModal(false)}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-6 py-2 rounded-xl text-xs shadow flex items-center space-x-2"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Approve & Issue Final Settlement</span>
                </button>
              </div>

            </form>
          </div>
        , document.body);
      })()}

      {/* Printable Final Settlement Clearance Voucher Modal */}
      {viewingSettlement && createPortal(
        <div
          className="fixed inset-0 bg-slate-950/90 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={e => {
            if (e.target === e.currentTarget) setViewingSettlement(null);
          }}
        >
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl space-y-5">
            
            {/* Header / Actions Bar */}
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-amber-400">
                <Award className="w-5 h-5" />
                <h3 className="font-bold text-slate-100 text-sm uppercase tracking-wider">Final Settlement Clearance Voucher</h3>
              </div>
              <div className="flex items-center space-x-2">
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
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 shadow"
                  title="Print official A4 settlement voucher"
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
                      console.error('Download PDF error:', err);
                    } finally {
                      setIsDownloadingPDF(false);
                    }
                  }}
                  disabled={isDownloadingPDF}
                  className="group bg-rose-600 hover:bg-rose-500 text-white px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 shadow-md shadow-rose-600/20"
                  title="Download clean A4 PDF file"
                >
                  {isDownloadingPDF ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-white" />
                  ) : (
                    <PdfDownloadIcon size={16} />
                  )}
                  <span>{isDownloadingPDF ? 'Exporting...' : 'Download PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingSettlement(null)}
                  className="text-slate-400 hover:text-white text-xs font-mono font-bold px-2 py-1"
                  aria-label="Close clearance voucher"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Directory & Payroll Status Banner */}
            {(() => {
              const targetEmp = employees.find(e => e.id === viewingSettlement.employeeId);
              const isStillActive = isEmployeeRecordActive(targetEmp);
              return (
                <div className={`p-3 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs ${
                  isStillActive 
                    ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200' 
                    : 'bg-slate-950/60 border-slate-800 text-slate-300'
                }`}>
                  <div className="flex items-center space-x-2">
                    {isStillActive ? (
                      <UserCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <UserX className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <div>
                      <span className="font-bold">
                        Directory & Payroll Status: {targetEmp ? targetEmp.status : 'Active'}
                      </span>
                      <p className="text-[11px] opacity-80">
                        {isStillActive 
                          ? 'Employee remains active in Payroll & Employee Directory until manually marked inactive.' 
                          : 'Employee is marked Inactive in Directory & excluded from subsequent payrolls.'}
                      </p>
                    </div>
                  </div>
                  {isStillActive && targetEmp && (
                    <button
                      type="button"
                      onClick={() => {
                        handleMarkEmployeeInactive(targetEmp.id, viewingSettlement.lastWorkingDay || viewingSettlement.settlementDate);
                      }}
                      className="bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition flex items-center space-x-1"
                    >
                      <UserX className="w-3.5 h-3.5" />
                      <span>Mark Employee Inactive</span>
                    </button>
                  )}
                </div>
              );
            })()}

            {/* Printable Document Sheet */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-6 text-slate-200 text-xs space-y-5 font-sans">
              
              {/* Letterhead */}
              <div className="border-b border-slate-800 pb-4 flex items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <CompanyLogo size={64} shape="rounded" className="shrink-0" />
                  <div className="min-w-0 text-left">
                    <p className="font-bold text-slate-100 text-sm uppercase leading-tight">{company.name}</p>
                    {company.nameArabic && (
                      <p dir="rtl" className="text-[11px] font-semibold text-amber-300/90 text-left mt-0.5">{company.nameArabic}</p>
                    )}
                    <p className="text-[10px] text-slate-400 mt-1">{company.address}, {company.city}, Qatar</p>
                    <p className="text-[10px] text-slate-400">CR No: {company.crNumber} • Tax ID: {company.taxNumber}</p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono text-amber-400 text-[11px] font-bold">Ref: FS-{viewingSettlement.id.slice(-6).toUpperCase()}</p>
                </div>
              </div>

              {/* Title */}
              <div className="text-center py-1 bg-amber-500/10 border border-amber-500/30 rounded-lg">
                <h2 className="text-sm font-bold text-amber-300 uppercase tracking-wider">Statement of End of Service Final Settlement</h2>
                <p className="text-[10px] text-slate-400">Issued under Qatar Labour Law No. 14 of 2004 Provisions</p>
              </div>

              {/* Employee Particulars Table */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 bg-slate-900 p-3 rounded-lg text-[11px] border border-slate-800">
                <div><span className="text-slate-400">Employee Name:</span> <strong className="text-white">{viewingSettlement.employeeName}</strong></div>
                <div><span className="text-slate-400">Employee ID:</span> <strong className="text-amber-400 font-mono">{viewingSettlement.empNo}</strong></div>
                <div><span className="text-slate-400">QID Number:</span> <strong className="text-slate-200 font-mono">{viewingSettlement.qid}</strong></div>
                <div><span className="text-slate-400">Date of Joining (DOJ):</span> <span className="text-slate-300 font-mono">{viewingSettlement.doj}</span></div>
                <div><span className="text-slate-400">Last Working Day (LWD):</span> <strong className="text-amber-400 font-mono">{viewingSettlement.lastWorkingDay || viewingSettlement.settlementDate}</strong></div>
                <div><span className="text-slate-400">Settlement Date:</span> <span className="text-slate-300 font-mono">{viewingSettlement.settlementDate}</span></div>
                <div><span className="text-slate-400">Continuous Service:</span> <strong className="text-amber-300 font-mono">{viewingSettlement.serviceYearsFormatted}</strong></div>
                <div><span className="text-slate-400">Basic Monthly Wage:</span> <span className="text-slate-200 font-mono">QAR {viewingSettlement.basicSalary.toLocaleString()}</span></div>
              </div>

              {/* Itemized Calculation Ledger Table */}
              <div className="space-y-2">
                <h4 className="font-bold text-slate-300 text-xs uppercase tracking-wider">Settlement Calculation Breakdown</h4>
                <div className="overflow-x-auto rounded-lg border border-slate-800">
                  <table className="w-full min-w-[460px] text-left text-xs">
                  <thead className="bg-slate-900 text-slate-400 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="p-2 border-b border-slate-800">Description / Statutory Basis</th>
                      <th className="p-2 border-b border-slate-800 text-right">Rate / Days</th>
                      <th className="p-2 border-b border-slate-800 text-right">Amount (QAR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                    <tr>
                      <td className="p-2 text-slate-200 font-sans">1. Article 54 Statutory Gratuity</td>
                      <td className="p-2 text-right text-slate-400">{viewingSettlement.gratuityDays} Days</td>
                      <td className="p-2 text-right text-amber-300 font-bold">+ {viewingSettlement.gratuityAmount.toFixed(2)}</td>
                    </tr>
                    <tr>
                      <td className="p-2 text-slate-200 font-sans">2. Article 79 Unutilized Accrued Leave Encashment</td>
                      <td className="p-2 text-right text-slate-400">{viewingSettlement.unutilizedLeaveDays.toFixed(1)} Days</td>
                      <td className="p-2 text-right text-emerald-400 font-bold">+ {viewingSettlement.leaveEncashmentAmount.toFixed(2)}</td>
                    </tr>
                    {viewingSettlement.proratedDays > 0 && (
                      <tr>
                        <td className="p-2 text-slate-200 font-sans">3. Final Month Pro-rated Worked Days</td>
                        <td className="p-2 text-right text-slate-400">{viewingSettlement.proratedDays} Days</td>
                        <td className="p-2 text-right text-emerald-400 font-bold">+ {viewingSettlement.proratedSalaryAmount.toFixed(2)}</td>
                      </tr>
                    )}
                    {viewingSettlement.otherAdditions > 0 && (
                      <tr>
                        <td className="p-2 text-slate-200 font-sans">4. Additional Entitlements ({viewingSettlement.otherAdditionsNotes || 'Misc'})</td>
                        <td className="p-2 text-right text-slate-400">-</td>
                        <td className="p-2 text-right text-emerald-400 font-bold">+ {viewingSettlement.otherAdditions.toFixed(2)}</td>
                      </tr>
                    )}
                    {viewingSettlement.pendingLoansDeduction > 0 && (
                      <tr>
                        <td className="p-2 text-slate-200 font-sans text-rose-300">5. Pending Loans & Salary Advances Recovered</td>
                        <td className="p-2 text-right text-rose-400">Full Clearance</td>
                        <td className="p-2 text-right text-rose-400 font-bold">- {viewingSettlement.pendingLoansDeduction.toFixed(2)}</td>
                      </tr>
                    )}
                    {viewingSettlement.otherDeductions > 0 && (
                      <tr>
                        <td className="p-2 text-slate-200 font-sans text-rose-300">6. Other Statutory Deductions ({viewingSettlement.otherDeductionsNotes || 'Deductions'})</td>
                        <td className="p-2 text-right text-rose-400">-</td>
                        <td className="p-2 text-right text-rose-400 font-bold">- {viewingSettlement.otherDeductions.toFixed(2)}</td>
                      </tr>
                    )}
                  </tbody>
                  </table>
                </div>
              </div>

              {/* Net Payout Summary Card */}
              <div className="bg-amber-950/30 border border-amber-500/40 p-4 rounded-xl flex items-center justify-between">
                <div>
                  <span className="text-amber-400 font-bold uppercase text-[10px] tracking-wider block">Net Final Settlement Payout</span>
                  <span className="text-[10px] text-slate-400">Fully cleared & approved by Finance</span>
                </div>
                <div className="text-right">
                  <span className="text-xl font-bold text-amber-300 font-mono">
                    QAR {viewingSettlement.netSettlementPayout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {/* Discharge & Signatures */}
              <div className="pt-4 border-t border-slate-800 grid grid-cols-2 gap-8 text-[10px] text-slate-400">
                <div>
                  <p className="font-bold text-slate-300 mb-8">Employee Clearance Acknowledgement:</p>
                  <p className="border-t border-slate-700 pt-1 text-slate-500">Signature: {viewingSettlement.employeeName}</p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-slate-300 mb-8">Authorized HR & Finance Manager:</p>
                  <p className="border-t border-slate-700 pt-1 text-slate-500">{company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} HR Seal & Approval</p>
                </div>
              </div>

            </div>

          </div>
        </div>
      , document.body)}

      {/* Future Date Draft EOSB Excel Report Modal */}
      <DraftEOSBReportModal
        isOpen={showDraftModal}
        onClose={() => setShowDraftModal(false)}
        initialSelectedEmpIds={Array.from(selectedEmpIds)}
      />

    </div>
  );
};
