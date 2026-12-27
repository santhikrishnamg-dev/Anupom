import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  FileArchive,
  FileCheck2,
  FileSpreadsheet,
  Printer,
  Search,
  X,
} from 'lucide-react';
import type { ClientSiteRecord, TimesheetRecord } from '../../types/operationsTypes';
import type { TimesheetPrintOptions } from '../../utils/timesheetPrintUtils';
import { buildTimesheetExportFilename } from '../../utils/timesheetMatrixBuilder';

export type TimesheetExportFormat = 'individual_grid' | 'consolidated' | 'individual_vertical';
export type TimesheetExportScope = 'selected' | 'client' | 'project' | 'site';
export type TimesheetExportAction = 'print' | 'pdf' | 'zip' | 'excel';

export interface TimesheetExportRequest {
  action: TimesheetExportAction;
  format: TimesheetExportFormat;
  scope: TimesheetExportScope;
  targetSheets: TimesheetRecord[];
  printOptions: TimesheetPrintOptions;
  scopeClientLabel: string;
  scopeProjectLabel: string;
  periodLabelForFile: string;
}

interface TimesheetPrintOptionsModalProps {
  isOpen: boolean;
  mode: 'single' | 'batch';
  sheet?: TimesheetRecord | null;
  availableSheets?: TimesheetRecord[];
  preselectedEmployeeIds?: string[];
  batchCount?: number;
  clientOptions: Array<{ id: string; name: string }>;
  siteOptions?: ClientSiteRecord[];
  initialFilterClientId?: string;
  initialFilterSiteId?: string;
  onClose: () => void;
  onConfirmPrint: (options: TimesheetPrintOptions) => void;
  onExecuteExport?: (
    req: TimesheetExportRequest,
    onProgress: (done: number, total: number, label: string) => void
  ) => Promise<void>;
}

