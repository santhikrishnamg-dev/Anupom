import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Play, Sparkles, X } from 'lucide-react';
import type { CompanyProject, Employee, LeaveRequest, PublicHoliday } from '../../types';
import type {
  ClientRecord,
  ClientSiteRecord,
  EmployeeAssignmentRecord,
  ShiftTemplateRecord,
  TimesheetRecord,
  TimesheetSettings,
} from '../../types/operationsTypes';
import { previewApplyDefaultTime } from '../../utils/shiftTemplateEngine';

interface ApplyDefaultTimeModalProps {
  isOpen: boolean;
  onClose: () => void;
  periodStart: string;
  periodEnd: string;
  employees: Employee[];
  assignments: EmployeeAssignmentRecord[];
  clients: ClientRecord[];
  sites: ClientSiteRecord[];
  projects: CompanyProject[];
  existingTimesheets: TimesheetRecord[];
  templates: ShiftTemplateRecord[];
  holidays: PublicHoliday[];
  leaveRequests: LeaveRequest[];
  settings: TimesheetSettings;
  actorName: string;
  actorRole: string;
  onApply: (sheets: TimesheetRecord[]) => Promise<void>;
}

export const ApplyDefaultTimeModal: React.FC<ApplyDefaultTimeModalProps> = ({
  isOpen,
  onClose,
  periodStart: initStart,
  periodEnd: initEnd,
  employees,
  assignments,
  clients,
  sites,
  projects,
  existingTimesheets,
  templates,
  holidays,
  leaveRequests,
  settings,
  actorName,
  actorRole,
  onApply,
}) => {
  const [periodStart, setPeriodStart] = useState(initStart);
  const [periodEnd, setPeriodEnd] = useState(initEnd);
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [selectedProjectIds, setSelectedProjectIds] = useState<string[]>([]);
  const [selectedSiteIds, setSelectedSiteIds] = useState<string[]>([]);
  const [selectedLocations, setSelectedLocations] = useState<string[]>([]);
  const [includeWeeklyOff, setIncludeWeeklyOff] = useState(false);
  const [includeHolidays, setIncludeHolidays] = useState(false);
  const [overwriteDrafts, setOverwriteDrafts] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const locations = useMemo(() => {
    const set = new Set<string>();
    for (const s of sites) {
      if (s.location?.trim()) set.add(s.location.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [sites]);

  const toggleItem = (list: string[], setList: (v: string[]) => void, id: string) => {
    setList(list.includes(id) ? list.filter(x => x !== id) : [...list, id]);
  };

  const preview = useMemo(() => {
    if (!isOpen || !periodStart || !periodEnd || periodEnd < periodStart) return null;
    return previewApplyDefaultTime({
      employees,
      assignments,
      sites,
      existingTimesheets,
      templates,
      holidays,
      leaveRequests,
      settings,
      periodStart,
      periodEnd,
      scopeFilter: {
        clientIds: selectedClientIds,
        projectIds: selectedProjectIds,
        siteIds: selectedSiteIds,
        locations: selectedLocations,
      },
      includeWeeklyOff,
      includeHolidays,
      overwriteDrafts,
      actorName,
      actorRole,
    });
  }, [
    isOpen,
    periodStart,
    periodEnd,
    employees,
    assignments,
    sites,
    existingTimesheets,
    templates,
    holidays,
    leaveRequests,
    settings,
    selectedClientIds,
    selectedProjectIds,
    selectedSiteIds,
    selectedLocations,
    includeWeeklyOff,
    includeHolidays,
    overwriteDrafts,
    actorName,
    actorRole,
  ]);

  if (!isOpen) return null;

  const handleConfirmApply = async () => {
    if (!preview || preview.generatedSheets.length === 0) return;
    setError(null);
    setApplying(true);
    try {
      await onApply(preview.generatedSheets);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Not synced — could not apply default times.');
    } finally {
      setApplying(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Apply Default Working Time (One Step)</h3>
              <p className="text-[11px] text-slate-400">
                Preview affected employees and days before filling drafts. Manual, Sent, and Approved entries are never overwritten.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {error && (
            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl border bg-rose-500/10 border-rose-500/30 text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Period & Safety Toggles */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-3.5">
            <label className="md:col-span-3 space-y-1">
              <span className="text-slate-400">Period Start</span>
              <input
                type="date"
                value={periodStart}
                onChange={e => setPeriodStart(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
            </label>
            <label className="md:col-span-3 space-y-1">
              <span className="text-slate-400">Period End</span>
              <input
                type="date"
                value={periodEnd}
                onChange={e => setPeriodEnd(e.target.value)}
                className="w-full px-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
            </label>
            <div className="md:col-span-6 flex flex-wrap items-end gap-x-4 gap-y-2 pb-1">
              <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeWeeklyOff}
                  onChange={e => setIncludeWeeklyOff(e.target.checked)}
                />
                <span>Fill Weekly Off (Fri)</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeHolidays}
                  onChange={e => setIncludeHolidays(e.target.checked)}
                />
                <span>Fill Public Holidays</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-amber-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={overwriteDrafts}
                  onChange={e => setOverwriteDrafts(e.target.checked)}
                />
                <span>Overwrite draft template entries</span>
              </label>
            </div>
          </div>

          {/* Multi-select Scope Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Clients ({selectedClientIds.length || 'All'})</div>
              <div className="max-h-28 overflow-y-auto space-y-1">
                {clients.map(c => (
                  <label key={c.id} className="flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input type="checkbox" checked={selectedClientIds.includes(c.id)} onChange={() => toggleItem(selectedClientIds, setSelectedClientIds, c.id)} />
                    <span className="truncate">{c.name}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Projects ({selectedProjectIds.length || 'All'})</div>
              <div className="max-h-28 overflow-y-auto space-y-1">
                {projects.length === 0 ? <span className="text-slate-500">No projects</span> : projects.map(p => (
                  <label key={p.id} className="flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input type="checkbox" checked={selectedProjectIds.includes(p.id)} onChange={() => toggleItem(selectedProjectIds, setSelectedProjectIds, p.id)} />
                    <span className="truncate">{p.code} — {p.name}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Sites ({selectedSiteIds.length || 'All'})</div>
              <div className="max-h-28 overflow-y-auto space-y-1">
                {sites.map(s => (
                  <label key={s.id} className="flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input type="checkbox" checked={selectedSiteIds.includes(s.id)} onChange={() => toggleItem(selectedSiteIds, setSelectedSiteIds, s.id)} />
                    <span className="truncate">{s.name}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Locations ({selectedLocations.length || 'All'})</div>
              <div className="max-h-28 overflow-y-auto space-y-1">
                {locations.length === 0 ? <span className="text-slate-500">No locations</span> : locations.map(l => (
                  <label key={l} className="flex items-center gap-2 text-slate-200 cursor-pointer">
                    <input type="checkbox" checked={selectedLocations.includes(l)} onChange={() => toggleItem(selectedLocations, setSelectedLocations, l)} />
                    <span className="truncate">{l}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* Preview Summary */}
          {preview && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                  <div className="text-[10px] text-slate-400">Employees To Fill</div>
                  <div className="text-lg font-bold text-emerald-400">{preview.totals.employeesAffected}</div>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                  <div className="text-[10px] text-slate-400">Days To Fill</div>
                  <div className="text-lg font-bold text-cyan-300">{preview.totals.totalDaysToFill}</div>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                  <div className="text-[10px] text-slate-400">Hours To Add</div>
                  <div className="text-lg font-bold text-amber-300 font-mono">{preview.totals.totalHoursToAdd.toFixed(2)}</div>
                </div>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                  <div className="text-[10px] text-slate-400">Locked / Sent Skipped</div>
                  <div className="text-lg font-bold text-slate-300">{preview.totals.employeesSkippedLocked}</div>
                </div>
              </div>

              <div className="border border-slate-800 rounded-xl overflow-hidden">
                <div className="max-h-56 overflow-y-auto">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-950 text-slate-400 sticky top-0">
                      <tr>
                        <th className="py-2 px-3">Emp</th>
                        <th className="py-2 px-2">Client / Site</th>
                        <th className="py-2 px-2">Template Used</th>
                        <th className="py-2 px-2 text-right">Fill</th>
                        <th className="py-2 px-2 text-right">Off</th>
                        <th className="py-2 px-2 text-right">Hol</th>
                        <th className="py-2 px-2 text-right">Leave</th>
                        <th className="py-2 px-2 text-right">Protected</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {preview.previews.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-6 text-center text-slate-400">
                            No employees match the selected scope for {periodStart} to {periodEnd}.
                          </td>
                        </tr>
                      ) : (
                        preview.previews.map(p => (
                          <tr key={p.employeeId} className={p.sheetLocked ? 'opacity-50' : ''}>
                            <td className="py-1.5 px-3">
                              <span className="font-mono text-amber-400">{p.empNo}</span>{' '}
                              <span className="text-white font-medium">{p.employeeName}</span>
                            </td>
                            <td className="py-1.5 px-2 text-slate-300 truncate max-w-[160px]">{p.clientName} · {p.siteName}</td>
                            <td className="py-1.5 px-2 text-cyan-300 truncate max-w-[180px]">{p.templateSummary}</td>
                            <td className="py-1.5 px-2 text-right font-bold text-emerald-400">{p.sheetLocked ? 'LOCKED' : p.daysToFill}</td>
                            <td className="py-1.5 px-2 text-right text-slate-400">{p.daysSkippedOff}</td>
                            <td className="py-1.5 px-2 text-right text-slate-400">{p.daysSkippedHoliday}</td>
                            <td className="py-1.5 px-2 text-right text-slate-400">{p.daysSkippedLeave}</td>
                            <td className="py-1.5 px-2 text-right text-amber-300">{p.daysSkippedManualOrLocked}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400 inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            Manual, Excel, Attendance, Sent &amp; Approved lines are always protected.
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer">
              Cancel
            </button>
            <button
              type="button"
              disabled={applying || !preview || preview.generatedSheets.length === 0}
              onClick={handleConfirmApply}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {applying
                ? 'Applying...'
                : `Apply to ${preview?.totals.employeesAffected || 0} Timesheet(s)`}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
