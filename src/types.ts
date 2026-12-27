export type UserRole = 
  | 'Super Admin' 
  | 'Admin'
  | 'General Manager'
  | 'HR Admin' 
  | 'Finance/Payroll Officer' 
  | 'Project Manager'
  | 'Project Engineer'
  | 'Department Manager'
  | 'HOD'
  | 'Department User'
  | 'Site In-Charge'
  | 'Site Coordinator / Site Engineer'
  | 'Accounts'
  | 'Employee';

/**
 * Enterprise Security Rule:
 * Salary (Basic, Allowances, Gross, WPS Net) is strictly confidential and
 * visible ONLY to Super Admin, General Manager, HR Admin, and Finance/Payroll Officer.
 */
/**
 * Roles that must NEVER see Head Office (HO Staff) employee details.
 * To restrict another role, simply add it to this list.
 * (A person always keeps access to their OWN record.)
 */
export const HO_STAFF_RESTRICTED_ROLES: UserRole[] = [
  'Project Manager',
  'Project Engineer',
  'Department Manager',
  'HOD',
  'Department User',
  'Employee',
  'Site In-Charge',
  'Site Coordinator / Site Engineer'
];

export function isHOStaffRestrictedRole(role: UserRole | string | undefined | null): boolean {
  if (!role) return false;
  const r = String(role).trim().toLowerCase();
  return HO_STAFF_RESTRICTED_ROLES.some(x => x.toLowerCase() === r);
}

export const SALARY_AUTHORIZED_ROLES: UserRole[] = [
  'Super Admin',
  'General Manager',
  'HR Admin',
  'Finance/Payroll Officer'
];

export const SALARY_CONFIDENTIAL_MODULE_IDS = new Set<string>([
  'payroll-dashboard',
  'payroll',
  'full-final-settlement',
  'eosb',
  'ctc-report',
  'finance-closures',
  'finance-analytics',
  'acc-payroll-posting'
]);

export const SALARY_CONFIDENTIAL_SUBMODULE_IDS = new Set<string>([
  'emp-salary-view',
  'payroll-dash-overview',
  'payroll-dash-warnings',
  'payroll-view',
  'payroll-adjust',
  'payroll-ot-upload',
  'payroll-loans',
  'payroll-wps',
  'payroll-payslips',
  'ffs-queue',
  'ffs-issue',
  'ffs-vouchers',
  'sep-settlement',
  'eosb-calc',
  'eosb-slips',
  'ctc-view',
  'acc-payroll-posting'
]);

export type RoleSalaryUnlocks = Partial<Record<UserRole, string[]>>;

export interface SalaryAuthUserContext {
  id?: string | null;
  empNo?: string | null;
  email?: string | null;
  role?: string | null;
  designation?: string | null;
  department?: string | null;
  isSuperAdminClaim?: boolean;
}

function isGenuineSuperAdminIdentity(user?: SalaryAuthUserContext | null): boolean {
  if (!user) return false;
  const empNoClean = String(user.empNo || '').trim();
  const idClean = String(user.id || '').trim().toLowerCase();
  const emailClean = String(user.email || '').trim().toLowerCase();
  return (
    Boolean(user.isSuperAdminClaim === true) ||
    empNoClean === '1002' ||
    empNoClean === '1001' ||
    empNoClean === '1000' ||
    idClean === 'emp-1002' ||
    idClean === 'emp-1001' ||
    idClean === 'emp-1000' ||
    idClean === 'super-admin' ||
    emailClean === '' ||
    emailClean === '' ||
    emailClean === 'gm@anupomtrading.local'
  );
}

export function isHRManagerUser(user?: SalaryAuthUserContext | null): boolean {
  if (!user) return false;
  const roleClean = String(user.role || '').trim().toLowerCase();
  const designationClean = String(user.designation || '').trim().toLowerCase();
  const deptClean = String(user.department || '').trim().toLowerCase();

  if (
    roleClean === 'hr admin' ||
    roleClean === 'hr manager' ||
    roleClean === 'hr & admin manager' ||
    roleClean === 'hr & admin'
  ) {
    return true;
  }

  if (
    designationClean.includes('hr manager') ||
    designationClean.includes('hr & admin manager') ||
    designationClean.includes('human resources manager') ||
    designationClean.includes('head of hr') ||
    designationClean.includes('hr head') ||
    designationClean.includes('manager - hr') ||
    designationClean.includes('manager hr')
  ) {
    return true;
  }

  const isHrDept =
    deptClean === 'hr' ||
    deptClean === 'hr & admin' ||
    deptClean === 'human resources' ||
    deptClean === 'human resource' ||
    deptClean.includes('human resource');

  const hasManagerialTitle =
    designationClean.includes('manager') ||
    designationClean.includes('head') ||
    designationClean.includes('director');

  return isHrDept && hasManagerialTitle;
}

export function canViewSalary(
  role: UserRole | string | undefined | null,
  user?: SalaryAuthUserContext | null
): boolean {
  if (!role) return false;
  const normalized = String(role).trim().toLowerCase();

  if (
    normalized === 'super admin' ||
    normalized === 'general manager' ||
    normalized === 'gm' ||
    normalized === 'management' ||
    normalized === 'executive management' ||
    normalized === 'managing director' ||
    normalized === 'hr admin' ||
    normalized === 'hr manager' ||
    normalized === 'hr & admin' ||
    normalized === 'hr & admin manager' ||
    normalized === 'hr' ||
    normalized === 'human resources' ||
    normalized === 'finance/payroll officer' ||
    normalized === 'finance / payroll officer' ||
    normalized === 'payroll' ||
    normalized === 'finance officer' ||
    normalized === 'payroll officer'
  ) {
    return true;
  }

  // Department Manager: strictly ONLY genuine HR Managers (never regular dept managers or Super Admin previewing Department Manager)
  if (normalized === 'department manager') {
    if (!user || isGenuineSuperAdminIdentity(user)) {
      return false;
    }
    return isHRManagerUser(user);
  }

  return false;
}

/**
 * Checks whether the current active role / user is an authorized HR administrator
 * or genuine HR Manager (used for HR-only actions such as marking final settlements
 * as Paid and editing all fields of a Departmental Clearance Form / DCF).
 */
export function isHRAuthorizedUser(
  role: UserRole | string | undefined | null,
  user?: SalaryAuthUserContext | null
): boolean {
  if (!role) return false;
  const normalized = String(role).trim().toLowerCase();

  if (
    normalized === 'super admin' ||
    normalized === 'hr admin' ||
    normalized === 'hr manager' ||
    normalized === 'hr & admin' ||
    normalized === 'hr & admin manager' ||
    normalized === 'hr' ||
    normalized === 'human resources'
  ) {
    return true;
  }

  if (normalized === 'department manager') {
    if (!user || isGenuineSuperAdminIdentity(user)) {
      return false;
    }
    return isHRManagerUser(user);
  }

  return false;
}

export type ModuleAccessLevel = 'none' | 'view' | 'edit';

export interface SubModuleDefinition {
  id: string;
  label: string;
  description: string;
  parentModuleId: string;
  isSalaryConfidential?: boolean;
}

export interface SystemModulePermission {
  id: string;
  label: string;
  category: 'Overview' | 'Human Resources & Workforce' | 'Payroll & Benefits' | 'Assets and Inventory' | 'Procurement & Supply Chain' | 'Finance & Accounts' | 'Vehicle Management' | 'Compliance & Legal' | 'Reports & Admin';
  description: string;
  isSalaryConfidential?: boolean;
  subModules?: SubModuleDefinition[];
}

