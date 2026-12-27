import React, { useState, useMemo, useEffect } from 'react';
import { useHR } from '../context/HRContext';
import { 
  ApprovalWorkflowConfig, 
  WorkflowModuleKey, 
  ApproverRef, 
  WorkflowScopeType,
  Employee 
} from '../types';
import { 
  WORKFLOW_MODULE_DEFINITIONS, 
  createApproverRefFromEmployee, 
  createEmptyApproverRef,
  DEFAULT_TENANT_ID,
  getSuggestedApprover
} from '../utils/workflowApproverUtils';
import { EmployeeSearchPicker } from './EmployeeSearchPicker';
import { 
  ShieldCheck, 
  AlertTriangle, 
  CheckCircle2, 
  Mail, 
  UserCheck, 
  UserPlus, 
  ArrowUp, 
  ArrowDown, 
  Sliders, 
  Plus, 
  Trash2, 
  Edit3, 
  Save, 
  RotateCcw, 
  Lock, 
  CalendarRange, 
  Award, 
  UserMinus, 
  CreditCard, 
  Wallet, 
  ShoppingCart, 
  FileCheck, 
  TrendingUp, 
  Clock, 
  PlaneTakeoff, 
  Coins, 
  FileSpreadsheet,
  Building2,
  Briefcase,
  History,
  Send,
  X,
  HardHat,
  ArrowRight,
  ArrowLeftRight,
  Package
} from 'lucide-react';

