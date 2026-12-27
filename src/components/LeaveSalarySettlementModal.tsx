import React, { useState, useEffect, useMemo } from 'react';
import { useHR } from '../context/HRContext';
import { Employee, LeaveSalarySettlement, LeaveRequest } from '../types';
import { 
  DollarSign, 
  Calendar, 
  User, 
  Clock, 
  CheckCircle2, 
  AlertCircle, 
  FileText, 
  X, 
  Calculator, 
  CreditCard, 
  Building2, 
  ShieldCheck, 
  History, 
  ArrowRight, 
  Sparkles,
  Percent,
  Check,
  Plane,
  BadgeAlert,
  Info,
  Lock
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  preSelectedEmployeeId?: string;
  preselectedEmployeeId?: string;
  preSelectedLeaveRequestId?: string;
  preselectedLeaveRequestId?: string;
  existingSettlement?: LeaveSalarySettlement | null;
  initialSettlement?: LeaveSalarySettlement | null;
  defaultToBackdated?: boolean;
}

export const LeaveSalarySettlementModal: React.FC<Props> = ({
  isOpen,
  onClose,
  preSelectedEmployeeId: propEmpId,
  preselectedEmployeeId: aliasEmpId,
  preSelectedLeaveRequestId: propReqId,
  preselectedLeaveRequestId: aliasReqId,
  existingSettlement: propSettlement,
  initialSettlement,
  defaultToBackdated = false
}) => {
  const preSelectedEmployeeId = propEmpId || aliasEmpId;
  const preSelectedLeaveRequestId = propReqId || aliasReqId;
  const existingSettlement = propSettlement || initialSettlement || null;
  const { 
    employees, 
    leaveRequests, 
    leaveSalarySettlements, 
    addLeaveSalarySettlement, 
    updateLeaveSalarySettlement, 
    calculateAccruedLeave,
    currentUser,
    currentRole,
    company,
    getModuleStageApprover,
    canViewSalary
  } = useHR();

  const defaultLeavePrepApprover = getModuleStageApprover('leaveSalarySettlement', 'payrollPreparation');
  const defaultLeaveHrApprover = getModuleStageApprover('leaveSalarySettlement', 'hrReview');
  const defaultLeaveGmApprover = getModuleStageApprover('leaveSalarySettlement', 'gmApproval');

  const configuredLeavePrep = defaultLeavePrepApprover?.name || 'Payroll Officer';
  const configuredLeaveHr = defaultLeaveHrApprover?.name || 'HR Manager';
  const configuredLeaveGm = defaultLeaveGmApprover?.name || 'General Manager';

  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  // Form State
  const [selectedEmpId, setSelectedEmpId] = useState<string>(
    existingSettlement?.employeeId || preSelectedEmployeeId || employees[0]?.id || ''
  );
  const [settlementDate, setSettlementDate] = useState<string>(
    existingSettlement?.settlementDate || (defaultToBackdated ? '2025-10-15' : todayStr)
  );
  const [leaveStartDate, setLeaveStartDate] = useState<string>(
    existingSettlement?.leaveStartDate || ''
  );
  const [leaveEndDate, setLeaveEndDate] = useState<string>(
    existingSettlement?.leaveEndDate || ''
  );
  const [linkedLeaveRequestId, setLinkedLeaveRequestId] = useState<string>(
    existingSettlement?.leaveRequestId || preSelectedLeaveRequestId || ''
  );

  const [settledDays, setSettledDays] = useState<number>(
    existingSettlement?.settledDays || 21
  );
  const [salaryBasis, setSalaryBasis] = useState<'Basic Salary' | 'Gross Salary' | 'Basic + Housing'>(
    existingSettlement?.salaryBasis || 'Basic Salary'
  );
  const [customMonthlySalary, setCustomMonthlySalary] = useState<number | null>(
    existingSettlement ? existingSettlement.monthlySalaryAmount : null
  );

  const [ticketAllowanceQAR, setTicketAllowanceQAR] = useState<number>(
    existingSettlement?.ticketAllowanceQAR || 0
  );
  const [otherAllowanceQAR, setOtherAllowanceQAR] = useState<number>(
    existingSettlement?.otherAllowanceQAR || 0
  );
  const [deductionsQAR, setDeductionsQAR] = useState<number>(
    existingSettlement?.deductionsQAR || 0
  );

  const [paymentMethod, setPaymentMethod] = useState<'Bank Transfer (WPS/SIF)' | 'Cash Voucher' | 'Cheque' | 'Payroll Addition'>(
    existingSettlement?.paymentMethod || 'Bank Transfer (WPS/SIF)'
  );
  const [paymentReference, setPaymentReference] = useState<string>(
    existingSettlement?.paymentReference || ''
  );
  const [bankName, setBankName] = useState<string>(
    existingSettlement?.bankName || ''
  );
  const [iban, setIban] = useState<string>(
    existingSettlement?.iban || ''
  );
  const [status, setStatus] = useState<'Settled / Paid' | 'Approved / Pending Payment' | 'Draft'>(
    existingSettlement?.status || 'Settled / Paid'
  );
  const [approvedBy, setApprovedBy] = useState<string>(
    existingSettlement?.approvedBy ? existingSettlement.approvedBy.replace(/\s*\([^)]*\)/g, '').trim() : configuredLeaveGm
  );
  const [reviewedBy, setReviewedBy] = useState<string>(
    existingSettlement?.reviewedBy || configuredLeaveHr
  );
  const [preparedBy, setPreparedBy] = useState<string>(
    existingSettlement?.preparedBy && !/tariq/i.test(existingSettlement.preparedBy) 
      ? existingSettlement.preparedBy 
      : configuredLeavePrep
  );
  const [notes, setNotes] = useState<string>(
    existingSettlement?.notes || ''
  );
  const [voucherNumber, setVoucherNumber] = useState<string>(
    existingSettlement?.voucherNumber || ''
  );

  // Search filter inside employee dropdown
  const [empSearch, setEmpSearch] = useState('');

  // Selected Employee object
  const selectedEmp = useMemo(() => {
    return employees.find(e => e.id === selectedEmpId) || employees[0];
  }, [employees, selectedEmpId]);

  // Sync bank details when employee changes
  useEffect(() => {
    if (selectedEmp && !existingSettlement) {
      setBankName(selectedEmp.bankName || (selectedEmp.category?.includes('Worker') ? 'Ipay' : 'Qatar National Bank (QNB)'));
      setIban(selectedEmp.iban || '');
    }
  }, [selectedEmp, existingSettlement]);

  // If linked to a leave request, sync dates
  useEffect(() => {
    if (linkedLeaveRequestId) {
      const req = leaveRequests.find(r => r.id === linkedLeaveRequestId);
      if (req) {
        if (!existingSettlement) {
          setLeaveStartDate(req.startDate);
          setLeaveEndDate(req.endDate);
          setSettledDays(req.days);
          if (req.ticketRequired) {
            setTicketAllowanceQAR(1200);
          }
        }
      }
    }
  }, [linkedLeaveRequestId, leaveRequests, existingSettlement]);

  // Calculate Accrual and Balances
  const currentAccrual = useMemo(() => {
    if (!selectedEmp) return null;
    return calculateAccruedLeave(selectedEmp);
  }, [selectedEmp, calculateAccruedLeave]);

  // Accrual as of Settlement Date (for backdated historical records)
  const asOfSettlementAccrual = useMemo(() => {
    if (!selectedEmp) return null;
    return calculateAccruedLeave(selectedEmp, settlementDate);
  }, [selectedEmp, settlementDate, calculateAccruedLeave]);

  const isBackdated = useMemo(() => {
    return settlementDate < todayStr;
  }, [settlementDate, todayStr]);

  // Current existing settled days for this employee excluding the one being edited
  const previouslySettledDays = useMemo(() => {
    if (!selectedEmp) return 0;
    return leaveSalarySettlements
      .filter(s => s.employeeId === selectedEmp.id && s.id !== existingSettlement?.id && (s.status === 'Settled / Paid' || s.status === 'Approved / Pending Payment'))
      .reduce((sum, s) => sum + (s.settledDays || 0), 0);
  }, [leaveSalarySettlements, selectedEmp, existingSettlement]);

  // Balance calculations
  const totalAccruedDays = currentAccrual?.totalAccruedDays || 0;
  const systemTakenDays = currentAccrual?.takenDays || 0;
  const manualTakenDays = currentAccrual?.manualTakenDays || 0;
  
  // Available balance before this transaction
  const balanceBeforeSettlement = Math.max(
    0, 
    Math.round((totalAccruedDays - (previouslySettledDays + systemTakenDays + manualTakenDays)) * 10) / 10
  );

  // Balance remaining after this transaction
  const balanceAfterSettlement = Math.round((balanceBeforeSettlement - settledDays) * 10) / 10;

  // Monthly Salary Amount based on basis
  const monthlySalaryAmount = useMemo(() => {
    if (customMonthlySalary !== null && customMonthlySalary > 0) {
      return customMonthlySalary;
    }
    if (!selectedEmp) return 0;
    if (salaryBasis === 'Basic Salary') {
      return selectedEmp.basicSalary || 0;
    }
    if (salaryBasis === 'Basic + Housing') {
      return (selectedEmp.basicSalary || 0) + (selectedEmp.housingAllowance || 0);
    }
    // Gross Salary (Standard for Qatar Labour Law vacation salary)
    return selectedEmp.grossSalary || (selectedEmp.basicSalary + (selectedEmp.housingAllowance || 0) + (selectedEmp.foodAllowance || 0) + (selectedEmp.transportAllowance || 0));
  }, [customMonthlySalary, selectedEmp, salaryBasis]);

  // Daily Rate = Monthly / 30
  const dailyRate = useMemo(() => {
    return Math.round((monthlySalaryAmount / 30) * 100) / 100;
  }, [monthlySalaryAmount]);

  // Leave Salary Subtotal (Rounded off to nearest value Up/Down)
  const leaveSalaryAmount = useMemo(() => {
    return Math.round(settledDays * dailyRate);
  }, [settledDays, dailyRate]);

  // Net Payable QAR (Rounded off to nearest value Up/Down)
  const netPayableQAR = useMemo(() => {
    const net = leaveSalaryAmount + (ticketAllowanceQAR || 0) + (otherAllowanceQAR || 0) - (deductionsQAR || 0);
    return Math.max(0, Math.round(net));
  }, [leaveSalaryAmount, ticketAllowanceQAR, otherAllowanceQAR, deductionsQAR]);

  // Filtered employees for search
  const filteredEmployees = useMemo(() => {
    if (!empSearch.trim()) return employees;
    const q = empSearch.toLowerCase();
    return employees.filter(e => 
      e.name.toLowerCase().includes(q) || 
      e.empNo.toLowerCase().includes(q) ||
      (e.qid && e.qid.includes(q)) ||
      (e.designation && e.designation.toLowerCase().includes(q)) ||
      (e.department && e.department.toLowerCase().includes(q))
    );
  }, [employees, empSearch]);

  // Approved leave requests for the selected employee
  const employeeLeaveRequests = useMemo(() => {
    if (!selectedEmp) return [];
    return leaveRequests.filter(r => r.employeeId === selectedEmp.id);
  }, [leaveRequests, selectedEmp]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmp) return;

    const payload = {
      voucherNumber: voucherNumber || undefined,
      employeeId: selectedEmp.id,
      employeeName: selectedEmp.name,
      empNo: selectedEmp.empNo,
      qid: selectedEmp.qid,
      department: selectedEmp.department,
      designation: selectedEmp.designation,
      doj: selectedEmp.doj,
      settlementDate,
      leaveStartDate: leaveStartDate || undefined,
      leaveEndDate: leaveEndDate || undefined,
      leaveRequestId: linkedLeaveRequestId || undefined,
      serviceYearsFormatted: currentAccrual?.serviceYearsFormatted || '',
      totalAccruedDays,
      previouslySettledDays,
      balanceBeforeSettlement,
      settledDays,
      balanceAfterSettlement,
      salaryBasis,
      monthlySalaryAmount,
      dailyRate,
      leaveSalaryAmount,
      ticketAllowanceQAR,
      otherAllowanceQAR,
      deductionsQAR,
      netPayableQAR,
      paymentMethod,
      bankName: bankName || selectedEmp.bankName,
      iban: iban || selectedEmp.iban,
      paymentReference: paymentReference || undefined,
      status,
      approvedBy: approvedBy ? approvedBy.replace(/\s*\([^)]*\)/g, '').trim() : configuredLeaveGm,
      reviewedBy: reviewedBy || configuredLeaveHr,
      preparedBy: (preparedBy && !/tariq/i.test(preparedBy)) 
        ? preparedBy 
        : configuredLeavePrep,
      notes: notes || undefined,
      isHistoricalBackdated: isBackdated
    };

    if (existingSettlement) {
      updateLeaveSalarySettlement(existingSettlement.id, payload);
    } else {
      addLeaveSalarySettlement(payload);
    }

    onClose();
  };

  if (!isOpen) return null;

  if (!canViewSalary(currentRole, currentUser)) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
        <div className="bg-slate-900 border border-amber-500/30 w-full max-w-md rounded-2xl p-6 text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-100">Confidential Financial Information</h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Leave salary settlements are strictly restricted to HR / HR Manager, General Manager, Super Admin, and Management.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700 w-full max-w-4xl rounded-2xl shadow-2xl overflow-hidden my-6 max-h-[92vh] flex flex-col">
        
        {/* HEADER */}
        <div className="bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 border-b border-slate-800 p-5 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className={`p-2.5 rounded-xl border ${isBackdated ? 'bg-amber-500/10 border-amber-500/30 text-amber-400' : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'}`}>
              <DollarSign className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-lg font-bold text-slate-100">
                  {existingSettlement ? 'Edit Leave Salary Settlement' : 'Settle Leave Salary & Encashment'}
                </h2>
                {isBackdated && (
                  <span className="bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold px-2 py-0.5 rounded-full flex items-center gap-1">
                    <History className="w-3 h-3" />
                    <span>EARLIER DATE RECORD</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Qatar Labour Law Article 79 statutory vacation salary settlement and balance leave deduction
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-xl transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* MODAL BODY */}
        <form onSubmit={handleSubmit} className="overflow-y-auto p-6 space-y-6 flex-1 text-sm text-slate-300">
          
          {/* BACKDATED HISTORICAL BANNER */}
          {isBackdated ? (
            <div className="bg-amber-950/40 border border-amber-500/40 rounded-xl p-3.5 flex items-start space-x-3 text-amber-200">
              <History className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs">
                <span className="font-bold text-amber-300">Historical / Earlier Date Entry Active: </span>
                You are logging a settlement settled on <span className="font-bold underline">{settlementDate}</span>. 
                The system will record this past financial transaction, deduct the settled days from the employee's leave balance, and keep the audit ledger intact.
              </div>
            </div>
          ) : (
            <div className="bg-blue-950/30 border border-blue-500/30 rounded-xl p-3.5 flex items-start space-x-3 text-blue-200">
              <Info className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
              <div className="text-xs">
                <span className="font-bold text-blue-300">Statutory Leave Salary Rule: </span>
                Leave Salary is computed on <span className="font-bold text-amber-300">Basic Wages</span> (Basic Salary ÷ 30 days × Leave Days) per statutory payroll regulations and Article 79 of Qatar Labour Law.
              </div>
            </div>
          )}

          {/* SECTION 1: EMPLOYEE SELECTION & DETAILS */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-4">
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-2">
              <User className="w-4 h-4 text-amber-400" />
              <span>1. Beneficiary Employee Details</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Select Employee <span className="text-rose-400">*</span>
                </label>
                <div className="space-y-2">
                  <input
                    type="text"
                    placeholder="Search name, Emp No, QID, or designation..."
                    value={empSearch}
                    onChange={(e) => setEmpSearch(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2 focus:ring-1 focus:ring-amber-500 outline-none"
                  />
                  <select
                    value={selectedEmpId}
                    onChange={(e) => {
                      setSelectedEmpId(e.target.value);
                      setCustomMonthlySalary(null);
                    }}
                    disabled={!!existingSettlement}
                    className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2.5 focus:ring-1 focus:ring-amber-500 outline-none"
                  >
                    {filteredEmployees.map(emp => (
                      <option key={emp.id} value={emp.id}>
                        [{emp.empNo}] {emp.name} — {emp.designation} ({emp.department})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Employee Summary Card */}
              {selectedEmp && (
                <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-3 text-xs space-y-2">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                    <div>
                      <div className="font-bold text-slate-100">{selectedEmp.name}</div>
                      <div className="text-[11px] text-slate-400">{selectedEmp.designation} • {selectedEmp.department}</div>
                    </div>
                    <span className="bg-slate-800 text-amber-400 font-mono px-2 py-0.5 rounded text-[11px] font-bold">
                      EMP #{selectedEmp.empNo}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-slate-500">Date of Joining:</span>{' '}
                      <span className="text-slate-300 font-medium">{selectedEmp.doj || 'N/A'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Service Tenure:</span>{' '}
                      <span className="text-emerald-400 font-bold">{currentAccrual?.serviceYearsFormatted || '0 yrs'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Basic Salary:</span>{' '}
                      <span className="text-slate-200 font-medium">QAR {selectedEmp.basicSalary?.toLocaleString()}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Gross Salary:</span>{' '}
                      <span className="text-slate-200 font-bold">QAR {selectedEmp.grossSalary?.toLocaleString()}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">QID Number:</span>{' '}
                      <span className="font-mono text-slate-300">{selectedEmp.qid || 'N/A'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Bank / IBAN:</span>{' '}
                      <span className="text-slate-300 font-medium">{selectedEmp.bankName || 'Ipay'}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* SECTION 2: SETTLEMENT DATE & HISTORICAL ENTRY CONFIG */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-4">
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-2">
              <Calendar className="w-4 h-4 text-amber-400" />
              <span>2. Settlement Date & Period Configuration</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Settlement / Payment Date <span className="text-rose-400">*</span>
                </label>
                <input
                  type="date"
                  value={settlementDate}
                  onChange={(e) => setSettlementDate(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2.5 focus:ring-1 focus:ring-amber-500 outline-none"
                  required
                />
                {/* Date Quick Presets */}
                <div className="flex flex-wrap gap-1 mt-1.5">
                  <button
                    type="button"
                    onClick={() => setSettlementDate(todayStr)}
                    className="text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-300 px-2 py-0.5 rounded"
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettlementDate('2026-06-30')}
                    className="text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-300 px-2 py-0.5 rounded"
                  >
                    Jun 2026
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettlementDate('2026-01-15')}
                    className="text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-300 px-2 py-0.5 rounded"
                  >
                    Jan 2026
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettlementDate('2025-10-15')}
                    className="text-[10px] bg-amber-500/20 text-amber-300 hover:bg-amber-500/30 px-2 py-0.5 rounded font-bold"
                  >
                    2025 (Earlier Date)
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Leave Period (Start - End) <span className="text-slate-500">(Optional)</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={leaveStartDate}
                    onChange={(e) => setLeaveStartDate(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-2 py-2 focus:ring-1 focus:ring-amber-500 outline-none"
                    placeholder="Start"
                  />
                  <input
                    type="date"
                    value={leaveEndDate}
                    onChange={(e) => setLeaveEndDate(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-2 py-2 focus:ring-1 focus:ring-amber-500 outline-none"
                    placeholder="End"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Link Approved Leave Request <span className="text-slate-500">(Optional)</span>
                </label>
                <select
                  value={linkedLeaveRequestId}
                  onChange={(e) => setLinkedLeaveRequestId(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2.5 focus:ring-1 focus:ring-amber-500 outline-none"
                >
                  <option value="">-- No Direct Link (Direct Encashment / Settlement) --</option>
                  {employeeLeaveRequests.map(req => (
                    <option key={req.id} value={req.id}>
                      {req.leaveType} ({req.startDate} to {req.endDate}) • {req.days} days [{req.status}]
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* SECTION 3: ACCRUAL & LEAVE BALANCE LEDGER */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-4">
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Calculator className="w-4 h-4 text-amber-400" />
                <span>3. Leave Accrual & Balance Deduction Ledger</span>
              </div>
              <span className="text-[11px] text-slate-400 lowercase font-normal">
                entitlement: {currentAccrual?.annualEntitlement || 21} days/yr ({currentAccrual?.monthlyAccrualRate || 1.75} d/mo)
              </span>
            </h3>

            {/* Visual Balance Progression Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 text-center">
                <span className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1">Total Accrued</span>
                <span className="text-base font-bold text-cyan-400">{totalAccruedDays}</span>
                <span className="text-[10px] text-slate-500 block">days since join</span>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 text-center">
                <span className="text-[10px] text-slate-400 uppercase tracking-wider block mb-1">Prior Settled/Taken</span>
                <span className="text-base font-bold text-slate-300">
                  {previouslySettledDays + systemTakenDays + manualTakenDays}
                </span>
                <span className="text-[10px] text-slate-500 block">
                  ({previouslySettledDays} settled + {systemTakenDays + manualTakenDays} taken)
                </span>
              </div>

              <div className="bg-slate-900 border border-amber-500/30 rounded-xl p-3 text-center bg-amber-500/5">
                <span className="text-[10px] text-amber-400 uppercase tracking-wider block mb-1">Balance Before</span>
                <span className="text-base font-bold text-amber-300">{balanceBeforeSettlement}</span>
                <span className="text-[10px] text-amber-400/70 block">days available</span>
              </div>

              <div className={`border rounded-xl p-3 text-center ${
                balanceAfterSettlement < 0 
                  ? 'bg-rose-500/10 border-rose-500/40 text-rose-400' 
                  : balanceAfterSettlement === 0 
                    ? 'bg-amber-500/10 border-amber-500/40 text-amber-300' 
                    : 'bg-emerald-500/10 border-emerald-500/40 text-emerald-400'
              }`}>
                <span className="text-[10px] uppercase tracking-wider block mb-1 font-bold">Balance After</span>
                <span className="text-lg font-bold">
                  {balanceAfterSettlement}
                </span>
                <span className="text-[10px] opacity-80 block">remaining days</span>
              </div>
            </div>

            {/* Days Input and Presets */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <label className="block text-xs font-bold text-slate-200">
                  Leave Days to Settle / Encash <span className="text-rose-400">*</span>
                </label>
                <div className="flex items-center space-x-2">
                  <input
                    type="number"
                    step="0.5"
                    min="0.5"
                    max="120"
                    value={settledDays}
                    onChange={(e) => setSettledDays(Math.max(0.5, parseFloat(e.target.value) || 0))}
                    className="w-28 bg-slate-950 border border-slate-700 text-sm font-bold text-amber-300 rounded-lg px-3 py-2 focus:ring-1 focus:ring-amber-500 outline-none text-center"
                    required
                  />
                  <span className="text-xs font-semibold text-slate-400">Days</span>
                </div>
              </div>

              {/* Quick Preset Buttons */}
              <div className="space-y-1">
                <span className="text-[10px] text-slate-400 font-semibold block">Quick Selection:</span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSettledDays(balanceBeforeSettlement > 0 ? balanceBeforeSettlement : 21)}
                    className="text-xs bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30 px-2.5 py-1 rounded-lg font-bold transition"
                  >
                    Full Balance ({balanceBeforeSettlement} d)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettledDays(21)}
                    className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 py-1 rounded-lg font-medium transition"
                  >
                    21 Days (1 Year)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettledDays(14)}
                    className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 py-1 rounded-lg font-medium transition"
                  >
                    14 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettledDays(28)}
                    className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 py-1 rounded-lg font-medium transition"
                  >
                    28 Days
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettledDays(30)}
                    className="text-xs bg-slate-800 hover:bg-slate-700 text-slate-200 px-2.5 py-1 rounded-lg font-medium transition"
                  >
                    30 Days (1 Mo)
                  </button>
                </div>
              </div>
            </div>

            {settledDays > balanceBeforeSettlement && (
              <div className="bg-rose-950/40 border border-rose-500/40 rounded-xl p-3 flex items-center space-x-2 text-rose-300 text-xs">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>
                  Notice: Settling <span className="font-bold">{settledDays} days</span> exceeds the current accrued balance of <span className="font-bold">{balanceBeforeSettlement} days</span>. This will result in an advance/negative leave balance of {balanceAfterSettlement} days.
                </span>
              </div>
            )}
          </div>

          {/* SECTION 4: FINANCIAL COMPUTATION & ALLOWANCES */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-4">
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <CreditCard className="w-4 h-4 text-amber-400" />
                <span>4. Financial Calculation (Article 79 Wage Computation)</span>
              </div>
              <span className="text-[11px] text-slate-400">Daily Wage = Monthly Salary ÷ 30</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Salary Calculation Basis
                </label>
                <select
                  value={salaryBasis}
                  onChange={(e) => {
                    setSalaryBasis(e.target.value as any);
                    setCustomMonthlySalary(null);
                  }}
                  className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2.5 focus:ring-1 focus:ring-amber-500 outline-none"
                >
                  <option value="Basic Salary">Basic Salary (Basic Wages - Qatar Law)</option>
                  <option value="Gross Salary">Gross Salary (Basic + Allowances)</option>
                  <option value="Basic + Housing">Basic + Housing Allowance</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Monthly Wage (QAR)
                </label>
                <input
                  type="number"
                  value={monthlySalaryAmount}
                  onChange={(e) => setCustomMonthlySalary(parseFloat(e.target.value) || 0)}
                  className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2.5 focus:ring-1 focus:ring-amber-500 outline-none font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Computed Daily Rate
                </label>
                <div className="w-full bg-slate-900/90 border border-slate-800 text-xs text-amber-300 rounded-lg px-3 py-2.5 font-mono font-bold flex items-center justify-between">
                  <span>QAR {dailyRate.toFixed(2)}</span>
                  <span className="text-[10px] text-slate-500">/ day</span>
                </div>
              </div>
            </div>

            {/* Allowances & Deductions Row */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-800/80">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1 flex items-center space-x-1">
                  <Plane className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Air Ticket Allowance (QAR)</span>
                </label>
                <input
                  type="number"
                  min="0"
                  value={ticketAllowanceQAR}
                  onChange={(e) => setTicketAllowanceQAR(Math.max(0, parseFloat(e.target.value) || 0))}
                  placeholder="0"
                  className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2 focus:ring-1 focus:ring-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Other Allowances (QAR)
                </label>
                <input
                  type="number"
                  min="0"
                  value={otherAllowanceQAR}
                  onChange={(e) => setOtherAllowanceQAR(Math.max(0, parseFloat(e.target.value) || 0))}
                  placeholder="0"
                  className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2 focus:ring-1 focus:ring-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1 text-rose-300">
                  Deductions / Advance Recovery (QAR)
                </label>
                <input
                  type="number"
                  min="0"
                  value={deductionsQAR}
                  onChange={(e) => setDeductionsQAR(Math.max(0, parseFloat(e.target.value) || 0))}
                  placeholder="0"
                  className="w-full bg-slate-900 border border-slate-700 text-xs text-rose-300 rounded-lg px-3 py-2 focus:ring-1 focus:ring-rose-500 outline-none font-medium"
                />
              </div>
            </div>

            {/* Financial Summary Highlight Card */}
            <div className="bg-gradient-to-r from-slate-900 via-slate-850 to-slate-900 border border-amber-500/30 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="text-xs space-y-1 text-slate-300">
                <div>
                  <span className="text-slate-400">Leave Salary:</span>{' '}
                  <span className="font-mono text-slate-200 font-bold">{settledDays} days × QAR {dailyRate.toFixed(2)} = QAR {leaveSalaryAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                  <span className="ml-2 text-[10px] text-amber-400/80 font-medium">(Rounded)</span>
                </div>
                {(ticketAllowanceQAR > 0 || otherAllowanceQAR > 0 || deductionsQAR > 0) && (
                  <div className="text-[11px] text-slate-400">
                    Additions: +QAR {(ticketAllowanceQAR + otherAllowanceQAR).toLocaleString()} | Deductions: -QAR {deductionsQAR.toLocaleString()}
                  </div>
                )}
              </div>

              <div className="text-right shrink-0">
                <span className="text-[11px] text-amber-400 font-bold uppercase tracking-wider block">Net Payable Amount (Rounded)</span>
                <span className="text-2xl font-black text-amber-300 font-mono">
                  QAR {netPayableQAR.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>

          {/* SECTION 5: PAYMENT DISBURSAL & AUDIT */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-4">
            <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-2">
              <ShieldCheck className="w-4 h-4 text-amber-400" />
              <span>5. Disbursal Method, Reference & Approval</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Payment Method
                </label>
                <select
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value as any)}
                  className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2.5 focus:ring-1 focus:ring-amber-500 outline-none font-medium"
                >
                  <option value="Bank Transfer (WPS/SIF)">Bank Transfer (WPS / SIF Direct)</option>
                  <option value="Cash Voucher">Cash Voucher</option>
                  <option value="Cheque">Company Cheque</option>
                  <option value="Payroll Addition">Direct Payroll Addition</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Bank Name
                </label>
                <input
                  type="text"
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  placeholder="e.g. Ipay or QNB"
                  className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2.5 focus:ring-1 focus:ring-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Payment Reference / Transfer ID
                </label>
                <input
                  type="text"
                  value={paymentReference}
                  onChange={(e) => setPaymentReference(e.target.value)}
                  placeholder="e.g. SIF-2026-088 or Cheque #12455"
                  className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2.5 focus:ring-1 focus:ring-amber-500 outline-none font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Settlement Status
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as any)}
                  className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2.5 focus:ring-1 focus:ring-amber-500 outline-none font-bold"
                >
                  <option value="Settled / Paid">Settled / Paid (Immediate)</option>
                  <option value="Approved / Pending Payment">Approved / Pending Payment</option>
                  <option value="Draft">Draft</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Prepared By (Payroll Officer)
                </label>
                <input
                  type="text"
                  value={preparedBy}
                  onChange={(e) => setPreparedBy(e.target.value)}
                  placeholder="Payroll Officer"
                  className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2.5 focus:ring-1 focus:ring-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Reviewed By (HR Manager)
                </label>
                <input
                  type="text"
                  value={reviewedBy}
                  onChange={(e) => setReviewedBy(e.target.value)}
                  placeholder="HR Manager"
                  className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2.5 focus:ring-1 focus:ring-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Approved By: General Manager
                </label>
                <input
                  type="text"
                  value={approvedBy}
                  onChange={(e) => setApprovedBy(e.target.value)}
                  placeholder="General Manager"
                  className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2.5 focus:ring-1 focus:ring-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Voucher / Batch # <span className="text-slate-500">(Auto-generated if empty)</span>
                </label>
                <input
                  type="text"
                  value={voucherNumber}
                  onChange={(e) => setVoucherNumber(e.target.value)}
                  placeholder="e.g. LSS-2026-0005"
                  className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg px-3 py-2.5 focus:ring-1 focus:ring-amber-500 outline-none font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Settlement Notes & Audit Remarks
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Annual leave salary advance prior to vacation travel with flight ticket allowance."
                className="w-full bg-slate-900 border border-slate-700 text-xs text-slate-200 rounded-lg p-3 focus:ring-1 focus:ring-amber-500 outline-none resize-none"
              />
            </div>
          </div>

          {/* FOOTER ACTIONS */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition"
            >
              Cancel
            </button>

            <button
              type="submit"
              className="px-6 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow-lg shadow-amber-500/20"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{existingSettlement ? 'Update Settlement' : isBackdated ? 'Save Historical Settlement Record' : 'Process & Settle Leave Salary'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
