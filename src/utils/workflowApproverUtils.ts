import { 
  Employee, 
  LeaveRequest, 
  ApproverRef, 
  ApprovalWorkflowConfig, 
  WorkflowModuleKey, 
  WorkflowScopeType,
  DCFApprovalStage,
  SeparationWorkflowStatus
} from '../types';

export const DEFAULT_TENANT_ID = 'anupom_trading';

export const WORKFLOW_MODULE_DEFINITIONS: Record<
  WorkflowModuleKey, 
  {
    label: string;
    description: string;
    iconName: string;
    stages: Array<{
      stageKey: string;
      stageLabel: string;
      roleTitle: string;
      order: number;
      scopeType: WorkflowScopeType;
      canScopeOverride?: boolean;
    }>;
  }
> = {
  leave: {
    label: 'Leave Management',
    description: 'Annual, sick, unpaid and emergency leave approvals with Project Engineer, PM, HR and GM stages.',
    iconName: 'CalendarRange',
    stages: [
      { stageKey: 'projectEngineer', stageLabel: 'Project Engineer / Line In-Charge', roleTitle: 'Project Engineer', order: 1, scopeType: 'Project', canScopeOverride: true },
      { stageKey: 'projectManager', stageLabel: 'Project / Department Manager', roleTitle: 'Project Manager', order: 2, scopeType: 'Project', canScopeOverride: true },
      { stageKey: 'hrManager', stageLabel: 'HR & Admin Manager Review', roleTitle: 'HR Manager', order: 3, scopeType: 'Global' },
      { stageKey: 'generalManager', stageLabel: 'General Manager Executive Approval', roleTitle: 'General Manager', order: 4, scopeType: 'Global' }
    ]
  },
  appraisal: {
    label: 'Performance Appraisals',
    description: 'KPI/KRA performance cycles, score verifications, and increment endorsements.',
    iconName: 'Award',
    stages: [
      { stageKey: 'siteIncharge', stageLabel: 'Site / Line In-Charge Evaluation', roleTitle: 'Site Incharge', order: 1, scopeType: 'Project', canScopeOverride: true },
      { stageKey: 'projectManager', stageLabel: 'Project Manager Review', roleTitle: 'Project Manager', order: 2, scopeType: 'Project', canScopeOverride: true },
      { stageKey: 'hrReview', stageLabel: 'HR Operations Review', roleTitle: 'HR Manager', order: 3, scopeType: 'Global' },
      { stageKey: 'management', stageLabel: 'Executive Management Approval', roleTitle: 'General Manager', order: 4, scopeType: 'Global' },
      { stageKey: 'accounts', stageLabel: 'Accounts & Payroll Verification', roleTitle: 'Finance/Payroll Officer', order: 5, scopeType: 'Global' }
    ]
  },
  separation: {
    label: 'Separation & DCF',
    description: 'Resignation, termination, and multi-department clearance form (DCF) workflow.',
    iconName: 'UserMinus',
    stages: [
      { stageKey: 'dcfClearance', stageLabel: 'Departmental Clearance (DCF)', roleTitle: 'Site In-Charge', order: 1, scopeType: 'Project', canScopeOverride: true },
      { stageKey: 'projectManager', stageLabel: 'Project / Department Manager Clearance', roleTitle: 'Project Manager', order: 2, scopeType: 'Project', canScopeOverride: true },
      { stageKey: 'hrReview', stageLabel: 'HR Operations Clearance', roleTitle: 'HR Manager', order: 3, scopeType: 'Global' },
      { stageKey: 'management', stageLabel: 'Executive Management Approval', roleTitle: 'General Manager', order: 4, scopeType: 'Global' },
      { stageKey: 'accounts', stageLabel: 'Accounts Final Settlement & Closure', roleTitle: 'Accounts / Finance Officer', order: 5, scopeType: 'Global' }
    ]
  },
  payroll: {
    label: 'Payroll Processing (WPS)',
    description: 'Monthly payroll batch verification, wage protection compliance, and disbursal authorization.',
    iconName: 'CreditCard',
    stages: [
      { stageKey: 'hrVerification', stageLabel: 'HR & Admin Verification (Labour Law Compliance)', roleTitle: 'HR & Admin Manager', order: 1, scopeType: 'Global' },
      { stageKey: 'gmApproval', stageLabel: 'General Manager Disbursal Authorization (WPS)', roleTitle: 'General Manager', order: 2, scopeType: 'Global' }
    ]
  },
  pettyCash: {
    label: 'Petty Cash Ledger',
    description: 'Expense vouchers, monthly branch statements, and replenishment approval.',
    iconName: 'Wallet',
    stages: [
      { stageKey: 'custodian', stageLabel: 'Petty Cash Custodian Review', roleTitle: 'Petty Cash Custodian', order: 1, scopeType: 'Global' },
      { stageKey: 'hrVerification', stageLabel: 'HR & Finance Verification', roleTitle: 'Finance Officer', order: 2, scopeType: 'Global' },
      { stageKey: 'gmApproval', stageLabel: 'General Manager Reimbursement Approval', roleTitle: 'General Manager', order: 3, scopeType: 'Global' }
    ]
  },
  purchaseOrder: {
    label: 'Purchase Orders & Procurement',
    description: 'Material requisitions, vendor PO issuance, and budget threshold approvals.',
    iconName: 'ShoppingCart',
    stages: [
      { stageKey: 'procurement', stageLabel: 'Procurement & Quotation Verification', roleTitle: 'Procurement Officer', order: 1, scopeType: 'Global' },
      { stageKey: 'financeCheck', stageLabel: 'Budget & Account Verification', roleTitle: 'Finance Manager', order: 2, scopeType: 'Global' },
      { stageKey: 'authorizedSignatory', stageLabel: 'Authorized Executive Signatory', roleTitle: 'General Manager', order: 3, scopeType: 'Global' }
    ]
  },
  visaRenewal: {
    label: 'Visa & RP Renewals',
    description: 'QID resident permit renewals, immigration fees requisition, and GM endorsement.',
    iconName: 'FileCheck',
    stages: [
      { stageKey: 'hrPreparation', stageLabel: 'HR Department Requisition', roleTitle: 'HR Manager', order: 1, scopeType: 'Global' },
      { stageKey: 'gmEndorsement', stageLabel: 'General Manager Endorsement', roleTitle: 'General Manager', order: 2, scopeType: 'Global' }
    ]
  },
  careerHistory: {
    label: 'Career History & Promotions',
    description: 'Promotions, salary increments, designation amendments, and internal transfers.',
    iconName: 'TrendingUp',
    stages: [
      { stageKey: 'hrReview', stageLabel: 'HR Career Amendment Review', roleTitle: 'HR Admin', order: 1, scopeType: 'Global' },
      { stageKey: 'managementApproval', stageLabel: 'Management Promotion & Increment Approval', roleTitle: 'General Manager', order: 2, scopeType: 'Global' }
    ]
  },
  attendanceRegularization: {
    label: 'Attendance Regularization',
    description: 'Biometric override requests, missing punch corrections, and official on-duty sign-off.',
    iconName: 'Clock',
    stages: [
      { stageKey: 'lineReview', stageLabel: 'Department / Line Verification', roleTitle: 'Department Manager', order: 1, scopeType: 'Global' },
      { stageKey: 'hrApproval', stageLabel: 'HR Biometric Override Approval', roleTitle: 'HR Admin', order: 2, scopeType: 'Global' }
    ]
  },
  leaveSalarySettlement: {
    label: 'Leave Salary Settlements',
    description: 'Pre-vacation wage advance vouchers, air ticket calculation, and WPS disbursement.',
    iconName: 'PlaneTakeoff',
    stages: [
      { stageKey: 'payrollPreparation', stageLabel: 'Payroll Calculation & WPS Voucher', roleTitle: 'Payroll Officer', order: 1, scopeType: 'Global' },
      { stageKey: 'hrReview', stageLabel: 'HR Manager Verification', roleTitle: 'HR Manager', order: 2, scopeType: 'Global' },
      { stageKey: 'gmApproval', stageLabel: 'General Manager Payment Authorization', roleTitle: 'General Manager', order: 3, scopeType: 'Global' }
    ]
  },
  loan: {
    label: 'Loans & Advances',
    description: 'Salary advance and personal emergency loan requests with multi-cycle repayment schedules.',
    iconName: 'Coins',
    stages: [
      { stageKey: 'hrReview', stageLabel: 'HR Eligibility & Verification', roleTitle: 'HR Manager', order: 1, scopeType: 'Global' },
      { stageKey: 'managementApproval', stageLabel: 'Executive Disbursal Approval', roleTitle: 'General Manager', order: 2, scopeType: 'Global' }
    ]
  },
  finalSettlement: {
    label: 'End of Service (EOSB) Settlements',
    description: 'Qatar Labour Law Article 54 gratuity, accrued leave pay, and final settlement release.',
    iconName: 'FileSpreadsheet',
    stages: [
      { stageKey: 'eosbCalculation', stageLabel: 'HR & Payroll EOSB Audit', roleTitle: 'Payroll Officer', order: 1, scopeType: 'Global' },
      { stageKey: 'gmApproval', stageLabel: 'General Manager Final Sign-Off', roleTitle: 'General Manager', order: 2, scopeType: 'Global' }
    ]
  },
  payrollAdjustment: {
    label: 'Payroll Adjustments',
    description: 'Mid-month retro adjustments, arrears, penalty deductions, and custom earnings.',
    iconName: 'Sliders',
    stages: [
      { stageKey: 'payrollPreparation', stageLabel: 'Payroll Officer Submission', roleTitle: 'Payroll Officer', order: 1, scopeType: 'Global' },
      { stageKey: 'hrApproval', stageLabel: 'HR Manager Approval', roleTitle: 'HR Manager', order: 2, scopeType: 'Global' }
    ]
  },
  assetTransfer: {
    label: 'Asset Custody & Transfers',
    description: 'Asset handover transfers requiring current custodian sign-off, department head endorsement, and GM approval.',
    iconName: 'ArrowRightLeft',
    stages: [
      { stageKey: 'currentCustodian', stageLabel: 'Current Custodian Release Sign-Off', roleTitle: 'Current Custodian', order: 1, scopeType: 'Project', canScopeOverride: true },
      { stageKey: 'departmentHead', stageLabel: 'Department / Project Head Endorsement', roleTitle: 'Department Manager', order: 2, scopeType: 'Department', canScopeOverride: true },
      { stageKey: 'gmApproval', stageLabel: 'General Manager Final Authorization', roleTitle: 'General Manager', order: 3, scopeType: 'Global' }
    ]
  },
  assetDisposal: {
    label: 'Asset Disposal & Write-Off',
    description: 'Sold, scrapped, lost, stolen, donated or obsolete asset write-off approval by GM and Accounts verification.',
    iconName: 'Trash2',
    stages: [
      { stageKey: 'gmApproval', stageLabel: 'General Manager Write-Off Approval', roleTitle: 'General Manager', order: 1, scopeType: 'Global' },
      { stageKey: 'accountsVerification', stageLabel: 'Accounts / Finance Book Value Closure', roleTitle: 'Accounts / Finance Officer', order: 2, scopeType: 'Global' }
    ]
  },
  accountingJournal: {
    label: 'Accounting Journal Vouchers (Legacy)',
    description: 'Legacy key preserved for existing configs; new vouchers use Journal Vouchers.',
    iconName: 'FileSpreadsheet',
    stages: [
      { stageKey: 'financeChecker', stageLabel: 'Finance Checker Verification (Maker != Checker)', roleTitle: 'Finance/Payroll Officer', order: 1, scopeType: 'Global' },
      { stageKey: 'gmApproval', stageLabel: 'General Manager High-Value Approval', roleTitle: 'General Manager', order: 2, scopeType: 'Global' }
    ]
  },
  journalVoucher: {
    label: 'Journal Vouchers (General Ledger)',
    description: 'Manual, recurring, reversing, and adjusting journal vouchers with strict maker-checker posting control.',
    iconName: 'FileSpreadsheet',
    stages: [
      { stageKey: 'financeChecker', stageLabel: 'Finance Checker Verification (Maker != Checker)', roleTitle: 'Finance/Payroll Officer', order: 1, scopeType: 'Global' },
      { stageKey: 'gmApproval', stageLabel: 'General Manager Threshold Approval', roleTitle: 'General Manager', order: 2, scopeType: 'Global' }
    ]
  },
  accountingPeriodClose: {
    label: 'Accounting Period Close & Reopen',
    description: 'Monthly Soft-close / Hard-close sign-off and fiscal year period control approvals.',
    iconName: 'Lock',
    stages: [
      { stageKey: 'financeReview', stageLabel: 'Finance Controller Period Review', roleTitle: 'Finance/Payroll Officer', order: 1, scopeType: 'Global' },
      { stageKey: 'gmSignOff', stageLabel: 'General Manager Hard-Close Sign-Off', roleTitle: 'General Manager', order: 2, scopeType: 'Global' }
    ]
  },
  accountingOpeningBalance: {
    label: 'Opening Balances Posting',
    description: 'Dual verification for Chart of Accounts opening trial balance upload and posting.',
    iconName: 'Coins',
    stages: [
      { stageKey: 'checkerVerification', stageLabel: 'Checker Verification (Maker != Checker)', roleTitle: 'Finance/Payroll Officer', order: 1, scopeType: 'Global' },
      { stageKey: 'gmAuthorization', stageLabel: 'General Manager Final Authorization', roleTitle: 'General Manager', order: 2, scopeType: 'Global' }
    ]
  },
  arBadDebtWriteOff: {
    label: 'AR Bad-Debt Write-Offs',
    description: 'Maker-checker verification and executive approval for writing off uncollectible customer receivables.',
    iconName: 'FileSpreadsheet',
    stages: [
      { stageKey: 'financeChecker', stageLabel: 'Finance Checker Verification (Maker != Checker)', roleTitle: 'Finance/Payroll Officer', order: 1, scopeType: 'Global' },
      { stageKey: 'gmApproval', stageLabel: 'General Manager Write-Off Approval', roleTitle: 'General Manager', order: 2, scopeType: 'Global' }
    ]
  },
  supplierPayment: {
    label: 'AP Supplier Payment Vouchers',
    description: 'Maker-checker approval for supplier disbursement vouchers exceeding the configured Accounting Settings threshold.',
    iconName: 'Coins',
    stages: [
      { stageKey: 'financeChecker', stageLabel: 'Finance Checker Verification (Maker != Checker)', roleTitle: 'Finance/Payroll Officer', order: 1, scopeType: 'Global' },
      { stageKey: 'gmApproval', stageLabel: 'General Manager Payment Authorization', roleTitle: 'General Manager', order: 2, scopeType: 'Global' }
    ]
  },
  accountingBudget: {
    label: 'Accounting Budgets & Revisions',
    description: 'Maker-checker verification and executive approval for annual and revised fiscal year budgets.',
    iconName: 'FileSpreadsheet',
    stages: [
      { stageKey: 'financeChecker', stageLabel: 'Finance Checker Verification (Maker != Checker)', roleTitle: 'Finance/Payroll Officer', order: 1, scopeType: 'Global' },
      { stageKey: 'gmApproval', stageLabel: 'General Manager Budget Authorization', roleTitle: 'General Manager', order: 2, scopeType: 'Global' }
    ]
  }
};

