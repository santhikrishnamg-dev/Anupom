import React, { useEffect, useMemo, useState } from 'react';
import { Users, X, CheckCircle2 } from 'lucide-react';
import type { Employee } from '../../types';
import type {
  ClientRecord,
  ClientSiteRecord,
  EmployeeAssignmentRecord,
  TimesheetAttendanceFlag,
} from '../../types/operationsTypes';
import { resolveAssignmentOnDate } from '../../utils/clientRegisterUtils';
import { isEmployeeActiveForDirectory } from '../../utils/monthlyInvoiceEngine';

export interface BulkSiteEntryPayload {
  date: string;
  clientId: string;
  siteId?: string;
  attendanceFlag: TimesheetAttendanceFlag;
  timeIn: string;
  timeOut: string;
  breakHours: number;
  directEntry: boolean;
  directHoursEntry: number;
  remarks: string;
  employeeIds: string[];
}

interface TimesheetBulkSiteModalProps {
  isOpen: boolean;
  onClose: () => void;
  clients: ClientRecord[];
  sites: ClientSiteRecord[];
  employees: Employee[];
  assignments?: EmployeeAssignmentRecord[];
  periodStart: string;
  periodEnd: string;
  defaultBreakHours: number;
  onApply: (payload: BulkSiteEntryPayload) => Promise<void>;
}