export interface UserCustomPrivileges {
  moduleAccess?: Record<string, ModuleAccessLevel>;
  subModuleAccess?: Record<string, ModuleAccessLevel>;
  allowedModules?: string[];
  additionalModules?: string[];
  unlockedSalaryModules?: string[];
  salaryConfidentialUnlocked?: boolean;
  notes?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export const SYSTEM_MODULES: SystemModulePermission[] = [
  // Overview
  { 
    id: 'dashboard', 
    label: 'Executive Dashboard', 
    category: 'Overview', 
    description: 'Overview metrics, live counters & activity feeds',
    subModules: [
      { id: 'dash-metrics', label: 'Executive Metrics & Headcount', description: 'Real-time counters for staff, workers, active projects', parentModuleId: 'dashboard' },
      { id: 'dash-charts', label: 'Workforce Demographics', description: 'Departmental breakdown and nationality distribution', parentModuleId: 'dashboard' },
      { id: 'dash-activity', label: 'Live Activity Stream', description: 'Recent punch records, leave applications and system events', parentModuleId: 'dashboard' }
    ]
  },
  
  // Human Resources & Workforce
  { 
    id: 'employees', 
    label: 'Employee Directory', 
    category: 'Human Resources & Workforce', 
    description: 'Workforce records, profiles & QID status',
    subModules: [
      { id: 'emp-directory', label: 'Directory View & Profiles', description: 'Search workforce directory, contact information and status', parentModuleId: 'employees' },
      { id: 'emp-create', label: 'Add New Employee Record', description: 'Create and register new workforce entries', parentModuleId: 'employees' },
      { id: 'emp-modify', label: 'Edit & Update Profile Details', description: 'Modify employee personal info, passport, QID and work location', parentModuleId: 'employees' },
      { id: 'emp-delete', label: 'Delete / Purge Employee', description: 'Remove or purge employee records', parentModuleId: 'employees' },
      { id: 'emp-salary-view', label: 'Confidential Salary Data', description: 'View and edit basic, allowances and gross salary amounts', parentModuleId: 'employees', isSalaryConfidential: true },
      { id: 'emp-badge', label: 'Print Employee ID Badge', description: 'Generate official company ID card with barcode/QR', parentModuleId: 'employees' }
    ]
  },
  // Client / Contractor Register
  {
    id: 'clients',
    label: 'Client / Contractor Register',
    category: 'Finance & Accounts',
    description: 'Clients, contractors, project sites, approved designation rates & AR linking',
    subModules: [
      { id: 'clients-view', label: 'View Clients & Project Sites', description: 'Browse registered clients, contractors and linked project sites', parentModuleId: 'clients' },
      { id: 'clients-edit', label: 'Manage Clients & Sites', description: 'Create/edit clients, link AR customers and maintain site records', parentModuleId: 'clients' },
      { id: 'clients-rates', label: 'Approved Designation Rates', description: 'View and revise hourly and OT billing rates per client/site/designation', parentModuleId: 'clients', isSalaryConfidential: true }
    ]
  },
  {
    id: 'monthly-invoices',
    label: 'Invoice & Billing',
    category: 'Finance & Accounts',
    description: 'Generate client billing invoices from approved timesheets, AR posting, credit notes & margin dashboard',
    subModules: [
      { id: 'inv-generate', label: 'Generate & Preview Invoices', description: 'Build client invoices from approved timesheet lines and designation rates', parentModuleId: 'monthly-invoices' },
      { id: 'inv-issue', label: 'Approve, Issue & Cancel Invoices', description: 'Issue ATC-INV invoices to AR, lock timesheets and manage cancellations', parentModuleId: 'monthly-invoices' },
      { id: 'inv-credit-note', label: 'Credit Notes', description: 'Issue post-billing credit notes linked to AR', parentModuleId: 'monthly-invoices' },
      { id: 'inv-dashboard', label: 'Billing & Margin Dashboard', description: 'Monthly billing, outstanding balances, uninvoiced hours and wage margin', parentModuleId: 'monthly-invoices', isSalaryConfidential: true }
    ]
  },
  {
    id: 'project-costs',
    label: 'Project Cost Register',
    category: 'Finance & Accounts',
    description: 'Project cost ledger with payroll, PO/AP bill, petty cash, fleet & asset auto-sync and shared cost allocation',
    subModules: [
      { id: 'pc-view', label: 'View Project Costs', description: 'Browse project cost entries and categories', parentModuleId: 'project-costs' },
      { id: 'pc-edit', label: 'Sync, Add & Allocate Costs', description: 'Auto-sync sources, enter manual costs and allocate shared overhead', parentModuleId: 'project-costs' }
    ]
  },
  {
    id: 'project-pnl',
    label: 'Project Profit & Loss',
    category: 'Finance & Accounts',
    description: 'Per-project monthly & to-date P&L with drill-down and unbilled approved hours memo',
    isSalaryConfidential: true,
    subModules: [
      { id: 'pnl-view', label: 'View Project P&L', description: 'Inspect revenue, direct costs, overhead, margin % and drill-down records', parentModuleId: 'project-pnl', isSalaryConfidential: true }
    ]
  },
  {
    id: 'legal-recovery',
    label: 'Legal Recovery',
    category: 'Finance & Accounts',
    description: 'Contract terms, expiry alerts, overdue invoice recovery pipeline, letter templates and doubtful debt provisions',
    subModules: [
      { id: 'lr-view', label: 'View Contracts & Recovery Pipeline', description: 'Review contract alerts, overdue cases and legal letter templates', parentModuleId: 'legal-recovery' },
      { id: 'lr-manage', label: 'Manage Cases & Contracts', description: 'Edit contract terms, move recovery stages, add legal costs and documents', parentModuleId: 'legal-recovery' },
      { id: 'lr-provision-approve', label: 'Approve Doubtful Debt Provisions', description: 'Finance approval for doubtful debt provisions', parentModuleId: 'legal-recovery', isSalaryConfidential: true }
    ]
  },
  {
    id: 'management-dashboard',
    label: 'Management Dashboard',
    category: 'Finance & Accounts',
    description: 'Executive KPIs, invoice submission tracker, AR/AP ageing reconciled with Accounts, profit ranking, legal actions and pending approvals',
    isSalaryConfidential: true,
    subModules: [
      { id: 'mgmt-dash-view', label: 'View Management Dashboard', description: 'View executive financial KPIs, AR/AP ageing and profit ranking', parentModuleId: 'management-dashboard', isSalaryConfidential: true },
      { id: 'mgmt-dash-track', label: 'Update Invoice Tracker', description: 'Record client submission dates, receipts, acknowledgments and follow-up notes', parentModuleId: 'management-dashboard', isSalaryConfidential: true }
    ]
  },
  {
    id: 'project-reports',
    label: 'Project Reports',
    category: 'Finance & Accounts',
    description: 'Monthly project-wise expense matrix, P&L summary, cost detail and budget vs actual with Print, PDF and Excel exports',
    isSalaryConfidential: true,
    subModules: [
      { id: 'proj-rep-view', label: 'View & Export Project Reports', description: 'View and export monthly expense matrix, P&L, cost detail and budget vs actual', parentModuleId: 'project-reports', isSalaryConfidential: true }
    ]
  },
  // Payroll & Benefits
  {
    id: 'timesheets',
    label: 'Timesheets',
    category: 'Payroll & Benefits',
    description: 'Monthly employee timesheets, OT breakdown, approvals & A4 print',
    subModules: [
      { id: 'ts-entry', label: 'Timesheet Entry & Import', description: 'Individual entry, bulk site entry, Excel upload and attendance punch import', parentModuleId: 'timesheets' },
      { id: 'ts-supervisor-approve', label: 'Supervisor Approval', description: 'Submit and approve employee timesheets at supervisor stage', parentModuleId: 'timesheets' },
      { id: 'ts-contractor-approve', label: 'Contractor Approval & Lock', description: 'Record client/contractor approval, signed copies and lock timesheets', parentModuleId: 'timesheets' },
      { id: 'ts-reopen', label: 'Reopen Approved / Locked Sheets', description: 'Reopen sheets with mandatory audit reason', parentModuleId: 'timesheets' },
      { id: 'ts-settings', label: 'Timesheet Settings', description: 'Configure daily limits, Ramadan window, night OT window and multipliers', parentModuleId: 'timesheets' }
    ]
  },
  {
    id: 'payroll-dashboard',
    label: 'Payroll Dashboard',
    category: 'Payroll & Benefits',
    description: 'Month-wise payroll history, monthly breakdown, YTD charts & compliance alerts',
    isSalaryConfidential: true,
    subModules: [
      { id: 'payroll-dash-overview', label: 'Executive Payroll & YTD Analytics', description: 'View monthly payroll history charts, monthly component breakdown and YTD trends', parentModuleId: 'payroll-dashboard', isSalaryConfidential: true },
      { id: 'payroll-dash-warnings', label: 'Payroll Readiness & Directory Warnings', description: 'Track missing bank accounts, missing QIDs and expiring contracts linked to Employee Directory', parentModuleId: 'payroll-dashboard', isSalaryConfidential: true }
    ]
  },
  { 
    id: 'payroll', 
    label: 'Payroll & WPS', 
    category: 'Payroll & Benefits', 
    description: 'Monthly payroll & Qatar WPS SIF export', 
    isSalaryConfidential: true,
    subModules: [
      { id: 'payroll-view', label: 'Monthly Payroll Register', description: 'View itemized salaries, deductions and net pay by month', parentModuleId: 'payroll', isSalaryConfidential: true },
      { id: 'payroll-adjust', label: 'Salary Adjustments & Overtime', description: 'Modify fixed overtime, allowances, unpaid leaves and deductions', parentModuleId: 'payroll', isSalaryConfidential: true },
      { id: 'payroll-ot-upload', label: 'Monthly Overtime Batch Upload', description: 'Upload monthly site OT hours and auto-calculate Qatar Labour Law overtime', parentModuleId: 'payroll', isSalaryConfidential: true },
      { id: 'payroll-loans', label: 'Loans & Advances Tracking', description: 'Disburse and track monthly loan recovery installments', parentModuleId: 'payroll', isSalaryConfidential: true },
      { id: 'payroll-wps', label: 'Generate Qatar WPS SIF File', description: 'Export electronic WPS salary information file for bank submission', parentModuleId: 'payroll', isSalaryConfidential: true },
      { id: 'payroll-payslips', label: 'Print & Email Payslips', description: 'Issue official payslips with Qatar Labour Law stamp', parentModuleId: 'payroll', isSalaryConfidential: true }
    ]
  },
  { 
    id: 'full-final-settlement', 
    label: 'Full & Final Settlement', 
    category: 'Payroll & Benefits', 
    description: 'Final settlement disbursement & clearance linked with the EOSB Gratuity Engine', 
    isSalaryConfidential: true,
    subModules: [
      { id: 'ffs-queue', label: 'Settlement Queue & EOSB Sync', description: 'Calculate final payout linked directly to Art. 54 EOSB Gratuity & Art. 79 Leave Engine', parentModuleId: 'full-final-settlement', isSalaryConfidential: true },
      { id: 'ffs-issue', label: 'Approve & Issue Final Settlement', description: 'Finalize settlement with pro-rated pay, loan recovery & status update', parentModuleId: 'full-final-settlement', isSalaryConfidential: true },
      { id: 'ffs-vouchers', label: 'Clearance Vouchers & History', description: 'Print and export official A4 Full & Final Settlement Clearance Vouchers', parentModuleId: 'full-final-settlement', isSalaryConfidential: true }
    ]
  },
  { 
    id: 'separation', 
    label: 'Separation & DCF', 
    category: 'Human Resources & Workforce', 
    description: 'Resignations, DCF clearance & final settlement',
    subModules: [
      { id: 'sep-view', label: 'Separation Requests Log', description: 'View active resignation, termination and non-renewal records', parentModuleId: 'separation' },
      { id: 'sep-submit', label: 'Initiate Separation Request', description: 'Submit new separation ticket with reason and last working day', parentModuleId: 'separation' },
      { id: 'sep-dcf-clear', label: 'Department Clearance (DCF)', description: 'Sign off Site, Store, HR, IT and Accounts departmental clearances', parentModuleId: 'separation' },
      { id: 'sep-settlement', label: 'EOSB Final Settlement Voucher', description: 'Compute, approve and disburse final gratuity and leave settlement', parentModuleId: 'separation', isSalaryConfidential: true }
    ]
  },
  { 
    id: 'leaves', 
    label: 'Leave Management', 
    category: 'Human Resources & Workforce', 
    description: 'Leave requests, approvals & calendar',
    subModules: [
      { id: 'leaves-view', label: 'Leave Applications Log', description: 'View employee leave history, dates and absence status', parentModuleId: 'leaves' },
      { id: 'leaves-apply', label: 'Apply Leave on Behalf', description: 'Create and submit leave applications for workforce members', parentModuleId: 'leaves' },
      { id: 'leaves-approve', label: 'Workflow Multi-Tier Approvals', description: 'Review, endorse and approve worker/staff leave requests', parentModuleId: 'leaves' },
      { id: 'leaves-art79', label: 'Article 79 Accrual Balances', description: 'Audit statutory leave accruals, opening days and manual adjustments', parentModuleId: 'leaves' }
    ]
  },
  { 
    id: 'attendance', 
    label: 'Attendance & Clock', 
    category: 'Payroll & Benefits', 
    description: 'Biometric punches & timesheets',
    subModules: [
      { id: 'att-records', label: 'Daily Punches & Clock In/Out', description: 'View daily biometric punch logs, check-in and check-out times', parentModuleId: 'attendance' },
      { id: 'att-biometric', label: 'Biometric Machine Gateway', description: 'Manage ZKTeco / Hikvision terminal connection and synchronization', parentModuleId: 'attendance' },
      { id: 'att-regularize', label: 'Attendance Regularization', description: 'Review and approve missed punch regularizations and adjustments', parentModuleId: 'attendance' },
      { id: 'att-timesheet', label: 'Monthly Timesheet Register', description: 'Generate and lock monthly attendance sheets for payroll', parentModuleId: 'attendance' }
    ]
  },
  { 
    id: 'kpi', 
    label: 'Performance & KPI', 
    category: 'Human Resources & Workforce', 
    description: 'Appraisal evaluations & scorecards',
    subModules: [
      { id: 'kpi-view', label: 'Performance Appraisals List', description: 'View completed and in-progress performance evaluations', parentModuleId: 'kpi' },
      { id: 'kpi-evaluate', label: 'Evaluate & Score Employee', description: 'Fill scorecard ratings, KRA metrics and manager comments', parentModuleId: 'kpi' },
      { id: 'kpi-templates', label: 'KRA & KPI Department Templates', description: 'Configure evaluation criteria, weights and performance grades', parentModuleId: 'kpi' }
    ]
  },
  { 
    id: 'appraisal-requests', 
    label: 'Appraisal 5-Stage Workflow', 
    category: 'Human Resources & Workforce', 
    description: 'Site Incharge to PM, HR, Management & Accounts approval pipeline',
    subModules: [
      { id: 'appraisal-view', label: 'View Appraisal Requests Pipeline', description: 'Track 5-stage approval progress from Site to Accounts', parentModuleId: 'appraisal-requests' },
      { id: 'appraisal-submit', label: 'Initiate Appraisal (Site In-Charge)', description: 'Submit appraisal recommendation for site worker or staff', parentModuleId: 'appraisal-requests' },
      { id: 'appraisal-pm-hr', label: 'Project Manager & HR Review', description: 'Endorse, verify tenure and calculate increment eligibility', parentModuleId: 'appraisal-requests' },
      { id: 'appraisal-management', label: 'Management Executive Approval', description: 'Approve or modify increment percentage and new designation', parentModuleId: 'appraisal-requests' },
      { id: 'appraisal-accounts', label: 'Accounts Department Release', description: 'Release increment into payroll and disburse voucher', parentModuleId: 'appraisal-requests' },
      { id: 'appraisal-delete', label: 'Delete Appraisal Records', description: 'Purge appraisal request data in Data Studio & DB', parentModuleId: 'appraisal-requests' }
    ]
  },
  { 
    id: 'recruitment', 
    label: 'Recruitment & Joining', 
    category: 'Human Resources & Workforce', 
    description: 'Manpower requisitions, JD control, hiring pipeline & candidate onboarding',
    subModules: [
      { id: 'rec-mrf', label: 'Manpower Requisition & JD', description: 'Raise drafts, enforce mandatory JD, track manpower demand & SLA', parentModuleId: 'recruitment' },
      { id: 'rec-mrf-approve', label: 'MRF Multi-Tier Approvals', description: 'HOD, HR, Finance/Budget & GM requisition approvals', parentModuleId: 'recruitment' },
      { id: 'rec-mrf-admin', label: 'MRF Matrix & JD Templates', description: 'Configure approval matrix rules and approved JD template library', parentModuleId: 'recruitment' },
      { id: 'rec-jobs', label: 'Job Postings & Indeed Sync', description: 'Create and publish job requisitions to Indeed XML feed', parentModuleId: 'recruitment' },
      { id: 'rec-pipeline', label: '8-Stage Candidate Pipeline', description: 'Move candidates from Selected through Visa, QVC to Air Ticket', parentModuleId: 'recruitment' },
      { id: 'rec-offers', label: 'Offer Letters & Verification', description: 'Generate offer letter, track signatures and documents', parentModuleId: 'recruitment' },
      { id: 'rec-convert', label: 'Candidate Auto-Joining Transfer', description: 'Convert joined candidates directly into Employee Directory', parentModuleId: 'recruitment' }
    ]
  },
  {
    id: 'manpower-planning',
    label: 'Manpower Planning',
    category: 'Human Resources & Workforce',
    description: 'Project setup, monthly headcount requirements, bulk Excel/CSV upload & approval locks',
    subModules: [
      { id: 'mp-projects', label: 'Create & Edit Projects', description: 'Maintain project codes, divisions, contract timelines and statuses', parentModuleId: 'manpower-planning' },
      { id: 'mp-requirements', label: 'Monthly Manpower Requirements', description: 'Manage monthly role headcount budgets, copy previous month and bulk import', parentModuleId: 'manpower-planning' },
      { id: 'mp-approve-lock', label: 'Approve & Lock Manpower Periods', description: 'Submit, approve and lock monthly manpower budgets feeding HRMIS variance', parentModuleId: 'manpower-planning' }
    ]
  },
  
  // Assets and Inventory & Procurement
  { 
    id: 'inventory', 
    label: 'Assets and Inventory — Stock & PPE', 
    category: 'Assets and Inventory', 
    description: 'Warehouse materials, consumables, PPE & min reorder alerts',
    subModules: [
      { id: 'inv-items', label: 'Warehouse Stock Register', description: 'Browse materials, balances, batch numbers and bin locations', parentModuleId: 'inventory' },
      { id: 'inv-adjust', label: 'Stock Inward / Outward Adjustments', description: 'Record material receipts, dispatches and restockings', parentModuleId: 'inventory' },
      { id: 'inv-categories', label: 'Item Categories & Reorder Alerts', description: 'Configure material classifications and minimum reorder triggers', parentModuleId: 'inventory' }
    ]
  },
  { 
    id: 'assets', 
    label: 'Assets and Inventory — Company Assets', 
    category: 'Assets and Inventory', 
    description: 'Asset dashboard, company assets & equipment, transfers, audits, disposal & protocol',
    subModules: [
      { id: 'asset-dashboard', label: 'Asset Dashboard & Analytics', description: 'KPI cards, fiscal year purchases, net book value charts & alerts', parentModuleId: 'assets' },
      { id: 'asset-register', label: 'Company Assets & Equipment Register', description: 'Manage Vehicles, Office Assets, IT Equipment & Tools/Machinery', parentModuleId: 'assets' },
      { id: 'asset-vehicles', label: 'Vehicles Asset Register & Valuation', description: 'Register company vehicles, purchase price & daily depreciation (auto-adds specs to Fleet)', parentModuleId: 'assets' },
      { id: 'asset-issuance', label: 'Asset Custody & Issuance', description: 'Assign tools, equipment, IT and vehicles to custodians & current users with handover slips', parentModuleId: 'assets' },
      { id: 'asset-depreciation', label: 'Asset & Vehicle Depreciation', description: 'Configure yearly depreciation % and monitor current management book value', parentModuleId: 'assets' },
      { id: 'asset-transfers', label: 'Custody Transfers & Approvals', description: 'Submit and approve asset custody transfers across custodians, departments and sites', parentModuleId: 'assets' },
      { id: 'asset-disposal', label: 'Asset Disposal & Write-Off', description: 'Log Sold/Scrapped/Lost/Stolen/Donated/Obsolete disposals with GM & Accounts approval', parentModuleId: 'assets' },
      { id: 'asset-audit', label: 'Physical Verification & Audits', description: 'Conduct location/department physical asset verification audits and discrepancy logs', parentModuleId: 'assets' },
      { id: 'asset-protocol', label: 'Asset Protocol & Settings', description: 'View/print official Asset Management SOP, locations, sub-categories and tag prefixes', parentModuleId: 'assets' },
      { id: 'asset-reports', label: 'Asset & Custody Reports', description: 'Generate A4 letterhead reports & CSV exports for register, depreciation, custody and audits', parentModuleId: 'assets' }
    ]
  },
  { 
    id: 'procurement', 
    label: 'Procurement (PR & PO)', 
    category: 'Procurement & Supply Chain', 
    description: 'Purchase Requisitions (PR), Purchase Orders (LPO), approvals & vendors',
    subModules: [
      { id: 'pr-list', label: 'Purchase Requisitions (PR)', description: 'Raise, review and approve internal Purchase Requisitions', parentModuleId: 'procurement' },
      { id: 'pr-create', label: 'Create & Edit PR Document', description: 'Live editable PR creator with official Anupom PR format', parentModuleId: 'procurement' },
      { id: 'pr-approve', label: 'PR Review & Management Approval', description: 'Review & approve PRs for PO conversion', parentModuleId: 'procurement' },
      { id: 'po-list', label: 'Purchase Orders (LPO) List', description: 'View created LPOs, linked PRs, procurement stages and statuses', parentModuleId: 'procurement' },
      { id: 'po-create', label: 'Create & Draft New LPO', description: 'Live editable PO creator with item lines, terms and PR linkage', parentModuleId: 'procurement' },
      { id: 'po-approve', label: 'GM Executive Sign-Off & Seal', description: 'Authorize, sign and apply company seal to approved LPOs', parentModuleId: 'procurement' },
      { id: 'po-vendors', label: 'Vendor & Supplier Directory', description: 'Manage vendor contacts, tax details and credit terms', parentModuleId: 'procurement' }
    ]
  },
  
  // Finance & Accounts
  { 
    id: 'finance-petty-cash', 
    label: 'Petty Cash Statements', 
    category: 'Finance & Accounts', 
    description: 'Monthly cash statements & vouchers',
    subModules: [
      { id: 'pc-statements', label: 'Departmental Petty Cash Statements', description: 'Monthly statements for HR, Projects and Site departments', parentModuleId: 'finance-petty-cash' },
      { id: 'pc-vouchers', label: 'Expense Vouchers & Receipts', description: 'Record cash expense vouchers with receipts and VAT details', parentModuleId: 'finance-petty-cash' },
      { id: 'pc-approve', label: 'GM Approval & Finance Closure', description: 'Audit statement, approve replenishment and advance next month', parentModuleId: 'finance-petty-cash' }
    ]
  },
  { 
    id: 'finance-visa', 
    label: 'Visa Renewal Requisitions', 
    category: 'Finance & Accounts', 
    description: 'Ministry renewal requisitions',
    subModules: [
      { id: 'visa-reqs', label: 'Visa & QID Requisitions List', description: 'View staff & worker Ministry renewal requisitions', parentModuleId: 'finance-visa' },
      { id: 'visa-create', label: 'Create Visa Renewal Request', description: 'Submit requisition with Ministry fee calculations', parentModuleId: 'finance-visa' },
      { id: 'visa-disburse', label: 'Accounts Disbursement Sign-Off', description: 'Process payment from petty cash or bank transfer', parentModuleId: 'finance-visa' }
    ]
  },
  { 
    id: 'finance-closures', 
    label: 'Financial Closures', 
    category: 'Finance & Accounts', 
    description: 'Monthly financial settlement closures',
    subModules: [
      { id: 'fin-closures', label: 'Monthly Closures Matrix', description: 'Review financial audit balances and monthly account closures', parentModuleId: 'finance-closures' }
    ]
  },
  { 
    id: 'finance-analytics', 
    label: 'Financial Analytics', 
    category: 'Finance & Accounts', 
    description: 'Cash flow & expenditure charts',
    subModules: [
      { id: 'fin-analytics', label: 'Cash Flow & Expenditure Reports', description: 'Analytics on expenses, departmental burn rate and trends', parentModuleId: 'finance-analytics' }
    ]
  },
  {
    id: 'accounting',
    label: 'Accounts & General Ledger',
    category: 'Finance & Accounts',
    description: 'IFRS Chart of Accounts, fiscal periods, settings, opening balances, and statutory GL controls',
    subModules: [
      { id: 'acc-dashboard', label: 'Accounts Executive Dashboard', description: 'GL overview, period readiness, and financial KPIs', parentModuleId: 'accounting' },
      { id: 'acc-coa', label: 'Chart of Accounts', description: 'IFRS hierarchical tree (Class > Group > Control > Posting), CSV import/export, and opening balances', parentModuleId: 'accounting' },
      { id: 'acc-journals', label: 'General Ledger & Journals', description: 'Double-entry journal vouchers and posting register', parentModuleId: 'accounting' },
      { id: 'acc-ar', label: 'Accounts Receivable (AR)', description: 'Customer invoicing, retentions, and receipts', parentModuleId: 'accounting' },
      { id: 'acc-ap', label: 'Accounts Payable (AP)', description: 'Vendor bills, LPO matching, retentions, and payments', parentModuleId: 'accounting' },
      { id: 'acc-bank', label: 'Bank & Cash Reconciliation', description: 'Bank accounts, PDC tracking, and statement reconciliation', parentModuleId: 'accounting' },
      { id: 'acc-assets', label: 'Fixed Assets & Depreciation', description: 'PPE capitalization and monthly IFRS depreciation postings', parentModuleId: 'accounting' },
      { id: 'acc-operations', label: 'Inventory & Fleet GL Bridge', description: 'Warehouse stock, consumable COGS, and fleet fuel/maintenance/fine/accident GL postings', parentModuleId: 'accounting' },
      { id: 'acc-payroll-posting', label: 'Payroll & EOSB Posting', description: 'Monthly payroll, WPS, leave provision, and EOSB GL integration', parentModuleId: 'accounting', isSalaryConfidential: true },
      { id: 'acc-tax', label: 'Tax, WHT & VAT', description: 'Qatar corporate income tax, withholding tax, and VAT schedules', parentModuleId: 'accounting' },
      { id: 'acc-budget', label: 'Budgets & Cost Centres', description: 'Departmental and project cost-centre budgets vs actuals', parentModuleId: 'accounting' },
      { id: 'acc-reports', label: 'Financial Statements & Reports', description: 'Trial Balance, Income Statement, Balance Sheet, Cash Flow, and schedules', parentModuleId: 'accounting' },
      { id: 'acc-rules', label: 'Rules & Rates', description: 'Effective-dated statutory tax/reserve rates, company policy matrices, annual reviews, and audit history', parentModuleId: 'accounting' },
      { id: 'acc-settings', label: 'Accounts Settings & Periods', description: 'Fiscal years, Open/Soft/Hard-close periods, document counters, GL mappings, approvers, and audit log', parentModuleId: 'accounting' }
    ]
  },
  
  // Vehicle Management
  {
    id: 'vehicles',
    label: 'Vehicle Management (Fleet Operations)',
    category: 'Vehicle Management',
    description: 'Fleet custody, maintenance, service, fuel, fines, accidents & document renewals',
    subModules: [
      { id: 'veh-register', label: 'Fleet Register & Custody', description: 'Operational vehicle register (without price), odometer, driver custody & transfers', parentModuleId: 'vehicles' },
      { id: 'veh-documents', label: 'Vehicle Document & Insurance Renewals', description: 'Track Istimara, Insurance policies, Fahes & Road Permit expiries', parentModuleId: 'vehicles' },
      { id: 'veh-service', label: 'Service Scheduling & Workshop', description: 'Manage preventive/corrective service rules, workshop jobs & odometer triggers', parentModuleId: 'vehicles' },
      { id: 'veh-maintenance', label: 'Maintenance & Repair Records', description: 'View and log full vehicle repair history, timelines & warranty repairs', parentModuleId: 'vehicles' },
      { id: 'veh-parts', label: 'Parts Replacement & Tyre/Battery', description: 'Track spare parts, warranty expiries, FL/FR/RL/RR tyres & store stock links', parentModuleId: 'vehicles' },
      { id: 'veh-accidents', label: 'Accidents, Claims & Traffic Fines', description: 'Log Qatar MOI accident cases, insurance claims, driver safety & fines', parentModuleId: 'vehicles' },
      { id: 'veh-fuel', label: 'Fuel & Odometer Log', description: 'Track fuel refills, km/L efficiency, cost/km & odometer anomalies', parentModuleId: 'vehicles' },
      { id: 'veh-costs', label: 'Fleet Operating Costs & Reports', description: 'Running cost analytics (service, parts, fuel, fines), cost/km & A4/CSV reports', parentModuleId: 'vehicles' }
    ]
  },
  
  // Compliance & Legal
  { 
    id: 'compliance', 
    label: 'Labour Law Compliance', 
    category: 'Compliance & Legal', 
    description: 'Qatar Labour Law No. 14 audit checklists',
    subModules: [
      { id: 'comp-audits', label: 'Labour Law No. 14 Audit Matrix', description: 'Statutory compliance checklists for minimum wage and contracts', parentModuleId: 'compliance' },
      { id: 'comp-summer', label: 'Summer Work Regulations', description: 'Ministry directives for prohibited outdoor working hours', parentModuleId: 'compliance' }
    ]
  },
  { 
    id: 'documents', 
    label: 'Expiring Documents Vault', 
    category: 'Compliance & Legal', 
    description: 'QID, passport & visa document vault',
    subModules: [
      { id: 'doc-vault', label: 'Expiring Documents Register', description: 'Track upcoming expirations within 30, 60 or 90 days', parentModuleId: 'documents' },
      { id: 'doc-upload', label: 'Upload Verified PDF Documents', description: 'Store digitized copies of QIDs, Passports and Gate Passes', parentModuleId: 'documents' }
    ]
  },
  { 
    id: 'letters', 
    label: 'Issue HR Letters', 
    category: 'Compliance & Legal', 
    description: 'Official letterhead certificates & notices',
    subModules: [
      { id: 'let-generate', label: 'Salary & Experience Certificates', description: 'Generate official company letterhead documents with QR stamp', parentModuleId: 'letters' },
      { id: 'let-disciplinary', label: 'Warning Letters & Notices', description: 'Draft and log Article 61/Article 79 disciplinary notices', parentModuleId: 'letters' }
    ]
  },
  { 
    id: 'eosb', 
    label: 'EOSB Gratuity Engine', 
    category: 'Compliance & Legal', 
    description: 'End-of-service gratuity calculator', 
    isSalaryConfidential: true,
    subModules: [
      { id: 'eosb-calc', label: 'Gratuity Calculation Engine', description: 'Statutory Qatar Labour Law Article 54 gratuity computation', parentModuleId: 'eosb', isSalaryConfidential: true },
      { id: 'eosb-slips', label: 'Export Gratuity Settlement Slip', description: 'Print official EOSB settlement voucher with breakdown', parentModuleId: 'eosb', isSalaryConfidential: true }
    ]
  },
  
  // Reports & Admin
  { 
    id: 'reports', 
    label: 'Reports & MIS Analytics', 
    category: 'Reports & Admin', 
    description: 'Monthly MIS, custom HR/Accounting reports & all-module exports',
    subModules: [
      { id: 'rep-mis', label: 'Monthly MIS Report', description: 'Executive monthly Management Information System linking GL, HR, Payroll, EOSB, Projects & Procurement', parentModuleId: 'reports' },
      { id: 'rep-custom', label: 'Custom Report Builder (HR & Accounting)', description: 'Configurable column, filter, grouping and subtotal builder across HR, Payroll, Accounting and Operations', parentModuleId: 'reports' },
      { id: 'rep-modules', label: 'All-Module & IFRS Reports Hub', description: 'Real-time launcher for IFRS accounting statements and all operational module reports', parentModuleId: 'reports' },
      { id: 'rep-workforce', label: 'Workforce, Attendance & Attrition Summaries', description: 'Workforce turnover, project allocation and departmental summary', parentModuleId: 'reports' },
      { id: 'rep-export', label: 'Export Excel, CSV, PDF & Print', description: 'Download executive MIS packs, custom builder tables and audit summaries', parentModuleId: 'reports' }
    ]
  },
  { 
    id: 'ctc-report', 
    label: 'Cost To Company (CTC)', 
    category: 'Reports & Admin', 
    description: 'CTC matrix & staff cost breakdowns', 
    isSalaryConfidential: true,
    subModules: [
      { id: 'ctc-view', label: 'Headcount CTC Breakdown', description: 'View total workforce employer expenditure and allowances', parentModuleId: 'ctc-report', isSalaryConfidential: true }
    ]
  },
  { 
    id: 'settings', 
    label: 'Company Settings', 
    category: 'Reports & Admin', 
    description: 'CR, corporate profile & letterheads',
    subModules: [
      { id: 'set-profile', label: 'Commercial Registration (CR) & Crest', description: 'Company legal names, CR numbers and corporate logo', parentModuleId: 'settings' },
      { id: 'set-depts', label: 'Departments & Projects Registry', description: 'Manage departments, designations, branches and job sites', parentModuleId: 'settings' },
      { id: 'set-holidays', label: 'Qatar Public Holidays Calendar', description: 'Define official Qatar mandatory holidays', parentModuleId: 'settings' },
      { id: 'set-themes', label: 'Themes & Liquid Glass Styling', description: 'Configure application theme palette and visual appearance', parentModuleId: 'settings' }
    ]
  },
  { 
    id: 'smtp-settings', 
    label: 'Email / SMTP Settings', 
    category: 'Reports & Admin', 
    description: 'Corporate SMTP and payslip email delivery',
    subModules: [
      { id: 'smtp-config', label: 'Office 365 / SMTP Gateway', description: 'Configure mail server credentials and sender parameters', parentModuleId: 'smtp-settings' },
      { id: 'smtp-logs', label: 'Payslip Email Delivery Audit', description: 'View delivery timestamps and dispatch history', parentModuleId: 'smtp-settings' }
    ]
  },
  { 
    id: 'datacenter', 
    label: 'Data Studio & DB', 
    category: 'Reports & Admin', 
    description: 'Database backup & JSON restore',
    subModules: [
      { id: 'dc-backup', label: 'System Snapshots & Backups', description: 'Create and download full database JSON backups', parentModuleId: 'datacenter' },
      { id: 'dc-restore', label: 'Restore Database from File', description: 'Restore complete system records from verified backup file', parentModuleId: 'datacenter' },
      { id: 'dc-sync', label: 'Cloud Firestore Universal Sync', description: 'Manage real-time cloud database persistence and status', parentModuleId: 'datacenter' }
    ]
  },
  { 
    id: 'role-settings', 
    label: 'User Roles & Privileges', 
    category: 'Reports & Admin', 
    description: 'Backend role matrix and employee privilege overrides',
    subModules: [
      { id: 'rbac-roles', label: 'System Role Default Permissions', description: 'Configure baseline view, edit & modify rights by user role', parentModuleId: 'role-settings' },
      { id: 'rbac-overrides', label: 'Specified User & Employee Overrides', description: 'Grant custom additional view and edit privileges to individual staff', parentModuleId: 'role-settings' },
      { id: 'rbac-audit', label: 'RBAC Security Audit', description: 'Review active privilege exceptions and granted overrides', parentModuleId: 'role-settings' }
    ]
  }
];

export const DEFAULT_ROLE_MODULES: Record<UserRole, string[]> = {
  'Super Admin': SYSTEM_MODULES.map(m => m.id),
  'Admin': [
    'dashboard', 'employees', 'clients', 'monthly-invoices', 'project-costs', 'legal-recovery', 'separation', 'leaves', 'attendance', 'timesheets', 'kpi', 'appraisal-requests', 'recruitment', 'manpower-planning',
    'inventory', 'procurement', 'finance-petty-cash', 'finance-visa', 'accounting',
    'vehicles', 'assets', 'compliance', 'documents', 'letters', 'reports', 'settings'
  ],
  'General Manager': [
    'dashboard', 'management-dashboard', 'employees', 'clients', 'monthly-invoices', 'project-costs', 'project-pnl', 'project-reports', 'legal-recovery', 'separation', 'leaves', 'attendance', 'timesheets', 'kpi', 'appraisal-requests', 'recruitment', 'manpower-planning', 'payroll-dashboard', 'payroll', 'full-final-settlement',
    'inventory', 'procurement', 'finance-petty-cash', 'finance-visa', 'finance-closures', 'finance-analytics', 'accounting',
    'vehicles', 'assets', 'compliance', 'documents', 'letters', 'eosb', 'reports', 'ctc-report', 'settings',
  ],
  'HR Admin': [
    'dashboard', 'employees', 'clients', 'monthly-invoices', 'project-costs', 'legal-recovery', 'separation', 'leaves', 'attendance', 'timesheets', 'kpi', 'appraisal-requests', 'recruitment', 'manpower-planning', 'payroll-dashboard', 'payroll', 'full-final-settlement',
    'vehicles', 'assets', 'compliance', 'documents', 'letters', 'finance-petty-cash', 'eosb', 'reports', 'ctc-report', 'settings', 'role-settings'
  ],
  'Finance/Payroll Officer': [
    'dashboard', 'management-dashboard', 'employees', 'clients', 'monthly-invoices', 'project-costs', 'project-pnl', 'project-reports', 'legal-recovery', 'separation', 'recruitment', 'manpower-planning', 'timesheets', 'payroll-dashboard', 'payroll', 'full-final-settlement', 'finance-petty-cash', 'finance-visa',
    'finance-closures', 'finance-analytics', 'accounting', 'vehicles', 'assets', 'eosb', 'reports', 'ctc-report', 'procurement', 'kpi', 'appraisal-requests'
  ],
  'Accounts': [
    'dashboard', 'management-dashboard', 'employees', 'clients', 'monthly-invoices', 'project-costs', 'project-pnl', 'project-reports', 'legal-recovery', 'separation', 'recruitment', 'manpower-planning', 'timesheets', 'finance-petty-cash', 'finance-visa',
    'finance-closures', 'finance-analytics', 'accounting', 'reports', 'kpi', 'appraisal-requests'
  ],
  'Project Manager': [
    'dashboard', 'employees', 'clients', 'project-costs', 'legal-recovery', 'separation', 'leaves', 'attendance', 'timesheets', 'recruitment', 'manpower-planning', 'inventory', 'procurement', 'vehicles', 'assets', 'documents', 'kpi', 'appraisal-requests'
  ],
  'Project Engineer': [
    'dashboard', 'employees', 'separation', 'leaves', 'attendance', 'timesheets', 'recruitment', 'manpower-planning', 'inventory', 'vehicles', 'assets', 'kpi', 'appraisal-requests'
  ],
  'Site In-Charge': [
    'dashboard', 'employees', 'separation', 'leaves', 'attendance', 'timesheets', 'recruitment', 'manpower-planning', 'inventory', 'vehicles', 'assets', 'kpi', 'appraisal-requests'
  ],
  'Site Coordinator / Site Engineer': [
    'dashboard', 'separation', 'attendance', 'timesheets', 'vehicles', 'assets', 'kpi'
  ],
  'Department Manager': [
    'dashboard', 'employees', 'leaves', 'attendance', 'timesheets', 'recruitment', 'manpower-planning', 'kpi', 'appraisal-requests'
  ],
  'HOD': [
    'dashboard', 'employees', 'leaves', 'attendance', 'timesheets', 'recruitment', 'manpower-planning', 'kpi', 'appraisal-requests'
  ],
  'Department User': [
    'dashboard', 'leaves', 'attendance', 'recruitment', 'kpi'
  ],
  'Employee': [
    'dashboard', 'overview', 'leaves', 'attendance', 'calendar', 'advance', 'salary', 'disciplinary', 'documents', 'employee-portal-group'
  ]
};

// Default Baseline Access Levels (none | view | edit) by User Role
export const DEFAULT_ROLE_ACCESS_LEVELS: Record<UserRole, Record<string, ModuleAccessLevel>> = {
  'Super Admin': SYSTEM_MODULES.reduce((acc, m) => {
    acc[m.id] = 'edit';
    return acc;
  }, {} as Record<string, ModuleAccessLevel>),

  'Admin': {
    'dashboard': 'view',
    'employees': 'edit',
    'clients': 'view',
    'monthly-invoices': 'view',
    'project-costs': 'view',
    'project-pnl': 'none',
    'management-dashboard': 'none',
    'project-reports': 'none',
    'legal-recovery': 'view',
    'separation': 'edit',
    'leaves': 'edit',
    'attendance': 'edit',
    'timesheets': 'edit',
    'kpi': 'edit',
    'appraisal-requests': 'edit',
    'recruitment': 'edit',
    'manpower-planning': 'edit',
    'payroll-dashboard': 'none',
    'payroll': 'none',
    'full-final-settlement': 'none',
    'inventory': 'edit',
    'procurement': 'edit',
    'finance-petty-cash': 'view',
    'finance-visa': 'edit',
    'finance-closures': 'none',
    'finance-analytics': 'none',
    'accounting': 'view',
    'vehicles': 'edit',
    'assets': 'edit',
    'compliance': 'view',
    'documents': 'edit',
    'letters': 'edit',
    'eosb': 'none',
    'reports': 'view',
    'ctc-report': 'none',
    'settings': 'edit',
    'smtp-settings': 'none',
    'datacenter': 'none',
    'role-settings': 'none'
  },

  'General Manager': {
    'dashboard': 'view',
    'employees': 'view',
    'clients': 'edit',
    'monthly-invoices': 'edit',
    'project-costs': 'edit',
    'project-pnl': 'view',
    'management-dashboard': 'edit',
    'project-reports': 'view',
    'legal-recovery': 'edit',
    'separation': 'edit',
    'leaves': 'edit',
    'attendance': 'view',
    'timesheets': 'edit',
    'kpi': 'edit',
    'appraisal-requests': 'edit',
    'recruitment': 'edit',
    'manpower-planning': 'edit',
    'payroll-dashboard': 'view',
    'payroll': 'edit',
    'full-final-settlement': 'edit',
    'inventory': 'view',
    'procurement': 'edit',
    'finance-petty-cash': 'edit',
    'finance-visa': 'edit',
    'finance-closures': 'view',
    'finance-analytics': 'view',
    'accounting': 'edit',
    'vehicles': 'edit',
    'assets': 'view',
    'compliance': 'view',
    'documents': 'view',
    'letters': 'edit',
    'eosb': 'view',
    'reports': 'view',
    'ctc-report': 'view',
    'settings': 'view',
    'smtp-settings': 'none',
    'datacenter': 'view',
    'role-settings': 'view'
  },

  'HR Admin': {
    'dashboard': 'view',
    'employees': 'edit',
    'clients': 'edit',
    'monthly-invoices': 'view',
    'project-costs': 'view',
    'project-pnl': 'none',
    'management-dashboard': 'none',
    'project-reports': 'none',
    'legal-recovery': 'view',
    'separation': 'edit',
    'leaves': 'edit',
    'attendance': 'edit',
    'timesheets': 'edit',
    'kpi': 'edit',
    'appraisal-requests': 'edit',
    'recruitment': 'edit',
    'manpower-planning': 'edit',
    'payroll-dashboard': 'view',
    'payroll': 'edit',
    'full-final-settlement': 'edit',
    'inventory': 'none',
    'procurement': 'none',
    'finance-petty-cash': 'edit',
    'finance-visa': 'view',
    'finance-closures': 'none',
    'finance-analytics': 'none',
    'accounting': 'none',
    'vehicles': 'edit',
    'assets': 'view',
    'compliance': 'edit',
    'documents': 'edit',
    'letters': 'edit',
    'eosb': 'edit',
    'reports': 'view',
    'ctc-report': 'view',
    'settings': 'edit',
    'smtp-settings': 'edit',
    'datacenter': 'view',
    'role-settings': 'edit'
  },

  'Finance/Payroll Officer': {
    'dashboard': 'view',
    'employees': 'view',
    'clients': 'edit',
    'monthly-invoices': 'edit',
    'project-costs': 'edit',
    'project-pnl': 'view',
    'management-dashboard': 'edit',
    'project-reports': 'view',
    'legal-recovery': 'edit',
    'separation': 'edit',
    'leaves': 'view',
    'attendance': 'view',
    'timesheets': 'edit',
    'kpi': 'view',
    'appraisal-requests': 'edit',
    'recruitment': 'edit',
    'manpower-planning': 'view',
    'payroll-dashboard': 'view',
    'payroll': 'edit',
    'full-final-settlement': 'edit',
    'inventory': 'view',
    'procurement': 'view',
    'finance-petty-cash': 'edit',
    'finance-visa': 'edit',
    'finance-closures': 'edit',
    'finance-analytics': 'edit',
    'accounting': 'edit',
    'vehicles': 'view',
    'assets': 'view',
    'compliance': 'none',
    'documents': 'view',
    'letters': 'view',
    'eosb': 'edit',
    'reports': 'view',
    'ctc-report': 'edit',
    'settings': 'none',
    'smtp-settings': 'none',
    'datacenter': 'none',
    'role-settings': 'none'
  },

  'Accounts': {
    'dashboard': 'view',
    'employees': 'view',
    'clients': 'edit',
    'monthly-invoices': 'edit',
    'project-costs': 'edit',
    'project-pnl': 'view',
    'management-dashboard': 'edit',
    'project-reports': 'view',
    'legal-recovery': 'edit',
    'separation': 'edit',
    'leaves': 'none',
    'attendance': 'none',
    'timesheets': 'view',
    'kpi': 'none',
    'appraisal-requests': 'edit',
    'recruitment': 'edit',
    'manpower-planning': 'view',
    'payroll': 'view',
    'full-final-settlement': 'view',
    'inventory': 'none',
    'procurement': 'view',
    'finance-petty-cash': 'edit',
    'finance-visa': 'edit',
    'finance-closures': 'edit',
    'finance-analytics': 'view',
    'accounting': 'edit',
    'vehicles': 'none',
    'assets': 'none',
    'compliance': 'none',
    'documents': 'none',
    'letters': 'none',
    'eosb': 'view',
    'reports': 'view',
    'ctc-report': 'none',
    'settings': 'none',
    'smtp-settings': 'none',
    'datacenter': 'none',
    'role-settings': 'none'
  },

  'Project Manager': {
    'dashboard': 'view',
    'employees': 'view',
    'clients': 'view',
    'separation': 'edit',
    'leaves': 'edit',
    'attendance': 'edit',
    'timesheets': 'edit',
    'kpi': 'view',
    'appraisal-requests': 'edit',
    'recruitment': 'edit',
    'manpower-planning': 'edit',
    'payroll': 'none',
    'full-final-settlement': 'none',
    'inventory': 'edit',
    'procurement': 'edit',
    'finance-petty-cash': 'view',
    'finance-visa': 'none',
    'finance-closures': 'none',
    'finance-analytics': 'none',
    'accounting': 'none',
    'vehicles': 'edit',
    'assets': 'edit',
    'compliance': 'none',
    'documents': 'view',
    'letters': 'none',
    'eosb': 'none',
    'reports': 'none',
    'ctc-report': 'none',
    'settings': 'none',
    'smtp-settings': 'none',
    'datacenter': 'none',
    'role-settings': 'none'
  },

  'Project Engineer': {
    'dashboard': 'view',
    'employees': 'view',
    'clients': 'none',
    'separation': 'view',
    'leaves': 'edit',
    'attendance': 'edit',
    'timesheets': 'edit',
    'kpi': 'view',
    'appraisal-requests': 'view',
    'recruitment': 'edit',
    'manpower-planning': 'view',
    'payroll': 'none',
    'full-final-settlement': 'none',
    'inventory': 'edit',
    'procurement': 'view',
    'finance-petty-cash': 'none',
    'finance-visa': 'none',
    'finance-closures': 'none',
    'finance-analytics': 'none',
    'accounting': 'none',
    'vehicles': 'edit',
    'assets': 'edit',
    'compliance': 'none',
    'documents': 'none',
    'letters': 'none',
    'eosb': 'none',
    'reports': 'none',
    'ctc-report': 'none',
    'settings': 'none',
    'smtp-settings': 'none',
    'datacenter': 'none',
    'role-settings': 'none'
  },

  'Site In-Charge': {
    'dashboard': 'view',
    'employees': 'view',
    'clients': 'none',
    'separation': 'edit',
    'leaves': 'edit',
    'attendance': 'edit',
    'timesheets': 'edit',
    'kpi': 'view',
    'appraisal-requests': 'edit',
    'recruitment': 'edit',
    'manpower-planning': 'view',
    'payroll': 'none',
    'full-final-settlement': 'none',
    'inventory': 'edit',
    'procurement': 'none',
    'finance-petty-cash': 'view',
    'finance-visa': 'none',
    'finance-closures': 'none',
    'finance-analytics': 'none',
    'accounting': 'none',
    'vehicles': 'edit',
    'assets': 'edit',
    'compliance': 'none',
    'documents': 'none',
    'letters': 'none',
    'eosb': 'none',
    'reports': 'none',
    'ctc-report': 'none',
    'settings': 'none',
    'smtp-settings': 'none',
    'datacenter': 'none',
    'role-settings': 'none'
  },

  'Site Coordinator / Site Engineer': {
    'dashboard': 'view',
    'employees': 'none',
    'separation': 'view',
    'leaves': 'none',
    'attendance': 'edit',
    'timesheets': 'edit',
    'kpi': 'none',
    'appraisal-requests': 'none',
    'recruitment': 'none',
    'manpower-planning': 'none',
    'payroll': 'none',
    'full-final-settlement': 'none',
    'inventory': 'none',
    'procurement': 'none',
    'finance-petty-cash': 'none',
    'finance-visa': 'none',
    'finance-closures': 'none',
    'finance-analytics': 'none',
    'accounting': 'none',
    'vehicles': 'view',
    'assets': 'view',
    'compliance': 'none',
    'documents': 'none',
    'letters': 'none',
    'eosb': 'none',
    'reports': 'none',
    'ctc-report': 'none',
    'settings': 'none',
    'smtp-settings': 'none',
    'datacenter': 'none',
    'role-settings': 'none'
  },

  'Department Manager': {
    'dashboard': 'view',
    'employees': 'view',
    'separation': 'none',
    'leaves': 'edit',
    'attendance': 'edit',
    'timesheets': 'edit',
    'kpi': 'edit',
    'appraisal-requests': 'edit',
    'recruitment': 'edit',
    'manpower-planning': 'view',
    'payroll': 'none',
    'full-final-settlement': 'none',
    'inventory': 'none',
    'procurement': 'none',
    'finance-petty-cash': 'none',
    'finance-visa': 'none',
    'finance-closures': 'none',
    'finance-analytics': 'none',
    'accounting': 'none',
    'vehicles': 'none',
    'assets': 'none',
    'compliance': 'none',
    'documents': 'none',
    'letters': 'none',
    'eosb': 'none',
    'reports': 'none',
    'ctc-report': 'none',
    'settings': 'none',
    'smtp-settings': 'none',
    'datacenter': 'none',
    'role-settings': 'none'
  },

  'HOD': {
    'dashboard': 'view',
    'employees': 'view',
    'separation': 'none',
    'leaves': 'edit',
    'attendance': 'edit',
    'timesheets': 'edit',
    'kpi': 'edit',
    'appraisal-requests': 'edit',
    'recruitment': 'edit',
    'manpower-planning': 'view',
    'payroll': 'none',
    'full-final-settlement': 'none',
    'inventory': 'none',
    'procurement': 'none',
    'finance-petty-cash': 'none',
    'finance-visa': 'none',
    'finance-closures': 'none',
    'finance-analytics': 'none',
    'accounting': 'none',
    'vehicles': 'none',
    'assets': 'none',
    'compliance': 'none',
    'documents': 'none',
    'letters': 'none',
    'eosb': 'none',
    'reports': 'none',
    'ctc-report': 'none',
    'settings': 'none',
    'smtp-settings': 'none',
    'datacenter': 'none',
    'role-settings': 'none'
  },

  'Department User': {
    'dashboard': 'view',
    'employees': 'none',
    'separation': 'none',
    'leaves': 'edit',
    'attendance': 'view',
    'kpi': 'view',
    'appraisal-requests': 'none',
    'recruitment': 'edit',
    'manpower-planning': 'none',
    'payroll': 'none',
    'full-final-settlement': 'none',
    'inventory': 'none',
    'procurement': 'none',
    'finance-petty-cash': 'none',
    'finance-visa': 'none',
    'finance-closures': 'none',
    'finance-analytics': 'none',
    'accounting': 'none',
    'vehicles': 'none',
    'assets': 'none',
    'compliance': 'none',
    'documents': 'none',
    'letters': 'none',
    'eosb': 'none',
    'reports': 'none',
    'ctc-report': 'none',
    'settings': 'none',
    'smtp-settings': 'none',
    'datacenter': 'none',
    'role-settings': 'none'
  },

  'Employee': {
    'dashboard': 'view',
    'employees': 'none',
    'separation': 'none',
    'leaves': 'edit',
    'attendance': 'view',
    'kpi': 'view',
    'appraisal-requests': 'none',
    'recruitment': 'none',
    'manpower-planning': 'none',
    'payroll': 'view',
    'full-final-settlement': 'none',
    'inventory': 'none',
    'procurement': 'none',
    'finance-petty-cash': 'none',
    'finance-visa': 'none',
    'finance-closures': 'none',
    'finance-analytics': 'none',
    'accounting': 'none',
    'vehicles': 'none',
    'assets': 'none',
    'compliance': 'none',
    'documents': 'view',
    'letters': 'none',
    'eosb': 'none',
    'reports': 'none',
    'ctc-report': 'none',
    'settings': 'none',
    'smtp-settings': 'none',
    'datacenter': 'none',
    'role-settings': 'none'
  }
};

export const DEFAULT_ROLE_SUBMODULE_ACCESS_LEVELS: Partial<Record<UserRole, Record<string, ModuleAccessLevel>>> = {
  'Accounts': {
    'acc-dashboard': 'view',
    'acc-coa': 'view',
    'acc-journals': 'edit',
    'acc-ar': 'edit',
    'acc-ap': 'edit',
    'acc-bank': 'edit',
    'acc-assets': 'view',
    'acc-operations': 'edit',
    'acc-payroll-posting': 'none',
    'acc-tax': 'view',
    'acc-budget': 'view',
    'acc-reports': 'view',
    'acc-rules': 'view',
    'acc-settings': 'view'
  },
  'Admin': {
    'acc-dashboard': 'view',
    'acc-coa': 'view',
    'acc-journals': 'view',
    'acc-ar': 'view',
    'acc-ap': 'view',
    'acc-bank': 'view',
    'acc-assets': 'view',
    'acc-operations': 'view',
    'acc-payroll-posting': 'none',
    'acc-tax': 'view',
    'acc-budget': 'view',
    'acc-reports': 'view',
    'acc-rules': 'edit',
    'acc-settings': 'view'
  },
  'General Manager': {
    'acc-rules': 'view'
  },
  'Finance/Payroll Officer': {
    'acc-rules': 'edit'
  }
};

export type ThemePalette = 
  // Liquid Glass & Executive UI Themes
  | 'aurora-glass'     // Aurora Glass: Adaptive Light / Dark / Auto frosted aurora glass
  | 'ocean-breeze'     // Ocean Breeze: Deep cyan & marine frosted glass
  | 'sunset-glow'      // Sunset Glow: Dusk amber & rose frosted glass
  | 'midnight-glass'   // Midnight Glass: Obsidian & champagne gold smoke glass
  | 'forest-mist'      // Forest Mist: Deep emerald & jade frosted mist
  | 'aurora-light'     // Aurora Light: Arctic porcelain & sapphire crystal light
  | 'crystal-wave'     // Crystal Wave: Luminous pearl & aquamarine daylight glass
  | 'executive-light'  // Executive Light: Alabaster canvas with pure white cards & deep pine-teal sidebar
  // Legacy / Corporate Themes (backward compatibility)
  | 'obsidian-gold'    // Base Dark: Executive Obsidian & Warm Gold
  | 'sapphire-navy'    // Corporate Navy & Ice Sapphire
  | 'emerald-pine'     // Sovereign Emerald & Jade Green
  | 'qatar-maroon'     // Qatar National Maroon & Crimson (Anupom Identity)
  | 'amethyst-slate'   // Modern Tech Amethyst & Platinum
  | 'nordic-light'     // Crisp Executive Office Light
  | 'sand-gold-light'; // Warm Desert Cream & Amber Light

export interface ThemeOption {
  id: ThemePalette;
  name: string;
  nameArabic?: string;
  description: string;
  mode: 'dark' | 'light';
  colors: {
    bg: string;
    card: string;
    primary: string;
    accent: string;
    border: string;
  };
  isBase?: boolean;
}

export type ContractType = 'limited' | 'unlimited';

export type EmployeeCategory = string;

export type EmployeeStatus = 'Active' | 'On Leave' | 'Probation' | 'Terminated' | 'Resigned' | 'Inactive' | 'Separated';

export interface Employee {
  id: string;
  empNo: string;
  qid: string;
  name: string;
  doj: string; // YYYY-MM-DD or DD-MMM-YY
  designation: string;
  department: string; // Project / Dept (e.g., Operations, Engineering, Sales, Finance)
  departmentId?: string;
  project: string;
  category?: EmployeeCategory;
  basicSalary: number;
  foodAllowance: number;
  housingAllowance: number;
  transportAllowance: number;
  otAllowance: number;
  otherAllowance: number;
  grossSalary: number;
  
