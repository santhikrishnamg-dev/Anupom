import React, { useMemo, useState } from 'react';
import {
  Employee,
  EmployeeFileChangeAction,
  EmployeeFileChangeLog,
  UserRole,
} from '../types';
import { useHR } from '../context/HRContext';
import { formatAuditDateTime } from '../utils/employeeAuditUtils';
import {
  History,
  Clock,
  User,
  Search,
  Lock,
  FilePlus2,
  FileEdit,
  GitBranch,
  FolderOpen,
  Key,
  TrendingUp,
  RefreshCw,
  ArrowRight,
  CalendarClock,
} from 'lucide-react';

interface EmployeeChangeLogTabProps {
  employee: Employee;
  changeLogs: EmployeeFileChangeLog[];
  currentRole: UserRole;
}

type LogFilterGroup =
  | 'All'
  | 'Profile Edits'
  | 'Org Chart'
  | 'Documents'
  | 'Role & Access'
  | 'Career & Status';

const ACTION_BADGE_MAP: Record<
  EmployeeFileChangeAction,
  { bg: string; text: string; border: string }
> = {
  Created: {
    bg: 'bg-emerald-500/15',
    text: 'text-emerald-300',
    border: 'border-emerald-500/40',
  },
  Updated: {
    bg: 'bg-sky-500/15',
    text: 'text-sky-300',
    border: 'border-sky-500/40',
  },
  'Org Chart Updated': {
    bg: 'bg-indigo-500/15',
    text: 'text-indigo-300',
    border: 'border-indigo-500/40',
  },
  'Document Uploaded': {
    bg: 'bg-amber-500/15',
    text: 'text-amber-300',
    border: 'border-amber-500/40',
  },
  'Document Updated': {
    bg: 'bg-amber-500/15',
    text: 'text-amber-200',
    border: 'border-amber-500/40',
  },
  'Document Deleted': {
    bg: 'bg-rose-500/15',
    text: 'text-rose-300',
    border: 'border-rose-500/40',
  },
  'Role / Access Updated': {
    bg: 'bg-purple-500/15',
    text: 'text-purple-300',
    border: 'border-purple-500/40',
  },
  'Career Change': {
    bg: 'bg-teal-500/15',
    text: 'text-teal-300',
    border: 'border-teal-500/40',
  },
  'Status Changed': {
    bg: 'bg-orange-500/15',
    text: 'text-orange-300',
    border: 'border-orange-500/40',
  },
};

function renderActionIcon(action: EmployeeFileChangeAction) {
  switch (action) {
    case 'Created':
      return <FilePlus2 className="w-3.5 h-3.5 text-emerald-400" />;
    case 'Org Chart Updated':
      return <GitBranch className="w-3.5 h-3.5 text-indigo-400" />;
    case 'Document Uploaded':
    case 'Document Updated':
    case 'Document Deleted':
      return <FolderOpen className="w-3.5 h-3.5 text-amber-400" />;
    case 'Role / Access Updated':
      return <Key className="w-3.5 h-3.5 text-purple-400" />;
    case 'Career Change':
      return <TrendingUp className="w-3.5 h-3.5 text-teal-400" />;
    case 'Status Changed':
      return <RefreshCw className="w-3.5 h-3.5 text-orange-400" />;
    default:
      return <FileEdit className="w-3.5 h-3.5 text-sky-400" />;
  }
}

function matchesFilterGroup(log: EmployeeFileChangeLog, filter: LogFilterGroup): boolean {
  if (filter === 'All') return true;
  if (filter === 'Org Chart') {
    return (
      log.action === 'Org Chart Updated' ||
      log.changes.some((c) => c.field === 'reportingManagerId' || c.category === 'Organization Chart')
    );
  }
  if (filter === 'Documents') {
    return (
      log.action === 'Document Uploaded' ||
      log.action === 'Document Updated' ||
      log.action === 'Document Deleted'
    );
  }
  if (filter === 'Role & Access') {
    return log.action === 'Role / Access Updated';
  }
  if (filter === 'Career & Status') {
    return log.action === 'Career Change' || log.action === 'Status Changed';
  }
  // Profile Edits
  return log.action === 'Created' || log.action === 'Updated';
}

