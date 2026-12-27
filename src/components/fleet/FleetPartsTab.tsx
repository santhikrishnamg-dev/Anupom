import React, { useState, useMemo } from 'react';
import {
  Cog,
  Plus,
  Search,
  Battery,
  CircleDot,
  AlertTriangle,
  Package,
  Printer,
  Download,
  Edit3,
  X
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import {
  FleetAttachment,
  FleetPartCategory,
  FleetPartReplacement,
  FleetPositionSlot
} from '../../types';
import { isVehicleAsset } from '../../utils/assetDepreciation';
import { downloadFleetCSV, evaluatePartTracker } from '../../utils/fleetUtils';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import {
  ConfirmDeleteButton,
  FleetAttachmentPicker,
  formatVehicleLabel,
  PrintA4ReportModal
} from './FleetShared';

interface FleetPartsTabProps {
  canEdit: boolean;
  isAdmin: boolean;
  preselectedVehicleId?: string;
}

const PART_CATEGORIES: FleetPartCategory[] = [
  'Engine',
  'Brakes',
  'Tyres',
  'Battery',
  'Suspension',
  'Electrical',
  'AC',
  'Body',
  'Filters',
  'Fluids',
  'Other'
];

const POSITIONS: FleetPositionSlot[] = ['FL', 'FR', 'RL', 'RR', 'Spare', 'Engine Bay', 'N/A'];

export const FleetPartsTab: React.FC<FleetPartsTabProps> = ({
  canEdit,
  isAdmin,
  preselectedVehicleId
}) => {
  const {
    assets,
    inventoryItems,
    company,
    fleetServiceRecords,
    fleetPartReplacements,
    addFleetPartReplacement,
    updateFleetPartReplacement,
    deleteFleetPartReplacement
  } = useHR();

  const today = getQatarTodayISO();
  const vehicles = useMemo(() => assets.filter(isVehicleAsset), [assets]);
  const vehicleMap = useMemo(() => new Map(vehicles.map(v => [v.id, v])), [vehicles]);

  // Inventory items suited for fleet supplies (prefer Fleet & Vehicle Supplies, fallback all items)
  const fleetInventoryOptions = useMemo(() => {
    const fleetItems = inventoryItems.filter(i => i.category === 'Fleet & Vehicle Supplies');
    return fleetItems.length > 0 ? fleetItems : inventoryItems;
  }, [inventoryItems]);

  const [subView, setSubView] = useState<'all' | 'tyre-battery'>('all');
  const [vehicleFilter, setVehicleFilter] = useState<string>(preselectedVehicleId || 'ALL');
  const [catFilter, setCatFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [showPrint, setShowPrint] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    vehicleId: vehicles[0]?.id || '',
    partName: '',
    category: 'Tyres' as FleetPartCategory,
    partNumber: '',
    brand: '',
    supplier: '',
    quantity: '1',
    unitCostQAR: '0',
    replacementDate: today,
    odometerKm: '',
    warrantyMonths: '12',
    warrantyKm: '',
    reason: 'wear' as FleetPartReplacement['reason'],
    linkedServiceId: '',
    oldPartDisposalNote: '',
    position: 'N/A' as FleetPositionSlot,
    expectedLifeKm: '',
    expectedLifeMonths: '',
    inventoryItemId: '',
    deductedFromStock: false,
    notes: '',
    attachments: [] as FleetAttachment[]
  });

  const filteredParts = useMemo(() => {
    return fleetPartReplacements
      .filter(p => vehicleFilter === 'ALL' || p.vehicleId === vehicleFilter)
      .filter(p => (subView === 'tyre-battery' ? p.category === 'Tyres' || p.category === 'Battery' : catFilter === 'ALL' || p.category === catFilter))
      .filter(p => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        const v = vehicleMap.get(p.vehicleId);
        return (
          p.partName.toLowerCase().includes(q) ||
          (p.partNumber || '').toLowerCase().includes(q) ||
          (p.brand || '').toLowerCase().includes(q) ||
          (p.supplier || '').toLowerCase().includes(q) ||
          formatVehicleLabel(v).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.replacementDate || '').localeCompare(a.replacementDate || ''));
  }, [fleetPartReplacements, vehicleFilter, subView, catFilter, search, vehicleMap]);

  const trackerAlerts = useMemo(() => {
    let warrantyExpiring = 0;
    let lifeDue = 0;
    fleetPartReplacements.forEach(p => {
      const st = evaluatePartTracker(p, vehicleMap.get(p.vehicleId), today);
      if (st.warrantyStatus === 'Expiring Soon') warrantyExpiring++;
      if ((p.category === 'Tyres' || p.category === 'Battery') && (st.lifeStatus === 'Due Soon' || st.lifeStatus === 'Overdue')) {
        lifeDue++;
      }
    });
    return { warrantyExpiring, lifeDue };
  }, [fleetPartReplacements, vehicleMap, today]);

  const openCreate = (presetCat?: FleetPartCategory) => {
    const vId = vehicleFilter !== 'ALL' ? vehicleFilter : vehicles[0]?.id || '';
    const v = vehicleMap.get(vId);
    setEditingId(null);
    setForm({
      vehicleId: vId,
      partName: '',
      category: presetCat || 'Filters',
      partNumber: '',
      brand: '',
      supplier: '',
      quantity: '1',
      unitCostQAR: '0',
      replacementDate: today,
      odometerKm: String(v?.currentOdometerKm || 0),
      warrantyMonths: presetCat === 'Battery' ? '12' : '',
      warrantyKm: '',
      reason: 'wear',
      linkedServiceId: '',
      oldPartDisposalNote: '',
      position: presetCat === 'Tyres' ? 'FL' : presetCat === 'Battery' ? 'Engine Bay' : 'N/A',
      expectedLifeKm: presetCat === 'Tyres' ? '50000' : '',
      expectedLifeMonths: presetCat === 'Battery' ? '18' : '',
      inventoryItemId: '',
      deductedFromStock: false,
      notes: '',
      attachments: []
    });
    setModalOpen(true);
  };

  const openEdit = (p: FleetPartReplacement) => {
    setEditingId(p.id);
    setForm({
      vehicleId: p.vehicleId,
      partName: p.partName,
      category: p.category,
      partNumber: p.partNumber || '',
      brand: p.brand || '',
      supplier: p.supplier || '',
      quantity: String(p.quantity),
      unitCostQAR: String(p.unitCostQAR),
      replacementDate: p.replacementDate,
      odometerKm: String(p.odometerKm),
      warrantyMonths: p.warrantyMonths !== undefined ? String(p.warrantyMonths) : '',
      warrantyKm: p.warrantyKm !== undefined ? String(p.warrantyKm) : '',
      reason: p.reason,
      linkedServiceId: p.linkedServiceId || '',
      oldPartDisposalNote: p.oldPartDisposalNote || '',
      position: p.position || 'N/A',
      expectedLifeKm: p.expectedLifeKm !== undefined ? String(p.expectedLifeKm) : '',
      expectedLifeMonths: p.expectedLifeMonths !== undefined ? String(p.expectedLifeMonths) : '',
      inventoryItemId: p.inventoryItemId || '',
      deductedFromStock: Boolean(p.deductedFromStock),
      notes: p.notes || '',
      attachments: p.attachments || []
    });
    setModalOpen(true);
  };

  const handleSelectInventoryItem = (invId: string) => {
    const inv = inventoryItems.find(i => i.id === invId);
    if (!inv) {
      setForm(p => ({ ...p, inventoryItemId: '', deductedFromStock: false }));
      return;
    }
    setForm(p => ({
      ...p,
      inventoryItemId: inv.id,
      partName: p.partName || inv.name,
      partNumber: p.partNumber || inv.itemCode,
      supplier: p.supplier || inv.supplier || 'Company Central Store',
      unitCostQAR: String(inv.unitPriceQAR || p.unitCostQAR),
      deductedFromStock: true
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.vehicleId || !form.partName.trim()) return;
    const qty = Math.max(1, Number(form.quantity) || 1);
    const unitCost = Number(form.unitCostQAR) || 0;
    const payload = {
      vehicleId: form.vehicleId,
      partName: form.partName.trim(),
      category: form.category,
      partNumber: form.partNumber.trim() || undefined,
      brand: form.brand.trim() || undefined,
      supplier: form.supplier.trim() || undefined,
      quantity: qty,
      unitCostQAR: unitCost,
      totalCostQAR: roundQAR(qty * unitCost),
      replacementDate: form.replacementDate || today,
      odometerKm: Number(form.odometerKm) || 0,
      warrantyMonths: form.warrantyMonths !== '' ? Number(form.warrantyMonths) : undefined,
      warrantyKm: form.warrantyKm !== '' ? Number(form.warrantyKm) : undefined,
      reason: form.reason,
      linkedServiceId: form.linkedServiceId || undefined,
      oldPartDisposalNote: form.oldPartDisposalNote.trim() || undefined,
      position: form.position,
      expectedLifeKm: form.expectedLifeKm !== '' ? Number(form.expectedLifeKm) : undefined,
      expectedLifeMonths: form.expectedLifeMonths !== '' ? Number(form.expectedLifeMonths) : undefined,
      inventoryItemId: form.inventoryItemId || undefined,
      deductedFromStock: Boolean(form.inventoryItemId && form.deductedFromStock),
      notes: form.notes.trim() || undefined,
      attachments: form.attachments
    };

    if (editingId) {
      updateFleetPartReplacement(editingId, payload);
    } else {
      addFleetPartReplacement(payload);
    }
    setModalOpen(false);
  };

  const exportCsv = () => {
    downloadFleetCSV(
      `fleet_parts_replaced_${today}`,
      ['Date', 'Vehicle', 'Category', 'Part Name', 'Part #', 'Brand', 'Position', 'Qty', 'Unit QAR', 'Total QAR', 'Odometer km', 'Warranty Expiry', 'Reason', 'Stock Deducted'],
      filteredParts.map(p => [
        p.replacementDate,
        formatVehicleLabel(vehicleMap.get(p.vehicleId)),
        p.category,
        p.partName,
        p.partNumber || '',
        p.brand || '',
        p.position || 'N/A',
        p.quantity,
        p.unitCostQAR,
        p.totalCostQAR,
        p.odometerKm,
        p.warrantyExpiryDate || '',
        p.reason,
        p.deductedFromStock ? 'Yes' : 'No'
      ])
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubView('all')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              subView === 'all' ? 'bg-teal-600 text-white' : 'bg-slate-950 text-slate-300 border border-slate-800'
            }`}
          >
            <Cog className="w-3.5 h-3.5" />
            <span>All Parts Replaced ({fleetPartReplacements.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('tyre-battery')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              subView === 'tyre-battery' ? 'bg-teal-600 text-white' : 'bg-slate-950 text-slate-300 border border-slate-800'
            }`}
          >
            <CircleDot className="w-3.5 h-3.5" />
            <span>Tyre & Battery Position Tracker</span>
          </button>
          {(trackerAlerts.warrantyExpiring > 0 || trackerAlerts.lifeDue > 0) && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-amber-500/15 border border-amber-500/30 text-[11px] font-semibold text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>
                {trackerAlerts.warrantyExpiring} warranty expiring • {trackerAlerts.lifeDue} tyre/battery life due
              </span>
            </span>
          )}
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
              onClick={() => openCreate(subView === 'tyre-battery' ? 'Tyres' : 'Filters')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-bold text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Record Part Replacement</span>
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
            placeholder="Search part name, brand, part#, supplier..."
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
        {subView === 'all' && (
          <select
            value={catFilter}
            onChange={e => setCatFilter(e.target.value)}
            className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
          >
            <option value="ALL">All Categories</option>
            {PART_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
      </div>

      {/* Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
              <tr>
                <th className="px-3.5 py-3">Date & Vehicle</th>
                <th className="px-3.5 py-3">Part / Category</th>
                <th className="px-3.5 py-3">Pos / Reason</th>
                <th className="px-3.5 py-3">Supplier & Stock</th>
                <th className="px-3.5 py-3 text-right">Qty & Cost (QAR)</th>
                <th className="px-3.5 py-3">Warranty & Life</th>
                <th className="px-3.5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filteredParts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    No parts replacement records matched.
                  </td>
                </tr>
              ) : (
                filteredParts.map(p => {
                  const v = vehicleMap.get(p.vehicleId);
                  const tracker = evaluatePartTracker(p, v, today);
                  return (
                    <tr key={p.id} className="hover:bg-slate-800/40">
                      <td className="px-3.5 py-3">
                        <div className="font-mono text-slate-300">{p.replacementDate}</div>
                        <div className="font-semibold text-white">{v?.plateNumber || v?.assetCode}</div>
                        <div className="text-[11px] text-slate-400">@ {p.odometerKm.toLocaleString()} km</div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="font-semibold text-white">{p.partName}</div>
                        <div className="text-[11px] text-slate-400">
                          {p.category} {p.brand ? `• ${p.brand}` : ''} {p.partNumber ? `• #${p.partNumber}` : ''}
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        {p.position && p.position !== 'N/A' && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 text-[10px] font-bold mr-1">
                            {p.category === 'Battery' ? <Battery className="w-3 h-3" /> : <CircleDot className="w-3 h-3" />}
                            <span>{p.position}</span>
                          </span>
                        )}
                        <span className="capitalize text-slate-300">{p.reason}</span>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="text-slate-200">{p.supplier || '—'}</div>
                        {p.deductedFromStock && (
                          <span className="inline-flex items-center gap-1 text-[10px] text-emerald-300">
                            <Package className="w-3 h-3" />
                            <span>Deducted from Store ({p.inventoryItemCode})</span>
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums">
                        <div className="font-bold text-white">{formatQAR(p.totalCostQAR)}</div>
                        <div className="text-[11px] text-slate-400">
                          {p.quantity} × {formatQAR(p.unitCostQAR)}
                        </div>
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="space-y-1">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${
                              tracker.warrantyStatus === 'Active'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : tracker.warrantyStatus === 'Expiring Soon'
                                  ? 'bg-amber-500/20 text-amber-300'
                                  : tracker.warrantyStatus === 'Expired'
                                    ? 'bg-slate-800 text-slate-400'
                                    : 'bg-slate-800/60 text-slate-500'
                            }`}
                          >
                            Warranty: {tracker.warrantyStatus}
                            {p.warrantyExpiryDate ? ` (${p.warrantyExpiryDate})` : ''}
                          </span>
                          {tracker.lifePctUsed !== null && (
                            <div className="flex items-center gap-1.5">
                              <div className="w-20 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                                <div
                                  className={`h-full ${
                                    tracker.lifeStatus === 'Overdue'
                                      ? 'bg-rose-500'
                                      : tracker.lifeStatus === 'Due Soon'
                                        ? 'bg-amber-400'
                                        : 'bg-teal-400'
                                  }`}
                                  style={{ width: `${Math.min(100, tracker.lifePctUsed)}%` }}
                                />
                              </div>
                              <span className="text-[10px] font-mono text-slate-300">{tracker.lifePctUsed}%</span>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(p)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdmin && (
                            <ConfirmDeleteButton onConfirm={() => deleteFleetPartReplacement(p.id)} />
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
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white">
                {editingId ? 'Edit Part Replacement' : 'Record Part / Tyre / Battery Replacement'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {!editingId && fleetInventoryOptions.length > 0 && (
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2 text-xs">
                <label className="block font-semibold text-teal-300">
                  Optional: Pick Part from Inventory ("Fleet & Vehicle Supplies")
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-center">
                  <select
                    value={form.inventoryItemId}
                    onChange={e => handleSelectInventoryItem(e.target.value)}
                    className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                  >
                    <option value="">— External Purchase (No Store Deduction) —</option>
                    {fleetInventoryOptions.map(inv => (
                      <option key={inv.id} value={inv.id}>
                        {inv.itemCode} — {inv.name} (Bal: {inv.balanceStock} {inv.unit})
                      </option>
                    ))}
                  </select>
                  {form.inventoryItemId && (
                    <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.deductedFromStock}
                        onChange={e => setForm(p => ({ ...p, deductedFromStock: e.target.checked }))}
                        className="rounded border-slate-700 bg-slate-900 text-teal-500"
                      />
                      <span>Deduct quantity from Inventory stock</span>
                    </label>
                  )}
                </div>
              </div>
            )}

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
                <label className="block text-slate-400 mb-1 font-semibold">Category *</label>
                <select
                  value={form.category}
                  onChange={e => setForm(p => ({ ...p, category: e.target.value as FleetPartCategory }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  {PART_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Part Name *</label>
                <input
                  required
                  type="text"
                  value={form.partName}
                  onChange={e => setForm(p => ({ ...p, partName: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Part Number</label>
                <input
                  type="text"
                  value={form.partNumber}
                  onChange={e => setForm(p => ({ ...p, partNumber: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Brand</label>
                <input
                  type="text"
                  value={form.brand}
                  onChange={e => setForm(p => ({ ...p, brand: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Supplier</label>
                <input
                  type="text"
                  value={form.supplier}
                  onChange={e => setForm(p => ({ ...p, supplier: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Quantity *</label>
                <input
                  required
                  type="number"
                  min={1}
                  value={form.quantity}
                  onChange={e => setForm(p => ({ ...p, quantity: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Unit Cost (QAR) *</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min={0}
                  value={form.unitCostQAR}
                  onChange={e => setForm(p => ({ ...p, unitCostQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Replacement Date *</label>
                <input
                  required
                  type="date"
                  value={form.replacementDate}
                  onChange={e => setForm(p => ({ ...p, replacementDate: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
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
                <label className="block text-slate-400 mb-1 font-semibold">Reason</label>
                <select
                  value={form.reason}
                  onChange={e => setForm(p => ({ ...p, reason: e.target.value as FleetPartReplacement['reason'] }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  <option value="wear">Wear & Tear</option>
                  <option value="failure">Failure / Breakdown</option>
                  <option value="accident">Accident Damage</option>
                  <option value="scheduled">Scheduled Preventive</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Position (Tyre / Battery Tracker)</label>
                <select
                  value={form.position}
                  onChange={e => setForm(p => ({ ...p, position: e.target.value as FleetPositionSlot }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  {POSITIONS.map(pos => <option key={pos} value={pos}>{pos}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Warranty (Months)</label>
                <input
                  type="number"
                  min={0}
                  value={form.warrantyMonths}
                  onChange={e => setForm(p => ({ ...p, warrantyMonths: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Warranty (km)</label>
                <input
                  type="number"
                  min={0}
                  value={form.warrantyKm}
                  onChange={e => setForm(p => ({ ...p, warrantyKm: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Expected Life (km)</label>
                <input
                  type="number"
                  min={0}
                  value={form.expectedLifeKm}
                  onChange={e => setForm(p => ({ ...p, expectedLifeKm: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Expected Life (Months)</label>
                <input
                  type="number"
                  min={0}
                  value={form.expectedLifeMonths}
                  onChange={e => setForm(p => ({ ...p, expectedLifeMonths: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Linked Service Job (Optional)</label>
                <select
                  value={form.linkedServiceId}
                  onChange={e => setForm(p => ({ ...p, linkedServiceId: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  <option value="">— Standalone Replacement —</option>
                  {fleetServiceRecords
                    .filter(s => s.vehicleId === form.vehicleId)
                    .map(s => <option key={s.id} value={s.id}>{s.serviceNumber || s.id} ({s.scheduledDate})</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Old Part Disposal Note</label>
                <input
                  type="text"
                  value={form.oldPartDisposalNote}
                  onChange={e => setForm(p => ({ ...p, oldPartDisposalNote: e.target.value }))}
                  placeholder="Scrapped / Returned / Core exchange..."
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
            <div className="flex items-center justify-between pt-3 border-t border-slate-800">
              <div className="text-xs font-bold text-teal-300 font-mono">
                Total: {formatQAR((Number(form.quantity) || 1) * (Number(form.unitCostQAR) || 0))}
              </div>
              <div className="flex items-center gap-2">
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
                  {editingId ? 'Save Part' : 'Record Part'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <PrintA4ReportModal
        open={showPrint}
        onClose={() => setShowPrint(false)}
        title={subView === 'tyre-battery' ? 'Fleet Tyre & Battery Replacement Tracker' : 'Fleet Parts Replacement Register'}
        company={company}
        columns={[
          { header: 'Date' },
          { header: 'Vehicle' },
          { header: 'Part & Brand' },
          { header: 'Pos' },
          { header: 'Qty', align: 'right' },
          { header: 'Total (QAR)', align: 'right' },
          { header: 'Odometer', align: 'right' },
          { header: 'Warranty Expiry' }
        ]}
        rows={filteredParts.map(p => [
          p.replacementDate,
          formatVehicleLabel(vehicleMap.get(p.vehicleId)),
          `${p.partName}${p.brand ? ` (${p.brand})` : ''}`,
          p.position || 'N/A',
          p.quantity,
          formatQAR(p.totalCostQAR),
          `${p.odometerKm.toLocaleString()} km`,
          p.warrantyExpiryDate || '—'
        ])}
      />
    </div>
  );
};
