import React, { useState, useEffect } from 'react';
import {
  X,
  Printer,
  CheckCircle2,
  Lock,
  Unlock,
  AlertTriangle,
  CreditCard,
  Send,
  FolderPlus,
  BadgeCheck,
  Calendar,
  Edit3,
  RefreshCw,
  Calculator
} from 'lucide-react';
import { SeparationRequest, SeparationSettlement, isHRAuthorizedUser } from '../types';
import { useHR } from '../context/HRContext';
import { getTodayISO } from '../utils/eosbCalculator';
import {
  generateSeparationSettlementHTML,
  printHTMLDocument,
  formatQAR,
  formatSeparationDate
} from '../utils/separationPdfGenerator';
import { authorizeWorkflowStageAction, DEFAULT_TENANT_ID } from '../utils/workflowApproverUtils';
import { validateDCFAssetClearance } from '../utils/assetCustodyUtils';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

interface SeparationSettlementModalProps {
  isOpen: boolean;
  onClose: () => void;
  separationRequest: SeparationRequest | null;
  onCompleted?: () => void;
}

export const SeparationSettlementModal: React.FC<SeparationSettlementModalProps> = ({
  isOpen,
  onClose,
  separationRequest,
  onCompleted
}) => {
  const {
    company,
    employees,
    approvalWorkflowConfigs,
    addDocument,
    updateSettlement,
    syncSeparationSettlementWithEngine,
    calculateEOSBLiability,
    calculateAccruedLeave,
    markSettlementPaid,
    completeSeparation,
    assets,
    itemIssuances,
    currentUser,
    currentRole,
    canViewSalary
  } = useHR();

  const [isEditing, setIsEditing] = useState(false);
  const [editedSettlement, setEditedSettlement] = useState<Partial<SeparationSettlement>>({});
  const [isPrinting, setIsPrinting] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [settlementError, setSettlementError] = useState<string | null>(null);

  // Disbursement dialog states (Accounts)
  const [showDisburseDialog, setShowDisburseDialog] = useState(false);
  // HR Mark as Paid dialog states
  const [showMarkPaidDialog, setShowMarkPaidDialog] = useState(false);

  const [disbursementMethod, setDisbursementMethod] = useState<
    'WPS Bank Transfer' | 'Bank Transfer' | 'Cheque' | 'Cash Voucher'
  >('WPS Bank Transfer');
  const [paidDate, setPaidDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [paymentReference, setPaymentReference] = useState(() => `WPS-SEP-${Date.now().toString().slice(-6)}`);
  const [disbursementNotes, setDisbursementNotes] = useState('');
  const [closeDCFOnPaid, setCloseDCFOnPaid] = useState(false);

  const settlement = separationRequest?.settlement;
  const isLocked = !settlement || settlement.isLocked;
  const isPaid = Boolean(settlement?.isPaid || settlement?.settlementStatus === 'Disbursed');
  const hasHRAccess = isHRAuthorizedUser(currentRole, currentUser);

  useEffect(() => {
    if (settlement) {
      setEditedSettlement({
        gratuityAmount: settlement.gratuityAmount,
        unutilizedLeaveDays: settlement.unutilizedLeaveDays,
        leaveSalaryAmount: settlement.leaveSalaryAmount,
        pendingSalaryDays: settlement.pendingSalaryDays,
        pendingSalaryAmount: settlement.pendingSalaryAmount,
        airTicketRepatriation: settlement.airTicketRepatriation,
        noticePeriodPay: settlement.noticePeriodPay,
        otherAdditions: settlement.otherAdditions,
        otherAdditionsReason: settlement.otherAdditionsReason,
        deductionsAdvance: settlement.deductionsAdvance,
        deductionsLoan: settlement.deductionsLoan,
        deductionsAssetDamage: settlement.deductionsAssetDamage,
        deductionsOther: settlement.deductionsOther,
        deductionsOtherReason: settlement.deductionsOtherReason,
        settlementNotes: settlement.settlementNotes
      });
      setDisbursementMethod(settlement.disbursementMethod || 'WPS Bank Transfer');
      setPaidDate(settlement.paidDate || settlement.disbursedDate || new Date().toISOString().split('T')[0]);
      setPaymentReference(settlement.paymentReference || `WPS-SEP-${Date.now().toString().slice(-6)}`);
      setDisbursementNotes(settlement.settlementNotes || '');
      setSettlementError(null);
    }
  }, [settlement]);

  if (!isOpen || !separationRequest || !settlement) return null;

  const assetClearance = validateDCFAssetClearance(
    separationRequest.employeeId,
    separationRequest.empNo,
    assets,
    itemIssuances
  );

  if (!canViewSalary(currentRole, currentUser)) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
        <div className="bg-slate-900 border border-amber-500/30 rounded-2xl w-full max-w-md p-6 text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-100">Confidential Financial Information</h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Final settlement amounts, gratuity calculations, and salary vouchers are strictly restricted to HR / HR Manager, General Manager, Super Admin, and Management.
          </p>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  const canAccountsDisburse = authorizeWorkflowStageAction({
    moduleKey: 'separation',
    stageKey: 'accounts',
    currentUser,
    currentRole,
    configs: approvalWorkflowConfigs,
    assignedApprovers: separationRequest.assignedApprovers,
    project: separationRequest.project,
    department: separationRequest.department,
    tenantId: (company?.tenantId || DEFAULT_TENANT_ID).toLowerCase(),
    fallbackRoles: ['Finance/Payroll Officer', 'Accounts']
  });

  // Live EOSB Gratuity Engine reference (both as of LWD and as of Today)
  const baseEmp = employees.find(
    e => e.id === separationRequest.employeeId || e.empNo === separationRequest.empNo
  );
  const empForEngine = baseEmp
    ? { ...baseEmp, doj: separationRequest.doj || baseEmp.doj }
    : ({
        id: separationRequest.employeeId,
        empNo: separationRequest.empNo,
        name: separationRequest.employeeName,
        designation: separationRequest.designation,
        department: separationRequest.department,
        project: separationRequest.project,
        doj: separationRequest.doj,
        basicSalary: settlement.basicSalary,
        grossSalary: settlement.grossSalary,
        sponsor: company?.name
      } as any);
  const lwdDate = separationRequest.actualLastWorkingDay || separationRequest.proposedLastWorkingDay || getTodayISO();
  const todayDate = getTodayISO();
  const empForLwdEngine = { ...empForEngine, lastWorkingDay: lwdDate, eosbSettled: false };
  const empForTodayEngine = { ...empForEngine, lastWorkingDay: '', eosbSettled: false };
  const engineAtLwd = calculateEOSBLiability(empForLwdEngine, lwdDate);
  const leaveAtLwd = calculateAccruedLeave(empForLwdEngine, lwdDate);
  const engineAtToday = calculateEOSBLiability(empForTodayEngine, todayDate);
  const leaveAtToday = calculateAccruedLeave(empForTodayEngine, todayDate);
  const leaveQarAtLwd = engineAtLwd.isEligible ? engineAtLwd.leaveSalaryAccruedQAR : 0;
  const leaveQarAtToday = engineAtToday.isEligible ? engineAtToday.leaveSalaryAccruedQAR : 0;

  const matchesLwd =
    Math.abs((settlement.gratuityAmount || 0) - engineAtLwd.totalGratuityQAR) <= 0.05 &&
    Math.abs((settlement.leaveSalaryAmount || 0) - leaveQarAtLwd) <= 0.05 &&
    Math.abs((settlement.unutilizedLeaveDays || 0) - leaveAtLwd.leaveBalance) <= 0.1;

  const matchesToday =
    Math.abs((settlement.gratuityAmount || 0) - engineAtToday.totalGratuityQAR) <= 0.05 &&
    Math.abs((settlement.leaveSalaryAmount || 0) - leaveQarAtToday) <= 0.05 &&
    Math.abs((settlement.unutilizedLeaveDays || 0) - leaveAtToday.leaveBalance) <= 0.1;

  const handleSyncWithEngine = (mode: 'lwd' | 'today') => {
    syncSeparationSettlementWithEngine(separationRequest.id, mode);
    setIsEditing(false);
    setSaveSuccess(
      mode === 'today'
        ? `Synced Gratuity & Accrued Leave Encashment with EOSB Gratuity Engine as of Today (${formatSeparationDate(todayDate)}).`
        : `Synced Gratuity & Accrued Leave Encashment with EOSB Gratuity Engine as of LWD (${formatSeparationDate(lwdDate)}).`
    );
    setTimeout(() => setSaveSuccess(null), 4000);
  };

  const handlePrint = async () => {
    setIsPrinting(true);
    try {
      const html = await generateSeparationSettlementHTML(separationRequest, company);
      await printHTMLDocument(html);
    } catch (e) {
      console.error(e);
    } finally {
      setIsPrinting(false);
    }
  };

  const handleSaveToVault = () => {
    try {
      addDocument({
        employeeId: separationRequest.employeeId,
        title: `Final Settlement Statement & Gratuity Voucher - ${separationRequest.refNo}`,
        category: 'Payroll',
        documentNumber: `VOUCHER-${separationRequest.refNo.replace(/\//g, '-')}`,
        issueDate: settlement.paidDate || settlement.disbursedDate || new Date().toISOString().split('T')[0],
        expiryDate: '2099-12-31',
        issuingAuthority: `${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} Finance & Payroll Division`,
        fileName: `${separationRequest.refNo.replace(/\//g, '_')}_Final_Settlement_Voucher.pdf`,
        fileSize: '162 KB',
        fileType: 'application/pdf',
        fileUrl: '#',
        status: 'Active',
        notes: `Article 54 Gratuity (${formatQAR(settlement.gratuityAmount)}) + Article 79 Leave Salary (${formatQAR(settlement.leaveSalaryAmount)}). Net Payable: ${formatQAR(settlement.netPayable)}. Status: ${isPaid ? 'PAID' : settlement.settlementStatus}.`
      });

      setSaveSuccess(`Saved Final Settlement Voucher to Employee Document Vault`);
      setTimeout(() => setSaveSuccess(null), 4000);
    } catch (err) {
      console.error(err);
    }
  };

  const handleSaveEdit = () => {
    updateSettlement(separationRequest.id, editedSettlement);
    setIsEditing(false);
    setSaveSuccess('Settlement calculations updated successfully.');
    setTimeout(() => setSaveSuccess(null), 3000);
  };

  const handleConfirmDisbursement = () => {
    setSettlementError(null);
    if (!assetClearance.canClear) {
      setSettlementError(assetClearance.blockingMessage);
      return;
    }
    const performer = currentUser ? `${currentUser.name} (${currentRole})` : 'Finance & Accounts Department';
    const res = completeSeparation(separationRequest.id, {
      disbursedBy: performer,
      disbursementMethod,
      paymentReference,
      notes: disbursementNotes
    });
    if (res && !res.ok) {
      setSettlementError(res.message || assetClearance.blockingMessage || 'Mandatory vehicle/asset return required before closing DCF.');
      return;
    }
    setShowDisburseDialog(false);
    setSaveSuccess(`Separation completed! Employee status set to "Separated" in Directory & active visa tasks cancelled.`);
    onCompleted?.();
    setTimeout(() => {
      onClose();
    }, 2000);
  };

  const handleOpenMarkPaid = () => {
    setSettlementError(null);
    setCloseDCFOnPaid(!isLocked && assetClearance.canClear && separationRequest.status !== 'Completed/Closed');
    setShowDisburseDialog(false);
    setShowMarkPaidDialog(true);
  };

  const handleConfirmHRMarkPaid = () => {
    setSettlementError(null);
    if (closeDCFOnPaid && !assetClearance.canClear) {
      setSettlementError(assetClearance.blockingMessage);
      return;
    }
    const performer = currentUser ? `${currentUser.name} (${currentRole})` : 'HR Department';
    const res = markSettlementPaid(separationRequest.id, {
      paid: true,
      paidBy: performer,
      paidDate,
      disbursementMethod,
      paymentReference: paymentReference.trim() || `HR-PAID-${Date.now().toString().slice(-6)}`,
      notes: disbursementNotes.trim(),
      closeDCF: closeDCFOnPaid
    });
    if (res && !res.ok) {
      setSettlementError(res.message || assetClearance.blockingMessage || 'Mandatory vehicle/asset return required before closing DCF.');
      return;
    }
    setShowMarkPaidDialog(false);
    setSaveSuccess(
      closeDCFOnPaid
        ? 'Settlement marked PAID & DCF completed/closed. Employee marked Separated.'
        : 'Settlement marked as PAID and synced to Cloud Firestore.'
    );
    if (closeDCFOnPaid) {
      onCompleted?.();
    }
    setTimeout(() => setSaveSuccess(null), 4000);
  };

  const handleUnmarkPaid = () => {
    const performer = currentUser ? `${currentUser.name} (${currentRole})` : 'HR Department';
    markSettlementPaid(separationRequest.id, {
      paid: false,
      paidBy: performer,
      notes: 'Paid status cleared by HR for recalculation/review.'
    });
    setSaveSuccess('Settlement Paid status cleared for HR review.');
    setTimeout(() => setSaveSuccess(null), 3500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-4xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden my-4">

        {/* Top Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800 bg-slate-950/70 shrink-0">
          <div className="flex items-center space-x-3">
            <div
              className={`p-2.5 rounded-xl border ${
                isPaid
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-400'
                  : isLocked
                    ? 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                    : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
              }`}
            >
              {isPaid ? <BadgeCheck className="w-5 h-5" /> : isLocked ? <Lock className="w-5 h-5" /> : <Unlock className="w-5 h-5" />}
            </div>
            <div>
              <div className="flex items-center flex-wrap gap-2">
                <h2 className="text-base sm:text-lg font-bold text-slate-100">
                  Final Settlement & Gratuity Calculation (Articles 54 & 79)
                </h2>
                {isPaid ? (
                  <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border bg-emerald-500/20 text-emerald-300 border-emerald-500/40 flex items-center space-x-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>PAID</span>
                  </span>
                ) : (
                  <span
                    className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${
                      isLocked
                        ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                        : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    }`}
                  >
                    {isLocked ? 'LOCKED' : settlement.settlementStatus}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                {separationRequest.employeeName} (#{separationRequest.empNo}) • QID: {separationRequest.qid} • {separationRequest.project || separationRequest.department}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Paid Receipt Banner */}
        {isPaid && (
          <div className="bg-emerald-950/40 border-b border-emerald-500/30 px-5 py-3 text-xs text-emerald-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0">
            <div className="flex items-start space-x-2.5">
              <BadgeCheck className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <div className="font-bold text-emerald-300">
                  Settlement Marked as PAID • {settlement.disbursementMethod || 'WPS Bank Transfer'}
                </div>
                <div className="text-[11px] text-emerald-200/80">
                  Paid Date: <strong className="font-mono">{formatSeparationDate(settlement.paidDate || settlement.disbursedDate)}</strong> • Ref:{' '}
                  <strong className="font-mono">{settlement.paymentReference || 'N/A'}</strong> • Recorded by:{' '}
                  <strong>{settlement.paidBy || settlement.disbursedBy || 'HR / Accounts'}</strong>
                </div>
                {settlement.settlementNotes && (
                  <div className="text-[11px] text-emerald-300/80 italic mt-0.5">{settlement.settlementNotes}</div>
                )}
              </div>
            </div>

            {hasHRAccess && (
              <div className="flex items-center space-x-2 shrink-0">
                <button
                  type="button"
                  onClick={handleOpenMarkPaid}
                  className="px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-200 font-semibold text-[11px] transition flex items-center space-x-1"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Edit Payment</span>
                </button>
                {separationRequest.status !== 'Completed/Closed' && (
                  <button
                    type="button"
                    onClick={handleUnmarkPaid}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-rose-950/60 border border-slate-700 hover:border-rose-500/40 text-slate-300 hover:text-rose-200 font-semibold text-[11px] transition"
                  >
                    Unmark Paid
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Lock Warning Notice if DCF is still pending */}
        {isLocked && !isPaid && (
          <div className="bg-amber-950/40 border-b border-amber-500/30 p-4 text-xs text-amber-300 flex items-start space-x-3 shrink-0">
            <Lock className="w-4 h-4 text-amber-400 mt-0.5 shrink-0" />
            <div>
              <strong className="block text-amber-200 font-semibold mb-0.5">
                Final Settlement Stays Locked Until Departmental Clearance Form (DCF) is 100% Cleared
              </strong>
              <span>
                Under company workflow rules, standard Accounts disbursement unlocks once all approvals finish.
                {hasHRAccess ? ' As HR, you can still adjust values or mark the settlement as Paid directly if payment has been processed.' : ''}
              </span>
            </div>
          </div>
        )}

        {saveSuccess && (
          <div className="bg-emerald-500/10 border-b border-emerald-500/20 px-5 py-2 text-xs text-emerald-400 flex items-center space-x-2 shrink-0">
            <CheckCircle2 className="w-4 h-4" />
            <span>{saveSuccess}</span>
          </div>
        )}

        {(!assetClearance.canClear || settlementError) && separationRequest.status !== 'Completed/Closed' && (
          <div className="bg-rose-950/50 border-b border-rose-500/40 px-5 py-3 text-xs text-rose-200 flex items-start space-x-2.5 shrink-0">
            <AlertTriangle className="w-4 h-4 text-rose-400 mt-0.5 shrink-0" />
            <div>
              <strong className="block text-rose-300 font-bold">
                Mandatory Vehicle / Asset Return Pending — DCF Closure Blocked
              </strong>
              <span>{settlementError || assetClearance.blockingMessage}</span>
            </div>
          </div>
        )}

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">

          {/* Service Tenure Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-500 block">Basic Salary:</span>
              <span className="text-sm font-bold text-slate-200">{formatQAR(settlement.basicSalary)}</span>
              <span className="text-[10px] text-slate-500 block mt-0.5">Daily: {formatQAR(settlement.dailyBasicSalary)}</span>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-500 block">Continuous Service:</span>
              <span className="text-sm font-bold text-cyan-400">{settlement.serviceYearsFormatted}</span>
              <span className="text-[10px] text-slate-500 block mt-0.5">{settlement.serviceDays} Calendar Days</span>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-500 block">Gratuity Entitlement:</span>
              <span className="text-sm font-bold text-emerald-400">{formatQAR(settlement.gratuityAmount)}</span>
              <span className="text-[10px] text-slate-500 block mt-0.5">{settlement.gratuityDays?.toFixed(2)} basic days</span>
            </div>

            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
              <span className="text-slate-500 block">Leave Encashment:</span>
              <span className="text-sm font-bold text-blue-400">{formatQAR(settlement.leaveSalaryAmount)}</span>
              <span className="text-[10px] text-slate-500 block mt-0.5">{settlement.unutilizedLeaveDays} days unutilized</span>
            </div>
          </div>

          {/* EOSB Gratuity Engine Live Sync Strip */}
          <div className={`rounded-xl border p-3 text-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 ${
            matchesLwd || matchesToday
              ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-200'
              : 'bg-amber-950/25 border-amber-500/40 text-amber-200'
          }`}>
            <div className="space-y-1">
              <div className="flex items-center flex-wrap gap-2">
                <Calculator className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span className="font-bold text-slate-100">EOSB Gratuity Engine Link</span>
                <span className="text-[10px] font-mono text-slate-400">
                  DOJ: {formatSeparationDate(empForEngine.doj)} • LWD: {formatSeparationDate(lwdDate)} • Basis: {formatSeparationDate(settlement.calculationBasisDate || lwdDate)}
                </span>
                {matchesLwd || matchesToday ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    ✓ Matched ({matchesToday && !matchesLwd ? 'Today' : 'LWD'})
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    {settlement.isManuallyAdjusted ? 'Manual Override Active' : 'Differs from Gratuity Engine'}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-[11px] text-slate-300">
                <span>
                  <strong className="text-cyan-300">Engine @ LWD ({formatSeparationDate(lwdDate)}):</strong>{' '}
                  Gratuity <span className="font-mono text-white">{formatQAR(engineAtLwd.totalGratuityQAR)}</span> • Leave{' '}
                  <span className="font-mono text-white">{leaveAtLwd.leaveBalance}d ({formatQAR(leaveQarAtLwd)})</span>
                </span>
                {lwdDate !== todayDate && (
                  <span>
                    <strong className="text-blue-300">Engine @ Today ({formatSeparationDate(todayDate)}):</strong>{' '}
                    Gratuity <span className="font-mono text-white">{formatQAR(engineAtToday.totalGratuityQAR)}</span> • Leave{' '}
                    <span className="font-mono text-white">{leaveAtToday.leaveBalance}d ({formatQAR(leaveQarAtToday)})</span>
                  </span>
                )}
              </div>
            </div>

            {!isPaid && (hasHRAccess || !isLocked) && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleSyncWithEngine('lwd')}
                  disabled={matchesLwd && !settlement.isManuallyAdjusted}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center space-x-1 border ${
                    matchesLwd && !settlement.isManuallyAdjusted
                      ? 'bg-slate-900/50 border-slate-800 text-slate-500 cursor-default'
                      : 'bg-cyan-600/20 hover:bg-cyan-600 text-cyan-300 hover:text-white border-cyan-500/40'
                  }`}
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Sync @ LWD</span>
                </button>
                {lwdDate !== todayDate && (
                  <button
                    type="button"
                    onClick={() => handleSyncWithEngine('today')}
                    disabled={matchesToday && !settlement.isManuallyAdjusted}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold transition flex items-center space-x-1 border ${
                      matchesToday && !settlement.isManuallyAdjusted
                        ? 'bg-slate-900/50 border-slate-800 text-slate-500 cursor-default'
                        : 'bg-blue-600/20 hover:bg-blue-600 text-blue-300 hover:text-white border-blue-500/40'
                    }`}
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Sync @ Today</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Breakdown Table */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden text-xs">
            <div className="p-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
              <span className="font-bold text-slate-200 uppercase tracking-wider text-[11px]">
                Statutory Entitlements & Deductions Ledger
              </span>
              {(hasHRAccess || (!isLocked && !isPaid)) && (
                <button
                  type="button"
                  onClick={() => setIsEditing(!isEditing)}
                  className="text-cyan-400 hover:text-cyan-300 font-semibold"
                >
                  {isEditing ? 'Cancel Editing' : '✎ Adjust Values'}
                </button>
              )}
            </div>

            <div className="p-4 space-y-4">

              {/* Earnings Section */}
              <div>
                <h4 className="font-bold text-emerald-400 text-xs uppercase mb-2 flex items-center space-x-1">
                  <span>1. Gross Earnings & Statutory Payouts</span>
                </h4>
                <div className="space-y-2">
                  <div className="flex justify-between items-center py-1.5 border-b border-slate-800/80">
                    <div>
                      <span className="text-slate-300 font-medium">Article 54 End of Service Gratuity</span>
                      <span className="text-[11px] text-slate-500 block">21 days basic salary per year of continuous service</span>
                    </div>
                    {isEditing && hasHRAccess ? (
                      <input
                        type="number"
                        step="0.01"
                        value={editedSettlement.gratuityAmount ?? 0}
                        onChange={e => setEditedSettlement({ ...editedSettlement, gratuityAmount: parseFloat(e.target.value) || 0 })}
                        className="w-28 bg-slate-900 border border-slate-700 px-2 py-1 rounded text-xs text-right font-mono text-white"
                      />
                    ) : (
                      <span className="font-mono font-bold text-slate-200">{formatQAR(settlement.gratuityAmount)}</span>
                    )}
                  </div>

                  <div className="flex justify-between items-center py-1.5 border-b border-slate-800/80">
                    <div>
                      <span className="text-slate-300 font-medium">Article 79 Accrued Leave Encashment</span>
                      <span className="text-[11px] text-slate-500 block">
                        {isEditing && hasHRAccess ? (
                          <span className="inline-flex items-center space-x-1 mt-1">
                            <input
                              type="number"
                              min="0"
                              step="0.1"
                              value={editedSettlement.unutilizedLeaveDays ?? 0}
                              onChange={e => {
                                const days = Math.max(0, parseFloat(e.target.value) || 0);
                                const daily = settlement.dailyBasicSalary || (Math.round((settlement.basicSalary / 30) * 100) / 100);
                                setEditedSettlement({
                                  ...editedSettlement,
                                  unutilizedLeaveDays: days,
                                  leaveSalaryAmount: Math.round(daily * days * 100) / 100
                                });
                              }}
                              className="w-20 bg-slate-900 border border-slate-700 px-2 py-0.5 rounded text-xs text-white font-mono"
                            />
                            <span>days unutilized annual leave</span>
                          </span>
                        ) : (
                          `${settlement.unutilizedLeaveDays} days unutilized annual leave`
                        )}
                      </span>
                    </div>
                    {isEditing && hasHRAccess ? (
                      <input
                        type="number"
                        step="0.01"
                        value={editedSettlement.leaveSalaryAmount ?? 0}
                        onChange={e => setEditedSettlement({ ...editedSettlement, leaveSalaryAmount: parseFloat(e.target.value) || 0 })}
                        className="w-28 bg-slate-900 border border-slate-700 px-2 py-1 rounded text-xs text-right font-mono text-white"
                      />
                    ) : (
                      <span className="font-mono font-bold text-slate-200">{formatQAR(settlement.leaveSalaryAmount)}</span>
                    )}
                  </div>

                  <div className="flex justify-between items-center py-1.5 border-b border-slate-800/80">
                    <div>
                      <span className="text-slate-300 font-medium">Prorated Final Month Salary</span>
                      <span className="text-[11px] text-slate-500 block">
                        {isEditing ? (
                          <span className="inline-flex items-center space-x-1 mt-1">
                            <input
                              type="number"
                              min="0"
                              max="31"
                              value={editedSettlement.pendingSalaryDays || 0}
                              onChange={e => {
                                const days = parseInt(e.target.value, 10) || 0;
                                const daily = settlement.dailyBasicSalary || (settlement.basicSalary / 30);
                                setEditedSettlement({
                                  ...editedSettlement,
                                  pendingSalaryDays: days,
                                  pendingSalaryAmount: Math.round(daily * days * 100) / 100
                                });
                              }}
                              className="w-16 bg-slate-900 border border-slate-700 px-2 py-0.5 rounded text-xs text-white"
                            />
                            <span>working days</span>
                          </span>
                        ) : (
                          `${settlement.pendingSalaryDays} days prorated`
                        )}
                      </span>
                    </div>
                    {isEditing && hasHRAccess ? (
                      <input
                        type="number"
                        step="0.01"
                        value={editedSettlement.pendingSalaryAmount ?? 0}
                        onChange={e => setEditedSettlement({ ...editedSettlement, pendingSalaryAmount: parseFloat(e.target.value) || 0 })}
                        className="w-28 bg-slate-900 border border-slate-700 px-2 py-1 rounded text-xs text-right font-mono text-white"
                      />
                    ) : (
                      <span className="font-mono font-bold text-slate-200">{formatQAR(settlement.pendingSalaryAmount)}</span>
                    )}
                  </div>

                  <div className="flex justify-between items-center py-1.5 border-b border-slate-800/80">
                    <div>
                      <span className="text-slate-300 font-medium">Repatriation Flight Ticket Allowance</span>
                      <span className="text-[11px] text-slate-500 block">Airfare to home country airport</span>
                    </div>
                    {isEditing ? (
                      <input
                        type="number"
                        step="0.01"
                        value={editedSettlement.airTicketRepatriation || 0}
                        onChange={e => setEditedSettlement({ ...editedSettlement, airTicketRepatriation: parseFloat(e.target.value) || 0 })}
                        className="w-28 bg-slate-900 border border-slate-700 px-2 py-1 rounded text-xs text-right font-mono text-white"
                      />
                    ) : (
                      <span className="font-mono font-bold text-slate-200">{formatQAR(settlement.airTicketRepatriation)}</span>
                    )}
                  </div>

                  {(isEditing || (settlement.noticePeriodPay || 0) > 0) && (
                    <div className="flex justify-between items-center py-1.5 border-b border-slate-800/80">
                      <div>
                        <span className="text-slate-300 font-medium">Notice Period Compensation / Pay</span>
                        <span className="text-[11px] text-slate-500 block">Contractual notice pay adjustment</span>
                      </div>
                      {isEditing ? (
                        <input
                          type="number"
                          step="0.01"
                          value={editedSettlement.noticePeriodPay || 0}
                          onChange={e => setEditedSettlement({ ...editedSettlement, noticePeriodPay: parseFloat(e.target.value) || 0 })}
                          className="w-28 bg-slate-900 border border-slate-700 px-2 py-1 rounded text-xs text-right font-mono text-white"
                        />
                      ) : (
                        <span className="font-mono font-bold text-slate-200">{formatQAR(settlement.noticePeriodPay)}</span>
                      )}
                    </div>
                  )}

                  {(isEditing || (settlement.otherAdditions || 0) > 0) && (
                    <div className="flex justify-between items-center py-1.5 border-b border-slate-800/80">
                      <div>
                        <span className="text-slate-300 font-medium">Other Additions / Bonus</span>
                        <span className="text-[11px] text-slate-500 block">
                          {settlement.otherAdditionsReason || 'Additional statutory or discretionary payout'}
                        </span>
                      </div>
                      {isEditing ? (
                        <input
                          type="number"
                          step="0.01"
                          value={editedSettlement.otherAdditions || 0}
                          onChange={e => setEditedSettlement({ ...editedSettlement, otherAdditions: parseFloat(e.target.value) || 0 })}
                          className="w-28 bg-slate-900 border border-slate-700 px-2 py-1 rounded text-xs text-right font-mono text-white"
                        />
                      ) : (
                        <span className="font-mono font-bold text-slate-200">{formatQAR(settlement.otherAdditions)}</span>
                      )}
                    </div>
                  )}

                  <div className="flex justify-between items-center py-2 bg-slate-900/60 px-3 rounded-lg font-bold text-slate-200">
                    <span>Total Gross Settlement:</span>
                    <span className="font-mono text-cyan-400 text-sm">{formatQAR(settlement.totalGrossSettlement)}</span>
                  </div>
                </div>
              </div>

              {/* Deductions Section */}
              <div>
                <h4 className="font-bold text-rose-400 text-xs uppercase mb-2 flex items-center space-x-1">
                  <span>2. Deductions, Advances & Loss Recoveries</span>
                </h4>
                <div className="space-y-2">
                  <div className="flex justify-between items-center py-1.5 border-b border-slate-800/80">
                    <div>
                      <span className="text-slate-300 font-medium">Personal Loan & Salary Advance Balance</span>
                      <span className="text-[11px] text-slate-500 block">Accounts department ledger balance</span>
                    </div>
                    {isEditing ? (
                      <input
                        type="number"
                        step="0.01"
                        value={editedSettlement.deductionsLoan || 0}
                        onChange={e => setEditedSettlement({ ...editedSettlement, deductionsLoan: parseFloat(e.target.value) || 0 })}
                        className="w-28 bg-slate-900 border border-slate-700 px-2 py-1 rounded text-xs text-right font-mono text-white"
                      />
                    ) : (
                      <span className="font-mono font-bold text-rose-400">- {formatQAR(settlement.deductionsLoan)}</span>
                    )}
                  </div>

                  <div className="flex justify-between items-center py-1.5 border-b border-slate-800/80">
                    <div>
                      <span className="text-slate-300 font-medium">Store & Asset Damage / Loss Adjustments</span>
                      <span className="text-[11px] text-slate-500 block">Vehicle inspection / missing tool sign-off</span>
                    </div>
                    {isEditing ? (
                      <input
                        type="number"
                        step="0.01"
                        value={editedSettlement.deductionsAssetDamage || 0}
                        onChange={e => setEditedSettlement({ ...editedSettlement, deductionsAssetDamage: parseFloat(e.target.value) || 0 })}
                        className="w-28 bg-slate-900 border border-slate-700 px-2 py-1 rounded text-xs text-right font-mono text-white"
                      />
                    ) : (
                      <span className="font-mono font-bold text-rose-400">- {formatQAR(settlement.deductionsAssetDamage)}</span>
                    )}
                  </div>

                  {(isEditing || (settlement.deductionsOther || 0) > 0) && (
                    <div className="flex justify-between items-center py-1.5 border-b border-slate-800/80">
                      <div>
                        <span className="text-slate-300 font-medium">Other Deductions / Recoveries</span>
                        <span className="text-[11px] text-slate-500 block">{settlement.deductionsOtherReason || 'Other authorized recovery'}</span>
                      </div>
                      {isEditing ? (
                        <input
                          type="number"
                          step="0.01"
                          value={editedSettlement.deductionsOther || 0}
                          onChange={e => setEditedSettlement({ ...editedSettlement, deductionsOther: parseFloat(e.target.value) || 0 })}
                          className="w-28 bg-slate-900 border border-slate-700 px-2 py-1 rounded text-xs text-right font-mono text-white"
                        />
                      ) : (
                        <span className="font-mono font-bold text-rose-400">- {formatQAR(settlement.deductionsOther)}</span>
                      )}
                    </div>
                  )}

                  <div className="flex justify-between items-center py-2 bg-rose-950/20 border border-rose-900/30 px-3 rounded-lg font-bold text-rose-300">
                    <span>Total Deductions:</span>
                    <span className="font-mono text-rose-400 text-sm">- {formatQAR(settlement.totalDeductions)}</span>
                  </div>
                </div>
              </div>

              {/* Net Payable Highlight Banner */}
              <div className="bg-gradient-to-r from-emerald-950/60 via-slate-900 to-teal-950/60 border border-emerald-500/40 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-semibold text-emerald-400 uppercase tracking-wider block">
                    Final Net Payable to Employee
                  </span>
                  <p className="text-xs text-slate-400">
                    Processed via Qatar WPS to registered IBAN: <span className="font-mono text-slate-300">{company?.iban || 'QA77QNBA...'}</span>
                  </p>
                </div>
                <div className="text-center sm:text-right">
                  <div className="text-2xl sm:text-3xl font-black text-emerald-400 font-mono">
                    {formatQAR(settlement.netPayable)}
                  </div>
                  <span className="text-[10px] text-emerald-500 font-semibold">
                    Calculated under Law No. 14 of 2004
                  </span>
                </div>
              </div>

              {isEditing && (
                <div className="space-y-3 pt-2 border-t border-slate-800">
                  <div>
                    <label className="block text-slate-400 text-[11px] font-semibold mb-1">Settlement Notes / Remarks</label>
                    <input
                      type="text"
                      value={editedSettlement.settlementNotes || ''}
                      onChange={e => setEditedSettlement({ ...editedSettlement, settlementNotes: e.target.value })}
                      placeholder="Optional adjustment explanation..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200"
                    />
                  </div>
                  <div className="flex justify-end space-x-2">
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleSaveEdit}
                      className="bg-cyan-600 hover:bg-cyan-500 text-white px-4 py-1.5 rounded-lg text-xs font-bold"
                    >
                      Save Calculations
                    </button>
                  </div>
                </div>
              )}

            </div>
          </div>

          {/* HR Mark as Paid Dialog */}
          {showMarkPaidDialog && (
            <div className="bg-slate-950 border border-emerald-500/40 rounded-xl p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2 text-emerald-400 font-bold text-sm">
                  <BadgeCheck className="w-5 h-5" />
                  <span>{isPaid ? 'Update Settlement Payment Details (HR)' : 'HR: Mark Final Settlement as Paid'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowMarkPaidDialog(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Payment Date</label>
                  <div className="relative">
                    <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="date"
                      value={paidDate}
                      onChange={e => setPaidDate(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-8 pr-3 py-2 text-slate-200 font-mono"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Payment / Disbursement Method</label>
                  <select
                    value={disbursementMethod}
                    onChange={e => setDisbursementMethod(e.target.value as any)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                  >
                    <option value="WPS Bank Transfer">WPS Bank Transfer (Qatar Central Bank)</option>
                    <option value="Bank Transfer">Direct Bank Transfer</option>
                    <option value="Cheque">Corporate Account Payee Cheque</option>
                    <option value="Cash Voucher">Cash Voucher / Petty Cash Discharge</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Payment Reference / Voucher #</label>
                  <input
                    type="text"
                    value={paymentReference}
                    onChange={e => setPaymentReference(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                    required
                  />
                </div>
              </div>

              <div className="text-xs">
                <label className="block text-slate-300 font-semibold mb-1">Payment Remarks / Voucher Notes</label>
                <input
                  type="text"
                  value={disbursementNotes}
                  onChange={e => setDisbursementNotes(e.target.value)}
                  placeholder="e.g. Full & final settlement WPS transfer verified by HR."
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                />
              </div>

              {separationRequest.status !== 'Completed/Closed' && (
                <label className={`flex items-start space-x-2.5 p-3 rounded-lg bg-slate-900/90 border text-xs ${
                  !assetClearance.canClear
                    ? 'border-rose-500/40 text-rose-200/80 cursor-not-allowed'
                    : 'border-slate-800 text-slate-300 cursor-pointer'
                }`}>
                  <input
                    type="checkbox"
                    checked={closeDCFOnPaid}
                    disabled={!assetClearance.canClear}
                    onChange={e => setCloseDCFOnPaid(e.target.checked)}
                    className="mt-0.5 rounded border-slate-600 bg-slate-950 text-emerald-500 focus:ring-0 disabled:opacity-50"
                  />
                  <span>
                    <strong className="text-slate-100 block">Also complete & close Departmental Clearance Form (DCF)</strong>
                    <span className="text-[11px] text-slate-400">
                      {!assetClearance.canClear
                        ? `Disabled: ${assetClearance.unreturnedCount} unreturned vehicle/asset item(s) must be returned before DCF can be closed.`
                        : `When checked, sets DCF status to Completed/Closed, changes ${separationRequest.employeeName} to "Separated" in Directory, and cancels pending QID/visa tasks.`}
                    </span>
                  </span>
                </label>
              )}

              <div className="flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowMarkPaidDialog(false)}
                  className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={closeDCFOnPaid && !assetClearance.canClear}
                  onClick={handleConfirmHRMarkPaid}
                  className={`px-5 py-2 rounded-lg text-xs font-bold shadow-lg flex items-center space-x-1.5 ${
                    closeDCFOnPaid && !assetClearance.canClear
                      ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-900/30'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isPaid ? 'Save Paid Payment Details' : 'Confirm & Mark as Paid'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Disbursement Dialog (if clicked by Accounts) */}
          {showDisburseDialog && (
            <div className="bg-slate-950 border border-emerald-500/40 rounded-xl p-4 space-y-4">
              <div className="flex items-center space-x-2 text-emerald-400 font-bold text-sm">
                <CreditCard className="w-5 h-5" />
                <span>Execute Final Disbursement & Complete Separation</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Disbursement Method</label>
                  <select
                    value={disbursementMethod}
                    onChange={e => setDisbursementMethod(e.target.value as any)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                  >
                    <option value="WPS Bank Transfer">WPS Bank Transfer (Qatar Central Bank)</option>
                    <option value="Bank Transfer">Direct Bank Transfer</option>
                    <option value="Cheque">Corporate Account Payee Cheque</option>
                    <option value="Cash Voucher">Cash Voucher / Petty Cash Discharge</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Payment Reference / Cheque #</label>
                  <input
                    type="text"
                    value={paymentReference}
                    onChange={e => setPaymentReference(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-mono"
                    required
                  />
                </div>
              </div>

              <div className="bg-rose-950/30 border border-rose-500/30 rounded-lg p-3 text-xs text-rose-300 flex items-start space-x-2">
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                <div>
                  <strong>Permanent Separation Action:</strong> Confirming disbursement will immediately:
                  <ul className="list-disc list-inside mt-1 space-y-0.5">
                    <li>Set <strong>{separationRequest.employeeName}</strong> status to <strong>"Separated"</strong> in the Employee Directory.</li>
                    <li>Cancel active pending QID / visa renewal tasks for this employee.</li>
                    <li>Record final settlement voucher in Document Vault and audit ledger.</li>
                  </ul>
                </div>
              </div>

              <div className="flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowDisburseDialog(false)}
                  className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={!assetClearance.canClear}
                  onClick={handleConfirmDisbursement}
                  className={`px-5 py-2 rounded-lg text-xs font-bold shadow-lg ${
                    !assetClearance.canClear
                      ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-900/30'
                  }`}
                >
                  Confirm Payout & Complete Separation
                </button>
              </div>
            </div>
          )}

        </div>

        {/* Modal Footer Controls */}
        <div className="bg-slate-950/80 border-t border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">

          <div className="flex items-center space-x-2">
            <button
              onClick={handleSaveToVault}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-2 rounded-lg border border-slate-700 font-semibold transition flex items-center space-x-1.5"
            >
              <FolderPlus className="w-4 h-4 text-amber-400" />
              <span>Save Voucher to Vault</span>
            </button>

            <button
              onClick={handlePrint}
              disabled={isPrinting}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-2 rounded-lg border border-slate-700 font-semibold transition flex items-center space-x-1.5"
            >
              <Printer className="w-4 h-4 text-cyan-400" />
              <span>{isPrinting ? 'Printing...' : 'Print Voucher'}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isPaid ? (
              <div className="flex items-center space-x-2">
                <div className="flex items-center space-x-1.5 text-emerald-300 font-bold bg-emerald-950/60 border border-emerald-500/40 px-3 py-2 rounded-lg">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>
                    {separationRequest.status === 'Completed/Closed'
                      ? 'Paid • Settlement Completed & DCF Closed'
                      : `Paid (${formatSeparationDate(settlement.paidDate || settlement.disbursedDate)})`}
                  </span>
                </div>
                {hasHRAccess && separationRequest.status !== 'Completed/Closed' && (
                  <button
                    type="button"
                    onClick={handleOpenMarkPaid}
                    className="bg-cyan-600 hover:bg-cyan-500 text-white px-3.5 py-2 rounded-lg font-bold transition flex items-center space-x-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>HR: Update Paid / Close DCF</span>
                  </button>
                )}
              </div>
            ) : (
              <>
                {hasHRAccess && (
                  <button
                    type="button"
                    onClick={handleOpenMarkPaid}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-lg font-bold transition flex items-center space-x-1.5 shadow-lg shadow-emerald-900/30"
                  >
                    <BadgeCheck className="w-4 h-4" />
                    <span>HR: Mark as Paid</span>
                  </button>
                )}

                {!isLocked && canAccountsDisburse && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMarkPaidDialog(false);
                      setShowDisburseDialog(true);
                    }}
                    className="bg-teal-600 hover:bg-teal-500 text-white px-4 py-2 rounded-lg font-bold transition flex items-center space-x-1.5 shadow-lg shadow-teal-900/30"
                  >
                    <Send className="w-4 h-4" />
                    <span>Accounts: Complete Settlement & Close DCF</span>
                  </button>
                )}

                {!hasHRAccess && isLocked && (
                  <div className="flex items-center space-x-1 text-amber-400 font-semibold bg-amber-950/60 border border-amber-500/40 px-3 py-2 rounded-lg">
                    <Lock className="w-3.5 h-3.5" />
                    <span>Locked (Awaiting GM Approval)</span>
                  </div>
                )}

                {!hasHRAccess && !isLocked && !canAccountsDisburse && (
                  <div className="flex items-center space-x-1 text-amber-300 font-semibold bg-amber-950/40 border border-amber-500/30 px-3 py-2 rounded-lg">
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    <span>Pending Assigned Accounts / Finance Officer Disbursement</span>
                  </div>
                )}
              </>
            )}
          </div>

        </div>

      </div>
    </div>
  );
};
