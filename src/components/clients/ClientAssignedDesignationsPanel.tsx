import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  History,
  Lock,
  Plus,
  Save,
  Users,
} from 'lucide-react';
import type { AssignedDesignationSummary, BatchRateDraftInput } from '../../utils/clientAssignedDesignations';
import { calculateDefaultDesignationOtRates } from '../../utils/clientRegisterUtils';
import { getQatarTodayISO } from '../../utils/qatarDateMoney';

interface ClientAssignedDesignationsPanelProps {
  clientName: string;
  assignedDesignations: AssignedDesignationSummary[];
  canSeeRates: boolean;
  saving?: boolean;
  onBatchSaveRates: (
    items: BatchRateDraftInput[],
    effectiveFrom: string,
    approvalRef: string
  ) => Promise<void>;
  onOpenRateModal: (prefill: {
    designation: string;
    siteId?: string;
    reviseBase?: AssignedDesignationSummary['approvedRate'];
  }) => void;
}

export const ClientAssignedDesignationsPanel: React.FC<ClientAssignedDesignationsPanelProps> = ({
  clientName,
  assignedDesignations,
  canSeeRates,
  saving = false,
  onBatchSaveRates,
  onOpenRateModal,
}) => {
  const [draftRates, setDraftRates] = useState<Record<string, string>>({});
  const [effectiveFrom, setEffectiveFrom] = useState<string>(() => getQatarTodayISO().slice(0, 7) + '-01');
  const [approvalRef, setApprovalRef] = useState('');

  // Clear stale inline inputs when switching client
  useEffect(() => {
    setDraftRates({});
    setApprovalRef('');
  }, [clientName]);

  const missingCount = useMemo(
    () => assignedDesignations.filter(d => d.status !== 'Approved').length,
    [assignedDesignations]
  );

  const pendingSaveItems = useMemo<BatchRateDraftInput[]>(() => {
    const out: BatchRateDraftInput[] = [];
    for (const row of assignedDesignations) {
      if (row.status === 'Approved') continue;
      const raw = draftRates[row.key];
      const val = Number(raw);
      if (!raw || !Number.isFinite(val) || val <= 0) continue;
      out.push({
        designation: row.designation,
        normalRateQAR: val,
        // Save at client level (All Sites) so moving an employee to another site under the same client keeps matching
        siteId: undefined,
        siteName: undefined,
      });
    }
    return out;
  }, [assignedDesignations, draftRates]);

  const handleSaveAll = async () => {
    if (pendingSaveItems.length === 0 || saving) return;
    await onBatchSaveRates(pendingSaveItems, effectiveFrom, approvalRef);
    setDraftRates(prev => {
      const next = { ...prev };
      for (const item of pendingSaveItems) {
        delete next[item.designation.trim().replace(/\s+/g, ' ').toLowerCase()];
      }
      return next;
    });
  };

  if (assignedDesignations.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-slate-700 bg-slate-950/40 p-4 text-xs text-slate-400 flex items-center gap-2.5">
        <Users className="w-4 h-4 text-slate-500 shrink-0" />
        <span>
          No employees or dated assignments are linked to <strong className="text-slate-200">{clientName}</strong> yet.
          Once employees are assigned in Employee Directory, their designations automatically appear here for approved billing rate setup.
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/50 overflow-hidden">
      <div className="px-4 py-3 border-b border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <Users className="w-4 h-4 text-cyan-400 shrink-0" />
            <span className="text-xs font-bold text-white">
              Auto-Detected Designations ({assignedDesignations.length})
            </span>
            {missingCount > 0 ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                <AlertTriangle className="w-3 h-3" /> {missingCount} Rate Missing
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                <CheckCircle2 className="w-3 h-3" /> All Ready for Invoicing
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Automatically pulled from Employee Register &amp; client assignments. Approved rates feed Monthly Invoice directly.
          </p>
        </div>

        {canSeeRates && missingCount > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400">
              <span>Eff. From</span>
              <input
                type="date"
                value={effectiveFrom}
                onChange={e => setEffectiveFrom(e.target.value)}
                className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-white text-[11px]"
              />
            </label>
            <input
              type="text"
              placeholder="Approval / LPO Ref"
              value={approvalRef}
              onChange={e => setApprovalRef(e.target.value)}
              className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-white text-[11px] w-36"
            />
            <button
              type="button"
              disabled={pendingSaveItems.length === 0 || saving}
              onClick={handleSaveAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold transition cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : `Save Approved Rates (${pendingSaveItems.length})`}
            </button>
          </div>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs text-left">
          <thead className="text-slate-400 border-b border-slate-800 bg-slate-950/60">
            <tr>
              <th className="py-2 pl-4 pr-2">Designation</th>
              <th className="py-2 px-2 text-center">Staff</th>
              <th className="py-2 px-2">Site(s)</th>
              <th className="py-2 px-2">Status</th>
              <th className="py-2 px-2 text-right">Normal (QAR/hr)</th>
              <th className="py-2 px-2 text-right">Norm OT / Fri / Hol</th>
              <th className="py-2 pl-2 pr-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {assignedDesignations.map(row => {
              const draftVal = draftRates[row.key] ?? '';
              const parsedDraft = Number(draftVal);
              const previewOt =
                row.status !== 'Approved' && Number.isFinite(parsedDraft) && parsedDraft > 0
                  ? calculateDefaultDesignationOtRates(parsedDraft)
                  : null;
              const siteLabel =
                row.siteNames.length === 0
                  ? 'All Sites'
                  : row.siteNames.length <= 2
                  ? row.siteNames.join(', ')
                  : `${row.siteNames.slice(0, 2).join(', ')} +${row.siteNames.length - 2}`;

              return (
                <tr key={row.key} className="hover:bg-slate-800/30">
                  <td className="py-2.5 pl-4 pr-2">
                    <div className="font-semibold text-white">{row.designation}</div>
                    <div className="flex items-center gap-1 mt-0.5">
                      {row.hasEmployeeRegisterSource && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-300">
                          Emp Reg
                        </span>
                      )}
                      {row.hasAssignmentSource && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-cyan-500/15 text-cyan-300">
                          Assigned
                        </span>
                      )}
                    </div>
                  </td>
                  <td
                    className="py-2.5 px-2 text-center font-mono text-slate-200"
                    title={row.empNos.length > 0 ? `Employees: ${row.empNos.join(', ')}` : undefined}
                  >
                    {row.employeeCount}
                  </td>
                  <td className="py-2.5 px-2 text-slate-300 max-w-[160px] truncate" title={row.siteNames.join(', ') || 'All Sites'}>
                    {siteLabel}
                  </td>
                  <td className="py-2.5 px-2 whitespace-nowrap">
                    {row.status === 'Approved' ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                        <CheckCircle2 className="w-3 h-3" /> Approved
                      </span>
                    ) : row.status === 'Pending Zero Rate' ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                        <AlertTriangle className="w-3 h-3" /> Zero Rate
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded bg-rose-500/15 text-rose-300">
                        <AlertTriangle className="w-3 h-3" /> Missing
                      </span>
                    )}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono">
                    {!canSeeRates ? (
                      <span className="inline-flex items-center gap-1 text-slate-500 text-[11px]">
                        <Lock className="w-3 h-3" /> Restricted
                      </span>
                    ) : row.status === 'Approved' && row.approvedRate ? (
                      <span className="text-emerald-300 font-semibold">
                        {row.approvedRate.normalRateQAR.toFixed(2)}
                      </span>
                    ) : (
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        placeholder="0.00"
                        aria-label={`Normal rate for ${row.designation}`}
                        value={draftVal}
                        onChange={e => setDraftRates(prev => ({ ...prev, [row.key]: e.target.value }))}
                        className="w-20 px-2 py-1 rounded bg-slate-900 border border-amber-500/40 text-right text-emerald-300 font-mono text-xs focus:outline-none focus:border-emerald-400"
                      />
                    )}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-[11px] text-slate-300 whitespace-nowrap">
                    {!canSeeRates ? (
                      '—'
                    ) : row.status === 'Approved' && row.approvedRate ? (
                      `${row.approvedRate.normalOtRateQAR.toFixed(2)} / ${row.approvedRate.fridayOtRateQAR.toFixed(2)} / ${row.approvedRate.holidayOtRateQAR.toFixed(2)}`
                    ) : previewOt ? (
                      <span className="text-cyan-300">
                        {previewOt.normalOtRateQAR.toFixed(2)} / {previewOt.fridayOtRateQAR.toFixed(2)} / {previewOt.holidayOtRateQAR.toFixed(2)}
                      </span>
                    ) : (
                      <span className="text-slate-500">1.25× / 1.5× / 1.5×</span>
                    )}
                  </td>
                  <td className="py-2.5 pl-2 pr-4 text-right whitespace-nowrap">
                    {canSeeRates && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenRateModal({
                            designation: row.designation,
                            siteId: row.siteIds.length === 1 ? row.siteIds[0] : undefined,
                            reviseBase: row.approvedRate,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 text-[11px] font-semibold cursor-pointer"
                      >
                        {row.status === 'Approved' ? (
                          <>
                            <History className="w-3 h-3" /> Revise
                          </>
                        ) : (
                          <>
                            <Plus className="w-3 h-3" /> Set Rate
                          </>
                        )}
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
