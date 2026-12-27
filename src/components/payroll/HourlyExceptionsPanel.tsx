import React, { useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  Clock,
  CheckCircle2,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import type { HourlyPayrollException } from '../../types/operationsTypes';

export interface BelowMinWageFlagItem {
  employeeId: string;
  empNo: string;
  employeeName: string;
  grossPayQAR: number;
  thresholdQAR: number;
  shortfallQAR: number;
}

interface HourlyExceptionsPanelProps {
  exceptions: HourlyPayrollException[];
  belowMinWageFlags: BelowMinWageFlagItem[];
  outsideSponsorMissingCount?: number;
  allMissingCount?: number;
  missingRateCount?: number;
  isGenerating?: boolean;
  periodLabel?: string;
  onGenerateOutsideSponsor?: () => void;
  onGenerateAllMissing?: () => void;
  onOpenTimesheets?: () => void;
}

export const HourlyExceptionsPanel: React.FC<HourlyExceptionsPanelProps> = ({
  exceptions,
  belowMinWageFlags,
  outsideSponsorMissingCount = 0,
  allMissingCount = 0,
  missingRateCount = 0,
  isGenerating = false,
  periodLabel,
  onGenerateOutsideSponsor,
  onGenerateAllMissing,
  onOpenTimesheets,
}) => {
  const [expanded, setExpanded] = useState(true);

  if (exceptions.length === 0 && belowMinWageFlags.length === 0) {
    return null;
  }

  const showGeneratorToolbar =
    (allMissingCount > 0 || outsideSponsorMissingCount > 0) &&
    (onGenerateOutsideSponsor || onGenerateAllMissing || onOpenTimesheets);

  return (
    <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded(prev => !prev)}
        className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-amber-500/5 transition cursor-pointer"
      >
        <div className="flex items-center gap-2.5 flex-wrap">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span className="text-xs font-bold text-amber-200">
            Hourly Payroll Exceptions & Compliance Flags
          </span>
          {exceptions.length > 0 && (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30">
              {exceptions.length} Excluded (never paid zero silently)
            </span>
          )}
          {belowMinWageFlags.length > 0 && (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
              {belowMinWageFlags.length} Below Minimum Wage (review only)
            </span>
          )}
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-amber-300" />
        ) : (
          <ChevronDown className="w-4 h-4 text-amber-300" />
        )}
      </button>

      {expanded && (
        <div className="px-4 pb-4 space-y-3 border-t border-amber-500/20 pt-3">
          {showGeneratorToolbar && (
            <div className="rounded-lg bg-slate-950/80 border border-emerald-500/30 p-3 flex flex-col gap-2.5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
                <div className="text-[11px] text-slate-300 leading-relaxed">
                  <span className="font-semibold text-emerald-300">Standard Shift Fix:</span>{' '}
                  Apply <strong className="text-white">08:00–17:00</strong> (9h span minus 1h lunch ={' '}
                  <strong className="text-white">8.00h Normal working hours</strong> per regular day)
                  {periodLabel ? ` for ${periodLabel}` : ''}. Fridays &amp; public holidays remain 0.00h unless worked.
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onGenerateOutsideSponsor && outsideSponsorMissingCount > 0 && (
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={onGenerateOutsideSponsor}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold transition cursor-pointer"
                    >
                      {isGenerating ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      )}
                      Apply 8h + 1h Lunch Timesheets — Outside Sponsorship ({outsideSponsorMissingCount})
                    </button>
                  )}
                  {onGenerateAllMissing && allMissingCount > outsideSponsorMissingCount && (
                    <button
                      type="button"
                      disabled={isGenerating}
                      onClick={onGenerateAllMissing}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-60 border border-slate-600 text-slate-100 text-xs font-semibold transition cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-cyan-300" />
                      Apply to All Excluded Missing Sheets ({allMissingCount})
                    </button>
                  )}
                  {onOpenTimesheets && (
                    <button
                      type="button"
                      onClick={onOpenTimesheets}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-cyan-300 text-xs font-semibold transition cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open Timesheets
                    </button>
                  )}
                </div>
              </div>
              {missingRateCount > 0 && (
                <div className="text-[11px] text-amber-300">
                  {missingRateCount} employee(s) are flagged with <strong>MISSING_RATE</strong>. Enter their hourly rate in Employee Directory → WPS Compensation → Hourly Payment.
                </div>
              )}
            </div>
          )}

          {exceptions.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-300 uppercase tracking-wider">
                <ShieldAlert className="w-3.5 h-3.5" />
                Excluded Hourly Employees ({exceptions.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {exceptions.map(exc => (
                  <div
                    key={`${exc.employeeId}_${exc.code}`}
                    className="p-2.5 rounded-lg bg-slate-950/70 border border-rose-500/25 text-xs flex flex-col gap-0.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">
                        {exc.empNo} — {exc.employeeName}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">
                        {exc.code}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-300">{exc.message}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {belowMinWageFlags.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300 uppercase tracking-wider">
                <Clock className="w-3.5 h-3.5" />
                Below Minimum Wage — Flagged Only, Not Auto-Adjusted ({belowMinWageFlags.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {belowMinWageFlags.map(item => (
                  <div
                    key={item.employeeId}
                    className="p-2.5 rounded-lg bg-slate-950/70 border border-amber-500/25 text-xs flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-white">
                        {item.empNo} — {item.employeeName}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Gross QAR {item.grossPayQAR.toFixed(2)} vs Threshold QAR {item.thresholdQAR.toFixed(2)}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-[10px] text-amber-400 font-semibold">Shortfall</div>
                      <div className="font-mono text-xs font-bold text-amber-300">
                        QAR {item.shortfallQAR.toFixed(2)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