export const TimesheetPrintOptionsModal: React.FC<TimesheetPrintOptionsModalProps> = ({
  isOpen,
  mode,
  sheet,
  availableSheets = [],
  preselectedEmployeeIds = [],
  clientOptions,
  siteOptions = [],
  initialFilterClientId = '',
  initialFilterSiteId = '',
  onClose,
  onConfirmPrint,
  onExecuteExport,
}) => {
  const [format, setFormat] = useState<TimesheetExportFormat>('individual_grid');
  const [scope, setScope] = useState<TimesheetExportScope>('selected');
  const [filterClientId, setFilterClientId] = useState<string>(initialFilterClientId);
  const [filterProjectId, setFilterProjectId] = useState<string>('');
  const [filterSiteId, setFilterSiteId] = useState<string>(initialFilterSiteId);
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [empSearch, setEmpSearch] = useState('');

  const [showEmployeeSignature, setShowEmployeeSignature] = useState<boolean>(true);
  const [showSiteSupervisorSignature, setShowSiteSupervisorSignature] = useState<boolean>(true);
  const [showClientApproval, setShowClientApproval] = useState<boolean>(true);
  const [showStampBox, setShowStampBox] = useState<boolean>(true);
  const [showProRataSummary, setShowProRataSummary] = useState<boolean>(true);
  const [supervisorNameOverride, setSupervisorNameOverride] = useState<string>('');
  const [clientApproverNameOverride, setClientApproverNameOverride] = useState<string>('');

  const [progress, setProgress] = useState<{ done: number; total: number; label: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const projectOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of siteOptions) {
      if (s.projectId) {
        map.set(s.projectId, s.projectCode ? `${s.projectCode} — ${s.name}` : s.name);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [siteOptions]);

  useEffect(() => {
    if (!isOpen) return;
    setFilterClientId(initialFilterClientId || '');
    setFilterSiteId(initialFilterSiteId || '');
    setFilterProjectId('');
    setEmpSearch('');
    setProgress(null);
    setBusy(false);
    setSupervisorNameOverride(mode === 'single' ? sheet?.supervisorApprovedBy || '' : '');
    setClientApproverNameOverride(mode === 'single' ? sheet?.contractorApprovedBy || '' : '');

    if (mode === 'batch') {
      if (preselectedEmployeeIds.length > 0) {
        setScope('selected');
        setSelectedEmpIds(preselectedEmployeeIds);
      } else if (initialFilterSiteId) {
        setScope('site');
        setSelectedEmpIds(availableSheets.map(s => s.employeeId));
      } else if (initialFilterClientId) {
        setScope('client');
        setSelectedEmpIds(availableSheets.map(s => s.employeeId));
      } else {
        setScope('selected');
        setSelectedEmpIds(availableSheets.map(s => s.employeeId));
      }
    }
  }, [isOpen, initialFilterClientId, initialFilterSiteId, mode, sheet, preselectedEmployeeIds, availableSheets]);

  const filteredSheetList = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    return availableSheets.filter(s => {
      if (!q) return true;
      return (
        s.employeeName.toLowerCase().includes(q) ||
        String(s.empNo || '').toLowerCase().includes(q)
      );
    });
  }, [availableSheets, empSearch]);

  const resolvedTargets = useMemo<TimesheetRecord[]>(() => {
    if (mode === 'single') return sheet ? [sheet] : [];
    if (scope === 'selected') {
      const set = new Set(selectedEmpIds);
      return availableSheets.filter(s => set.has(s.employeeId));
    }
    if (scope === 'client') {
      if (!filterClientId) return availableSheets;
      return availableSheets.filter(
        s => s.primaryClientId === filterClientId || s.lines.some(l => l.clientId === filterClientId)
      );
    }
    if (scope === 'project') {
      if (!filterProjectId) return availableSheets;
      const siteIdsForProj = new Set(siteOptions.filter(st => st.projectId === filterProjectId).map(st => st.id));
      return availableSheets.filter(
        s => (s.primarySiteId && siteIdsForProj.has(s.primarySiteId)) || s.lines.some(l => l.siteId && siteIdsForProj.has(l.siteId))
      );
    }
    if (scope === 'site') {
      if (!filterSiteId) return availableSheets;
      return availableSheets.filter(
        s => s.primarySiteId === filterSiteId || s.lines.some(l => l.siteId === filterSiteId)
      );
    }
    return availableSheets;
  }, [mode, sheet, scope, selectedEmpIds, availableSheets, filterClientId, filterProjectId, filterSiteId, siteOptions]);

  const scopeLabels = useMemo(() => {
    const first = resolvedTargets[0] || sheet;
    const clientObj = clientOptions.find(c => c.id === filterClientId);
    const siteObj = siteOptions.find(s => s.id === filterSiteId);
    const projObj = projectOptions.find(p => p.id === filterProjectId);
    return {
      client: clientObj?.name || first?.primaryClientName || 'AllClients',
      project:
        siteObj?.name ||
        projObj?.name ||
        (mode === 'single' ? first?.primarySiteName || first?.empNo || 'Sheet' : scope === 'client' ? 'AllProjects' : 'Batch'),
      period: first?.periodKey || 'Period',
    };
  }, [resolvedTargets, sheet, clientOptions, siteOptions, projectOptions, filterClientId, filterSiteId, filterProjectId, mode, scope]);

  if (!isOpen) return null;

  const previewFilename = buildTimesheetExportFilename(
    scopeLabels.client,
    scopeLabels.project,
    scopeLabels.period,
    'pdf',
    format === 'consolidated' ? 'Consolidated' : undefined
  );

  const runAction = async (action: TimesheetExportAction) => {
    const printOptions: TimesheetPrintOptions = {
      orientation: format === 'individual_vertical' ? 'portrait' : 'landscape',
      layout: format === 'individual_vertical' ? 'vertical' : 'grid',
      filterClientId: filterClientId || undefined,
      filterSiteId: scope === 'site' ? filterSiteId || undefined : undefined,
      sites: siteOptions,
      showEmployeeSignature,
      showSiteSupervisorSignature,
      showClientApproval,
      showStampBox,
      showProRataSummary,
      supervisorNameOverride: supervisorNameOverride.trim() || undefined,
      clientApproverNameOverride: clientApproverNameOverride.trim() || undefined,
    };

    if (!onExecuteExport) {
      if (action === 'print') {
        onConfirmPrint(printOptions);
        onClose();
      }
      return;
    }

    if (resolvedTargets.length === 0) return;

    setBusy(true);
    setProgress({ done: 0, total: resolvedTargets.length, label: 'Preparing...' });
    try {
      await onExecuteExport(
        {
          action,
          format,
          scope,
          targetSheets: resolvedTargets,
          printOptions,
          scopeClientLabel: scopeLabels.client,
          scopeProjectLabel: scopeLabels.project,
          periodLabelForFile: scopeLabels.period,
        },
        (done, total, label) => setProgress({ done, total, label })
      );
      onClose();
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const toggleEmp = (empId: string) => {
    setSelectedEmpIds(prev => (prev.includes(empId) ? prev.filter(id => id !== empId) : [...prev, empId]));
  };

  const pct = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shrink-0">
              <Printer className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-white truncate">
                {mode === 'single' ? 'Print & Download Monthly Timesheet' : `Print & Download Batch (${resolvedTargets.length} Selected)`}
              </h3>
              <p className="text-[11px] text-slate-400 truncate">
                File name: <span className="font-mono text-cyan-300">{previewFilename}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Format */}
          <div className="space-y-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Report Format
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setFormat('individual_grid')}
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                  format === 'individual_grid'
                    ? 'bg-cyan-500/15 border-cyan-400/60 text-white'
                    : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="font-bold text-[11px]">Individual (A4 Landscape)</div>
                <div className="text-[10px] text-slate-400 mt-0.5">1–31 horizontal grid + Legal Note</div>
              </button>
              <button
                type="button"
                onClick={() => setFormat('consolidated')}
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                  format === 'consolidated'
                    ? 'bg-amber-500/15 border-amber-400/60 text-white'
                    : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="font-bold text-[11px]">Consolidated (A4 Landscape)</div>
                <div className="text-[10px] text-slate-400 mt-0.5">NH / OT / H.OT / FOT by Client+Site</div>
              </button>
              <button
                type="button"
                onClick={() => setFormat('individual_vertical')}
                className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                  format === 'individual_vertical'
                    ? 'bg-cyan-500/15 border-cyan-400/60 text-white'
                    : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="font-bold text-[11px]">Individual (Portrait List)</div>
                <div className="text-[10px] text-slate-400 mt-0.5">Row-per-day In/Out detail</div>
              </button>
            </div>
          </div>

          {/* Scope Selector (Batch mode) */}
          {mode === 'batch' && (
            <div className="space-y-2.5 bg-slate-950/50 border border-slate-800 rounded-xl p-3.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['selected', 'client', 'project', 'site'] as TimesheetExportScope[]).map(sc => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setScope(sc)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold capitalize cursor-pointer ${
                      scope === sc
                        ? 'bg-cyan-500 text-slate-950'
                        : 'bg-slate-900 border border-slate-700 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {sc === 'selected' ? `Selected (${selectedEmpIds.length})` : `${sc}-wise`}
                  </button>
                ))}
              </div>

              {scope === 'selected' && (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        value={empSearch}
                        onChange={e => setEmpSearch(e.target.value)}
                        placeholder="Search employees..."
                        className="w-full pl-8 pr-2.5 py-1.5 bg-slate-900 border border-slate-700 rounded-lg text-white text-[11px]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedEmpIds(filteredSheetList.map(s => s.employeeId))}
                      className="text-[11px] text-cyan-400 hover:underline cursor-pointer"
                    >
                      Select All
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedEmpIds([])}
                      className="text-[11px] text-slate-400 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1 border border-slate-800 rounded-lg p-2 bg-slate-900/60">
                    {filteredSheetList.map(s => (
                      <label key={s.id} className="flex items-center gap-2 text-slate-200 cursor-pointer py-0.5">
                        <input
                          type="checkbox"
                          checked={selectedEmpIds.includes(s.employeeId)}
                          onChange={() => toggleEmp(s.employeeId)}
                        />
                        <span className="font-mono text-amber-400 text-[10px]">{s.empNo}</span>
                        <span className="truncate">{s.employeeName}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {scope === 'client' && (
                <select
                  value={filterClientId}
                  onChange={e => setFilterClientId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                >
                  <option value="">All Clients / Contractors</option>
                  {clientOptions.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              )}

              {scope === 'project' && (
                <select
                  value={filterProjectId}
                  onChange={e => setFilterProjectId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                >
                  <option value="">All Linked Projects</option>
                  {projectOptions.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              )}

              {scope === 'site' && (
                <select
                  value={filterSiteId}
                  onChange={e => setFilterSiteId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
                >
                  <option value="">All Sites / Projects</option>
                  {siteOptions.map(s => <option key={s.id} value={s.id}>{s.code} — {s.name}</option>)}
                </select>
              )}
            </div>
          )}

          {/* Signature & Approval Toggles */}
          {format !== 'consolidated' && (
            <div className="space-y-1.5 bg-slate-950/60 border border-slate-800 rounded-xl p-3">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                <FileCheck2 className="w-3.5 h-3.5" />
                <span>Signature &amp; Approval Sections</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={showEmployeeSignature} onChange={e => setShowEmployeeSignature(e.target.checked)} />
                  <span>Employee Signature</span>
                </label>
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={showSiteSupervisorSignature} onChange={e => setShowSiteSupervisorSignature(e.target.checked)} />
                  <span>Supervisor Signature</span>
                </label>
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input type="checkbox" checked={showClientApproval} onChange={e => setShowClientApproval(e.target.checked)} />
                  <span>Client Approval</span>
                </label>
                <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input type="checkbox" disabled={!showClientApproval} checked={showClientApproval && showStampBox} onChange={e => setShowStampBox(e.target.checked)} />
                  <span>Stamp Box</span>
                </label>
              </div>
              {format === 'individual_vertical' && (
                <label className="flex items-center gap-2 text-slate-300 cursor-pointer pt-1 border-t border-slate-800/60">
                  <input type="checkbox" checked={showProRataSummary} onChange={e => setShowProRataSummary(e.target.checked)} />
                  <span>Pro-Rata Client Summary</span>
                </label>
              )}
            </div>
          )}

          {/* Name Overrides (Single) */}
          {mode === 'single' && format !== 'consolidated' && (showSiteSupervisorSignature || showClientApproval) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {showSiteSupervisorSignature && (
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-400">Supervisor Name (optional)</span>
                  <input
                    type="text"
                    value={supervisorNameOverride}
                    onChange={e => setSupervisorNameOverride(e.target.value)}
                    placeholder="Blank for manual sign"
                    className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white"
                  />
                </label>
              )}
              {showClientApproval && (
                <label className="space-y-1">
                  <span className="text-[10px] text-slate-400">Client Approver Name (optional)</span>
                  <input
                    type="text"
                    value={clientApproverNameOverride}
                    onChange={e => setClientApproverNameOverride(e.target.value)}
                    placeholder="Blank for manual sign"
                    className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-white"
                  />
                </label>
              )}
            </div>
          )}

          {/* Batch Progress Bar */}
          {progress && (
            <div className="space-y-1.5 bg-slate-950 border border-cyan-500/40 rounded-xl p-3">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-cyan-300 font-semibold truncate">{progress.label}</span>
                <span className="font-mono text-white">{progress.done}/{progress.total} ({pct}%)</span>
              </div>
              <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                <div className="h-full bg-cyan-400 transition-all duration-150" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/60 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || resolvedTargets.length === 0}
            onClick={() => runAction('excel')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Download Excel</span>
          </button>
          {mode === 'batch' && format !== 'consolidated' && (
            <button
              type="button"
              disabled={busy || resolvedTargets.length === 0}
              onClick={() => runAction('zip')}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer"
            >
              <FileArchive className="w-3.5 h-3.5" />
              <span>ZIP of PDFs</span>
            </button>
          )}
          <button
            type="button"
            disabled={busy || resolvedTargets.length === 0}
            onClick={() => runAction('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download PDF</span>
          </button>
          <button
            type="button"
            disabled={busy || resolvedTargets.length === 0}
            onClick={() => runAction('print')}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
