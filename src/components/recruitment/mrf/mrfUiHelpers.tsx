import React from 'react';
import {
  RequisitionStatus,
  RequisitionPriority,
  RequisitionApprovalStep,
} from '../../../types';
import { getStepSlaInfo } from '../../../utils/manpowerRequisitionService';

export const STATUS_BADGE_MAP: Record<RequisitionStatus, string> = {
  Draft: 'bg-slate-800 text-slate-300 border-slate-700',
  Submitted: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  'HOD Approval': 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  'HR Review': 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  'Finance/Budget Approval': 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  'Management/GM Approval': 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  Approved: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  'Open for Recruitment': 'bg-teal-500/20 text-teal-300 border-teal-500/40',
  'Filled/Closed': 'bg-green-500/20 text-green-300 border-green-500/40',
  Rejected: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  'Returned for Correction': 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  Cancelled: 'bg-slate-800/80 text-slate-500 border-slate-700',
};

export const PRIORITY_BADGE_MAP: Record<RequisitionPriority, string> = {
  Low: 'bg-slate-800 text-slate-300 border-slate-700',
  Medium: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  High: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Urgent: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
};

export const StatusBadge: React.FC<{ status: RequisitionStatus }> = ({ status }) => (
  <span
    className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border whitespace-nowrap ${
      STATUS_BADGE_MAP[status] || STATUS_BADGE_MAP.Draft
    }`}
  >
    {status}
  </span>
);

export const PriorityBadge: React.FC<{ priority: RequisitionPriority }> = ({ priority }) => (
  <span
    className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border whitespace-nowrap ${
      PRIORITY_BADGE_MAP[priority] || PRIORITY_BADGE_MAP.Medium
    }`}
  >
    {priority}
  </span>
);

export const SlaStatusPill: React.FC<{ step?: RequisitionApprovalStep }> = ({ step }) => {
  if (!step || step.status !== 'Pending') return null;
  const info = getStepSlaInfo(step);
  if (info.isOverdue) {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/40 whitespace-nowrap tabular-nums">
        {info.label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 whitespace-nowrap tabular-nums">
      {info.label}
    </span>
  );
};

export function formatShortDateTime(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatShortDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
