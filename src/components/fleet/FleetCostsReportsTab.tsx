import React, { useState, useMemo } from 'react';
import {
  BarChart3,
  Printer,
  Download,
  FileSpreadsheet,
  Truck
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import { evaluateVehicleDocument, isVehicleAsset } from '../../utils/assetDepreciation';
import {
  calculateVehicleTCO,
  downloadFleetCSV,
  evaluateServiceRule,
  VehicleTCOBreakdown
} from '../../utils/fleetUtils';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import { formatVehicleLabel, PrintA4ReportModal } from './FleetShared';

interface FleetCostsReportsTabProps {
  preselectedVehicleId?: string;
}

type ReportKey =
  | 'cost_summary'
  | 'maintenance_history'
  | 'service_due'
  | 'parts_replaced'
  | 'accident_register'
  | 'fuel_report'
  | 'fines_report'
  | 'document_expiry'
  | 'driver_safety';

const REPORT_DEFS: Array<{ key: ReportKey; label: string; desc: string }> = [
  { key: 'cost_summary', label: 'Fleet Operating Cost Summary', desc: 'Service, parts, fuel, insurance, fines, net accidents, cost/km & operating cost/yr' },
  { key: 'maintenance_history', label: 'Maintenance History', desc: 'All workshop & repair logs with vendor, odometer & QAR cost' },
  { key: 'service_due', label: 'Service Due Schedule', desc: 'Preventive service rule evaluation (OK / Due Soon / Overdue)' },
  { key: 'parts_replaced', label: 'Parts Replaced', desc: 'Spare parts, tyres & batteries with warranty expiry & supplier' },
  { key: 'accident_register', label: 'Accident Register', desc: 'MOI report#, severity, insurance claim status & net damage cost' },
  { key: 'fuel_report', label: 'Fuel Report', desc: 'Litres, QAR spend, odometer progression, km/L & anomalies' },
  { key: 'fines_report', label: 'Traffic Fines', desc: 'Fines by resolved driver, paid status & salary recovery log flag' },
  { key: 'document_expiry', label: 'Document Expiry', desc: 'Istimara, Insurance, Fahes & Permits with days remaining' },
  { key: 'driver_safety', label: 'Driver Safety', desc: 'Per-driver accident count, at-fault cases & traffic fines scorecard' }
];

export const FleetCostsReportsTab: React.FC<FleetCostsReportsTabProps> = ({ preselectedVehicleId }) => {
  const {
    assets,
    company,
    fleetServiceRules,
    fleetServiceRecords,
    fleetMaintenanceRecords,
    fleetPartReplacements,
    fleetAccidentCases,
    fleetFines,
    fleetFuelEntries
  } = useHR();

  const today = getQatarTodayISO();
  const vehicles = useMemo(() => assets.filter(isVehicleAsset), [assets]);
  const vehicleMap = useMemo(() => new Map(vehicles.map(v => [v.id, v])), [vehicles]);

  const [vehicleFilter, setVehicleFilter] = useState<string>(preselectedVehicleId || 'ALL');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [selectedReport, setSelectedReport] = useState<ReportKey>('cost_summary');
  const [showPrint, setShowPrint] = useState(false);

  const filteredVehicles = useMemo(
    () => (vehicleFilter === 'ALL' ? vehicles : vehicles.filter(v => v.id === vehicleFilter)),
    [vehicles, vehicleFilter]
  );

  const tcoRows = useMemo<VehicleTCOBreakdown[]>(() => {
    return filteredVehicles.map(v =>
      calculateVehicleTCO(
        v,
        fleetServiceRecords,
        fleetMaintenanceRecords,
        fleetPartReplacements,
        fleetFuelEntries,
        fleetAccidentCases,
        fleetFines,
        dateFrom || dateTo ? { start: dateFrom || undefined, end: dateTo || undefined } : undefined
      )
    );
  }, [
    filteredVehicles,
    fleetServiceRecords,
    fleetMaintenanceRecords,
    fleetPartReplacements,
    fleetFuelEntries,
    fleetAccidentCases,
    fleetFines,
    dateFrom,
    dateTo
  ]);

  const fleetTotals = useMemo(() => {
    return tcoRows.reduce(
      (acc, r) => ({
        service: roundQAR(acc.service + r.serviceCostQAR + r.maintenanceCostQAR),
        parts: roundQAR(acc.parts + r.partsCostQAR),
        fuel: roundQAR(acc.fuel + r.fuelCostQAR),
        insurance: roundQAR(acc.insurance + r.insurancePremiumQAR),
        fines: roundQAR(acc.fines + r.finesCostQAR),
        accidents: roundQAR(acc.accidents + r.netAccidentCostQAR),
        running: roundQAR(acc.running + r.totalRunningCostQAR)
      }),
      { service: 0, parts: 0, fuel: 0, insurance: 0, fines: 0, accidents: 0, running: 0 }
    );
  }, [tcoRows]);

  const buildReportData = (key: ReportKey): {
    title: string;
    columns: Array<{ header: string; align?: 'left' | 'right' | 'center' }>;
    rows: Array<Array<string | number>>;
  } => {
    const inRange = (d?: string) => {
      if (!d) return true;
      const iso = d.slice(0, 10);
      if (dateFrom && iso < dateFrom) return false;
      if (dateTo && iso > dateTo) return false;
      return true;
    };
    const vIds = new Set(filteredVehicles.map(v => v.id));

    switch (key) {
      case 'cost_summary':
        return {
          title: 'Fleet Operating Cost Summary Report',
          columns: [
            { header: 'Vehicle' },
            { header: 'Service+Maint (QAR)', align: 'right' },
            { header: 'Parts (QAR)', align: 'right' },
            { header: 'Fuel (QAR)', align: 'right' },
            { header: 'Insurance (QAR)', align: 'right' },
            { header: 'Fines (QAR)', align: 'right' },
            { header: 'Net Accident (QAR)', align: 'right' },
            { header: 'Total Operating Cost (QAR)', align: 'right' },
            { header: 'Cost/km', align: 'right' },
            { header: 'Operating Cost/yr', align: 'right' }
          ],
          rows: tcoRows.map(r => [
            formatVehicleLabel(r.vehicle),
            formatQAR(r.serviceCostQAR + r.maintenanceCostQAR),
            formatQAR(r.partsCostQAR),
            formatQAR(r.fuelCostQAR),
            formatQAR(r.insurancePremiumQAR),
            formatQAR(r.finesCostQAR),
            formatQAR(r.netAccidentCostQAR),
            formatQAR(r.totalRunningCostQAR),
            r.costPerKmQAR > 0 ? r.costPerKmQAR.toFixed(2) : '—',
            formatQAR(r.operatingCostPerYearQAR)
          ])
        };

      case 'maintenance_history':
        return {
          title: 'Fleet Maintenance History Report',
          columns: [
            { header: 'Date' },
            { header: 'Vehicle' },
            { header: 'Type' },
            { header: 'Description' },
            { header: 'Vendor' },
            { header: 'Odometer', align: 'right' },
            { header: 'Cost (QAR)', align: 'right' }
          ],
          rows: fleetMaintenanceRecords
            .filter(m => vIds.has(m.vehicleId) && inRange(m.date))
            .map(m => [
              m.date,
              formatVehicleLabel(vehicleMap.get(m.vehicleId)),
              m.maintenanceType,
              m.description,
              m.vendor,
              `${m.odometerKm.toLocaleString()} km`,
              formatQAR(m.costQAR)
            ])
        };

      case 'service_due':
        return {
          title: 'Fleet Preventive Service Due Report',
          columns: [
            { header: 'Vehicle' },
            { header: 'Rule / Category' },
            { header: 'Last Service' },
            { header: 'Next Due' },
            { header: 'Status' }
          ],
          rows: fleetServiceRules
            .filter(r => vIds.has(r.vehicleId))
            .map(r => {
              const ev = evaluateServiceRule(r, vehicleMap.get(r.vehicleId), today);
              return [
                formatVehicleLabel(vehicleMap.get(r.vehicleId)),
                `${r.ruleName} (${r.category})`,
                `${r.lastServiceDate || '—'} @ ${r.lastServiceOdometerKm ?? '—'} km`,
                `${r.nextDueDate || '—'} @ ${r.nextDueOdometerKm ?? '—'} km`,
                `${ev.status} (${ev.reason})`
              ];
            })
        };

      case 'parts_replaced':
        return {
          title: 'Fleet Parts & Tyres Replacement Report',
          columns: [
            { header: 'Date' },
            { header: 'Vehicle' },
            { header: 'Part & Brand' },
            { header: 'Position' },
            { header: 'Qty', align: 'right' },
            { header: 'Total (QAR)', align: 'right' },
            { header: 'Warranty Expiry' }
          ],
          rows: fleetPartReplacements
            .filter(p => vIds.has(p.vehicleId) && inRange(p.replacementDate))
            .map(p => [
              p.replacementDate,
              formatVehicleLabel(vehicleMap.get(p.vehicleId)),
              `${p.partName}${p.brand ? ` (${p.brand})` : ''}`,
              p.position || 'N/A',
              p.quantity,
              formatQAR(p.totalCostQAR),
              p.warrantyExpiryDate || '—'
            ])
        };

      case 'accident_register':
        return {
          title: 'Fleet Accident & Incident Register',
          columns: [
            { header: 'Case #' },
            { header: 'Date/Time' },
            { header: 'Vehicle' },
            { header: 'Driver' },
            { header: 'Severity' },
            { header: 'MOI Report' },
            { header: 'Repair (QAR)', align: 'right' },
            { header: 'Status' }
          ],
          rows: fleetAccidentCases
            .filter(a => vIds.has(a.vehicleId) && inRange(a.dateTime))
            .map(a => [
              a.caseNumber,
              a.dateTime.replace('T', ' '),
              formatVehicleLabel(vehicleMap.get(a.vehicleId)),
              a.driverName,
              a.severity,
              a.policeReportNo || '—',
              formatQAR(a.actualRepairCostQAR || a.estimatedDamageQAR),
              a.status
            ])
        };

      case 'fuel_report':
        return {
          title: 'Fleet Fuel Consumption Report',
          columns: [
            { header: 'Date' },
            { header: 'Vehicle' },
            { header: 'Driver' },
            { header: 'Litres', align: 'right' },
            { header: 'Total (QAR)', align: 'right' },
            { header: 'Odometer', align: 'right' },
            { header: 'km/L', align: 'right' }
          ],
          rows: fleetFuelEntries
            .filter(f => vIds.has(f.vehicleId) && inRange(f.date))
            .map(f => [
              f.date,
              formatVehicleLabel(vehicleMap.get(f.vehicleId)),
              f.driverName,
              f.litres.toFixed(2),
              formatQAR(f.totalQAR),
              `${f.odometerKm.toLocaleString()} km`,
              f.kmPerLitre !== undefined ? f.kmPerLitre.toFixed(2) : '—'
            ])
        };

      case 'fines_report':
        return {
          title: 'Fleet Traffic Fines & Tolls Report',
          columns: [
            { header: 'Date' },
            { header: 'Fine #' },
            { header: 'Vehicle' },
            { header: 'Driver' },
            { header: 'Violation' },
            { header: 'Amount (QAR)', align: 'right' },
            { header: 'Paid' }
          ],
          rows: fleetFines
            .filter(f => vIds.has(f.vehicleId) && inRange(f.date))
            .map(f => [
              f.date,
              f.fineNumber,
              formatVehicleLabel(vehicleMap.get(f.vehicleId)),
              f.driverName,
              f.violation,
              formatQAR(f.amountQAR),
              f.paid ? 'Paid' : 'Unpaid'
            ])
        };

      case 'document_expiry':
        return {
          title: 'Fleet Document, Insurance & Fahes Expiry Report',
          columns: [
            { header: 'Vehicle' },
            { header: 'Document Type' },
            { header: 'Provider / Authority' },
            { header: 'Policy / Doc #' },
            { header: 'Expiry Date' },
            { header: 'Status' }
          ],
          rows: filteredVehicles.flatMap(v =>
            (v.documentReminders || []).map(d => {
              const ev = evaluateVehicleDocument(d, new Date(today));
              return [
                formatVehicleLabel(v),
                d.docType,
                d.provider || '—',
                d.policyNumber || d.docNumber || '—',
                d.expiryDate,
                ev.daysLeft !== null
                  ? ev.daysLeft < 0
                    ? `Expired (${Math.abs(ev.daysLeft)}d)`
                    : `${ev.daysLeft}d left`
                  : 'Check'
              ];
            })
          )
        };

      case 'driver_safety': {
        const dMap = new Map<string, { name: string; empNo: string; acc: number; atFault: number; fines: number; unpaid: number; finesQAR: number }>();
        const touch = (id?: string, empNo?: string, name?: string) => {
          const k = id || empNo || (name || 'Unassigned').toLowerCase();
          if (!dMap.has(k)) dMap.set(k, { name: name || 'Unassigned', empNo: empNo || '—', acc: 0, atFault: 0, fines: 0, unpaid: 0, finesQAR: 0 });
          return dMap.get(k)!;
        };
        fleetAccidentCases.filter(a => vIds.has(a.vehicleId) && inRange(a.dateTime)).forEach(a => {
          const row = touch(a.driverEmployeeId, a.driverEmpNo, a.driverName);
          row.acc++;
          if (a.atFault === 'Yes') row.atFault++;
        });
        fleetFines.filter(f => vIds.has(f.vehicleId) && inRange(f.date)).forEach(f => {
          const row = touch(f.driverEmployeeId, f.driverEmpNo, f.driverName);
          row.fines++;
          if (!f.paid) row.unpaid++;
          row.finesQAR = roundQAR(row.finesQAR + (Number(f.amountQAR) || 0));
        });
        return {
          title: 'Fleet Driver Safety Scorecard Report',
          columns: [
            { header: 'Driver' },
            { header: 'Emp #' },
            { header: 'Accidents', align: 'right' },
            { header: 'At-Fault', align: 'right' },
            { header: 'Fines', align: 'right' },
            { header: 'Unpaid Fines', align: 'right' },
            { header: 'Total Fines (QAR)', align: 'right' }
          ],
          rows: Array.from(dMap.values()).map(d => [d.name, d.empNo, d.acc, d.atFault, d.fines, d.unpaid, formatQAR(d.finesQAR)])
        };
      }
    }
  };

  const activeReport = buildReportData(selectedReport);

  return (
    <div className="space-y-5">
      {/* Operational Cost KPIs (Excludes Vehicle Purchase Price) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-semibold text-slate-400 uppercase">Service, Maint &amp; Parts</div>
          <div className="text-lg font-extrabold text-white font-mono tabular-nums mt-1">
            {formatQAR(roundQAR(fleetTotals.service + fleetTotals.parts))}
          </div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-semibold text-slate-400 uppercase">Fuel &amp; Insurance</div>
          <div className="text-lg font-extrabold text-sky-300 font-mono tabular-nums mt-1">
            {formatQAR(roundQAR(fleetTotals.fuel + fleetTotals.insurance))}
          </div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="text-[11px] font-semibold text-slate-400 uppercase">Fines &amp; Net Accidents</div>
          <div className="text-lg font-extrabold text-amber-300 font-mono tabular-nums mt-1">
            {formatQAR(roundQAR(fleetTotals.fines + fleetTotals.accidents))}
          </div>
        </div>
        <div className="bg-slate-900 border border-teal-500/30 rounded-2xl p-4">
          <div className="text-[11px] font-semibold text-slate-400 uppercase">Total Operating Cost</div>
          <div className="text-lg font-extrabold text-teal-300 font-mono tabular-nums mt-1">{formatQAR(fleetTotals.running)}</div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <select
          value={vehicleFilter}
          onChange={e => setVehicleFilter(e.target.value)}
          className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
        >
          <option value="ALL">All Vehicles ({vehicles.length})</option>
          {vehicles.map(v => <option key={v.id} value={v.id}>{formatVehicleLabel(v)}</option>)}
        </select>
        <input
          type="date"
          value={dateFrom}
          onChange={e => setDateFrom(e.target.value)}
          className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
        />
        <input
          type="date"
          value={dateTo}
          onChange={e => setDateTo(e.target.value)}
          className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
        />
      </div>

      {/* Operating Cost Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Truck className="w-4 h-4 text-teal-400" />
            <span>Operating Cost Summary per Vehicle</span>
          </h3>
          <span className="text-[11px] text-slate-400">
            Purchase price &amp; depreciation valuation are managed under Inventory → Vehicles
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
              <tr>
                <th className="px-3 py-2.5">Vehicle</th>
                <th className="px-3 py-2.5 text-right">Service/Maint</th>
                <th className="px-3 py-2.5 text-right">Parts</th>
                <th className="px-3 py-2.5 text-right">Fuel</th>
                <th className="px-3 py-2.5 text-right">Insurance</th>
                <th className="px-3 py-2.5 text-right">Fines / Acc</th>
                <th className="px-3 py-2.5 text-right">Total Operating Cost</th>
                <th className="px-3 py-2.5 text-right">QAR/km &amp; Annual/yr</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800 font-mono tabular-nums">
              {tcoRows.map(r => (
                <tr key={r.vehicle.id} className="hover:bg-slate-800/40">
                  <td className="px-3 py-2.5 font-sans">
                    <div className="font-semibold text-white">{r.vehicle.plateNumber || r.vehicle.assetCode}</div>
                    <div className="text-[11px] text-slate-400">{r.vehicle.makeModel || r.vehicle.name}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-200">{formatQAR(r.serviceCostQAR + r.maintenanceCostQAR)}</td>
                  <td className="px-3 py-2.5 text-right text-slate-200">{formatQAR(r.partsCostQAR)}</td>
                  <td className="px-3 py-2.5 text-right text-slate-200">{formatQAR(r.fuelCostQAR)}</td>
                  <td className="px-3 py-2.5 text-right text-slate-200">{formatQAR(r.insurancePremiumQAR)}</td>
                  <td className="px-3 py-2.5 text-right text-amber-300">
                    {formatQAR(r.finesCostQAR + r.netAccidentCostQAR)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold text-teal-300">{formatQAR(r.totalRunningCostQAR)}</td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="text-white">{r.costPerKmQAR > 0 ? `${r.costPerKmQAR.toFixed(2)}/km` : '—'}</div>
                    <div className="text-[10px] text-slate-400">{formatQAR(r.operatingCostPerYearQAR)}/yr</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 9 Printable & Exportable Fleet Reports */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-teal-400" />
            <span>Fleet Reports (A4 Print & Excel/CSV Export)</span>
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {REPORT_DEFS.map(rep => {
            const data = buildReportData(rep.key);
            return (
              <div
                key={rep.key}
                className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-bold text-white">{rep.label}</div>
                  <div className="text-[11px] text-slate-400 mt-1">{rep.desc}</div>
                  <div className="text-[10px] font-mono text-teal-400 mt-1.5">{data.rows.length} rows ready</div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      downloadFleetCSV(
                        `fleet_${rep.key}_${today}`,
                        data.columns.map(c => c.header),
                        data.rows
                      )
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                    <span>CSV / Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedReport(rep.key);
                      setShowPrint(true);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-teal-600/20 hover:bg-teal-600/30 border border-teal-500/30 text-xs font-semibold text-teal-300 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print A4</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <PrintA4ReportModal
        open={showPrint}
        onClose={() => setShowPrint(false)}
        title={activeReport.title}
        company={company}
        columns={activeReport.columns}
        rows={activeReport.rows}
      />
    </div>
  );
};