/**
 * Builds an empty/initial ApproverRef
 */
export function createEmptyApproverRef(): ApproverRef {
  return {
    employeeId: '',
    empNo: '',
    name: '',
    designation: '',
    department: '',
    email: '',
    signatureUrl: '',
    stampUrl: ''
  };
}

/**
 * Copies an active employee from the Employee Directory into an ApproverRef snapshot
 */
export function createApproverRefFromEmployee(emp: Employee): ApproverRef {
  return {
    employeeId: emp.id,
    empNo: emp.empNo || '',
    name: emp.name || '',
    designation: emp.designation || '',
    department: emp.department || '',
    email: emp.email || '',
    signatureUrl: (emp as any).signatureUrl || (emp as any).signature || '',
    stampUrl: (emp as any).stampUrl || (emp as any).stamp || ''
  };
}

/**
 * Suggests an approver from active employees based strictly on designation / role matching.
 * Kept ONLY as a clearly labelled "Suggested" option inside selection pickers.
 * The user must manually confirm and assign it.
 */
export function getSuggestedApprover(
  employees: Employee[],
  moduleKey: WorkflowModuleKey,
  stageKey: string,
  options?: { project?: string; department?: string; tenantId?: string }
): ApproverRef | null {
  const activePool = (employees || []).filter(e => {
    const isAct = e.status === 'Active' || e.status === 'Probation' || e.status === 'On Leave' || e.is_active === true;
    if (!isAct) return false;
    if (options?.tenantId && e.tenantId && e.tenantId.toLowerCase() !== options.tenantId.toLowerCase()) {
      return false;
    }
    return true;
  });

  const pool = activePool.length > 0 ? activePool : employees;
  let candidate: Employee | undefined;

  const stage = WORKFLOW_MODULE_DEFINITIONS[moduleKey]?.stages.find(s => s.stageKey === stageKey);
  const targetRoleTitle = stage?.roleTitle.toLowerCase() || '';

  if (targetRoleTitle.includes('general manager') || targetRoleTitle.includes('director')) {
    candidate = pool.find(e => 
      e.role === 'General Manager' || 
      e.designation?.toLowerCase().includes('general manager') ||
      e.designation?.toLowerCase().includes('managing director')
    );
  } else if (targetRoleTitle.includes('hr manager') || targetRoleTitle.includes('hr & admin')) {
    candidate = pool.find(e => 
      e.role === 'HR Admin' || 
      e.designation?.toLowerCase().includes('hr manager') ||
      e.designation?.toLowerCase().includes('human resources manager') ||
      e.designation?.toLowerCase().includes('hr & admin')
    );
  } else if (targetRoleTitle.includes('project manager')) {
    if (options?.project) {
      candidate = pool.find(e => 
        (e.project?.toLowerCase() === options.project?.toLowerCase() || e.department?.toLowerCase() === options.project?.toLowerCase()) &&
        (e.role === 'Project Manager' || e.designation?.toLowerCase().includes('project manager'))
      );
    }
    if (!candidate) {
      candidate = pool.find(e => 
        e.role === 'Project Manager' || 
        e.designation?.toLowerCase().includes('project manager')
      );
    }
  } else if (targetRoleTitle.includes('project engineer') || targetRoleTitle.includes('site incharge') || targetRoleTitle.includes('site in-charge')) {
    if (options?.project) {
      candidate = pool.find(e => 
        (e.project?.toLowerCase() === options.project?.toLowerCase() || e.department?.toLowerCase() === options.project?.toLowerCase()) &&
        (e.role === 'Project Engineer' || e.designation?.toLowerCase().includes('engineer') || e.designation?.toLowerCase().includes('incharge') || e.designation?.toLowerCase().includes('in-charge'))
      );
    }
    if (!candidate) {
      candidate = pool.find(e => 
        e.role === 'Project Engineer' || 
        e.designation?.toLowerCase().includes('project engineer') ||
        e.designation?.toLowerCase().includes('site engineer')
      );
    }
  } else if (targetRoleTitle.includes('payroll') || targetRoleTitle.includes('finance')) {
    candidate = pool.find(e => 
      e.role === 'Finance/Payroll Officer' || 
      e.designation?.toLowerCase().includes('payroll') || 
      e.designation?.toLowerCase().includes('accountant') ||
      e.designation?.toLowerCase().includes('finance')
    );
  } else if (targetRoleTitle.includes('procurement')) {
    candidate = pool.find(e => 
      e.designation?.toLowerCase().includes('procurement') || 
      e.designation?.toLowerCase().includes('purchasing') ||
      e.department?.toLowerCase().includes('procurement')
    );
  } else if (targetRoleTitle.includes('custodian')) {
    candidate = pool.find(e => 
      e.designation?.toLowerCase().includes('custodian') || 
      e.designation?.toLowerCase().includes('petty cash') ||
      e.designation?.toLowerCase().includes('accountant')
    );
  }

  if (candidate) {
    return createApproverRefFromEmployee(candidate);
  }
  return null;
}