  // Additional Qatar Labour Law fields
  dob?: string; // Date of Birth (YYYY-MM-DD)
  nationality: string;
  passportNo: string;
  passportExpiry: string;
  qidExpiry: string;
  gatePassNo?: string;
  gatePassExpiry?: string;
  visaType: string;
  visaExpiry: string;
  workPermitExpiry: string;
  sponsor: string;
  maritalStatus: 'Single' | 'Married';
  dependents: number;
  contractType: ContractType;
  probationEndDate: string;
  reportingManagerId?: string;
  workLocation: string;
  bankName: string;
  iban: string;
  bankShortCode?: string;
  gender?: string;
  email: string;
  phone: string;
  status: EmployeeStatus;
  role: UserRole;
  username?: string; // Dedicated login username (e.g. 'nadia', 'imran.s', '1003')
  loginPassword?: string; // 12-character password starting with capital letter (e.g. 'Employee2026')
  loginEnabled?: boolean; // Whether employee is permitted to log in
  mustChangePassword?: boolean; // Whether employee should change their HR-issued temporary password on next login
  credentialIssuedAt?: string; // ISO timestamp of when login credentials were issued or reset
  credentialIssuedBy?: string; // Admin / HR user who issued the login credentials
  firebaseUid?: string; // Backing Firebase Auth UID when provisioned
  isSuperAdminClaim?: boolean; // Runtime Firebase custom claim (not persisted to Firestore)
  lastLoginAt?: string; // Timestamp of last successful login
  allowedModules?: string[]; // Specific ERP modules visible to this employee/role
  customPrivileges?: UserCustomPrivileges; // Granular view, edit & modify privileges overridden by Super Admin
  photoUrl?: string; // Base64 data URL or remote image URL for ID Card & Profile
  manualLeaveTaken?: number; // Manual / opening balance leave taken adjustment
  lastWorkingDay?: string; // YYYY-MM-DD for Terminated / Resigned / Leave last work day calculation
  autoOnLeaveLeaveId?: string; // Approved annual LeaveRequest ID that auto-set status to On Leave
  terminationReason?: string;
  eosbSettled?: boolean; // Whether EOSB Final Settlement has been raised
  finalSettlementId?: string; // ID of the issued EOSB final settlement record
  emergencyContact?: { name: string; relation: string; phone: string };
  leaveBalance?: { annual: number; casual: number; sick: number; used: number; total: number };

  // Family Information (Spouse, Children, Parents)
  familyDetails?: EmployeeFamilyDetails;

  // Home Country Residence & Contact Details
  homeCountryContact?: EmployeeHomeCountryContact;

  // Manpower Requisition linkage & replacement backfill tracking
  requisitionId?: string;
  requisitionNo?: string;
  replacesEmployeeId?: string;
  backfilledByEmployeeId?: string;
  backfilledAt?: string;
  backfilledRequisitionId?: string;
  gradeLevel?: string;

  // One-time Employee Self-Service Personal Details Submission & Admin Lock
  personalDetailsSubmitted?: boolean;
  personalDetailsLocked?: boolean;
  personalDetailsSubmittedAt?: string;
  personalDetailsSubmittedBy?: string;
  personalDetailsUnlockedAt?: string;
  personalDetailsUnlockedBy?: string;

  // Client / Contractor Assignment & Billing Profile (Manpower Supply)
  billingDesignation?: string;
  fatOption?: 'With FAT' | 'Without FAT';
  clientId?: string;
  clientName?: string;
  siteId?: string;
  siteName?: string;
  assignmentEffectiveDate?: string;
  salaryHourlyRate?: number;
  salaryHourlyRateEffectiveDate?: string;
  payType?: 'Hourly' | 'Monthly';
  isShiftWorker?: boolean;

  // External / Non-Employee Account indicator (when mapped into session context)
  isExternalUser?: boolean;

