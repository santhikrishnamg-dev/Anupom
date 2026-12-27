import React, { useState, useMemo } from 'react';
import {
  Truck,
  Wrench,
  AlertTriangle,
  FileWarning,
  ShieldAlert,
  Fuel,
  CalendarClock,
  DollarSign,
  Filter,
  CheckCircle2,
  UserCheck,
  ArrowRight,
  RotateCcw
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  AreaChart,
  Area,
  LineChart,
  Line
} from 'recharts';
import { useHR } from '../../context/HRContext';
import { CompanyAsset } from '../../types';
import { evaluateVehicleDocument, isVehicleAsset } from '../../utils/assetDepreciation';
import {
  calculateVehicleTCO,
  evaluatePartTracker,
  evaluateServiceRule
} from '../../utils/fleetUtils';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import { formatVehicleLabel } from './FleetShared';

interface FleetDashboardTabProps {
  onNavigateTab?: (tab: string, vehicleId?: string) => void;
}

export const FleetDashboardTab: React.FC<FleetDashboardTabProps> = ({ onNavigateTab }) => {
  const {
    assets,
    employees,
    projects,
    departments,
    fleetServiceRules,
    fleetServiceRecords,
    fleetMaintenanceRecords,
    fleetPartReplacements,
    fleetAccidentCases,
    fleetFines,
    fleetFuelEntries
  } = useHR();

  const today = getQatarTodayISO();
  const currentMonthPrefix = today.slice(0, 7);
  const currentYearPrefix = today.slice(0, 4);

  const vehicles = useMemo(() => assets.filter(isVehicleAsset), [assets]);

  const [vehicleFilter, setVehicleFilter] = useState<string>('ALL');
  const [projectFilter, setProjectFilter] = useState<string>('ALL');
  const [departmentFilter, setDepartmentFilter] = useState<string>('ALL');
  const [driverFilter, setDriverFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');

  const projectOptions = useMemo(() => {
    const set = new Set<string>();
    projects.forEach(p => p.name && set.add(p.name));
    vehicles.forEach(v => v.project && set.add(v.project));
    return Array.from(set).sort();
  }, [projects, vehicles]);

  const departmentOptions = useMemo(() => {
    const set = new Set<string>();
    departments.forEach(d => d.name && set.add(d.name));
    vehicles.forEach(v => v.department && set.add(v.department));
    return Array.from(set).sort();
  }, [departments, vehicles]);

  const driverOptions = useMemo(() => {
    const map = new Map<string, string>();
    vehicles.forEach(v => {
      if (v.assignedEmployeeId && v.assignedEmployeeName) {
        map.set(v.assignedEmployeeId, v.assignedEmployeeName);
      }
    });
    employees.forEach(e => {
      if (map.has(e.id)) map.set(e.id, `${e.name} (${e.empNo})`);
    });
    return Array.from(map.entries()).map(([id, label]) => ({ id, label }));
  }, [vehicles, employees]);

  const filteredVehicles = useMemo(() => {
    return vehicles.filter(v => {
      if (vehicleFilter !== 'ALL' && v.id !== vehicleFilter) return false;
      if (projectFilter !== 'ALL' && (v.project || '') !== projectFilter) return false;
      if (departmentFilter !== 'ALL' && (v.department || '') !== departmentFilter) return false;
      if (driverFilter !== 'ALL' && (v.assignedEmployeeId || '') !== driverFilter) return false;
      return true;
    });
  }, [vehicles, vehicleFilter, projectFilter, departmentFilter, driverFilter]);

  const vehicleIds = useMemo(() => new Set(filteredVehicles.map(v => v.id)), [filteredVehicles]);

  const inRange = (d?: string) => {
    if (!d) return true;
    const iso = d.slice(0, 10);
    if (dateFrom && iso < dateFrom) return false;
    if (dateTo && iso > dateTo) return false;
    return true;
  };

  const filteredServices = useMemo(
    () =>
      fleetServiceRecords.filter(
        s => vehicleIds.has(s.vehicleId) && s.status !== 'Cancelled' && inRange(s.outDate || s.scheduledDate)
      ),
    [fleetServiceRecords, vehicleIds, dateFrom, dateTo]
  );
  const filteredMaint = useMemo(
    () =>
      fleetMaintenanceRecords.filter(
        m => vehicleIds.has(m.vehicleId) && !m.serviceRecordId && inRange(m.date)
      ),
    [fleetMaintenanceRecords, vehicleIds, dateFrom, dateTo]
  );
  const filteredParts = useMemo(
    () =>
      fleetPartReplacements.filter(
        p => vehicleIds.has(p.vehicleId) && !p.linkedServiceId && inRange(p.replacementDate)
      ),
    [fleetPartReplacements, vehicleIds, dateFrom, dateTo]
  );
  const filteredFuel = useMemo(
    () => fleetFuelEntries.filter(f => vehicleIds.has(f.vehicleId) && inRange(f.date)),
    [fleetFuelEntries, vehicleIds, dateFrom, dateTo]
  );
  const filteredAccidents = useMemo(
    () => fleetAccidentCases.filter(a => vehicleIds.has(a.vehicleId) && inRange(a.dateTime)),
    [fleetAccidentCases, vehicleIds, dateFrom, dateTo]
  );
  const filteredFines = useMemo(
    () => fleetFines.filter(f => vehicleIds.has(f.vehicleId) && inRange(f.date)),
    [fleetFines, vehicleIds, dateFrom, dateTo]
  );

  // KPIs
  const statusCounts = useMemo(() => {
    const counts = { Available: 0, Issued: 0, 'Under Maintenance': 0, Retired: 0 };
    filteredVehicles.forEach(v => {
      if (v.status === 'Available') counts.Available++;
      else if (v.status === 'Issued') counts.Issued++;
      else if (v.status === 'Under Maintenance') counts['Under Maintenance']++;
      else if (v.status === 'Retired') counts.Retired++;
    });
    return counts;
  }, [filteredVehicles]);

  const ruleEvalSummary = useMemo(() => {
    let overdue = 0;
    let due30 = 0;
    const vMap = new Map(filteredVehicles.map(v => [v.id, v]));
    const attentionRules: Array<{ vehicle: CompanyAsset; ruleName: string; status: 'Overdue' | 'Due Soon'; reason: string }> = [];

    fleetServiceRules.forEach(r => {
      const v = vMap.get(r.vehicleId);
      if (!v || v.status === 'Retired') return;
      const ev = evaluateServiceRule(r, v, today);
      if (ev.status === 'Overdue') {
        overdue++;
        attentionRules.push({ vehicle: v, ruleName: r.ruleName, status: 'Overdue', reason: ev.reason });
      } else if (
        ev.status === 'Due Soon' ||
        (ev.daysUntilDue !== null && ev.daysUntilDue >= 0 && ev.daysUntilDue <= 30)
      ) {
        due30++;
        attentionRules.push({ vehicle: v, ruleName: r.ruleName, status: 'Due Soon', reason: ev.reason });
      }
    });
    return { overdue, due30, attentionRules };
  }, [filteredVehicles, fleetServiceRules, today]);

  const docSummary = useMemo(() => {
    let expired = 0;
    let exp30 = 0;
    let exp60 = 0;
    const attentionDocs: Array<{ vehicle: CompanyAsset; docType: string; status: string; daysLeft: number | null }> = [];
    filteredVehicles.forEach(v => {
      (v.documentReminders || []).forEach(doc => {
        const ev = evaluateVehicleDocument(doc, new Date(today));
        if (ev.status === 'expired') {
          expired++;
          attentionDocs.push({ vehicle: v, docType: doc.docType, status: 'Expired', daysLeft: ev.daysLeft });
        } else if (ev.daysLeft !== null && ev.daysLeft <= 30) {
          exp30++;
          attentionDocs.push({ vehicle: v, docType: doc.docType, status: 'Expiring <=30d', daysLeft: ev.daysLeft });
        } else if (ev.daysLeft !== null && ev.daysLeft <= 60) {
          exp60++;
        }
      });
    });
    return { expired, exp30, exp60, attentionDocs };
  }, [filteredVehicles, today]);

  const openAccidents = useMemo(
    () => filteredAccidents.filter(a => a.status !== 'Closed'),
    [filteredAccidents]
  );

  const runningCosts = useMemo(() => {
    const sumForPrefix = (prefix: string) => {
      const srv = filteredServices
        .filter(s => (s.outDate || s.scheduledDate || '').startsWith(prefix))
        .reduce((a, b) => a + (Number(b.totalCostQAR) || 0), 0);
      const mnt = filteredMaint
        .filter(m => (m.date || '').startsWith(prefix))
        .reduce((a, b) => a + (Number(b.costQAR) || 0), 0);
      const prt = filteredParts
        .filter(p => (p.replacementDate || '').startsWith(prefix))
        .reduce((a, b) => a + (Number(b.totalCostQAR) || 0), 0);
      const fuel = filteredFuel
        .filter(f => (f.date || '').startsWith(prefix))
        .reduce((a, b) => a + (Number(b.totalQAR) || 0), 0);
      const fine = filteredFines
        .filter(f => (f.date || '').startsWith(prefix))
        .reduce((a, b) => a + (Number(b.amountQAR) || 0), 0);
      const acc = filteredAccidents
        .filter(a => (a.dateTime || '').startsWith(prefix))
        .reduce((sum, a) => {
          const repair = Number(a.actualRepairCostQAR) || Number(a.estimatedDamageQAR) || 0;
          const rec = (Number(a.insuranceRecoveryQAR) || 0) + (Number(a.recoverableFromDriverQAR) || 0);
          return sum + Math.max(0, repair - rec);
        }, 0);
      return roundQAR(srv + mnt + prt + fuel + fine + acc);
    };
    return {
      mtd: sumForPrefix(currentMonthPrefix),
      ytd: sumForPrefix(currentYearPrefix)
    };
  }, [filteredServices, filteredMaint, filteredParts, filteredFuel, filteredFines, filteredAccidents, currentMonthPrefix, currentYearPrefix]);

  // TCO per vehicle for charts & high-cost alerts
  const vehicleTCOs = useMemo(() => {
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

  // Chart 1: Monthly Cost by Category (last 6 months or filtered range)
  const monthlyCategoryChart = useMemo(() => {
    const monthBuckets = new Map<
      string,
      { month: string; Service: number; Parts: number; Fuel: number; Fines: number; Accidents: number }
    >();
    const ensure = (ym: string) => {
      if (!monthBuckets.has(ym)) {
        monthBuckets.set(ym, { month: ym, Service: 0, Parts: 0, Fuel: 0, Fines: 0, Accidents: 0 });
      }
      return monthBuckets.get(ym)!;
    };

    filteredServices.forEach(s => {
      const ym = (s.outDate || s.scheduledDate || '').slice(0, 7);
      if (ym) ensure(ym).Service = roundQAR(ensure(ym).Service + (Number(s.totalCostQAR) || 0));
    });
    filteredMaint.forEach(m => {
      const ym = (m.date || '').slice(0, 7);
      if (ym) ensure(ym).Service = roundQAR(ensure(ym).Service + (Number(m.costQAR) || 0));
    });
    filteredParts.forEach(p => {
      const ym = (p.replacementDate || '').slice(0, 7);
      if (ym) ensure(ym).Parts = roundQAR(ensure(ym).Parts + (Number(p.totalCostQAR) || 0));
    });
    filteredFuel.forEach(f => {
      const ym = (f.date || '').slice(0, 7);
      if (ym) ensure(ym).Fuel = roundQAR(ensure(ym).Fuel + (Number(f.totalQAR) || 0));
    });
    filteredFines.forEach(f => {
      const ym = (f.date || '').slice(0, 7);
      if (ym) ensure(ym).Fines = roundQAR(ensure(ym).Fines + (Number(f.amountQAR) || 0));
    });
    filteredAccidents.forEach(a => {
      const ym = (a.dateTime || '').slice(0, 7);
      if (ym) {
        const net = Math.max(0, (Number(a.actualRepairCostQAR) || Number(a.estimatedDamageQAR) || 0) - (Number(a.insuranceRecoveryQAR) || 0));
        ensure(ym).Accidents = roundQAR(ensure(ym).Accidents + net);
      }
    });

    return Array.from(monthBuckets.values()).sort((a, b) => a.month.localeCompare(b.month)).slice(-8);
  }, [filteredServices, filteredMaint, filteredParts, filteredFuel, filteredFines, filteredAccidents]);

  // Chart 2 & 3: Cost per vehicle & Cost per km
  const costPerVehicleChart = useMemo(
    () =>
      [...vehicleTCOs]
        .sort((a, b) => b.totalRunningCostQAR - a.totalRunningCostQAR)
        .slice(0, 10)
        .map(t => ({
          vehicle: t.vehicle.plateNumber || t.vehicle.assetCode,
          runningCost: t.totalRunningCostQAR,
          costPerKm: t.costPerKmQAR
        })),
    [vehicleTCOs]
  );

  // Chart 4: Fuel consumption trend (Litres & QAR per month)
  const fuelTrendChart = useMemo(() => {
    const map = new Map<string, { month: string; litres: number; spendQAR: number; avgKmPerL: number; count: number; kmLSum: number }>();
    filteredFuel.forEach(f => {
      const ym = (f.date || '').slice(0, 7);
      if (!ym) return;
      if (!map.has(ym)) map.set(ym, { month: ym, litres: 0, spendQAR: 0, avgKmPerL: 0, count: 0, kmLSum: 0 });
      const b = map.get(ym)!;
      b.litres = roundQAR(b.litres + (Number(f.litres) || 0));
      b.spendQAR = roundQAR(b.spendQAR + (Number(f.totalQAR) || 0));
      if (f.kmPerLitre && f.kmPerLitre > 0) {
        b.kmLSum += f.kmPerLitre;
        b.count += 1;
      }
    });
    return Array.from(map.values())
      .map(b => ({
        month: b.month,
        litres: b.litres,
        spendQAR: b.spendQAR,
        avgKmPerL: b.count > 0 ? Math.round((b.kmLSum / b.count) * 100) / 100 : 0
      }))
      .sort((a, b) => a.month.localeCompare(b.month))
      .slice(-8);
  }, [filteredFuel]);

  // Needs Attention composite list
  const needsAttentionItems = useMemo(() => {
    const items: Array<{
      id: string;
      severity: 'critical' | 'warning' | 'info';
      badge: string;
      title: string;
      detail: string;
      tab: string;
      vehicleId?: string;
    }> = [];

    ruleEvalSummary.attentionRules.forEach((r, i) => {
      items.push({
        id: `srv-rule-${r.vehicle.id}-${i}`,
        severity: r.status === 'Overdue' ? 'critical' : 'warning',
        badge: r.status === 'Overdue' ? 'Overdue Service' : 'Service Due',
        title: `${formatVehicleLabel(r.vehicle)} — ${r.ruleName}`,
        detail: r.reason,
        tab: 'service',
        vehicleId: r.vehicle.id
      });
    });

    docSummary.attentionDocs.forEach((d, i) => {
      items.push({
        id: `doc-${d.vehicle.id}-${i}`,
        severity: d.status === 'Expired' ? 'critical' : 'warning',
        badge: d.status === 'Expired' ? 'Expired Document' : 'Doc Expiring',
        title: `${formatVehicleLabel(d.vehicle)} — ${d.docType}`,
        detail: d.daysLeft !== null ? (d.daysLeft < 0 ? `Expired ${Math.abs(d.daysLeft)}d ago` : `Expires in ${d.daysLeft}d`) : 'Check expiry date',
        tab: 'documents',
        vehicleId: d.vehicle.id
      });
    });

    openAccidents.forEach(a => {
      const v = vehicles.find(x => x.id === a.vehicleId);
      items.push({
        id: `acc-${a.id}`,
        severity: a.severity === 'Major' || a.severity === 'Total loss' ? 'critical' : 'warning',
        badge: `Open Case (${a.status})`,
        title: `${a.caseNumber} — ${formatVehicleLabel(v)}`,
        detail: `${a.severity} • Driver: ${a.driverName}`,
        tab: 'accidents',
        vehicleId: a.vehicleId
      });
    });

    fleetServiceRecords
      .filter(s => vehicleIds.has(s.vehicleId) && s.status === 'In Workshop')
      .forEach(s => {
        const v = vehicles.find(x => x.id === s.vehicleId);
        items.push({
          id: `wrk-${s.id}`,
          severity: 'info',
          badge: 'In Workshop',
          title: `${s.serviceNumber || 'Service'} — ${formatVehicleLabel(v)}`,
          detail: `${s.workshopVendor} • Since ${s.inDate || s.scheduledDate}`,
          tab: 'service',
          vehicleId: s.vehicleId
        });
      });

    // High-cost vehicles (> 8000 QAR running cost or > 1.5 QAR/km)
    vehicleTCOs
      .filter(t => t.totalRunningCostQAR >= 8000 || t.costPerKmQAR >= 1.5)
      .slice(0, 4)
      .forEach(t => {
        items.push({
          id: `cost-${t.vehicle.id}`,
          severity: 'info',
          badge: 'High Running Cost',
          title: formatVehicleLabel(t.vehicle),
          detail: `Running cost ${formatQAR(t.totalRunningCostQAR)} • ${t.costPerKmQAR > 0 ? `${t.costPerKmQAR.toFixed(2)} QAR/km` : 'Track odometer'}`,
          tab: 'costs',
          vehicleId: t.vehicle.id
        });
      });

    // Expiring part warranties / tyre & battery due
    fleetPartReplacements
      .filter(p => vehicleIds.has(p.vehicleId))
      .forEach(p => {
        const v = vehicles.find(x => x.id === p.vehicleId);
        const st = evaluatePartTracker(p, v, today);
        if (st.lifeStatus === 'Overdue' || st.lifeStatus === 'Due Soon') {
          items.push({
            id: `part-life-${p.id}`,
            severity: st.lifeStatus === 'Overdue' ? 'critical' : 'warning',
            badge: `${p.category} Life ${st.lifeStatus}`,
            title: `${formatVehicleLabel(v)} — ${p.partName} (${p.position || 'Unit'})`,
            detail: `${st.lifePctUsed ?? 100}% expected life used`,
            tab: 'parts',
            vehicleId: p.vehicleId
          });
        }
      });

    const rank = { critical: 0, warning: 1, info: 2 };
    return items.sort((a, b) => rank[a.severity] - rank[b.severity]);
  }, [ruleEvalSummary, docSummary, openAccidents, fleetServiceRecords, vehicleIds, vehicleTCOs, fleetPartReplacements, vehicles, today]);

  const resetFilters = () => {
    setVehicleFilter('ALL');
    setProjectFilter('ALL');
    setDepartmentFilter('ALL');
    setDriverFilter('ALL');
    setDateFrom('');
    setDateTo('');
  };

  return (
    <div className="space-y-5">
      {/* Multi-Filter Strip */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-200 uppercase tracking-wider">
            <Filter className="w-4 h-4 text-teal-400" />
            <span>Fleet Tracker Filters</span>
          </div>
          {(vehicleFilter !== 'ALL' || projectFilter !== 'ALL' || departmentFilter !== 'ALL' || driverFilter !== 'ALL' || dateFrom || dateTo) && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5">
          <select
            value={vehicleFilter}
            onChange={e => setVehicleFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
          >
            <option value="ALL">All Vehicles ({vehicles.length})</option>
            {vehicles.map(v => (
              <option key={v.id} value={v.id}>
                {formatVehicleLabel(v)}
              </option>
            ))}
          </select>
          <select
            value={projectFilter}
            onChange={e => setProjectFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
          >
            <option value="ALL">All Projects</option>
            {projectOptions.map(p => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <select
            value={departmentFilter}
            onChange={e => setDepartmentFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
          >
            <option value="ALL">All Departments</option>
            {departmentOptions.map(d => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <select
            value={driverFilter}
            onChange={e => setDriverFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
          >
            <option value="ALL">All Assigned Drivers</option>
            {driverOptions.map(d => (
              <option key={d.id} value={d.id}>{d.label}</option>
            ))}
          </select>
          <input
            type="date"
            value={dateFrom}
            onChange={e => setDateFrom(e.target.value)}
            aria-label="Date from"
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
          />
          <input
            type="date"
            value={dateTo}
            onChange={e => setDateTo(e.target.value)}
            aria-label="Date to"
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
          />
        </div>
      </div>

      {/* KPI Row 1: Fleet Status Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: 'Total Vehicles', val: filteredVehicles.length, sub: 'Company-Owned Fleet', icon: Truck, color: 'text-sky-400', border: 'border-slate-800' },
          { label: 'Available', val: statusCounts.Available, sub: 'Ready in Yard', icon: CheckCircle2, color: 'text-emerald-400', border: 'border-emerald-500/20' },
          { label: 'Issued / Active', val: statusCounts.Issued, sub: 'Assigned to Drivers', icon: UserCheck, color: 'text-teal-400', border: 'border-teal-500/20' },
          { label: 'Under Maintenance', val: statusCounts['Under Maintenance'], sub: 'In Workshop / Case', icon: Wrench, color: 'text-amber-400', border: 'border-amber-500/30' },
          { label: 'Retired', val: statusCounts.Retired, sub: 'Decommissioned', icon: Truck, color: 'text-slate-400', border: 'border-slate-800' }
        ].map((k, idx) => (
          <div key={idx} className={`bg-slate-900 border ${k.border} rounded-2xl p-4 flex items-start justify-between`}>
            <div>
              <div className="text-[11px] font-semibold text-slate-400 uppercase">{k.label}</div>
              <div className="text-2xl font-extrabold text-white font-mono tabular-nums mt-1">{k.val}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">{k.sub}</div>
            </div>
            <div className={`p-2 rounded-xl bg-slate-950 border border-slate-800 ${k.color}`}>
              <k.icon className="w-4 h-4" />
            </div>
          </div>
        ))}
      </div>

      {/* KPI Row 2: Compliance, Services, Accidents & Running Cost */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <button
          type="button"
          onClick={() => onNavigateTab?.('service')}
          className="text-left bg-slate-900 hover:bg-slate-900/70 border border-slate-800 hover:border-amber-500/40 rounded-2xl p-4 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase">Services Due (30d)</span>
            <CalendarClock className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-extrabold text-amber-300 font-mono tabular-nums mt-1">{ruleEvalSummary.due30}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Preventive window upcoming</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.('service')}
          className="text-left bg-slate-900 hover:bg-slate-900/70 border border-rose-500/30 rounded-2xl p-4 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase">Overdue Services</span>
            <AlertTriangle className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-extrabold text-rose-300 font-mono tabular-nums mt-1">{ruleEvalSummary.overdue}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Requires immediate workshop</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.('documents')}
          className="text-left bg-slate-900 hover:bg-slate-900/70 border border-slate-800 hover:border-amber-500/40 rounded-2xl p-4 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase">Docs Expiring (30/60d)</span>
            <FileWarning className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-extrabold text-white font-mono tabular-nums mt-1">
            <span className="text-rose-400">{docSummary.expired}</span>
            <span className="text-slate-600 mx-1">/</span>
            <span className="text-amber-300">{docSummary.exp30}</span>
            <span className="text-slate-600 mx-1">/</span>
            <span className="text-sky-300">{docSummary.exp60}</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">Expired / &le;30d / &le;60d</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.('accidents')}
          className="text-left bg-slate-900 hover:bg-slate-900/70 border border-slate-800 hover:border-rose-500/40 rounded-2xl p-4 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase">Open Accident Cases</span>
            <ShieldAlert className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-extrabold text-rose-300 font-mono tabular-nums mt-1">{openAccidents.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Reported / Investigation / Repair</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab?.('costs')}
          className="text-left bg-slate-900 hover:bg-slate-900/70 border border-teal-500/30 rounded-2xl p-4 cursor-pointer transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase">Running Cost (MTD / YTD)</span>
            <DollarSign className="w-4 h-4 text-teal-400" />
          </div>
          <div className="text-base font-extrabold text-teal-300 font-mono tabular-nums mt-1">
            {formatQAR(runningCosts.mtd)}
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
            YTD: {formatQAR(runningCosts.ytd)}
          </div>
        </button>
      </div>

      {/* Vehicle Status Board + Needs Attention Queue */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Status Board */}
        <div className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Truck className="w-4 h-4 text-teal-400" />
                <span>Vehicle Status Board</span>
              </h3>
              <p className="text-xs text-slate-400">Live operational availability, driver assignment & odometer</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab?.('register')}
              className="text-xs font-semibold text-teal-300 hover:text-teal-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Open Register</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="overflow-x-auto max-h-[340px]">
            <table className="w-full text-xs text-left">
              <thead className="sticky top-0 bg-slate-950 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="px-3 py-2">Plate / Vehicle</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Assigned Driver</th>
                  <th className="px-3 py-2">Project</th>
                  <th className="px-3 py-2 text-right">Odometer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredVehicles.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-slate-500">
                      No vehicles matched the selected filters.
                    </td>
                  </tr>
                ) : (
                  filteredVehicles.map(v => {
                    const badge =
                      v.status === 'Available'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : v.status === 'Issued'
                          ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                          : v.status === 'Under Maintenance'
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                            : 'bg-slate-700/40 text-slate-400 border-slate-700';
                    return (
                      <tr key={v.id} className="hover:bg-slate-800/40">
                        <td className="px-3 py-2">
                          <div className="font-semibold text-white">{v.plateNumber || v.assetCode}</div>
                          <div className="text-[11px] text-slate-400 truncate max-w-[190px]">{v.makeModel || v.name}</div>
                        </td>
                        <td className="px-3 py-2">
                          <span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${badge}`}>
                            {v.status}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-200">{v.assignedEmployeeName || 'Yard / Unassigned'}</td>
                        <td className="px-3 py-2 text-slate-400 truncate max-w-[140px]">{v.project || '—'}</td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-200">
                          {v.currentOdometerKm ? `${v.currentOdometerKm.toLocaleString()} km` : '—'}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Needs Attention */}
        <div className="lg:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <span>Needs Attention ({needsAttentionItems.length})</span>
              </h3>
              <p className="text-xs text-slate-400">Overdue services, expired docs, open cases & high-cost alerts</p>
            </div>
          </div>
          <div className="space-y-2 overflow-y-auto max-h-[340px] pr-1">
            {needsAttentionItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-emerald-300 bg-emerald-500/5 border border-emerald-500/20 rounded-xl">
                All tracked vehicles, documents, and schedules look healthy.
              </div>
            ) : (
              needsAttentionItems.map(item => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigateTab?.(item.tab, item.vehicleId)}
                  className="w-full text-left p-2.5 rounded-xl bg-slate-950/90 hover:bg-slate-800 border border-slate-800 flex items-start justify-between gap-2 cursor-pointer transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                          item.severity === 'critical'
                            ? 'bg-rose-500/20 text-rose-300'
                            : item.severity === 'warning'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-sky-500/20 text-sky-300'
                        }`}
                      >
                        {item.badge}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-white truncate">{item.title}</div>
                    <div className="text-[11px] text-slate-400 truncate">{item.detail}</div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-1" />
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Chart 1: Monthly Cost by Category */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-white">Monthly Cost by Category (QAR)</h3>
              <p className="text-xs text-slate-400">Service, parts, fuel, fines & net accidents</p>
            </div>
          </div>
          <div className="h-64">
            {monthlyCategoryChart.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No cost entries recorded yet for the selected filters.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlyCategoryChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="Fuel" stackId="a" fill="#14b8a6" />
                  <Bar dataKey="Service" stackId="a" fill="#38bdf8" />
                  <Bar dataKey="Parts" stackId="a" fill="#a855f7" />
                  <Bar dataKey="Fines" stackId="a" fill="#f59e0b" />
                  <Bar dataKey="Accidents" stackId="a" fill="#f43f5e" />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Chart 2: Running Cost per Vehicle */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-white">Running Cost per Vehicle (QAR)</h3>
            <p className="text-xs text-slate-400">Top vehicles by cumulative operating cost</p>
          </div>
          <div className="h-64">
            {costPerVehicleChart.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">No vehicle cost data.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={costPerVehicleChart} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis type="number" stroke="#94a3b8" fontSize={11} />
                  <YAxis dataKey="vehicle" type="category" stroke="#94a3b8" fontSize={11} width={90} />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                  <Bar dataKey="runningCost" name="Running Cost (QAR)" fill="#06b6d4" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Chart 3: Cost per km by Vehicle */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-white">Cost per km (QAR / km)</h3>
            <p className="text-xs text-slate-400">Unit distance running efficiency across tracked fleet</p>
          </div>
          <div className="h-64">
            {costPerVehicleChart.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">No distance cost data.</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={costPerVehicleChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="vehicle" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                  <Bar dataKey="costPerKm" name="QAR / km" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Chart 4: Fuel Consumption Trend */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Fuel className="w-4 h-4 text-teal-400" />
                <span>Fuel Consumption Trend</span>
              </h3>
              <p className="text-xs text-slate-400">Monthly fuel litres & average efficiency (km/L)</p>
            </div>
          </div>
          <div className="h-64">
            {fuelTrendChart.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-500">
                No fuel log entries recorded yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={fuelTrendChart}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="month" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area type="monotone" dataKey="litres" name="Litres" stroke="#14b8a6" fill="#14b8a6" fillOpacity={0.22} />
                  <Line type="monotone" dataKey="spendQAR" name="Fuel Spend (QAR)" stroke="#f59e0b" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
