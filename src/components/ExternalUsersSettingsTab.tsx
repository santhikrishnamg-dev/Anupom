import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  Users,
  ShieldCheck,
  Key,
  Lock,
  Unlock,
  Edit3,
  Trash2,
  Search,
  Eye,
  EyeOff,
  Copy,
  Check,
  AlertCircle,
  CheckCircle2,
  Building2,
  Mail,
  Phone,
  RefreshCw,
  Sliders,
  X
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import {
  ExternalUser,
  UserRole,
  SYSTEM_MODULES,
  DEFAULT_ROLE_MODULES,
  SALARY_CONFIDENTIAL_MODULE_IDS,
  canViewSalary as isNativeSalaryRole
} from '../types';
import { resolveExternalAuthEmail } from '../services/authService';

const ROLE_OPTIONS: { role: UserRole; label: string; note: string }[] = [
  { role: 'Super Admin', label: 'Super Admin', note: 'Full platform ownership & overrides' },
  { role: 'Admin', label: 'Admin', note: 'Operations & Settings (no Payroll/Data Studio/RBAC)' },
  { role: 'General Manager', label: 'General Manager', note: 'Executive approvals & oversight' },
  { role: 'HR Admin', label: 'HR Admin', note: 'Workforce, leaves & HR compliance' },
  { role: 'Finance/Payroll Officer', label: 'Finance/Payroll Officer', note: 'Payroll, WPS & EOSB' },
  { role: 'Accounts', label: 'Accounts', note: 'Petty cash, visa fees & vouchers' },
  { role: 'Project Manager', label: 'Project Manager', note: 'Site staff, inventory & DPR' },
  { role: 'Project Engineer', label: 'Project Engineer', note: 'Site operations & worker attendance' },
  { role: 'Department Manager', label: 'Department Manager', note: 'Department approvals & KPI' },
  { role: 'HOD', label: 'HOD', note: 'Head of Department approvals' },
  { role: 'Department User', label: 'Department User', note: 'Department requests & MRF' },
  { role: 'Site In-Charge', label: 'Site In-Charge', note: 'Site attendance & custody' },
  { role: 'Site Coordinator / Site Engineer', label: 'Site Coordinator / Site Engineer', note: 'Site attendance & asset view' },
  { role: 'Employee', label: 'Employee (Self-Service)', note: 'Limited portal access' }
];

function generateStrongPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const pick = (s: string) => s[Math.floor(Math.random() * s.length)];
  const parts = [
    pick(upper),
    pick(upper),
    pick(lower),
    pick(lower),
    pick(lower),
    pick(lower),
    pick(digits),
    pick(digits),
    pick(lower),
    pick(digits)
  ];
  return parts.join('');
}

