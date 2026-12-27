import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  BadgeDollarSign,
  Building2,
  Calendar,
  CheckCircle2,
  Lock,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { Employee } from '../types';
import type {
  ClientRecord,
  ClientSiteRecord,
  EmployeeAssignmentRecord,
  EmployeePayType,
  EmployeeRateHistoryRecord,
} from '../types/operationsTypes';
import { useHR } from '../context/HRContext';
import {
  planEmployeeAssignmentTransfer,
  planEmployeeRateChange,
  roundMoney2,
} from '../utils/clientRegisterUtils';
import { diffDaysISO, getQatarTodayISO } from '../utils/qatarDateMoney';
import {
  commitEmployeeAssignmentTransfer,
  commitEmployeeRateChange,
  deleteEmployeeAssignmentRecord,
  loadClients,
  loadClientSites,
  loadEmployeeAssignments,
  loadEmployeeRateHistory,
  saveEmployeeAssignmentRecord,
  subscribeOperationsUpdates,
} from '../services/manpowerOperationsService';

interface EmployeeAssignmentHistoryTabProps {
  employee: Employee;
  onEmployeeUpdated?: (updated: Employee) => void;
}

export const EmployeeAssignmentHistoryTab: React.FC<EmployeeAssignmentHistoryTabProps> = ({
  employee,
  onEmployeeUpdated,
}) => {
  const {
    currentRole,
    currentUser,
    canViewSalary,
    designations = [],
    updateEmployee,
  } = useHR();

  const hasSalaryPerm = canViewSalary(currentRole, currentUser);
  const actorName = currentUser?.name || currentRole || 'User';

  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [sites, setSites] = useState<ClientSiteRecord[]>([]);
  const [assignments, setAssignments] = useState<EmployeeAssignmentRecord[]>([]);
  const [rateHistory, setRateHistory] = useState<EmployeeRateHistoryRecord[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  // Transfer / Project Change Modal (supports create & edit with Start + End dates)
  const [showTransfer, setShowTransfer] = useState(false);
  const [editingAssignmentId, setEditingAssignmentId] = useState<string | null>(null);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [transferForm, setTransferForm] = useState({
    clientId: employee.clientId || '',
    siteId: employee.siteId || '',
    billingDesignation: employee.billingDesignation || employee.designation || '',
    fatOption: (employee.fatOption || '') as '' | 'With FAT' | 'Without FAT',
    effectiveDate: getQatarTodayISO(),
    endDate: '',
    closeOpenPredecessor: true,
    remarks: '',
  });

  // Rate Change Modal
  const [showRateModal, setShowRateModal] = useState(false);
  const [rateForm, setRateForm] = useState({
    payType: (employee.payType || 'Hourly') as EmployeePayType,
    hourlyRateQAR: Number(employee.salaryHourlyRate || 0),
    basicMonthlyWageQAR: Number(employee.basicSalary || 0),
    effectiveFrom: new Date().toISOString().slice(0, 10),
    reason: '',
  });

  const refresh = async () => {
    const [cList, sList, aList, rList] = await Promise.all([
      loadClients(),
      loadClientSites(),
      loadEmployeeAssignments(),
      loadEmployeeRateHistory(),
    ]);
    setClients(cList);
    setSites(sList);
    setAssignments(aList);
    setRateHistory(rList);
  };

  useEffect(() => {
    refresh();
    return subscribeOperationsUpdates(refresh);
  }, [employee.id]);

  const empAssignments = useMemo(
    () =>
      assignments
        .filter(a => a.employeeId === employee.id)
        .sort((a, b) => b.fromDate.localeCompare(a.fromDate)),
    [assignments, employee.id]
  );

  const empRates = useMemo(
    () =>
      rateHistory
        .filter(r => r.employeeId === employee.id)
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom)),
    [rateHistory, employee.id]
  );

  const filteredTransferSites = useMemo(
    () => sites.filter(s => s.clientId === transferForm.clientId),
    [sites, transferForm.clientId]
  );

  const designationOptions = useMemo(() => {
    const titles = (designations || []).map(d => String(d.title || '').trim()).filter(Boolean);
    return Array.from(new Set(titles)).sort((a, b) => a.localeCompare(b));
  }, [designations]);

  const openNewProjectChange = () => {
    setEditingAssignmentId(null);
    setTransferError(null);
    setTransferForm({
      clientId: employee.clientId || clients[0]?.id || '',
      siteId: employee.siteId || '',
      billingDesignation: employee.billingDesignation || employee.designation || '',
      fatOption: (employee.fatOption || '') as '' | 'With FAT' | 'Without FAT',
      effectiveDate: getQatarTodayISO(),
      endDate: '',
      closeOpenPredecessor: true,
      remarks: '',
    });
    setShowTransfer(true);
  };

  const openEditAssignment = (rec: EmployeeAssignmentRecord) => {
    setEditingAssignmentId(rec.id);
    setTransferError(null);
    setTransferForm({
      clientId: rec.clientId,
      siteId: rec.siteId || '',
      billingDesignation: rec.billingDesignation || employee.designation || '',
      fatOption: (rec.fatOption || '') as '' | 'With FAT' | 'Without FAT',
      effectiveDate: rec.fromDate,
      endDate: rec.toDate || '',
      closeOpenPredecessor: false,
      remarks: rec.remarks || '',
    });
    setShowTransfer(true);
  };

  const handleDeleteAssignment = async (rec: EmployeeAssignmentRecord) => {
    try {
      const nextList = await deleteEmployeeAssignmentRecord(rec.id);
      setAssignments(nextList);
      setMsg(`Deleted project history row (${rec.fromDate}${rec.toDate ? ` to ${rec.toDate}` : ''}).`);
      setTimeout(() => setMsg(null), 5000);
    } catch (err: any) {
      setTransferError(err?.message || 'Not synced — could not delete assignment.');
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setTransferError(null);
    const client = clients.find(c => c.id === transferForm.clientId);
    if (!client) {
      setTransferError('Select a Client / Contractor.');
      return;
    }
    const startISO = String(transferForm.effectiveDate || '').trim().slice(0, 10);
    const endISO = String(transferForm.endDate || '').trim().slice(0, 10);
    if (!startISO) {
      setTransferError('Start Date is required.');
      return;
    }
    if (endISO && endISO < startISO) {
      setTransferError('End Date cannot be earlier than Start Date.');
      return;
    }
    const site = sites.find(s => s.id === transferForm.siteId);
    const todayISO = getQatarTodayISO();

    try {
      if (editingAssignmentId) {
        const existing = assignments.find(a => a.id === editingAssignmentId);
        if (!existing) return;
        const updatedRec: EmployeeAssignmentRecord = {
          ...existing,
          clientId: client.id,
          clientName: client.name,
          siteId: site?.id || undefined,
          siteName: site?.name || undefined,
          billingDesignation: transferForm.billingDesignation || employee.designation || undefined,
          fatOption: transferForm.fatOption || undefined,
          fromDate: startISO,
          toDate: endISO || undefined,
          remarks: transferForm.remarks || undefined,
        };
        const nextList = await saveEmployeeAssignmentRecord(updatedRec);
        setAssignments(nextList);
        setShowTransfer(false);
        setEditingAssignmentId(null);
        setMsg(`Updated project assignment (${startISO}${endISO ? ` to ${endISO}` : ' — ongoing'}).`);
        setTimeout(() => setMsg(null), 5000);
        return;
      }

      const plan = planEmployeeAssignmentTransfer(
        assignments,
        {
          employeeId: employee.id,
          empNo: employee.empNo,
          employeeName: employee.name,
          clientId: client.id,
          clientName: client.name,
          siteId: site?.id,
          siteName: site?.name,
          billingDesignation: transferForm.billingDesignation || employee.designation,
          fatOption: transferForm.fatOption || undefined,
          effectiveDate: startISO,
          endDate: endISO || undefined,
          closeOpenPredecessor: transferForm.closeOpenPredecessor,
          remarks: transferForm.remarks,
        },
        actorName
      );

      const nextList = await commitEmployeeAssignmentTransfer(plan.closedUpdates, plan.newRecord);
      setAssignments(nextList);

      // Only update Employee Directory's current assignment if ongoing or covers today
      const coversToday = startISO <= todayISO && (!endISO || endISO >= todayISO);
      if (!endISO || coversToday) {
        const patch: Partial<Employee> = {
          clientId: client.id,
          clientName: client.name,
          siteId: site?.id || '',
          siteName: site?.name || '',
          billingDesignation: transferForm.billingDesignation || employee.designation,
          fatOption: transferForm.fatOption || undefined,
          assignmentEffectiveDate: startISO,
          project: site?.name || employee.project,
        };
        updateEmployee(employee.id, patch);
        onEmployeeUpdated?.({ ...employee, ...patch });
      }
      setShowTransfer(false);
      setMsg(
        `Saved project assignment: ${client.name}${site ? ` / ${site.name}` : ''} (${startISO}${endISO ? ` to ${endISO}` : ' — ongoing'}). Monthly Invoice will prorate automatically.`
      );
      setTimeout(() => setMsg(null), 6000);
    } catch (err: any) {
      setTransferError(err?.message || 'Not synced — could not save assignment.');
    }
  };

  const handleRateChange = async (e: React.FormEvent) => {
    e.preventDefault();
    const plan = planEmployeeRateChange(
      rateHistory,
      {
        employeeId: employee.id,
        empNo: employee.empNo,
        employeeName: employee.name,
        payType: rateForm.payType,
        hourlyRateQAR: roundMoney2(rateForm.hourlyRateQAR),
        basicMonthlyWageQAR: roundMoney2(rateForm.basicMonthlyWageQAR),
        effectiveFrom: rateForm.effectiveFrom,
        reason: rateForm.reason,
      },
      actorName
    );
    const nextList = await commitEmployeeRateChange(plan.closedUpdates, plan.newRecord);
    setRateHistory(nextList);

    const patch: Partial<Employee> = {
      payType: rateForm.payType,
      salaryHourlyRate: roundMoney2(rateForm.hourlyRateQAR),
      salaryHourlyRateEffectiveDate: rateForm.effectiveFrom,
      basicSalary: roundMoney2(rateForm.basicMonthlyWageQAR),
    };
    updateEmployee(employee.id, patch);
    onEmployeeUpdated?.({ ...employee, ...patch });
    setShowRateModal(false);
    setMsg(`Updated pay rate effective ${rateForm.effectiveFrom}. Previous rate closed in history.`);
    setTimeout(() => setMsg(null), 5000);
  };

  return (
    <div className="space-y-5">
      {msg && (
        <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}

      {/* Current Assignment Summary */}
      <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-amber-400" />
              Current Client & Billing Assignment
            </h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Transfers automatically close the active assignment and open a new dated record.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewProjectChange}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            Change Project (Start / End Day)
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
            <span className="text-slate-500 block">Client / Contractor</span>
            <span className="text-white font-semibold">{employee.clientName || 'Unassigned'}</span>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
            <span className="text-slate-500 block">Project / Site</span>
            <span className="text-white font-semibold">{employee.siteName || '—'}</span>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
            <span className="text-slate-500 block">Billing Designation</span>
            <span className="text-white font-semibold">{employee.billingDesignation || employee.designation || '—'}</span>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800">
            <span className="text-slate-500 block">Pay Type</span>
            <span className="text-cyan-300 font-semibold">{employee.payType || 'Hourly'}</span>
          </div>
        </div>
      </div>

      {/* Assignment History Table */}
      <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 space-y-3">
        <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
          <Calendar className="w-4 h-4 text-cyan-400" />
          Assignment History ({empAssignments.length})
        </h4>
        {empAssignments.length === 0 ? (
          <div className="text-xs text-slate-400 py-5 text-center border border-dashed border-slate-800 rounded-xl">
            No assignment transfers recorded yet. Click "Transfer Client / Site" to record one.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Start Day</th>
                  <th className="py-2 pr-3">End Day</th>
                  <th className="py-2 pr-3 text-center">Days</th>
                  <th className="py-2 pr-3">Client / Contractor</th>
                  <th className="py-2 pr-3">Project / Site</th>
                  <th className="py-2 pr-3">Billing Designation</th>
                  <th className="py-2 pr-3">Remarks</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {empAssignments.map(a => {
                  const dayCount =
                    a.fromDate && a.toDate && a.toDate >= a.fromDate
                      ? diffDaysISO(a.fromDate, a.toDate) + 1
                      : null;
                  return (
                    <tr key={a.id}>
                      <td className="py-2 pr-3 font-mono text-emerald-300">{a.fromDate}</td>
                      <td className="py-2 pr-3 font-mono text-slate-300">{a.toDate || 'Ongoing'}</td>
                      <td className="py-2 pr-3 text-center font-mono text-cyan-300">
                        {dayCount !== null ? `${dayCount}d` : '—'}
                      </td>
                      <td className="py-2 pr-3 text-white font-medium">{a.clientName}</td>
                      <td className="py-2 pr-3 text-slate-300">{a.siteName || 'All / Unassigned'}</td>
                      <td className="py-2 pr-3 text-slate-300">{a.billingDesignation || '—'}</td>
                      <td className="py-2 pr-3 text-slate-400">{a.remarks || '—'}</td>
                      <td className="py-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditAssignment(a)}
                          title="Edit Start / End Day"
                          className="p-1 rounded hover:bg-slate-800 text-slate-300 hover:text-amber-300 cursor-pointer mr-1"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAssignment(a)}
                          title="Delete History Row"
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Hourly Rate & Basic Wage History (Salary/Finance restricted) */}
      <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
            <BadgeDollarSign className="w-4 h-4 text-emerald-400" />
            Salary Hourly Rate History
          </h4>
          {hasSalaryPerm && (
            <button
              type="button"
              onClick={() => {
                setRateForm({
                  payType: (employee.payType || 'Hourly') as EmployeePayType,
                  hourlyRateQAR: Number(employee.salaryHourlyRate || 0),
                  basicMonthlyWageQAR: Number(employee.basicSalary || 0),
                  effectiveFrom: new Date().toISOString().slice(0, 10),
                  reason: '',
                });
                setShowRateModal(true);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Record Rate Change
            </button>
          )}
        </div>

        {!hasSalaryPerm ? (
          <div className="flex items-center gap-2 text-xs text-slate-400 py-4 px-3 rounded-xl bg-slate-900 border border-slate-800">
            <Lock className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Salary hourly rates and rate history are restricted to roles with salary/finance permission.</span>
          </div>
        ) : empRates.length === 0 ? (
          <div className="text-xs text-slate-400 py-5 text-center border border-dashed border-slate-800 rounded-xl">
            Current Hourly Rate: <strong className="text-emerald-300 font-mono">QAR {Number(employee.salaryHourlyRate || 0).toFixed(2)}</strong>
            {' '}• Basic Monthly Wage (WPS/Gratuity/Leave): <strong className="text-white font-mono">QAR {Number(employee.basicSalary || 0).toFixed(2)}</strong>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2 pr-3">Effective From</th>
                  <th className="py-2 pr-3">Effective To</th>
                  <th className="py-2 pr-3">Pay Type</th>
                  <th className="py-2 pr-3 text-right">Hourly Rate (QAR)</th>
                  <th className="py-2 pr-3 text-right">Basic Monthly (QAR)</th>
                  <th className="py-2">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {empRates.map(r => (
                  <tr key={r.id}>
                    <td className="py-2 pr-3 font-mono text-emerald-300">{r.effectiveFrom}</td>
                    <td className="py-2 pr-3 font-mono text-slate-300">{r.effectiveTo || 'Current'}</td>
                    <td className="py-2 pr-3 text-slate-200">{r.payType}</td>
                    <td className="py-2 pr-3 text-right font-mono text-emerald-300">{r.hourlyRateQAR.toFixed(2)}</td>
                    <td className="py-2 pr-3 text-right font-mono text-white">{r.basicMonthlyWageQAR.toFixed(2)}</td>
                    <td className="py-2 text-slate-400">{r.reason || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Transfer Modal */}
      {showTransfer && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form onSubmit={handleTransfer} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">
                {editingAssignmentId ? 'Edit Project Assignment' : 'Change Project / Client (Prorate Dates)'} — {employee.name}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowTransfer(false);
                  setEditingAssignmentId(null);
                  setTransferError(null);
                }}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {transferError && (
              <div className="text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-3 py-2">
                {transferError}
              </div>
            )}
            <div className="space-y-3 text-sm">
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Client / Contractor *</span>
                <select
                  required
                  value={transferForm.clientId}
                  onChange={e => setTransferForm(p => ({ ...p, clientId: e.target.value, siteId: '' }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                >
                  <option value="">Select client...</option>
                  {clients.map(c => (
                    <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Project / Site</span>
                <select
                  value={transferForm.siteId}
                  onChange={e => setTransferForm(p => ({ ...p, siteId: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                >
                  <option value="">All / Unassigned Site</option>
                  {filteredTransferSites.map(s => (
                    <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs text-slate-400">Start Day (From) *</span>
                  <input
                    required
                    type="date"
                    value={transferForm.effectiveDate}
                    onChange={e => setTransferForm(p => ({ ...p, effectiveDate: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-slate-400">End Day (To — optional)</span>
                  <input
                    type="date"
                    min={transferForm.effectiveDate || undefined}
                    value={transferForm.endDate}
                    onChange={e =>
                      setTransferForm(p => ({
                        ...p,
                        endDate: e.target.value,
                        closeOpenPredecessor: e.target.value ? false : true,
                      }))
                    }
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                  />
                </label>
              </div>
              {transferForm.effectiveDate && transferForm.endDate && transferForm.endDate >= transferForm.effectiveDate && (
                <div className="text-[11px] text-cyan-300 bg-cyan-500/10 border border-cyan-500/25 rounded-lg px-3 py-1.5 font-mono">
                  Prorate window: {transferForm.effectiveDate} to {transferForm.endDate} ({diffDaysISO(transferForm.effectiveDate, transferForm.endDate) + 1} day(s) inclusive)
                </div>
              )}
              {!editingAssignmentId && (
                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={transferForm.closeOpenPredecessor}
                    onChange={e => setTransferForm(p => ({ ...p, closeOpenPredecessor: e.target.checked }))}
                  />
                  Close previous ongoing assignment on the day before Start Day
                </label>
              )}
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs text-slate-400">Billing Designation</span>
                  {designationOptions.length > 0 ? (
                    <select
                      value={transferForm.billingDesignation}
                      onChange={e => setTransferForm(p => ({ ...p, billingDesignation: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                    >
                      <option value="">Same as Employee Designation</option>
                      {designationOptions.map(d => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={transferForm.billingDesignation}
                      onChange={e => setTransferForm(p => ({ ...p, billingDesignation: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                    />
                  )}
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-slate-400">FAT Option</span>
                  <select
                    value={transferForm.fatOption}
                    onChange={e => setTransferForm(p => ({ ...p, fatOption: e.target.value as '' | 'With FAT' | 'Without FAT' }))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                  >
                    <option value="">Unspecified</option>
                    <option value="With FAT">With FAT</option>
                    <option value="Without FAT">Without FAT</option>
                  </select>
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Remarks</span>
                <input
                  value={transferForm.remarks}
                  onChange={e => setTransferForm(p => ({ ...p, remarks: e.target.value }))}
                  placeholder="e.g., Mid-month project transfer for Dec 2026"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setShowTransfer(false);
                  setEditingAssignmentId(null);
                  setTransferError(null);
                }}
                className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer">
                {editingAssignmentId ? 'Save Changes' : 'Save Project Assignment'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rate Change Modal */}
      {showRateModal && hasSalaryPerm && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form onSubmit={handleRateChange} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">Record Rate Change — {employee.name}</h3>
              <button type="button" onClick={() => setShowRateModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3 text-sm">
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Pay Type</span>
                <select
                  value={rateForm.payType}
                  onChange={e => setRateForm(p => ({ ...p, payType: e.target.value as EmployeePayType }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                >
                  <option value="Hourly">Hourly (default)</option>
                  <option value="Monthly">Monthly (office staff only)</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Salary Hourly Rate (QAR)</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={rateForm.hourlyRateQAR}
                  onChange={e => setRateForm(p => ({ ...p, hourlyRateQAR: Number(e.target.value) }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-emerald-300 font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Basic Monthly Wage (QAR — Gratuity, Leave & WPS)</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={rateForm.basicMonthlyWageQAR}
                  onChange={e => setRateForm(p => ({ ...p, basicMonthlyWageQAR: Number(e.target.value) }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Effective From *</span>
                <input
                  required
                  type="date"
                  value={rateForm.effectiveFrom}
                  onChange={e => setRateForm(p => ({ ...p, effectiveFrom: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-slate-400">Reason</span>
                <input
                  value={rateForm.reason}
                  onChange={e => setRateForm(p => ({ ...p, reason: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button type="button" onClick={() => setShowRateModal(false)} className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-sm cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm cursor-pointer">
                Save Rate Change
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
