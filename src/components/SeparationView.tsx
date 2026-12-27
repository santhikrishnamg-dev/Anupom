import React, { useState, useMemo, useEffect } from 'react';
import { 
  UserMinus, 
  FileText, 
  ShieldAlert, 
  CheckCircle2, 
  Clock, 
  AlertTriangle, 
  Search, 
  Printer, 
  Plus, 
  ChevronRight, 
  ChevronDown, 
  Lock, 
  Unlock, 
  Building2, 
  Briefcase, 
  UserCheck, 
  DollarSign, 
  RotateCcw, 
  FileCheck2, 
  Send, 
  XCircle,
  ArrowRight,
  Trash2,
  Edit3,
  BadgeCheck,
  Truck
} from 'lucide-react';
import { 
  SeparationRequest, 
  SeparationType, 
  SeparationWorkflowStatus, 
  DCFDepartment, 
  DCFSignOffStatus, 
  DCFChecklistItem, 
  DCFApprovalStage,
  UserRole,
  ApproverRef,
  isHRAuthorizedUser
} from '../types';
import { useHR } from '../context/HRContext';
import { NewSeparationRequestModal } from './NewSeparationRequestModal';
import { SeparationLetterModal } from './SeparationLetterModal';
import { DCFPrintModal } from './DCFPrintModal';
import { SeparationSettlementModal } from './SeparationSettlementModal';
import { ReassignApproverModal } from './ReassignApproverModal';
import { EditDCFModal } from './EditDCFModal';
import { formatSeparationDate, formatQAR } from '../utils/separationPdfGenerator';
import { validateDCFAssetClearance, HeldCustodyItem } from '../utils/assetCustodyUtils';
import { getQatarTodayISO } from '../utils/qatarDateMoney';
import {
  DEFAULT_TENANT_ID,
  resolveSeparationWorkflowChain,
  getCanonicalSeparationStageKey,
  SeparationResolvedStage,
  authorizeWorkflowStageAction,
  isBaseUserSuperAdmin,
  isGenuineSuperAdminUser
} from '../utils/workflowApproverUtils';
import { canUserActOnSeparationRequest } from '../utils/dcfNotifications';

interface SeparationViewProps {
  onNavigateToEmployee?: (empId: string) => void;
  focusedRequestId?: string | null;
  onClearFocusedRequest?: () => void;
  onBackToPortal?: () => void;
}