export const ExternalUsersSettingsTab: React.FC = () => {
  const {
    currentRole,
    currentUser,
    externalUsers,
    createExternalUser,
    updateExternalUser,
    deleteExternalUser,
    toggleExternalUserLoginAccess,
    roleSalaryUnlocks
  } = useHR();

  const isSuperAdmin = currentRole === 'Super Admin';
  const canManage = currentRole === 'Super Admin' || currentRole === 'Admin';

  const availableRoleOptions = useMemo(
    () => (isSuperAdmin ? ROLE_OPTIONS : ROLE_OPTIONS.filter(r => r.role !== 'Super Admin')),
    [isSuperAdmin]
  );

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');

  // Form / Editor state
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<UserRole>('Department User');
  const [organization, setOrganization] = useState('');
  const [designation, setDesignation] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [loginEnabled, setLoginEnabled] = useState(true);
  const [customMode, setCustomMode] = useState<'role' | 'custom'>('role');
  const [selectedModules, setSelectedModules] = useState<string[]>(DEFAULT_ROLE_MODULES['Department User'] || ['dashboard']);
  const [unlockedSalaryModules, setUnlockedSalaryModules] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Feedback & per-row UI state
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [revealedPasswords, setRevealedPasswords] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setUsername('');
    setPassword('');
    setShowPassword(false);
    setRole('Department User');
    setOrganization('');
    setDesignation('');
    setEmail('');
    setPhone('');
    setNotes('');
    setLoginEnabled(true);
    setCustomMode('role');
    setSelectedModules(DEFAULT_ROLE_MODULES['Department User'] || ['dashboard']);
    setUnlockedSalaryModules([]);
  };

  const openCreateForm = () => {
    resetForm();
    setPassword(generateStrongPassword());
    setShowPassword(true);
    setFeedback(null);
    setShowForm(true);
  };

  const openEditForm = (u: ExternalUser) => {
    setEditingId(u.id);
    setName(u.name);
    setUsername(u.username);
    setPassword('');
    setShowPassword(false);
    setRole(u.role);
    setOrganization(u.organization || '');
    setDesignation(u.designation || '');
    setEmail(u.email || '');
    setPhone(u.phone || '');
    setNotes(u.notes || '');
    setLoginEnabled(u.loginEnabled !== false);
    setUnlockedSalaryModules(u.customPrivileges?.unlockedSalaryModules ? [...u.customPrivileges.unlockedSalaryModules] : []);
    if (Array.isArray(u.allowedModules) && u.allowedModules.length > 0) {
      setCustomMode('custom');
      setSelectedModules(u.allowedModules);
    } else {
      setCustomMode('role');
      setSelectedModules(DEFAULT_ROLE_MODULES[u.role] || ['dashboard']);
    }
    setFeedback(null);
    setShowForm(true);
  };

  const isConfidentialAllowedForExternalUser = (modId: string, r: UserRole = role, userUnlocks: string[] = unlockedSalaryModules) => {
    if (isNativeSalaryRole(r)) return true;
    if ((roleSalaryUnlocks[r] || []).includes(modId)) return true;
    return userUnlocks.includes(modId);
  };

  const handleRoleChange = (nextRole: UserRole) => {
    setRole(nextRole);
    if (customMode === 'role') {
      setSelectedModules(DEFAULT_ROLE_MODULES[nextRole] || ['dashboard']);
    } else {
      // Strip confidential salary modules unless unlocked for the next role or user
      setSelectedModules(prev =>
        prev.filter(mId => !SALARY_CONFIDENTIAL_MODULE_IDS.has(mId) || isConfidentialAllowedForExternalUser(mId, nextRole, unlockedSalaryModules))
      );
    }
  };

  const toggleModule = (modId: string) => {
    setSelectedModules(prev =>
      prev.includes(modId) ? prev.filter(id => id !== modId) : [...prev, modId]
    );
  };

  const handleUnlockSalaryModule = (modId: string) => {
    if (!isSuperAdmin) return;
    setUnlockedSalaryModules(prev => Array.from(new Set([...prev, modId])));
    setSelectedModules(prev => (prev.includes(modId) ? prev : [...prev, modId]));
  };

  const handleLockSalaryModule = (modId: string) => {
    if (!isSuperAdmin) return;
    setUnlockedSalaryModules(prev => prev.filter(id => id !== modId));
    setSelectedModules(prev => prev.filter(id => id !== modId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const effectiveModules = customMode === 'custom'
      ? selectedModules.filter(mId =>
          !SALARY_CONFIDENTIAL_MODULE_IDS.has(mId) || isConfidentialAllowedForExternalUser(mId, role, unlockedSalaryModules)
        )
      : undefined;

    const effectiveCustomPrivileges = isSuperAdmin
      ? {
          unlockedSalaryModules: unlockedSalaryModules.filter(mId => effectiveModules?.includes(mId) || customMode === 'role'),
          salaryConfidentialUnlocked: unlockedSalaryModules.some(mId => effectiveModules?.includes(mId) || customMode === 'role')
        }
      : undefined;

    setSubmitting(true);
    try {
      if (editingId) {
        const res = await updateExternalUser(editingId, {
          name,
          role,
          password: password.trim() ? password.trim() : undefined,
          email,
          phone,
          organization,
          designation,
          notes,
          loginEnabled,
          allowedModules: effectiveModules,
          ...(effectiveCustomPrivileges ? { customPrivileges: effectiveCustomPrivileges } : {})
        });
        if (!res.success) {
          setFeedback({ type: 'error', text: res.message });
          return;
        }
        setFeedback({ type: 'success', text: res.message });
        setShowForm(false);
        resetForm();
      } else {
        const res = await createExternalUser({
          name,
          username,
          password,
          role,
          email,
          phone,
          organization,
          designation,
          notes,
          loginEnabled,
          allowedModules: effectiveModules,
          ...(effectiveCustomPrivileges ? { customPrivileges: effectiveCustomPrivileges } : {})
        });
        if (!res.success) {
          setFeedback({ type: 'error', text: res.message });
          return;
        }
        setFeedback({ type: 'success', text: res.message });
        setShowForm(false);
        resetForm();
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCredentials = (u: ExternalUser) => {
    const lines = [
      `Name: ${u.name} (${u.userCode})`,
      `Login ID: ${u.username}`,
      `Sign-In Email: ${u.authEmail}`,
      u.loginPassword ? `Password: ${u.loginPassword}` : 'Password: (set during creation)',
      `Role: ${u.role}`
    ].join('\n');
    try {
      navigator.clipboard?.writeText(lines);
      setCopiedId(u.id);
      setTimeout(() => setCopiedId(prev => (prev === u.id ? null : prev)), 2000);
    } catch (_) {}
  };

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return externalUsers.filter(u => {
      if (statusFilter === 'active' && u.loginEnabled === false) return false;
      if (statusFilter === 'suspended' && u.loginEnabled !== false) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.userCode.toLowerCase().includes(q) ||
        (u.organization || '').toLowerCase().includes(q) ||
        (u.designation || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q)
      );
    });
  }, [externalUsers, searchQuery, statusFilter]);

  const activeCount = useMemo(
    () => externalUsers.filter(u => u.loginEnabled !== false).length,
    [externalUsers]
  );

  if (!canManage) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-white">Super Admin & Admin Access Only</h3>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Non-employee user login provisioning is restricted to Super Admin and Admin roles.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-[11px] font-bold uppercase tracking-wider">
              <UserPlus className="w-3.5 h-3.5" />
              <span>Non-Employee System Logins</span>
            </div>
            <h2 className="text-lg font-bold text-white tracking-tight">
              Create & Manage Non-Employee User Accounts
            </h2>
            <p className="text-xs text-slate-400 max-w-3xl leading-relaxed">
              Issue dedicated Login IDs and Passwords for external or non-working personnel (auditors, management advisors, client representatives, consultants, or external coordinators) whose names are <strong className="text-slate-200">not</strong> in the Employee Directory. These accounts never count toward active workforce headcount or payroll.
            </p>
            {!isSuperAdmin && (
              <p className="text-[11px] text-amber-300/90 flex items-center gap-1.5 pt-1">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Admin Privilege Scope: You can create and manage non-employee users for operational and departmental roles. Super Admin account assignment remains reserved for Super Admin.</span>
              </p>
            )}
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="bg-slate-950/80 border border-slate-800 px-3.5 py-2 rounded-xl">
                <span className="text-[10px] text-slate-400 block uppercase font-semibold">Total</span>
                <span className="text-sm font-bold text-white">{externalUsers.length}</span>
              </div>
              <div className="bg-emerald-950/40 border border-emerald-500/30 px-3.5 py-2 rounded-xl">
                <span className="text-[10px] text-emerald-400 block uppercase font-semibold">Active</span>
                <span className="text-sm font-bold text-emerald-200">{activeCount}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={openCreateForm}
              className="flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white rounded-xl text-xs font-bold shadow-md shadow-cyan-950/40 transition cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>Create External User</span>
            </button>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/60 border-rose-500/40 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span className="font-medium">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Create / Edit Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-slate-900 border border-cyan-500/30 rounded-2xl p-6 shadow-xl space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300">
                <Key className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">
                  {editingId ? 'Edit Non-Employee User Account' : 'Create Non-Employee Login ID & Password'}
                </h3>
                <p className="text-[11px] text-slate-400">
                  {editingId
                    ? 'Update assigned role, password, details, or login status.'
                    : 'This user will not be added to the Employee Directory.'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div>
              <label className="block text-slate-300 font-semibold mb-1.5">
                Full Name <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder="e.g. General Manager"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1.5">
                Login ID / Username <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                disabled={Boolean(editingId)}
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="e.g. tariq.audit or ext@company.com"
                className={`w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40 ${
                  editingId ? 'opacity-60 cursor-not-allowed' : ''
                }`}
              />
              {username.trim() && (
                <p className="text-[10px] text-cyan-400/90 mt-1 font-mono truncate">
                  Sign-in ID: {resolveExternalAuthEmail(username)}
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-slate-300 font-semibold">
                  {editingId ? 'New Password (optional)' : 'Password'} {!editingId && <span className="text-rose-400">*</span>}
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setPassword(generateStrongPassword());
                    setShowPassword(true);
                  }}
                  className="text-[10px] text-cyan-300 hover:text-cyan-200 flex items-center gap-1 font-semibold"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Generate</span>
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required={!editingId}
                  minLength={6}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder={editingId ? 'Leave blank to keep existing' : 'Min 6 characters'}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-3 pr-9 py-2 text-white font-mono focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(p => !p)}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-200"
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1.5">
                Assigned System Role <span className="text-rose-400">*</span>
              </label>
              <select
                value={role}
                onChange={e => handleRoleChange(e.target.value as UserRole)}
                className="w-full bg-slate-950 border border-purple-500/40 rounded-xl px-3 py-2 text-purple-200 font-medium focus:outline-none focus:ring-2 focus:ring-purple-500/40"
              >
                {availableRoleOptions.map(opt => (
                  <option key={opt.role} value={opt.role}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-slate-400 mt-1">
                {ROLE_OPTIONS.find(r => r.role === role)?.note}
              </p>
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1.5">
                Organization / Company
              </label>
              <input
                type="text"
                value={organization}
                onChange={e => setOrganization(e.target.value)}
                placeholder="e.g. Client / Audit Firm / Partner"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1.5">
                Title / Purpose
              </label>
              <input
                type="text"
                value={designation}
                onChange={e => setDesignation(e.target.value)}
                placeholder="e.g. External Auditor / Consultant"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1.5">
                Contact Email (optional)
              </label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="person@externalfirm.com"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1.5">
                Contact Phone (optional)
              </label>
              <input
                type="text"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="+974 ..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1.5">
                Account Status
              </label>
              <label className="flex items-center gap-2.5 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={loginEnabled}
                  onChange={e => setLoginEnabled(e.target.checked)}
                  className="w-4 h-4 rounded text-emerald-500 bg-slate-800 border-slate-600"
                />
                <span className={`font-semibold ${loginEnabled ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {loginEnabled ? 'Login Enabled (Active)' : 'Suspended (Locked)'}
                </span>
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-300 font-semibold mb-1.5">Notes / Remarks</label>
            <input
              type="text"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Optional access justification or expiry note"
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
            />
          </div>

          {/* Module Scope Mode */}
          <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
                <Sliders className="w-4 h-4 text-cyan-400" />
                <span>Module Visibility Scope</span>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setCustomMode('role');
                    setSelectedModules(DEFAULT_ROLE_MODULES[role] || ['dashboard']);
                  }}
                  className={`px-3 py-1 rounded-lg font-semibold transition ${
                    customMode === 'role'
                      ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                      : 'bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  Use Role Baseline ({role})
                </button>
                <button
                  type="button"
                  onClick={() => setCustomMode('custom')}
                  className={`px-3 py-1 rounded-lg font-semibold transition ${
                    customMode === 'custom'
                      ? 'bg-purple-500/20 text-purple-200 border border-purple-500/40'
                      : 'bg-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  Customize Modules
                </button>
              </div>
            </div>

            {customMode === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2">
                {SYSTEM_MODULES.map(mod => {
                  const isConfidential = Boolean(mod.isSalaryConfidential || SALARY_CONFIDENTIAL_MODULE_IDS.has(mod.id));
                  const salaryUnlocked = !isConfidential || isConfidentialAllowedForExternalUser(mod.id, role, unlockedSalaryModules);
                  const salaryLocked = isConfidential && !salaryUnlocked;
                  const userUnlocked = unlockedSalaryModules.includes(mod.id);
                  const checked = !salaryLocked && selectedModules.includes(mod.id);
                  return (
                    <label
                      key={mod.id}
                      className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs transition ${
                        salaryLocked
                          ? 'bg-slate-900/40 border-slate-800 text-slate-500 cursor-default'
                          : checked
                            ? 'bg-cyan-950/30 border-cyan-500/40 text-cyan-100 cursor-pointer'
                            : 'bg-slate-900/70 border-slate-800 text-slate-300 hover:border-slate-700 cursor-pointer'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={salaryLocked}
                        checked={checked}
                        onChange={() => !salaryLocked && toggleModule(mod.id)}
                        className="w-3.5 h-3.5 rounded text-cyan-500 bg-slate-800 border-slate-600"
                      />
                      <span className="truncate">{mod.label}</span>
                      {salaryLocked && (
                        isSuperAdmin ? (
                          <button
                            type="button"
                            onClick={e => {
                              e.preventDefault();
                              handleUnlockSalaryModule(mod.id);
                            }}
                            className="ms-auto inline-flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold shrink-0 cursor-pointer"
                            title="Unlock confidential module for this user"
                          >
                            <Unlock className="w-2.5 h-2.5" />
                            <span>Unlock</span>
                          </button>
                        ) : (
                          <span className="ms-auto text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                            Restricted
                          </span>
                        )
                      )}
                      {isConfidential && userUnlocked && isSuperAdmin && (
                        <button
                          type="button"
                          onClick={e => {
                            e.preventDefault();
                            handleLockSalaryModule(mod.id);
                          }}
                          className="ms-auto inline-flex items-center gap-1 text-[9px] px-1.5 py-0.5 rounded bg-slate-800 hover:bg-rose-950/60 text-amber-300 border border-slate-700 font-bold shrink-0 cursor-pointer"
                          title="Re-lock confidential module"
                        >
                          <Lock className="w-2.5 h-2.5" />
                          <span>Lock</span>
                        </button>
                      )}
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                resetForm();
              }}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:opacity-60 text-white text-xs font-bold shadow-md transition"
            >
              {submitting ? 'Provisioning...' : editingId ? 'Save Account Changes' : 'Create Login Account'}
            </button>
          </div>
        </form>
      )}

      {/* Search & Filter Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search by name, login ID, user code, organization, or role..."
            className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-4 py-2 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
          />
        </div>
        <div className="flex items-center gap-2 w-full sm:w-auto">
          {(['all', 'active', 'suspended'] as const).map(st => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-2 rounded-xl text-xs font-semibold capitalize transition ${
                statusFilter === st
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                  : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        {filteredUsers.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-800 border border-slate-700 flex items-center justify-center mx-auto text-slate-400">
              <Users className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-white">
              {externalUsers.length === 0 ? 'No External User Logins Created Yet' : 'No Matching External Accounts'}
            </h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              {externalUsers.length === 0
                ? 'Click "Create External User" above to issue a login ID and password for any non-employee person outside the Employee Directory.'
                : 'Try adjusting your search or status filter.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4">External User</th>
                  <th className="py-3 px-4">Login ID & Password</th>
                  <th className="py-3 px-4">Assigned Role</th>
                  <th className="py-3 px-4">Organization & Contact</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredUsers.map(u => {
                  const isActive = u.loginEnabled !== false;
                  const isSuperTarget = u.role === 'Super Admin';
                  const rowLockedForAdmin = !isSuperAdmin && isSuperTarget;
                  const isSelf = currentUser?.id === u.id;
                  const isPwVisible = Boolean(revealedPasswords[u.id]);

                  return (
                    <tr key={u.id} className="hover:bg-slate-800/30 transition">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-300 font-bold text-xs shrink-0">
                            {u.name.split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase()}
                          </div>
                          <div>
                            <p className="font-bold text-white">{u.name}</p>
                            <p className="text-[10px] text-slate-400 font-mono">
                              {u.userCode} • Non-Employee
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="space-y-1">
                          <p className="font-mono text-cyan-300 font-semibold">{u.username}</p>
                          <p className="font-mono text-[10px] text-slate-400">{u.authEmail}</p>
                          {u.loginPassword && (
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[11px] bg-slate-950 border border-slate-800 px-2 py-0.5 rounded text-slate-200">
                                {isPwVisible ? u.loginPassword : '••••••••'}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setRevealedPasswords(prev => ({ ...prev, [u.id]: !prev[u.id] }))
                                }
                                className="text-slate-400 hover:text-white p-0.5"
                                title={isPwVisible ? 'Hide password' : 'Reveal password'}
                              >
                                {isPwVisible ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                            u.role === 'Super Admin'
                              ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                              : u.role === 'Admin'
                                ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                                : 'bg-slate-800 text-slate-200 border-slate-700'
                          }`}
                        >
                          <ShieldCheck className="w-3 h-3" />
                          <span>{u.role}</span>
                        </span>
                        {Array.isArray(u.allowedModules) && u.allowedModules.length > 0 && (
                          <p className="text-[10px] text-slate-400 mt-1">
                            Custom: {u.allowedModules.length} modules
                          </p>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-slate-300">
                        <div className="space-y-0.5">
                          <p className="flex items-center gap-1 text-[11px]">
                            <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{u.organization || 'External Access'}</span>
                          </p>
                          {u.designation && (
                            <p className="text-[10px] text-slate-400">{u.designation}</p>
                          )}
                          {u.email && (
                            <p className="flex items-center gap-1 text-[10px] text-slate-400">
                              <Mail className="w-3 h-3 shrink-0" />
                              <span>{u.email}</span>
                            </p>
                          )}
                          {u.phone && (
                            <p className="flex items-center gap-1 text-[10px] text-slate-400">
                              <Phone className="w-3 h-3 shrink-0" />
                              <span>{u.phone}</span>
                            </p>
                          )}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                            isActive
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                          }`}
                        >
                          {isActive ? 'Active' : 'Suspended'}
                        </span>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleCopyCredentials(u)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
                            title="Copy login credentials"
                          >
                            {copiedId === u.id ? (
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {!rowLockedForAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditForm(u)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-cyan-600/30 text-cyan-300 transition"
                                title="Edit account & reset password"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>

                              <button
                                type="button"
                                disabled={isSelf}
                                onClick={() => {
                                  const res = toggleExternalUserLoginAccess(u.id, !isActive);
                                  setFeedback({
                                    type: res.success ? 'success' : 'error',
                                    text: res.message
                                  });
                                }}
                                className={`p-1.5 rounded-lg transition disabled:opacity-40 ${
                                  isActive
                                    ? 'bg-slate-800 hover:bg-amber-600/30 text-amber-300'
                                    : 'bg-slate-800 hover:bg-emerald-600/30 text-emerald-300'
                                }`}
                                title={isActive ? 'Suspend login' : 'Activate login'}
                              >
                                {isActive ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                              </button>

                              {confirmDeleteId === u.id ? (
                                <div className="flex items-center gap-1 bg-rose-950/80 border border-rose-500/40 rounded-lg px-1.5 py-0.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const res = deleteExternalUser(u.id);
                                      setConfirmDeleteId(null);
                                      setFeedback({
                                        type: res.success ? 'success' : 'error',
                                        text: res.message
                                      });
                                    }}
                                    className="text-[10px] font-bold text-rose-300 hover:text-white px-1"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="text-[10px] text-slate-400 hover:text-white px-1"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isSelf}
                                  onClick={() => setConfirmDeleteId(u.id)}
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-600/30 text-rose-300 transition disabled:opacity-40"
                                  title="Delete external user"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
