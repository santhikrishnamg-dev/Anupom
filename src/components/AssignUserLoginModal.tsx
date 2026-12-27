import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useHR } from '../context/HRContext';
import { 
  Employee, 
  UserRole, 
  ModuleAccessLevel,
  SYSTEM_MODULES, 
  DEFAULT_ROLE_MODULES, 
  DEFAULT_ROLE_ACCESS_LEVELS,
  SALARY_CONFIDENTIAL_MODULE_IDS,
  canViewSalary as isNativeSalaryRole, 
  SystemModulePermission 
} from '../types';
import { 
  ShieldCheck, 
  Key, 
  Lock, 
  Unlock, 
  UserCheck, 
  Users, 
  CheckCircle2, 
  AlertCircle, 
  X, 
  Eye, 
  EyeOff, 
  Copy, 
  Check, 
  LogIn, 
  Printer, 
  RefreshCw, 
  Sparkles, 
  AtSign,
  User,
  Shield,
  FileText,
  Search,
  CheckSquare,
  Square,
  Layers,
  Sliders,
  AlertTriangle,
  FolderTree,
  Building2,
  DollarSign,
  Mail,
  Send,
  Loader2
} from 'lucide-react';
import {
  generateEmployeePassword,
  generateSecureCredentialPassword,
  escapeHtml,
  DEFAULT_EMPLOYEE_PASSWORD
} from '../utils/passwordUtils';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

interface AssignUserLoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee: Employee | null;
  onSuccess?: (msg: string, updatedData?: Partial<Employee>) => void;
}

const ALL_ROLES: { 
  role: UserRole; 
  title: string; 
  description: string; 
  badgeColor: string;
  pillColor: string;
}[] = [
  {
    role: 'Super Admin',
    title: 'Full System & Fast-Track Overrides',
    description: 'Complete unrestricted access: workforce directory, system credentials, payroll locks, master overrides, and executive approvals.',
    badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
    pillColor: 'border-purple-500/50 bg-purple-950/40 text-purple-200'
  },
  {
    role: 'Admin',
    title: 'Admin',
    description: 'Operations, Workforce, Settings & External User provisioning. Restricted from Confidential Payroll/Salaries, Data Studio DB, SMTP, and RBAC Matrix.',
    badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
    pillColor: 'border-cyan-500/50 bg-cyan-950/40 text-cyan-200'
  },
  {
    role: 'General Manager',
    title: 'Executive Signatory & Leave Final Approval',
    description: 'Final executive authorization for worker and staff leave applications, EOSB settlements, and high-value purchase orders.',
    badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
    pillColor: 'border-rose-500/50 bg-rose-950/40 text-rose-200'
  },
  {
    role: 'HR Admin',
    title: 'HR Manager & Article 79 Compliance',
    description: 'Full workforce records management, Article 79 statutory leave balance audits, document renewals, warning letters, and contracts.',
    badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
    pillColor: 'border-blue-500/50 bg-blue-950/40 text-blue-200'
  },
  {
    role: 'Finance/Payroll Officer',
    title: 'Payroll, WPS & Gratuity Audits',
    description: 'Processes monthly salary sheets, Qatar Central Bank WPS SIF files, loans & advance deductions, petty cash, and gratuity calculations.',
    badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    pillColor: 'border-emerald-500/50 bg-emerald-950/40 text-emerald-200'
  },
  {
    role: 'Project Manager',
    title: 'Project Review & Staff Leaves',
    description: 'First review of site staff leaves and secondary review of worker leaves forwarded by Project Engineers for site clearance.',
    badgeColor: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
    pillColor: 'border-amber-500/50 bg-amber-950/40 text-amber-200'
  },
  {
    role: 'Project Engineer',
    title: 'Site Manpower Review & Forwarding',
    description: 'Performs on-site manpower checks and forwards site worker leave requests to the Project Manager.',
    badgeColor: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40',
    pillColor: 'border-cyan-500/50 bg-cyan-950/40 text-cyan-200'
  },
  {
    role: 'Department Manager',
    title: 'Department Team Leave Approvals',
    description: 'Departmental line manager authority for approving team member leaves and reviewing team attendance.',
    badgeColor: 'bg-orange-500/20 text-orange-300 border-orange-500/40',
    pillColor: 'border-orange-500/50 bg-orange-950/40 text-orange-200'
  },
  {
    role: 'Site In-Charge',
    title: 'Site Operations & Manpower Muster',
    description: 'Oversees site attendance, daily manpower allocation, site tool requisitions and clearance sign-offs.',
    badgeColor: 'bg-teal-500/20 text-teal-300 border-teal-500/40',
    pillColor: 'border-teal-500/50 bg-teal-950/40 text-teal-200'
  },
  {
    role: 'Accounts',
    title: 'Financial Vouchers & Invoicing',
    description: 'Manages petty cash statements, financial closure balances, visa renewal fees, and vendor invoice settlements.',
    badgeColor: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40',
    pillColor: 'border-indigo-500/50 bg-indigo-950/40 text-indigo-200'
  },
  {
    role: 'Employee',
    title: 'Self-Service Employee Portal',
    description: 'Self-service portal for worker & staff leave applications, payslip downloads, ID badge viewing, and personal document tracking.',
    badgeColor: 'bg-slate-700/50 text-slate-300 border-slate-600',
    pillColor: 'border-slate-700 bg-slate-900 text-slate-200'
  }
];

