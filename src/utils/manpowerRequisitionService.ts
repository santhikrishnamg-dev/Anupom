import {
  ManpowerRequisition,
  RequisitionJD,
  RequisitionDocument,
  RequisitionRequestType,
  RequisitionReason,
  RequisitionStatus,
  ApprovalMatrixRule,
  RequisitionApprovalStep,
  RequisitionFieldChange,
  MRFApprovalRoleGroup,
  Employee,
  JobPosting,
  UserRole,
  isHRManagerUser
} from '../types';

export const MAX_MRF_FILE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_JD_EXTENSIONS = ['.pdf', '.doc', '.docx'];
export const ALLOWED_SUPPORTING_EXTENSIONS = ['.pdf', '.doc', '.docx', '.png', '.jpg', '.jpeg'];

export const REASONS_BY_REQUEST_TYPE: Record<RequisitionRequestType, RequisitionReason[]> = {
  'New Position': ['New Project Mobilization'],
  Replacement: ['Promotion', 'Resignation', 'Transfer', 'Termination', 'Non-Performance']
};

export interface MRFChecklistItem {
  key: string;
  label: string;
  completed: boolean;
  isCriticalJD?: boolean;
  errorMessage?: string;
}

export interface MRFValidationResult {
  valid: boolean;
  jdComplete: boolean;
  jdSummaryLength: number;
  hasValidJdFile: boolean;
  errors: Record<string, string>;
  checklist: MRFChecklistItem[];
}

export function getFileExtension(fileName?: string): string {
  if (!fileName) return '';
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx).toLowerCase() : '';
}

export function isAllowedJdFile(fileName?: string, fileSize?: number): boolean {
  if (!fileName || !fileName.trim()) return false;
  const ext = getFileExtension(fileName);
  if (!ALLOWED_JD_EXTENSIONS.includes(ext)) return false;
  if (typeof fileSize === 'number' && (fileSize <= 0 || fileSize > MAX_MRF_FILE_BYTES)) return false;
  return true;
}

export function isAllowedSupportingFile(fileName?: string, fileSize?: number): boolean {
  if (!fileName || !fileName.trim()) return false;
  const ext = getFileExtension(fileName);
  if (!ALLOWED_SUPPORTING_EXTENSIONS.includes(ext)) return false;
  if (typeof fileSize === 'number' && (fileSize <= 0 || fileSize > MAX_MRF_FILE_BYTES)) return false;
  return true;
}

export function computeJdTextLength(jd?: Partial<RequisitionJD> | null): number {
  if (!jd) return 0;
  const purpose = (jd.purposeOfRole || '').trim();
  const resp = (jd.keyResponsibilities || '').trim();
  const report = (jd.reportingLine || '').trim();
  return purpose.length + resp.length + report.length;
}