export const WORKFLOW_STAGE_ALIASES: Record<WorkflowModuleKey, Record<string, string>> = {
  leave: {
    pe: 'projectEngineer',
    pm: 'projectManager',
    hr: 'hrManager',
    gm: 'generalManager'
  },
  separation: {
    siteInCharge: 'dcfClearance',
    siteIncharge: 'dcfClearance',
    dcf: 'dcfClearance',
    hrManager: 'hrReview',
    hrDepartment: 'hrReview',
    hr: 'hrReview',
    generalManager: 'management',
    gm: 'management',
    managementApproval: 'management',
    accountsSettlement: 'accounts',
    finance: 'accounts'
  },
  appraisal: {
    siteInCharge: 'siteIncharge',
    site: 'siteIncharge',
    hrDepartment: 'hrReview',
    hrManager: 'hrReview',
    hr: 'hrReview',
    generalManager: 'management',
    gm: 'management',
    managementApproval: 'management'
  },
  pettyCash: {
    preparer: 'custodian',
    cashier: 'custodian',
    finance: 'hrVerification',
    financeCheck: 'hrVerification',
    hr: 'hrVerification',
    hrManager: 'hrVerification',
    gm: 'gmApproval',
    generalManager: 'gmApproval',
    authorizedSignatory: 'gmApproval',
    management: 'gmApproval'
  },
  purchaseOrder: {
    procurementOfficer: 'procurement',
    finance: 'financeCheck',
    accounts: 'financeCheck',
    gm: 'authorizedSignatory',
    gmApproval: 'authorizedSignatory',
    generalManager: 'authorizedSignatory',
    signatory: 'authorizedSignatory',
    management: 'authorizedSignatory'
  },
  visaRenewal: {
    hr: 'hrPreparation',
    hrManager: 'hrPreparation',
    hrDepartment: 'hrPreparation',
    gm: 'gmEndorsement',
    generalManager: 'gmEndorsement',
    gmApproval: 'gmEndorsement',
    management: 'gmEndorsement'
  },
  payroll: {
    hr: 'hrVerification',
    hrManager: 'hrVerification',
    hrDepartment: 'hrVerification',
    gm: 'gmApproval',
    generalManager: 'gmApproval',
    management: 'gmApproval'
  },
  careerHistory: {
    hr: 'hrReview',
    hrManager: 'hrReview',
    gm: 'managementApproval',
    generalManager: 'managementApproval',
    management: 'managementApproval'
  },
  attendanceRegularization: {
    line: 'lineReview',
    lineIncharge: 'lineReview',
    pm: 'lineReview',
    projectManager: 'lineReview',
    hr: 'hrApproval',
    hrManager: 'hrApproval'
  },
  leaveSalarySettlement: {
    payroll: 'payrollPreparation',
    accounts: 'payrollPreparation',
    hr: 'hrReview',
    hrManager: 'hrReview',
    gm: 'gmApproval',
    generalManager: 'gmApproval',
    management: 'gmApproval'
  },
  loan: {
    hr: 'hrReview',
    hrManager: 'hrReview',
    gm: 'managementApproval',
    generalManager: 'managementApproval',
    management: 'managementApproval'
  },
  finalSettlement: {
    hr: 'eosbCalculation',
    hrManager: 'eosbCalculation',
    payroll: 'eosbCalculation',
    accounts: 'eosbCalculation',
    audit: 'eosbCalculation',
    gm: 'gmApproval',
    generalManager: 'gmApproval',
    management: 'gmApproval'
  },
  payrollAdjustment: {
    payroll: 'payrollPreparation',
    accounts: 'payrollPreparation',
    hr: 'hrApproval',
    hrManager: 'hrApproval'
  },
  assetTransfer: {
    custodian: 'currentCustodian',
    currentCustodian: 'currentCustodian',
    hod: 'departmentHead',
    departmentHead: 'departmentHead',
    pm: 'departmentHead',
    gm: 'gmApproval',
    generalManager: 'gmApproval',
    management: 'gmApproval'
  },
  assetDisposal: {
    gm: 'gmApproval',
    generalManager: 'gmApproval',
    management: 'gmApproval',
    accounts: 'accountsVerification',
    finance: 'accountsVerification',
    accountsVerification: 'accountsVerification'
  },
  accountingJournal: {
    checker: 'financeChecker',
    finance: 'financeChecker',
    gm: 'gmApproval',
    generalManager: 'gmApproval',
    management: 'gmApproval'
  },
  journalVoucher: {
    checker: 'financeChecker',
    finance: 'financeChecker',
    gm: 'gmApproval',
    generalManager: 'gmApproval',
    management: 'gmApproval'
  },
  accountingPeriodClose: {
    finance: 'financeReview',
    controller: 'financeReview',
    gm: 'gmSignOff',
    generalManager: 'gmSignOff'
  },
  accountingOpeningBalance: {
    checker: 'checkerVerification',
    finance: 'checkerVerification',
    gm: 'gmAuthorization',
    generalManager: 'gmAuthorization'
  },
  arBadDebtWriteOff: {
    checker: 'financeChecker',
    finance: 'financeChecker',
    gm: 'gmApproval',
    generalManager: 'gmApproval',
    management: 'gmApproval'
  },
  supplierPayment: {
    checker: 'financeChecker',
    finance: 'financeChecker',
    paymentApprover: 'financeChecker',
    gm: 'gmApproval',
    generalManager: 'gmApproval',
    management: 'gmApproval'
  },
  accountingBudget: {
    checker: 'financeChecker',
    finance: 'financeChecker',
    budgetApprover: 'financeChecker',
    gm: 'gmApproval',
    generalManager: 'gmApproval',
    management: 'gmApproval'
  }
};

