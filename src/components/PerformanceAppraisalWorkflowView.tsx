import React, { useState, useMemo } from 'react';
import { 
  GitPullRequest, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  FileText, 
  Printer, 
  Plus, 
  Search, 
  Filter, 
  Building2, 
  User, 
  Award, 
  TrendingUp, 
  DollarSign, 
  ShieldCheck, 
  Check, 
  X, 
  ChevronRight, 
  ArrowRight, 
  CornerDownLeft, 
  Sparkles, 
  Calendar, 
  Layers, 
  UserCheck, 
  AlertTriangle,
  Briefcase,
  HelpCircle,
  ExternalLink,
  ChevronDown,
  Edit3,
  Trash2,
  Lock
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { 
  PerformanceAppraisalRequest, 
  AppraisalRequestStage, 
  AppraisalRequestStatus, 
  AppraisalRequestType, 
  PerformanceGrade,
  UserRole,
  ApproverRef
} from '../types';
import { calculateGrade } from '../utils/kpiKraSeedData';
import { ReassignApproverModal } from './ReassignApproverModal';
import { DEFAULT_TENANT_ID, authorizeWorkflowStageAction } from '../utils/workflowApproverUtils';
import {
  DEFAULT_COMPANY_NAME_EN,
  DEFAULT_COMPANY_NAME_AR,
  translateCompanyNameToArabic,
} from '../utils/companyBrandSync';

interface Props {
  initialFilterStage?: AppraisalRequestStage | 'All' | 'MyAction';
}

export const PerformanceAppraisalWorkflowView: React.FC<Props> = ({ initialFilterStage = 'All' }) => {
  const { 
    appraisalRequests, 
    addAppraisalRequest, 
    updateAppraisalRequest,
    progressAppraisalWorkflow, 
    deleteAppraisalRequest,
    employees, 
    company, 
    currentRole, 
    currentUser,
    canViewSalary
  } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);

  // Filters
  const [filterStage, setFilterStage] = useState<string>(initialFilterStage);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterProject, setFilterProject] = useState<string>('All');
  const [filterType, setFilterType] = useState<string>('All');

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [activeRequestForReview, setActiveRequestForReview] = useState<PerformanceAppraisalRequest | null>(null);
  const [editTargetRequest, setEditTargetRequest] = useState<PerformanceAppraisalRequest | null>(null);
  const [deleteTargetRequest, setDeleteTargetRequest] = useState<PerformanceAppraisalRequest | null>(null);
  const [reassignAppraisalTarget, setReassignAppraisalTarget] = useState<{
    req: PerformanceAppraisalRequest;
    stageKey: string;
    stageLabel: string;
    currentApprover?: ApproverRef | null;
  } | null>(null);
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  // Unique Projects for filtering
  const projectList = useMemo(() => {
    const set = new Set<string>();
    appraisalRequests.forEach(r => { if (r.project) set.add(r.project); });
    return Array.from(set);
  }, [appraisalRequests]);

  // Determine which requests require action by the current user's role
  const isActionRequiredByRole = (req: PerformanceAppraisalRequest, role: UserRole): boolean => {
    if (role === 'Site In-Charge' || role === 'Site Coordinator / Site Engineer') {
      return req.status === 'Draft' || req.status === 'Returned to Site Incharge';
    }
    if (role === 'Project Manager' || role === 'Project Engineer') {
      return req.currentStage === 'Project Manager' && req.status === 'Pending PM Review';
    }
    if (role === 'HR Admin') {
      return req.currentStage === 'HR Department' && req.status === 'Pending HR Review';
    }
    if (role === 'General Manager' || role === 'Super Admin') {
      return req.currentStage === 'Management' && req.status === 'Pending Management Approval';
    }
    if (role === 'Accounts' || role === 'Finance/Payroll Officer') {
      return req.currentStage === 'Accounts Department' && req.status === 'Approved - Pending Accounts Release';
    }
    return false;
  };

  // Counts
  const counts = useMemo(() => {
    return {
      total: appraisalRequests.length,
      siteDrafts: appraisalRequests.filter(r => r.currentStage === 'Site Incharge').length,
      pendingPM: appraisalRequests.filter(r => r.currentStage === 'Project Manager' && r.status === 'Pending PM Review').length,
      pendingHR: appraisalRequests.filter(r => r.currentStage === 'HR Department' && r.status === 'Pending HR Review').length,
      pendingManagement: appraisalRequests.filter(r => r.currentStage === 'Management' && r.status === 'Pending Management Approval').length,
      pendingAccounts: appraisalRequests.filter(r => r.currentStage === 'Accounts Department' && r.status === 'Approved - Pending Accounts Release').length,
      completed: appraisalRequests.filter(r => r.currentStage === 'Completed & Released').length,
      myAction: appraisalRequests.filter(r => isActionRequiredByRole(r, currentRole)).length
    };
  }, [appraisalRequests, currentRole]);

  // Filtered List
  const filteredRequests = useMemo(() => {
    return appraisalRequests.filter(req => {
      // Stage filter
      if (filterStage === 'MyAction') {
        if (!isActionRequiredByRole(req, currentRole)) return false;
      } else if (filterStage !== 'All') {
        if (req.currentStage !== filterStage) return false;
      }

      // Project filter
      if (filterProject !== 'All' && req.project !== filterProject) return false;

      // Type filter
      if (filterType !== 'All' && req.appraisalType !== filterType) return false;

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const match = 
          req.requestNo.toLowerCase().includes(q) ||
          req.employeeName.toLowerCase().includes(q) ||
          req.empNo.toLowerCase().includes(q) ||
          req.designation.toLowerCase().includes(q) ||
          (req.project && req.project.toLowerCase().includes(q));
        if (!match) return false;
      }

      return true;
    });
  }, [appraisalRequests, filterStage, filterProject, filterType, searchQuery, currentRole]);

  // Stage progress helper: returns current stage index (1..5)
  const getStageIndex = (stage: AppraisalRequestStage): number => {
    switch (stage) {
      case 'Site Incharge': return 1;
      case 'Project Manager': return 2;
      case 'HR Department': return 3;
      case 'Management': return 4;
      case 'Accounts Department': return 5;
      case 'Completed & Released': return 6;
      default: return 0;
    }
  };

  const getStatusBadge = (status: AppraisalRequestStatus) => {
    switch (status) {
      case 'Released & Completed':
        return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
      case 'Approved - Pending Accounts Release':
        return 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30';
      case 'Pending Management Approval':
        return 'bg-purple-500/15 text-purple-300 border-purple-500/30';
      case 'Pending HR Review':
        return 'bg-blue-500/15 text-blue-300 border-blue-500/30';
      case 'Pending PM Review':
        return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
      case 'Returned to Site Incharge':
        return 'bg-orange-500/15 text-orange-300 border-orange-500/30';
      case 'Rejected':
        return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
      default:
        return 'bg-slate-700/50 text-slate-300 border-slate-600/50';
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 border border-emerald-500/40 text-emerald-300 px-4 py-3 rounded-xl shadow-2xl flex items-center space-x-2 animate-bounce">
          <Sparkles className="w-5 h-5 text-emerald-400" />
          <span className="text-sm font-semibold">{toastMessage}</span>
        </div>
      )}

      {/* Top Banner / Pipeline Visual Header */}
      <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-slate-950 border border-slate-800 rounded-2xl p-6 relative overflow-hidden shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-800/80">
          <div className="space-y-1">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-amber-500 to-amber-300 text-slate-950 flex items-center justify-center font-black shadow-lg shadow-amber-500/20">
                <GitPullRequest className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-white tracking-tight flex items-center gap-2">
                  <span>Performance Appraisal Request Workflow</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 uppercase">
                    5-Stage Approval & Release
                  </span>
                </h1>
                <p className="text-xs text-slate-400">
                  Site Incharge ➔ Project Manager ➔ HR Department ➔ Management Approval ➔ Accounts Release
                </p>
              </div>
            </div>
          </div>

          {/* Action Trigger */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => setShowCreateModal(true)}
              className="px-4 py-2 bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-bold text-xs rounded-xl transition shadow-lg shadow-amber-500/20 flex items-center space-x-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Initiate Appraisal Request</span>
            </button>
          </div>
        </div>

        {/* Visual 5-Stage Stepper Track */}
        <div className="mt-5 pt-1">
          <div className="grid grid-cols-1 md:grid-cols-5 gap-2 text-xs">
            {/* Step 1 */}
            <div className={`p-3 rounded-xl border transition-all ${
              filterStage === 'Site Incharge' 
                ? 'bg-amber-500/10 border-amber-500/40 text-amber-200 shadow-md' 
                : 'bg-slate-950/50 border-slate-800/80 text-slate-300'
            }`}>
              <div className="flex items-center justify-between font-bold">
                <span className="flex items-center space-x-1.5">
                  <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center text-[10px]">1</span>
                  <span>Site In-Charge</span>
                </span>
                <span className="font-mono text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-400">
                  Initiation
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">Site metrics & ratings</p>
              <div className="text-[10px] text-slate-500 font-mono mt-1">{counts.siteDrafts} items</div>
            </div>

            {/* Step 2 */}
            <div className={`p-3 rounded-xl border transition-all ${
              filterStage === 'Project Manager' 
                ? 'bg-sky-500/10 border-sky-500/40 text-sky-200 shadow-md' 
                : 'bg-slate-950/50 border-slate-800/80 text-slate-300'
            }`}>
              <div className="flex items-center justify-between font-bold">
                <span className="flex items-center space-x-1.5">
                  <span className="w-5 h-5 rounded-full bg-sky-500/20 text-sky-400 border border-sky-500/30 flex items-center justify-center text-[10px]">2</span>
                  <span>Project Manager</span>
                </span>
                <span className={`font-mono text-[10px] px-1.5 py-0.2 rounded ${
                  counts.pendingPM > 0 ? 'bg-sky-500/20 text-sky-300 font-bold' : 'bg-slate-800 text-slate-400'
                }`}>
                  {counts.pendingPM} Due
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">Review & endorsement</p>
              <div className="text-[10px] text-slate-500 font-mono mt-1">Field validation</div>
            </div>

            {/* Step 3 */}
            <div className={`p-3 rounded-xl border transition-all ${
              filterStage === 'HR Department' 
                ? 'bg-blue-500/10 border-blue-500/40 text-blue-200 shadow-md' 
                : 'bg-slate-950/50 border-slate-800/80 text-slate-300'
            }`}>
              <div className="flex items-center justify-between font-bold">
                <span className="flex items-center space-x-1.5">
                  <span className="w-5 h-5 rounded-full bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center justify-center text-[10px]">3</span>
                  <span>HR Department</span>
                </span>
                <span className={`font-mono text-[10px] px-1.5 py-0.2 rounded ${
                  counts.pendingHR > 0 ? 'bg-blue-500/20 text-blue-300 font-bold' : 'bg-slate-800 text-slate-400'
                }`}>
                  {counts.pendingHR} Due
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">Labour Law & WPS check</p>
              <div className="text-[10px] text-slate-500 font-mono mt-1">Statutory compliance</div>
            </div>

            {/* Step 4 */}
            <div className={`p-3 rounded-xl border transition-all ${
              filterStage === 'Management' 
                ? 'bg-purple-500/10 border-purple-500/40 text-purple-200 shadow-md' 
                : 'bg-slate-950/50 border-slate-800/80 text-slate-300'
            }`}>
              <div className="flex items-center justify-between font-bold">
                <span className="flex items-center space-x-1.5">
                  <span className="w-5 h-5 rounded-full bg-purple-500/20 text-purple-400 border border-purple-500/30 flex items-center justify-center text-[10px]">4</span>
                  <span>Management</span>
                </span>
                <span className={`font-mono text-[10px] px-1.5 py-0.2 rounded ${
                  counts.pendingManagement > 0 ? 'bg-purple-500/20 text-purple-300 font-bold' : 'bg-slate-800 text-slate-400'
                }`}>
                  {counts.pendingManagement} Due
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">GM executive approval</p>
              <div className="text-[10px] text-slate-500 font-mono mt-1">Final decision</div>
            </div>

            {/* Step 5 */}
            <div className={`p-3 rounded-xl border transition-all ${
              filterStage === 'Accounts Department' 
                ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200 shadow-md' 
                : 'bg-slate-950/50 border-slate-800/80 text-slate-300'
            }`}>
              <div className="flex items-center justify-between font-bold">
                <span className="flex items-center space-x-1.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center text-[10px]">5</span>
                  <span>Accounts Dept</span>
                </span>
                <span className={`font-mono text-[10px] px-1.5 py-0.2 rounded ${
                  counts.pendingAccounts > 0 ? 'bg-emerald-500/20 text-emerald-300 font-bold' : 'bg-slate-800 text-slate-400'
                }`}>
                  {counts.pendingAccounts} Due
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1 line-clamp-1">WPS payroll release</p>
              <div className="text-[10px] text-slate-500 font-mono mt-1">Disbursement & ledger</div>
            </div>
          </div>
        </div>
      </div>

      {/* Action Required Banner for Active User */}
      {counts.myAction > 0 && (
        <div className="p-4 bg-gradient-to-r from-amber-950/70 via-slate-900 to-amber-950/50 border border-amber-500/40 rounded-2xl flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-lg">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/40 shrink-0">
              <AlertTriangle className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="text-xs font-bold text-white flex items-center space-x-2">
                <span>Action Required as {currentRole}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/30 font-black">
                  {counts.myAction} Pending
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                You have {counts.myAction} appraisal request{counts.myAction > 1 ? 's' : ''} currently awaiting your review, approval, or payroll release.
              </p>
            </div>
          </div>
          <button
            onClick={() => setFilterStage(filterStage === 'MyAction' ? 'All' : 'MyAction')}
            className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl transition shadow flex items-center space-x-1.5 self-start md:self-auto cursor-pointer"
          >
            <Filter className="w-3.5 h-3.5" />
            <span>{filterStage === 'MyAction' ? 'Show All Requests' : 'Filter My Action Queue'}</span>
          </button>
        </div>
      )}

      {/* Filter Navigation Tabs */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 shadow-sm space-y-4">
        {/* Stage Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'All', label: 'All Requests', count: counts.total },
            { id: 'MyAction', label: 'My Action Queue', count: counts.myAction, highlight: counts.myAction > 0 },
            { id: 'Site Incharge', label: '1. Site In-Charge', count: counts.siteDrafts },
            { id: 'Project Manager', label: '2. Project Manager', count: counts.pendingPM },
            { id: 'HR Department', label: '3. HR Department', count: counts.pendingHR },
            { id: 'Management', label: '4. Management Approval', count: counts.pendingManagement },
            { id: 'Accounts Department', label: '5. Accounts Release', count: counts.pendingAccounts },
            { id: 'Completed & Released', label: 'Completed & Released', count: counts.completed }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setFilterStage(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition flex items-center gap-2 shrink-0 cursor-pointer ${
                filterStage === tab.id
                  ? 'bg-amber-500 text-slate-950 shadow-md font-bold'
                  : 'bg-slate-800/80 text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700/60'
              }`}
            >
              <span className="shrink-0">{tab.label}</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono shrink-0 ${
                filterStage === tab.id 
                  ? 'bg-slate-950 text-amber-300 font-bold' 
                  : tab.highlight ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold' : 'bg-slate-900 text-slate-400'
              }`}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* Filter Inputs (Search, Project, Type) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-800">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search by request #, employee name, emp no, trade..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full bg-slate-950/60 border border-slate-800 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
            />
          </div>

          <div>
            <select
              value={filterProject}
              onChange={e => setFilterProject(e.target.value)}
              className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:ring-1 focus:ring-amber-500"
            >
              <option value="All">All Projects & Sites</option>
              {projectList.map(p => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>

          <div>
            <select
              value={filterType}
              onChange={e => setFilterType(e.target.value)}
              className="w-full bg-slate-950/60 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:ring-1 focus:ring-amber-500"
            >
              <option value="All">All Appraisal Types</option>
              <option value="Merit & Salary Increment">Merit & Salary Increment</option>
              <option value="Site Performance Bonus">Site Performance Bonus</option>
              <option value="Probation Clearance & Confirmation">Probation Clearance & Confirmation</option>
              <option value="Promotion & Grade Upgrade">Promotion & Grade Upgrade</option>
              <option value="Contract Extension Evaluation">Contract Extension Evaluation</option>
              <option value="Annual Site Review">Annual Site Review</option>
            </select>
          </div>
        </div>
      </div>

      {/* Requests Table / Cards */}
      <div className="space-y-3">
        {filteredRequests.length === 0 ? (
          <div className="p-12 text-center bg-slate-900 border border-slate-800 rounded-2xl space-y-3">
            <GitPullRequest className="w-12 h-12 text-slate-600 mx-auto" />
            <div className="text-sm font-bold text-white">No Appraisal Requests Found</div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              No performance appraisal requests match the current filters. Click "Initiate Appraisal Request" to start a new 5-stage submission.
            </p>
            <button
              onClick={() => {
                setFilterStage('All');
                setSearchQuery('');
                setFilterProject('All');
                setFilterType('All');
              }}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl transition border border-slate-700"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          filteredRequests.map(req => {
            const stageIdx = getStageIndex(req.currentStage);
            const actionRequired = isActionRequiredByRole(req, currentRole);

            return (
              <div 
                key={req.id}
                className={`bg-slate-900 border rounded-2xl p-5 transition-all shadow-md ${
                  actionRequired 
                    ? 'border-amber-500/60 bg-gradient-to-r from-slate-900 via-slate-900 to-amber-950/20 ring-1 ring-amber-500/30' 
                    : 'border-slate-800 hover:border-slate-700'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Left: Request & Employee Identity */}
                  <div className="flex items-start space-x-3.5">
                    <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700/80 flex flex-col items-center justify-center shrink-0">
                      <span className="text-[10px] font-mono text-slate-400 font-bold">REQ</span>
                      <span className="text-xs font-mono font-black text-amber-400">
                        {req.requestNo.replace(/^ATC-PAR-2026-/, '#')}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-white tracking-tight">{req.employeeName}</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-slate-800 text-slate-300 border border-slate-700">
                          EMP: {req.empNo}
                        </span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-purple-500/10 text-purple-300 border border-purple-500/30">
                          {req.appraisalType}
                        </span>
                        {actionRequired && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500 text-slate-950 animate-pulse">
                            Action Required by You
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                        <span>Trade: <strong className="text-slate-200">{req.designation}</strong></span>
                        <span>Site: <strong className="text-slate-200">{req.project}</strong></span>
                        <span>Initiated by: <strong className="text-slate-200">{req.siteInchargeStep?.inchargeName}</strong></span>
                        <span>Date: <span className="font-mono text-slate-300">{req.createdAt}</span></span>
                      </div>
                    </div>
                  </div>

                  {/* Middle: Financial & Proposed Impact */}
                  <div className="flex flex-wrap items-center gap-4 bg-slate-950/60 p-3 rounded-xl border border-slate-800/80 text-xs">
                    {canViewFinancial ? (
                      <>
                        <div>
                          <div className="text-[10px] text-slate-500 uppercase font-bold">Current Gross</div>
                          <div className="font-mono font-bold text-slate-300">QAR {req.currentGrossSalary.toLocaleString()}</div>
                        </div>

                        <ArrowRight className="w-4 h-4 text-slate-600 shrink-0" />

                        <div>
                          <div className="text-[10px] text-emerald-400 uppercase font-bold">Proposed Increment</div>
                          <div className="font-mono font-bold text-emerald-300">
                            +{req.proposedSalaryIncrementQAR.toLocaleString()} QAR
                            {req.proposedBonusQAR > 0 && <span className="text-[10px] text-amber-400 ml-1">(+{req.proposedBonusQAR} Bonus)</span>}
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center space-x-1.5 text-slate-400 pr-2" title="Financial details restricted to HR, GM, Super Admin & Management">
                        <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="text-[11px] font-semibold">Remuneration Confidential</span>
                      </div>
                    )}

                    <div className="border-l border-slate-800 pl-3">
                      <div className="text-[10px] text-slate-500 uppercase font-bold">Site Score</div>
                      <div className="flex items-center space-x-1">
                        <span className="font-bold text-amber-400 font-mono">{req.siteInchargeStep.overallSiteScore}%</span>
                        <span className="text-[10px] font-semibold text-slate-400">({req.siteInchargeStep.overallGrade})</span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Stage Badge & Action Buttons */}
                  <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 self-start lg:self-auto">
                    <div className="space-y-1 text-right">
                      <div className={`px-2.5 py-1 rounded-xl text-xs font-bold border inline-block ${getStatusBadge(req.status)}`}>
                        {req.status}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Current Stage: <strong className="text-slate-200">{req.currentStage}</strong>
                      </div>
                    </div>

                    <div className="flex items-center space-x-1.5 pt-1 sm:pt-0">
                      <button
                        onClick={() => setActiveRequestForReview(req)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1 cursor-pointer ${
                          actionRequired
                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                        }`}
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>{actionRequired ? 'Review & Sign' : 'View Details'}</span>
                      </button>

                      <button
                        onClick={() => {
                          setActiveRequestForReview(req);
                          setShowPrintModal(true);
                        }}
                        title="Print Official 5-Stage Appraisal Form"
                        className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl border border-slate-700 transition cursor-pointer"
                      >
                        <Printer className="w-4 h-4" />
                      </button>

                      {/* Reassign Approver (Super Admin & HR Admin) */}
                      {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && req.status.startsWith('Pending') && (
                        <button
                          onClick={() => {
                            const stageKey = req.currentStage === 'Site Incharge' ? 'siteIncharge'
                              : req.currentStage === 'Project Manager' ? 'projectManager'
                              : req.currentStage === 'HR Department' ? 'hrDepartment'
                              : req.currentStage === 'Management' ? 'management'
                              : 'accounts';
                            setReassignAppraisalTarget({
                              req,
                              stageKey,
                              stageLabel: req.currentStage,
                              currentApprover: req.assignedApprovers?.[stageKey] || null
                            });
                          }}
                          title="Reassign Approver for Current Stage"
                          className="p-1.5 bg-slate-800 hover:bg-cyan-950/60 text-cyan-400 hover:text-cyan-300 rounded-xl border border-slate-700 hover:border-cyan-500/40 transition cursor-pointer"
                        >
                          <UserCheck className="w-4 h-4" />
                        </button>
                      )}

                      {/* Edit Option */}
                      <button
                        onClick={() => setEditTargetRequest(req)}
                        title="Edit Appraisal Request"
                        className="p-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 hover:text-amber-300 rounded-xl border border-slate-700 transition cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>

                      {/* Delete Option with In-App Confirmation Modal */}
                      <button
                        onClick={() => setDeleteTargetRequest(req)}
                        title="Delete Appraisal Request"
                        className="p-1.5 hover:bg-rose-950/60 text-slate-500 hover:text-rose-400 rounded-xl border border-transparent hover:border-rose-500/30 transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* 5-Step Mini Visual Indicator */}
                <div className="mt-4 pt-3 border-t border-slate-800/60">
                  <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                    <div className="flex items-center space-x-1">
                      <span className={`w-2 h-2 rounded-full ${stageIdx >= 1 ? 'bg-amber-400' : 'bg-slate-700'}`} />
                      <span className={stageIdx >= 1 ? 'text-slate-200 font-bold' : 'text-slate-500'}>1. Site Incharge</span>
                    </div>

                    <ChevronRight className="w-3.5 h-3.5 text-slate-700" />

                    <div className="flex items-center space-x-1">
                      <span className={`w-2 h-2 rounded-full ${stageIdx >= 2 ? 'bg-sky-400' : 'bg-slate-700'}`} />
                      <span className={stageIdx >= 2 ? 'text-slate-200 font-bold' : 'text-slate-500'}>2. Project Manager</span>
                    </div>

                    <ChevronRight className="w-3.5 h-3.5 text-slate-700" />

                    <div className="flex items-center space-x-1">
                      <span className={`w-2 h-2 rounded-full ${stageIdx >= 3 ? 'bg-blue-400' : 'bg-slate-700'}`} />
                      <span className={stageIdx >= 3 ? 'text-slate-200 font-bold' : 'text-slate-500'}>3. HR Department</span>
                    </div>

                    <ChevronRight className="w-3.5 h-3.5 text-slate-700" />

                    <div className="flex items-center space-x-1">
                      <span className={`w-2 h-2 rounded-full ${stageIdx >= 4 ? 'bg-purple-400' : 'bg-slate-700'}`} />
                      <span className={stageIdx >= 4 ? 'text-slate-200 font-bold' : 'text-slate-500'}>4. Management Approval</span>
                    </div>

                    <ChevronRight className="w-3.5 h-3.5 text-slate-700" />

                    <div className="flex items-center space-x-1">
                      <span className={`w-2 h-2 rounded-full ${stageIdx >= 5 ? 'bg-emerald-400' : 'bg-slate-700'}`} />
                      <span className={stageIdx >= 5 ? 'text-slate-200 font-bold' : 'text-slate-500'}>5. Accounts Release</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* ==================================================================== */}
      {/* MODAL 1: INITIATE NEW APPRAISAL REQUEST (Site Incharge View) */}
      {/* ==================================================================== */}
      {showCreateModal && (
        <CreateAppraisalRequestModal
          onClose={() => setShowCreateModal(false)}
          onSubmit={(newReq) => {
            addAppraisalRequest(newReq);
            setShowCreateModal(false);
            showToast(`Created Performance Appraisal Request ${newReq.requestNo || ''}`);
          }}
        />
      )}

      {/* ==================================================================== */}
      {/* MODAL 2: DETAIL & STAGE WORKFLOW ACTION MODAL */}
      {/* ==================================================================== */}
      {activeRequestForReview && !showPrintModal && (
        <ReviewAppraisalRequestModal
          request={activeRequestForReview}
          onClose={() => setActiveRequestForReview(null)}
          onProgress={(action, payload) => {
            progressAppraisalWorkflow(activeRequestForReview.id, action, payload);
            setActiveRequestForReview(null);
            showToast(`Workflow updated successfully.`);
          }}
          onPrint={() => setShowPrintModal(true)}
          onEdit={() => {
            const target = activeRequestForReview;
            setActiveRequestForReview(null);
            setEditTargetRequest(target);
          }}
          onDelete={() => {
            const target = activeRequestForReview;
            setActiveRequestForReview(null);
            setDeleteTargetRequest(target);
          }}
        />
      )}

      {/* ==================================================================== */}
      {/* MODAL 3: OFFICIAL PRINTABLE FORM (QATAR STATUTORY CORPORATE TEMPLATE) */}
      {/* ==================================================================== */}
      {showPrintModal && activeRequestForReview && (
        <PrintAppraisalFormModal
          request={activeRequestForReview}
          company={company}
          onClose={() => setShowPrintModal(false)}
        />
      )}

      {/* ==================================================================== */}
      {/* MODAL 4: IN-APP DELETE CONFIRMATION MODAL */}
      {/* ==================================================================== */}
      {deleteTargetRequest && (
        <DeleteAppraisalRequestModal
          request={deleteTargetRequest}
          onClose={() => setDeleteTargetRequest(null)}
          onConfirm={() => {
            deleteAppraisalRequest(deleteTargetRequest.id);
            showToast(`Deleted Performance Appraisal Request ${deleteTargetRequest.requestNo}`);
            setDeleteTargetRequest(null);
          }}
        />
      )}

      {/* ==================================================================== */}
      {/* MODAL 5: EDIT APPRAISAL REQUEST MODAL */}
      {/* ==================================================================== */}
      {editTargetRequest && (
        <EditAppraisalRequestModal
          request={editTargetRequest}
          onClose={() => setEditTargetRequest(null)}
          onSave={(updatedReq) => {
            updateAppraisalRequest(editTargetRequest.id, updatedReq);
            showToast(`Updated Performance Appraisal Request ${updatedReq.requestNo}`);
            setEditTargetRequest(null);
          }}
        />
      )}

      {/* REASSIGN APPROVER MODAL */}
      {reassignAppraisalTarget && (
        <ReassignApproverModal
          isOpen={true}
          onClose={() => setReassignAppraisalTarget(null)}
          moduleKey="appraisal"
          recordId={reassignAppraisalTarget.req.id}
          recordRef={reassignAppraisalTarget.req.requestNo}
          stageKey={reassignAppraisalTarget.stageKey}
          stageLabel={reassignAppraisalTarget.stageLabel}
          currentApprover={reassignAppraisalTarget.currentApprover}
        />
      )}
    </div>
  );
};

// ============================================================================
// COMPONENT 1: CREATE NEW APPRAISAL REQUEST MODAL
// ============================================================================
interface CreateModalProps {
  onClose: () => void;
  onSubmit: (data: any) => void;
}

const CreateAppraisalRequestModal: React.FC<CreateModalProps> = ({ onClose, onSubmit }) => {
  const { company, employees, currentUser, currentRole, appraisalRequests, getModuleStageApprover, canViewSalary } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);

  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [appraisalType, setAppraisalType] = useState<AppraisalRequestType>('Merit & Salary Increment');
  const [cycle, setCycle] = useState('Annual 2026');
  const [incrementAmount, setIncrementAmount] = useState<number>(300);
  const [bonusAmount, setBonusAmount] = useState<number>(0);
  const [proposedDesignation, setProposedDesignation] = useState('');
  const [effectiveDate, setEffectiveDate] = useState('2026-11-01');
  const [justification, setJustification] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // 5 Site assessment criteria (1 to 5)
  const [safetyRating, setSafetyRating] = useState<number>(5);
  const [qualityRating, setQualityRating] = useState<number>(5);
  const [attendanceRating, setAttendanceRating] = useState<number>(5);
  const [equipmentRating, setEquipmentRating] = useState<number>(4.5);
  const [conductRating, setConductRating] = useState<number>(5);

  const selectedEmployee = useMemo(() => {
    return employees.find(e => e.id === selectedEmpId) || null;
  }, [employees, selectedEmpId]);

  const currentTenant = (company?.tenantId || DEFAULT_TENANT_ID).toLowerCase();

  const siteApp = useMemo(() => {
    if (!selectedEmployee) return null;
    return getModuleStageApprover('appraisal', 'siteIncharge', { project: selectedEmployee.project, department: selectedEmployee.department, tenantId: currentTenant });
  }, [selectedEmployee, currentTenant, getModuleStageApprover]);

  const pmApp = useMemo(() => {
    if (!selectedEmployee) return null;
    return getModuleStageApprover('appraisal', 'projectManager', { project: selectedEmployee.project, department: selectedEmployee.department, tenantId: currentTenant });
  }, [selectedEmployee, currentTenant, getModuleStageApprover]);

  const hrApp = useMemo(() => {
    if (!selectedEmployee) return null;
    return getModuleStageApprover('appraisal', 'hrDepartment', { project: selectedEmployee.project, department: selectedEmployee.department, tenantId: currentTenant });
  }, [selectedEmployee, currentTenant, getModuleStageApprover]);

  const mgmtApp = useMemo(() => {
    if (!selectedEmployee) return null;
    return getModuleStageApprover('appraisal', 'management', { project: selectedEmployee.project, department: selectedEmployee.department, tenantId: currentTenant });
  }, [selectedEmployee, currentTenant, getModuleStageApprover]);

  const accountsApp = useMemo(() => {
    if (!selectedEmployee) return null;
    return getModuleStageApprover('appraisal', 'accounts', { project: selectedEmployee.project, department: selectedEmployee.department, tenantId: currentTenant });
  }, [selectedEmployee, currentTenant, getModuleStageApprover]);

  const appraisalStages = [
    { key: 'siteIncharge', role: 'Site In-Charge', approver: siteApp },
    { key: 'projectManager', role: 'Project Manager', approver: pmApp },
    { key: 'hrDepartment', role: 'HR Department', approver: hrApp },
    { key: 'management', role: 'Management (GM)', approver: mgmtApp },
    { key: 'accounts', role: 'Accounts', approver: accountsApp }
  ];

  const unassignedAppraisalStages = selectedEmployee ? appraisalStages.filter(s => !s.approver) : [];
  const hasUnassignedAppraisalApprover = unassignedAppraisalStages.length > 0;

  // Overall Site Score (weighted sum out of 100)
  const overallSiteScore = useMemo(() => {
    const avg = (safetyRating + qualityRating + attendanceRating + equipmentRating + conductRating) / 5;
    return Math.round((avg / 5) * 100);
  }, [safetyRating, qualityRating, attendanceRating, equipmentRating, conductRating]);

  const overallGrade: PerformanceGrade = calculateGrade(overallSiteScore);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmployee) {
      setFormError('Please select an employee.');
      return;
    }
    setFormError(null);

    const count = appraisalRequests.length + 1;
    const requestNo = `ATC-PAR-2026-${String(count).padStart(3, '0')}`;
    const todayStr = new Date().toISOString().split('T')[0];

    const newGrossSalary = (selectedEmployee.grossSalary || 0) + Number(incrementAmount);

    const payload = {
      requestNo,
      employeeId: selectedEmployee.id,
      employeeName: selectedEmployee.name,
      empNo: selectedEmployee.empNo,
      qid: selectedEmployee.qid || '',
      designation: selectedEmployee.designation,
      department: selectedEmployee.department,
      project: selectedEmployee.project || 'General Operations',
      joiningDate: selectedEmployee.doj || '2023-01-01',
      currentBasicSalary: selectedEmployee.basicSalary || 0,
      currentGrossSalary: selectedEmployee.grossSalary || 0,
      appraisalType,
      cycle,
      proposedSalaryIncrementQAR: Number(incrementAmount),
      proposedBonusQAR: Number(bonusAmount),
      proposedNewGrossSalary: newGrossSalary,
      proposedNewDesignation: proposedDesignation.trim() || undefined,
      justification,
      effectiveDate,
      assignedApprovers: {
        ...(siteApp ? { siteIncharge: siteApp } : {}),
        ...(pmApp ? { projectManager: pmApp } : {}),
        ...(hrApp ? { hrDepartment: hrApp } : {}),
        ...(mgmtApp ? { management: mgmtApp } : {}),
        ...(accountsApp ? { accounts: accountsApp } : {})
      },
      currentStage: 'Project Manager' as const, // Directly routes to Stage 2: Project Manager
      status: 'Pending PM Review' as const,
      siteInchargeStep: {
        inchargeId: currentUser?.id,
        inchargeName: currentUser?.name || 'Site In-Charge',
        inchargeEmpNo: currentUser?.empNo,
        date: todayStr,
        comments: justification || 'Performance evaluated on site. Recommended for approval.',
        signature: `${currentUser?.name || 'Site In-Charge'} (Site In-Charge)`,
        siteSafetyRating: Number(safetyRating),
        workQualityRating: Number(qualityRating),
        punctualityAttendanceRating: Number(attendanceRating),
        equipmentCareRating: Number(equipmentRating),
        teamworkConductRating: Number(conductRating),
        overallSiteScore,
        overallGrade
      }
    };

    onSubmit(payload);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-3xl w-full p-6 shadow-2xl space-y-6 my-8 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center">
              <Plus className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">Initiate Performance Appraisal Request</h2>
              <p className="text-xs text-slate-400">Step 1: Site In-Charge evaluation and submission to Project Manager</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6 text-xs">
          {/* Section 1: Employee Selection */}
          <div className="bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80 space-y-3">
            <h3 className="font-bold text-slate-200 uppercase tracking-wider text-[11px] flex items-center space-x-1.5">
              <User className="w-4 h-4 text-amber-400" />
              <span>Select Employee for Appraisal</span>
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Employee Name & No *</label>
                <select
                  value={selectedEmpId}
                  onChange={e => {
                    setSelectedEmpId(e.target.value);
                    const emp = employees.find(x => x.id === e.target.value);
                    if (emp) {
                      setProposedDesignation(emp.designation);
                    }
                  }}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-500"
                  required
                >
                  <option value="">-- Choose Employee --</option>
                  {employees.map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.empNo}) - {emp.designation} [{emp.project || emp.department}]
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Appraisal Type *</label>
                <select
                  value={appraisalType}
                  onChange={e => setAppraisalType(e.target.value as AppraisalRequestType)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-500"
                >
                  <option value="Merit & Salary Increment">Merit & Salary Increment</option>
                  <option value="Site Performance Bonus">Site Performance Bonus</option>
                  <option value="Probation Clearance & Confirmation">Probation Clearance & Confirmation</option>
                  <option value="Promotion & Grade Upgrade">Promotion & Grade Upgrade</option>
                  <option value="Contract Extension Evaluation">Contract Extension Evaluation</option>
                  <option value="Annual Site Review">Annual Site Review</option>
                </select>
              </div>
            </div>

            {selectedEmployee && (
              <div className="mt-3 p-3 bg-slate-900 rounded-xl border border-slate-800 grid grid-cols-2 md:grid-cols-4 gap-3 text-slate-300">
                <div>
                  <div className="text-[10px] text-slate-500">QID Number</div>
                  <div className="font-mono font-bold text-slate-200">{selectedEmployee.qid || 'N/A'}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Assigned Project</div>
                  <div className="font-bold text-slate-200">{selectedEmployee.project || selectedEmployee.department}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Current Basic Salary</div>
                  <div className="font-mono font-bold text-slate-200">
                    {canViewFinancial ? `QAR ${selectedEmployee.basicSalary?.toLocaleString()}` : '•••••• (Confidential)'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Current Gross Salary</div>
                  <div className="font-mono font-bold text-emerald-400">
                    {canViewFinancial ? `QAR ${selectedEmployee.grossSalary?.toLocaleString()}` : '•••••• (Confidential)'}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Site In-Charge 5-Criteria Evaluation Matrix */}
          <div className="bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-200 uppercase tracking-wider text-[11px] flex items-center space-x-1.5">
                <Award className="w-4 h-4 text-amber-400" />
                <span>Site In-Charge Assessment Matrix (1 to 5 Stars)</span>
              </h3>
              <div className="flex items-center space-x-2">
                <span className="text-[11px] text-slate-400">Composite Score:</span>
                <span className="text-sm font-black font-mono text-amber-400">{overallSiteScore}%</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                  {overallGrade}
                </span>
              </div>
            </div>

            <div className="space-y-3">
              {[
                { label: '1. Site Safety & HSE Compliance (PPE, Tool-Box Talks, Zero Violations)', value: safetyRating, setter: setSafetyRating },
                { label: '2. Workmanship Quality & Output Speed (Precision, Zero Rework, Productive Hours)', value: qualityRating, setter: setQualityRating },
                { label: '3. Site Attendance & Shift Punctuality (Timely Morning Muster, Zero Unauthorized Absences)', value: attendanceRating, setter: setAttendanceRating },
                { label: '4. Equipment, Tool & Material Stewardship (Zero Wastage, Proper Storing, Machine Care)', value: equipmentRating, setter: setEquipmentRating },
                { label: '5. Discipline, Conduct & Teamwork (Cooperation with Foreman, Peer Respect, Substation Rules)', value: conductRating, setter: setConductRating }
              ].map((crit, idx) => (
                <div key={idx} className="flex flex-col sm:flex-row sm:items-center justify-between p-2.5 bg-slate-900 rounded-xl border border-slate-800 gap-2">
                  <span className="text-slate-300 font-medium">{crit.label}</span>
                  <div className="flex items-center space-x-1 shrink-0">
                    {[1, 2, 3, 4, 5].map(star => (
                      <button
                        type="button"
                        key={star}
                        onClick={() => crit.setter(star)}
                        className={`w-7 h-7 rounded-lg text-xs font-bold transition flex items-center justify-center cursor-pointer ${
                          crit.value >= star
                            ? 'bg-amber-500 text-slate-950 font-black shadow-sm'
                            : 'bg-slate-800 text-slate-500 hover:bg-slate-700'
                        }`}
                      >
                        {star}★
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Section 3: Recommendation & Financial Impact */}
          <div className="bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80 space-y-4">
            <h3 className="font-bold text-slate-200 uppercase tracking-wider text-[11px] flex items-center space-x-1.5">
              <DollarSign className="w-4 h-4 text-emerald-400" />
              <span>Proposed Increment & Career Progression</span>
            </h3>

            {canViewFinancial ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Proposed Salary Increment (QAR/Month) *</label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={incrementAmount}
                    onChange={e => setIncrementAmount(Number(e.target.value))}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono font-bold focus:outline-none focus:ring-1 focus:ring-emerald-500"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">One-Time Incentive / Bonus (QAR)</label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={bonusAmount}
                    onChange={e => setBonusAmount(Number(e.target.value))}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none focus:ring-1 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Effective Date</label>
                  <input
                    type="date"
                    value={effectiveDate}
                    onChange={e => setEffectiveDate(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none focus:ring-1 focus:ring-amber-500"
                    required
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-center">
                <div className="p-3 bg-slate-900 border border-amber-500/20 rounded-xl text-xs text-slate-400 flex items-center space-x-2">
                  <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Salary increment &amp; bonus figures are confidential and assigned during HR / Management review.</span>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Effective Date</label>
                  <input
                    type="date"
                    value={effectiveDate}
                    onChange={e => setEffectiveDate(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none focus:ring-1 focus:ring-amber-500"
                    required
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Proposed New Trade / Designation (Optional promotion)</label>
              <input
                type="text"
                placeholder="e.g. Senior Mason, Assistant Foreman, Lead Operator"
                value={proposedDesignation}
                onChange={e => setProposedDesignation(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Site In-Charge Justification & Remarks *</label>
              <textarea
                rows={3}
                placeholder="Detail site achievements, productivity gains, safety behavior, and why this candidate merits the increment..."
                value={justification}
                onChange={e => setJustification(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-500"
                required
              />
            </div>
          </div>

          {formError && (
            <div className="p-2.5 bg-rose-950/70 border border-rose-500/50 rounded-xl text-rose-200 text-xs flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {/* Configured Appraisal Approval Chain */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-2xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-1.5 font-bold text-slate-200">
                <ShieldCheck className="w-4 h-4 text-amber-400" />
                <span>Configured Appraisal Approval Chain (5-Stage)</span>
              </div>
              <span className="text-[10px] text-slate-500 font-mono">Company Workflow Engine</span>
            </div>

            <div className="space-y-1.5">
              {appraisalStages.map((st, idx) => (
                <div key={st.key} className="flex items-center justify-between bg-slate-900 border border-slate-800/80 px-2.5 py-1.5 rounded-lg text-[11px]">
                  <div className="flex items-center space-x-2">
                    <span className="w-4 h-4 rounded-full bg-slate-800 text-slate-300 flex items-center justify-center text-[9px] font-mono font-bold">
                      {idx + 1}
                    </span>
                    <span className="text-slate-400 font-medium">{st.role}:</span>
                  </div>
                  {st.approver ? (
                    <div className="flex items-center space-x-1.5">
                      <span className="text-slate-100 font-semibold">{st.approver.name}</span>
                      <span className="text-slate-400 font-mono text-[10px]">(#{st.approver.empNo})</span>
                      {st.approver.email ? (
                        <span className="text-[10px] text-emerald-400/90 font-mono bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                          {st.approver.email}
                        </span>
                      ) : (
                        <span className="text-[10px] text-amber-400 font-bold bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/30">
                          No email
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-[10px] font-bold text-rose-400 bg-rose-500/10 px-2 py-0.5 rounded border border-rose-500/30 flex items-center space-x-1">
                      <AlertTriangle className="w-3 h-3" />
                      <span>Not Assigned</span>
                    </span>
                  )}
                </div>
              ))}
            </div>

            {selectedEmployee && hasUnassignedAppraisalApprover && (
              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-[11px] flex items-center space-x-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
                <span>
                  Approver not assigned - configure in <strong>Approval Workflow Settings</strong> for ({unassignedAppraisalStages.map(s => s.role).join(', ')}).
                </span>
              </div>
            )}
          </div>

          {/* Modal Footer */}
          <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold rounded-xl transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={selectedEmployee ? hasUnassignedAppraisalApprover : false}
              title={hasUnassignedAppraisalApprover ? "Approver not assigned - configure in Approval Workflow Settings" : "Submit to Project Manager"}
              className={`px-5 py-2 font-bold rounded-xl transition shadow-lg flex items-center space-x-2 ${
                hasUnassignedAppraisalApprover && selectedEmployee
                  ? 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
                  : 'bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 shadow-amber-500/20 cursor-pointer'
              }`}
            >
              <Check className="w-4 h-4" />
              <span>Submit to Project Manager</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// COMPONENT 2: REVIEW & APPROVAL WORKFLOW MODAL (Role Aware Action Panel)
// ============================================================================
interface ReviewModalProps {
  request: PerformanceAppraisalRequest;
  onClose: () => void;
  onProgress: (action: any, payload?: any) => void;
  onPrint: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}

const ReviewAppraisalRequestModal: React.FC<ReviewModalProps> = ({ request, onClose, onProgress, onPrint, onEdit, onDelete }) => {
  const { currentRole, currentUser, approvalWorkflowConfigs, company, canViewSalary } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);
  const currentTenant = (company?.tenantId || DEFAULT_TENANT_ID).toLowerCase();

  // Action input states
  const [comments, setComments] = useState('');
  const [adjustedInc, setAdjustedInc] = useState<number>(request.proposedSalaryIncrementQAR);
  const [adjustedBonus, setAdjustedBonus] = useState<number>(request.proposedBonusQAR);
  const [adjustedDesignation, setAdjustedDesignation] = useState<string>(request.proposedNewDesignation || request.designation);
  const [payrollMonth, setPayrollMonth] = useState('November 2026');
  const [voucherNo, setVoucherNo] = useState(`ATC-VCH-2026-${Math.floor(100 + Math.random() * 900)}`);
  const [releaseMethod, setReleaseMethod] = useState<'WPS Payroll SIF Update' | 'Finance Voucher' | 'Direct Bank Transfer' | 'Immediate Settlement'>('WPS Payroll SIF Update');

  const [labourLawCompliant, setLabourLawCompliant] = useState(true);
  const [serviceVerified, setServiceVerified] = useState(true);
  const [wpsCompliant, setWpsCompliant] = useState(true);

  // Determine stage & strict permissions
  const isPMStage = request.currentStage === 'Project Manager';
  const isHRStage = request.currentStage === 'HR Department';
  const isManagementStage = request.currentStage === 'Management';
  const isAccountsStage = request.currentStage === 'Accounts Department';
  const isCompleted = request.currentStage === 'Completed & Released';

  const canActOnCurrentAppraisalStage = useMemo(() => {
    const common = {
      moduleKey: 'appraisal' as const,
      currentUser,
      currentRole,
      configs: approvalWorkflowConfigs,
      assignedApprovers: request.assignedApprovers,
      project: request.project,
      department: request.department,
      tenantId: currentTenant
    };
    if (isPMStage) return authorizeWorkflowStageAction({ ...common, stageKey: 'projectManager', fallbackRoles: ['Project Manager', 'Department Manager'] });
    if (isHRStage) return authorizeWorkflowStageAction({ ...common, stageKey: 'hrReview', fallbackRoles: ['HR Admin'] });
    if (isManagementStage) return authorizeWorkflowStageAction({ ...common, stageKey: 'management', fallbackRoles: ['General Manager'] });
    if (isAccountsStage) return authorizeWorkflowStageAction({ ...common, stageKey: 'accounts', fallbackRoles: ['Finance/Payroll Officer', 'Accounts'] });
    return false;
  }, [isPMStage, isHRStage, isManagementStage, isAccountsStage, currentUser, currentRole, approvalWorkflowConfigs, request, currentTenant]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-4xl w-full p-6 shadow-2xl space-y-6 my-8 max-h-[92vh] overflow-y-auto">
        {/* Top Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center font-bold">
              <GitPullRequest className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-bold text-white tracking-tight">{request.requestNo}</h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-purple-500/20 text-purple-300 border border-purple-500/30">
                  {request.appraisalType}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Evaluation for <strong className="text-slate-200">{request.employeeName}</strong> (EMP {request.empNo}) • {request.project}
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-xl text-xs font-semibold border border-slate-700 transition flex items-center space-x-1.5 cursor-pointer"
                title="Edit this appraisal request"
              >
                <Edit3 className="w-3.5 h-3.5 text-amber-400" />
                <span>Edit</span>
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 rounded-xl text-xs font-semibold border border-rose-500/30 transition flex items-center space-x-1.5 cursor-pointer"
                title="Delete this appraisal request"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                <span>Delete</span>
              </button>
            )}
            <button
              onClick={onPrint}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold border border-slate-700 transition flex items-center space-x-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-slate-400" />
              <span>Official Printable Sheet</span>
            </button>
            <button onClick={onClose} className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Candidate & Appraisal Snapshot */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80 text-xs">
          <div>
            <div className="text-[10px] text-slate-500 font-bold uppercase">Candidate / Trade</div>
            <div className="font-bold text-white mt-0.5">{request.employeeName}</div>
            <div className="text-slate-400 text-[11px]">{request.designation}</div>
          </div>

          <div>
            <div className="text-[10px] text-slate-500 font-bold uppercase">Qatar QID & Project</div>
            <div className="font-mono text-slate-200 mt-0.5">{request.qid || 'N/A'}</div>
            <div className="text-slate-400 text-[11px]">{request.project}</div>
          </div>

          <div>
            <div className="text-[10px] text-slate-500 font-bold uppercase">Current Remuneration</div>
            {canViewFinancial ? (
              <>
                <div className="font-mono text-slate-300 mt-0.5">Basic: QAR {request.currentBasicSalary?.toLocaleString()}</div>
                <div className="font-mono font-bold text-slate-200">Gross: QAR {request.currentGrossSalary?.toLocaleString()}</div>
              </>
            ) : (
              <div className="text-slate-400 mt-1 flex items-center space-x-1">
                <Lock className="w-3 h-3 text-amber-400" />
                <span>Confidential (HR / GM)</span>
              </div>
            )}
          </div>

          <div>
            <div className="text-[10px] text-slate-500 font-bold uppercase">Proposed Revision</div>
            {canViewFinancial ? (
              <>
                <div className="font-mono font-bold text-emerald-400 mt-0.5">
                  +{request.proposedSalaryIncrementQAR} QAR Increment
                </div>
                <div className="font-mono text-slate-300 text-[11px]">
                  New Gross: QAR {(request.currentGrossSalary + request.proposedSalaryIncrementQAR).toLocaleString()}
                </div>
              </>
            ) : (
              <div className="text-slate-400 mt-1 flex items-center space-x-1">
                <Lock className="w-3 h-3 text-amber-400" />
                <span>Confidential (HR / GM)</span>
              </div>
            )}
          </div>
        </div>

        {/* 5-Criterion Site Scorecard */}
        <div className="bg-slate-950/60 p-4 rounded-2xl border border-slate-800/80 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="font-bold text-slate-200 uppercase tracking-wider text-[11px] flex items-center space-x-1.5">
              <Award className="w-4 h-4 text-amber-400" />
              <span>Site In-Charge Assessment ({request.siteInchargeStep?.inchargeName})</span>
            </span>
            <span className="font-mono text-amber-400 font-bold">
              Score: {request.siteInchargeStep?.overallSiteScore}% ({request.siteInchargeStep?.overallGrade})
            </span>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-5 gap-2 text-center">
            <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
              <div className="text-[10px] text-slate-400">1. HSE & Safety</div>
              <div className="font-bold text-amber-400 text-sm mt-0.5">{request.siteInchargeStep?.siteSafetyRating} / 5 ★</div>
            </div>
            <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
              <div className="text-[10px] text-slate-400">2. Work Quality</div>
              <div className="font-bold text-amber-400 text-sm mt-0.5">{request.siteInchargeStep?.workQualityRating} / 5 ★</div>
            </div>
            <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
              <div className="text-[10px] text-slate-400">3. Attendance</div>
              <div className="font-bold text-amber-400 text-sm mt-0.5">{request.siteInchargeStep?.punctualityAttendanceRating} / 5 ★</div>
            </div>
            <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
              <div className="text-[10px] text-slate-400">4. Tool/Material Care</div>
              <div className="font-bold text-amber-400 text-sm mt-0.5">{request.siteInchargeStep?.equipmentCareRating} / 5 ★</div>
            </div>
            <div className="bg-slate-900 p-2.5 rounded-xl border border-slate-800">
              <div className="text-[10px] text-slate-400">5. Conduct & Team</div>
              <div className="font-bold text-amber-400 text-sm mt-0.5">{request.siteInchargeStep?.teamworkConductRating} / 5 ★</div>
            </div>
          </div>

          <div className="p-3 bg-slate-900/80 rounded-xl border border-slate-800 text-slate-300 italic">
            "{request.justification}"
          </div>
        </div>

        {/* Existing Stage Approvals Record */}
        <div className="space-y-3">
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Approval & Endorsement Chain</h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {/* Step 2: PM Endorsement */}
            <div className={`p-3.5 rounded-2xl border ${
              request.projectManagerStep 
                ? 'bg-sky-950/30 border-sky-500/40' 
                : 'bg-slate-950/40 border-slate-800 text-slate-500'
            }`}>
              <div className="flex items-center justify-between font-bold">
                <span className="text-slate-200">2. Project Manager</span>
                <span className={`text-[10px] px-2 py-0.5 rounded-full ${
                  request.projectManagerStep ? 'bg-sky-500/20 text-sky-300' : 'bg-slate-800 text-slate-500'
                }`}>
                  {request.projectManagerStep?.status || (isPMStage ? 'Awaiting Action' : 'Pending')}
                </span>
              </div>
              {request.projectManagerStep ? (
                <div className="mt-2 space-y-1 text-slate-300">
                  <div>Endorsed by: <strong>{request.projectManagerStep.pmName}</strong> ({request.projectManagerStep.date})</div>
                  {canViewFinancial && (
                    <div>Recommended Inc: <strong className="text-emerald-400">+{request.projectManagerStep.recommendedIncrementQAR} QAR</strong></div>
                  )}
                  <div className="text-slate-400 italic">"{request.projectManagerStep.comments}"</div>
                </div>
              ) : (
                <div className="text-slate-500 text-[11px] mt-1">Pending field evaluation review.</div>
              )}
            </div>

            {/* Step 3: HR Department */}
            <div className={`p-3.5 rounded-2xl border ${
              request.hrStep 
                ? 'bg-blue-950/30 border-blue-500/40' 
                : 'bg-slate-950/40 border-slate-800 text-slate-500'
            }`}>
              <div className="flex items-center justify-between font-bold">
                <span className="text-slate-200">3. HR Department</span>
                <span className={`text-[10px] px-2 py-0.5 rounded-full ${
                  request.hrStep ? 'bg-blue-500/20 text-blue-300' : 'bg-slate-800 text-slate-500'
                }`}>
                  {request.hrStep?.status || (isHRStage ? 'Awaiting Action' : 'Pending')}
                </span>
              </div>
              {request.hrStep ? (
                <div className="mt-2 space-y-1 text-slate-300">
                  <div>Verified by: <strong>{request.hrStep.hrName}</strong> ({request.hrStep.date})</div>
                  <div className="text-emerald-400 font-mono text-[10px]">✓ Qatar Labour Law No. 14 Compliant • WPS Audit Clear</div>
                  <div className="text-slate-400 italic">"{request.hrStep.comments}"</div>
                </div>
              ) : (
                <div className="text-slate-500 text-[11px] mt-1">Pending statutory WPS and policy check.</div>
              )}
            </div>

            {/* Step 4: Management Approval */}
            <div className={`p-3.5 rounded-2xl border ${
              request.managementStep 
                ? 'bg-purple-950/30 border-purple-500/40' 
                : 'bg-slate-950/40 border-slate-800 text-slate-500'
            }`}>
              <div className="flex items-center justify-between font-bold">
                <span className="text-slate-200">4. Executive Management</span>
                <span className={`text-[10px] px-2 py-0.5 rounded-full ${
                  request.managementStep ? 'bg-purple-500/20 text-purple-300' : 'bg-slate-800 text-slate-500'
                }`}>
                  {request.managementStep?.status || (isManagementStage ? 'Awaiting Action' : 'Pending')}
                </span>
              </div>
              {request.managementStep ? (
                <div className="mt-2 space-y-1 text-slate-300">
                  <div>Approved by: <strong>{request.managementStep.approverName}</strong> ({request.managementStep.date})</div>
                  {canViewFinancial && (
                    <div>Final Approved Inc: <strong className="text-purple-300 font-mono">+{request.managementStep.finalApprovedIncrementQAR} QAR</strong></div>
                  )}
                  <div className="text-slate-400 italic">"{request.managementStep.comments}"</div>
                </div>
              ) : (
                <div className="text-slate-500 text-[11px] mt-1">Pending General Manager executive approval.</div>
              )}
            </div>

            {/* Step 5: Accounts Release */}
            <div className={`p-3.5 rounded-2xl border ${
              request.accountsStep 
                ? 'bg-emerald-950/30 border-emerald-500/40' 
                : 'bg-slate-950/40 border-slate-800 text-slate-500'
            }`}>
              <div className="flex items-center justify-between font-bold">
                <span className="text-slate-200">5. Accounts Department Release</span>
                <span className={`text-[10px] px-2 py-0.5 rounded-full ${
                  request.accountsStep ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-500'
                }`}>
                  {request.accountsStep?.status || (isAccountsStage ? 'Awaiting Action' : 'Pending')}
                </span>
              </div>
              {request.accountsStep ? (
                <div className="mt-2 space-y-1 text-slate-300">
                  <div>Released by: <strong>{request.accountsStep.accountsOfficerName}</strong> ({request.accountsStep.date})</div>
                  <div>Effective Payroll: <strong className="text-emerald-300">{request.accountsStep.effectivePayrollMonth}</strong></div>
                  <div>Voucher Ref: <span className="font-mono text-amber-300">{request.accountsStep.voucherOrReferenceNo}</span></div>
                  <div className="text-emerald-400 text-[10px]">✓ Master Employee Directory Updated</div>
                </div>
              ) : (
                <div className="text-slate-500 text-[11px] mt-1">Pending payroll voucher release and WPS ledger update.</div>
              )}
            </div>
          </div>
        </div>

        {/* ================================================================ */}
        {/* INTERACTIVE ACTION PANEL BASED ON STAGE */}
        {/* ================================================================ */}
        <div className="bg-slate-950 p-5 rounded-2xl border border-amber-500/40 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Workflow Action for Current Stage: {request.currentStage}</span>
            </h3>
            <span className="text-[11px] text-slate-400">
              Active User: <strong className="text-white">{currentUser?.name}</strong> ({currentRole})
            </span>
          </div>

          {!isCompleted && !canActOnCurrentAppraisalStage && (
            <div className="p-4 bg-slate-900 border border-amber-500/30 rounded-xl text-xs text-amber-200 flex items-center space-x-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                <strong>View Only:</strong> Approval controls for stage <strong>{request.currentStage}</strong> are restricted to the designated approver / role assigned in Approval Workflow Settings.
              </span>
            </div>
          )}

          {/* STAGE 2: PROJECT MANAGER REVIEW */}
          {isPMStage && canActOnCurrentAppraisalStage && (
            <div className="space-y-4 text-xs">
              {canViewFinancial ? (
                <>
                  <p className="text-slate-300">
                    As Project Manager, review the site incharge's proposed increment of <strong>{request.proposedSalaryIncrementQAR} QAR</strong> for <strong>{request.employeeName}</strong>. You may endorse, adjust the recommendation, or return for revision.
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-400 mb-1 font-medium">PM Endorsed Increment (QAR)</label>
                      <input
                        type="number"
                        value={adjustedInc}
                        onChange={e => setAdjustedInc(Number(e.target.value))}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1 font-medium">PM Endorsed Bonus (QAR)</label>
                      <input
                        type="number"
                        value={adjustedBonus}
                        onChange={e => setAdjustedBonus(Number(e.target.value))}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <p className="text-slate-300">
                  Endorse site performance &amp; operational assessment for <strong>{request.employeeName}</strong> and forward to HR &amp; Management (remuneration figures remain confidential).
                </p>
              )}

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Project Manager Endorsement Remarks</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Verified site productivity and attendance. Candidate has been instrumental during RLIC turnaround. Endorsed for HR review."
                  value={comments}
                  onChange={e => setComments(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => onProgress('PMReturn', { comments: comments || 'Returned for clarification by PM' })}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-orange-300 border border-orange-500/30 rounded-xl font-semibold transition"
                >
                  Return to Site In-Charge
                </button>
                <button
                  onClick={() => onProgress('PMReject', { comments: comments || 'Rejected by Project Manager' })}
                  className="px-4 py-2 bg-slate-800 hover:bg-rose-950 text-rose-300 border border-rose-500/30 rounded-xl font-semibold transition"
                >
                  Reject Request
                </button>
                <button
                  onClick={() => onProgress('PMEndorse', {
                    comments,
                    pmData: {
                      recommendedIncrementQAR: adjustedInc,
                      recommendedBonusQAR: adjustedBonus
                    }
                  })}
                  className="px-5 py-2 bg-gradient-to-r from-sky-500 to-sky-400 text-slate-950 font-bold rounded-xl transition shadow-lg shadow-sky-500/20 flex items-center space-x-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Endorse & Forward to HR</span>
                </button>
              </div>
            </div>
          )}

          {/* STAGE 3: HR DEPARTMENT REVIEW */}
          {isHRStage && canActOnCurrentAppraisalStage && (
            <div className="space-y-4 text-xs">
              <p className="text-slate-300">
                Verify statutory Qatar Labour Law compliance (Qatar Law No. 17/2020 Minimum Wage, WPS wage brackets, and internal grading structure) before forwarding to Management.
              </p>

              <div className="space-y-2 bg-slate-900/80 p-3 rounded-xl border border-slate-800">
                <label className="flex items-center space-x-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={labourLawCompliant}
                    onChange={e => setLabourLawCompliant(e.target.checked)}
                    className="rounded bg-slate-800 border-slate-700 text-amber-500 focus:ring-0"
                  />
                  <span>1. Qatar Labour Law No. 14 / Law No. 17 Minimum Wage & Food/Housing Allowances Compliant</span>
                </label>
                <label className="flex items-center space-x-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={serviceVerified}
                    onChange={e => setServiceVerified(e.target.checked)}
                    className="rounded bg-slate-800 border-slate-700 text-amber-500 focus:ring-0"
                  />
                  <span>2. Service Record & Disciplinary History Verified (Clean Ministry of Labour Standing)</span>
                </label>
                <label className="flex items-center space-x-2 text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={wpsCompliant}
                    onChange={e => setWpsCompliant(e.target.checked)}
                    className="rounded bg-slate-800 border-slate-700 text-amber-500 focus:ring-0"
                  />
                  <span>3. Qatar Central Bank WPS SIF Electronic Salary File Standard Compatible</span>
                </label>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">HR Comments & Verification Notes</label>
                <textarea
                  rows={2}
                  placeholder="e.g. HR audit complete. All statutory parameters verified. Recommended for Executive Management approval."
                  value={comments}
                  onChange={e => setComments(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => onProgress('HRReturn', { comments: comments || 'Returned by HR' })}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-orange-300 border border-orange-500/30 rounded-xl font-semibold transition"
                >
                  Return to PM
                </button>
                <button
                  onClick={() => onProgress('HRReject', { comments: comments || 'Rejected by HR' })}
                  className="px-4 py-2 bg-slate-800 hover:bg-rose-950 text-rose-300 border border-rose-500/30 rounded-xl font-semibold transition"
                >
                  Reject Request
                </button>
                <button
                  onClick={() => onProgress('HRVerify', {
                    comments,
                    hrData: {
                      labourLawCompliant,
                      serviceRecordVerified: serviceVerified,
                      wpsCompliant
                    }
                  })}
                  className="px-5 py-2 bg-gradient-to-r from-blue-500 to-blue-400 text-slate-950 font-bold rounded-xl transition shadow-lg shadow-blue-500/20 flex items-center space-x-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Verify & Forward to Management</span>
                </button>
              </div>
            </div>
          )}

          {/* STAGE 4: MANAGEMENT EXECUTIVE APPROVAL */}
          {isManagementStage && canActOnCurrentAppraisalStage && (
            <div className="space-y-4 text-xs">
              <p className="text-slate-300">
                General Manager / Super Admin Executive Approval. Review the full endorsement trail and authorize the final increment amount for release by Accounts.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Final Approved Increment (QAR) *</label>
                  <input
                    type="number"
                    value={adjustedInc}
                    onChange={e => setAdjustedInc(Number(e.target.value))}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Approved Bonus (QAR)</label>
                  <input
                    type="number"
                    value={adjustedBonus}
                    onChange={e => setAdjustedBonus(Number(e.target.value))}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Final Approved Title / Designation</label>
                  <input
                    type="text"
                    value={adjustedDesignation}
                    onChange={e => setAdjustedDesignation(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Management Decision Remarks</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Executive approval granted. Effective from next payroll cycle. Authorize Accounts release."
                  value={comments}
                  onChange={e => setComments(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => onProgress('ManagementReject', { comments: comments || 'Rejected by Management' })}
                  className="px-4 py-2 bg-slate-800 hover:bg-rose-950 text-rose-300 border border-rose-500/30 rounded-xl font-semibold transition"
                >
                  Reject Request
                </button>
                <button
                  onClick={() => onProgress('ManagementApprove', {
                    comments,
                    managementData: {
                      finalApprovedIncrementQAR: adjustedInc,
                      finalApprovedBonusQAR: adjustedBonus,
                      finalApprovedSalaryQAR: request.currentGrossSalary + adjustedInc,
                      finalApprovedDesignation: adjustedDesignation
                    }
                  })}
                  className="px-5 py-2 bg-gradient-to-r from-purple-500 to-purple-400 text-white font-bold rounded-xl transition shadow-lg shadow-purple-500/20 flex items-center space-x-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Approve & Send to Accounts for Release</span>
                </button>
              </div>
            </div>
          )}

          {/* STAGE 5: ACCOUNTS DEPARTMENT RELEASE */}
          {isAccountsStage && canActOnCurrentAppraisalStage && (
            <div className="space-y-4 text-xs">
              <p className="text-slate-300">
                Management has granted final approval. Accounts Department will now release the adjustment into the official WPS payroll ledger and update the Master Employee Directory.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Effective Payroll Month *</label>
                  <input
                    type="text"
                    value={payrollMonth}
                    onChange={e => setPayrollMonth(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Voucher / Ref Number *</label>
                  <input
                    type="text"
                    value={voucherNo}
                    onChange={e => setVoucherNo(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono font-bold"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Release Method *</label>
                  <select
                    value={releaseMethod}
                    onChange={e => setReleaseMethod(e.target.value as any)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                  >
                    <option value="WPS Payroll SIF Update">WPS Payroll SIF Update</option>
                    <option value="Finance Voucher">Finance Voucher</option>
                    <option value="Direct Bank Transfer">Direct Bank Transfer</option>
                    <option value="Immediate Settlement">Immediate Settlement</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Accounts Disbursement Notes</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Processed in monthly payroll WPS ledger. Voucher posted."
                  value={comments}
                  onChange={e => setComments(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                />
              </div>

              <div className="p-3 bg-emerald-950/40 border border-emerald-500/30 rounded-xl text-emerald-300 text-[11px] flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>
                  Clicking "Release & Finalize" will immediately update the Employee's salary in the master database and generate a permanent Career History record.
                </span>
              </div>

              <div className="flex items-center justify-end pt-2">
                <button
                  onClick={() => onProgress('AccountsRelease', {
                    comments,
                    accountsData: {
                      effectivePayrollMonth: payrollMonth,
                      voucherOrReferenceNo: voucherNo,
                      releaseMethod
                    }
                  })}
                  className="px-6 py-2.5 bg-gradient-to-r from-emerald-500 to-emerald-400 hover:from-emerald-400 hover:to-emerald-300 text-slate-950 font-bold rounded-xl transition shadow-lg shadow-emerald-500/20 flex items-center space-x-2 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Release & Apply to Payroll & Master Directory</span>
                </button>
              </div>
            </div>
          )}

          {/* COMPLETED STATE */}
          {isCompleted && (
            <div className="p-4 bg-emerald-950/40 border border-emerald-500/40 rounded-xl text-center space-y-1">
              <div className="text-emerald-400 font-bold flex items-center justify-center space-x-1.5">
                <CheckCircle2 className="w-5 h-5" />
                <span>This Performance Appraisal has been Fully Approved & Released into Payroll!</span>
              </div>
              <p className="text-xs text-slate-300">
                Released by Accounts on {request.accountsStep?.date} into {request.accountsStep?.effectivePayrollMonth} payroll • Voucher Ref: {request.accountsStep?.voucherOrReferenceNo}.
              </p>
            </div>
          )}
        </div>

        {/* Audit Trail Timeline */}
        <div className="space-y-3 pt-2">
          <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Detailed Audit History Log</h3>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {(request.history || []).map((h, i) => (
              <div key={h.id || i} className="p-3 bg-slate-950/60 rounded-xl border border-slate-800 text-xs flex items-start justify-between">
                <div className="space-y-0.5">
                  <div className="font-bold text-slate-200">
                    {h.stage}: {h.action} by <span className="text-amber-400">{h.actorName}</span> ({h.actorRole})
                  </div>
                  <div className="text-slate-400 italic">"{h.comments}"</div>
                </div>
                <span className="font-mono text-[10px] text-slate-500 shrink-0">{h.timestamp}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Close Button */}
        <div className="flex justify-end pt-3 border-t border-slate-800">
          <button
            onClick={onClose}
            className="px-5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold rounded-xl transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// COMPONENT 3: PRINTABLE OFFICIAL APPRAISAL FORM (QATAR CORPORATE STANDARD)
// ============================================================================
interface PrintModalProps {
  request: PerformanceAppraisalRequest;
  company: any;
  onClose: () => void;
}

const PrintAppraisalFormModal: React.FC<PrintModalProps> = ({ request, company, onClose }) => {
  const { currentRole, currentUser, canViewSalary } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);
  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-4xl w-full p-6 shadow-2xl space-y-4 my-8 max-h-[95vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800 print:hidden">
          <div className="flex items-center space-x-2">
            <Printer className="w-5 h-5 text-amber-400" />
            <h2 className="text-base font-bold text-white">Official 5-Stage Performance Appraisal Document</h2>
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={handlePrint}
              className="px-4 py-2 bg-gradient-to-r from-amber-500 to-amber-400 text-slate-950 font-bold rounded-xl text-xs transition shadow flex items-center space-x-1.5 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print Document / Save PDF</span>
            </button>
            <button onClick={onClose} className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* The Printable A4 Sheet */}
        <div className="bg-white text-slate-900 p-8 rounded-2xl shadow-xl space-y-6 text-xs font-sans print:shadow-none print:p-0">
          {/* Company Letterhead */}
          <div className="flex items-center justify-between border-b-2 border-slate-900 pb-4">
            <div>
              <h1 className="text-base font-black uppercase tracking-wider text-slate-900">
                {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}
              </h1>
              <div className="text-[11px] font-semibold text-slate-700">
                {company?.nameArabic?.trim() || (company?.name?.trim() ? translateCompanyNameToArabic(company.name.trim()) : DEFAULT_COMPANY_NAME_AR)}
              </div>
              <div className="text-[10px] text-slate-600 font-mono mt-0.5">
                C.R. No: {company?.crNumber || ''} • Doha, State of Qatar • WPS Registered Employer
              </div>
            </div>

            <div className="text-right">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                OFFICIAL PERFORMANCE APPRAISAL FORM
              </div>
              <div className="font-mono font-bold text-slate-900 text-sm">{request.requestNo}</div>
              <div className="text-[10px] text-slate-600 font-mono">Date: {request.createdAt}</div>
            </div>
          </div>

          {/* Employee Particulars Grid */}
          <div className="border border-slate-300 rounded-lg overflow-hidden">
            <div className="bg-slate-100 font-bold px-3 py-1.5 border-b border-slate-300 uppercase tracking-wider text-[10px]">
              Section I: Employee Particulars & Employment Record
            </div>
            <div className="grid grid-cols-4 p-3 gap-2 text-[11px]">
              <div>
                <span className="text-slate-500 block text-[9px] uppercase">Employee Name</span>
                <strong>{request.employeeName}</strong>
              </div>
              <div>
                <span className="text-slate-500 block text-[9px] uppercase">Employee Number</span>
                <span className="font-mono font-bold">{request.empNo}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[9px] uppercase">Qatar QID Number</span>
                <span className="font-mono">{request.qid || 'N/A'}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[9px] uppercase">Date of Joining</span>
                <span className="font-mono">{request.joiningDate}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[9px] uppercase">Designation / Trade</span>
                <strong>{request.designation}</strong>
              </div>
              <div>
                <span className="text-slate-500 block text-[9px] uppercase">Project / Site</span>
                <span>{request.project}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[9px] uppercase">Current Basic Salary</span>
                <span className="font-mono font-bold">
                  {canViewFinancial ? `QAR ${request.currentBasicSalary?.toLocaleString()}` : '•••••• (Confidential)'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block text-[9px] uppercase">Current Gross Salary</span>
                <span className="font-mono font-bold">
                  {canViewFinancial ? `QAR ${request.currentGrossSalary?.toLocaleString()}` : '•••••• (Confidential)'}
                </span>
              </div>
            </div>
          </div>

          {/* Site Incharge Evaluation Scorecard */}
          <div className="border border-slate-300 rounded-lg overflow-hidden">
            <div className="bg-slate-100 font-bold px-3 py-1.5 border-b border-slate-300 uppercase tracking-wider text-[10px] flex justify-between">
              <span>Section II: Site In-Charge Operational Assessment Matrix</span>
              <span className="font-mono">Overall Score: {request.siteInchargeStep?.overallSiteScore}% ({request.siteInchargeStep?.overallGrade})</span>
            </div>
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full min-w-[480px] print:min-w-0 text-left text-[11px] border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-300 text-[10px] text-slate-700">
                    <th className="p-2 border-r border-slate-200">Evaluation Criterion</th>
                    <th className="p-2 border-r border-slate-200 text-center w-24">Rating (1-5)</th>
                    <th className="p-2">Criterion Description & Operational Standard</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="p-2 font-semibold border-r border-slate-200">1. Site Safety & HSE Compliance</td>
                    <td className="p-2 font-bold font-mono text-center border-r border-slate-200">{request.siteInchargeStep?.siteSafetyRating} / 5 ★</td>
                    <td className="p-2 text-slate-600">Zero safety violations, mandatory PPE adherence, toolbox talk participation</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-semibold border-r border-slate-200">2. Workmanship Quality & Output</td>
                    <td className="p-2 font-bold font-mono text-center border-r border-slate-200">{request.siteInchargeStep?.workQualityRating} / 5 ★</td>
                    <td className="p-2 text-slate-600">Technical workmanship, zero rework recorded, high site output velocity</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-semibold border-r border-slate-200">3. Attendance & Shift Punctuality</td>
                    <td className="p-2 font-bold font-mono text-center border-r border-slate-200">{request.siteInchargeStep?.punctualityAttendanceRating} / 5 ★</td>
                    <td className="p-2 text-slate-600">Consistent shift attendance, punctual muster reporting, zero unauthorized absence</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-semibold border-r border-slate-200">4. Equipment & Material Care</td>
                    <td className="p-2 font-bold font-mono text-center border-r border-slate-200">{request.siteInchargeStep?.equipmentCareRating} / 5 ★</td>
                    <td className="p-2 text-slate-600">Material wastage minimization, tool custody stewardship, equipment cleanliness</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-semibold border-r border-slate-200">5. Discipline & Team Conduct</td>
                    <td className="p-2 font-bold font-mono text-center border-r border-slate-200">{request.siteInchargeStep?.teamworkConductRating} / 5 ★</td>
                    <td className="p-2 text-slate-600">Peer cooperation, adherence to supervisory directives, site discipline</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* Recommendation & Financial Impact Summary */}
          <div className="border border-slate-300 rounded-lg p-3 bg-slate-50 space-y-1.5 text-[11px]">
            <div className="font-bold text-slate-900 uppercase text-[10px]">Site In-Charge Justification & Recommendation:</div>
            <div className="italic text-slate-700">"{request.justification}"</div>
            {canViewFinancial ? (
              <div className="pt-2 grid grid-cols-1 sm:grid-cols-3 gap-2 font-mono">
                <div>Proposed Increment: <strong>QAR {request.proposedSalaryIncrementQAR}</strong></div>
                <div>Proposed One-Time Bonus: <strong>QAR {request.proposedBonusQAR}</strong></div>
                <div>Proposed New Gross Salary: <strong>QAR {request.proposedNewGrossSalary}</strong></div>
              </div>
            ) : (
              <div className="pt-2 text-[10px] text-slate-600 font-semibold">
                Remuneration figures confidential — restricted to HR, General Manager, Super Admin &amp; Management.
              </div>
            )}
          </div>

          {/* 5-Stage Formal Corporate Sign-Off Grid */}
          <div className="space-y-2 pt-2">
            <div className="font-bold text-slate-900 uppercase tracking-wider text-[10px]">
              Section III: Complete 5-Stage Approval & Disbursement Endorsements
            </div>

            <div className="grid grid-cols-5 gap-2 border border-slate-300 rounded-lg p-3 text-[10px]">
              {/* Box 1: Site Incharge */}
              <div className="border-r border-slate-200 pr-2 space-y-1">
                <div className="font-bold text-slate-900 uppercase">1. Site In-Charge</div>
                <div className="text-slate-600">Name: {request.siteInchargeStep?.inchargeName}</div>
                <div className="text-slate-600">Date: {request.siteInchargeStep?.date}</div>
                <div className="pt-6 border-b border-slate-400 font-mono font-bold text-[9px] text-slate-800">
                  {request.siteInchargeStep?.signature || 'Digitally Signed'}
                </div>
                <div className="text-[8px] text-slate-500 uppercase">Initiated & Rated</div>
              </div>

              {/* Box 2: Project Manager */}
              <div className="border-r border-slate-200 px-2 space-y-1">
                <div className="font-bold text-slate-900 uppercase">2. Project Manager</div>
                <div className="text-slate-600">Name: {request.projectManagerStep?.pmName || 'Pending'}</div>
                <div className="text-slate-600">Date: {request.projectManagerStep?.date || '--'}</div>
                <div className="pt-6 border-b border-slate-400 font-mono font-bold text-[9px] text-slate-800">
                  {request.projectManagerStep?.signature || (request.projectManagerStep ? 'Endorsed' : 'Pending')}
                </div>
                <div className="text-[8px] text-slate-500 uppercase">Field Endorsement</div>
              </div>

              {/* Box 3: HR Department */}
              <div className="border-r border-slate-200 px-2 space-y-1">
                <div className="font-bold text-slate-900 uppercase">3. HR Department</div>
                <div className="text-slate-600">Name: {request.hrStep?.hrName || 'Pending'}</div>
                <div className="text-slate-600">Date: {request.hrStep?.date || '--'}</div>
                <div className="pt-6 border-b border-slate-400 font-mono font-bold text-[9px] text-slate-800">
                  {request.hrStep?.signature || (request.hrStep ? 'Verified' : 'Pending')}
                </div>
                <div className="text-[8px] text-slate-500 uppercase">Labour Law / WPS Audit</div>
              </div>

              {/* Box 4: Executive Management */}
              <div className="border-r border-slate-200 px-2 space-y-1">
                <div className="font-bold text-slate-900 uppercase">4. Management Approval</div>
                <div className="text-slate-600">Name: {request.managementStep?.approverName || 'Pending'}</div>
                <div className="text-slate-600">Date: {request.managementStep?.date || '--'}</div>
                <div className="pt-6 border-b border-slate-400 font-mono font-bold text-[9px] text-slate-800">
                  {request.managementStep?.signature || (request.managementStep ? 'Approved' : 'Pending')}
                </div>
                <div className="text-[8px] text-slate-500 uppercase">General Manager Approval</div>
              </div>

              {/* Box 5: Accounts Release */}
              <div className="pl-2 space-y-1">
                <div className="font-bold text-slate-900 uppercase">5. Accounts Release</div>
                <div className="text-slate-600">Name: {request.accountsStep?.accountsOfficerName || 'Pending'}</div>
                <div className="text-slate-600">Date: {request.accountsStep?.date || '--'}</div>
                <div className="pt-6 border-b border-slate-400 font-mono font-bold text-[9px] text-slate-800">
                  {request.accountsStep?.signature || (request.accountsStep ? 'Released' : 'Pending')}
                </div>
                <div className="text-[8px] text-slate-500 uppercase">WPS Payroll Executed</div>
              </div>
            </div>
          </div>

          {/* Footer Note */}
          <div className="text-[9px] text-slate-500 border-t border-slate-300 pt-3 flex justify-between font-mono">
            <span>Official Corporate Record • {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} HRMIS</span>
            <span>Document ID: {request.id} • Qatar Labour Law Compliance</span>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// COMPONENT 4: IN-APP DELETE CONFIRMATION MODAL
// ============================================================================
interface DeleteModalProps {
  request: PerformanceAppraisalRequest;
  onClose: () => void;
  onConfirm: () => void;
}

const DeleteAppraisalRequestModal: React.FC<DeleteModalProps> = ({ request, onClose, onConfirm }) => {
  const { currentRole, currentUser, canViewSalary } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-rose-500/30 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-start space-x-4">
          <div className="p-3 bg-rose-500/10 text-rose-400 rounded-2xl border border-rose-500/20 shrink-0">
            <Trash2 className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-slate-100">Delete Appraisal Request</h3>
            <p className="text-xs text-slate-400">
              Are you sure you want to permanently delete this appraisal request record from both local cache and the database?
            </p>
          </div>
        </div>

        {/* Request details summary card */}
        <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-2.5 text-xs">
          <div className="flex justify-between items-center pb-2 border-b border-slate-800/80">
            <span className="text-slate-400">Request Number</span>
            <span className="font-mono font-bold text-amber-400">{request.requestNo}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-slate-400">Employee</span>
            <span className="font-semibold text-slate-200">{request.employeeName} ({request.designation})</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-slate-400">Project / Site</span>
            <span className="text-slate-300">{request.project}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-slate-400">Current Stage & Status</span>
            <span className="text-slate-300">{request.currentStage} • <strong className="text-amber-400">{request.status}</strong></span>
          </div>
          {canViewFinancial && (
            <div className="flex justify-between items-center pt-2 border-t border-slate-800/80">
              <span className="text-slate-400">Proposed Increment</span>
              <span className="font-mono font-bold text-emerald-400">+{request.proposedSalaryIncrementQAR.toLocaleString()} QAR</span>
            </div>
          )}
        </div>

        <div className="bg-rose-950/30 border border-rose-500/20 rounded-xl p-3 text-[11px] text-rose-300 flex items-start space-x-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          <span>
            <strong>Warning:</strong> This deletion will also remove the record from Cloud Firestore (<code className="font-mono">appraisal_requests</code>) and cannot be undone.
          </span>
        </div>

        <div className="flex justify-end space-x-3 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold rounded-xl transition shadow-lg shadow-rose-600/30 flex items-center space-x-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Yes, Delete Request</span>
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// COMPONENT 5: EDIT APPRAISAL REQUEST MODAL
// ============================================================================
interface EditModalProps {
  request: PerformanceAppraisalRequest;
  onClose: () => void;
  onSave: (updatedReq: PerformanceAppraisalRequest) => void;
}

const EditAppraisalRequestModal: React.FC<EditModalProps> = ({ request, onClose, onSave }) => {
  const { currentRole, currentUser, canViewSalary } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);
  const [appraisalType, setAppraisalType] = useState<AppraisalRequestType>(request.appraisalType);
  const [cycle, setCycle] = useState(request.cycle || 'Annual 2026');
  const [effectiveDate, setEffectiveDate] = useState(request.effectiveDate || new Date().toISOString().split('T')[0]);
  const [incrementAmount, setIncrementAmount] = useState<number>(request.proposedSalaryIncrementQAR);
  const [bonusAmount, setBonusAmount] = useState<number>(request.proposedBonusQAR || 0);
  const [proposedDesignation, setProposedDesignation] = useState(request.proposedNewDesignation || '');
  const [justification, setJustification] = useState(request.justification || '');

  // 5 Site assessment criteria
  const [safetyRating, setSafetyRating] = useState<number>(request.siteInchargeStep?.siteSafetyRating ?? 5);
  const [qualityRating, setQualityRating] = useState<number>(request.siteInchargeStep?.workQualityRating ?? 5);
  const [attendanceRating, setAttendanceRating] = useState<number>(request.siteInchargeStep?.punctualityAttendanceRating ?? 5);
  const [equipmentRating, setEquipmentRating] = useState<number>(request.siteInchargeStep?.equipmentCareRating ?? 4.5);
  const [conductRating, setConductRating] = useState<number>(request.siteInchargeStep?.teamworkConductRating ?? 5);
  const [siteComments, setSiteComments] = useState<string>(request.siteInchargeStep?.comments || '');

  // Overall Site Score calculation
  const overallSiteScore = useMemo(() => {
    const rawTotal = safetyRating + qualityRating + attendanceRating + equipmentRating + conductRating;
    return Math.round((rawTotal / 25) * 100);
  }, [safetyRating, qualityRating, attendanceRating, equipmentRating, conductRating]);

  const overallGrade: PerformanceGrade = useMemo(() => {
    return calculateGrade(overallSiteScore);
  }, [overallSiteScore]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    const updatedRequest: PerformanceAppraisalRequest = {
      ...request,
      appraisalType,
      cycle,
      effectiveDate,
      proposedSalaryIncrementQAR: Number(incrementAmount) || 0,
      proposedBonusQAR: Number(bonusAmount) || 0,
      proposedNewDesignation: proposedDesignation.trim() || undefined,
      justification,
      siteInchargeStep: {
        ...request.siteInchargeStep,
        siteSafetyRating: safetyRating,
        workQualityRating: qualityRating,
        punctualityAttendanceRating: attendanceRating,
        equipmentCareRating: equipmentRating,
        teamworkConductRating: conductRating,
        overallSiteScore,
        overallGrade,
        comments: siteComments,
      },
      updatedAt: new Date().toISOString().split('T')[0],
    };

    onSave(updatedRequest);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-3xl w-full p-6 shadow-2xl space-y-6 my-8 max-h-[92vh] overflow-y-auto animate-in fade-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-amber-500/10 text-amber-400 rounded-xl border border-amber-500/20">
              <Edit3 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-100">Edit Performance Appraisal Request</h2>
              <p className="text-xs text-slate-400 font-mono">
                {request.requestNo} • {request.employeeName} ({request.designation})
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-200 hover:bg-slate-800 rounded-xl transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Employee summary card */}
          <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-slate-500 block text-[10px] uppercase font-bold">Employee</span>
              <span className="text-slate-200 font-semibold">{request.employeeName}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-[10px] uppercase font-bold">Project / Site</span>
              <span className="text-slate-200">{request.project}</span>
            </div>
            <div>
              <span className="text-slate-500 block text-[10px] uppercase font-bold">Current Gross</span>
              <span className="text-slate-200 font-mono font-bold">
                {canViewFinancial ? `QAR ${request.currentGrossSalary.toLocaleString()}` : '•••••• (Confidential)'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block text-[10px] uppercase font-bold">Current Stage</span>
              <span className="text-amber-400 font-semibold">{request.currentStage}</span>
            </div>
          </div>

          {/* Appraisal Parameters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">Appraisal Type</label>
              <select
                value={appraisalType}
                onChange={(e) => setAppraisalType(e.target.value as AppraisalRequestType)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
              >
                <option value="Merit & Salary Increment">Merit & Salary Increment</option>
                <option value="Annual Performance Review">Annual Performance Review</option>
                <option value="Promotion & Title Upgrade">Promotion & Title Upgrade</option>
                <option value="Probation Assessment">Probation Assessment</option>
                <option value="Special Project Bonus / Incentive">Special Project Bonus / Incentive</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">Review Cycle</label>
              <input
                type="text"
                value={cycle}
                onChange={(e) => setCycle(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                placeholder="e.g. Annual 2026"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">Effective Date</label>
              <input
                type="date"
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Proposed Financial Adjustments */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 bg-slate-950/40 p-4 rounded-2xl border border-slate-800/80">
            {canViewFinancial ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-emerald-400 mb-1.5">
                    Proposed Salary Increment (+QAR / mo)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={incrementAmount}
                    onChange={(e) => setIncrementAmount(Number(e.target.value))}
                    className="w-full bg-slate-900 border border-emerald-500/30 rounded-xl px-3 py-2 text-sm font-bold text-emerald-300 font-mono focus:outline-none focus:border-emerald-400"
                  />
                  <span className="text-[10px] text-slate-500 mt-1 block">
                    New Gross: QAR {(request.currentGrossSalary + (Number(incrementAmount) || 0)).toLocaleString()}
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-amber-400 mb-1.5">
                    One-time Bonus (QAR, if any)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={bonusAmount}
                    onChange={(e) => setBonusAmount(Number(e.target.value))}
                    className="w-full bg-slate-900 border border-amber-500/30 rounded-xl px-3 py-2 text-sm font-bold text-amber-300 font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>
              </>
            ) : (
              <div className="sm:col-span-2 flex items-center space-x-2 text-xs text-slate-400 p-2 bg-slate-900/60 rounded-xl border border-amber-500/20">
                <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Increment and bonus adjustments are restricted to HR, General Manager, Super Admin &amp; Management.</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Proposed New Designation (Optional)
              </label>
              <input
                type="text"
                value={proposedDesignation}
                onChange={(e) => setProposedDesignation(e.target.value)}
                placeholder="e.g. Senior Chargehand"
                className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {/* Site Evaluation Criteria (Ratings) */}
          <div className="space-y-3 bg-slate-950/60 p-4 rounded-2xl border border-slate-800">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Site Assessment Scores (1.0 - 5.0)
              </h4>
              <div className="flex items-center space-x-2">
                <span className="text-xs text-slate-400">Score:</span>
                <span className="font-mono font-bold text-amber-400">{overallSiteScore}%</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                  {overallGrade}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 pt-2">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Safety & Compliance</label>
                <input
                  type="number"
                  min="1"
                  max="5"
                  step="0.5"
                  value={safetyRating}
                  onChange={(e) => setSafetyRating(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-center font-bold text-slate-200"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Quality of Work</label>
                <input
                  type="number"
                  min="1"
                  max="5"
                  step="0.5"
                  value={qualityRating}
                  onChange={(e) => setQualityRating(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-center font-bold text-slate-200"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Attendance & Punctuality</label>
                <input
                  type="number"
                  min="1"
                  max="5"
                  step="0.5"
                  value={attendanceRating}
                  onChange={(e) => setAttendanceRating(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-center font-bold text-slate-200"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Equipment Handling</label>
                <input
                  type="number"
                  min="1"
                  max="5"
                  step="0.5"
                  value={equipmentRating}
                  onChange={(e) => setEquipmentRating(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-center font-bold text-slate-200"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Conduct & Teamwork</label>
                <input
                  type="number"
                  min="1"
                  max="5"
                  step="0.5"
                  value={conductRating}
                  onChange={(e) => setConductRating(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-center font-bold text-slate-200"
                />
              </div>
            </div>
          </div>

          {/* Justification & Comments */}
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Recommendation Justification
              </label>
              <textarea
                rows={2}
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                placeholder="Details of performance, project impact, or achievement..."
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Site Incharge Comments
              </label>
              <input
                type="text"
                value={siteComments}
                onChange={(e) => setSiteComments(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                placeholder="Optional site notes..."
              />
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex justify-end space-x-3 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold rounded-xl transition shadow-lg shadow-amber-500/20 flex items-center space-x-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>Save Changes</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
