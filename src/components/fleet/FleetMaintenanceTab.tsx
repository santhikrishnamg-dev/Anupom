import React, { useState, useMemo } from 'react';
import {
  Wrench,
  Plus,
  Search,
  Edit3,
  Printer,
  Download,
  Clock,
  ShieldCheck,
  X,
  Paperclip
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import { FleetAttachment, FleetMaintenanceRecord } from '../../types';
import { isVehicleAsset } from '../../utils/assetDepreciation';
import { downloadFleetCSV } from '../../utils/fleetUtils';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import {
  ConfirmDeleteButton,
  FleetAttachmentPicker,
  formatVehicleLabel,
  PrintA4ReportModal
} from './FleetShared';

interface FleetMaintenanceTabProps {
  canEdit: boolean;
  isAdmin: boolean;
  preselectedVehicleId?: string;
}

const MAINTENANCE_TYPES: FleetMaintenanceRecord['maintenanceType'][] = [
  'Preventive',
  'Repair',
  'Breakdown',
  'Bodywork',
  'Electrical',
  'AC / Cooling',
  'Tyres & Alignment',
  'Inspection',
  'Other'
];

export const FleetMaintenanceTab: React.FC<FleetMaintenanceTabProps> = ({
  canEdit,
  isAdmin,
  preselectedVehicleId
}) => {
  const {
    assets,
    vendors,
    company,
    fleetMaintenanceRecords,
    addFleetMaintenanceRecord,
    updateFleetMaintenanceRecord,
    deleteFleetMaintenanceRecord
  } = useHR();

  const today = getQatarTodayISO();
  const vehicles = useMemo(() => assets.filter(isVehicleAsset), [assets]);
  const vehicleMap = useMemo(() => new Map(vehicles.map(v => [v.id, v])), [vehicles]);

  const [vehicleFilter, setVehicleFilter] = useState<string>(preselectedVehicleId || 'ALL');
  const [typeFilter, setTypeFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [timelineVehicleId, setTimelineVehicleId] = useState<string | null>(null);
  const [showPrint, setShowPrint] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    vehicleId: vehicles[0]?.id || '',
    date: today,
    maintenanceType: 'Repair' as FleetMaintenanceRecord['maintenanceType'],
    description: '',
    odometerKm: '',
    vendor: vendors[0]?.name || '',
    costQAR: '0',
    warrantyCovered: false,
    warrantyNotes: '',
    invoiceNumber: '',
    notes: '',
    attachments: [] as FleetAttachment[]
  });

  const filteredRecords = useMemo(() => {
    return fleetMaintenanceRecords
      .filter(m => vehicleFilter === 'ALL' || m.vehicleId === vehicleFilter)
      .filter(m => typeFilter === 'ALL' || m.maintenanceType === typeFilter)
      .filter(m => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        const v = vehicleMap.get(m.vehicleId);
        return (
          m.description.toLowerCase().includes(q) ||
          m.vendor.toLowerCase().includes(q) ||
          (m.invoiceNumber || '').toLowerCase().includes(q) ||
          formatVehicleLabel(v).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.date || b.createdAt).localeCompare(a.date || a.createdAt));
  }, [fleetMaintenanceRecords, vehicleFilter, typeFilter, search, vehicleMap]);

  const totalSpentQAR = useMemo(
    () => roundQAR(filteredRecords.reduce((sum, r) => sum + (Number(r.costQAR) || 0), 0)),
    [filteredRecords]
  );

  const timelineRecords = useMemo(() => {
    if (!timelineVehicleId) return [];
    return fleetMaintenanceRecords
      .filter(m => m.vehicleId === timelineVehicleId)
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [fleetMaintenanceRecords, timelineVehicleId]);

  const openCreate = () => {
    const vId = vehicleFilter !== 'ALL' ? vehicleFilter : vehicles[0]?.id || '';
    const v = vehicleMap.get(vId);
    setEditingId(null);
    setForm({
      vehicleId: vId,
      date: today,
      maintenanceType: 'Repair',
      description: '',
      odometerKm: String(v?.currentOdometerKm || 0),
      vendor: vendors.find(ven => ven.category === 'Equipment & Vehicles')?.name || vendors[0]?.name || '',
      costQAR: '0',
      warrantyCovered: false,
      warrantyNotes: '',
      invoiceNumber: '',
      notes: '',
      attachments: []
    });
    setModalOpen(true);
  };

  const openEdit = (m: FleetMaintenanceRecord) => {
    setEditingId(m.id);
    setForm({
      vehicleId: m.vehicleId,
      date: m.date,
      maintenanceType: m.maintenanceType,
      description: m.description,
      odometerKm: String(m.odometerKm || 0),
      vendor: m.vendor,
      costQAR: String(m.costQAR || 0),
      warrantyCovered: Boolean(m.warrantyCovered),
      warrantyNotes: m.warrantyNotes || '',
      invoiceNumber: m.invoiceNumber || '',
      notes: m.notes || '',
      attachments: m.attachments || []
    });
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.vehicleId || !form.description.trim()) return;
    const payload = {
      vehicleId: form.vehicleId,
      date: form.date || today,
      maintenanceType: form.maintenanceType,
      description: form.description.trim(),
      odometerKm: Number(form.odometerKm) || 0,
      vendor: form.vendor.trim() || 'External Workshop',
      costQAR: roundQAR(Number(form.costQAR) || 0),
      warrantyCovered: form.warrantyCovered,
      warrantyNotes: form.warrantyNotes.trim() || undefined,
      invoiceNumber: form.invoiceNumber.trim() || undefined,
      notes: form.notes.trim() || undefined,
      attachments: form.attachments
    };
    if (editingId) {
      updateFleetMaintenanceRecord(editingId, payload);
    } else {
      addFleetMaintenanceRecord(payload);
    }
    setModalOpen(false);
  };

  const exportCsv = () => {
    downloadFleetCSV(
      `fleet_maintenance_history_${today}`,
      ['Date', 'Vehicle', 'Type', 'Description', 'Odometer km', 'Vendor', 'Cost QAR', 'Warranty Covered', 'Invoice #'],
      filteredRecords.map(m => [
        m.date,
        formatVehicleLabel(vehicleMap.get(m.vehicleId)),
        m.maintenanceType,
        m.description,
        m.odometerKm,
        m.vendor,
        m.costQAR,
        m.warrantyCovered ? 'Yes' : 'No',
        m.invoiceNumber || ''
      ])
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Wrench className="w-4 h-4 text-teal-400" />
            <span>Maintenance & Repair Records ({filteredRecords.length})</span>
          </h3>
          <p className="text-xs text-slate-400">
            Total logged cost: <span className="font-mono font-bold text-teal-300">{formatQAR(totalSpentQAR)}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {vehicleFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => setTimelineVehicleId(vehicleFilter)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/30 text-xs font-semibold text-sky-300 cursor-pointer"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Vehicle Timeline</span>
            </button>
          )}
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
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-bold text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Maintenance</span>
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search description, vendor, plate, invoice..."
            className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-teal-400"
          />
        </div>
        <select
          value={vehicleFilter}
          onChange={e => setVehicleFilter(e.target.value)}
          className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
        >
          <option value="ALL">All Vehicles</option>
          {vehicles.map(v => <option key={v.id} value={v.id}>{formatVehicleLabel(v)}</option>)}
        </select>
        <select
          value={typeFilter}
          onChange={e => setTypeFilter(e.target.value)}
          className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
        >
          <option value="ALL">All Maintenance Types</option>
          {MAINTENANCE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </div>

      {/* Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
              <tr>
                <th className="px-3.5 py-3">Date</th>
                <th className="px-3.5 py-3">Vehicle</th>
                <th className="px-3.5 py-3">Type & Work Description</th>
                <th className="px-3.5 py-3">Vendor / Invoice</th>
                <th className="px-3.5 py-3 text-right">Odometer</th>
                <th className="px-3.5 py-3 text-right">Cost (QAR)</th>
                <th className="px-3.5 py-3">Warranty</th>
                <th className="px-3.5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No maintenance records found.
                  </td>
                </tr>
              ) : (
                filteredRecords.map(m => {
                  const v = vehicleMap.get(m.vehicleId);
                  return (
                    <tr key={m.id} className="hover:bg-slate-800/40">
                      <td className="px-3.5 py-3 font-mono text-slate-300">{m.date}</td>
                      <td className="px-3.5 py-3">
                        <button
                          type="button"
                          onClick={() => setTimelineVehicleId(m.vehicleId)}
                          className="text-left hover:text-teal-300 cursor-pointer"
                          title="Open vehicle maintenance timeline"
                        >
                          <div className="font-semibold text-white">{v?.plateNumber || v?.assetCode}</div>
                          <div className="text-[11px] text-slate-400">{v?.makeModel || v?.name}</div>
                        </button>
                      </td>
                      <td className="px-3.5 py-3 max-w-[260px]">
                        <span className="inline-block px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-semibold text-teal-300 mb-1">
                          {m.maintenanceType}
                        </span>
                        <div className="text-slate-200">{m.description}</div>
                        {m.attachments && m.attachments.length > 0 && (
                          <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                            <Paperclip className="w-3 h-3" />
                            <span>{m.attachments.length} attachment(s)</span>
                          </div>
                        )}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="text-slate-200">{m.vendor}</div>
                        {m.invoiceNumber && <div className="text-[11px] text-slate-500 font-mono">{m.invoiceNumber}</div>}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums text-slate-300">
                        {m.odometerKm.toLocaleString()} km
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums font-bold text-white">
                        {formatQAR(m.costQAR)}
                      </td>
                      <td className="px-3.5 py-3">
                        {m.warrantyCovered ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold">
                            <ShieldCheck className="w-3 h-3" />
                            <span>Yes</span>
                          </span>
                        ) : (
                          <span className="text-slate-500">No</span>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(m)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdmin && (
                            <ConfirmDeleteButton onConfirm={() => deleteFleetMaintenanceRecord(m.id)} />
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

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white">
                {editingId ? 'Edit Maintenance Record' : 'Log Maintenance / Repair'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Vehicle *</label>
                <select
                  required
                  value={form.vehicleId}
                  onChange={e => {
                    const v = vehicleMap.get(e.target.value);
                    setForm(p => ({ ...p, vehicleId: e.target.value, odometerKm: String(v?.currentOdometerKm || 0) }));
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  {vehicles.map(v => <option key={v.id} value={v.id}>{formatVehicleLabel(v)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Date *</label>
                <input
                  required
                  type="date"
                  value={form.date}
                  onChange={e => setForm(p => ({ ...p, date: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Maintenance Type</label>
                <select
                  value={form.maintenanceType}
                  onChange={e => setForm(p => ({ ...p, maintenanceType: e.target.value as FleetMaintenanceRecord['maintenanceType'] }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  {MAINTENANCE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Odometer (km) *</label>
                <input
                  required
                  type="number"
                  min={0}
                  value={form.odometerKm}
                  onChange={e => setForm(p => ({ ...p, odometerKm: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Workshop / Vendor *</label>
                <input
                  required
                  list="mnt-vendors"
                  value={form.vendor}
                  onChange={e => setForm(p => ({ ...p, vendor: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
                <datalist id="mnt-vendors">
                  {vendors.map(v => <option key={v.id} value={v.name} />)}
                </datalist>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Cost (QAR) *</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min={0}
                  value={form.costQAR}
                  onChange={e => setForm(p => ({ ...p, costQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Invoice Number</label>
                <input
                  type="text"
                  value={form.invoiceNumber}
                  onChange={e => setForm(p => ({ ...p, invoiceNumber: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div className="flex items-center gap-2 pt-5">
                <input
                  id="mnt-warranty"
                  type="checkbox"
                  checked={form.warrantyCovered}
                  onChange={e => setForm(p => ({ ...p, warrantyCovered: e.target.checked }))}
                  className="rounded border-slate-700 bg-slate-950 text-teal-500"
                />
                <label htmlFor="mnt-warranty" className="text-slate-200 font-semibold cursor-pointer">
                  Covered Under Warranty
                </label>
              </div>
              {form.warrantyCovered && (
                <div className="sm:col-span-2">
                  <label className="block text-slate-400 mb-1 font-semibold">Warranty Notes</label>
                  <input
                    type="text"
                    value={form.warrantyNotes}
                    onChange={e => setForm(p => ({ ...p, warrantyNotes: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                  />
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1 font-semibold">Work Description *</label>
                <textarea
                  required
                  rows={2}
                  value={form.description}
                  onChange={e => setForm(p => ({ ...p, description: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div className="sm:col-span-2">
                <FleetAttachmentPicker
                  attachments={form.attachments}
                  onChange={atts => setForm(p => ({ ...p, attachments: atts }))}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-bold text-white cursor-pointer"
              >
                {editingId ? 'Save Changes' : 'Save Record'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Per-Vehicle Timeline Drawer/Modal */}
      {timelineVehicleId && (
        <div className="fixed inset-0 z-[105] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">
                  Maintenance Timeline — {formatVehicleLabel(vehicleMap.get(timelineVehicleId))}
                </h3>
                <p className="text-xs text-slate-400">{timelineRecords.length} historical maintenance events</p>
              </div>
              <button type="button" onClick={() => setTimelineVehicleId(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3">
              {timelineRecords.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">No maintenance history for this vehicle yet.</div>
              ) : (
                timelineRecords.map(item => (
                  <div key={item.id} className="relative pl-6 border-l-2 border-teal-500/40 pb-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-teal-400 absolute -left-[6px] top-1.5" />
                    <div className="bg-slate-950 border border-slate-800 rounded-xl p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <span className="text-xs font-bold text-white">{item.date} — {item.maintenanceType}</span>
                        <span className="font-mono text-xs font-bold text-teal-300">{formatQAR(item.costQAR)}</span>
                      </div>
                      <div className="text-xs text-slate-300">{item.description}</div>
                      <div className="text-[11px] text-slate-500 mt-1">
                        Vendor: {item.vendor} • Odo: {item.odometerKm.toLocaleString()} km
                        {item.invoiceNumber ? ` • Inv: ${item.invoiceNumber}` : ''}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <PrintA4ReportModal
        open={showPrint}
        onClose={() => setShowPrint(false)}
        title="Fleet Maintenance & Repair History Report"
        subtitle={`Filtered Records: ${filteredRecords.length} • Total Cost: ${formatQAR(totalSpentQAR)}`}
        company={company}
        columns={[
          { header: 'Date' },
          { header: 'Vehicle' },
          { header: 'Type' },
          { header: 'Description' },
          { header: 'Vendor' },
          { header: 'Odometer', align: 'right' },
          { header: 'Cost (QAR)', align: 'right' },
          { header: 'Warranty', align: 'center' }
        ]}
        rows={filteredRecords.map(m => [
          m.date,
          formatVehicleLabel(vehicleMap.get(m.vehicleId)),
          m.maintenanceType,
          m.description,
          m.vendor,
          `${m.odometerKm.toLocaleString()} km`,
          formatQAR(m.costQAR),
          m.warrantyCovered ? 'Yes' : 'No'
        ])}
        summaryNote={`Total maintenance expenditure shown above: ${formatQAR(totalSpentQAR)}.`}
      />
    </div>
  );
};