/**
 * CENTRAL RESOLVER
 * Resolves the configured approver for a specific module and stage.
 * Supports stage aliases (e.g. siteInCharge -> dcfClearance, hrDepartment -> hrReview).
 *
 * Resolution Order:
 * 1. Project override: scopeType === 'Project' && scopeValue === project
 * 2. Department override: scopeType === 'Department' && scopeValue === department
 * 3. Global: scopeType === 'Global'
 * 4. Fallback to backupApprover if primary is unassigned
 *
 * Returns null if no approver is assigned or if the stage is disabled.
 */
export function resolveApprover(
  configs: ApprovalWorkflowConfig[],
  moduleKey: WorkflowModuleKey,
  stageKey: string,
  options?: {
    project?: string;
    department?: string;
    tenantId?: string;
  }
): ApproverRef | null {
  const currentTenant = (options?.tenantId || DEFAULT_TENANT_ID).toLowerCase();
  const proj = options?.project?.trim().toLowerCase();
  const dept = options?.department?.trim().toLowerCase();

  const canonicalKey = WORKFLOW_STAGE_ALIASES[moduleKey]?.[stageKey] || stageKey;

  let matchingConfigs = (configs || []).filter(c => 
    c.active !== false &&
    c.moduleKey === moduleKey && 
    (c.stageKey === stageKey || c.stageKey === canonicalKey) &&
    (!c.tenantId || c.tenantId.toLowerCase() === currentTenant)
  );

  // Fallback to default tenant configs if tenant-specific configs aren't found
  if (matchingConfigs.length === 0) {
    matchingConfigs = (configs || []).filter(c =>
      c.active !== false &&
      c.moduleKey === moduleKey &&
      (c.stageKey === stageKey || c.stageKey === canonicalKey) &&
      (!c.tenantId || c.tenantId.toLowerCase() === DEFAULT_TENANT_ID)
    );
  }
  if (matchingConfigs.length === 0) {
    matchingConfigs = (configs || []).filter(c =>
      c.active !== false &&
      c.moduleKey === moduleKey &&
      (c.stageKey === stageKey || c.stageKey === canonicalKey)
    );
  }

  if (matchingConfigs.length === 0) {
    return null;
  }

  // 1. Project override
  if (proj) {
    const projMatch = matchingConfigs.find(c => 
      c.enabled !== false &&
      c.scopeType === 'Project' &&
      c.scopeValue?.trim().toLowerCase() === proj &&
      Boolean(c.approver?.employeeId && c.approver.name)
    );
    if (projMatch && projMatch.approver) {
      return projMatch.approver;
    }
    // Check backup approver on project match
    const projBackupMatch = matchingConfigs.find(c => 
      c.enabled !== false &&
      c.scopeType === 'Project' &&
      c.scopeValue?.trim().toLowerCase() === proj &&
      Boolean(c.backupApprover?.employeeId && c.backupApprover.name)
    );
    if (projBackupMatch && projBackupMatch.backupApprover) {
      return projBackupMatch.backupApprover;
    }
  }

  // 2. Department override
  if (dept) {
    const deptMatch = matchingConfigs.find(c => 
      c.enabled !== false &&
      c.scopeType === 'Department' &&
      c.scopeValue?.trim().toLowerCase() === dept &&
      Boolean(c.approver?.employeeId && c.approver.name)
    );
    if (deptMatch && deptMatch.approver) {
      return deptMatch.approver;
    }
    // Check backup approver on department match
    const deptBackupMatch = matchingConfigs.find(c => 
      c.enabled !== false &&
      c.scopeType === 'Department' &&
      c.scopeValue?.trim().toLowerCase() === dept &&
      Boolean(c.backupApprover?.employeeId && c.backupApprover.name)
    );
    if (deptBackupMatch && deptBackupMatch.backupApprover) {
      return deptBackupMatch.backupApprover;
    }
  }

  // 3. Global override
  const globalMatch = matchingConfigs.find(c => 
    c.enabled !== false &&
    (c.scopeType === 'Global' || !c.scopeType) &&
    Boolean(c.approver?.employeeId && c.approver.name)
  );
  if (globalMatch && globalMatch.approver) {
    return globalMatch.approver;
  }

  // 4. Global backup approver fallback
  const globalBackupMatch = matchingConfigs.find(c => 
    c.enabled !== false &&
    (c.scopeType === 'Global' || !c.scopeType) &&
    Boolean(c.backupApprover?.employeeId && c.backupApprover.name)
  );
  if (globalBackupMatch && globalBackupMatch.backupApprover) {
    return globalBackupMatch.backupApprover;
  }

  // If a matching stage was found but marked disabled, return null (skipped)
  const isExplicitlyDisabled = matchingConfigs.some(c => 
    c.enabled === false &&
    ((proj && c.scopeType === 'Project' && c.scopeValue?.trim().toLowerCase() === proj) ||
     (dept && c.scopeType === 'Department' && c.scopeValue?.trim().toLowerCase() === dept) ||
     (c.scopeType === 'Global' || !c.scopeType))
  );

  if (isExplicitlyDisabled) {
    return null;
  }

  return null;
}

