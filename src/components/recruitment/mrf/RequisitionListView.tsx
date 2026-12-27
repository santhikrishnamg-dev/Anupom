import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  Eye,
  Edit3,
  Briefcase,
  XCircle,
  Lock,
  AlertTriangle,
  CheckCircle2,
  FileWarning,
  Users,
} from 'lucide-react';
import { useHR } from '../../../context/HRContext';
import {
  ManpowerRequisition,
  RequisitionReason,
  RequisitionRequestType,
  RequisitionStatus,
} from '../../../types';
import {
  canUserViewRequisition,
  getMRFRoleCapabilities,
  getStepSlaInfo,
} from '../../../utils/manpowerRequisitionService';
import { StatusBadge, PriorityBadge, SlaStatusPill, formatShortDate } from './mrfUiHelpers';

interface RequisitionListViewProps {
  onCreateNew: () => void;
  onEdit: (reqId: string) => void;
  onViewDetail: (reqId: string) => void;
  onNotice: (msg: string, isError?: boolean) => void;
}

const ALL_STATUSES: RequisitionStatus[] = [
  'Draft',
  'HOD Approval',
  'HR Review',
  'Finance/Budget Approval',
  'Management/GM Approval',
  'Approved',
  'Open for Recruitment',
  'Filled/Closed',
  'Returned for Correction',
  'Rejected',
  'Cancelled',
];

const ALL_REASONS: RequisitionReason[] = [
  'New Project Mobilization',
  'Resignation',
  'Promotion',
  'Transfer',
  'Termination',
  'Non-Performance',
];

