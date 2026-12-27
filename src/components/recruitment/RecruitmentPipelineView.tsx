import React, { useState } from 'react';
import { 
  Users, 
  Search, 
  Filter, 
  Plus, 
  CheckCircle2, 
  Clock, 
  ArrowRight, 
  Building2, 
  DollarSign, 
  FileText, 
  Calendar, 
  UserCheck, 
  UserX, 
  RotateCcw, 
  Printer, 
  ShieldCheck, 
  Sparkles, 
  Plane,
  X,
  Edit3,
  Trash2,
  Eye,
  AlertTriangle,
  Lock
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import { 
  RecruitmentCandidate, 
  RecruitmentPipelineStage, 
  RECRUITMENT_PIPELINE_STAGES, 
  CandidateExitStatus,
  canViewSalary
} from '../../types';
import { 
  getStageIndex, 
  calculateChecklistPercentage, 
  formatDDMMMYYYY 
} from '../../utils/recruitmentHelpers';
import { CandidateDetailView } from './CandidateDetailView';
import { EditCandidateModal } from './EditCandidateModal';
import { DeleteCandidateModal } from './DeleteCandidateModal';
import { computeNextSequentialOfferRefNo } from '../../utils/offerLetterTemplateUtils';

interface RecruitmentPipelineViewProps {
  onNavigateToEmployee?: (empId: string) => void;
  initialStageFilter?: RecruitmentPipelineStage | 'All' | null;
  initialCandidateId?: string | null;
  onConsumeNavigationFilters?: () => void;
  onOpenOfferWorkbench?: (candidateId?: string) => void;
}

export const RecruitmentPipelineView: React.FC<RecruitmentPipelineViewProps> = ({
  onNavigateToEmployee,
  initialStageFilter = null,
  initialCandidateId = null,
  onConsumeNavigationFilters,
  onOpenOfferWorkbench
}) => {
  const { 
    currentRole,
    currentUser,
    recruitmentCandidates,
    onboardingCandidates,
    addRecruitmentCandidate,
    deleteRecruitmentCandidate,
    clearAllRecruitmentCandidates,
    departments,
    projects,
    manpowerRequisitions = []
  } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);

  // Active view: List / Kanban vs. Candidate Detail
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(initialCandidateId);

  // Layout mode
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [mobileStageTab, setMobileStageTab] = useState<string>('All');

  // Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [stageFilter, setStageFilter] = useState<string>(initialStageFilter || 'All');
  const [exitFilter, setExitFilter] = useState<string>('All');
  const [departmentFilter, setDepartmentFilter] = useState<string>('All');

  React.useEffect(() => {
    if (initialCandidateId) {
      setSelectedCandidateId(initialCandidateId);
      onConsumeNavigationFilters?.();
    }
  }, [initialCandidateId, onConsumeNavigationFilters]);

  React.useEffect(() => {
    if (initialStageFilter) {
      setStageFilter(initialStageFilter);
      setMobileStageTab(initialStageFilter);
      onConsumeNavigationFilters?.();
    }
  }, [initialStageFilter, onConsumeNavigationFilters]);

  // Edit & Delete Modals
  const [candidateToEdit, setCandidateToEdit] = useState<RecruitmentCandidate | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);

  const [candidateToDelete, setCandidateToDelete] = useState<RecruitmentCandidate | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const [showClearAllModal, setShowClearAllModal] = useState(false);

  // New Candidate Modal
  const [showNewModal, setShowNewModal] = useState(false);
  const [newForm, setNewForm] = useState({
    candidateName: '',
    nationality: 'Indian',
    passportNo: '',
    passportExpiry: '25-Dec-2029',
    dob: '15-Aug-1992',
    phone: '+974 5500 1234',
    email: '',
    position: 'Site Engineer',
    department: departments[0]?.name || 'Operations Division',
    project: projects[0]?.name || 'General Operations',
    basicSalary: 5000,
    housingAllowance: 1500,
    transportAllowance: 500,
    foodAllowance: 500,
    otherAllowance: 0,
    totalSalary: 7500,
    cvFileName: 'Candidate_CV.pdf',
    requisitionId: '',
    requisitionNo: ''
  });

  const handleSalaryChange = (field: string, val: number) => {
    const updated = { ...newForm, [field]: val };
    const total = 
      (field === 'basicSalary' ? val : updated.basicSalary) +
      (field === 'housingAllowance' ? val : updated.housingAllowance) +
      (field === 'transportAllowance' ? val : updated.transportAllowance) +
      (field === 'foodAllowance' ? val : updated.foodAllowance) +
      (field === 'otherAllowance' ? val : updated.otherAllowance);
    updated.totalSalary = total;
    setNewForm(updated);
  };

  const handleCreateCandidate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newForm.candidateName.trim() || !newForm.passportNo.trim()) return;

    const created = addRecruitmentCandidate({
      candidateName: newForm.candidateName.trim(),
      nationality: newForm.nationality,
      passportNo: newForm.passportNo.trim(),
      passportExpiry: newForm.passportExpiry,
      dob: newForm.dob,
      phone: newForm.phone,
      email: newForm.email || `${newForm.candidateName.toLowerCase().replace(/\s+/g, '.')}@example.com`,
      position: newForm.position,
      department: newForm.department,
      project: newForm.project,
      basicSalary: newForm.basicSalary,
      housingAllowance: newForm.housingAllowance,
      transportAllowance: newForm.transportAllowance,
      foodAllowance: newForm.foodAllowance,
      otherAllowance: newForm.otherAllowance,
      totalSalary: newForm.totalSalary,
      cvFileName: newForm.cvFileName,
      cvFileUrl: '#',
      requisitionId: newForm.requisitionId || undefined,
      requisitionNo: newForm.requisitionNo || undefined,
      currentStage: 'Selected',
      exitStatus: 'Active',
      offerLetter: {
        refNo: computeNextSequentialOfferRefNo({
          recruitmentCandidates,
          onboardingCandidates
        }),
        issueDate: formatDDMMMYYYY(new Date()),
        validityDate: formatDDMMMYYYY(new Date(Date.now() + 15 * 24 * 60 * 60 * 1000)),
        jobTitle: newForm.position,
        basicSalary: newForm.basicSalary,
        housingAllowance: newForm.housingAllowance,
        foodAllowance: newForm.foodAllowance,
        transportAllowance: newForm.transportAllowance,
        otherAllowance: newForm.otherAllowance,
        totalSalaryQAR: newForm.totalSalary,
        probationMonths: 3,
        workingHoursPerWeek: 48,
        annualLeaveDays: 21,
        gratuityTerms: 'Calculated as 3 weeks basic salary per completed year as per Qatar Labour Law.',
        airTicketEntitlement: 'Company provided Economy flight ticket every 2 years.',
        visaExpensesBorneByEmployer: true,
        noticePeriodMonths: 1,
        status: 'Draft',
        legalCounselNote: 'Review with legal counsel before use.'
      },
      visa: {
        status: 'Not Started'
      },
      qvc: {
        status: 'Appointment Pending'
      },
      airTicket: {
        status: 'Requested'
      },
      joining: {
        status: 'Awaiting Arrival',
        checklist: {
          passportCopy: false,
          visaCopy: false,
          signedOffer: false,
          certificates: false,
          photo: false,
          bankDetails: false,
          emergencyContact: false
        }
      },
      isCompleted: false,
      convertedToEmployee: false
    });

    setShowNewModal(false);
    setSelectedCandidateId(created.id);
  };

  // Filter candidates
  const filteredCandidates = recruitmentCandidates.filter(c => {
    const matchesSearch = 
      c.candidateName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.passportNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.position.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.email.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesStage = stageFilter === 'All' || c.currentStage === stageFilter;
    const matchesExit = exitFilter === 'All' 
      ? true 
      : exitFilter === 'Active' 
      ? c.exitStatus === 'Active' 
      : exitFilter === 'Converted' 
      ? c.exitStatus === 'Converted to Employee' 
      : c.exitStatus === exitFilter;
    
    const matchesDept = departmentFilter === 'All' || c.department === departmentFilter;

    return matchesSearch && matchesStage && matchesExit && matchesDept;
  });

  // If a candidate is selected, render candidate detail screen
  if (selectedCandidateId) {
    return (
      <CandidateDetailView
        candidateId={selectedCandidateId}
        onBack={() => setSelectedCandidateId(null)}
        onNavigateToEmployee={onNavigateToEmployee}
      />
    );
  }

  return (
    <div className="space-y-4">

      {/* Streamlined Pipeline Header & Actions */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-white tracking-tight">
            Strict 8-Stage Recruitment Pipeline
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            1. Selected &rarr; 2. Offer Letter &rarr; 3. Offer Signed &rarr; 4. Visa &rarr; 5. QVC &rarr; 6. Air Ticket &rarr; 7. Joining &rarr; 8. Completed
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {stageFilter !== 'All' && (
            <button
              type="button"
              onClick={() => {
                setStageFilter('All');
                setMobileStageTab('All');
              }}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 rounded-lg text-xs font-medium flex items-center gap-1.5 transition"
            >
              <X className="w-3.5 h-3.5" />
              <span>Filter: {stageFilter}</span>
            </button>
          )}

          {canViewFinancial && onOpenOfferWorkbench && (
            <button
              type="button"
              onClick={() => onOpenOfferWorkbench()}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 font-semibold rounded-lg text-xs flex items-center gap-1.5 transition whitespace-nowrap"
              title="Open Offer Letter Issuance & Bulk Excel Hub"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Bulk &amp; Issue Offer Letters</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5 transition whitespace-nowrap"
          >
            <Plus className="w-4 h-4 stroke-[2.5]" />
            <span>New Candidate (Stage 1)</span>
          </button>

          {recruitmentCandidates.length > 0 && (
            <button
              type="button"
              onClick={() => setShowClearAllModal(true)}
              className="px-3 py-2 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 hover:text-rose-100 rounded-lg text-xs font-medium border border-rose-800/60 transition flex items-center gap-1.5 whitespace-nowrap"
              title="Clear all candidates from pipeline"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear All ({recruitmentCandidates.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter Toolbar & View Switcher */}
      <div className="p-3 sm:p-4 bg-slate-900 border border-slate-800 rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        
        {/* Search & Select Filters */}
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0 w-full">
          <div className="relative flex-1 min-w-[180px] w-full sm:w-auto">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search candidate, passport, position..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400 text-xs"
            />
          </div>

          <div className="flex items-center space-x-1.5 shrink-0">
            <span className="text-slate-400 text-[11px] shrink-0">Stage:</span>
            <select
              value={stageFilter}
              onChange={e => setStageFilter(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-amber-400 text-xs"
            >
              <option value="All">All Stages</option>
              {RECRUITMENT_PIPELINE_STAGES.map((s, idx) => (
                <option key={s} value={s}>{idx + 1}. {s}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center space-x-1.5 shrink-0">
            <span className="text-slate-400 text-[11px] shrink-0">Dept:</span>
            <select
              value={departmentFilter}
              onChange={e => setDepartmentFilter(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-amber-400 text-xs"
            >
              <option value="All">All Departments</option>
              {departments.map(d => (
                <option key={d.id} value={d.name}>{d.name}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center space-x-1.5 shrink-0">
            <span className="text-slate-400 text-[11px] shrink-0">Status:</span>
            <select
              value={exitFilter}
              onChange={e => setExitFilter(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-amber-400 text-xs"
            >
              <option value="All">All Statuses</option>
              <option value="Active">Active Pipeline</option>
              <option value="Converted">Joined Employees</option>
              <option value="Rejected">Rejected</option>
              <option value="Withdrawn">Withdrawn</option>
              <option value="No-Show">No-Show</option>
            </select>
          </div>
        </div>

        {/* View Layout Toggle (Kanban vs. Table) */}
        <div className="flex items-center justify-between sm:justify-end gap-1.5 bg-slate-950 p-1 rounded-lg border border-slate-800 self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('kanban')}
            className={`px-3 py-1.5 rounded text-xs font-semibold transition whitespace-nowrap ${
              viewMode === 'kanban' 
                ? 'bg-amber-500 text-slate-950' 
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Kanban Board
          </button>
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`px-3 py-1.5 rounded text-xs font-semibold transition whitespace-nowrap ${
              viewMode === 'table' 
                ? 'bg-amber-500 text-slate-950' 
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Full Table
          </button>
        </div>

      </div>


      {/* Empty State Banner when no candidates exist */}
      {recruitmentCandidates.length === 0 && (
        <div className="p-12 text-center bg-slate-900/60 border border-dashed border-slate-800 rounded-2xl space-y-4 my-2">
          <div className="w-16 h-16 rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 mx-auto">
            <Users className="w-8 h-8" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h3 className="text-base font-bold text-white">No Candidates in Recruitment Pipeline</h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              All sample candidates have been cleared. Click below to add a new candidate and begin the strict 8-stage recruitment pipeline.
            </p>
          </div>
          <button
            onClick={() => setShowNewModal(true)}
            className="px-5 py-2.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-extrabold rounded-xl text-xs shadow-lg inline-flex items-center gap-2 transition"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>Add Candidate (Stage 1: Selected)</span>
          </button>
        </div>
      )}

      {/* ======================================================================= */}
      {/* 1. KANBAN BOARD VIEW (8 Stages Columns) */}
      {/* ======================================================================= */}
      {viewMode === 'kanban' && (
        <div className="space-y-3">
          {/* Mobile Stage Selector Ribbon */}
          <div className="md:hidden flex items-center gap-2 overflow-x-auto pb-2 pt-1 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent flex-nowrap min-w-0">
            <button
              onClick={() => setMobileStageTab('All')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition cursor-pointer ${
                mobileStageTab === 'All'
                  ? 'bg-amber-500 text-slate-950 font-bold shadow'
                  : 'bg-slate-900 text-slate-400 border border-slate-800'
              }`}
            >
              All Stages (Swipe &rarr;)
            </button>
            {RECRUITMENT_PIPELINE_STAGES.map((stg, stgIdx) => {
              const count = filteredCandidates.filter(c => c.currentStage === stg).length;
              return (
                <button
                  key={stg}
                  onClick={() => setMobileStageTab(stg)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 flex items-center gap-1.5 transition cursor-pointer ${
                    mobileStageTab === stg
                      ? 'bg-amber-500 text-slate-950 font-bold shadow'
                      : 'bg-slate-900 text-slate-400 border border-slate-800'
                  }`}
                >
                  <span className="shrink-0">{stgIdx + 1}. {stg}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-mono shrink-0 ${
                    mobileStageTab === stg ? 'bg-slate-950 text-amber-300 font-bold' : 'bg-slate-800 text-slate-300'
                  }`}>
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex overflow-x-auto snap-x snap-mandatory gap-3.5 pb-4 md:grid md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-8 md:overflow-x-visible md:pb-0 items-start">
            {RECRUITMENT_PIPELINE_STAGES.map((stg, stgIdx) => {
              const isHiddenOnMobile = mobileStageTab !== 'All' && mobileStageTab !== stg;
              const candidatesInStage = filteredCandidates.filter(c => c.currentStage === stg);

              return (
                <div 
                  key={stg} 
                  className={`${isHiddenOnMobile ? 'hidden md:flex' : 'flex'} w-[86vw] sm:w-[320px] shrink-0 snap-start md:w-auto md:shrink md:snap-align-none bg-slate-900/90 border border-slate-800 rounded-xl overflow-hidden flex-col min-h-[450px] shadow-lg`}
                >
                {/* Column Stage Header */}
                <div className="p-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
                  <div className="truncate">
                    <span className="text-[10px] font-mono font-bold text-amber-400 block">
                      STAGE 0{stgIdx + 1}
                    </span>
                    <h3 className="text-xs font-bold text-white truncate" title={stg}>
                      {stg}
                    </h3>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-700 text-xs font-mono font-bold text-slate-300">
                    {candidatesInStage.length}
                  </span>
                </div>

                {/* Candidate Cards Column */}
                <div className="p-2.5 space-y-2.5 flex-1 overflow-y-auto max-h-[700px]">
                  {candidatesInStage.map(c => {
                    const checklistPercent = calculateChecklistPercentage(c.joining.checklist);

                    return (
                      <div
                        key={c.id}
                        onClick={() => setSelectedCandidateId(c.id)}
                        className={`p-3 bg-slate-950 border rounded-xl shadow cursor-pointer transition transform hover:-translate-y-0.5 ${
                          c.exitStatus === 'Converted to Employee'
                            ? 'border-emerald-500/40 hover:border-emerald-400'
                            : c.exitStatus !== 'Active'
                            ? 'border-rose-500/40 hover:border-rose-400 opacity-75'
                            : 'border-slate-800 hover:border-amber-500/60'
                        }`}
                      >
                        {/* Top: Name & Exit badge */}
                        <div className="flex items-start justify-between gap-1 mb-1">
                          <h4 className="text-xs font-extrabold text-white truncate hover:text-amber-300 transition">
                            {c.candidateName}
                          </h4>
                          {c.exitStatus !== 'Active' && (
                            <span className="text-[9px] px-1.5 py-0.2 rounded font-bold bg-rose-950 text-rose-300 border border-rose-800">
                              {c.exitStatus === 'Converted to Employee' ? 'Joined' : c.exitStatus}
                            </span>
                          )}
                        </div>

                        {/* Position & Passport */}
                        <p className="text-[11px] font-medium text-slate-300 truncate">{c.position}</p>
                        <p className="text-[10px] text-slate-500 font-mono">Passport: {c.passportNo}</p>
                        {c.requisitionNo && (
                          <span className="inline-block mt-1 text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                            MRF: {c.requisitionNo}
                          </span>
                        )}

                        {/* Remuneration */}
                        <div className="mt-2 pt-1.5 border-t border-slate-900 flex items-center justify-between text-[10px]">
                          <span className="text-slate-400">{c.nationality}</span>
                          <span className="font-mono font-bold text-amber-300">
                            {canViewFinancial ? `QAR ${c.totalSalary?.toLocaleString()}` : 'Confidential'}
                          </span>
                        </div>

                        {/* Special Stage Badges */}
                        {stg === 'Joining' && (
                          <div className="mt-2 pt-1.5 border-t border-slate-900">
                            <div className="flex justify-between text-[9px] text-slate-400 mb-0.5">
                              <span>Checklist:</span>
                              <span className="font-mono font-bold text-emerald-400">{checklistPercent}%</span>
                            </div>
                            <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                              <div 
                                className="bg-emerald-500 h-full" 
                                style={{ width: `${checklistPercent}%` }} 
                              />
                            </div>
                          </div>
                        )}

                        {stg === 'Completed' && c.convertedEmployeeNo && (
                          <div className="mt-1.5 pt-1 border-t border-slate-900 text-[10px] text-emerald-400 font-mono font-bold flex items-center justify-between">
                            <span>Employee No:</span>
                            <span className="bg-emerald-950 px-1.5 py-0.2 rounded border border-emerald-700">
                              #{c.convertedEmployeeNo}
                            </span>
                          </div>
                        )}

                        {/* Quick Card Action Buttons */}
                        <div className="mt-2.5 pt-2 border-t border-slate-900 flex items-center justify-between text-[11px]">
                          <span className="text-[10px] text-slate-500 group-hover:text-amber-300 flex items-center gap-0.5">
                            Stage view &rarr;
                          </span>
                          <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                            {canViewFinancial && onOpenOfferWorkbench && (stg === 'Selected' || stg === 'Offer Letter') && c.exitStatus === 'Active' && (
                              <button
                                type="button"
                                onClick={() => onOpenOfferWorkbench(c.id)}
                                className="px-1.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-500/30 transition text-[10px] font-bold flex items-center gap-1"
                                title="Edit & Issue Offer Letter"
                              >
                                <FileText className="w-3 h-3" />
                                <span>Offer</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setCandidateToEdit(c);
                                setShowEditModal(true);
                              }}
                              className="p-1 rounded bg-slate-900 hover:bg-amber-500/20 text-slate-400 hover:text-amber-300 border border-slate-800 transition"
                              title="Edit candidate profile"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCandidateToDelete(c);
                                setShowDeleteModal(true);
                              }}
                              className="p-1 rounded bg-slate-900 hover:bg-rose-900/40 text-slate-400 hover:text-rose-300 border border-slate-800 transition"
                              title="Delete candidate"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {candidatesInStage.length === 0 && (
                    <div className="h-32 flex flex-col items-center justify-center text-center p-3 border border-dashed border-slate-800 rounded-xl text-slate-600 text-[11px]">
                      <span>No candidates</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}

      {/* ======================================================================= */}
      {/* 2. FULL DATA TABLE VIEW */}
      {/* ======================================================================= */}
      {viewMode === 'table' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl text-xs">
          <div className="p-2.5 sm:hidden text-[11px] text-slate-400 bg-slate-950/70 border-b border-slate-800 flex items-center justify-between">
            <span className="font-semibold text-slate-300">Candidate Records</span>
            <span className="text-amber-400 font-bold">Swipe horizontally &rarr;</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse">
              <thead>
                <tr className="bg-slate-950 border-b border-slate-800 text-slate-400 font-semibold text-left">
                  <th className="py-3 px-3">Candidate</th>
                  <th className="py-3 px-3">Passport No & Expiry</th>
                  <th className="py-3 px-3">Position & Dept</th>
                  <th className="py-3 px-3">Current Stage</th>
                  <th className="py-3 px-3 text-right">Remuneration (QAR)</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredCandidates.map(c => {
                  const stageIdx = getStageIndex(c.currentStage);

                  return (
                    <tr 
                      key={c.id}
                      onClick={() => setSelectedCandidateId(c.id)}
                      className="hover:bg-slate-800/40 cursor-pointer transition"
                    >
                      <td className="py-3 px-3">
                        <div className="font-bold text-white hover:text-amber-300 transition">
                          {c.candidateName}
                        </div>
                        <div className="text-[11px] text-slate-400">{c.email}</div>
                      </td>

                      <td className="py-3 px-3 font-mono">
                        <span className="text-slate-200 font-bold block">{c.passportNo}</span>
                        <span className="text-[11px] text-slate-400">Exp: {c.passportExpiry}</span>
                      </td>

                      <td className="py-3 px-3">
                        <span className="text-slate-200 font-semibold block">{c.position}</span>
                        <span className="text-[11px] text-slate-400">{c.department}</span>
                        {c.requisitionNo && (
                          <span className="inline-block mt-0.5 text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20">
                            {c.requisitionNo}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3">
                        <span className="px-2.5 py-1 bg-amber-500/10 text-amber-300 border border-amber-500/20 rounded-full font-mono font-bold text-[11px]">
                          {stageIdx + 1}. {c.currentStage}
                        </span>
                      </td>

                      <td className="py-3 px-3 text-right font-mono font-bold text-amber-300">
                        {canViewFinancial ? `QAR ${c.totalSalary?.toLocaleString()}` : 'Confidential'}
                      </td>

                      <td className="py-3 px-3 text-center">
                        {c.exitStatus === 'Converted to Employee' ? (
                          <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 rounded font-mono font-bold text-[10px]">
                            Emp #{c.convertedEmployeeNo}
                          </span>
                        ) : c.exitStatus !== 'Active' ? (
                          <span className="px-2 py-0.5 bg-rose-500/20 text-rose-300 rounded font-bold text-[10px]">
                            {c.exitStatus}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-emerald-500/10 text-emerald-400 rounded text-[10px]">
                            Active
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-right">
                        <div className="flex items-center justify-end gap-1.5" onClick={e => e.stopPropagation()}>
                          {canViewFinancial && onOpenOfferWorkbench && (c.currentStage === 'Selected' || c.currentStage === 'Offer Letter') && c.exitStatus === 'Active' && (
                            <button
                              type="button"
                              onClick={() => onOpenOfferWorkbench(c.id)}
                              className="px-2.5 py-1 bg-amber-500/15 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-500/30 rounded-lg text-xs font-bold flex items-center gap-1 transition"
                              title="Edit & Issue Official Offer Letter"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Offer Letter</span>
                            </button>
                          )}
                          <button
                            onClick={() => setSelectedCandidateId(c.id)}
                            className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-lg text-xs font-semibold flex items-center gap-1 transition shadow"
                            title="View Candidate Workflow"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>View</span>
                          </button>
                          <button
                            onClick={() => {
                              setCandidateToEdit(c);
                              setShowEditModal(true);
                            }}
                            className="px-2.5 py-1 bg-slate-800 hover:bg-amber-500/20 text-slate-300 hover:text-amber-300 border border-slate-700 hover:border-amber-500/40 rounded-lg text-xs font-semibold flex items-center gap-1 transition"
                            title="Edit Candidate Profile"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            onClick={() => {
                              setCandidateToDelete(c);
                              setShowDeleteModal(true);
                            }}
                            className="px-2.5 py-1 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/60 hover:border-rose-600 rounded-lg text-xs font-semibold flex items-center gap-1 transition"
                            title="Delete Candidate"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Delete</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ======================================================================= */}
      {/* MODAL: ADD NEW CANDIDATE (STAGE 1: SELECTED) */}
      {/* ======================================================================= */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden my-6">
            
            <div className="p-4 border-b border-slate-800 bg-slate-950 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Plus className="w-4 h-4 text-amber-400" />
                Add New Candidate (Stage 1: Selected)
              </h3>
              <button 
                onClick={() => setShowNewModal(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCandidate} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-slate-400 block mb-1">Candidate Full Name *</label>
                  <input
                    type="text"
                    required
                    value={newForm.candidateName || ''}
                    onChange={e => setNewForm({ ...newForm, candidateName: e.target.value })}
                    placeholder="e.g. Shah Alam"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                  />
                </div>

                <div>
                  <label className="text-slate-400 block mb-1">Nationality *</label>
                  <input
                    type="text"
                    required
                    value={newForm.nationality || ''}
                    onChange={e => setNewForm({ ...newForm, nationality: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                  />
                </div>

                <div>
                  <label className="text-slate-400 block mb-1">Passport Number *</label>
                  <input
                    type="text"
                    required
                    value={newForm.passportNo || ''}
                    onChange={e => setNewForm({ ...newForm, passportNo: e.target.value })}
                    placeholder="e.g. W6234258"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="text-slate-400 block mb-1">Passport Expiry Date (DD-MMM-YYYY) *</label>
                  <input
                    type="text"
                    required
                    value={newForm.passportExpiry || ''}
                    onChange={e => setNewForm({ ...newForm, passportExpiry: e.target.value })}
                    placeholder="e.g. 25-Dec-2029"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="text-slate-400 block mb-1">Date of Birth (DD-MMM-YYYY) *</label>
                  <input
                    type="text"
                    required
                    value={newForm.dob || ''}
                    onChange={e => setNewForm({ ...newForm, dob: e.target.value })}
                    placeholder="e.g. 15-Aug-1992"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="text-slate-400 block mb-1">Contact Phone *</label>
                  <input
                    type="text"
                    required
                    value={newForm.phone || ''}
                    onChange={e => setNewForm({ ...newForm, phone: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
                  />
                </div>

                <div>
                  <label className="text-slate-400 block mb-1">Email Address</label>
                  <input
                    type="email"
                    value={newForm.email || ''}
                    onChange={e => setNewForm({ ...newForm, email: e.target.value })}
                    placeholder="shah.alam@example.com"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                  />
                </div>

                <div>
                  <label className="text-slate-400 block mb-1">Position / Job Title *</label>
                  <input
                    type="text"
                    required
                    value={newForm.position || ''}
                    onChange={e => setNewForm({ ...newForm, position: e.target.value })}
                    placeholder="Site In charge/Supervisor"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-semibold"
                  />
                </div>

                <div>
                  <label className="text-slate-400 block mb-1">Department *</label>
                  <select
                    value={newForm.department || ''}
                    onChange={e => setNewForm({ ...newForm, department: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                  >
                    {departments.map(d => (
                      <option key={d.id} value={d.name}>{d.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-slate-400 block mb-1">CV File Name</label>
                  <input
                    type="text"
                    value={newForm.cvFileName || ''}
                    onChange={e => setNewForm({ ...newForm, cvFileName: e.target.value })}
                    placeholder="Candidate_CV.pdf"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-slate-400 block mb-1">Linked Manpower Requisition (Approved / Open MRF — Optional)</label>
                  <select
                    value={newForm.requisitionId || ''}
                    onChange={e => {
                      const reqId = e.target.value;
                      const mrf = manpowerRequisitions.find(r => r.id === reqId);
                      setNewForm(prev => ({
                        ...prev,
                        requisitionId: reqId,
                        requisitionNo: mrf?.requisitionNo || '',
                        position: mrf ? mrf.jobTitle : prev.position,
                        department: mrf ? mrf.department : prev.department,
                        project: mrf?.projectName || prev.project
                      }));
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
                  >
                    <option value="">-- Legacy / Unlinked Candidate --</option>
                    {manpowerRequisitions
                      .filter(r => (r.status === 'Approved' || r.status === 'Open for Recruitment') && (r.vacancies - (r.filledVacancies || 0)) > 0)
                      .map(r => (
                        <option key={r.id} value={r.id}>
                          {r.requisitionNo} — {r.jobTitle} ({r.department}, {Math.max(0, r.vacancies - (r.filledVacancies || 0))} seat(s) open)
                        </option>
                      ))}
                  </select>
                </div>
              </div>

              {/* Remuneration Inputs */}
              {canViewFinancial ? (
                <div className="pt-3 border-t border-slate-800">
                  <span className="font-bold text-amber-300 block mb-2">Remuneration Package (QAR)</span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="text-slate-400 block mb-1">Basic Salary (QAR) *</label>
                      <input
                        type="number"
                        min="0"
                        value={newForm.basicSalary ?? 0}
                        onChange={e => handleSalaryChange('basicSalary', parseFloat(e.target.value) || 0)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-slate-400 block mb-1">Housing Allowance (QAR)</label>
                      <input
                        type="number"
                        min="0"
                        value={newForm.housingAllowance ?? 0}
                        onChange={e => handleSalaryChange('housingAllowance', parseFloat(e.target.value) || 0)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-slate-400 block mb-1">Transport Allowance (QAR)</label>
                      <input
                        type="number"
                        min="0"
                        value={newForm.transportAllowance ?? 0}
                        onChange={e => handleSalaryChange('transportAllowance', parseFloat(e.target.value) || 0)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="text-slate-400 block mb-1">Food Allowance (QAR)</label>
                      <input
                        type="number"
                        min="0"
                        value={newForm.foodAllowance ?? 0}
                        onChange={e => handleSalaryChange('foodAllowance', parseFloat(e.target.value) || 0)}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
                      />
                    </div>
                  </div>

                  <div className="mt-3 p-3 bg-slate-950 rounded-xl border border-amber-500/40 flex items-center justify-between">
                    <span className="text-slate-300 font-semibold">Total Monthly Remuneration:</span>
                    <span className="font-mono text-base font-extrabold text-amber-300">
                      QAR {newForm.totalSalary.toLocaleString()}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="pt-3 border-t border-slate-800">
                  <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center gap-2 text-xs text-amber-300">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>Remuneration package fields restricted to HR, General Manager, Management &amp; Super Admin.</span>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowNewModal(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl shadow-lg"
                >
                  Create Candidate & Open Stage 1
                </button>
              </div>
            </form>

          </div>
        </div>
      )}

      {/* ======================================================================= */}
      {/* EDIT CANDIDATE MODAL */}
      {/* ======================================================================= */}
      {candidateToEdit && (
        <EditCandidateModal
          candidate={candidateToEdit}
          isOpen={showEditModal}
          onClose={() => {
            setShowEditModal(false);
            setCandidateToEdit(null);
          }}
        />
      )}

      {/* ======================================================================= */}
      {/* DELETE CANDIDATE MODAL */}
      {/* ======================================================================= */}
      {candidateToDelete && (
        <DeleteCandidateModal
          candidate={candidateToDelete}
          isOpen={showDeleteModal}
          onClose={() => {
            setShowDeleteModal(false);
            setCandidateToDelete(null);
          }}
          onConfirm={(candId) => {
            deleteRecruitmentCandidate(candId);
          }}
        />
      )}

      {/* ======================================================================= */}
      {/* CLEAR ALL CANDIDATES CONFIRMATION MODAL */}
      {/* ======================================================================= */}
      {showClearAllModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
          <div className="w-full max-w-md bg-slate-900 border border-rose-500/40 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-rose-400">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-bold text-white">Clear All Candidates?</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Are you sure you want to delete all <strong className="text-white">{recruitmentCandidates.length}</strong> candidates from the recruitment pipeline? This will remove all stage data, offer letters, and audit logs.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowClearAllModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAllRecruitmentCandidates();
                  setShowClearAllModal(false);
                }}
                className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold shadow-lg"
              >
                Yes, Clear All
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