  // Real-time synchronization & Multi-tenant metadata
  tenantId?: string; // Tenant / Organization Identifier
  is_active?: boolean; // Direct status flag ('active' vs 'inactive')
  createdAt?: string;
  createdBy?: string;
  createdByRole?: string;
  updatedAt?: string;
  updatedBy?: string;
  _updatedAt?: number;
}

export interface PersonalDetailsLockRecord {
  employeeId: string;
  empNo: string;
  locked: boolean;
  submitted: boolean;
  submittedAt?: string;
  submittedBy?: string;
  unlockedAt?: string;
  unlockedBy?: string;
  updatedAt?: string;
  updatedBy?: string;
  personalData?: {
    email?: string;
    phone?: string;
    dob?: string;
    gender?: string;
    nationality?: string;
    maritalStatus?: 'Single' | 'Married';
    dependents?: number;
    passportNo?: string;
    passportExpiry?: string;
    emergencyContact?: { name: string; relation: string; phone: string };
    familyDetails?: EmployeeFamilyDetails;
    homeCountryContact?: EmployeeHomeCountryContact;
  };
}

export type EmployeeActivityCategory =
  | 'LOGIN'
  | 'LOGOUT'
  | 'PERSONAL_DETAILS'
  | 'ATTENDANCE'
  | 'LEAVE'
  | 'FINANCE'
  | 'SECURITY'
  | 'PORTAL'
  | 'ADMIN';

export interface EmployeeActivityRecord {
  id: string;
  employeeId?: string;
  empNo?: string;
  employeeName?: string;
  username?: string;
  department?: string;
  designation?: string;
  role?: string;
  category: EmployeeActivityCategory;
  action: string;
  summary: string;
  details?: string;
  timestamp: string;
  deviceLabel?: string;
  ipAddress?: string;
  status?: 'success' | 'warning' | 'error' | 'info';
  sessionId?: string;
  source?: string;
}

export interface OnlineSessionSummary {
  sessionId: string;
  employeeId: string;
  empNo: string;
  name: string;
  username?: string;
  department?: string;
  designation?: string;
  role?: string;
  deviceLabel?: string;
  loginAt: string;
  lastSeenAt: string;
}

/**
 * Non-Employee / External System User (not part of the Employee Directory).
 * Managed in Settings by Super Admin and Admin.
 */
export interface ExternalUser {
  id: string;
  userCode: string; // e.g., EXT-001
  name: string;
  username: string; // Login ID (username or email)
  authEmail: string; // Backing Firebase Auth email
  email?: string; // Optional contact email
  phone?: string;
  organization?: string; // External company / client / consultant / auditor
  designation?: string; // Role title (e.g., External Auditor, Client Representative)
  role: UserRole; // Admin cannot assign 'Super Admin'
  loginPassword?: string;
  loginEnabled: boolean;
  allowedModules?: string[];
  customPrivileges?: UserCustomPrivileges;
  notes?: string;
  firebaseUid?: string;
  isExternalUser: true;
  createdAt: string;
  createdBy?: string;
  createdByRole?: string;
  updatedAt?: string;
  updatedBy?: string;
  lastLoginAt?: string;
}

export interface Pass123ResetRecord {
  id: string;
  empNo: string;
  name: string;
  username: string;
  newPassword: string;
  previousPassword?: string;
  role: string;
  department: string;
  designation: string;
  accountType: 'Employee' | 'External User';
  resetAt: string;
}

export interface EmployeeFamilyDetails {
  spouseName?: string;
  spousePhone?: string;
  childrenCount?: number;
  childrenDetails?: string; // Names, ages, notes
  fatherName?: string;
  motherName?: string;
  emergencyContactName?: string;
  emergencyContactRelation?: string;
  emergencyContactPhone?: string;
  familyNotes?: string;
}

export interface EmployeeHomeCountryContact {
  country?: string;
  stateProvince?: string;
  cityVillage?: string;
  postalCode?: string;
  permanentAddress?: string;
  homePhone?: string; // Landline or family phone
  homeMobileWhatsApp?: string; // WhatsApp enabled number
  primaryContactPerson?: string; // Relative or guardian
  relationToEmployee?: string; // e.g. Father, Brother, Spouse
  nearestAirportOrStation?: string; // For repatriation / leave travel planning
  homeCountryIdOrAadhaar?: string; // National ID in home country
  contactNotes?: string;
}

// -------------------------------------------------------------
// EMPLOYEE CAREER HISTORY (POSITION, SALARY, DEPARTMENT)
// -------------------------------------------------------------
export type EmployeeHistoryChangeType = 'Position' | 'Salary' | 'Department' | 'Project' | 'Combined';

export type EmployeeHistoryReason = 
  | 'Promotion' 
  | 'Annual Increment' 
  | 'Transfer' 
  | 'Demotion' 
  | 'Correction' 
  | 'Contract Renewal' 
  | 'Initial Joining'
  | 'Other';

export type EmployeeHistoryApprovalStatus = 'Pending' | 'Approved' | 'Rejected';

export interface EmployeeAllowancesBreakdown {
  housing?: number;
  transport?: number;
  food?: number;
  other?: number;
  ot?: number;
}

export interface EmployeeHistoryAttachment {
  name: string;
  url?: string;
  type?: string;
  fileSize?: string;
}

export interface EmployeeCareerHistoryRecord {
  id: string;
  employeeId: string;
  employeeNumber: string;
  employeeName: string;
  changeType: EmployeeHistoryChangeType;
  effectiveDate: string; // YYYY-MM-DD
  recordedDate: string;  // ISO timestamp or YYYY-MM-DD
  recordedBy: string;    // Name / role of user who created
  
  // Old values
  oldPosition?: string;
  oldDepartment?: string;
  oldProject?: string;
  oldBasicSalary?: number;
  oldAllowances?: EmployeeAllowancesBreakdown;
  oldTotalSalary?: number; // Gross salary

  // New values
  newPosition?: string;
  newDepartment?: string;
  newProject?: string;
  newBasicSalary?: number;
  newAllowances?: EmployeeAllowancesBreakdown;
  newTotalSalary?: number; // Gross salary

  reason: EmployeeHistoryReason;
  remarks?: string;
  attachment?: EmployeeHistoryAttachment;
  
  approvalStatus: EmployeeHistoryApprovalStatus;
  approvedBy?: string;
  approvalDate?: string;
  appliedToProfile?: boolean; // Whether changes have been applied to employee current record
  prorateMidMonth?: boolean; // Opt-in mid-month day-split proration; defaults to full-month application
}

export interface CompanyProject {
  id: string;
  name: string;
  code: string;
  division?: string;
  client?: string;
  location?: string;
  status: 'Active' | 'Completed' | 'Upcoming';
  startDate?: string; // YYYY-MM-DD — effective/creation date from which project expenses are attributed
  endDate?: string; // YYYY-MM-DD — target contract completion date
  createdAt?: string; // YYYY-MM-DD — creation date stamp
  updatedAt?: string;
  budgetQAR?: number;
  contractValueQAR?: number;
}

export type ManpowerPlanStatus = 'Draft' | 'Submitted' | 'Approved';

export interface ManpowerRequirementRecord {
  id: string;
  projectId: string;
  projectCode: string;
  projectName: string;
  division?: string;
  monthKey: string; // YYYY-MM
  roleOrDesignation: string;
  category?: string;
  requiredHeadcount: number;
  monthlyCostPerHeadQAR: number;
  totalBudgetedCostQAR: number;
  notes?: string;
  status: ManpowerPlanStatus;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  submittedBy?: string;
  submittedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
}

export interface ManpowerPeriodLock {
  id: string; // `${projectId}__${monthKey}`
  projectId: string;
  projectCode: string;
  projectName: string;
  monthKey: string; // YYYY-MM
  locked: boolean;
  lockedBy: string;
  lockedByRole?: string;
  lockedAt: string;
  unlockedBy?: string;
  unlockedAt?: string;
  notes?: string;
}

export interface ProjectRevenueRecord {
  id: string;
  invoiceNo: string; // e.g., LUS01-1001, TC/LUS-M2-1001
  invoiceDate: string; // YYYY-MM-DD or DD/MM/YYYY
  company: string; // e.g., LUSAIL INFRA, WEST BAY HOLDINGS
  projectId: string; // e.g., proj-lct-01, proj-rls-02, proj-dmf-03
  projectName: string; // e.g., Lusail Marina Infrastructure Phase 2
  month?: string; // e.g., August 2026, 2026-08
  invoiceValue: number; // Invoice Amount / Amnt - QAR
  advance: number; // (-) Advance - QAR
  retention: number; // (-) Retention - QAR
  gpMedicalExp: number; // (-) GP/Medical Exp - QAR
  receivable: number; // Calculated: invoiceValue - advance - retention - gpMedicalExp
  dueDate: string; // YYYY-MM-DD or DD/MM/YYYY
  status: 'Unpaid' | 'Partially Paid' | 'Paid' | 'Overdue';
  amountReceived?: number; // Total amount received / collected so far
  balanceReceivable?: number; // Outstanding receivable: receivable - (amountReceived || 0)
  advanceReceived?: number; // Project-level advance payment tracking (e.g. QAR 100,000)
  notes?: string;
  createdDate?: string;
}

export interface CompanyWorkLocation {
  id: string;
  name: string;
  address?: string;
  type: 'Head Office' | 'Site' | 'Workshop / Yard' | 'Camp';
}

export interface VendorDocument {
  id: string;
  name: string;
  type: 'CR Copy' | 'Tax Card' | 'Bank Letter' | 'Trade License' | 'Contract' | 'ISO / HSE' | 'Other';
  number?: string;
  expiryDate?: string;
  fileUrl?: string;
  uploadedAt?: string;
  uploadedBy?: string;
}

export type VendorStatus = 'Active' | 'Inactive' | 'On Hold' | 'Blacklisted';

export interface Vendor {
  id: string;
  name: string;
  code: string; // e.g., VEN-001
  category: 'Building Materials' | 'IT & Telecom' | 'Safety & PPE' | 'Equipment & Vehicles' | 'Manpower & Services' | 'General Trading' | (string & {});
  contactPerson?: string;
  email?: string;
  phone?: string;
  crNumber?: string;
  taxId?: string;
  address?: string;
  paymentTerms?: string;
  paymentTermsDays?: number;
  bankName?: string;
  bankBranch?: string;
  accountTitle?: string;
  accountNumber?: string;
  iban?: string;
  swiftCode?: string;
  status?: VendorStatus;
  openingBalanceQAR?: number;
  openingBalanceDate?: string; // YYYY-MM-DD
  documents?: VendorDocument[];
  rating?: number;
  notes?: string;
}

export interface PurchaseRequestItem {
  id: string;
  slno: number;
  itemCode: string; // e.g., ITEM-001
  description: string;
  unit: string; // e.g., Pcs, Set, Box, Nos
  quantity: number;
  estRate: number;
  estTotal: number;
}

export type PurchaseRequestStatus =
  | 'Draft'
  | 'Pending Review'
  | 'Pending Approval'
  | 'Approved for PO Issuance'
  | 'PO Issued'
  | 'Rejected'
  | 'Cancelled';

export interface PurchaseRequest {
  id: string;
  prNumber: string; // e.g., PR-QA-2026-103
  prSeq: number; // e.g., 103
  requestDate: string; // YYYY-MM-DD
  department: string; // e.g., Civil Projects Contracting Division
  requesterName: string; // e.g., Arjun Menon
  requesterDesignation: string; // e.g., Site Engineer
  requesterEmployeeId?: string;
  flowCategory: string; // e.g., Materials & Consumables Purchases
  subCategory: string; // e.g., Safety PPE & Site Consumables
  priorityStatus: 'Standard Routine' | 'Urgent' | 'Critical / Emergency' | string;
  approvalStatusLabel?: string; // Display label e.g. Approved for PO Issuance
  projectName: string; // e.g., Lusail Marina Infrastructure Phase 2
  projectCode: string; // e.g., PRJ-QA-2026-01
  costCenter?: string; // e.g., CC-QA-2026-01
  targetDate: string; // YYYY-MM-DD
  siteWarehouse: string; // e.g., Lusail Marina
  titleSubject: string; // e.g., Material Requisition for Lusail Site Operations
  items: PurchaseRequestItem[];
  totalEstimatedAmount: number;
  justificationScope: string;
  preparedByName?: string;
  preparedByRole?: string;
  preparedByDate?: string;
  preparedBySignatureUrl?: string;
  reviewedByName?: string;
  reviewedByRole?: string;
  reviewedByDate?: string;
  reviewedBySignatureUrl?: string;
  approvedByName?: string;
  approvedByRole?: string;
  approvedByDate?: string;
  approvedBySignatureUrl?: string;
  showSignatures?: boolean;
  showSeal?: boolean;
  sealUrl?: string;
  prepSigX?: number;
  prepSigY?: number;
  prepSigW?: number;
  prepSigH?: number;
  apprSigX?: number;
  apprSigY?: number;
  apprSigW?: number;
  apprSigH?: number;
  sealX?: number;
  sealY?: number;
  sealW?: number;
  sealH?: number;
  status: PurchaseRequestStatus;
  linkedPoId?: string;
  linkedPoNumber?: string;
  rejectionReason?: string;
  notes?: string;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface PurchaseOrderItem {
  id: string;
  slno?: number;
  itemCode?: string; // e.g., ITEM-001
  costCode?: string; // e.g., QAR or ITEM-001
  description: string;
  unit: string; // e.g., PCS, NOS, Meter, Ton, Box, Set
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string; // e.g., ATC-QR-1126-1186 (editable)
  poSeq: number; // e.g., 1186 (auto-incrementing / tracking)
  date: string; // YYYY-MM-DD or DD/MM/YYYY
  vendorId?: string;
  vendorName: string;
  vendorCR?: string;
  vendorTaxCard?: string;
  vendorContactPerson?: string;
  vendorAddress?: string;
  vendorPhone?: string;
  contractorName?: string;
  contractorArabicName?: string;
  contractorAddress?: string;
  contractorTaxCard?: string;
  contractorWeb?: string;
  issuingContact?: string; // e.g., General Manager
  issuingPhone?: string; // e.g., 
  issuingEmail?: string; // e.g., 
  department: string;
  project: string;
  deliveryLocation: string;
  deliverySite?: string; // e.g., Doha Central Store
  deliveryDate?: string; // e.g., 2026-11-23
  siteContact?: string; // e.g., Arjun-55102345
  dispatchDepot?: string; // e.g., Raslaffan
  paymentTerms: string;
  creditPeriodText?: string; // e.g., Credit Period: 90 Days Credit
  quotationRef?: string; // e.g., QT26/010277
  prReferenceId?: string; // Linked PurchaseRequest.id
  prReferenceNumber?: string; // e.g., PR-QA-2026-103
  costCenter?: string; // e.g., CC-QA-2026-01
  categoryScope?: string; // e.g., Site Consumables & Materials
  mobilizationDate?: string;
  scopeOfWork?: string;
  terminationClause?: string;
  termsClause1?: string;
  termsClause2?: string;
  termsClause3?: string;
  termsClause4?: string;
  remarks?: string;
  preparedByName?: string;
  preparedByTitle?: string;
  preparedByDate?: string;
  preparedBySignatureUrl?: string;
  verifiedByName?: string;
  verifiedByTitle?: string;
  verifiedByDate?: string;
  authorizedSignatoryName?: string; // Default: 'Authorized Management' / 'General Manager'
  authorizedSignatoryRole?: string; // Default: 'General Manager'
  authorizedSignatoryDate?: string;
  vendorAcceptanceName?: string;
  showSeal?: boolean;
  showPreparedSignature?: boolean;
  showApprovedSignature?: boolean;
  sealUrl?: string; // Default: '/anupom-seal.png'
  signatureUrl?: string; // Default on approval: OFFICIAL_GM_SIGNATURE_URL
  sealSize?: number;
  signatureSize?: number;
  sealText?: string;
  prepSigX?: number;
  prepSigY?: number;
  prepSigW?: number;
  prepSigH?: number;
  apprSigX?: number;
  apprSigY?: number;
  apprSigW?: number;
  apprSigH?: number;
  sealX?: number;
  sealY?: number;
  sealW?: number;
  sealH?: number;
  items: PurchaseOrderItem[];
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  status: 'Draft' | 'Pending GM Approval' | 'Approved' | 'Issued' | 'Delivered' | 'Cancelled' | 'Rejected';
  requestedBy: string;
  submittedToGMDate?: string;
  approvedBy?: string;
  approvedDate?: string;
  approvalNotes?: string;
  notes?: string;
  assignedApprovers?: Record<string, ApproverRef>;
}

export interface AssetDocumentRenewalEntry {
  id: string;
  renewedOn: string;
  previousExpiryDate?: string;
  newExpiryDate: string;
  provider?: string;
  policyNumber?: string;
  premiumQAR?: number;
  coverageType?: string;
  excessQAR?: number;
  renewedBy?: string;
  notes?: string;
}

export interface AssetDocumentReminder {
  id: string;
  docType: 'Istimara (Registration)' | 'Comprehensive Insurance' | 'Fahes Technical Inspection' | 'Site / Industrial Gate Pass' | 'Road Permit' | 'Other';
  docNumber?: string;
  issueDate?: string;
  expiryDate: string;
  reminderDaysBefore: number;
  lastRenewedDate?: string;
  notes?: string;
  // Enhanced Insurance & Renewal History fields
  provider?: string;
  policyNumber?: string;
  premiumQAR?: number;
  coverageType?: 'Comprehensive' | 'Third Party' | 'Fleet Policy' | 'Other' | string;
  excessQAR?: number;
  renewalHistory?: AssetDocumentRenewalEntry[];
}

export interface AssetCustodyHistoryEntry {
  id: string;
  assetId: string;
  assetCode: string;
  assetName: string;
  plateNumber?: string;
  issuanceId?: string;
  voucherNumber?: string;
  recipientType: 'Employee' | 'User';
  recipientId: string;
  recipientEmpNo: string;
  recipientName: string;
  recipientRoleOrDesignation?: string;
  project?: string;
  workLocation?: string;
  issueDate: string;
  expectedReturnDate?: string;
  returnDate?: string;
  issuedBy: string;
  returnedBy?: string;
  conditionOnIssue?: CompanyAsset['condition'] | string;
  conditionOnReturn?: CompanyAsset['condition'] | string;
  odometerOnIssue?: number;
  odometerOnReturn?: number;
  accessoriesIncluded?: string;
  issueNotes?: string;
  returnNotes?: string;
  status: 'Issued' | 'Returned';
}

export interface AssetAttachmentItem {
  id: string;
  name: string;
  dataUrl?: string;
  url?: string;
  type: string;
  sizeBytes?: number;
  uploadedAt: string;
  uploadedBy?: string;
}

export interface AssetAuditTrailEntry {
  id: string;
  timestamp: string;
  actor: string;
  actorRole?: string;
  action: 'Created' | 'Updated' | 'Issued' | 'Transferred' | 'Returned' | 'Verified' | 'Maintenance' | 'Disposed' | 'Status Changed' | string;
  field?: string;
  oldValue?: string;
  newValue?: string;
  notes?: string;
}

export interface AssetDisposalInfo {
  disposalId?: string;
  disposalNumber?: string;
  reason: AssetDisposalReason;
  approvedBy?: string;
  approvedDate?: string;
  disposalDate: string;
  saleValueQAR?: number;
  buyerOrRecipient?: string;
  notes?: string;
}

export interface CompanyAsset {
  id: string;
  assetCode: string; // e.g., ATC-IT-2026-0001, ATC-VEH-2026-0001, AST-1001
  name: string;
  category:
    | 'IT Equipment'
    | 'Vehicles'
    | 'Tools & Machinery'
    | 'Safety & PPE'
    | 'Mobile & Connectivity'
    | 'Office Furniture'
    | 'Office Equipment'
    | 'Office Assets'
    | 'Appliances'
    | 'Fixtures'
    | 'Equipment & Vehicles'
    | 'Tools & Other Equipment'
    | 'Other';
  subCategory?: string; // e.g. Laptop, Desktop, Printer, Desk, Chair, A/C, Pickup, Bus
  serialNumber: string;
  make?: string;
  model?: string;
  plateNumber?: string;
  makeModel?: string;
  modelYear?: number;
  chassisNumber?: string;
  fuelType?: 'Petrol' | 'Diesel' | 'Electric' | 'Hybrid';
  purchaseDate?: string;
  supplier?: string;
  invoiceNo?: string;
  poNumber?: string;
  valueQAR?: number;
  value?: number;
  annualDepreciationPct?: number; // Yearly depreciation percentage (reduces book value day by day)
  salvageValueQAR?: number;
  warrantyStartDate?: string;
  warrantyEndDate?: string;
  documentReminders?: AssetDocumentReminder[];
  status: 'Available' | 'Issued' | 'Under Maintenance' | 'Retired' | 'Disposed';
  // Accountable Custodian (mapped synchronously with assignedEmployee* for DCF separation compatibility)
  assignedEmployeeId?: string;
  assignedEmployeeName?: string;
  assignedEmpNo?: string;
  assignedUserRole?: string;
  assignedRecipientType?: 'Employee' | 'User';
  custodianId?: string;
  custodianName?: string;
  custodianEmpNo?: string;
  // Day-to-day Current User (can differ from Custodian, e.g. shared site tool or driver)
  currentUserId?: string;
  currentUserName?: string;
  currentUserEmpNo?: string;
  ownershipSince?: string;
  issueDate?: string;
  expectedReturnDate?: string;
  currentOdometerKm?: number;
  lastIssuanceId?: string;
  custodyHistory?: AssetCustodyHistoryEntry[];
  condition: 'New' | 'Good' | 'Fair' | 'Damaged';
  storageLocation?: string; // Site / Building / Floor / Room / Yard
  department?: string;
  project?: string;
  costCenter?: string;
  photos?: AssetAttachmentItem[];
  attachments?: AssetAttachmentItem[];
  lastVerifiedDate?: string;
  lastVerifiedBy?: string;
  lastAuditId?: string;
  lastVerificationResult?: 'Found' | 'Missing' | 'Damaged' | 'Wrong Location';
  disposalInfo?: AssetDisposalInfo;
  auditTrail?: AssetAuditTrailEntry[];
  notes?: string;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface InventoryItem {
  id: string;
  itemCode: string; // e.g. PPE-001, CON-201, TLS-104
  name: string;
  category: 'PPE & Safety Gear' | 'Consumables & Materials' | 'Site Tools & Equipment' | 'Stationery & Office' | 'Fleet & Vehicle Supplies' | 'General Spares';
  unit: string; // 'Pairs', 'Pcs', 'Sets', 'Boxes', 'Rolls', 'Liters', 'Nos', 'Pack'
  totalPurchased: number;
  issuedQuantity: number;
  balanceStock: number; // totalPurchased - issuedQuantity
  minReorderLevel: number;
  unitPriceQAR: number;
  totalStockValueQAR: number; // balanceStock * unitPriceQAR
  storageLocation: string; // Central Warehouse - Industrial Area St 38, Lusail Site Store, Mesaieed Yard Depot, West Bay HQ Store, Al Khor Camp Store
  specification?: string;
  brandOrSupplier?: string;
  supplier?: string;
  lastPurchaseDate?: string;
  status: 'In Stock' | 'Low Stock' | 'Out of Stock';
  notes?: string;
}

export interface ItemIssuanceRecord {
  id: string;
  voucherNumber: string; // e.g. ISS-2026-0042
  voucherNo?: string; // alias
  itemId?: string; // If inventory consumable/PPE
  assetId?: string; // If fixed asset
  itemCode: string;
  itemName: string;
  itemCategory: string;
  category?: string; // alias
  itemType: 'Consumable/PPE' | 'Fixed Asset / Tool';
  plateNumber?: string;
  employeeId: string;
  employeeName: string;
  empNo: string;
  recipientType?: 'Employee' | 'User';
  recipientRoleOrDesignation?: string;
  qid?: string;
  department: string;
  project?: string;
  workLocation?: string;
  quantity: number;
  unit: string;
  issueDate: string; // YYYY-MM-DD
  issueType: 'Non-Returnable (PPE/Consumable)' | 'Custody (Returnable Equipment)' | 'Non-Returnable PPE' | 'Returnable Custody' | 'Consumable Issued' | string;
  expectedReturnDate?: string;
  actualReturnDate?: string;
  status: 'Issued / In Use' | 'Consumed' | 'Returned' | 'Lost / Damaged';
  conditionOnIssue?: string;
  conditionOnReturn?: string;
  odometerOnIssue?: number;
  odometerOnReturn?: number;
  accessoriesIncluded?: string;
  storageLocation?: string;
  issuedBy: string;
  returnedBy?: string;
  returnInspectionNotes?: string;
  receivedAcknowledgeSignature?: string; // Digital sign / acknowledgment text
  acknowledgmentNotes?: string;
  notes?: string;
}

export interface CompanyDepartment {
  id: string;
  name: string;
  code: string;
  headOfDepartment?: string;
  employeeCount: number;
}

export interface CompanyDesignation {
  id: string;
  title: string;
  department: string;
  grade?: string;
}

export interface CompanyBranch {
  id: string;
  name: string;
  location: string;
  isMain: boolean;
  phone: string;
}

export interface TenantLicenseConfig {
  tenantId: string;
  tenantName?: string;
  tierName?: string; // e.g. 'Unlimited Enterprise Tier', 'Growth Tier', 'Starter Tier'
  max_employee_limit: number | null; // e.g. 50, 100, or null / -1 for unlimited
  is_unlimited: boolean; // boolean flag for unlimited tier
  active_employee_count?: number;
  available_slots?: number | null;
  updatedAt?: string;
  updatedBy?: string;
}

export interface CompanyProfile {
  name: string;
  nameArabic: string;
  crNumber: string;
  taxNumber: string;
  address: string;
  city: string;
  country: string;
  phone: string;
  email: string;
  website: string;
  pobox: string;
  iban?: string;
  bankName?: string;
  bankAccountName?: string;
  bankAccountNumber?: string;
  swiftCode?: string;
  authorizedSignatoryName?: string;
  authorizedSignatoryTitle?: string;
  companySignatureDataUrl?: string;
  companyStampDataUrl?: string;
  printSignatureOnApprovedInvoices?: boolean;
  printStampOnApprovedInvoices?: boolean;
  costCenters: string[];
  logo?: string;
  logoUrl?: string;