export function isBaseUserSuperAdmin(user?: Employee | null): boolean {
  if (!user) return false;
  return (
    (user.role || '').trim().toLowerCase() === 'super admin' ||
    Boolean(user.isSuperAdminClaim)
  );
}

export function isGenuineSuperAdminUser(
  currentUser?: Employee | null,
  currentRole?: string | null
): boolean {
  const roleClean = (currentRole || currentUser?.role || '').trim().toLowerCase();
  if (roleClean === 'super admin') return true;
  return isBaseUserSuperAdmin(currentUser);
}

function matchesApproverRef(ref: ApproverRef | undefined | null, currentUser?: Employee | null): boolean {
  if (!ref || !currentUser) return false;
  const userId = currentUser.id;
  const userEmpNo = (currentUser.empNo || '').trim().toLowerCase();
  const userEmail = (currentUser.email || '').trim().toLowerCase();

  if (userId && ref.employeeId && ref.employeeId === userId) return true;
  if (userEmpNo && ref.empNo && ref.empNo.trim().toLowerCase() === userEmpNo) return true;
  if (userEmail && ref.email && ref.email.trim().toLowerCase() === userEmail) return true;
  return false;
}

function findMatchingWorkflowConfig(
  configs: ApprovalWorkflowConfig[] = [],
  moduleKey: WorkflowModuleKey,
  stageKey: string,
  options?: { project?: string; department?: string; tenantId?: string }
): ApprovalWorkflowConfig | undefined {
  const currentTenant = (options?.tenantId || DEFAULT_TENANT_ID).toLowerCase();
  const proj = options?.project?.trim().toLowerCase();
  const dept = options?.department?.trim().toLowerCase();
  const canonicalKey = WORKFLOW_STAGE_ALIASES[moduleKey]?.[stageKey] || stageKey;

  let matchingConfigs = (configs || []).filter(c =>
    c.active !== false &&
    c.moduleKey === moduleKey &&
    (c.stageKey === stageKey || c.stageKey === canonicalKey) &&
    (!c.tenantId || c.tenantId.toLowerCase() === currentTenant)
  );
  if (matchingConfigs.length === 0) {
    matchingConfigs = (configs || []).filter(c =>
      c.active !== false &&
      c.moduleKey === moduleKey &&
      (c.stageKey === stageKey || c.stageKey === canonicalKey) &&
      (!c.tenantId || c.tenantId.toLowerCase() === DEFAULT_TENANT_ID)
    );
  }
  if (matchingConfigs.length === 0) {
    matchingConfigs = (configs || []).filter(c =>
      c.active !== false &&
      c.moduleKey === moduleKey &&
      (c.stageKey === stageKey || c.stageKey === canonicalKey)
    );
  }

  if (matchingConfigs.length === 0) return undefined;

  if (proj) {
    const projCfg = matchingConfigs.find(
      c => c.enabled !== false && c.scopeType === 'Project' && c.scopeValue?.trim().toLowerCase() === proj
    );
    if (projCfg) return projCfg;
  }
  if (dept) {
    const deptCfg = matchingConfigs.find(
      c => c.enabled !== false && c.scopeType === 'Department' && c.scopeValue?.trim().toLowerCase() === dept
    );
    if (deptCfg) return deptCfg;
  }
  return matchingConfigs.find(c => c.enabled !== false && (c.scopeType === 'Global' || !c.scopeType));
}

function hasValidApproverRef(ref?: ApproverRef | null): boolean {
  return Boolean(ref && (ref.employeeId || ref.empNo || ref.email));
}

/**
 * Returns true if a specific individual (primary or backup) is assigned for the workflow stage
 * either on the record's assignedApprovers snapshot or in Approval Workflow Settings.
 */
