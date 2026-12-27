import {
  ApprovalWorkflowConfig,
  ApproverRef,
  CompanyAsset,
  DCFApprovalHistoryEntry,
  DCFApprovalStage,
  DCFDepartment,
  Employee,
  ItemIssuanceRecord,
  SeparationRequest
} from '../types';
import { validateDCFAssetClearance } from './assetCustodyUtils';
import {
  DEFAULT_TENANT_ID,
  SeparationResolvedStage,
  authorizeWorkflowStageAction,
  getCanonicalSeparationStageKey,
  isGenuineSuperAdminUser,
  resolveSeparationWorkflowChain
} from './workflowApproverUtils';

const DCF_DEPARTMENTS_LIST: DCFDepartment[] = ['Site', 'Store/Assets', 'IT', 'Accounts', 'HR'];

export function getSeparationFallbackRolesForStage(stage: DCFApprovalStage | undefined): string[] {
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
}

export function isSeparationTerminalStatus(status?: string): boolean {
  const s = (status || '').trim();
  return s === 'Completed/Closed' || s === 'Completed' || s === 'Rejected';
}

export interface SeparationStageResolution {
  reqChain: SeparationResolvedStage[];
  currentStage: DCFApprovalStage;
  currentCanonicalKey: ReturnType<typeof getCanonicalSeparationStageKey>;
  currentStageConfig: SeparationResolvedStage | null;
  assignedForCurrentStage: ApproverRef | null;
  pendingApproverRoleTitle: string;
  pendingApproverDisplay: string;
  stageLabel: string;
  clearedCount: number;
  isClosed: boolean;
  isReturned: boolean;
  isRejected: boolean;
  isTerminal: boolean;
}

export function resolveSeparationDisplayStage(
  req: SeparationRequest,
  configs: ApprovalWorkflowConfig[] = [],
  tenantId: string = DEFAULT_TENANT_ID
): SeparationStageResolution {
  const tid = (tenantId || DEFAULT_TENANT_ID).toLowerCase();
  const reqChain = resolveSeparationWorkflowChain(configs, {
    project: req.project,
    department: req.department,
    tenantId: tid
  });

  const isClosed = req.status === 'Completed/Closed' || req.status === 'Completed';
  const isReturned = req.status === 'Returned';
  const isRejected = req.status === 'Rejected';
  const isTerminal = isClosed || isRejected;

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
  const pendingApproverRoleTitle = cleanPendingRole || currentStageConfig?.roleTitle || currentStage;
  const pendingApproverDisplay = assignedForCurrentStage?.name
    ? `${assignedForCurrentStage.name} (${pendingApproverRoleTitle})`
    : pendingApproverRoleTitle;

  const stageLabel =
    currentStage === 'Site Coordinator / Site Engineer'
      ? 'Site Coordinator / Site Engineer (Resubmission)'
      : currentStageConfig?.stageLabel || currentStage;

  const clearedCount = req.dcf
    ? DCF_DEPARTMENTS_LIST.filter(d => req.dcf!.rows[d]?.status === 'Cleared').length
    : 0;

  return {
    reqChain,
    currentStage,
    currentCanonicalKey,
    currentStageConfig,
    assignedForCurrentStage,
    pendingApproverRoleTitle,
    pendingApproverDisplay,
    stageLabel,
    clearedCount,
    isClosed,
    isReturned,
    isRejected,
    isTerminal
  };
}