  // Super Admin Licensing / Tier Control (Enforcing dynamic limit on Active employees)
  tenantId?: string;
  tierName?: string;
  max_employee_limit?: number | null; // e.g. 50, null or -1 for unlimited
  is_unlimited?: boolean; // Boolean flag for unlimited tier
  savedAssetLocations?: string[]; // Saved Fleet Yards / Asset Locations (user editable & persistent)
  fiscalYearStartMonth?: number; // 1 = January (Jan 1 - Dec 31 default), 1..12
  _updatedAt?: number;
  updatedAt?: string;
  updatedBy?: string;
}

export interface PublicHoliday {
  id: string;
  title: string;
  titleArabic: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  isMandatory: boolean;
  notes?: string;
}

export interface EmployeeDocument {
  id: string;
  employeeId: string;
  employeeName?: string;
  empNo?: string;
  department?: string;
  daysRemaining?: number;
  docType?: 'QID' | 'Passport' | 'Gate Pass' | 'Visa' | 'Work Permit' | 'Employment Contract' | 'Medical Certificate' | 'Driving License' | 'Other' | string;
  docNumber?: string;
  issueDate: string;
  expiryDate: string;
  fileName?: string;
  fileUrl?: string;
  fileDataUrl?: string; // base64 or image/pdf data URL for scanned document preview
  fileType?: 'PDF' | 'PNG' | 'JPEG' | 'Image' | 'application/pdf' | string;
  verificationStatus?: 'Verified' | 'Pending Verification' | 'Expired' | 'Rejected';
  verifiedBy?: string;
  verifiedDate?: string;
  notes?: string;

  // Compatibility aliases
  type?: string;
  documentNumber?: string;
  docName?: string;
  title?: string;
  status?: string;
  category?: string;
  verified?: boolean;
  issuingAuthority?: string;
  fileSize?: string | number;
  storagePath?: string;
  uploadedAt?: string;
  uploadedBy?: string;
  syncToProfile?: boolean;
}

export type EmployeeFileChangeAction =
  | 'Created'
  | 'Updated'
  | 'Org Chart Updated'
  | 'Document Uploaded'
  | 'Document Updated'
  | 'Document Deleted'
  | 'Role / Access Updated'
  | 'Career Change'
  | 'Status Changed';

export interface EmployeeFileChangeDiff {
  field: string;
  label: string;
  category?: string;
  oldValue: string;
  newValue: string;
  isSensitive?: boolean;
}

export interface EmployeeFileChangeLog {
  id: string;
  employeeId: string;
  empNo: string;
  employeeName: string;
  action: EmployeeFileChangeAction;
  summary: string;
  timestamp: string;
  recordedDate: string;
  recordedTime: string;
  changedBy: string;
  changedById?: string;
  changedByRole?: string;
  changes: EmployeeFileChangeDiff[];
}

export type LeaveRequestStatus = 
  | 'Pending'
  | 'Pending Project Engineer'
  | 'Pending Project Manager'
  | 'Pending HR'
  | 'Pending GM'
  | 'Approved'
  | 'Rejected'
  | 'Cancelled'
  | 'Pending Manager'; // legacy alias for Pending Project Manager

export interface LeaveApprovalStep {
  stage: string;
  action: 'Submitted' | 'Forwarded' | 'Approved' | 'Rejected' | 'Modified' | 'Cancelled' | 'Resumed Duty';
  role: string;
  approverName: string;
  date: string;
  comments?: string;
}

export interface LeaveStageApprovalInfo {
  status: 'Pending' | 'Approved' | 'Rejected' | 'Skipped';
  approverName: string;
  actionDate: string;
  comments?: string;
  balanceVerified?: boolean;
  availableBalance?: number;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  employeeName: string;
  empNo?: string;
  applicantCategory?: 'Worker' | 'Staff';
  designation?: string;
  department: string;
  project?: string;
  leaveType: 'Annual' | 'Sick' | 'Hajj' | 'Maternity' | 'Bereavement' | 'Unpaid' | 'Emergency' | 'Paternity' | 'Compassionate' | string;
  startDate: string;
  endDate: string;
  days: number;
  status: LeaveRequestStatus;
  currentApproverRole?: 'Project Engineer' | 'Project Manager' | 'HR Manager' | 'General Manager' | 'Completed';
  reason: string;
  appliedOn: string;
  submittedAt?: string;
  createdAt?: string;
  resumptionDate?: string;
  actualResumptionDate?: string;
  rejoinedDuty?: boolean;
  dutyResumedAt?: string;
  dutyResumedBy?: string;
  handoverTo?: string;
  contactNumberWhileOnLeave?: string;
  travelDate?: string;
  ticketRequired?: boolean;
  
  // Payment & Accrual Deduction Mode
  payType?: 'Paid Leave' | 'Loss of Pay' | 'Partial';
  paidDays?: number;
  unpaidDays?: number;
  deductionAmount?: number;
  autoLinkedToPayroll?: boolean;
  splitFromAnnualExcess?: boolean;
  
  // Specific Stage Approvals
  projectEngineerApproval?: LeaveStageApprovalInfo;
  projectManagerApproval?: LeaveStageApprovalInfo;
  hrManagerApproval?: LeaveStageApprovalInfo;
  generalManagerApproval?: LeaveStageApprovalInfo;

  // Chronological Audit Trail
  approvalHistory?: LeaveApprovalStep[];

  // Configured & Snapshot Approvers per stage
  assignedApprovers?: Record<string, ApproverRef>;
}

export interface LoanRepaymentSchedule {
  installmentNumber: number;
  month: string; // e.g. '2026-08'
  dueDate: string;
  amount: number;
  installmentAmount?: number;
  status: 'Pending' | 'Deducted in Payroll' | 'Paid Directly' | 'Manual Cash Repayment' | 'Waived';
  payrollMonth?: string;
  deductedDate?: string;
  notes?: string;
}

export interface LoanRepaymentEntry {
  id: string;
  date: string;
  amount: number;
  paymentType: 'Payroll Deduction' | 'Direct Cash / Bank Transfer' | 'EOSB Final Settlement Recovery';
  payrollMonth?: string;
  recordedBy?: string;
  notes?: string;
  method?: string;
  reference?: string;
  repaymentDate?: string;
}

export interface LoanRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  empNo: string;
  qid?: string;
  department?: string;
  designation?: string;
  type: 'Salary Advance' | 'Personal Loan' | 'Emergency Advance' | 'Housing Loan' | 'Vehicle Loan';
  principalAmount: number;
  tenureMonths: number; // Total number of months/tenure for deduction (e.g. 1 to 24)
  remainingTenureMonths: number; // Remaining installment count
  monthlyInstallment: number; // Amount to deduct per payroll cycle
  deductionStartMonth?: string; // YYYY-MM e.g. '2026-08'
  startDeductionMonth?: string; // alias
  totalRepaid: number;
  remainingBalance: number;
  disbursementDate: string;
  disbursementMode?: 'Bank Transfer' | 'Cash Voucher' | 'Cheque';
  reason: string;
  purpose?: string;
  date?: string;
  status: 'Active' | 'Paid Off' | 'Paused';
  approvedBy?: string;
  schedule?: LoanRepaymentSchedule[];
  repaymentHistory?: LoanRepaymentEntry[];
  notes?: string;
}

export interface DisciplinaryRecord {
  id: string;
  employeeId: string;
  empNo: string;
  employeeName: string;
  type: '1st Written Warning' | '2nd Written Warning' | 'Final Warning' | 'Show Cause Notice' | 'Safety Violation Notice';
  severity: 'Low' | 'Medium' | 'High' | 'Critical';
  subject: string;
  incidentDate: string;
  issueDate: string;
  incidentLocation?: string;
  details: string;
  qatarLabourLawArticle: string;
  issuedBy: string;
  status: 'Active' | 'Acknowledged' | 'Under Review' | 'Resolved';
  actionTaken?: string;
}

export interface PayrollAdjustmentRecord {
  id?: string;
  employeeId: string;
  month: string;
  year: number;
  basicSalary: number;
  contractualBasicSalary?: number; // Preserves contractual basic if distinct from calculation basis in historical snapshots
  earnedBasicSalary?: number; // Earned basic after proration/unpaid deductions
  housingAllowance: number;
  foodAllowance: number;
  transportAllowance: number;
  otherAllowance: number;
  contractualOtherAllowance?: number; // Full contractual Other Allowance
  otherAllowanceEarned?: number; // Other Allowance earned based on attendance and calendar days
  otherAllowanceDeduction?: number; // Deduction on Other Allowance due to absent/unpaid days
  
  // Overtime Breakdown
  fixedOtAllowance?: number; // Contractual Fixed OT
  fixedOtEarned?: number; // Fixed OT earned after absent proration
  fixedOtDeduction?: number; // Prorated deduction on fixed OT due to absence
  otHoursNormal?: number; // 1.25x rate (Art 74)
  normalOtHours?: number;
  normalOtAmount?: number; // Amount calculated for normal OT hours
  otHoursSpecial?: number; // 1.50x rate (Art 75 - Friday/Holiday)
  specialOtHours?: number;
  specialOtAmount?: number; // Amount calculated for special OT hours
  otHoursRamadan?: number; // Ramadan 1.25x/1.50x reduced hours OT
  ramadanOtAmount?: number;
  otAmount: number; // Total Overtime (Fixed OT Earned + Normal OT + Special OT)

  // Arrears
  arrearsAmount: number;
  arrearsDescription?: string;

  // Attendance
  daysPresent?: number;
  unpaidDays: number;
  unpaidDeduction: number;
  unpaidLeaveDays?: number;
  paidLeaveDays?: number;
  leaveSalaryDays?: number;
  leaveSalaryAmount?: number;
  gpExpiryDays?: number;
  gpExpiryAllowanceDeduction?: number;
  sickLeaveDays?: number;
  slAllowanceDeduction?: number;
  lastWorkingDay?: string;

  // Deductions & Recoveries
  salaryAdvanceRecovery: number;
  loanRecovery: number;
  penaltyDeduction: number;
  otherDeduction: number;
  deductionNotes?: string;
  notes?: string;

  // Calculated Totals
  grossEarnings: number;
  totalEarnings?: number;
  totalDeductions: number;
  netSalary?: number;
  netPayable?: number;
  status?: 'Draft' | 'Approved' | 'Paid';
  paymentStatus?: 'Draft' | 'Approved' | 'Paid' | string;
  paymentDate?: string;

  // Hourly Payroll Breakdown (when payType === 'Hourly')
  payType?: 'Hourly' | 'Monthly';
  hourlyTimesheetId?: string;
  hourlyRatesUsed?: number[];
  hourlyNormalHours?: number;
  hourlyNormalPay?: number;
  hourlyNormalOtHours?: number;
  hourlyNormalOtPay?: number;
  hourlyNightOtHours?: number;
  hourlyNightOtPay?: number;
  hourlyFridayOtHours?: number;
  hourlyFridayOtPay?: number;
  hourlyHolidayOtHours?: number;
  hourlyHolidayOtPay?: number;
  hourlyTotalHours?: number;
  hourlyClientSiteBreakdown?: Array<{
    clientId: string;
    clientName: string;
    siteId?: string;
    siteName: string;
    workedDays: number;
    normalHours: number;
    normalOtHours: number;
    nightOtHours: number;
    fridayOtHours: number;
    holidayOtHours: number;
    totalHours: number;
    totalPayQAR: number;
  }>;
  manualPaidLeaveAddition?: number;
  manualAllowanceAddition?: number;
  minWageAdjustmentAmount?: number;
  manualAdditionNotes?: string;
  belowMinimumWage?: boolean;
  minWageThresholdQAR?: number;
  minWageShortfallQAR?: number;
  hourlyExcluded?: boolean;
  hourlyExceptionReason?: string;
}

export interface MonthlyOvertimeRecord {
  id: string;
  month: string; // e.g. 'October'
  year: number; // e.g. 2026
  employeeId: string;
  empNo: string;
  employeeName: string;
  department?: string;
  project?: string;
  basicSalary: number;
  hourlyRate: number; // Base hourly rate: (Basic / CalendarDays / 8)
  normalOtHours: number; // 1.25x statutory rate
  normalOtAmount: number;
  specialOtHours: number; // 1.50x statutory rate (Friday & Public Holidays)
  specialOtAmount: number;
  ramadanOtHours?: number; // 1.25x reduced schedule
  ramadanOtAmount?: number;
  fixedOtAllowance?: number;
  fixedOtEarned?: number;
  workedOtAmount?: number; // Pure worked overtime pay (Normal OT + Friday OT + Ramadan OT)
  totalOtHours: number;
  totalOtAmount: number; // Combined overtime in payroll ledger (fixedOtEarned + workedOtAmount)
  uploadedAt: string; // ISO string
  uploadedBy?: string;
  notes?: string;
}

export interface PayrollLockedEmployeeMeta {
  id: string;
  empNo: string;
  name: string;
  qid?: string;
  designation?: string;
  department?: string;
  project?: string;
  category?: string;
  payrollHead?: 'HO Staff' | 'Site Staff' | 'Site Workers';
  doj?: string;
  bankName?: string;
  bankShortCode?: string;
  iban?: string;
  lastWorkingDay?: string;
}

export interface PayrollLockedSnapshot {
  periodKey: string; // e.g. 'October_2026'
  month: string;
  year: number;
  lockedAt: string;
  lockedBy: string;
  lockedRole?: string;
  employeeIds: string[];
  rows: Record<string, PayrollAdjustmentRecord>; // keyed by employeeId
  employeeMeta?: Record<string, PayrollLockedEmployeeMeta>;
  totals: {
    staffCount: number;
    basicPool: number;
    allowancesPool: number;
    grossPool: number;
    deductionsPool: number;
    netPool: number;
  };
}

export interface MonthlyPayrollApproval {
  month: string;
  year: number;
  status: 'Draft' | 'Pending HR Verification' | 'HR Verified - Pending GM Approval' | 'Approved by GM' | 'Revision Requested';
  preparedBy?: {
    name: string;
    role: string;
    date: string;
    notes?: string;
  };
  hrVerification?: {
    verifiedBy: string;
    role: string;
    date: string;
    status: 'Verified' | 'Revision Requested';
    comments?: string;
    signatureUrl?: string;
  };
  gmApproval?: {
    approvedBy: string;
    role: string;
    date: string;
    status: 'Approved' | 'Rejected';
    comments?: string;
    signatureUrl?: string;
  };
  locked?: boolean;
  lockedSnapshot?: PayrollLockedSnapshot;
  reopenedAt?: string;
  reopenedBy?: string;
  reopenReason?: string;
  baselineRestored?: boolean;
  lastModifiedAt?: string;
  lastModifiedBy?: string;
  assignedApprovers?: Record<string, ApproverRef>;
  glPosting?: {
    status: 'Posted' | 'Pending' | 'Reversed' | 'Failed';
    journalId?: string;
    journalDocNo?: string;
    postingId?: string;
    monthKey?: string;
    postedAt?: string;
    postedBy?: string;
    netQAR?: number;
    grossQAR?: number;
    eosbJournalDocNo?: string;
    eosbAmountQAR?: number;
    leaveJournalDocNo?: string;
    leaveAmountQAR?: number;
    reversedAt?: string;
    reversalDocNo?: string;
    error?: string;
  };
}

export interface PayrollFieldDiff {
  field: string;
  label: string;
  oldValue: string | number;
  newValue: string | number;
}

export type PayrollAuditAction =
  | 'LOCK'
  | 'REOPEN'
  | 'SUBMIT_HR'
  | 'VERIFY_HR'
  | 'REVISION_REQUEST'
  | 'ADJUSTMENT_EDIT'
  | 'OVERTIME_UPLOAD'
  | 'OVERTIME_EDIT'
  | 'OVERTIME_DELETE'
  | 'OVERTIME_CLEAR'
  | 'BULK_UPLOAD'
  | 'MATRIX_SAVE'
  | 'BASELINE_LOCK';

export interface PayrollAuditLogEntry {
  id: string;
  periodKey: string; // e.g. 'October_2026'
  month: string;
  year: number;
  timestamp: string; // ISO string
  actorName: string;
  actorRole: string;
  actorEmail?: string;
  action: PayrollAuditAction;
  reason?: string;
  employeeId?: string;
  employeeNo?: string;
  employeeName?: string;
  diffs?: PayrollFieldDiff[];
  beforeNetPool?: number;
  afterNetPool?: number;
  summary: string;
}

export interface PayrollSummary {
  periodMonth: string;
  periodYear: number;
  status: 'Draft' | 'In Review' | 'Approved' | 'Paid';
  totalEmployees: number;
  totalBasic: number;
  totalAllowances: number;
  totalOT: number;
  totalArrears: number;
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
}

export interface FinalSettlementRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  empNo: string;
  qid: string;
  department: string;
  designation: string;
  doj: string;
  settlementDate: string;
  lastWorkingDay?: string; // Last Working Day (defaults to settlement date / today)
  reasonForLeaving: 'Resignation' | 'Termination' | 'Contract Expiry' | 'Other';
  serviceYearsFormatted: string;
  basicSalary: number;
  dailyBasicSalary: number;

  // Article 54 Statutory Gratuity
  gratuityDays: number;
  gratuityAmount: number;

  // Article 79 Leave Encashment
  unutilizedLeaveDays: number;
  leaveEncashmentRate: number;
  leaveEncashmentAmount: number;

  // Active Loans / Advances Recovery
  pendingLoansDeduction: number;
  recoveredLoansList?: { loanId: string; type: string; remainingBefore: number; recoveredAmount: number }[];

  // Final Month Pro-rated Pay & Adjustments
  proratedDays: number;
  proratedSalaryAmount: number;
  otherAdditions: number;
  otherAdditionsNotes?: string;
  otherDeductions: number;
  otherDeductionsNotes?: string;

  // Grand Total Net Payable
  netSettlementPayout: number;
  status: 'Approved' | 'Paid';
  createdOn: string;
  approvedBy?: string;
  auditedBy?: string;
  assignedApprovers?: Record<string, ApproverRef>;
  notes?: string;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  empNo: string;
  department: string;
  date: string; // YYYY-MM-DD
  checkIn: string; // HH:mm
  checkOut?: string; // HH:mm
  status: 'Present' | 'Late' | 'On Leave' | 'Absent' | 'Early Leave' | 'Half Day' | 'GP Expiry' | 'Sick Leave' | 'SL';
  source: 'biometric' | 'manual';
  biometricDeviceId?: string;
  biometricVerificationMethod?: 'Fingerprint' | 'Facial Recognition' | 'RFID Card' | 'Palm Vein';
  manualEnteredBy?: string;
  method?: string;
  deviceLocation?: string;
  breakHours?: number;
  workedHours?: number;
  overtimeHours?: number;
  notes?: string;

  // Regularization attributes
  isRegularized?: boolean;
  regularizedAt?: string;
  regularizedBy?: string;
  regularizationReason?: string;
  originalStatus?: AttendanceRecord['status'];
  regularizationRemarks?: string;