export const ApprovalWorkflowSettingsView: React.FC = () => {
  const { 
    company, 
    employees, 
    projects, 
    departments, 
    currentRole, 
    currentUser,
    approvalWorkflowConfigs,
    saveAllApprovalWorkflowConfigs,
    resetApprovalWorkflowConfigsToDefault,
    approvalNotificationLogs,
    updateEmployee
  } = useHR();

  const currentTenantId = (company?.tenantId || DEFAULT_TENANT_ID).toLowerCase();

  // Active module tab
  const [selectedModule, setSelectedModule] = useState<WorkflowModuleKey>('leave');
  const [activeSubTab, setActiveSubTab] = useState<'matrix' | 'logs'>('matrix');

  // Working draft of configs for editing
  const [draftConfigs, setDraftConfigs] = useState<ApprovalWorkflowConfig[]>(() => {
    return approvalWorkflowConfigs.map(c => ({
      ...c,
      approver: { ...c.approver },
      backupApprover: c.backupApprover ? { ...c.backupApprover } : undefined
    }));
  });

  // Sync draft if external configs change and not dirty
  const [isDirty, setIsDirty] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [saveErrorMsg, setSaveErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isDirty) {
      setDraftConfigs(
        approvalWorkflowConfigs.map(c => ({
          ...c,
          approver: { ...c.approver },
          backupApprover: c.backupApprover ? { ...c.backupApprover } : undefined
        }))
      );
    }
  }, [approvalWorkflowConfigs, isDirty]);

  // Missing email inline edit state: map employeeId -> email input
  const [inlineEmailEdits, setInlineEmailEdits] = useState<Record<string, string>>({});
  const [emailSavingId, setEmailSavingId] = useState<string | null>(null);

  // New Override Modal state
  const [showOverrideModal, setShowOverrideModal] = useState(false);
  const [overrideStageKey, setOverrideStageKey] = useState<string>('');
  const [overrideScopeType, setOverrideScopeType] = useState<'Project' | 'Department'>('Project');
  const [overrideScopeValue, setOverrideScopeValue] = useState<string>('');
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);

  // Active employees for this tenant only
  const tenantActiveEmployees = useMemo(() => {
    return employees.filter(e => {
      const isAct = e.status === 'Active' || e.status === 'Probation' || e.status === 'On Leave' || e.is_active === true;
      if (!isAct) return false;
      const empTenant = (e.tenantId || DEFAULT_TENANT_ID).trim().toLowerCase();
      return empTenant === currentTenantId;
    });
  }, [employees, currentTenantId]);

  // Total unassigned stages across all modules
  const unassignedSummary = useMemo(() => {
    let unassignedCount = 0;
    const modulesWithUnassigned: Array<{ moduleKey: WorkflowModuleKey; stageLabels: string[] }> = [];

    (Object.keys(WORKFLOW_MODULE_DEFINITIONS) as WorkflowModuleKey[]).forEach(mKey => {
      const def = WORKFLOW_MODULE_DEFINITIONS[mKey];
      let mConfigs = draftConfigs.filter(c => 
        c.active !== false && 
        c.moduleKey === mKey && 
        (!c.tenantId || c.tenantId.toLowerCase() === currentTenantId)
      );
      if (mConfigs.length === 0) {
        mConfigs = draftConfigs.filter(c =>
          c.active !== false &&
          c.moduleKey === mKey &&
          (!c.tenantId || c.tenantId.toLowerCase() === DEFAULT_TENANT_ID)
        );
      }

      const unassignedForModule: string[] = [];
      def.stages.forEach(st => {
        const conf = mConfigs.find(c => c.stageKey === st.stageKey && (c.scopeType === 'Global' || !c.scopeType));
        const isEnabled = conf ? conf.enabled : true;
        if (isEnabled) {
          const hasApprover = Boolean(conf?.approver?.employeeId && conf.approver.name && conf.approver.email);
          if (!hasApprover) {
            unassignedCount++;
            unassignedForModule.push(conf?.stageLabel || st.stageLabel);
          }
        }
      });

      if (unassignedForModule.length > 0) {
        modulesWithUnassigned.push({ moduleKey: mKey, stageLabels: unassignedForModule });
      }
    });

    return { count: unassignedCount, modules: modulesWithUnassigned };
  }, [draftConfigs, currentTenantId]);

  // Current module's configs sorted by order
  const currentModuleConfigs = useMemo(() => {
    let list = draftConfigs.filter(
      c => c.active !== false && c.moduleKey === selectedModule && (!c.tenantId || c.tenantId.toLowerCase() === currentTenantId)
    );
    if (list.length === 0) {
      list = draftConfigs.filter(
        c => c.active !== false && c.moduleKey === selectedModule && (!c.tenantId || c.tenantId.toLowerCase() === DEFAULT_TENANT_ID)
      );
    }
    return list.sort((a, b) => a.order - b.order);
  }, [draftConfigs, selectedModule, currentTenantId]);

  // Module icon renderer
  const getModuleIcon = (key: WorkflowModuleKey) => {
    switch (key) {
      case 'leave': return CalendarRange;
      case 'appraisal': return Award;
      case 'separation': return UserMinus;
      case 'payroll': return CreditCard;
      case 'pettyCash': return Wallet;
      case 'purchaseOrder': return ShoppingCart;
      case 'visaRenewal': return FileCheck;
      case 'careerHistory': return TrendingUp;
      case 'attendanceRegularization': return Clock;
      case 'leaveSalarySettlement': return PlaneTakeoff;
      case 'loan': return Coins;
      case 'finalSettlement': return FileSpreadsheet;
      case 'payrollAdjustment': return Sliders;
      case 'assetTransfer': return ArrowLeftRight;
      case 'assetDisposal': return Package;
      case 'accountingJournal':
      case 'journalVoucher':
      case 'arBadDebtWriteOff':
        return FileSpreadsheet;
      case 'accountingPeriodClose': return Lock;
      case 'accountingOpeningBalance':
      case 'supplierPayment':
        return Coins;
      default: return ShieldCheck;
    }
  };

  // Update a single config in draft
  const handleUpdateConfig = (configId: string, updates: Partial<ApprovalWorkflowConfig>) => {
    setDraftConfigs(prev => prev.map(c => c.id === configId ? { ...c, ...updates, updatedAt: new Date().toISOString() } : c));
    setIsDirty(true);
    setSaveErrorMsg(null);
  };

  // Reorder stages
  const handleMoveOrder = (configId: string, direction: 'up' | 'down') => {
    const list = [...currentModuleConfigs];
    const index = list.findIndex(c => c.id === configId);
    if (index < 0) return;
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === list.length - 1) return;

    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const tempOrder = list[index].order;
    list[index].order = list[targetIndex].order;
    list[targetIndex].order = tempOrder;

    setDraftConfigs(prev => {
      const updated = prev.map(c => {
        const matched = list.find(l => l.id === c.id);
        return matched ? { ...c, order: matched.order } : c;
      });
      return updated;
    });
    setIsDirty(true);
  };

  // Toggle stage enabled (enforce at least one stage stays enabled)
  const handleToggleStageEnabled = (configId: string, currentEnabled: boolean) => {
    const targetConfig = currentModuleConfigs.find(c => c.id === configId);
    if (!targetConfig) return;

    if (currentEnabled) {
      // Trying to disable: check how many other global stages are enabled
      const enabledCount = currentModuleConfigs.filter(c => c.enabled && (c.scopeType === 'Global' || !c.scopeType)).length;
      if (enabledCount <= 1 && (targetConfig.scopeType === 'Global' || !targetConfig.scopeType)) {
        setSaveErrorMsg(`Cannot disable stage "${targetConfig.stageLabel}". At least one approval stage must remain enabled in ${WORKFLOW_MODULE_DEFINITIONS[selectedModule]?.label || 'the module'}.`);
        return;
      }
    }

    handleUpdateConfig(configId, { enabled: !currentEnabled });
  };

  // Assign primary approver
  const handleSelectPrimaryApprover = (configId: string, emp: Employee) => {
    const approverRef = createApproverRefFromEmployee(emp);
    handleUpdateConfig(configId, { approver: approverRef });
  };

  // Assign backup approver
  const handleSelectBackupApprover = (configId: string, emp: Employee) => {
    const backupRef = createApproverRefFromEmployee(emp);
    handleUpdateConfig(configId, { backupApprover: backupRef });
  };

  // Remove backup approver
  const handleRemoveBackupApprover = (configId: string) => {
    handleUpdateConfig(configId, { backupApprover: undefined });
  };

  // Save inline email edit back to Employee Directory record
  const handleSaveInlineEmail = async (employeeId: string, configId: string) => {
    const emailValue = inlineEmailEdits[employeeId]?.trim();
    if (!emailValue || !emailValue.includes('@')) {
      setSaveErrorMsg('Please enter a valid email address with an @ domain.');
      return;
    }

    setEmailSavingId(employeeId);
    try {
      updateEmployee(employeeId, { email: emailValue });
      // Update draft approver reference email
      setDraftConfigs(prev => prev.map(c => {
        let updated = { ...c };
        if (c.approver.employeeId === employeeId) {
          updated.approver = { ...updated.approver, email: emailValue };
        }
        if (c.backupApprover?.employeeId === employeeId) {
          updated.backupApprover = { ...updated.backupApprover, email: emailValue };
        }
        return updated;
      }));
      setSaveSuccessMsg(`✓ Email for employee saved directly to Employee Directory!`);
      setTimeout(() => setSaveSuccessMsg(null), 4000);
    } catch (e: any) {
      setSaveErrorMsg(`Failed to save email: ${e?.message || 'Server error'}`);
    } finally {
      setEmailSavingId(null);
    }
  };

  // Add Project / Department Scope Override
  const handleCreateOverride = () => {
    if (!overrideStageKey) {
      setSaveErrorMsg('Please select a stage for the override.');
      return;
    }
    if (!overrideScopeValue) {
      setSaveErrorMsg(`Please select a ${overrideScopeType.toLowerCase()} for the override.`);
      return;
    }

    // Check if an override already exists for this stage & scope
    const existing = draftConfigs.find(c => 
      c.moduleKey === selectedModule && 
      c.stageKey === overrideStageKey && 
      c.scopeType === overrideScopeType && 
      c.scopeValue?.toLowerCase() === overrideScopeValue.toLowerCase()
    );

    if (existing) {
      setSaveErrorMsg(`An override for stage "${existing.stageLabel}" on ${overrideScopeType} "${overrideScopeValue}" already exists.`);
      return;
    }

    const baseStage = WORKFLOW_MODULE_DEFINITIONS[selectedModule]?.stages.find(s => s.stageKey === overrideStageKey);
    const newConfig: ApprovalWorkflowConfig = {
      id: `wf-${currentTenantId}-${selectedModule}-${overrideStageKey}-${overrideScopeType.toLowerCase()}-${Date.now()}`,
      tenantId: currentTenantId,
      moduleKey: selectedModule,
      stageKey: overrideStageKey,
      stageLabel: `${baseStage?.stageLabel || overrideStageKey} (${overrideScopeType}: ${overrideScopeValue})`,
      roleTitle: baseStage?.roleTitle || 'Approver',
      order: baseStage?.order || 1,
      enabled: true,
      scopeType: overrideScopeType,
      scopeValue: overrideScopeValue,
      approver: createEmptyApproverRef(),
      notifyByEmail: true,
      active: true,
      updatedBy: currentUser?.name || 'Admin',
      updatedAt: new Date().toISOString()
    };

    setDraftConfigs(prev => [...prev, newConfig]);
    setIsDirty(true);
    setShowOverrideModal(false);
    setOverrideStageKey('');
    setOverrideScopeValue('');
    setSaveSuccessMsg(`✓ Added ${overrideScopeType} override for "${overrideScopeValue}". Please assign the designated approver.`);
    setTimeout(() => setSaveSuccessMsg(null), 4000);
  };

  // Delete an override
  const handleDeleteOverride = (configId: string) => {
    setDraftConfigs(prev => prev.filter(c => c.id !== configId));
    setIsDirty(true);
  };

  // Save all configs
  const handleSaveAll = async () => {
    setSaveErrorMsg(null);

    // Validate that every ENABLED primary approver has an email
    for (const conf of draftConfigs) {
      if (conf.enabled && conf.approver.employeeId) {
        if (!conf.approver.email || !conf.approver.email.trim()) {
          setSaveErrorMsg(
            `Approver "${conf.approver.name}" on stage "${conf.stageLabel}" has NO email address! You must add an email before saving to enable notification dispatch.`
          );
          setSelectedModule(conf.moduleKey);
          return;
        }
      }
    }

    try {
      await saveAllApprovalWorkflowConfigs(draftConfigs);
      setIsDirty(false);
      setSaveSuccessMsg('✓ Approval Workflow Settings successfully persisted to backend and synchronized in real time!');
      setTimeout(() => setSaveSuccessMsg(null), 5000);
    } catch (err: any) {
      setSaveErrorMsg(`Failed saving workflow configurations: ${err?.message || 'Error'}`);
    }
  };

  // Reset to default (opens in-app confirmation modal)
  const handleResetDefaults = () => {
    setShowResetConfirmModal(true);
  };

  const confirmResetDefaults = async () => {
    setShowResetConfirmModal(false);
    try {
      await resetApprovalWorkflowConfigsToDefault(currentTenantId);
      setIsDirty(false);
      setSaveSuccessMsg('✓ Workflow stages reset to initial template with empty approvers.');
      setTimeout(() => setSaveSuccessMsg(null), 4000);
    } catch (e: any) {
      setSaveErrorMsg(`Reset failed: ${e?.message || 'Error'}`);
    }
  };

  // Security gate: only Super Admin and HR Admin
  if (currentRole !== 'Super Admin' && currentRole !== 'HR Admin') {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-4 shadow-xl">
        <div className="w-14 h-14 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
          <Lock className="w-7 h-7" />
        </div>
        <h2 className="text-lg font-bold text-white tracking-tight">Approval Workflow Settings Restricted</h2>
        <p className="text-xs text-slate-400 max-w-md mx-auto leading-relaxed">
          Configuring enterprise approval hierarchies, stage approver assignments, and automated notification dispatches is strictly restricted to Super Admin and HR Admin.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">

      {/* Header Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 -mr-16 -mt-16 w-80 h-80 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 pb-6 border-b border-slate-800">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-gradient-to-r from-cyan-500/20 to-blue-500/20 border border-cyan-500/40 rounded-full text-cyan-300 text-xs font-bold uppercase tracking-wider">
              <ShieldCheck className="w-3.5 h-3.5" />
              Per-Company Dynamic Approval Governance
            </div>
            <h1 className="text-xl md:text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
              Approval Workflow Settings
            </h1>
            <p className="text-slate-400 text-xs max-w-4xl leading-relaxed">
              Manually assign designated approvers from the Employee Directory for all ERP approval workflows. Capture and verify approver email addresses for automated email dispatches, configure optional backup approvers, and establish Project or Department overrides.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold border border-slate-700 transition flex items-center gap-1.5"
              title="Reset workflow stages to initial defaults"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Defaults</span>
            </button>

            <button
              type="button"
              onClick={handleSaveAll}
              disabled={!isDirty}
              className={`px-5 py-2.5 rounded-xl text-xs font-bold shadow-lg transition flex items-center gap-2 cursor-pointer ${
                isDirty
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white shadow-emerald-500/25 ring-2 ring-emerald-400/30'
                  : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
              }`}
            >
              <Save className="w-4 h-4" />
              <span>{isDirty ? 'Save Workflow Settings *' : 'Settings Saved'}</span>
            </button>
          </div>
        </div>

        {/* Global Unassigned Alert Summary */}
        <div className="mt-4 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            {unassignedSummary.count > 0 ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded-full font-bold">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                <span>{unassignedSummary.count} Approval Stages Require Assignment</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 rounded-full font-bold">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>All Enabled Approval Stages Fully Configured</span>
              </span>
            )}
            <span className="text-slate-400 hidden md:inline">
              Tenant: <strong className="text-slate-200 font-mono">{currentTenantId}</strong> ({company?.name || 'Company Profile'})
            </span>
          </div>

          {/* SubTab switcher: Matrix vs Notification Logs */}
          <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setActiveSubTab('matrix')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                activeSubTab === 'matrix' ? 'bg-cyan-500 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Workflow Matrix</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('logs')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                activeSubTab === 'logs' ? 'bg-cyan-500 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Notification Logs ({approvalNotificationLogs.length})</span>
            </button>
          </div>
        </div>

        {/* Feedback Messages */}
        {saveSuccessMsg && (
          <div className="mt-4 p-3 bg-emerald-950/60 border border-emerald-500/40 rounded-xl text-emerald-200 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{saveSuccessMsg}</span>
          </div>
        )}
        {saveErrorMsg && (
          <div className="mt-4 p-3 bg-rose-950/60 border border-rose-500/40 rounded-xl text-rose-200 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{saveErrorMsg}</span>
          </div>
        )}
      </div>

      {activeSubTab === 'matrix' && (
        <div className="space-y-6">

          {/* Module Selector Tabs Bar */}
          <div className="bg-slate-900/80 p-2 rounded-2xl border border-slate-800 backdrop-blur-xl flex items-center gap-2 overflow-x-auto shadow-lg">
            {(Object.keys(WORKFLOW_MODULE_DEFINITIONS) as WorkflowModuleKey[]).map(mKey => {
              const def = WORKFLOW_MODULE_DEFINITIONS[mKey];
              const Icon = getModuleIcon(mKey);
              const isSelected = selectedModule === mKey;
              const hasMissing = unassignedSummary.modules.some(m => m.moduleKey === mKey);

              return (
                <button
                  key={mKey}
                  type="button"
                  onClick={() => {
                    setSelectedModule(mKey);
                    setSaveErrorMsg(null);
                  }}
                  className={`flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs whitespace-nowrap transition-all shrink-0 cursor-pointer ${
                    isSelected
                      ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/50 text-white font-bold shadow-[0_0_15px_rgba(6,182,212,0.25)]'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/60 font-medium border border-transparent'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isSelected ? 'text-cyan-300' : 'text-slate-400'}`} />
                  <span>{def.label}</span>
                  {hasMissing && (
                    <span className="w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)]" title="Unassigned stages" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Module Header & Scope Override Action */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <span>{WORKFLOW_MODULE_DEFINITIONS[selectedModule]?.label} Approval Chain</span>
                </h3>
                <span className="text-[10px] bg-slate-800 text-slate-300 border border-slate-700 px-2 py-0.5 rounded-md font-mono">
                  {currentModuleConfigs.length} Stages Configured
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                {WORKFLOW_MODULE_DEFINITIONS[selectedModule]?.description}
              </p>
            </div>

            {/* Scope Override Button (For stages that support Project / Dept overrides) */}
            {WORKFLOW_MODULE_DEFINITIONS[selectedModule]?.stages.some(s => s.canScopeOverride) && (
              <button
                type="button"
                onClick={() => {
                  const firstEligible = WORKFLOW_MODULE_DEFINITIONS[selectedModule].stages.find(s => s.canScopeOverride);
                  setOverrideStageKey(firstEligible?.stageKey || '');
                  setOverrideScopeType('Project');
                  setOverrideScopeValue(projects[0]?.name || '');
                  setShowOverrideModal(true);
                }}
                className="px-3.5 py-2 bg-gradient-to-r from-purple-600/30 to-indigo-600/30 hover:from-purple-600/40 hover:to-indigo-600/40 text-purple-200 border border-purple-500/40 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shrink-0 shadow-sm"
              >
                <Plus className="w-3.5 h-3.5 text-purple-400" />
                <span>+ Add Project / Department Override</span>
              </button>
            )}
          </div>

          {/* Leave Routing Blueprint Reference (Moved from Leave Management into Settings) */}
          {selectedModule === 'leave' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-slate-900 border border-cyan-500/30 rounded-2xl p-4">
                <div className="flex items-center gap-2 mb-2.5">
                  <span className="p-1.5 bg-cyan-500/20 text-cyan-300 rounded-lg">
                    <HardHat className="w-4 h-4" />
                  </span>
                  <div>
                    <h4 className="text-xs font-bold text-slate-100 uppercase tracking-wide">Worker Approval Workflow</h4>
                    <span className="text-[10px] text-cyan-400 font-medium">4-Tier Sequential Escalation</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300 bg-slate-950/80 p-2.5 rounded-xl border border-slate-800 font-medium">
                  <span>1. Project Engineer</span>
                  <ArrowRight className="w-3 h-3 text-slate-500 shrink-0" />
                  <span>2. Project Manager</span>
                  <ArrowRight className="w-3 h-3 text-slate-500 shrink-0" />
                  <span>3. HR Manager</span>
                  <ArrowRight className="w-3 h-3 text-slate-500 shrink-0" />
                  <span className="text-purple-300 font-bold">4. General Manager</span>
                </div>
                <p className="text-[10px] text-slate-400 mt-2">
                  Site Engineer reviews field coverage → PM verifies project delivery → HR checks Qatar Law balances → GM issues executive approval.
                </p>
              </div>

              <div className="bg-slate-900 border border-purple-500/30 rounded-2xl p-4">
                <div className="flex items-center gap-2 mb-2.5">
                  <span className="p-1.5 bg-purple-500/20 text-purple-300 rounded-lg">
                    <Briefcase className="w-4 h-4" />
                  </span>
                  <div>
                    <h4 className="text-xs font-bold text-slate-100 uppercase tracking-wide">Staff Leave Application Track</h4>
                    <span className="text-[10px] text-purple-400 font-medium">3-Tier Direct Management Route</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-300 bg-slate-950/80 p-2.5 rounded-xl border border-slate-800 font-medium">
                  <span>1. Project Manager</span>
                  <ArrowRight className="w-3 h-3 text-slate-500 shrink-0" />
                  <span>2. HR Manager</span>
                  <ArrowRight className="w-3 h-3 text-slate-500 shrink-0" />
                  <span className="text-purple-300 font-bold">3. General Manager</span>
                </div>
                <p className="text-[10px] text-slate-400 mt-2">
                  Staff route directly to Project/Dept Manager for operational delegation → HR Manager statutory check → GM final authorization.
                </p>
              </div>
            </div>
          )}

          {/* Stages Table / Matrix */}
          <div className="space-y-4">
            {currentModuleConfigs.map((config, idx) => {
              const isGlobal = config.scopeType === 'Global' || !config.scopeType;
              const hasPrimary = Boolean(config.approver?.employeeId && config.approver.name);
              const primaryNeedsEmail = hasPrimary && (!config.approver.email || !config.approver.email.trim());
              const hasBackup = Boolean(config.backupApprover?.employeeId && config.backupApprover.name);
              const backupNeedsEmail = hasBackup && (!config.backupApprover?.email || !config.backupApprover.email.trim());

              return (
                <div 
                  key={config.id}
                  className={`bg-slate-900 border rounded-2xl p-5 shadow-lg transition-all ${
                    !config.enabled
                      ? 'border-slate-800/60 opacity-65 bg-slate-950/40'
                      : primaryNeedsEmail
                      ? 'border-rose-500/50 ring-1 ring-rose-500/20'
                      : !hasPrimary
                      ? 'border-amber-500/40'
                      : 'border-slate-800'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
                    
                    {/* Stage Header & Metadata Controls */}
                    <div className="space-y-3 min-w-[280px] max-w-sm">
                      <div className="flex items-center gap-2">
                        {/* Order Badge & Reorder Controls */}
                        <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg p-0.5">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveOrder(config.id, 'up')}
                            className="p-1 text-slate-400 hover:text-white disabled:opacity-30 disabled:hover:text-slate-400"
                            title="Move Stage Up"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <span className="px-2 text-xs font-mono font-bold text-amber-400">
                            #{config.order}
                          </span>
                          <button
                            type="button"
                            disabled={idx === currentModuleConfigs.length - 1}
                            onClick={() => handleMoveOrder(config.id, 'down')}
                            className="p-1 text-slate-400 hover:text-white disabled:opacity-30 disabled:hover:text-slate-400"
                            title="Move Stage Down"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Enable / Disable Stage Toggle */}
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={config.enabled}
                            onChange={() => handleToggleStageEnabled(config.id, config.enabled)}
                            className="w-4 h-4 rounded text-cyan-600 focus:ring-cyan-500 bg-slate-800 border-slate-700 cursor-pointer"
                          />
                          <span className={`text-xs font-bold ${config.enabled ? 'text-emerald-400' : 'text-slate-500'}`}>
                            {config.enabled ? 'Enabled' : 'Disabled (Skipped)'}
                          </span>
                        </label>

                        {/* Scope Badge */}
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                          isGlobal
                            ? 'bg-slate-800 text-slate-300 border-slate-700'
                            : config.scopeType === 'Project'
                            ? 'bg-purple-500/20 text-purple-300 border-purple-500/40'
                            : 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40'
                        }`}>
                          {isGlobal ? 'Global' : `${config.scopeType}: ${config.scopeValue}`}
                        </span>

                        {!isGlobal && (
                          <button
                            type="button"
                            onClick={() => handleDeleteOverride(config.id)}
                            className="p-1 text-slate-500 hover:text-rose-400 transition"
                            title="Delete this override stage"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Stage Label editable */}
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                          Stage Label
                        </label>
                        <input
                          type="text"
                          value={config.stageLabel}
                          onChange={e => handleUpdateConfig(config.id, { stageLabel: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white font-semibold focus:outline-none focus:ring-1 focus:ring-cyan-500"
                          placeholder="e.g. HR Manager Review"
                        />
                      </div>

                      {/* Role Title shown on screen and printed PDF */}
                      <div>
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                          Role Title (Shown on Screens &amp; PDFs)
                        </label>
                        <input
                          type="text"
                          value={config.roleTitle}
                          onChange={e => handleUpdateConfig(config.id, { roleTitle: e.target.value })}
                          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-cyan-300 font-mono focus:outline-none focus:ring-1 focus:ring-cyan-500"
                          placeholder="e.g. Managing Director"
                        />
                      </div>

                      {/* Email Notification Toggle */}
                      <div className="pt-1">
                        <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-300">
                          <input
                            type="checkbox"
                            checked={config.notifyByEmail}
                            onChange={e => handleUpdateConfig(config.id, { notifyByEmail: e.target.checked })}
                            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500 bg-slate-800 border-slate-700 cursor-pointer"
                          />
                          <Mail className="w-3.5 h-3.5 text-blue-400" />
                          <span>Dispatch email notification on approval pending</span>
                        </label>
                      </div>
                    </div>

                    {/* Primary & Backup Approver Selection Matrix */}
                    <div className="flex-1 space-y-4">
                      
                      {/* Primary Approver Card */}
                      <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
                            <UserCheck className="w-4 h-4 text-emerald-400" />
                            <span>Primary Assigned Approver</span>
                            <span className="text-rose-400">*</span>
                          </span>

                          {!hasPrimary ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                              ⚠️ Not Assigned
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                              ✓ Assigned
                            </span>
                          )}
                        </div>

                        {/* Employee Search Picker */}
                        <EmployeeSearchPicker
                          employees={tenantActiveEmployees}
                          selectedEmployeeId={config.approver?.employeeId || ''}
                          onSelectEmployee={(emp) => handleSelectPrimaryApprover(config.id, emp)}
                          placeholder="Select approver from active employee directory..."
                          label=""
                          required={config.enabled}
                          disabled={!config.enabled}
                        />

                        {/* Read-Only Chips for Selected Approver */}
                        {hasPrimary && (
                          <div className="pt-2 border-t border-slate-800/80 space-y-2">
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <span className="px-2.5 py-1 bg-slate-800 border border-slate-700 rounded-lg text-slate-200 font-bold">
                                {config.approver.name}
                              </span>
                              <span className="px-2 py-1 bg-slate-800/60 border border-slate-700/60 rounded-lg text-amber-300 font-mono text-[11px]">
                                Emp ID: #{config.approver.empNo || 'N/A'}
                              </span>
                              <span className="px-2 py-1 bg-slate-800/60 border border-slate-700/60 rounded-lg text-cyan-300 text-[11px]">
                                {config.approver.designation || 'Staff'}
                              </span>
                              {config.approver.department && (
                                <span className="px-2 py-1 bg-slate-800/60 border border-slate-700/60 rounded-lg text-slate-400 text-[11px]">
                                  {config.approver.department}
                                </span>
                              )}

                              {config.approver.email ? (
                                <span className="px-2 py-1 bg-blue-500/15 border border-blue-500/30 rounded-lg text-blue-300 font-mono text-[11px] flex items-center gap-1">
                                  <Mail className="w-3 h-3 text-blue-400" />
                                  <span>{config.approver.email}</span>
                                </span>
                              ) : (
                                <span className="px-2 py-1 bg-rose-500/20 border border-rose-500/40 rounded-lg text-rose-300 font-bold text-[11px] flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3 text-rose-400" />
                                  <span>No Email Captured</span>
                                </span>
                              )}
                            </div>

                            {/* Missing Email Alert & Inline Email Capture */}
                            {primaryNeedsEmail && (
                              <div className="p-3 bg-rose-950/70 border border-rose-500/50 rounded-xl space-y-2 text-xs">
                                <div className="flex items-center gap-2 text-rose-300 font-bold">
                                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                                  <span>Approver Has No Email Address Registered</span>
                                </div>
                                <p className="text-[11px] text-rose-200/90 leading-relaxed">
                                  Under enterprise governance, every approver must have a valid corporate email to receive automated pending action notices. Enter email below to save it directly to their Employee Directory record:
                                </p>
                                <div className="flex items-center gap-2">
                                  <input
                                    type="email"
                                    value={inlineEmailEdits[config.approver.employeeId] !== undefined ? inlineEmailEdits[config.approver.employeeId] : ''}
                                    onChange={e => setInlineEmailEdits({ ...inlineEmailEdits, [config.approver.employeeId]: e.target.value })}
                                    placeholder="e.g. manager@anupomtrading.local"
                                    className="flex-1 bg-slate-900 border border-rose-500/50 rounded-lg px-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:ring-1 focus:ring-rose-400"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => handleSaveInlineEmail(config.approver.employeeId, config.id)}
                                    disabled={emailSavingId === config.approver.employeeId}
                                    className="px-3 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-bold transition shadow shrink-0"
                                  >
                                    {emailSavingId === config.approver.employeeId ? 'Saving...' : 'Save Email'}
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Optional Backup Approver Section */}
                      <div className="bg-slate-950/40 p-3.5 rounded-xl border border-slate-800/80 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold text-slate-300 flex items-center gap-1.5">
                            <UserPlus className="w-3.5 h-3.5 text-cyan-400" />
                            <span>Optional Backup Approver (Used when primary is on leave or unavailable)</span>
                          </span>

                          {hasBackup && (
                            <button
                              type="button"
                              onClick={() => handleRemoveBackupApprover(config.id)}
                              className="text-[10px] text-slate-400 hover:text-rose-400 underline"
                            >
                              Remove Backup
                            </button>
                          )}
                        </div>

                        <EmployeeSearchPicker
                          employees={tenantActiveEmployees.filter(e => e.id !== config.approver?.employeeId)}
                          selectedEmployeeId={config.backupApprover?.employeeId || ''}
                          onSelectEmployee={(emp) => handleSelectBackupApprover(config.id, emp)}
                          placeholder="Search backup approver from active employees..."
                          label=""
                          required={false}
                          disabled={!config.enabled}
                        />

                        {hasBackup && (
                          <div className="flex flex-wrap items-center gap-2 text-xs pt-1">
                            <span className="px-2 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-300 font-semibold">
                              {config.backupApprover?.name}
                            </span>
                            <span className="px-1.5 py-0.5 bg-slate-800 text-amber-300 font-mono text-[10px] rounded">
                              #{config.backupApprover?.empNo}
                            </span>
                            <span className="px-1.5 py-0.5 bg-slate-800 text-cyan-300 text-[10px] rounded">
                              {config.backupApprover?.designation}
                            </span>
                            {config.backupApprover?.email && (
                              <span className="px-1.5 py-0.5 bg-blue-500/10 text-blue-300 font-mono text-[10px] rounded">
                                {config.backupApprover.email}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                    </div>

                  </div>
                </div>
              );
            })}
          </div>

        </div>
      )}

      {/* SUBTAB 2: NOTIFICATION AUDIT LOGS */}
      {activeSubTab === 'logs' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-slate-800 pb-4">
            <div>
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <History className="w-4 h-4 text-cyan-400" />
                <span>Approval Email Notification Dispatch Logs</span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Real-time log of automated notification emails dispatched to manually assigned approvers across all ERP workflows.
              </p>
            </div>
          </div>

          {approvalNotificationLogs.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">
              No approval notifications dispatched yet. As requests are submitted or forwarded, dispatched notification audit records will appear here.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] text-slate-400 font-semibold uppercase tracking-wider">
                    <th className="py-2.5 px-3">Sent At</th>
                    <th className="py-2.5 px-3">Module</th>
                    <th className="py-2.5 px-3">Record Ref</th>
                    <th className="py-2.5 px-3">Stage Label</th>
                    <th className="py-2.5 px-3">Recipient Approver</th>
                    <th className="py-2.5 px-3">Email</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono text-[11px]">
                  {approvalNotificationLogs.map(log => (
                    <tr key={log.id} className="hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                        {new Date(log.sentAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 font-bold font-sans uppercase text-[10px]">
                          {log.moduleKey}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-bold text-white">{log.recordRef || log.recordId}</td>
                      <td className="py-2.5 px-3 font-sans text-slate-200">{log.stageLabel}</td>
                      <td className="py-2.5 px-3 font-sans font-semibold text-slate-200">{log.toName}</td>
                      <td className="py-2.5 px-3 text-blue-300">{log.toEmail || '(None)'}</td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          log.status === 'Sent'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                            : log.status === 'Failed'
                            ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                            : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        }`}>
                          {log.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MODAL: ADD PROJECT / DEPARTMENT SCOPE OVERRIDE */}
      {showOverrideModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl relative">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-cyan-400" />
                <span>Add Project / Department Approval Override</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowOverrideModal(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              Define a project-specific or department-specific approver override for site stages. Requests originating from the selected project or department will automatically route to this override approver before falling back to global defaults.
            </p>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Target Stage</label>
                <select
                  value={overrideStageKey}
                  onChange={e => setOverrideStageKey(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white font-semibold focus:outline-none"
                >
                  {WORKFLOW_MODULE_DEFINITIONS[selectedModule]?.stages
                    .filter(s => s.canScopeOverride)
                    .map(s => (
                      <option key={s.stageKey} value={s.stageKey}>
                        {s.stageLabel} ({s.roleTitle})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Override Scope Type</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOverrideScopeType('Project');
                      setOverrideScopeValue(projects[0]?.name || '');
                    }}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-2 ${
                      overrideScopeType === 'Project'
                        ? 'bg-purple-600/30 text-purple-200 border-purple-500'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                    <Briefcase className="w-3.5 h-3.5" />
                    <span>Project Override</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOverrideScopeType('Department');
                      setOverrideScopeValue(departments[0]?.name || '');
                    }}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-2 ${
                      overrideScopeType === 'Department'
                        ? 'bg-indigo-600/30 text-indigo-200 border-indigo-500'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>Department Override</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  Select {overrideScopeType}
                </label>
                {overrideScopeType === 'Project' ? (
                  <select
                    value={overrideScopeValue}
                    onChange={e => setOverrideScopeValue(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white font-semibold focus:outline-none"
                  >
                    {projects.map(p => (
                      <option key={p.id} value={p.name}>{p.name} ({p.code})</option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={overrideScopeValue}
                    onChange={e => setOverrideScopeValue(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white font-semibold focus:outline-none"
                  >
                    {departments.map(d => (
                      <option key={d.id} value={d.name}>{d.name} ({d.code})</option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowOverrideModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCreateOverride}
                className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white rounded-xl text-xs font-bold shadow"
              >
                Create Override Stage
              </button>
            </div>
          </div>
        </div>
      )}

      {showResetConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <h3 className="text-sm font-bold text-white">Reset Workflow Stages to Defaults?</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Reset all approval workflow stages to initial defaults for this organization? Any custom stage overrides and assigned approvers will be removed.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowResetConfirmModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmResetDefaults}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold shadow"
              >
                Reset to Defaults
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