export const EmployeeChangeLogTab: React.FC<EmployeeChangeLogTabProps> = ({
  employee,
  changeLogs,
  currentRole,
}) => {
  const { canViewSalary, currentUser } = useHR();
  const [filterGroup, setFilterGroup] = useState<LogFilterGroup>('All');
  const [searchTerm, setSearchTerm] = useState('');

  const salaryVisible = canViewSalary(currentRole, currentUser);

  const employeeLogs = useMemo(() => {
    const matched = changeLogs.filter(
      (log) =>
        log.employeeId === employee.id ||
        (log.empNo && employee.empNo && log.empNo === employee.empNo)
    );
    return [...matched].sort((a, b) => {
      const ta = new Date(a.timestamp).getTime() || 0;
      const tb = new Date(b.timestamp).getTime() || 0;
      return tb - ta;
    });
  }, [changeLogs, employee.id, employee.empNo]);

  const filteredLogs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return employeeLogs.filter((log) => {
      if (!matchesFilterGroup(log, filterGroup)) return false;
      if (!q) return true;
      const inHeader =
        log.summary.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.changedBy.toLowerCase().includes(q) ||
        (log.changedByRole || '').toLowerCase().includes(q) ||
        log.recordedDate.toLowerCase().includes(q);
      const inDiffs = log.changes.some(
        (d) =>
          d.label.toLowerCase().includes(q) ||
          (!d.isSensitive &&
            (d.oldValue.toLowerCase().includes(q) || d.newValue.toLowerCase().includes(q)))
      );
      return inHeader || inDiffs;
    });
  }, [employeeLogs, filterGroup, searchTerm]);

  const createdFormatted = formatAuditDateTime(employee.createdAt || employee.doj);
  const updatedFormatted = employee.updatedAt
    ? formatAuditDateTime(employee.updatedAt)
    : employeeLogs[0]
      ? {
          recordedDate: employeeLogs[0].recordedDate,
          recordedTime: employeeLogs[0].recordedTime,
          displayDateTime: `${employeeLogs[0].recordedDate} at ${employeeLogs[0].recordedTime}`,
        }
      : null;

  const filterOptions: LogFilterGroup[] = [
    'All',
    'Profile Edits',
    'Org Chart',
    'Documents',
    'Role & Access',
    'Career & Status',
  ];

  return (
    <div className="space-y-4">
      {/* File Creation & Audit Summary Banner */}
      <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <History className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                Employee File Change Audit Trail
              </h3>
              <p className="text-[11px] text-slate-400">
                Every creation, edit, document upload, org chart assignment, and status change recorded with exact date &amp; time.
              </p>
            </div>
          </div>
          <span className="self-start sm:self-auto px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono text-[11px] font-bold">
            {employeeLogs.length} Event{employeeLogs.length === 1 ? '' : 's'} Logged
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1">
              <CalendarClock className="w-3 h-3 text-emerald-400" />
              <span>File Created</span>
            </span>
            <p className="font-mono text-emerald-300 font-bold mt-1">
              {createdFormatted.displayDateTime}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              By: {employee.createdBy || 'HR & Admin System'}
              {employee.createdByRole ? ` (${employee.createdByRole})` : ''}
            </p>
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1">
              <Clock className="w-3 h-3 text-sky-400" />
              <span>Last Modified</span>
            </span>
            <p className="font-mono text-sky-300 font-bold mt-1">
              {updatedFormatted ? updatedFormatted.displayDateTime : 'No edits recorded yet'}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              By: {employee.updatedBy || employeeLogs[0]?.changedBy || '—'}
            </p>
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3">
            <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1">
              <User className="w-3 h-3 text-amber-400" />
              <span>Employee File ID</span>
            </span>
            <p className="font-mono text-white font-bold mt-1">
              #{employee.empNo} — {employee.name}
            </p>
            <p className="text-[11px] text-slate-400 mt-0.5 truncate">
              {employee.designation} • {employee.department}
            </p>
          </div>
        </div>
      </div>

      {/* Filter Chips & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterOptions.map((opt) => {
            const count = employeeLogs.filter((l) => matchesFilterGroup(l, opt)).length;
            const active = filterGroup === opt;
            return (
              <button
                key={opt}
                type="button"
                onClick={() => setFilterGroup(opt)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition flex items-center gap-1.5 cursor-pointer border ${
                  active
                    ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                }`}
              >
                <span>{opt}</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono ${
                    active ? 'bg-slate-950 text-amber-300' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search fields, user, date..."
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400"
          />
        </div>
      </div>

      {/* Chronological Audit Timeline */}
      {filteredLogs.length === 0 ? (
        <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-8 text-center space-y-2">
          <History className="w-8 h-8 text-slate-500 mx-auto" />
          <p className="text-sm font-bold text-slate-200">No Matching Change Logs</p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Every future edit, org chart assignment, role change, or document upload to this employee file will appear here with exact date and time.
          </p>
        </div>
      ) : (
        <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
          {filteredLogs.map((log) => {
            const badge = ACTION_BADGE_MAP[log.action] || ACTION_BADGE_MAP.Updated;
            const dt = formatAuditDateTime(log.timestamp);
            const displayDate = log.recordedDate || dt.recordedDate;
            const displayTime = log.recordedTime || dt.recordedTime;

            return (
              <div
                key={log.id}
                className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3 hover:border-slate-700 transition"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center flex-wrap gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${badge.bg} ${badge.text} ${badge.border}`}
                    >
                      {renderActionIcon(log.action)}
                      <span>{log.action}</span>
                    </span>
                    <span className="text-xs font-semibold text-white">{log.summary}</span>
                  </div>

                  {/* Exact Date & Time Badge */}
                  <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 px-2.5 py-1 rounded-lg font-mono text-[11px] text-amber-300 shrink-0 self-start sm:self-auto">
                    <Clock className="w-3 h-3 text-amber-400" />
                    <span className="font-bold">{displayDate}</span>
                    <span className="text-slate-500">•</span>
                    <span>{displayTime}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-[11px] text-slate-400">
                  <User className="w-3.5 h-3.5 text-slate-500" />
                  <span>
                    Changed by <strong className="text-slate-200">{log.changedBy}</strong>
                    {log.changedByRole ? (
                      <span className="text-slate-400"> ({log.changedByRole})</span>
                    ) : null}
                  </span>
                </div>

                {log.changes && log.changes.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-slate-800/90 bg-slate-900/50">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-900 text-slate-400 uppercase text-[10px]">
                        <tr>
                          <th className="py-2 px-3">Field Changed</th>
                          <th className="py-2 px-3">Previous Value</th>
                          <th className="py-2 px-3">New Value</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {log.changes.map((diff, idx) => {
                          const masked = Boolean(diff.isSensitive && !salaryVisible);
                          return (
                            <tr key={`${log.id}-${diff.field}-${idx}`} className="hover:bg-slate-800/30">
                              <td className="py-2 px-3 font-semibold text-slate-200 whitespace-nowrap">
                                <span>{diff.label}</span>
                                {diff.category && (
                                  <span className="ml-2 text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 font-normal">
                                    {diff.category}
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-slate-400 font-mono break-all">
                                {masked ? (
                                  <span className="inline-flex items-center gap-1 text-slate-500 italic">
                                    <Lock className="w-3 h-3" />
                                    <span>Confidential (Restricted)</span>
                                  </span>
                                ) : (
                                  diff.oldValue || '—'
                                )}
                              </td>
                              <td className="py-2 px-3 font-mono break-all">
                                {masked ? (
                                  <span className="inline-flex items-center gap-1 text-slate-500 italic">
                                    <Lock className="w-3 h-3" />
                                    <span>Confidential (Restricted)</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 text-emerald-300 font-semibold">
                                    <ArrowRight className="w-3 h-3 text-emerald-500 shrink-0" />
                                    <span>{diff.newValue || '—'}</span>
                                  </span>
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
            );
          })}
        </div>
      )}
    </div>
  );
};