  // Approved Leave Auto-Sync Lock attributes
  approvedLeaveId?: string;
  approvedLeaveType?: string;
  approvedLeavePayType?: 'Paid Leave' | 'Loss of Pay' | 'Partial';
  isLockedByApprovedLeave?: boolean;
}

export interface AttendanceRegularizationRecord {
  id: string;
  recordId?: string;
  employeeId: string;
  employeeName: string;
  empNo: string;
  department: string;
  project?: string;
  date: string; // YYYY-MM-DD
  requestType?: 'Attendance' | 'Overtime' | 'Attendance & Overtime';
  originalStatus: AttendanceRecord['status'];
  requestedStatus: AttendanceRecord['status'];
  adjustedCheckIn: string;
  adjustedCheckOut: string;
  requestedNormalOtHours?: number;
  requestedSpecialOtHours?: number;
  otType?: 'Normal (1.25x)' | 'Weekend / Friday / Holiday (1.50x)' | 'Combined';
  reason: string;
  remarks?: string;
  requestedBy: string;
  requestedById?: string;
  requestedByRole?: string;
  appliedAt: string;
  status: 'Approved' | 'Pending' | 'Rejected';
  approvedBy?: string;
  approvedAt?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  rejectionReason?: string;
  hrRemarks?: string;
  syncedToOvertimeRecordId?: string;
}

export interface BiometricSettings {
  enabled: boolean;
  deviceBrand: 'ZKTeco ADMS' | 'Hikvision ISUP' | 'Suprema BioStar' | 'Generic UDP/TCP';
  deviceIp: string;
  devicePort: string;
  deviceName: string;
  deviceModel?: string;
  location: string;
  syncFrequency: 'Real-Time Push' | '15 Minutes' | 'Hourly' | 'Daily Shift End';
  lastSyncedAt: string;
  autoApprovePunches: boolean;
  status: 'Connected' | 'Disconnected' | 'Syncing' | 'Disabled';
}

export type JobPostingStatus = 'Active' | 'Paused' | 'Draft' | 'Closed' | 'Archived';
export type JobPostingCategory = 'Staff' | 'Workers' | 'Engineers' | 'Executive' | 'Operations';
export type JobPostingLocation = 'Doha, Qatar' | 'Ras Laffan' | 'Mesaieed' | 'Dukhan' | 'Industrial Area, Qatar' | 'Multiple Qatar Sites';
export type ApplicantStage = 
  | 'New Applied' 
  | 'Screening / Review' 
  | 'Technical Interview' 
  | 'Trade Test' 
  | 'Medical Commission' 
  | 'Offer Letter Issued' 
  | 'MOI Visa / QID Transfer' 
  | 'Hired' 
  | 'Rejected';

export interface JobPosting {
  id: string;
  jobCode: string; // e.g. ATC-JOB-2026-081
  title: string;
  department: string;
  project: string;
  category: JobPostingCategory;
  employmentType: 'Full-Time' | 'Contract' | 'Temporary' | 'Part-Time';
  location: JobPostingLocation;
  workplaceType: 'On-site' | 'Hybrid' | 'Remote';
  minSalaryQAR: number;
  maxSalaryQAR: number;
  qatarVisaStatus: 'Local Transfer with NOC' | 'Direct Qatar MOI Visa Provided' | 'Open / Any';
  experienceYears: string; // e.g. "3-5 Years"
  educationLevel: string; // e.g. "Bachelor's Degree", "Diploma / ITI"
  description: string;
  requirements: string[];
  benefits: string[];
  status: JobPostingStatus;
  postedDate: string; // YYYY-MM-DD
  closingDate: string; // YYYY-MM-DD
  openPositions: number;
  hiredCount: number;
  indeedSyncStatus: 'Synced' | 'Pending Push' | 'Error' | 'Paused';
  indeedJobId?: string; // e.g. "ind-qa-8942103"
  indeedFeedUrl?: string;
  companyWebsiteUrl?: string;
  indeedUrl?: string;
  directApplyLink?: string;
  requisitionId?: string;
  requisitionNo?: string;
  gradeLevel?: string;
  viewsCount: number;
  applicationsCount: number;
  createdDate: string;
}

export interface JobApplicant {
  id: string;
  jobPostingId: string;
  jobTitle: string;
  candidateName: string;
  email: string;
  phone: string;
  currentLocation: string;
  nationality: string;
  currentDesignation: string;
  experienceYears: number;
  currentSalaryQAR?: number;
  expectedSalaryQAR: number;
  noticePeriod: string; // e.g. "Immediate (NOC available)", "30 Days"
  hasQatarID: boolean;
  qidNumber?: string;
  hasNOC: boolean;
  source: 'Indeed Qatar' | 'Company Website' | 'LinkedIn' | 'Direct Referral' | 'Internal Transfer';
  appliedDate: string;
  stage: ApplicantStage;
  rating: number; // 1 to 5
  resumeUrl?: string;
  resumeFileName?: string;
  coverLetter?: string;
  notes?: string;
  interviewNotes?: string;
  offerSalaryQAR?: number;
  hiredEmployeeId?: string; // Links to Employee ID when hired into HRMIS
  requisitionId?: string;
  requisitionNo?: string;
}

export type OnboardingStage = 
  | 'Interview Scheduled' 
  | 'Interview Cleared' 
  | 'Offer Letter Issued' 
  | 'Offer Accepted' 
  | 'Pre-Joining Clearances' 
  | 'Ready to Join' 
  | 'Joined';

export interface OnboardingCandidate {
  id: string;
  candidateName: string;
  email: string;
  phone: string;
  nationality: string;
  qidNumber?: string;
  passportNo?: string;
  passportExpiry?: string;
  qidExpiry?: string;
  hasNOC: boolean;
  visaType?: string;
  
  // Job / Designation
  requisitionId?: string;
  requisitionNo?: string;
  jobPostingId?: string;
  jobTitle: string;
  designation: string;
  department: string;
  project: string;
  category: 'Staff' | 'Workers' | 'Engineers' | 'Executive' | 'Operations';
  workLocation?: string;
  
  // Workflow Stage
  stage: OnboardingStage;
  source?: string;
  
  // Interview Stage Details
  interviewDate?: string;
  interviewTime?: string;
  interviewerName?: string;
  interviewerRole?: string;
  interviewFeedback?: string;
  interviewRating?: number; // 1 to 5
  interviewPassed?: boolean;
  
  // Offer Letter Details
  offerLetterRefNo?: string; // e.g. TC/HR/OFFER/2026/089
  offerDate?: string;
  proposedJoiningDate?: string;
  probationMonths?: number; // default 6
  contractType?: 'Unlimited' | 'Fixed-Term (2 Years)';
  
  // Remuneration Breakdown (QAR)
  basicSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  foodAllowance: number;
  otherAllowance?: number;
  grossSalary: number;
  
  offerStatus?: 'Draft' | 'Issued' | 'Accepted' | 'Declined';
  offerIssuedAt?: string;
  offerAcceptedAt?: string;
  
  // Pre-Joining Formalities
  gamcaMedicalStatus?: 'Pending' | 'Fit' | 'Under Process' | 'Exempt (Local)';
  moiVisaStatus?: 'Pending' | 'Applied' | 'Approved' | 'NOC Transferred';
  labourContractSigned?: boolean;
  policeClearanceReceived?: boolean;
  
  // Joining & Directory Transfer
  actualJoiningDate?: string;
  assignedEmpNo?: string; // Auto-generated e.g. "3853"
  transferredEmployeeId?: string; // ID in master Employee directory
  joinedAt?: string;
  notes?: string;
  createdDate?: string;
}

// ============================================================================
// STRICT 8-STAGE RECRUITMENT PIPELINE DATA MODEL
// 1. Selected → 2. Offer Letter → 3. Offer Signed → 4. Visa → 5. QVC → 6. Air Ticket → 7. Joining → 8. Completed
// ============================================================================

export type RecruitmentPipelineStage = 
  | 'Selected' 
  | 'Offer Letter' 
  | 'Offer Signed' 
  | 'Visa' 
  | 'QVC' 
  | 'Air Ticket' 
  | 'Joining' 
  | 'Completed';

export const RECRUITMENT_PIPELINE_STAGES: readonly RecruitmentPipelineStage[] = [
  'Selected',
  'Offer Letter',
  'Offer Signed',
  'Visa',
  'QVC',
  'Air Ticket',
  'Joining',
  'Completed'
] as const;

export type CandidateExitStatus = 
  | 'Active' 
  | 'Rejected' 
  | 'Withdrawn' 
  | 'No-Show' 
  | 'Converted to Employee';

export type CandidateDocumentType = 
  | 'CV' 
  | 'Offer Letter' 
  | 'Signed Offer' 
  | 'Passport Copy' 
  | 'Visa Copy' 
  | 'QVC Certificate' 
  | 'Air Ticket' 
  | 'Photo' 
  | 'Educational Certificate' 
  | 'Bank Details' 
  | 'Other';

export interface CandidateDocument {
  id: string;
  type: CandidateDocumentType;
  name: string;
  fileUrl: string;
  fileSize?: string;
  uploadedAt: string; // DD-MMM-YYYY
  uploadedBy: string;
  stageUploaded: RecruitmentPipelineStage;
}

export interface CandidateHistoryLog {
  id: string;
  timestamp: string; // ISO string
  displayDate: string; // DD-MMM-YYYY HH:mm
  actor: string;
  actorRole: string;
  action: string;
  fromStage?: RecruitmentPipelineStage;
  toStage?: RecruitmentPipelineStage;
  details: string;
  reason?: string; // Required when going back or exiting
}

export type OfferLetterStatus = 'Draft' | 'Issued' | 'Signed' | 'Rejected' | 'Expired';

export interface OfferLetterDetails {
  refNo: string; // e.g. TC/REC/OL/2026/014
  issueDate: string; // DD-MMM-YYYY
  validityDate: string; // DD-MMM-YYYY
  jobTitle: string;
  basicSalary: number; // QAR
  housingAllowance: number; // QAR
  foodAllowance: number; // QAR
  transportAllowance: number; // QAR
  otherAllowance: number; // QAR
  totalSalaryQAR: number; // QAR
  probationMonths: number; // strictly max 6 months, block anything higher
  workingHoursPerWeek: number; // 48 hrs/week
  annualLeaveDays: number; // Qatar Labour law (e.g. 30 days)
  gratuityTerms: string; // End-of-service gratuity as per Qatar Labour Law
  airTicketEntitlement: string; // e.g. Economy class ticket every 2 years
  visaExpensesBorneByEmployer: boolean; // true
  noticePeriodMonths: number; // 1 or 2 months
  status: OfferLetterStatus;
  issuedAt?: string;
  signedAt?: string;
  signedCopyUrl?: string;
  signedCopyFileName?: string;
  rejectionReason?: string;
  legalCounselNote: string; // "Review with legal counsel before use."

  // Exact Anupom Document Template Customizations
  dateOfJoining?: string; // e.g. "ASAP"
  contractDuration?: string; // e.g. "1 year Extendable"
  contractType?: string; // e.g. "Full-time, Single Contract"
  sponsorship?: string; // e.g. "Company"
  remunerationText?: string; // e.g. "QAR 6,500/-(3 Months’ Probation Period)"
  revision1Text?: string; // e.g. "QAR 7,000/- (After successful completion of Probation & Performance Evaluation)"
  revision2Text?: string; // e.g. "QAR 7,500/- (Further Evaluation upon award of new Project & Performance Evaluation)"
  locationResponsibility?: string; // "Any region & all works assigned or wherever Anupom Trading & Contracting Company operates."
  accommodationText?: string; // "Company Provided."
  transportationText?: string; // "Provided transportation to and from the workplace."
  foodAllowanceText?: string; // "Company Provided"
  hoursOfWorkText?: string; // "10hrs/day. Excluding Lunch Hours."
  airTicketText?: string; // "Two Way Ticket up on completion every 2 Years."
  probationText?: string; // "You will be under probation for 3 months; your appointment will be based on your performance and approvals from clients."
  annualLeaveText?: string; // "21 calendar days with pay after 12 months of continues service."
  sickLeaveText?: string; // "Paid after completing 3 months of service subject to the submissionof a medical sick leave certificate from a physician licensed by the MOPH."
  medicalCoverageText?: string; // "Provided Health Card, which can be used in Hamad Medical Corporation (HMC) or to a network of Primary Healthcare Centers (PHCC)."
  workmensCompText?: string; // "Provided throughout employment."
  earlyTerminationText?: string; // "In the event of termination of the employment contract by the employee before the completion of the agreed contract period, the employee shall be liable to reimburse the mobilization expenses incurred by the company."
  eosbText?: string; // "Entitled after completing 12 months of continuous employment from the date of joining. (Article 54 of Qatar Labor Law)"
  hrManagerName?: string; // "Authorized Signatory"
  hrManagerTitle?: string; // "HR Manager"
  openingText?: string;
  closingPolicyText?: string;
  forCompanyLabel?: string;
  showSignatoryName?: boolean;
  useLetterhead?: boolean;
  includeSignature?: boolean;
  includeSeal?: boolean;
  signatureSize?: number;
  sealSize?: number;
  sealOffset?: number;
  signatureOffset?: number;
  signatureOffsetY?: number;
}

export type VisaProcessingStatus = 'Not Started' | 'Submitted' | 'Under Process' | 'Issued' | 'Rejected';

export interface VisaDetails {
  status: VisaProcessingStatus;
  applicationRef?: string;
  submissionDate?: string; // DD-MMM-YYYY
  issueDate?: string; // DD-MMM-YYYY
  expiryDate?: string; // DD-MMM-YYYY
  visaCopyUrl?: string;
  visaCopyFileName?: string;
  rejectionReason?: string;
}

export type QvcStatus = 'Appointment Pending' | 'Booked' | 'Medical & Biometrics Done' | 'Cleared' | 'Failed';

export interface QvcDetails {
  status: QvcStatus;
  appointmentDate?: string; // DD-MMM-YYYY
  referenceNo?: string;
  centerLocation?: string; // e.g. Manila, New Delhi, Kathmandu, Dhaka, Colombo, Islamabad
  certificateUrl?: string;
  certificateFileName?: string;
  remarks?: string;
}

export type AirTicketStatus = 'Requested' | 'Issued';

export interface AirTicketDetails {
  status: AirTicketStatus;
  airline?: string;
  flightNo?: string;
  travelDate?: string; // DD-MMM-YYYY
  departureCity?: string;
  arrivalCity?: string; // default Doha (DOH)
  ticketNo?: string;
  ticketCopyUrl?: string;
  ticketCopyFileName?: string;
  ticketCostQAR?: number;
}

export type JoiningStageStatus = 'Awaiting Arrival' | 'Joined' | 'No-Show';

export interface JoiningChecklist {
  passportCopy: boolean;
  visaCopy: boolean;
  signedOffer: boolean;
  certificates: boolean;
  photo: boolean;
  bankDetails: boolean;
  emergencyContact: boolean;
}

export interface JoiningDetails {
  arrivalDate?: string; // DD-MMM-YYYY
  joiningDate?: string; // DD-MMM-YYYY
  status: JoiningStageStatus;
  checklist: JoiningChecklist;
  bankName?: string;
  iban?: string;
  emergencyContactName?: string;
  emergencyContactRelation?: string;
  emergencyContactPhone?: string;
  photoUrl?: string;
}

export interface RecruitmentCandidate {
  id: string;
  
  // STAGE 1: Selected Candidate Details
  candidateName: string;
  nationality: string;
  passportNo: string;
  passportExpiry: string; // DD-MMM-YYYY
  dob: string; // DD-MMM-YYYY
  phone: string;
  email: string;
  position: string;
  department: string;
  project?: string;
  basicSalary: number; // QAR
  housingAllowance: number; // QAR
  transportAllowance: number; // QAR
  foodAllowance: number; // QAR
  otherAllowance: number; // QAR
  totalSalary: number; // QAR
  cvFileName?: string;
  cvFileUrl?: string;

  // Strict Stage Navigation & Exit Tracking
  currentStage: RecruitmentPipelineStage;
  exitStatus: CandidateExitStatus;
  exitReason?: string;
  exitDate?: string; // DD-MMM-YYYY
  exitStage?: RecruitmentPipelineStage;

  // STAGE 2 & 3: Offer Letter & Signed Offer Details
  offerLetter: OfferLetterDetails;

  // STAGE 4: Visa Processing Details
  visa: VisaDetails;

  // STAGE 5: QVC Clearance Details
  qvc: QvcDetails;

  // STAGE 6: Air Ticket Details
  airTicket: AirTicketDetails;

  // STAGE 7: Joining Details & Mandatory Checklist
  joining: JoiningDetails;

  // STAGE 8: Completed & Transferred to Employee Directory
  isCompleted: boolean;
  convertedToEmployee: boolean;
  convertedEmployeeId?: string; // ID in Master Employee Directory
  convertedEmployeeNo?: string; // e.g. "3854" (sequential from 3853)
  convertedAt?: string;

  // Documents & Full Audit Trail
  documents: CandidateDocument[];
  history: CandidateHistoryLog[];

  requisitionId?: string;
  requisitionNo?: string;
  jobPostingId?: string;
  createdAt: string; // DD-MMM-YYYY
  updatedAt: string; // DD-MMM-YYYY
}

export interface IndeedIntegrationSettings {
  enabled: boolean;
  employerId: string; // e.g. "ATC-INDEED-QA-5092"
  employerEmail: string; // e.g. ""
  companyWebsiteUrl: string; // ""
  companyCareersUrl: string; // "/careers"
  indeedEmployerPortalUrl: string; // "https://employers.indeed.com"
  indeedPublicFeedUrl: string; // "/feeds/indeed-jobs.xml"
  indeedApiStatus: 'Connected' | 'Syncing' | 'Offline' | 'Paused';
  lastSyncedAt: string;
  autoPublishToIndeed: boolean;
  autoPublishToCompanyWebsite: boolean;
  indeedWebhookEnabled: boolean;
  indeedSponsoredBudgetDailyQAR: number;
  country: string; // "Qatar"
}

export type SmtpSecurityType = 'TLS / STARTTLS' | 'SSL' | 'None';

export interface SMTPSettings {
  host: string;
  port: number;
  security: SmtpSecurityType;
  senderEmail: string;
  username: string;
  passwordOrApiKey: string;
  senderName?: string;
  provider?: 'office365' | 'gmail' | 'custom' | 'webhook';
  useDirectMailClient?: boolean;
  secure?: boolean;
  webhookUrl?: string;
  webhookSecret?: string;
}

export interface PayslipEmailLog {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeEmail: string;
  empNo: string;
  month: string;
  year: number;
  netPay: number;
  paymentDate?: string;
  subject?: string;
  status: 'Sent' | 'Delivered' | 'Failed' | 'Queued';
  sentAt: string;
  errorMessage?: string;
  wpsReference?: string;
  deliveredBy?: string;
}

export interface EmployeeLoginLocationRecord {
  id: string;
  employeeId: string;
  empNo: string;
  employeeName: string;
  department: string;
  project: string;
  role: string;
  loginTimestamp: string;
  formattedTime: string;
  latitude: number;
  longitude?: number;
  accuracyMeters?: number;
  siteName?: string;
  addressDescription?: string;
  deviceType?: string;
  browserInfo?: string;
  status?: string;
  mapUrl?: string;
}

export interface Office365EmailConfig {
  enabled: boolean;
  provider: string;
  senderEmail: string;
  senderName: string;
  username: string;
  passwordOrApiKey: string;
  host: string;
  port: number;
  encryption: string;
  autoSendMonthlyPayslips: boolean;
  notifyOnLeaveApproval: boolean;
  notifyOnContractExpiry: boolean;
  replyToEmail: string;
  lastTestedAt?: string;
  lastTestStatus?: string;
  lastTestMessage?: string;
}

export interface LoginLocationSettings {
  autoRecordLocationOnLogin: boolean;
  requireLocationForAttendance: boolean;
  allowedSitesOnly: boolean;
  notifyAdminOnRemoteLogin: boolean;
}

export interface MonthlyEmailScheduleSettings {
  autoSendEnabled: boolean;
  dayOfMonth: number; // e.g. 28
  time: string; // e.g. "09:00"
  notifyAdminOnCompletion: boolean;
  adminEmail: string;
  ccEmail?: string;
  customEmailSubject?: string;
  customEmailBody?: string;
  attachDocument: boolean;
  lastAutoRunMonthYear?: string;
  activeStatus: 'Active Schedule' | 'Paused';
}

// -------------------------------------------------------------
// KPI (Key Performance Indicators) & KRA (Key Result Areas) TYPES
// -------------------------------------------------------------

export type KpiMetricUnit = '%' | 'QAR' | 'Days' | 'Hours' | 'Count' | 'Rating 1-5' | 'Milestone (Boolean)' | 'Score 0-100';
export type KpiStatus = 'Exceeded' | 'Achieved' | 'On Track' | 'At Risk' | 'Behind / Critical';
export type AppraisalCycle = 'Annual 2026' | 'H1 2026 (Mid-Year)' | 'H2 2026' | 'Q1 2026' | 'Q2 2026' | 'Q3 2026' | 'Q4 2026' | 'Probation Review';
export type AppraisalStatus = 
  | 'Draft / Goal Setting' 
  | 'Pending Self Review' 
  | 'Pending Manager Review' 
  | 'Manager Review Submitted'
  | 'Pending HR / GM Approval' 
  | 'Finalized & Signed';
export type PerformanceGrade = 'A+ (Outstanding)' | 'A (Exceeds Expectations)' | 'B (Meets Expectations)' | 'C (Needs Improvement)' | 'D (Unsatisfactory)';

export type StrategicPillar = 
  | 'Operational Excellence & Site Safety'
  | 'Financial Discipline & Cost Optimization'
  | 'Financial Sustainability & Profitability'
  | 'Client Satisfaction & Project Delivery'
  | 'Customer Satisfaction & Client Trust'
  | 'Statutory & Qatar Labor / WPS Compliance'
  | 'Corporate Governance & Risk Compliance'
  | 'Talent Retention & Leadership Development'
  | 'Human Capital Development & Talent'
  | 'Strategic Expansion & Market Leadership'
  | 'Innovation & Digital Workflow';

export type StretchLevel = 
  | 'Standard Target' 
  | 'Stretch Goal'
  | 'Moderate Stretch' 
  | 'High Breakthrough';

export interface KPIItem {
  id: string;
  title: string;
  description: string;
  targetValue: number;
  actualValue: number;
  unit: KpiMetricUnit;
  weightagePercent: number; // e.g., 25% (sum within KRA or total appraisal)
  selfScore?: number; // 0 - 100 or 1 - 5
  managerScore?: number; // 0 - 100 or 1 - 5
  calculatedScore: number; // 0 - 100%
  status: KpiStatus;
  evidenceNotes?: string;
  measurementFrequency?: 'Monthly' | 'Quarterly' | 'Bi-Annual' | 'Annual' | 'Project Milestone';
  smartSpecificObjective?: string;
  smartMeasurableSource?: string;
  smartAchievableFeasibility?: string;
  smartStrategicPillar?: string;
  smartDeadline?: string;
}

export interface KRAGroup {
  id: string;
  title: string; // e.g. "Site Safety & HSE Compliance", "Project Execution & Quality"
  description: string;
  weightagePercent: number; // e.g., 30% (all KRAs in an appraisal sum to 100%)
  strategicPillar?: string;
  kpis: KPIItem[];
  kraScore?: number; // Weighted score of this KRA
}

export interface PerformanceAppraisal {
  id: string;
  appraisalNumber: string; // e.g. ATC-PERF-2026-0042
  employeeId: string;
  employeeName: string;
  empNo: string;
  employeeEmpNo?: string;
  qid: string;
  designation: string;
  department: string;
  project?: string;
  doj: string;
  evaluatorId?: string;
  evaluatorName: string;
  evaluatorRole: string; // e.g. 'Project Manager', 'Department Head', 'General Manager'
  cycle: AppraisalCycle;
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  status: AppraisalStatus;
  
  // Structured KRAs and KPIs
  kras: KRAGroup[];

  // Composite Performance Score
  finalWeightedScore: number; // 0 - 100%
  grade: PerformanceGrade;
  
  // Qualitative Feedback
  keyStrengths?: string;
  areasOfImprovement?: string;
  trainingDevelopmentGoals?: string;
  employeeComments?: string;
  managerComments?: string;
  gmComments?: string;

  // Recommendations
  recommendedPromotion?: boolean;
  newDesignation?: string;
  recommendedSalaryIncrementPercent?: number; // e.g., 10%
  recommendedBonusQAR?: number;
  pipRequired?: boolean; // Performance Improvement Plan
  
