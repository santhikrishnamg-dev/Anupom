import React, { useMemo, useState } from 'react';
import { Clock, CheckSquare, Users, X, CalendarOff } from 'lucide-react';
import type { Employee, PublicHoliday } from '../../types';
import { classifyDayType, computeRawLineTotalHours, roundHours } from '../../utils/timesheetEngine';
import { shiftHoursToCheckOut } from '../../utils/attendanceFridayShiftUtils';

export interface DailyRosterHoursBreakdown {
  totalHours: number;
  normalHours: number;
  normalOtHours: number;
  fridayOtHours: number;
  holidayOtHours: number;
  crossesMidnight: boolean;
  dayType: 'Regular' | 'Friday' | 'Public Holiday';
}

export function calculateDailyRosterHours(
  dateISO: string,
  checkIn: string,
  checkOut: string,
  breakHours: number,
  holidays: PublicHoliday[],
  normalDailyHours: number = 8
): DailyRosterHoursBreakdown {
  const dayType = classifyDayType(dateISO, holidays);
  const { totalHours, crossesMidnight } = computeRawLineTotalHours({
    attendanceFlag: 'Work',
    directEntry: false,
    directHoursEntry: 0,
    timeIn: checkIn,
    timeOut: checkOut,
    breakHours: Math.max(0, Number(breakHours) || 0),
  });

  if (totalHours <= 0) {
    return {
      totalHours: 0,
      normalHours: 0,
      normalOtHours: 0,
      fridayOtHours: 0,
      holidayOtHours: 0,
      crossesMidnight,
      dayType,
    };
  }

  if (dayType === 'Public Holiday') {
    return {
      totalHours,
      normalHours: 0,
      normalOtHours: 0,
      fridayOtHours: 0,
      holidayOtHours: totalHours,
      crossesMidnight,
      dayType,
    };
  }
  if (dayType === 'Friday') {
    return {
      totalHours,
      normalHours: 0,
      normalOtHours: 0,
      fridayOtHours: totalHours,
      holidayOtHours: 0,
      crossesMidnight,
      dayType,
    };
  }

  const normalHours = roundHours(Math.min(totalHours, normalDailyHours));
  const normalOtHours = roundHours(Math.max(0, totalHours - normalDailyHours));
  return {
    totalHours,
    normalHours,
    normalOtHours,
    fridayOtHours: 0,
    holidayOtHours: 0,
    crossesMidnight,
    dayType,
  };
}

interface DailyRosterBulkTimeBarProps {
  selectedDate: string;
  holidays: PublicHoliday[];
  allActiveStaff: Employee[];
  filteredUnlockedIds: string[];
  selectedEmpIds: string[];
  clientOptions: string[];
  projectOptions: string[];
  siteOptions: string[];
  locationOptions: string[];
  filterClient: string;
  filterProject: string;
  filterSite: string;
  filterLocation: string;
  onChangeFilterClient: (val: string) => void;
  onChangeFilterProject: (val: string) => void;
  onChangeFilterSite: (val: string) => void;
  onChangeFilterLocation: (val: string) => void;
  onSelectIds: (ids: string[]) => void;
  onApplyBulkTime: (payload: {
    targetEmpIds: string[];
    checkIn: string;
    checkOut: string;
    breakHours: number;
    shiftHours: number;
    label: string;
  }) => void;
  onBulkMarkWeekOff?: (targetEmpIds: string[], label: string) => void;
  isLockedByLeave: (emp: Employee) => boolean;
}

type BulkTargetScope = 'selected' | 'filtered' | 'client' | 'project' | 'site' | 'location';

const SHIFT_PRESETS = [4, 6, 8, 10, 12];

