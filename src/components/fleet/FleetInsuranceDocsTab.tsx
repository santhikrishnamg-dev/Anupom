import React, { useState, useMemo } from 'react';
import {
  FileCheck2,
  Plus,
  RefreshCw,
  History,
  AlertTriangle,
  Printer,
  Download,
  Edit3,
  X
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import { AssetDocumentReminder, AssetDocumentRenewalEntry } from '../../types';
import {
  addOneYearToDateStr,
  evaluateVehicleDocument,
  isVehicleAsset
} from '../../utils/assetDepreciation';
import { downloadFleetCSV, evaluateServiceRule } from '../../utils/fleetUtils';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import { formatVehicleLabel, PrintA4ReportModal } from './FleetShared';

interface FleetInsuranceDocsTabProps {
  canEdit: boolean;
  isAdmin: boolean;
  preselectedVehicleId?: string;
}

const DOC_TYPES: AssetDocumentReminder['docType'][] = [
  'Istimara (Registration)',
  'Comprehensive Insurance',
  'Fahes Technical Inspection',
  'Site / Industrial Gate Pass',
  'Road Permit',
  'Other'
];

export const FleetInsuranceDocsTab: React.FC<FleetInsuranceDocsTabProps> = ({
  canEdit,
  isAdmin,
  preselectedVehicleId
}) => {
  const { assets, updateAsset, company, currentUser } = useHR();
  const today = getQatarTodayISO();
  const vehicles = useMemo(() => assets.filter(isVehicleAsset), [assets]);

  const [vehicleFilter, setVehicleFilter] = useState<string>(preselectedVehicleId || 'ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'expired' | 'due30' | 'due60'>('ALL');
  const [showPrint, setShowPrint] = useState(false);

  // Add/Edit Document Modal
  const [docModalOpen, setDocModalOpen] = useState(false);
  const [editingDocId, setEditingDocId] = useState<string | null>(null);
  const [docForm, setDocForm] = useState({
    vehicleId: vehicles[0]?.id || '',
    docType: 'Comprehensive Insurance' as AssetDocumentReminder['docType'],
    documentNumber: '',
    issueDate: today,
    expiryDate: addOneYearToDateStr(today),
    reminderDaysBefore: '30',
    issuingAuthority: '',
    provider: '',
    policyNumber: '',
    premiumQAR: '',
    coverageType: 'Comprehensive',
    excessQAR: '',
    notes: ''
  });

  // Renewal Modal
  const [renewTarget, setRenewTarget] = useState<{ vehicleId: string; doc: AssetDocumentReminder } | null>(null);
  const [renewForm, setRenewForm] = useState({
    renewedDate: today,
    newExpiryDate: '',
    premiumQAR: '',
    provider: '',
    policyNumber: '',
    notes: ''
  });

  // History Drawer
  const [historyTarget, setHistoryTarget] = useState<{ vehicleLabel: string; doc: AssetDocumentReminder } | null>(null);

  const flattenedDocs = useMemo(() => {
    const rows: Array<{
      vehicle: (typeof vehicles)[number];
      doc: AssetDocumentReminder;
      evalRes: ReturnType<typeof evaluateVehicleDocument>;
    }> = [];
    vehicles.forEach(v => {
      if (vehicleFilter !== 'ALL' && v.id !== vehicleFilter) return;
      (v.documentReminders || []).forEach(doc => {
        const evalRes = evaluateVehicleDocument(doc, new Date(today));
        if (statusFilter === 'expired' && evalRes.status !== 'expired') return;
        if (statusFilter === 'due30' && !(evalRes.daysLeft !== null && evalRes.daysLeft >= 0 && evalRes.daysLeft <= 30)) return;
        if (statusFilter === 'due60' && !(evalRes.daysLeft !== null && evalRes.daysLeft >= 0 && evalRes.daysLeft <= 60)) return;
        rows.push({ vehicle: v, doc, evalRes });
      });
    });
    return rows.sort((a, b) => (a.evalRes.daysLeft ?? 99999) - (b.evalRes.daysLeft ?? 99999));
  }, [vehicles, vehicleFilter, statusFilter, today]);

  const summary = useMemo(() => {
    let expired = 0;
    let due30 = 0;
    let due60 = 0;
    let totalPremium = 0;
    vehicles.forEach(v => {
      (v.documentReminders || []).forEach(d => {
        const ev = evaluateVehicleDocument(d, new Date(today));
        if (ev.status === 'expired') expired++;
        else if (ev.daysLeft !== null && ev.daysLeft <= 30) due30++;
        else if (ev.daysLeft !== null && ev.daysLeft <= 60) due60++;
        totalPremium += Number(d.premiumQAR) || 0;
      });
    });
    return { expired, due30, due60, totalPremium: roundQAR(totalPremium) };
  }, [vehicles, today]);

  const openNewDoc = () => {
    const vId = vehicleFilter !== 'ALL' ? vehicleFilter : vehicles[0]?.id || '';
    setEditingDocId(null);
    setDocForm({
      vehicleId: vId,
      docType: 'Comprehensive Insurance',
      documentNumber: '',
      issueDate: today,
      expiryDate: addOneYearToDateStr(today),
      reminderDaysBefore: '30',
      issuingAuthority: 'QIC / MOI',
      provider: '',
      policyNumber: '',
      premiumQAR: '',
      coverageType: 'Comprehensive',
      excessQAR: '',
      notes: ''
    });
    setDocModalOpen(true);
  };

  const openEditDoc = (vehicleId: string, doc: AssetDocumentReminder) => {
    setEditingDocId(doc.id);
    setDocForm({
      vehicleId,
      docType: doc.docType,
      documentNumber: doc.docNumber || '',
      issueDate: doc.issueDate || '',
      expiryDate: doc.expiryDate,
      reminderDaysBefore: String(doc.reminderDaysBefore ?? 30),
      issuingAuthority: doc.provider || '',
      provider: doc.provider || '',
      policyNumber: doc.policyNumber || '',
      premiumQAR: doc.premiumQAR !== undefined ? String(doc.premiumQAR) : '',
      coverageType: doc.coverageType || 'Comprehensive',
      excessQAR: doc.excessQAR !== undefined ? String(doc.excessQAR) : '',
      notes: doc.notes || ''
    });
    setDocModalOpen(true);
  };

  const handleSaveDoc = (e: React.FormEvent) => {
    e.preventDefault();
    const vehicle = vehicles.find(v => v.id === docForm.vehicleId);
    if (!vehicle || !docForm.expiryDate) return;

    const existingList = [...(vehicle.documentReminders || [])];
    const oldDoc = editingDocId ? existingList.find(d => d.id === editingDocId) : undefined;
    const newDoc: AssetDocumentReminder = {
      id: editingDocId || `vdoc-${Date.now()}`,
      docType: docForm.docType,
      docNumber: docForm.documentNumber.trim() || docForm.policyNumber.trim() || undefined,
      issueDate: docForm.issueDate || undefined,
      expiryDate: docForm.expiryDate,
      reminderDaysBefore: Number(docForm.reminderDaysBefore) || 30,
      provider: docForm.provider.trim() || docForm.issuingAuthority.trim() || undefined,
      policyNumber: docForm.policyNumber.trim() || undefined,
      premiumQAR: docForm.premiumQAR !== '' ? roundQAR(Number(docForm.premiumQAR) || 0) : undefined,
      coverageType: docForm.coverageType.trim() || undefined,
      excessQAR: docForm.excessQAR !== '' ? roundQAR(Number(docForm.excessQAR) || 0) : undefined,
      notes: docForm.notes.trim() || undefined,
      lastRenewedDate: oldDoc?.lastRenewedDate,
      renewalHistory: oldDoc?.renewalHistory
    };

    const nextList = editingDocId
      ? existingList.map(d => (d.id === editingDocId ? newDoc : d))
      : [newDoc, ...existingList];

    updateAsset(vehicle.id, { documentReminders: nextList });
    setDocModalOpen(false);
  };

  const openRenewModal = (vehicleId: string, doc: AssetDocumentReminder) => {
    setRenewTarget({ vehicleId, doc });
    setRenewForm({
      renewedDate: today,
      newExpiryDate: addOneYearToDateStr(doc.expiryDate),
      premiumQAR: doc.premiumQAR !== undefined ? String(doc.premiumQAR) : '',
      provider: doc.provider || '',
      policyNumber: doc.policyNumber || '',
      notes: ''
    });
  };

  const handleConfirmRenew = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renewTarget) return;
    const vehicle = vehicles.find(v => v.id === renewTarget.vehicleId);
    if (!vehicle) return;

    const histEntry: AssetDocumentRenewalEntry = {
      id: `ren-${Date.now()}`,
      renewedOn: renewForm.renewedDate || today,
      previousExpiryDate: renewTarget.doc.expiryDate,
      newExpiryDate: renewForm.newExpiryDate,
      premiumQAR: renewForm.premiumQAR !== '' ? roundQAR(Number(renewForm.premiumQAR) || 0) : undefined,
      provider: renewForm.provider.trim() || undefined,
      policyNumber: renewForm.policyNumber.trim() || undefined,
      renewedBy: currentUser?.name || 'Fleet Officer',
      notes: renewForm.notes.trim() || undefined
    };

    const nextDocs = (vehicle.documentReminders || []).map(d => {
      if (d.id !== renewTarget.doc.id) return d;
      return {
        ...d,
        expiryDate: renewForm.newExpiryDate,
        lastRenewedDate: renewForm.renewedDate || today,
        premiumQAR: renewForm.premiumQAR !== '' ? roundQAR(Number(renewForm.premiumQAR) || 0) : d.premiumQAR,
        provider: renewForm.provider.trim() || d.provider,
        policyNumber: renewForm.policyNumber.trim() || d.policyNumber,
        renewalHistory: [histEntry, ...(d.renewalHistory || [])]
      };
    });
    updateAsset(vehicle.id, { documentReminders: nextDocs });
    setRenewTarget(null);
  };

  const handleDeleteDoc = (vehicleId: string, docId: string) => {
    const vehicle = vehicles.find(v => v.id === vehicleId);
    if (!vehicle) return;
    updateAsset(vehicle.id, {
      documentReminders: (vehicle.documentReminders || []).filter(d => d.id !== docId)
    });
  };

  const exportCsv = () => {
    downloadFleetCSV(
      `fleet_document_expiry_${today}`,
      ['Vehicle', 'Plate', 'Document Type', 'Doc / Policy #', 'Provider / Authority', 'Coverage', 'Premium QAR', 'Excess QAR', 'Expiry Date', 'Days Left', 'Status'],
      flattenedDocs.map(({ vehicle, doc, evalRes }) => [
        vehicle.makeModel || vehicle.name,
        vehicle.plateNumber || vehicle.assetCode,
        doc.docType,
        doc.policyNumber || doc.docNumber || '',
        doc.provider || '',
        doc.coverageType || '',
        doc.premiumQAR ?? '',
        doc.excessQAR ?? '',
        doc.expiryDate,
        evalRes.daysLeft ?? '',
        evalRes.status
      ])
    );
  };

  return (
    <div className="space-y-4">
      {/* KPI Banner */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setStatusFilter('expired')}
          className="text-left bg-slate-900 border border-rose-500/30 rounded-2xl p-3.5 cursor-pointer"
        >
          <div className="text-[11px] font-semibold text-slate-400 uppercase">Expired Docs</div>
          <div className="text-xl font-extrabold text-rose-300 font-mono mt-0.5">{summary.expired}</div>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('due30')}
          className="text-left bg-slate-900 border border-amber-500/30 rounded-2xl p-3.5 cursor-pointer"
        >
          <div className="text-[11px] font-semibold text-slate-400 uppercase">Expiring &le;30 Days</div>
          <div className="text-xl font-extrabold text-amber-300 font-mono mt-0.5">{summary.due30}</div>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('due60')}
          className="text-left bg-slate-900 border border-sky-500/30 rounded-2xl p-3.5 cursor-pointer"
        >
          <div className="text-[11px] font-semibold text-slate-400 uppercase">Expiring 31–60 Days</div>
          <div className="text-xl font-extrabold text-sky-300 font-mono mt-0.5">{summary.due60}</div>
        </button>
        <button
          type="button"
          onClick={() => setStatusFilter('ALL')}
          className="text-left bg-slate-900 border border-slate-800 rounded-2xl p-3.5 cursor-pointer"
        >
          <div className="text-[11px] font-semibold text-slate-400 uppercase">Tracked Premiums</div>
          <div className="text-xl font-extrabold text-teal-300 font-mono mt-0.5">{formatQAR(summary.totalPremium)}</div>
        </button>
      </div>

      {/* Toolbar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={vehicleFilter}
            onChange={e => setVehicleFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
          >
            <option value="ALL">All Vehicles</option>
            {vehicles.map(v => <option key={v.id} value={v.id}>{formatVehicleLabel(v)}</option>)}
          </select>
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as any)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
          >
            <option value="ALL">All Expiry States</option>
            <option value="expired">Expired</option>
            <option value="due30">Due in &le;30 Days</option>
            <option value="due60">Due in &le;60 Days</option>
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPrint(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print A4</span>
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={openNewDoc}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-bold text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Insurance / Doc</span>
            </button>
          )}
        </div>
      </div>

      {/* Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
              <tr>
                <th className="px-3.5 py-3">Vehicle</th>
                <th className="px-3.5 py-3">Document Type</th>
                <th className="px-3.5 py-3">Provider / Policy #</th>
                <th className="px-3.5 py-3 text-right">Premium / Excess</th>
                <th className="px-3.5 py-3">Expiry & Status</th>
                <th className="px-3.5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {flattenedDocs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    No vehicle insurance, Istimara, or Fahes records found.
                  </td>
                </tr>
              ) : (
                flattenedDocs.map(({ vehicle, doc, evalRes }) => {
                  const statusChip =
                    evalRes.status === 'expired'
                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                      : evalRes.status === 'due-soon'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
                  return (
                    <tr key={`${vehicle.id}-${doc.id}`} className="hover:bg-slate-800/40">
                      <td className="px-3.5 py-3">
                        <div className="font-semibold text-white">{vehicle.plateNumber || vehicle.assetCode}</div>
                        <div className="text-[11px] text-slate-400">{vehicle.makeModel || vehicle.name}</div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-semibold text-slate-200">{doc.docType}</div>
                        {doc.coverageType && <div className="text-[11px] text-sky-300">{doc.coverageType}</div>}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="text-slate-200">{doc.provider || '—'}</div>
                        <div className="text-[11px] font-mono text-slate-400">
                          {doc.policyNumber || doc.docNumber || '—'}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums">
                        <div className="text-white font-semibold">
                          {doc.premiumQAR ? formatQAR(doc.premiumQAR) : '—'}
                        </div>
                        {doc.excessQAR !== undefined && doc.excessQAR > 0 && (
                          <div className="text-[10px] text-slate-400">Excess: {formatQAR(doc.excessQAR)}</div>
                        )}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-mono text-white">{doc.expiryDate}</div>
                        <span className={`inline-flex mt-1 px-2 py-0.5 rounded border text-[10px] font-bold ${statusChip}`}>
                          {evalRes.daysLeft === null
                            ? 'Check Date'
                            : evalRes.daysLeft < 0
                              ? `Expired ${Math.abs(evalRes.daysLeft)}d ago`
                              : `${evalRes.daysLeft}d remaining`}
                        </span>
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {(doc.renewalHistory?.length || 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => setHistoryTarget({ vehicleLabel: formatVehicleLabel(vehicle), doc })}
                              title="Renewal History"
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
                            >
                              <History className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openRenewModal(vehicle.id, doc)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-600/20 hover:bg-teal-600/30 border border-teal-500/30 text-teal-300 text-[11px] font-semibold cursor-pointer"
                              >
                                <RefreshCw className="w-3 h-3" />
                                <span>Renew</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditDoc(vehicle.id, doc)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => handleDeleteDoc(vehicle.id, doc.id)}
                              title="Remove document reminder"
                              className="p-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit Document Modal */}
      {docModalOpen && (
        <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveDoc}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white">
                {editingDocId ? 'Edit Vehicle Document / Policy' : 'Add Vehicle Insurance / Istimara / Fahes'}
              </h3>
              <button type="button" onClick={() => setDocModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Vehicle *</label>
                <select
                  required
                  disabled={Boolean(editingDocId)}
                  value={docForm.vehicleId}
                  onChange={e => setDocForm(p => ({ ...p, vehicleId: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  {vehicles.map(v => <option key={v.id} value={v.id}>{formatVehicleLabel(v)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Document Type *</label>
                <select
                  value={docForm.docType}
                  onChange={e => setDocForm(p => ({ ...p, docType: e.target.value as AssetDocumentReminder['docType'] }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  {DOC_TYPES.map(dt => <option key={dt} value={dt}>{dt}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Insurance Provider / Authority</label>
                <input
                  type="text"
                  value={docForm.provider}
                  onChange={e => setDocForm(p => ({ ...p, provider: e.target.value }))}
                  placeholder="e.g. QIC, Doha Insurance, MOI"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Policy / Document Number</label>
                <input
                  type="text"
                  value={docForm.policyNumber}
                  onChange={e => setDocForm(p => ({ ...p, policyNumber: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Coverage Type</label>
                <input
                  type="text"
                  value={docForm.coverageType}
                  onChange={e => setDocForm(p => ({ ...p, coverageType: e.target.value }))}
                  placeholder="Comprehensive / Third-Party"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Annual Premium (QAR)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={docForm.premiumQAR}
                  onChange={e => setDocForm(p => ({ ...p, premiumQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Excess / Deductible (QAR)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={docForm.excessQAR}
                  onChange={e => setDocForm(p => ({ ...p, excessQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Expiry Date *</label>
                <input
                  required
                  type="date"
                  value={docForm.expiryDate}
                  onChange={e => setDocForm(p => ({ ...p, expiryDate: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Alert Days Before</label>
                <input
                  type="number"
                  min={1}
                  value={docForm.reminderDaysBefore}
                  onChange={e => setDocForm(p => ({ ...p, reminderDaysBefore: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setDocModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-bold text-white cursor-pointer"
              >
                Save Document
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Renew Document Modal */}
      {renewTarget && (
        <div className="fixed inset-0 z-[105] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmRenew}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white">Renew {renewTarget.doc.docType}</h3>
              <button type="button" onClick={() => setRenewTarget(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Renewal Date *</label>
                <input
                  required
                  type="date"
                  value={renewForm.renewedDate}
                  onChange={e => setRenewForm(p => ({ ...p, renewedDate: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">New Expiry Date *</label>
                <input
                  required
                  type="date"
                  value={renewForm.newExpiryDate}
                  onChange={e => setRenewForm(p => ({ ...p, newExpiryDate: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Renewal Fee / Premium (QAR)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={renewForm.premiumQAR}
                  onChange={e => setRenewForm(p => ({ ...p, premiumQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Provider / Policy #</label>
                <input
                  type="text"
                  value={renewForm.policyNumber}
                  onChange={e => setRenewForm(p => ({ ...p, policyNumber: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setRenewTarget(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-bold text-white cursor-pointer"
              >
                Record Renewal
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Renewal History Modal */}
      {historyTarget && (
        <div className="fixed inset-0 z-[105] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg max-h-[85vh] overflow-y-auto p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">Renewal History — {historyTarget.doc.docType}</h3>
                <p className="text-xs text-slate-400">{historyTarget.vehicleLabel}</p>
              </div>
              <button type="button" onClick={() => setHistoryTarget(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {(historyTarget.doc.renewalHistory || []).map(h => (
                <div key={h.id} className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                  <div className="flex justify-between font-semibold text-white">
                    <span>Renewed: {h.renewedOn}</span>
                    {h.premiumQAR ? <span className="font-mono text-teal-300">{formatQAR(h.premiumQAR)}</span> : null}
                  </div>
                  <div className="text-slate-400 mt-0.5">
                    {h.previousExpiryDate || '—'} → <span className="text-emerald-300">{h.newExpiryDate}</span>
                  </div>
                  {(h.provider || h.policyNumber) && (
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {h.provider} {h.policyNumber ? `• Policy: ${h.policyNumber}` : ''}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <PrintA4ReportModal
        open={showPrint}
        onClose={() => setShowPrint(false)}
        title="Fleet Document, Insurance & Fahes Expiry Report"
        company={company}
        columns={[
          { header: 'Vehicle' },
          { header: 'Document Type' },
          { header: 'Provider' },
          { header: 'Policy / Doc #' },
          { header: 'Premium (QAR)', align: 'right' },
          { header: 'Expiry Date' },
          { header: 'Status' }
        ]}
        rows={flattenedDocs.map(({ vehicle, doc, evalRes }) => [
          formatVehicleLabel(vehicle),
          doc.docType,
          doc.provider || '—',
          doc.policyNumber || doc.docNumber || '—',
          doc.premiumQAR ? formatQAR(doc.premiumQAR) : '—',
          doc.expiryDate,
          evalRes.daysLeft !== null
            ? evalRes.daysLeft < 0
              ? `Expired (${Math.abs(evalRes.daysLeft)}d)`
              : `${evalRes.daysLeft}d left`
            : 'Check'
        ])}
      />
    </div>
  );
};
