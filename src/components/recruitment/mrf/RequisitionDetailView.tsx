import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Lock,
  Unlock,
  FileText,
  Download,
  History,
  CheckCircle2,
  XCircle,
  Clock,
  SkipForward,
  Briefcase,
  Edit3,
  Users,
  GitBranch,
} from 'lucide-react';
import { useHR } from '../../../context/HRContext';
import { RequisitionJD } from '../../../types';
import { getMRFRoleCapabilities } from '../../../utils/manpowerRequisitionService';
import { StatusBadge, PriorityBadge, SlaStatusPill, formatShortDate, formatShortDateTime } from './mrfUiHelpers';

interface RequisitionDetailViewProps {
  requisitionId: string;
  onBack: () => void;
  onEditDraft: (reqId: string) => void;
  onNotice: (msg: string, isError?: boolean) => void;
}

export const RequisitionDetailView: React.FC<RequisitionDetailViewProps> = ({
  requisitionId,
  onBack,
  onEditDraft,
  onNotice,
}) => {
  const {
    manpowerRequisitions,
    requisitionJDs,
    requisitionDocuments,
    requisitionApprovals,
    requisitionAuditLogs,
    approvalMatrixRules,
    jobPostings,
    employees,
    currentRole,
    currentUser,
    canViewSalary,
    openRequisitionForRecruitment,
    createNewJDVersionPostApproval,
  } = useHR();

  const caps = getMRFRoleCapabilities(currentRole, currentUser);
  const canCreateDraft = caps.isAdmin || caps.isHR || caps.isHOD || caps.isDepartmentUser;
  const showFinancial = canViewSalary(currentRole, currentUser) || caps.isFinance || caps.isGM;

  const req = manpowerRequisitions.find(r => r.id === requisitionId);
  const matchedMatrixRule = req?.matrixRuleId
    ? approvalMatrixRules.find(m => m.id === req.matrixRuleId)
    : undefined;
  const jdVersions = useMemo(
    () =>
      requisitionJDs
        .filter(j => j.requisitionId === requisitionId)
        .sort((a, b) => b.version - a.version),
    [requisitionJDs, requisitionId]
  );

  const [selectedJdId, setSelectedJdId] = useState<string | null>(null);
  const activeJd: RequisitionJD | undefined =
    jdVersions.find(j => j.id === selectedJdId) || jdVersions.find(j => j.isCurrent) || jdVersions[0];

  const steps = useMemo(
    () =>
      requisitionApprovals
        .filter(s => s.requisitionId === requisitionId)
        .sort((a, b) => a.stepOrder - b.stepOrder),
    [requisitionApprovals, requisitionId]
  );

  const docs = useMemo(
    () => requisitionDocuments.filter(d => d.requisitionId === requisitionId),
    [requisitionDocuments, requisitionId]
  );

  const auditLogs = useMemo(
    () =>
      requisitionAuditLogs
        .filter(l => l.requisitionId === requisitionId)
        .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp))),
    [requisitionAuditLogs, requisitionId]
  );

  const linkedJobs = useMemo(
    () => jobPostings.filter(j => j.requisitionId === requisitionId || (req?.linkedJobPostingIds || []).includes(j.id)),
    [jobPostings, requisitionId, req?.linkedJobPostingIds]
  );

  const hiredEmps = useMemo(
    () => employees.filter(e => e.requisitionId === requisitionId || (req?.hiredEmployeeIds || []).includes(e.id)),
    [employees, requisitionId, req?.hiredEmployeeIds]
  );

  // Post-approval New JD Version Modal state
  const [showVersionModal, setShowVersionModal] = useState(false);
  const [newPurpose, setNewPurpose] = useState('');
  const [newResp, setNewResp] = useState('');
  const [newMinEdu, setNewMinEdu] = useState('');
  const [newMinExp, setNewMinExp] = useState(0);
  const [newMaxExp, setNewMaxExp] = useState(0);
  const [changeSummary, setChangeSummary] = useState('');
  const [versionErr, setVersionErr] = useState<string | null>(null);

  if (!req) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center space-y-3">
        <div className="text-sm text-slate-300">Requisition record not found.</div>
        <button
          type="button"
          onClick={onBack}
          className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-white"
        >
          Back to Requisitions
        </button>
      </div>
    );
  }

  const openVersionCreator = () => {
    if (!activeJd) return;
    setNewPurpose(activeJd.purposeOfRole);
    setNewResp(activeJd.keyResponsibilities);
    setNewMinEdu(activeJd.minimumEducation);
    setNewMinExp(activeJd.minExperienceYears);
    setNewMaxExp(activeJd.maxExperienceYears);
    setChangeSummary('');
    setVersionErr(null);
    setShowVersionModal(true);
  };

  const handleSaveNewJdVersion = () => {
    setVersionErr(null);
    if (newMaxExp < newMinExp) {
      setVersionErr('Max experience must be greater than or equal to min experience.');
      return;
    }
    const res = createNewJDVersionPostApproval(
      req.id,
      {
        purposeOfRole: newPurpose,
        keyResponsibilities: newResp,
        minimumEducation: newMinEdu,
        minExperienceYears: newMinExp,
        maxExperienceYears: newMaxExp,
      },
      changeSummary
    );
    if (!res.success) {
      setVersionErr(res.message);
      return;
    }
    setShowVersionModal(false);
    setSelectedJdId(res.newVersion?.id || null);
    onNotice(res.message);
  };

  const handleOpenRecruitment = () => {
    const res = openRequisitionForRecruitment(req.id, { createJobPosting: true });
    onNotice(res.message, !res.success);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            className="p-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 hover:text-white mt-0.5"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-base font-bold text-amber-300">{req.requisitionNo}</span>
              <StatusBadge status={req.status} />
              <PriorityBadge priority={req.priority} />
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border ${
                  req.jdLocked
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                {req.jdLocked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                {req.jdLocked ? `JD Locked (v${req.currentJdVersion})` : `JD Editable (v${req.currentJdVersion})`}
              </span>
            </div>
            <h2 className="text-lg font-bold text-white mt-1">
              {req.jobTitle} &mdash; {req.department}
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              {req.requestType} &middot; {req.reason} &middot; {req.gradeLevel} &middot; {req.employmentType} &middot; {req.filledVacancies}/{req.vacancies} Filled
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(req.status === 'Draft' || req.status === 'Returned for Correction') && canCreateDraft && (
            <button
              type="button"
              onClick={() => onEditDraft(req.id)}
              className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Edit3 className="w-3.5 h-3.5" /> Edit &amp; Submit
            </button>
          )}
          {req.status === 'Approved' && caps.canOpenForRecruitment && (
            <button
              type="button"
              onClick={handleOpenRecruitment}
              className="px-3.5 py-2 rounded-lg bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Briefcase className="w-3.5 h-3.5" /> Open for Recruitment &amp; Publish Job
            </button>
          )}
        </div>
      </div>

      {/* Metadata + Dynamic Reason Card */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-white border-b border-slate-800 pb-2">
            Requisition Summary
          </h3>
          <div className="grid grid-cols-2 gap-y-2 gap-x-3">
            <span className="text-slate-400">Request Date</span>
            <span className="text-slate-100 font-medium">{formatShortDate(req.requisitionDate)}</span>

            <span className="text-slate-400">Required By</span>
            <span className="text-slate-100 font-medium">{formatShortDate(req.requiredByDate)}</span>

            <span className="text-slate-400">Requested By</span>
            <span className="text-slate-100 font-medium">{req.requestedByName}</span>

            <span className="text-slate-400">Reporting Manager</span>
            <span className="text-slate-100 font-medium">{req.reportingManagerName || '—'}</span>

            <span className="text-slate-400">Work Location</span>
            <span className="text-slate-100 font-medium">{req.workLocation}</span>

            <span className="text-slate-400">Budget Flag</span>
            <span className="text-slate-100 font-medium">
              {req.isBudgeted ? 'Budgeted' : 'Non-Budgeted'}
            </span>

            {showFinancial && (
              <>
                <span className="text-slate-400">Salary Band / CTC</span>
                <span className="text-emerald-300 font-semibold tabular-nums">
                  {req.budgetedCtcQAR
                    ? `QAR ${req.budgetedCtcQAR.toLocaleString()}/mo`
                    : req.salaryBandMin || req.salaryBandMax
                    ? `QAR ${(req.salaryBandMin || 0).toLocaleString()}–${(req.salaryBandMax || 0).toLocaleString()}`
                    : '—'}
                </span>
              </>
            )}
          </div>

          <div className="pt-2 border-t border-slate-800 space-y-1.5">
            <div className="font-bold text-amber-300">{req.reason} Specifics</div>
            {req.reason === 'New Project Mobilization' && (
              <div className="text-slate-300 space-y-1">
                <div>Project: <strong>{req.projectName}</strong></div>
                <div>Mobilization: {formatShortDate(req.mobilizationDate)} &middot; Duration: {req.projectDuration}</div>
                <div>BOQ Ref: <span className="font-mono">{req.budgetBoqReference}</span></div>
              </div>
            )}
            {req.requestType === 'Replacement' && (
              <div className="text-slate-300 space-y-1">
                <div>Replaced Employee: <strong>{req.replacedEmployeeName || req.replacedEmployeeId}</strong></div>
                {req.reason === 'Resignation' && (
                  <div>Resigned: {formatShortDate(req.resignationDate)} &middot; LWD: {formatShortDate(req.lastWorkingDay)}</div>
                )}
                {req.reason === 'Promotion' && (
                  <div>New Position: {req.newPosition} &middot; Effective: {formatShortDate(req.promotionEffectiveDate)}</div>
                )}
                {req.reason === 'Transfer' && (
                  <div>Transferred To: {req.transferredToDepartment} {req.transferredToLocation} &middot; Effective: {formatShortDate(req.transferEffectiveDate)}</div>
                )}
                {req.reason === 'Termination' && (
                  <div>Terminated: {formatShortDate(req.terminationDate)} &middot; HR Ref: {req.hrApprovalReference}</div>
                )}
                {req.reason === 'Non-Performance' && (
                  <div>PIP Ref: {req.appraisalPipReference} &middot; Separation: {formatShortDate(req.separationDate)}</div>
                )}
                <div className="pt-1">
                  Backfill Status:{' '}
                  <strong className={req.replacedBackfilled ? 'text-emerald-400' : 'text-amber-300'}>
                    {req.replacedBackfilled ? `Backfilled (${formatShortDate(req.replacedBackfilledAt)})` : 'Pending Joiner'}
                  </strong>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Approval Timeline */}
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <h3 className="text-sm font-bold text-white">Approval Workflow Timeline</h3>
            <span className="text-[11px] text-slate-400">
              Matrix: {matchedMatrixRule?.ruleName || 'Standard Approval Chain'}
            </span>
          </div>

          {steps.length === 0 ? (
            <div className="text-xs text-slate-500 py-6 text-center">
              Requisition has not been submitted into approval workflow yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {steps.map(step => (
                <div
                  key={step.id}
                  className={`p-3 rounded-xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    step.status === 'Approved'
                      ? 'bg-emerald-950/20 border-emerald-500/30'
                      : step.status === 'Pending'
                      ? 'bg-amber-950/25 border-amber-500/40'
                      : step.status === 'Rejected'
                      ? 'bg-rose-950/25 border-rose-500/40'
                      : step.status === 'Returned'
                      ? 'bg-orange-950/25 border-orange-500/40'
                      : 'bg-slate-950/60 border-slate-800 opacity-75'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {step.status === 'Approved' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />}
                    {step.status === 'Pending' && <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />}
                    {step.status === 'Rejected' && <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />}
                    {step.status === 'Returned' && <Clock className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />}
                    {step.status === 'Skipped' && <SkipForward className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />}
                    {step.status === 'Queued' && <Clock className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />}

                    <div>
                      <div className="font-bold text-white flex flex-wrap items-center gap-2">
                        <span>{step.stepOrder}. {step.stepLabel}</span>
                        <span className="text-[11px] font-normal text-slate-400">({step.roleGroup} &middot; SLA {step.slaHours}h)</span>
                        {step.status === 'Pending' && <SlaStatusPill step={step} />}
                      </div>
                      {step.actedBy && (
                        <div className="text-[11px] text-slate-300 mt-0.5">
                          {step.status} by <strong>{step.actedBy}</strong> ({step.actedByRole}) on {formatShortDateTime(step.actedAt)}
                        </div>
                      )}
                      {step.comments && (
                        <div className="text-[11px] text-slate-300 mt-0.5 italic">
                          &ldquo;{step.comments}&rdquo;
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300 shrink-0">
                    {step.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Job Description Preview & Version History */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <GitBranch className="w-4 h-4 text-amber-400" />
              Job Description &amp; Version Control
            </h3>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {req.jdLocked
                ? 'Approved JD is locked. Any modification creates a new version with full audit history.'
                : 'Draft/review JD version history.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {jdVersions.length > 0 && (
              <select
                value={activeJd?.id || ''}
                onChange={e => setSelectedJdId(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
              >
                {jdVersions.map(v => (
                  <option key={v.id} value={v.id}>
                    JD v{v.version} {v.isCurrent ? '(Current)' : '(Archived)'} &mdash; {formatShortDate(v.editedAt)}
                  </option>
                ))}
              </select>
            )}
            {caps.canEditGradeAndJDInReview && activeJd && (
              <button
                type="button"
                onClick={openVersionCreator}
                className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-semibold"
              >
                Create New JD Version (v{(jdVersions[0]?.version || 1) + 1})
              </button>
            )}
          </div>
        </div>

        {activeJd ? (
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-lg bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
              <span>
                Version <strong className="text-white">v{activeJd.version}</strong> &middot; Authored by{' '}
                <strong className="text-slate-200">{activeJd.editedBy}</strong> on {formatShortDateTime(activeJd.editedAt)}
              </span>
              {activeJd.changeSummary && (
                <span className="text-amber-300">Note: {activeJd.changeSummary}</span>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <div className="font-bold text-slate-300">Purpose of Role</div>
                <p className="text-slate-200 whitespace-pre-line bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
                  {activeJd.purposeOfRole || '—'}
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="font-bold text-slate-300">Reporting Line &amp; Experience</div>
                <div className="bg-slate-950/60 border border-slate-800/80 rounded-lg p-3 space-y-1.5 text-slate-200">
                  <div><strong>Reporting:</strong> {activeJd.reportingLine || '—'}</div>
                  <div><strong>Education:</strong> {activeJd.minimumEducation || '—'}</div>
                  <div><strong>Certifications:</strong> {activeJd.preferredCertifications || 'Optional'}</div>
                  <div>
                    <strong>Experience:</strong> {activeJd.minExperienceYears}–{activeJd.maxExperienceYears} years ({activeJd.industryExperience || '—'})
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="font-bold text-slate-300">Key Responsibilities</div>
              <p className="text-slate-200 whitespace-pre-line bg-slate-950/60 border border-slate-800/80 rounded-lg p-3">
                {activeJd.keyResponsibilities || '—'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <div className="font-bold text-slate-300 mb-1.5">Technical Skills</div>
                <div className="flex flex-wrap gap-1.5">
                  {activeJd.technicalSkills.map(s => (
                    <span key={s} className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[11px]">
                      {s}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <div className="font-bold text-slate-300 mb-1.5">Soft Skills</div>
                <div className="flex flex-wrap gap-1.5">
                  {activeJd.softSkills.map(s => (
                    <span key={s} className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 text-[11px]">
                      {s}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-xs text-rose-400">No Job Description attached yet.</div>
        )}
      </div>

      {/* Supporting Docs & Linked Recruitment / Hires */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white border-b border-slate-800 pb-2">
            Supporting Attachments ({docs.length})
          </h3>
          {docs.length === 0 ? (
            <div className="text-xs text-slate-500">No supporting documents attached.</div>
          ) : (
            <div className="space-y-2">
              {docs.map(d => (
                <div key={d.id} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="w-4 h-4 text-amber-400 shrink-0" />
                    <div className="truncate">
                      <div className="font-semibold text-white truncate">{d.fileName}</div>
                      <div className="text-[11px] text-slate-400">{d.docType} &middot; {formatShortDate(d.uploadedAt)}</div>
                    </div>
                  </div>
                  {d.fileUrl && (
                    <a
                      href={d.fileUrl}
                      download={d.fileName}
                      className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 inline-flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" /> Save
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white border-b border-slate-800 pb-2">
            Linked Job Postings &amp; Joined Employees
          </h3>
          <div className="space-y-2 text-xs">
            <div className="text-slate-400 font-semibold">Job Postings ({linkedJobs.length})</div>
            {linkedJobs.length === 0 ? (
              <div className="text-slate-500">No Job Postings published yet.</div>
            ) : (
              linkedJobs.map(j => (
                <div key={j.id} className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-white">{j.title} ({j.jobCode})</div>
                    <div className="text-[11px] text-slate-400">{j.department} &middot; {j.openPositions} positions &middot; {j.hiredCount} hired</div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-teal-500/20 text-teal-300 text-[11px]">{j.status}</span>
                </div>
              ))
            )}

            <div className="text-slate-400 font-semibold pt-2">Hired Employees ({hiredEmps.length})</div>
            {hiredEmps.length === 0 ? (
              <div className="text-slate-500">No joiners linked yet.</div>
            ) : (
              hiredEmps.map(emp => (
                <div key={emp.id} className="p-2.5 rounded-lg bg-emerald-950/25 border border-emerald-500/30 flex items-center gap-2">
                  <Users className="w-4 h-4 text-emerald-400" />
                  <div>
                    <div className="font-semibold text-white">#{emp.empNo} &mdash; {emp.name}</div>
                    <div className="text-[11px] text-slate-300">{emp.designation} &middot; Joined {emp.doj}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Audit Log */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
        <h3 className="text-sm font-bold text-white flex items-center gap-2 border-b border-slate-800 pb-2">
          <History className="w-4 h-4 text-amber-400" />
          Complete Audit Log ({auditLogs.length})
        </h3>
        <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
          {auditLogs.map(log => (
            <div key={log.id} className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-amber-300">{log.action}</div>
                <div className="text-[11px] text-slate-400 tabular-nums">
                  {formatShortDateTime(log.timestamp)} &middot; {log.actorName} ({log.actorRole})
                </div>
              </div>
              <div className="text-slate-200">{log.comments}</div>
              {log.fieldChanges && log.fieldChanges.length > 0 && (
                <div className="pt-1 space-y-0.5 text-[11px] text-slate-400">
                  {log.fieldChanges.map((fc, idx) => (
                    <div key={idx}>
                      <strong>{fc.label}:</strong>{' '}
                      <span className="line-through text-rose-400">{String(fc.oldValue ?? 'empty')}</span> &rarr;{' '}
                      <span className="text-emerald-300">{String(fc.newValue ?? 'empty')}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Post-Approval New JD Version Modal */}
      {showVersionModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-2xl w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <h3 className="text-base font-bold text-white">
              Create New JD Version (v{(jdVersions[0]?.version || 1) + 1}) &mdash; {req.requisitionNo}
            </h3>
            <p className="text-xs text-slate-400">
              Approved JDs are immutable. Saving creates a new audited version and preserves v{jdVersions[0]?.version || 1} in version history.
            </p>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Purpose of Role</label>
                <textarea
                  rows={2}
                  value={newPurpose}
                  onChange={e => setNewPurpose(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 text-slate-100"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-300 mb-1">Key Responsibilities</label>
                <textarea
                  rows={4}
                  value={newResp}
                  onChange={e => setNewResp(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2 text-slate-100"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Minimum Education</label>
                  <input
                    type="text"
                    value={newMinEdu}
                    onChange={e => setNewMinEdu(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Min Experience (Yrs)</label>
                  <input
                    type="number"
                    min={0}
                    value={newMinExp}
                    onChange={e => setNewMinExp(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">Max Experience (Yrs)</label>
                  <input
                    type="number"
                    min={0}
                    value={newMaxExp}
                    onChange={e => setNewMaxExp(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-amber-300 mb-1">
                  Mandatory Change Summary (What Changed &amp; Why) <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={changeSummary}
                  onChange={e => setChangeSummary(e.target.value)}
                  placeholder="e.g. Updated QA/QC certification requirement per client addendum"
                  className="w-full bg-slate-950 border border-amber-500/40 rounded-lg px-3 py-2 text-slate-100"
                />
              </div>
            </div>

            {versionErr && (
              <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-300">
                {versionErr}
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowVersionModal(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveNewJdVersion}
                className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold"
              >
                Create Version &amp; Log Audit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
