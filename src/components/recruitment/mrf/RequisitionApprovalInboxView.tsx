import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  RotateCcw,
  Bell,
  AlertTriangle,
  Eye,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { useHR } from '../../../context/HRContext';
import {
  MANPOWER_GRADE_OPTIONS,
  ManpowerGradeLevel,
  ManpowerRequisition,
  RequisitionApprovalStep,
} from '../../../types';
import {
  canUserActOnApprovalStep,
  getMRFRoleCapabilities,
  getStepSlaInfo,
} from '../../../utils/manpowerRequisitionService';
import { StatusBadge, PriorityBadge, SlaStatusPill, formatShortDate } from './mrfUiHelpers';

interface RequisitionApprovalInboxViewProps {
  onViewDetail: (reqId: string) => void;
  onNotice: (msg: string, isError?: boolean) => void;
}

export const RequisitionApprovalInboxView: React.FC<RequisitionApprovalInboxViewProps> = ({
  onViewDetail,
  onNotice,
}) => {
  const {
    manpowerRequisitions,
    requisitionApprovals,
    requisitionJDs,
    currentRole,
    currentUser,
    actOnRequisitionApproval,
    escalateOrRemindRequisitionStep,
    canViewSalary,
  } = useHR();

  const caps = getMRFRoleCapabilities(currentRole, currentUser);
  const showFinancial = canViewSalary(currentRole, currentUser) || caps.isFinance || caps.isGM;

  const [showAllQueue, setShowAllQueue] = useState(false);
  const [modalReq, setModalReq] = useState<ManpowerRequisition | null>(null);
  const [modalStep, setModalStep] = useState<RequisitionApprovalStep | null>(null);
  const [decision, setDecision] = useState<'Approve' | 'Reject' | 'Return'>('Approve');
  const [comments, setComments] = useState('');
  const [hrGrade, setHrGrade] = useState<ManpowerGradeLevel>('Grade 3');
  const [hrHeadcountChecked, setHrHeadcountChecked] = useState(true);
  const [hrHeadcountNotes, setHrHeadcountNotes] = useState('');
  const [modalError, setModalError] = useState<string | null>(null);

  const pendingItems = useMemo(() => {
    const list: Array<{ req: ManpowerRequisition; step: RequisitionApprovalStep; canAct: boolean; reason?: string }> = [];
    manpowerRequisitions.forEach(req => {
      if (['Draft', 'Approved', 'Open for Recruitment', 'Filled/Closed', 'Rejected', 'Cancelled', 'Returned for Correction'].includes(req.status)) {
        return;
      }
      const step = requisitionApprovals.find(s => s.requisitionId === req.id && s.status === 'Pending');
      if (!step) return;
      const canAct = canUserActOnApprovalStep(step, req, currentRole, currentUser);
      if (canAct || showAllQueue) {
        list.push({
          req,
          step,
          canAct,
          reason: canAct ? undefined : `Awaiting ${step.roleGroup}`,
        });
      }
    });
    return list.sort((a, b) => {
      const aOver = getStepSlaInfo(a.step).isOverdue ? 1 : 0;
      const bOver = getStepSlaInfo(b.step).isOverdue ? 1 : 0;
      if (aOver !== bOver) return bOver - aOver;
      return String(a.step.dueAt || '').localeCompare(String(b.step.dueAt || ''));
    });
  }, [manpowerRequisitions, requisitionApprovals, currentRole, currentUser, showAllQueue]);

  const overdueCount = useMemo(
    () => pendingItems.filter(item => getStepSlaInfo(item.step).isOverdue).length,
    [pendingItems]
  );

  const openDecisionModal = (
    req: ManpowerRequisition,
    step: RequisitionApprovalStep,
    initialDecision: 'Approve' | 'Reject' | 'Return'
  ) => {
    setModalReq(req);
    setModalStep(step);
    setDecision(initialDecision);
    setComments('');
    setHrGrade(req.gradeLevel as ManpowerGradeLevel);
    setHrHeadcountChecked(req.headcountChecked ?? true);
    setHrHeadcountNotes(req.headcountCheckNotes || '');
    setModalError(null);
  };

  const handleConfirmDecision = () => {
    if (!modalReq || !modalStep) return;
    setModalError(null);
    const res = actOnRequisitionApproval(modalReq.id, decision, {
      comments,
      hrEdits:
        modalStep.stepKey === 'hr'
          ? {
              gradeLevel: hrGrade,
              headcountChecked: hrHeadcountChecked,
              headcountCheckNotes: hrHeadcountNotes,
            }
          : undefined,
    });
    if (!res.success) {
      setModalError(res.message);
      return;
    }
    onNotice(res.message);
    setModalReq(null);
    setModalStep(null);
  };

  const handleReminderOrEscalate = (reqId: string, mode: 'reminder' | 'escalate') => {
    const res = escalateOrRemindRequisitionStep(reqId, mode);
    onNotice(res.message, !res.success);
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-400" />
            Manpower Requisition Approval Inbox
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Active role: <strong className="text-amber-300">{currentRole}</strong>
            {currentUser?.department ? ` (${currentUser.department})` : ''}. Overdue SLA items:{' '}
            <strong className={overdueCount > 0 ? 'text-rose-400' : 'text-emerald-400'}>{overdueCount}</strong>.
          </p>
        </div>

        {(caps.isHR || caps.isAdmin || caps.isGM) && (
          <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer bg-slate-950 px-3 py-1.5 rounded-lg border border-slate-800">
            <input
              type="checkbox"
              checked={showAllQueue}
              onChange={e => setShowAllQueue(e.target.checked)}
              className="rounded border-slate-700"
            />
            Show All Pending Stages (Admin/HR View)
          </label>
        )}
      </div>

      {pendingItems.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-12 text-center space-y-2">
          <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
          <div className="text-sm font-semibold text-white">No Pending Approvals in Your Queue</div>
          <div className="text-xs text-slate-400">
            All Manpower Requisitions assigned to your stage have been processed.
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {pendingItems.map(({ req, step, canAct, reason }) => {
            const jd =
              requisitionJDs.find(j => j.id === req.currentJdId) ||
              requisitionJDs.find(j => j.requisitionId === req.id && j.isCurrent);
            const sla = getStepSlaInfo(step);

            return (
              <div
                key={req.id}
                className={`bg-slate-900 border rounded-xl p-4 space-y-3 ${
                  sla.isOverdue ? 'border-rose-500/50' : 'border-slate-800'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-amber-300 text-sm">{req.requisitionNo}</span>
                      <StatusBadge status={req.status} />
                      <PriorityBadge priority={req.priority} />
                      <SlaStatusPill step={step} />
                      {step.escalatedAt && (
                        <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-500/20 text-rose-200 border border-rose-500/40">
                          Escalated to {step.escalatedTo}
                        </span>
                      )}
                    </div>

                    <div className="text-sm font-bold text-white">
                      {req.jobTitle} ({req.vacancies} {req.vacancies === 1 ? 'Vacancy' : 'Vacancies'}) &middot; {req.gradeLevel}
                    </div>
                    <div className="text-xs text-slate-400">
                      {req.department} &middot; {req.requestType} ({req.reason}) &middot; Requested by {req.requestedByName} on {formatShortDate(req.requisitionDate)} &middot; Required by {formatShortDate(req.requiredByDate)}
                    </div>
                    {showFinancial && req.budgetedCtcQAR && (
                      <div className="text-xs text-emerald-300/90 tabular-nums">
                        {req.isBudgeted ? 'Budgeted' : 'Non-Budgeted'} CTC: QAR {req.budgetedCtcQAR.toLocaleString()}/month
                        {req.salaryBandMin && req.salaryBandMax
                          ? ` (Band QAR ${req.salaryBandMin.toLocaleString()}–${req.salaryBandMax.toLocaleString()})`
                          : ''}
                      </div>
                    )}
                    {jd && (
                      <div className="text-xs text-slate-300 bg-slate-950/70 border border-slate-800 rounded-lg p-2.5 mt-2">
                        <span className="text-amber-300 font-semibold">JD v{jd.version}:</span>{' '}
                        {jd.purposeOfRole.slice(0, 180)}
                        {jd.purposeOfRole.length > 180 ? '...' : ''}
                        <span className="text-slate-400 ml-2">
                          ({jd.minExperienceYears}–{jd.maxExperienceYears} yrs exp &middot; {jd.minimumEducation})
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onViewDetail(req.id)}
                      className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" /> Inspect JD &amp; Trail
                    </button>

                    {(caps.isHR || caps.isAdmin || sla.isOverdue) && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleReminderOrEscalate(req.id, 'reminder')}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-amber-300 text-xs font-medium inline-flex items-center gap-1"
                        >
                          <Bell className="w-3.5 h-3.5" /> Remind ({step.reminderCount || 0})
                        </button>
                        {sla.isOverdue && (
                          <button
                            type="button"
                            onClick={() => handleReminderOrEscalate(req.id, 'escalate')}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" /> Escalate
                          </button>
                        )}
                      </>
                    )}

                    {canAct ? (
                      <>
                        <button
                          type="button"
                          onClick={() => openDecisionModal(req, step, 'Approve')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => openDecisionModal(req, step, 'Return')}
                          className="px-3 py-1.5 rounded-lg bg-orange-500/20 hover:bg-orange-500/30 border border-orange-500/40 text-orange-200 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Return
                        </button>
                        <button
                          type="button"
                          onClick={() => openDecisionModal(req, step, 'Reject')}
                          className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </button>
                      </>
                    ) : (
                      <span className="text-[11px] text-slate-500 inline-flex items-center gap-1 px-2">
                        <Clock className="w-3 h-3" /> {reason || `Awaiting ${step.roleGroup}`}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Decision Modal */}
      {modalReq && modalStep && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-lg w-full p-5 space-y-4">
            <div>
              <h3 className="text-base font-bold text-white">
                {decision === 'Approve' ? 'Approve' : decision === 'Return' ? 'Return for Correction' : 'Reject'} &mdash; {modalReq.requisitionNo}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Stage: <strong className="text-amber-300">{modalStep.stepLabel}</strong> &middot; {modalReq.jobTitle} ({modalReq.department})
              </p>
            </div>

            {modalStep.stepKey === 'hr' && decision === 'Approve' && (
              <div className="p-3.5 rounded-lg bg-cyan-950/30 border border-cyan-500/30 space-y-3">
                <div className="text-xs font-bold text-cyan-300">HR Review Controls (Grade &amp; Headcount Verification)</div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-300 mb-1">Confirm / Adjust Grade</label>
                    <select
                      value={hrGrade}
                      onChange={e => setHrGrade(e.target.value as ManpowerGradeLevel)}
                      className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100"
                    >
                      {MANPOWER_GRADE_OPTIONS.map(g => (
                        <option key={g.grade} value={g.grade}>{g.label}</option>
                      ))}
                    </select>
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hrHeadcountChecked}
                        onChange={e => setHrHeadcountChecked(e.target.checked)}
                      />
                      Headcount &amp; JD Verified
                    </label>
                  </div>
                </div>
                <input
                  type="text"
                  value={hrHeadcountNotes}
                  onChange={e => setHrHeadcountNotes(e.target.value)}
                  placeholder="HR headcount verification note..."
                  className="w-full bg-slate-950 border border-slate-700 rounded px-2.5 py-1.5 text-xs text-slate-100"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Approver Comments {(decision === 'Reject' || decision === 'Return') && <span className="text-rose-400">* (Mandatory)</span>}
              </label>
              <textarea
                rows={3}
                value={comments}
                onChange={e => setComments(e.target.value)}
                placeholder={
                  decision === 'Approve'
                    ? 'Optional approval note...'
                    : 'Explain what must be corrected or why this requisition is rejected...'
                }
                className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            {modalError && (
              <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-300">
                {modalError}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setModalReq(null);
                  setModalStep(null);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDecision}
                className={`px-4 py-1.5 rounded-lg text-xs font-bold ${
                  decision === 'Approve'
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                    : decision === 'Return'
                    ? 'bg-orange-500 hover:bg-orange-400 text-slate-950'
                    : 'bg-rose-600 hover:bg-rose-500 text-white'
                }`}
              >
                Confirm {decision === 'Return' ? 'Return for Correction' : decision}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
