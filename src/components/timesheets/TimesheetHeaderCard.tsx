import React from 'react';
import { Clock, AlertTriangle, Lock, CheckCircle2, Building2, CalendarDays } from 'lucide-react';
import type { CompanyProfile, Employee } from '../../types';
import type { TimesheetRecord } from '../../types/operationsTypes';
import { DEFAULT_COMPANY_NAME_EN } from '../../utils/companyBrandSync';

interface TimesheetHeaderCardProps {
  sheet: TimesheetRecord;
  employee?: Employee;
  company?: CompanyProfile | null;
  canViewSalaryFields: boolean;
  effectiveHourlyRate?: number | null;
  showNightOtColumn: boolean;
}

export const TimesheetHeaderCard: React.FC<TimesheetHeaderCardProps> = ({
  sheet,
  employee,
  company,
  canViewSalaryFields,
  effectiveHourlyRate,
  showNightOtColumn,
}) => {
  const companyName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const distinctClients = Array.from(
    new Set(
      sheet.clientSummaries
        .map(s => s.clientName)
        .filter(n => n && n !== 'Unassigned Client')
    )
  );
  const distinctSites = Array.from(
    new Set(
      sheet.clientSummaries
        .map(s => s.siteName)
        .filter(n => n && n !== 'All / Unassigned Site')
    )
  );

  const clientDisplay =
    distinctClients.length > 0
      ? distinctClients.join(' / ')
      : sheet.primaryClientName || employee?.clientName || 'Unassigned';
  const siteDisplay =
    distinctSites.length > 0
      ? distinctSites.join(' / ')
      : sheet.primarySiteName || employee?.siteName || employee?.workLocation || '—';

  const statusTone =
    sheet.status === 'Locked'
      ? 'bg-purple-500/15 border-purple-500/40 text-purple-300'
      : sheet.status === 'Contractor Approved'
        ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
        : sheet.status === 'Supervisor Approved'
          ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-300'
          : sheet.status === 'Submitted'
            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
            : 'bg-slate-800 border-slate-700 text-slate-300';

  const isHourly = (employee?.payType || sheet.payType) === 'Hourly';

  return (
    <div className="bg-slate-950/80 border-b border-slate-800 p-4 space-y-3">
      {/* Formal Document Top Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800/80">
        <div className="flex items-center gap-3 min-w-0">
          {company?.logoUrl ? (
            <img
              src={company.logoUrl}
              alt={companyName}
              className="h-10 w-10 object-contain rounded-lg bg-white/95 p-1 shrink-0"
            />
          ) : (
            <div className="h-10 w-10 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300 font-black text-xs tracking-wider shrink-0">
              ATC
            </div>
          )}
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-widest text-slate-400 truncate">
              {companyName}
            </div>
            <h2 className="text-base font-extrabold text-white tracking-tight flex flex-wrap items-center gap-2">
              <span>Individual Monthly Timesheet</span>
              <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${statusTone}`}>
                {sheet.status}
              </span>
              {sheet.isInvoiced && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-purple-500/20 border border-purple-500/40 text-purple-200 inline-flex items-center gap-1">
                  <Lock className="w-2.5 h-2.5" /> INVOICED
                </span>
              )}
              {sheet.isPaid && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-2.5 h-2.5" /> PAID
                </span>
              )}
            </h2>
          </div>
        </div>

        <div className="bg-slate-900 border border-cyan-500/30 rounded-xl px-3.5 py-2 text-right">
          <div className="text-[10px] uppercase tracking-wider text-cyan-400 font-semibold flex items-center justify-end gap-1">
            <CalendarDays className="w-3 h-3" /> Performance Period
          </div>
          <div className="text-xs sm:text-sm font-bold text-white font-mono mt-0.5">
            {sheet.periodLabel}
          </div>
        </div>
      </div>

      {/* Employee Details Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
        <div className="bg-slate-900/80 border border-slate-800 rounded-lg px-3 py-2">
          <div className="text-[10px] uppercase text-slate-500 font-semibold">Employee Name</div>
          <div className="text-white font-bold truncate mt-0.5">{sheet.employeeName}</div>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 rounded-lg px-3 py-2">
          <div className="text-[10px] uppercase text-slate-500 font-semibold">Employee ID</div>
          <div className="text-amber-300 font-mono font-bold mt-0.5">{sheet.empNo}</div>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 rounded-lg px-3 py-2">
          <div className="text-[10px] uppercase text-slate-500 font-semibold">QID Number</div>
          <div className="text-slate-100 font-mono font-semibold mt-0.5">{sheet.qid || '—'}</div>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 rounded-lg px-3 py-2">
          <div className="text-[10px] uppercase text-slate-500 font-semibold">Designation</div>
          <div className="text-slate-100 font-semibold truncate mt-0.5">
            {sheet.billingDesignation || sheet.designation || '—'}
          </div>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 rounded-lg px-3 py-2">
          <div className="text-[10px] uppercase text-slate-500 font-semibold flex items-center gap-1">
            <Building2 className="w-2.5 h-2.5 text-amber-400" /> Contractor / Project
          </div>
          <div className="text-white font-semibold truncate mt-0.5" title={clientDisplay}>
            {clientDisplay}
          </div>
        </div>
        <div className="bg-slate-900/80 border border-slate-800 rounded-lg px-3 py-2">
          <div className="text-[10px] uppercase text-slate-500 font-semibold">Site Name</div>
          <div className="text-white font-semibold truncate mt-0.5" title={siteDisplay}>
            {siteDisplay}
          </div>
        </div>
      </div>

      {/* Salary Hourly Rate Readout (Only for Authorized Salary Roles) */}
      {canViewSalaryFields && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 text-[11px]">
          <div className="flex items-center gap-2 text-slate-300">
            <Clock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            {isHourly ? (
              effectiveHourlyRate && effectiveHourlyRate > 0 ? (
                <span>
                  Salary Payment Rate (from Employee Directory):{' '}
                  <strong className="text-emerald-300 font-mono">QAR {effectiveHourlyRate.toFixed(2)} / hr</strong>
                </span>
              ) : (
                <span className="text-amber-300 inline-flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  No Hourly Rate set in Employee Directory yet — add it under WPS Compensation → Hourly Payment.
                </span>
              )
            ) : (
              <span>
                Pay Type: <strong className="text-cyan-300">Monthly Fixed Salary</strong> (client invoicing still prorates by recorded site hours).
              </span>
            )}
          </div>
          {distinctClients.length > 1 && (
            <span className="text-[10px] font-semibold text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded px-2 py-0.5">
              Multi-Contractor Sheet ({distinctClients.length} contractors — prorated billing)
            </span>
          )}
        </div>
      )}

      {/* Working Hours Totals Summary Strip */}
      <div className={`grid grid-cols-2 sm:grid-cols-3 ${showNightOtColumn ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-2`}>
        <div className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2">
          <div className="text-[10px] uppercase text-slate-400 font-semibold">Total Working Hours</div>
          <div className="text-lg font-extrabold font-mono text-white leading-tight mt-0.5">
            {sheet.totals.totalHours.toFixed(2)}
          </div>
        </div>
        <div className="bg-emerald-950/25 border border-emerald-500/30 rounded-lg px-3 py-2">
          <div className="text-[10px] uppercase text-emerald-400 font-semibold">Normal Hours</div>
          <div className="text-lg font-extrabold font-mono text-emerald-300 leading-tight mt-0.5">
            {sheet.totals.normalHours.toFixed(2)}
          </div>
        </div>
        <div className="bg-amber-950/25 border border-amber-500/30 rounded-lg px-3 py-2">
          <div className="text-[10px] uppercase text-amber-400 font-semibold">Normal OT</div>
          <div className="text-lg font-extrabold font-mono text-amber-300 leading-tight mt-0.5">
            {sheet.totals.normalOtHours.toFixed(2)}
          </div>
        </div>
        {showNightOtColumn && (
          <div className="bg-indigo-950/25 border border-indigo-500/30 rounded-lg px-3 py-2">
            <div className="text-[10px] uppercase text-indigo-300 font-semibold">Night OT</div>
            <div className="text-lg font-extrabold font-mono text-indigo-200 leading-tight mt-0.5">
              {sheet.totals.nightOtHours.toFixed(2)}
            </div>
          </div>
        )}
        <div className="bg-cyan-950/25 border border-cyan-500/30 rounded-lg px-3 py-2">
          <div className="text-[10px] uppercase text-cyan-400 font-semibold">Friday OT</div>
          <div className="text-lg font-extrabold font-mono text-cyan-300 leading-tight mt-0.5">
            {sheet.totals.fridayOtHours.toFixed(2)}
          </div>
        </div>
        <div className="bg-rose-950/25 border border-rose-500/30 rounded-lg px-3 py-2">
          <div className="text-[10px] uppercase text-rose-400 font-semibold">Holiday OT</div>
          <div className="text-lg font-extrabold font-mono text-rose-300 leading-tight mt-0.5">
            {sheet.totals.holidayOtHours.toFixed(2)}
          </div>
        </div>
      </div>
    </div>
  );
};