export function hasAssignedStageApprover(params: {
  moduleKey: WorkflowModuleKey;
  stageKey: string;
  configs?: ApprovalWorkflowConfig[];
  assignedApprovers?: Record<string, ApproverRef>;
  project?: string;
  department?: string;
  tenantId?: string;
}): boolean {
  const { moduleKey, stageKey, configs = [], assignedApprovers, project, department, tenantId } = params;
  const canonicalKey = WORKFLOW_STAGE_ALIASES[moduleKey]?.[stageKey] || stageKey;

  if (assignedApprovers) {
    const ref = assignedApprovers[stageKey] || assignedApprovers[canonicalKey];
    if (hasValidApproverRef(ref)) return true;
  }

  const configuredApprover = resolveApprover(configs, moduleKey, stageKey, { project, department, tenantId });
  if (hasValidApproverRef(configuredApprover)) return true;

  const activeConfig = findMatchingWorkflowConfig(configs, moduleKey, stageKey, { project, department, tenantId });
  if (hasValidApproverRef(activeConfig?.approver) || hasValidApproverRef(activeConfig?.backupApprover)) {
    return true;
  }

  return false;
}

/**
 * Universal Authorization Check for any module approval stage.
 * Checks whether the current user is designated to act on this stage via:
 * 1. Super Admin role (full override)
 * 2. Exact match with the assignedApprovers snapshot on the record
 * 3. Exact match with the active configuration in Approval Workflow Settings
 * 4. Exact match with the configured backupApprover
 */
export function canUserApproveWorkflowStage(params: {
  moduleKey: WorkflowModuleKey;
  stageKey: string;
  currentUser?: Employee | null;
  currentRole?: string | null;
  configs?: ApprovalWorkflowConfig[];
  assignedApprovers?: Record<string, ApproverRef>;
  project?: string;
  department?: string;
  tenantId?: string;
}): boolean {
  const { moduleKey, stageKey, currentUser, currentRole, configs = [], assignedApprovers, project, department, tenantId } = params;
  if (!currentUser && !currentRole) return false;

  if (isGenuineSuperAdminUser(currentUser, currentRole)) {
    return true;
  }

  const canonicalKey = WORKFLOW_STAGE_ALIASES[moduleKey]?.[stageKey] || stageKey;

  // 1. Check assignedApprovers snapshot on the record
  if (assignedApprovers) {
    const ref = assignedApprovers[stageKey] || assignedApprovers[canonicalKey];
    if (matchesApproverRef(ref, currentUser)) {
      return true;
    }
  }

  // 2. Check dynamic primary approver from configuration (Project -> Dept -> Global)
  const configuredApprover = resolveApprover(configs, moduleKey, stageKey, { project, department, tenantId });
  if (matchesApproverRef(configuredApprover, currentUser)) {
    return true;
  }

  // 3. Check backup approver on the active matching configuration (Project -> Dept -> Global)
  const activeConfig = findMatchingWorkflowConfig(configs, moduleKey, stageKey, { project, department, tenantId });
  if (matchesApproverRef(activeConfig?.backupApprover, currentUser)) {
    return true;
  }

  return false;
}

/**
 * Strict Workflow Stage Authorization:
 * 1. Super Admin is always authorized.
 * 2. If a specific person (primary or backup) is assigned for the stage (in record snapshot or Company Settings),
 *    ONLY that assigned person(s) can approve/return/reject — other users holding the same or different roles are DENIED.
 * 3. Only when NO specific person is assigned for that stage does it fall back to checking allowed role(s).
 */
export function authorizeWorkflowStageAction(params: {
  moduleKey: WorkflowModuleKey;
  stageKey: string;
  currentUser?: Employee | null;
  currentRole?: string | null;
  configs?: ApprovalWorkflowConfig[];
  assignedApprovers?: Record<string, ApproverRef>;
  project?: string;
  department?: string;
  tenantId?: string;
  fallbackRoles?: string[];
}): boolean {
  const { currentUser, currentRole, fallbackRoles = [] } = params;
  if (!currentUser && !currentRole) return false;

  if (isGenuineSuperAdminUser(currentUser, currentRole)) {
    return true;
  }

  if (hasAssignedStageApprover(params)) {
    return canUserApproveWorkflowStage(params);
  }

  const roleClean = (currentRole || currentUser?.role || '').trim().toLowerCase();
  return fallbackRoles.some(r => r.trim().toLowerCase() === roleClean);
}

/**
 * Checks whether all enabled stages of a module have configured approvers.
 * Returns an array of unassigned stage labels.
 */
export function getUnassignedWorkflowStages(
  configs: ApprovalWorkflowConfig[],
  moduleKey: WorkflowModuleKey,
  tenantId: string = DEFAULT_TENANT_ID
): string[] {
  const def = WORKFLOW_MODULE_DEFINITIONS[moduleKey];
  if (!def) return [];

  const unassigned: string[] = [];
  let moduleConfigs = (configs || []).filter(c => 
    c.active !== false && 
    c.moduleKey === moduleKey && 
    (!c.tenantId || c.tenantId.toLowerCase() === tenantId.toLowerCase())
  );
  if (moduleConfigs.length === 0) {
    moduleConfigs = (configs || []).filter(c => c.active !== false && c.moduleKey === moduleKey);
  }

  def.stages.forEach(st => {
    const conf = moduleConfigs.find(c => c.stageKey === st.stageKey && (c.scopeType === 'Global' || !c.scopeType));
    const isEnabled = conf ? conf.enabled : true;
    if (isEnabled) {
      const hasApprover = Boolean(conf?.approver?.employeeId && conf.approver.name);
      if (!hasApprover) {
        unassigned.push(conf?.stageLabel || st.stageLabel);
      }
    }
  });

  return unassigned;
}

/**
 * Ensures any saved approval workflow configuration array contains all global stages defined
 * in WORKFLOW_MODULE_DEFINITIONS without overwriting any user-edited stage configs.
 */
export function ensureCompleteWorkflowConfigs(
  configs: ApprovalWorkflowConfig[],
  tenantId: string = DEFAULT_TENANT_ID,
  employees: Employee[] = []
): ApprovalWorkflowConfig[] {
  const tid = (tenantId || DEFAULT_TENANT_ID).toLowerCase();
  const base = Array.isArray(configs) ? [...configs] : [];
  if (base.length === 0) {
    return generateInitialWorkflowConfigs(tid, employees);
  }

  const result = [...base];
  let changed = false;

  (Object.keys(WORKFLOW_MODULE_DEFINITIONS) as WorkflowModuleKey[]).forEach(moduleKey => {
    const def = WORKFLOW_MODULE_DEFINITIONS[moduleKey];
    const moduleConfigs = result.filter(
      c => c.active !== false && c.moduleKey === moduleKey && (!c.tenantId || c.tenantId.toLowerCase() === tid)
    );
    const hasAnyForModule = moduleConfigs.length > 0;

    def.stages.forEach(stage => {
      const canonical = stage.stageKey;
      const exists = moduleConfigs.some(c => {
        const mapped = WORKFLOW_STAGE_ALIASES[moduleKey]?.[c.stageKey] || c.stageKey;
        return (c.stageKey === canonical || mapped === canonical) && (c.scopeType === 'Global' || !c.scopeType);
      });
      if (!exists) {
        const suggested = employees.length > 0
          ? getSuggestedApprover(employees, moduleKey, canonical, { tenantId: tid })
          : null;
        // If this module already had saved configs (e.g. legacy 4-stage separation config missing 'accounts'),
        // backfill cleanly without unexpectedly breaking existing approvals.
        result.push({
          id: `wf-${tid}-${moduleKey}-${canonical}-global`,
          tenantId: tid,
          moduleKey,
          stageKey: canonical,
          stageLabel: stage.stageLabel,
          roleTitle: stage.roleTitle,
          order: stage.order,
          enabled: true,
          scopeType: 'Global',
          approver: suggested ? { ...suggested } : createEmptyApproverRef(),
          backupApprover: undefined,
          notifyByEmail: true,
          active: true,
          updatedBy: 'System Setup',
          updatedAt: new Date().toISOString()
        });
        changed = true;
      }
    });
  });

  return changed ? result : configs;
}

