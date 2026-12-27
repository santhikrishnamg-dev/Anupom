import React, { useState, useEffect, useTransition, Suspense } from 'react';
import { 
  Briefcase, 
  CheckCircle2, 
  Clock, 
  Search, 
  Filter, 
  Users, 
  Eye, 
  FileText, 
  Send, 
  Trash2, 
  ChevronRight, 
  Building2, 
  MapPin, 
  DollarSign, 
  UserCheck, 
  AlertCircle, 
  Phone, 
  Mail, 
  Award, 
  ShieldCheck,
  Layers,
  Sparkles,
  Info,
  Calendar,
  X,
  Lock,
  LayoutDashboard,
  ClipboardList
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { JobApplicant, ApplicantStage, Employee, RecruitmentPipelineStage } from '../types';
import { RecruitmentDashboardView, RecruitmentModuleTab } from './recruitment/RecruitmentDashboardView';
import { lazyWithRetry } from '../utils/moduleLoaders';
import { getQatarTodayISO, addDaysISO, isValidQatarQID } from '../utils/qatarDateMoney';
import { getCompanyShortName } from '../utils/companyBrandSync';

const loadOnboardingFlow = () => import('./EmployeeOnboardingFlowView').then(m => ({ default: m.EmployeeOnboardingFlowView }));
const loadPipelineView = () => import('./recruitment/RecruitmentPipelineView').then(m => ({ default: m.RecruitmentPipelineView }));
const loadMrfHub = () => import('./recruitment/mrf/ManpowerRequisitionHub').then(m => ({ default: m.ManpowerRequisitionHub }));
const loadOfferWorkbench = () => import('./recruitment/OfferLetterIssuanceWorkbench').then(m => ({ default: m.OfferLetterIssuanceWorkbench }));

const EmployeeOnboardingFlowView = lazyWithRetry('recruitment-onboarding', loadOnboardingFlow);
const RecruitmentPipelineView = lazyWithRetry('recruitment-pipeline', loadPipelineView);
const ManpowerRequisitionHub = lazyWithRetry('recruitment-mrf', loadMrfHub);
const OfferLetterIssuanceWorkbench = lazyWithRetry('recruitment-offer-workbench', loadOfferWorkbench);

interface RecruitmentIndeedViewProps {
  onNavigateToEmployee?: (empId: string) => void;
}

export const RecruitmentJoiningView: React.FC<RecruitmentIndeedViewProps> = ({
  onNavigateToEmployee
}) => {
  const { 
    jobPostings, 
    jobApplicants, 
    updateApplicantStage, 
    hireApplicantAsEmployee,
    onboardingCandidates,
    addOnboardingCandidate,
    recruitmentCandidates,
    departments,
    projects,
    manpowerRequisitions = [],
    currentRole,
    currentUser,
    canViewSalary,
    company
  } = useHR();

  const canViewFinancial = canViewSalary(currentRole, currentUser);

  // Active view sub-tab: Dedicated Dashboard (default), 8-Stage Pipeline, ATS Pipeline, or Onboarding Flow
  const [activeTab, setActiveTab] = useState<RecruitmentModuleTab>('dashboard');
  const [, startSubTabTransition] = useTransition();
  const [pipelineStageFilter, setPipelineStageFilter] = useState<RecruitmentPipelineStage | 'All' | null>(null);
  const [pipelineCandidateId, setPipelineCandidateId] = useState<string | null>(null);
  const [offerWorkbenchCandidateId, setOfferWorkbenchCandidateId] = useState<string | null>(null);

  const switchSubTab = (tab: RecruitmentModuleTab) => {
    if (tab === 'manpower-requisition') loadMrfHub().catch(() => {});
    else if (tab === 'pipeline-8stage') loadPipelineView().catch(() => {});
    else if (tab === 'onboarding') loadOnboardingFlow().catch(() => {});
    else if (tab === 'offer-letters') loadOfferWorkbench().catch(() => {});
    startSubTabTransition(() => setActiveTab(tab));
  };

  useEffect(() => {
    const t = setTimeout(() => {
      loadMrfHub().catch(() => {});
      loadPipelineView().catch(() => {});
      loadOnboardingFlow().catch(() => {});
      loadOfferWorkbench().catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, []);

  // Applicant filters for ATS Pipeline tab
  const [searchApplicant, setSearchApplicant] = useState('');
  const [filterJobId, setFilterJobId] = useState('All');
  const [filterStage, setFilterStage] = useState('All');
  const [filterSource, setFilterSource] = useState('All');
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');

  // Modals
  const [selectedApplicant, setSelectedApplicant] = useState<JobApplicant | null>(null);
  const [showHireModal, setShowHireModal] = useState(false);
  const [applicantToHire, setApplicantToHire] = useState<JobApplicant | null>(null);
  const [hireFormData, setHireFormData] = useState<Partial<Employee>>({});
  const [hireError, setHireError] = useState<string | null>(null);

  // Action Notice Toast
  const [actionNotice, setActionNotice] = useState<{ message: string; isError?: boolean } | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showHireModal) { setShowHireModal(false); setHireError(null); return; }
      if (selectedApplicant) { setSelectedApplicant(null); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showHireModal, selectedApplicant]);

  // Open Hire Modal
  const handleOpenHireModal = (applicant: JobApplicant) => {
    setApplicantToHire(applicant);
    const matchedJob = jobPostings.find(j => j.id === applicant.jobPostingId);
    const offerSal = applicant.offerSalaryQAR || applicant.expectedSalaryQAR || 5000;
    
    setHireFormData({
      name: applicant.candidateName,
      email: applicant.email,
      phone: applicant.phone,
      qid: applicant.qidNumber || `2${Math.floor(1000000000 + Math.random() * 9000000000)}`,
      designation: applicant.currentDesignation || matchedJob?.title || 'Specialist',
      department: matchedJob?.department || departments[0]?.name || 'Operations Division',
      project: matchedJob?.project || projects[0]?.name || 'General Operations',
      category: matchedJob?.category || 'Staff',
      grossSalary: offerSal,
      basicSalary: Math.round(offerSal * 0.6),
      housingAllowance: Math.round(offerSal * 0.25),
      transportAllowance: Math.round(offerSal * 0.15),
      workLocation: matchedJob?.location || 'Doha, Qatar',
      nationality: applicant.nationality || 'Qatar Resident',
      visaType: applicant.hasNOC ? 'Work Visa (Local Transfer)' : 'Employment Visa (Direct Entry)'
    });
    setHireError(null);
    setShowHireModal(true);
  };

  const handleConfirmHire = () => {
    if (!applicantToHire) return;
    if (!(hireFormData.name || '').trim()) {
      setHireError('Employee Name is required.');
      return;
    }
    const gross = Number(hireFormData.grossSalary ?? 0);
    if (!Number.isFinite(gross) || gross < 0) {
      setHireError('Gross Salary cannot be negative.');
      return;
    }
    const qidClean = (hireFormData.qid || '').trim();
    if (qidClean && !isValidQatarQID(qidClean)) {
      setHireError('Qatar ID (QID) must be exactly 11 digits starting with 2 or 3.');
      return;
    }
    const emailClean = (hireFormData.email || '').trim();
    if (emailClean && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
      setHireError('Please enter a valid email address.');
      return;
    }
    setHireError(null);
    const result = hireApplicantAsEmployee(applicantToHire.id, hireFormData);
    if (result.success) {
      setActionNotice({ message: result.message, isError: false });
      setShowHireModal(false);
      setSelectedApplicant(null);
      setTimeout(() => setActionNotice(null), 5000);
    } else {
      setHireError(result.message || 'Unable to hire candidate.');
      setActionNotice({ message: result.message || 'Unable to hire candidate.', isError: true });
      setTimeout(() => setActionNotice(null), 6500);
    }
  };

  // Filtered Applicant list
  const filteredApplicants = jobApplicants.filter(app => {
    const matchesSearch = app.candidateName.toLowerCase().includes(searchApplicant.toLowerCase()) || 
                          app.email.toLowerCase().includes(searchApplicant.toLowerCase()) ||
                          app.jobTitle.toLowerCase().includes(searchApplicant.toLowerCase());
    const matchesJob = filterJobId === 'All' || app.jobPostingId === filterJobId;
    const matchesStage = filterStage === 'All' || app.stage === filterStage;
    const matchesSource = filterSource === 'All' || app.source === filterSource;
    return matchesSearch && matchesJob && matchesStage && matchesSource;
  });

  // Pipeline Stages definition for ATS tab
  const STAGES: { stage: ApplicantStage; label: string; color: string; desc: string }[] = [
    { stage: 'New Applied', label: 'New Applied', color: 'border-blue-500/40 text-blue-400 bg-blue-500/10', desc: 'Direct / Portal Applications' },
    { stage: 'Screening / Review', label: 'Screening', color: 'border-sky-500/40 text-sky-400 bg-sky-500/10', desc: 'CV & NOC Verification' },
    { stage: 'Technical Interview', label: 'Interview', color: 'border-amber-500/40 text-amber-400 bg-amber-500/10', desc: 'Engineering & Dept Head' },
    { stage: 'Trade Test', label: 'Trade Test', color: 'border-purple-500/40 text-purple-400 bg-purple-500/10', desc: 'Welding / Practical Skills' },
    { stage: 'Medical Commission', label: 'Medical / GAMCA', color: 'border-indigo-500/40 text-indigo-400 bg-indigo-500/10', desc: 'Qatar Health Clearance' },
    { stage: 'Offer Letter Issued', label: 'Offer Issued', color: 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10', desc: 'Signed Contract Pending' },
    { stage: 'MOI Visa / QID Transfer', label: 'MOI / QID Transfer', color: 'border-teal-500/40 text-teal-400 bg-teal-500/10', desc: 'Metrash2 & MOL Approval' },
    { stage: 'Hired', label: 'Hired & Onboarded', color: 'border-green-500/60 text-green-300 bg-green-500/20', desc: 'Added to Master HRMIS' }
  ];

  // Aggregated quick counts for tab labels
  const active8StageCandidatesCount = recruitmentCandidates.filter(c => c.exitStatus === 'Active').length;
  const offerReadyCount = recruitmentCandidates.filter(
    c => c.exitStatus === 'Active' && (c.currentStage === 'Selected' || c.currentStage === 'Offer Letter')
  ).length;
  const onboardingInFlowCount = onboardingCandidates.filter(c => c.stage !== 'Joined').length;
  const totalJoinedCount =
    recruitmentCandidates.filter(c => c.exitStatus === 'Converted to Employee').length +
    onboardingCandidates.filter(c => c.stage === 'Joined').length +
    jobApplicants.filter(a => a.stage === 'Hired').length;

  const handleOpenPipelineStage = (stage: RecruitmentPipelineStage) => {
    setPipelineStageFilter(stage);
    setPipelineCandidateId(null);
    switchSubTab('pipeline-8stage');
  };

  const handleOpenCandidateFromDashboard = (candidateId: string) => {
    setPipelineCandidateId(candidateId);
    setPipelineStageFilter(null);
    switchSubTab('pipeline-8stage');
  };

  return (
    <div className="space-y-6">
      {/* Toast Notice Banner */}
      {actionNotice && (
        <div className={`p-4 rounded-xl flex items-center justify-between shadow-lg border ${
          actionNotice.isError
            ? 'bg-rose-950/90 border-rose-500/60 text-rose-200'
            : 'bg-emerald-950/80 border-emerald-500/50 text-emerald-200'
        }`}>
          <div className="flex items-center space-x-3">
            {actionNotice.isError ? (
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            )}
            <p className="text-sm font-medium">{actionNotice.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setActionNotice(null)}
            className={`${actionNotice.isError ? 'text-rose-300 hover:text-rose-100' : 'text-emerald-400 hover:text-emerald-200'} text-xs px-2 py-1`}
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Unified Module Header & Navigation Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Recruitment &amp; Joining
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5 max-w-3xl">
              Talent acquisition, Qatar Labour Law offer management, visa &amp; QVC mobilization, and employee onboarding lifecycle.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 tabular-nums shrink-0">
            <div>
              <span className="text-slate-500">8-Stage Active: </span>
              <strong className="font-mono text-amber-300">{active8StageCandidatesCount}</strong>
            </div>
            <span className="text-slate-700">&middot;</span>
            <div>
              <span className="text-slate-500">Onboarding: </span>
              <strong className="font-mono text-cyan-300">{onboardingInFlowCount}</strong>
            </div>
            <span className="text-slate-700">&middot;</span>
            <div>
              <span className="text-slate-500">Joined Total: </span>
              <strong className="font-mono text-emerald-400">{totalJoinedCount}</strong>
            </div>
          </div>
        </div>

        {/* Main Sub-Navigation Tabs */}
        <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => switchSubTab('dashboard')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'dashboard'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Dashboard</span>
            </button>

            <button
              type="button"
              onMouseEnter={() => { loadMrfHub().catch(() => {}); }}
              onFocus={() => { loadMrfHub().catch(() => {}); }}
              onClick={() => switchSubTab('manpower-requisition')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'manpower-requisition'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <ClipboardList className="w-3.5 h-3.5" />
              <span>Manpower Requisitions</span>
              <span className={`font-mono text-[11px] tabular-nums ${activeTab === 'manpower-requisition' ? 'text-slate-900 font-bold' : 'text-amber-300'}`}>
                ({manpowerRequisitions.filter(r => ['Submitted', 'HOD Approval', 'HR Review', 'Finance/Budget Approval', 'Management/GM Approval', 'Approved', 'Open for Recruitment'].includes(r.status)).length})
              </span>
            </button>

            <button
              type="button"
              onMouseEnter={() => { loadPipelineView().catch(() => {}); }}
              onFocus={() => { loadPipelineView().catch(() => {}); }}
              onClick={() => switchSubTab('pipeline-8stage')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'pipeline-8stage'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>8-Stage Pipeline</span>
              <span className={`font-mono text-[11px] tabular-nums ${activeTab === 'pipeline-8stage' ? 'text-slate-900 font-bold' : 'text-amber-300'}`}>
                ({active8StageCandidatesCount})
              </span>
            </button>

            <button
              type="button"
              onClick={() => switchSubTab('pipeline')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'pipeline'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Applicant Pipeline &amp; ATS</span>
              <span className={`font-mono text-[11px] tabular-nums ${activeTab === 'pipeline' ? 'text-slate-900 font-bold' : 'text-cyan-300'}`}>
                ({jobApplicants.length})
              </span>
            </button>

            <button
              type="button"
              onMouseEnter={() => { loadOnboardingFlow().catch(() => {}); }}
              onFocus={() => { loadOnboardingFlow().catch(() => {}); }}
              onClick={() => switchSubTab('onboarding')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'onboarding'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Onboarding &amp; Joining Flow</span>
              <span className={`font-mono text-[11px] tabular-nums ${activeTab === 'onboarding' ? 'text-slate-900 font-bold' : 'text-emerald-300'}`}>
                ({onboardingInFlowCount})
              </span>
            </button>

            <button
              type="button"
              onMouseEnter={() => { loadOfferWorkbench().catch(() => {}); }}
              onFocus={() => { loadOfferWorkbench().catch(() => {}); }}
              onClick={() => switchSubTab('offer-letters')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'offer-letters'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Offer Letters &amp; Bulk</span>
              <span className={`font-mono text-[11px] tabular-nums ${activeTab === 'offer-letters' ? 'text-slate-900 font-bold' : 'text-amber-300'}`}>
                ({offerReadyCount})
              </span>
            </button>
          </div>

          {activeTab === 'pipeline' && (
            <div className="flex items-center space-x-1 bg-slate-950 border border-slate-800 p-1 rounded-lg">
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`px-3 py-1 rounded text-xs whitespace-nowrap ${viewMode === 'kanban' ? 'bg-slate-800 text-amber-400 font-semibold' : 'text-slate-400'}`}
              >
                Kanban
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`px-3 py-1 rounded text-xs whitespace-nowrap ${viewMode === 'table' ? 'bg-slate-800 text-amber-400 font-semibold' : 'text-slate-400'}`}
              >
                Table View
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* SUB-MODULE 0: DEDICATED RECRUITMENT & JOINING DASHBOARD */}
      {/* ========================================================================= */}
      {activeTab === 'dashboard' && (
        <RecruitmentDashboardView
          onNavigateTab={switchSubTab}
          onOpenPipelineStage={handleOpenPipelineStage}
          onOpenCandidate={handleOpenCandidateFromDashboard}
        />
      )}

      {/* ========================================================================= */}
      {/* SUB-MODULE 0B: MANPOWER REQUISITION (MRF) & JD GOVERNANCE */}
      {/* ========================================================================= */}
      {activeTab === 'manpower-requisition' && (
        <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading Manpower Requisitions...</div>}>
          <ManpowerRequisitionHub />
        </Suspense>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODULE 1: STRICT 8-STAGE RECRUITMENT PIPELINE */}
      {/* 1. Selected → 2. Offer Letter → 3. Offer Signed → 4. Visa → 5. QVC → 6. Air Ticket → 7. Joining → 8. Completed */}
      {/* ========================================================================= */}
      {activeTab === 'pipeline-8stage' && (
        <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading 8-Stage Pipeline...</div>}>
          <RecruitmentPipelineView
            onNavigateToEmployee={onNavigateToEmployee}
            initialStageFilter={pipelineStageFilter}
            initialCandidateId={pipelineCandidateId}
            onConsumeNavigationFilters={() => {
              setPipelineStageFilter(null);
              setPipelineCandidateId(null);
            }}
            onOpenOfferWorkbench={(candId) => {
              setOfferWorkbenchCandidateId(candId || null);
              switchSubTab('offer-letters');
            }}
          />
        </Suspense>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODULE 2: APPLICANT PIPELINE & ATS */}
      {/* ========================================================================= */}
      {activeTab === 'pipeline' && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="p-4 bg-slate-900/90 border border-slate-800 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative lg:col-span-2">
              <Search className="w-4 h-4 absolute left-3 top-3 text-slate-500" />
              <input
                type="text"
                placeholder="Search candidates by name, email, role..."
                value={searchApplicant}
                onChange={e => setSearchApplicant(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div>
              <select
                value={filterJobId}
                onChange={e => setFilterJobId(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
              >
                <option value="All">All Applied Positions</option>
                {jobPostings.map(j => (
                  <option key={j.id} value={j.id}>{j.title}</option>
                ))}
              </select>
            </div>

            <div>
              <select
                value={filterStage}
                onChange={e => setFilterStage(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
              >
                <option value="All">All Stages</option>
                {STAGES.map(s => (
                  <option key={s.stage} value={s.stage}>{s.label}</option>
                ))}
              </select>
            </div>

            <div>
              <select
                value={filterSource}
                onChange={e => setFilterSource(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
              >
                <option value="All">All Sources</option>
                <option value="Direct Referral">Direct Referral</option>
                <option value="Company Website">Company Website</option>
                <option value="LinkedIn">LinkedIn</option>
                <option value="Internal Transfer">Internal Transfer</option>
                <option value="Indeed Qatar">Indeed Qatar</option>
              </select>
            </div>
          </div>

          {/* Kanban Board View */}
          {viewMode === 'kanban' && (
            <div className="flex gap-4 overflow-x-auto pb-4 pt-1">
              {STAGES.map(stageObj => {
                const stageCandidates = filteredApplicants.filter(a => a.stage === stageObj.stage);

                return (
                  <div 
                    key={stageObj.stage} 
                    className="w-80 shrink-0 bg-slate-900/80 border border-slate-800/90 rounded-xl flex flex-col max-h-[750px]"
                  >
                    {/* Stage Header */}
                    <div className="p-3 border-b border-slate-800 flex items-center justify-between rounded-t-xl bg-slate-950/40">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className={`w-2 h-2 rounded-full ${stageObj.stage === 'Hired' ? 'bg-green-400' : 'bg-amber-400'}`} />
                          <h4 className="text-xs font-bold text-white uppercase tracking-wider">{stageObj.label}</h4>
                        </div>
                        <p className="text-[10px] text-slate-500 mt-0.5">{stageObj.desc}</p>
                      </div>
                      <span className="px-2 py-0.5 text-xs font-mono font-bold bg-slate-800 text-slate-300 rounded-full border border-slate-700">
                        {stageCandidates.length}
                      </span>
                    </div>

                    {/* Candidate Cards Column */}
                    <div className="p-3 space-y-3 overflow-y-auto flex-1">
                      {stageCandidates.map(candidate => {
                        const isHired = candidate.stage === 'Hired';

                        return (
                          <div 
                            key={candidate.id} 
                            className={`p-3.5 bg-slate-950 border rounded-xl space-y-2.5 transition shadow-sm hover:border-slate-700 ${
                              isHired ? 'border-green-500/40 bg-green-950/10' : 'border-slate-800'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <h5 className="text-xs font-bold text-white hover:text-amber-400 cursor-pointer" onClick={() => setSelectedApplicant(candidate)}>
                                  {candidate.candidateName}
                                </h5>
                                <p className="text-[11px] text-slate-400 truncate max-w-[180px]">
                                  {candidate.jobTitle}
                                </p>
                                {(candidate.requisitionNo || jobPostings.find(j => j.id === candidate.jobPostingId)?.requisitionNo) && (
                                  <span className="inline-block mt-0.5 text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                                    {candidate.requisitionNo || jobPostings.find(j => j.id === candidate.jobPostingId)?.requisitionNo}
                                  </span>
                                )}
                              </div>
                              <span className="text-[9px] px-2 py-0.5 rounded font-mono font-medium border bg-slate-800 text-slate-300 border-slate-700">
                                {candidate.source}
                              </span>
                            </div>

                            {/* Clean metadata row */}
                            <div className="text-[11px] text-slate-400 tabular-nums space-y-0.5">
                              <div>
                                {candidate.nationality} &middot; {candidate.experienceYears} yrs
                                {candidate.hasNOC && (
                                  <span className="text-emerald-400 font-medium"> &middot; NOC Ready</span>
                                )}
                              </div>
                              {canViewFinancial && (
                                <div className="font-mono text-amber-300 font-medium">
                                  Expected: QAR {candidate.expectedSalaryQAR.toLocaleString()}
                                </div>
                              )}
                            </div>

                            {/* Stage Selector & Action */}
                            <div className="pt-2 border-t border-slate-900 flex items-center justify-between gap-2">
                              <select
                                value={candidate.stage || 'Applied'}
                                onChange={e => updateApplicantStage(candidate.id, e.target.value as ApplicantStage)}
                                className="bg-slate-900 border border-slate-800 text-[10px] text-slate-300 rounded px-2 py-1 focus:outline-none focus:border-amber-500"
                              >
                                {STAGES.map(s => (
                                  <option key={s.stage} value={s.stage}>{s.label}</option>
                                ))}
                              </select>

                              {candidate.stage === 'Offer Letter Issued' || candidate.stage === 'MOI Visa / QID Transfer' ? (
                                <button
                                  onClick={() => handleOpenHireModal(candidate)}
                                  className="px-2 py-1 bg-green-500 hover:bg-green-400 text-slate-950 font-bold text-[10px] rounded flex items-center gap-1 shadow-sm"
                                  title={`Convert Candidate directly into ${getCompanyShortName(company?.name)} Employee`}
                                >
                                  <UserCheck className="w-3 h-3" /> Hire Now
                                </button>
                              ) : isHired ? (
                                <span className="text-[10px] font-mono text-green-400 font-bold flex items-center gap-1">
                                  <CheckCircle2 className="w-3 h-3" /> Onboarded
                                </span>
                              ) : (
                                <button
                                  onClick={() => setSelectedApplicant(candidate)}
                                  className="text-[10px] text-amber-400 hover:text-amber-300"
                                >
                                  Details &gt;
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {stageCandidates.length === 0 && (
                        <div className="p-6 text-center text-slate-600 text-xs border border-dashed border-slate-800/80 rounded-xl">
                          No applicants in this stage
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Table View */}
          {viewMode === 'table' && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-slate-400 uppercase font-mono text-[10px] border-b border-slate-800">
                    <tr>
                      <th className="p-3">Candidate</th>
                      <th className="p-3">Job Applied</th>
                      <th className="p-3">Source</th>
                      <th className="p-3">Nationality & Exp</th>
                      <th className="p-3">Expected Salary</th>
                      <th className="p-3">Qatar ID & NOC</th>
                      <th className="p-3">Stage</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {filteredApplicants.map(app => (
                      <tr key={app.id} className="hover:bg-slate-800/50 transition">
                        <td className="p-3">
                          <p className="font-bold text-white">{app.candidateName}</p>
                          <p className="text-[11px] text-slate-400 font-mono">{app.email}</p>
                        </td>
                        <td className="p-3">
                          <span className="text-slate-200 font-medium">{app.jobTitle}</span>
                        </td>
                        <td className="p-3">
                          <span className="px-2 py-0.5 rounded font-mono text-[10px] border bg-slate-800 text-slate-300 border-slate-700">
                            {app.source}
                          </span>
                        </td>
                        <td className="p-3">
                          <p className="text-slate-300">{app.nationality}</p>
                          <p className="text-[10px] text-slate-500 font-mono">{app.experienceYears} Years Exp</p>
                        </td>
                        <td className="p-3 font-mono text-slate-200">
                          {canViewFinancial ? `QAR ${app.expectedSalaryQAR.toLocaleString()}` : '•••••• (Restricted)'}
                        </td>
                        <td className="p-3">
                          {app.hasNOC ? (
                            <span className="text-emerald-400 flex items-center gap-1 font-semibold text-[11px]">
                              <CheckCircle2 className="w-3.5 h-3.5" /> NOC Ready
                            </span>
                          ) : (
                            <span className="text-slate-500 text-[11px]">Direct Entry</span>
                          )}
                        </td>
                        <td className="p-3">
                          <select
                            value={app.stage || 'Applied'}
                            onChange={e => updateApplicantStage(app.id, e.target.value as ApplicantStage)}
                            className="bg-slate-950 border border-slate-800 text-slate-300 rounded px-2 py-1 text-xs focus:outline-none focus:border-amber-500"
                          >
                            {STAGES.map(s => (
                              <option key={s.stage} value={s.stage}>{s.label}</option>
                            ))}
                          </select>
                        </td>
                        <td className="p-3 text-right space-x-2">
                          <button
                            onClick={() => setSelectedApplicant(app)}
                            className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-400 rounded text-xs"
                          >
                            Review
                          </button>
                          <button
                            onClick={() => handleOpenHireModal(app)}
                            className="px-2.5 py-1 bg-green-500/20 hover:bg-green-500/30 text-green-400 border border-green-500/30 rounded text-xs font-semibold"
                          >
                            Hire
                          </button>
                        </td>
                      </tr>
                    ))}
                    {filteredApplicants.length === 0 && (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-slate-500">
                          No applicants match the current filter criteria.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODULE 3: EMPLOYEE ONBOARDING & JOINING FLOW */}
      {/* ========================================================================= */}
      {activeTab === 'onboarding' && (
        <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading Onboarding Flow...</div>}>
          <EmployeeOnboardingFlowView onNavigateToEmployee={onNavigateToEmployee} />
        </Suspense>
      )}

      {/* ========================================================================= */}
      {/* SUB-MODULE 4: OFFER LETTER ISSUANCE & BULK EXCEL IMPORT HUB */}
      {/* ========================================================================= */}
      {activeTab === 'offer-letters' && (
        <Suspense fallback={<div className="p-8 text-center text-xs text-slate-400">Loading Offer Letter Issuance Workbench...</div>}>
          <OfferLetterIssuanceWorkbench
            initialCandidateId={offerWorkbenchCandidateId}
            onConsumeInitialCandidate={() => setOfferWorkbenchCandidateId(null)}
            onOpenCandidateDetail={handleOpenCandidateFromDashboard}
          />
        </Suspense>
      )}

      {/* ========================================================================= */}
      {/* MODAL: CANDIDATE DETAILS & STAGE MANAGEMENT */}
      {/* ========================================================================= */}
      {selectedApplicant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">{selectedApplicant.candidateName}</h3>
                <p className="text-xs text-slate-400">{selectedApplicant.jobTitle} • Applied {selectedApplicant.appliedDate}</p>
              </div>
              <button 
                onClick={() => setSelectedApplicant(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 overflow-y-auto flex-1 text-xs">
              {/* Top Details Grid */}
              <div className="grid grid-cols-2 gap-3 p-3.5 bg-slate-950 rounded-xl border border-slate-800">
                <div>
                  <span className="text-slate-500 block text-[10px]">Email Address</span>
                  <span className="font-mono text-slate-200">{selectedApplicant.email}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Phone Number</span>
                  <span className="font-mono text-slate-200">{selectedApplicant.phone}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Nationality & Location</span>
                  <span className="text-slate-200">{selectedApplicant.nationality} • {selectedApplicant.currentLocation}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Expected Monthly Salary</span>
                  <span className="font-mono text-emerald-400 font-bold">
                    {canViewFinancial ? `QAR ${selectedApplicant.expectedSalaryQAR.toLocaleString()}` : '•••••• (HR / GM Only)'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Qatar ID & NOC</span>
                  <span className="text-slate-200">{selectedApplicant.hasNOC ? 'QID & Transferable NOC Available' : 'Direct Qatar Visa Required'}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">Notice Period</span>
                  <span className="text-slate-200">{selectedApplicant.noticePeriod}</span>
                </div>
              </div>

              {/* Stage Transition Control */}
              <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-300">Recruitment & ATS Stage:</span>
                  <span className="px-2.5 py-0.5 rounded-full font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    {selectedApplicant.stage}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
                  {STAGES.map(s => (
                    <button
                      key={s.stage}
                      onClick={() => updateApplicantStage(selectedApplicant.id, s.stage)}
                      className={`p-2 rounded-lg text-[10px] font-medium border text-center transition ${
                        selectedApplicant.stage === s.stage
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Candidate Notes */}
              {selectedApplicant.notes && (
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800">
                  <span className="text-slate-500 block text-[10px] mb-1">Application Notes / History</span>
                  <p className="text-slate-300 leading-relaxed">{selectedApplicant.notes}</p>
                </div>
              )}

              {/* Direct Hire / Transfer Action */}
              {selectedApplicant.stage !== 'Hired' && (
                <div className="pt-2 space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      const app = selectedApplicant;
                      const matchedJob = jobPostings.find(j => j.id === app.jobPostingId);
                      addOnboardingCandidate({
                        candidateName: app.candidateName,
                        email: app.email,
                        phone: app.phone,
                        nationality: app.nationality || 'Resident',
                        qidNumber: app.qidNumber,
                        hasNOC: app.hasNOC !== false,
                        jobTitle: app.jobTitle,
                        designation: app.currentDesignation || app.jobTitle,
                        department: matchedJob?.department || departments[0]?.name || 'Operations Division',
                        project: matchedJob?.project || projects[0]?.name || 'General Operations',
                        category: matchedJob?.category || 'Staff',
                        stage: 'Interview Scheduled',
                        source: app.source || 'Direct Referral',
                        interviewDate: getQatarTodayISO(),
                        interviewTime: '10:00 AM',
                        interviewerName: 'Authorized Signatory',
                        interviewerRole: 'HR Manager',
                        basicSalary: app.expectedSalaryQAR ? Math.round(app.expectedSalaryQAR * 0.6) : 3500,
                        housingAllowance: app.expectedSalaryQAR ? Math.round(app.expectedSalaryQAR * 0.25) : 1500,
                        transportAllowance: app.expectedSalaryQAR ? Math.round(app.expectedSalaryQAR * 0.15) : 500,
                        foodAllowance: 0,
                        grossSalary: app.expectedSalaryQAR || 5500,
                        proposedJoiningDate: addDaysISO(getQatarTodayISO(), 30),
                        probationMonths: 6,
                        requisitionId: app.requisitionId || matchedJob?.requisitionId,
                        requisitionNo: app.requisitionNo || matchedJob?.requisitionNo
                      });
                      setSelectedApplicant(null);
                      switchSubTab('onboarding');
                      setActionNotice({ message: `Applicant ${app.candidateName} transferred to Employee Onboarding Flow (Interview stage)!`, isError: false });
                    }}
                    className="w-full py-2.5 bg-gradient-to-r from-cyan-600 to-sky-600 hover:from-cyan-500 hover:to-sky-500 text-white font-bold rounded-xl flex items-center justify-center gap-2 shadow-md transition"
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>Transfer to Employee Onboarding Flow (Interview &rarr; Offer)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const app = selectedApplicant;
                      setSelectedApplicant(null);
                      handleOpenHireModal(app);
                    }}
                    className="w-full py-2.5 bg-green-500 hover:bg-green-400 text-slate-950 font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-green-950/40"
                  >
                    <UserCheck className="w-4 h-4" />
                    <span>Direct 1-Click Hire as Employee</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: 1-CLICK ONBOARD CANDIDATE TO EMPLOYEE DIRECTORY */}
      {/* ========================================================================= */}
      {showHireModal && applicantToHire && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <UserCheck className="w-5 h-5 text-green-400" />
                <h3 className="text-base font-bold text-white">
                  Convert Candidate to Master Employee
                </h3>
              </div>
              <button 
                onClick={() => setShowHireModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
              {hireError && (
                <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-200 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{hireError}</span>
                </div>
              )}
              <p className="text-slate-300 leading-relaxed">
                Confirming this action will automatically register <strong className="text-white">{applicantToHire.candidateName}</strong> into the <strong className="text-amber-400">Employee Directory</strong>, generate an Employee ID, setup WPS payroll allocations, and update the recruitment stage to <span className="text-green-400 font-bold">Hired</span>.
              </p>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Employee Name</label>
                  <input
                    type="text"
                    value={hireFormData.name || ''}
                    onChange={e => setHireFormData({ ...hireFormData, name: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Designation</label>
                  <input
                    type="text"
                    value={hireFormData.designation || ''}
                    onChange={e => setHireFormData({ ...hireFormData, designation: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Department</label>
                  <select
                    value={hireFormData.department || ''}
                    onChange={e => setHireFormData({ ...hireFormData, department: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white"
                  >
                    {departments.map(d => (
                      <option key={d.id} value={d.name}>{d.name}</option>
                    ))}
                  </select>
                </div>

                {canViewFinancial ? (
                  <div>
                    <label className="block text-slate-400 mb-1">Gross Salary (QAR)</label>
                    <input
                      type="number"
                      value={hireFormData.grossSalary || 5000}
                      onChange={e => {
                        const gross = Number(e.target.value);
                        setHireFormData({
                          ...hireFormData,
                          grossSalary: gross,
                          basicSalary: Math.round(gross * 0.6),
                          housingAllowance: Math.round(gross * 0.25),
                          transportAllowance: Math.round(gross * 0.15)
                        });
                      }}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono"
                    />
                  </div>
                ) : (
                  <div className="bg-slate-950 border border-amber-500/30 rounded-lg px-3 py-2 flex items-center space-x-2 text-amber-300 text-[11px]">
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>Salary restricted to HR / GM</span>
                  </div>
                )}
              </div>

              {canViewFinancial && (
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-1 font-mono text-[11px] text-slate-400">
                  <div className="flex justify-between">
                    <span>Basic Wage (60% WPS base):</span>
                    <span className="text-slate-200">QAR {hireFormData.basicSalary}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Housing Allowance:</span>
                    <span className="text-slate-200">QAR {hireFormData.housingAllowance}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Transport Allowance:</span>
                    <span className="text-slate-200">QAR {hireFormData.transportAllowance}</span>
                  </div>
                </div>
              )}

              <div className="pt-3 border-t border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowHireModal(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmHire}
                  className="px-6 py-2 bg-green-500 hover:bg-green-400 text-slate-950 font-bold rounded-xl shadow-md transition flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirm & Onboard</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// Aliased export for full backward compatibility
export const RecruitmentIndeedView = RecruitmentJoiningView;
