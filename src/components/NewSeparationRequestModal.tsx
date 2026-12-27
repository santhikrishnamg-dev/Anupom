import React, { useState, useMemo } from 'react';
import { 
  X, 
  UserMinus, 
  AlertTriangle, 
  Calendar, 
  Building2, 
  User, 
  FileText, 
  CheckCircle2, 
  Clock, 
  Briefcase,
  ShieldAlert,
  Search,
  ShieldCheck
} from 'lucide-react';
import { Employee, SeparationType, ApproverRef } from '../types';
import { useHR } from '../context/HRContext';
import { DEFAULT_TENANT_ID, resolveSeparationWorkflowChain } from '../utils/workflowApproverUtils';

interface NewSeparationRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultType?: SeparationType;
  onSuccess?: (refNo: string) => void;
}

export const NewSeparationRequestModal: React.FC<NewSeparationRequestModalProps> = ({
  isOpen,
  onClose,
  defaultType = 'Resignation',
  onSuccess
}) => {
  const { company, employees, approvalWorkflowConfigs, submitSeparationRequest, currentUser, currentRole, canViewSalary } = useHR();

  const [requestType, setRequestType] = useState<SeparationType>(defaultType);
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [empSearch, setEmpSearch] = useState<string>('');
  const [noticeDate, setNoticeDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [noticePeriodDays, setNoticePeriodDays] = useState<number>(30);
  const [waiveNoticePeriod, setWaiveNoticePeriod] = useState<boolean>(false);
  const [proposedLastWorkingDay, setProposedLastWorkingDay] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() + 30);
    return d.toISOString().split('T')[0];
  });
  const [reason, setReason] = useState<string>('');
  const [detailedNotes, setDetailedNotes] = useState<string>('');
  const [siteManagerComments, setSiteManagerComments] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Filter selectable employees (only Active, Probation, On Leave)
  const selectableEmployees = useMemo(() => {
    return employees.filter(e => {
      const isEligible = e.status === 'Active' || e.status === 'Probation' || e.status === 'On Leave';
      if (!isEligible) return false;
      if (!empSearch.trim()) return true;
      const q = empSearch.toLowerCase();
      return (
        e.name.toLowerCase().includes(q) ||
        e.empNo.toLowerCase().includes(q) ||
        (e.qid && e.qid.includes(q)) ||
        (e.department && e.department.toLowerCase().includes(q)) ||
        (e.project && e.project.toLowerCase().includes(q))
      );
    });
  }, [employees, empSearch]);

  const selectedEmployee = useMemo(() => {
    return employees.find(e => e.id === selectedEmpId) || null;
  }, [employees, selectedEmpId]);

  const currentTenant = (company?.tenantId || DEFAULT_TENANT_ID).toLowerCase();

  const separationStages = useMemo(() => {
    return resolveSeparationWorkflowChain(approvalWorkflowConfigs, {
      project: selectedEmployee?.project,
      department: selectedEmployee?.department,
      tenantId: currentTenant
    });
  }, [approvalWorkflowConfigs, selectedEmployee, currentTenant]);

  const firstActiveStage = separationStages[0] || null;
  const unassignedSeparationStages = separationStages.filter(s => !s.approver);
  const hasUnassignedSeparationApprover = unassignedSeparationStages.length > 0;

  // Recalculate proposed last working day when notice date or notice period changes
  const handleNoticeDateChange = (newDate: string) => {
    setNoticeDate(newDate);
    if (!waiveNoticePeriod && newDate) {
      const d = new Date(newDate);
      d.setDate(d.getDate() + noticePeriodDays);
      setProposedLastWorkingDay(d.toISOString().split('T')[0]);
    }
  };

  const handlePeriodDaysChange = (days: number) => {
    setNoticePeriodDays(days);
    if (!waiveNoticePeriod && noticeDate) {
      const d = new Date(noticeDate);
      d.setDate(d.getDate() + days);
      setProposedLastWorkingDay(d.toISOString().split('T')[0]);
    }
  };

  const handleWaiveNoticeToggle = (checked: boolean) => {
    setWaiveNoticePeriod(checked);
    if (checked) {
      // Immediate or short notice
      setProposedLastWorkingDay(noticeDate);
    } else {
      const d = new Date(noticeDate);
      d.setDate(d.getDate() + noticePeriodDays);
      setProposedLastWorkingDay(d.toISOString().split('T')[0]);
    }
  };

  // Quick preset reasons
  const resignationPresets = [
    'Better career opportunity and personal relocation',
    'Higher studies admission abroad',
    'Personal & family obligations in home country',
    'Health and medical recovery requirements',
    'Contract term completion - non-renewal on personal grounds'
  ];

  const terminationPresets = [
    'Redundancy / Site project demobilization and work closure',
    'Repeated safety and HSE violation on construction site (Article 61)',
    'Substandard performance during probation assessment',
    'Gross negligence or violation of company operating guidelines',
    'Continued unauthorized absence from worksite without notice'
  ];

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmployee) {
      setErrorMsg('Please select an employee for the separation request.');
      return;
    }
    if (!reason.trim()) {
      setErrorMsg('Please enter or select a specific reason for separation.');
      return;
    }

    try {
      const submitterName = currentUser?.name || 'Site Engineer';
      const submitterRole = currentRole === 'Super Admin' 
        ? 'Site Coordinator / Site Engineer' 
        : (currentRole || 'Site Coordinator / Site Engineer');

      const assignedApproversSnapshot: Record<string, ApproverRef> = {};
      separationStages.forEach(st => {
        if (st.approver) {
          assignedApproversSnapshot[st.stageKey] = st.approver;
          st.aliasKeys.forEach(alias => {
            assignedApproversSnapshot[alias] = st.approver as ApproverRef;
          });
        }
      });

      const created = submitSeparationRequest({
        employeeId: selectedEmployee.id,
        empNo: selectedEmployee.empNo,
        employeeName: selectedEmployee.name,
        designation: selectedEmployee.designation,
        department: selectedEmployee.department,
        project: selectedEmployee.project || 'General Site Operations',
        qid: selectedEmployee.qid || 'N/A',
        doj: selectedEmployee.doj || '2023-01-01',
        requestType,
        reason: reason.trim(),
        detailedNotes: detailedNotes.trim(),
        submissionDate: new Date().toISOString().split('T')[0],
        noticeDate,
        proposedLastWorkingDay,
        actualLastWorkingDay: proposedLastWorkingDay,
        noticePeriodDays: waiveNoticePeriod ? 0 : noticePeriodDays,
        waiveNoticePeriod,
        assignedApprovers: assignedApproversSnapshot,
        submittedBy: {
          name: submitterName,
          role: submitterRole,
          date: new Date().toISOString().split('T')[0],
          comments: siteManagerComments.trim() || `Created & submitted by ${submitterRole}. Handover checklist and clearance initialized.`
        }
      });

      onSuccess?.(created.refNo);
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to submit separation request.');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-3xl shadow-2xl overflow-hidden my-6">
        
        {/* Modal Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-800 bg-slate-950/60">
          <div className="flex items-center space-x-3">
            <div className={`p-2.5 rounded-xl border ${requestType === 'Resignation' ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400' : 'bg-rose-500/10 border-rose-500/30 text-rose-400'}`}>
              <UserMinus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-100">
                Create & Submit DCF ({requestType})
              </h2>
              <p className="text-xs text-slate-400">
                Workflow Step 1: Site Coordinator / Site Engineer – Create and submit the Departmental Clearance Form (DCF)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="m-5 mb-0 p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl flex items-center space-x-2 text-rose-300 text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          
          {/* Request Type Selector (Tabs) */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">
              Separation Type <span className="text-rose-400">*</span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRequestType('Resignation')}
                className={`flex items-center justify-center space-x-2.5 p-3 rounded-xl border text-sm font-semibold transition ${
                  requestType === 'Resignation'
                    ? 'bg-cyan-500/20 border-cyan-500 text-cyan-300 shadow-sm'
                    : 'bg-slate-800/60 border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>Resignation (Voluntary Exit)</span>
              </button>
              <button
                type="button"
                onClick={() => setRequestType('Termination')}
                className={`flex items-center justify-center space-x-2.5 p-3 rounded-xl border text-sm font-semibold transition ${
                  requestType === 'Termination'
                    ? 'bg-rose-500/20 border-rose-500 text-rose-300 shadow-sm'
                    : 'bg-slate-800/60 border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                <ShieldAlert className="w-4 h-4" />
                <span>Termination (Involuntary Exit)</span>
              </button>
            </div>
          </div>

          {/* Employee Selection */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
                Select Employee <span className="text-rose-400">*</span>
              </label>
              <span className="text-[11px] text-slate-400">
                {selectableEmployees.length} Active Employees
              </span>
            </div>

            {/* Quick search input */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search by name, badge #, QID, or project..."
                value={empSearch}
                onChange={e => setEmpSearch(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <select
              value={selectedEmpId}
              onChange={e => setSelectedEmpId(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
              required
            >
              <option value="">-- Choose employee to separate --</option>
              {selectableEmployees.map(emp => (
                <option key={emp.id} value={emp.id}>
                  #{emp.empNo} - {emp.name} ({emp.designation} • {emp.project || emp.department}) - QID: {emp.qid}
                </option>
              ))}
            </select>

            {/* Selected Employee Quick Preview Card */}
            {selectedEmployee && (
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-3 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-slate-500 block">Department:</span>
                  <span className="font-semibold text-slate-300">{selectedEmployee.department}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Project:</span>
                  <span className="font-semibold text-slate-300 truncate block">{selectedEmployee.project || 'General'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Date of Joining:</span>
                  <span className="font-mono text-slate-300">{selectedEmployee.doj}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Basic Salary:</span>
                  <span className="font-semibold text-emerald-400">
                    {canViewSalary(currentRole, currentUser) ? `QAR ${selectedEmployee.basicSalary?.toLocaleString()}` : '•••••• (Confidential)'}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Dates & Notice Period Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Notice Served Date <span className="text-rose-400">*</span>
              </label>
              <input
                type="date"
                value={noticeDate}
                onChange={e => handleNoticeDateChange(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500 font-mono"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Notice Period (Days)
              </label>
              <input
                type="number"
                min="0"
                max="90"
                value={noticePeriodDays}
                disabled={waiveNoticePeriod}
                onChange={e => handlePeriodDaysChange(parseInt(e.target.value) || 0)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500 font-mono disabled:opacity-50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Proposed Last Working Day <span className="text-rose-400">*</span>
              </label>
              <input
                type="date"
                value={proposedLastWorkingDay}
                onChange={e => setProposedLastWorkingDay(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-rose-300 font-bold focus:outline-none focus:border-cyan-500 font-mono"
                required
              />
            </div>
          </div>

          {/* Waive Notice Period Checkbox */}
          <div className="flex items-center space-x-2 text-xs">
            <input
              type="checkbox"
              id="waiveNotice"
              checked={waiveNoticePeriod}
              onChange={e => handleWaiveNoticeToggle(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-cyan-500 focus:ring-0"
            />
            <label htmlFor="waiveNotice" className="text-slate-300 select-none cursor-pointer">
              Waive Notice Period (Immediate exit or mutual agreement under Qatar Labour Law)
            </label>
          </div>

          {/* Reason & Quick Presets */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
                Reason / Grounds for {requestType} <span className="text-rose-400">*</span>
              </label>
              <span className="text-[11px] text-slate-400">Click a preset below or type custom</span>
            </div>

            <div className="flex flex-wrap gap-1.5 mb-2">
              {(requestType === 'Resignation' ? resignationPresets : terminationPresets).map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setReason(preset)}
                  className="text-[10px] bg-slate-800/80 hover:bg-slate-700 text-slate-300 px-2.5 py-1 rounded-lg border border-slate-700 transition text-left"
                >
                  {preset}
                </button>
              ))}
            </div>

            <input
              type="text"
              placeholder={`e.g. ${requestType === 'Resignation' ? 'Higher studies admission abroad' : 'Repeated safety protocol violation (Article 61)'}`}
              value={reason}
              onChange={e => setReason(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
              required
            />
          </div>

          {/* Detailed Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              Detailed Background & Documentation Notes (Optional)
            </label>
            <textarea
              rows={2}
              placeholder="Provide background, warning letter references, or site circumstance details..."
              value={detailedNotes}
              onChange={e => setDetailedNotes(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
            />
          </div>

          {/* Site Manager Endorsement & Handover Comments */}
          <div>
            <label className="block text-xs font-semibold text-cyan-400 mb-1">
              Site Manager Handover Comments & Recommendation <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              placeholder="e.g. Endorsed by Site Engineering team. Replacement handover schedule prepared for Lusail Marina site."
              value={siteManagerComments}
              onChange={e => setSiteManagerComments(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
            />
          </div>

          {/* Configured Clearance Chain & Approvers */}
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 space-y-2.5 text-xs text-slate-400">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-1.5 font-bold text-slate-200">
                <ShieldCheck className="w-4 h-4 text-cyan-400" />
                <span>
                  Configured Separation Clearance Chain ({separationStages.length}-Tier)
                </span>
              </div>
              <span className="text-[10px] text-cyan-400/90 font-mono">
                Company Settings Workflow
              </span>
            </div>

            <div className="space-y-1.5">
              {separationStages.map((st, idx) => (
                <div key={st.stageKey} className="flex items-center justify-between bg-slate-900 border border-slate-800/80 px-2.5 py-1.5 rounded-lg text-[11px] gap-2">
                  <div className="flex items-center space-x-2 min-w-0">
                    <span className="w-4 h-4 rounded-full bg-slate-800 text-slate-300 flex items-center justify-center text-[9px] font-mono font-bold shrink-0">
                      {idx + 1}
                    </span>
                    <span className="text-slate-300 font-semibold truncate">{st.roleTitle}</span>
                    <span className="text-slate-500 text-[10px] hidden sm:inline truncate">
                      ({st.stageLabel})
                    </span>
                  </div>
                  {st.approver ? (
                    <div className="flex items-center space-x-1.5 shrink-0">
                      <span className="text-slate-100 font-semibold">{st.approver.name}</span>
                      <span className="text-slate-400 font-mono text-[10px]">(#{st.approver.empNo})</span>
                      {st.approver.email ? (
                        <span className="text-[10px] text-emerald-400/90 font-mono bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20 hidden sm:inline">
                          {st.approver.email}
                        </span>
                      ) : (
                        <span className="text-[10px] text-amber-400 font-bold bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/30">
                          No email
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-[10px] font-bold text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/30 flex items-center space-x-1 shrink-0">
                      <Clock className="w-3 h-3" />
                      <span>Role Routing ({st.roleTitle})</span>
                    </span>
                  )}
                </div>
              ))}
            </div>

            {hasUnassignedSeparationApprover && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[11px] flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
                <span>
                  {unassignedSeparationStages.map(s => s.roleTitle).join(', ')} has no named individual assigned in <strong>Company Settings → Approval Workflow Settings</strong>; routing will use role-based authorization.
                </span>
              </div>
            )}
          </div>

          {/* Modal Actions */}
          <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white hover:bg-slate-800 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={separationStages.length === 0}
              title={separationStages.length === 0 ? "Enable at least one stage in Approval Workflow Settings" : `Create & Submit DCF to ${firstActiveStage?.roleTitle || 'Approver'}`}
              className={`px-5 py-2.5 rounded-xl text-xs font-bold text-white transition shadow-lg flex items-center space-x-1.5 ${
                separationStages.length === 0
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
                  : requestType === 'Resignation'
                  ? 'bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 shadow-cyan-900/30 cursor-pointer'
                  : 'bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 shadow-rose-900/30 cursor-pointer'
              }`}
            >
              <UserMinus className="w-4 h-4" />
              <span>Create & Submit DCF to {firstActiveStage?.roleTitle || 'Approver'}</span>
            </button>
          </div>

        </form>

      </div>
    </div>
  );
};
