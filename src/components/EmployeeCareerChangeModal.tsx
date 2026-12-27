import React, { useState, useMemo } from 'react';
import { 
  X, 
  Briefcase, 
  Building2, 
  DollarSign, 
  Calendar, 
  FileText, 
  Paperclip, 
  CheckCircle2, 
  AlertTriangle, 
  Lock, 
  ArrowRight, 
  TrendingUp,
  TrendingDown,
  ShieldAlert,
  Info
} from 'lucide-react';
import { 
  Employee, 
  EmployeeHistoryChangeType, 
  EmployeeHistoryReason, 
  UserRole 
} from '../types';
import { 
  calculateSalaryDiff, 
  detectCareerChanges 
} from '../utils/careerHistoryUtils';
import { useHR } from '../context/HRContext';

interface EmployeeCareerChangeModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee: Employee;
  departments: { id: string; name: string }[];
  designations?: { id: string; title: string }[];
  currentRole: UserRole;
  currentUserName: string;
  onSave: (record: {
    employeeId: string;
    employeeNumber: string;
    employeeName: string;
    changeType: EmployeeHistoryChangeType;
    effectiveDate: string;
    recordedBy: string;
    oldPosition?: string;
    oldDepartment?: string;
    oldProject?: string;
    oldBasicSalary?: number;
    oldAllowances?: { housing: number; transport: number; food: number; other: number; ot: number };
    oldTotalSalary?: number;
    newPosition?: string;
    newDepartment?: string;
    newProject?: string;
    newBasicSalary?: number;
    newAllowances?: { housing: number; transport: number; food: number; other: number; ot: number };
    newTotalSalary?: number;
    reason: EmployeeHistoryReason;
    remarks?: string;
    attachment?: { name: string; url?: string; type?: string; fileSize?: string };
    approvalStatus: 'Approved' | 'Pending';
    approvedBy?: string;
    approvalDate?: string;
    prorateMidMonth?: boolean;
  }) => void;
}

const REASONS: EmployeeHistoryReason[] = [
  'Promotion',
  'Annual Increment',
  'Transfer',
  'Demotion',
  'Correction',
  'Contract Renewal',
  'Other'
];