export function canUserActOnSeparationRequest(params: {
  req: SeparationRequest;
  currentUser?: Employee | null;
  currentRole?: string | null;
  configs?: ApprovalWorkflowConfig[];
  tenantId?: string;
}): boolean {
  const { req, currentUser, currentRole, configs = [], tenantId = DEFAULT_TENANT_ID } = params;
  if (!currentUser && !currentRole) return false;
  if (isSeparationTerminalStatus(req.status)) return false;

  if (isGenuineSuperAdminUser(currentUser, currentRole)) {
    return true;
  }

  const { currentStage, currentCanonicalKey, isReturned } = resolveSeparationDisplayStage(
    req,
    configs,
    tenantId
  );

  if (isReturned && currentStage === 'Site Coordinator / Site Engineer') {
    const isOriginalSubmitter =
      Boolean(currentUser?.name) &&
      req.submittedBy?.name?.trim().toLowerCase() === currentUser?.name?.trim().toLowerCase();
    if (isOriginalSubmitter) return true;
    const roleClean = (currentRole || currentUser?.role || '').trim().toLowerCase();
    return getSeparationFallbackRolesForStage(currentStage).some(r => r.toLowerCase() === roleClean);
  }

  if (currentCanonicalKey) {
    return authorizeWorkflowStageAction({
      moduleKey: 'separation',
      stageKey: currentCanonicalKey,
      currentUser,
      currentRole,
      configs,
      assignedApprovers: req.assignedApprovers,
      project: req.project,
      department: req.department,
      tenantId: (tenantId || DEFAULT_TENANT_ID).toLowerCase(),
      fallbackRoles: getSeparationFallbackRolesForStage(currentStage)
    });
  }

  const roleClean = (currentRole || currentUser?.role || '').trim().toLowerCase();
  return getSeparationFallbackRolesForStage(currentStage).some(r => r.toLowerCase() === roleClean);
}

export interface PendingDCFNotificationItem {
  request: SeparationRequest;
  resolution: SeparationStageResolution;
  actionType: 'resubmit' | 'settlement' | 'approve';
  actionLabel: string;
  unreturnedAssetsCount: number;
  assetBlockingMessage?: string;
  lastActivity?: DCFApprovalHistoryEntry;
}

export function getPendingDCFApprovalsForUser(
  separationRequests: SeparationRequest[] = [],
  params: {
    currentUser?: Employee | null;
    currentRole?: string | null;
    configs?: ApprovalWorkflowConfig[];
    tenantId?: string;
    assets?: CompanyAsset[];
    itemIssuances?: ItemIssuanceRecord[];
  }
): PendingDCFNotificationItem[] {
  const {
    currentUser,
    currentRole,
    configs = [],
    tenantId = DEFAULT_TENANT_ID,
    assets = [],
    itemIssuances = []
  } = params;

  const items: PendingDCFNotificationItem[] = [];

  for (const req of separationRequests) {
    if (!req || isSeparationTerminalStatus(req.status)) continue;
    const canAct = canUserActOnSeparationRequest({
      req,
      currentUser,
      currentRole,
      configs,
      tenantId
    });
    if (!canAct) continue;

    const resolution = resolveSeparationDisplayStage(req, configs, tenantId);
    const actionType: PendingDCFNotificationItem['actionType'] = resolution.isReturned
      ? 'resubmit'
      : resolution.currentStage === 'Accounts'
        ? 'settlement'
        : 'approve';

    const actionLabel =
      actionType === 'resubmit'
        ? 'Correction & Resubmit Required'
        : actionType === 'settlement'
          ? 'Final Settlement & Closure'
          : `Approve ${resolution.currentStageConfig?.roleTitle || resolution.currentStage}`;

    let unreturnedAssetsCount = 0;
    let assetBlockingMessage: string | undefined;
    if (assets.length > 0 || itemIssuances.length > 0) {
      const clearance = validateDCFAssetClearance(req.employeeId, req.empNo, assets, itemIssuances);
      unreturnedAssetsCount = clearance.unreturnedCount;
      if (!clearance.canClear) {
        assetBlockingMessage = clearance.blockingMessage;
      }
    }

    const hist = req.approvalHistory || [];
    const lastActivity = hist.length > 0 ? hist[hist.length - 1] : undefined;

    items.push({
      request: req,
      resolution,
      actionType,
      actionLabel,
      unreturnedAssetsCount,
      assetBlockingMessage,
      lastActivity
    });
  }

  return items.sort((a, b) => {
    const ta = a.request.updatedAt || a.request.createdAt || '';
    const tb = b.request.updatedAt || b.request.createdAt || '';
    return tb.localeCompare(ta);
  });
}

export interface DCFRealtimeActivityEvent {
  eventId: string;
  requestId: string;
  refNo: string;
  dcfNumber?: string;
  employeeName: string;
  action: string;
  performedBy: string;
  roleName: string;
  stage: string;
  targetStage?: string;
  status: string;
  remarks?: string;
  timestamp: string;
  requiresMyAction: boolean;
}