export function generateNextRequisitionNumber(existing: ManpowerRequisition[], dateStr?: string): string {
  const year = (dateStr && /^\d{4}/.test(dateStr) ? dateStr.slice(0, 4) : String(new Date().getFullYear()));
  const prefix = `MRF-${year}-`;
  let maxSeq = 0;
  for (const r of existing) {
    if (r.requisitionNo && r.requisitionNo.startsWith(prefix)) {
      const suffix = parseInt(r.requisitionNo.slice(prefix.length), 10);
      if (!isNaN(suffix) && suffix > maxSeq) maxSeq = suffix;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export function validateRequisitionForSubmission(
  req: Partial<ManpowerRequisition>,
  jd: Partial<RequisitionJD> | null | undefined,
  docs: Partial<RequisitionDocument>[] = [],
  options?: { referenceToday?: string; allowPastRequiredDate?: boolean }
): MRFValidationResult {
  const errors: Record<string, string> = {};
  const todayIso = options?.referenceToday || new Date().toISOString().split('T')[0];

  // 1. Common Mandatory Fields
  if (!req.requestType) errors.requestType = 'Request Type is required.';
  if (!req.reason) {
    errors.reason = 'Request Reason is required.';
  } else if (req.requestType && !REASONS_BY_REQUEST_TYPE[req.requestType]?.includes(req.reason)) {
    errors.reason = `Reason "${req.reason}" is not valid for Request Type "${req.requestType}".`;
  }
  if (!req.department?.trim()) errors.department = 'Requesting Department is required.';
  if (!req.requestedByName?.trim()) errors.requestedByName = 'Requested By is required.';
  if (!req.reportingManagerName?.trim()) errors.reportingManagerName = 'Reporting Manager is required.';
  if (!req.jobTitle?.trim()) errors.jobTitle = 'Job Title is required.';
  if (!req.gradeLevel?.trim()) errors.gradeLevel = 'Grade / Level is required.';
  if (!req.employmentType) errors.employmentType = 'Employment Type is required.';
  if (!req.workLocation?.trim()) errors.workLocation = 'Work Location is required.';
  if (!req.priority) errors.priority = 'Priority is required.';

  const vacancies = Number(req.vacancies ?? 0);
  if (!Number.isFinite(vacancies) || vacancies < 1) {
    errors.vacancies = 'Number of vacancies must be at least 1.';
  }

  if (!req.requiredByDate?.trim()) {
    errors.requiredByDate = 'Required-by date is required.';
  } else if (!options?.allowPastRequiredDate && req.requiredByDate < todayIso) {
    errors.requiredByDate = 'Required-by date cannot be in the past.';
  }

  if (
    req.salaryBandMin !== undefined &&
    req.salaryBandMax !== undefined &&
    Number(req.salaryBandMax) > 0 &&
    Number(req.salaryBandMin) > Number(req.salaryBandMax)
  ) {
    errors.salaryBandMax = 'Salary band maximum must be greater than or equal to minimum.';
  }

  // 2. Dynamic Reason-Specific Mandatory Fields
  if (req.reason === 'New Project Mobilization') {
    if (!req.projectId?.trim() && !req.projectName?.trim()) {
      errors.projectId = 'Project from Project Master is mandatory for New Project Mobilization.';
    }
    if (!req.mobilizationDate?.trim()) {
      errors.mobilizationDate = 'Mobilization date is mandatory.';
    }
    if (!req.projectDuration?.trim()) {
      errors.projectDuration = 'Project duration is mandatory.';
    }
    if (!req.budgetBoqReference?.trim()) {
      errors.budgetBoqReference = 'Budget / BOQ reference is mandatory.';
    }
  } else if (req.requestType === 'Replacement') {
    if (!req.replacedEmployeeId?.trim()) {
      errors.replacedEmployeeId = 'Replaced employee must be selected from Employee Master.';
    }

    if (req.reason === 'Resignation') {
      if (!req.resignationDate?.trim()) errors.resignationDate = 'Resignation date is mandatory.';
      if (!req.lastWorkingDay?.trim()) errors.lastWorkingDay = 'Last working day is mandatory.';
      if (req.resignationDate && req.lastWorkingDay && req.lastWorkingDay < req.resignationDate) {
        errors.lastWorkingDay = 'Last working day cannot be earlier than resignation date.';
      }
    } else if (req.reason === 'Promotion') {
      if (!req.newPosition?.trim()) errors.newPosition = 'Promoted employee new position is mandatory.';
      if (!req.promotionEffectiveDate?.trim()) errors.promotionEffectiveDate = 'Promotion effective date is mandatory.';
    } else if (req.reason === 'Transfer') {
      if (!req.transferredToDepartment?.trim() && !req.transferredToLocation?.trim()) {
        errors.transferredToDepartment = 'Transferred-to department or location is mandatory.';
      }
      if (!req.transferEffectiveDate?.trim()) errors.transferEffectiveDate = 'Transfer effective date is mandatory.';
    } else if (req.reason === 'Termination') {
      if (!req.terminationDate?.trim()) errors.terminationDate = 'Termination date is mandatory.';
      if (!req.hrApprovalReference?.trim()) errors.hrApprovalReference = 'HR approval reference is mandatory.';
    } else if (req.reason === 'Non-Performance') {
      if (!req.appraisalPipReference?.trim()) errors.appraisalPipReference = 'Appraisal / PIP reference is mandatory.';
      if (!req.separationDate?.trim()) errors.separationDate = 'Separation date is mandatory.';
    }
  }

  // 3. HARD RULE: NO JD = NO SUBMISSION
  const jdSummaryLength = computeJdTextLength(jd);
  const jdDocFile = docs.find(d => d.docType === 'JD File');
  const effectiveJdFileName = jd?.jdFileName || jdDocFile?.fileName;
  const effectiveJdFileSize = jd?.jdFileSize ?? jdDocFile?.fileSize;
  const hasValidJdFile = Boolean(effectiveJdFileName && isAllowedJdFile(effectiveJdFileName, effectiveJdFileSize));

  if (effectiveJdFileName && !isAllowedJdFile(effectiveJdFileName, effectiveJdFileSize)) {
    errors.jdFile = 'JD file must be PDF, DOC, or DOCX and under 5 MB.';
  }

  // Validate supporting documents file type/size
  for (const d of docs) {
    if (d.fileName && !isAllowedSupportingFile(d.fileName, d.fileSize)) {
      errors.documents = `Unsupported or oversized attachment "${d.fileName}" (max 5 MB, PDF/DOC/DOCX/JPG/PNG).`;
      break;
    }
  }

  const structuredTextValid =
    Boolean(jd?.purposeOfRole?.trim()) &&
    Boolean(jd?.keyResponsibilities?.trim()) &&
    Boolean(jd?.reportingLine?.trim()) &&
    jdSummaryLength >= 200;

  if (!structuredTextValid && !hasValidJdFile) {
    if (!jd?.purposeOfRole?.trim()) errors.purposeOfRole = 'Purpose of Role is required in Job Description.';
    if (!jd?.keyResponsibilities?.trim()) errors.keyResponsibilities = 'Key Responsibilities are required in Job Description.';
    if (!jd?.reportingLine?.trim()) errors.reportingLine = 'Reporting Line is required in Job Description.';
    errors.jdText = `NO JD = NO SUBMISSION: Enter structured JD text (currently ${jdSummaryLength}/200 chars minimum) or upload a valid JD PDF/DOCX file.`;
  }

  if (!jd?.minimumEducation?.trim()) {
    errors.minimumEducation = 'Minimum Education qualification is mandatory.';
  }

  const minExp = jd?.minExperienceYears;
  const maxExp = jd?.maxExperienceYears;
  if (minExp === undefined || minExp === null || Number.isNaN(Number(minExp)) || Number(minExp) < 0) {
    errors.minExperienceYears = 'Minimum experience (years >= 0) is required.';
  }
  if (maxExp === undefined || maxExp === null || Number.isNaN(Number(maxExp)) || Number(maxExp) < 0) {
    errors.maxExperienceYears = 'Maximum experience (years) is required.';
  } else if (minExp !== undefined && Number(maxExp) < Number(minExp)) {
    errors.maxExperienceYears = 'Maximum experience must be greater than or equal to minimum experience.';
  }
  if (!jd?.industryExperience?.trim()) {
    errors.industryExperience = 'Industry / Domain experience is mandatory.';
  }

  const techSkills = Array.isArray(jd?.technicalSkills) ? jd!.technicalSkills.filter(Boolean) : [];
  const softSkills = Array.isArray(jd?.softSkills) ? jd!.softSkills.filter(Boolean) : [];
  if (techSkills.length === 0) {
    errors.technicalSkills = 'At least 1 technical skill tag is mandatory.';
  }
  if (softSkills.length === 0) {
    errors.softSkills = 'At least 1 soft skill tag is mandatory.';
  }

  const jdComplete =
    (structuredTextValid || hasValidJdFile) &&
    !errors.jdFile &&
    !errors.minimumEducation &&
    !errors.minExperienceYears &&
    !errors.maxExperienceYears &&
    !errors.industryExperience &&
    !errors.technicalSkills &&
    !errors.softSkills;

  const reasonFieldsComplete =
    req.reason === 'New Project Mobilization'
      ? !errors.projectId && !errors.mobilizationDate && !errors.projectDuration && !errors.budgetBoqReference
      : !errors.replacedEmployeeId &&
        !errors.resignationDate &&
        !errors.lastWorkingDay &&
        !errors.newPosition &&
        !errors.promotionEffectiveDate &&
        !errors.transferredToDepartment &&
        !errors.transferEffectiveDate &&
        !errors.terminationDate &&
        !errors.hrApprovalReference &&
        !errors.appraisalPipReference &&
        !errors.separationDate;

  const commonFieldsComplete =
    !errors.department &&
    !errors.requestedByName &&
    !errors.reportingManagerName &&
    !errors.jobTitle &&
    !errors.gradeLevel &&
    !errors.employmentType &&
    !errors.workLocation &&
    !errors.vacancies &&
    !errors.requiredByDate &&
    !errors.priority &&
    !errors.salaryBandMax;

  const checklist: MRFChecklistItem[] = [
    {
      key: 'common',
      label: 'Position, Dept, Grade & Vacancies',
      completed: commonFieldsComplete,
      errorMessage: !commonFieldsComplete ? 'Complete department, job title, grade, vacancies, and valid required-by date.' : undefined
    },
    {
      key: 'reason',
      label: req.reason ? `Reason Details (${req.reason})` : 'Request Type & Reason Fields',
      completed: Boolean(req.requestType && req.reason && reasonFieldsComplete),
      errorMessage: !reasonFieldsComplete ? 'Fill all dynamic reason-specific mandatory fields.' : undefined
    },
    {
      key: 'jd_text',
      label: 'Job Description (≥200 chars or JD PDF/DOCX)',
      completed: structuredTextValid || hasValidJdFile,
      isCriticalJD: true,
      errorMessage: errors.jdText || errors.jdFile
    },
    {
      key: 'qualification',
      label: 'Qualification & Domain Experience',
      completed: !errors.minimumEducation && !errors.minExperienceYears && !errors.maxExperienceYears && !errors.industryExperience,
      isCriticalJD: true,
      errorMessage: errors.minimumEducation || errors.minExperienceYears || errors.maxExperienceYears || errors.industryExperience
    },
    {
      key: 'skills',
      label: 'Technical & Soft Skills Tags',
      completed: !errors.technicalSkills && !errors.softSkills,
      isCriticalJD: true,
      errorMessage: errors.technicalSkills || errors.softSkills
    }
  ];

  return {
    valid: Object.keys(errors).length === 0,
    jdComplete,
    jdSummaryLength,
    hasValidJdFile,
    errors,
    checklist
  };
}

export function selectApprovalMatrixRule(
  req: Pick<ManpowerRequisition, 'department' | 'requestType' | 'gradeLevel'>,
  rules: ApprovalMatrixRule[]
): ApprovalMatrixRule | null {
  const active = (rules || []).filter(r => r.isActive);
  if (active.length === 0) return null;

  const scored = active
    .filter(r => {
      const deptMatch = r.department === '*' || r.department.toLowerCase() === (req.department || '').toLowerCase();
      const typeMatch = r.requestType === 'All' || r.requestType === req.requestType;
      const gradeMatch = r.gradeLevel === 'All' || r.gradeLevel === req.gradeLevel;
      return deptMatch && typeMatch && gradeMatch;
    })
    .map(r => {
      const specificity =
        (r.department !== '*' ? 4 : 0) +
        (r.requestType !== 'All' ? 2 : 0) +
        (r.gradeLevel !== 'All' ? 1 : 0);
      return { rule: r, specificity };
    })
    .sort((a, b) => b.specificity - a.specificity || a.rule.priorityOrder - b.rule.priorityOrder);

  return scored[0]?.rule || active[0];
}

export function shouldIncludeFinanceStep(
  req: Pick<ManpowerRequisition, 'requestType' | 'isBudgeted'>,
  rule: ApprovalMatrixRule | null
): boolean {
  if (req.requestType === 'New Position') return true;
  if (!req.isBudgeted) return true;
  if (rule && rule.skipFinanceForBudgetedReplacement === false) return true;
  return false; // Budgeted replacement requests skip Finance
}

export function getStatusForStepKey(stepKey: 'hod' | 'hr' | 'finance' | 'gm'): RequisitionStatus {
  switch (stepKey) {
    case 'hod':
      return 'HOD Approval';
    case 'hr':
      return 'HR Review';
    case 'finance':
      return 'Finance/Budget Approval';
    case 'gm':
      return 'Management/GM Approval';
  }
}

export function buildApprovalStepsFromMatrix(
  req: ManpowerRequisition,
  rule: ApprovalMatrixRule | null,
  employees: Employee[] = [],
  startTimeIso?: string
): { steps: RequisitionApprovalStep[]; firstPendingStep: RequisitionApprovalStep | null } {
  const baseSteps = rule?.steps?.length
    ? [...rule.steps].sort((a, b) => a.stepOrder - b.stepOrder)
    : [
        { stepOrder: 1, stepKey: 'hod' as const, stepLabel: 'HOD Approval', roleGroup: 'HOD' as const, enabled: true, slaHours: 24, escalationRole: 'HR Admin' },
        { stepOrder: 2, stepKey: 'hr' as const, stepLabel: 'HR Review (JD, Grade & Headcount)', roleGroup: 'HR' as const, enabled: true, slaHours: 24, escalationRole: 'General Manager' },
        { stepOrder: 3, stepKey: 'finance' as const, stepLabel: 'Finance / Budget Approval', roleGroup: 'Finance' as const, enabled: true, slaHours: 36, escalationRole: 'General Manager', conditionalBudgetRule: 'NewOrNonBudgetedOnly' as const },
        { stepOrder: 4, stepKey: 'gm' as const, stepLabel: 'Management / GM Approval', roleGroup: 'Management/GM' as const, enabled: true, slaHours: 48, escalationRole: 'Super Admin' }
      ];

  const nowIso = startTimeIso || new Date().toISOString();
  const nowMs = Date.parse(nowIso) || Date.now();
  const includeFinance = shouldIncludeFinanceStep(req, rule);

  // Try matching a departmental HOD if available in employee directory
  const deptHod = employees.find(
    e =>
      (e.role === 'HOD' || e.role === 'Department Manager' || e.role === 'Project Manager') &&
      (e.department || '').toLowerCase() === (req.department || '').toLowerCase()
  );

  let assignedFirstPending = false;
  let firstPendingStep: RequisitionApprovalStep | null = null;

  const builtSteps: RequisitionApprovalStep[] = baseSteps.map(cfg => {
    const financeSkipped = cfg.stepKey === 'finance' && !includeFinance;
    const isSkipped = !cfg.enabled || financeSkipped;

    let approverName = cfg.assignedApproverName || cfg.roleGroup;
    let approverId = cfg.assignedApproverId;
    let approverEmail = cfg.assignedApproverEmail;
    if (cfg.stepKey === 'hod' && deptHod) {
      approverName = deptHod.name;
      approverId = deptHod.id;
      approverEmail = deptHod.email || approverEmail;
    }

    if (isSkipped) {
      return {
        id: `mrf-step-${req.id}-${cfg.stepKey}-${Date.now()}`,
        requisitionId: req.id,
        requisitionNo: req.requisitionNo,
        stepOrder: cfg.stepOrder,
        stepKey: cfg.stepKey,
        stepLabel: cfg.stepLabel,
        roleGroup: cfg.roleGroup,
        status: 'Skipped',
        assignedApproverId: approverId,
        assignedApproverName: financeSkipped ? 'Auto-Skipped (Budgeted Replacement)' : 'Disabled in Matrix',
        assignedApproverEmail: approverEmail,
        slaHours: cfg.slaHours,
        reminderCount: 0,
        comments: financeSkipped ? 'Skipped per policy: Budgeted Replacement requests skip Finance approval.' : 'Disabled in Approval Matrix.'
      };
    }

    const isPending = !assignedFirstPending;
    if (isPending) assignedFirstPending = true;
    const dueAt = isPending ? new Date(nowMs + Math.max(1, cfg.slaHours) * 3600 * 1000).toISOString() : undefined;

    const step: RequisitionApprovalStep = {
      id: `mrf-step-${req.id}-${cfg.stepKey}-${Date.now()}`,
      requisitionId: req.id,
      requisitionNo: req.requisitionNo,
      stepOrder: cfg.stepOrder,
      stepKey: cfg.stepKey,
      stepLabel: cfg.stepLabel,
      roleGroup: cfg.roleGroup,
      status: isPending ? 'Pending' : 'Queued',
      assignedApproverId: approverId,
      assignedApproverName: approverName,
      assignedApproverEmail: approverEmail,
      slaHours: cfg.slaHours,
      startedAt: isPending ? nowIso : undefined,
      dueAt,
      reminderCount: 0
    };

    if (isPending) firstPendingStep = step;
    return step;
  });

  return { steps: builtSteps, firstPendingStep };
}

export function getStepSlaInfo(step?: RequisitionApprovalStep | null, referenceNowMs = Date.now()): {
  isOverdue: boolean;
  isDueSoon: boolean;
  hoursRemaining: number;
  hoursOverdue: number;
  label: string;
} {
  if (!step || step.status !== 'Pending' || !step.dueAt) {
    return { isOverdue: false, isDueSoon: false, hoursRemaining: 0, hoursOverdue: 0, label: step?.status || '—' };
  }
  const dueMs = Date.parse(step.dueAt);
  if (isNaN(dueMs)) {
    return { isOverdue: false, isDueSoon: false, hoursRemaining: 0, hoursOverdue: 0, label: `SLA ${step.slaHours}h` };
  }
  const diffHours = (dueMs - referenceNowMs) / (3600 * 1000);
  if (diffHours < 0) {
    const overdueHrs = Math.max(1, Math.round(Math.abs(diffHours)));
    return {
      isOverdue: true,
      isDueSoon: false,
      hoursRemaining: 0,
      hoursOverdue: overdueHrs,
      label: `Overdue by ${overdueHrs}h`
    };
  }
  const remHrs = Math.max(0, Math.round(diffHours));
  const isDueSoon = diffHours <= 6;
  return {
    isOverdue: false,
    isDueSoon,
    hoursRemaining: remHrs,
    hoursOverdue: 0,
    label: `${remHrs}h left`
  };
}

export function getMRFRoleCapabilities(
  role: UserRole | string,
  user?: Employee | null
): {
  isAdmin: boolean;
  isHR: boolean;
  isFinance: boolean;
  isGM: boolean;
  isHOD: boolean;
  isDepartmentUser: boolean;
  canViewAllDepartments: boolean;
  canConfigureMatrixAndTemplates: boolean;
  canEditGradeAndJDInReview: boolean;
  canOpenForRecruitment: boolean;
} {
  const norm = String(role || '').trim().toLowerCase();
  const isAdmin = norm === 'super admin';
  const isGM = norm === 'general manager' || norm === 'gm' || norm === 'management';
  const isHR = norm === 'hr admin' || norm === 'hr' || norm === 'hr manager' || (norm === 'department manager' && isHRManagerUser(user));
  const isFinance = norm === 'finance/payroll officer' || norm === 'accounts';
  const isHOD = norm === 'hod' || (norm === 'department manager' && !isHRManagerUser(user)) || norm === 'project manager';
  const isDepartmentUser =
    norm === 'department user' ||
    norm === 'employee' ||
    norm === 'project engineer' ||
    norm === 'site in-charge' ||
    norm === 'site coordinator / site engineer';

  return {
    isAdmin,
    isHR,
    isFinance,
    isGM,
    isHOD,
    isDepartmentUser,
    canViewAllDepartments: isAdmin || isHR || isFinance || isGM,
    canConfigureMatrixAndTemplates: isAdmin || isHR,
    canEditGradeAndJDInReview: isAdmin || isHR,
    canOpenForRecruitment: isAdmin || isHR
  };
}

export function canUserActOnApprovalStep(
  step: RequisitionApprovalStep,
  req: ManpowerRequisition,
  role: UserRole | string,
  user?: Employee | null
): boolean {
  if (step.status !== 'Pending') return false;
  const caps = getMRFRoleCapabilities(role, user);
  if (caps.isAdmin) return true; // Super Admin override capability

  switch (step.roleGroup) {
    case 'HOD': {
      if (!caps.isHOD) return false;
      // HOD acts on own department requests (or if manager's department is unset/HQ match)
      const userDept = (user?.department || '').trim().toLowerCase();
      const reqDept = (req.department || '').trim().toLowerCase();
      if (!userDept || userDept === 'hr & admin' || userDept === 'management') return true;
      return userDept === reqDept || userDept.includes(reqDept) || reqDept.includes(userDept);
    }
    case 'HR':
      return caps.isHR;
    case 'Finance':
      return caps.isFinance;
    case 'Management/GM':
      return caps.isGM;
    default:
      return false;
  }
}

export function canUserViewRequisition(
  req: ManpowerRequisition,
  role: UserRole | string,
  user?: Employee | null
): boolean {
  const caps = getMRFRoleCapabilities(role, user);
  if (caps.canViewAllDepartments) return true;
  if (user?.id && req.requestedById === user.id) return true;
  const userDept = (user?.department || '').trim().toLowerCase();
  const reqDept = (req.department || '').trim().toLowerCase();
  if (!userDept || !reqDept) return true;
  return userDept === reqDept || userDept.includes(reqDept) || reqDept.includes(userDept);
}

export function computeRequisitionFieldChanges(
  before: Partial<ManpowerRequisition>,
  after: Partial<ManpowerRequisition>
): RequisitionFieldChange[] {
  const tracked: Array<{ field: keyof ManpowerRequisition; label: string }> = [
    { field: 'requestType', label: 'Request Type' },
    { field: 'reason', label: 'Reason' },
    { field: 'department', label: 'Department' },
    { field: 'jobTitle', label: 'Job Title' },
    { field: 'gradeLevel', label: 'Grade / Level' },
    { field: 'employmentType', label: 'Employment Type' },
    { field: 'workLocation', label: 'Work Location' },
    { field: 'vacancies', label: 'Vacancies' },
    { field: 'requiredByDate', label: 'Required-By Date' },
    { field: 'priority', label: 'Priority' },
    { field: 'budgetedCtcQAR', label: 'Budgeted CTC (QAR)' },
    { field: 'isBudgeted', label: 'Budgeted Flag' },
    { field: 'replacedEmployeeId', label: 'Replaced Employee ID' },
    { field: 'projectId', label: 'Project ID' },
    { field: 'status', label: 'Status' }
  ];
  const diffs: RequisitionFieldChange[] = [];
  for (const item of tracked) {
    const oldVal = before[item.field];
    const newVal = after[item.field];
    if (newVal !== undefined && String(oldVal ?? '') !== String(newVal ?? '')) {
      diffs.push({
        field: String(item.field),
        label: item.label,
        oldValue: String(oldVal ?? '—'),
        newValue: String(newVal ?? '—')
      });
    }
  }
  return diffs;
}

/**
 * Resolves the linked Manpower Requisition for a candidate (directly or via JobPosting)
 * and blocks Offer issuance or Employee Joining unless Approved / Open for Recruitment
 * and open vacancies remain.
 */
export function validateCandidateRequisitionForAction(
  candidate: {
    requisitionId?: string;
    requisitionNo?: string;
    jobPostingId?: string;
  },
  requisitions: ManpowerRequisition[],
  jobPostings: JobPosting[],
  actionType: 'offer' | 'joining'
): { allowed: boolean; requisition?: ManpowerRequisition; message?: string } {
  let reqId = candidate.requisitionId;
  if (!reqId && candidate.jobPostingId) {
    const job = jobPostings.find(j => j.id === candidate.jobPostingId);
    reqId = job?.requisitionId;
  }

  // Legacy unlinked records without requisitionId continue working for backward compatibility,
  // while any requisition-linked candidate is strictly governed by approval & vacancy capacity.
  if (!reqId) {
    return { allowed: true };
  }

  const req = requisitions.find(r => r.id === reqId || r.requisitionNo === reqId);
  if (!req) {
    return {
      allowed: false,
      message: `Blocked (${actionType === 'offer' ? 'Offer Issuance' : 'Joining'}): Linked Manpower Requisition (${candidate.requisitionNo || reqId}) was not found.`
    };
  }

  const allowedStatuses: RequisitionStatus[] = ['Approved', 'Open for Recruitment'];
  if (!allowedStatuses.includes(req.status)) {
    return {
      allowed: false,
      requisition: req,
      message: `Blocked (${actionType === 'offer' ? 'Offer Issuance' : 'Joining'}): Requisition ${req.requisitionNo} is currently "${req.status}". Only Approved or Open for Recruitment requisitions may proceed.`
    };
  }

  const remaining = Math.max(0, (req.vacancies || 0) - (req.filledVacancies || 0));
  if (remaining <= 0) {
    return {
      allowed: false,
      requisition: req,
      message: `Blocked (${actionType === 'offer' ? 'Offer Issuance' : 'Joining'}): Requisition ${req.requisitionNo} has 0 remaining vacancies (${req.filledVacancies}/${req.vacancies} filled).`
    };
  }

  return { allowed: true, requisition: req };
}