export const EmployeeCareerChangeModal: React.FC<EmployeeCareerChangeModalProps> = ({
  isOpen,
  onClose,
  employee,
  departments,
  currentRole,
  currentUserName,
  onSave
}) => {
  const todayStr = useMemo(() => new Date().toISOString().split('T')[0], []);

  // Form State
  const [effectiveDate, setEffectiveDate] = useState<string>(todayStr);
  const [reason, setReason] = useState<EmployeeHistoryReason>('Promotion');
  const [remarks, setRemarks] = useState<string>('');
  const [prorateMidMonth, setProrateMidMonth] = useState<boolean>(false);

  // Editable fields (pre-filled with current values)
  const [newPosition, setNewPosition] = useState<string>(employee.designation || '');
  const [newDepartment, setNewDepartment] = useState<string>(employee.department || '');
  const [newProject, setNewProject] = useState<string>(employee.project || '');
  const [newBasicSalary, setNewBasicSalary] = useState<number>(employee.basicSalary || 0);
  const [newHousing, setNewHousing] = useState<number>(employee.housingAllowance || 0);
  const [newTransport, setNewTransport] = useState<number>(employee.transportAllowance || 0);
  const [newFood, setNewFood] = useState<number>(employee.foodAllowance || 0);
  const [newOtAllowance, setNewOtAllowance] = useState<number>(employee.otAllowance || 0);
  const [newOther, setNewOther] = useState<number>(employee.otherAllowance || 0);

  // Attachment state
  const [attachment, setAttachment] = useState<{ name: string; url?: string; type?: string; fileSize?: string } | undefined>(undefined);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);

  const { currentUser, canViewSalary, projects = [] } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);

  // Immediate approval vs pending approval toggle (for Admin/GM)
  const canDirectlyApprove = currentRole === 'Super Admin' || currentRole === 'General Manager' || currentRole === 'HR Admin';
  const [directApprove, setDirectApprove] = useState<boolean>(true);

  // Active section tab in modal
  const [activeSection, setActiveSection] = useState<'all' | 'position' | 'department' | 'salary'>('all');

  // Baseline current gross salary (fallback to sum of components if grossSalary is unset)
  const currentGrossSalary = useMemo(() => {
    const sum =
      (employee.basicSalary || 0) +
      (employee.housingAllowance || 0) +
      (employee.transportAllowance || 0) +
      (employee.foodAllowance || 0) +
      (employee.otAllowance || 0) +
      (employee.otherAllowance || 0);
    return Number((employee.grossSalary ?? sum).toFixed(2));
  }, [employee]);

  // Calculate new gross salary (all salary parts including Overtime Allowance)
  const calculatedNewGross = useMemo(() => {
    return Number(
      (
        (Number(newBasicSalary) || 0) +
        (Number(newHousing) || 0) +
        (Number(newTransport) || 0) +
        (Number(newFood) || 0) +
        (Number(newOtAllowance) || 0) +
        (Number(newOther) || 0)
      ).toFixed(2)
    );
  }, [newBasicSalary, newHousing, newTransport, newFood, newOtAllowance, newOther]);

  // Current values object
  const currentValues = useMemo(() => ({
    position: employee.designation || '',
    department: employee.department || '',
    project: employee.project || '',
    basicSalary: employee.basicSalary || 0,
    housingAllowance: employee.housingAllowance || 0,
    transportAllowance: employee.transportAllowance || 0,
    foodAllowance: employee.foodAllowance || 0,
    otAllowance: employee.otAllowance || 0,
    otherAllowance: employee.otherAllowance || 0,
    grossSalary: currentGrossSalary
  }), [employee, currentGrossSalary]);

  // Updated values object
  const updatedValues = useMemo(() => ({
    position: newPosition,
    department: newDepartment,
    project: newProject,
    basicSalary: Number(newBasicSalary) || 0,
    housingAllowance: Number(newHousing) || 0,
    transportAllowance: Number(newTransport) || 0,
    foodAllowance: Number(newFood) || 0,
    otAllowance: Number(newOtAllowance) || 0,
    otherAllowance: Number(newOther) || 0,
    grossSalary: calculatedNewGross
  }), [newPosition, newDepartment, newProject, newBasicSalary, newHousing, newTransport, newFood, newOtAllowance, newOther, calculatedNewGross]);

  // Detect changes
  const changeAnalysis = useMemo(() => {
    return detectCareerChanges(currentValues, updatedValues);
  }, [currentValues, updatedValues]);

  // Salary diff
  const salaryDiff = useMemo(() => {
    return calculateSalaryDiff(currentGrossSalary, calculatedNewGross);
  }, [currentGrossSalary, calculatedNewGross]);

  // Basic salary diff
  const basicSalaryDiff = useMemo(() => {
    return calculateSalaryDiff(employee.basicSalary, newBasicSalary);
  }, [employee.basicSalary, newBasicSalary]);

  // Overtime allowance diff
  const otAllowanceDiff = useMemo(() => {
    return calculateSalaryDiff(employee.otAllowance || 0, newOtAllowance);
  }, [employee.otAllowance, newOtAllowance]);

  // Handle file attachment
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 8 * 1024 * 1024) {
      setAttachmentError('Attachment must be under 8MB in size.');
      return;
    }
    setAttachmentError(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      setAttachment({
        name: file.name,
        url: dataUrl,
        type: file.type,
        fileSize: `${(file.size / 1024).toFixed(1)} KB`
      });
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!changeAnalysis.hasAnyChange) {
      return; // Block saving if nothing changed
    }

    if (!effectiveDate) {
      return;
    }

    const isApproved = canDirectlyApprove ? directApprove : false;

    // Prepare immutable record: only include changed fields
    const recordPayload: Parameters<EmployeeCareerChangeModalProps['onSave']>[0] = {
      employeeId: employee.id,
      employeeNumber: employee.empNo,
      employeeName: employee.name,
      changeType: changeAnalysis.changeType,
      effectiveDate,
      recordedBy: currentUserName || currentRole,
      reason,
      remarks: remarks.trim() || undefined,
      attachment,
      approvalStatus: isApproved ? 'Approved' : 'Pending',
      approvedBy: isApproved ? (currentUserName || 'Authorized Management') : undefined,
      approvalDate: isApproved ? todayStr : undefined
    };

    // Position changed
    if (changeAnalysis.positionChanged) {
      recordPayload.oldPosition = employee.designation;
      recordPayload.newPosition = newPosition.trim();
    }

    // Department changed
    if (changeAnalysis.departmentChanged) {
      recordPayload.oldDepartment = employee.department;
      recordPayload.newDepartment = newDepartment.trim();
    }

    // Project changed
    if (changeAnalysis.projectChanged) {
      recordPayload.oldProject = employee.project || '';
      recordPayload.newProject = newProject.trim();
    }

    // Salary changed
    if (changeAnalysis.salaryChanged) {
      recordPayload.oldBasicSalary = employee.basicSalary;
      recordPayload.oldAllowances = {
        housing: employee.housingAllowance || 0,
        transport: employee.transportAllowance || 0,
        food: employee.foodAllowance || 0,
        other: employee.otherAllowance || 0,
        ot: employee.otAllowance || 0
      };
      recordPayload.oldTotalSalary = currentGrossSalary;

      recordPayload.newBasicSalary = Number(newBasicSalary) || 0;
      recordPayload.newAllowances = {
        housing: Number(newHousing) || 0,
        transport: Number(newTransport) || 0,
        food: Number(newFood) || 0,
        other: Number(newOther) || 0,
        ot: Number(newOtAllowance) || 0
      };
      recordPayload.newTotalSalary = calculatedNewGross;
      recordPayload.prorateMidMonth = prorateMidMonth;
    }

    onSave(recordPayload);
    onClose();
  };

  if (!isOpen) return null;

  const isFutureDate = effectiveDate > todayStr;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-3 sm:p-4 backdrop-blur-sm overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-3xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-800 bg-slate-950/90 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3 text-cyan-400">
            <div className="p-2.5 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-bold text-base text-white">
                  Change Position / Salary / Department
                </h3>
                <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-amber-300 border border-slate-700">
                  Emp #{employee.empNo}
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {employee.name} • Current: <span className="text-slate-300 font-semibold">{employee.designation}</span> ({employee.department})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 rounded-xl transition bg-slate-800/60 hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Change Type Indicators & Filter Tabs */}
        <div className="px-6 py-2.5 bg-slate-950/50 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
          <div className="flex items-center space-x-1.5">
            <span className="text-slate-400 text-[11px] font-medium mr-1">Section View:</span>
            <button
              type="button"
              onClick={() => setActiveSection('all')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                activeSection === 'all' 
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40' 
                  : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              All Sections
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('position')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition flex items-center space-x-1 ${
                activeSection === 'position' 
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' 
                  : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Briefcase className="w-3 h-3" />
              <span>Position {changeAnalysis.positionChanged && '•'}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('department')}
              className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition flex items-center space-x-1 ${
                activeSection === 'department' 
                  ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40' 
                  : 'bg-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              <Building2 className="w-3 h-3" />
              <span>Dept / Project {(changeAnalysis.departmentChanged || changeAnalysis.projectChanged) && '•'}</span>
            </button>
            {canViewFinancial && (
              <button
                type="button"
                onClick={() => setActiveSection('salary')}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition flex items-center space-x-1 ${
                  activeSection === 'salary' 
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' 
                    : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <DollarSign className="w-3 h-3" />
                <span>Salary {changeAnalysis.salaryChanged && '•'}</span>
              </button>
            )}
          </div>

          {/* Real-time Change Detection Badge */}
          <div>
            {changeAnalysis.hasAnyChange ? (
              <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-950/60 text-emerald-300 border border-emerald-500/40 shadow-sm animate-in fade-in">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Detected: {changeAnalysis.changeType} Change</span>
              </span>
            ) : (
              <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-800 text-slate-400 border border-slate-700">
                <Info className="w-3 h-3" />
                <span>No changes made yet</span>
              </span>
            )}
          </div>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
          <div className="p-6 space-y-5 overflow-y-auto flex-1 text-xs">
            
            {/* Metadata Bar: Effective Date & Reason */}
            <div className="bg-slate-950/80 p-4 rounded-2xl border border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-slate-300 font-bold mb-1.5 flex items-center space-x-1.5">
                  <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Effective Date <span className="text-cyan-400">*</span></span>
                </label>
                <input
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono focus:border-cyan-500 outline-none"
                  required
                />
                <p className="text-[11px] text-slate-400 mt-1">
                  {isFutureDate ? (
                    <span className="text-amber-300 font-medium flex items-center space-x-1">
                      <AlertTriangle className="w-3 h-3 inline text-amber-400" />
                      <span>Future date: Will be scheduled and applied on {effectiveDate}</span>
                    </span>
                  ) : (
                    <span>Will apply immediately upon approval</span>
                  )}
                </p>
              </div>

              <div>
                <label className="block text-slate-300 font-bold mb-1.5 flex items-center space-x-1.5">
                  <FileText className="w-3.5 h-3.5 text-purple-400" />
                  <span>Reason for Change <span className="text-purple-400">*</span></span>
                </label>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value as EmployeeHistoryReason)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-semibold focus:border-purple-500 outline-none"
                  required
                >
                  {REASONS.map(r => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  Official classification recorded in employee career audit trail
                </p>
              </div>
            </div>

            {/* 1. POSITION / DESIGNATION SECTION */}
            {(activeSection === 'all' || activeSection === 'position') && (
              <div className={`p-4 rounded-2xl border transition ${
                changeAnalysis.positionChanged 
                  ? 'bg-amber-950/20 border-amber-500/40 ring-1 ring-amber-500/20' 
                  : 'bg-slate-950/40 border-slate-800'
              }`}>
                <div className="flex items-center justify-between pb-3 border-b border-slate-800/80 mb-3">
                  <div className="flex items-center space-x-2">
                    <div className="p-1.5 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/30">
                      <Briefcase className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-white text-xs uppercase tracking-wider">
                      Position / Designation
                    </span>
                  </div>
                  {changeAnalysis.positionChanged ? (
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                      Position Modified
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500">Unchanged</span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Current (Read-Only) */}
                  <div>
                    <label className="block text-slate-400 text-[11px] font-medium mb-1 flex items-center space-x-1">
                      <Lock className="w-3 h-3 text-slate-500" />
                      <span>Current Position (Read-Only)</span>
                    </label>
                    <input
                      type="text"
                      value={employee.designation || 'Not specified'}
                      disabled
                      className="w-full bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 text-slate-400 font-semibold cursor-not-allowed"
                    />
                  </div>

                  {/* New Position */}
                  <div>
                    <label className="block text-slate-200 font-bold mb-1 flex items-center space-x-1">
                      <span>New Position / Designation</span>
                      {changeAnalysis.positionChanged && <span className="text-amber-400 font-bold">•</span>}
                    </label>
                    <input
                      type="text"
                      value={newPosition}
                      onChange={(e) => setNewPosition(e.target.value)}
                      placeholder="e.g. Senior Project Engineer"
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-semibold focus:border-amber-500 outline-none"
                    />
                    {changeAnalysis.positionChanged && (
                      <p className="text-[11px] text-amber-300 mt-1 flex items-center space-x-1">
                        <ArrowRight className="w-3 h-3 inline text-amber-400" />
                        <span>Re-designating to: <strong>{newPosition}</strong></span>
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 2. DEPARTMENT & PROJECT ALLOCATION SECTION */}
            {(activeSection === 'all' || activeSection === 'department') && (
              <div className={`p-4 rounded-2xl border transition ${
                (changeAnalysis.departmentChanged || changeAnalysis.projectChanged)
                  ? 'bg-purple-950/20 border-purple-500/40 ring-1 ring-purple-500/20' 
                  : 'bg-slate-950/40 border-slate-800'
              }`}>
                <div className="flex items-center justify-between pb-3 border-b border-slate-800/80 mb-3">
                  <div className="flex items-center space-x-2">
                    <div className="p-1.5 rounded-lg bg-purple-500/15 text-purple-400 border border-purple-500/30">
                      <Building2 className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-white text-xs uppercase tracking-wider">
                      Department &amp; Project Assignment
                    </span>
                  </div>
                  {(changeAnalysis.departmentChanged || changeAnalysis.projectChanged) ? (
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40">
                      {changeAnalysis.projectChanged && changeAnalysis.departmentChanged
                        ? 'Dept & Project Transfer'
                        : changeAnalysis.projectChanged
                          ? 'Project Assignment Change'
                          : 'Department Transfer'}
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500">Unchanged</span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Current Department (Read-Only) */}
                  <div>
                    <label className="block text-slate-400 text-[11px] font-medium mb-1 flex items-center space-x-1">
                      <Lock className="w-3 h-3 text-slate-500" />
                      <span>Current Department (Read-Only)</span>
                    </label>
                    <input
                      type="text"
                      value={employee.department || 'Not specified'}
                      disabled
                      className="w-full bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 text-slate-400 font-semibold cursor-not-allowed"
                    />
                  </div>

                  {/* New Department */}
                  <div>
                    <label className="block text-slate-200 font-bold mb-1 flex items-center space-x-1">
                      <span>New Department / Unit</span>
                      {changeAnalysis.departmentChanged && <span className="text-purple-400 font-bold">•</span>}
                    </label>
                    <select
                      value={newDepartment}
                      onChange={(e) => setNewDepartment(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-semibold focus:border-purple-500 outline-none"
                    >
                      {departments.map(d => (
                        <option key={d.id} value={d.name}>{d.name}</option>
                      ))}
                      {!departments.some(d => d.name === newDepartment) && (
                        <option value={newDepartment}>{newDepartment}</option>
                      )}
                    </select>
                    {changeAnalysis.departmentChanged && (
                      <p className="text-[11px] text-purple-300 mt-1 flex items-center space-x-1">
                        <ArrowRight className="w-3 h-3 inline text-purple-400" />
                        <span>Transferring to: <strong>{newDepartment}</strong></span>
                      </p>
                    )}
                  </div>

                  {/* Current Project (Read-Only) */}
                  <div>
                    <label className="block text-slate-400 text-[11px] font-medium mb-1 flex items-center space-x-1">
                      <Lock className="w-3 h-3 text-slate-500" />
                      <span>Current Project (Read-Only)</span>
                    </label>
                    <input
                      type="text"
                      value={employee.project || 'Unassigned Project'}
                      disabled
                      className="w-full bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 text-slate-400 font-semibold cursor-not-allowed"
                    />
                  </div>

                  {/* New Project */}
                  <div>
                    <label className="block text-slate-200 font-bold mb-1 flex items-center space-x-1">
                      <span>New Project Allocation (Effective Month)</span>
                      {changeAnalysis.projectChanged && <span className="text-cyan-400 font-bold">•</span>}
                    </label>
                    <select
                      value={newProject}
                      onChange={(e) => setNewProject(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white font-semibold focus:border-cyan-500 outline-none"
                    >
                      <option value="">— Unassigned Project —</option>
                      {projects.map(p => (
                        <option key={p.id} value={p.name}>{p.name} ({p.code})</option>
                      ))}
                      {newProject && !projects.some(p => p.name === newProject) && (
                        <option value={newProject}>{newProject}</option>
                      )}
                    </select>
                    {changeAnalysis.projectChanged && (
                      <p className="text-[11px] text-cyan-300 mt-1 flex items-center space-x-1">
                        <ArrowRight className="w-3 h-3 inline text-cyan-400" />
                        <span>Assigning to: <strong>{newProject || 'Unassigned'}</strong> (Payroll expenses from {effectiveDate.slice(0, 7)})</span>
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* 3. SALARY & COMPENSATION BREAKDOWN SECTION */}
            {(activeSection === 'all' || activeSection === 'salary') && (
              !canViewFinancial ? (
                <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-950/15 flex items-center space-x-3 text-amber-300 text-xs">
                  <Lock className="w-4 h-4 shrink-0 text-amber-400" />
                  <span>Salary & WPS compensation adjustments are restricted to HR, General Manager, Super Admin & Management.</span>
                </div>
              ) : (
              <div className={`p-4 rounded-2xl border transition ${
                changeAnalysis.salaryChanged 
                  ? 'bg-emerald-950/20 border-emerald-500/40 ring-1 ring-emerald-500/20' 
                  : 'bg-slate-950/40 border-slate-800'
              }`}>
                <div className="flex items-center justify-between pb-3 border-b border-slate-800/80 mb-3">
                  <div className="flex items-center space-x-2">
                    <div className="p-1.5 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                      <DollarSign className="w-4 h-4" />
                    </div>
                    <span className="font-bold text-white text-xs uppercase tracking-wider">
                      Salary & WPS Wage Structure (QAR)
                    </span>
                  </div>
                  {changeAnalysis.salaryChanged ? (
                    <span className="text-[10px] px-2 py-0.5 rounded-full font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                      Salary Revision
                    </span>
                  ) : (
                    <span className="text-[10px] text-slate-500">Unchanged</span>
                  )}
                </div>

                {/* Live Gross Salary Comparison Banner */}
                <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 font-mono">
                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-sans font-medium block">
                      Current Gross Monthly Pay
                    </span>
                    <span className="text-sm font-bold text-slate-300">
                      QAR {currentGrossSalary.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  <ArrowRight className="hidden sm:block w-4 h-4 text-slate-500 self-center" />

                  <div>
                    <span className="text-slate-400 text-[10px] uppercase font-sans font-medium block">
                      New Proposed Gross Pay
                    </span>
                    <span className="text-base font-bold text-white">
                      QAR {calculatedNewGross.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>

                  {/* Difference Pill */}
                  <div className="sm:border-l sm:border-slate-800 sm:pl-4 self-center sm:self-auto">
                    {salaryDiff.isIncrease && (
                      <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                        <span>{salaryDiff.formattedDiff} ({salaryDiff.formattedPercentage})</span>
                      </span>
                    )}
                    {salaryDiff.isDecrease && (
                      <span className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                        <TrendingDown className="w-3.5 h-3.5 text-rose-400" />
                        <span>{salaryDiff.formattedDiff} ({salaryDiff.formattedPercentage})</span>
                      </span>
                    )}
                    {salaryDiff.isUnchanged && (
                      <span className="text-[11px] text-slate-400 font-sans">
                        No difference in gross pay
                      </span>
                    )}
                  </div>
                </div>

                {/* All Salary Parts Breakdown Grid (6 Salary Parts + Gross Total) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  
                  {/* Basic Salary */}
                  <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-slate-300 font-bold text-[11px]">Basic Salary (QAR)</label>
                      <span className="text-[10px] text-slate-500 font-mono">Was: {employee.basicSalary || 0}</span>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newBasicSalary}
                      onChange={(e) => setNewBasicSalary(parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono font-bold focus:border-emerald-500 outline-none text-xs"
                    />
                    {basicSalaryDiff.isIncrease && (
                      <span className="text-[10px] text-emerald-400 font-mono mt-1 block">
                        {basicSalaryDiff.formattedDiff} ({basicSalaryDiff.formattedPercentage})
                      </span>
                    )}
                    {basicSalaryDiff.isDecrease && (
                      <span className="text-[10px] text-rose-400 font-mono mt-1 block">
                        {basicSalaryDiff.formattedDiff} ({basicSalaryDiff.formattedPercentage})
                      </span>
                    )}
                  </div>

                  {/* Housing Allowance */}
                  <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-slate-300 font-bold text-[11px]">Housing Allowance (QAR)</label>
                      <span className="text-[10px] text-slate-500 font-mono">Was: {employee.housingAllowance || 0}</span>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newHousing}
                      onChange={(e) => setNewHousing(parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono focus:border-emerald-500 outline-none text-xs"
                    />
                  </div>

                  {/* Transport Allowance */}
                  <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-slate-300 font-bold text-[11px]">Transport Allowance (QAR)</label>
                      <span className="text-[10px] text-slate-500 font-mono">Was: {employee.transportAllowance || 0}</span>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newTransport}
                      onChange={(e) => setNewTransport(parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono focus:border-emerald-500 outline-none text-xs"
                    />
                  </div>

                  {/* Food Allowance */}
                  <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-slate-300 font-bold text-[11px]">Food Allowance (QAR)</label>
                      <span className="text-[10px] text-slate-500 font-mono">Was: {employee.foodAllowance || 0}</span>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newFood}
                      onChange={(e) => setNewFood(parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono focus:border-emerald-500 outline-none text-xs"
                    />
                  </div>

                  {/* Overtime Allowance */}
                  <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-slate-300 font-bold text-[11px]">Overtime Allowance (QAR)</label>
                      <span className="text-[10px] text-slate-500 font-mono">Was: {employee.otAllowance || 0}</span>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newOtAllowance}
                      onChange={(e) => setNewOtAllowance(parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono font-bold focus:border-emerald-500 outline-none text-xs"
                    />
                    {otAllowanceDiff.isIncrease && (
                      <span className="text-[10px] text-emerald-400 font-mono mt-1 block">
                        {otAllowanceDiff.formattedDiff} ({otAllowanceDiff.formattedPercentage})
                      </span>
                    )}
                    {otAllowanceDiff.isDecrease && (
                      <span className="text-[10px] text-rose-400 font-mono mt-1 block">
                        {otAllowanceDiff.formattedDiff} ({otAllowanceDiff.formattedPercentage})
                      </span>
                    )}
                  </div>

                  {/* Other Allowance */}
                  <div className="bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                    <div className="flex justify-between items-center mb-1">
                      <label className="text-slate-300 font-bold text-[11px]">Other Allowances (QAR)</label>
                      <span className="text-[10px] text-slate-500 font-mono">Was: {employee.otherAllowance || 0}</span>
                    </div>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={newOther}
                      onChange={(e) => setNewOther(parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono focus:border-emerald-500 outline-none text-xs"
                    />
                  </div>

                  {/* Total Result */}
                  <div className="sm:col-span-2 md:col-span-3 bg-emerald-950/30 p-3 rounded-xl border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                    <div>
                      <span className="text-emerald-400 font-bold text-[11px] block">
                        Gross Total Wage (Basic + Housing + Transport + Food + Overtime Allowance + Other)
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        QAR {(Number(newBasicSalary) || 0).toLocaleString()} + {(Number(newHousing) || 0).toLocaleString()} + {(Number(newTransport) || 0).toLocaleString()} + {(Number(newFood) || 0).toLocaleString()} + {(Number(newOtAllowance) || 0).toLocaleString()} + {(Number(newOther) || 0).toLocaleString()}
                      </span>
                    </div>
                    <span className="text-base font-bold text-emerald-300 font-mono">
                      QAR {calculatedNewGross.toFixed(2)}
                    </span>
                  </div>

                  {/* Payroll Effective Mode (Full Month vs Mid-Month Proration) */}
                  <div className="sm:col-span-2 md:col-span-3 bg-slate-900/90 p-3 rounded-xl border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="text-slate-200 font-bold text-[11px] block">
                        Payroll Calculation Mode for Effective Month
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {prorateMidMonth
                          ? `Splits ${effectiveDate.slice(0, 7)} salary proportionally before & from ${effectiveDate}.`
                          : 'Applies the new revised salary for the entire effective payroll month (no day-split deviation).'}
                      </span>
                    </div>
                    <div className="flex items-center space-x-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setProrateMidMonth(false)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          !prorateMidMonth
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Full Month
                      </button>
                      <button
                        type="button"
                        onClick={() => setProrateMidMonth(true)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          prorateMidMonth
                            ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        Prorate Mid-Month
                      </button>
                    </div>
                  </div>

                </div>
              </div>
              )
            )}

            {/* 4. REMARKS & JUSTIFICATION */}
            <div>
              <label className="block text-slate-300 font-bold mb-1.5">
                Remarks & Management Directive Notes
              </label>
              <textarea
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="e.g. Promoted to Senior Project Engineer following Q3 performance appraisal and GM board endorsement..."
                rows={2}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-slate-200 placeholder-slate-600 focus:border-cyan-500 outline-none text-xs leading-relaxed"
              />
            </div>

            {/* 5. ATTACHMENT UPLOAD (PROMOTION LETTER / CONTRACT / APPROVAL) */}
            <div className="bg-slate-950/60 p-3.5 rounded-2xl border border-slate-800 space-y-2">
              <label className="block text-slate-300 font-bold flex items-center space-x-1.5">
                <Paperclip className="w-3.5 h-3.5 text-cyan-400" />
                <span>Supporting Attachment (Optional Approval Memo / Letter)</span>
              </label>
              <div className="flex items-center space-x-3">
                <input
                  type="file"
                  id="career-change-file"
                  onChange={handleFileChange}
                  accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                  className="hidden"
                />
                <label
                  htmlFor="career-change-file"
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs cursor-pointer transition flex items-center space-x-1.5 shrink-0"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>Choose File...</span>
                </label>

                {attachment ? (
                  <div className="flex-1 min-w-0 flex items-center justify-between bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5">
                    <span className="text-slate-300 truncate text-xs font-mono">{attachment.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachment(undefined)}
                      className="text-slate-500 hover:text-rose-400 p-1"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <span className="text-slate-500 text-xs italic">
                    Upload official promotion letter, increment memo, or signed approval (PDF, PNG, JPG under 8MB)
                  </span>
                )}
              </div>
              {attachmentError && (
                <p className="text-rose-400 text-[11px] font-semibold">{attachmentError}</p>
              )}
            </div>

            {/* 6. APPROVAL ROUTING (FOR ADMIN / GM) */}
            {canDirectlyApprove && (
              <div className="bg-cyan-950/20 border border-cyan-500/30 rounded-2xl p-3.5 flex items-center justify-between">
                <div>
                  <span className="text-white font-bold text-xs block">
                    Approval Authority: {currentRole}
                  </span>
                  <span className="text-slate-400 text-[11px]">
                    {directApprove 
                      ? (isFutureDate 
                          ? 'Approve immediately and schedule update for effective date' 
                          : 'Approve immediately and update employee record now')
                      : 'Save as Pending Management Approval'}
                  </span>
                </div>
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={directApprove}
                    onChange={(e) => setDirectApprove(e.target.checked)}
                    className="w-4 h-4 rounded text-cyan-500 focus:ring-0 bg-slate-900 border-slate-700"
                  />
                  <span className="text-cyan-300 font-semibold text-xs">Directly Approve</span>
                </label>
              </div>
            )}

            {/* BLOCK SAVING WARNING IF NOTHING CHANGED */}
            {!changeAnalysis.hasAnyChange && (
              <div className="bg-amber-950/40 border border-amber-500/50 rounded-2xl p-3.5 flex items-start space-x-3 text-amber-200">
                <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-0.5">
                  <p className="font-bold text-white">No Changes Detected</p>
                  <p className="text-amber-300">
                    Career history records are immutable. You must modify at least one field (Position, Department, or Salary) before saving.
                  </p>
                </div>
              </div>
            )}

          </div>

          {/* Modal Footer */}
          <div className="px-6 py-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-800 text-xs font-semibold transition"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={!changeAnalysis.hasAnyChange}
              className={`px-5 py-2.5 rounded-xl font-bold text-xs transition flex items-center space-x-2 shadow-lg ${
                changeAnalysis.hasAnyChange
                  ? 'bg-gradient-to-r from-cyan-500 to-sky-600 hover:from-cyan-400 hover:to-sky-500 text-white cursor-pointer shadow-cyan-950/50'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
              }`}
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {canDirectlyApprove && directApprove 
                  ? (isFutureDate ? 'Approve & Schedule Change' : 'Approve & Apply Change') 
                  : 'Submit Career Change for Approval'}
              </span>
            </button>
          </div>

        </form>

      </div>
    </div>
  );
};
