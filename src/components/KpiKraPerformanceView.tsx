import React, { useState, useMemo, useEffect } from 'react';
import { 
  Award, 
  Target, 
  TrendingUp, 
  Users, 
  Plus, 
  Search, 
  Filter, 
  CheckCircle2, 
  Clock, 
  AlertTriangle, 
  FileText, 
  Printer, 
  Edit3, 
  Trash2, 
  ChevronRight, 
  ChevronDown, 
  Sparkles, 
  Layers, 
  ShieldCheck, 
  DollarSign, 
  Star, 
  Building, 
  BookOpen, 
  Copy, 
  Save, 
  X, 
  HelpCircle,
  BarChart3,
  Calendar,
  UserCheck,
  Check,
  GitPullRequest,
  Lock
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { AppreciationCertificateModal } from './AppreciationCertificateModal';
import { Employee } from '../types';
import { 
  PerformanceAppraisal, 
  KpiKraTemplate, 
  KRAGroup, 
  KPIItem, 
  AppraisalCycle, 
  AppraisalStatus, 
  PerformanceGrade,
  KpiMetricUnit,
  KpiStatus
} from '../types';
import { calculateGrade } from '../utils/kpiKraSeedData';
import { KpiKraTemplateLibraryView } from './KpiKraTemplateLibraryView';
import { PerformanceAppraisalWorkflowView } from './PerformanceAppraisalWorkflowView';
import { authorizeWorkflowStageAction, isGenuineSuperAdminUser, DEFAULT_TENANT_ID } from '../utils/workflowApproverUtils';
import { getQatarTodayISO } from '../utils/qatarDateMoney';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

interface KpiKraViewProps {
  initialTab?: 'requests' | 'appraisals' | 'builder' | 'templates' | 'analytics';
}

export const KpiKraPerformanceView: React.FC<KpiKraViewProps> = ({ initialTab = 'requests' }) => {
  const { 
    performanceAppraisals, 
    addPerformanceAppraisal, 
    updatePerformanceAppraisal, 
    deletePerformanceAppraisal, 
    kpiTemplates, 
    addKpiTemplate, 
    generateAppraisalFromTemplate,
    appraisalRequests,
    employees, 
    departments, 
    company, 
    currentUser,
    currentRole,
    approvalWorkflowConfigs,
    canViewSalary
  } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);

  // Active View Tab
  const [activeTab, setActiveTab] = useState<'requests' | 'appraisals' | 'builder' | 'templates' | 'analytics'>(initialTab);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCycle, setSelectedCycle] = useState<string>('All');
  const [selectedDepartment, setSelectedDepartment] = useState<string>('All');
  const [selectedStatus, setSelectedStatus] = useState<string>('All');
  const [selectedGrade, setSelectedGrade] = useState<string>('All');

  // Selected Appraisal for Detail / Edit / Print Modal
  const [activeAppraisalModal, setActiveAppraisalModal] = useState<PerformanceAppraisal | null>(null);
  const [isEditingScorecard, setIsEditingScorecard] = useState(false);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [showDeleteConfirmId, setShowDeleteConfirmId] = useState<string | null>(null);
  const [loadedTemplateForBuilder, setLoadedTemplateForBuilder] = useState<KpiKraTemplate | null>(null);

  // Template Viewer Modal
  const [selectedTemplateForView, setSelectedTemplateForView] = useState<KpiKraTemplate | null>(null);
  const [showAssignTemplateModal, setShowAssignTemplateModal] = useState(false);
  const [assignTargetEmployeeId, setAssignTargetEmployeeId] = useState<string>('');
  const [assignTargetCycle, setAssignTargetCycle] = useState<AppraisalCycle>('Annual 2026');

  // Toast message
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [selectedTopPerformerForCert, setSelectedTopPerformerForCert] = useState<{ emp: Employee; rank: number; score: number } | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (selectedTopPerformerForCert) { setSelectedTopPerformerForCert(null); return; }
      if (showDeleteConfirmId) { setShowDeleteConfirmId(null); return; }
      if (showAssignTemplateModal) { setShowAssignTemplateModal(false); return; }
      if (selectedTemplateForView) { setSelectedTemplateForView(null); return; }
      if (showPrintModal) { setShowPrintModal(false); return; }
      if (activeAppraisalModal) { setActiveAppraisalModal(null); return; }
      if (loadedTemplateForBuilder) { setLoadedTemplateForBuilder(null); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedTopPerformerForCert, showDeleteConfirmId, showAssignTemplateModal, selectedTemplateForView, showPrintModal, activeAppraisalModal, loadedTemplateForBuilder]);

  // Filtered Appraisals
  const filteredAppraisals = useMemo(() => {
    return performanceAppraisals.filter(app => {
      const matchesSearch = 
        app.employeeName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        app.empNo.toLowerCase().includes(searchQuery.toLowerCase()) ||
        app.designation.toLowerCase().includes(searchQuery.toLowerCase()) ||
        app.appraisalNumber.toLowerCase().includes(searchQuery.toLowerCase());
      
      const matchesCycle = selectedCycle === 'All' || app.cycle === selectedCycle;
      const matchesDept = selectedDepartment === 'All' || app.department === selectedDepartment;
      const matchesStatus = selectedStatus === 'All' || app.status === selectedStatus;
      const matchesGrade = selectedGrade === 'All' || app.grade.startsWith(selectedGrade);

      return matchesSearch && matchesCycle && matchesDept && matchesStatus && matchesGrade;
    });
  }, [performanceAppraisals, searchQuery, selectedCycle, selectedDepartment, selectedStatus, selectedGrade]);

  // Key KPI Stats
  const stats = useMemo(() => {
    const total = performanceAppraisals.length;
    if (total === 0) {
      return { total: 0, avgScore: 0, completedCount: 0, gradeACount: 0, incrementsTotalQAR: 0 };
    }
    const sumScore = performanceAppraisals.reduce((sum, a) => sum + a.finalWeightedScore, 0);
    const avgScore = Math.round((sumScore / total) * 10) / 10;
    const completedCount = performanceAppraisals.filter(a => a.status === 'Finalized & Signed').length;
    const gradeACount = performanceAppraisals.filter(a => a.grade.startsWith('A')).length;
    const incrementsTotalQAR = performanceAppraisals.reduce((sum, a) => sum + (a.recommendedBonusQAR || 0), 0);

    return {
      total,
      avgScore,
      completedCount,
      gradeACount,
      incrementsTotalQAR
    };
  }, [performanceAppraisals]);

  const canAdvanceAppraisal = (appraisal: PerformanceAppraisal): boolean => {
    if (appraisal.status === 'Finalized & Signed') return false;
    if (isGenuineSuperAdminUser(currentUser, currentRole)) return true;

    const tid = (company?.tenantId || DEFAULT_TENANT_ID).toLowerCase();
    const common = {
      moduleKey: 'appraisal' as const,
      currentUser,
      currentRole,
      configs: approvalWorkflowConfigs,
      assignedApprovers: (appraisal as any).assignedApprovers,
      department: appraisal.department,
      tenantId: tid
    };

    if (appraisal.status === 'Draft / Goal Setting') {
      return (
        currentRole === 'HR Admin' ||
        currentRole === 'Department Manager' ||
        currentRole === 'Project Manager' ||
        currentRole === 'Project Engineer' ||
        (Boolean(currentUser?.name) && appraisal.evaluatorName?.trim().toLowerCase() === currentUser?.name?.trim().toLowerCase())
      );
    }
    if (appraisal.status === 'Pending Self Review') {
      return (
        currentRole === 'HR Admin' ||
        currentUser?.id === appraisal.employeeId ||
        (Boolean(currentUser?.empNo) && currentUser?.empNo === appraisal.employeeEmpNo)
      );
    }
    if (appraisal.status === 'Pending Manager Review') {
      return (
        authorizeWorkflowStageAction({ ...common, stageKey: 'siteIncharge', fallbackRoles: ['Project Engineer', 'Department Manager'] }) ||
        authorizeWorkflowStageAction({ ...common, stageKey: 'projectManager', fallbackRoles: ['Project Manager', 'Department Manager'] })
      );
    }
    if (appraisal.status === 'Pending HR / GM Approval') {
      return (
        authorizeWorkflowStageAction({ ...common, stageKey: 'hrReview', fallbackRoles: ['HR Admin'] }) ||
        authorizeWorkflowStageAction({ ...common, stageKey: 'management', fallbackRoles: ['General Manager'] })
      );
    }
    return false;
  };

  // Handle Quick Workflow Status Advance
  const handleAdvanceWorkflow = (appraisal: PerformanceAppraisal) => {
    if (!canAdvanceAppraisal(appraisal)) {
      showToast('Access Restricted: Only the assigned stage approver or authorized role may advance this stage.');
      return;
    }
    let nextStatus: AppraisalStatus = appraisal.status;
    const todayStr = getQatarTodayISO();
    const updates: Partial<PerformanceAppraisal> = {};

    if (appraisal.status === 'Draft / Goal Setting') {
      nextStatus = 'Pending Self Review';
    } else if (appraisal.status === 'Pending Self Review') {
      nextStatus = 'Pending Manager Review';
      updates.selfSignedDate = todayStr;
    } else if (appraisal.status === 'Pending Manager Review') {
      nextStatus = 'Pending HR / GM Approval';
      updates.managerSignedDate = todayStr;
    } else if (appraisal.status === 'Pending HR / GM Approval') {
      nextStatus = 'Finalized & Signed';
      updates.gmSignedDate = todayStr;
    }

    updatePerformanceAppraisal(appraisal.id, { ...updates, status: nextStatus });
    if (activeAppraisalModal && activeAppraisalModal.id === appraisal.id) {
      setActiveAppraisalModal(prev => prev ? { ...prev, ...updates, status: nextStatus } : null);
    }
    showToast(`Appraisal ${appraisal.appraisalNumber} workflow moved to: ${nextStatus}`);
  };

  // Helper for Grade Colors
  const getGradeBadge = (grade: PerformanceGrade) => {
    if (grade.startsWith('A+')) return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
    if (grade.startsWith('A')) return 'bg-sky-500/20 text-sky-300 border-sky-500/40';
    if (grade.startsWith('B')) return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
    if (grade.startsWith('C')) return 'bg-orange-500/20 text-orange-300 border-orange-500/40';
    return 'bg-red-500/20 text-red-300 border-red-500/40';
  };

  const getStatusBadge = (status: AppraisalStatus) => {
    switch (status) {
      case 'Finalized & Signed':
        return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30';
      case 'Pending HR / GM Approval':
        return 'bg-purple-500/10 text-purple-300 border-purple-500/30';
      case 'Pending Manager Review':
        return 'bg-sky-500/10 text-sky-300 border-sky-500/30';
      case 'Pending Self Review':
        return 'bg-amber-500/10 text-amber-300 border-amber-500/30';
      default:
        return 'bg-slate-700/50 text-slate-300 border-slate-600';
    }
  };

  const getKpiStatusBadge = (status: KpiStatus) => {
    switch (status) {
      case 'Exceeded':
        return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
      case 'Achieved':
        return 'bg-teal-500/20 text-teal-300 border-teal-500/40';
      case 'On Track':
        return 'bg-blue-500/20 text-blue-300 border-blue-500/40';
      case 'At Risk':
        return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
      case 'Behind / Critical':
        return 'bg-red-500/20 text-red-300 border-red-500/40';
      default:
        return 'bg-slate-800 text-slate-300 border-slate-700';
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Toast */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 border border-amber-500/40 text-amber-300 px-4 py-3 rounded-xl shadow-2xl flex items-center space-x-2 animate-bounce">
          <Sparkles className="w-5 h-5 text-amber-400" />
          <span className="text-sm font-medium">{toastMessage}</span>
        </div>
      )}

      {/* Top Header */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 relative overflow-hidden backdrop-blur-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2.5">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Target className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
                  KPI & KRA Performance System
                  <span className="text-xs font-mono px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    2026 Appraisal Engine
                  </span>
                </h1>
                <p className="text-xs text-slate-400">
                  Key Result Areas (KRAs), Measurable KPIs, Weighted Scoring Matrices & Qatar Statutory Merit Appraisals
                </p>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={() => {
                if (kpiTemplates.length > 0 && employees.length > 0) {
                  setSelectedTemplateForView(kpiTemplates[0]);
                  setShowAssignTemplateModal(true);
                } else {
                  setActiveTab('builder');
                }
              }}
              className="px-3.5 py-2.5 bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-bold text-xs rounded-xl transition shadow-lg shadow-amber-500/20 flex items-center space-x-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Assign Template</span>
            </button>

            <button
              onClick={() => setActiveTab('builder')}
              className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700 transition flex items-center space-x-1.5"
            >
              <Edit3 className="w-4 h-4 text-amber-400" />
              <span>Custom Matrix</span>
            </button>
          </div>
        </div>

        {/* Executive Metric Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-6 pt-6 border-t border-slate-800/80">
          <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800/60">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Total Appraisals</div>
            <div className="text-2xl font-black text-white mt-1">{stats.total}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">Active review records</div>
          </div>

          <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800/60">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Group Avg Score</div>
            <div className="text-2xl font-black text-amber-400 mt-1 flex items-baseline gap-1">
              {stats.avgScore}%
              <span className="text-xs font-normal text-slate-400">/ 100</span>
            </div>
            <div className="text-[10px] text-emerald-400 mt-0.5 flex items-center gap-0.5">
              <TrendingUp className="w-3 h-3" /> Grade A Standard
            </div>
          </div>

          <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800/60">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">High Performers (A/A+)</div>
            <div className="text-2xl font-black text-sky-400 mt-1">{stats.gradeACount}</div>
            <div className="text-[10px] text-slate-500 mt-0.5">Eligible for promotion/merit</div>
          </div>

          <div className="bg-slate-950/60 p-3.5 rounded-xl border border-slate-800/60">
            <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Bonus & Merit Pool</div>
            {canViewFinancial ? (
              <>
                <div className="text-2xl font-black text-amber-300 mt-1 font-mono">
                  QAR {stats.incrementsTotalQAR.toLocaleString()}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">Recommended incentives</div>
              </>
            ) : (
              <>
                <div className="text-sm font-bold text-slate-400 mt-2 flex items-center space-x-1.5">
                  <Lock className="w-4 h-4 text-amber-400" />
                  <span>Confidential</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">HR / GM / Mgmt Only</div>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Main Navigation Tabs (Home Menu Style) */}
      <div className="bg-slate-900/80 p-1.5 rounded-2xl border border-slate-800/90 backdrop-blur-xl flex flex-wrap items-center gap-1.5 shadow-lg">
        <button
          onClick={() => setActiveTab('requests')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2 ${
            activeTab === 'requests'
              ? 'bg-gradient-to-r from-amber-500/25 via-amber-500/15 to-transparent border border-amber-400/40 text-white font-bold shadow-[0_0_20px_rgba(245,158,11,0.20)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <GitPullRequest className={`w-4 h-4 transition-colors ${activeTab === 'requests' ? 'text-amber-400' : 'text-slate-400'}`} />
          <span>Appraisal Requests (Site ➔ Accounts)</span>
          <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
            activeTab === 'requests'
              ? 'bg-amber-400 text-slate-950'
              : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
          }`}>
            {appraisalRequests?.length || 0}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('appraisals')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2 ${
            activeTab === 'appraisals'
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <Award className={`w-4 h-4 transition-colors ${activeTab === 'appraisals' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Performance Appraisals</span>
          <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
            activeTab === 'appraisals'
              ? 'bg-cyan-400 text-slate-950'
              : 'bg-slate-800/80 text-cyan-300 border border-slate-700/60'
          }`}>
            {performanceAppraisals.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('templates')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2 ${
            activeTab === 'templates'
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <BookOpen className={`w-4 h-4 transition-colors ${activeTab === 'templates' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Role KRA/KPI Templates</span>
          <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
            activeTab === 'templates'
              ? 'bg-cyan-400 text-slate-950'
              : 'bg-slate-800/80 text-cyan-300 border border-slate-700/60'
          }`}>
            {kpiTemplates.length}
          </span>
        </button>

        <button
          onClick={() => setActiveTab('builder')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2 ${
            activeTab === 'builder'
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <Layers className={`w-4 h-4 transition-colors ${activeTab === 'builder' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>New Matrix Builder</span>
        </button>

        <button
          onClick={() => setActiveTab('analytics')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2 ${
            activeTab === 'analytics'
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <BarChart3 className={`w-4 h-4 transition-colors ${activeTab === 'analytics' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Bell Curve & Dept Analytics</span>
        </button>
      </div>

      {/* TAB 0: 5-STAGE PERFORMANCE APPRAISAL REQUEST WORKFLOW */}
      {/* Site Incharge -> Project Manager -> HR Department -> Management Approval -> Accounts Release */}
      {activeTab === 'requests' && (
        <PerformanceAppraisalWorkflowView />
      )}

      {/* TAB 1: PERFORMANCE APPRAISALS LEDGER */}
      {activeTab === 'appraisals' && (
        <div className="space-y-4">
          {/* Filter Bar */}
          <div className="bg-slate-900/80 p-4 rounded-xl border border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                placeholder="Search by Employee name, Emp No, Designation, Appraisal Ref..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-slate-950/80 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500/60"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedCycle}
                onChange={e => setSelectedCycle(e.target.value)}
                className="bg-slate-950/80 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-amber-500/60"
              >
                <option value="All">All Cycles</option>
                <option value="Annual 2026">Annual 2026</option>
                <option value="H1 2026 (Mid-Year)">H1 2026 (Mid-Year)</option>
                <option value="H2 2026">H2 2026</option>
                <option value="Q1 2026">Q1 2026</option>
                <option value="Q2 2026">Q2 2026</option>
                <option value="Probation Review">Probation Review</option>
              </select>

              <select
                value={selectedDepartment}
                onChange={e => setSelectedDepartment(e.target.value)}
                className="bg-slate-950/80 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-amber-500/60"
              >
                <option value="All">All Departments</option>
                {departments.map(d => (
                  <option key={d.id} value={d.name}>{d.name}</option>
                ))}
              </select>

              <select
                value={selectedStatus}
                onChange={e => setSelectedStatus(e.target.value)}
                className="bg-slate-950/80 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-300 focus:outline-none focus:border-amber-500/60"
              >
                <option value="All">All Statuses</option>
                <option value="Draft / Goal Setting">Draft / Goal Setting</option>
                <option value="Pending Self Review">Pending Self Review</option>
                <option value="Pending Manager Review">Pending Manager Review</option>
                <option value="Pending HR / GM Approval">Pending HR / GM Approval</option>
                <option value="Finalized & Signed">Finalized & Signed</option>
              </select>
            </div>
          </div>

          {/* Appraisals Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredAppraisals.map(appraisal => (
              <div
                key={appraisal.id}
                className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-5 transition relative overflow-hidden shadow-sm flex flex-col justify-between"
              >
                <div className="space-y-3">
                  {/* Top Row: Ref, Grade & Status */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center space-x-2">
                      <span className="text-[11px] font-mono font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                        {appraisal.appraisalNumber}
                      </span>
                      <span className="text-[11px] text-slate-400 font-medium">{appraisal.cycle}</span>
                    </div>

                    <div className="flex items-center space-x-1.5 flex-wrap">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${getGradeBadge(appraisal.grade)}`}>
                        {appraisal.grade}
                      </span>
                      <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${getStatusBadge(appraisal.status)}`}>
                        {appraisal.status}
                      </span>
                    </div>
                  </div>

                  {/* Employee & Designation */}
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="text-base font-bold text-white hover:text-amber-400 transition cursor-pointer"
                        onClick={() => {
                          setActiveAppraisalModal(appraisal);
                          setIsEditingScorecard(false);
                        }}
                      >
                        {appraisal.employeeName}
                      </h3>
                      <p className="text-xs text-slate-400">
                        {appraisal.designation} • #{appraisal.empNo}
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {appraisal.department} {appraisal.project ? `• ${appraisal.project}` : ''}
                      </p>
                    </div>

                    {/* Final Composite Score Box */}
                    <div className="text-right">
                      <div className="text-2xl font-black text-amber-400 font-mono">
                        {appraisal.finalWeightedScore}%
                      </div>
                      <div className="text-[10px] text-slate-400">Composite Score</div>
                    </div>
                  </div>

                  {/* KRAs Progress Breakdown */}
                  <div className="space-y-1.5 pt-2 border-t border-slate-800/80">
                    <div className="text-[11px] font-semibold text-slate-400 flex items-center justify-between">
                      <span>Key Result Areas ({appraisal.kras.length} KRAs)</span>
                      <span className="text-[10px] text-slate-500">Weight & Score</span>
                    </div>

                    <div className="space-y-1.5">
                      {appraisal.kras.map(kra => (
                        <div key={kra.id} className="bg-slate-950/50 p-2 rounded-lg border border-slate-800/60">
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="text-slate-300 font-medium truncate max-w-[200px]">
                              {kra.title}
                            </span>
                            <span className="text-slate-400 font-mono text-[11px]">
                              Wt: {kra.weightagePercent}% | <strong className="text-amber-400">{kra.kraScore ?? 85}%</strong>
                            </span>
                          </div>
                          {/* Mini Progress Bar */}
                          <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                            <div
                              className="bg-amber-400 h-full rounded-full transition-all"
                              style={{ width: `${Math.min(100, kra.kraScore ?? 85)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Highlights & Incentives Pill */}
                  {(appraisal.recommendedPromotion || (canViewFinancial && (appraisal.recommendedBonusQAR || appraisal.recommendedSalaryIncrementPercent))) ? (
                    <div className="bg-emerald-500/10 border border-emerald-500/20 p-2.5 rounded-xl text-xs text-emerald-300 flex items-center justify-between">
                      <div className="flex items-center space-x-1.5">
                        <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="font-semibold">
                          {appraisal.recommendedPromotion ? `Promotion to ${appraisal.newDesignation || 'Next Level'}` : 'Merit Incentive Recommended'}
                        </span>
                      </div>
                      {canViewFinancial && (
                        <span className="font-mono font-bold">
                          {appraisal.recommendedBonusQAR ? `+QAR ${appraisal.recommendedBonusQAR.toLocaleString()}` : `${appraisal.recommendedSalaryIncrementPercent}% Increment`}
                        </span>
                      )}
                    </div>
                  ) : null}
                </div>

                {/* Footer Controls */}
                <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-xs">
                  <div className="text-[11px] text-slate-500 flex items-center space-x-1">
                    <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                    <span>Evaluator: <strong>{appraisal.evaluatorName}</strong></span>
                  </div>

                  <div className="flex items-center space-x-1.5">
                    {/* Advance Workflow Button */}
                    {appraisal.status !== 'Finalized & Signed' && canAdvanceAppraisal(appraisal) && (
                      <button
                        onClick={() => handleAdvanceWorkflow(appraisal)}
                        className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-slate-950 text-[11px] font-bold rounded-lg border border-amber-500/30 transition flex items-center space-x-1"
                        title="Move to next review stage"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />
                        <span>Next Stage</span>
                      </button>
                    )}

                    {/* View Details / Edit */}
                    <button
                      onClick={() => {
                        setActiveAppraisalModal(appraisal);
                        setIsEditingScorecard(false);
                      }}
                      className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-medium rounded-lg border border-slate-700 transition"
                    >
                      Scorecard Matrix
                    </button>

                    {/* Print */}
                    <button
                      onClick={() => {
                        setActiveAppraisalModal(appraisal);
                        setShowPrintModal(true);
                      }}
                      className="p-1 text-slate-400 hover:text-amber-400 hover:bg-slate-800 rounded transition"
                      title="Print Official Appraisal Sheet"
                    >
                      <Printer className="w-4 h-4" />
                    </button>

                    {/* Delete */}
                    <button
                      onClick={() => setShowDeleteConfirmId(appraisal.id)}
                      className="p-1 text-slate-500 hover:text-red-400 hover:bg-slate-800 rounded transition"
                      title="Delete Appraisal"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {filteredAppraisals.length === 0 && (
            <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-12 text-center">
              <Award className="w-12 h-12 text-slate-600 mx-auto mb-3" />
              <h3 className="text-base font-bold text-slate-300">No Performance Appraisals Found</h3>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                No appraisals matched your current filter criteria. You can assign standard role templates or build a new custom KRA matrix.
              </p>
              <button
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCycle('All');
                  setSelectedDepartment('All');
                  setSelectedStatus('All');
                  setSelectedGrade('All');
                }}
                className="mt-4 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-400 rounded-lg"
              >
                Clear Filters
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ROLE KRA & KPI TEMPLATES */}
      {activeTab === 'templates' && (
        <KpiKraTemplateLibraryView 
          templates={kpiTemplates}
          employees={employees}
          onAssignTemplate={(templateId, employeeId, cycle) => {
            try {
              const newAppraisal = generateAppraisalFromTemplate(templateId, employeeId, cycle);
              showToast(`Successfully created performance appraisal for ${newAppraisal.employeeName}!`);
              setActiveAppraisalModal(newAppraisal);
              setActiveTab('appraisals');
            } catch (err: any) {
              showToast(`Error assigning template: ${err.message}`);
            }
          }}
          onLoadInBuilder={(template) => {
            setLoadedTemplateForBuilder(template);
            setActiveTab('builder');
          }}
          onAddNewTemplate={(newTemplateData) => {
            const created = addKpiTemplate(newTemplateData);
            showToast(`Registered new standard template "${created.title}" for ${created.department}!`);
          }}
        />
      )}

      {/* TAB 3: CUSTOM GOAL & MATRIX BUILDER */}
      {activeTab === 'builder' && (
        <CustomAppraisalBuilder 
          employees={employees}
          departments={departments}
          kpiTemplates={kpiTemplates}
          initialTemplate={loadedTemplateForBuilder}
          onSave={(newAppraisal) => {
            addPerformanceAppraisal(newAppraisal);
            showToast(`Created new appraisal ${newAppraisal.appraisalNumber} for ${newAppraisal.employeeName}!`);
            setLoadedTemplateForBuilder(null);
            setActiveTab('appraisals');
          }}
          onCancel={() => {
            setLoadedTemplateForBuilder(null);
            setActiveTab('appraisals');
          }}
        />
      )}

      {/* TAB 4: BELL CURVE & ANALYTICS */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Grade Distribution Bell Curve */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-amber-400" />
                Performance Rating Grade Distribution (Bell Curve)
              </h3>
              <p className="text-xs text-slate-400">
                Evaluation spread across standard Qatar enterprise performance bands.
              </p>

              <div className="space-y-3 pt-2">
                {[
                  { grade: 'A+ (Outstanding)', min: 90, color: 'bg-emerald-500', count: performanceAppraisals.filter(a => a.finalWeightedScore >= 90).length },
                  { grade: 'A (Exceeds Expectations)', min: 80, color: 'bg-sky-500', count: performanceAppraisals.filter(a => a.finalWeightedScore >= 80 && a.finalWeightedScore < 90).length },
                  { grade: 'B (Meets Expectations)', min: 70, color: 'bg-amber-500', count: performanceAppraisals.filter(a => a.finalWeightedScore >= 70 && a.finalWeightedScore < 80).length },
                  { grade: 'C (Needs Improvement)', min: 50, color: 'bg-orange-500', count: performanceAppraisals.filter(a => a.finalWeightedScore >= 50 && a.finalWeightedScore < 70).length },
                  { grade: 'D (Unsatisfactory)', min: 0, color: 'bg-red-500', count: performanceAppraisals.filter(a => a.finalWeightedScore < 50).length },
                ].map(b => {
                  const percent = performanceAppraisals.length > 0 ? Math.round((b.count / performanceAppraisals.length) * 100) : 0;
                  return (
                    <div key={b.grade} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300 font-medium">{b.grade}</span>
                        <span className="text-slate-400 font-mono">{b.count} Staff ({percent}%)</span>
                      </div>
                      <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden">
                        <div
                          className={`${b.color} h-full rounded-full transition-all duration-500`}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Department Performance Averages */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Building className="w-4 h-4 text-amber-400" />
                Department Average KPI Scores
              </h3>
              <p className="text-xs text-slate-400">
                Departmental performance comparison against corporate target benchmark (85%).
              </p>

              <div className="space-y-3 pt-2">
                {departments.map(dept => {
                  const deptAppraisals = performanceAppraisals.filter(a => a.department === dept.name);
                  const count = deptAppraisals.length;
                  const avg = count > 0 ? Math.round((deptAppraisals.reduce((sum, a) => sum + a.finalWeightedScore, 0) / count) * 10) / 10 : 85;

                  return (
                    <div key={dept.id} className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/80">
                      <div className="flex items-center justify-between text-xs mb-1">
                        <span className="text-white font-semibold">{dept.name}</span>
                        <span className="text-amber-400 font-mono font-bold">{avg}%</span>
                      </div>
                      <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                        <div
                          className="bg-amber-400 h-full rounded-full"
                          style={{ width: `${avg}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-500 mt-1">
                        <span>{count} Appraisals Recorded</span>
                        <span className={avg >= 85 ? 'text-emerald-400' : 'text-amber-400'}>
                          {avg >= 85 ? 'Target Met' : 'Review Required'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Top Performers Recognition Board */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Star className="w-4 h-4 text-amber-400" />
              Corporate Merit & Top Performers Honor Roll (2026)
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {performanceAppraisals
                .sort((a, b) => b.finalWeightedScore - a.finalWeightedScore)
                .slice(0, 3)
                .map((top, idx) => (
                  <div key={top.id} className="bg-slate-950/80 p-4 rounded-xl border border-amber-500/30 relative overflow-hidden">
                    <div className="absolute top-2 right-2 text-amber-400/20 text-4xl font-black">
                      #{idx + 1}
                    </div>
                    <div className="flex items-center space-x-2">
                      <div className="w-8 h-8 rounded-full bg-amber-500/20 text-amber-400 font-bold flex items-center justify-center text-xs">
                        #{idx + 1}
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-white">{top.employeeName}</h4>
                        <p className="text-[10px] text-slate-400">{top.designation}</p>
                      </div>
                    </div>

                    <div className="mt-3 pt-2 border-t border-slate-800 flex items-center justify-between">
                      <span className="text-[11px] text-slate-400">{top.department}</span>
                      <span className="text-sm font-black text-amber-400 font-mono">{top.finalWeightedScore}%</span>
                    </div>

                    {top.keyStrengths && (
                      <p className="text-[10px] text-slate-400 mt-2 bg-slate-900 p-2 rounded line-clamp-2">
                        "{top.keyStrengths}"
                      </p>
                    )}

                    <div className="mt-3 pt-2 border-t border-slate-800 flex justify-end">
                      <button
                        onClick={() => {
                          const targetEmp = employees.find(e => e.id === top.employeeId || e.empNo === top.employeeEmpNo) || {
                            id: top.employeeId,
                            empNo: top.employeeEmpNo,
                            name: top.employeeName,
                            designation: top.designation,
                            department: top.department,
                            qid: '27335643394',
                            status: 'Active' as const,
                            role: 'Employee' as const,
                            doj: '2023-01-01',
                            category: 'Staff' as const,
                            basicSalary: 5000,
                            housingAllowance: 1000,
                            foodAllowance: 500,
                            transportAllowance: 500,
                            otAllowance: 0,
                            otherAllowance: 0,
                            grossSalary: 7000,
                            nationality: 'Indian',
                            passportNo: 'L1234567',
                            passportExpiry: '2028-01-01',
                            qidExpiry: '2027-01-01',
                            visaType: 'Work Visa',
                            visaExpiry: '2027-01-01',
                            workPermitExpiry: '2027-01-01',
                            sponsor: company?.name?.trim() || DEFAULT_COMPANY_NAME_EN,
                            maritalStatus: 'Married' as const,
                            dependents: 1,
                            contractType: 'unlimited' as const,
                            probationEndDate: '2023-06-01',
                            workLocation: 'Doha',
                            bankName: 'QNB',
                            iban: 'QA88QNBA00000000123456',
                            email: `${top.employeeName.toLowerCase().replace(/\s+/g, '.')}@anupomtrading.local`,
                            phone: '+974 5500 0000'
                          };
                          setSelectedTopPerformerForCert({
                            emp: targetEmp as Employee,
                            rank: idx + 1,
                            score: top.finalWeightedScore
                          });
                        }}
                        className="w-full text-center py-1.5 px-2 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 rounded-lg text-[10px] font-bold transition flex items-center justify-center space-x-1"
                      >
                        <Award className="w-3.5 h-3.5 text-amber-400" />
                        <span>Print Appreciation Certificate</span>
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* TOP PERFORMERS APPRECIATION CERTIFICATE MODAL */}
      <AppreciationCertificateModal
        isOpen={Boolean(selectedTopPerformerForCert)}
        onClose={() => setSelectedTopPerformerForCert(null)}
        employee={selectedTopPerformerForCert?.emp || null}
        meritData={{
          meritRank: selectedTopPerformerForCert?.rank || 1,
          weightedScore: selectedTopPerformerForCert?.score || 99.0,
          attendanceDays: 156,
          absentDays: 0,
        }}
      />

      {/* DETAIL / EDIT SCORECARD MATRIX MODAL */}
      {activeAppraisalModal && (
        <AppraisalDetailModal 
          appraisal={activeAppraisalModal}
          isEditing={isEditingScorecard}
          onToggleEdit={() => setIsEditingScorecard(!isEditingScorecard)}
          onClose={() => {
            setActiveAppraisalModal(null);
            setIsEditingScorecard(false);
          }}
          onSave={(updated) => {
            updatePerformanceAppraisal(updated.id, updated);
            setActiveAppraisalModal(updated);
            setIsEditingScorecard(false);
            showToast(`Updated appraisal scorecard for ${updated.employeeName}`);
          }}
          canAdvance={canAdvanceAppraisal(activeAppraisalModal)}
          onAdvance={() => handleAdvanceWorkflow(activeAppraisalModal)}
          onPrint={() => setShowPrintModal(true)}
        />
      )}

      {/* PRINT OFFICIAL APPRAISAL FORM MODAL */}
      {showPrintModal && activeAppraisalModal && (
        <PrintOfficialAppraisalModal 
          appraisal={activeAppraisalModal}
          company={company}
          onClose={() => setShowPrintModal(false)}
        />
      )}

      {/* ASSIGN TEMPLATE TO STAFF MODAL */}
      {showAssignTemplateModal && selectedTemplateForView && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-amber-400" />
                Assign Role Template to Employee
              </h3>
              <button 
                onClick={() => setShowAssignTemplateModal(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-xs space-y-1">
              <div className="text-amber-400 font-bold">{selectedTemplateForView.title}</div>
              <div className="text-slate-400">{selectedTemplateForView.description}</div>
              <div className="text-slate-500 font-mono text-[10px]">
                {selectedTemplateForView.kras.length} KRAs • {selectedTemplateForView.kras.reduce((s, k) => s + k.kpis.length, 0)} Measurable KPIs
              </div>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">
                  Select Employee from Directory *
                </label>
                <select
                  value={assignTargetEmployeeId}
                  onChange={e => setAssignTargetEmployeeId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                >
                  <option value="">-- Choose Employee --</option>
                  {employees.map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} (#{emp.empNo}) - {emp.designation} ({emp.department})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">
                  Appraisal Evaluation Cycle *
                </label>
                <select
                  value={assignTargetCycle}
                  onChange={e => setAssignTargetCycle(e.target.value as AppraisalCycle)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                >
                  <option value="Annual 2026">Annual 2026</option>
                  <option value="H1 2026 (Mid-Year)">H1 2026 (Mid-Year)</option>
                  <option value="H2 2026">H2 2026</option>
                  <option value="Q1 2026">Q1 2026</option>
                  <option value="Q2 2026">Q2 2026</option>
                  <option value="Q3 2026">Q3 2026</option>
                  <option value="Q4 2026">Q4 2026</option>
                  <option value="Probation Review">Probation Review</option>
                </select>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-4 border-t border-slate-800">
              <button
                onClick={() => setShowAssignTemplateModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 rounded-xl transition"
              >
                Cancel
              </button>

              <button
                disabled={!assignTargetEmployeeId}
                onClick={() => {
                  try {
                    const newApp = generateAppraisalFromTemplate(
                      selectedTemplateForView.id,
                      assignTargetEmployeeId,
                      assignTargetCycle
                    );
                    setShowAssignTemplateModal(false);
                    setAssignTargetEmployeeId('');
                    showToast(`Successfully assigned template to ${newApp.employeeName}!`);
                    setActiveAppraisalModal(newApp);
                    setIsEditingScorecard(false);
                  } catch (e: any) {
                    showToast(e?.message || 'Unable to generate appraisal from template.');
                  }
                }}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-xl transition shadow-lg shadow-amber-500/20 flex items-center space-x-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Create & Open Scorecard</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE WARNING CONFIRMATION MODAL */}
      {showDeleteConfirmId && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-red-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center space-x-3 text-red-400">
              <AlertTriangle className="w-6 h-6" />
              <h3 className="text-base font-bold text-white">Delete Appraisal Record?</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Are you sure you want to permanently delete this performance review? All recorded KRA weights, KPI evidence, and manager evaluation scores will be erased.
            </p>
            <div className="flex items-center justify-end space-x-2 pt-2">
              <button
                onClick={() => setShowDeleteConfirmId(null)}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 rounded-lg"
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  deletePerformanceAppraisal(showDeleteConfirmId);
                  setShowDeleteConfirmId(null);
                  showToast('Appraisal record deleted.');
                }}
                className="px-3 py-1.5 bg-red-600 hover:bg-red-500 text-xs font-bold text-white rounded-lg"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// -------------------------------------------------------------
// SUB-COMPONENT: APPRAISAL DETAIL & INTERACTIVE SCORECARD MODAL
// -------------------------------------------------------------
interface AppraisalDetailModalProps {
  appraisal: PerformanceAppraisal;
  isEditing: boolean;
  canAdvance?: boolean;
  onToggleEdit: () => void;
  onClose: () => void;
  onSave: (updated: PerformanceAppraisal) => void;
  onAdvance: () => void;
  onPrint: () => void;
}

const AppraisalDetailModal: React.FC<AppraisalDetailModalProps> = ({
  appraisal,
  isEditing,
  canAdvance = false,
  onToggleEdit,
  onClose,
  onSave,
  onAdvance,
  onPrint
}) => {
  const { currentRole, currentUser, canViewSalary } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);
  const [formData, setFormData] = useState<PerformanceAppraisal>({ ...appraisal });
  const [modalTab, setModalTab] = useState<'scorecard' | 'qualitative'>('scorecard');

  // Update calculated score when KPI actual values or scores change
  const handleKpiScoreChange = (kraIdx: number, kpiIdx: number, newScore: number) => {
    const updatedKras = [...formData.kras];
    const targetKra = { ...updatedKras[kraIdx] };
    const updatedKpis = [...targetKra.kpis];
    
    updatedKpis[kpiIdx] = {
      ...updatedKpis[kpiIdx],
      managerScore: newScore,
      calculatedScore: newScore,
      status: newScore >= 100 ? 'Exceeded' : (newScore >= 85 ? 'Achieved' : (newScore >= 70 ? 'On Track' : (newScore >= 50 ? 'At Risk' : 'Behind / Critical')))
    };

    targetKra.kpis = updatedKpis;

    // Recalculate KRA score
    const totalKpiWeight = updatedKpis.reduce((sum, k) => sum + (k.weightagePercent || 0), 0) || 100;
    const kraScoreWeighted = updatedKpis.reduce((sum, k) => {
      const score = k.managerScore ?? k.selfScore ?? k.calculatedScore ?? 0;
      return sum + (score * ((k.weightagePercent || 0) / totalKpiWeight));
    }, 0);
    targetKra.kraScore = Math.round(kraScoreWeighted * 10) / 10;
    updatedKras[kraIdx] = targetKra;

    // Recalculate Final Composite Score
    const totalKraWeight = updatedKras.reduce((sum, k) => sum + (k.weightagePercent || 0), 0) || 100;
    const composite = updatedKras.reduce((sum, k) => {
      return sum + ((k.kraScore || 0) * ((k.weightagePercent || 0) / totalKraWeight));
    }, 0);
    const finalWeightedScore = Math.round(composite * 10) / 10;
    const grade = calculateGrade(finalWeightedScore);

    setFormData({
      ...formData,
      kras: updatedKras,
      finalWeightedScore,
      grade
    });
  };

  const handleKpiActualChange = (kraIdx: number, kpiIdx: number, actualVal: number) => {
    const updatedKras = [...formData.kras];
    const targetKra = { ...updatedKras[kraIdx] };
    const updatedKpis = [...targetKra.kpis];
    const kpi = updatedKpis[kpiIdx];

    // Simple ratio calculation if target > 0
    let autoScore = kpi.managerScore || 85;
    if (kpi.targetValue > 0) {
      autoScore = Math.min(120, Math.round((actualVal / kpi.targetValue) * 100));
    }

    updatedKpis[kpiIdx] = {
      ...kpi,
      actualValue: actualVal,
      managerScore: autoScore,
      calculatedScore: autoScore,
      status: autoScore >= 100 ? 'Exceeded' : (autoScore >= 85 ? 'Achieved' : (autoScore >= 70 ? 'On Track' : (autoScore >= 50 ? 'At Risk' : 'Behind / Critical')))
    };

    targetKra.kpis = updatedKpis;
    
    // Recalculate KRA
    const totalKpiWeight = updatedKpis.reduce((sum, k) => sum + (k.weightagePercent || 0), 0) || 100;
    const kraScoreWeighted = updatedKpis.reduce((sum, k) => {
      const score = k.managerScore ?? k.selfScore ?? k.calculatedScore ?? 0;
      return sum + (score * ((k.weightagePercent || 0) / totalKpiWeight));
    }, 0);
    targetKra.kraScore = Math.round(kraScoreWeighted * 10) / 10;
    updatedKras[kraIdx] = targetKra;

    const totalKraWeight = updatedKras.reduce((sum, k) => sum + (k.weightagePercent || 0), 0) || 100;
    const composite = updatedKras.reduce((sum, k) => {
      return sum + ((k.kraScore || 0) * ((k.weightagePercent || 0) / totalKraWeight));
    }, 0);
    const finalWeightedScore = Math.round(composite * 10) / 10;
    const grade = calculateGrade(finalWeightedScore);

    setFormData({
      ...formData,
      kras: updatedKras,
      finalWeightedScore,
      grade
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 md:p-6 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        
        {/* Modal Header */}
        <div className="p-5 border-b border-slate-800 bg-slate-950/70 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 font-bold">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-bold text-white">{formData.employeeName}</h2>
                <span className="text-xs font-mono px-2 py-0.5 bg-amber-500/10 text-amber-400 rounded border border-amber-500/20">
                  #{formData.empNo}
                </span>
                <span className="text-xs text-slate-400 font-medium">{formData.cycle}</span>
              </div>
              <p className="text-xs text-slate-400">
                {formData.designation} • {formData.department} • Ref: {formData.appraisalNumber}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={onPrint}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg border border-slate-700 transition flex items-center space-x-1"
            >
              <Printer className="w-3.5 h-3.5 text-amber-400" />
              <span>Print Form</span>
            </button>

            {isEditing ? (
              <button
                onClick={() => onSave(formData)}
                className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-lg transition shadow-md shadow-amber-500/20 flex items-center space-x-1"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Changes</span>
              </button>
            ) : (
              <button
                onClick={onToggleEdit}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium rounded-lg border border-slate-700 transition flex items-center space-x-1"
              >
                <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                <span>Edit Scores & Notes</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1.5 rounded-lg hover:bg-slate-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Secondary Navigation: Matrix Mode Selection */}
        <div className="px-6 py-2.5 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-3 overflow-x-auto">
          <div className="flex items-center space-x-1">
            <button
              onClick={() => setModalTab('scorecard')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 shrink-0 ${
                modalTab === 'scorecard'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Target className="w-3.5 h-3.5" />
              <span>Quantitative Scorecard</span>
            </button>

            <button
              onClick={() => setModalTab('qualitative')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center space-x-1.5 shrink-0 ${
                modalTab === 'qualitative'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-400 hover:text-white hover:bg-slate-800'
              }`}
            >
              <Star className="w-3.5 h-3.5" />
              <span>Merit & Qualitative Review</span>
            </button>
          </div>
        </div>

        {/* Modal Scrollable Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          
          {/* Executive Overview Banner */}
          <div className="grid grid-cols-3 gap-3 bg-slate-950 p-4 rounded-xl border border-slate-800">
            <div>
              <div className="text-[10px] text-slate-500 uppercase font-semibold">Workflow Status</div>
              <div className="text-xs font-bold text-amber-400 mt-0.5">{formData.status}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500 uppercase font-semibold">Composite Score</div>
              <div className="text-lg font-black text-white font-mono">{formData.finalWeightedScore}%</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500 uppercase font-semibold">Calculated Grade</div>
              <div className="text-xs font-bold text-emerald-400 mt-0.5">{formData.grade}</div>
            </div>
          </div>

          {/* Workflow Stage Tracker */}
          <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800">
            <div className="text-[11px] font-bold text-slate-300 mb-2 flex items-center justify-between">
              <span>Appraisal Workflow Governance</span>
              {formData.status !== 'Finalized & Signed' && (
                canAdvance ? (
                  <button
                    onClick={onAdvance}
                    className="px-2.5 py-1 bg-amber-500 text-slate-950 font-bold rounded text-[10px] hover:bg-amber-400 transition"
                  >
                    Approve & Advance to Next Stage →
                  </button>
                ) : (
                  <span className="px-2.5 py-1 bg-slate-900 border border-slate-700 text-slate-400 font-semibold rounded text-[10px]">
                    View Only — Restricted to Stage Approver
                  </span>
                )
              )}
            </div>

            <div className="grid grid-cols-4 gap-2 text-center text-[10px]">
              {[
                { stage: 'Draft & Goal Setting', active: true, date: formData.createdDate },
                { stage: 'Self Evaluation', active: !!formData.selfSignedDate || formData.status === 'Pending Self Review' || formData.status === 'Pending Manager Review' || formData.status === 'Pending HR / GM Approval' || formData.status === 'Finalized & Signed', date: formData.selfSignedDate || 'Pending' },
                { stage: 'Manager Assessment', active: !!formData.managerSignedDate || formData.status === 'Pending HR / GM Approval' || formData.status === 'Finalized & Signed', date: formData.managerSignedDate || 'Pending' },
                { stage: 'GM / HR Sign-off', active: formData.status === 'Finalized & Signed', date: formData.gmSignedDate || 'Pending' }
              ].map((s, idx) => (
                <div key={idx} className={`p-2 rounded-lg border ${
                  s.active ? 'bg-amber-500/10 border-amber-500/30 text-amber-300' : 'bg-slate-900 border-slate-800 text-slate-500'
                }`}>
                  <div className="font-bold">{s.stage}</div>
                  <div className="text-[9px] mt-0.5 text-slate-400 font-mono">{s.date}</div>
                </div>
              ))}
            </div>
          </div>

          {/* TAB 1: QUANTITATIVE SCORECARD TABLE */}
          {modalTab === 'scorecard' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Target className="w-4 h-4 text-amber-400" />
                  Key Result Areas (KRAs) & Measurable KPIs Breakdown
                </h3>
                <span className="text-[11px] text-slate-400 font-mono">
                  Total KRA Weight: {formData.kras.reduce((sum, k) => sum + k.weightagePercent, 0)}%
                </span>
              </div>

              <div className="space-y-4">
                {formData.kras.map((kra, kraIdx) => (
                  <div key={kra.id} className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                    {/* KRA Header */}
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center space-x-2">
                          <span className="text-xs font-bold text-white">{kra.title}</span>
                          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                            Weight: {kra.weightagePercent}%
                          </span>
                          {kra.strategicPillar && (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-purple-500/10 text-purple-300 border border-purple-500/20">
                              {kra.strategicPillar}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">{kra.description}</p>
                      </div>

                      <div className="text-right">
                        <span className="text-sm font-black text-amber-400 font-mono">{kra.kraScore ?? 85}%</span>
                        <div className="text-[9px] text-slate-500">KRA Score</div>
                      </div>
                    </div>

                    {/* KPI Table */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-[11px] border-collapse">
                        <thead>
                          <tr className="border-b border-slate-800 text-slate-400 uppercase text-[10px]">
                            <th className="py-2 px-2">Key Performance Indicator (KPI)</th>
                            <th className="py-2 px-2 text-center">Unit</th>
                            <th className="py-2 px-2 text-center">Target</th>
                            <th className="py-2 px-2 text-center">Actual</th>
                            <th className="py-2 px-2 text-center">KPI Wt%</th>
                            <th className="py-2 px-2 text-center">Manager Score</th>
                            <th className="py-2 px-2 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {kra.kpis.map((kpi, kpiIdx) => (
                            <tr key={kpi.id} className="hover:bg-slate-900/60 transition">
                              <td className="py-2.5 px-2 max-w-[280px]">
                                <div className="font-semibold text-slate-200">{kpi.title}</div>
                                <div className="text-[10px] text-slate-400">{kpi.description}</div>
                                {kpi.evidenceNotes && (
                                  <div className="text-[9px] text-slate-500 italic mt-0.5">
                                    Evidence: {kpi.evidenceNotes}
                                  </div>
                                )}
                              </td>

                              <td className="py-2.5 px-2 text-center text-slate-400 font-mono">
                                {kpi.unit}
                              </td>

                              <td className="py-2.5 px-2 text-center font-mono font-bold text-slate-300">
                                {kpi.targetValue}
                              </td>

                              <td className="py-2.5 px-2 text-center font-mono">
                                {isEditing ? (
                                  <input
                                    type="number"
                                    value={kpi.actualValue ?? 0}
                                    onChange={e => handleKpiActualChange(kraIdx, kpiIdx, parseFloat(e.target.value) || 0)}
                                    className="w-16 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center text-amber-400 font-bold focus:outline-none focus:border-amber-500"
                                  />
                                ) : (
                                  <span className="font-bold text-amber-400">{kpi.actualValue}</span>
                                )}
                              </td>

                              <td className="py-2.5 px-2 text-center font-mono text-slate-400">
                                {kpi.weightagePercent}%
                              </td>

                              <td className="py-2.5 px-2 text-center font-mono">
                                {isEditing ? (
                                  <input
                                    type="number"
                                    min="0"
                                    max="120"
                                    value={kpi.managerScore ?? kpi.calculatedScore}
                                    onChange={e => handleKpiScoreChange(kraIdx, kpiIdx, parseFloat(e.target.value) || 0)}
                                    className="w-16 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center text-white font-bold focus:outline-none focus:border-amber-500"
                                  />
                                ) : (
                                  <span className="font-black text-white">{kpi.managerScore ?? kpi.calculatedScore}%</span>
                                )}
                              </td>

                              <td className="py-2.5 px-2 text-center">
                                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800">
                                  {kpi.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: QUALITATIVE & MERIT INCENTIVES */}
          {modalTab === 'qualitative' && (
            <div className="space-y-6">
              {/* Qualitative Feedback Section */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-950/70 p-4 rounded-xl border border-slate-800">
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-300">Key Strengths & Achievements</label>
                  {isEditing ? (
                    <textarea
                      rows={3}
                      value={formData.keyStrengths || ''}
                      onChange={e => setFormData({ ...formData, keyStrengths: e.target.value })}
                      placeholder="Record notable site or corporate achievements..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                    />
                  ) : (
                    <p className="text-slate-400 bg-slate-900/50 p-2.5 rounded-lg border border-slate-800/60 leading-relaxed">
                      {formData.keyStrengths || 'No specific strengths recorded.'}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-slate-300">Areas for Improvement & Development</label>
                  {isEditing ? (
                    <textarea
                      rows={3}
                      value={formData.areasOfImprovement || ''}
                      onChange={e => setFormData({ ...formData, areasOfImprovement: e.target.value })}
                      placeholder="Identify areas needing skill training or process focus..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                    />
                  ) : (
                    <p className="text-slate-400 bg-slate-900/50 p-2.5 rounded-lg border border-slate-800/60 leading-relaxed">
                      {formData.areasOfImprovement || 'No specific improvement areas flagged.'}
                    </p>
                  )}
                </div>
              </div>

              {/* Executive Promotion & Salary Increment Recommendations */}
              <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-xl space-y-3">
                <h4 className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  Executive Merit Recommendations ({canViewFinancial ? 'Promotions, Increments & Bonus' : 'Promotions'})
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {canViewFinancial ? (
                    <>
                      <div>
                        <label className="text-[10px] text-slate-400 block mb-1">Recommended Merit Increment (%)</label>
                        {isEditing ? (
                          <input
                            type="number"
                            value={formData.recommendedSalaryIncrementPercent || 0}
                            onChange={e => setFormData({ ...formData, recommendedSalaryIncrementPercent: parseFloat(e.target.value) || 0 })}
                            className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white"
                          />
                        ) : (
                          <div className="text-sm font-bold text-white font-mono">
                            {formData.recommendedSalaryIncrementPercent ? `${formData.recommendedSalaryIncrementPercent}% Basic Salary` : 'None'}
                          </div>
                        )}
                      </div>

                      <div>
                        <label className="text-[10px] text-slate-400 block mb-1">Performance Bonus (QAR)</label>
                        {isEditing ? (
                          <input
                            type="number"
                            value={formData.recommendedBonusQAR || 0}
                            onChange={e => setFormData({ ...formData, recommendedBonusQAR: parseFloat(e.target.value) || 0 })}
                            className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white"
                          />
                        ) : (
                          <div className="text-sm font-bold text-amber-300 font-mono">
                            {formData.recommendedBonusQAR ? `QAR ${formData.recommendedBonusQAR.toLocaleString()}` : 'None'}
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="md:col-span-2 flex items-center space-x-2 text-xs text-slate-400 bg-slate-900/60 rounded-lg p-2.5 border border-slate-800">
                      <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>Increment &amp; bonus figures confidential (HR / GM / Management Only)</span>
                    </div>
                  )}

                  <div>
                    <label className="text-[10px] text-slate-400 block mb-1">Promotion to New Title</label>
                    {isEditing ? (
                      <input
                        type="text"
                        value={formData.newDesignation || ''}
                        onChange={e => setFormData({ ...formData, newDesignation: e.target.value, recommendedPromotion: !!e.target.value })}
                        placeholder="e.g. Project Manager"
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-white"
                      />
                    ) : (
                      <div className="text-xs font-bold text-emerald-400">
                        {formData.recommendedPromotion ? formData.newDesignation || 'Recommended' : 'Standard Title Retained'}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950 flex items-center justify-between">
          <span className="text-[11px] text-slate-500">
            Last modified on: {formData.lastUpdatedDate}
          </span>

          <div className="flex items-center space-x-2">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl transition"
            >
              Close
            </button>
            {isEditing && (
              <button
                onClick={() => onSave(formData)}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-xl transition shadow-md shadow-amber-500/20"
              >
                Save Scorecard
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// -------------------------------------------------------------
// SUB-COMPONENT: CUSTOM APPRAISAL MATRIX BUILDER
// -------------------------------------------------------------
interface CustomAppraisalBuilderProps {
  employees: any[];
  departments: any[];
  kpiTemplates: KpiKraTemplate[];
  initialTemplate?: KpiKraTemplate | null;
  onSave: (appraisal: any) => void;
  onCancel: () => void;
}

const CustomAppraisalBuilder: React.FC<CustomAppraisalBuilderProps> = ({
  employees,
  departments,
  kpiTemplates,
  initialTemplate,
  onSave,
  onCancel
}) => {
  const { company } = useHR();
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');
  const [cycle, setCycle] = useState<AppraisalCycle>('Annual 2026');
  const [evaluatorId, setEvaluatorId] = useState(employees[0]?.id || '');
  const [selectedTemplateId, setSelectedTemplateId] = useState(initialTemplate?.id || '');
  const [validationError, setValidationError] = useState<string | null>(null);

  const [kras, setKras] = useState<KRAGroup[]>(() => {
    if (initialTemplate) {
      return initialTemplate.kras.map((k, kIdx) => ({
        id: `kra-${Date.now()}-${kIdx}`,
        title: k.title,
        description: k.description,
        weightagePercent: k.weightagePercent,
        kraScore: 85,
        strategicPillar: k.strategicPillar || initialTemplate.strategicPillar || 'Operational Excellence & Site Safety',
        kpis: k.kpis.map((kp, kpIdx) => ({
          id: `kpi-${Date.now()}-${kIdx}-${kpIdx}`,
          title: kp.title,
          description: kp.description,
          targetValue: kp.targetValue,
          actualValue: kp.targetValue,
          unit: kp.unit,
          weightagePercent: kp.weightagePercent,
          selfScore: 85,
          managerScore: 85,
          calculatedScore: 85,
          status: 'On Track',
          measurementFrequency: kp.measurementFrequency || 'Monthly'
        }))
      }));
    }
    return [
      {
        id: `kra-${Date.now()}-1`,
        title: 'Site Operations & Operational Excellence',
        description: 'Execution of day to day duties and project deliverables.',
        weightagePercent: 50,
        kraScore: 85,
        strategicPillar: 'Operational Excellence & Site Safety',
        kpis: [
          {
            id: `kpi-${Date.now()}-1-1`,
            title: 'Milestone Lookahead Adherence',
            description: 'Deliver project phases according to lookahead plan.',
            targetValue: 95,
            actualValue: 95,
            unit: '%',
            weightagePercent: 50,
            selfScore: 85,
            managerScore: 85,
            calculatedScore: 85,
            status: 'On Track',
            measurementFrequency: 'Monthly'
          },
          {
            id: `kpi-${Date.now()}-1-2`,
            title: 'Site Safety & PPE Compliance',
            description: 'Zero infractions on job site.',
            targetValue: 100,
            actualValue: 100,
            unit: '%',
            weightagePercent: 50,
            selfScore: 90,
            managerScore: 90,
            calculatedScore: 90,
            status: 'On Track',
            measurementFrequency: 'Monthly'
          }
        ]
      },
      {
        id: `kra-${Date.now()}-2`,
        title: 'Quality & Material Management',
        description: 'First-time inspection approvals and waste minimization.',
        weightagePercent: 50,
        strategicPillar: 'Operational Excellence & Site Safety',
        kpis: [
          {
            id: `kpi-${Date.now()}-2-1`,
            title: 'Inspection First-Time Pass Rate (WIR / RFI)',
            description: 'Pass consultant inspections on first submittal.',
            targetValue: 95,
            actualValue: 95,
            unit: '%',
            weightagePercent: 100,
            selfScore: 85,
            managerScore: 85,
            calculatedScore: 85,
            status: 'On Track',
            measurementFrequency: 'Monthly'
          }
        ]
      }
    ];
  });

  // Handle template selection load
  const handleLoadTemplate = (tplId: string) => {
    setSelectedTemplateId(tplId);
    const tpl = kpiTemplates.find(t => t.id === tplId);
    if (!tpl) return;

    const formattedKras: KRAGroup[] = tpl.kras.map((k, kIdx) => ({
      id: `kra-${Date.now()}-${kIdx}`,
      title: k.title,
      description: k.description,
      weightagePercent: k.weightagePercent,
      kraScore: 85,
      strategicPillar: k.strategicPillar || tpl.strategicPillar || 'Operational Excellence & Site Safety',
      kpis: k.kpis.map((kp, kpIdx) => ({
        id: `kpi-${Date.now()}-${kIdx}-${kpIdx}`,
        title: kp.title,
        description: kp.description,
        targetValue: kp.targetValue,
        actualValue: kp.targetValue,
        unit: kp.unit,
        weightagePercent: kp.weightagePercent,
        selfScore: 85,
        managerScore: 85,
        calculatedScore: 85,
        status: 'On Track',
        measurementFrequency: kp.measurementFrequency || 'Monthly'
      }))
    }));

    setKras(formattedKras);
  };

  const handleAddKra = () => {
    setKras([
      ...kras,
      {
        id: `kra-${Date.now()}`,
        title: 'New Key Result Area (KRA)',
        description: 'Specify strategic goals and expectations...',
        weightagePercent: 20,
        kraScore: 85,
        strategicPillar: 'Operational Excellence & Site Safety',
        kpis: [
          {
            id: `kpi-${Date.now()}-1`,
            title: 'New Measurable KPI',
            description: 'Define measurable target indicator...',
            targetValue: 100,
            actualValue: 100,
            unit: '%',
            weightagePercent: 100,
            selfScore: 85,
            managerScore: 85,
            calculatedScore: 85,
            status: 'On Track',
            measurementFrequency: 'Monthly'
          }
        ]
      }
    ]);
  };

  const handleAddKpi = (kraIdx: number) => {
    const updated = [...kras];
    updated[kraIdx].kpis.push({
      id: `kpi-${Date.now()}`,
      title: 'New Measurable Metric',
      description: 'Performance indicator details...',
      targetValue: 90,
      actualValue: 90,
      unit: '%',
      weightagePercent: 25,
      selfScore: 85,
      managerScore: 85,
      calculatedScore: 85,
      status: 'On Track',
      measurementFrequency: 'Monthly'
    });
    setKras(updated);
  };

  const totalKraWeight = kras.reduce((sum, k) => sum + (k.weightagePercent || 0), 0);

  const handleSubmit = () => {
    setValidationError(null);
    const emp = employees.find(e => e.id === selectedEmployeeId);
    if (!emp) {
      setValidationError('Please select an active employee from the Employee Directory.');
      return;
    }

    if (totalKraWeight !== 100) {
      setValidationError(`Total KRA weightage must sum exactly to 100% (currently ${totalKraWeight}%).`);
      return;
    }

    const evalUser = employees.find(e => e.id === evaluatorId) || employees[0];

    onSave({
      employeeId: emp.id,
      employeeName: emp.name,
      empNo: emp.empNo,
      qid: emp.qid,
      designation: emp.designation,
      department: emp.department,
      project: emp.project,
      doj: emp.doj,
      evaluatorId: evalUser.id,
      evaluatorName: evalUser.name,
      evaluatorRole: evalUser.designation || evalUser.role,
      cycle,
      periodStart: '2026-01-01',
      periodEnd: '2026-12-31',
      status: 'Draft / Goal Setting',
      kras,
      finalWeightedScore: 85,
      grade: 'A (Exceeds Expectations)',
      keyStrengths: '',
      areasOfImprovement: '',
      trainingDevelopmentGoals: '',
      recommendedPromotion: false,
      recommendedSalaryIncrementPercent: 0,
      recommendedBonusQAR: 0,
      pipRequired: false
    });
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Layers className="w-5 h-5 text-amber-400" />
            Custom Appraisal & Goal Matrix Builder
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure tailored KRAs, measurable indicators, and evaluation weights for any employee in {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}.
          </p>
        </div>

        <div className="flex items-center space-x-2">
          <select
            value={selectedTemplateId}
            onChange={e => handleLoadTemplate(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-amber-400 font-medium focus:outline-none focus:border-amber-500"
          >
            <option value="">-- Load from Standard Template --</option>
            {kpiTemplates.map(t => (
              <option key={t.id} value={t.id}>{t.title} ({t.targetDesignation})</option>
            ))}
          </select>
        </div>
      </div>

      {/* Validation Error Banner */}
      {validationError && (
        <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs text-red-300 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{validationError}</span>
          </div>
          <button onClick={() => setValidationError(null)} className="text-red-400 hover:text-red-200">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Employee & Cycle Setup */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div>
          <label className="text-xs font-semibold text-slate-300 block mb-1">Target Directory Employee *</label>
          <select
            value={selectedEmployeeId}
            onChange={e => {
              setSelectedEmployeeId(e.target.value);
              setValidationError(null);
            }}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
          >
            <option value="">-- Select Employee from Directory --</option>
            {employees.map(e => (
              <option key={e.id} value={e.id}>
                {e.name} (#{e.empNo}) - {e.designation} [{e.department}] (QID: {e.qid})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-300 block mb-1">Appraisal Cycle *</label>
          <select
            value={cycle}
            onChange={e => setCycle(e.target.value as AppraisalCycle)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
          >
            <option value="Annual 2026">Annual 2026</option>
            <option value="H1 2026 (Mid-Year)">H1 2026 (Mid-Year)</option>
            <option value="H2 2026">H2 2026</option>
            <option value="Q1 2026">Q1 2026</option>
            <option value="Q2 2026">Q2 2026</option>
            <option value="Q3 2026">Q3 2026</option>
            <option value="Q4 2026">Q4 2026</option>
            <option value="Probation Review">Probation Review</option>
          </select>
        </div>

        <div>
          <label className="text-xs font-semibold text-slate-300 block mb-1">Designated Evaluator *</label>
          <select
            value={evaluatorId}
            onChange={e => setEvaluatorId(e.target.value)}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
          >
            {employees.map(e => (
              <option key={e.id} value={e.id}>
                {e.name} ({e.designation || e.role})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KRAs Builder */}
      <div className="space-y-4 pt-4 border-t border-slate-800">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <h3 className="text-sm font-bold text-white">Define Key Result Areas (KRAs)</h3>
            <span className={`text-xs font-mono font-bold px-2 py-0.5 rounded ${
              totalKraWeight === 100 ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
            }`}>
              Total Weight: {totalKraWeight}% / 100%
            </span>
          </div>

          <button
            onClick={handleAddKra}
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 text-xs font-bold rounded-lg border border-slate-700 transition flex items-center space-x-1"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add KRA Domain</span>
          </button>
        </div>

        <div className="space-y-4">
          {kras.map((kra, kraIdx) => (
            <div key={kra.id} className="bg-slate-950/70 p-4 rounded-xl border border-slate-800 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="md:col-span-2">
                  <label className="text-[10px] text-slate-400 uppercase font-semibold">KRA Title</label>
                  <input
                    type="text"
                    value={kra.title || ''}
                    onChange={e => {
                      const updated = [...kras];
                      updated[kraIdx].title = e.target.value;
                      setKras(updated);
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-xs text-white font-bold"
                  />
                </div>

                <div>
                  <label className="text-[10px] text-slate-400 uppercase font-semibold">KRA Weightage %</label>
                  <input
                    type="number"
                    value={kra.weightagePercent ?? 0}
                    onChange={e => {
                      const updated = [...kras];
                      updated[kraIdx].weightagePercent = parseFloat(e.target.value) || 0;
                      setKras(updated);
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-xs text-amber-400 font-mono font-bold"
                  />
                </div>
              </div>

              {/* KPIs inside this KRA */}
              <div className="space-y-2 pt-2 border-t border-slate-800/80">
                <div className="flex items-center justify-between text-xs text-slate-400 font-semibold">
                  <span>Measurable Key Performance Indicators (KPIs)</span>
                  <button
                    onClick={() => handleAddKpi(kraIdx)}
                    className="text-amber-400 hover:text-amber-300 text-[11px] font-bold flex items-center space-x-0.5"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add KPI</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {kra.kpis.map((kpi, kpiIdx) => (
                    <div key={kpi.id} className="grid grid-cols-1 md:grid-cols-6 gap-2 bg-slate-900/60 p-2.5 rounded-lg border border-slate-800/60 text-xs">
                      <div className="md:col-span-2">
                        <label className="text-[9px] text-slate-500 uppercase">KPI Title</label>
                        <input
                          type="text"
                          value={kpi.title || ''}
                          onChange={e => {
                            const updated = [...kras];
                            updated[kraIdx].kpis[kpiIdx].title = e.target.value;
                            setKras(updated);
                          }}
                          className="w-full bg-slate-950 border border-slate-800 rounded p-1 text-xs text-slate-200"
                        />
                      </div>

                      <div>
                        <label className="text-[9px] text-slate-500 uppercase">Target Value</label>
                        <input
                          type="number"
                          value={kpi.targetValue ?? 0}
                          onChange={e => {
                            const updated = [...kras];
                            updated[kraIdx].kpis[kpiIdx].targetValue = parseFloat(e.target.value) || 0;
                            setKras(updated);
                          }}
                          className="w-full bg-slate-950 border border-slate-800 rounded p-1 text-xs text-slate-200 font-mono"
                        />
                      </div>

                      <div>
                        <label className="text-[9px] text-slate-500 uppercase">Unit</label>
                        <select
                          value={kpi.unit || '%'}
                          onChange={e => {
                            const updated = [...kras];
                            updated[kraIdx].kpis[kpiIdx].unit = e.target.value as KpiMetricUnit;
                            setKras(updated);
                          }}
                          className="w-full bg-slate-950 border border-slate-800 rounded p-1 text-xs text-slate-200"
                        >
                          <option value="%">%</option>
                          <option value="QAR">QAR</option>
                          <option value="Days">Days</option>
                          <option value="Hours">Hours</option>
                          <option value="Count">Count</option>
                          <option value="Rating 1-5">Rating 1-5</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[9px] text-slate-500 uppercase">Weight %</label>
                        <input
                          type="number"
                          value={kpi.weightagePercent ?? 0}
                          onChange={e => {
                            const updated = [...kras];
                            updated[kraIdx].kpis[kpiIdx].weightagePercent = parseFloat(e.target.value) || 0;
                            setKras(updated);
                          }}
                          className="w-full bg-slate-950 border border-slate-800 rounded p-1 text-xs text-amber-400 font-mono"
                        />
                      </div>

                      <div className="flex items-end">
                        <button
                          onClick={() => {
                            const updated = [...kras];
                            updated[kraIdx].kpis = updated[kraIdx].kpis.filter((_, i) => i !== kpiIdx);
                            setKras(updated);
                          }}
                          className="p-1 text-slate-500 hover:text-red-400 text-xs"
                          title="Remove KPI"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center justify-end space-x-3 pt-4 border-t border-slate-800">
        <button
          onClick={onCancel}
          className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 rounded-xl transition"
        >
          Cancel
        </button>

        <button
          onClick={handleSubmit}
          disabled={!selectedEmployeeId}
          className="px-5 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-xl transition shadow-lg shadow-amber-500/20 flex items-center space-x-1.5"
        >
          <Check className="w-4 h-4" />
          <span>Create & Launch Appraisal</span>
        </button>
      </div>
    </div>
  );
};

// -------------------------------------------------------------
// SUB-COMPONENT: OFFICIAL PRINTABLE APPRAISAL FORM
// -------------------------------------------------------------
interface PrintOfficialAppraisalModalProps {
  appraisal: PerformanceAppraisal;
  company: any;
  onClose: () => void;
}

const PrintOfficialAppraisalModal: React.FC<PrintOfficialAppraisalModalProps> = ({
  appraisal,
  company,
  onClose
}) => {
  const { currentRole, currentUser, canViewSalary } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex items-center justify-center p-2 md:p-6 overflow-y-auto print:p-0 print:bg-white">
      <div className="bg-white text-slate-900 rounded-2xl max-w-4xl w-full p-8 shadow-2xl space-y-6 print:shadow-none print:w-full print:max-w-none print:p-6">
        
        {/* Print Controls (Hidden when printing) */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-200 print:hidden">
          <div className="flex items-center space-x-2">
            <Award className="w-5 h-5 text-amber-600" />
            <h3 className="text-sm font-bold text-slate-800">Print Official Performance Appraisal Document</h3>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={() => window.print()}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl transition shadow flex items-center space-x-1"
            >
              <Printer className="w-4 h-4" />
              <span>Print to PDF / Paper</span>
            </button>

            <button
              onClick={onClose}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition"
            >
              Close
            </button>
          </div>
        </div>

        {/* OFFICIAL LETTERHEAD */}
        <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
          <div>
            <h1 className="text-xl font-black tracking-tight text-slate-950 uppercase">
              {company.name}
            </h1>
            <p className="text-xs font-serif text-slate-600">
              {company.nameArabic}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              C.R. No: {company.crNumber} • Doha, State of Qatar
            </p>
          </div>

          <div className="text-right">
            <div className="text-sm font-bold text-amber-700 font-mono uppercase">
              ANNUAL PERFORMANCE APPRAISAL FORM
            </div>
            <div className="text-xs font-mono font-semibold text-slate-700">
              Ref: {appraisal.appraisalNumber}
            </div>
            <div className="text-[11px] text-slate-500">
              Cycle: {appraisal.cycle}
            </div>
          </div>
        </div>

        {/* EMPLOYEE PARTICULARS GRID */}
        <div className="grid grid-cols-4 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs">
          <div>
            <span className="text-[10px] text-slate-500 uppercase font-semibold block">Employee Name</span>
            <strong className="text-slate-900">{appraisal.employeeName}</strong>
          </div>
          <div>
            <span className="text-[10px] text-slate-500 uppercase font-semibold block">Employee ID / QID</span>
            <span className="font-mono">{appraisal.empNo} / {appraisal.qid}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-500 uppercase font-semibold block">Designation</span>
            <span>{appraisal.designation}</span>
          </div>
          <div>
            <span className="text-[10px] text-slate-500 uppercase font-semibold block">Department / Project</span>
            <span>{appraisal.department} {appraisal.project ? `(${appraisal.project})` : ''}</span>
          </div>
        </div>

        {/* KRAs & KPIs SCORES TABLE */}
        <div className="space-y-4">
          <h4 className="text-xs font-black text-slate-900 uppercase tracking-wider border-b border-slate-300 pb-1">
            Section 1: Key Result Areas (KRAs) & Key Performance Indicators (KPIs)
          </h4>

          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full min-w-[560px] print:min-w-0 text-left text-xs border-collapse border border-slate-300">
              <thead>
                <tr className="bg-slate-100 text-slate-800 uppercase text-[10px] font-bold border-b border-slate-300">
                  <th className="p-2 border-r border-slate-300">Key Result Area / Performance Indicator</th>
                  <th className="p-2 text-center border-r border-slate-300">Unit</th>
                  <th className="p-2 text-center border-r border-slate-300">Target</th>
                  <th className="p-2 text-center border-r border-slate-300">Actual</th>
                  <th className="p-2 text-center border-r border-slate-300">Wt%</th>
                  <th className="p-2 text-center border-r border-slate-300">Score</th>
                  <th className="p-2 text-center">Status</th>
                </tr>
              </thead>
              <tbody>
                {appraisal.kras.map((kra) => (
                  <React.Fragment key={kra.id}>
                    <tr className="bg-slate-50 font-bold border-b border-slate-300 text-[11px]">
                      <td colSpan={5} className="p-2 border-r border-slate-300">
                        {kra.title} <span className="text-slate-500 font-normal">({kra.description})</span>
                      </td>
                      <td className="p-2 text-center border-r border-slate-300 font-mono text-amber-700 font-black">
                        {kra.kraScore ?? 85}%
                      </td>
                      <td className="p-2 text-center text-slate-600 font-mono">
                        Wt: {kra.weightagePercent}%
                      </td>
                    </tr>
                    {kra.kpis.map((kpi) => (
                      <tr key={kpi.id} className="border-b border-slate-200 text-[11px]">
                        <td className="p-2 pl-4 border-r border-slate-300">
                          <span className="font-medium">• {kpi.title}</span>
                          {kpi.evidenceNotes && (
                            <div className="text-[10px] text-slate-500 italic">Notes: {kpi.evidenceNotes}</div>
                          )}
                        </td>
                        <td className="p-2 text-center font-mono border-r border-slate-300">{kpi.unit}</td>
                        <td className="p-2 text-center font-mono border-r border-slate-300">{kpi.targetValue}</td>
                        <td className="p-2 text-center font-mono border-r border-slate-300 font-bold">{kpi.actualValue}</td>
                        <td className="p-2 text-center font-mono border-r border-slate-300">{kpi.weightagePercent}%</td>
                        <td className="p-2 text-center font-mono border-r border-slate-300 font-bold">{kpi.managerScore ?? kpi.calculatedScore}%</td>
                        <td className="p-2 text-center font-semibold">{kpi.status}</td>
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* OVERALL SCORE & GRADE BANNER */}
        <div className="flex items-center justify-between p-4 bg-slate-100 rounded-lg border border-slate-300 text-xs">
          <div>
            <span className="text-[10px] text-slate-500 uppercase font-bold block">Final Composite Weighted Score</span>
            <span className="text-xl font-black text-slate-900 font-mono">{appraisal.finalWeightedScore}%</span>
          </div>

          <div>
            <span className="text-[10px] text-slate-500 uppercase font-bold block">Performance Grade Band</span>
            <span className="text-sm font-black text-amber-700 font-mono">{appraisal.grade}</span>
          </div>

          <div className="text-right">
            <span className="text-[10px] text-slate-500 uppercase font-bold block">Merit Recommendations</span>
            <span className="font-bold text-slate-800">
              {canViewFinancial ? (
                <>
                  {appraisal.recommendedBonusQAR ? `Bonus: QAR ${appraisal.recommendedBonusQAR.toLocaleString()}` : ''}
                  {appraisal.recommendedSalaryIncrementPercent ? ` • Increment: ${appraisal.recommendedSalaryIncrementPercent}%` : ''}
                  {!appraisal.recommendedBonusQAR && !appraisal.recommendedSalaryIncrementPercent ? 'Standard Confirmation' : ''}
                </>
              ) : (
                appraisal.recommendedPromotion ? `Promotion: ${appraisal.newDesignation || 'Recommended'}` : 'Confidential (HR / GM)'
              )}
            </span>
          </div>
        </div>

        {/* QUALITATIVE ASSESSMENT & ACTION PLAN */}
        <div className="grid grid-cols-2 gap-4 text-xs">
          <div className="border border-slate-300 p-3 rounded-lg space-y-1">
            <h5 className="font-bold text-slate-900 uppercase text-[10px]">Key Strengths & Major Accomplishments</h5>
            <p className="text-slate-700 leading-relaxed">{appraisal.keyStrengths || 'Exemplary execution of core responsibilities.'}</p>
          </div>

          <div className="border border-slate-300 p-3 rounded-lg space-y-1">
            <h5 className="font-bold text-slate-900 uppercase text-[10px]">Development Plan & Training Goals</h5>
            <p className="text-slate-700 leading-relaxed">{appraisal.areasOfImprovement || 'Continue current trajectory and professional development.'}</p>
          </div>
        </div>

        {/* SIGNATURE BLOCKS */}
        <div className="pt-6 border-t-2 border-slate-900 grid grid-cols-3 gap-6 text-center text-xs">
          <div className="space-y-6">
            <div className="h-10 border-b border-slate-400 flex items-end justify-center font-serif text-slate-700 text-xs">
              {appraisal.selfSignedDate ? appraisal.employeeName : ''}
            </div>
            <div>
              <div className="font-bold text-slate-900">{appraisal.employeeName}</div>
              <div className="text-[10px] text-slate-500">Employee Signature ({appraisal.selfSignedDate || 'Pending'})</div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="h-10 border-b border-slate-400 flex items-end justify-center font-serif text-slate-700 text-xs">
              {appraisal.managerSignedDate ? appraisal.evaluatorName : ''}
            </div>
            <div>
              <div className="font-bold text-slate-900">{appraisal.evaluatorName}</div>
              <div className="text-[10px] text-slate-500">Evaluating Manager ({appraisal.managerSignedDate || 'Pending'})</div>
            </div>
          </div>

          <div className="space-y-6">
            <div className="h-10 border-b border-slate-400 flex items-end justify-center font-serif text-slate-700 text-xs">
              {appraisal.gmSignedDate ? 'General Manager (GM)' : ''}
            </div>
            <div>
              <div className="font-bold text-slate-900">General Manager / HR Approval</div>
              <div className="text-[10px] text-slate-500">Official Seal & Sign ({appraisal.gmSignedDate || 'Pending'})</div>
            </div>
          </div>
        </div>

        {/* Statutory Footnote */}
        <div className="text-[9px] text-slate-400 text-center pt-2 border-t border-slate-200">
          {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} Performance Management System • Compliant with Qatar Labour Law No. 14 of 2004
        </div>
      </div>
    </div>
  );
};