  // Signatures / Dates
  selfSignedDate?: string;
  managerSignedDate?: string;
  gmSignedDate?: string;
  createdDate: string;
  lastUpdatedDate: string;
}

export interface KpiKraTemplate {
  id: string;
  title: string;
  department: string;
  targetDesignation: string;
  description: string;
  strategicPillar?: string;
  kras: {
    title: string;
    description: string;
    weightagePercent: number;
    strategicPillar?: string;
    kpis: {
      title: string;
      description: string;
      targetValue: number;
      unit: KpiMetricUnit;
      weightagePercent: number;
      measurementFrequency: 'Monthly' | 'Quarterly' | 'Bi-Annual' | 'Annual' | 'Project Milestone';
      smartSpecificObjective?: string;
      smartMeasurableSource?: string;
      smartAchievableFeasibility?: string;
      smartStrategicPillar?: string;
      smartDeadline?: string;
    }[];
  }[];
}

// ============================================================================
// 5-STAGE PERFORMANCE APPRAISAL REQUEST WORKFLOW DATA MODEL
// 1. Site Incharge -> 2. Project Manager -> 3. HR Department -> 4. Management Approval -> 5. Accounts Release
// ============================================================================

export type AppraisalRequestStage = 
  | 'Site Incharge' 
  | 'Project Manager' 
  | 'HR Department' 
  | 'Management' 
  | 'Accounts Department' 
  | 'Completed & Released' 
  | 'Rejected';

export type AppraisalRequestStatus = 
  | 'Draft'
  | 'Pending PM Review'
  | 'Pending HR Review'
  | 'Pending Management Approval'
  | 'Approved - Pending Accounts Release'
  | 'Released & Completed'
  | 'Returned to Site Incharge'
  | 'Rejected';

export type AppraisalRequestType = 
  | 'Merit & Salary Increment'
  | 'Site Performance Bonus'
  | 'Probation Clearance & Confirmation'
  | 'Promotion & Grade Upgrade'
  | 'Contract Extension Evaluation'
  | 'Annual Site Review';

export interface AppraisalStageAuditEntry {
  id: string;
  stage: AppraisalRequestStage;
  action: 'Submitted' | 'Endorsed' | 'Approved' | 'Released' | 'Returned' | 'Rejected' | 'Modified';
  actorName: string;
  actorRole: string;
  timestamp: string; // ISO / DD-MMM-YYYY HH:mm
  comments?: string;
  adjustedAmount?: number;
}

export interface AppraisalRequestSiteInchargeStep {
  inchargeId?: string;
  inchargeName: string;
  inchargeEmpNo?: string;
  date: string;
  comments: string;
  signature?: string;
  // Specific Site Scoring (1 to 5)
  siteSafetyRating: number; // 1 to 5 (HSE & Safety Rules, PPE)
  workQualityRating: number; // 1 to 5 (Workmanship & Productivity)
  punctualityAttendanceRating: number; // 1 to 5 (Site Attendance & Punctuality)
  equipmentCareRating: number; // 1 to 5 (Tools, Material Care & Waste Reduction)
  teamworkConductRating: number; // 1 to 5 (Discipline, Teamwork & Conduct)
  overallSiteScore: number; // 0 to 100%
  overallGrade: PerformanceGrade;
}

export interface AppraisalRequestProjectManagerStep {
  pmId?: string;
  pmName: string;
  date?: string;
  status?: 'Endorsed' | 'Adjusted' | 'Returned' | 'Rejected';
  comments?: string;
  recommendedIncrementQAR?: number;
  recommendedBonusQAR?: number;
  signature?: string;
}

export interface AppraisalRequestHRStep {
  hrId?: string;
  hrName: string;
  date?: string;
  status?: 'Verified' | 'Adjusted' | 'Returned' | 'Rejected';
  comments?: string;
  labourLawCompliant: boolean;
  serviceRecordVerified: boolean;
  wpsCompliant: boolean;
  recommendedIncrementQAR?: number;
  recommendedBonusQAR?: number;
  signature?: string;
}

export interface AppraisalRequestManagementStep {
  approverId?: string;
  approverName: string;
  date?: string;
  status?: 'Approved' | 'Modified' | 'Rejected';
  comments?: string;
  finalApprovedIncrementQAR?: number;
  finalApprovedBonusQAR?: number;
  finalApprovedSalaryQAR?: number;
  finalApprovedDesignation?: string;
  signature?: string;
}

export interface AppraisalRequestAccountsStep {
  accountsOfficerId?: string;
  accountsOfficerName: string;
  date?: string;
  status?: 'Released' | 'Processed';
  comments?: string;
  effectivePayrollMonth: string; // e.g. "November 2026"
  releaseMethod: 'WPS Payroll SIF Update' | 'Finance Voucher' | 'Direct Bank Transfer' | 'Immediate Settlement';
  voucherOrReferenceNo: string; // e.g. "ATC-VCH-2026-904"
  updatedInEmployeeDirectory: boolean;
  signature?: string;
}

export interface PerformanceAppraisalRequest {
  id: string;
  requestNo: string; // e.g. "ATC-PAR-2026-001"
  employeeId: string;
  employeeName: string;
  empNo: string;
  qid: string;
  designation: string;
  department: string;
  project: string;
  joiningDate: string;
  currentBasicSalary: number;
  currentGrossSalary: number;
  
  appraisalType: AppraisalRequestType;
  cycle: string; // e.g. "Annual 2026", "Q4 2026", "Probation"
  
  // Proposed Changes by Site Incharge
  proposedSalaryIncrementQAR: number;
  proposedBonusQAR: number;
  proposedNewGrossSalary: number;
  proposedNewDesignation?: string;
  justification: string;
  effectiveDate: string; // YYYY-MM-DD
  
  // Current Workflow State
  currentStage: AppraisalRequestStage;
  status: AppraisalRequestStatus;
  
  // Step Details
  siteInchargeStep: AppraisalRequestSiteInchargeStep;
  projectManagerStep?: AppraisalRequestProjectManagerStep;
  hrStep?: AppraisalRequestHRStep;
  managementStep?: AppraisalRequestManagementStep;
  accountsStep?: AppraisalRequestAccountsStep;
  
  // Audit Trail
  history: AppraisalStageAuditEntry[];
  
  returnedReason?: string;
  returnedFromStage?: AppraisalRequestStage;
  rejectionReason?: string;
  assignedApprovers?: Record<string, ApproverRef>;
  
  createdAt: string;
  updatedAt: string;
}

export interface DPRMaterialItem {
  id: string;
  material: string; // e.g. PY-241, PY-40, PIN, WASHER, METAL LATHE
  unit: string; // e.g. Bags, Nos, Sheets, KG, SQM
  openingStock: number;
  received: number;
  dailyConsumption: { [day: number]: number }; // day 1..31 -> quantity consumed
  closingStock?: number; // calculated: openingStock + received - sum(dailyConsumption)
}

export interface DPRActivityItem {
  id: string;
  activity: string; // e.g. 1st Coat, 2nd Coat, Mason works
  unit: string; // e.g. SQM, LM, Nos, M3
  untilPrevMonth: number; // e.g. 10463.85
  dailyProgress: { [day: number]: number }; // day 1..31 -> quantity accomplished
  currentMonthProgress?: number; // sum of dailyProgress
  totalCompleted?: number; // untilPrevMonth + currentMonthProgress
  targetTotal?: number; // e.g. contract scope
  balanceToComplete?: number; // targetTotal - totalCompleted or manual balance
}

export interface DailyProgressReportRecord {
  id: string;
  projectId: string;
  projectName: string;
  month: string; // e.g. 'Aug-2026', 'Jul-2026'
  monthLabel?: string;
  preparedBy?: string;
  reviewedBy?: string;
  approvedBy?: string;
  location?: string;
  notes?: string;
  materials: DPRMaterialItem[];
  activities: DPRActivityItem[];
  masonBalanceToComplete?: number; // 1215.5 SQM
  dailyAttendanceWorkers?: { [day: number]: number };
  dailyAttendanceStaff?: { [day: number]: number };
  weatherRemarks?: { [day: number]: string };
  dailyWorkNotes?: { [day: number]: string };
  dailySafetyIncidents?: { [day: number]: number };
  dailyEquipmentLog?: { [day: number]: string };
  createdDate?: string;
  lastUpdated?: string;
}

export interface DPRDateWiseLogEntry {
  date: string;
  day: number;
  type: 'activity' | 'material';
  itemName: string;
  unit: string;
  quantity: number;
  workersCount?: number;
  staffCount?: number;
  weather?: string;
  notes?: string;
}

export interface DPRParsedExcelData {
  fileName: string;
  detectedMonth?: string;
  detectedProject?: string;
  materials: {
    material: string;
    unit: string;
    openingStock?: number;
    received?: number;
    dailyConsumption: { [day: number]: number };
  }[];
  activities: {
    activity: string;
    unit: string;
    untilPrevMonth?: number;
    targetTotal?: number;
    dailyProgress: { [day: number]: number };
  }[];
  dailyAttendanceWorkers?: { [day: number]: number };
  dailyAttendanceStaff?: { [day: number]: number };
  weatherRemarks?: { [day: number]: string };
  dailyWorkNotes?: { [day: number]: string };
  totalRowsParsed: number;
  recognizedDatesCount: number;
}

export interface LeaveSalarySettlement {
  id: string;
  voucherNumber: string; // e.g. LSS-2026-0001, LSS-2025-0012
  employeeId: string;
  employeeName: string;
  empNo: string;
  qid?: string;
  department: string;
  designation?: string;
  doj: string;
  
  // Dates & Periods
  settlementDate: string; // YYYY-MM-DD (can be earlier historical date e.g. 2025-10-15 or current date)
  recordedAt: string; // ISO date string when entered into system
  leaveStartDate?: string;
  leaveEndDate?: string;
  leaveRequestId?: string;
  
  // Accrual & Balance Ledger
  serviceYearsFormatted?: string;
  totalAccruedDays: number;
  previouslySettledDays: number; // Days settled/taken prior to this settlement
  balanceBeforeSettlement: number;
  settledDays: number; // Number of leave days being settled in this transaction
  balanceAfterSettlement: number; // Remaining leave balance
  
  // Financial Computation (Qatar Labour Law Article 79)
  salaryBasis: 'Gross Salary' | 'Basic Salary' | 'Basic + Housing';
  monthlySalaryAmount: number;
  dailyRate: number; // Monthly / 30
  leaveSalaryAmount: number; // settledDays * dailyRate
  
  // Allowances & Deductions
  ticketAllowanceQAR?: number;
  otherAllowanceQAR?: number;
  deductionsQAR?: number;
  netPayableQAR: number;
  
  // Payment & Audit
  paymentMethod: 'Bank Transfer (WPS/SIF)' | 'Cash Voucher' | 'Cheque' | 'Payroll Addition';
  bankName?: string;
  iban?: string;
  paymentReference?: string; // Cheque #, SIF Batch ID, or Bank Transfer Ref
  status: 'Settled / Paid' | 'Approved / Pending Payment' | 'Draft';
  approvedBy: string;
  preparedBy?: string;
  reviewedBy?: string;
  notes?: string;
  isHistoricalBackdated?: boolean; // True if settlement was recorded for an earlier historical date
}

export interface SystemRestorePoint {
  id: string;
  name: string;
  timestamp: string;
  formattedDate: string;
  tag: 'golden_baseline' | 'manual_backup' | 'pre_update' | 'auto_snapshot';
  notes?: string;
  recordCounts: {
    employees: number;
    attendanceRecords: number;
    payrollAdjustments: number;
    documents: number;
    leaveRequests: number;
    loans: number;
    projects: number;
    clients?: number;
    timesheets?: number;
    monthlyInvoices?: number;
    projectRevenues?: number;
    dailyProgressReports?: number;
    assets: number;
    inventoryItems: number;
    purchaseRequests?: number;
    purchaseOrders: number;
    performanceAppraisals: number;
    pettyCashStatements?: number;
    visaRequisitions?: number;
    finalSettlements?: number;
    separationRequests?: number;
    payrollApprovals?: number;
    vehicles?: number;
    complianceChecks?: number;
    vendors?: number;
    recruitmentCandidates?: number;
    departments?: number;
    fleetServiceRules?: number;
    fleetServiceRecords?: number;
    fleetMaintenanceRecords?: number;
    fleetPartReplacements?: number;
    fleetAccidentCases?: number;
    fleetFines?: number;
    fleetFuelEntries?: number;
    assetTransfers?: number;
    assetDisposals?: number;
    assetAudits?: number;
    assetAuditLines?: number;
  };
  /** Full database snapshot. Kept in memory / cloud only – never in browser storage. */
  data?: any;
  /** Cloud storage of the snapshot (system_restore_point_chunks) */
  chunkCount?: number;
  dataEncoding?: 'gzip-b64' | 'json';
  rawBytes?: number;
}

export interface PettyCashTransaction {
  id: string;
  statementId: string; // e.g. "2026-09"
  date: string; // e.g. "01/08/2026", "02/09/2026", "10/09/2026"
  hoa?: string; // Head of Account (e.g. "Visa Renewal", "Material Purchase", "Opening", "Cash Receipt")
  particulars: string; // Description / narration
  receiptAmount?: number; // Receipt in QAR
  paymentAmount?: number; // Payment in QAR
  balance?: number; // Running balance in QAR
  voucherNo?: string;
  receiptAttachment?: string;
  recordedBy?: string;
  notes?: string;
  createdAt: string;
}

export interface PettyCashMonthlyStatement {
  id: string; // e.g. "2026-09" or "2026-09-hr"
  month: number; // 1-12 (9 for September)
  year: number; // 2026
  periodLabel: string; // "September 2026"
  departmentId?: string; // e.g. "dept-hr"
  department: string; // e.g. "Human Resources", "Operations Division", etc.
  openingBalance: number; // e.g. 929.25
  totalReceipts: number; // e.g. 4000.00
  totalPayments: number; // e.g. 4220.00
  closingBalance: number; // e.g. 709.25
  status: 'Open' | 'Closed' | 'Draft' | 'Pending GM Approval' | 'Pending Finance Approval' | 'Approved' | 'Revision Requested';
  submittedAt?: string;
  submittedBy?: string;
  submissionNotes?: string;
  gmApprovedAt?: string;
  gmApprovedBy?: string;
  gmComments?: string;
  financeApprovedAt?: string;
  financeApprovedBy?: string;
  financeComments?: string;
  revisionNotes?: string;
  closedAt?: string;
  closedBy?: string;
  preparedBy: string; // "Authorized Signatory"
  preparedByDesignation?: string; // "HR Manager"
  approvedBy: string; // "General Manager"
  approverDesignation: string; // "GM Operations"
  assignedUserId?: string; // Assigned department custodian
  assignedUserName?: string;
  assignedApprovers?: Record<string, ApproverRef>;
  notes?: string;
  modifiedAt?: number;
  transactions: PettyCashTransaction[];
}

export interface VisaRenewalItem {
  employeeId: string;
  empNo: string;
  name: string;
  designation: string;
  department: string;
  project: string;
  qid: string;
  passportNo: string;
  expiryDate: string; // ISO date YYYY-MM-DD
  daysRemaining: number;
  renewalFee: number; // in QAR (default standard 1,220 QAR)
  additionalGovtFee?: number; // Fines or typing charges
  totalAmount: number;
  status: 'Pending' | 'Approved' | 'Disbursed' | 'Renewed';
  notes?: string;
}

export interface VisaRenewalRequisition {
  id: string; // e.g. "REQ-VISA-2026-09"
  reqNumber: string; // e.g. "TC/HR-PC/VISA/2026/09" or "TC/HR-PC/VISA/2026/09-10"
  month: number; // Primary/first month (1-12)
  months?: number[]; // Selected multiple months (e.g. [9, 10])
  year: number; // e.g. 2026
  periodLabel: string; // "September 2026" or "Sep - Oct 2026"
  date: string; // "14/09/2026" or YYYY-MM-DD
  toDepartment: string; // "Accounts & Finance Department"
  throughManager: string; // "General Manager" (General Manager)
  throughDesignation: string; // "GM Operations"
  fromDepartment: string; // "HR Department"
  preparedBy: string; // "Authorized Signatory"
  preparedByDesignation: string; // "HR Manager"
  purpose: string;
  items: VisaRenewalItem[];
  totalEmployees: number;
  standardFeePerPerson: number; // default 1,220 QAR
  totalAmount: number; // Total requested in QAR
  status: 'Draft' | 'Submitted to GM' | 'Approved by GM' | 'Disbursed by Accounts' | 'Completed';
  pettyCashVoucherNo?: string;
  disbursedAt?: string;
  disbursedBy?: string;
  disbursementStatementId?: string; // e.g. "2026-09"
  approvedByGM?: string;
  approvedByGMAt?: string;
  completedAt?: string;
  completedBy?: string;
  assignedApprovers?: Record<string, ApproverRef>;
  notes?: string;
  createdAt: string;
}

export type ContractRenewalStatus = 
  | 'Notice Required'
  | '30-Day Notice Served'
  | 'Employee Accepted'
  | 'Submitted to MoL'
  | 'Renewed & Completed';

export interface ContractRenewalRecord {
  id: string;
  employeeId: string;
  empNo: string;
  employeeName: string;
  qid: string;
  qidExpiry: string;
  daysToQidExpiry: number;
  noticeDate: string; // 30-day advance notice date
  sponsor: string;
  isCompanySponsored: boolean;
  currentContractType: ContractType;
  proposedContractType: ContractType;
  proposedDurationYears: number; // 1, 2, 3, or unlimited
  renewalStartDate: string;
  renewalEndDate?: string;
  basicSalary: number;
  housingAllowance: number;
  foodAllowance: number;
  transportAllowance: number;
  otherAllowance: number;
  grossSalary: number;
  status: ContractRenewalStatus;
  letterRefNo?: string;
  letterGeneratedAt?: string;
  noticeServedAt?: string;
  signedDate?: string;
  notes?: string;
}

// ==========================================
// SEPARATION & EXIT WORKFLOW INTERFACES
// ==========================================

export type SeparationType = 'Resignation' | 'Termination';

export type DCFApprovalStage = 
  | 'Site Coordinator / Site Engineer'
  | 'Site In-Charge'
  | 'Project Manager'
  | 'HR Manager'
  | 'General Manager'
  | 'Accounts'
  | 'Completed/Closed';

export type DCFApprovalAction = 
  | 'Submitted'
  | 'Resubmitted'
  | 'Approved'
  | 'Returned'
  | 'Rejected'
  | 'Completed'
  | 'Updated'
  | 'Paid';

export interface DCFApprovalHistoryEntry {
  id: string;
  stage: DCFApprovalStage | string;
  action: DCFApprovalAction;
  roleName: string;
  performedBy: string;
  performedAt: string;
  dateFormatted: string;
  remarks: string;
  previousStage?: string;
  targetStage?: string;
}

export type SeparationWorkflowStatus = 
  | 'Pending Site In-Charge'
  | 'Pending Project Manager'
  | 'Pending HR Manager'
  | 'Pending General Manager'
  | 'Pending Accounts Settlement'
  | 'Completed/Closed'
  | 'Returned'
  | 'Rejected'
  // Backward compatibility
  | 'Submitted'
  | 'Under HR Review'
  | 'Pending Management Approval'
  | 'Clearance In Progress'
  | 'Clearance Completed'
  | 'Settlement Approved'
  | 'Completed'
  | string;

export type DCFDepartment = 'Site' | 'Store/Assets' | 'IT' | 'Accounts' | 'HR';

export type DCFSignOffStatus = 'Pending' | 'Cleared' | 'Hold' | 'Not Applicable';

export interface DCFChecklistItem {
  id: string;
  label: string;
  checked: boolean;
}

export interface DCFSignOffRow {
  department: DCFDepartment;
  departmentLabel: string;
  status: DCFSignOffStatus;
  date?: string; // YYYY-MM-DD
  signatoryName?: string;
  signatoryRole?: string;
  remarks: string;
  checklist?: DCFChecklistItem[];
}

export interface DepartmentalClearanceForm {
  dcfNumber: string; // e.g., "TC/DCF/2026/001"
  generatedDate: string; // YYYY-MM-DD
  employeeId: string;
  empNo: string;
  employeeName: string;
  designation: string;
  department: string;
  project: string;
  lastWorkingDay: string;
  rows: Record<DCFDepartment, DCFSignOffRow>;
  allCleared: boolean;
  clearedDate?: string;
  overallRemarks?: string;
}

export interface SeparationSettlement {
  isLocked: boolean; // Locked until all 5 DCF rows are cleared
  basicSalary: number;
  grossSalary: number;
  serviceDays: number;
  serviceYearsFormatted: string;
  completedYearsDecimal: number;
  
  // Gratuity (Article 54)
  dailyBasicSalary: number;
  gratuityDays: number;
  gratuityAmount: number; // QAR
  
  // Leave Salary (Article 79)
  unutilizedLeaveDays: number;
  leaveSalaryAmount: number; // QAR
  
  // Final Month Salary
  pendingSalaryDays: number;
  pendingSalaryAmount: number; // QAR
  
  // Notice Period / Other Additions
  noticePeriodPay: number; // QAR
  airTicketRepatriation: number; // QAR
  otherAdditions: number; // QAR
  otherAdditionsReason?: string;
  totalGrossSettlement: number; // QAR
  
  // Deductions
  deductionsAdvance: number; // QAR
  deductionsLoan: number; // QAR
  deductionsAssetDamage: number; // QAR
  deductionsOther: number; // QAR
  deductionsOtherReason?: string;
  totalDeductions: number; // QAR
  
  // Final Net Payable
  netPayable: number; // QAR
  
  // Settlement Governance
  settlementStatus: 'Locked' | 'Ready for Review' | 'Approved' | 'Disbursed';
  isPaid?: boolean;
  paidDate?: string;
  paidBy?: string;
  approvedBy?: string;
  approvedDate?: string;
  disbursedBy?: string;
  disbursedDate?: string;
  disbursementMethod?: 'WPS Bank Transfer' | 'Bank Transfer' | 'Cheque' | 'Cash Voucher';
  paymentReference?: string;
  settlementNotes?: string;
  calculationBasisDate?: string; // YYYY-MM-DD As-Of date used for Gratuity Engine calculation (default: Last Working Day)
  isManuallyAdjusted?: boolean; // True if HR manually overrode gratuity or leave encashment figures
}

export interface SeparationRequest {
  id: string; // "sep-..."
  refNo: string; // "TC/SEP/2026/001"
  employeeId: string;
  empNo: string;
  employeeName: string;
  designation: string;
  department: string;
  project: string;
  qid: string;
  doj: string;
  requestType: SeparationType;
  reason: string;
  detailedNotes?: string;
  submissionDate: string; // YYYY-MM-DD
  noticeDate: string; // YYYY-MM-DD
  proposedLastWorkingDay: string; // YYYY-MM-DD
  actualLastWorkingDay?: string; // YYYY-MM-DD
  noticePeriodDays: number;
  waiveNoticePeriod?: boolean;
  status: SeparationWorkflowStatus;

  // 6-Stage Approval Workflow State
  currentApprovalStage?: DCFApprovalStage;
  pendingApproverRole?: string; // 'Site In-Charge', 'Project Manager', 'HR Manager', 'General Manager', 'Accounts', etc.
  approvalHistory?: DCFApprovalHistoryEntry[];
  returnedReason?: string;
  returnedFromStage?: DCFApprovalStage;

  // Step 1: Site Coordinator / Site Engineer Submission
  submittedBy: {
    name: string;
    role: string;
    date: string;
    comments?: string;
  };

  // Step 2: HR Review
  hrReview?: {
    reviewedBy: string;
    date: string;
    status: 'Endorsed' | 'Rejected' | 'Needs Clarification';
    comments: string;
    eosbEligible: boolean;
    leaveBalanceDays: number;
    serviceTenureText: string;
  };

  // Step 3: Management Approval
  managementApproval?: {
    approvedBy: string;
    date: string;
    status: 'Approved' | 'Rejected';
    comments: string;
  };

  // Step 4: Departmental Clearance Form (Auto-generated on Management Approval)
  dcf?: DepartmentalClearanceForm;

  // Step 5: Final Settlement (Locked until DCF allCleared === true)
  settlement?: SeparationSettlement;

  // Finalization & Governance
  completedDate?: string;
  visaTasksCancelled?: boolean;
  cancelledVisaReqIds?: string[];
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;

