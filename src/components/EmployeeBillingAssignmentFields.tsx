import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRightLeft, Building2, Calendar, Lock, Plus, Check, X } from 'lucide-react';
import type { Employee } from '../types';
import type { ClientRecord, ClientSiteRecord, EmployeeAssignmentRecord } from '../types/operationsTypes';
import { useHR } from '../context/HRContext';
import {
  loadClients,
  loadClientSites,
  loadEmployeeAssignments,
  saveClientRecord,
  saveClientSiteRecord,
  subscribeOperationsUpdates,
} from '../services/manpowerOperationsService';
import { generateNextClientCode } from '../utils/clientRegisterUtils';
import { EmployeeAssignmentHistoryTab } from './EmployeeAssignmentHistoryTab';
import { diffDaysISO } from '../utils/qatarDateMoney';

interface EmployeeBillingAssignmentFieldsProps {
  value: Partial<Employee>;
  onChange: (patch: Partial<Employee>) => void;
  canViewSalaryFields: boolean;
  hidePayTypeFields?: boolean;
}

export const EmployeeBillingAssignmentFields: React.FC<EmployeeBillingAssignmentFieldsProps> = ({
  value,
  onChange,
  canViewSalaryFields,
  hidePayTypeFields = false,
}) => {
  const { designations = [], currentUser, currentRole } = useHR();
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [sites, setSites] = useState<ClientSiteRecord[]>([]);
  const [assignments, setAssignments] = useState<EmployeeAssignmentRecord[]>([]);
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  // Inline Quick-Add states for Contractor/Project and Site Name
  const [addingClient, setAddingClient] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [addingSite, setAddingSite] = useState(false);
  const [newSiteName, setNewSiteName] = useState('');
  const [quickError, setQuickError] = useState<string | null>(null);
  const [savingQuick, setSavingQuick] = useState(false);

  const actorName = currentUser?.name || currentRole || 'HR';

  const reload = async () => {
    const [cList, sList, aList] = await Promise.all([
      loadClients(),
      loadClientSites(),
      loadEmployeeAssignments(),
    ]);
    setClients(cList);
    setSites(sList);
    setAssignments(aList);
  };

  useEffect(() => {
    reload();
    return subscribeOperationsUpdates(reload);
  }, []);

  const empHistory = useMemo(
    () =>
      value.id
        ? assignments
            .filter(a => a.employeeId === value.id)
            .sort((a, b) => b.fromDate.localeCompare(a.fromDate))
        : [],
    [assignments, value.id]
  );

  const filteredSites = useMemo(
    () => sites.filter(s => s.clientId === value.clientId),
    [sites, value.clientId]
  );

  const designationOptions = useMemo(() => {
    const titles = (designations || []).map(d => String(d.title || '').trim()).filter(Boolean);
    return Array.from(new Set(titles)).sort((a, b) => a.localeCompare(b));
  }, [designations]);

  const handleQuickAddClient = async () => {
    const clean = newClientName.trim();
    if (!clean) {
      setQuickError('Enter a Contractor / Project name.');
      return;
    }
    const existing = clients.find(c => c.name.trim().toLowerCase() === clean.toLowerCase());
    if (existing) {
      onChange({
        clientId: existing.id,
        clientName: existing.name,
        siteId: '',
        siteName: '',
      });
      setNewClientName('');
      setAddingClient(false);
      setQuickError(null);
      return;
    }
    try {
      setSavingQuick(true);
      setQuickError(null);
      const now = new Date().toISOString();
      const record: ClientRecord = {
        id: `cl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        code: generateNextClientCode(clients),
        name: clean,
        type: 'Contractor',
        paymentTermsDays: 30,
        status: 'Active',
        createdAt: now,
        createdBy: actorName,
        updatedAt: now,
        updatedBy: actorName,
      };
      const updated = await saveClientRecord(record);
      setClients(updated);
      onChange({
        clientId: record.id,
        clientName: record.name,
        siteId: '',
        siteName: '',
      });
      setNewClientName('');
      setAddingClient(false);
    } catch (err: any) {
      setQuickError(err?.message || 'Failed to add contractor.');
    } finally {
      setSavingQuick(false);
    }
  };

  const handleQuickAddSite = async () => {
    if (!value.clientId) {
      setQuickError('Select a Contractor / Project first before adding a Site Name.');
      return;
    }
    const clean = newSiteName.trim();
    if (!clean) {
      setQuickError('Enter a Site Name.');
      return;
    }
    const existing = filteredSites.find(s => s.name.trim().toLowerCase() === clean.toLowerCase());
    if (existing) {
      onChange({
        siteId: existing.id,
        siteName: existing.name,
        project: existing.name,
      });
      setNewSiteName('');
      setAddingSite(false);
      setQuickError(null);
      return;
    }
    try {
      setSavingQuick(true);
      setQuickError(null);
      const now = new Date().toISOString();
      const nextNum = filteredSites.length + 1;
      const record: ClientSiteRecord = {
        id: `site-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        clientId: value.clientId,
        code: `ST-${String(nextNum).padStart(3, '0')}`,
        name: clean,
        location: clean,
        status: 'Active',
        createdAt: now,
        updatedAt: now,
      };
      const updated = await saveClientSiteRecord(record);
      setSites(updated);
      onChange({
        siteId: record.id,
        siteName: record.name,
        project: record.name,
      });
      setNewSiteName('');
      setAddingSite(false);
    } catch (err: any) {
      setQuickError(err?.message || 'Failed to add site.');
    } finally {
      setSavingQuick(false);
    }
  };

  return (
    <div className="bg-slate-950/60 border border-amber-500/25 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-amber-400 uppercase tracking-wider">
          <Building2 className="w-4 h-4" />
          {hidePayTypeFields
            ? 'Contractor / Project & Site Name (Auto-Invoicing)'
            : 'Manpower Billing, Client Assignment & Pay Type'}
        </div>
        <div className="flex items-center gap-2">
          {value.id && (
            <button
              type="button"
              onClick={() => setShowHistoryModal(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-[11px] font-semibold cursor-pointer"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              Project Change (Start / End Day &amp; History{empHistory.length > 0 ? `: ${empHistory.length}` : ''})
            </button>
          )}
          {!value.id && (
            <span className="text-[10px] text-slate-400">
              Used for contractor-wise &amp; pro-rata monthly invoicing
            </span>
          )}
        </div>
      </div>

      {quickError && (
        <div className="text-[11px] text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
          {quickError}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
        <label className="space-y-1">
          <span className="text-slate-400">Billing Designation (Master)</span>
          {designationOptions.length > 0 ? (
            <select
              value={value.billingDesignation || ''}
              onChange={e => onChange({ billingDesignation: e.target.value })}
              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
            >
              <option value="">Same as Employee Designation</option>
              {designationOptions.map(d => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          ) : (
            <input
              value={value.billingDesignation || ''}
              onChange={e => onChange({ billingDesignation: e.target.value })}
              placeholder="From designation master"
              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
            />
          )}
        </label>

        {/* Contractor / Project with Inline Quick Add */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-amber-300 font-semibold">Contractor / Project *</span>
            <button
              type="button"
              onClick={() => {
                setAddingClient(v => !v);
                setQuickError(null);
              }}
              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Quick Add
            </button>
          </div>
          {addingClient ? (
            <div className="flex items-center gap-1">
              <input
                type="text"
                autoFocus
                placeholder="Contractor / Project name"
                value={newClientName}
                onChange={e => setNewClientName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleQuickAddClient();
                  }
                }}
                className="flex-1 min-w-0 px-2.5 py-2 bg-slate-900 border border-amber-500/50 rounded-lg text-white"
              />
              <button
                type="button"
                disabled={savingQuick}
                onClick={handleQuickAddClient}
                className="p-2 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer disabled:opacity-50"
                title="Save Contractor"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddingClient(false);
                  setNewClientName('');
                }}
                className="p-2 rounded-lg bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                title="Cancel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <select
              value={value.clientId || ''}
              onChange={e => {
                const cli = clients.find(c => c.id === e.target.value);
                onChange({
                  clientId: cli?.id || '',
                  clientName: cli?.name || '',
                  siteId: '',
                  siteName: '',
                });
              }}
              className="w-full px-3 py-2 bg-slate-900 border border-amber-500/40 rounded-lg text-white"
            >
              <option value="">Unassigned (Office / Pool)</option>
              {clients.map(c => (
                <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
              ))}
            </select>
          )}
        </div>

        {/* Site Name with Inline Quick Add */}
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-amber-300 font-semibold">Site Name</span>
            <button
              type="button"
              onClick={() => {
                if (!value.clientId) {
                  setQuickError('Select or add a Contractor / Project first.');
                  return;
                }
                setAddingSite(v => !v);
                setQuickError(null);
              }}
              className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Quick Add
            </button>
          </div>
          {addingSite ? (
            <div className="flex items-center gap-1">
              <input
                type="text"
                autoFocus
                placeholder="Site name"
                value={newSiteName}
                onChange={e => setNewSiteName(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleQuickAddSite();
                  }
                }}
                className="flex-1 min-w-0 px-2.5 py-2 bg-slate-900 border border-amber-500/50 rounded-lg text-white"
              />
              <button
                type="button"
                disabled={savingQuick}
                onClick={handleQuickAddSite}
                className="p-2 rounded-lg bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30 cursor-pointer disabled:opacity-50"
                title="Save Site"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddingSite(false);
                  setNewSiteName('');
                }}
                className="p-2 rounded-lg bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                title="Cancel"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <select
              value={value.siteId || ''}
              disabled={!value.clientId}
              onChange={e => {
                const s = filteredSites.find(x => x.id === e.target.value);
                onChange({
                  siteId: s?.id || '',
                  siteName: s?.name || '',
                  ...(s?.name ? { project: s.name } : {}),
                });
              }}
              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white disabled:opacity-50"
            >
              <option value="">All / Unassigned Site</option>
              {filteredSites.map(s => (
                <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
              ))}
            </select>
          )}
        </div>

        <label className="space-y-1">
          <span className="text-slate-400">Assignment Effective Date</span>
          <input
            type="date"
            value={value.assignmentEffectiveDate || ''}
            onChange={e => onChange({ assignmentEffectiveDate: e.target.value })}
            className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
          />
        </label>

        <label className="space-y-1">
          <span className="text-slate-400">FAT Option (Food, Accomm., Transport)</span>
          <select
            value={value.fatOption || ''}
            onChange={e => onChange({ fatOption: (e.target.value || undefined) as 'With FAT' | 'Without FAT' | undefined })}
            className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
          >
            <option value="">Unspecified</option>
            <option value="With FAT">With FAT</option>
            <option value="Without FAT">Without FAT</option>
          </select>
        </label>

        {!hidePayTypeFields && (
          <label className="space-y-1">
            <span className="text-slate-400">Pay Type</span>
            <select
              value={value.payType || 'Hourly'}
              onChange={e => onChange({ payType: e.target.value as 'Hourly' | 'Monthly' })}
              className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
            >
              <option value="Hourly">Hourly (default)</option>
              <option value="Monthly">Monthly (office staff only, not invoiced unless assigned)</option>
            </select>
          </label>
        )}

        <label className="flex items-center gap-2 pt-5 text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={Boolean(value.isShiftWorker)}
            onChange={e => onChange({ isShiftWorker: e.target.checked })}
          />
          Shift worker (exempt from Night OT split)
        </label>

        {!hidePayTypeFields && (canViewSalaryFields ? (
          <>
            <label className="space-y-1">
              <span className="text-slate-400">Salary Hourly Rate (QAR)</span>
              <input
                type="number"
                step="0.01"
                min={0}
                value={value.salaryHourlyRate ?? 0}
                onChange={e => onChange({ salaryHourlyRate: Number(e.target.value) })}
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-emerald-300 font-mono"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Hourly Rate Effective Date</span>
              <input
                type="date"
                value={value.salaryHourlyRateEffectiveDate || ''}
                onChange={e => onChange({ salaryHourlyRateEffectiveDate: e.target.value })}
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white"
              />
            </label>
            <div className="flex items-end pb-2 text-[11px] text-slate-400">
              Basic monthly wage stays stored in the Salary section for gratuity, leave, and WPS calculations.
            </div>
          </>
        ) : (
          <div className="sm:col-span-3 flex items-center gap-2 text-[11px] text-slate-400 bg-slate-900/70 border border-slate-800 rounded-lg px-3 py-2">
            <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Salary hourly rate and billing rates are visible only to roles with salary/finance permission.</span>
          </div>
        ))}
      </div>

      {value.id && empHistory.length > 0 && (
        <div className="pt-2 border-t border-slate-800/70 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300">
            <Calendar className="w-3.5 h-3.5" />
            Prorated Project History ({empHistory.length})
          </div>
          <div className="space-y-1">
            {empHistory.slice(0, 3).map(h => {
              const days =
                h.fromDate && h.toDate && h.toDate >= h.fromDate
                  ? `${diffDaysISO(h.fromDate, h.toDate) + 1}d`
                  : 'Ongoing';
              return (
                <div
                  key={h.id}
                  className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900/70 border border-slate-800 text-[11px]"
                >
                  <span className="font-mono text-emerald-300">
                    {h.fromDate} &rarr; {h.toDate || 'Ongoing'} <span className="text-cyan-300">({days})</span>
                  </span>
                  <span className="text-white font-medium">
                    {h.clientName}
                    {h.siteName ? ` • ${h.siteName}` : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <p className="text-[10px] text-slate-400 pt-1 border-t border-slate-800/70">
        Only employees registered under a client (or assigned to it via dated Project Change Start/End dates) are included in that client&apos;s invoice. Use <strong className="text-amber-300">Project Change (Start / End Day &amp; History)</strong> for mid-month transfers so worked days and hours prorate automatically across each client invoice.
      </p>

      {showHistoryModal && value.id && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl max-h-[88vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  Project Change &amp; Assignment History — {value.name} ({value.empNo})
                </h3>
                <p className="text-xs text-slate-400">
                  Set Start Day and optional End Day for mid-month transfers. Monthly Invoice automatically splits worked days &amp; hours per client.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHistoryModal(false)}
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <EmployeeAssignmentHistoryTab
              employee={value as Employee}
              onEmployeeUpdated={updated => {
                onChange({
                  clientId: updated.clientId,
                  clientName: updated.clientName,
                  siteId: updated.siteId,
                  siteName: updated.siteName,
                  billingDesignation: updated.billingDesignation,
                  fatOption: updated.fatOption,
                  assignmentEffectiveDate: updated.assignmentEffectiveDate,
                  project: updated.project,
                });
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
