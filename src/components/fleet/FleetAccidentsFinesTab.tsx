import React, { useState, useMemo } from 'react';
import {
  ShieldAlert,
  Receipt,
  Plus,
  Search,
  Edit3,
  Wrench,
  Printer,
  Download,
  UserCheck,
  CheckCircle2,
  AlertTriangle,
  X
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import {
  Employee,
  FleetAccidentCase,
  FleetAttachment,
  FleetFine
} from '../../types';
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

interface FleetAccidentsFinesTabProps {
  canEdit: boolean;
  isAdmin: boolean;
  preselectedVehicleId?: string;
}

export const FleetAccidentsFinesTab: React.FC<FleetAccidentsFinesTabProps> = ({
  canEdit,
  isAdmin,
  preselectedVehicleId
}) => {
  const {
    assets,
    employees,
    projects,
    itemIssuances,
    company,
    currentUser,
    fleetAccidentCases,
    addFleetAccidentCase,
    updateFleetAccidentCase,
    deleteFleetAccidentCase,
    fleetFines,
    addFleetFine,
    updateFleetFine,
    deleteFleetFine,
    addFleetServiceRecord
  } = useHR();

  const today = getQatarTodayISO();
  const vehicles = useMemo(() => assets.filter(isVehicleAsset), [assets]);
  const vehicleMap = useMemo(() => new Map(vehicles.map(v => [v.id, v])), [vehicles]);

  const [subView, setSubView] = useState<'accidents' | 'fines' | 'safety'>('accidents');
  const [vehicleFilter, setVehicleFilter] = useState<string>(preselectedVehicleId || 'ALL');
  const [search, setSearch] = useState('');
  const [showPrint, setShowPrint] = useState(false);

  // Accident Modal State
  const [accModalOpen, setAccModalOpen] = useState(false);
  const [editingAccId, setEditingAccId] = useState<string | null>(null);
  const [accForm, setAccForm] = useState({
    vehicleId: vehicles[0]?.id || '',
    driverEmployeeId: '',
    driverEmpNo: '',
    driverName: '',
    dateTime: `${today}T09:00`,
    location: '',
    project: '',
    description: '',
    severity: 'Minor' as FleetAccidentCase['severity'],
    injuries: false,
    injuryDetails: '',
    thirdPartyInvolved: false,
    thirdPartyDetails: '',
    policeReportNo: '',
    atFault: 'Under investigation' as FleetAccidentCase['atFault'],
    insuranceClaimNo: '',
    claimStatus: 'Not filed' as FleetAccidentCase['claimStatus'],
    estimatedDamageQAR: '0',
    actualRepairCostQAR: '0',
    insuranceRecoveryQAR: '0',
    deductibleQAR: '0',
    recoverableFromDriverQAR: '0',
    status: 'Reported' as FleetAccidentCase['status'],
    notes: '',
    attachments: [] as FleetAttachment[]
  });

  // Fine Modal State
  const [fineModalOpen, setFineModalOpen] = useState(false);
  const [editingFineId, setEditingFineId] = useState<string | null>(null);
  const [fineForm, setFineForm] = useState({
    vehicleId: vehicles[0]?.id || '',
    driverEmployeeId: '',
    driverEmpNo: '',
    driverName: '',
    resolvedSource: '',
    date: today,
    violation: '',
    fineNumber: '',
    authority: 'Qatar MOI Traffic Dept',
    fineType: 'Traffic Fine' as NonNullable<FleetFine['fineType']>,
    amountQAR: '500',
    paid: false,
    paymentDate: '',
    paidBy: '',
    deductFromSalaryFlag: false,
    notes: '',
    attachments: [] as FleetAttachment[]
  });

  const filteredAccidents = useMemo(() => {
    return fleetAccidentCases
      .filter(a => vehicleFilter === 'ALL' || a.vehicleId === vehicleFilter)
      .filter(a => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        const v = vehicleMap.get(a.vehicleId);
        return (
          a.caseNumber.toLowerCase().includes(q) ||
          a.driverName.toLowerCase().includes(q) ||
          (a.policeReportNo || '').toLowerCase().includes(q) ||
          a.location.toLowerCase().includes(q) ||
          formatVehicleLabel(v).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.dateTime || '').localeCompare(a.dateTime || ''));
  }, [fleetAccidentCases, vehicleFilter, search, vehicleMap]);

  const filteredFines = useMemo(() => {
    return fleetFines
      .filter(f => vehicleFilter === 'ALL' || f.vehicleId === vehicleFilter)
      .filter(f => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        const v = vehicleMap.get(f.vehicleId);
        return (
          f.driverName.toLowerCase().includes(q) ||
          f.violation.toLowerCase().includes(q) ||
          f.fineNumber.toLowerCase().includes(q) ||
          formatVehicleLabel(v).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [fleetFines, vehicleFilter, search, vehicleMap]);

  const driverSafetyRows = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        driverName: string;
        empNo?: string;
        accidentCount: number;
        atFaultCount: number;
        finesCount: number;
        unpaidFinesCount: number;
        totalFinesQAR: number;
        totalDamageQAR: number;
      }
    >();

    const touch = (empId?: string, empNo?: string, name?: string) => {
      const key = empId || empNo || (name || 'Unassigned').toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          key,
          driverName: name || 'Unassigned',
          empNo,
          accidentCount: 0,
          atFaultCount: 0,
          finesCount: 0,
          unpaidFinesCount: 0,
          totalFinesQAR: 0,
          totalDamageQAR: 0
        });
      }
      return map.get(key)!;
    };

    fleetAccidentCases.forEach(a => {
      if (vehicleFilter !== 'ALL' && a.vehicleId !== vehicleFilter) return;
      const row = touch(a.driverEmployeeId, a.driverEmpNo, a.driverName);
      row.accidentCount += 1;
      if (a.atFault === 'Yes') row.atFaultCount += 1;
      row.totalDamageQAR = roundQAR(row.totalDamageQAR + (Number(a.actualRepairCostQAR) || Number(a.estimatedDamageQAR) || 0));
    });

    fleetFines.forEach(f => {
      if (vehicleFilter !== 'ALL' && f.vehicleId !== vehicleFilter) return;
      const row = touch(f.driverEmployeeId, f.driverEmpNo, f.driverName);
      row.finesCount += 1;
      if (!f.paid) row.unpaidFinesCount += 1;
      row.totalFinesQAR = roundQAR(row.totalFinesQAR + (Number(f.amountQAR) || 0));
    });

    return Array.from(map.values()).sort(
      (a, b) => b.accidentCount + b.finesCount - (a.accidentCount + a.finesCount)
    );
  }, [fleetAccidentCases, fleetFines, vehicleFilter]);

  const openNewAccModal = () => {
    const vId = vehicleFilter !== 'ALL' ? vehicleFilter : vehicles[0]?.id || '';
    const v = vehicleMap.get(vId);
    const resolved = resolveDriverOnDate(v, today, itemIssuances);
    setEditingAccId(null);
    setAccForm({
      vehicleId: vId,
      driverEmployeeId: resolved.employeeId || '',
      driverEmpNo: resolved.empNo || '',
      driverName: resolved.name || '',
      dateTime: `${today}T09:00`,
      location: '',
      project: v?.project || '',
      description: '',
      severity: 'Minor',
      injuries: false,
      injuryDetails: '',
      thirdPartyInvolved: false,
      thirdPartyDetails: '',
      policeReportNo: '',
      atFault: 'Under investigation',
      insuranceClaimNo: '',
      claimStatus: 'Not filed',
      estimatedDamageQAR: '0',
      actualRepairCostQAR: '0',
      insuranceRecoveryQAR: '0',
      deductibleQAR: '0',
      recoverableFromDriverQAR: '0',
      status: 'Reported',
      notes: '',
      attachments: []
    });
    setAccModalOpen(true);
  };

  const openEditAccModal = (a: FleetAccidentCase) => {
    setEditingAccId(a.id);
    setAccForm({
      vehicleId: a.vehicleId,
      driverEmployeeId: a.driverEmployeeId || '',
      driverEmpNo: a.driverEmpNo || '',
      driverName: a.driverName,
      dateTime: a.dateTime,
      location: a.location,
      project: a.project || '',
      description: a.description,
      severity: a.severity,
      injuries: a.injuries,
      injuryDetails: a.injuryDetails || '',
      thirdPartyInvolved: a.thirdPartyInvolved,
      thirdPartyDetails: a.thirdPartyDetails || '',
      policeReportNo: a.policeReportNo || '',
      atFault: a.atFault,
      insuranceClaimNo: a.insuranceClaimNo || '',
      claimStatus: a.claimStatus,
      estimatedDamageQAR: String(a.estimatedDamageQAR || 0),
      actualRepairCostQAR: String(a.actualRepairCostQAR || 0),
      insuranceRecoveryQAR: String(a.insuranceRecoveryQAR || 0),
      deductibleQAR: String(a.deductibleQAR || 0),
      recoverableFromDriverQAR: String(a.recoverableFromDriverQAR || 0),
      status: a.status,
      notes: a.notes || '',
      attachments: a.attachments || []
    });
    setAccModalOpen(true);
  };

  const handleSaveAcc = (e: React.FormEvent) => {
    e.preventDefault();
    if (!accForm.vehicleId || !accForm.description.trim()) return;
    const payload = {
      vehicleId: accForm.vehicleId,
      driverEmployeeId: accForm.driverEmployeeId || undefined,
      driverEmpNo: accForm.driverEmpNo || undefined,
      driverName: accForm.driverName.trim() || 'Assigned Driver',
      dateTime: accForm.dateTime,
      location: accForm.location.trim() || 'Doha, Qatar',
      project: accForm.project.trim() || undefined,
      description: accForm.description.trim(),
      severity: accForm.severity,
      injuries: accForm.injuries,
      injuryDetails: accForm.injuryDetails.trim() || undefined,
      thirdPartyInvolved: accForm.thirdPartyInvolved,
      thirdPartyDetails: accForm.thirdPartyDetails.trim() || undefined,
      policeReportNo: accForm.policeReportNo.trim() || undefined,
      atFault: accForm.atFault,
      insuranceClaimNo: accForm.insuranceClaimNo.trim() || undefined,
      claimStatus: accForm.claimStatus,
      estimatedDamageQAR: Number(accForm.estimatedDamageQAR) || 0,
      actualRepairCostQAR: Number(accForm.actualRepairCostQAR) || 0,
      insuranceRecoveryQAR: Number(accForm.insuranceRecoveryQAR) || 0,
      deductibleQAR: Number(accForm.deductibleQAR) || 0,
      recoverableFromDriverQAR: Number(accForm.recoverableFromDriverQAR) || 0,
      status: accForm.status,
      notes: accForm.notes.trim() || undefined,
      attachments: accForm.attachments
    };
    if (editingAccId) {
      updateFleetAccidentCase(editingAccId, payload);
    } else {
      addFleetAccidentCase(payload);
    }
    setAccModalOpen(false);
  };

  const handleCreateRepairFromAccident = (acc: FleetAccidentCase) => {
    const v = vehicleMap.get(acc.vehicleId);
    const srv = addFleetServiceRecord({
      vehicleId: acc.vehicleId,
      accidentCaseId: acc.id,
      serviceType: 'Corrective',
      status: 'In Workshop',
      requestedBy: currentUser?.name || 'Fleet Officer',
      workshopVendor: 'Authorized Body & Paint Workshop',
      scheduledDate: today,
      inDate: today,
      odometerInKm: v?.currentOdometerKm,
      workDescription: `Accident Repair (${acc.caseNumber}): ${acc.description}`,
      labourCostQAR: 0,
      partsCostQAR: 0,
      vatQAR: 0,
      totalCostQAR: acc.estimatedDamageQAR || 0,
      notes: `Linked from Accident Case ${acc.caseNumber}`
    });
    updateFleetAccidentCase(acc.id, { linkedServiceId: srv.id, status: 'Repair In Progress' });
  };

  // Fines Helpers
  const autoResolveFineDriver = (vId: string, dStr: string) => {
    const v = vehicleMap.get(vId);
    const res = resolveDriverOnDate(v, dStr, itemIssuances);
    setFineForm(p => ({
      ...p,
      vehicleId: vId,
      date: dStr,
      driverEmployeeId: res.employeeId || '',
      driverEmpNo: res.empNo || '',
      driverName: res.name,
      resolvedSource: res.source === 'custody-history' ? 'Matched from Custody History' : res.source === 'current-assignee' ? 'Current Assignee' : 'Yard / Unassigned'
    }));
  };

  const openNewFineModal = () => {
    const vId = vehicleFilter !== 'ALL' ? vehicleFilter : vehicles[0]?.id || '';
    const v = vehicleMap.get(vId);
    const res = resolveDriverOnDate(v, today, itemIssuances);
    setEditingFineId(null);
    setFineForm({
      vehicleId: vId,
      driverEmployeeId: res.employeeId || '',
      driverEmpNo: res.empNo || '',
      driverName: res.name,
      resolvedSource: res.source === 'custody-history' ? 'Matched from Custody History' : res.source === 'current-assignee' ? 'Current Assignee' : 'Yard / Unassigned',
      date: today,
      violation: '',
      fineNumber: '',
      authority: 'Qatar MOI Traffic Dept',
      fineType: 'Traffic Fine',
      amountQAR: '500',
      paid: false,
      paymentDate: '',
      paidBy: '',
      deductFromSalaryFlag: false,
      notes: '',
      attachments: []
    });
    setFineModalOpen(true);
  };

  const openEditFineModal = (f: FleetFine) => {
    setEditingFineId(f.id);
    setFineForm({
      vehicleId: f.vehicleId,
      driverEmployeeId: f.driverEmployeeId || '',
      driverEmpNo: f.driverEmpNo || '',
      driverName: f.driverName,
      resolvedSource: 'Saved record',
      date: f.date,
      violation: f.violation,
      fineNumber: f.fineNumber,
      authority: f.authority || 'Qatar MOI Traffic Dept',
      fineType: f.fineType || 'Traffic Fine',
      amountQAR: String(f.amountQAR),
      paid: f.paid,
      paymentDate: f.paymentDate || '',
      paidBy: f.paidBy || '',
      deductFromSalaryFlag: f.deductFromSalaryFlag,
      notes: f.notes || '',
      attachments: f.attachments || []
    });
    setFineModalOpen(true);
  };

  const handleSaveFine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fineForm.vehicleId || !fineForm.violation.trim()) return;
    const payload = {
      vehicleId: fineForm.vehicleId,
      driverEmployeeId: fineForm.driverEmployeeId || undefined,
      driverEmpNo: fineForm.driverEmpNo || undefined,
      driverName: fineForm.driverName.trim() || 'Unassigned Driver',
      date: fineForm.date || today,
      violation: fineForm.violation.trim(),
      fineNumber: fineForm.fineNumber.trim() || `FIN-${Date.now().toString().slice(-6)}`,
      authority: fineForm.authority.trim() || undefined,
      fineType: fineForm.fineType,
      amountQAR: roundQAR(Number(fineForm.amountQAR) || 0),
      paid: fineForm.paid,
      paymentDate: fineForm.paid ? (fineForm.paymentDate || today) : undefined,
      paidBy: fineForm.paid ? (fineForm.paidBy.trim() || 'Company') : undefined,
      deductFromSalaryFlag: fineForm.deductFromSalaryFlag,
      notes: fineForm.notes.trim() || undefined,
      attachments: fineForm.attachments
    };
    if (editingFineId) {
      updateFleetFine(editingFineId, payload);
    } else {
      addFleetFine(payload);
    }
    setFineModalOpen(false);
  };

  const exportCsv = () => {
    if (subView === 'accidents') {
      downloadFleetCSV(
        `fleet_accident_register_${today}`,
        ['Case #', 'Date/Time', 'Vehicle', 'Driver', 'Location', 'Severity', 'Injuries', '3rd Party', 'Police Report', 'At Fault', 'Claim #', 'Claim Status', 'Est Damage QAR', 'Actual Repair QAR', 'Insurance Recovery QAR', 'Deductible QAR', 'Driver Recoverable QAR', 'Status'],
        filteredAccidents.map(a => [
          a.caseNumber,
          a.dateTime,
          formatVehicleLabel(vehicleMap.get(a.vehicleId)),
          a.driverName,
          a.location,
          a.severity,
          a.injuries ? 'Yes' : 'No',
          a.thirdPartyInvolved ? 'Yes' : 'No',
          a.policeReportNo || '',
          a.atFault,
          a.insuranceClaimNo || '',
          a.claimStatus,
          a.estimatedDamageQAR,
          a.actualRepairCostQAR,
          a.insuranceRecoveryQAR,
          a.deductibleQAR,
          a.recoverableFromDriverQAR,
          a.status
        ])
      );
    } else if (subView === 'fines') {
      downloadFleetCSV(
        `fleet_traffic_fines_${today}`,
        ['Date', 'Vehicle', 'Driver', 'Fine #', 'Type', 'Violation', 'Amount QAR', 'Paid', 'Payment Date', 'Deduct From Salary Flag'],
        filteredFines.map(f => [
          f.date,
          formatVehicleLabel(vehicleMap.get(f.vehicleId)),
          f.driverName,
          f.fineNumber,
          f.fineType || 'Traffic Fine',
          f.violation,
          f.amountQAR,
          f.paid ? 'Paid' : 'Unpaid',
          f.paymentDate || '',
          f.deductFromSalaryFlag ? 'Yes (Log Only)' : 'No'
        ])
      );
    } else {
      downloadFleetCSV(
        `fleet_driver_safety_${today}`,
        ['Driver', 'Emp No', 'Total Accidents', 'At-Fault', 'Total Fines', 'Unpaid Fines', 'Total Fines QAR', 'Total Accident Damage QAR'],
        driverSafetyRows.map(d => [
          d.driverName,
          d.empNo || '',
          d.accidentCount,
          d.atFaultCount,
          d.finesCount,
          d.unpaidFinesCount,
          d.totalFinesQAR,
          d.totalDamageQAR
        ])
      );
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSubView('accidents')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              subView === 'accidents' ? 'bg-rose-600 text-white' : 'bg-slate-950 text-slate-300 border border-slate-800'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>Accident Cases ({fleetAccidentCases.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('fines')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              subView === 'fines' ? 'bg-amber-600 text-white' : 'bg-slate-950 text-slate-300 border border-slate-800'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Traffic Fines & Tolls ({fleetFines.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('safety')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
              subView === 'safety' ? 'bg-teal-600 text-white' : 'bg-slate-950 text-slate-300 border border-slate-800'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" />
            <span>Driver Safety Record</span>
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
          {canEdit && subView !== 'fines' && (
            <button
              type="button"
              onClick={openNewAccModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Report Accident</span>
            </button>
          )}
          {canEdit && subView === 'fines' && (
            <button
              type="button"
              onClick={openNewFineModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-bold text-white cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log Traffic Fine</span>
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
            placeholder="Search case #, fine #, driver, MOI report #, plate..."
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

      {/* ACCIDENTS TABLE */}
      {subView === 'accidents' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="px-3.5 py-3">Case # / Date</th>
                  <th className="px-3.5 py-3">Vehicle & Driver</th>
                  <th className="px-3.5 py-3">Incident & MOI Report</th>
                  <th className="px-3.5 py-3">Insurance Claim</th>
                  <th className="px-3.5 py-3 text-right">Financials (QAR)</th>
                  <th className="px-3.5 py-3">Status</th>
                  <th className="px-3.5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {filteredAccidents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No accident or incident cases recorded.
                    </td>
                  </tr>
                ) : (
                  filteredAccidents.map(acc => {
                    const v = vehicleMap.get(acc.vehicleId);
                    const sevBadge =
                      acc.severity === 'Total loss' || acc.severity === 'Major'
                        ? 'bg-rose-500/20 text-rose-300'
                        : acc.severity === 'Moderate'
                          ? 'bg-amber-500/20 text-amber-300'
                          : 'bg-sky-500/15 text-sky-300';
                    const stBadge =
                      acc.status === 'Closed'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-amber-500/20 text-amber-300 border-amber-500/40';
                    return (
                      <tr key={acc.id} className="hover:bg-slate-800/40">
                        <td className="px-3.5 py-3">
                          <div className="font-mono font-bold text-white">{acc.caseNumber}</div>
                          <div className="text-[11px] text-slate-400">{acc.dateTime.replace('T', ' ')}</div>
                          <span className={`inline-block mt-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${sevBadge}`}>
                            {acc.severity}
                          </span>
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="font-semibold text-white">{v?.plateNumber || v?.assetCode}</div>
                          <div className="text-[11px] text-teal-300">Driver: {acc.driverName}</div>
                          <div className="text-[10px] text-slate-500">At-Fault: {acc.atFault}</div>
                        </td>
                        <td className="px-3.5 py-3 max-w-[230px]">
                          <div className="text-slate-200 line-clamp-2">{acc.description}</div>
                          <div className="text-[11px] text-slate-400 mt-0.5">{acc.location}</div>
                          {acc.policeReportNo && (
                            <div className="text-[10px] text-sky-300 font-mono">MOI: {acc.policeReportNo}</div>
                          )}
                        </td>
                        <td className="px-3.5 py-3">
                          <div className="font-semibold text-slate-200">{acc.claimStatus}</div>
                          {acc.insuranceClaimNo && (
                            <div className="text-[11px] text-slate-400 font-mono">{acc.insuranceClaimNo}</div>
                          )}
                        </td>
                        <td className="px-3.5 py-3 text-right font-mono tabular-nums text-[11px]">
                          <div className="text-white font-bold">
                            Repair: {formatQAR(acc.actualRepairCostQAR || acc.estimatedDamageQAR)}
                          </div>
                          <div className="text-emerald-300">Rec: {formatQAR(acc.insuranceRecoveryQAR)}</div>
                          {acc.recoverableFromDriverQAR > 0 && (
                            <div className="text-amber-300">Driver: {formatQAR(acc.recoverableFromDriverQAR)}</div>
                          )}
                        </td>
                        <td className="px-3.5 py-3">
                          <span className={`inline-flex px-2 py-0.5 rounded-md border text-[11px] font-semibold ${stBadge}`}>
                            {acc.status}
                          </span>
                        </td>
                        <td className="px-3.5 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            {canEdit && !acc.linkedServiceId && acc.status !== 'Closed' && (
                              <button
                                type="button"
                                onClick={() => handleCreateRepairFromAccident(acc)}
                                title="Create Workshop Repair Job"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-[11px] font-semibold cursor-pointer"
                              >
                                <Wrench className="w-3 h-3" />
                                <span>Repair Job</span>
                              </button>
                            )}
                            {canEdit && (
                              <button
                                type="button"
                                onClick={() => openEditAccModal(acc)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {isAdmin && (
                              <ConfirmDeleteButton onConfirm={() => deleteFleetAccidentCase(acc.id)} />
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

      {/* FINES TABLE */}
      {subView === 'fines' && (
        <div className="space-y-3">
          <div className="bg-amber-500/10 border border-amber-500/25 rounded-xl px-4 py-2.5 text-xs text-amber-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              <strong>Payroll Safeguard:</strong> Traffic fine "Deduct from Salary" is an audit log flag only and never automatically modifies monthly payroll deductions.
            </span>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
                  <tr>
                    <th className="px-3.5 py-3">Date & Fine #</th>
                    <th className="px-3.5 py-3">Vehicle & Resolved Driver</th>
                    <th className="px-3.5 py-3">Violation / Authority</th>
                    <th className="px-3.5 py-3 text-right">Amount (QAR)</th>
                    <th className="px-3.5 py-3">Payment & Salary Flag</th>
                    <th className="px-3.5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {filteredFines.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                        No traffic fines or toll charges recorded.
                      </td>
                    </tr>
                  ) : (
                    filteredFines.map(f => {
                      const v = vehicleMap.get(f.vehicleId);
                      return (
                        <tr key={f.id} className="hover:bg-slate-800/40">
                          <td className="px-3.5 py-3">
                            <div className="font-mono text-slate-300">{f.date}</div>
                            <div className="font-mono font-bold text-white">{f.fineNumber}</div>
                          </td>
                          <td className="px-3.5 py-3">
                            <div className="font-semibold text-white">{v?.plateNumber || v?.assetCode}</div>
                            <div className="text-[11px] text-teal-300">{f.driverName}</div>
                          </td>
                          <td className="px-3.5 py-3 max-w-[260px]">
                            <div className="text-slate-200">{f.violation}</div>
                            <div className="text-[11px] text-slate-400">
                              {f.fineType || 'Traffic Fine'} {f.authority ? `• ${f.authority}` : ''}
                            </div>
                          </td>
                          <td className="px-3.5 py-3 text-right font-mono tabular-nums font-bold text-white">
                            {formatQAR(f.amountQAR)}
                          </td>
                          <td className="px-3.5 py-3 space-y-1">
                            {f.paid ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Paid {f.paymentDate ? `(${f.paymentDate})` : ''}</span>
                              </span>
                            ) : (
                              <span className="inline-flex px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[11px] font-semibold">
                                Unpaid
                              </span>
                            )}
                            {f.deductFromSalaryFlag && (
                              <div className="text-[10px] text-amber-300 font-semibold">
                                Log: Flagged for Salary Recovery
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-3 text-right">
                            <div className="inline-flex items-center gap-1">
                              {canEdit && !f.paid && (
                                <button
                                  type="button"
                                  onClick={() => updateFleetFine(f.id, { paid: true, paymentDate: today, paidBy: currentUser?.name || 'Company' })}
                                  className="px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[11px] font-semibold cursor-pointer"
                                >
                                  Mark Paid
                                </button>
                              )}
                              {canEdit && (
                                <button
                                  type="button"
                                  onClick={() => openEditFineModal(f)}
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {isAdmin && (
                                <ConfirmDeleteButton onConfirm={() => deleteFleetFine(f.id)} />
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
        </div>
      )}

      {/* DRIVER SAFETY SCORECARD */}
      {subView === 'safety' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
                <tr>
                  <th className="px-4 py-3">Driver</th>
                  <th className="px-4 py-3 text-right">Total Accidents</th>
                  <th className="px-4 py-3 text-right">At-Fault Cases</th>
                  <th className="px-4 py-3 text-right">Traffic Fines</th>
                  <th className="px-4 py-3 text-right">Unpaid Fines</th>
                  <th className="px-4 py-3 text-right">Fines Value (QAR)</th>
                  <th className="px-4 py-3 text-right">Accident Damage (QAR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {driverSafetyRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No accidents or traffic fines recorded per driver yet.
                    </td>
                  </tr>
                ) : (
                  driverSafetyRows.map(d => (
                    <tr key={d.key} className="hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-white">{d.driverName}</div>
                        {d.empNo && <div className="text-[11px] text-slate-400 font-mono">Emp #{d.empNo}</div>}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-white">{d.accidentCount}</td>
                      <td className="px-4 py-3 text-right font-mono text-rose-300">{d.atFaultCount}</td>
                      <td className="px-4 py-3 text-right font-mono text-amber-300">{d.finesCount}</td>
                      <td className="px-4 py-3 text-right font-mono text-rose-300">{d.unpaidFinesCount}</td>
                      <td className="px-4 py-3 text-right font-mono text-white">{formatQAR(d.totalFinesQAR)}</td>
                      <td className="px-4 py-3 text-right font-mono text-white">{formatQAR(d.totalDamageQAR)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ACCIDENT MODAL */}
      {accModalOpen && (
        <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveAcc}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {editingAccId ? 'Update Accident / Incident Case' : 'Report Vehicle Accident / Incident'}
                </h3>
                <p className="text-xs text-slate-400">
                  Open cases automatically place the vehicle "Under Maintenance" until closed
                </p>
              </div>
              <button type="button" onClick={() => setAccModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Vehicle *</label>
                <select
                  required
                  value={accForm.vehicleId}
                  onChange={e => {
                    const v = vehicleMap.get(e.target.value);
                    const res = resolveDriverOnDate(v, accForm.dateTime.slice(0, 10), itemIssuances);
                    setAccForm(p => ({
                      ...p,
                      vehicleId: e.target.value,
                      project: v?.project || p.project,
                      driverEmployeeId: res.employeeId || p.driverEmployeeId,
                      driverEmpNo: res.empNo || p.driverEmpNo,
                      driverName: res.name || p.driverName
                    }));
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  {vehicles.map(v => <option key={v.id} value={v.id}>{formatVehicleLabel(v)}</option>)}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Driver (Employee Directory)</label>
                <EmployeeSearchPicker
                  employees={employees}
                  selectedEmployeeId={accForm.driverEmployeeId}
                  label=""
                  required={false}
                  placeholder="Pick driver from directory..."
                  onSelectEmployee={(emp: Employee) =>
                    setAccForm(p => ({
                      ...p,
                      driverEmployeeId: emp.id,
                      driverEmpNo: emp.empNo,
                      driverName: emp.name
                    }))
                  }
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Driver Name (Fallback / Manual)</label>
                <input
                  required
                  type="text"
                  value={accForm.driverName}
                  onChange={e => setAccForm(p => ({ ...p, driverName: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Date & Time *</label>
                <input
                  required
                  type="datetime-local"
                  value={accForm.dateTime}
                  onChange={e => setAccForm(p => ({ ...p, dateTime: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Location *</label>
                <input
                  required
                  type="text"
                  value={accForm.location}
                  onChange={e => setAccForm(p => ({ ...p, location: e.target.value }))}
                  placeholder="e.g. Salwa Road Exit 14, Industrial Area"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Project</label>
                <input
                  list="acc-projects"
                  value={accForm.project}
                  onChange={e => setAccForm(p => ({ ...p, project: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
                <datalist id="acc-projects">
                  {projects.map(pr => <option key={pr.id} value={pr.name} />)}
                </datalist>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Severity</label>
                <select
                  value={accForm.severity}
                  onChange={e => setAccForm(p => ({ ...p, severity: e.target.value as FleetAccidentCase['severity'] }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  <option value="Minor">Minor</option>
                  <option value="Moderate">Moderate</option>
                  <option value="Major">Major</option>
                  <option value="Total loss">Total loss</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Case Workflow Status</label>
                <select
                  value={accForm.status}
                  onChange={e => setAccForm(p => ({ ...p, status: e.target.value as FleetAccidentCase['status'] }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  <option value="Reported">Reported</option>
                  <option value="Under Investigation">Under Investigation</option>
                  <option value="Repair In Progress">Repair In Progress</option>
                  <option value="Closed">Closed</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Qatar MOI Police Report #</label>
                <input
                  type="text"
                  value={accForm.policeReportNo}
                  onChange={e => setAccForm(p => ({ ...p, policeReportNo: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Driver At-Fault?</label>
                <select
                  value={accForm.atFault}
                  onChange={e => setAccForm(p => ({ ...p, atFault: e.target.value as FleetAccidentCase['atFault'] }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  <option value="Under investigation">Under investigation</option>
                  <option value="No">No</option>
                  <option value="Yes">Yes</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Insurance Claim #</label>
                <input
                  type="text"
                  value={accForm.insuranceClaimNo}
                  onChange={e => setAccForm(p => ({ ...p, insuranceClaimNo: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Insurance Claim Status</label>
                <select
                  value={accForm.claimStatus}
                  onChange={e => setAccForm(p => ({ ...p, claimStatus: e.target.value as FleetAccidentCase['claimStatus'] }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  <option value="Not filed">Not filed</option>
                  <option value="Filed">Filed</option>
                  <option value="Approved">Approved</option>
                  <option value="Rejected">Rejected</option>
                  <option value="Settled">Settled</option>
                </select>
              </div>

              <div className="flex items-center gap-4 sm:col-span-2 pt-1">
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accForm.injuries}
                    onChange={e => setAccForm(p => ({ ...p, injuries: e.target.checked }))}
                    className="rounded border-slate-700 bg-slate-950 text-rose-500"
                  />
                  <span>Injuries Reported</span>
                </label>
                <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={accForm.thirdPartyInvolved}
                    onChange={e => setAccForm(p => ({ ...p, thirdPartyInvolved: e.target.checked }))}
                    className="rounded border-slate-700 bg-slate-950 text-amber-500"
                  />
                  <span>Third-Party Vehicle / Property Involved</span>
                </label>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Estimated Damage (QAR)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={accForm.estimatedDamageQAR}
                  onChange={e => setAccForm(p => ({ ...p, estimatedDamageQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Actual Repair Cost (QAR)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={accForm.actualRepairCostQAR}
                  onChange={e => setAccForm(p => ({ ...p, actualRepairCostQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Insurance Recovery (QAR)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={accForm.insuranceRecoveryQAR}
                  onChange={e => setAccForm(p => ({ ...p, insuranceRecoveryQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Policy Deductible / Excess (QAR)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={accForm.deductibleQAR}
                  onChange={e => setAccForm(p => ({ ...p, deductibleQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Recoverable From Driver (QAR)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={accForm.recoverableFromDriverQAR}
                  onChange={e => setAccForm(p => ({ ...p, recoverableFromDriverQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1 font-semibold">Incident Description *</label>
                <textarea
                  required
                  rows={2}
                  value={accForm.description}
                  onChange={e => setAccForm(p => ({ ...p, description: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>

              <div className="sm:col-span-2">
                <FleetAttachmentPicker
                  attachments={accForm.attachments}
                  onChange={atts => setAccForm(p => ({ ...p, attachments: atts }))}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setAccModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
              >
                {editingAccId ? 'Update Case' : 'Submit Accident Case'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* FINE MODAL */}
      {fineModalOpen && (
        <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveFine}
            className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl max-h-[92vh] overflow-y-auto p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white">
                {editingFineId ? 'Edit Traffic Fine' : 'Register Traffic Fine / Toll'}
              </h3>
              <button type="button" onClick={() => setFineModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Vehicle *</label>
                <select
                  required
                  value={fineForm.vehicleId}
                  onChange={e => autoResolveFineDriver(e.target.value, fineForm.date)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  {vehicles.map(v => <option key={v.id} value={v.id}>{formatVehicleLabel(v)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Violation Date *</label>
                <input
                  required
                  type="date"
                  value={fineForm.date}
                  onChange={e => autoResolveFineDriver(fineForm.vehicleId, e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>

              <div className="sm:col-span-2 bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-teal-300">Driver on Date</span>
                  {fineForm.resolvedSource && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      {fineForm.resolvedSource}
                    </span>
                  )}
                </div>
                <EmployeeSearchPicker
                  employees={employees}
                  selectedEmployeeId={fineForm.driverEmployeeId}
                  label=""
                  required={false}
                  placeholder="Override driver if needed..."
                  onSelectEmployee={(emp: Employee) =>
                    setFineForm(p => ({
                      ...p,
                      driverEmployeeId: emp.id,
                      driverEmpNo: emp.empNo,
                      driverName: emp.name,
                      resolvedSource: 'Manual Directory Pick'
                    }))
                  }
                />
                <input
                  type="text"
                  value={fineForm.driverName}
                  onChange={e => setFineForm(p => ({ ...p, driverName: e.target.value }))}
                  placeholder="Driver name"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Fine / Ticket # *</label>
                <input
                  required
                  type="text"
                  value={fineForm.fineNumber}
                  onChange={e => setFineForm(p => ({ ...p, fineNumber: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Type</label>
                <select
                  value={fineForm.fineType}
                  onChange={e => setFineForm(p => ({ ...p, fineType: e.target.value as NonNullable<FleetFine['fineType']> }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                >
                  <option value="Traffic Fine">Traffic Fine</option>
                  <option value="Toll / Gate Fee">Toll / Gate Fee</option>
                  <option value="Parking">Parking</option>
                  <option value="Overload / Permit">Overload / Permit</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Amount (QAR) *</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min={0}
                  value={fineForm.amountQAR}
                  onChange={e => setFineForm(p => ({ ...p, amountQAR: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Authority</label>
                <input
                  type="text"
                  value={fineForm.authority}
                  onChange={e => setFineForm(p => ({ ...p, authority: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1 font-semibold">Violation Details *</label>
                <textarea
                  required
                  rows={2}
                  value={fineForm.violation}
                  onChange={e => setFineForm(p => ({ ...p, violation: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  id="fine-paid"
                  type="checkbox"
                  checked={fineForm.paid}
                  onChange={e => setFineForm(p => ({ ...p, paid: e.target.checked, paymentDate: e.target.checked ? (p.paymentDate || today) : '' }))}
                  className="rounded border-slate-700 bg-slate-950 text-emerald-500"
                />
                <label htmlFor="fine-paid" className="text-slate-200 font-semibold cursor-pointer">
                  Paid
                </label>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="fine-deduct"
                  type="checkbox"
                  checked={fineForm.deductFromSalaryFlag}
                  onChange={e => setFineForm(p => ({ ...p, deductFromSalaryFlag: e.target.checked }))}
                  className="rounded border-slate-700 bg-slate-950 text-amber-500"
                />
                <label htmlFor="fine-deduct" className="text-amber-300 font-semibold cursor-pointer">
                  Flag for Salary Deduction (Log Only)
                </label>
              </div>

              {fineForm.paid && (
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Payment Date</label>
                  <input
                    type="date"
                    value={fineForm.paymentDate}
                    onChange={e => setFineForm(p => ({ ...p, paymentDate: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white outline-none focus:border-teal-400"
                  />
                </div>
              )}

              <div className="sm:col-span-2">
                <FleetAttachmentPicker
                  attachments={fineForm.attachments}
                  onChange={atts => setFineForm(p => ({ ...p, attachments: atts }))}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setFineModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-bold text-white cursor-pointer"
              >
                {editingFineId ? 'Save Fine' : 'Record Fine'}
              </button>
            </div>
          </form>
        </div>
      )}

      <PrintA4ReportModal
        open={showPrint}
        onClose={() => setShowPrint(false)}
        title={
          subView === 'accidents'
            ? 'Fleet Accident & Incident Register'
            : subView === 'fines'
              ? 'Fleet Traffic Fines & Tolls Register'
              : 'Fleet Driver Safety Scorecard'
        }
        company={company}
        columns={
          subView === 'accidents'
            ? [
                { header: 'Case #' },
                { header: 'Date/Time' },
                { header: 'Vehicle' },
                { header: 'Driver' },
                { header: 'Severity' },
                { header: 'MOI Report' },
                { header: 'Repair (QAR)', align: 'right' },
                { header: 'Status' }
              ]
            : subView === 'fines'
              ? [
                  { header: 'Date' },
                  { header: 'Fine #' },
                  { header: 'Vehicle' },
                  { header: 'Driver' },
                  { header: 'Violation' },
                  { header: 'Amount (QAR)', align: 'right' },
                  { header: 'Paid' }
                ]
              : [
                  { header: 'Driver' },
                  { header: 'Emp #' },
                  { header: 'Accidents', align: 'right' },
                  { header: 'At-Fault', align: 'right' },
                  { header: 'Fines', align: 'right' },
                  { header: 'Unpaid Fines', align: 'right' },
                  { header: 'Fines QAR', align: 'right' }
                ]
        }
        rows={
          subView === 'accidents'
            ? filteredAccidents.map(a => [
                a.caseNumber,
                a.dateTime.replace('T', ' '),
                formatVehicleLabel(vehicleMap.get(a.vehicleId)),
                a.driverName,
                a.severity,
                a.policeReportNo || '—',
                formatQAR(a.actualRepairCostQAR || a.estimatedDamageQAR),
                a.status
              ])
            : subView === 'fines'
              ? filteredFines.map(f => [
                  f.date,
                  f.fineNumber,
                  formatVehicleLabel(vehicleMap.get(f.vehicleId)),
                  f.driverName,
                  f.violation,
                  formatQAR(f.amountQAR),
                  f.paid ? 'Paid' : 'Unpaid'
                ])
              : driverSafetyRows.map(d => [
                  d.driverName,
                  d.empNo || '—',
                  d.accidentCount,
                  d.atFaultCount,
                  d.finesCount,
                  d.unpaidFinesCount,
                  formatQAR(d.totalFinesQAR)
                ])
        }
      />
    </div>
  );
};