export type CanonicalSeparationStageKey =
  | 'dcfClearance'
  | 'projectManager'
  | 'hrReview'
  | 'management'
  | 'accounts';

export interface SeparationResolvedStage {
  stageKey: CanonicalSeparationStageKey;
  aliasKeys: string[];
  dcfStage: DCFApprovalStage;
  pendingStatus: SeparationWorkflowStatus;
  stageLabel: string;
  roleTitle: string;
  order: number;
  enabled: boolean;
  scopeType: WorkflowScopeType;
  scopeValue?: string;
  approver: ApproverRef | null;
  notifyByEmail: boolean;
}

const SEPARATION_STAGE_META: Record<
  CanonicalSeparationStageKey,
  {
    aliasKeys: string[];
    dcfStage: DCFApprovalStage;
    pendingStatus: SeparationWorkflowStatus;
    defaultLabel: string;
    defaultRoleTitle: string;
    defaultOrder: number;
  }
> = {
  dcfClearance: {
    aliasKeys: ['dcfClearance', 'siteInCharge', 'siteIncharge'],
    dcfStage: 'Site In-Charge',
    pendingStatus: 'Pending Site In-Charge',
    defaultLabel: 'Departmental Clearance (DCF)',
    defaultRoleTitle: 'Site In-Charge',
    defaultOrder: 1
  },
  projectManager: {
    aliasKeys: ['projectManager'],
    dcfStage: 'Project Manager',
    pendingStatus: 'Pending Project Manager',
    defaultLabel: 'Project / Department Manager Clearance',
    defaultRoleTitle: 'Project Manager',
    defaultOrder: 2
  },
  hrReview: {
    aliasKeys: ['hrReview', 'hrManager', 'hrDepartment'],
    dcfStage: 'HR Manager',
    pendingStatus: 'Pending HR Manager',
    defaultLabel: 'HR Operations Clearance',
    defaultRoleTitle: 'HR Manager',
    defaultOrder: 3
  },
  management: {
    aliasKeys: ['management', 'generalManager', 'managementApproval'],
    dcfStage: 'General Manager',
    pendingStatus: 'Pending General Manager',
    defaultLabel: 'Executive Management Approval',
    defaultRoleTitle: 'General Manager',
    defaultOrder: 4
  },
  accounts: {
    aliasKeys: ['accounts', 'accountsSettlement'],
    dcfStage: 'Accounts',
    pendingStatus: 'Pending Accounts Settlement',
    defaultLabel: 'Accounts Final Settlement & Closure',
    defaultRoleTitle: 'Accounts / Finance Officer',
    defaultOrder: 5
  }
};

export function getCanonicalSeparationStageKey(stage: DCFApprovalStage | string | undefined): CanonicalSeparationStageKey | null {
  if (!stage) return null;
  const s = String(stage).trim().toLowerCase();
  if (s === 'site in-charge' || s === 'dcfclearance' || s === 'siteincharge') return 'dcfClearance';
  if (s === 'project manager' || s === 'projectmanager') return 'projectManager';
  if (s === 'hr manager' || s === 'hrreview' || s === 'hrmanager' || s === 'hrdepartment') return 'hrReview';
  if (s === 'general manager' || s === 'management' || s === 'generalmanager' || s === 'managementapproval') return 'management';
  if (s === 'accounts' || s === 'accountssettlement') return 'accounts';
  return null;
}

export function getSeparationPendingStatusForStage(stage: DCFApprovalStage): SeparationWorkflowStatus {
  switch (stage) {
    case 'Site In-Charge':
      return 'Pending Site In-Charge';
    case 'Project Manager':
      return 'Pending Project Manager';
    case 'HR Manager':
      return 'Pending HR Manager';
    case 'General Manager':
      return 'Pending General Manager';
    case 'Accounts':
      return 'Pending Accounts Settlement';
    case 'Completed/Closed':
      return 'Completed/Closed';
    default:
      return 'Pending Site In-Charge';
  }
}

/**
 * Resolves the complete enabled Separation & DCF approval workflow chain
 * directly from Company Settings -> Approval Workflow Settings (`moduleKey === 'separation'`),
 * honoring stage enable/disable toggles, stage ordering, custom role titles, and Project/Department overrides.
 */
export function resolveSeparationWorkflowChain(
  configs: ApprovalWorkflowConfig[] = [],
  options?: {
    project?: string;
    department?: string;
    tenantId?: string;
    includeDisabled?: boolean;
  }
): SeparationResolvedStage[] {
  const currentTenant = (options?.tenantId || DEFAULT_TENANT_ID).toLowerCase();
  const proj = options?.project?.trim().toLowerCase();
  const dept = options?.department?.trim().toLowerCase();

  let tenantConfigs = (configs || []).filter(
    c => c.active !== false && c.moduleKey === 'separation' && (!c.tenantId || c.tenantId.toLowerCase() === currentTenant)
  );
  if (tenantConfigs.length === 0) {
    tenantConfigs = (configs || []).filter(
      c => c.active !== false && c.moduleKey === 'separation' && (!c.tenantId || c.tenantId.toLowerCase() === DEFAULT_TENANT_ID)
    );
  }
  if (tenantConfigs.length === 0) {
    tenantConfigs = (configs || []).filter(c => c.active !== false && c.moduleKey === 'separation');
  }

  const canonicalKeys: CanonicalSeparationStageKey[] = [
    'dcfClearance',
    'projectManager',
    'hrReview',
    'management',
    'accounts'
  ];

  const resolved: SeparationResolvedStage[] = [];

  for (const canonicalKey of canonicalKeys) {
    const meta = SEPARATION_STAGE_META[canonicalKey];
    const stageMatches = tenantConfigs.filter(c => {
      const mapped = WORKFLOW_STAGE_ALIASES.separation?.[c.stageKey] || c.stageKey;
      return c.stageKey === canonicalKey || mapped === canonicalKey;
    });

    const projConfig = proj
      ? stageMatches.find(c => c.scopeType === 'Project' && c.scopeValue?.trim().toLowerCase() === proj)
      : undefined;
    const deptConfig = dept
      ? stageMatches.find(c => c.scopeType === 'Department' && c.scopeValue?.trim().toLowerCase() === dept)
      : undefined;
    const globalConfig = stageMatches.find(c => c.scopeType === 'Global' || !c.scopeType);

    const activeConfig = projConfig || deptConfig || globalConfig;

    // If the user has saved separation configs without a separate 'accounts' entry, keep Accounts settlement stage enabled only if configured/not explicitly disabled
    const isEnabled = activeConfig ? activeConfig.enabled !== false : true;
    if (!isEnabled && !options?.includeDisabled) {
      continue;
    }

    const approver = isEnabled
      ? resolveApprover(configs, 'separation', canonicalKey, {
          project: options?.project,
          department: options?.department,
          tenantId: currentTenant
        })
      : null;

    resolved.push({
      stageKey: canonicalKey,
      aliasKeys: meta.aliasKeys,
      dcfStage: meta.dcfStage,
      pendingStatus: meta.pendingStatus,
      stageLabel: activeConfig?.stageLabel || globalConfig?.stageLabel || meta.defaultLabel,
      roleTitle: activeConfig?.roleTitle || globalConfig?.roleTitle || meta.defaultRoleTitle,
      order: activeConfig?.order ?? globalConfig?.order ?? meta.defaultOrder,
      enabled: isEnabled,
      scopeType: activeConfig?.scopeType || 'Global',
      scopeValue: activeConfig?.scopeValue,
      approver,
      notifyByEmail: activeConfig?.notifyByEmail ?? true
    });
  }

  return resolved.sort((a, b) => a.order - b.order);
}