export const RequisitionListView: React.FC<RequisitionListViewProps> = ({
  onCreateNew,
  onEdit,
  onViewDetail,
  onNotice,
}) => {
  const {
    manpowerRequisitions,
    requisitionApprovals,
    requisitionAuditLogs,
    departments,
    currentRole,
    currentUser,
    openRequisitionForRecruitment,
    cancelManpowerRequisition,
    canViewSalary,
  } = useHR();

  const caps = getMRFRoleCapabilities(currentRole, currentUser);
  const canCreateDraft = caps.isAdmin || caps.isHR || caps.isHOD || caps.isDepartmentUser;
  const showFinancial = canViewSalary(currentRole, currentUser) || caps.isFinance || caps.isGM;

  const [searchTerm, setSearchTerm] = useState('');
  const [filterDept, setFilterDept] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');
  const [filterType, setFilterType] = useState<'All' | RequisitionRequestType>('All');
  const [filterReason, setFilterReason] = useState('All');
  const [cancelTarget, setCancelTarget] = useState<ManpowerRequisition | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  const visibleRequisitions = useMemo(() => {
    return manpowerRequisitions.filter(req =>
      canUserViewRequisition(req, currentRole, currentUser)
    );
  }, [manpowerRequisitions, currentRole, currentUser]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return visibleRequisitions.filter(r => {
      if (filterDept !== 'All' && r.department !== filterDept) return false;
      if (filterStatus !== 'All' && r.status !== filterStatus) return false;
      if (filterType !== 'All' && r.requestType !== filterType) return false;
      if (filterReason !== 'All' && r.reason !== filterReason) return false;
      if (!q) return true;
      return (
        r.requisitionNo.toLowerCase().includes(q) ||
        r.jobTitle.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        (r.projectName || '').toLowerCase().includes(q) ||
        (r.replacedEmployeeName || '').toLowerCase().includes(q) ||
        r.requestedByName.toLowerCase().includes(q)
      );
    });
  }, [visibleRequisitions, filterDept, filterStatus, filterType, filterReason, searchTerm]);

  const kpis = useMemo(() => {
    const total = visibleRequisitions.length;
    const inApproval = visibleRequisitions.filter(r =>
      ['Submitted', 'HOD Approval', 'HR Review', 'Finance/Budget Approval', 'Management/GM Approval'].includes(r.status)
    ).length;
    const openForRec = visibleRequisitions.filter(r => r.status === 'Approved' || r.status === 'Open for Recruitment').length;
    const vacanciesApproved = visibleRequisitions
      .filter(r => !['Draft', 'Rejected', 'Cancelled'].includes(r.status))
      .reduce((acc, r) => acc + (r.vacancies || 0), 0);
    const vacanciesFilled = visibleRequisitions.reduce((acc, r) => acc + (r.filledVacancies || 0), 0);
    return { total, inApproval, openForRec, vacanciesApproved, vacanciesFilled };
  }, [visibleRequisitions]);

  const handleExportCSV = () => {
    const headers = [
      'Requisition No',
      'Date',
      'Department',
      'Request Type',
      'Reason',
      'Job Title',
      'Grade',
      'Vacancies',
      'Filled',
      'Status',
      'Priority',
      'Budgeted',
      'Required By',
      'JD Version',
      'Requested By',
    ];
    const rows = filtered.map(r => [
      r.requisitionNo,
      r.requisitionDate,
      r.department,
      r.requestType,
      r.reason,
      r.jobTitle,
      r.gradeLevel,
      r.vacancies,
      r.filledVacancies,
      r.status,
      r.priority,
      r.isBudgeted ? 'Budgeted' : 'Non-Budgeted',
      r.requiredByDate,
      `v${r.currentJdVersion}`,
      r.requestedByName,
    ]);
    const csv = [headers, ...rows]
      .map(row => row.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `manpower_requisitions_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotice(`Exported ${filtered.length} Manpower Requisition(s) to CSV.`);
  };

  const handleOpenRecruitment = (req: ManpowerRequisition) => {
    const res = openRequisitionForRecruitment(req.id, { createJobPosting: true });
    onNotice(res.message, !res.success);
  };

  const handleConfirmCancel = () => {
    if (!cancelTarget) return;
    const res = cancelManpowerRequisition(cancelTarget.id, cancelReason);
    onNotice(res.message, !res.success);
    setCancelTarget(null);
    setCancelReason('');
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Total Requisitions</div>
          <div className="text-2xl font-bold text-white mt-1 tabular-nums">{kpis.total}</div>
          <div className="text-[11px] text-slate-500 mt-1">Department &amp; company MRF ledger</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">In Approval Workflow</div>
          <div className="text-2xl font-bold text-amber-300 mt-1 tabular-nums">{kpis.inApproval}</div>
          <div className="text-[11px] text-slate-500 mt-1">HOD / HR / Finance / GM queue</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Approved &amp; Open Roles</div>
          <div className="text-2xl font-bold text-teal-300 mt-1 tabular-nums">{kpis.openForRec}</div>
          <div className="text-[11px] text-slate-500 mt-1">Cleared for ATS &amp; hiring</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Approved Headcount Fill</div>
          <div className="text-2xl font-bold text-emerald-400 mt-1 tabular-nums">
            {kpis.vacanciesFilled} <span className="text-sm text-slate-500 font-normal">/ {kpis.vacanciesApproved}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Joined vs approved vacancies</div>
        </div>
      </div>

      {/* Filters & Action Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search MRF #, job title, project, replaced employee..."
              className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500/60"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCSV}
              className="px-3 py-2 bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-300 rounded-lg text-xs font-medium flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
            {canCreateDraft && (
              <button
                type="button"
                onClick={onCreateNew}
                className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm"
              >
                <Plus className="w-4 h-4" />
                New Manpower Requisition
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-800/80">
          <select
            value={filterDept}
            onChange={e => setFilterDept(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500/60"
          >
            <option value="All">All Departments</option>
            {departments.map(d => (
              <option key={d.id} value={d.name}>{d.name}</option>
            ))}
          </select>

          <select
            value={filterStatus}
            onChange={e => setFilterStatus(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500/60"
          >
            <option value="All">All Workflow Statuses</option>
            {ALL_STATUSES.map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <select
            value={filterType}
            onChange={e => setFilterType(e.target.value as any)}
            className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500/60"
          >
            <option value="All">All Request Types</option>
            <option value="New Position">New Position</option>
            <option value="Replacement">Replacement</option>
          </select>

          <select
            value={filterReason}
            onChange={e => setFilterReason(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500/60"
          >
            <option value="All">All Reasons</option>
            {ALL_REASONS.map(rs => (
              <option key={rs} value={rs}>{rs}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-950/90 border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-3 px-4">Requisition</th>
                <th className="py-3 px-4">Position &amp; Department</th>
                <th className="py-3 px-4">Type &amp; Reason</th>
                <th className="py-3 px-4">JD / Budget</th>
                <th className="py-3 px-4">Vacancies</th>
                <th className="py-3 px-4">Status &amp; SLA</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-500">
                    No Manpower Requisitions match your filters.
                  </td>
                </tr>
              ) : (
                filtered.map(req => {
                  const activeStep = requisitionApprovals.find(
                    s => s.requisitionId === req.id && s.status === 'Pending'
                  );
                  const sla = activeStep ? getStepSlaInfo(activeStep) : null;
                  const canEdit =
                    (req.status === 'Draft' || req.status === 'Returned for Correction') &&
                    canCreateDraft;
                  const hasCompleteJd = (req.jdSummaryLength || 0) >= 200 || Boolean(req.jdFileName);
                  const returnNote =
                    req.returnedReason ||
                    requisitionAuditLogs.find(
                      l => l.requisitionId === req.id && l.action === 'Returned for Correction'
                    )?.comments;

                  return (
                    <tr
                      key={req.id}
                      className="hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-3 px-4 align-top">
                        <div className="font-mono font-bold text-amber-300">{req.requisitionNo}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{formatShortDate(req.requisitionDate)}</div>
                        <div className="mt-1">
                          <PriorityBadge priority={req.priority} />
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top">
                        <div className="font-semibold text-white">{req.jobTitle || 'Untitled Draft Position'}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {req.department} &middot; {req.gradeLevel} &middot; {req.employmentType}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Req by {req.requestedByName} &middot; Due {formatShortDate(req.requiredByDate)}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${
                            req.requestType === 'New Position'
                              ? 'bg-sky-500/10 text-sky-300 border-sky-500/30'
                              : 'bg-purple-500/10 text-purple-300 border-purple-500/30'
                          }`}
                        >
                          {req.requestType}
                        </span>
                        <div className="text-[11px] text-slate-300 mt-1 font-medium">{req.reason}</div>
                        {req.requestType === 'Replacement' && req.replacedEmployeeName && (
                          <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1">
                            <Users className="w-3 h-3 text-purple-400" />
                            Replaces: {req.replacedEmployeeName}
                          </div>
                        )}
                        {req.projectName && (
                          <div className="text-[11px] text-slate-500 mt-0.5">{req.projectName}</div>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top">
                        <div className="flex items-center gap-1.5">
                          {hasCompleteJd ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                              {req.jdLocked ? <Lock className="w-3 h-3" /> : <CheckCircle2 className="w-3 h-3" />}
                              JD v{req.currentJdVersion}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-rose-400 font-semibold">
                              <FileWarning className="w-3 h-3" />
                              No JD (Cannot Submit)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1">
                          {req.isBudgeted ? 'Budgeted' : 'Non-Budgeted'}
                          {showFinancial && req.budgetedCtcQAR
                            ? ` • QAR ${req.budgetedCtcQAR.toLocaleString()}`
                            : ''}
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top tabular-nums">
                        <div className="font-semibold text-white">
                          {req.filledVacancies}/{req.vacancies}
                        </div>
                        <div className="w-20 h-1.5 bg-slate-800 rounded-full overflow-hidden mt-1">
                          <div
                            className="h-full bg-emerald-500"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.round(((req.filledVacancies || 0) / Math.max(1, req.vacancies || 1)) * 100)
                              )}%`,
                            }}
                          />
                        </div>
                      </td>

                      <td className="py-3 px-4 align-top space-y-1">
                        <div>
                          <StatusBadge status={req.status} />
                        </div>
                        {activeStep && (
                          <div className="flex items-center gap-1.5">
                            <SlaStatusPill step={activeStep} />
                            {sla?.isOverdue && (
                              <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                            )}
                          </div>
                        )}
                        {req.status === 'Returned for Correction' && returnNote && (
                          <div className="text-[11px] text-orange-300 max-w-[200px] truncate" title={returnNote}>
                            Note: {returnNote}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => onViewDetail(req.id)}
                            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" /> View
                          </button>

                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => onEdit(req.id)}
                              className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-[11px] font-medium inline-flex items-center gap-1"
                            >
                              <Edit3 className="w-3 h-3" /> Edit
                            </button>
                          )}

                          {req.status === 'Approved' && caps.canOpenForRecruitment && (
                            <button
                              type="button"
                              onClick={() => handleOpenRecruitment(req)}
                              className="px-2 py-1 rounded bg-teal-500/20 hover:bg-teal-500/30 border border-teal-500/40 text-teal-200 text-[11px] font-medium inline-flex items-center gap-1"
                            >
                              <Briefcase className="w-3 h-3" /> Open Recruitment
                            </button>
                          )}

                          {!['Filled/Closed', 'Cancelled', 'Rejected'].includes(req.status) &&
                            (canCreateDraft || caps.isHR || caps.isAdmin) && (
                              <button
                                type="button"
                                onClick={() => setCancelTarget(req)}
                                title="Cancel Requisition"
                                className="p-1 rounded bg-slate-800 hover:bg-rose-950/60 text-slate-400 hover:text-rose-300"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Cancel Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-xl max-w-md w-full p-5 space-y-4">
            <h3 className="text-base font-bold text-white">
              Cancel Requisition {cancelTarget.requisitionNo}
            </h3>
            <p className="text-xs text-slate-400">
              Cancelling stops pending approvals and keeps an immutable audit record. Please provide a reason:
            </p>
            <textarea
              rows={3}
              value={cancelReason}
              onChange={e => setCancelReason(e.target.value)}
              placeholder="Reason for cancellation..."
              className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-xs text-slate-100 focus:outline-none focus:border-rose-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCancelTarget(null);
                  setCancelReason('');
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-medium"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleConfirmCancel}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                Confirm Cancellation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