export const AssignUserLoginModal: React.FC<AssignUserLoginModalProps> = ({
  isOpen,
  onClose,
  employee,
  onSuccess
}) => {
  const { 
    employees,
    externalUsers,
    company, 
    currentUser, 
    currentRole,
    assignUserCredentials,
    sendEmployeeCredentialsEmail,
    loginAsEmployee,
    roleModulePermissions,
    updateRoleModulePermissions,
    roleModuleAccessLevels,
    updateRoleModuleAccessLevels,
    roleSalaryUnlocks,
    updateRoleSalaryUnlocks,
    canViewSalary
  } = useHR();

  const isSuperAdmin = currentRole === 'Super Admin';
  const canManageCredentials = currentRole === 'Super Admin' || currentRole === 'Admin' || currentRole === 'HR Admin';

  const isEditingSelf = Boolean(
    currentUser && employee && (currentUser.id === employee.id || currentUser.empNo === employee.empNo)
  );

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState(DEFAULT_EMPLOYEE_PASSWORD);
  const [selectedRole, setSelectedRole] = useState<UserRole>('Employee');
  const [loginEnabled, setLoginEnabled] = useState(true);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [notification, setNotification] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [showPrintSlip, setShowPrintSlip] = useState(false);
  const [copySuccessMemo, setCopySuccessMemo] = useState(false);
  const [isSendingEmail, setIsSendingEmail] = useState(false);

  // Module permissions state: Map of role to array of enabled module IDs
  const [roleModulesMap, setRoleModulesMap] = useState<Record<UserRole, string[]>>(() => {
    return { ...DEFAULT_ROLE_MODULES, ...(roleModulePermissions || {}) };
  });
  const [roleUnlocksMap, setRoleUnlocksMap] = useState<Partial<Record<UserRole, string[]>>>(() => ({
    ...(roleSalaryUnlocks || {})
  }));

  // Active role tab for configuring module visibility
  const [activeRoleTab, setActiveRoleTab] = useState<UserRole>('Employee');

  // Option to apply changes role-wide
  const [syncToRoleDefaults, setSyncToRoleDefaults] = useState(true);

  // Search filter inside module visibility section
  const [moduleSearch, setModuleSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');

  // Escape key closes modal
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // Keep initialized when employee changes or modal opens
  useEffect(() => {
    if (employee) {
      const defaultUser = employee.username || employee.empNo.toLowerCase();
      setUsername(defaultUser);
      setPassword(employee.loginPassword || generateEmployeePassword(employee.name, employee.empNo));
      const empRole = employee.role || 'Employee';
      setSelectedRole(empRole);
      setActiveRoleTab(empRole);
      setLoginEnabled(employee.loginEnabled !== false);
      setMustChangePassword(Boolean(employee.mustChangePassword));
      setNotification(null);
      setErrorBanner(null);
      setShowPrintSlip(false);
      setCopySuccessMemo(false);

      // Initialize role modules map, honoring existing custom allowedModules if present
      const baseMap = { ...DEFAULT_ROLE_MODULES, ...(roleModulePermissions || {}) };
      if (employee.allowedModules && employee.allowedModules.length > 0) {
        baseMap[empRole] = employee.allowedModules;
      }
      setRoleModulesMap(baseMap);
      setRoleUnlocksMap({ ...(roleSalaryUnlocks || {}) });
    }
  }, [employee, roleModulePermissions, roleSalaryUnlocks]);

  // Check if chosen username is already taken by another employee or external user
  const isUsernameTaken = useMemo(() => {
    if (!employee || !username.trim()) return false;
    const clean = username.trim().toLowerCase().replace(/^@/, '');
    const takenByEmp = employees.some(e => e.id !== employee.id && (
      (e.username && e.username.toLowerCase().replace(/^@/, '') === clean) ||
      e.empNo.toLowerCase() === clean
    ));
    const takenByExt = (externalUsers || []).some(u => (u.username || '').toLowerCase().replace(/^@/, '') === clean);
    return takenByEmp || takenByExt;
  }, [employee, username, employees, externalUsers]);

  // Categories for module filtering
  const categories: string[] = ['All', 'Overview', 'Human Resources & Workforce', 'Payroll & Benefits', 'Inventory & Procurement', 'Procurement & Supply Chain', 'Finance & Accounts', 'Vehicle Management', 'Compliance & Legal', 'Reports & Admin'];

  // Filter modules based on search and category (hook must be called unconditionally)
  const filteredModules = useMemo(() => {
    return SYSTEM_MODULES.filter(mod => {
      if (selectedCategory !== 'All' && mod.category !== selectedCategory) {
        return false;
      }
      if (moduleSearch.trim()) {
        const query = moduleSearch.toLowerCase();
        return mod.label.toLowerCase().includes(query) || 
               mod.description.toLowerCase().includes(query) ||
               mod.id.toLowerCase().includes(query);
      }
      return true;
    });
  }, [selectedCategory, moduleSearch]);

  const handleCopy = (text: string, fieldName: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleCopyAllCredentials = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const compTitle = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
    const memo = `${compTitle.toUpperCase()} - EMPLOYEE LOGIN CREDENTIALS
--------------------------------------------------
Company: ${compTitle} (Doha, Qatar)
Employee: ${employee.name} (Emp ID: ${employee.empNo})
System Role: ${selectedRole}
Visible Modules: ${(roleModulesMap[selectedRole] || []).length} ERP Modules Enabled
Portal URL: ${origin}
--------------------------------------------------
LOGIN USERNAME : ${username.trim().toLowerCase() || employee.empNo}
PASSWORD       : ${password.trim() || DEFAULT_EMPLOYEE_PASSWORD}
ACCESS STATUS  : ${loginEnabled ? 'ACTIVE / ENABLED' : 'LOCKED / SUSPENDED'}
--------------------------------------------------
Note: Sign in at the portal with your assigned Username and Password.`;

    navigator.clipboard?.writeText(memo);
    setCopySuccessMemo(true);
    setTimeout(() => setCopySuccessMemo(false), 2500);
  };

  const handleResetToDefault = () => {
    setPassword(employee ? generateEmployeePassword(employee.name, employee.empNo) : DEFAULT_EMPLOYEE_PASSWORD);
    setNotification('Password set to 12-character default with capital first letter. Click Save to commit.');
  };

  const handleGenerateSecurePassword = () => {
    const newPass = generateSecureCredentialPassword();
    setPassword(newPass);
    setMustChangePassword(true);
    setNotification(`Generated secure temporary password "${newPass}". Click Save to commit.`);
  };

  const handleApplyUsernamePreset = (val: string) => {
    setUsername(val.toLowerCase().trim().replace(/\s+/g, ''));
    setNotification(`Username set to "${val.toLowerCase().trim().replace(/\s+/g, '')}".`);
  };

  const handleSelectRole = (newRole: UserRole) => {
    if (!isSuperAdmin || isEditingSelf) return;
    setSelectedRole(newRole);
    setActiveRoleTab(newRole);
  };

  const isConfidentialUnlockedForRole = (r: UserRole, modId: string) => {
    if (isNativeSalaryRole(r)) return true;
    return (roleUnlocksMap[r] || []).includes(modId);
  };

  const handleUnlockConfidentialInModal = (r: UserRole, modId: string) => {
    if (currentRole !== 'Super Admin') return;
    setRoleUnlocksMap(prev => ({
      ...prev,
      [r]: Array.from(new Set([...(prev[r] || []), modId]))
    }));
    setRoleModulesMap(prev => {
      const cur = prev[r] || DEFAULT_ROLE_MODULES[r] || [];
      return cur.includes(modId) ? prev : { ...prev, [r]: [...cur, modId] };
    });
  };

  const handleRelockConfidentialInModal = (r: UserRole, modId: string) => {
    if (currentRole !== 'Super Admin') return;
    setRoleUnlocksMap(prev => ({
      ...prev,
      [r]: (prev[r] || []).filter(id => id !== modId)
    }));
    setRoleModulesMap(prev => ({
      ...prev,
      [r]: (prev[r] || []).filter(id => id !== modId)
    }));
  };

  // Toggle single module for specified role (Super Admin only)
  const handleToggleModule = (role: UserRole, moduleId: string) => {
    if (!isSuperAdmin) return;
    const modDef = SYSTEM_MODULES.find(m => m.id === moduleId);
    if ((modDef?.isSalaryConfidential || SALARY_CONFIDENTIAL_MODULE_IDS.has(moduleId)) && !isConfidentialUnlockedForRole(role, moduleId)) {
      return;
    }
    setRoleModulesMap(prev => {
      const currentList = prev[role] || DEFAULT_ROLE_MODULES[role] || [];
      const exists = currentList.includes(moduleId);
      const updated = exists 
        ? currentList.filter(id => id !== moduleId) 
        : [...currentList, moduleId];
      return {
        ...prev,
        [role]: updated
      };
    });
  };

  // Select all modules for specified role
  const handleSelectAllForRole = (role: UserRole) => {
    if (!isSuperAdmin) return;
    const allowedIds = SYSTEM_MODULES
      .filter(m => !m.isSalaryConfidential || isConfidentialUnlockedForRole(role, m.id))
      .map(m => m.id);
    setRoleModulesMap(prev => ({
      ...prev,
      [role]: allowedIds
    }));
    setNotification(`Ticked ${allowedIds.length} unlocked ERP modules for System Role: "${role}".`);
  };

  // Deselect all modules for specified role
  const handleDeselectAllForRole = (role: UserRole) => {
    if (!isSuperAdmin) return;
    setRoleModulesMap(prev => ({
      ...prev,
      [role]: []
    }));
    setNotification(`Unticked all modules for System Role: "${role}".`);
  };

  // Reset to default role modules
  const handleResetToRoleDefault = (role: UserRole) => {
    if (!isSuperAdmin) return;
    const defaults = DEFAULT_ROLE_MODULES[role] || ['dashboard', 'leaves'];
    setRoleModulesMap(prev => ({
      ...prev,
      [role]: [...defaults]
    }));
    setRoleUnlocksMap(prev => ({
      ...prev,
      [role]: []
    }));
    setNotification(`Reset modules & salary locks for "${role}" to standard Qatar Labour Law defaults.`);
  };

  const printOfficialCredentialSlip = () => {
    if (!employee) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const assignedUser = username.trim().toLowerCase().replace(/^@/, '') || employee.empNo.toLowerCase();
    const assignedPass = password.trim() || DEFAULT_EMPLOYEE_PASSWORD;
    const issuedDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const issuedBy = currentUser?.name || currentRole || 'HR Administration';

    const slipHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Credential Slip - ${escapeHtml(employee.empNo)}</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 28px; }
    .card { max-width: 640px; margin: 0 auto; border: 2px solid #0f172a; border-radius: 10px; padding: 24px; }
    .header { border-bottom: 3px solid #8B1D24; padding-bottom: 12px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-start; }
    .company { font-size: 17px; font-weight: 800; color: #0f172a; margin: 0; }
    .sub { font-size: 11px; color: #475569; margin: 4px 0 0; }
    .badge { font-size: 10px; font-weight: 700; text-transform: uppercase; background: #fef2f2; color: #8B1D24; border: 1px solid #fecaca; padding: 4px 8px; border-radius: 4px; }
    table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 12px; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #e2e8f0; }
    th { width: 38%; color: #475569; font-weight: 700; background: #f8fafc; }
    .cred-box { background: #f8fafc; border: 1px dashed #334155; border-radius: 8px; padding: 14px; margin: 16px 0; }
    .cred-val { font-family: 'Courier New', monospace; font-size: 15px; font-weight: 800; color: #0f172a; }
    .notice { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; padding: 10px 12px; border-radius: 6px; font-size: 11px; line-height: 1.5; }
    .sig { margin-top: 26px; display: flex; justify-content: space-between; font-size: 11px; color: #475569; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div>
        <h1 class="company">${escapeHtml(company.name || 'Anupom Trading & Contracting Company')}</h1>
        <p class="sub">Official Employee Portal Login Credential Slip • Doha, Qatar</p>
      </div>
      <span class="badge">Confidential</span>
    </div>
    <table>
      <tr><th>Employee Name</th><td><strong>${escapeHtml(employee.name)}</strong></td></tr>
      <tr><th>Employee ID</th><td>${escapeHtml(employee.empNo)}</td></tr>
      <tr><th>Department / Designation</th><td>${escapeHtml(employee.department)} — ${escapeHtml(employee.designation)}</td></tr>
      <tr><th>System Access Role</th><td>${escapeHtml(isSuperAdmin ? selectedRole : (employee.role || 'Employee'))}</td></tr>
      <tr><th>Portal URL</th><td>${escapeHtml(origin)}</td></tr>
    </table>
    <div class="cred-box">
      <div style="margin-bottom:8px;"><strong>Login ID (Username):</strong> <span class="cred-val">${escapeHtml(assignedUser)}</span></div>
      <div><strong>Issued Password:</strong> <span class="cred-val">${escapeHtml(assignedPass)}</span></div>
      ${mustChangePassword ? '<div style="margin-top:8px;color:#b45309;font-size:11px;font-weight:700;">Status: Temporary password — please change immediately upon first login.</div>' : ''}
    </div>
    <div class="notice">
      Keep these credentials strictly confidential. Sign in at the Portal URL above using your Login ID and Password.
      ${mustChangePassword ? 'After signing in, open Overview → Account Security to set a private password.' : ''}
    </div>
    <div class="sig">
      <div>Issued By: <strong>${escapeHtml(issuedBy)}</strong><br/>Date: ${escapeHtml(issuedDate)}</div>
      <div style="text-align:right;">Employee Signature:<br/>___________________________</div>
    </div>
  </div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(slipHtml);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => document.body.removeChild(iframe), 1000);
      }, 150);
    } else {
      document.body.removeChild(iframe);
    }
  };

  const handleEmailCredentials = async () => {
    if (!employee || !canManageCredentials) return;
    if (!employee.email || !employee.email.includes('@')) {
      setErrorBanner(`No valid email address is recorded for ${employee.name}. Print or copy the credential slip instead.`);
      return;
    }
    setErrorBanner(null);
    setNotification(null);
    setIsSendingEmail(true);
    const trimmedPass = password.trim() || (employee ? generateEmployeePassword(employee.name, employee.empNo) : DEFAULT_EMPLOYEE_PASSWORD);
    const res = await sendEmployeeCredentialsEmail(employee.id, undefined, trimmedPass);
    setIsSendingEmail(false);
    if (res.success) {
      setNotification(`✓ ${res.message}`);
    } else {
      setErrorBanner(res.message);
    }
  };

  const handleSave = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!employee) return;
    setErrorBanner(null);

    if (!canManageCredentials) {
      setErrorBanner('Security Policy Violation: Only Super Admin, Admin, or HR Admin can issue employee login credentials.');
      return;
    }

    if (isUsernameTaken) {
      setErrorBanner(`Username "@${username.trim().toLowerCase()}" is already assigned to another user. Choose a unique Login ID.`);
      return;
    }

    const trimmedUser = username.trim().toLowerCase().replace(/^@/, '') || employee.empNo.toLowerCase();
    const trimmedPass = password.trim() || (employee ? generateEmployeePassword(employee.name, employee.empNo) : DEFAULT_EMPLOYEE_PASSWORD);
    if (trimmedPass.length < 6) {
      setErrorBanner('Password must be at least 6 characters long.');
      return;
    }

    const targetRole: UserRole =
      isSuperAdmin && !isEditingSelf
        ? selectedRole
        : (employee.role || 'Employee');

    if (isEditingSelf && isSuperAdmin && selectedRole !== employee.role) {
      setErrorBanner('Security Policy Violation: Users can never edit their own role.');
      return;
    }

    const chosenModules = isSuperAdmin
      ? (roleModulesMap[targetRole] || DEFAULT_ROLE_MODULES[targetRole] || [])
      : (employee.allowedModules || DEFAULT_ROLE_MODULES[targetRole] || []);

    // 1. Assign credentials to employee
    assignUserCredentials(employee.id, {
      username: trimmedUser,
      password: trimmedPass,
      role: targetRole,
      loginEnabled,
      mustChangePassword,
      allowedModules: isSuperAdmin ? chosenModules : undefined
    });

    // 2. Role-level RBAC matrix updates remain strictly Super Admin only
    if (isSuperAdmin) {
      Object.keys(roleModulesMap).forEach(r => {
        const roleKey = r as UserRole;
        const unlockedList = roleUnlocksMap[roleKey] || [];
        updateRoleSalaryUnlocks(roleKey, unlockedList);
        if (roleModulesMap[roleKey]) {
          updateRoleModulePermissions(roleKey, roleModulesMap[roleKey]);
          const currentLevels = roleModuleAccessLevels[roleKey] || DEFAULT_ROLE_ACCESS_LEVELS[roleKey] || {};
          const nextLevels: Record<string, ModuleAccessLevel> = { ...currentLevels };
          SYSTEM_MODULES.forEach(m => {
            if (roleModulesMap[roleKey].includes(m.id)) {
              if (!nextLevels[m.id] || nextLevels[m.id] === 'none') {
                nextLevels[m.id] = 'view';
              }
            } else {
              nextLevels[m.id] = 'none';
            }
          });
          updateRoleModuleAccessLevels(roleKey, nextLevels, undefined, unlockedList);
        }
      });
    }

    const successMsg = `✓ Issued Login ID "@${trimmedUser}" & password for ${employee.name} (${targetRole}).`;
    setNotification(successMsg);
    if (onSuccess) {
      onSuccess(successMsg, {
        username: trimmedUser,
        loginPassword: trimmedPass,
        role: targetRole,
        loginEnabled,
        mustChangePassword,
        allowedModules: chosenModules
      });
    }

    setTimeout(() => {
      onClose();
    }, 1000);
  };

  const handleQuickLoginAs = () => {
    if (!employee || !isSuperAdmin) return;
    loginAsEmployee(employee.id);
    onClose();
  };

  const selectedRoleDef = ALL_ROLES.find(r => r.role === selectedRole) || ALL_ROLES[ALL_ROLES.length - 1];
  const activeRoleDef = ALL_ROLES.find(r => r.role === activeRoleTab) || selectedRoleDef;

  // Helper presets for username
  const nameParts = (employee?.name || '').trim().split(/\s+/);
  const firstName = nameParts[0]?.toLowerCase() || 'user';
  const lastName = nameParts.length > 1 ? nameParts[nameParts.length - 1]?.toLowerCase() : '';
  const emailPrefix = employee?.email ? employee.email.split('@')[0].toLowerCase() : '';

  if (!isOpen || !employee) return null;

  const activeRoleCurrentModules = roleModulesMap[activeRoleTab] || DEFAULT_ROLE_MODULES[activeRoleTab] || [];
  const selectedRoleModulesCount = (roleModulesMap[selectedRole] || []).length;
  const isSalaryAllowedForActiveRole = isNativeSalaryRole(activeRoleTab) || (roleUnlocksMap[activeRoleTab]?.length || 0) > 0;
  const hasValidEmail = Boolean(employee.email && employee.email.includes('@'));

  const modalContent = (
    <div
      className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-[130] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div 
        className="bg-slate-900 border border-slate-700/80 rounded-2xl max-w-3xl w-full p-5 sm:p-6 space-y-5 shadow-2xl relative my-6 text-slate-100 max-h-[92vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150"
        onClick={e => e.stopPropagation()}
      >
        
        {/* Close Button */}
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-700 rounded-xl transition"
          title="Close Modal"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center space-x-3 border-b border-slate-800 pb-4 pr-10">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-500 text-white flex items-center justify-center shadow-lg shadow-purple-500/20">
            <Key className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                Assign User Login (Username & Password)
              </h2>
              <span className="text-[10px] bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2 py-0.5 rounded-full font-bold">
                Credential & Module Access Manager
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Assign dedicated Username, Password, System Role, and tick visible ERP modules for this user and each System Role.
            </p>
          </div>
        </div>

        {/* Notification Toast */}
        {errorBanner && (
          <div className="p-3 bg-rose-500/15 border border-rose-500/40 rounded-xl text-rose-200 text-xs flex items-center space-x-2.5 animate-in fade-in duration-200">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span className="font-semibold">{errorBanner}</span>
          </div>
        )}
        {notification && (
          <div className="p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-emerald-200 text-xs flex items-center space-x-2.5 animate-in fade-in duration-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-semibold">{notification}</span>
          </div>
        )}

        {/* EMPLOYEE SUMMARY CARD */}
        <div className="p-4 bg-slate-950/70 border border-slate-800 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3.5 min-w-0">
            {employee.photoUrl ? (
              <img
                src={employee.photoUrl}
                alt={employee.name}
                className="w-12 h-12 rounded-xl object-cover border-2 border-purple-500/40 shrink-0 shadow"
              />
            ) : (
              <div className="w-12 h-12 rounded-xl bg-purple-950 border border-purple-500/40 text-purple-300 font-bold text-sm flex items-center justify-center shrink-0">
                {employee.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="truncate">
              <div className="flex items-center space-x-2">
                <span className="font-bold text-white text-sm truncate">{employee.name}</span>
                <span className={`text-[10px] px-2 py-0.5 rounded font-mono font-semibold ${
                  employee.status === 'Active' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-slate-800 text-slate-400'
                }`}>
                  {employee.status}
                </span>
                <span className="text-[10px] bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 px-2 py-0.5 rounded font-mono">
                  {selectedRoleModulesCount} Modules Active
                </span>
              </div>
              <p className="text-xs text-amber-300 font-mono mt-0.5">
                Emp No: <strong>{employee.empNo}</strong> • QID: {employee.qid || 'N/A'}
              </p>
              <p className="text-[11px] text-slate-400 truncate mt-0.5">
                {employee.designation} • {employee.department} {employee.project ? `(${employee.project})` : ''}
              </p>
            </div>
          </div>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={handleQuickLoginAs}
              className="px-3 py-1.5 rounded-xl bg-purple-600/20 hover:bg-purple-600/30 text-purple-200 border border-purple-500/40 text-xs font-bold transition flex items-center space-x-1.5 shrink-0 shadow-sm"
              title="Switch session immediately to test this employee's portal view"
            >
              <LogIn className="w-3.5 h-3.5 text-purple-400" />
              <span>Login As User</span>
            </button>
          )}
        </div>

        {/* AUTHENTICATION ARCHITECTURE BADGE */}
        {selectedRole === 'Employee' ? (
          <div className="p-3.5 bg-blue-950/40 border border-blue-500/40 rounded-xl flex items-start space-x-3 text-xs">
            <Key className="w-5 h-5 text-cyan-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="flex items-center space-x-2">
                <span className="font-bold text-white">App-Issued Credentials</span>
                <span className="text-[10px] bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 px-2 py-0.5 rounded-full font-bold">
                  User Employee Portal
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Login ID and password for this employee are issued and managed directly from this app. Workers and staff sign in using their issued credentials without needing separate Cloud Firestore user accounts.
              </p>
            </div>
          </div>
        ) : (
          <div className="p-3.5 bg-purple-950/40 border border-purple-500/40 rounded-xl flex items-start space-x-3 text-xs">
            <ShieldCheck className="w-5 h-5 text-purple-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="flex items-center space-x-2">
                <span className="font-bold text-white">Cloud Firestore Authentication</span>
                <span className="text-[10px] bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2 py-0.5 rounded-full font-bold">
                  Super Admin / Manager Role
                </span>
              </div>
              <p className="text-[11px] text-purple-200/90 leading-relaxed">
                Super Admin and Management logins are authenticated strictly from Cloud Firestore (<code className="text-purple-300 font-mono">users/{'{uid}'}</code>). Saving synchronizes credentials with Cloud Firestore & Firebase Auth.
              </p>
            </div>
          </div>
        )}

        {/* STEP 1: ASSIGN USERNAME (USER NAME) */}
        <div className="p-4 bg-slate-950/60 rounded-xl border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                <AtSign className="w-4 h-4 text-cyan-400" />
                <span>1. Assign Login Username</span>
              </span>
              <p className="text-[11px] text-slate-400 mt-0.5">
                The employee enters this exact <strong>User Name</strong> to sign into the system.
              </p>
            </div>
            {isUsernameTaken && (
              <span className="text-[10px] bg-red-500/20 text-red-300 border border-red-500/30 px-2 py-0.5 rounded font-bold flex items-center space-x-1">
                <AlertCircle className="w-3 h-3" />
                <span>Already taken</span>
              </span>
            )}
          </div>

          {/* Username Input Field */}
          <div className="relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-slate-400 font-mono text-sm">
              @
            </div>
            <input
              type="text"
              required
              value={username}
              onChange={e => setUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
              placeholder="e.g. nadia, imran.s, 1003"
              className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-8 pr-11 py-2.5 text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500/50"
            />
            <button
              type="button"
              onClick={() => handleCopy(username, 'username')}
              className="absolute right-3 top-2.5 text-slate-400 hover:text-white"
              title="Copy Username"
            >
              {copiedField === 'username' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>

          {/* Quick Username Presets */}
          <div className="space-y-1.5">
            <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
              Quick Suggestions (Click to Apply):
            </span>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => handleApplyUsernamePreset(employee.empNo)}
                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-amber-300 border border-slate-700 rounded-lg font-mono transition flex items-center space-x-1"
                title="Use Employee ID as username"
              >
                <span>Emp ID:</span>
                <strong>{employee.empNo}</strong>
              </button>

              <button
                type="button"
                onClick={() => handleApplyUsernamePreset(firstName)}
                className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-700 rounded-lg font-mono transition flex items-center space-x-1"
                title="Use first name as username"
              >
                <span>First name:</span>
                <strong>{firstName}</strong>
              </button>

              {lastName && (
                <button
                  type="button"
                  onClick={() => handleApplyUsernamePreset(`${firstName}.${lastName}`)}
                  className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-purple-300 border border-slate-700 rounded-lg font-mono transition flex items-center space-x-1"
                  title="Use firstname.lastname as username"
                >
                  <span>First.Last:</span>
                  <strong>{firstName}.{lastName}</strong>
                </button>
              )}

              {emailPrefix && emailPrefix !== firstName && (
                <button
                  type="button"
                  onClick={() => handleApplyUsernamePreset(emailPrefix)}
                  className="px-2.5 py-1 bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-slate-700 rounded-lg font-mono transition flex items-center space-x-1"
                  title="Use email prefix as username"
                >
                  <span>Email:</span>
                  <strong>{emailPrefix}</strong>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* STEP 2: ASSIGN PASSWORD */}
        <div className="p-4 bg-slate-950/60 rounded-xl border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                <Key className="w-4 h-4 text-emerald-400" />
                <span>2. Assign Account Password / PIN</span>
              </span>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Set a 12-character password starting with a capital letter, or use default (<code className="text-amber-400 font-mono">Employee2026</code>).
              </p>
            </div>

            <div className="flex items-center space-x-2">
              <button
                type="button"
                onClick={handleResetToDefault}
                className="px-2.5 py-1 text-[11px] font-bold bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-lg transition flex items-center space-x-1"
                title="Reset password to initial 12-char standard: Employee2026"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Default: Employee2026</span>
              </button>

              <button
                type="button"
                onClick={handleGenerateSecurePassword}
                className="px-2.5 py-1 text-[11px] font-bold bg-purple-500/20 hover:bg-purple-500/30 text-purple-200 border border-purple-500/40 rounded-lg transition flex items-center space-x-1"
                title="Generate randomized temporary password"
              >
                <Sparkles className="w-3 h-3 text-purple-400" />
                <span>Generate PIN</span>
              </button>
            </div>
          </div>

          {/* Password Input Field */}
          <div className="relative">
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="Enter password..."
              className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-4 pr-11 py-2.5 text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-2.5 text-slate-400 hover:text-white"
              title={showPassword ? "Hide password" : "Show password"}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <label className="flex items-center space-x-2 text-[11px] text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={mustChangePassword}
                onChange={e => setMustChangePassword(e.target.checked)}
                className="w-3.5 h-3.5 rounded bg-slate-800 border-slate-600 text-amber-500 focus:ring-amber-500"
              />
              <span>Require employee to change password on next login</span>
            </label>
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
            <span>
              Last Login: <strong className="text-slate-200 font-mono">{employee.lastLoginAt ? new Date(employee.lastLoginAt).toLocaleString() : 'Never logged in'}</strong>
            </span>
            <button
              type="button"
              onClick={() => setShowPrintSlip(!showPrintSlip)}
              className="text-amber-400 hover:text-amber-300 hover:underline flex items-center space-x-1 font-semibold"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{showPrintSlip ? 'Hide Credential Slip' : 'Printable Credential Slip'}</span>
            </button>
          </div>
        </div>

        {/* STEP 3: ASSIGN SYSTEM ACCESS ROLE */}
        <div className="p-4 bg-slate-950/60 rounded-xl border border-slate-800 space-y-3">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                <UserCheck className="w-4 h-4 text-amber-400" />
                <span>3. Assign System Role (Qatar RBAC)</span>
              </span>
              {(isEditingSelf || !isSuperAdmin) && (
                <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded font-mono font-bold">
                  {isEditingSelf ? 'Self-Account: Role Modification Locked' : 'Super Admin Only'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {isEditingSelf 
                ? 'Zero-Trust Policy: You cannot modify your own assigned system role.' 
                : !isSuperAdmin
                ? 'HR Admin & Admin can issue Login IDs and Passwords. Only Super Admin can alter system privilege roles.'
                : 'Determines Qatar Labour Law approval workflows, permission views, and administrative controls.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {ALL_ROLES.map(r => {
              const isSelected = selectedRole === r.role;
              const isRoleDisabled = isEditingSelf || !isSuperAdmin;
              return (
                <button
                  key={r.role}
                  type="button"
                  disabled={isRoleDisabled}
                  onClick={() => !isRoleDisabled && handleSelectRole(r.role)}
                  className={`p-3 rounded-xl border text-left transition relative flex flex-col justify-between ${
                    isRoleDisabled ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'
                  } ${
                    isSelected 
                      ? `${r.pillColor} ring-2 ring-purple-400/60 shadow-lg` 
                      : 'border-slate-800 bg-slate-900/60 hover:bg-slate-800/80 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-bold text-xs text-white">{r.role}</span>
                    {isSelected && (
                      <Check className="w-4 h-4 text-purple-400 shrink-0" />
                    )}
                  </div>
                  <p className="text-[10px] text-slate-400 leading-snug line-clamp-2">
                    {r.description}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Active Role Privilege Highlight Box */}
          <div className={`p-3 rounded-xl border ${selectedRoleDef.pillColor} text-xs space-y-1`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span className="font-bold text-white">Privilege Scope: {selectedRoleDef.role}</span>
              </div>
              {(isNativeSalaryRole(selectedRole) || (roleUnlocksMap[selectedRole]?.length || 0) > 0 || canViewSalary(selectedRole)) ? (
                <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 px-2 py-0.5 rounded font-bold flex items-center space-x-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-400" />
                  <span>{isNativeSalaryRole(selectedRole) ? 'Salary Authorized' : 'Salary Unlocked by Super Admin'}</span>
                </span>
              ) : (
                <span className="text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2 py-0.5 rounded font-bold flex items-center space-x-1" title="Salary fields will remain confidential and masked">
                  <Lock className="w-3 h-3 text-amber-400" />
                  <span>Salary Protected (Masked)</span>
                </span>
              )}
            </div>
            <p className="text-slate-300 text-[11px]">
              {selectedRoleDef.description}
            </p>
          </div>
        </div>

        {/* STEP 4: TICK MODULES VISIBLE TO EACH SYSTEM ROLE */}
        <div className="p-4 bg-slate-950/70 rounded-xl border border-cyan-500/40 space-y-4 shadow-lg shadow-cyan-950/20">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800 pb-3">
            <div>
              <span className="text-xs font-bold text-cyan-300 uppercase tracking-wider flex items-center space-x-1.5">
                <CheckSquare className="w-4 h-4 text-cyan-400" />
                <span>4. Tick Visible ERP Modules (Role & User Visibility)</span>
              </span>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Select which system modules are visible in the navigation menu for <strong>each System Role</strong> and this employee.
              </p>
            </div>

            <div className="flex items-center space-x-2">
              <span className="text-xs font-mono font-bold px-2.5 py-1 bg-cyan-950 border border-cyan-500/40 text-cyan-300 rounded-lg">
                {activeRoleCurrentModules.length} / {SYSTEM_MODULES.length} Visible
              </span>
            </div>
          </div>

          {/* System Role Switcher Pills - Configure for each role */}
          <div className="space-y-1.5">
            <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider block">
              Configure Visible Modules For System Role:
            </span>
            <div className="flex items-center gap-2 overflow-x-auto pb-2 text-xs scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent w-full min-w-0 flex-nowrap">
              {ALL_ROLES.map(r => {
                const isActive = activeRoleTab === r.role;
                const isUserRole = selectedRole === r.role;
                const moduleCount = (roleModulesMap[r.role] || []).length;
                return (
                  <button
                    key={r.role}
                    type="button"
                    onClick={() => setActiveRoleTab(r.role)}
                    className={`px-3 py-1.5 rounded-xl border font-semibold whitespace-nowrap transition flex items-center gap-2 shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-cyan-500/25 border-cyan-400 text-white shadow-md shadow-cyan-500/20 ring-1 ring-cyan-400'
                        : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    <span className="shrink-0">{r.role}</span>
                    <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full shrink-0 ${
                      isActive ? 'bg-cyan-400/20 text-cyan-200' : 'bg-slate-800 text-slate-400'
                    }`}>
                      {moduleCount}
                    </span>
                    {isUserRole && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" title="Assigned to this User" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Controls Bar for Active Role */}
          <div className="p-3 bg-slate-900 border border-slate-800 rounded-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5">
            <div className="flex items-center space-x-2">
              <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${activeRoleDef.badgeColor}`}>
                {activeRoleDef.role}
              </span>
              <span className="text-xs text-slate-300 font-semibold">
                {activeRoleTab === selectedRole ? `(Assigned to ${employee.name})` : 'Default Role Setting'}
              </span>
            </div>

            {isSuperAdmin && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => handleSelectAllForRole(activeRoleTab)}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 rounded-lg font-semibold transition flex items-center space-x-1"
                  title="Tick all modules for this role"
                >
                  <CheckSquare className="w-3 h-3 text-cyan-400" />
                  <span>Tick All</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleDeselectAllForRole(activeRoleTab)}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 border border-slate-700 rounded-lg font-semibold transition flex items-center space-x-1"
                  title="Untick all modules"
                >
                  <Square className="w-3 h-3" />
                  <span>Untick All</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleResetToRoleDefault(activeRoleTab)}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-lg font-semibold transition flex items-center space-x-1"
                  title="Reset to official Qatar Labour Law defaults"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Reset Defaults</span>
                </button>
              </div>
            )}
          </div>

          {/* Search & Category Filter */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={moduleSearch}
                onChange={e => setModuleSearch(e.target.value)}
                placeholder="Search modules (e.g. Payroll, Leaves, Inventory, DCF)..."
                className="w-full bg-slate-900 border border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-cyan-500"
              />
            </div>

            <select
              value={selectedCategory}
              onChange={e => setSelectedCategory(e.target.value)}
              className="bg-slate-900 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-300 focus:outline-none focus:ring-1 focus:ring-cyan-500"
            >
              {categories.map(c => (
                <option key={c} value={c}>{c === 'All' ? 'All Categories' : c}</option>
              ))}
            </select>
          </div>

          {/* Module Checkbox Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
            {filteredModules.map(mod => {
              const isSalaryConf = Boolean(mod.isSalaryConfidential || SALARY_CONFIDENTIAL_MODULE_IDS.has(mod.id));
              const isUnlockedForRole = !isSalaryConf || isConfidentialUnlockedForRole(activeRoleTab, mod.id);
              const isLockedByLaw = isSalaryConf && !isUnlockedForRole;
              const isChecked = isUnlockedForRole && activeRoleCurrentModules.includes(mod.id);

              return (
                <div
                  key={mod.id}
                  onClick={() => !isLockedByLaw && handleToggleModule(activeRoleTab, mod.id)}
                  className={`p-2.5 rounded-xl border transition flex items-start space-x-2.5 select-none ${
                    isLockedByLaw
                      ? 'bg-slate-950/60 border-amber-500/25 opacity-90 cursor-default'
                      : isChecked
                      ? 'bg-slate-900/90 border-cyan-500/50 shadow-sm ring-1 ring-cyan-500/20 cursor-pointer'
                      : 'bg-slate-950/40 border-slate-800 hover:bg-slate-900/60 hover:border-slate-700 opacity-70 cursor-pointer'
                  }`}
                >
                  <div className="pt-0.5 shrink-0">
                    {isLockedByLaw ? (
                      <div className="w-4 h-4 rounded border border-amber-500/40 bg-amber-500/10 flex items-center justify-center text-amber-400">
                        <Lock className="w-2.5 h-2.5" />
                      </div>
                    ) : isChecked ? (
                      <div className="w-4 h-4 rounded bg-cyan-500 flex items-center justify-center text-slate-950">
                        <Check className="w-3 h-3 stroke-[3]" />
                      </div>
                    ) : (
                      <div className="w-4 h-4 rounded border border-slate-600 bg-slate-900" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <span className={`text-xs font-bold truncate ${isChecked ? 'text-white' : 'text-slate-400'}`}>
                        {mod.label}
                      </span>
                      <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono font-semibold ${
                        isLockedByLaw
                          ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                          : isChecked 
                          ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' 
                          : 'bg-slate-800 text-slate-500'
                      }`}>
                        {isLockedByLaw ? 'Locked' : isChecked ? 'Visible' : 'Hidden'}
                      </span>
                    </div>

                    <p className="text-[10px] text-slate-400 leading-snug line-clamp-1">
                      {mod.description}
                    </p>

                    {isSalaryConf && (
                      <div className="mt-1 flex items-center justify-between gap-1.5 text-[9px] text-amber-300/90 font-medium bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                        <span className="flex items-center space-x-1 truncate">
                          {isLockedByLaw ? <Lock className="w-2.5 h-2.5 text-amber-400 shrink-0" /> : <Unlock className="w-2.5 h-2.5 text-emerald-400 shrink-0" />}
                          <span className="truncate">
                            {isNativeSalaryRole(activeRoleTab)
                              ? 'Salary Confidential (Authorized Role)'
                              : isLockedByLaw
                              ? 'Locked by Salary Confidentiality'
                              : `Unlocked for ${activeRoleTab} by Super Admin`}
                          </span>
                        </span>
                        {!isNativeSalaryRole(activeRoleTab) && currentRole === 'Super Admin' && (
                          isLockedByLaw ? (
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                handleUnlockConfidentialInModal(activeRoleTab, mod.id);
                              }}
                              className="shrink-0 px-1.5 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-[9px] cursor-pointer"
                            >
                              Unlock
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={e => {
                                e.stopPropagation();
                                handleRelockConfidentialInModal(activeRoleTab, mod.id);
                              }}
                              className="shrink-0 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-rose-950/60 text-amber-300 border border-slate-700 font-bold text-[9px] cursor-pointer"
                            >
                              Re-Lock
                            </button>
                          )
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sync to Role Defaults Info Banner */}
          <div className="p-3 bg-slate-900/80 border border-slate-800 rounded-xl flex items-center justify-between text-xs text-slate-400">
            <div className="flex items-center space-x-2">
              <Sliders className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>
                Saving commits module checklist for System Role <strong className="text-white">{selectedRole}</strong> and syncs portal navigation.
              </span>
            </div>
            <span className="text-[10px] text-cyan-400 font-mono">
              Auto-saved to Role
            </span>
          </div>
        </div>

        {/* STEP 5: LOGIN ACCESS STATUS TOGGLE */}
        <div className="p-4 bg-slate-950/60 rounded-xl border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                <ShieldCheck className="w-4 h-4 text-purple-400" />
                <span>5. Login Access Permission Status</span>
              </span>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Grant or suspend system sign-in capabilities for this employee.
              </p>
            </div>

            {/* Toggle Switch */}
            <button
              type="button"
              onClick={() => setLoginEnabled(!loginEnabled)}
              className={`relative inline-flex h-7 w-14 items-center rounded-full transition-colors focus:outline-none ${
                loginEnabled ? 'bg-emerald-500' : 'bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform ${
                  loginEnabled ? 'translate-x-8' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          <div className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
            loginEnabled 
              ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200' 
              : 'bg-rose-950/30 border-rose-500/40 text-rose-200'
          }`}>
            <div className="flex items-center space-x-2">
              {loginEnabled ? (
                <Unlock className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <Lock className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span className="font-semibold">
                {loginEnabled 
                  ? 'Login Access is ACTIVE — User can log in with their assigned Username & Password.' 
                  : 'Login Access is SUSPENDED — User is blocked from signing into the system.'}
              </span>
            </div>
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
              loginEnabled ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
            }`}>
              {loginEnabled ? 'Active' : 'Locked'}
            </span>
          </div>
        </div>

        {/* STEP 6: CREDENTIAL SUMMARY & DIRECT SHARE */}
        <div className="p-4 bg-slate-950/80 rounded-xl border border-amber-500/30 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center space-x-2">
              <FileText className="w-4 h-4 text-amber-400" />
              <span className="font-bold text-xs text-amber-300 uppercase tracking-wider">
                Assigned Credentials Summary (Ready for User)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleEmailCredentials}
                disabled={isSendingEmail || !hasValidEmail}
                className="px-3 py-1 bg-cyan-600/20 hover:bg-cyan-600/30 disabled:opacity-45 text-cyan-200 border border-cyan-500/40 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 shadow-sm"
                title={hasValidEmail ? `Email login slip to ${employee.email}` : 'Employee email address missing'}
              >
                {isSendingEmail ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                <span>{isSendingEmail ? 'Sending...' : 'Email Credentials'}</span>
              </button>

              <button
                type="button"
                onClick={printOfficialCredentialSlip}
                className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 shadow-sm"
                title="Print Official Credential Issuance Slip"
              >
                <Printer className="w-3.5 h-3.5 text-amber-400" />
                <span>Print Slip</span>
              </button>

              <button
                type="button"
                onClick={handleCopyAllCredentials}
                className="px-3 py-1 bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 shadow-sm"
                title="Copy credentials memo to clipboard"
              >
                {copySuccessMemo ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copySuccessMemo ? 'Copied Memo!' : 'Copy Credentials'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs font-mono">
            <div className="p-2.5 bg-slate-900/90 border border-slate-800 rounded-lg">
              <span className="text-[10px] text-slate-500 uppercase block font-semibold">User Name</span>
              <span className="font-bold text-cyan-300 text-xs truncate block">{username || employee.empNo}</span>
            </div>

            <div className="p-2.5 bg-slate-900/90 border border-slate-800 rounded-lg">
              <span className="text-[10px] text-slate-500 uppercase block font-semibold">Password</span>
              <span className="font-bold text-emerald-300 text-xs truncate block">{password || DEFAULT_EMPLOYEE_PASSWORD}</span>
            </div>

            <div className="p-2.5 bg-slate-900/90 border border-slate-800 rounded-lg">
              <span className="text-[10px] text-slate-500 uppercase block font-semibold">System Role</span>
              <span className="font-bold text-purple-300 text-xs truncate block">{selectedRole}</span>
            </div>

            <div className="p-2.5 bg-slate-900/90 border border-slate-800 rounded-lg">
              <span className="text-[10px] text-slate-500 uppercase block font-semibold">Auth Source</span>
              <span className={`font-bold text-xs truncate block ${selectedRole === 'Employee' ? 'text-cyan-400' : 'text-amber-400'}`}>
                {selectedRole === 'Employee' ? 'App-Issued' : 'Firestore'}
              </span>
            </div>

            <div className="p-2.5 bg-slate-900/90 border border-slate-800 rounded-lg col-span-2 sm:col-span-1">
              <span className="text-[10px] text-slate-500 uppercase block font-semibold">Visible Modules</span>
              <span className="font-bold text-cyan-300 text-xs truncate block">{selectedRoleModulesCount} Modules</span>
            </div>
          </div>
        </div>

        {/* PRINTABLE / COPYABLE CREDENTIAL SLIP (TOGGLE VIEW) */}
        {showPrintSlip && (
          <div className="p-4 bg-slate-950 border border-amber-500/40 rounded-xl space-y-3">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="flex items-center space-x-2">
                <FileText className="w-4 h-4 text-amber-400" />
                <span className="font-bold text-xs text-amber-300 uppercase tracking-wider">
                  {selectedRole === 'Employee' ? 'App-Issued Employee Credentials Slip' : 'Cloud Firestore Management Credentials Slip'}
                </span>
              </div>
              <button
                type="button"
                onClick={printOfficialCredentialSlip}
                className="px-2.5 py-1 rounded bg-amber-500 text-slate-950 font-bold text-[11px] flex items-center space-x-1 hover:bg-amber-400"
              >
                <Printer className="w-3 h-3" />
                <span>Print Official Slip</span>
              </button>
            </div>

            <div className="text-xs space-y-1.5 font-mono text-slate-300">
              <div className="flex justify-between border-b border-slate-900 pb-1">
                <span className="text-slate-500">Company:</span>
                <span className="font-bold text-white">{company.name} (Doha, Qatar)</span>
              </div>
              <div className="flex justify-between border-b border-slate-900 pb-1">
                <span className="text-slate-500">Employee Name:</span>
                <span className="font-bold text-white">{employee.name}</span>
              </div>
              <div className="flex justify-between border-b border-slate-900 pb-1">
                <span className="text-slate-500">Employee ID:</span>
                <span className="font-bold text-amber-300">{employee.empNo}</span>
              </div>
              <div className="flex justify-between border-b border-slate-900 pb-1">
                <span className="text-slate-500">Designation / Role:</span>
                <span>{employee.designation} • {selectedRole}</span>
              </div>
              <div className="flex justify-between border-b border-slate-900 pb-1">
                <span className="text-slate-500">Assigned User Name:</span>
                <span className="text-cyan-300 font-bold">{username || employee.empNo}</span>
              </div>
              <div className="flex justify-between pt-1">
                <span className="text-slate-500">Assigned Password:</span>
                <span className="font-bold text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-500/30">
                  {password || DEFAULT_EMPLOYEE_PASSWORD}
                </span>
              </div>
            </div>
            <p className="text-[10px] text-slate-400 italic">
              Please sign into the {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} HRMIS portal using the assigned User Name and Password above.
            </p>
          </div>
        )}

        {/* FOOTER ACTIONS */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-800">
          <div className="flex items-center space-x-2 text-xs text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Issued credentials sync across all devices immediately.</span>
          </div>

          <div className="flex items-center space-x-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => handleSave()}
              className="px-5 py-2 bg-gradient-to-r from-purple-600 via-indigo-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 text-white rounded-xl text-xs font-bold shadow-lg shadow-purple-500/25 flex items-center space-x-1.5 transition"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Save &amp; Issue Credentials</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};
