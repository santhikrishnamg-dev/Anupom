import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, Building2, CheckCircle2, Loader2, Plus, Trash2, Users, X } from 'lucide-react';
import type { CompanyProfile, Employee } from '../../types';
import type {
  ClientRecord,
  ClientSiteRecord,
  EmployeeAssignmentRecord,
} from '../../types/operationsTypes';
import {
  buildDefaultOutsideSponsorBuckets,
  planBulkOutsideSponsorClientAssignments,
  resolveDefaultSiteForClient,
  type ClientAssignmentBucket,
} from '../../utils/bulkClientAssignment';
import { commitEmployeeAssignmentsBatch } from '../../services/manpowerOperationsService';
import { getQatarTodayISO } from '../../utils/qatarDateMoney';

interface BulkClientAssignModalProps {
  open: boolean;
  onClose: () => void;
  employees: Employee[];
  company?: CompanyProfile | null;
  clients: ClientRecord[];
  sites: ClientSiteRecord[];
  assignments: EmployeeAssignmentRecord[];
  actorName: string;
  onApplyEmployeePatch: (employeeId: string, patch: Partial<Employee>) => void;
  onCompleted: (summaryMessage: string) => void;
}

export const BulkClientAssignModal: React.FC<BulkClientAssignModalProps> = ({
  open,
  onClose,
  employees,
  company,
  clients,
  sites,
  assignments,
  actorName,
  onApplyEmployeePatch,
  onCompleted,
}) => {
  const defaultEffective = useMemo(() => {
    const today = getQatarTodayISO();
    return `${today.slice(0, 7)}-01`;
  }, []);

  const [buckets, setBuckets] = useState<ClientAssignmentBucket[]>([]);
  const [effectiveDate, setEffectiveDate] = useState(defaultEffective);
  const [includeAlreadyAssigned, setIncludeAlreadyAssigned] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setBuckets(buildDefaultOutsideSponsorBuckets(clients, sites, 15));
    setEffectiveDate(defaultEffective);
    setError(null);
    // Default to unassigned only, unless all outside employees already have a client
    const preview = planBulkOutsideSponsorClientAssignments({
      employees,
      company,
      clients,
      sites,
      existingAssignments: assignments,
      buckets: [],
      effectiveDate: defaultEffective,
      actorName,
      includeAlreadyAssigned: false,
    });
    setIncludeAlreadyAssigned(preview.unassignedOutsideTotal === 0 && preview.outsideTotal > 0);
  }, [open, clients, sites, defaultEffective]);

  const plan = useMemo(
    () =>
      planBulkOutsideSponsorClientAssignments({
        employees,
        company,
        clients,
        sites,
        existingAssignments: assignments,
        buckets,
        effectiveDate,
        actorName,
        includeAlreadyAssigned,
      }),
    [employees, company, clients, sites, assignments, buckets, effectiveDate, actorName, includeAlreadyAssigned]
  );

  if (!open) return null;

  const updateBucket = (idx: number, patch: Partial<ClientAssignmentBucket>) => {
    setBuckets(prev =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        if (patch.clientId !== undefined && patch.clientId !== row.clientId) {
          const defaultSite = resolveDefaultSiteForClient(sites, patch.clientId);
          return { ...row, clientId: patch.clientId, siteId: defaultSite?.id || '' };
        }
        return { ...row, ...patch };
      })
    );
  };

  const addBucket = () => {
    const used = new Set(buckets.map(b => b.clientId));
    const nextClient = clients.find(c => !used.has(c.id)) || clients[0];
    if (!nextClient) return;
    const defaultSite = resolveDefaultSiteForClient(sites, nextClient.id);
    setBuckets(prev => [...prev, { clientId: nextClient.id, siteId: defaultSite?.id || '', count: 15 }]);
  };

  const removeBucket = (idx: number) => {
    setBuckets(prev => prev.filter((_, i) => i !== idx));
  };

  const handleConfirm = async () => {
    if (clients.length === 0) {
      setError('No clients found in Clients Register. Add Client-1, Client-2, and Client-3 first.');
      return;
    }
    if (plan.employeePatches.length === 0) {
      setError('No eligible outside-sponsored employees match this allocation.');
      return;
    }

    try {
      setSaving(true);
      setError(null);

      // 1. Persist assignment history records in chunked Firestore batch
      await commitEmployeeAssignmentsBatch(plan.closedUpdates, plan.newAssignments);

      // 2. Sync each Employee Directory record (updates state, local cache, Firestore & change log)
      for (const item of plan.employeePatches) {
        onApplyEmployeePatch(item.employeeId, item.patch);
      }

      const breakdown = plan.buckets
        .filter(b => b.assignedCount > 0)
        .map(b => `${b.clientName}${b.siteName ? ` (${b.siteName})` : ''}: ${b.assignedCount}`)
        .join(', ');

      onCompleted(
        `Assigned ${plan.employeePatches.length} outside-sponsored employee(s) — ${breakdown}.`
      );
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save bulk client assignments.');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-3 bg-slate-950/60">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-white truncate">
                Bulk Assign Clients &amp; Projects (Outside Sponsor)
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Assigns Client / Contractor and registered Project / Site to outside-sponsored employees &amp; updates assignment history.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Stats strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Outside Sponsor</div>
              <div className="text-lg font-bold text-white font-mono mt-0.5">{plan.outsideTotal}</div>
            </div>
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Unassigned</div>
              <div className="text-lg font-bold text-amber-400 font-mono mt-0.5">{plan.unassignedOutsideTotal}</div>
            </div>
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Clients Registered</div>
              <div className="text-lg font-bold text-cyan-400 font-mono mt-0.5">{clients.length}</div>
            </div>
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Will Assign</div>
              <div className="text-lg font-bold text-emerald-400 font-mono mt-0.5">{plan.employeePatches.length}</div>
            </div>
          </div>

          {clients.length === 0 && (
            <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 text-rose-200 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>
                No clients exist in <strong>Clients / Contractors Register</strong> yet. Please add Client-1, Client-2, and Client-3 with their Projects / Sites first, then reopen this tool.
              </span>
            </div>
          )}

          {/* Controls */}
          <div className="flex flex-wrap items-end justify-between gap-3 bg-slate-950/50 border border-slate-800 rounded-xl p-3">
            <label className="space-y-1">
              <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                Assignment Effective Date
              </span>
              <input
                type="date"
                value={effectiveDate}
                onChange={e => setEffectiveDate(e.target.value)}
                className="block px-3 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white font-mono"
              />
            </label>

            <label className="flex items-center gap-2 text-slate-300 cursor-pointer select-none py-1">
              <input
                type="checkbox"
                checked={includeAlreadyAssigned}
                onChange={e => setIncludeAlreadyAssigned(e.target.checked)}
              />
              <span>Re-assign outside-sponsored staff who already have a client</span>
            </label>

            <button
              type="button"
              onClick={addBucket}
              disabled={clients.length === 0}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold border border-slate-700 cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Client Group</span>
            </button>
          </div>

          {/* Allocation Rows */}
          <div className="space-y-2">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
              Client &amp; Project Allocation
            </div>
            {buckets.map((bucket, idx) => {
              const clientSites = sites.filter(s => s.clientId === bucket.clientId);
              const plannedBucket = plan.buckets.find(b => b.clientId === bucket.clientId);
              return (
                <div
                  key={`${bucket.clientId}-${idx}`}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end bg-slate-950/60 border border-slate-800 rounded-xl p-3"
                >
                  <label className="sm:col-span-4 space-y-1">
                    <span className="text-[10px] text-slate-400">Client / Contractor</span>
                    <select
                      value={bucket.clientId}
                      onChange={e => updateBucket(idx, { clientId: e.target.value })}
                      className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                    >
                      {clients.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.code} — {c.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="sm:col-span-5 space-y-1">
                    <span className="text-[10px] text-slate-400">Project / Site (from Clients Register)</span>
                    <select
                      value={bucket.siteId || ''}
                      onChange={e => updateBucket(idx, { siteId: e.target.value })}
                      className="w-full px-2.5 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                    >
                      {clientSites.length === 0 ? (
                        <option value="">No project/site in register (uses client name)</option>
                      ) : (
                        clientSites.map(s => (
                          <option key={s.id} value={s.id}>
                            {s.code} — {s.name} ({s.status})
                          </option>
                        ))
                      )}
                    </select>
                  </label>

                  <label className="sm:col-span-2 space-y-1">
                    <span className="text-[10px] text-slate-400">Employees</span>
                    <input
                      type="number"
                      min={0}
                      max={500}
                      value={bucket.count}
                      onChange={e => updateBucket(idx, { count: Number(e.target.value) })}
                      className="w-full px-2.5 py-2 bg-slate-900 border border-amber-500/40 rounded-lg text-amber-300 font-mono font-bold text-center"
                    />
                  </label>

                  <div className="sm:col-span-1 flex items-center justify-end gap-1 pb-1">
                    <button
                      type="button"
                      onClick={() => removeBucket(idx)}
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                      title="Remove group"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {plannedBucket && (
                    <div className="sm:col-span-12 text-[11px] text-slate-400 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-800/70">
                      <span>
                        Assigned: <strong className="text-emerald-300">{plannedBucket.assignedCount}</strong>
                        {plannedBucket.employees.length > 0 && (
                          <span className="ml-2 font-mono text-[10px] text-slate-400">
                            (#{plannedBucket.employees[0].empNo} – #{plannedBucket.employees[plannedBucket.employees.length - 1].empNo})
                          </span>
                        )}
                      </span>
                      {plannedBucket.siteName ? (
                        <span className="text-cyan-300">Project: {plannedBucket.siteName}</span>
                      ) : (
                        <span className="text-amber-300">No site registered — project set to {plannedBucket.clientName}</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Warnings */}
          {plan.warnings.length > 0 && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 space-y-1 text-amber-200">
              {plan.warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Error */}
          {error && (
            <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-3 text-rose-200">
              {error}
            </div>
          )}

          {/* Preview List */}
          {plan.employeePatches.length > 0 && (
            <div className="border border-slate-800 rounded-xl overflow-hidden">
              <div className="px-3 py-2 bg-slate-950/70 border-b border-slate-800 flex items-center justify-between text-[11px]">
                <span className="font-bold text-slate-200 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-amber-400" />
                  Preview ({plan.employeePatches.length} employees)
                </span>
                <span className="text-slate-400">Sorted by Employee ID</span>
              </div>
              <div className="max-h-56 overflow-y-auto">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-950/50 text-slate-400 sticky top-0">
                    <tr>
                      <th className="py-1.5 px-3">Emp No</th>
                      <th className="py-1.5 px-3">Name</th>
                      <th className="py-1.5 px-3">Designation</th>
                      <th className="py-1.5 px-3">Assigned Client</th>
                      <th className="py-1.5 px-3">Project / Site</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {plan.employeePatches.map(item => (
                      <tr key={item.employeeId} className="hover:bg-slate-800/40">
                        <td className="py-1.5 px-3 font-mono text-amber-400">{item.empNo}</td>
                        <td className="py-1.5 px-3 text-slate-200 font-medium">{item.employeeName}</td>
                        <td className="py-1.5 px-3 text-slate-400">{item.designation || '—'}</td>
                        <td className="py-1.5 px-3 text-emerald-300 font-semibold">{item.clientName}</td>
                        <td className="py-1.5 px-3 text-cyan-300">{item.projectName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/60 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => void handleConfirm()}
            disabled={saving || plan.employeePatches.length === 0 || clients.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow cursor-pointer disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            <span>Confirm &amp; Assign {plan.employeePatches.length} Employee(s)</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
