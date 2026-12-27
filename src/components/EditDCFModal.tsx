import React, { useState, useEffect } from 'react';
import {
  X,
  Save,
  FileCheck2,
  User,
  ShieldCheck,
  DollarSign,
  Plus,
  Trash2,
  CheckCircle2,
  Lock,
  Unlock,
  BadgeCheck,
  RefreshCw,
  AlertTriangle
} from 'lucide-react';
import {
  SeparationRequest,
  SeparationType,
  SeparationWorkflowStatus,
  DCFApprovalStage,
  DCFDepartment,
  DCFSignOffStatus,
  DepartmentalClearanceForm,
  SeparationSettlement,
  isHRAuthorizedUser
} from '../types';
import { useHR } from '../context/HRContext';
import { generateInitialDCF, calculateSeparationSettlement } from '../data/separationSeedData';
import { formatQAR } from '../utils/separationPdfGenerator';
import { validateDCFAssetClearance } from '../utils/assetCustodyUtils';

interface EditDCFModalProps {
  isOpen: boolean;
  onClose: () => void;
  separationRequest: SeparationRequest | null;
}

type EditDCFTab = 'particulars' | 'departments' | 'workflow' | 'settlement';

const DEPARTMENTS_ORDER: DCFDepartment[] = ['Site', 'Store/Assets', 'IT', 'Accounts', 'HR'];

