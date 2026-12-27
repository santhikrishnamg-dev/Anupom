import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from 'recharts';
import { useHR } from '../../../context/HRContext';
import { getStepSlaInfo } from '../../../utils/manpowerRequisitionService';

const REASON_COLORS = ['#f59e0b', '#06b6d4', '#10b981', '#a855f7', '#ef4444', '#6366f1'];

export const RequisitionDashboardView: React.FC = () => {
  const { manpowerRequisitions, requisitionApprovals } = useHR();

  const analytics = useMemo(() => {
    const active = manpowerRequisitions.filter(r => !['Cancelled', 'Rejected'].includes(r.status));
    const totalPositions = active.reduce((s, r) => s + (r.vacancies || 0), 0);
    const filledPositions = active.reduce((s, r) => s + (r.filledVacancies || 0), 0);
    const openPositions = Math.max(0, totalPositions - filledPositions);

    const pendingSteps = requisitionApprovals.filter(s => s.status === 'Pending');
    const overdueSteps = pendingSteps.filter(s => getStepSlaInfo(s).isOverdue);

    // Completed step turnaround avg hours
    const completedSteps = requisitionApprovals.filter(s => s.status === 'Approved' && s.startedAt && s.actedAt);
    const avgTurnaroundHrs =
      completedSteps.length > 0
        ? Math.round(
            completedSteps.reduce((sum, s) => {
              const diff = new Date(s.actedAt!).getTime() - new Date(s.startedAt!).getTime();
              return sum + Math.max(0, diff / 3600000);
            }, 0) / completedSteps.length
          )
        : 0;

    // Reason breakdown
    const reasonMap = new Map<string, number>();
    manpowerRequisitions.forEach(r => {
      reasonMap.set(r.reason, (reasonMap.get(r.reason) || 0) + 1);
    });
    const byReason = Array.from(reasonMap.entries()).map(([name, value]) => ({ name, value }));

    // Department demand vs filled
    const deptMap = new Map<string, { dept: string; requested: number; filled: number }>();
    active.forEach(r => {
      const cur = deptMap.get(r.department) || {
        dept: r.department,
        requested: 0,
        filled: 0,
      };
      cur.requested += r.vacancies || 0;
      cur.filled += r.filledVacancies || 0;
      deptMap.set(r.department, cur);
    });
    const byDepartment = Array.from(deptMap.values());

    // Ageing buckets for open/pending MRFs
    const now = Date.now();
    const ageing = [
      { bucket: '0–7 Days', count: 0 },
      { bucket: '8–15 Days', count: 0 },
      { bucket: '16–30 Days', count: 0 },
      { bucket: '> 30 Days', count: 0 },
    ];
    manpowerRequisitions
      .filter(r => !['Filled/Closed', 'Cancelled', 'Rejected'].includes(r.status))
      .forEach(r => {
        const ageDays = Math.max(0, Math.floor((now - new Date(r.requisitionDate || r.createdAt).getTime()) / 86400000));
        if (ageDays <= 7) ageing[0].count += 1;
        else if (ageDays <= 15) ageing[1].count += 1;
        else if (ageDays <= 30) ageing[2].count += 1;
        else ageing[3].count += 1;
      });

    return {
      totalPositions,
      filledPositions,
      openPositions,
      overdueSteps,
      avgTurnaroundHrs,
      byReason,
      byDepartment,
      ageing,
    };
  }, [manpowerRequisitions, requisitionApprovals]);

  return (
    <div className="space-y-5">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Open vs Filled Positions</div>
          <div className="text-2xl font-bold text-white mt-1 tabular-nums">
            {analytics.openPositions} Open{' '}
            <span className="text-sm text-emerald-400">/ {analytics.filledPositions} Filled</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Across {manpowerRequisitions.length} total MRFs</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Avg Step Turnaround</div>
          <div className="text-2xl font-bold text-cyan-300 mt-1 tabular-nums">{analytics.avgTurnaroundHrs}h</div>
          <div className="text-[11px] text-slate-500 mt-1">Completed approval stages</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Active SLA Breaches</div>
          <div className={`text-2xl font-bold mt-1 tabular-nums ${analytics.overdueSteps.length > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
            {analytics.overdueSteps.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Overdue pending approval steps</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">Replacement MRFs</div>
          <div className="text-2xl font-bold text-purple-300 mt-1 tabular-nums">
            {manpowerRequisitions.filter(r => r.requestType === 'Replacement').length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {manpowerRequisitions.filter(r => r.requestType === 'New Position').length} New Project Mobilization
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold text-white mb-4">Department Manpower Demand vs Filled</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.byDepartment}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="dept" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="requested" name="Requested Vacancies" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                <Bar dataKey="filled" name="Filled" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold text-white mb-4">Requisitions by Reason</h3>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={analytics.byReason}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={80}
                  label
                >
                  {analytics.byReason.map((_, idx) => (
                    <Cell key={idx} fill={REASON_COLORS[idx % REASON_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '12px' }} />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Ageing & SLA Breaches */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-bold text-white mb-4">Ageing of Open Requisitions</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.ageing}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="bucket" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: '12px' }} />
                <Bar dataKey="count" name="Open Requisitions" fill="#06b6d4" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-white">SLA Breach Watchlist</h3>
          {analytics.overdueSteps.length === 0 ? (
            <div className="text-xs text-emerald-400 py-8 text-center">
              Zero active SLA breaches across approval steps.
            </div>
          ) : (
            <div className="space-y-2">
              {analytics.overdueSteps.map(step => {
                const req = manpowerRequisitions.find(r => r.id === step.requisitionId);
                const sla = getStepSlaInfo(step);
                return (
                  <div
                    key={step.id}
                    className="p-3 rounded-lg bg-rose-950/30 border border-rose-500/40 text-xs flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-bold text-white">
                        {req?.requisitionNo} &mdash; {req?.jobTitle}
                      </div>
                      <div className="text-[11px] text-slate-300">
                        {step.stepLabel} ({step.roleGroup}) &middot; {req?.department}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-rose-300 tabular-nums">{sla.label}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
