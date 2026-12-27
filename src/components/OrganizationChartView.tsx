import React, { useMemo, useState } from 'react';
import { Employee } from '../types';
import {
  getOrgSubtreeCounts,
  getReportingChain,
  wouldCreateOrgCycle,
} from '../utils/employeeAuditUtils';
import {
  Network,
  Users,
  ChevronDown,
  ChevronRight,
  Search,
  UserCheck,
  GitBranch,
  ArrowUpRight,
  UserPlus,
  Building2,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

interface EmployeeProfileOrgChartCardProps {
  employee: Employee;
  employees: Employee[];
  canEdit: boolean;
  onAssignManager: (employeeId: string, managerId?: string) => void;
  onSelectEmployee: (emp: Employee) => void;
  compact?: boolean;
}

function getInitials(name: string): string {
  return (name || 'EM')
    .split(' ')
    .filter(Boolean)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export const EmployeeProfileOrgChartCard: React.FC<EmployeeProfileOrgChartCardProps> = ({
  employee,
  employees,
  canEdit,
  onAssignManager,
  onSelectEmployee,
  compact = false,
}) => {
  const [feedback, setFeedback] = useState<string | null>(null);

  const reportingChain = useMemo(
    () => getReportingChain(employees, employee),
    [employees, employee]
  );

  const currentManager = useMemo(() => {
    if (!employee.reportingManagerId) return null;
    return employees.find((e) => e.id === employee.reportingManagerId) || null;
  }, [employees, employee.reportingManagerId]);

  const { directReports, totalSubordinates } = useMemo(
    () => getOrgSubtreeCounts(employees, employee.id),
    [employees, employee.id]
  );

  const eligibleManagers = useMemo(() => {
    return employees
      .filter((cand) => cand.id !== employee.id && !wouldCreateOrgCycle(employees, employee.id, cand.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [employees, employee.id]);

  const handleManagerChange = (nextManagerId: string) => {
    const cleanId = nextManagerId || undefined;
    if (wouldCreateOrgCycle(employees, employee.id, cleanId)) return;
    onAssignManager(employee.id, cleanId);
    const mgr = cleanId ? employees.find((e) => e.id === cleanId) : null;
    setFeedback(
      mgr
        ? `✓ Reporting manager assigned to ${mgr.name} (#${mgr.empNo}) and logged.`
        : '✓ Reporting manager unassigned and logged.'
    );
    setTimeout(() => setFeedback(null), 4000);
  };

  if (compact) {
    return (
      <div className="bg-slate-950/60 p-4 rounded-xl border border-indigo-500/30 space-y-3 md:col-span-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-800">
          <div className="flex items-center space-x-2">
            <div className="w-6 h-6 rounded-lg bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 flex items-center justify-center">
              <Network className="w-3.5 h-3.5 text-indigo-400" />
            </div>
            <span className="font-bold text-indigo-300 text-xs tracking-wide uppercase">
              Organization Chart &amp; Reporting Hierarchy
            </span>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-950/60 border border-indigo-500/40 text-indigo-200 font-mono">
            {directReports.length} Direct Report{directReports.length === 1 ? '' : 's'} • {totalSubordinates} Total Team
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="text-slate-400 block text-[11px] mb-1 font-medium">
              Assigned Reporting / Line Manager:
            </label>
            {canEdit ? (
              <select
                value={employee.reportingManagerId || ''}
                onChange={(e) => handleManagerChange(e.target.value)}
                className="w-full bg-slate-900 border border-indigo-500/40 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-400"
              >
                <option value="">— Unassigned (Top / Independent) —</option>
                {eligibleManagers.map((mgr) => (
                  <option key={mgr.id} value={mgr.id}>
                    {mgr.name} (#{mgr.empNo}) — {mgr.designation}
                  </option>
                ))}
              </select>
            ) : (
              <div className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-slate-200">
                {currentManager ? (
                  <button
                    type="button"
                    onClick={() => onSelectEmployee(currentManager)}
                    className="text-indigo-300 hover:underline font-semibold flex items-center gap-1"
                  >
                    <span>
                      {currentManager.name} (#{currentManager.empNo}) — {currentManager.designation}
                    </span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                ) : (
                  <span className="text-slate-500">Unassigned</span>
                )}
              </div>
            )}
          </div>

          <div>
            <span className="text-slate-400 block text-[11px] mb-1 font-medium">
              Reporting Chain &amp; Direct Team:
            </span>
            <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 space-y-1.5">
              {reportingChain.length > 0 ? (
                <div className="flex items-center flex-wrap gap-1 text-[11px]">
                  <span className="text-slate-500">Chain:</span>
                  {reportingChain.map((mgr, idx) => (
                    <React.Fragment key={mgr.id}>
                      {idx > 0 && <ChevronRight className="w-3 h-3 text-slate-600" />}
                      <button
                        type="button"
                        onClick={() => onSelectEmployee(mgr)}
                        className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 hover:bg-indigo-500/25 font-semibold"
                      >
                        {mgr.name}
                      </button>
                    </React.Fragment>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">No upward reporting manager assigned.</p>
              )}

              {directReports.length > 0 && (
                <div className="flex items-center flex-wrap gap-1 pt-1 border-t border-slate-800/80 text-[11px]">
                  <span className="text-slate-400">Reports to {employee.name.split(' ')[0]}:</span>
                  {directReports.slice(0, 5).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => onSelectEmployee(sub)}
                      className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 font-semibold"
                    >
                      {sub.name} (#{sub.empNo})
                    </button>
                  ))}
                  {directReports.length > 5 && (
                    <span className="text-slate-400 font-mono">+{directReports.length - 5} more</span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {feedback && (
          <div className="text-[11px] text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded-lg px-3 py-1.5 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Manager Assignment Card */}
      <div className="bg-slate-950/75 border border-indigo-500/30 rounded-2xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-indigo-500/20 border border-indigo-500/40 flex items-center justify-center text-indigo-300">
              <Network className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                Organization Chart &amp; Reporting Line Assignment
              </h3>
              <p className="text-[11px] text-slate-400">
                Assign {employee.name}&apos;s reporting / line manager and view all employees reporting under {employee.name}.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-mono">
            <span className="px-2.5 py-1 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-200 font-bold">
              Direct Reports: {directReports.length}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 font-bold">
              Total Team: {totalSubordinates}
            </span>
          </div>
        </div>

        {feedback && (
          <div className="text-xs text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded-xl px-3 py-2 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          {/* Assign Reporting Manager */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 space-y-2">
            <label className="block text-[11px] uppercase font-bold text-indigo-300 tracking-wider">
              Reporting / Line Manager Assignment
            </label>
            {canEdit ? (
              <select
                value={employee.reportingManagerId || ''}
                onChange={(e) => handleManagerChange(e.target.value)}
                className="w-full bg-slate-950 border border-indigo-500/40 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-400"
              >
                <option value="">— Unassigned (Root / Top Executive) —</option>
                {eligibleManagers.map((mgr) => (
                  <option key={mgr.id} value={mgr.id}>
                    {mgr.name} (#{mgr.empNo}) — {mgr.designation} ({mgr.department})
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-slate-200 font-semibold">
                {currentManager
                  ? `${currentManager.name} (#${currentManager.empNo}) — ${currentManager.designation}`
                  : 'Unassigned'}
              </p>
            )}
            <p className="text-[11px] text-slate-400">
              Circular reporting loops are automatically prevented. Assigning a manager immediately places this employee under them in the company Organization Chart.
            </p>
          </div>

          {/* Upward Reporting Chain */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3.5 space-y-2">
            <span className="block text-[11px] uppercase font-bold text-amber-300 tracking-wider">
              Upward Management Chain
            </span>
            {reportingChain.length === 0 ? (
              <div className="text-slate-400 text-xs py-2">
                {employee.name} currently has no reporting manager assigned (Top-Level Node).
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                {reportingChain.map((mgr, idx) => (
                  <React.Fragment key={mgr.id}>
                    {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-500" />}
                    <button
                      type="button"
                      onClick={() => onSelectEmployee(mgr)}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-indigo-500/40 hover:border-indigo-400 text-left transition cursor-pointer"
                    >
                      <span className="block font-bold text-indigo-200 text-[11px]">{mgr.name}</span>
                      <span className="block text-[10px] text-slate-400">{mgr.designation}</span>
                    </button>
                  </React.Fragment>
                ))}
                <ChevronRight className="w-3.5 h-3.5 text-amber-400" />
                <div className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/40">
                  <span className="block font-bold text-amber-300 text-[11px]">{employee.name}</span>
                  <span className="block text-[10px] text-amber-200/80">{employee.designation}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Subordinates Shown Under This Employee */}
      <div className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <h4 className="text-xs font-bold text-emerald-300 uppercase tracking-wider flex items-center gap-2">
            <Users className="w-4 h-4 text-emerald-400" />
            <span>Employees Reporting Under {employee.name} ({directReports.length} Direct)</span>
          </h4>
        </div>

        {directReports.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">
            No employees are currently assigned to report directly to {employee.name}. To place employees under this manager, open their employee file or use the Organization Chart tab.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[38vh] overflow-y-auto pr-1">
            {directReports.map((sub) => {
              const subStats = getOrgSubtreeCounts(employees, sub.id);
              return (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => onSelectEmployee(sub)}
                  className="bg-slate-900/90 hover:bg-slate-800/90 border border-slate-800 hover:border-indigo-500/50 rounded-xl p-3 text-left transition flex items-center gap-3 cursor-pointer"
                >
                  {sub.photoUrl ? (
                    <img
                      src={sub.photoUrl}
                      alt={sub.name}
                      className="w-10 h-10 rounded-xl object-cover border border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-500/30 text-indigo-200 font-bold text-xs flex items-center justify-center shrink-0">
                      {getInitials(sub.name)}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-white text-xs truncate">{sub.name}</span>
                      <span className="text-[10px] font-mono text-amber-400 shrink-0">#{sub.empNo}</span>
                    </div>
                    <p className="text-[11px] text-slate-300 truncate">{sub.designation}</p>
                    <p className="text-[10px] text-slate-400 truncate">
                      {sub.department}
                      {subStats.directReports.length > 0
                        ? ` • ${subStats.directReports.length} direct report${subStats.directReports.length === 1 ? '' : 's'}`
                        : ''}
                    </p>
                  </div>
                  <ArrowUpRight className="w-4 h-4 text-slate-500 shrink-0" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

interface OrganizationChartViewProps {
  employees: Employee[];
  canEdit: boolean;
  onAssignManager: (employeeId: string, managerId?: string) => void;
  onSelectEmployee: (emp: Employee) => void;
}

export const OrganizationChartView: React.FC<OrganizationChartViewProps> = ({
  employees,
  canEdit,
  onAssignManager,
  onSelectEmployee,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState('All');
  const [focusRootId, setFocusRootId] = useState<string>('All');
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [reassigningEmpId, setReassigningEmpId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const departments = useMemo(() => {
    return Array.from(new Set(employees.map((e) => e.department).filter(Boolean))).sort();
  }, [employees]);

  const childrenMap = useMemo(() => {
    const map = new Map<string, Employee[]>();
    employees.forEach((emp) => {
      if (!emp.reportingManagerId) return;
      const mgrExists = employees.some((m) => m.id === emp.reportingManagerId);
      if (!mgrExists) return;
      const list = map.get(emp.reportingManagerId) || [];
      list.push(emp);
      map.set(emp.reportingManagerId, list);
    });
    map.forEach((list) => list.sort((a, b) => a.name.localeCompare(b.name)));
    return map;
  }, [employees]);

  // Managers who either lead at least one employee or report to someone
  const connectedEmployees = useMemo(() => {
    const hasChild = (id: string) => (childrenMap.get(id)?.length || 0) > 0;
    const hasManager = (emp: Employee) =>
      Boolean(emp.reportingManagerId && employees.some((m) => m.id === emp.reportingManagerId));
    return employees.filter((e) => hasManager(e) || hasChild(e.id));
  }, [employees, childrenMap]);

  // Root managers (people with reports who themselves have no reportingManagerId)
  const rootManagers = useMemo(() => {
    if (focusRootId !== 'All') {
      const target = employees.find((e) => e.id === focusRootId);
      return target ? [target] : [];
    }
    return employees
      .filter((e) => {
        const hasValidMgr = Boolean(
          e.reportingManagerId && employees.some((m) => m.id === e.reportingManagerId)
        );
        const leadsTeam = (childrenMap.get(e.id)?.length || 0) > 0;
        return !hasValidMgr && leadsTeam;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [employees, childrenMap, focusRootId]);

  const unassignedEmployees = useMemo(() => {
    return employees
      .filter((e) => {
        const hasValidMgr = Boolean(
          e.reportingManagerId && employees.some((m) => m.id === e.reportingManagerId)
        );
        const leadsTeam = (childrenMap.get(e.id)?.length || 0) > 0;
        return !hasValidMgr && !leadsTeam;
      })
      .filter((e) => {
        if (selectedDept !== 'All' && e.department !== selectedDept) return false;
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          e.name.toLowerCase().includes(q) ||
          e.empNo.toLowerCase().includes(q) ||
          e.designation.toLowerCase().includes(q) ||
          (e.department || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [employees, childrenMap, selectedDept, searchQuery]);

  const subtreeMatchesFilter = (node: Employee, visited = new Set<string>()): boolean => {
    if (visited.has(node.id)) return false;
    visited.add(node.id);

    const q = searchQuery.trim().toLowerCase();
    const matchesSelfDept = selectedDept === 'All' || node.department === selectedDept;
    const matchesSelfQuery =
      !q ||
      node.name.toLowerCase().includes(q) ||
      node.empNo.toLowerCase().includes(q) ||
      node.designation.toLowerCase().includes(q) ||
      (node.department || '').toLowerCase().includes(q);

    if (matchesSelfDept && matchesSelfQuery) return true;

    const kids = childrenMap.get(node.id) || [];
    return kids.some((k) => subtreeMatchesFilter(k, new Set(visited)));
  };

  const handleAssignWithFeedback = (emp: Employee, managerId?: string) => {
    if (wouldCreateOrgCycle(employees, emp.id, managerId)) return;
    onAssignManager(emp.id, managerId);
    setReassigningEmpId(null);
    const mgr = managerId ? employees.find((m) => m.id === managerId) : null;
    setToastMsg(
      mgr
        ? `✓ ${emp.name} (#${emp.empNo}) is now shown under ${mgr.name} (#${mgr.empNo}) in Organization Chart.`
        : `✓ Removed reporting manager assignment for ${emp.name} (#${emp.empNo}).`
    );
    setTimeout(() => setToastMsg(null), 4500);
  };

  const toggleCollapseAll = (collapse: boolean) => {
    if (!collapse) {
      setCollapsedIds({});
      return;
    }
    const next: Record<string, boolean> = {};
    employees.forEach((e) => {
      if ((childrenMap.get(e.id)?.length || 0) > 0) next[e.id] = true;
    });
    setCollapsedIds(next);
  };

  const renderOrgNode = (emp: Employee, depth: number, visited: Set<string>): React.ReactNode => {
    if (visited.has(emp.id)) return null;
    if (!subtreeMatchesFilter(emp)) return null;

    const nextVisited = new Set(visited);
    nextVisited.add(emp.id);

    const directReports = (childrenMap.get(emp.id) || []).filter((c) => subtreeMatchesFilter(c));
    const hasReports = directReports.length > 0;
    const isCollapsed = Boolean(collapsedIds[emp.id]);
    const stats = getOrgSubtreeCounts(employees, emp.id);
    const isReassigning = reassigningEmpId === emp.id;

    const depthAccent =
      depth === 0
        ? 'border-amber-500/50 bg-gradient-to-r from-amber-500/15 via-slate-900 to-slate-900'
        : depth === 1
          ? 'border-indigo-500/40 bg-slate-900/95'
          : 'border-slate-700/80 bg-slate-900/80';

    return (
      <div key={emp.id} className="space-y-2">
        <div className={`rounded-2xl border p-3.5 transition shadow-sm ${depthAccent}`}>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {hasReports ? (
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedIds((prev) => ({ ...prev, [emp.id]: !prev[emp.id] }))
                  }
                  className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 flex items-center justify-center text-slate-200 shrink-0 cursor-pointer"
                  title={isCollapsed ? 'Expand subordinates' : 'Collapse subordinates'}
                >
                  {isCollapsed ? (
                    <ChevronRight className="w-4 h-4 text-amber-400" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-amber-400" />
                  )}
                </button>
              ) : (
                <div className="w-7 h-7 rounded-lg bg-slate-950/60 border border-slate-800 flex items-center justify-center text-slate-600 shrink-0">
                  <GitBranch className="w-3.5 h-3.5" />
                </div>
              )}

              {emp.photoUrl ? (
                <img
                  src={emp.photoUrl}
                  alt={emp.name}
                  className="w-10 h-10 rounded-xl object-cover border border-slate-700 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300 font-bold text-xs flex items-center justify-center shrink-0">
                  {getInitials(emp.name)}
                </div>
              )}

              <div className="min-w-0">
                <div className="flex items-center flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectEmployee(emp)}
                    className="font-bold text-white hover:text-amber-300 text-sm transition text-left cursor-pointer"
                  >
                    {emp.name}
                  </button>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 text-amber-400 font-bold">
                    #{emp.empNo}
                  </span>
                  {depth === 0 && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold">
                      Manager / Head
                    </span>
                  )}
                  {stats.directReports.length > 0 && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-mono font-bold">
                      {stats.directReports.length} Direct • {stats.totalSubordinates} Team
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-300 truncate mt-0.5">
                  {emp.designation} • <span className="text-slate-400">{emp.department}</span>
                  {emp.project ? <span className="text-slate-500"> ({emp.project})</span> : null}
                </p>
              </div>
            </div>

            <div className="flex items-center flex-wrap gap-2 shrink-0">
              {canEdit && (
                isReassigning ? (
                  <div className="flex items-center gap-1.5">
                    <select
                      value={emp.reportingManagerId || ''}
                      onChange={(e) => handleAssignWithFeedback(emp, e.target.value || undefined)}
                      className="bg-slate-950 border border-indigo-400 rounded-xl px-2.5 py-1.5 text-xs text-slate-100 max-w-[230px]"
                    >
                      <option value="">— Unassign (Top Level) —</option>
                      {employees
                        .filter((m) => m.id !== emp.id && !wouldCreateOrgCycle(employees, emp.id, m.id))
                        .sort((a, b) => a.name.localeCompare(b.name))
                        .map((mgr) => (
                          <option key={mgr.id} value={mgr.id}>
                            {mgr.name} (#{mgr.empNo})
                          </option>
                        ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setReassigningEmpId(null)}
                      className="px-2 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setReassigningEmpId(emp.id)}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-indigo-300 border border-slate-700 text-[11px] font-semibold cursor-pointer"
                  >
                    Change Manager
                  </button>
                )
              )}

              <button
                type="button"
                onClick={() => onSelectEmployee(emp)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <span>Open File</span>
                <ArrowUpRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        </div>

        {/* Nested Subordinates Directly Shown Under Manager */}
        {hasReports && !isCollapsed && (
          <div className="ml-4 sm:ml-8 pl-3 sm:pl-5 border-l-2 border-indigo-500/35 space-y-2.5">
            {directReports.map((child) => renderOrgNode(child, depth + 1, nextVisited))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Banner & Summary */}
      <div className="bg-gradient-to-r from-indigo-950/70 via-slate-900 to-slate-900 border border-indigo-500/40 rounded-2xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center text-indigo-300 shrink-0">
              <Network className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white tracking-tight">
                Company Organization Chart &amp; Reporting Hierarchy
              </h2>
              <p className="text-xs text-slate-300 mt-1 max-w-2xl">
                Employees assigned to a reporting or line manager automatically appear nested underneath their manager here. Assign managers directly below or inside any employee file.
              </p>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2">
            <button
              type="button"
              onClick={() => toggleCollapseAll(false)}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold cursor-pointer"
            >
              Expand All
            </button>
            <button
              type="button"
              onClick={() => toggleCollapseAll(true)}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold cursor-pointer"
            >
              Collapse All
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
            <span className="text-[10px] text-slate-400 uppercase font-semibold block">Total Workforce</span>
            <span className="text-lg font-black font-mono text-white">{employees.length}</span>
          </div>
          <div className="bg-indigo-950/40 border border-indigo-500/30 rounded-xl p-3">
            <span className="text-[10px] text-indigo-300 uppercase font-semibold block">Assigned in Org Chart</span>
            <span className="text-lg font-black font-mono text-indigo-200">{connectedEmployees.length}</span>
          </div>
          <div className="bg-amber-950/40 border border-amber-500/30 rounded-xl p-3">
            <span className="text-[10px] text-amber-300 uppercase font-semibold block">Top-Level Managers</span>
            <span className="text-lg font-black font-mono text-amber-200">{rootManagers.length}</span>
          </div>
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
            <span className="text-[10px] text-slate-400 uppercase font-semibold block">Unassigned Staff</span>
            <span className="text-lg font-black font-mono text-slate-200">{unassignedEmployees.length}</span>
          </div>
        </div>
      </div>

      {toastMsg && (
        <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-xl p-3 text-xs text-emerald-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        </div>
      )}

      {/* Search & Filter Strip */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search manager or team member..."
            className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-indigo-400"
          />
        </div>

        <div className="flex items-center gap-2">
          <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
          <select
            value={selectedDept}
            onChange={(e) => setSelectedDept(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-indigo-400"
          >
            <option value="All">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-indigo-400 shrink-0" />
          <select
            value={focusRootId}
            onChange={(e) => setFocusRootId(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-indigo-400"
          >
            <option value="All">Full Company Hierarchy</option>
            {employees
              .filter((e) => (childrenMap.get(e.id)?.length || 0) > 0)
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((mgr) => (
                <option key={mgr.id} value={mgr.id}>
                  Focus: {mgr.name} (#{mgr.empNo})
                </option>
              ))}
          </select>
        </div>
      </div>

      {/* Hierarchical Tree Section */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
          <h3 className="text-xs font-bold text-indigo-300 uppercase tracking-wider flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-indigo-400" />
            <span>Reporting Hierarchy Trees (Employees Nested Under Managers)</span>
          </h3>
        </div>

        {rootManagers.filter((r) => subtreeMatchesFilter(r)).length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <Network className="w-10 h-10 text-slate-600 mx-auto" />
            <p className="text-sm font-bold text-slate-200">No Reporting Hierarchies Assigned Yet</p>
            <p className="text-xs text-slate-400 max-w-lg mx-auto">
              Use the &ldquo;Unassigned Reporting Line&rdquo; section below (or open any employee&apos;s profile file) to assign their Reporting / Line Manager. They will immediately appear nested under their manager here.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {rootManagers.map((root) => renderOrgNode(root, 0, new Set<string>()))}
          </div>
        )}
      </div>

      {/* Unassigned Employees Panel with 1-Click Manager Assignment */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400" />
            <h3 className="text-xs font-bold text-amber-300 uppercase tracking-wider">
              Unassigned Reporting Line ({unassignedEmployees.length})
            </h3>
          </div>
          <span className="text-[11px] text-slate-400">
            Assign a Reporting / Line Manager to add an employee under them in the Organization Chart
          </span>
        </div>

        {unassignedEmployees.length === 0 ? (
          <p className="text-xs text-emerald-300 py-3 text-center">
            ✓ All matching employees are linked into the Organization Chart!
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
            {unassignedEmployees.map((emp) => (
              <div
                key={emp.id}
                className="bg-slate-950/75 border border-slate-800 rounded-xl p-3 space-y-2.5 flex flex-col justify-between"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectEmployee(emp)}
                    className="flex items-center gap-2.5 min-w-0 text-left group cursor-pointer"
                  >
                    <div className="w-8 h-8 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 font-bold text-[11px] flex items-center justify-center shrink-0">
                      {getInitials(emp.name)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white group-hover:text-amber-300 truncate">
                        {emp.name}{' '}
                        <span className="font-mono text-amber-400 text-[10px]">#{emp.empNo}</span>
                      </p>
                      <p className="text-[10px] text-slate-400 truncate">
                        {emp.designation} • {emp.department}
                      </p>
                    </div>
                  </button>
                </div>

                {canEdit && (
                  <div className="flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) handleAssignWithFeedback(emp, e.target.value);
                      }}
                      className="w-full bg-slate-900 border border-slate-700 hover:border-indigo-500/60 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-200 focus:outline-none focus:border-indigo-400"
                    >
                      <option value="">Assign Reporting Manager...</option>
                      {employees
                        .filter((m) => m.id !== emp.id && !wouldCreateOrgCycle(employees, emp.id, m.id))
                        .sort((a, b) => a.name.localeCompare(b.name))
                        .map((mgr) => (
                          <option key={mgr.id} value={mgr.id}>
                            {mgr.name} (#{mgr.empNo}) — {mgr.designation}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
