import React, { useState } from 'react';
import { 
  Users, 
  UserCheck, 
  CheckCircle2, 
  Clock, 
  Search, 
  Plus, 
  Filter, 
  Eye, 
  FileText, 
  Send, 
  Trash2, 
  Edit3, 
  ChevronRight, 
  Building2, 
  MapPin, 
  DollarSign, 
  Star, 
  AlertCircle, 
  Check, 
  ShieldCheck, 
  Calendar, 
  Award, 
  X, 
  Printer, 
  Sparkles, 
  ArrowRight, 
  UserPlus, 
  FileCheck, 
  Phone, 
  Mail, 
  Briefcase,
  Layers,
  ArrowUpRight,
  Lock
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { OnboardingCandidate, OnboardingStage, Employee } from '../types';
import { OfferLetterIssuanceModal } from './OfferLetterIssuanceModal';

export const EmployeeOnboardingFlowView: React.FC<{ onNavigateToEmployee?: (empId: string) => void }> = ({ onNavigateToEmployee }) => {
  const { 
    currentRole,
    currentUser,
    onboardingCandidates, 
    addOnboardingCandidate, 
    updateOnboardingCandidate, 
    deleteOnboardingCandidate,
    markCandidateAsJoined,
    resetOnboardingCandidates,
    jobPostings,
    jobApplicants,
    departments,
    projects,
    manpowerRequisitions = [],
    canProceedCandidateOfferOrJoining,
    getNextEmployeeNumber,
    canViewSalary
  } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);

  // Filters & View Mode
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStage, setFilterStage] = useState<string>('All');
  const [filterDept, setFilterDept] = useState<string>('All');
  const [viewLayout, setViewLayout] = useState<'pipeline' | 'table'>('pipeline');

  // Modals
  const [selectedCandidateForOffer, setSelectedCandidateForOffer] = useState<OnboardingCandidate | null>(null);
  const [showAddCandidateModal, setShowAddCandidateModal] = useState(false);
  const [showInterviewModal, setShowInterviewModal] = useState(false);
  const [candidateToInterview, setCandidateToInterview] = useState<OnboardingCandidate | null>(null);
  const [showConfirmJoinModal, setShowConfirmJoinModal] = useState(false);
  const [candidateToJoin, setCandidateToJoin] = useState<OnboardingCandidate | null>(null);

  // Success Feedback
  const [joinedSuccessNotice, setJoinedSuccessNotice] = useState<{
    candidateName: string;
    empNo: string;
    designation: string;
  } | null>(null);
  const [generalToast, setGeneralToast] = useState<{ message: string; isError?: boolean } | null>(null);
  const [candidateToDelete, setCandidateToDelete] = useState<{ id: string; candidateName: string } | null>(null);

  // Form states for Add Candidate
  const [newCandidateForm, setNewCandidateForm] = useState({
    candidateName: '',
    email: '',
    phone: '',
    nationality: 'Resident',
    qidNumber: '',
    passportNo: '',
    hasNOC: true,
    jobTitle: 'Site Specialist',
    designation: 'Site Specialist',
    department: departments[0]?.name || 'Operations Division',
    project: projects[0]?.name || 'Lusail Marina Infrastructure Phase 2',
    category: 'Staff' as const,
    workLocation: 'Lusail Marina, Doha, Qatar',
    stage: 'Interview Scheduled' as OnboardingStage,
    source: 'Indeed Qatar',
    interviewDate: new Date().toISOString().split('T')[0],
    interviewTime: '10:00 AM',
    interviewerName: 'Authorized Signatory',
    interviewerRole: 'HR Manager',
    basicSalary: 4500,
    housingAllowance: 1500,
    transportAllowance: 750,
    foodAllowance: 0,
    grossSalary: 6750,
    proposedJoiningDate: '2026-10-15',
    probationMonths: 6,
    requisitionId: '',
    requisitionNo: ''
  });

  // Form states for Interview Edit
  const [interviewForm, setInterviewForm] = useState({
    interviewDate: '',
    interviewTime: '10:00 AM',
    interviewerName: '',
    interviewerRole: 'HR & Technical Evaluator',
    interviewRating: 4,
    interviewFeedback: '',
    interviewPassed: true
  });

  // KPI Metrics
  const totalOnboarding = onboardingCandidates.length;
  const inInterviewCount = onboardingCandidates.filter(c => c.stage === 'Interview Scheduled' || c.stage === 'Interview Cleared').length;
  const inOfferCount = onboardingCandidates.filter(c => c.stage === 'Offer Letter Issued').length;
  const inClearancesCount = onboardingCandidates.filter(c => c.stage === 'Offer Accepted' || c.stage === 'Pre-Joining Clearances').length;
  const readyToJoinCount = onboardingCandidates.filter(c => c.stage === 'Ready to Join').length;
  const joinedCount = onboardingCandidates.filter(c => c.stage === 'Joined').length;

  // Filtered List
  const filteredCandidates = onboardingCandidates.filter(c => {
    const matchesSearch = 
      c.candidateName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.designation.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.department.toLowerCase().includes(searchTerm.toLowerCase()) ||
      c.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (c.assignedEmpNo && c.assignedEmpNo.includes(searchTerm));
    const matchesStage = filterStage === 'All' || c.stage === filterStage;
    const matchesDept = filterDept === 'All' || c.department === filterDept;
    return matchesSearch && matchesStage && matchesDept;
  });

  const triggerToast = (msg: string, isError = false) => {
    setGeneralToast({ message: msg, isError });
    setTimeout(() => setGeneralToast(null), isError ? 6000 : 4000);
  };

  // Open Offer Modal
  const handleOpenOfferModal = (candidate: OnboardingCandidate) => {
    if (candidate.requisitionId) {
      const check = canProceedCandidateOfferOrJoining(candidate.requisitionId, 'offer');
      if (!check.allowed) {
        triggerToast(check.message, true);
        return;
      }
    }
    setSelectedCandidateForOffer(candidate);
  };

  // Handle Offer Issue from modal
  const handleIssueOfferFromModal = (candidateId: string, offerDetails: Partial<OnboardingCandidate>) => {
    updateOnboardingCandidate(candidateId, offerDetails);
    triggerToast(`Official Offer Letter Ref: ${offerDetails.offerLetterRefNo} issued to candidate!`);
  };

  // Open Interview Modal
  const handleOpenInterviewModal = (candidate: OnboardingCandidate) => {
    setCandidateToInterview(candidate);
    setInterviewForm({
      interviewDate: candidate.interviewDate || new Date().toISOString().split('T')[0],
      interviewTime: candidate.interviewTime || '10:00 AM',
      interviewerName: candidate.interviewerName || 'Authorized Signatory',
      interviewerRole: candidate.interviewerRole || 'HR Manager',
      interviewRating: candidate.interviewRating || 4,
      interviewFeedback: candidate.interviewFeedback || '',
      interviewPassed: candidate.interviewPassed !== false
    });
    setShowInterviewModal(true);
  };

  const handleSaveInterview = (e: React.FormEvent) => {
    e.preventDefault();
    if (!candidateToInterview) return;

    const nextStage: OnboardingStage = interviewForm.interviewPassed 
      ? 'Interview Cleared' 
      : 'Interview Scheduled';

    updateOnboardingCandidate(candidateToInterview.id, {
      interviewDate: interviewForm.interviewDate,
      interviewTime: interviewForm.interviewTime,
      interviewerName: interviewForm.interviewerName,
      interviewerRole: interviewForm.interviewerRole,
      interviewRating: interviewForm.interviewRating,
      interviewFeedback: interviewForm.interviewFeedback,
      interviewPassed: interviewForm.interviewPassed,
      stage: nextStage
    });

    triggerToast(`Interview feedback recorded for ${candidateToInterview.candidateName}. Advanced to: ${nextStage}`);
    setShowInterviewModal(false);
  };

  // Initiate Confirmation Modal for Joining
  const handleInitiateJoining = (candidate: OnboardingCandidate) => {
    setCandidateToJoin(candidate);
    setShowConfirmJoinModal(true);
  };

  // Execute Mark as Joined (Auto-Generates Emp No and Transfers to Directory)
  const handleExecuteMarkAsJoined = () => {
    if (!candidateToJoin) return;

    const result = markCandidateAsJoined(candidateToJoin.id);
    if (result.success && result.employee) {
      setJoinedSuccessNotice({
        candidateName: result.employee.name,
        empNo: result.employee.empNo,
        designation: result.employee.designation
      });
      setShowConfirmJoinModal(false);
      setCandidateToJoin(null);
      setTimeout(() => setJoinedSuccessNotice(null), 8000);
    } else {
      setShowConfirmJoinModal(false);
      triggerToast(result.message, true);
    }
  };

  // Add Candidate Submit
  const handleSaveNewCandidate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCandidateForm.candidateName.trim()) return;

    const gross = Number(newCandidateForm.basicSalary) + Number(newCandidateForm.housingAllowance) + Number(newCandidateForm.transportAllowance) + Number(newCandidateForm.foodAllowance);

    const created = addOnboardingCandidate({
      ...newCandidateForm,
      requisitionId: newCandidateForm.requisitionId || undefined,
      requisitionNo: newCandidateForm.requisitionNo || undefined,
      grossSalary: gross,
      offerStatus: 'Draft'
    });

    triggerToast(`Candidate ${created.candidateName} added to Onboarding Pipeline!`);
    setShowAddCandidateModal(false);
    // Reset form
    setNewCandidateForm({
      candidateName: '',
      email: '',
      phone: '',
      nationality: 'Resident',
      qidNumber: '',
      passportNo: '',
      hasNOC: true,
      jobTitle: 'Site Specialist',
      designation: 'Site Specialist',
      department: departments[0]?.name || 'Operations Division',
      project: projects[0]?.name || 'Lusail Marina Infrastructure Phase 2',
      category: 'Staff',
      workLocation: 'Lusail Marina, Doha, Qatar',
      stage: 'Interview Scheduled',
      source: 'Indeed Qatar',
      interviewDate: new Date().toISOString().split('T')[0],
      interviewTime: '10:00 AM',
      interviewerName: 'Authorized Signatory',
      interviewerRole: 'HR Manager',
      basicSalary: 4500,
      housingAllowance: 1500,
      transportAllowance: 750,
      foodAllowance: 0,
      grossSalary: 6750,
      proposedJoiningDate: '2026-10-15',
      probationMonths: 6,
      requisitionId: '',
      requisitionNo: ''
    });
  };

  // Stages definition for Kanban Pipeline
  const pipelineStages: {
    key: OnboardingStage;
    label: string;
    sublabel: string;
    badgeColor: string;
    accentBorder: string;
  }[] = [
    {
      key: 'Interview Scheduled',
      label: '1. Interview Stage',
      sublabel: 'Technical & HR Assessment',
      badgeColor: 'bg-blue-500/10 text-blue-400 border-blue-500/30',
      accentBorder: 'border-t-blue-500'
    },
    {
      key: 'Interview Cleared',
      label: '2. Candidate Selected',
      sublabel: 'Interview Passed • Ready for Offer',
      badgeColor: 'bg-indigo-500/10 text-indigo-400 border-indigo-500/30',
      accentBorder: 'border-t-indigo-500'
    },
    {
      key: 'Offer Letter Issued',
      label: '3. Offer Letter Issued',
      sublabel: 'Official Appointment Issued',
      badgeColor: 'bg-amber-500/10 text-amber-400 border-amber-500/30',
      accentBorder: 'border-t-amber-500'
    },
    {
      key: 'Pre-Joining Clearances',
      label: '4. Clearances & Visas',
      sublabel: 'NOC / GAMCA / Labour Contract',
      badgeColor: 'bg-purple-500/10 text-purple-400 border-purple-500/30',
      accentBorder: 'border-t-purple-500'
    },
    {
      key: 'Ready to Join',
      label: '5. Ready to Join',
      sublabel: 'Joining Date Confirmed',
      badgeColor: 'bg-teal-500/10 text-teal-400 border-teal-500/30',
      accentBorder: 'border-t-teal-500'
    },
    {
      key: 'Joined',
      label: '6. Joined & In Directory',
      sublabel: 'Auto Emp # Assigned',
      badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30',
      accentBorder: 'border-t-emerald-500'
    }
  ];

  const nextAutoEmpNo = getNextEmployeeNumber();

  return (
    <div className="space-y-6">
      
      {/* Celebration Banner on Mark as Joined */}
      {joinedSuccessNotice && (
        <div className="p-5 bg-gradient-to-r from-emerald-950 via-slate-900 to-emerald-950 border-2 border-emerald-500 rounded-2xl shadow-2xl flex flex-col sm:flex-row items-center justify-between gap-4 animate-fade-in relative overflow-hidden">
          <div className="flex items-center space-x-4 z-10">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400 flex items-center justify-center text-emerald-400 shrink-0">
              <Sparkles className="w-6 h-6 animate-bounce" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-500 text-slate-950">
                  NEW EMPLOYEE JOINED
                </span>
                <span className="font-mono text-sm font-extrabold text-emerald-300">
                  Employee Number: #{joinedSuccessNotice.empNo}
                </span>
              </div>
              <h3 className="text-base font-bold text-white mt-1">
                {joinedSuccessNotice.candidateName} successfully transferred to Employee Directory!
              </h3>
              <p className="text-xs text-slate-300">
                Position: <strong>{joinedSuccessNotice.designation}</strong> • Status set to Probation • Contract & QID linked in Document Vault.
              </p>
            </div>
          </div>

          <button
            onClick={() => setJoinedSuccessNotice(null)}
            className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl text-xs shrink-0 shadow transition"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* General Toast */}
      {generalToast && (
        <div className={`p-4 rounded-xl text-xs flex items-center justify-between shadow-xl border ${
          generalToast.isError
            ? 'bg-rose-950/90 border-rose-500/60 text-rose-200'
            : 'bg-slate-900 border-cyan-500/50 text-cyan-200'
        }`}>
          <div className="flex items-center space-x-2">
            {generalToast.isError ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-cyan-400 shrink-0" />
            )}
            <span>{generalToast.message}</span>
          </div>
          <button onClick={() => setGeneralToast(null)} className={generalToast.isError ? 'text-rose-300 hover:text-white' : 'text-cyan-400 hover:text-white'}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Streamlined Onboarding Header & 6-Stage Summary Strip */}
      <div className="p-4 sm:p-5 bg-slate-900 border border-slate-800 rounded-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">
              Employee Onboarding Flow &amp; Appointment Engine
            </h2>
            <p className="text-xs text-slate-400 mt-0.5 max-w-3xl">
              Steer local &amp; transfer candidates from interview through offer letter issuance to final joining. Next auto-allocated Employee Number:{' '}
              <strong className="text-cyan-400 font-mono tabular-nums">#{nextAutoEmpNo}</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setShowAddCandidateModal(true)}
              className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs rounded-lg transition flex items-center gap-2 whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4" />
              <span>Add Candidate to Onboarding</span>
            </button>
          </div>
        </div>

        {/* Multi-Step Journey Visual Stepper */}
        <div className="pt-4 border-t border-slate-800 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
          <div className="p-2.5 bg-slate-950/60 rounded-lg border border-slate-800 text-center">
            <div className="text-[10px] text-slate-500 font-mono uppercase">Stage 1</div>
            <div className="font-semibold text-blue-400 mt-0.5">Interview</div>
            <div className="text-[11px] text-slate-400 tabular-nums">{inInterviewCount} candidates</div>
          </div>

          <div className="p-2.5 bg-slate-950/60 rounded-lg border border-slate-800 text-center">
            <div className="text-[10px] text-slate-500 font-mono uppercase">Stage 2</div>
            <div className="font-semibold text-indigo-400 mt-0.5">Selection</div>
            <div className="text-[11px] text-slate-400">Cleared</div>
          </div>

          <div className="p-2.5 bg-slate-950/60 rounded-lg border border-slate-800 text-center">
            <div className="text-[10px] text-slate-500 font-mono uppercase">Stage 3</div>
            <div className="font-semibold text-amber-400 mt-0.5">Offer Letter</div>
            <div className="text-[11px] text-slate-400 tabular-nums">{inOfferCount} issued</div>
          </div>

          <div className="p-2.5 bg-slate-950/60 rounded-lg border border-slate-800 text-center">
            <div className="text-[10px] text-slate-500 font-mono uppercase">Stage 4</div>
            <div className="font-semibold text-purple-400 mt-0.5">Clearances</div>
            <div className="text-[11px] text-slate-400 tabular-nums">{inClearancesCount} active</div>
          </div>

          <div className="p-2.5 bg-slate-950/60 rounded-lg border border-slate-800 text-center">
            <div className="text-[10px] text-slate-500 font-mono uppercase">Stage 5</div>
            <div className="font-semibold text-teal-400 mt-0.5">Ready to Join</div>
            <div className="text-[11px] text-teal-300 font-semibold tabular-nums">{readyToJoinCount} ready</div>
          </div>

          <div className="p-2.5 bg-emerald-950/30 rounded-lg border border-emerald-500/30 text-center">
            <div className="text-[10px] text-emerald-400 font-mono uppercase">Stage 6</div>
            <div className="font-semibold text-emerald-300 mt-0.5">Transferred</div>
            <div className="text-[11px] text-emerald-400 font-semibold tabular-nums">{joinedCount} joined</div>
          </div>
        </div>
      </div>

      {/* Filter & Layout Bar */}
      <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
          {/* Search */}
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search candidate name, role, department..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-1.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>

          {/* Filter Stage */}
          <div className="flex items-center space-x-1.5">
            <span className="text-slate-400">Stage:</span>
            <select
              value={filterStage}
              onChange={e => setFilterStage(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              <option value="All">All Stages ({totalOnboarding})</option>
              <option value="Interview Scheduled">Interview Scheduled</option>
              <option value="Interview Cleared">Interview Cleared</option>
              <option value="Offer Letter Issued">Offer Letter Issued</option>
              <option value="Offer Accepted">Offer Accepted</option>
              <option value="Pre-Joining Clearances">Pre-Joining Clearances</option>
              <option value="Ready to Join">Ready to Join</option>
              <option value="Joined">Joined (Directory Transferred)</option>
            </select>
          </div>

          {/* Filter Dept */}
          <div className="flex items-center space-x-1.5">
            <span className="text-slate-400">Dept:</span>
            <select
              value={filterDept}
              onChange={e => setFilterDept(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-cyan-500"
            >
              <option value="All">All Departments</option>
              {departments.map(d => (
                <option key={d.id} value={d.name}>{d.name}</option>
              ))}
            </select>
          </div>
        </div>

        {/* View Toggle */}
        <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-lg border border-slate-800">
          <button
            onClick={() => setViewLayout('pipeline')}
            className={`px-3 py-1 rounded text-xs transition ${
              viewLayout === 'pipeline' 
                ? 'bg-cyan-600 text-white font-semibold' 
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Kanban Stages
          </button>
          <button
            onClick={() => setViewLayout('table')}
            className={`px-3 py-1 rounded text-xs transition ${
              viewLayout === 'table' 
                ? 'bg-cyan-600 text-white font-semibold' 
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Full Table
          </button>
        </div>
      </div>

      {/* PIPELINE VIEW (Kanban Multi-Stage Flow) */}
      {viewLayout === 'pipeline' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {pipelineStages.map(stageObj => {
            const stageCandidates = filteredCandidates.filter(c => {
              if (stageObj.key === 'Pre-Joining Clearances') {
                return c.stage === 'Pre-Joining Clearances' || c.stage === 'Offer Accepted';
              }
              return c.stage === stageObj.key;
            });

            return (
              <div 
                key={stageObj.key}
                className={`bg-slate-900/90 border border-slate-800 rounded-2xl overflow-hidden flex flex-col shadow-lg border-t-4 ${stageObj.accentBorder}`}
              >
                {/* Stage Header */}
                <div className="p-4 border-b border-slate-800 bg-slate-950/60 flex items-center justify-between">
                  <div>
                    <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                      {stageObj.label}
                    </h3>
                    <p className="text-[10px] text-slate-400">{stageObj.sublabel}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-xs font-mono font-bold border ${stageObj.badgeColor}`}>
                    {stageCandidates.length}
                  </span>
                </div>

                {/* Candidate Cards List */}
                <div className="p-3.5 space-y-3.5 flex-1 min-h-[300px] overflow-y-auto max-h-[680px]">
                  {stageCandidates.length === 0 ? (
                    <div className="h-36 flex flex-col items-center justify-center text-center p-4 border border-dashed border-slate-800 rounded-xl text-slate-500 text-xs">
                      <span>No candidates in this stage</span>
                    </div>
                  ) : (
                    stageCandidates.map(c => (
                      <div 
                        key={c.id}
                        className="p-4 bg-slate-950 border border-slate-800 hover:border-cyan-500/50 rounded-xl shadow-md transition space-y-3 group"
                      >
                        {/* Candidate Top */}
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-bold text-white group-hover:text-cyan-300 transition">
                              {c.candidateName}
                            </h4>
                            <p className="text-xs text-slate-300 font-medium mt-0.5">{c.designation}</p>
                            <p className="text-[10px] text-slate-500">{c.department}</p>
                            {c.requisitionNo && (
                              <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 font-mono text-[9px]">
                                MRF: {c.requisitionNo}
                              </span>
                            )}
                          </div>
                          
                          {c.stage === 'Joined' && c.assignedEmpNo && (
                            <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 rounded-full font-mono text-[10px] font-bold">
                              Emp #{c.assignedEmpNo}
                            </span>
                          )}

                          {c.hasNOC && c.stage !== 'Joined' && (
                            <span className="px-1.5 py-0.5 bg-cyan-950 text-cyan-300 border border-cyan-800 rounded text-[9px] font-mono">
                              NOC Verified
                            </span>
                          )}
                        </div>

                        {/* Remuneration & Project */}
                        <div className="p-2 bg-slate-900/80 rounded-lg text-[11px] grid grid-cols-2 gap-1.5 border border-slate-800/80">
                          <div>
                            <span className="text-slate-400 block text-[9px]">Project:</span>
                            <span className="text-slate-200 font-medium truncate block">{c.project}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block text-[9px]">Gross Salary:</span>
                            <span className="text-amber-300 font-mono font-bold">
                              {canViewFinancial ? (c.grossSalary?.toLocaleString() || (c.basicSalary + c.housingAllowance + c.transportAllowance)) + ' QAR' : 'Confidential'}
                            </span>
                          </div>
                        </div>

                        {/* Interview Details if in Interview Stage */}
                        {(c.stage === 'Interview Scheduled' || c.stage === 'Interview Cleared') && (
                          <div className="p-2 bg-blue-950/30 border border-blue-500/20 rounded-lg text-[10px] text-slate-300 space-y-1">
                            <div className="flex items-center justify-between text-blue-300 font-medium">
                              <span>Interview: {c.interviewDate} {c.interviewTime}</span>
                              {c.interviewRating && (
                                <span className="flex items-center text-amber-400">
                                  <Star className="w-3 h-3 fill-current" /> {c.interviewRating}/5
                                </span>
                              )}
                            </div>
                            <p className="text-slate-400 text-[10px]">Interviewer: {c.interviewerName}</p>
                            {c.interviewFeedback && (
                              <p className="text-slate-300 italic text-[10px] line-clamp-2">"{c.interviewFeedback}"</p>
                            )}
                          </div>
                        )}

                        {/* Offer Letter Badge if Issued */}
                        {c.offerLetterRefNo && (c.stage === 'Offer Letter Issued' || c.stage === 'Offer Accepted' || c.stage === 'Pre-Joining Clearances' || c.stage === 'Ready to Join') && (
                          <div className="p-2 bg-amber-950/20 border border-amber-500/20 rounded-lg text-[10px] flex items-center justify-between">
                            <div>
                              <span className="text-slate-400 block text-[9px]">Offer Letter:</span>
                              <span className="font-mono text-amber-300 font-bold">{c.offerLetterRefNo}</span>
                            </div>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                              c.offerStatus === 'Accepted' ? 'bg-emerald-950 text-emerald-300 border border-emerald-800' : 'bg-amber-950 text-amber-300 border border-amber-800'
                            }`}>
                              {c.offerStatus === 'Accepted' ? 'Offer Accepted' : 'Offer Issued'}
                            </span>
                          </div>
                        )}

                        {/* Pre-joining Checkpoints */}
                        {(c.stage === 'Offer Accepted' || c.stage === 'Pre-Joining Clearances' || c.stage === 'Ready to Join') && (
                          <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                            <div className="flex items-center gap-1 text-slate-400">
                              <span className={`w-2 h-2 rounded-full ${c.gamcaMedicalStatus === 'Fit' || c.gamcaMedicalStatus === 'Exempt (Local)' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                              <span>Medical: {c.gamcaMedicalStatus || 'Fit'}</span>
                            </div>
                            <div className="flex items-center gap-1 text-slate-400">
                              <span className={`w-2 h-2 rounded-full ${c.moiVisaStatus === 'NOC Transferred' || c.moiVisaStatus === 'Approved' ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                              <span>Visa: {c.moiVisaStatus || 'Pending'}</span>
                            </div>
                          </div>
                        )}

                        {/* Contextual Actions by Stage */}
                        <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                          
                          {/* 1. Interview Actions */}
                          {c.stage === 'Interview Scheduled' && (
                            <>
                              <button
                                onClick={() => handleOpenInterviewModal(c)}
                                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-[11px] font-medium transition flex items-center gap-1"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-blue-400" />
                                <span>Record Interview</span>
                              </button>

                              <button
                                onClick={() => {
                                  updateOnboardingCandidate(c.id, { stage: 'Interview Cleared', interviewPassed: true });
                                  triggerToast(`Interview cleared for ${c.candidateName}! Advanced to Selection.`);
                                }}
                                className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-[11px] font-semibold transition flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Clear Interview</span>
                              </button>
                            </>
                          )}

                          {/* 2. Selection / Cleared -> Generate Offer Letter */}
                          {c.stage === 'Interview Cleared' && (
                            <button
                              onClick={() => handleOpenOfferModal(c)}
                              className="w-full py-1.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold rounded-lg text-xs transition flex items-center justify-center gap-1.5 shadow"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Generate & Issue Offer Letter</span>
                            </button>
                          )}

                          {/* 3. Offer Letter Issued -> View/Print or Mark Accepted */}
                          {c.stage === 'Offer Letter Issued' && (
                            <>
                              <button
                                onClick={() => handleOpenOfferModal(c)}
                                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-lg text-[11px] font-medium transition flex items-center gap-1"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>View / Print Offer</span>
                              </button>

                              <button
                                onClick={() => {
                                  updateOnboardingCandidate(c.id, { stage: 'Offer Accepted', offerStatus: 'Accepted' });
                                  triggerToast(`Candidate ${c.candidateName} accepted offer! Advanced to Pre-Joining Clearances.`);
                                }}
                                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[11px] font-semibold transition flex items-center gap-1"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>Candidate Accepted</span>
                              </button>
                            </>
                          )}

                          {/* 4. Pre-Joining Clearances -> Move to Ready to Join */}
                          {(c.stage === 'Offer Accepted' || c.stage === 'Pre-Joining Clearances') && (
                            <>
                              <button
                                onClick={() => handleOpenOfferModal(c)}
                                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-[11px] transition"
                              >
                                View Offer
                              </button>

                              <button
                                onClick={() => {
                                  updateOnboardingCandidate(c.id, { 
                                    stage: 'Ready to Join',
                                    gamcaMedicalStatus: 'Fit',
                                    moiVisaStatus: 'NOC Transferred',
                                    labourContractSigned: true 
                                  });
                                  triggerToast(`All clearances finalized for ${c.candidateName}! Marked as Ready to Join.`);
                                }}
                                className="px-3 py-1 bg-teal-600 hover:bg-teal-500 text-white rounded-lg text-[11px] font-semibold transition flex items-center gap-1 shadow"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Mark Ready to Join</span>
                              </button>
                            </>
                          )}

                          {/* 5. Ready to Join -> MARK AS JOINED (Auto-Generates Emp No & Transfers to Directory) */}
                          {c.stage === 'Ready to Join' && (
                            <button
                              onClick={() => handleInitiateJoining(c)}
                              className="w-full py-2 bg-gradient-to-r from-emerald-500 via-teal-500 to-emerald-600 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-extrabold rounded-lg text-xs transition flex items-center justify-center gap-1.5 shadow-lg shadow-emerald-950/60"
                            >
                              <Sparkles className="w-4 h-4 animate-spin" />
                              <span>Mark as Joined (Auto-Generate Emp #{nextAutoEmpNo})</span>
                            </button>
                          )}

                          {/* 6. Joined -> In Directory */}
                          {c.stage === 'Joined' && (
                            <div className="w-full flex items-center justify-between text-[11px] text-emerald-400">
                              <span className="flex items-center gap-1">
                                <CheckCircle2 className="w-3.5 h-3.5" /> Transferred to Employee Directory
                              </span>
                              <span className="font-mono font-bold text-white bg-slate-900 px-2 py-0.5 rounded border border-slate-700">
                                #{c.assignedEmpNo}
                              </span>
                            </div>
                          )}
                        </div>

                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* TABLE VIEW (Data Table Layout) */}
      {viewLayout === 'table' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-xl">
          <div className="overflow-x-auto text-xs">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-slate-950 border-b border-slate-800 text-slate-300 font-semibold text-left">
                  <th className="py-3 px-3">#</th>
                  <th className="py-3 px-3">Candidate / Role</th>
                  <th className="py-3 px-3">Department & Project</th>
                  <th className="py-3 px-3">Stage</th>
                  <th className="py-3 px-3 text-right">Gross (QAR)</th>
                  <th className="py-3 px-3">Interview / Rating</th>
                  <th className="py-3 px-3">Offer Ref</th>
                  <th className="py-3 px-3 text-center">Emp #</th>
                  <th className="py-3 px-3 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredCandidates.map((c, idx) => (
                  <tr key={c.id} className="hover:bg-slate-800/30 transition">
                    <td className="py-2.5 px-3 text-slate-500 font-mono">{idx + 1}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-white">{c.candidateName}</div>
                      <div className="text-[11px] text-slate-400">{c.designation} • {c.nationality}</div>
                      {c.requisitionNo && (
                        <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/20 font-mono text-[9px]">
                          {c.requisitionNo}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="text-slate-200">{c.department}</div>
                      <div className="text-[10px] text-slate-500">{c.project}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        c.stage === 'Joined' ? 'bg-emerald-950 text-emerald-300 border-emerald-800' :
                        c.stage === 'Ready to Join' ? 'bg-teal-950 text-teal-300 border-teal-800' :
                        c.stage === 'Offer Letter Issued' ? 'bg-amber-950 text-amber-300 border-amber-800' :
                        c.stage === 'Interview Cleared' ? 'bg-indigo-950 text-indigo-300 border-indigo-800' :
                        'bg-blue-950 text-blue-300 border-blue-800'
                      }`}>
                        {c.stage}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-300">
                      {canViewFinancial ? (c.grossSalary?.toLocaleString() ?? '—') : 'Confidential'}
                    </td>
                    <td className="py-2.5 px-3">
                      {c.interviewDate ? (
                        <div className="text-[11px]">
                          <span>{c.interviewDate}</span>
                          {c.interviewRating && (
                            <span className="text-amber-400 ml-1">★ {c.interviewRating}/5</span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-cyan-300">
                      {c.offerLetterRefNo || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {c.assignedEmpNo ? (
                        <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 rounded-full font-mono font-bold text-[11px]">
                          #{c.assignedEmpNo}
                        </span>
                      ) : (
                        <span className="text-slate-600 text-[10px]">Pending</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      <div className="flex items-center justify-center space-x-1.5">
                        {c.stage !== 'Joined' && (
                          <button
                            onClick={() => handleOpenOfferModal(c)}
                            className="p-1 text-amber-400 hover:text-amber-300 rounded hover:bg-slate-800 transition"
                            title="Issue or edit offer letter"
                          >
                            <FileText className="w-4 h-4" />
                          </button>
                        )}

                        {c.stage === 'Ready to Join' && (
                          <button
                            onClick={() => handleInitiateJoining(c)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-[11px] font-bold shadow transition flex items-center gap-1"
                            title="Mark as Joined (Transfer to Directory)"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Mark Joined</span>
                          </button>
                        )}

                        {c.stage === 'Interview Scheduled' && (
                          <button
                            onClick={() => handleOpenInterviewModal(c)}
                            className="p-1 text-blue-400 hover:text-blue-300 rounded hover:bg-slate-800 transition"
                            title="Record interview feedback"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                        )}

                        <button
                          onClick={() => setCandidateToDelete({ id: c.id, candidateName: c.candidateName })}
                          className="p-1 text-rose-500 hover:text-rose-400 rounded hover:bg-slate-800 transition"
                          title="Delete candidate"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Offer Letter Issuance Modal */}
      {selectedCandidateForOffer && (
        <OfferLetterIssuanceModal
          isOpen={!!selectedCandidateForOffer}
          onClose={() => setSelectedCandidateForOffer(null)}
          candidate={selectedCandidateForOffer}
          onUpdateCandidate={updateOnboardingCandidate}
          onIssueOffer={handleIssueOfferFromModal}
        />
      )}

      {/* Interview Feedback Modal */}
      {showInterviewModal && candidateToInterview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-800 bg-slate-950 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Edit3 className="w-4 h-4 text-blue-400" />
                Record Interview Evaluation: {candidateToInterview.candidateName}
              </h3>
              <button onClick={() => setShowInterviewModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveInterview} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Interview Date</label>
                  <input
                    type="date"
                    value={interviewForm.interviewDate || ''}
                    onChange={e => setInterviewForm({ ...interviewForm, interviewDate: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                    required
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Interview Time</label>
                  <input
                    type="text"
                    value={interviewForm.interviewTime || ''}
                    onChange={e => setInterviewForm({ ...interviewForm, interviewTime: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Interviewer Name & Role</label>
                <input
                  type="text"
                  value={interviewForm.interviewerName || ''}
                  onChange={e => setInterviewForm({ ...interviewForm, interviewerName: e.target.value })}
                  placeholder="e.g. Authorized Signatory (HR Manager)"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  required
                />
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Evaluation Score (1 to 5 Stars)</label>
                <div className="flex items-center space-x-2">
                  {[1, 2, 3, 4, 5].map(star => (
                    <button
                      type="button"
                      key={star}
                      onClick={() => setInterviewForm({ ...interviewForm, interviewRating: star })}
                      className={`p-1.5 rounded transition ${
                        interviewForm.interviewRating >= star ? 'text-amber-400' : 'text-slate-600'
                      }`}
                    >
                      <Star className="w-5 h-5 fill-current" />
                    </button>
                  ))}
                  <span className="text-xs text-amber-300 font-bold ml-2">
                    {interviewForm.interviewRating} / 5 Stars
                  </span>
                </div>
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Technical Assessment & Qualitative Feedback</label>
                <textarea
                  rows={3}
                  value={interviewForm.interviewFeedback || ''}
                  onChange={e => setInterviewForm({ ...interviewForm, interviewFeedback: e.target.value })}
                  placeholder="Candidate showed strong competencies in Ras Laffan safety specs..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-slate-100 placeholder-slate-600 focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-white">Interview Outcome</div>
                  <div className="text-[10px] text-slate-400">Mark whether candidate cleared interview for offer recommendation</div>
                </div>
                <label className="flex items-center space-x-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={interviewForm.interviewPassed}
                    onChange={e => setInterviewForm({ ...interviewForm, interviewPassed: e.target.checked })}
                    className="rounded border-slate-700 bg-slate-900 text-indigo-500"
                  />
                  <span className="text-xs font-bold text-indigo-300">Passed / Selected</span>
                </label>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowInterviewModal(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl shadow"
                >
                  Save Evaluation & Advance
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Marking as Joined */}
      {showConfirmJoinModal && candidateToJoin && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="w-full max-w-md bg-slate-900 border-2 border-emerald-500/70 rounded-2xl shadow-2xl p-6 space-y-4 text-xs">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Confirm Employee Joining</h3>
                <p className="text-xs text-slate-400">Auto-Generate Employee Number & Transfer</p>
              </div>
            </div>

            <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
              <div className="flex justify-between items-center pb-2 border-b border-slate-800">
                <span className="text-slate-400">Candidate Name:</span>
                <span className="font-bold text-white">{candidateToJoin.candidateName}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-slate-800">
                <span className="text-slate-400">Designation:</span>
                <span className="text-slate-200">{candidateToJoin.designation}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-slate-800">
                <span className="text-slate-400">Department:</span>
                <span className="text-slate-200">{candidateToJoin.department}</span>
              </div>
              <div className="flex justify-between items-center pb-2 border-b border-slate-800">
                <span className="text-slate-400">Monthly Gross Salary:</span>
                <span className="text-amber-300 font-mono font-bold">
                  {canViewFinancial ? `${candidateToJoin.grossSalary.toLocaleString()} QAR` : 'Confidential (HR / GM / Management)'}
                </span>
              </div>
              <div className="flex justify-between items-center pt-1 text-emerald-300 font-semibold">
                <span>Auto-Allocated Emp No:</span>
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400 font-mono font-bold text-sm">
                  #{nextAutoEmpNo}
                </span>
              </div>
            </div>

            <p className="text-slate-300 text-[11px] leading-relaxed">
              By confirming, <strong>{candidateToJoin.candidateName}</strong> will be immediately transferred to the <strong>Employee Directory</strong> as an active probationary employee with Employee ID <strong>#{nextAutoEmpNo}</strong>, and will be visible across Attendance, Payroll, and Document Vault.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowConfirmJoinModal(false)}
                className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleExecuteMarkAsJoined}
                className="px-5 py-2 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-extrabold rounded-xl shadow-lg flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirm Joining & Transfer</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add New Candidate Modal */}
      {showAddCandidateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
          <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden my-6">
            <div className="p-4 border-b border-slate-800 bg-slate-950 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-cyan-400" />
                Add Candidate to Onboarding Pipeline
              </h3>
              <button onClick={() => setShowAddCandidateModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewCandidate} className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Candidate Full Name *</label>
                  <input
                    type="text"
                    required
                    value={newCandidateForm.candidateName || ''}
                    onChange={e => setNewCandidateForm({ ...newCandidateForm, candidateName: e.target.value })}
                    placeholder="e.g. General Manager"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Nationality</label>
                  <input
                    type="text"
                    value={newCandidateForm.nationality || ''}
                    onChange={e => setNewCandidateForm({ ...newCandidateForm, nationality: e.target.value })}
                    placeholder="e.g. Indian / Resident"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Email Address</label>
                  <input
                    type="email"
                    value={newCandidateForm.email || ''}
                    onChange={e => setNewCandidateForm({ ...newCandidateForm, email: e.target.value })}
                    placeholder="candidate@gmail.com"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Phone Number</label>
                  <input
                    type="text"
                    value={newCandidateForm.phone || ''}
                    onChange={e => setNewCandidateForm({ ...newCandidateForm, phone: e.target.value })}
                    placeholder="+974 5500 0000"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Qatar ID (QID) if resident</label>
                  <input
                    type="text"
                    value={newCandidateForm.qidNumber || ''}
                    onChange={e => setNewCandidateForm({ ...newCandidateForm, qidNumber: e.target.value })}
                    placeholder="29012345678"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Passport Number</label>
                  <input
                    type="text"
                    value={newCandidateForm.passportNo || ''}
                    onChange={e => setNewCandidateForm({ ...newCandidateForm, passportNo: e.target.value })}
                    placeholder="P9012847"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Designation *</label>
                  <input
                    type="text"
                    required
                    value={newCandidateForm.designation || ''}
                    onChange={e => setNewCandidateForm({ ...newCandidateForm, designation: e.target.value, jobTitle: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Department</label>
                  <select
                    value={newCandidateForm.department || ''}
                    onChange={e => setNewCandidateForm({ ...newCandidateForm, department: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  >
                    {departments.map(d => (
                      <option key={d.id} value={d.name}>{d.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Project Assignment</label>
                  <select
                    value={newCandidateForm.project || ''}
                    onChange={e => setNewCandidateForm({ ...newCandidateForm, project: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  >
                    {projects.map(p => (
                      <option key={p.id} value={p.name}>{p.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Salary Breakdown */}
              {canViewFinancial ? (
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
                  <div className="text-xs font-bold text-amber-400">Offered Remuneration (QAR/month)</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="text-slate-400 block text-[10px]">Basic</label>
                      <input
                        type="number"
                        value={newCandidateForm.basicSalary ?? 0}
                        onChange={e => setNewCandidateForm({ ...newCandidateForm, basicSalary: parseFloat(e.target.value) || 0 })}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100 font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-slate-400 block text-[10px]">Housing</label>
                      <input
                        type="number"
                        value={newCandidateForm.housingAllowance ?? 0}
                        onChange={e => setNewCandidateForm({ ...newCandidateForm, housingAllowance: parseFloat(e.target.value) || 0 })}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100 font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-slate-400 block text-[10px]">Transport</label>
                      <input
                        type="number"
                        value={newCandidateForm.transportAllowance ?? 0}
                        onChange={e => setNewCandidateForm({ ...newCandidateForm, transportAllowance: parseFloat(e.target.value) || 0 })}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100 font-bold"
                      />
                    </div>
                    <div>
                      <label className="text-slate-400 block text-[10px]">Food</label>
                      <input
                        type="number"
                        value={newCandidateForm.foodAllowance ?? 0}
                        onChange={e => setNewCandidateForm({ ...newCandidateForm, foodAllowance: parseFloat(e.target.value) || 0 })}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-slate-100 font-bold"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center gap-2 text-xs text-amber-300">
                  <Lock className="w-4 h-4 shrink-0" />
                  <span>Offered remuneration inputs restricted to HR, General Manager, Management &amp; Super Admin.</span>
                </div>
              )}

              {/* Initial Stage */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-400 block mb-1">Starting Stage</label>
                  <select
                    value={newCandidateForm.stage || ''}
                    onChange={e => setNewCandidateForm({ ...newCandidateForm, stage: e.target.value as OnboardingStage })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  >
                    <option value="Interview Scheduled">1. Interview Scheduled</option>
                    <option value="Interview Cleared">2. Interview Cleared (Selected)</option>
                    <option value="Offer Letter Issued">3. Offer Letter Issued</option>
                    <option value="Pre-Joining Clearances">4. Pre-Joining Clearances</option>
                    <option value="Ready to Join">5. Ready to Join</option>
                  </select>
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Proposed Joining Date</label>
                  <input
                    type="date"
                    value={newCandidateForm.proposedJoiningDate || ''}
                    onChange={e => setNewCandidateForm({ ...newCandidateForm, proposedJoiningDate: e.target.value })}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-slate-400 block mb-1">Linked Manpower Requisition (Approved / Open MRF — Optional)</label>
                  <select
                    value={newCandidateForm.requisitionId || ''}
                    onChange={e => {
                      const reqId = e.target.value;
                      const mrf = manpowerRequisitions.find(r => r.id === reqId);
                      setNewCandidateForm(prev => ({
                        ...prev,
                        requisitionId: reqId,
                        requisitionNo: mrf?.requisitionNo || '',
                        designation: mrf ? mrf.jobTitle : prev.designation,
                        jobTitle: mrf ? mrf.jobTitle : prev.jobTitle,
                        department: mrf ? mrf.department : prev.department,
                        project: mrf?.projectName || prev.project
                      }));
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 font-mono"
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

              <div className="pt-3 border-t border-slate-800 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddCandidateModal(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold rounded-xl shadow"
                >
                  Save & Add to Pipeline
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {candidateToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <h3 className="text-sm font-bold text-white">Remove Onboarding Candidate?</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Remove <strong className="text-white">{candidateToDelete.candidateName}</strong> from the onboarding pipeline? This action cannot be undone.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setCandidateToDelete(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteOnboardingCandidate(candidateToDelete.id);
                  triggerToast(`Candidate ${candidateToDelete.candidateName} removed from onboarding pipeline.`);
                  setCandidateToDelete(null);
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold shadow"
              >
                Remove Candidate
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