export const SeparationView: React.FC<SeparationViewProps> = ({
  onNavigateToEmployee,
  focusedRequestId,
  onClearFocusedRequest,
  onBackToPortal
}) => {
  const { 
    company,
    approvalWorkflowConfigs,
    canUserApproveStage,
    separationRequests, 
    submitSeparationRequest,
    approveDCFWorkflowStep,
    returnDCFWorkflowStep,
    resubmitDCFWorkflowStep,
    rejectDCFWorkflowStep,
    updateDCFRow, 
    completeSeparation, 
    deleteSeparationRequest,
    resetSeparationRequests,
    assets,
    itemIssuances,
    fleetFines = [],
    fleetAccidentCases = [],
    returnAsset,
    returnIssuedItem,
    currentUser, 
    currentRole,
    setCurrentRole,
    canViewSalary,
    firebaseConnected,
    firebaseSyncing
  } = useHR();

  const canViewFinancial = canViewSalary(currentRole, currentUser);
  const hasHRAccess = isHRAuthorizedUser(currentRole, currentUser);

  const currentTenant = (company?.tenantId || DEFAULT_TENANT_ID).toLowerCase();

  const globalSeparationChain = useMemo(() => {
    return resolveSeparationWorkflowChain(approvalWorkflowConfigs, { tenantId: currentTenant });
  }, [approvalWorkflowConfigs, currentTenant]);

  // Search & Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | SeparationType>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | SeparationWorkflowStatus>('All');
  const [myPendingOnly, setMyPendingOnly] = useState(false);
  const [expandedRequestId, setExpandedRequestId] = useState<string | null>(() => focusedRequestId || null);

  useEffect(() => {
    if (!focusedRequestId) return;
    const match = separationRequests.find(r => r.id === focusedRequestId);
    if (!match) return;
    setExpandedRequestId(focusedRequestId);
    setTypeFilter('All');
    setStatusFilter('All');
    setMyPendingOnly(false);
    setSearchTerm('');
    const timer = setTimeout(() => {
      document.getElementById(`sep-row-${focusedRequestId}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      onClearFocusedRequest?.();
    }, 80);
    return () => clearTimeout(timer);
  }, [focusedRequestId, separationRequests, onClearFocusedRequest]);

  // Modals state
  const [showNewModal, setShowNewModal] = useState(false);
  const [newModalType, setNewModalType] = useState<SeparationType>('Resignation');
  const [selectedForLetter, setSelectedForLetter] = useState<SeparationRequest | null>(null);
  const [selectedForDCF, setSelectedForDCF] = useState<SeparationRequest | null>(null);
  const [selectedForSettlement, setSelectedForSettlement] = useState<SeparationRequest | null>(null);
  const [selectedForEditDCF, setSelectedForEditDCF] = useState<SeparationRequest | null>(null);
  const [reassignSeparationTarget, setReassignSeparationTarget] = useState<{
    req: SeparationRequest;
    stageKey: string;
    stageLabel: string;
    currentApprover?: ApproverRef | null;
  } | null>(null);

  // Workflow Action Dialogs state (Approve, Return, Reject, Resubmit)
  const [workflowDialog, setWorkflowDialog] = useState<{
    action: 'approve' | 'return' | 'reject' | 'resubmit';
    request: SeparationRequest;
    currentStage: DCFApprovalStage;
    targetStage?: DCFApprovalStage;
  } | null>(null);

  const [workflowRemarks, setWorkflowRemarks] = useState('');
  const [workflowTargetStage, setWorkflowTargetStage] = useState<DCFApprovalStage>('Site Coordinator / Site Engineer');
  const [workflowError, setWorkflowError] = useState<string | null>(null);

  // DCF Row Signoff Dialog state
  const [actionDialog, setActionDialog] = useState<{
    type: 'dcf-signoff';
    request: SeparationRequest;
    department: DCFDepartment;
  } | null>(null);

  const [dcfSignoffStatus, setDcfSignoffStatus] = useState<DCFSignOffStatus>('Cleared');
  const [dcfRemarks, setDcfRemarks] = useState('');
  const [dcfSignatoryName, setDcfSignatoryName] = useState('');
  const [dcfSignatoryRole, setDcfSignatoryRole] = useState('');
  const [dcfChecklistState, setDcfChecklistState] = useState<DCFChecklistItem[]>([]);
  const [dcfSignoffError, setDcfSignoffError] = useState<string | null>(null);

  // Quick Vehicle & Asset Return inside DCF Verification Panel
  const [quickReturnTarget, setQuickReturnTarget] = useState<{
    request: SeparationRequest;
    item: HeldCustodyItem;
  } | null>(null);
  const [quickReturnDate, setQuickReturnDate] = useState<string>(() => getQatarTodayISO());
  const [quickReturnCondition, setQuickReturnCondition] = useState<'New' | 'Good' | 'Fair' | 'Damaged'>('Good');
  const [quickReturnOdometer, setQuickReturnOdometer] = useState<string>('');
  const [quickReturnNotes, setQuickReturnNotes] = useState<string>('');
  const [confirmDialog, setConfirmDialog] = useState<{ kind: 'reset-all' | 'delete-one'; req?: SeparationRequest } | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (confirmDialog) { setConfirmDialog(null); return; }
      if (quickReturnTarget) { setQuickReturnTarget(null); return; }
      if (actionDialog) { setActionDialog(null); return; }
      if (workflowDialog) { setWorkflowDialog(null); return; }
      if (reassignSeparationTarget) { setReassignSeparationTarget(null); return; }
      if (selectedForEditDCF) { setSelectedForEditDCF(null); return; }
      if (selectedForSettlement) { setSelectedForSettlement(null); return; }
      if (selectedForDCF) { setSelectedForDCF(null); return; }
      if (selectedForLetter) { setSelectedForLetter(null); return; }
      if (showNewModal) { setShowNewModal(false); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDialog, quickReturnTarget, actionDialog, workflowDialog, reassignSeparationTarget, selectedForEditDCF, selectedForSettlement, selectedForDCF, selectedForLetter, showNewModal]);

  const myPendingRequestIds = useMemo(() => {
    const ids = new Set<string>();
    for (const req of separationRequests) {
      if (
        canUserActOnSeparationRequest({
          req,
          currentUser,
          currentRole,
          configs: approvalWorkflowConfigs,
          tenantId: currentTenant
        })
      ) {
        ids.add(req.id);
      }
    }
    return ids;
  }, [separationRequests, currentUser, currentRole, approvalWorkflowConfigs, currentTenant]);

  // Filtered requests
  const filteredRequests = useMemo(() => {
    return separationRequests.filter(req => {
      if (myPendingOnly && !myPendingRequestIds.has(req.id)) return false;
      if (typeFilter !== 'All' && req.requestType !== typeFilter) return false;
      if (statusFilter !== 'All' && req.status !== statusFilter) return false;

      if (!searchTerm.trim()) return true;
      const q = searchTerm.toLowerCase();
      return (
        req.employeeName.toLowerCase().includes(q) ||
        req.empNo.toLowerCase().includes(q) ||
        (req.qid && req.qid.includes(q)) ||
        req.refNo.toLowerCase().includes(q) ||
        (req.dcf?.dcfNumber && req.dcf.dcfNumber.toLowerCase().includes(q)) ||
        (req.project && req.project.toLowerCase().includes(q)) ||
        (req.department && req.department.toLowerCase().includes(q))
      );
    });
  }, [separationRequests, myPendingOnly, myPendingRequestIds, typeFilter, statusFilter, searchTerm]);

  // Summary Metrics
  const metrics = useMemo(() => {
    const total = separationRequests.length;
    const resignations = separationRequests.filter(r => r.requestType === 'Resignation').length;
    const terminations = separationRequests.filter(r => r.requestType === 'Termination').length;
    
    const pendingSiteInCharge = separationRequests.filter(r => r.status === 'Pending Site In-Charge' || r.currentApprovalStage === 'Site In-Charge').length;
    const pendingPM = separationRequests.filter(r => r.status === 'Pending Project Manager' || r.currentApprovalStage === 'Project Manager').length;
    const pendingHR = separationRequests.filter(r => r.status === 'Pending HR Manager' || r.currentApprovalStage === 'HR Manager' || r.status === 'Under HR Review').length;
    const pendingGM = separationRequests.filter(r => r.status === 'Pending General Manager' || r.currentApprovalStage === 'General Manager' || r.status === 'Pending Management Approval').length;
    const pendingAccounts = separationRequests.filter(r => r.status === 'Pending Accounts Settlement' || r.currentApprovalStage === 'Accounts').length;
    const completedClosed = separationRequests.filter(r => r.status === 'Completed/Closed' || r.status === 'Completed').length;
    const returnedCount = separationRequests.filter(r => r.status === 'Returned').length;

    const totalSettlementExposureQAR = separationRequests.reduce((acc, r) => {
      if (r.status !== 'Rejected' && r.settlement) {
        return acc + (r.settlement.netPayable || 0);
      }
      return acc;
    }, 0);

    return {
      total,
      resignations,
      terminations,
      pendingSiteInCharge,
      pendingPM,
      pendingHR,
      pendingGM,
      pendingAccounts,
      completedClosed,
      returnedCount,
      totalSettlementExposureQAR
    };
  }, [separationRequests]);

  // Authorization fallback check (used ONLY when no specific person is assigned for a stage)
  const getStageFallbackRoles = (stage: DCFApprovalStage | undefined): string[] => {
    switch (stage) {
      case 'Site Coordinator / Site Engineer':
        return ['Project Engineer', 'Site Coordinator / Site Engineer', 'Department Manager', 'Employee'];
      case 'Site In-Charge':
        return ['Project Engineer', 'Department Manager', 'Site In-Charge'];
      case 'Project Manager':
        return ['Project Manager'];
      case 'HR Manager':
        return ['HR Admin'];
      case 'General Manager':
        return ['General Manager'];
      case 'Accounts':
        return ['Finance/Payroll Officer', 'Accounts'];
      default:
        return [];
    }
  };

  const canRoleActOnStage = (role: UserRole, stage: DCFApprovalStage | undefined): boolean => {
    if (isGenuineSuperAdminUser(currentUser, role)) return true;
    if (!stage) return false;
    const fallbacks = getStageFallbackRoles(stage);
    return fallbacks.some(r => r.toLowerCase() === (role || '').trim().toLowerCase());
  };

  const isRoleSwitcherAllowed = isBaseUserSuperAdmin(currentUser);

  // Get mapped role title for stage
  const getStageRoleName = (stage: DCFApprovalStage | undefined): string => {
    switch (stage) {
      case 'Site Coordinator / Site Engineer':
        return 'Site Coordinator / Site Engineer (Project Engineer)';
      case 'Site In-Charge':
        return 'Site In-Charge (Project Engineer / Dept Mgr)';
      case 'Project Manager':
        return 'Project Manager';
      case 'HR Manager':
        return 'HR Manager (HR Admin)';
      case 'General Manager':
        return 'General Manager';
      case 'Accounts':
        return 'Accounts (Finance/Payroll Officer)';
      case 'Completed/Closed':
        return 'Completed/Closed';
      default:
        return stage || 'Pending Approver';
    }
  };

  // Open Approval Dialog
  const handleOpenApproveDialog = (req: SeparationRequest) => {
    const reqChain = resolveSeparationWorkflowChain(approvalWorkflowConfigs, {
      project: req.project,
      department: req.department,
      tenantId: currentTenant
    });
    const stage = req.currentApprovalStage || reqChain[0]?.dcfStage || 'Site In-Charge';
    setWorkflowError(null);
    setWorkflowDialog({
      action: 'approve',
      request: req,
      currentStage: stage
    });
    setWorkflowRemarks(
      stage === 'Site In-Charge' ? 'Site clearance verified. All access passes, tools, and drawing files surrendered on site.' :
      stage === 'Project Manager' ? 'Project clearance verified. Project warehouse assets and IT equipment surrender endorsed.' :
      stage === 'HR Manager' ? 'HR clearance verified. Qatar Labour Law Articles 49, 54 & 79 statutory benefits audited.' :
      stage === 'General Manager' ? 'Executive management approval granted. Proceed to next configured clearance stage.' :
      'Clearance endorsed.'
    );
  };

  // Open Return Dialog
  const handleOpenReturnDialog = (req: SeparationRequest) => {
    const reqChain = resolveSeparationWorkflowChain(approvalWorkflowConfigs, {
      project: req.project,
      department: req.department,
      tenantId: currentTenant
    });
    const stage = req.currentApprovalStage || reqChain[0]?.dcfStage || 'Site In-Charge';
    const currIdx = reqChain.findIndex(s => s.dcfStage === stage);
    const defaultTarget: DCFApprovalStage =
      currIdx > 0 ? reqChain[currIdx - 1].dcfStage : 'Site Coordinator / Site Engineer';

    setWorkflowTargetStage(defaultTarget);
    setWorkflowDialog({
      action: 'return',
      request: req,
      currentStage: stage,
      targetStage: defaultTarget
    });
    setWorkflowRemarks('Discrepancy noted in asset return / clearance verification. Returned for correction and resubmission.');
  };

  // Open Reject Dialog
  const handleOpenRejectDialog = (req: SeparationRequest) => {
    const stage = req.currentApprovalStage || 'Site In-Charge';
    setWorkflowDialog({
      action: 'reject',
      request: req,
      currentStage: stage
    });
    setWorkflowRemarks('Separation request rejected.');
  };

  // Open Resubmit Dialog
  const handleOpenResubmitDialog = (req: SeparationRequest) => {
    setWorkflowDialog({
      action: 'resubmit',
      request: req,
      currentStage: req.currentApprovalStage || 'Site Coordinator / Site Engineer'
    });
    setWorkflowRemarks('Required corrections completed and handover documents updated. Resubmitted for clearance review.');
  };

  // Execute Workflow Action
  const handleExecuteWorkflowAction = () => {
    if (!workflowDialog) return;

    const { action, request, currentStage } = workflowDialog;
    const actorName = currentUser?.name || 'Authorized Signatory';
    const actorRole = currentRole || 'Manager';

    if (action === 'approve') {
      const res = approveDCFWorkflowStep(request.id, currentStage, {
        name: actorName,
        role: actorRole,
        remarks: workflowRemarks.trim() || `Approved by ${actorRole}.`
      });
      if (res && !res.ok) {
        setWorkflowError(res.message || 'Mandatory vehicle/asset return required before approving this DCF stage.');
        return;
      }
    } else if (action === 'return') {
      returnDCFWorkflowStep(request.id, currentStage, {
        name: actorName,
        role: actorRole,
        remarks: workflowRemarks.trim() || `Returned by ${actorRole} for correction.`,
        targetStage: workflowTargetStage
      });
    } else if (action === 'reject') {
      rejectDCFWorkflowStep(request.id, currentStage, {
        name: actorName,
        role: actorRole,
        remarks: workflowRemarks.trim() || `Rejected by ${actorRole}.`
      });
    } else if (action === 'resubmit') {
      resubmitDCFWorkflowStep(request.id, {
        name: actorName,
        role: actorRole,
        remarks: workflowRemarks.trim() || `Resubmitted by ${actorRole}.`
      });
    }

    setWorkflowError(null);
    setWorkflowDialog(null);
    setWorkflowRemarks('');
  };

  // Open DCF Signoff Dialog for a specific department row
  const handleOpenDCFSignoff = (req: SeparationRequest, dept: DCFDepartment) => {
    if (!req.dcf) return;
    const row = req.dcf.rows[dept];
    const assetCheck =
      dept === 'Store/Assets'
        ? validateDCFAssetClearance(req.employeeId, req.empNo, assets, itemIssuances)
        : null;
    setDcfSignoffError(null);
    setActionDialog({ type: 'dcf-signoff', request: req, department: dept });
    if (assetCheck && !assetCheck.canClear) {
      setDcfSignoffStatus(row?.status === 'Hold' || row?.status === 'Pending' ? row.status : 'Hold');
    } else {
      setDcfSignoffStatus(row?.status === 'Pending' ? 'Cleared' : (row?.status || 'Cleared'));
    }
    setDcfRemarks(row?.remarks || `All ${dept} assets and handover checklists verified.`);
    setDcfSignatoryName(row?.signatoryName || (currentUser?.name || 'Department Signatory'));
    setDcfSignatoryRole(row?.signatoryRole || `${dept} Representative`);
    setDcfChecklistState(row?.checklist ? JSON.parse(JSON.stringify(row.checklist)) : []);
  };

  // Execute DCF Row Signoff Save
  const handleSaveDCFRowSignoff = () => {
    if (!actionDialog) return;
    const res = updateDCFRow(actionDialog.request.id, actionDialog.department, {
      status: dcfSignoffStatus,
      signatoryName: dcfSignatoryName,
      signatoryRole: dcfSignatoryRole,
      remarks: dcfRemarks,
      checklist: dcfChecklistState
    });
    if (res && !res.ok) {
      setDcfSignoffError(res.message || 'Return all assigned vehicles and company assets before clearing Store/Assets DCF.');
      return;
    }
    setDcfSignoffError(null);
    setActionDialog(null);
  };

  const handleOpenQuickReturn = (req: SeparationRequest, item: HeldCustodyItem) => {
    setQuickReturnTarget({ request: req, item });
    setQuickReturnDate(getQatarTodayISO());
    setQuickReturnCondition('Good');
    setQuickReturnOdometer(item.odometerOnIssue !== undefined ? String(item.odometerOnIssue) : '');
    setQuickReturnNotes(`Returned for DCF Exit Clearance (${req.refNo})`);
  };

  const handleConfirmQuickReturn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickReturnTarget) return;
    const { item } = quickReturnTarget;
    const odo = quickReturnOdometer ? Number(quickReturnOdometer) : undefined;
    const actor = currentUser?.name || currentRole || 'Storekeeper / HR';

    if (item.issuanceId && item.source !== 'asset') {
      returnIssuedItem(
        item.issuanceId,
        quickReturnCondition,
        quickReturnNotes.trim() || `Returned for DCF Exit Clearance (${quickReturnTarget.request.refNo})`,
        { odometerOnReturn: odo, returnedBy: actor, returnDate: quickReturnDate }
      );
    } else if (item.assetId) {
      returnAsset(
        item.assetId,
        quickReturnCondition,
        quickReturnNotes.trim() || `Returned for DCF Exit Clearance (${quickReturnTarget.request.refNo})`,
        { odometerOnReturn: odo, returnedBy: actor, returnDate: quickReturnDate }
      );
    } else if (item.issuanceId) {
      returnIssuedItem(
        item.issuanceId,
        quickReturnCondition,
        quickReturnNotes.trim() || `Returned for DCF Exit Clearance (${quickReturnTarget.request.refNo})`,
        { odometerOnReturn: odo, returnedBy: actor, returnDate: quickReturnDate }
      );
    }
    setQuickReturnTarget(null);
  };

  // Helper for status badge styling
  const getStatusBadge = (status: SeparationWorkflowStatus) => {
    switch (status) {
      case 'Pending Site In-Charge':
      case 'Submitted':
        return (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/10 text-amber-300 border border-amber-500/30 inline-flex items-center gap-1 whitespace-nowrap">
            <Clock className="w-3 h-3 text-amber-400 shrink-0" />
            <span>2 · Site In-Charge</span>
          </span>
        );
      case 'Pending Project Manager':
        return (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-500/10 text-blue-300 border border-blue-500/30 inline-flex items-center gap-1 whitespace-nowrap">
            <Clock className="w-3 h-3 text-blue-400 shrink-0" />
            <span>3 · Project Mgr</span>
          </span>
        );
      case 'Pending HR Manager':
      case 'Under HR Review':
        return (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-500/10 text-indigo-300 border border-indigo-500/30 inline-flex items-center gap-1 whitespace-nowrap">
            <Clock className="w-3 h-3 text-indigo-400 shrink-0" />
            <span>4 · HR Manager</span>
          </span>
        );
      case 'Pending General Manager':
      case 'Pending Management Approval':
        return (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-purple-500/10 text-purple-300 border border-purple-500/30 inline-flex items-center gap-1 whitespace-nowrap">
            <Clock className="w-3 h-3 text-purple-400 shrink-0" />
            <span>5 · General Mgr</span>
          </span>
        );
      case 'Pending Accounts Settlement':
        return (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-teal-500/10 text-teal-300 border border-teal-500/30 inline-flex items-center gap-1 whitespace-nowrap">
            <DollarSign className="w-3 h-3 text-teal-400 shrink-0" />
            <span>6 · Accounts</span>
          </span>
        );
      case 'Completed/Closed':
      case 'Completed':
        return (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 inline-flex items-center gap-1 whitespace-nowrap">
            <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
            <span>Completed</span>
          </span>
        );
      case 'Returned':
        return (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-500/15 text-rose-300 border border-rose-500/40 inline-flex items-center gap-1 whitespace-nowrap">
            <RotateCcw className="w-3 h-3 text-rose-400 shrink-0" />
            <span>Returned</span>
          </span>
        );
      case 'Rejected':
        return (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-rose-900/40 text-rose-300 border border-rose-700/50 inline-flex items-center gap-1 whitespace-nowrap">
            <XCircle className="w-3 h-3 text-rose-400 shrink-0" />
            <span>Rejected</span>
          </span>
        );
      default:
        return (
          <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-800 text-slate-300 border border-slate-700 inline-flex items-center whitespace-nowrap">
            {status}
          </span>
        );
    }
  };

  const departmentsList: DCFDepartment[] = ['Site', 'Store/Assets', 'IT', 'Accounts', 'HR'];

  return (
    <div className="space-y-6">
      
      {/* Top Banner Header */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 sm:p-6 shadow-sm flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2.5 mb-1.5 flex-wrap gap-y-1.5">
            {onBackToPortal && (
              <button
                type="button"
                onClick={onBackToPortal}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition cursor-pointer"
              >
                ← Back to Portal
              </button>
            )}
            <h1 className="text-xl sm:text-2xl font-black text-slate-100 tracking-tight flex items-center space-x-2">
              <UserMinus className="w-6 h-6 text-rose-400" />
              <span>Separation & Departmental Clearance (DCF)</span>
            </h1>
            <span className="text-[11px] bg-rose-500/10 text-rose-300 border border-rose-500/30 px-2.5 py-0.5 rounded-full font-bold">
              Company Workflow ({globalSeparationChain.length + 1}-Step Sequence)
            </span>
            <span
              className={`text-[11px] px-2.5 py-0.5 rounded-full font-semibold inline-flex items-center gap-1.5 border ${
                firebaseSyncing
                  ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                  : firebaseConnected
                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                    : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  firebaseSyncing
                    ? 'bg-amber-400 animate-ping'
                    : firebaseConnected
                      ? 'bg-emerald-400 animate-pulse'
                      : 'bg-slate-500'
                }`}
              />
              <span>{firebaseSyncing ? 'Syncing Live...' : firebaseConnected ? 'Live Real-Time Sync' : 'Local Mode'}</span>
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 max-w-3xl leading-relaxed">
            <strong className="text-cyan-300">Approval Sequence (Company Settings):</strong> Site Coordinator / Site Engineer (Submit DCF)
            {globalSeparationChain.map(st => ` → ${st.roleTitle} (${st.stageLabel})`).join('')}
          </p>
        </div>

        {/* Action Buttons: Create DCF & Clear Sample Data */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            onClick={() => {
              setNewModalType('Resignation');
              setShowNewModal(true);
            }}
            className="bg-cyan-600 hover:bg-cyan-500 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-md shadow-cyan-900/30 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Create Resignation DCF</span>
          </button>

          <button
            onClick={() => {
              setNewModalType('Termination');
              setShowNewModal(true);
            }}
            className="bg-rose-600 hover:bg-rose-500 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-md shadow-rose-900/30 whitespace-nowrap"
          >
            <ShieldAlert className="w-4 h-4" />
            <span>Create Termination DCF</span>
          </button>

          {hasHRAccess && (
            <button
              onClick={() => setConfirmDialog({ kind: 'reset-all' })}
              title="Clear all sample data from Separation & DCF"
              className="bg-slate-800 hover:bg-rose-600/80 text-slate-300 hover:text-white px-3 py-2 rounded-xl border border-slate-700 transition flex items-center space-x-1 text-xs font-semibold whitespace-nowrap"
            >
              <Trash2 className="w-4 h-4 text-rose-400 hover:text-white" />
              <span>Clear DCF Data</span>
            </button>
          )}
        </div>
      </div>

      {/* Role Governance & Company Workflow Bar */}
      <div className="bg-slate-900/60 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center space-x-2 flex-wrap">
          {isRoleSwitcherAllowed ? (
            <>
              <span className="text-slate-400 font-semibold">Active Role Switcher (Super Admin):</span>
              <select
                value={currentRole}
                onChange={e => setCurrentRole(e.target.value as UserRole)}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1 text-xs font-bold text-cyan-400 focus:outline-none focus:border-cyan-400"
              >
                <option value="Super Admin">Super Admin (All Stages & Fast-Track Overrides)</option>
                <option value="Project Engineer">Project Engineer (Site Coordinator / Site Engineer & Site In-Charge)</option>
                <option value="Department Manager">Department Manager (Site In-Charge Review)</option>
                <option value="Project Manager">Project Manager (Project Clearance Review)</option>
                <option value="HR Admin">HR Admin (HR Manager Clearance Review)</option>
                <option value="General Manager">General Manager (Executive Management Approval)</option>
                <option value="Finance/Payroll Officer">Finance/Payroll Officer (Accounts Final Settlement Payout)</option>
              </select>
            </>
          ) : (
            <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-700 text-cyan-400 font-bold">
              Role: {currentRole}
            </span>
          )}
          <span className="text-slate-500 text-[11px] hidden sm:inline">
            Logged in: <strong className="text-slate-300">{currentUser?.name || 'Administrator'}</strong>
          </span>
        </div>

        <div className="flex items-center gap-2 text-slate-400 text-[11px] overflow-x-auto whitespace-nowrap scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent w-full min-w-0 flex-nowrap pb-1">
          <span className="text-slate-500 font-semibold shrink-0">Company Workflow:</span>
          <span className="text-cyan-400 font-medium shrink-0">1. Submitter</span>
          {globalSeparationChain.map((st, idx) => {
            const colorClass =
              st.stageKey === 'dcfClearance' ? 'text-amber-400' :
              st.stageKey === 'projectManager' ? 'text-blue-400' :
              st.stageKey === 'hrReview' ? 'text-indigo-400' :
              st.stageKey === 'management' ? 'text-purple-400' :
              'text-emerald-400';
            return (
              <React.Fragment key={st.stageKey}>
                <span className="shrink-0 text-slate-600">→</span>
                <span className={`${colorClass} font-medium shrink-0`} title={st.approver ? `Assigned: ${st.approver.name}` : 'Role-based routing'}>
                  {idx + 2}. {st.roleTitle}{st.approver ? ` (${st.approver.name.split(' ')[0]})` : ''}
                </span>
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 shadow-sm">
          <span className="text-slate-400 text-[11px] font-semibold block">Total DCFs</span>
          <div className="text-xl font-black text-slate-100 mt-1">{metrics.total}</div>
          <span className="text-[10px] text-slate-500">{metrics.resignations} Resign • {metrics.terminations} Term</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 shadow-sm">
          <span className="text-amber-400 text-[11px] font-semibold block">2. Site In-Charge</span>
          <div className="text-xl font-black text-amber-400 mt-1">{metrics.pendingSiteInCharge}</div>
          <span className="text-[10px] text-slate-500">Site Clearance</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 shadow-sm">
          <span className="text-blue-400 text-[11px] font-semibold block">3. Project Mgr</span>
          <div className="text-xl font-black text-blue-400 mt-1">{metrics.pendingPM}</div>
          <span className="text-[10px] text-slate-500">Project Clearance</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 shadow-sm">
          <span className="text-indigo-400 text-[11px] font-semibold block">4. HR Manager</span>
          <div className="text-xl font-black text-indigo-400 mt-1">{metrics.pendingHR}</div>
          <span className="text-[10px] text-slate-500">HR Statutory Review</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 shadow-sm">
          <span className="text-purple-400 text-[11px] font-semibold block">5. General Mgr</span>
          <div className="text-xl font-black text-purple-400 mt-1">{metrics.pendingGM}</div>
          <span className="text-[10px] text-slate-500">Final Mgmt Approval</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 shadow-sm">
          <span className="text-teal-400 text-[11px] font-semibold block">6. Accounts</span>
          <div className="text-xl font-black text-teal-400 mt-1">{metrics.pendingAccounts}</div>
          <span className="text-[10px] text-slate-500">Settlement Payout</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 shadow-sm">
          <span className="text-emerald-400 text-[11px] font-semibold block">7. Completed</span>
          <div className="text-xl font-black text-emerald-400 mt-1">{metrics.completedClosed}</div>
          <span className="text-[10px] text-slate-500">Closed & Separated</span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 shadow-sm">
          <span className="text-rose-400 text-[11px] font-semibold block">Returned</span>
          <div className="text-xl font-black text-rose-400 mt-1">{metrics.returnedCount}</div>
          <span className="text-[10px] text-slate-500">Correction Needed</span>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3 text-xs">
        
        {/* Type & My Pending Filter Buttons */}
        <div className="flex flex-wrap items-center gap-1.5 w-full md:w-auto">
          {(['All', 'Resignation', 'Termination'] as const).map(type => (
            <button
              key={type}
              onClick={() => setTypeFilter(type)}
              className={`px-3 py-1.5 rounded-xl font-bold transition whitespace-nowrap ${
                typeFilter === type
                  ? type === 'Resignation'
                    ? 'bg-cyan-500 text-slate-950 font-extrabold shadow-sm'
                    : type === 'Termination'
                      ? 'bg-rose-500 text-slate-950 font-extrabold shadow-sm'
                      : 'bg-slate-100 text-slate-900 font-extrabold'
                  : 'bg-slate-800/80 hover:bg-slate-700 text-slate-300'
              }`}
            >
              {type === 'All' ? 'All Types' : type}
            </button>
          ))}

          <button
            type="button"
            onClick={() => setMyPendingOnly(prev => !prev)}
            className={`px-3 py-1.5 rounded-xl font-bold transition whitespace-nowrap inline-flex items-center gap-1.5 border ${
              myPendingOnly
                ? 'bg-amber-500 text-slate-950 border-amber-400 font-extrabold shadow-sm'
                : 'bg-slate-800/80 hover:bg-slate-700 text-amber-300 border-amber-500/30'
            }`}
          >
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>My Pending ({myPendingRequestIds.size})</span>
          </button>
        </div>

        {/* Status Dropdown & Search Input */}
        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value as any)}
            className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
          >
            <option value="All">All Approval Stages</option>
            <option value="Pending Site In-Charge">Stage 2: Pending Site In-Charge</option>
            <option value="Pending Project Manager">Stage 3: Pending Project Manager</option>
            <option value="Pending HR Manager">Stage 4: Pending HR Manager</option>
            <option value="Pending General Manager">Stage 5: Pending General Manager</option>
            <option value="Pending Accounts Settlement">Stage 6: Pending Accounts Settlement</option>
            <option value="Returned">Returned for Correction</option>
            <option value="Completed/Closed">Stage 7: Completed / Closed</option>
            <option value="Rejected">Rejected</option>
          </select>

          <div className="relative flex-1 md:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search employee, badge, QID, ref..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

      </div>

      {/* Separation & DCF Clean Listed View (Expands only when user opens a record) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
        {filteredRequests.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-3">
            <UserMinus className="w-10 h-10 mx-auto text-slate-600" />
            <h3 className="text-sm font-bold text-slate-300">No separation requests or DCFs found</h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {myPendingOnly
                ? 'You have no DCF requests pending your approval right now.'
                : 'Create and submit a new Departmental Clearance Form (DCF) using the Create Resignation DCF or Create Termination DCF buttons above.'}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table Column Header */}
            <div className="hidden xl:grid xl:grid-cols-[132px_minmax(0,1.4fr)_92px_minmax(0,1.2fr)_72px_112px_162px_98px] items-center gap-3 px-4 py-2.5 bg-slate-950/85 border-b border-slate-800 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <div>Ref / DCF #</div>
              <div>Employee &amp; Project</div>
              <div>Type</div>
              <div>Pending Approver</div>
              <div>DCF</div>
              <div>Settlement</div>
              <div>Status</div>
              <div className="text-right">Action</div>
            </div>

            <div className="divide-y divide-slate-800/80">
              {filteredRequests.map(req => {
                const isExpanded = expandedRequestId === req.id;
                const dcf = req.dcf;
                const settlement = req.settlement;
                const reqChain: SeparationResolvedStage[] = resolveSeparationWorkflowChain(approvalWorkflowConfigs, {
                  project: req.project,
                  department: req.department,
                  tenantId: currentTenant
                });
                const currentStage: DCFApprovalStage = req.currentApprovalStage || reqChain[0]?.dcfStage || 'Site In-Charge';
                const currentCanonicalKey = getCanonicalSeparationStageKey(currentStage);
                const currentStageConfig = reqChain.find(s => s.dcfStage === currentStage) || null;
                const assignedForCurrentStage = currentCanonicalKey
                  ? (req.assignedApprovers?.[currentCanonicalKey] ||
                     currentStageConfig?.aliasKeys.map(k => req.assignedApprovers?.[k]).find(Boolean) ||
                     currentStageConfig?.approver ||
                     null)
                  : null;
                const cleanPendingRole = req.pendingApproverRole
                  ? req.pendingApproverRole.replace(/\s*\([^)]*\)\s*$/, '').trim()
                  : (currentStageConfig?.roleTitle || currentStage);
                const pendingApprover = cleanPendingRole || currentStageConfig?.roleTitle || currentStage;
                const pendingApproverDisplay = assignedForCurrentStage?.name
                  ? `${assignedForCurrentStage.name} (${pendingApprover})`
                  : pendingApprover;
                const isClosed = req.status === 'Completed/Closed' || req.status === 'Completed';
                const isReturned = req.status === 'Returned';
                const isRejected = req.status === 'Rejected';
                const isSettlementPaid = Boolean(settlement?.isPaid || settlement?.settlementStatus === 'Disbursed');
                const assetClearance = validateDCFAssetClearance(req.employeeId, req.empNo, assets, itemIssuances);

                const isSettlementUnlockedForAccounts =
                  req.currentApprovalStage === 'Accounts' ||
                  req.status === 'Pending Accounts Settlement' ||
                  settlement?.isLocked === false ||
                  isSettlementPaid ||
                  isClosed;

                const isSettlementLocked = !isSettlementUnlockedForAccounts;
                const clearedCount = dcf ? departmentsList.filter(d => dcf.rows[d]?.status === 'Cleared').length : 0;

                const isOriginalSubmitter =
                  Boolean(currentUser?.name) &&
                  req.submittedBy?.name?.trim().toLowerCase() === currentUser?.name?.trim().toLowerCase();

                const canCurrentUserAct = (() => {
                  if (isGenuineSuperAdminUser(currentUser, currentRole)) return true;
                  if (isReturned) {
                    if (currentStage === 'Site Coordinator / Site Engineer') {
                      return isOriginalSubmitter || canRoleActOnStage(currentRole, currentStage);
                    }
                  }
                  if (currentCanonicalKey) {
                    return authorizeWorkflowStageAction({
                      moduleKey: 'separation',
                      stageKey: currentCanonicalKey,
                      currentUser,
                      currentRole,
                      configs: approvalWorkflowConfigs,
                      assignedApprovers: req.assignedApprovers,
                      project: req.project,
                      department: req.department,
                      tenantId: currentTenant,
                      fallbackRoles: getStageFallbackRoles(currentStage)
                    });
                  }
                  return canRoleActOnStage(currentRole, currentStage);
                })();

                const canSignOffDCFRow = (dept: DCFDepartment): boolean => {
                  if (isRejected) return false;
                  if (hasHRAccess) return true;
                  if (isClosed) return false;
                  if (isGenuineSuperAdminUser(currentUser, currentRole)) return true;
                  if (canCurrentUserAct) return true;
                  if (dept === 'HR') return currentRole === 'HR Admin';
                  if (dept === 'Accounts') return currentRole === 'Finance/Payroll Officer' || currentRole === 'Accounts';
                  if (dept === 'Site') {
                    return canUserApproveStage('separation', 'dcfClearance', {
                      record: req,
                      project: req.project,
                      department: req.department,
                      tenantId: currentTenant
                    }) && (currentStage === 'Site In-Charge' || isReturned);
                  }
                  if (dept === 'Store/Assets' || dept === 'IT') {
                    return canUserApproveStage('separation', 'projectManager', {
                      record: req,
                      project: req.project,
                      department: req.department,
                      tenantId: currentTenant
                    }) && (currentStage === 'Project Manager' || isReturned);
                  }
                  return false;
                };

                const lwdDisplay = formatSeparationDate(req.actualLastWorkingDay || req.proposedLastWorkingDay);

                return (
                  <div
                    key={req.id}
                    id={`sep-row-${req.id}`}
                    className={`transition ${
                      isExpanded
                        ? 'bg-slate-900/95'
                        : isReturned
                          ? 'bg-rose-950/15 hover:bg-rose-950/25'
                          : myPendingRequestIds.has(req.id)
                            ? 'bg-cyan-950/10 hover:bg-slate-800/40'
                            : 'hover:bg-slate-800/35'
                    }`}
                  >
                    {/* Desktop Listed Row (>= xl) */}
                    <div
                      onClick={() => setExpandedRequestId(isExpanded ? null : req.id)}
                      className="hidden xl:grid xl:grid-cols-[132px_minmax(0,1.4fr)_92px_minmax(0,1.2fr)_72px_112px_162px_98px] items-center gap-3 px-4 py-3 cursor-pointer text-xs"
                    >
                      {/* Ref / DCF # & LWD */}
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-mono font-bold text-cyan-300 truncate tabular-nums">{req.refNo}</div>
                        {dcf && (
                          <div className="font-mono text-[10px] text-emerald-400 truncate tabular-nums">{dcf.dcfNumber}</div>
                        )}
                        <div className="text-[10px] text-slate-400 truncate tabular-nums">LWD: {lwdDisplay}</div>
                      </div>

                      {/* Employee & Project */}
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="font-bold text-sm text-slate-100 truncate">{req.employeeName}</span>
                          <span className="font-mono text-[10px] text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700 shrink-0 tabular-nums">
                            #{req.empNo}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-slate-400 min-w-0">
                          <span className="truncate">{req.designation}</span>
                          <span className="text-slate-600 shrink-0">•</span>
                          <span className="truncate">{req.project || req.department}</span>
                        </div>
                        {!isClosed && !isRejected && !assetClearance.canClear && (
                          <div className="inline-flex items-center gap-1 text-[10px] text-rose-300 font-semibold">
                            <Truck className="w-3 h-3 text-rose-400 shrink-0" />
                            <span className="tabular-nums">{assetClearance.unreturnedCount} Unreturned Asset(s)</span>
                          </div>
                        )}
                      </div>

                      {/* Type */}
                      <div>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap ${
                            req.requestType === 'Resignation'
                              ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'
                              : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
                          }`}
                        >
                          {req.requestType}
                        </span>
                      </div>

                      {/* Pending Stage / Approver */}
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-medium text-slate-200 truncate" title={pendingApproverDisplay}>
                          {isClosed ? 'Completed' : isRejected ? 'Closed (Rejected)' : pendingApproverDisplay}
                        </div>
                        {myPendingRequestIds.has(req.id) && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300 bg-amber-500/15 border border-amber-500/35 px-1.5 py-0.5 rounded">
                            <Clock className="w-2.5 h-2.5 shrink-0" />
                            <span>Action Needed</span>
                          </span>
                        )}
                      </div>

                      {/* DCF 5-Row Progress */}
                      <div className="space-y-1">
                        <div className={`font-mono font-bold tabular-nums ${clearedCount === 5 ? 'text-emerald-400' : 'text-amber-300'}`}>
                          {dcf ? `${clearedCount}/5` : '—'}
                        </div>
                        {dcf && (
                          <div className="w-12 bg-slate-800 h-1.5 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all ${clearedCount === 5 ? 'bg-emerald-400' : 'bg-amber-400'}`}
                              style={{ width: `${(clearedCount / 5) * 100}%` }}
                            />
                          </div>
                        )}
                      </div>

                      {/* Settlement */}
                      <div className="min-w-0">
                        {!canViewFinancial ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                            <Lock className="w-3 h-3 text-amber-400 shrink-0" />
                            <span>Confidential</span>
                          </span>
                        ) : isSettlementPaid ? (
                          <div className="font-mono font-bold text-emerald-300 truncate tabular-nums">
                            {formatQAR(settlement?.netPayable)}
                            <span className="block text-[10px] text-emerald-400 font-sans">PAID</span>
                          </div>
                        ) : isSettlementLocked ? (
                          <div className="font-mono font-semibold text-amber-300 truncate tabular-nums">
                            {formatQAR(settlement?.netPayable)}
                            <span className="block text-[10px] text-slate-500 font-sans">Locked</span>
                          </div>
                        ) : (
                          <div className="font-mono font-bold text-emerald-400 truncate tabular-nums">
                            {formatQAR(settlement?.netPayable)}
                            <span className="block text-[10px] text-emerald-300 font-sans">Unlocked</span>
                          </div>
                        )}
                      </div>

                      {/* Status */}
                      <div className="min-w-0">
                        {getStatusBadge(req.status)}
                      </div>

                      {/* Action */}
                      <div className="flex items-center justify-end gap-1.5">
                        {hasHRAccess && (
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              setSelectedForEditDCF(req);
                            }}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-cyan-600 text-cyan-300 hover:text-white border border-slate-700 transition cursor-pointer"
                            title="Edit all DCF & Separation fields (HR)"
                            aria-label="Edit DCF"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            setExpandedRequestId(isExpanded ? null : req.id);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                            isExpanded
                              ? 'bg-cyan-600 text-white border-cyan-500'
                              : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                          }`}
                        >
                          <span>{isExpanded ? 'Close' : 'Open'}</span>
                          {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    {/* Compact Tablet / Mobile Listed Row (< xl) */}
                    <div
                      onClick={() => setExpandedRequestId(isExpanded ? null : req.id)}
                      className="xl:hidden p-3.5 sm:p-4 cursor-pointer flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="font-bold text-sm text-slate-100">{req.employeeName}</span>
                          <span className="font-mono text-[10px] text-slate-400 bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700 tabular-nums">
                            #{req.empNo}
                          </span>
                          <span className="font-mono text-[10px] text-cyan-300 bg-cyan-950/70 px-1.5 py-0.5 rounded border border-cyan-800/70 tabular-nums">
                            {req.refNo}
                          </span>
                          {myPendingRequestIds.has(req.id) && (
                            <span className="text-[10px] font-bold text-amber-300 bg-amber-500/15 border border-amber-500/35 px-1.5 py-0.5 rounded">
                              Action Needed
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400">
                          <span className={req.requestType === 'Termination' ? 'text-rose-300 font-semibold' : 'text-cyan-300 font-semibold'}>
                            {req.requestType}
                          </span>
                          <span>{req.project || req.department}</span>
                          <span className="tabular-nums">LWD: {lwdDisplay}</span>
                          <span className="font-mono text-emerald-300 tabular-nums">{clearedCount}/5 DCF</span>
                          {!isClosed && !isRejected && (
                            <span>Pending: <strong className="text-amber-300">{pendingApproverDisplay}</strong></span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
                        {getStatusBadge(req.status)}
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            setExpandedRequestId(isExpanded ? null : req.id);
                          }}
                          className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                            isExpanded
                              ? 'bg-cyan-600 text-white border-cyan-500'
                              : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                          }`}
                        >
                          <span>{isExpanded ? 'Close' : 'Open'}</span>
                          {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    </div>

                    {/* Expanded Full DCF Workspace (Visible ONLY when user opens this record) */}
                    {isExpanded && (
                      <div className="p-4 sm:p-5 border-t border-slate-800 bg-slate-950/75 space-y-6">
                    
                    {/* Return Warning Banner (if returned) */}
                    {isReturned && (
                      <div className="p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-xl flex items-start space-x-3 text-xs text-rose-300">
                        <RotateCcw className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        <div className="space-y-1">
                          <div className="font-bold">
                            DCF Returned for Correction by {req.returnedFromStage || 'Approver'}
                          </div>
                          <div className="text-rose-200">
                            <strong>Reason / Remarks:</strong> "{req.returnedReason || 'Please review and resubmit with requested corrections.'}"
                          </div>
                          <div className="text-[11px] text-rose-400 pt-1">
                            Current Stage: <strong>{req.currentApprovalStage}</strong> • Make corrections and click <strong>Resubmit DCF</strong> below.
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Executive Workflow Status Bar */}
                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="flex items-center space-x-3 flex-wrap">
                        <span className="text-slate-400 font-semibold">Current Approval Stage:</span>
                        <span className="px-2.5 py-1 rounded-lg bg-cyan-950 text-cyan-300 border border-cyan-800 font-bold">
                          {currentStageConfig ? `${currentStageConfig.roleTitle} (${currentStageConfig.stageLabel})` : currentStage}
                        </span>
                        <span className="text-slate-500">•</span>
                        <span className="text-slate-400 font-semibold">Pending Approver:</span>
                        <span className="px-2.5 py-1 rounded-lg bg-amber-950 text-amber-300 border border-amber-800 font-bold">
                          {pendingApproverDisplay}
                        </span>
                      </div>

                      <div className="text-slate-400 text-[11px]">
                        Last Updated: <span className="font-mono text-slate-200">{formatSeparationDate(req.updatedAt)}</span>
                      </div>
                    </div>

                    {/* Visual Dynamic Company-Configured Stepper Bar */}
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                        Approval Sequence ({reqChain.length + 1} Steps — Company Workflow):
                      </div>

                      <div className={`grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs ${
                        reqChain.length + 1 <= 2 ? 'lg:grid-cols-2' :
                        reqChain.length + 1 === 3 ? 'lg:grid-cols-3' :
                        reqChain.length + 1 === 4 ? 'lg:grid-cols-4' :
                        reqChain.length + 1 === 5 ? 'lg:grid-cols-5' :
                        'lg:grid-cols-6'
                      }`}>
                        
                        {/* Step 1: Submitter */}
                        <div className="p-3 rounded-xl border bg-slate-900 border-slate-800 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-cyan-400 text-[10px] uppercase">1. Site Coordinator / Eng</span>
                            <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
                          </div>
                          <div className="font-semibold text-slate-200 truncate">{req.submittedBy.name}</div>
                          <div className="text-[10px] text-slate-500">{formatSeparationDate(req.submittedBy.date)}</div>
                          <div className="text-[10px] text-slate-400 italic truncate" title={req.submittedBy.comments}>
                            "{req.submittedBy.comments || 'DCF submitted'}"
                          </div>
                        </div>

                        {/* Configured Company Approval Stages */}
                        {reqChain.map((stage, sIdx) => {
                          const stepNum = sIdx + 2;
                          const stageHistory = (req.approvalHistory || []).find(
                            h => h.stage === stage.dcfStage && (h.action === 'Approved' || h.action === 'Completed')
                          );
                          const isCurrent = currentStage === stage.dcfStage && !isClosed && !isRejected;
                          const isRet = isReturned && req.returnedFromStage === stage.dcfStage;
                          const currentStageIdx = reqChain.findIndex(s => s.dcfStage === currentStage);
                          const isPassedByOrder = !isReturned && currentStageIdx > sIdx;

                          const isDone =
                            isClosed ||
                            Boolean(stageHistory) ||
                            isPassedByOrder ||
                            (stage.stageKey === 'dcfClearance' && req.dcf?.rows['Site']?.status === 'Cleared') ||
                            (stage.stageKey === 'projectManager' && req.dcf?.rows['Store/Assets']?.status === 'Cleared' && req.dcf?.rows['IT']?.status === 'Cleared') ||
                            (stage.stageKey === 'hrReview' && (req.hrReview?.status === 'Endorsed' || req.dcf?.rows['HR']?.status === 'Cleared')) ||
                            (stage.stageKey === 'management' && req.managementApproval?.status === 'Approved');

                          const snapApprover =
                            req.assignedApprovers?.[stage.stageKey] ||
                            stage.aliasKeys.map(k => req.assignedApprovers?.[k]).find(Boolean) ||
                            stage.approver;

                          const doneBorderClass =
                            stage.stageKey === 'dcfClearance' ? 'bg-slate-900 border-emerald-500/40 text-slate-200' :
                            stage.stageKey === 'projectManager' ? 'bg-slate-900 border-blue-500/40 text-slate-200' :
                            stage.stageKey === 'hrReview' ? 'bg-slate-900 border-indigo-500/40 text-slate-200' :
                            stage.stageKey === 'management' ? 'bg-slate-900 border-purple-500/40 text-slate-200' :
                            'bg-emerald-950/30 border-emerald-500/50 text-emerald-200';

                          const currentBorderClass =
                            stage.stageKey === 'dcfClearance' ? 'bg-amber-950/20 border-amber-500/40 animate-pulse text-amber-200' :
                            stage.stageKey === 'projectManager' ? 'bg-blue-950/20 border-blue-500/40 animate-pulse text-blue-200' :
                            stage.stageKey === 'hrReview' ? 'bg-indigo-950/20 border-indigo-500/40 animate-pulse text-indigo-200' :
                            stage.stageKey === 'management' ? 'bg-purple-950/20 border-purple-500/40 animate-pulse text-purple-200' :
                            'bg-teal-950/20 border-teal-500/40 animate-pulse text-teal-200';

                          const doneIconClass =
                            stage.stageKey === 'dcfClearance' ? 'text-emerald-400' :
                            stage.stageKey === 'projectManager' ? 'text-blue-400' :
                            stage.stageKey === 'hrReview' ? 'text-indigo-400' :
                            stage.stageKey === 'management' ? 'text-purple-400' :
                            'text-emerald-400';

                          const performedByText =
                            stageHistory?.performedBy ||
                            (stage.stageKey === 'dcfClearance' ? req.dcf?.rows['Site']?.signatoryName : undefined) ||
                            (stage.stageKey === 'hrReview' ? req.hrReview?.reviewedBy : undefined) ||
                            (stage.stageKey === 'management' ? req.managementApproval?.approvedBy : undefined) ||
                            `${stage.roleTitle} Approved`;

                          return (
                            <div
                              key={stage.stageKey}
                              className={`p-3 rounded-xl border space-y-1 transition ${
                                isRet
                                  ? 'bg-rose-950/20 border-rose-500/40 text-rose-300'
                                  : isDone
                                    ? doneBorderClass
                                    : isCurrent
                                      ? currentBorderClass
                                      : 'bg-slate-900/40 border-slate-800/60 text-slate-500'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-bold text-[10px] uppercase truncate" title={`${stepNum}. ${stage.roleTitle} — ${stage.stageLabel}`}>
                                  {stepNum}. {stage.roleTitle}
                                </span>
                                {isDone ? (
                                  <CheckCircle2 className={`w-4 h-4 ${doneIconClass} shrink-0`} />
                                ) : isRet ? (
                                  <RotateCcw className="w-4 h-4 text-rose-400 shrink-0" />
                                ) : stage.stageKey === 'accounts' && isCurrent ? (
                                  <Unlock className="w-4 h-4 text-teal-400 shrink-0" />
                                ) : stage.stageKey === 'accounts' && isSettlementLocked ? (
                                  <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                ) : (
                                  <Clock className="w-4 h-4 text-slate-600 shrink-0" />
                                )}
                              </div>
                              <div className="font-semibold truncate">
                                {isDone
                                  ? performedByText
                                  : snapApprover?.name
                                    ? snapApprover.name
                                    : isCurrent
                                      ? 'Pending Review'
                                      : 'Awaiting Review'}
                              </div>
                              <div className="text-[10px] text-slate-500 truncate">
                                {stageHistory?.dateFormatted || stage.stageLabel}
                              </div>
                              {stage.stageKey === 'accounts' ? (
                                canViewFinancial ? (
                                  <div className="text-[10px] font-mono font-bold text-emerald-400">
                                    {formatQAR(settlement?.netPayable)}
                                  </div>
                                ) : (
                                  <div className="text-[10px] text-slate-400 flex items-center space-x-1 truncate" title="Financial settlement restricted to HR, GM, Super Admin & Management">
                                    <Lock className="w-2.5 h-2.5 text-amber-400 shrink-0" />
                                    <span className="truncate">Restricted — HR / GM Only</span>
                                  </div>
                                )
                              ) : (
                                <div className="text-[10px] text-slate-400 truncate" title={stageHistory?.remarks || stage.stageLabel}>
                                  {stageHistory?.remarks || (snapApprover?.email ? snapApprover.email : stage.stageLabel)}
                                </div>
                              )}
                            </div>
                          );
                        })}

                      </div>
                    </div>

                    {/* Sequential Role-Based Approval Action Controls */}
                    {!isClosed && !isRejected && (
                      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-800 pb-2.5">
                          <div>
                            <h4 className="font-bold text-slate-100 text-sm flex items-center space-x-2">
                              <UserCheck className="w-4 h-4 text-cyan-400" />
                              <span>Workflow Action Controls — Pending Stage: {currentStageConfig?.stageLabel || currentStage}</span>
                            </h4>
                            <p className="text-xs text-slate-400">
                              Approver Required: <strong className="text-amber-300">{pendingApproverDisplay}</strong>
                            </p>
                          </div>

                          {!canCurrentUserAct && (
                            <div className="flex items-center space-x-2">
                              <span className="text-[11px] bg-amber-500/10 text-amber-300 border border-amber-500/30 px-2.5 py-1 rounded-lg font-semibold flex items-center space-x-1.5">
                                <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                                <span>View Only — Restricted to Assigned Approver</span>
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Action buttons strictly gated by assigned approver / role authorization */}
                        <div className="flex flex-wrap items-center gap-2.5 pt-1">
                          {canCurrentUserAct ? (
                            isReturned ? (
                              <button
                                onClick={() => handleOpenResubmitDialog(req)}
                                className="bg-cyan-600 hover:bg-cyan-500 text-white px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-md shadow-cyan-900/30"
                              >
                                <RotateCcw className="w-4 h-4" />
                                <span>Resubmit DCF for Review</span>
                              </button>
                            ) : currentStage === 'Accounts' ? (
                              <>
                                <button
                                  onClick={() => setSelectedForSettlement(req)}
                                  className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-lg shadow-emerald-900/30"
                                >
                                  <DollarSign className="w-4 h-4" />
                                  <span>
                                    {canViewFinancial
                                      ? `Complete Final Settlement & Close DCF (${formatQAR(settlement?.netPayable)})`
                                      : 'Complete Final Settlement & Close DCF'}
                                  </span>
                                </button>

                                <button
                                  onClick={() => handleOpenReturnDialog(req)}
                                  className="bg-slate-800 hover:bg-rose-950/40 text-rose-300 border border-rose-500/30 px-3.5 py-2 rounded-xl text-xs font-semibold transition flex items-center space-x-1.5"
                                >
                                  <RotateCcw className="w-3.5 h-3.5 text-rose-400" />
                                  <span>Return DCF (Discrepancy)</span>
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  onClick={() => handleOpenApproveDialog(req)}
                                  className="bg-cyan-600 hover:bg-cyan-500 text-white px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-md shadow-cyan-900/30"
                                >
                                  <CheckCircle2 className="w-4 h-4" />
                                  <span>
                                    Approve {currentStageConfig?.roleTitle || (currentStage === 'Site In-Charge' ? 'Site Clearance' : currentStage === 'Project Manager' ? 'Project Clearance' : currentStage === 'HR Manager' ? 'HR Clearance' : 'Management Authorization')}
                                  </span>
                                  <ArrowRight className="w-3.5 h-3.5 ml-1" />
                                </button>

                                <button
                                  onClick={() => handleOpenReturnDialog(req)}
                                  className="bg-slate-800 hover:bg-rose-950/40 text-rose-300 border border-rose-500/30 px-3.5 py-2 rounded-xl text-xs font-semibold transition flex items-center space-x-1.5"
                                >
                                  <RotateCcw className="w-3.5 h-3.5 text-rose-400" />
                                  <span>Return DCF for Correction</span>
                                </button>

                                <button
                                  onClick={() => handleOpenRejectDialog(req)}
                                  className="bg-slate-800 hover:bg-rose-900/50 text-slate-400 hover:text-rose-200 border border-slate-700 px-3 py-2 rounded-xl text-xs transition flex items-center space-x-1"
                                >
                                  <XCircle className="w-3.5 h-3.5 text-rose-400" />
                                  <span>Reject</span>
                                </button>
                              </>
                            )
                          ) : (
                            <div className="w-full p-3 bg-slate-950/80 border border-slate-800 rounded-xl flex items-center justify-between gap-3 text-xs text-slate-400">
                              <div className="flex items-center space-x-2">
                                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                                <span>
                                  Approval actions for <strong className="text-slate-200">{currentStageConfig?.stageLabel || currentStage}</strong> are restricted to{' '}
                                  <strong className="text-amber-300">{pendingApproverDisplay}</strong>. Your current account ({currentUser?.name || currentRole}) has read-only access at this stage.
                                </span>
                              </div>
                            </div>
                          )}

                          {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && req.status.startsWith('Pending') && (
                            <button
                              onClick={() => {
                                const canonicalKey = currentCanonicalKey || 'dcfClearance';
                                setReassignSeparationTarget({
                                  req,
                                  stageKey: canonicalKey,
                                  stageLabel: currentStageConfig?.stageLabel || req.currentApprovalStage || 'Clearance Stage',
                                  currentApprover: assignedForCurrentStage
                                });
                              }}
                              className="bg-slate-800 hover:bg-cyan-950/60 text-cyan-400 hover:text-cyan-300 border border-slate-700 hover:border-cyan-500/40 px-3.5 py-2 rounded-xl text-xs font-semibold transition flex items-center space-x-1.5"
                              title="Reassign designated approver for this in-flight DCF clearance"
                            >
                              <UserCheck className="w-3.5 h-3.5" />
                              <span>Reassign Approver</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Exit Particulars & Notice Details */}
                    <div className="bg-slate-900 border border-slate-800/90 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                      <div>
                        <span className="text-slate-500 block">Notice Date:</span>
                        <span className="font-semibold text-slate-200">{formatSeparationDate(req.noticeDate)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Notice Period:</span>
                        <span className="font-semibold text-slate-200">
                          {req.noticePeriodDays} Days {req.waiveNoticePeriod ? '(Waived)' : ''}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Last Working Day:</span>
                        <span className="font-semibold text-rose-400">
                          {formatSeparationDate(req.actualLastWorkingDay || req.proposedLastWorkingDay)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Reason for Exit:</span>
                        <span className="font-semibold text-slate-200 truncate block" title={req.reason}>
                          {req.reason}
                        </span>
                      </div>
                    </div>

                    {/* SECTION: DEPARTMENTAL CLEARANCE FORM (DCF) - 5 ROWS WITH SIGN-OFF CONTROLS */}
                    {dcf ? (
                      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-800 pb-3">
                          <div>
                            <h3 className="font-bold text-slate-100 text-sm flex items-center space-x-2">
                              <FileCheck2 className="w-4 h-4 text-cyan-400" />
                              <span>Departmental Clearance Form (DCF) - 5 Sign-Off Rows</span>
                              <span className="font-mono text-xs text-cyan-400 bg-cyan-950 px-2 py-0.5 rounded border border-cyan-800">
                                {dcf.dcfNumber}
                              </span>
                            </h3>
                            <p className="text-xs text-slate-400">
                              Every department must verify asset returns and record status. Settlement stays locked until General Manager approval.
                            </p>
                          </div>

                          <div className="flex items-center space-x-2 shrink-0">
                            {hasHRAccess && (
                              <button
                                onClick={() => setSelectedForEditDCF(req)}
                                className="bg-cyan-600/20 hover:bg-cyan-600 text-cyan-300 hover:text-white px-3 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition border border-cyan-500/40"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Edit All DCF Fields</span>
                              </button>
                            )}
                            <button
                              onClick={() => setSelectedForDCF(req)}
                              className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition border border-slate-700"
                            >
                              <Printer className="w-3.5 h-3.5 text-cyan-400" />
                              <span>Print Official DCF</span>
                            </button>
                          </div>
                        </div>

                        {/* MANDATORY VEHICLE & ASSET RETURN GATE BANNER */}
                        {!assetClearance.canClear ? (
                          <div className="p-3.5 rounded-xl bg-rose-950/35 border border-rose-500/40 space-y-2.5 text-xs">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-start space-x-2.5 text-rose-200">
                                <Truck className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                                <div>
                                  <div className="font-bold text-rose-300">
                                    Mandatory Return Required Before DCF Clearance ({assetClearance.unreturnedCount} Item{assetClearance.unreturnedCount > 1 ? 's' : ''} Still In Custody)
                                  </div>
                                  <div className="text-[11px] text-rose-200/80 mt-0.5">
                                    Store/Assets DCF sign-off, PM/HR/GM approvals, and final separation closure are locked until all issued company vehicles and assets are returned.
                                  </div>
                                </div>
                              </div>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                              {assetClearance.unreturnedItems.map(item => (
                                <div key={item.key} className="bg-slate-950/90 border border-rose-500/30 rounded-lg p-2.5 flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-amber-300">{item.itemCode}</span>
                                      {item.plateNumber && (
                                        <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">{item.plateNumber}</span>
                                      )}
                                    </div>
                                    <div className="font-semibold text-slate-100 truncate mt-0.5">{item.itemName}</div>
                                    <div className="text-[10px] text-slate-400">
                                      Issued {item.issueDate || '—'}{item.project ? ` • ${item.project}` : ''}
                                    </div>
                                  </div>
                                  {(hasHRAccess || canCurrentUserAct || canSignOffDCFRow('Store/Assets')) && (
                                    <button
                                      type="button"
                                      onClick={() => handleOpenQuickReturn(req, item)}
                                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] flex items-center space-x-1 shrink-0 cursor-pointer shadow"
                                    >
                                      <RotateCcw className="w-3 h-3" />
                                      <span>Return Now</span>
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="px-3.5 py-2 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-[11px] text-emerald-300 flex items-center space-x-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                            <span>
                              <strong>Vehicles &amp; Assets Verified:</strong> Zero unreturned company vehicles or returnable assets in custody for {req.employeeName}. Store/Assets DCF clearance unblocked.
                            </span>
                          </div>
                        )}

                        {/* Informational Fleet Compliance Notice (Unpaid Fines / Open Accidents) */}
                        {(() => {
                          const empUnpaidFines = fleetFines.filter(
                            f => !f.paid && (
                              (req.employeeId && f.driverEmployeeId === req.employeeId) ||
                              (req.empNo && f.driverEmpNo === req.empNo)
                            )
                          );
                          const empOpenAccidents = fleetAccidentCases.filter(
                            a => a.status !== 'Closed' && (
                              (req.employeeId && a.driverEmployeeId === req.employeeId) ||
                              (req.empNo && a.driverEmpNo === req.empNo)
                            )
                          );
                          if (empUnpaidFines.length === 0 && empOpenAccidents.length === 0) return null;
                          const unpaidTotalQAR = empUnpaidFines.reduce((sum, f) => sum + (f.amountQAR || 0), 0);
                          return (
                            <div className="px-3.5 py-2.5 rounded-xl bg-amber-950/30 border border-amber-500/35 text-[11px] text-amber-200 flex items-start space-x-2">
                              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                              <div>
                                <div className="font-bold text-amber-300">
                                  Fleet Compliance Notice (Informational)
                                </div>
                                <div className="text-amber-200/85 mt-0.5">
                                  {empUnpaidFines.length > 0 && (
                                    <span>
                                      {empUnpaidFines.length} unpaid traffic fine(s) totaling{' '}
                                      <strong className="font-mono">QAR {unpaidTotalQAR.toLocaleString()}</strong>.{' '}
                                    </span>
                                  )}
                                  {empOpenAccidents.length > 0 && (
                                    <span>
                                      {empOpenAccidents.length} open fleet accident case(s) (
                                      {empOpenAccidents.map(a => a.caseNumber).join(', ')}).
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })()}

                        {/* 5-Department Sign-off Table */}
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                                <th className="py-2.5 px-3">#</th>
                                <th className="py-2.5 px-3">Department</th>
                                <th className="py-2.5 px-3">Status</th>
                                <th className="py-2.5 px-3">Date</th>
                                <th className="py-2.5 px-3">Signatory</th>
                                <th className="py-2.5 px-3">Remarks & Return Audit</th>
                                <th className="py-2.5 px-3 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/60 font-sans">
                              {departmentsList.map((dept, idx) => {
                                const row = dcf.rows[dept];
                                const isCleared = row?.status === 'Cleared';
                                const isHold = row?.status === 'Hold';

                                return (
                                  <tr key={dept} className="hover:bg-slate-850/40 transition">
                                    <td className="py-3 px-3 text-slate-500 font-mono">{idx + 1}</td>
                                    
                                    <td className="py-3 px-3 font-semibold text-slate-200">
                                      <div>{row?.departmentLabel || dept}</div>
                                      <div className="text-[10px] text-slate-500 font-normal">
                                        {dept === 'Site' ? 'Tools, drawings, safety PPE, keys' :
                                         dept === 'Store/Assets' ? 'Fleet vehicles, power tools, uniforms' :
                                         dept === 'IT' ? 'Email suspension, laptop, ERP, SIM' :
                                         dept === 'Accounts' ? 'Petty cash, loans, advances, fuel card' :
                                         'Exit visa permit, health card, archive'}
                                      </div>
                                    </td>

                                    <td className="py-3 px-3">
                                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                        isCleared 
                                          ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' 
                                          : isHold
                                            ? 'bg-rose-500/10 text-rose-400 border-rose-500/30'
                                            : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                      }`}>
                                        {row?.status || 'Pending'}
                                      </span>
                                    </td>

                                    <td className="py-3 px-3 font-mono text-slate-300">
                                      {row?.date ? formatSeparationDate(row.date) : '—'}
                                    </td>

                                    <td className="py-3 px-3 text-slate-300">
                                      <div className="font-medium">{row?.signatoryName || 'Pending'}</div>
                                      <div className="text-[10px] text-slate-500">{row?.signatoryRole}</div>
                                    </td>

                                    <td className="py-3 px-3 text-slate-300 max-w-xs">
                                      <p className="truncate" title={row?.remarks}>{row?.remarks || 'No remarks recorded'}</p>
                                    </td>

                                    <td className="py-3 px-3 text-right">
                                      {canSignOffDCFRow(dept) ? (
                                        <button
                                          onClick={() => handleOpenDCFSignoff(req, dept)}
                                          className="bg-slate-800 hover:bg-cyan-600 text-slate-200 hover:text-white px-2.5 py-1 rounded text-[11px] font-semibold transition border border-slate-700"
                                        >
                                          Sign Off / Edit
                                        </button>
                                      ) : (
                                        <span className="inline-flex items-center space-x-1 text-[10px] text-slate-500 bg-slate-950 px-2 py-1 rounded border border-slate-800">
                                          <Lock className="w-3 h-3 text-slate-600" />
                                          <span>Read-Only</span>
                                        </span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : null}

                    {/* SECTION: FINAL SETTLEMENT SUMMARY BANNER */}
                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center flex-wrap gap-2">
                          <h4 className="font-bold text-slate-200 text-sm flex items-center space-x-1.5">
                            <DollarSign className="w-4 h-4 text-emerald-400" />
                            <span>Final Settlement (Article 54 Gratuity & Article 79 Leave Salary)</span>
                          </h4>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            isSettlementPaid
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              : isSettlementLocked 
                                ? 'bg-amber-500/10 text-amber-400 border-amber-500/30' 
                                : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                          }`}>
                            {isSettlementPaid
                              ? isClosed ? '✓ PAID & DCF CLOSED' : '✓ PAID (MARKED BY HR / ACCOUNTS)'
                              : isSettlementLocked ? '🔒 LOCKED (Pending GM Approval)' : isClosed ? '✓ DISBURSED & CLOSED' : '✓ UNLOCKED FOR ACCOUNTS'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400">
                          {isSettlementPaid
                            ? `Paid via ${settlement?.disbursementMethod || 'WPS Bank Transfer'} on ${formatSeparationDate(settlement?.paidDate || settlement?.disbursedDate)}${settlement?.paymentReference ? ` (Ref: ${settlement.paymentReference})` : ''}.`
                            : isSettlementLocked 
                              ? 'Accounts receives and completes settlement only after General Manager approval is granted.'
                              : isClosed 
                                ? 'Final settlement disbursed and exit clearance closed.'
                                : 'General Manager approval granted! Accounts can now audit, verify, and complete final settlement payout.'}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canViewFinancial ? (
                          <>
                            <button
                              onClick={() => setSelectedForSettlement(req)}
                              className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 ${
                                isSettlementPaid || !isSettlementLocked
                                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-900/30'
                                  : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30'
                              }`}
                            >
                              {isSettlementPaid ? (
                                <BadgeCheck className="w-4 h-4" />
                              ) : isSettlementLocked ? (
                                <Lock className="w-3.5 h-3.5" />
                              ) : (
                                <Unlock className="w-3.5 h-3.5" />
                              )}
                              <span>
                                {hasHRAccess && !isSettlementPaid
                                  ? `View / Mark Paid (${formatQAR(settlement?.netPayable)})`
                                  : `View Settlement Statement (${formatQAR(settlement?.netPayable)})`}
                              </span>
                            </button>
                          </>
                        ) : (
                          <span className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-950 text-amber-300 border border-amber-500/30 flex items-center space-x-1.5">
                            <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>Financial Settlement Restricted to HR, GM, Super Admin & Management</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* SECTION: FULL APPROVAL HISTORY & AUDIT TRAIL */}
                    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-800 pb-2.5">
                        <div className="flex items-center space-x-2">
                          <Clock className="w-4 h-4 text-cyan-400" />
                          <h4 className="font-bold text-slate-100 text-sm">
                            Approval History & Audit Trail
                          </h4>
                          <span className="text-[10px] bg-slate-800 text-slate-400 px-2 py-0.5 rounded-full font-semibold">
                            {(req.approvalHistory || []).length} Records
                          </span>
                        </div>

                        <div className="text-[11px] text-slate-400">
                          Stage: <strong className="text-cyan-400">{currentStage}</strong> • Pending: <strong className="text-amber-300">{pendingApprover}</strong>
                        </div>
                      </div>

                      {/* Approval History List */}
                      {(!req.approvalHistory || req.approvalHistory.length === 0) ? (
                        <p className="text-xs text-slate-500 italic py-2">No approval history entries recorded yet.</p>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                                <th className="py-2 px-2.5">Step / Action</th>
                                <th className="py-2 px-2.5">Approval Stage</th>
                                <th className="py-2 px-2.5">Performed By & Role</th>
                                <th className="py-2 px-2.5">Date & Time</th>
                                <th className="py-2 px-2.5">Routing / Target</th>
                                <th className="py-2 px-2.5">Remarks / Audit Note</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/60 font-sans">
                              {req.approvalHistory.map((hist, hIdx) => {
                                const isApprove = hist.action === 'Approved';
                                const isSubmit = hist.action === 'Submitted';
                                const isResubmit = hist.action === 'Resubmitted';
                                const isReturn = hist.action === 'Returned';
                                const isReject = hist.action === 'Rejected';
                                const isUpdated = hist.action === 'Updated';
                                const isPaidAction = hist.action === 'Paid';

                                return (
                                  <tr key={hist.id || hIdx} className="hover:bg-slate-850/30 transition">
                                    <td className="py-2.5 px-2.5 whitespace-nowrap">
                                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                        isApprove ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30' :
                                        isPaidAction ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' :
                                        isUpdated ? 'bg-amber-500/10 text-amber-300 border-amber-500/30' :
                                        isSubmit ? 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30' :
                                        isResubmit ? 'bg-blue-500/10 text-blue-300 border-blue-500/30' :
                                        isReturn ? 'bg-rose-500/10 text-rose-300 border-rose-500/30' :
                                        isReject ? 'bg-rose-900/40 text-rose-300 border-rose-700/50' :
                                        'bg-purple-500/10 text-purple-300 border-purple-500/30'
                                      }`}>
                                        {hist.action}
                                      </span>
                                    </td>

                                    <td className="py-2.5 px-2.5 font-semibold text-slate-200 whitespace-nowrap">
                                      {hist.stage}
                                    </td>

                                    <td className="py-2.5 px-2.5 text-slate-300 whitespace-nowrap">
                                      <span className="font-medium text-slate-100">{hist.performedBy}</span>
                                      <span className="text-[10px] text-slate-500 block">{hist.roleName}</span>
                                    </td>

                                    <td className="py-2.5 px-2.5 text-slate-300 whitespace-nowrap font-mono text-[11px]">
                                      {hist.dateFormatted || formatSeparationDate(hist.performedAt)}
                                    </td>

                                    <td className="py-2.5 px-2.5 text-slate-300 whitespace-nowrap">
                                      {hist.targetStage ? (
                                        <span className="text-cyan-400 font-medium">→ {hist.targetStage}</span>
                                      ) : hist.previousStage ? (
                                        <span className="text-slate-400">from {hist.previousStage}</span>
                                      ) : '—'}
                                    </td>

                                    <td className="py-2.5 px-2.5 text-slate-300 max-w-sm">
                                      <p className="text-[11px]" title={hist.remarks}>{hist.remarks || 'No remarks provided'}</p>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    {/* Bottom Action Footer for this Request */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs border-t border-slate-800/80">
                      
                      {/* Document generation links */}
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => setSelectedForLetter(req)}
                          className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded-lg border border-slate-700 font-semibold flex items-center space-x-1.5 transition"
                        >
                          <FileText className="w-3.5 h-3.5 text-cyan-400" />
                          <span>Print {req.requestType} Letter</span>
                        </button>

                        {dcf && (
                          <button
                            onClick={() => setSelectedForDCF(req)}
                            className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded-lg border border-slate-700 font-semibold flex items-center space-x-1.5 transition"
                          >
                            <FileCheck2 className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Print DCF Form</span>
                          </button>
                        )}

                        {hasHRAccess && (
                          <button
                            onClick={() => setSelectedForEditDCF(req)}
                            className="bg-cyan-600/20 hover:bg-cyan-600 text-cyan-300 hover:text-white px-3 py-1.5 rounded-lg border border-cyan-500/40 font-semibold flex items-center space-x-1.5 transition"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit All DCF Fields</span>
                          </button>
                        )}
                      </div>

                      {/* Deletion / Cancel & Collapse option */}
                      <div className="flex items-center gap-3">
                        {(isReturned || isRejected || currentStage === reqChain[0]?.dcfStage || req.status === 'Pending Site In-Charge') && (
                          <button
                            onClick={() => setConfirmDialog({ kind: 'delete-one', req })}
                            className="text-rose-400 hover:text-rose-300 transition text-[11px]"
                          >
                            Discard Request
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setExpandedRequestId(null)}
                          className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-3 py-1.5 rounded-lg border border-slate-700 font-semibold transition"
                        >
                          Collapse Details
                        </button>
                      </div>

                    </div>

                  </div>
                )}
              </div>
            );
          })}
            </div>
          </>
        )}
      </div>

      {/* MODAL 1: Create New DCF & Separation Request */}
      <NewSeparationRequestModal
        isOpen={showNewModal}
        onClose={() => setShowNewModal(false)}
        defaultType={newModalType}
        onSuccess={(refNo) => {
          setSearchTerm(refNo);
        }}
      />

      {/* MODAL 2: Printable Resignation / Termination Letter */}
      <SeparationLetterModal
        isOpen={!!selectedForLetter}
        onClose={() => setSelectedForLetter(null)}
        separationRequest={selectedForLetter ? (separationRequests.find(r => r.id === selectedForLetter.id) || selectedForLetter) : null}
      />

      {/* MODAL 3: Printable Departmental Clearance Form (DCF) */}
      <DCFPrintModal
        isOpen={!!selectedForDCF}
        onClose={() => setSelectedForDCF(null)}
        separationRequest={selectedForDCF ? (separationRequests.find(r => r.id === selectedForDCF.id) || selectedForDCF) : null}
      />

      {/* MODAL 4: Final Settlement Statement & Gratuity Voucher */}
      <SeparationSettlementModal
        isOpen={!!selectedForSettlement}
        onClose={() => setSelectedForSettlement(null)}
        separationRequest={selectedForSettlement ? (separationRequests.find(r => r.id === selectedForSettlement.id) || selectedForSettlement) : null}
      />

      {/* MODAL 5: HR Full Edit DCF (All Fields) */}
      <EditDCFModal
        isOpen={!!selectedForEditDCF}
        onClose={() => setSelectedForEditDCF(null)}
        separationRequest={selectedForEditDCF ? (separationRequests.find(r => r.id === selectedForEditDCF.id) || selectedForEditDCF) : null}
      />

      {/* WORKFLOW ACTION DIALOG: Approve, Return, Reject, Resubmit */}
      {workflowDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl p-5 space-y-4">
            
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="font-bold text-slate-100 text-sm flex items-center space-x-2">
                {workflowDialog.action === 'approve' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                {workflowDialog.action === 'return' && <RotateCcw className="w-4 h-4 text-rose-400" />}
                {workflowDialog.action === 'reject' && <XCircle className="w-4 h-4 text-rose-400" />}
                {workflowDialog.action === 'resubmit' && <RotateCcw className="w-4 h-4 text-cyan-400" />}
                <span>
                  {workflowDialog.action === 'approve' && `Approve Clearance: ${workflowDialog.currentStage}`}
                  {workflowDialog.action === 'return' && `Return DCF: ${workflowDialog.currentStage}`}
                  {workflowDialog.action === 'reject' && `Reject DCF: ${workflowDialog.currentStage}`}
                  {workflowDialog.action === 'resubmit' && `Resubmit DCF for Review`}
                </span>
              </h3>
              <button
                onClick={() => setWorkflowDialog(null)}
                className="text-slate-400 hover:text-white"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              {(() => {
                const dialogChain = resolveSeparationWorkflowChain(approvalWorkflowConfigs, {
                  project: workflowDialog.request.project,
                  department: workflowDialog.request.department,
                  tenantId: currentTenant
                });
                const currIdx = dialogChain.findIndex(s => s.dcfStage === workflowDialog.currentStage);
                const nextStage = currIdx >= 0 ? dialogChain[currIdx + 1] : null;
                const previousStages = currIdx > 0 ? dialogChain.slice(0, currIdx) : [];
                const requiresAssetClearance =
                  workflowDialog.action === 'approve' &&
                  ['Project Manager', 'HR Manager', 'General Manager', 'Accounts'].includes(workflowDialog.currentStage);
                const dialogClearance = requiresAssetClearance
                  ? validateDCFAssetClearance(workflowDialog.request.employeeId, workflowDialog.request.empNo, assets, itemIssuances)
                  : null;
                const isApproveBlocked = Boolean(dialogClearance && !dialogClearance.canClear);

                return (
                  <>
                    <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1">
                      <div><strong>Employee:</strong> {workflowDialog.request.employeeName} (#{workflowDialog.request.empNo})</div>
                      <div><strong>DCF Ref:</strong> {workflowDialog.request.refNo}</div>
                      <div><strong>Current Stage:</strong> {workflowDialog.currentStage}</div>
                      {workflowDialog.action === 'approve' && (
                        <div className="text-cyan-400 font-medium pt-1">
                          → Will automatically move to:{' '}
                          <strong>
                            {nextStage
                              ? `${nextStage.roleTitle}${nextStage.dcfStage === 'Accounts' ? ' (Settlement Unlocked)' : ''}`
                              : 'Completed / Closed'}
                          </strong>
                        </div>
                      )}
                    </div>

                    {(isApproveBlocked || workflowError) && (
                      <div className="p-3 bg-rose-950/50 border border-rose-500/40 rounded-xl text-rose-200 flex items-start space-x-2">
                        <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                        <div className="text-[11px]">
                          <strong className="text-rose-300 block">Approval Blocked — Mandatory Vehicle / Asset Return Pending</strong>
                          <span>{workflowError || dialogClearance?.blockingMessage}</span>
                        </div>
                      </div>
                    )}

                    {/* Target Stage selector for Return action */}
                    {workflowDialog.action === 'return' && (
                      <div>
                        <label className="block text-slate-300 font-semibold mb-1">
                          Return to Stage / Requester for Correction:
                        </label>
                        <select
                          value={workflowTargetStage}
                          onChange={e => setWorkflowTargetStage(e.target.value as DCFApprovalStage)}
                          className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-bold"
                        >
                          <option value="Site Coordinator / Site Engineer">Site Coordinator / Site Engineer (Original Requester)</option>
                          {previousStages.map(st => (
                            <option key={st.stageKey} value={st.dcfStage}>
                              {st.roleTitle} ({st.stageLabel})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {/* Remarks textarea */}
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">
                        {workflowDialog.action === 'approve' ? 'Approval Remarks & Endorsement Note:' :
                         workflowDialog.action === 'return' ? 'Correction Reason & Instructions (Required):' :
                         workflowDialog.action === 'reject' ? 'Rejection Reason (Required):' :
                         'Resubmission Notes & Corrections Made:'}
                      </label>
                      <textarea
                        rows={3}
                        value={workflowRemarks}
                        onChange={e => setWorkflowRemarks(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                        placeholder="Enter remarks, audit observations, handover verification references..."
                        required
                      />
                    </div>

                    <div className="text-[11px] text-slate-500">
                      Action recorded as: <strong className="text-slate-300">{currentUser?.name}</strong> ({currentRole})
                    </div>

                    <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setWorkflowError(null);
                          setWorkflowDialog(null);
                        }}
                        className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isApproveBlocked}
                        onClick={handleExecuteWorkflowAction}
                        className={`px-4 py-1.5 rounded-lg text-xs font-bold text-white shadow-md ${
                          isApproveBlocked
                            ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                            : workflowDialog.action === 'approve' ? 'bg-cyan-600 hover:bg-cyan-500' :
                              workflowDialog.action === 'return' ? 'bg-amber-600 hover:bg-amber-500' :
                              workflowDialog.action === 'reject' ? 'bg-rose-600 hover:bg-rose-500' :
                              'bg-blue-600 hover:bg-blue-500'
                        }`}
                      >
                        {workflowDialog.action === 'approve' && 'Confirm Approval'}
                        {workflowDialog.action === 'return' && 'Confirm Return'}
                        {workflowDialog.action === 'reject' && 'Confirm Rejection'}
                        {workflowDialog.action === 'resubmit' && 'Confirm Resubmission'}
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* DCF ROW SIGN-OFF DIALOG */}
      {actionDialog && actionDialog.type === 'dcf-signoff' && (() => {
        const signoffClearance =
          actionDialog.department === 'Store/Assets'
            ? validateDCFAssetClearance(actionDialog.request.employeeId, actionDialog.request.empNo, assets, itemIssuances)
            : null;
        const isStoreClearBlocked =
          Boolean(signoffClearance && !signoffClearance.canClear) &&
          (dcfSignoffStatus === 'Cleared' || dcfSignoffStatus === 'Not Applicable');

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
            <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl p-5 space-y-4">
              
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="font-bold text-slate-100 text-sm">
                  Department Sign-Off: {actionDialog.department} Department
                </h3>
                <button
                  onClick={() => {
                    setDcfSignoffError(null);
                    setActionDialog(null);
                  }}
                  className="text-slate-400 hover:text-white"
                >
                  <XCircle className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-3 text-xs">
                <p className="text-slate-400">
                  Sign off clearance row for <strong>{actionDialog.department} Department</strong> for {actionDialog.request.employeeName}.
                </p>

                {((signoffClearance && !signoffClearance.canClear) || dcfSignoffError) && (
                  <div className="p-3 bg-rose-950/50 border border-rose-500/40 rounded-xl text-rose-200 flex items-start space-x-2">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div className="text-[11px]">
                      <strong className="text-rose-300 block">Store / Assets Clearance Locked — Unreturned Custody Found</strong>
                      <span>{dcfSignoffError || signoffClearance?.blockingMessage}</span>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">Sign-Off Status</label>
                    <select
                      value={dcfSignoffStatus}
                      onChange={e => {
                        setDcfSignoffError(null);
                        setDcfSignoffStatus(e.target.value as DCFSignOffStatus);
                      }}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-200 font-bold"
                    >
                      <option value="Cleared">✓ Cleared (Handover Verified)</option>
                      <option value="Hold">⚠ On Hold (Pending Material/Asset Return)</option>
                      <option value="Pending">Pending Verification</option>
                      <option value="Not Applicable">Not Applicable (N/A)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">Signatory Name</label>
                    <input
                      type="text"
                      value={dcfSignatoryName}
                      onChange={e => setDcfSignatoryName(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Signatory Title / Role</label>
                  <input
                    type="text"
                    value={dcfSignatoryRole}
                    onChange={e => setDcfSignatoryRole(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                  />
                </div>

                {/* Interactive Checklist Items */}
                {dcfChecklistState.length > 0 && (
                  <div className="space-y-1.5 bg-slate-950 p-3 rounded-lg border border-slate-800">
                    <span className="font-semibold text-slate-300 block mb-1">Required Return Checklist:</span>
                    {dcfChecklistState.map((item, idx) => (
                      <label key={item.id} className="flex items-center space-x-2 text-slate-300 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={e => {
                            const updated = [...dcfChecklistState];
                            updated[idx].checked = e.target.checked;
                            setDcfChecklistState(updated);
                            if (updated.every(i => i.checked) && (!signoffClearance || signoffClearance.canClear)) {
                              setDcfSignoffStatus('Cleared');
                            }
                          }}
                          className="rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-0"
                        />
                        <span className={item.checked ? 'line-through text-slate-400' : ''}>{item.label}</span>
                      </label>
                    ))}
                  </div>
                )}

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Sign-off Remarks / Ledger Note</label>
                  <textarea
                    rows={2}
                    value={dcfRemarks}
                    onChange={e => setDcfRemarks(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-200"
                    placeholder="Enter asset return notes, vehicle inspection report #, or loan adjustment reference..."
                  />
                </div>
              </div>

              <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setDcfSignoffError(null);
                    setActionDialog(null);
                  }}
                  className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isStoreClearBlocked}
                  onClick={handleSaveDCFRowSignoff}
                  className={`px-4 py-1.5 rounded-lg text-xs font-bold shadow-md ${
                    isStoreClearBlocked
                      ? 'bg-slate-700 text-slate-400 cursor-not-allowed'
                      : 'bg-cyan-600 hover:bg-cyan-500 text-white shadow-cyan-900/30'
                  }`}
                >
                  Confirm & Record
                </button>
              </div>

            </div>
          </div>
        );
      })()}

      {/* QUICK VEHICLE & ASSET RETURN MODAL FOR DCF */}
      {quickReturnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
          <form onSubmit={handleConfirmQuickReturn} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <RotateCcw className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="font-bold text-slate-100 text-sm">Return Vehicle / Asset for DCF</h3>
                  <p className="text-[11px] text-slate-400">
                    {quickReturnTarget.item.itemCode}{quickReturnTarget.item.plateNumber ? ` (${quickReturnTarget.item.plateNumber})` : ''} — {quickReturnTarget.item.itemName}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setQuickReturnTarget(null)} className="text-slate-400 hover:text-white">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">
                Custodian: <strong className="text-white">{quickReturnTarget.request.employeeName}</strong> (#{quickReturnTarget.request.empNo}) • DCF: <strong className="font-mono text-cyan-300">{quickReturnTarget.request.refNo}</strong>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Return Date</label>
                  <input
                    type="date"
                    value={quickReturnDate}
                    onChange={e => setQuickReturnDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Return Condition</label>
                  <select
                    value={quickReturnCondition}
                    onChange={e => setQuickReturnCondition(e.target.value as 'New' | 'Good' | 'Fair' | 'Damaged')}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100 font-semibold"
                  >
                    <option value="New">New / Like New</option>
                    <option value="Good">Good</option>
                    <option value="Fair">Fair</option>
                    <option value="Damaged">Damaged / Needs Service</option>
                  </select>
                </div>
              </div>

              {quickReturnTarget.item.isVehicle && (
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Return Odometer Reading (km)</label>
                  <input
                    type="number"
                    min={0}
                    value={quickReturnOdometer}
                    onChange={e => setQuickReturnOdometer(e.target.value)}
                    placeholder="Enter mileage on return..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100 font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Handover &amp; Inspection Notes</label>
                <textarea
                  rows={2}
                  value={quickReturnNotes}
                  onChange={e => setQuickReturnNotes(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
                />
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setQuickReturnTarget(null)}
                className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-1.5 rounded-lg text-xs font-bold shadow cursor-pointer"
              >
                Confirm Return &amp; Unblock DCF
              </button>
            </div>
          </form>
        </div>
      )}

      {/* REASSIGN APPROVER MODAL */}
      {reassignSeparationTarget && (
        <ReassignApproverModal
          isOpen={true}
          onClose={() => setReassignSeparationTarget(null)}
          moduleKey="separation"
          recordId={reassignSeparationTarget.req.id}
          recordRef={reassignSeparationTarget.req.refNo}
          stageKey={reassignSeparationTarget.stageKey}
          stageLabel={reassignSeparationTarget.stageLabel}
          currentApprover={reassignSeparationTarget.currentApprover}
        />
      )}

      {/* CONFIRMATION MODAL (Clear DCF Data / Discard Separation Request) */}
      {confirmDialog && (
        <div
          className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmDialog(null)}
        >
          <div
            className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center space-x-3 text-rose-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-bold text-white">
                {confirmDialog.kind === 'reset-all' ? 'Clear All Separation & DCF Data?' : 'Discard Separation Request?'}
              </h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {confirmDialog.kind === 'reset-all'
                ? 'Are you sure you want to clear all sample data and records from Separation & Departmental Clearance (DCF)? This cannot be undone.'
                : `Are you sure you want to permanently remove separation request ${confirmDialog.req?.refNo || ''} for ${confirmDialog.req?.employeeName || 'this employee'}?`}
            </p>
            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setConfirmDialog(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (confirmDialog.kind === 'reset-all') {
                    resetSeparationRequests();
                  } else if (confirmDialog.req) {
                    deleteSeparationRequest(confirmDialog.req.id);
                  }
                  setConfirmDialog(null);
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs rounded-xl shadow"
              >
                {confirmDialog.kind === 'reset-all' ? 'Clear All DCF Data' : 'Remove Request'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
