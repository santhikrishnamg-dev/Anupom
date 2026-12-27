import React, { useState, useMemo } from 'react';
import {
  Wrench,
  CalendarClock,
  Plus,
  Play,
  CheckCircle2,
  XCircle,
  Edit3,
  X,
  Search,
  Printer,
  Download
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import { FleetAttachment, FleetServiceRecord, FleetServiceRule } from '../../types';
import { isVehicleAsset } from '../../utils/assetDepreciation';
import { downloadFleetCSV, evaluateServiceRule } from '../../utils/fleetUtils';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import {
  ConfirmDeleteButton,
  FleetAttachmentPicker,
  formatVehicleLabel,
  PrintA4ReportModal,
  ServiceStatusBadge
} from './FleetShared';

interface FleetServiceTabProps {
  canEdit: boolean;
  isAdmin: boolean;
  preselectedVehicleId?: string;
}

const RULE_CATEGORIES: FleetServiceRule['category'][] = [
  'Engine Oil',
  'Tyre Rotation',
  'Brake Check',
  'AC Service',
  'Battery Check',
  'Transmission',
  'Coolant',
  'General Inspection',
  'Other'
];

export const FleetServiceTab: React.FC<FleetServiceTabProps> = ({
  canEdit,
  isAdmin,
  preselectedVehicleId
}) => {
  const {
    assets,
    vendors,
    company,
    currentUser,
    fleetServiceRules,
    addFleetServiceRule,
    updateFleetServiceRule,
    deleteFleetServiceRule,
    fleetServiceRecords,
    addFleetServiceRecord,
    updateFleetServiceRecord,
    startFleetServiceWorkshop,
    completeFleetServiceRecord,
    deleteFleetServiceRecord
  } = useHR();

  const today = getQatarTodayISO();
  const vehicles = useMemo(() => assets.filter(isVehicleAsset), [assets]);
  const vehicleMap = useMemo(() => new Map(vehicles.map(v => [v.id, v])), [vehicles]);

  const [subView, setSubView] = useState<'requests' | 'rules'>('requests');
  const [vehicleFilter, setVehicleFilter] = useState<string>(preselectedVehicleId || 'ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [showPrint, setShowPrint] = useState(false);

  // Rule Modal State
  const [ruleModalOpen, setRuleModalOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [ruleForm, setRuleForm] = useState({
    vehicleId: vehicles[0]?.id || '',
    ruleName: 'Engine Oil + Oil Filter Service',
    category: 'Engine Oil' as FleetServiceRule['category'],
    intervalKm: '5000',
    intervalMonths: '3',
    dueSoonKmThreshold: '500',
    dueSoonDaysThreshold: '14',
    lastServiceDate: today,
    lastServiceOdometerKm: '',
    isActive: true,
    notes: ''
  });

  // Service Request Modal State
  const [srvModalOpen, setSrvModalOpen] = useState(false);
  const [editingSrvId, setEditingSrvId] = useState<string | null>(null);
  const [srvForm, setSrvForm] = useState({
    vehicleId: vehicles[0]?.id || '',
    ruleId: '',
    serviceType: 'Preventive' as FleetServiceRecord['serviceType'],
    status: 'Scheduled' as FleetServiceRecord['status'],
    requestedBy: currentUser?.name || '',
    workshopVendor: vendors[0]?.name || '',
    scheduledDate: today,
    inDate: '',
    outDate: '',
    odometerInKm: '',
    odometerOutKm: '',
    workDescription: '',
    labourCostQAR: '0',
    partsCostQAR: '0',
    vatQAR: '0',
    invoiceNumber: '',
    approvedBy: '',
    notes: '',
    attachments: [] as FleetAttachment[]
  });

  // Complete Workshop Modal State
  const [completeModalSrv, setCompleteModalSrv] = useState<FleetServiceRecord | null>(null);
  const [completeForm, setCompleteForm] = useState({
    outDate: today,
    odometerOutKm: '',
    labourCostQAR: '0',
    partsCostQAR: '0',
    vatQAR: '0',
    invoiceNumber: '',
    approvedBy: currentUser?.name || '',
    workDescription: '',
    notes: '',
    attachments: [] as FleetAttachment[]
  });

  const evaluatedRules = useMemo(() => {
    return fleetServiceRules
      .filter(r => vehicleFilter === 'ALL' || r.vehicleId === vehicleFilter)
      .filter(r => {
        if (!search.trim()) return true;
        const v = vehicleMap.get(r.vehicleId);
        const q = search.toLowerCase();
        return (
          r.ruleName.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q) ||
          formatVehicleLabel(v).toLowerCase().includes(q)
        );
      })
      .map(r => evaluateServiceRule(r, vehicleMap.get(r.vehicleId), today))
      .sort((a, b) => {
        const rank = { Overdue: 0, 'Due Soon': 1, OK: 2 };
        return rank[a.status] - rank[b.status];
      });
  }, [fleetServiceRules, vehicleFilter, search, vehicleMap, today]);

  const filteredServices = useMemo(() => {
    return fleetServiceRecords
      .filter(s => vehicleFilter === 'ALL' || s.vehicleId === vehicleFilter)
      .filter(s => statusFilter === 'ALL' || s.status === statusFilter)
      .filter(s => {
        if (!search.trim()) return true;
        const v = vehicleMap.get(s.vehicleId);
        const q = search.toLowerCase();
        return (
          (s.serviceNumber || '').toLowerCase().includes(q) ||
          s.workshopVendor.toLowerCase().includes(q) ||
          s.workDescription.toLowerCase().includes(q) ||
          (s.invoiceNumber || '').toLowerCase().includes(q) ||
          formatVehicleLabel(v).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.scheduledDate || b.createdAt).localeCompare(a.scheduledDate || a.createdAt));
  }, [fleetServiceRecords, vehicleFilter, statusFilter, search, vehicleMap]);

  const openNewRuleModal = (presetVehicleId?: string) => {
    const vId = presetVehicleId || (vehicleFilter !== 'ALL' ? vehicleFilter : vehicles[0]?.id || '');
    const v = vehicleMap.get(vId);
    setEditingRuleId(null);
    setRuleForm({
      vehicleId: vId,
      ruleName: 'Engine Oil + Oil Filter Service',
      category: 'Engine Oil',
      intervalKm: '5000',
      intervalMonths: '3',
      dueSoonKmThreshold: '500',
      dueSoonDaysThreshold: '14',
      lastServiceDate: today,
      lastServiceOdometerKm: String(v?.currentOdometerKm || 0),
      isActive: true,
      notes: ''
    });
    setRuleModalOpen(true);
  };

  const openEditRuleModal = (rule: FleetServiceRule) => {
    setEditingRuleId(rule.id);
    setRuleForm({
      vehicleId: rule.vehicleId,
      ruleName: rule.ruleName,
      category: rule.category,
      intervalKm: rule.intervalKm !== undefined ? String(rule.intervalKm) : '',
      intervalMonths: rule.intervalMonths !== undefined ? String(rule.intervalMonths) : '',
      dueSoonKmThreshold: String(rule.dueSoonKmThreshold ?? 500),
      dueSoonDaysThreshold: String(rule.dueSoonDaysThreshold ?? 14),
      lastServiceDate: rule.lastServiceDate || '',
      lastServiceOdometerKm: rule.lastServiceOdometerKm !== undefined ? String(rule.lastServiceOdometerKm) : '',
      isActive: rule.isActive,
      notes: rule.notes || ''
    });
    setRuleModalOpen(true);
  };

  const handleSaveRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ruleForm.vehicleId || !ruleForm.ruleName.trim()) return;
    const payload = {
      vehicleId: ruleForm.vehicleId,
      ruleName: ruleForm.ruleName.trim(),
      category: ruleForm.category,
      intervalKm: ruleForm.intervalKm ? Number(ruleForm.intervalKm) : undefined,
      intervalMonths: ruleForm.intervalMonths ? Number(ruleForm.intervalMonths) : undefined,
      dueSoonKmThreshold: ruleForm.dueSoonKmThreshold ? Number(ruleForm.dueSoonKmThreshold) : 500,
      dueSoonDaysThreshold: ruleForm.dueSoonDaysThreshold ? Number(ruleForm.dueSoonDaysThreshold) : 14,
      lastServiceDate: ruleForm.lastServiceDate || undefined,
      lastServiceOdometerKm: ruleForm.lastServiceOdometerKm !== '' ? Number(ruleForm.lastServiceOdometerKm) : undefined,
      isActive: ruleForm.isActive,
      notes: ruleForm.notes.trim() || undefined
    };
    if (editingRuleId) {
      updateFleetServiceRule(editingRuleId, payload);
    } else {
      addFleetServiceRule(payload);
    }
    setRuleModalOpen(false);
  };

  const openNewServiceModal = (presetRule?: FleetServiceRule) => {
    const vId = presetRule?.vehicleId || (vehicleFilter !== 'ALL' ? vehicleFilter : vehicles[0]?.id || '');
    const v = vehicleMap.get(vId);
    setEditingSrvId(null);
    setSrvForm({
      vehicleId: vId,
      ruleId: presetRule?.id || '',
      serviceType: 'Preventive',
      status: 'Scheduled',
      requestedBy: currentUser?.name || 'Fleet Coordinator',
      workshopVendor: vendors.find(ven => ven.category === 'Equipment & Vehicles')?.name || vendors[0]?.name || '',
      scheduledDate: today,
      inDate: '',
      outDate: '',
      odometerInKm: String(v?.currentOdometerKm || 0),
      odometerOutKm: '',
      workDescription: presetRule ? `${presetRule.ruleName} (${presetRule.category})` : '',
      labourCostQAR: '0',
      partsCostQAR: '0',
      vatQAR: '0',
      invoiceNumber: '',
      approvedBy: '',
      notes: '',
      attachments: []
    });
    setSrvModalOpen(true);
  };

  const openEditServiceModal = (srv: FleetServiceRecord) => {
    setEditingSrvId(srv.id);
    setSrvForm({
      vehicleId: srv.vehicleId,
      ruleId: srv.ruleId || '',
      serviceType: srv.serviceType,
      status: srv.status,
      requestedBy: srv.requestedBy,
      workshopVendor: srv.workshopVendor,
      scheduledDate: srv.scheduledDate,
      inDate: srv.inDate || '',
      outDate: srv.outDate || '',
      odometerInKm: srv.odometerInKm !== undefined ? String(srv.odometerInKm) : '',
      odometerOutKm: srv.odometerOutKm !== undefined ? String(srv.odometerOutKm) : '',
      workDescription: srv.workDescription,
      labourCostQAR: String(srv.labourCostQAR || 0),
      partsCostQAR: String(srv.partsCostQAR || 0),
      vatQAR: String(srv.vatQAR || 0),
      invoiceNumber: srv.invoiceNumber || '',
      approvedBy: srv.approvedBy || '',
      notes: srv.notes || '',
      attachments: srv.attachments || []
    });
    setSrvModalOpen(true);
  };

  const handleSaveService = (e: React.FormEvent) => {
    e.preventDefault();
    if (!srvForm.vehicleId || !srvForm.workDescription.trim()) return;
    const labour = Number(srvForm.labourCostQAR) || 0;
    const parts = Number(srvForm.partsCostQAR) || 0;
    const vat = Number(srvForm.vatQAR) || 0;
    const total = roundQAR(labour + parts + vat);

    const payload = {
      vehicleId: srvForm.vehicleId,
      ruleId: srvForm.ruleId || undefined,
      serviceType: srvForm.serviceType,
      status: srvForm.status,
      requestedBy: srvForm.requestedBy.trim() || currentUser?.name || 'Fleet Officer',
      workshopVendor: srvForm.workshopVendor.trim() || 'External Workshop',
      scheduledDate: srvForm.scheduledDate || today,
      inDate: srvForm.inDate || undefined,
      outDate: srvForm.outDate || undefined,
      odometerInKm: srvForm.odometerInKm !== '' ? Number(srvForm.odometerInKm) : undefined,
      odometerOutKm: srvForm.odometerOutKm !== '' ? Number(srvForm.odometerOutKm) : undefined,
      workDescription: srvForm.workDescription.trim(),
      labourCostQAR: labour,
      partsCostQAR: parts,
      vatQAR: vat,
      totalCostQAR: total,
      invoiceNumber: srvForm.invoiceNumber.trim() || undefined,
      approvedBy: srvForm.approvedBy.trim() || undefined,
      notes: srvForm.notes.trim() || undefined,
      attachments: srvForm.attachments
    };

    if (editingSrvId) {
      updateFleetServiceRecord(editingSrvId, payload);
    } else {
      addFleetServiceRecord(payload);
    }
    setSrvModalOpen(false);
  };

  const openCompleteModal = (srv: FleetServiceRecord) => {
    const v = vehicleMap.get(srv.vehicleId);
    setCompleteModalSrv(srv);
    setCompleteForm({
      outDate: today,
      odometerOutKm: String(srv.odometerOutKm ?? srv.odometerInKm ?? v?.currentOdometerKm ?? 0),
      labourCostQAR: String(srv.labourCostQAR || 0),
      partsCostQAR: String(srv.partsCostQAR || 0),
      vatQAR: String(srv.vatQAR || 0),
      invoiceNumber: srv.invoiceNumber || '',
      approvedBy: srv.approvedBy || currentUser?.name || '',
      workDescription: srv.workDescription,
      notes: srv.notes || '',
      attachments: srv.attachments || []
    });
  };

  const handleCompleteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!completeModalSrv) return;
    const labour = Number(completeForm.labourCostQAR) || 0;
    const parts = Number(completeForm.partsCostQAR) || 0;
    const vat = Number(completeForm.vatQAR) || 0;
    completeFleetServiceRecord(completeModalSrv.id, {
      outDate: completeForm.outDate || today,
      odometerOutKm: completeForm.odometerOutKm !== '' ? Number(completeForm.odometerOutKm) : undefined,
      labourCostQAR: labour,
      partsCostQAR: parts,
      vatQAR: vat,
      totalCostQAR: roundQAR(labour + parts + vat),
      invoiceNumber: completeForm.invoiceNumber.trim() || undefined,
      approvedBy: completeForm.approvedBy.trim() || undefined,
      workDescription: completeForm.workDescription.trim(),
      notes: completeForm.notes.trim() || undefined,
      attachments: completeForm.attachments,
      logToMaintenance: true
    });
    setCompleteModalSrv(null);
  };

  const exportCsv = () => {
    if (subView === 'rules') {
      downloadFleetCSV(
        `fleet_service_due_${today}`,
        ['Vehicle', 'Plate', 'Rule', 'Category', 'Interval Km', 'Interval Months', 'Last Service Date', 'Last Odo Km', 'Next Due Date', 'Next Due Odo Km', 'Status', 'Reason'],
        evaluatedRules.map(ev => {
          const v = vehicleMap.get(ev.rule.vehicleId);
          return [
            v?.makeModel || v?.name || '',
            v?.plateNumber || v?.assetCode || '',
            ev.rule.ruleName,
            ev.rule.category,
            ev.rule.intervalKm ?? '',
            ev.rule.intervalMonths ?? '',
            ev.rule.lastServiceDate ?? '',
            ev.rule.lastServiceOdometerKm ?? '',
            ev.rule.nextDueDate ?? '',
            ev.rule.nextDueOdometerKm ?? '',
            ev.status,
            ev.reason
          ];
        })
      );
    } else {
      downloadFleetCSV(
        `fleet_service_requests_${today}`,
        ['Service No', 'Vehicle', 'Type', 'Status', 'Workshop', 'Scheduled', 'In Date', 'Out Date', 'Downtime Days', 'Odo In', 'Odo Out', 'Total QAR', 'Invoice'],
        filteredServices.map(s => {
          const v = vehicleMap.get(s.vehicleId);
          return [
            s.serviceNumber || s.id,
            formatVehicleLabel(v),
            s.serviceType,
            s.status,
            s.workshopVendor,
            s.scheduledDate,
            s.inDate || '',
            s.outDate || '',
            s.downtimeDays ?? '',
            s.odometerInKm ?? '',
            s.odometerOutKm ?? '',
            s.totalCostQAR,
            s.invoiceNumber || ''
          ];
        })
      );
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Controls */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubView('requests')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              subView === 'requests'
                ? 'bg-teal-600 text-white'
                : 'bg-slate-950 text-slate-300 border border-slate-800 hover:bg-slate-800'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>Service & Workshop Jobs ({fleetServiceRecords.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('rules')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              subView === 'rules'
                ? 'bg-teal-600 text-white'
                : 'bg-slate-950 text-slate-300 border border-slate-800 hover:bg-slate-800'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Preventive Schedule Rules ({fleetServiceRules.length})</span>
          </button>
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
            <>
              <button
                type="button"
                onClick={() => openNewRuleModal()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/40 text-xs font-bold text-sky-300 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Schedule Rule</span>
              </button>
              <button
                type="button"
                onClick={() => openNewServiceModal()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-bold text-white cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New Service Request</span>
              </button>
            </>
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
            placeholder="Search service #, vendor, plate, rule..."
            className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-teal-400"
          />
        </div>
        <select
          value={vehicleFilter}
          onChange={e => setVehicleFilter(e.target.value)}
          className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
        >
          <option value="ALL">All Vehicles ({vehicles.length})</option>
          {vehicles.map(v => (
            <option key={v.id} value={v.id}>{formatVehicleLabel(v)}</option>
          ))}
        </select>
        {subView === 'requests' && (
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
          >
            <option value="ALL">All Workflow Statuses</option>
            <option value="Scheduled">Scheduled</option>
            <option value="In Workshop">In Workshop</option>
            <option value="Completed">Completed</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        )}
      </div>

      {/* Subview: Service Requests & Workshop Workflow */}
      {subView === 'requests' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="px-3.5 py-3">Service # / Date</th>
                  <th className="px-3.5 py-3">Vehicle</th>
                  <th className="px-3.5 py-3">Type & Scope</th>
                  <th className="px-3.5 py-3">Workshop / Vendor</th>
                  <th className="px-3.5 py-3">Odo & Downtime</th>
                  <th className="px-3.5 py-3 text-right">Total (QAR)</th>
                  <th className="px-3.5 py-3">Status</th>
                  <th className="px-3.5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredServices.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                      No service requests recorded yet. Click "New Service Request" to schedule preventive or workshop maintenance.
                    </td>
                  </tr>
                ) : (
                  filteredServices.map(srv => {
                    const v = vehicleMap.get(srv.vehicleId);
                    const statusStyle =
                      srv.status === 'Completed'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : srv.status === 'In Workshop'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : srv.status === 'Scheduled'
                            ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                            : 'bg-slate-700/40 text-slate-400 border-slate-700';
                    return (
                      <tr key={srv.id} className="hover:bg-slate-800/40">
                        <td className="px-3.5 py-3">
                          <div className="font-bold text-white font-mono">{srv.serviceNumber || 'SRV'}</div>
                          <div className="text-[11px] text-slate-400">Sched: {srv.scheduledDate}</div>
                          {srv.invoiceNumber && <div className="text-[10px] text-teal-400">Inv: {srv.invoiceNumber}</div>}
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="font-semibold text-white">{v?.plateNumber || v?.assetCode || 'Vehicle'}</div>
                          <div className="text-[11px] text-slate-400">{v?.makeModel || v?.name}</div>
                        </td>
                        <td className="px-3.5 py-3 max-w-[240px]">
                          <span className="inline-block px-1.5 py-0.5 rounded bg-slate-800 text-[10px] font-semibold text-slate-200 mb-1">
                            {srv.serviceType}
                          </span>
                          <div className="text-slate-200 line-clamp-2">{srv.workDescription}</div>
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="text-slate-200">{srv.workshopVendor}</div>
                          <div className="text-[11px] text-slate-500">Req: {srv.requestedBy}</div>
                        </td>
                        <td className="px-3.5 py-3 font-mono tabular-nums text-[11px]">
                          <div>In: {srv.odometerInKm !== undefined ? `${srv.odometerInKm.toLocaleString()} km` : '—'}</div>
                          <div>Out: {srv.odometerOutKm !== undefined ? `${srv.odometerOutKm.toLocaleString()} km` : '—'}</div>
                          {srv.downtimeDays !== undefined && (
                            <div className="text-amber-300">{srv.downtimeDays}d downtime</div>
                          )}
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono tabular-nums font-bold text-white">
                          {formatQAR(srv.totalCostQAR)}
                        </td>
                        <td className="px-3.5 py-3">
                          <span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${statusStyle}`}>
                            {srv.status}
                          </span>
                        </td>
                        <td className="px-3.5 py-3 text-right">
                          <div className="inline-flex items-center gap-1 justify-end">
                            {canEdit && srv.status === 'Scheduled' && (
                              <button
                                type="button"
                                onClick={() => startFleetServiceWorkshop(srv.id)}
                                title="Send Vehicle to Workshop (sets Under Maintenance)"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-[11px] font-semibold cursor-pointer"
                              >
                                <Play className="w-3 h-3" />
                                <span>Start</span>
                              </button>
                            )}
                            {canEdit && (srv.status === 'Scheduled' || srv.status === 'In Workshop') && (
                              <button
                                type="button"
                                onClick={() => openCompleteModal(srv)}
                                title="Complete Service & Restore Vehicle"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold cursor-pointer"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Complete</span>
                              </button>
                            )}
                            {canEdit && srv.status === 'Scheduled' && (
                              <button
                                type="button"
                                onClick={() => updateFleetServiceRecord(srv.id, { status: 'Cancelled' })}
                                title="Cancel Request"
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditServiceModal(srv)}
                                title="Edit service record"
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && (
                              <ConfirmDeleteButton onConfirm={() => deleteFleetServiceRecord(srv.id)} />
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
      )}

      {/* Subview: Preventive Service Rules */}
      {subView === 'rules' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="px-3.5 py-3">Vehicle</th>
                  <th className="px-3.5 py-3">Service Rule / Interval</th>
                  <th className="px-3.5 py-3">Last Completed</th>
                  <th className="px-3.5 py-3">Next Due</th>
                  <th className="px-3.5 py-3">Status & Trigger</th>
                  <th className="px-3.5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {evaluatedRules.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                      No preventive service schedules configured yet. Click "Add Schedule Rule" to set km/month templates.
                    </td>
                  </tr>
                ) : (
                  evaluatedRules.map(({ rule, status, reason }) => {
                    const v = vehicleMap.get(rule.vehicleId);
                    return (
                      <tr key={rule.id} className="hover:bg-slate-800/40">
                        <td className="px-3.5 py-3">
                          <div className="font-semibold text-white">{v?.plateNumber || v?.assetCode || 'Vehicle'}</div>
                          <div className="text-[11px] text-slate-400">
                            Cur Odo: {v?.currentOdometerKm ? `${v.currentOdometerKm.toLocaleString()} km` : '—'}
                          </div>
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="font-semibold text-white">{rule.ruleName}</div>
                          <div className="text-[11px] text-slate-400">
                            {rule.category} • Every {rule.intervalKm ? `${rule.intervalKm.toLocaleString()} km` : ''}{' '}
                            {rule.intervalKm && rule.intervalMonths ? 'or ' : ''}
                            {rule.intervalMonths ? `${rule.intervalMonths} months` : ''}
                          </div>
                        </td>
                        <td className="px-3.5 py-3 font-mono text-[11px] text-slate-300">
                          <div>Date: {rule.lastServiceDate || '—'}</div>
                          <div>Odo: {rule.lastServiceOdometerKm !== undefined ? `${rule.lastServiceOdometerKm.toLocaleString()} km` : '—'}</div>
                        </td>
                        <td className="px-3.5 py-3 font-mono text-[11px] text-slate-200">
                          <div>Date: {rule.nextDueDate || '—'}</div>
                          <div>Odo: {rule.nextDueOdometerKm !== undefined ? `${rule.nextDueOdometerKm.toLocaleString()} km` : '—'}</div>
                        </td>
                        <td className="px-3.5 py-3">
                          <ServiceStatusBadge status={status} reason={reason} />
                          <div className="text-[11px] text-slate-400 mt-1">{reason}</div>
                        </td>
                        <td className="px-3.5 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openNewServiceModal(rule)}
                                className="px-2 py-1 rounded-lg bg-teal-600/20 hover:bg-teal-600/30 border border-teal-500/30 text-teal-300 text-[11px] font-semibold cursor-pointer"
                              >
                                Schedule Job
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditRuleModal(rule)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && (
                              <ConfirmDeleteButton onConfirm={() => deleteFleetServiceRule(rule.id)} />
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
      )}

      {/* Rule Modal */}
      {ruleModalOpen && (
        <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveRule}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white">
                {editingRuleId ? 'Edit Preventive Service Rule' : 'New Preventive Service Rule'}
              </h3>
              <button type="button" onClick={() => setRuleModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1 font-semibold">Vehicle *</label>
                <select
                  required
                  value={ruleForm.vehicleId}
                  onChange={e => {
                    const v = vehicleMap.get(e.target.value);
                    setRuleForm(prev => ({
                      ...prev,
                      vehicleId: e.target.value,
                      lastServiceOdometerKm: prev.lastServiceOdometerKm || String(v?.currentOdometerKm || 0)
                    }));
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  {vehicles.map(v => (
                    <option key={v.id} value={v.id}>{formatVehicleLabel(v)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Rule Title *</label>
                <input
                  required
                  type="text"
                  value={ruleForm.ruleName}
                  onChange={e => setRuleForm(p => ({ ...p, ruleName: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Category</label>
                <select
                  value={ruleForm.category}
                  onChange={e => setRuleForm(p => ({ ...p, category: e.target.value as FleetServiceRule['category'] }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  {RULE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Interval (km)</label>
                <input
                  type="number"
                  min={0}
                  value={ruleForm.intervalKm}
                  onChange={e => setRuleForm(p => ({ ...p, intervalKm: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Interval (Months)</label>
                <input
                  type="number"
                  min={0}
                  value={ruleForm.intervalMonths}
                  onChange={e => setRuleForm(p => ({ ...p, intervalMonths: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Due Soon Alert (km before)</label>
                <input
                  type="number"
                  min={0}
                  value={ruleForm.dueSoonKmThreshold}
                  onChange={e => setRuleForm(p => ({ ...p, dueSoonKmThreshold: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Due Soon Alert (days before)</label>
                <input
                  type="number"
                  min={0}
                  value={ruleForm.dueSoonDaysThreshold}
                  onChange={e => setRuleForm(p => ({ ...p, dueSoonDaysThreshold: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Last Service Date</label>
                <input
                  type="date"
                  value={ruleForm.lastServiceDate}
                  onChange={e => setRuleForm(p => ({ ...p, lastServiceDate: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Last Service Odometer (km)</label>
                <input
                  type="number"
                  min={0}
                  value={ruleForm.lastServiceOdometerKm}
                  onChange={e => setRuleForm(p => ({ ...p, lastServiceOdometerKm: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1 font-semibold">Notes</label>
                <textarea
                  rows={2}
                  value={ruleForm.notes}
                  onChange={e => setRuleForm(p => ({ ...p, notes: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setRuleModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-bold text-white cursor-pointer"
              >
                {editingRuleId ? 'Save Rule' : 'Create Rule'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Service Request Modal */}
      {srvModalOpen && (
        <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveService}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white">
                {editingSrvId ? 'Edit Service Request' : 'New Vehicle Service Request'}
              </h3>
              <button type="button" onClick={() => setSrvModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Vehicle *</label>
                <select
                  required
                  value={srvForm.vehicleId}
                  onChange={e => {
                    const v = vehicleMap.get(e.target.value);
                    setSrvForm(p => ({ ...p, vehicleId: e.target.value, odometerInKm: String(v?.currentOdometerKm || 0) }));
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  {vehicles.map(v => <option key={v.id} value={v.id}>{formatVehicleLabel(v)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Linked Schedule Rule (Optional)</label>
                <select
                  value={srvForm.ruleId}
                  onChange={e => setSrvForm(p => ({ ...p, ruleId: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  <option value="">— Standalone / Ad-hoc —</option>
                  {fleetServiceRules
                    .filter(r => r.vehicleId === srvForm.vehicleId)
                    .map(r => <option key={r.id} value={r.id}>{r.ruleName}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Service Type</label>
                <select
                  value={srvForm.serviceType}
                  onChange={e => setSrvForm(p => ({ ...p, serviceType: e.target.value as FleetServiceRecord['serviceType'] }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  <option value="Preventive">Preventive</option>
                  <option value="Corrective">Corrective</option>
                  <option value="Breakdown">Breakdown</option>
                  <option value="Inspection">Inspection</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Workflow Status</label>
                <select
                  value={srvForm.status}
                  onChange={e => setSrvForm(p => ({ ...p, status: e.target.value as FleetServiceRecord['status'] }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  <option value="Scheduled">Scheduled</option>
                  <option value="In Workshop">In Workshop (sets Under Maintenance)</option>
                  <option value="Completed">Completed</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Workshop / Vendor *</label>
                <input
                  required
                  list="fleet-vendors-list"
                  value={srvForm.workshopVendor}
                  onChange={e => setSrvForm(p => ({ ...p, workshopVendor: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
                <datalist id="fleet-vendors-list">
                  {vendors.map(v => <option key={v.id} value={v.name} />)}
                </datalist>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Requested By</label>
                <input
                  type="text"
                  value={srvForm.requestedBy}
                  onChange={e => setSrvForm(p => ({ ...p, requestedBy: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Scheduled Date</label>
                <input
                  type="date"
                  value={srvForm.scheduledDate}
                  onChange={e => setSrvForm(p => ({ ...p, scheduledDate: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Odometer In (km)</label>
                <input
                  type="number"
                  min={0}
                  value={srvForm.odometerInKm}
                  onChange={e => setSrvForm(p => ({ ...p, odometerInKm: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1 font-semibold">Work Description *</label>
                <textarea
                  required
                  rows={2}
                  value={srvForm.workDescription}
                  onChange={e => setSrvForm(p => ({ ...p, workDescription: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Labour Cost (QAR)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={srvForm.labourCostQAR}
                  onChange={e => setSrvForm(p => ({ ...p, labourCostQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Parts Cost (QAR)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={srvForm.partsCostQAR}
                  onChange={e => setSrvForm(p => ({ ...p, partsCostQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">VAT / Misc (QAR)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={srvForm.vatQAR}
                  onChange={e => setSrvForm(p => ({ ...p, vatQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Invoice Number</label>
                <input
                  type="text"
                  value={srvForm.invoiceNumber}
                  onChange={e => setSrvForm(p => ({ ...p, invoiceNumber: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div className="sm:col-span-2">
                <FleetAttachmentPicker
                  attachments={srvForm.attachments}
                  onChange={atts => setSrvForm(p => ({ ...p, attachments: atts }))}
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-slate-800">
              <div className="text-xs font-bold text-teal-300 font-mono">
                Total Est/Actual: {formatQAR((Number(srvForm.labourCostQAR) || 0) + (Number(srvForm.partsCostQAR) || 0) + (Number(srvForm.vatQAR) || 0))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSrvModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-bold text-white cursor-pointer"
                >
                  {editingSrvId ? 'Save Changes' : 'Create Request'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Complete Workshop Job Modal */}
      {completeModalSrv && (
        <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCompleteSubmit}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">Complete Workshop Job — {completeModalSrv.serviceNumber}</h3>
                <p className="text-xs text-slate-400">
                  Updates vehicle odometer, advances service rule & restores vehicle availability
                </p>
              </div>
              <button type="button" onClick={() => setCompleteModalSrv(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Out Date *</label>
                <input
                  required
                  type="date"
                  value={completeForm.outDate}
                  onChange={e => setCompleteForm(p => ({ ...p, outDate: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Odometer Out (km) *</label>
                <input
                  required
                  type="number"
                  min={0}
                  value={completeForm.odometerOutKm}
                  onChange={e => setCompleteForm(p => ({ ...p, odometerOutKm: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Labour Cost (QAR)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={completeForm.labourCostQAR}
                  onChange={e => setCompleteForm(p => ({ ...p, labourCostQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Parts Cost (QAR)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={completeForm.partsCostQAR}
                  onChange={e => setCompleteForm(p => ({ ...p, partsCostQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">VAT / Misc (QAR)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={completeForm.vatQAR}
                  onChange={e => setCompleteForm(p => ({ ...p, vatQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Invoice Number</label>
                <input
                  type="text"
                  value={completeForm.invoiceNumber}
                  onChange={e => setCompleteForm(p => ({ ...p, invoiceNumber: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1 font-semibold">Approved By</label>
                <input
                  type="text"
                  value={completeForm.approvedBy}
                  onChange={e => setCompleteForm(p => ({ ...p, approvedBy: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div className="sm:col-span-2">
                <FleetAttachmentPicker
                  attachments={completeForm.attachments}
                  onChange={atts => setCompleteForm(p => ({ ...p, attachments: atts }))}
                />
              </div>
            </div>
            <div className="flex items-center justify-between pt-3 border-t border-slate-800">
              <div className="text-xs font-bold text-emerald-300 font-mono">
                Final Total: {formatQAR((Number(completeForm.labourCostQAR) || 0) + (Number(completeForm.partsCostQAR) || 0) + (Number(completeForm.vatQAR) || 0))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCompleteModalSrv(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white cursor-pointer"
                >
                  Complete & Release Vehicle
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      <PrintA4ReportModal
        open={showPrint}
        onClose={() => setShowPrint(false)}
        title={subView === 'rules' ? 'Fleet Preventive Service Due Report' : 'Fleet Service & Workshop Register'}
        company={company}
        columns={
          subView === 'rules'
            ? [
                { header: 'Vehicle' },
                { header: 'Rule / Category' },
                { header: 'Last Service' },
                { header: 'Next Due' },
                { header: 'Status' }
              ]
            : [
                { header: 'Service #' },
                { header: 'Vehicle' },
                { header: 'Type' },
                { header: 'Workshop' },
                { header: 'Dates (In / Out)' },
                { header: 'Total (QAR)', align: 'right' },
                { header: 'Status' }
              ]
        }
        rows={
          subView === 'rules'
            ? evaluatedRules.map(ev => [
                formatVehicleLabel(vehicleMap.get(ev.rule.vehicleId)),
                `${ev.rule.ruleName} (${ev.rule.category})`,
                `${ev.rule.lastServiceDate || '—'} @ ${ev.rule.lastServiceOdometerKm ?? '—'} km`,
                `${ev.rule.nextDueDate || '—'} @ ${ev.rule.nextDueOdometerKm ?? '—'} km`,
                `${ev.status} (${ev.reason})`
              ])
            : filteredServices.map(s => [
                s.serviceNumber || s.id,
                formatVehicleLabel(vehicleMap.get(s.vehicleId)),
                s.serviceType,
                s.workshopVendor,
                `${s.inDate || s.scheduledDate} → ${s.outDate || 'Open'}`,
                formatQAR(s.totalCostQAR),
                s.status
              ])
        }
      />
    </div>
  );
};