export const DailyRosterBulkTimeBar: React.FC<DailyRosterBulkTimeBarProps> = ({
  selectedDate,
  holidays,
  allActiveStaff,
  filteredUnlockedIds,
  selectedEmpIds,
  clientOptions,
  projectOptions,
  siteOptions,
  locationOptions,
  filterClient,
  filterProject,
  filterSite,
  filterLocation,
  onChangeFilterClient,
  onChangeFilterProject,
  onChangeFilterSite,
  onChangeFilterLocation,
  onSelectIds,
  onApplyBulkTime,
  onBulkMarkWeekOff,
  isLockedByLeave,
}) => {
  const [showBulkPanel, setShowBulkPanel] = useState(false);
  const [scope, setScope] = useState<BulkTargetScope>('selected');
  const [scopeValue, setScopeValue] = useState<string>('');
  const [bulkIn, setBulkIn] = useState<string>('08:00');
  const [bulkOut, setBulkOut] = useState<string>('17:00');
  const [bulkBreak, setBulkBreak] = useState<number>(1);

  const dayType = useMemo(() => classifyDayType(selectedDate, holidays), [selectedDate, holidays]);
  const isFriday = dayType === 'Friday';
  const isHoliday = dayType === 'Public Holiday';

  const preview = useMemo(
    () => calculateDailyRosterHours(selectedDate, bulkIn, bulkOut, bulkBreak, holidays),
    [selectedDate, bulkIn, bulkOut, bulkBreak, holidays]
  );

  const handleSetShiftHours = (hrs: number) => {
    const safeHrs = Math.max(0.5, Math.min(24, Number(hrs) || 0));
    setBulkOut(shiftHoursToCheckOut(bulkIn || '08:00', safeHrs, bulkBreak));
  };

  const handleChangeBulkIn = (nextIn: string) => {
    setBulkIn(nextIn);
  };

  const handleChangeBulkBreak = (nextBreak: number) => {
    const safeBreak = Math.max(0, Math.min(6, Number(nextBreak) || 0));
    setBulkBreak(safeBreak);
  };

  const scopeValueOptions = useMemo(() => {
    if (scope === 'client') return clientOptions;
    if (scope === 'project') return projectOptions;
    if (scope === 'site') return siteOptions;
    if (scope === 'location') return locationOptions;
    return [];
  }, [scope, clientOptions, projectOptions, siteOptions, locationOptions]);

  const resolvedTargets = useMemo(() => {
    const unlocked = allActiveStaff.filter(e => !isLockedByLeave(e));
    if (scope === 'selected') {
      const set = new Set(selectedEmpIds);
      return unlocked.filter(e => set.has(e.id));
    }
    if (scope === 'filtered') {
      const set = new Set(filteredUnlockedIds);
      return unlocked.filter(e => set.has(e.id));
    }
    if (!scopeValue) return [];
    const targetLower = scopeValue.trim().toLowerCase();
    return unlocked.filter(e => {
      if (scope === 'client') return (e.clientName || '').trim().toLowerCase() === targetLower;
      if (scope === 'project') return (e.project || '').trim().toLowerCase() === targetLower;
      if (scope === 'site') return (e.siteName || '').trim().toLowerCase() === targetLower;
      if (scope === 'location') return (e.workLocation || '').trim().toLowerCase() === targetLower;
      return false;
    });
  }, [scope, scopeValue, allActiveStaff, selectedEmpIds, filteredUnlockedIds, isLockedByLeave]);

  const hasAnyGroupFilter =
    filterClient !== 'All' || filterProject !== 'All' || filterSite !== 'All' || filterLocation !== 'All';

  const resolveScopeLabel = () =>
    scope === 'selected'
      ? `${resolvedTargets.length} selected employee(s)`
      : scope === 'filtered'
        ? `${resolvedTargets.length} filtered employee(s)`
        : `${scope} "${scopeValue}" (${resolvedTargets.length})`;

  const handleApply = () => {
    if (resolvedTargets.length === 0 || !bulkIn || !bulkOut || preview.totalHours <= 0) return;
    onApplyBulkTime({
      targetEmpIds: resolvedTargets.map(e => e.id),
      checkIn: bulkIn,
      checkOut: bulkOut,
      breakHours: bulkBreak,
      shiftHours: preview.totalHours,
      label: resolveScopeLabel(),
    });
  };

  const handleMarkWeekOff = () => {
    if (!onBulkMarkWeekOff || resolvedTargets.length === 0) return;
    onBulkMarkWeekOff(
      resolvedTargets.map(e => e.id),
      resolveScopeLabel()
    );
  };

  return (
    <div className="px-4 py-2.5 border-b border-slate-800/80 bg-slate-950/50 space-y-2.5">
      {/* Friday / Public Holiday Week Off Notice */}
      {(isFriday || isHoliday) && (
        <div className={`px-3 py-2 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
          isHoliday
            ? 'bg-rose-950/30 border-rose-500/35 text-rose-200'
            : 'bg-cyan-950/30 border-cyan-500/35 text-cyan-200'
        }`}>
          <div className="flex items-center gap-2">
            <CalendarOff className={`w-4 h-4 shrink-0 ${isHoliday ? 'text-rose-400' : 'text-cyan-400'}`} />
            <span>
              <strong>{isHoliday ? 'Public Holiday' : 'Friday — Week Off by Default'}:</strong>{' '}
              Staff are OFF (0.00h, no OT) unless explicitly marked <strong>Present</strong> with <strong>In/Out or Shift Hours</strong>.
            </span>
          </div>
          {onBulkMarkWeekOff && selectedEmpIds.length > 0 && (
            <button
              type="button"
              onClick={() => onBulkMarkWeekOff(selectedEmpIds, `${selectedEmpIds.length} selected employee(s)`)}
              className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-[11px] cursor-pointer whitespace-nowrap"
            >
              Mark Selected Week Off ({selectedEmpIds.length})
            </button>
          )}
        </div>
      )}

      {/* Row 1: Client / Project / Site / Location Filters + Quick Select + Set In/Out Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by Client / Contractor"
            value={filterClient}
            onChange={e => onChangeFilterClient(e.target.value)}
            className="bg-slate-900 border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500/50 cursor-pointer"
          >
            <option value="All">All Clients</option>
            {clientOptions.map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

          <select
            aria-label="Filter by Project"
            value={filterProject}
            onChange={e => onChangeFilterProject(e.target.value)}
            className="bg-slate-900 border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500/50 cursor-pointer"
          >
            <option value="All">All Projects</option>
            {projectOptions.map(p => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>

          <select
            aria-label="Filter by Site"
            value={filterSite}
            onChange={e => onChangeFilterSite(e.target.value)}
            className="bg-slate-900 border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500/50 cursor-pointer"
          >
            <option value="All">All Sites</option>
            {siteOptions.map(s => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <select
            aria-label="Filter by Location"
            value={filterLocation}
            onChange={e => onChangeFilterLocation(e.target.value)}
            className="bg-slate-900 border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500/50 cursor-pointer"
          >
            <option value="All">All Locations</option>
            {locationOptions.map(l => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>

          {hasAnyGroupFilter && (
            <button
              type="button"
              onClick={() => {
                onChangeFilterClient('All');
                onChangeFilterProject('All');
                onChangeFilterSite('All');
                onChangeFilterLocation('All');
              }}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] cursor-pointer"
              title="Clear group filters"
            >
              <X className="w-3 h-3" /> Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectIds(filteredUnlockedIds)}
            disabled={filteredUnlockedIds.length === 0}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[11px] font-semibold cursor-pointer disabled:opacity-40"
          >
            <CheckSquare className="w-3.5 h-3.5" />
            Select Shown ({filteredUnlockedIds.length})
          </button>

          <button
            type="button"
            onClick={() => {
              setScope(selectedEmpIds.length > 0 ? 'selected' : hasAnyGroupFilter ? 'filtered' : 'client');
              if (isFriday || isHoliday) {
                setBulkBreak(0);
              }
              setShowBulkPanel(v => !v);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold border transition cursor-pointer ${
              showBulkPanel
                ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                : 'bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border-cyan-500/40'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            {selectedEmpIds.length > 0 ? `Bulk Shift Hours (${selectedEmpIds.length})` : 'Bulk Shift Hours / In-Out'}
          </button>
        </div>
      </div>

      {/* Row 2: Expandable Bulk Shift Hours & In/Out Setter */}
      {showBulkPanel && (
        <div className="bg-slate-900/90 border border-cyan-500/30 rounded-xl p-3 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold flex items-center gap-1">
                <Users className="w-3 h-3 text-cyan-400" /> Apply To
              </span>
              <select
                value={scope}
                onChange={e => {
                  const next = e.target.value as BulkTargetScope;
                  setScope(next);
                  setScopeValue('');
                }}
                className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white"
              >
                <option value="selected">Selected Employees ({selectedEmpIds.length})</option>
                <option value="filtered">Currently Filtered ({filteredUnlockedIds.length})</option>
                <option value="client">By Client / Contractor</option>
                <option value="project">By Project</option>
                <option value="site">By Site Name</option>
                <option value="location">By Work Location</option>
              </select>
            </label>

            {scope !== 'selected' && scope !== 'filtered' && (
              <label className="space-y-1 min-w-[170px]">
                <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                  Select {scope}
                </span>
                <select
                  value={scopeValue}
                  onChange={e => setScopeValue(e.target.value)}
                  className="w-full px-2.5 py-1.5 bg-slate-950 border border-amber-500/40 rounded-lg text-white"
                >
                  <option value="">Choose {scope}...</option>
                  {scopeValueOptions.map(opt => (
                    <option key={opt} value={opt}>{opt}</option>
                  ))}
                </select>
              </label>
            )}

            <label className="space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-emerald-400 font-semibold">In Time</span>
              <input
                type="time"
                value={bulkIn}
                onChange={e => handleChangeBulkIn(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-emerald-300 font-mono"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-sky-400 font-semibold">Out Time</span>
              <input
                type="time"
                value={bulkOut}
                onChange={e => setBulkOut(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-sky-300 font-mono"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">Break (hrs)</span>
              <input
                type="number"
                step="0.25"
                min={0}
                max={6}
                value={bulkBreak}
                onChange={e => handleChangeBulkBreak(Number(e.target.value))}
                className="w-20 px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono"
              />
            </label>

            <label className="space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-amber-400 font-semibold">Shift (hrs)</span>
              <input
                type="number"
                step="0.5"
                min={0.5}
                max={24}
                value={preview.totalHours || ''}
                onChange={e => handleSetShiftHours(Number(e.target.value))}
                placeholder="8"
                className="w-20 px-2.5 py-1.5 bg-slate-950 border border-amber-500/40 rounded-lg text-amber-300 font-mono"
              />
            </label>

            <div className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-[11px] font-mono">
              <span className="text-slate-400">Preview: </span>
              <strong className="text-white">{preview.totalHours.toFixed(2)}h</strong>
              {preview.dayType === 'Public Holiday' ? (
                <span className="text-rose-300 ml-1.5">(Holiday OT)</span>
              ) : preview.dayType === 'Friday' ? (
                <span className="text-cyan-300 ml-1.5">(Friday OT)</span>
              ) : (
                <span className="text-slate-400 ml-1.5">
                  ({preview.normalHours.toFixed(2)}N{preview.normalOtHours > 0 ? ` + ${preview.normalOtHours.toFixed(2)}OT` : ''})
                </span>
              )}
              {preview.crossesMidnight && <span className="text-indigo-300 ml-1">+1d</span>}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mr-1">Quick Shift:</span>
              {SHIFT_PRESETS.map(hrs => (
                <button
                  key={hrs}
                  type="button"
                  onClick={() => handleSetShiftHours(hrs)}
                  className={`px-2 py-1 rounded-md text-[11px] font-mono font-bold border transition cursor-pointer ${
                    Math.abs(preview.totalHours - hrs) < 0.01
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-slate-950 text-slate-300 border-slate-700 hover:border-amber-500/50 hover:text-amber-300'
                  }`}
                >
                  {hrs}h
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {onBulkMarkWeekOff && (isFriday || isHoliday) && (
                <button
                  type="button"
                  disabled={resolvedTargets.length === 0}
                  onClick={handleMarkWeekOff}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-semibold text-xs cursor-pointer disabled:opacity-40 whitespace-nowrap"
                >
                  Mark Week Off ({resolvedTargets.length})
                </button>
              )}
              <button
                type="button"
                disabled={resolvedTargets.length === 0 || !bulkIn || !bulkOut || preview.totalHours <= 0}
                onClick={handleApply}
                className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                {isFriday || isHoliday
                  ? `Mark Present + ${preview.totalHours.toFixed(1)}h OT (${resolvedTargets.length})`
                  : `Apply to ${resolvedTargets.length} Staff`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