/**
 * Generates initial default workflow configurations for a tenant if none exist.
 * All stages default to enabled with empty approvers ready for manual assignment.
 */
export function generateInitialWorkflowConfigs(
  tenantId: string = DEFAULT_TENANT_ID,
  employees: Employee[] = []
): ApprovalWorkflowConfig[] {
  const result: ApprovalWorkflowConfig[] = [];

  (Object.keys(WORKFLOW_MODULE_DEFINITIONS) as WorkflowModuleKey[]).forEach(moduleKey => {
    const def = WORKFLOW_MODULE_DEFINITIONS[moduleKey];
    def.stages.forEach(stage => {
      // Look for a suggested approver if employees exist, but flag clearly that manual assignment is required
      const suggested = getSuggestedApprover(employees, moduleKey, stage.stageKey, { tenantId });

      result.push({
        id: `wf-${tenantId}-${moduleKey}-${stage.stageKey}-global`,
        tenantId,
        moduleKey,
        stageKey: stage.stageKey,
        stageLabel: stage.stageLabel,
        roleTitle: stage.roleTitle,
        order: stage.order,
        enabled: true,
        scopeType: 'Global',
        approver: suggested ? { ...suggested } : createEmptyApproverRef(),
        backupApprover: undefined,
        notifyByEmail: true,
        active: true,
        updatedBy: 'System Setup',
        updatedAt: new Date().toISOString()
      });
    });
  });

  return result;
}

export interface WorkflowApproverInfo {
  id?: string;
  name: string;
  designation: string;
  department?: string;
  empNo?: string;
  email?: string;
}

export interface WorkflowApprovers {
  projectManager: WorkflowApproverInfo;
  hrManager: WorkflowApproverInfo;
  generalManager: WorkflowApproverInfo;
  projectEngineer: WorkflowApproverInfo;
}

/**
 * Backward compatibility helper for legacy Leave requests.
 * Uses resolveApprover first; if not configured, returns empty strings with NO hardcoded fallbacks.
 */
export function getLeaveWorkflowApprovers(
  employees: Employee[] = [],
  project?: string,
  department?: string,
  configs: ApprovalWorkflowConfig[] = []
): WorkflowApprovers {
  const pmApprover = resolveApprover(configs, 'leave', 'projectManager', { project, department });
  const hrApprover = resolveApprover(configs, 'leave', 'hrManager', { project, department });
  const gmApprover = resolveApprover(configs, 'leave', 'generalManager', { project, department });
  const peApprover = resolveApprover(configs, 'leave', 'projectEngineer', { project, department });

  return {
    projectManager: {
      id: pmApprover?.employeeId || '',
      name: pmApprover?.name || '',
      designation: pmApprover?.designation || 'Project Manager',
      department: pmApprover?.department || '',
      empNo: pmApprover?.empNo || '',
      email: pmApprover?.email || ''
    },
    hrManager: {
      id: hrApprover?.employeeId || '',
      name: hrApprover?.name || '',
      designation: hrApprover?.designation || 'HR Manager',
      department: hrApprover?.department || '',
      empNo: hrApprover?.empNo || '',
      email: hrApprover?.email || ''
    },
    generalManager: {
      id: gmApprover?.employeeId || '',
      name: gmApprover?.name || '',
      designation: gmApprover?.designation || 'General Manager',
      department: gmApprover?.department || '',
      empNo: gmApprover?.empNo || '',
      email: gmApprover?.email || ''
    },
    projectEngineer: {
      id: peApprover?.employeeId || '',
      name: peApprover?.name || '',
      designation: peApprover?.designation || 'Project Engineer',
      department: peApprover?.department || '',
      empNo: peApprover?.empNo || '',
      email: peApprover?.email || ''
    }
  };
}

/**
 * Returns populated approver names for a leave request from snapshots or configuration.
 * Strictly avoids hardcoding names.
 */
export function resolveLeaveApproverNames(
  request: LeaveRequest,
  employees: Employee[] = [],
  configs: ApprovalWorkflowConfig[] = []
): {
  projectManagerName: string;
  hrManagerName: string;
  generalManagerName: string;
  projectEngineerName: string;
} {
  const cleanName = (val?: string) => {
    if (!val) return '';
    const trimmed = val.trim();
    if (
      trimmed === 'Pending Project Manager' ||
      trimmed === 'Pending HR Manager' ||
      trimmed === 'Pending General Manager' ||
      trimmed === 'Pending Project Engineer' ||
      trimmed === 'Line In-Charge' ||
      trimmed === 'HR Operations Manager' ||
      trimmed === 'General Manager' ||
      trimmed === 'Project Manager' ||
      trimmed === 'HR Admin' ||
      trimmed === 'N/A (Staff Track)'
    ) {
      return '';
    }
    return trimmed;
  };

  const snapshot = request.assignedApprovers || {};

  const pm = cleanName(request.projectManagerApproval?.approverName) ||
             snapshot['projectManager']?.name ||
             resolveApprover(configs, 'leave', 'projectManager', { project: request.project, department: request.department })?.name ||
             '';

  const hr = cleanName(request.hrManagerApproval?.approverName) ||
             snapshot['hrManager']?.name ||
             resolveApprover(configs, 'leave', 'hrManager', { project: request.project, department: request.department })?.name ||
             '';

  const gm = cleanName(request.generalManagerApproval?.approverName) ||
             snapshot['generalManager']?.name ||
             resolveApprover(configs, 'leave', 'generalManager', { project: request.project, department: request.department })?.name ||
             '';

  const pe = cleanName(request.projectEngineerApproval?.approverName) ||
             snapshot['projectEngineer']?.name ||
             resolveApprover(configs, 'leave', 'projectEngineer', { project: request.project, department: request.department })?.name ||
             '';

  return {
    projectManagerName: pm,
    hrManagerName: hr,
    generalManagerName: gm,
    projectEngineerName: pe
  };
}
