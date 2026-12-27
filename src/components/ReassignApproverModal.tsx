import React, { useState, useMemo } from 'react';
import { useHR } from '../context/HRContext';
import { ApproverRef, Employee, WorkflowModuleKey } from '../types';
import { createApproverRefFromEmployee, DEFAULT_TENANT_ID } from '../utils/workflowApproverUtils';
import { EmployeeSearchPicker } from './EmployeeSearchPicker';
import { UserCheck, AlertTriangle, X, CheckCircle2 } from 'lucide-react';

interface ReassignApproverModalProps {
  isOpen: boolean;
  onClose: () => void;
  moduleKey: WorkflowModuleKey;
  recordId: string;
  recordRef?: string;
  stageKey: string;
  stageLabel: string;
  currentApprover?: ApproverRef | null;
  onReassigned?: (newApprover: ApproverRef, reason: string) => void;
}

export const ReassignApproverModal: React.FC<ReassignApproverModalProps> = ({
  isOpen,
  onClose,
  moduleKey,
  recordId,
  recordRef,
  stageKey,
  stageLabel,
  currentApprover,
  onReassigned
}) => {
  const { 
    company, 
    employees, 
    currentRole, 
    reassignRequestApprover, 
    updateEmployee 
  } = useHR();

  const currentTenantId = (company?.tenantId || DEFAULT_TENANT_ID).toLowerCase();

  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(null);
  const [reason, setReason] = useState('');
  const [inlineEmail, setInlineEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Active employees for current tenant
  const tenantActiveEmployees = useMemo(() => {
    return employees.filter(e => {
      const isAct = e.status === 'Active' || e.status === 'Probation' || e.status === 'On Leave' || e.is_active === true;
      if (!isAct) return false;
      const empTenant = (e.tenantId || DEFAULT_TENANT_ID).trim().toLowerCase();
      return empTenant === currentTenantId;
    });
  }, [employees, currentTenantId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!selectedEmp) {
      setErrorMsg('Please select a new approver from the Employee Directory.');
      return;
    }

    if (!reason.trim()) {
      setErrorMsg('Mandatory reason is required to reassign an approver on an in-flight request.');
      return;
    }

    // Check email
    let effectiveEmail = selectedEmp.email?.trim() || inlineEmail.trim();
    if (!effectiveEmail || !effectiveEmail.includes('@')) {
      setErrorMsg('The selected approver must have a valid corporate email. Please enter email below.');
      return;
    }

    // If inline email was provided, save it to the employee's record
    if (!selectedEmp.email && inlineEmail.trim()) {
      updateEmployee(selectedEmp.id, { email: inlineEmail.trim() });
    }

    setIsSubmitting(true);
    try {
      const approverRef: ApproverRef = {
        employeeId: selectedEmp.id,
        empNo: selectedEmp.empNo || '',
        name: selectedEmp.name || '',
        designation: selectedEmp.designation || '',
        department: selectedEmp.department || '',
        email: effectiveEmail,
        signatureUrl: (selectedEmp as any).signatureUrl || (selectedEmp as any).signature || '',
        stampUrl: (selectedEmp as any).stampUrl || (selectedEmp as any).stamp || ''
      };

      const success = await reassignRequestApprover(moduleKey, recordId, stageKey, approverRef, reason.trim());
      if (success) {
        if (onReassigned) {
          onReassigned(approverRef, reason.trim());
        }
        onClose();
      } else {
        setErrorMsg('Failed to update request with reassigned approver.');
      }
    } catch (err: any) {
      setErrorMsg(`Reassignment failed: ${err?.message || 'Server error'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[80] flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl relative">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded-xl bg-purple-500/20 text-purple-300 border border-purple-500/30 flex items-center justify-center">
              <UserCheck className="w-4 h-4 text-purple-400" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Reassign Stage Approver</h3>
              <p className="text-[11px] text-slate-400">
                {stageLabel} • {recordRef || recordId}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Current Assigned Approver Banner */}
        <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800 text-xs">
          <span className="text-[10px] text-slate-400 uppercase tracking-wider font-bold block mb-1">
            Current Stage Approver:
          </span>
          {currentApprover?.name ? (
            <div className="flex items-center space-x-2 text-slate-200">
              <span className="font-bold">{currentApprover.name}</span>
              <span className="text-amber-400 font-mono text-[11px]">#{currentApprover.empNo}</span>
              <span className="text-slate-400 text-[11px]">({currentApprover.designation})</span>
              {currentApprover.email && (
                <span className="text-blue-400 text-[11px] font-mono">[{currentApprover.email}]</span>
              )}
            </div>
          ) : (
            <span className="text-amber-400 font-bold">⚠️ Approver Not Yet Assigned</span>
          )}
        </div>

        {errorMsg && (
          <div className="p-3 bg-rose-950/60 border border-rose-500/40 rounded-xl text-rose-200 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label className="block text-slate-300 font-bold mb-1">
              Select New Assigned Approver <span className="text-rose-400">*</span>
            </label>
            <EmployeeSearchPicker
              employees={tenantActiveEmployees}
              selectedEmployeeId={selectedEmp?.id || ''}
              onSelectEmployee={(emp) => {
                setSelectedEmp(emp);
                if (emp.email) setInlineEmail(emp.email);
              }}
              placeholder="Search active employee by name or ID..."
              label=""
              required
            />
          </div>

          {/* If selected employee has no email, show email capture */}
          {selectedEmp && !selectedEmp.email && (
            <div className="p-3 bg-amber-950/40 border border-amber-500/40 rounded-xl space-y-1.5">
              <div className="flex items-center gap-1.5 text-amber-300 font-bold text-[11px]">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                <span>Selected employee has no email address</span>
              </div>
              <input
                type="email"
                value={inlineEmail}
                onChange={e => setInlineEmail(e.target.value)}
                placeholder="Enter email to save to employee record (e.g. name@domain.com)"
                className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:ring-1 focus:ring-amber-400"
                required
              />
            </div>
          )}

          <div>
            <label className="block text-slate-300 font-bold mb-1">
              Mandatory Reason for Reassignment <span className="text-rose-400">*</span>
            </label>
            <textarea
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="e.g. Previous approver is on annual leave; reassigned as per General Manager approval..."
              rows={3}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:ring-1 focus:ring-purple-400"
              required
            />
            <span className="text-[10px] text-slate-500 mt-1 block">
              This reason will be permanently recorded into the request approval history and audit trail.
            </span>
          </div>

          <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-xl text-xs shadow flex items-center space-x-1.5 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isSubmitting ? 'Reassigning...' : 'Confirm Reassignment'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