export const EditDCFModal: React.FC<EditDCFModalProps> = ({
  isOpen,
  onClose,
  separationRequest
}) => {
  const {
    company,
    employees,
    loans,
    projects,
    departments,
    designations,
    calculateEOSBLiability,
    calculateAccruedLeave,
    updateSeparationRequest,
    assets,
    itemIssuances,
    currentUser,
    currentRole,
    canViewSalary
  } = useHR();

  const [activeTab, setActiveTab] = useState<EditDCFTab>('particulars');
  const [formState, setFormState] = useState<SeparationRequest | null>(null);
  const [auditNote, setAuditNote] = useState('HR full DCF edit & record update.');
  const [formError, setFormError] = useState<string | null>(null);

  const hasHRAccess = isHRAuthorizedUser(currentRole, currentUser);
  const canViewFinancial = canViewSalary(currentRole, currentUser);

  useEffect(() => {
    if (isOpen && separationRequest) {
      const cloned: SeparationRequest = JSON.parse(JSON.stringify(separationRequest));
      if (!cloned.dcf) {
        const emp = employees.find(e => e.id === cloned.employeeId) || ({
          id: cloned.employeeId,
          empNo: cloned.empNo,
          name: cloned.employeeName,
          designation: cloned.designation,
          department: cloned.department,
          project: cloned.project,
          basicSalary: 3500,
          grossSalary: 5500,
          doj: cloned.doj
        } as any);
        cloned.dcf = generateInitialDCF(
          emp,
          `TC/DCF/${new Date().getFullYear()}/001`,
          cloned.actualLastWorkingDay || cloned.proposedLastWorkingDay
        );
      }
      if (!cloned.hrReview) {
        const emp = employees.find(e => e.id === cloned.employeeId || e.empNo === cloned.empNo);
        const lwd = cloned.actualLastWorkingDay || cloned.proposedLastWorkingDay;
        const empForCalc = emp ? { ...emp, doj: cloned.doj || emp.doj, lastWorkingDay: lwd, eosbSettled: false } : undefined;
        const eosbCalc = empForCalc ? calculateEOSBLiability(empForCalc, lwd) : undefined;
        const leaveCalc = empForCalc ? calculateAccruedLeave(empForCalc, lwd) : undefined;
        cloned.hrReview = {
          reviewedBy: currentUser?.name || 'HR Manager',
          date: new Date().toISOString().split('T')[0],
          status: 'Endorsed',
          comments: '',
          eosbEligible: eosbCalc?.isEligible ?? true,
          leaveBalanceDays: cloned.settlement?.unutilizedLeaveDays ?? leaveCalc?.leaveBalance ?? 0,
          serviceTenureText: cloned.settlement?.serviceYearsFormatted || eosbCalc?.serviceYearsFormatted || ''
        };
      }
      if (!cloned.managementApproval) {
        cloned.managementApproval = {
          approvedBy: '',
          date: '',
          status: 'Approved',
          comments: ''
        };
      }
      setFormState(cloned);
      setActiveTab('particulars');
      setAuditNote('HR updated Separation & Departmental Clearance Form (DCF) fields.');
      setFormError(null);
    } else if (!isOpen) {
      setFormState(null);
      setFormError(null);
    }
  }, [isOpen, separationRequest, employees, currentUser]);

  if (!isOpen || !separationRequest || !formState) return null;

  if (!hasHRAccess) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
        <div className="bg-slate-900 border border-amber-500/30 rounded-2xl w-full max-w-md p-6 text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-100">HR Authorization Required</h3>
          <p className="text-xs text-slate-300">
            Full editing of Departmental Clearance Form (DCF) fields is restricted to HR / HR Manager and Super Admin.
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

  const dcf = formState.dcf!;
  const settlement = formState.settlement;
  const assetClearance = validateDCFAssetClearance(
    formState.employeeId,
    formState.empNo,
    assets,
    itemIssuances
  );

  const updateDCF = (patch: Partial<DepartmentalClearanceForm>) => {
    setFormState(prev => (prev && prev.dcf ? { ...prev, dcf: { ...prev.dcf, ...patch } } : prev));
  };

  const updateDCFRowField = (dept: DCFDepartment, field: string, value: any) => {
    setFormError(null);
    if (
      dept === 'Store/Assets' &&
      field === 'status' &&
      (value === 'Cleared' || value === 'Not Applicable') &&
      !assetClearance.canClear
    ) {
      setFormError(assetClearance.blockingMessage);
      return;
    }
    setFormState(prev => {
      if (!prev || !prev.dcf) return prev;
      const rows = { ...prev.dcf.rows };
      rows[dept] = { ...rows[dept], [field]: value };
      const allCleared = DEPARTMENTS_ORDER.every(
        d => rows[d]?.status === 'Cleared' || rows[d]?.status === 'Not Applicable'
      );
      return {
        ...prev,
        dcf: {
          ...prev.dcf,
          rows,
          allCleared,
          clearedDate: allCleared ? prev.dcf.clearedDate || new Date().toISOString().split('T')[0] : undefined
        }
      };
    });
  };

  const updateChecklistItem = (dept: DCFDepartment, itemIdx: number, field: 'label' | 'checked', value: string | boolean) => {
    setFormState(prev => {
      if (!prev || !prev.dcf) return prev;
      const rows = { ...prev.dcf.rows };
      const row = rows[dept];
      const checklist = [...(row.checklist || [])];
      checklist[itemIdx] = { ...checklist[itemIdx], [field]: value };
      rows[dept] = { ...row, checklist };
      return { ...prev, dcf: { ...prev.dcf, rows } };
    });
  };

  const addChecklistItem = (dept: DCFDepartment) => {
    setFormState(prev => {
      if (!prev || !prev.dcf) return prev;
      const rows = { ...prev.dcf.rows };
      const row = rows[dept];
      const checklist = [
        ...(row.checklist || []),
        { id: `${dept.toLowerCase()}-${Date.now()}`, label: 'New clearance item', checked: false }
      ];
      rows[dept] = { ...row, checklist };
      return { ...prev, dcf: { ...prev.dcf, rows } };
    });
  };

  const removeChecklistItem = (dept: DCFDepartment, itemIdx: number) => {
    setFormState(prev => {
      if (!prev || !prev.dcf) return prev;
      const rows = { ...prev.dcf.rows };
      const row = rows[dept];
      const checklist = (row.checklist || []).filter((_, i) => i !== itemIdx);
      rows[dept] = { ...row, checklist };
      return { ...prev, dcf: { ...prev.dcf, rows } };
    });
  };

  const handleMarkAllDepartmentsCleared = () => {
    const todayStr = new Date().toISOString().split('T')[0];
    if (!assetClearance.canClear) {
      setFormError(assetClearance.blockingMessage);
    } else {
      setFormError(null);
    }
    setFormState(prev => {
      if (!prev || !prev.dcf) return prev;
      const rows = { ...prev.dcf.rows };
      DEPARTMENTS_ORDER.forEach(dept => {
        const existing = rows[dept];
        if (dept === 'Store/Assets' && !assetClearance.canClear) {
          rows[dept] = {
            ...existing,
            status: 'Hold',
            remarks: assetClearance.blockingMessage
          };
          return;
        }
        rows[dept] = {
          ...existing,
          status: 'Cleared',
          date: existing.date || todayStr,
          signatoryName: existing.signatoryName || currentUser?.name || 'HR Verified',
          signatoryRole: existing.signatoryRole || `${dept} Signatory`,
          checklist: (existing.checklist || []).map(it => ({ ...it, checked: true }))
        };
      });
      const allCleared = DEPARTMENTS_ORDER.every(
        d => rows[d]?.status === 'Cleared' || rows[d]?.status === 'Not Applicable'
      );
      return {
        ...prev,
        dcf: {
          ...prev.dcf,
          rows,
          allCleared,
          clearedDate: allCleared ? (prev.dcf.clearedDate || todayStr) : undefined
        }
      };
    });
  };

  const updateSettlementField = (patch: Partial<SeparationSettlement>) => {
    setFormState(prev => {
      if (!prev || !prev.settlement) return prev;
      const merged = { ...prev.settlement, ...patch };
      const totalGross = Math.round((
        (merged.gratuityAmount || 0) +
        (merged.leaveSalaryAmount || 0) +
        (merged.pendingSalaryAmount || 0) +
        (merged.noticePeriodPay || 0) +
        (merged.airTicketRepatriation || 0) +
        (merged.otherAdditions || 0)
      ) * 100) / 100;
      const totalDeductions = Math.round((
        (merged.deductionsAdvance || 0) +
        (merged.deductionsLoan || 0) +
        (merged.deductionsAssetDamage || 0) +
        (merged.deductionsOther || 0)
      ) * 100) / 100;
      const netPayable = Math.max(0, Math.round((totalGross - totalDeductions) * 100) / 100);
      return {
        ...prev,
        settlement: {
          ...merged,
          totalGrossSettlement: totalGross,
          totalDeductions,
          netPayable
        }
      };
    });
  };

  const handleRecalculateStatutorySettlement = () => {
    const emp = employees.find(e => e.id === formState.employeeId || e.empNo === formState.empNo);
    const baseEmp = emp
      ? {
          ...emp,
          doj: formState.doj || emp.doj,
          basicSalary: formState.settlement?.basicSalary ?? emp.basicSalary
        }
      : ({
          id: formState.employeeId,
          empNo: formState.empNo,
          name: formState.employeeName,
          designation: formState.designation,
          department: formState.department,
          project: formState.project,
          basicSalary: formState.settlement?.basicSalary || 3500,
          grossSalary: formState.settlement?.grossSalary || 5500,
          doj: formState.doj,
          sponsor: company?.name
        } as any);
    const lwd = formState.actualLastWorkingDay || formState.proposedLastWorkingDay;
    const empForLwdCalc = { ...baseEmp, lastWorkingDay: lwd, eosbSettled: false };
    const eosbCalc = calculateEOSBLiability(empForLwdCalc, lwd);
    const leaveCalc = calculateAccruedLeave(empForLwdCalc, lwd);
    const activeLoansTotal = loans
      .filter(l => l.employeeId === baseEmp.id && l.status === 'Active')
      .reduce((sum, l) => sum + (l.remainingBalance || 0), 0);

    const prevSettlement = formState.settlement;
    const recalc = calculateSeparationSettlement(
      baseEmp,
      lwd,
      company,
      leaveCalc.leaveBalance,
      prevSettlement?.pendingSalaryDays ?? 24,
      {
        eosbDetails: eosbCalc,
        loansDeduction: prevSettlement ? prevSettlement.deductionsLoan : activeLoansTotal
      }
    );

    const preservedPendingAmount =
      prevSettlement !== undefined ? prevSettlement.pendingSalaryAmount : recalc.pendingSalaryAmount;
    const preservedTicket =
      prevSettlement !== undefined ? prevSettlement.airTicketRepatriation : recalc.airTicketRepatriation;
    const preservedNotice = prevSettlement?.noticePeriodPay ?? 0;
    const preservedOtherAdd = prevSettlement?.otherAdditions ?? 0;
    const preservedAdvance = prevSettlement?.deductionsAdvance ?? 0;
    const preservedLoan = prevSettlement?.deductionsLoan ?? recalc.deductionsLoan;
    const preservedDamage = prevSettlement?.deductionsAssetDamage ?? 0;
    const preservedOtherDed = prevSettlement?.deductionsOther ?? 0;

    const totalGross = Math.round((
      recalc.gratuityAmount +
      recalc.leaveSalaryAmount +
      preservedPendingAmount +
      preservedNotice +
      preservedTicket +
      preservedOtherAdd
    ) * 100) / 100;

    const totalDeductions = Math.round((
      preservedAdvance +
      preservedLoan +
      preservedDamage +
      preservedOtherDed
    ) * 100) / 100;

    const netPayable = Math.max(0, Math.round((totalGross - totalDeductions) * 100) / 100);

    setFormState(prev =>
      prev
        ? {
            ...prev,
            hrReview: prev.hrReview
              ? {
                  ...prev.hrReview,
                  eosbEligible: eosbCalc.isEligible,
                  leaveBalanceDays: leaveCalc.leaveBalance,
                  serviceTenureText: eosbCalc.serviceYearsFormatted
                }
              : prev.hrReview,
            settlement: {
              ...recalc,
              pendingSalaryAmount: preservedPendingAmount,
              airTicketRepatriation: preservedTicket,
              noticePeriodPay: preservedNotice,
              otherAdditions: preservedOtherAdd,
              otherAdditionsReason: prevSettlement?.otherAdditionsReason,
              deductionsAdvance: preservedAdvance,
              deductionsLoan: preservedLoan,
              deductionsAssetDamage: preservedDamage,
              deductionsOther: preservedOtherDed,
              deductionsOtherReason: prevSettlement?.deductionsOtherReason,
              totalGrossSettlement: totalGross,
              totalDeductions,
              netPayable,
              isLocked: prevSettlement?.isLocked ?? recalc.isLocked,
              settlementStatus: prevSettlement?.settlementStatus ?? recalc.settlementStatus,
              isPaid: prevSettlement?.isPaid,
              paidDate: prevSettlement?.paidDate,
              paidBy: prevSettlement?.paidBy,
              disbursedBy: prevSettlement?.disbursedBy,
              disbursedDate: prevSettlement?.disbursedDate,
              disbursementMethod: prevSettlement?.disbursementMethod,
              paymentReference: prevSettlement?.paymentReference,
              settlementNotes: prevSettlement?.settlementNotes,
              calculationBasisDate: lwd,
              isManuallyAdjusted: false
            }
          }
        : prev
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState) return;

    const cleanMgmtApproval =
      formState.managementApproval && (formState.managementApproval.approvedBy || formState.managementApproval.comments || formState.managementApproval.date)
        ? formState.managementApproval
        : separationRequest.managementApproval;

    // Auto-sync Gratuity Engine values if DOJ or Last Working Day changed and settlement wasn't manually overridden
    let finalSettlement = formState.settlement;
    let finalHrReview = formState.hrReview;
    const prevLwd = separationRequest.actualLastWorkingDay || separationRequest.proposedLastWorkingDay;
    const nextLwd = formState.actualLastWorkingDay || formState.proposedLastWorkingDay;
    const datesChanged = formState.doj !== separationRequest.doj || nextLwd !== prevLwd;

    if (
      canViewFinancial &&
      finalSettlement &&
      datesChanged &&
      !finalSettlement.isManuallyAdjusted &&
      !finalSettlement.isPaid &&
      finalSettlement.settlementStatus !== 'Disbursed'
    ) {
      const emp = employees.find(e => e.id === formState.employeeId || e.empNo === formState.empNo);
      const baseEmp = emp
        ? { ...emp, doj: formState.doj || emp.doj, basicSalary: finalSettlement.basicSalary ?? emp.basicSalary, lastWorkingDay: nextLwd, eosbSettled: false }
        : ({ ...formState, lastWorkingDay: nextLwd, eosbSettled: false, basicSalary: finalSettlement.basicSalary, grossSalary: finalSettlement.grossSalary, sponsor: company?.name } as any);
      const eosbCalc = calculateEOSBLiability(baseEmp, nextLwd);
      const leaveCalc = calculateAccruedLeave(baseEmp, nextLwd);
      const leaveSalaryAmount = eosbCalc.isEligible ? eosbCalc.leaveSalaryAccruedQAR : 0;

      const totalGross = Math.round((
        eosbCalc.totalGratuityQAR +
        leaveSalaryAmount +
        (finalSettlement.pendingSalaryAmount || 0) +
        (finalSettlement.noticePeriodPay || 0) +
        (finalSettlement.airTicketRepatriation || 0) +
        (finalSettlement.otherAdditions || 0)
      ) * 100) / 100;
      const totalDeductions = Math.round((
        (finalSettlement.deductionsAdvance || 0) +
        (finalSettlement.deductionsLoan || 0) +
        (finalSettlement.deductionsAssetDamage || 0) +
        (finalSettlement.deductionsOther || 0)
      ) * 100) / 100;

      finalSettlement = {
        ...finalSettlement,
        dailyBasicSalary: eosbCalc.dailyBasicSalary || finalSettlement.dailyBasicSalary,
        serviceDays: eosbCalc.serviceDays,
        serviceYearsFormatted: eosbCalc.serviceYearsFormatted,
        completedYearsDecimal: eosbCalc.totalYearsDecimal,
        gratuityDays: eosbCalc.gratuityDays,
        gratuityAmount: eosbCalc.totalGratuityQAR,
        unutilizedLeaveDays: leaveCalc.leaveBalance,
        leaveSalaryAmount,
        totalGrossSettlement: totalGross,
        totalDeductions,
        netPayable: Math.max(0, Math.round((totalGross - totalDeductions) * 100) / 100),
        calculationBasisDate: nextLwd
      };
      if (finalHrReview) {
        finalHrReview = {
          ...finalHrReview,
          eosbEligible: eosbCalc.isEligible,
          leaveBalanceDays: leaveCalc.leaveBalance,
          serviceTenureText: eosbCalc.serviceYearsFormatted
        };
      }
    }

    const res = updateSeparationRequest(
      separationRequest.id,
      {
        refNo: formState.refNo,
        requestType: formState.requestType,
        employeeId: formState.employeeId,
        empNo: formState.empNo,
        employeeName: formState.employeeName,
        designation: formState.designation,
        department: formState.department,
        project: formState.project,
        qid: formState.qid,
        doj: formState.doj,
        reason: formState.reason,
        detailedNotes: formState.detailedNotes,
        submissionDate: formState.submissionDate,
        noticeDate: formState.noticeDate,
        proposedLastWorkingDay: formState.proposedLastWorkingDay,
        actualLastWorkingDay: formState.actualLastWorkingDay,
        noticePeriodDays: Number(formState.noticePeriodDays) || 0,
        waiveNoticePeriod: Boolean(formState.waiveNoticePeriod),
        status: formState.status,
        currentApprovalStage: formState.currentApprovalStage,
        pendingApproverRole: formState.pendingApproverRole,
        completedDate: formState.completedDate,
        returnedReason: formState.returnedReason,
        submittedBy: formState.submittedBy,
        hrReview: finalHrReview,
        managementApproval: cleanMgmtApproval,
        dcf: formState.dcf,
        settlement: canViewFinancial ? finalSettlement : separationRequest.settlement
      },
      auditNote.trim() || 'HR edited Separation & DCF fields.'
    );

    if (res && !res.ok) {
      setFormError(res.message || 'Cannot save cleared DCF until all issued vehicles and assets are returned.');
      return;
    }

    onClose();
  };

  const uniqueProjects = Array.from(new Set(['General Site Operations', ...(projects || []).map(p => p.name)]));
  const uniqueDepts = Array.from(new Set([...(departments || []).map(d => d.name), formState.department].filter(Boolean)));
  const uniqueDesignations = Array.from(new Set([...(designations || []).map(d => d.title), formState.designation].filter(Boolean)));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-5xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden my-4">

        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800 bg-slate-950/70 shrink-0">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl border bg-cyan-500/10 border-cyan-500/30 text-cyan-400">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <h2 className="text-base sm:text-lg font-bold text-slate-100">
                  Edit DCF & Separation Record (All Fields)
                </h2>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-cyan-950/80 text-cyan-300 border border-cyan-800">
                  {formState.refNo}
                </span>
                <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-emerald-950/80 text-emerald-300 border border-emerald-800">
                  {dcf.dcfNumber}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                HR Full Editor • {formState.employeeName} (#{formState.empNo}) • Changes sync immediately to Cloud Firestore
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-slate-950/50 border-b border-slate-800 px-5 pt-3 flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('particulars')}
            className={`px-3.5 py-2 rounded-t-xl text-xs font-bold flex items-center space-x-1.5 border-b-2 transition ${
              activeTab === 'particulars'
                ? 'text-cyan-300 border-cyan-400 bg-slate-900'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>1. Employee & Exit Particulars</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('departments')}
            className={`px-3.5 py-2 rounded-t-xl text-xs font-bold flex items-center space-x-1.5 border-b-2 transition ${
              activeTab === 'departments'
                ? 'text-cyan-300 border-cyan-400 bg-slate-900'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            <FileCheck2 className="w-3.5 h-3.5" />
            <span>2. 5-Department Clearance & Checklists</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('workflow')}
            className={`px-3.5 py-2 rounded-t-xl text-xs font-bold flex items-center space-x-1.5 border-b-2 transition ${
              activeTab === 'workflow'
                ? 'text-cyan-300 border-cyan-400 bg-slate-900'
                : 'text-slate-400 border-transparent hover:text-slate-200'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>3. Workflow Stage & HR/GM Reviews</span>
          </button>

          {canViewFinancial && settlement && (
            <button
              type="button"
              onClick={() => setActiveTab('settlement')}
              className={`px-3.5 py-2 rounded-t-xl text-xs font-bold flex items-center space-x-1.5 border-b-2 transition ${
                activeTab === 'settlement'
                  ? 'text-emerald-300 border-emerald-400 bg-slate-900'
                  : 'text-slate-400 border-transparent hover:text-slate-200'
              }`}
            >
              <DollarSign className="w-3.5 h-3.5" />
              <span>4. Final Settlement & Paid Status</span>
            </button>
          )}
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs">

            {/* TAB 1: Employee & Exit Particulars */}
            {activeTab === 'particulars' && (
              <div className="space-y-5">
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                  <h3 className="font-bold text-cyan-400 uppercase tracking-wider text-[11px]">
                    Document Reference & Separation Type
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Separation Ref No</label>
                      <input
                        type="text"
                        value={formState.refNo}
                        onChange={e => setFormState({ ...formState, refNo: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">DCF Number</label>
                      <input
                        type="text"
                        value={dcf.dcfNumber}
                        onChange={e => updateDCF({ dcfNumber: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Separation Type</label>
                      <select
                        value={formState.requestType}
                        onChange={e => setFormState({ ...formState, requestType: e.target.value as SeparationType })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-bold"
                      >
                        <option value="Resignation">Resignation (Voluntary Exit)</option>
                        <option value="Termination">Termination (Involuntary Exit)</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                  <h3 className="font-bold text-cyan-400 uppercase tracking-wider text-[11px]">
                    Employee Identification & Assignment
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Employee Name</label>
                      <input
                        type="text"
                        value={formState.employeeName}
                        onChange={e => setFormState({ ...formState, employeeName: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Badge / Emp No</label>
                      <input
                        type="text"
                        value={formState.empNo}
                        onChange={e => setFormState({ ...formState, empNo: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                        required
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Qatar ID (QID)</label>
                      <input
                        type="text"
                        value={formState.qid}
                        onChange={e => setFormState({ ...formState, qid: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Date of Joining (DOJ)</label>
                      <input
                        type="date"
                        value={formState.doj}
                        onChange={e => setFormState({ ...formState, doj: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Designation</label>
                      <input
                        list="edit-dcf-designations"
                        value={formState.designation}
                        onChange={e => setFormState({ ...formState, designation: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                      />
                      <datalist id="edit-dcf-designations">
                        {uniqueDesignations.map(d => (
                          <option key={d} value={d} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Department</label>
                      <input
                        list="edit-dcf-departments"
                        value={formState.department}
                        onChange={e => setFormState({ ...formState, department: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                      />
                      <datalist id="edit-dcf-departments">
                        {uniqueDepts.map(d => (
                          <option key={d} value={d} />
                        ))}
                      </datalist>
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Project / Site</label>
                      <input
                        list="edit-dcf-projects"
                        value={formState.project}
                        onChange={e => setFormState({ ...formState, project: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                      />
                      <datalist id="edit-dcf-projects">
                        {uniqueProjects.map(p => (
                          <option key={p} value={p} />
                        ))}
                      </datalist>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                  <h3 className="font-bold text-cyan-400 uppercase tracking-wider text-[11px]">
                    Notice Period, Dates & Grounds for Separation
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Submission Date</label>
                      <input
                        type="date"
                        value={formState.submissionDate}
                        onChange={e => setFormState({ ...formState, submissionDate: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Notice Date</label>
                      <input
                        type="date"
                        value={formState.noticeDate}
                        onChange={e => setFormState({ ...formState, noticeDate: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Notice Period (Days)</label>
                      <input
                        type="number"
                        min="0"
                        value={formState.noticePeriodDays}
                        onChange={e => setFormState({ ...formState, noticePeriodDays: parseInt(e.target.value, 10) || 0 })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Proposed LWD</label>
                      <input
                        type="date"
                        value={formState.proposedLastWorkingDay}
                        onChange={e => setFormState({ ...formState, proposedLastWorkingDay: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-rose-300 font-semibold mb-1">Actual Last Working Day</label>
                      <input
                        type="date"
                        value={formState.actualLastWorkingDay || formState.proposedLastWorkingDay}
                        onChange={e => setFormState({ ...formState, actualLastWorkingDay: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-rose-300 font-bold font-mono"
                      />
                    </div>
                  </div>

                  <label className="inline-flex items-center space-x-2 text-slate-300 cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={Boolean(formState.waiveNoticePeriod)}
                      onChange={e => setFormState({ ...formState, waiveNoticePeriod: e.target.checked })}
                      className="rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-0"
                    />
                    <span>Waive Notice Period (Mutual agreement / immediate exit)</span>
                  </label>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Reason for Separation</label>
                    <input
                      type="text"
                      value={formState.reason}
                      onChange={e => setFormState({ ...formState, reason: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                      required
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Detailed Notes / Documentation Remarks</label>
                    <textarea
                      rows={2}
                      value={formState.detailedNotes || ''}
                      onChange={e => setFormState({ ...formState, detailedNotes: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                    />
                  </div>
                </div>

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                  <h3 className="font-bold text-cyan-400 uppercase tracking-wider text-[11px]">
                    Step 1 Submitter Information
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Submitted By Name</label>
                      <input
                        type="text"
                        value={formState.submittedBy?.name || ''}
                        onChange={e => setFormState({ ...formState, submittedBy: { ...formState.submittedBy, name: e.target.value } })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Submitter Role</label>
                      <input
                        type="text"
                        value={formState.submittedBy?.role || ''}
                        onChange={e => setFormState({ ...formState, submittedBy: { ...formState.submittedBy, role: e.target.value } })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Submitted Date</label>
                      <input
                        type="date"
                        value={formState.submittedBy?.date || ''}
                        onChange={e => setFormState({ ...formState, submittedBy: { ...formState.submittedBy, date: e.target.value } })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Site / Submitter Comments</label>
                    <input
                      type="text"
                      value={formState.submittedBy?.comments || ''}
                      onChange={e => setFormState({ ...formState, submittedBy: { ...formState.submittedBy, comments: e.target.value } })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: 5-Department Clearance & Checklists */}
            {activeTab === 'departments' && (
              <div className="space-y-4">
                {!assetClearance.canClear && (
                  <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200 flex items-start space-x-2.5">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="text-rose-300 block">Store/Assets DCF Clearance Blocked — Unreturned Vehicle / Asset In Custody</strong>
                      <span>{assetClearance.blockingMessage}</span>
                    </div>
                  </div>
                )}

                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-cyan-400 uppercase tracking-wider text-[11px]">
                      DCF Header & Clearance Summary
                    </h3>
                    <button
                      type="button"
                      onClick={handleMarkAllDepartmentsCleared}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 font-bold text-[11px] flex items-center space-x-1 transition"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Mark All 5 Departments Cleared</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">DCF Generated Date</label>
                      <input
                        type="date"
                        value={dcf.generatedDate}
                        onChange={e => updateDCF({ generatedDate: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">DCF Cleared Date</label>
                      <input
                        type="date"
                        value={dcf.clearedDate || ''}
                        onChange={e => updateDCF({ clearedDate: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Overall Clearance Status</label>
                      <div className={`px-3 py-2 rounded-lg border font-bold ${dcf.allCleared ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-300' : 'bg-amber-950/30 border-amber-500/30 text-amber-300'}`}>
                        {dcf.allCleared ? 'All 5 Departments Cleared' : 'Clearance In Progress'}
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">Overall DCF Remarks</label>
                    <input
                      type="text"
                      value={dcf.overallRemarks || ''}
                      onChange={e => updateDCF({ overallRemarks: e.target.value })}
                      placeholder="Overall clearance verification summary..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                    />
                  </div>
                </div>

                {/* All 5 Department Rows */}
                {DEPARTMENTS_ORDER.map((dept, dIdx) => {
                  const row = dcf.rows[dept];
                  if (!row) return null;
                  return (
                    <div key={dept} className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2">
                        <div className="flex items-center space-x-2">
                          <span className="w-5 h-5 rounded-full bg-slate-800 text-cyan-300 flex items-center justify-center text-[10px] font-bold">
                            {dIdx + 1}
                          </span>
                          <span className="font-bold text-slate-100 text-sm">{dept} Department</span>
                        </div>
                        <select
                          value={row.status}
                          onChange={e => updateDCFRowField(dept, 'status', e.target.value as DCFSignOffStatus)}
                          className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-200"
                        >
                          <option value="Pending">Pending</option>
                          <option value="Cleared">✓ Cleared</option>
                          <option value="Hold">⚠ Hold</option>
                          <option value="Not Applicable">Not Applicable (N/A)</option>
                        </select>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div>
                          <label className="block text-slate-400 font-semibold mb-1">Department Label</label>
                          <input
                            type="text"
                            value={row.departmentLabel}
                            onChange={e => updateDCFRowField(dept, 'departmentLabel', e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 font-semibold mb-1">Sign-Off Date</label>
                          <input
                            type="date"
                            value={row.date || ''}
                            onChange={e => updateDCFRowField(dept, 'date', e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200 font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 font-semibold mb-1">Signatory Name</label>
                          <input
                            type="text"
                            value={row.signatoryName || ''}
                            onChange={e => updateDCFRowField(dept, 'signatoryName', e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 font-semibold mb-1">Signatory Role / Title</label>
                          <input
                            type="text"
                            value={row.signatoryRole || ''}
                            onChange={e => updateDCFRowField(dept, 'signatoryRole', e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-slate-400 font-semibold mb-1">Department Remarks & Return Audit</label>
                        <input
                          type="text"
                          value={row.remarks || ''}
                          onChange={e => updateDCFRowField(dept, 'remarks', e.target.value)}
                          className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200"
                        />
                      </div>

                      {/* Checklist Items */}
                      <div className="space-y-1.5 bg-slate-900/60 border border-slate-800/80 rounded-lg p-3">
                        <div className="flex items-center justify-between mb-1">
                          <span className="text-[11px] font-bold text-slate-300 uppercase">Handover Checklist Items</span>
                          <button
                            type="button"
                            onClick={() => addChecklistItem(dept)}
                            className="text-[11px] text-cyan-400 hover:text-cyan-300 font-semibold flex items-center space-x-1"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Add Item</span>
                          </button>
                        </div>
                        {(row.checklist || []).map((item, idx) => (
                          <div key={item.id || idx} className="flex items-center space-x-2">
                            <input
                              type="checkbox"
                              checked={item.checked}
                              onChange={e => updateChecklistItem(dept, idx, 'checked', e.target.checked)}
                              className="rounded border-slate-600 bg-slate-950 text-emerald-500 focus:ring-0 shrink-0"
                            />
                            <input
                              type="text"
                              value={item.label}
                              onChange={e => updateChecklistItem(dept, idx, 'label', e.target.value)}
                              className="flex-1 bg-slate-950 border border-slate-800 rounded px-2 py-1 text-xs text-slate-200"
                            />
                            <button
                              type="button"
                              onClick={() => removeChecklistItem(dept, idx)}
                              className="p-1 text-slate-500 hover:text-rose-400 transition shrink-0"
                              title="Remove checklist item"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* TAB 3: Workflow Stage & HR/GM Reviews */}
            {activeTab === 'workflow' && (
              <div className="space-y-5">
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                  <h3 className="font-bold text-cyan-400 uppercase tracking-wider text-[11px]">
                    DCF Workflow Status & Stage Control
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Workflow Status</label>
                      <select
                        value={formState.status}
                        onChange={e => setFormState({ ...formState, status: e.target.value as SeparationWorkflowStatus })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-bold"
                      >
                        <option value="Pending Site In-Charge">Pending Site In-Charge</option>
                        <option value="Pending Project Manager">Pending Project Manager</option>
                        <option value="Pending HR Manager">Pending HR Manager</option>
                        <option value="Pending General Manager">Pending General Manager</option>
                        <option value="Pending Accounts Settlement">Pending Accounts Settlement</option>
                        <option value="Returned">Returned</option>
                        <option value="Completed/Closed">Completed/Closed</option>
                        <option value="Rejected">Rejected</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Current Approval Stage</label>
                      <select
                        value={formState.currentApprovalStage || 'Site In-Charge'}
                        onChange={e => setFormState({ ...formState, currentApprovalStage: e.target.value as DCFApprovalStage })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-bold"
                      >
                        <option value="Site Coordinator / Site Engineer">Site Coordinator / Site Engineer</option>
                        <option value="Site In-Charge">Site In-Charge</option>
                        <option value="Project Manager">Project Manager</option>
                        <option value="HR Manager">HR Manager</option>
                        <option value="General Manager">General Manager</option>
                        <option value="Accounts">Accounts</option>
                        <option value="Completed/Closed">Completed/Closed</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Pending Approver Role</label>
                      <input
                        type="text"
                        value={formState.pendingApproverRole || ''}
                        onChange={e => setFormState({ ...formState, pendingApproverRole: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Completed Date</label>
                      <input
                        type="date"
                        value={formState.completedDate || ''}
                        onChange={e => setFormState({ ...formState, completedDate: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* HR Review Block */}
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                  <h3 className="font-bold text-indigo-400 uppercase tracking-wider text-[11px]">
                    HR Manager Review & Statutory Eligibility
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Reviewed By (HR)</label>
                      <input
                        type="text"
                        value={formState.hrReview?.reviewedBy || ''}
                        onChange={e => setFormState({ ...formState, hrReview: { ...formState.hrReview!, reviewedBy: e.target.value } })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">HR Review Date</label>
                      <input
                        type="date"
                        value={formState.hrReview?.date || ''}
                        onChange={e => setFormState({ ...formState, hrReview: { ...formState.hrReview!, date: e.target.value } })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">HR Review Status</label>
                      <select
                        value={formState.hrReview?.status || 'Endorsed'}
                        onChange={e => setFormState({ ...formState, hrReview: { ...formState.hrReview!, status: e.target.value as any } })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                      >
                        <option value="Endorsed">Endorsed</option>
                        <option value="Needs Clarification">Needs Clarification</option>
                        <option value="Rejected">Rejected</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Leave Balance Days</label>
                      <input
                        type="number"
                        step="0.1"
                        value={formState.hrReview?.leaveBalanceDays || 0}
                        onChange={e => setFormState({ ...formState, hrReview: { ...formState.hrReview!, leaveBalanceDays: parseFloat(e.target.value) || 0 } })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Service Tenure Text</label>
                      <input
                        type="text"
                        value={formState.hrReview?.serviceTenureText || ''}
                        onChange={e => setFormState({ ...formState, hrReview: { ...formState.hrReview!, serviceTenureText: e.target.value } })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                      />
                    </div>
                    <label className="inline-flex items-center space-x-2 text-slate-300 cursor-pointer pt-4">
                      <input
                        type="checkbox"
                        checked={Boolean(formState.hrReview?.eosbEligible)}
                        onChange={e => setFormState({ ...formState, hrReview: { ...formState.hrReview!, eosbEligible: e.target.checked } })}
                        className="rounded border-slate-700 bg-slate-900 text-emerald-500 focus:ring-0"
                      />
                      <span>Eligible for Article 54 End of Service Gratuity (EOSB)</span>
                    </label>
                  </div>
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">HR Review Comments</label>
                    <input
                      type="text"
                      value={formState.hrReview?.comments || ''}
                      onChange={e => setFormState({ ...formState, hrReview: { ...formState.hrReview!, comments: e.target.value } })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                    />
                  </div>
                </div>

                {/* GM Approval Block */}
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                  <h3 className="font-bold text-purple-400 uppercase tracking-wider text-[11px]">
                    Executive / General Manager Approval Record
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Approved By (GM)</label>
                      <input
                        type="text"
                        value={formState.managementApproval?.approvedBy || ''}
                        onChange={e => setFormState({ ...formState, managementApproval: { ...formState.managementApproval!, approvedBy: e.target.value } })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Approval Date</label>
                      <input
                        type="date"
                        value={formState.managementApproval?.date || ''}
                        onChange={e => setFormState({ ...formState, managementApproval: { ...formState.managementApproval!, date: e.target.value } })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">GM Decision</label>
                      <select
                        value={formState.managementApproval?.status || 'Approved'}
                        onChange={e => setFormState({ ...formState, managementApproval: { ...formState.managementApproval!, status: e.target.value as any } })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                      >
                        <option value="Approved">Approved</option>
                        <option value="Rejected">Rejected</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-400 font-semibold mb-1">GM Comments</label>
                    <input
                      type="text"
                      value={formState.managementApproval?.comments || ''}
                      onChange={e => setFormState({ ...formState, managementApproval: { ...formState.managementApproval!, comments: e.target.value } })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 4: Final Settlement & Paid Status */}
            {activeTab === 'settlement' && canViewFinancial && settlement && (
              <div className="space-y-4">
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-emerald-400 uppercase tracking-wider text-[11px] flex items-center space-x-1.5">
                      <BadgeCheck className="w-4 h-4" />
                      <span>Payment & Paid Governance Status</span>
                    </h3>
                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={handleRecalculateStatutorySettlement}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-cyan-300 font-semibold text-[11px] flex items-center space-x-1"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Recalculate From DOJ/LWD</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => updateSettlementField({ isLocked: !settlement.isLocked })}
                        className={`px-2.5 py-1 rounded-lg border font-bold text-[11px] flex items-center space-x-1 ${
                          settlement.isLocked
                            ? 'bg-amber-950/50 border-amber-500/40 text-amber-300'
                            : 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                        }`}
                      >
                        {settlement.isLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                        <span>{settlement.isLocked ? 'Locked (Click to Unlock)' : 'Unlocked'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="flex items-center space-x-2 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2">
                      <input
                        id="edit-dcf-mark-paid"
                        type="checkbox"
                        checked={Boolean(settlement.isPaid || settlement.settlementStatus === 'Disbursed')}
                        onChange={e => {
                          const paid = e.target.checked;
                          const today = new Date().toISOString().split('T')[0];
                          updateSettlementField({
                            isPaid: paid,
                            isLocked: paid ? false : settlement.isLocked,
                            settlementStatus: paid ? 'Disbursed' : (settlement.isLocked ? 'Locked' : 'Ready for Review'),
                            paidDate: paid ? (settlement.paidDate || today) : undefined,
                            disbursedDate: paid ? (settlement.disbursedDate || today) : undefined,
                            paidBy: paid ? (settlement.paidBy || `${currentUser?.name || 'HR'} (${currentRole})`) : undefined,
                            disbursedBy: paid ? (settlement.disbursedBy || `${currentUser?.name || 'HR'} (${currentRole})`) : undefined
                          });
                        }}
                        className="rounded border-slate-600 bg-slate-950 text-emerald-500 focus:ring-0"
                      />
                      <label htmlFor="edit-dcf-mark-paid" className="font-bold text-emerald-300 cursor-pointer select-none">
                        Mark Settlement as PAID
                      </label>
                    </div>

                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Settlement Status</label>
                      <select
                        value={settlement.settlementStatus}
                        onChange={e =>
                          updateSettlementField({
                            settlementStatus: e.target.value as SeparationSettlement['settlementStatus'],
                            isPaid: e.target.value === 'Disbursed' ? true : settlement.isPaid
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-bold"
                      >
                        <option value="Locked">Locked</option>
                        <option value="Ready for Review">Ready for Review</option>
                        <option value="Approved">Approved</option>
                        <option value="Disbursed">Disbursed / Paid</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Paid / Disbursement Date</label>
                      <input
                        type="date"
                        value={settlement.paidDate || settlement.disbursedDate || ''}
                        onChange={e => updateSettlementField({ paidDate: e.target.value, disbursedDate: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Payment Method</label>
                      <select
                        value={settlement.disbursementMethod || 'WPS Bank Transfer'}
                        onChange={e => updateSettlementField({ disbursementMethod: e.target.value as any })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                      >
                        <option value="WPS Bank Transfer">WPS Bank Transfer</option>
                        <option value="Bank Transfer">Direct Bank Transfer</option>
                        <option value="Cheque">Cheque</option>
                        <option value="Cash Voucher">Cash Voucher</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Payment Reference / Voucher #</label>
                      <input
                        type="text"
                        value={settlement.paymentReference || ''}
                        onChange={e => updateSettlementField({ paymentReference: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Paid By</label>
                      <input
                        type="text"
                        value={settlement.paidBy || settlement.disbursedBy || ''}
                        onChange={e => updateSettlementField({ paidBy: e.target.value, disbursedBy: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                      />
                    </div>
                  </div>
                </div>

                {/* Settlement Amounts */}
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
                  <h3 className="font-bold text-cyan-400 uppercase tracking-wider text-[11px]">
                    Statutory Earnings & Deductions (QAR)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Basic Salary (QAR)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={settlement.basicSalary}
                        onChange={e => {
                          const basic = parseFloat(e.target.value) || 0;
                          updateSettlementField({ basicSalary: basic, dailyBasicSalary: Math.round((basic / 30) * 100) / 100 });
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Art. 54 Gratuity (QAR)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={settlement.gratuityAmount}
                        onChange={e => updateSettlementField({ gratuityAmount: parseFloat(e.target.value) || 0, isManuallyAdjusted: true })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Unutilized Leave Days</label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={settlement.unutilizedLeaveDays}
                        onChange={e => {
                          const days = Math.max(0, parseFloat(e.target.value) || 0);
                          const daily = settlement.dailyBasicSalary || (Math.round(((settlement.basicSalary || 0) / 30) * 100) / 100);
                          updateSettlementField({
                            unutilizedLeaveDays: days,
                            leaveSalaryAmount: Math.round(daily * days * 100) / 100,
                            isManuallyAdjusted: true
                          });
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Art. 79 Leave Salary (QAR)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={settlement.leaveSalaryAmount}
                        onChange={e => updateSettlementField({ leaveSalaryAmount: parseFloat(e.target.value) || 0, isManuallyAdjusted: true })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Pending Salary Days</label>
                      <input
                        type="number"
                        value={settlement.pendingSalaryDays}
                        onChange={e => {
                          const days = Math.max(0, parseInt(e.target.value, 10) || 0);
                          const daily = settlement.dailyBasicSalary || (Math.round(((settlement.basicSalary || 0) / 30) * 100) / 100);
                          updateSettlementField({
                            pendingSalaryDays: days,
                            pendingSalaryAmount: Math.round(daily * days * 100) / 100
                          });
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Pending Salary Amount (QAR)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={settlement.pendingSalaryAmount}
                        onChange={e => updateSettlementField({ pendingSalaryAmount: parseFloat(e.target.value) || 0 })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Air Ticket Allowance (QAR)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={settlement.airTicketRepatriation}
                        onChange={e => updateSettlementField({ airTicketRepatriation: parseFloat(e.target.value) || 0 })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Notice / Other Additions (QAR)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={settlement.otherAdditions}
                        onChange={e => updateSettlementField({ otherAdditions: parseFloat(e.target.value) || 0 })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-rose-300 font-semibold mb-1">Loan / Advance Deduction (QAR)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={settlement.deductionsLoan}
                        onChange={e => updateSettlementField({ deductionsLoan: parseFloat(e.target.value) || 0 })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-rose-300 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-rose-300 font-semibold mb-1">Asset / Store Damage (QAR)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={settlement.deductionsAssetDamage}
                        onChange={e => updateSettlementField({ deductionsAssetDamage: parseFloat(e.target.value) || 0 })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-rose-300 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-rose-300 font-semibold mb-1">Other Deductions (QAR)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={settlement.deductionsOther}
                        onChange={e => updateSettlementField({ deductionsOther: parseFloat(e.target.value) || 0 })}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-rose-300 font-mono"
                      />
                    </div>
                    <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-lg px-3 py-2">
                      <span className="text-[10px] text-emerald-400 uppercase font-bold block">Net Payable</span>
                      <span className="text-base font-black text-emerald-300 font-mono">
                        {formatQAR(settlement.netPayable)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

          </div>

          {/* Inline Error Alert Banner */}
          {formError && (
            <div className="bg-rose-950/60 border-t border-rose-500/40 px-4 py-2.5 text-xs text-rose-200 flex items-center space-x-2 shrink-0">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Footer Save Bar */}
          <div className="bg-slate-950/90 border-t border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
            <div className="flex-1">
              <input
                type="text"
                value={auditNote}
                onChange={e => setAuditNote(e.target.value)}
                placeholder="Audit trail note for this HR edit..."
                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-300"
              />
            </div>

            <div className="flex items-center justify-end space-x-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="bg-cyan-600 hover:bg-cyan-500 text-white px-5 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-lg shadow-cyan-900/30"
              >
                <Save className="w-4 h-4" />
                <span>Save All DCF Changes</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