export const TimesheetBulkSiteModal: React.FC<TimesheetBulkSiteModalProps> = ({
  isOpen,
  onClose,
  clients,
  sites,
  employees,
  assignments = [],
  periodStart,
  periodEnd,
  defaultBreakHours,
  onApply,
}) => {
  const [date, setDate] = useState(periodStart);
  const [clientId, setClientId] = useState(clients[0]?.id || '');
  const [siteId, setSiteId] = useState('');
  const [attendanceFlag, setAttendanceFlag] = useState<TimesheetAttendanceFlag>('Work');
  const [timeIn, setTimeIn] = useState('07:00');
  const [timeOut, setTimeOut] = useState('17:00');
  const [breakHours, setBreakHours] = useState(defaultBreakHours);
  const [directEntry, setDirectEntry] = useState(false);
  const [directHoursEntry, setDirectHoursEntry] = useState(8);
  const [remarks, setRemarks] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);

  const clientSites = useMemo(() => sites.filter(s => s.clientId === clientId), [sites, clientId]);
  const selectedClient = useMemo(() => clients.find(c => c.id === clientId), [clients, clientId]);
  const selectedSite = useMemo(() => sites.find(s => s.id === siteId), [sites, siteId]);

  // Keep date inside active period and default client when opening modal or when clients load
  useEffect(() => {
    if (!isOpen) return;
    if (date < periodStart || date > periodEnd) {
      setDate(periodStart);
    }
    if (!clientId && clients.length > 0) {
      setClientId(clients[0].id);
    }
  }, [isOpen, periodStart, periodEnd, clients, clientId, date]);

  // Resolve effective assignment (dated assignment record > employee profile field)
  const resolvedEmployees = useMemo(() => {
    const targetClientName = (selectedClient?.name || '').trim().toLowerCase();
    const targetSiteName = (selectedSite?.name || '').trim().toLowerCase();

    return employees.filter(isEmployeeActiveForDirectory).map(emp => {
      const dated = resolveAssignmentOnDate(assignments, emp.id, date);
      const effClientId = dated?.clientId || emp.clientId || '';
      const effClientName = (dated?.clientName || emp.clientName || '').trim().toLowerCase();
      const effSiteId = dated?.siteId || emp.siteId || '';
      const effSiteName = (dated?.siteName || emp.siteName || '').trim().toLowerCase();

      const matchesClient =
        Boolean(clientId) &&
        ((effClientId && effClientId === clientId) ||
          (!effClientId && Boolean(targetClientName) && effClientName === targetClientName));

      const matchesSite =
        !siteId ||
        (effSiteId && effSiteId === siteId) ||
        (!effSiteId && Boolean(targetSiteName) && effSiteName === targetSiteName);

      const hasOtherClient =
        Boolean(clientId) &&
        Boolean(effClientId) &&
        effClientId !== clientId;

      const hasOtherSite =
        Boolean(siteId) &&
        Boolean(effSiteId) &&
        effSiteId !== siteId;

      const isAssigned = matchesClient && matchesSite;
      const isVisible = !hasOtherClient && !hasOtherSite;

      return { emp, isAssigned, isVisible };
    });
  }, [employees, assignments, date, clientId, siteId, selectedClient, selectedSite]);

  const matchingEmployees = useMemo(() => {
    const visible = resolvedEmployees.filter(r => r.isVisible);
    // Show assigned employees first so users immediately see who is auto-selected
    visible.sort((a, b) => Number(b.isAssigned) - Number(a.isAssigned));
    return visible;
  }, [resolvedEmployees]);

  const assignedIdSet = useMemo(
    () => new Set(resolvedEmployees.filter(r => r.isAssigned).map(r => r.emp.id)),
    [resolvedEmployees]
  );

  // Automatically select employees assigned to the chosen Client/Contractor (& Project/Site)
  useEffect(() => {
    if (!isOpen) return;
    if (!clientId) {
      setSelectedIds(new Set());
      return;
    }
    setSelectedIds(new Set(assignedIdSet));
  }, [isOpen, clientId, siteId, date, assignedIdSet]);

  if (!isOpen) return null;

  const toggleAll = () => {
    if (matchingEmployees.length > 0 && selectedIds.size === matchingEmployees.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(matchingEmployees.map(r => r.emp.id)));
    }
  };

  const toggleOne = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.size === 0 || !clientId) return;
    setSubmitting(true);
    try {
      await onApply({
        date,
        clientId,
        siteId: siteId || undefined,
        attendanceFlag,
        timeIn,
        timeOut,
        breakHours,
        directEntry,
        directHoursEntry,
        remarks,
        employeeIds: Array.from(selectedIds),
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <form onSubmit={handleSubmit} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-cyan-400" />
            <h3 className="text-lg font-bold text-white">Bulk Site Timesheet Entry</h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-slate-400">Date *</span>
              <input
                required
                type="date"
                min={periodStart}
                max={periodEnd}
                value={date}
                onChange={e => setDate(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Client / Contractor *</span>
              <select
                required
                value={clientId}
                onChange={e => {
                  setClientId(e.target.value);
                  setSiteId('');
                }}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
              >
                <option value="">Select client...</option>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Project / Site</span>
              <select
                value={siteId}
                onChange={e => {
                  setSiteId(e.target.value);
                }}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
              >
                <option value="">All Sites</option>
                {clientSites.map(s => (
                  <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 items-end">
            <label className="space-y-1">
              <span className="text-slate-400">Day Status</span>
              <select
                value={attendanceFlag}
                onChange={e => setAttendanceFlag(e.target.value as TimesheetAttendanceFlag)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
              >
                <option value="Work">Work</option>
                <option value="Absent">Absent</option>
                <option value="Leave">Leave</option>
              </select>
            </label>
            {attendanceFlag === 'Work' && !directEntry && (
              <>
                <label className="space-y-1">
                  <span className="text-slate-400">Time In</span>
                  <input
                    type="time"
                    value={timeIn}
                    onChange={e => setTimeIn(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Time Out</span>
                  <input
                    type="time"
                    value={timeOut}
                    onChange={e => setTimeOut(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Break (hrs)</span>
                  <input
                    type="number"
                    step="0.25"
                    min={0}
                    value={breakHours}
                    onChange={e => setBreakHours(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                  />
                </label>
              </>
            )}
            {attendanceFlag === 'Work' && directEntry && (
              <label className="space-y-1 col-span-3">
                <span className="text-slate-400">Direct Worked Hours</span>
                <input
                  type="number"
                  step="0.25"
                  min={0}
                  max={24}
                  value={directHoursEntry}
                  onChange={e => setDirectHoursEntry(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
            )}
            {attendanceFlag === 'Work' && (
              <label className="flex items-center gap-2 pb-2 text-slate-300 cursor-pointer">
                <input type="checkbox" checked={directEntry} onChange={e => setDirectEntry(e.target.checked)} />
                Direct hrs
              </label>
            )}
          </div>

          <label className="block space-y-1">
            <span className="text-slate-400">Remarks</span>
            <input
              value={remarks}
              onChange={e => setRemarks(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
            />
          </label>

          <div className="border border-slate-800 rounded-xl overflow-hidden">
            <div className="px-3 py-2 bg-slate-950 flex items-center justify-between gap-2 border-b border-slate-800">
              <span className="font-semibold text-slate-300">
                Select Employees ({selectedIds.size} / {matchingEmployees.length})
                {assignedIdSet.size > 0 && (
                  <span className="ml-2 text-[11px] font-normal text-cyan-300">
                    • {assignedIdSet.size} assigned auto-selected
                  </span>
                )}
              </span>
              <div className="flex items-center gap-3 shrink-0">
                {assignedIdSet.size > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds(new Set(assignedIdSet))}
                    className="text-emerald-400 hover:underline cursor-pointer"
                  >
                    Assigned ({assignedIdSet.size})
                  </button>
                )}
                <button type="button" onClick={toggleAll} className="text-cyan-400 hover:underline cursor-pointer">
                  {matchingEmployees.length > 0 && selectedIds.size === matchingEmployees.length ? 'Clear All' : 'Select All'}
                </button>
              </div>
            </div>
            <div className="max-h-52 overflow-y-auto divide-y divide-slate-800/70">
              {matchingEmployees.length === 0 ? (
                <div className="p-4 text-center text-slate-400">No employees match the selected client/site.</div>
              ) : (
                matchingEmployees.map(({ emp, isAssigned }) => (
                  <label key={emp.id} className="flex items-center gap-3 px-3 py-2 hover:bg-slate-800/40 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(emp.id)}
                      onChange={() => toggleOne(emp.id)}
                    />
                    <span className="font-mono text-amber-400 w-16">{emp.empNo}</span>
                    <span className="text-white font-medium flex-1 flex items-center gap-2">
                      <span>{emp.name}</span>
                      {isAssigned && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                          Assigned
                        </span>
                      )}
                    </span>
                    <span className="text-slate-400">{emp.billingDesignation || emp.designation}</span>
                  </label>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-800 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-sm cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || selectedIds.size === 0 || !clientId}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-sm cursor-pointer disabled:opacity-50"
          >
            <CheckCircle2 className="w-4 h-4" />
            {submitting ? 'Applying...' : `Apply to ${selectedIds.size} Employee(s)`}
          </button>
        </div>
      </form>
    </div>
  );
};
