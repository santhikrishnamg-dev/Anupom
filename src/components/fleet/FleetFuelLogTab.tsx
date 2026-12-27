import React, { useState, useMemo } from 'react';
import {
  Fuel,
  Plus,
  Search,
  AlertTriangle,
  Printer,
  Download,
  Edit3,
  X
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import { Employee, FleetAttachment, FleetFuelEntry } from '../../types';
import { isVehicleAsset } from '../../utils/assetDepreciation';
import { downloadFleetCSV, resolveDriverOnDate } from '../../utils/fleetUtils';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import { EmployeeSearchPicker } from '../EmployeeSearchPicker';
import {
  ConfirmDeleteButton,
  FleetAttachmentPicker,
  formatVehicleLabel,
  PrintA4ReportModal
} from './FleetShared';

interface FleetFuelLogTabProps {
  canEdit: boolean;
  isAdmin: boolean;
  preselectedVehicleId?: string;
}

export const FleetFuelLogTab: React.FC<FleetFuelLogTabProps> = ({
  canEdit,
  isAdmin,
  preselectedVehicleId
}) => {
  const {
    assets,
    employees,
    itemIssuances,
    company,
    fleetFuelEntries,
    addFleetFuelEntry,
    updateFleetFuelEntry,
    deleteFleetFuelEntry
  } = useHR();

  const today = getQatarTodayISO();
  const vehicles = useMemo(() => assets.filter(isVehicleAsset), [assets]);
  const vehicleMap = useMemo(() => new Map(vehicles.map(v => [v.id, v])), [vehicles]);

  const [vehicleFilter, setVehicleFilter] = useState<string>(preselectedVehicleId || 'ALL');
  const [onlyAnomalies, setOnlyAnomalies] = useState(false);
  const [search, setSearch] = useState('');
  const [showPrint, setShowPrint] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    vehicleId: vehicles[0]?.id || '',
    driverEmployeeId: '',
    driverEmpNo: '',
    driverName: '',
    date: today,
    litres: '50',
    pricePerLitreQAR: '2.10',
    totalQAR: '105.00',
    odometerKm: '',
    station: 'WOQOD',
    fuelCardNo: '',
    notes: '',
    attachments: [] as FleetAttachment[]
  });

  const filteredEntries = useMemo(() => {
    return fleetFuelEntries
      .filter(f => vehicleFilter === 'ALL' || f.vehicleId === vehicleFilter)
      .filter(f => !onlyAnomalies || f.odometerAnomaly || f.abnormalConsumptionFlag)
      .filter(f => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        const v = vehicleMap.get(f.vehicleId);
        return (
          f.driverName.toLowerCase().includes(q) ||
          (f.station || '').toLowerCase().includes(q) ||
          (f.fuelCardNo || '').toLowerCase().includes(q) ||
          formatVehicleLabel(v).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return b.odometerKm - a.odometerKm;
      });
  }, [fleetFuelEntries, vehicleFilter, onlyAnomalies, search, vehicleMap]);

  const totals = useMemo(() => {
    let litres = 0;
    let spend = 0;
    let anomalies = 0;
    let kmLSum = 0;
    let kmLCount = 0;
    filteredEntries.forEach(e => {
      litres += Number(e.litres) || 0;
      spend += Number(e.totalQAR) || 0;
      if (e.odometerAnomaly || e.abnormalConsumptionFlag) anomalies++;
      if (e.kmPerLitre && e.kmPerLitre > 0) {
        kmLSum += e.kmPerLitre;
        kmLCount++;
      }
    });
    return {
      litres: Math.round(litres * 100) / 100,
      spend: roundQAR(spend),
      anomalies,
      avgKmL: kmLCount > 0 ? Math.round((kmLSum / kmLCount) * 100) / 100 : 0
    };
  }, [filteredEntries]);

  const openCreate = () => {
    const vId = vehicleFilter !== 'ALL' ? vehicleFilter : vehicles[0]?.id || '';
    const v = vehicleMap.get(vId);
    const res = resolveDriverOnDate(v, today, itemIssuances);
    setEditingId(null);
    setForm({
      vehicleId: vId,
      driverEmployeeId: res.employeeId || '',
      driverEmpNo: res.empNo || '',
      driverName: res.name,
      date: today,
      litres: '50',
      pricePerLitreQAR: '2.10',
      totalQAR: '105.00',
      odometerKm: String(v?.currentOdometerKm || 0),
      station: 'WOQOD',
      fuelCardNo: '',
      notes: '',
      attachments: []
    });
    setModalOpen(true);
  };

  const openEdit = (f: FleetFuelEntry) => {
    setEditingId(f.id);
    setForm({
      vehicleId: f.vehicleId,
      driverEmployeeId: f.driverEmployeeId || '',
      driverEmpNo: f.driverEmpNo || '',
      driverName: f.driverName,
      date: f.date,
      litres: String(f.litres),
      pricePerLitreQAR: String(f.pricePerLitreQAR),
      totalQAR: String(f.totalQAR),
      odometerKm: String(f.odometerKm),
      station: f.station || '',
      fuelCardNo: f.fuelCardNo || '',
      notes: f.notes || '',
      attachments: f.attachments || []
    });
    setModalOpen(true);
  };

  const updateLitresOrPrice = (litresStr: string, priceStr: string) => {
    const l = parseFloat(litresStr) || 0;
    const p = parseFloat(priceStr) || 0;
    setForm(prev => ({
      ...prev,
      litres: litresStr,
      pricePerLitreQAR: priceStr,
      totalQAR: (Math.round(l * p * 100) / 100).toFixed(2)
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.vehicleId) return;
    const payload = {
      vehicleId: form.vehicleId,
      driverEmployeeId: form.driverEmployeeId || undefined,
      driverEmpNo: form.driverEmpNo || undefined,
      driverName: form.driverName.trim() || 'Assigned Driver',
      date: form.date || today,
      litres: Math.max(0.01, Number(form.litres) || 0),
      pricePerLitreQAR: Number(form.pricePerLitreQAR) || 0,
      totalQAR: roundQAR(Number(form.totalQAR) || 0),
      odometerKm: Number(form.odometerKm) || 0,
      station: form.station.trim() || undefined,
      fuelCardNo: form.fuelCardNo.trim() || undefined,
      notes: form.notes.trim() || undefined,
      attachments: form.attachments
    };
    if (editingId) {
      updateFleetFuelEntry(editingId, payload);
    } else {
      addFleetFuelEntry(payload);
    }
    setModalOpen(false);
  };

  const exportCsv = () => {
    downloadFleetCSV(
      `fleet_fuel_log_${today}`,
      ['Date', 'Vehicle', 'Driver', 'Litres', 'Price/L QAR', 'Total QAR', 'Odometer km', 'km/L', 'Cost/km QAR', 'Station', 'Card #', 'Flags'],
      filteredEntries.map(f => [
        f.date,
        formatVehicleLabel(vehicleMap.get(f.vehicleId)),
        f.driverName,
        f.litres,
        f.pricePerLitreQAR,
        f.totalQAR,
        f.odometerKm,
        f.kmPerLitre ?? '',
        f.costPerKmQAR ?? '',
        f.station || '',
        f.fuelCardNo || '',
        [f.odometerAnomaly ? 'Odometer Backward' : '', f.abnormalConsumptionFlag ? 'Abnormal Economy' : ''].filter(Boolean).join('; ')
      ])
    );
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Fuel className="w-4 h-4 text-teal-400" />
            <span>Fuel & Odometer Log ({filteredEntries.length})</span>
          </h3>
          <p className="text-xs text-slate-400">
            Total: <span className="font-mono font-bold text-white">{totals.litres.toLocaleString()} L</span> •{' '}
            <span className="font-mono font-bold text-teal-300">{formatQAR(totals.spend)}</span> • Avg:{' '}
            <span className="font-mono font-bold text-sky-300">{totals.avgKmL > 0 ? `${totals.avgKmL} km/L` : '—'}</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyAnomalies(a => !a)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer border ${
              onlyAnomalies
                ? 'bg-rose-500/20 text-rose-200 border-rose-500/40'
                : 'bg-slate-800 text-slate-300 border-slate-700'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
            <span>Anomalies ({totals.anomalies})</span>
          </button>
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
              <span>Add Fuel Entry</span>
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search driver, station, fuel card #, plate..."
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
      </div>

      {/* Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
              <tr>
                <th className="px-3.5 py-3">Date</th>
                <th className="px-3.5 py-3">Vehicle & Driver</th>
                <th className="px-3.5 py-3 text-right">Litres & Rate</th>
                <th className="px-3.5 py-3 text-right">Total (QAR)</th>
                <th className="px-3.5 py-3 text-right">Odometer (km)</th>
                <th className="px-3.5 py-3 text-right">Efficiency</th>
                <th className="px-3.5 py-3">Station / Alerts</th>
                <th className="px-3.5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filteredEntries.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                    No fuel log entries found.
                  </td>
                </tr>
              ) : (
                filteredEntries.map(f => {
                  const v = vehicleMap.get(f.vehicleId);
                  return (
                    <tr key={f.id} className="hover:bg-slate-800/40">
                      <td className="px-3.5 py-3 font-mono text-slate-300">{f.date}</td>
                      <td className="px-3.5 py-3">
                        <div className="font-semibold text-white">{v?.plateNumber || v?.assetCode}</div>
                        <div className="text-[11px] text-teal-300">{f.driverName}</div>
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums">
                        <div className="text-white">{f.litres.toFixed(2)} L</div>
                        <div className="text-[11px] text-slate-400">@ {f.pricePerLitreQAR.toFixed(2)} QAR/L</div>
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums font-bold text-white">
                        {formatQAR(f.totalQAR)}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums">
                        <div className="text-white">{f.odometerKm.toLocaleString()} km</div>
                        {f.previousOdometerKm !== undefined && (
                          <div className="text-[10px] text-slate-500">Prev: {f.previousOdometerKm.toLocaleString()}</div>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right font-mono tabular-nums">
                        <div className="text-sky-300 font-semibold">
                          {f.kmPerLitre !== undefined ? `${f.kmPerLitre.toFixed(2)} km/L` : '—'}
                        </div>
                        {f.costPerKmQAR !== undefined && (
                          <div className="text-[10px] text-slate-400">{f.costPerKmQAR.toFixed(2)} QAR/km</div>
                        )}
                      </td>
                      <td className="px-3.5 py-3">
                        <div className="text-slate-200">{f.station || '—'}</div>
                        {f.fuelCardNo && <div className="text-[10px] text-slate-500 font-mono">Card: {f.fuelCardNo}</div>}
                        {f.odometerAnomaly && (
                          <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px] font-bold" title={f.anomalyNote}>
                            <AlertTriangle className="w-3 h-3" />
                            <span>Odometer Backward!</span>
                          </span>
                        )}
                        {f.abnormalConsumptionFlag && (
                          <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px] font-bold" title={f.anomalyNote}>
                            <AlertTriangle className="w-3 h-3" />
                            <span>Abnormal km/L</span>
                          </span>
                        )}
                      </td>
                      <td className="px-3.5 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEdit(f)}
                              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isAdmin && (
                            <ConfirmDeleteButton onConfirm={() => deleteFleetFuelEntry(f.id)} />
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
                {editingId ? 'Edit Fuel Entry' : 'Log Fuel & Odometer Reading'}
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
                    const res = resolveDriverOnDate(v, form.date, itemIssuances);
                    setForm(p => ({
                      ...p,
                      vehicleId: e.target.value,
                      odometerKm: String(v?.currentOdometerKm || 0),
                      driverEmployeeId: res.employeeId || '',
                      driverEmpNo: res.empNo || '',
                      driverName: res.name
                    }));
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  {vehicles.map(v => <option key={v.id} value={v.id}>{formatVehicleLabel(v)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Fill Date *</label>
                <input
                  required
                  type="date"
                  value={form.date}
                  onChange={e => setForm(p => ({ ...p, date: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1 font-semibold">Driver</label>
                <EmployeeSearchPicker
                  employees={employees}
                  selectedEmployeeId={form.driverEmployeeId}
                  label=""
                  required={false}
                  placeholder="Pick driver..."
                  onSelectEmployee={(emp: Employee) =>
                    setForm(p => ({ ...p, driverEmployeeId: emp.id, driverEmpNo: emp.empNo, driverName: emp.name }))
                  }
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Litres *</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min={0.1}
                  value={form.litres}
                  onChange={e => updateLitresOrPrice(e.target.value, form.pricePerLitreQAR)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Price / Litre (QAR) *</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min={0}
                  value={form.pricePerLitreQAR}
                  onChange={e => updateLitresOrPrice(form.litres, e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Total Amount (QAR) *</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min={0}
                  value={form.totalQAR}
                  onChange={e => setForm(p => ({ ...p, totalQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Odometer Reading (km) *</label>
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
                <label className="block text-slate-400 mb-1 font-semibold">Fuel Station</label>
                <input
                  type="text"
                  value={form.station}
                  onChange={e => setForm(p => ({ ...p, station: e.target.value }))}
                  placeholder="WOQOD / Al Meera / Site Tank"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Fuel Card #</label>
                <input
                  type="text"
                  value={form.fuelCardNo}
                  onChange={e => setForm(p => ({ ...p, fuelCardNo: e.target.value }))}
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
                {editingId ? 'Save Fuel Entry' : 'Log Fuel Entry'}
              </button>
            </div>
          </form>
        </div>
      )}

      <PrintA4ReportModal
        open={showPrint}
        onClose={() => setShowPrint(false)}
        title="Fleet Fuel Consumption & Odometer Report"
        subtitle={`Litres: ${totals.litres.toLocaleString()} L • Total: ${formatQAR(totals.spend)} • Avg Economy: ${totals.avgKmL} km/L`}
        company={company}
        columns={[
          { header: 'Date' },
          { header: 'Vehicle' },
          { header: 'Driver' },
          { header: 'Station' },
          { header: 'Litres', align: 'right' },
          { header: 'Total (QAR)', align: 'right' },
          { header: 'Odometer', align: 'right' },
          { header: 'km/L', align: 'right' }
        ]}
        rows={filteredEntries.map(f => [
          f.date,
          formatVehicleLabel(vehicleMap.get(f.vehicleId)),
          f.driverName,
          f.station || '—',
          f.litres.toFixed(2),
          formatQAR(f.totalQAR),
          `${f.odometerKm.toLocaleString()} km`,
          f.kmPerLitre !== undefined ? f.kmPerLitre.toFixed(2) : '—'
        ])}
      />
    </div>
  );
};