  // Snapshot Approvers per stage
  assignedApprovers?: Record<string, ApproverRef>;
}

// =========================================================================
// APPROVAL WORKFLOW CONFIGURATION & AUDIT MODELS (PER-COMPANY ENTERPRISE)
// =========================================================================

export interface ApproverRef {
  employeeId: string;
  empNo: string;
  name: string;
  designation: string;
  department?: string;
  email: string;
  signatureUrl?: string;
  stampUrl?: string;
}

export type WorkflowScopeType = 'Global' | 'Project' | 'Department';

export type WorkflowModuleKey = 
  | 'leave'
  | 'appraisal'
  | 'separation'
  | 'payroll'
  | 'pettyCash'
  | 'purchaseOrder'
  | 'visaRenewal'
  | 'careerHistory'
  | 'attendanceRegularization'
  | 'leaveSalarySettlement'
  | 'loan'
  | 'finalSettlement'
  | 'payrollAdjustment'
  | 'assetTransfer'
  | 'assetDisposal'
  | 'accountingJournal'
  | 'journalVoucher'
  | 'accountingPeriodClose'
  | 'accountingOpeningBalance'
  | 'arBadDebtWriteOff'
  | 'supplierPayment'
  | 'accountingBudget';

export interface ApprovalWorkflowConfig {
  id: string;
  tenantId: string;
  moduleKey: WorkflowModuleKey;
  stageKey: string;
  stageLabel: string;
  roleTitle: string; // e.g. "General Manager", "Managing Director", "Project Manager"
  order: number;
  enabled: boolean;
  scopeType: WorkflowScopeType;
  scopeValue?: string; // Project or Department name if scoped
  approver: ApproverRef;
  backupApprover?: ApproverRef;
  notifyByEmail: boolean;
  active: boolean;
  updatedBy?: string;
  updatedAt?: string;
}

export interface ApprovalNotificationLog {
  id: string;
  tenantId: string;
  moduleKey: WorkflowModuleKey;
  recordId: string;
  recordRef?: string;
  stageLabel: string;
  toEmail: string;
  toName: string;
  subject: string;
  status: 'Sent' | 'Failed' | 'Skipped (no email)';
  sentAt: string;
  error?: string;
}

// ============================================================================
// MANPOWER REQUISITION (MRF) & JOB DESCRIPTION GOVERNANCE MODULE
// ============================================================================

export type RequisitionRequestType = 'New Position' | 'Replacement';

export type RequisitionReason =
  | 'New Project Mobilization'
  | 'Promotion'
  | 'Resignation'
  | 'Transfer'
  | 'Termination'
  | 'Non-Performance';

export type RequisitionStatus =
  | 'Draft'
  | 'Submitted'
  | 'HOD Approval'
  | 'HR Review'
  | 'Finance/Budget Approval'
  | 'Management/GM Approval'
  | 'Approved'
  | 'Open for Recruitment'
  | 'Filled/Closed'
  | 'Rejected'
  | 'Returned for Correction'
  | 'Cancelled';

export type RequisitionEmploymentType = 'Permanent' | 'Contract' | 'Temporary';

export type RequisitionPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type ManpowerGradeLevel = 'Grade 1' | 'Grade 2' | 'Grade 3' | 'Grade 4';

export const MANPOWER_GRADE_OPTIONS: {
  grade: ManpowerGradeLevel;
  label: string;
  categoryHint: string;
  minCtcQAR: number;
  maxCtcQAR: number;
}[] = [
  { grade: 'Grade 1', label: 'Grade 1 — Executive & Senior Management', categoryHint: 'Executive', minCtcQAR: 14000, maxCtcQAR: 30000 },
  { grade: 'Grade 2', label: 'Grade 2 — Engineers, Officers & Supervisors', categoryHint: 'Staff', minCtcQAR: 5500, maxCtcQAR: 14000 },
  { grade: 'Grade 3', label: 'Grade 3 — Foremen & Skilled Trades', categoryHint: 'Operations', minCtcQAR: 2800, maxCtcQAR: 5500 },
  { grade: 'Grade 4', label: 'Grade 4 — Site Technicians & General Workers', categoryHint: 'Workers', minCtcQAR: 1500, maxCtcQAR: 2800 }
];

export type MRFApprovalRoleGroup = 'HOD' | 'HR' | 'Finance' | 'Management/GM';

export type MRFDocumentType =
  | 'JD File'
  | 'Resignation Letter'
  | 'Transfer Order'
  | 'Termination Letter'
  | 'Promotion Memo'
  | 'Appraisal / PIP Notice'
  | 'BOQ / Budget Approval'
  | 'Supporting Document';

export interface RequisitionJD {
  id: string;
  requisitionId: string;
  templateId?: string;
  version: number;
  isCurrent: boolean;
  locked: boolean;
  jobTitle: string;
  purposeOfRole: string;
  keyResponsibilities: string;
  reportingLine: string;
  minimumEducation: string;
  preferredCertifications: string;
  minExperienceYears: number;
  maxExperienceYears: number;
  industryExperience: string;
  technicalSkills: string[];
  softSkills: string[];
  jdFileName?: string;
  jdFileUrl?: string;
  jdFileType?: string;
  jdFileSize?: number;
  editedBy: string;
  editedById?: string;
  editedByRole: string;
  editedAt: string;
  changeSummary: string;
}

export interface JDTemplate {
  id: string;
  code: string;
  jobTitle: string;
  department: string;
  gradeLevel: ManpowerGradeLevel | string;
  employmentType: RequisitionEmploymentType;
  purposeOfRole: string;
  keyResponsibilities: string;
  reportingLine: string;
  minimumEducation: string;
  preferredCertifications: string;
  minExperienceYears: number;
  maxExperienceYears: number;
  industryExperience: string;
  technicalSkills: string[];
  softSkills: string[];
  status: 'Approved' | 'Draft' | 'Archived';
  version: number;
  approvedBy?: string;
  approvedAt?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface RequisitionDocument {
  id: string;
  requisitionId: string;
  docType: MRFDocumentType;
  fileName: string;
  fileType: string; // mime or extension
  fileSize: number; // bytes
  fileUrl?: string; // base64 data URL or remote link
  uploadedBy: string;
  uploadedById?: string;
  uploadedAt: string;
  notes?: string;
}

export interface ApprovalMatrixStepConfig {
  stepOrder: number;
  stepKey: 'hod' | 'hr' | 'finance' | 'gm';
  stepLabel: string;
  roleGroup: MRFApprovalRoleGroup;
  enabled: boolean;
  conditionalBudgetRule?: 'Always' | 'NewOrNonBudgetedOnly';
  assignedApproverId?: string;
  assignedApproverName?: string;
  assignedApproverEmail?: string;
  slaHours: number;
  escalationRole: string;
  escalationEmail?: string;
}

export interface ApprovalMatrixRule {
  id: string;
  ruleName: string;
  department: string; // '*' for All Departments or exact dept name
  requestType: 'All' | RequisitionRequestType;
  gradeLevel: 'All' | ManpowerGradeLevel | string;
  priorityOrder: number;
  isActive: boolean;
  skipFinanceForBudgetedReplacement: boolean;
  steps: ApprovalMatrixStepConfig[];
  updatedBy: string;
  updatedAt: string;
}

export interface RequisitionApprovalStep {
  id: string;
  requisitionId: string;
  requisitionNo: string;
  stepOrder: number;
  stepKey: 'hod' | 'hr' | 'finance' | 'gm';
  stepLabel: string;
  roleGroup: MRFApprovalRoleGroup;
  status: 'Queued' | 'Pending' | 'Approved' | 'Rejected' | 'Returned' | 'Skipped';
  assignedApproverId?: string;
  assignedApproverName: string;
  assignedApproverEmail?: string;
  slaHours: number;
  startedAt?: string;
  dueAt?: string;
  escalatedAt?: string;
  escalatedTo?: string;
  reminderCount: number;
  lastReminderAt?: string;
  actedBy?: string;
  actedById?: string;
  actedByRole?: string;
  actedAt?: string;
  comments?: string;
}

export interface RequisitionFieldChange {
  field: string;
  label: string;
  oldValue: string;
  newValue: string;
}

export type RequisitionAuditAction =
  | 'Created Draft'
  | 'Updated Draft'
  | 'Submitted'
  | 'Approved Step'
  | 'Rejected'
  | 'Returned for Correction'
  | 'Resubmitted'
  | 'Cancelled'
  | 'Reminder Sent'
  | 'Escalated SLA'
  | 'HR Grade/Headcount Check'
  | 'JD Updated'
  | 'JD New Version Created'
  | 'Opened for Recruitment'
  | 'Job Posting Created'
  | 'Vacancy Filled'
  | 'Filled/Closed'
  | 'Backfill Linked';

export interface RequisitionAuditLog {
  id: string;
  requisitionId: string;
  requisitionNo: string;
  action: RequisitionAuditAction;
  actorId?: string;
  actorName: string;
  actorRole: string;
  timestamp: string;
  comments?: string;
  fieldChanges?: RequisitionFieldChange[];
}

export interface ManpowerRequisition {
  id: string;
  requisitionNo: string; // MRF-YYYY-0001
  requisitionDate: string; // YYYY-MM-DD
  requestType: RequisitionRequestType;
  reason: RequisitionReason;

  // Common Organization & Requestor Info
  department: string;
  departmentId?: string;
  requestedById: string;
  requestedByName: string;
  requestedByRole?: string;
  reportingManagerId?: string;
  reportingManagerName: string;

  // Position & Commercial Info
  jobTitle: string;
  gradeLevel: ManpowerGradeLevel | string;
  employmentType: RequisitionEmploymentType;
  workLocation: string;
  vacancies: number;
  filledVacancies: number;
  requiredByDate: string; // YYYY-MM-DD
  priority: RequisitionPriority;
  salaryBandMin?: number;
  salaryBandMax?: number;
  budgetedCtcQAR?: number;
  isBudgeted: boolean;

  // Reason-Specific Dynamic Fields
  // 1) New Position -> New Project Mobilization
  projectId?: string;
  projectName?: string;
  mobilizationDate?: string;
  projectDuration?: string;
  budgetBoqReference?: string;

  // 2) Replacement -> Selected strictly from Employee Master
  replacedEmployeeId?: string;
  replacedEmployeeNo?: string;
  replacedEmployeeName?: string;
  replacedEmployeeDesignation?: string;
  replacedEmployeeDepartment?: string;
  replacedBackfilled?: boolean;
  replacedBackfilledAt?: string;

  // Reason: Resignation
  resignationDate?: string;
  lastWorkingDay?: string;

  // Reason: Promotion
  newPosition?: string;
  promotionEffectiveDate?: string;

  // Reason: Transfer
  transferredToDepartment?: string;
  transferredToLocation?: string;
  transferEffectiveDate?: string;

  // Reason: Termination
  terminationDate?: string;
  hrApprovalReference?: string;

  // Reason: Non-Performance
  appraisalPipReference?: string;
  separationDate?: string;

  // Linked JD & Recruitment Tracking
  currentJdId?: string;
  currentJdVersion: number;
  jdLocked: boolean;
  /** Snapshot summary fields stored on MRF for list filtering, API/Firestore rule verification */
  jdSummaryLength?: number;
  jdFileName?: string;
  minExperienceYears?: number;
  maxExperienceYears?: number;
  technicalSkillsCount?: number;

  // Workflow Status
  status: RequisitionStatus;
  currentStepKey?: 'hod' | 'hr' | 'finance' | 'gm' | null;
  currentApproverRole?: MRFApprovalRoleGroup | null;
  currentStepDueAt?: string;
  matrixRuleId?: string;
  headcountChecked?: boolean;
  headcountCheckNotes?: string;
  businessJustification?: string;

  // Linked Downstream Entities
  linkedJobPostingIds?: string[];
  hiredEmployeeIds?: string[];

  requestedByEmail?: string;
  returnedReason?: string;
  rejectionReason?: string;
  cancellationReason?: string;
  notes?: string;
  rejectedAt?: string;
  cancelledAt?: string;
  submittedAt?: string;
  approvedAt?: string;
  openedForRecruitmentAt?: string;
  closedAt?: string;
  createdAt: string;
  updatedAt: string;
  updatedBy?: string;
}

export interface RequisitionInAppNotification {
  id: string;
  requisitionId: string;
  requisitionNo: string;
  title: string;
  message: string;
  eventType: 'submit' | 'approve' | 'reject' | 'return' | 'escalate' | 'final_approved' | 'reminder';
  targetRoles: string[];
  targetDepartment?: string;
  createdAt: string;
  readByUserIds: string[];
}

// =====================================================================
// FLEET MANAGEMENT SUITE (7 Dedicated Firestore Collections)
// =====================================================================

export interface FleetAttachment {
  id: string;
  name: string;
  dataUrl: string;
  type: string;
  sizeBytes?: number;
  uploadedAt?: string;
}

export interface FleetServiceRule {
  id: string;
  vehicleId: string;
  ruleName: string; // e.g., Engine Oil + Filter, Tyre Rotation, Brake Check
  category: 'Engine Oil' | 'Tyre Rotation' | 'Brake Check' | 'AC Service' | 'Battery Check' | 'Transmission' | 'Coolant' | 'General Inspection' | 'Other';
  intervalKm?: number;
  intervalMonths?: number;
  dueSoonKmThreshold?: number; // Default 500 km
  dueSoonDaysThreshold?: number; // Default 14 days
  lastServiceDate?: string;
  lastServiceOdometerKm?: number;
  nextDueDate?: string;
  nextDueOdometerKm?: number;
  isActive: boolean;
  notes?: string;
  isSample?: boolean;
  attachments?: FleetAttachment[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface FleetServiceRecord {
  id: string;
  vehicleId: string;
  ruleId?: string;
  accidentCaseId?: string;
  serviceNumber?: string; // e.g. SRV-2026-0001
  serviceType: 'Preventive' | 'Corrective' | 'Breakdown' | 'Inspection';
  status: 'Scheduled' | 'In Workshop' | 'Completed' | 'Cancelled';
  requestedBy: string;
  requestedById?: string;
  workshopVendor: string;
  scheduledDate: string;
  inDate?: string;
  outDate?: string;
  odometerInKm?: number;
  odometerOutKm?: number;
  downtimeDays?: number;
  workDescription: string;
  labourCostQAR: number;
  partsCostQAR: number;
  vatQAR: number;
  totalCostQAR: number;
  invoiceNumber?: string;
  approvedBy?: string;
  previousVehicleStatus?: CompanyAsset['status'];
  notes?: string;
  isSample?: boolean;
  attachments?: FleetAttachment[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface FleetMaintenanceRecord {
  id: string;
  vehicleId: string;
  serviceRecordId?: string;
  accidentCaseId?: string;
  date: string;
  maintenanceType: 'Preventive' | 'Repair' | 'Breakdown' | 'Bodywork' | 'Electrical' | 'AC / Cooling' | 'Tyres & Alignment' | 'Inspection' | 'Other';
  description: string;
  odometerKm: number;
  vendor: string;
  costQAR: number;
  warrantyCovered: boolean;
  warrantyNotes?: string;
  invoiceNumber?: string;
  notes?: string;
  isSample?: boolean;
  attachments?: FleetAttachment[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export type FleetPartCategory =
  | 'Engine'
  | 'Brakes'
  | 'Tyres'
  | 'Battery'
  | 'Suspension'
  | 'Electrical'
  | 'AC'
  | 'Body'
  | 'Filters'
  | 'Fluids'
  | 'Other';

export type FleetPositionSlot = 'FL' | 'FR' | 'RL' | 'RR' | 'Spare' | 'Engine Bay' | 'N/A';

export interface FleetPartReplacement {
  id: string;
  vehicleId: string;
  partName: string;
  category: FleetPartCategory;
  partNumber?: string;
  brand?: string;
  supplier?: string;
  quantity: number;
  unitCostQAR: number;
  totalCostQAR: number;
  replacementDate: string;
  odometerKm: number;
  warrantyMonths?: number;
  warrantyKm?: number;
  warrantyExpiryDate?: string;
  warrantyExpiryKm?: number;
  reason: 'wear' | 'failure' | 'accident' | 'scheduled';
  linkedServiceId?: string;
  oldPartDisposalNote?: string;
  // Tyre & Battery tracker fields
  position?: FleetPositionSlot;
  expectedLifeKm?: number;
  expectedLifeMonths?: number;
  // Optional Inventory stock link
  inventoryItemId?: string;
  inventoryItemCode?: string;
  deductedFromStock?: boolean;
  notes?: string;
  isSample?: boolean;
  attachments?: FleetAttachment[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface FleetAccidentCase {
  id: string;
  caseNumber: string; // Auto ACC-YYYY-####
  vehicleId: string;
  driverEmployeeId?: string;
  driverEmpNo?: string;
  driverName: string;
  dateTime: string; // YYYY-MM-DDTHH:mm or YYYY-MM-DD HH:mm
  location: string;
  project?: string;
  description: string;
  severity: 'Minor' | 'Moderate' | 'Major' | 'Total loss';
  injuries: boolean;
  injuryDetails?: string;
  thirdPartyInvolved: boolean;
  thirdPartyDetails?: string;
  policeReportNo?: string; // Qatar MOI traffic report #
  atFault: 'Yes' | 'No' | 'Under investigation';
  insuranceClaimNo?: string;
  claimStatus: 'Not filed' | 'Filed' | 'Approved' | 'Rejected' | 'Settled';
  estimatedDamageQAR: number;
  actualRepairCostQAR: number;
  insuranceRecoveryQAR: number;
  deductibleQAR: number;
  recoverableFromDriverQAR: number;
  linkedServiceId?: string;
  previousVehicleStatus?: CompanyAsset['status'];
  status: 'Reported' | 'Under Investigation' | 'Repair In Progress' | 'Closed';
  notes?: string;
  isSample?: boolean;
  attachments?: FleetAttachment[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface FleetFine {
  id: string;
  vehicleId: string;
  driverEmployeeId?: string;
  driverEmpNo?: string;
  driverName: string;
  date: string;
  violation: string;
  fineNumber: string;
  authority?: string; // e.g. Qatar MOI / Traffic Dept / Ashghal / Salik
  fineType?: 'Traffic Fine' | 'Toll / Gate Fee' | 'Parking' | 'Overload / Permit' | 'Other';
  amountQAR: number;
  paid: boolean;
  paymentDate?: string;
  paidBy?: string;
  deductFromSalaryFlag: boolean; // Log-only flag; never auto-changes payroll
  notes?: string;
  isSample?: boolean;
  attachments?: FleetAttachment[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface FleetFuelEntry {
  id: string;
  vehicleId: string;
  driverEmployeeId?: string;
  driverEmpNo?: string;
  driverName: string;
  date: string;
  litres: number;
  pricePerLitreQAR: number;
  totalQAR: number;
  odometerKm: number;
  previousOdometerKm?: number;
  kmPerLitre?: number;
  costPerKmQAR?: number;
  station?: string; // Woqod, Al Meera, Site Tank, etc.
  fuelCardNo?: string;
  odometerAnomaly?: boolean; // Backward odometer flag
  abnormalConsumptionFlag?: boolean; // Outliers vs expected efficiency
  anomalyNote?: string;
  notes?: string;
  isSample?: boolean;
  attachments?: FleetAttachment[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface FleetAlertsSummary {
  overdueServices: number;
  dueSoonServices: number;
  expiredDocs: number;
  expiringDocs30: number;
  expiringDocs60: number;
  warrantyExpiring: number;
  tyreBatteryDue: number;
  unpaidFinesCount: number;
  unpaidFinesQAR: number;
  openAccidentsCount: number;
  fuelAnomaliesCount: number;
  totalActionableAlerts: number;
}

// ============================================================================
// ASSETS & INVENTORY PROTOCOL, TRANSFERS, DISPOSALS & PHYSICAL AUDITS
// ============================================================================

export type AssetRegisterSection = 'vehicles' | 'office' | 'it' | 'tools';

export interface AssetWorkflowStageRecord {
  stageKey: string;
  stageLabel: string;
  approverName?: string;
  approverEmployeeId?: string;
  status: 'Pending' | 'Approved' | 'Rejected' | 'Skipped';
  actedBy?: string;
  actedAt?: string;
  comments?: string;
}

export interface AssetTransferRequest {
  id: string;
  transferNumber: string;
  assetId: string;
  assetCode: string;
  assetName: string;
  assetCategory: string;
  serialNumber?: string;
  plateNumber?: string;
  requestType: 'Issue' | 'Transfer' | 'Location Change';
  fromLocation?: string;
  fromCustodianId?: string;
  fromCustodianName?: string;
  fromCustodianEmpNo?: string;
  fromCurrentUserId?: string;
  fromCurrentUserName?: string;
  fromDepartment?: string;
  fromProject?: string;
  toLocation: string;
  toCustodianId: string;
  toCustodianName: string;
  toCustodianEmpNo: string;
  toCurrentUserId?: string;
  toCurrentUserName?: string;
  toCurrentUserEmpNo?: string;
  toDepartment?: string;
  toProject?: string;
  toCostCenter?: string;
  transferDate: string;
  expectedReturnDate?: string;
  condition?: CompanyAsset['condition'];
  accessoriesIncluded?: string;
  reason: string;
  requestedById: string;
  requestedByName: string;
  status:
    | 'Pending Current Custodian'
    | 'Pending Department Head'
    | 'Pending GM Approval'
    | 'Approved'
    | 'Rejected'
    | 'Cancelled';
  currentStageIndex: number;
  stages: AssetWorkflowStageRecord[];
  createdAt: string;
  updatedAt: string;
}

export type AssetDisposalReason = 'Sold' | 'Scrapped' | 'Lost' | 'Stolen' | 'Donated' | 'Obsolete';

export interface AssetDisposalRequest {
  id: string;
  disposalNumber: string;
  assetId: string;
  assetCode: string;
  assetName: string;
  assetCategory: string;
  serialNumber?: string;
  plateNumber?: string;
  purchaseValueQAR: number;
  bookValueQAR: number;
  reason: AssetDisposalReason;
  saleValueQAR: number;
  disposalDate: string;
  buyerOrRecipient?: string;
  notes: string;
  attachments?: AssetAttachmentItem[];
  requestedById: string;
  requestedByName: string;
  status:
    | 'Pending GM Approval'
    | 'Pending Accounts Verification'
    | 'Approved'
    | 'Rejected'
    | 'Cancelled';
  currentStageIndex: number;
  stages: AssetWorkflowStageRecord[];
  approvedBy?: string;
  approvedDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AssetAuditSession {
  id: string;
  auditNumber: string;
  title: string;
  cycleName: string;
  scopeType: 'Full Register' | 'Location' | 'Department' | 'Project' | 'Category';
  scopeValue: string;
  scheduledDate: string;
  startedAt: string;
  completedAt?: string;
  auditorId: string;
  auditorName: string;
  status: 'In Progress' | 'Completed' | 'Closed';
  totalExpected: number;
  foundCount: number;
  missingCount: number;
  damagedCount: number;
  wrongLocationCount: number;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AssetAuditLine {
  id: string;
  auditId: string;
  assetId: string;
  assetCode: string;
  assetName: string;
  assetCategory: string;
  serialNumber?: string;
  expectedLocation: string;
  expectedCustodian: string;
  result: 'Pending' | 'Found' | 'Missing' | 'Damaged' | 'Wrong Location';
  actualLocation?: string;
  notes?: string;
  photoDataUrl?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  updatedAt?: string;
}

export interface AssetSopSections {
  purpose: string;
  scope: string;
  responsibilities: string;
  lifecycleProcedure: string;
  referenceForms: string;
}

export interface AssetProtocolSettings {
  id: string; // 'default'
  savedLocations: string[];
  subCategoriesBySection: Record<AssetRegisterSection, string[]>;
  tagPrefixes: Record<AssetRegisterSection, string>;
  auditCycleDays: number;
  requireTransferApproval: boolean;
  sopSections: AssetSopSections;
  updatedAt?: string;
  updatedBy?: string;
}


