import React, { useState } from 'react';
import { 
  ArrowLeft, 
  CheckCircle2, 
  Clock, 
  AlertCircle, 
  FileText, 
  Upload, 
  Printer, 
  Save, 
  ChevronRight, 
  RotateCcw, 
  UserX, 
  UserCheck, 
  ShieldCheck, 
  Calendar, 
  DollarSign, 
  Plane, 
  Building2, 
  Sparkles, 
  ExternalLink, 
  Plus, 
  FileCheck,
  AlertTriangle,
  History,
  FolderOpen,
  Edit3,
  Trash2,
  Lock
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import { 
  RecruitmentCandidate, 
  RecruitmentPipelineStage, 
  RECRUITMENT_PIPELINE_STAGES, 
  CandidateDocumentType,
  canViewSalary
} from '../../types';
import { 
  getStageIndex, 
  validateStageMandatoryFields, 
  checkPassportValidityForVisa, 
  isChecklist100PercentDone, 
  calculateChecklistPercentage, 
  formatDDMMMYYYY 
} from '../../utils/recruitmentHelpers';
import { DEFAULT_COMPANY_NAME_EN } from '../../utils/companyBrandSync';
import { OfferLetterDocument } from './OfferLetterDocument';
import { EditCandidateModal } from './EditCandidateModal';
import { DeleteCandidateModal } from './DeleteCandidateModal';

interface CandidateDetailViewProps {
  candidateId: string;
  onBack: () => void;
  onNavigateToEmployee?: (empId: string) => void;
}

export const CandidateDetailView: React.FC<CandidateDetailViewProps> = ({
  candidateId,
  onBack,
  onNavigateToEmployee
}) => {
  const { 
    recruitmentCandidates, 
    updateRecruitmentCandidate, 
    advanceCandidateStage, 
    revertCandidateStage, 
    exitCandidate, 
    reopenCandidate, 
    addCandidateDocument, 
    completeCandidateJoiningAndTransfer,
    deleteRecruitmentCandidate,
    currentUser,
    currentRole,
    departments,
    projects,
    company
  } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);

  const candidate = recruitmentCandidates.find(c => c.id === candidateId);

  // Active view tab inside candidate details
  const [activeSubTab, setActiveSubTab] = useState<'stage' | 'documents' | 'history'>('stage');
  
  // Modals
  const [showPrintOfferModal, setShowPrintOfferModal] = useState(false);
  const [showRevertModal, setShowRevertModal] = useState(false);
  const [targetRevertStage, setTargetRevertStage] = useState<RecruitmentPipelineStage>('Selected');
  const [revertReason, setRevertReason] = useState('');

  const [showExitModal, setShowExitModal] = useState(false);
  const [exitType, setExitType] = useState<'Rejected' | 'Withdrawn' | 'No-Show'>('Rejected');
  const [exitReason, setExitReason] = useState('');

  const [showEditProfileModal, setShowEditProfileModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const [showUploadDocModal, setShowUploadDocModal] = useState(false);
  const [newDocForm, setNewDocForm] = useState<{
    name: string;
    type: CandidateDocumentType;
    fileUrl: string;
    fileSize: string;
  }>({
    name: '',
    type: 'Other',
    fileUrl: '#',
    fileSize: '1.2 MB'
  });

  // Action Notice Toast
  const [actionNotice, setActionNotice] = useState<{ message: string; isError?: boolean } | null>(null);

  const triggerToast = (message: string, isError = false) => {
    setActionNotice({ message, isError });
    setTimeout(() => setActionNotice(null), 5000);
  };

  if (!candidate) {
    return (
      <div className="p-8 text-center bg-slate-900 border border-slate-800 rounded-2xl space-y-4">
        <AlertCircle className="w-12 h-12 text-amber-400 mx-auto" />
        <h3 className="text-lg font-bold text-white">Candidate Not Found</h3>
        <p className="text-xs text-slate-400">The selected candidate record could not be located in the database.</p>
        <button
          onClick={onBack}
          className="px-4 py-2 bg-slate-800 text-slate-200 rounded-xl text-xs font-semibold hover:bg-slate-700"
        >
          Return to Candidates List
        </button>
      </div>
    );
  }

  const currentStageIdx = getStageIndex(candidate.currentStage);
  const nextStage = currentStageIdx < RECRUITMENT_PIPELINE_STAGES.length - 1 
    ? RECRUITMENT_PIPELINE_STAGES[currentStageIdx + 1] 
    : null;
  const prevStages = RECRUITMENT_PIPELINE_STAGES.slice(0, currentStageIdx);

  // Passport 6-month validity check
  const passportValidity = checkPassportValidityForVisa(candidate.passportExpiry);

  // Advance to Next Stage Handler
  const handleAdvanceStage = () => {
    if (!nextStage) return;
    const res = advanceCandidateStage(candidate.id, nextStage, currentUser?.name);
    if (!res.success) {
      triggerToast(res.message, true);
    } else {
      triggerToast(res.message, false);
    }
  };

  // Revert Stage Handler
  const handleConfirmRevert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!revertReason.trim()) {
      triggerToast('A mandatory reason is required to revert candidate stage.', true);
      return;
    }
    const res = revertCandidateStage(candidate.id, targetRevertStage, revertReason, currentUser?.name);
    if (!res.success) {
      triggerToast(res.message, true);
    } else {
      triggerToast(res.message, false);
      setShowRevertModal(false);
      setRevertReason('');
    }
  };

  // Exit Candidate Handler
  const handleConfirmExit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!exitReason.trim()) {
      triggerToast('A mandatory reason is required to exit a candidate.', true);
      return;
    }
    const res = exitCandidate(candidate.id, exitType, exitReason, currentUser?.name);
    if (!res.success) {
      triggerToast(res.message, true);
    } else {
      triggerToast(res.message, false);
      setShowExitModal(false);
      setExitReason('');
    }
  };

  // Reopen Candidate Handler
  const handleReopen = () => {
    const reason = window.prompt('Enter reason for reopening this candidate into active recruitment pipeline:');
    if (reason && reason.trim()) {
      const res = reopenCandidate(candidate.id, reason, currentUser?.name);
      triggerToast(res.message, !res.success);
    }
  };

  // Upload Document Handler
  const handleSaveUploadedDoc = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDocForm.name.trim()) return;
    addCandidateDocument(candidate.id, {
      type: newDocForm.type,
      name: newDocForm.name,
      fileUrl: newDocForm.fileUrl || '#',
      fileSize: newDocForm.fileSize || '1.0 MB',
      uploadedBy: currentUser?.name || 'Authorized Signatory',
      stageUploaded: candidate.currentStage
    });
    triggerToast(`Document "${newDocForm.name}" attached to candidate profile.`);
    setShowUploadDocModal(false);
    setNewDocForm({ name: '', type: 'Other', fileUrl: '#', fileSize: '1.2 MB' });
  };

  // Complete Joining & Transfer Handler
  const handleCompleteJoining = () => {
    const res = completeCandidateJoiningAndTransfer(candidate.id);
    if (!res.success) {
      triggerToast(res.message, true);
    } else {
      triggerToast(res.message, false);
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Toast Notice Banner */}
      {actionNotice && (
        <div className={`p-4 rounded-xl flex items-center justify-between shadow-xl animate-fade-in ${
          actionNotice.isError 
            ? 'bg-rose-950/90 border border-rose-500/60 text-rose-200' 
            : 'bg-emerald-950/90 border border-emerald-500/60 text-emerald-200'
        }`}>
          <div className="flex items-center space-x-3">
            {actionNotice.isError ? (
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            )}
            <p className="text-xs font-semibold leading-relaxed">{actionNotice.message}</p>
          </div>
          <button 
            onClick={() => setActionNotice(null)} 
            className="text-xs font-bold underline px-2 py-1 ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Breadcrumb & Candidate Summary Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-amber-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          
          {/* Candidate Profile Details */}
          <div className="space-y-3">
            <button
              onClick={onBack}
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white font-medium transition group"
            >
              <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
              <span>Back to Candidate Pipeline</span>
            </button>

            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-extrabold text-white tracking-tight">
                {candidate.candidateName}
              </h1>

              {/* Status Badges */}
              <span className="px-3 py-1 bg-amber-500/15 text-amber-300 border border-amber-500/30 rounded-full font-mono text-xs font-bold flex items-center gap-1.5">
                Stage {currentStageIdx + 1}/8: {candidate.currentStage}
              </span>

              {candidate.requisitionNo && (
                <span className="px-2.5 py-1 bg-cyan-500/10 text-cyan-300 border border-cyan-500/30 rounded-full font-mono text-xs font-semibold">
                  MRF: {candidate.requisitionNo}
                </span>
              )}

              {candidate.exitStatus !== 'Active' ? (
                <span className={`px-3 py-1 rounded-full text-xs font-bold border ${
                  candidate.exitStatus === 'Converted to Employee'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 font-mono'
                    : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                }`}>
                  {candidate.exitStatus}
                  {candidate.convertedEmployeeNo && ` (#${candidate.convertedEmployeeNo})`}
                </span>
              ) : (
                <span className="px-2.5 py-0.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-full text-xs font-medium">
                  Active in Pipeline
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
              <span className="text-slate-200 font-semibold">{candidate.position}</span>
              <span>&bull;</span>
              <span>{candidate.department}</span>
              <span>&bull;</span>
              <span>Passport: <strong className="text-slate-200 font-mono">{candidate.passportNo}</strong> (Exp: {candidate.passportExpiry})</span>
              <span>&bull;</span>
              <span>Nationality: <strong className="text-slate-200">{candidate.nationality}</strong></span>
              <span>&bull;</span>
              <span>Total Remuneration: <strong className="text-amber-300 font-mono">{canViewFinancial ? `QAR ${candidate.totalSalary?.toLocaleString()}` : 'Confidential'}</strong></span>
            </div>
          </div>

            {/* Quick Action Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {/* Edit Candidate Details */}
            <button
              onClick={() => setShowEditProfileModal(true)}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 hover:border-amber-500/50 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow"
              title="Edit candidate personal, contact, position, and remuneration details"
            >
              <Edit3 className="w-4 h-4 text-amber-400" />
              <span>Edit Details</span>
            </button>

            {/* Print Official Offer Letter button */}
            {canViewFinancial && (
              <button
                onClick={() => setShowPrintOfferModal(true)}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition shadow"
                title={`Generate printable official ${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} offer letter`}
              >
                <Printer className="w-4 h-4 text-amber-400" />
                <span>Official Offer Letter</span>
              </button>
            )}

            {/* If Converted: Link to Employee Directory */}
            {candidate.convertedEmployeeId && onNavigateToEmployee && (
              <button
                onClick={() => onNavigateToEmployee(candidate.convertedEmployeeId!)}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition shadow"
              >
                <ExternalLink className="w-4 h-4" />
                <span>View Employee #{candidate.convertedEmployeeNo}</span>
              </button>
            )}

            {/* Exit Option (Available at any stage) */}
            {candidate.exitStatus === 'Active' ? (
              <button
                onClick={() => setShowExitModal(true)}
                className="px-3 py-2 bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 border border-rose-800/80 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
                title="Mark candidate as Rejected, Withdrawn, or No-Show"
              >
                <UserX className="w-4 h-4" />
                <span>Exit Candidate</span>
              </button>
            ) : (
              candidate.exitStatus !== 'Converted to Employee' && (
                <button
                  onClick={handleReopen}
                  className="px-3 py-2 bg-blue-900/60 hover:bg-blue-800 text-blue-200 border border-blue-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Reopen Candidate</span>
                </button>
              )
            )}

            {/* Delete Candidate */}
            <button
              onClick={() => setShowDeleteModal(true)}
              className="px-3 py-2 bg-rose-950/40 hover:bg-rose-900/60 text-rose-300 border border-rose-800/60 hover:border-rose-600 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
              title="Permanently delete candidate"
            >
              <Trash2 className="w-4 h-4 text-rose-400" />
              <span>Delete</span>
            </button>
          </div>

        </div>

        {/* ======================================================================= */}
        {/* PROGRESS BAR OF THE STRICT 8 STAGES */}
        {/* ======================================================================= */}
        <div className="mt-8 pt-6 border-t border-slate-800/80">
          <div className="flex items-center justify-between text-xs font-bold text-slate-400 mb-3">
            <span>STRICT PIPELINE PROGRESSION (Sequential 1 &rarr; 8)</span>
            <span className="font-mono text-amber-300">
              {Math.round(((currentStageIdx + (candidate.isCompleted ? 1 : 0)) / 8) * 100)}% Complete
            </span>
          </div>

          <div className="flex overflow-x-auto pb-2 gap-2 sm:grid sm:grid-cols-4 lg:grid-cols-8 scrollbar-thin">
            {RECRUITMENT_PIPELINE_STAGES.map((stg, idx) => {
              const isPast = idx < currentStageIdx;
              const isCurrent = idx === currentStageIdx;
              const isFuture = idx > currentStageIdx;

              return (
                <div
                  key={stg}
                  className={`min-w-[120px] sm:min-w-0 p-2.5 rounded-xl border flex flex-col justify-between shrink-0 sm:shrink transition-all ${
                    isCurrent
                      ? 'bg-amber-500/15 border-amber-500 text-amber-300 shadow-[0_0_15px_rgba(245,158,11,0.2)]'
                      : isPast
                      ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                      : 'bg-slate-950/40 border-slate-800 text-slate-500'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-mono font-bold">
                      0{idx + 1}
                    </span>
                    {isPast ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    ) : isCurrent ? (
                      <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                    ) : (
                      <Clock className="w-3 h-3 text-slate-600" />
                    )}
                  </div>

                  <p className="text-[11px] font-bold truncate leading-tight">
                    {stg}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Navigation Controls Row */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-800/60">
            {/* Revert to Previous Stage (requires reason) */}
            <div>
              {prevStages.length > 0 && candidate.exitStatus === 'Active' && (
                <button
                  onClick={() => {
                    setTargetRevertStage(prevStages[prevStages.length - 1]);
                    setShowRevertModal(true);
                  }}
                  className="px-3 py-1.5 bg-slate-950 hover:bg-slate-800 text-slate-400 hover:text-white rounded-lg text-xs font-medium border border-slate-800 flex items-center gap-1.5 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                  <span>Go Back a Stage (Requires Reason)</span>
                </button>
              )}
            </div>

            {/* Advance to Next Stage Button */}
            <div className="flex items-center space-x-3">
              {nextStage && candidate.exitStatus === 'Active' && (
                <button
                  onClick={handleAdvanceStage}
                  className="px-5 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-extrabold rounded-xl text-xs flex items-center gap-2 shadow-lg shadow-amber-950/40 transition transform active:scale-95"
                >
                  <span>Advance to Stage {currentStageIdx + 2}: {nextStage}</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              )}

              {/* Complete Joining Button (When on Joining stage) */}
              {candidate.currentStage === 'Joining' && candidate.exitStatus === 'Active' && (
                <button
                  onClick={handleCompleteJoining}
                  disabled={!isChecklist100PercentDone(candidate.joining.checklist)}
                  className={`px-5 py-2 font-extrabold rounded-xl text-xs flex items-center gap-2 shadow-xl transition ${
                    isChecklist100PercentDone(candidate.joining.checklist)
                      ? 'bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 cursor-pointer shadow-emerald-950/60 animate-pulse'
                      : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed opacity-60'
                  }`}
                  title={
                    isChecklist100PercentDone(candidate.joining.checklist)
                      ? '100% verified! Click to auto-generate employee number and transfer to Directory.'
                      : 'Disabled: 100% of checklist must be verified before completing joining.'
                  }
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Complete Joining & Transfer to Directory</span>
                </button>
              )}
            </div>
          </div>
        </div>

      </div>

      {/* Sub-Tab Navigation */}
      <div className="flex items-center gap-2 border-b border-slate-800 overflow-x-auto whitespace-nowrap scrollbar-thin pb-0.5 w-full flex-nowrap">
        <button
          onClick={() => setActiveSubTab('stage')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 shrink-0 transition cursor-pointer ${
            activeSubTab === 'stage'
              ? 'border-amber-400 text-amber-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <FileText className="w-4 h-4 shrink-0" />
          <span className="shrink-0">Stage {currentStageIdx + 1} Form ({candidate.currentStage})</span>
        </button>

        <button
          onClick={() => setActiveSubTab('documents')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 shrink-0 transition cursor-pointer ${
            activeSubTab === 'documents'
              ? 'border-amber-400 text-amber-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <FolderOpen className="w-4 h-4 shrink-0" />
          <span className="shrink-0">Candidate Documents ({candidate.documents.length})</span>
        </button>

        <button
          onClick={() => setActiveSubTab('history')}
          className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 shrink-0 transition cursor-pointer ${
            activeSubTab === 'history'
              ? 'border-amber-400 text-amber-300'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <History className="w-4 h-4 shrink-0" />
          <span className="shrink-0">Audit History Log ({candidate.history.length})</span>
        </button>
      </div>

      {/* ======================================================================= */}
      {/* SUB-TAB 1: CURRENT STAGE FORM */}
      {/* ======================================================================= */}
      {activeSubTab === 'stage' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-6">
          
          {/* Read-Only Notice if Exited or Converted */}
          {candidate.exitStatus !== 'Active' && (
            <div className="p-4 bg-slate-950/80 border border-slate-800 rounded-xl flex items-center justify-between text-xs">
              <div className="flex items-center space-x-3 text-slate-300">
                <AlertCircle className="w-4 h-4 text-amber-400" />
                <span>
                  This candidate record is currently marked as <strong className="text-white">{candidate.exitStatus}</strong>.
                  {candidate.exitReason && ` Reason: "${candidate.exitReason}"`}
                </span>
              </div>
            </div>
          )}

          {/* Render Form Corresponding to Candidate's Current Stage */}
          {candidate.currentStage === 'Selected' && (
            <Stage1SelectedForm
              candidate={candidate}
              updateCandidate={updateRecruitmentCandidate}
              onOpenPrint={() => setShowPrintOfferModal(true)}
            />
          )}

          {candidate.currentStage === 'Offer Letter' && (
            <Stage2OfferLetterForm 
              candidate={candidate} 
              updateCandidate={updateRecruitmentCandidate}
              onOpenPrint={() => setShowPrintOfferModal(true)} 
            />
          )}

          {candidate.currentStage === 'Offer Signed' && (
            <Stage3OfferSignedForm candidate={candidate} updateCandidate={updateRecruitmentCandidate} />
          )}

          {candidate.currentStage === 'Visa' && (
            <Stage4VisaForm 
              candidate={candidate} 
              updateCandidate={updateRecruitmentCandidate} 
              passportValidity={passportValidity}
            />
          )}

          {candidate.currentStage === 'QVC' && (
            <Stage5QvcForm candidate={candidate} updateCandidate={updateRecruitmentCandidate} />
          )}

          {candidate.currentStage === 'Air Ticket' && (
            <Stage6AirTicketForm candidate={candidate} updateCandidate={updateRecruitmentCandidate} />
          )}

          {candidate.currentStage === 'Joining' && (
            <Stage7JoiningForm candidate={candidate} updateCandidate={updateRecruitmentCandidate} />
          )}

          {candidate.currentStage === 'Completed' && (
            <Stage8CompletedView 
              candidate={candidate} 
              onNavigateToEmployee={onNavigateToEmployee}
            />
          )}

        </div>
      )}

      {/* ======================================================================= */}
      {/* SUB-TAB 2: ATTACHED DOCUMENTS VAULT */}
      {/* ======================================================================= */}
      {activeSubTab === 'documents' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-white">Candidate Document Vault</h3>
              <p className="text-xs text-slate-400">Attached files across all 8 pipeline milestones</p>
            </div>
            <button
              onClick={() => setShowUploadDocModal(true)}
              className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs flex items-center gap-1.5 transition"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Attach New Document</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
            {candidate.documents.map(doc => (
              <div
                key={doc.id}
                className="p-4 bg-slate-950 border border-slate-800 hover:border-amber-500/40 rounded-xl space-y-2.5 transition"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center space-x-2.5">
                    <div className="p-2 bg-amber-500/10 text-amber-400 rounded-lg">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-white truncate max-w-[180px]">{doc.name}</h4>
                      <span className="text-[10px] text-slate-400 font-mono">{doc.type}</span>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 bg-slate-900 text-slate-300 text-[10px] rounded font-mono border border-slate-800">
                    {doc.stageUploaded}
                  </span>
                </div>

                <div className="text-[11px] text-slate-400 flex items-center justify-between pt-1 border-t border-slate-900">
                  <span>Uploaded: {doc.uploadedAt}</span>
                  <span className="font-mono text-slate-300">{doc.fileSize || '1.0 MB'}</span>
                </div>
              </div>
            ))}
          </div>

          {candidate.documents.length === 0 && (
            <div className="p-8 text-center text-slate-500 text-xs">
              No documents attached yet. Click "Attach New Document" to upload.
            </div>
          )}
        </div>
      )}

      {/* ======================================================================= */}
      {/* SUB-TAB 3: AUDIT HISTORY LOG */}
      {/* ======================================================================= */}
      {activeSubTab === 'history' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-4">
          <div className="pb-3 border-b border-slate-800">
            <h3 className="text-sm font-bold text-white">Full Audit Trail & Action History</h3>
            <p className="text-xs text-slate-400">Complete immutable record of who changed what, when, and documented reasons</p>
          </div>

          <div className="space-y-4 relative before:absolute before:inset-0 before:left-3.5 before:w-0.5 before:bg-slate-800 pt-2">
            {candidate.history.map(log => (
              <div key={log.id} className="relative pl-8 space-y-1">
                <span className="absolute left-2 top-1.5 w-3 h-3 rounded-full bg-amber-400 border-2 border-slate-900" />
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-white">{log.action}</span>
                    <span className="text-slate-400 font-mono text-[11px]">{log.displayDate}</span>
                  </div>

                  <p className="text-xs text-slate-300 leading-relaxed">{log.details}</p>

                  {log.reason && (
                    <div className="p-2 bg-amber-500/10 border border-amber-500/20 rounded text-[11px] text-amber-200">
                      <strong>Reason: </strong> {log.reason}
                    </div>
                  )}

                  <div className="text-[10px] text-slate-500 flex items-center gap-2 pt-1 border-t border-slate-900">
                    <span>Actor: <strong className="text-slate-400">{log.actor}</strong> ({log.actorRole})</span>
                    {log.fromStage && log.toStage && (
                      <span>&bull; Stage: {log.fromStage} &rarr; {log.toStage}</span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ======================================================================= */}
      {/* MODALS */}
      {/* ======================================================================= */}

      {/* 1. Official Offer Letter Printable Modal */}
      {showPrintOfferModal && (
        <OfferLetterDocument
          candidate={candidate}
          onClose={() => setShowPrintOfferModal(false)}
        />
      )}

      {/* 2. Revert Stage Modal (Requires Reason) */}
      {showRevertModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4 text-xs">
            <div className="flex items-center space-x-3 text-amber-400">
              <RotateCcw className="w-5 h-5" />
              <h3 className="text-base font-bold text-white">Revert Candidate Stage</h3>
            </div>

            <p className="text-slate-300 text-xs">
              Reverting <strong className="text-white">{candidate.candidateName}</strong> from stage <strong>{candidate.currentStage}</strong> back to an earlier stage requires a documented audit reason.
            </p>

            <form onSubmit={handleConfirmRevert} className="space-y-4">
              <div>
                <label className="text-slate-400 block mb-1">Target Prior Stage</label>
                <select
                  value={targetRevertStage}
                  onChange={e => setTargetRevertStage(e.target.value as RecruitmentPipelineStage)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                >
                  {prevStages.map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Audit Reason (Mandatory) *</label>
                <textarea
                  rows={3}
                  required
                  value={revertReason}
                  onChange={e => setRevertReason(e.target.value)}
                  placeholder="e.g. Visa documents required re-submission due to client job title amendment..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRevertModal(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl"
                >
                  Confirm & Revert Stage
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Exit Candidate Modal (Requires Reason, Never Deletes) */}
      {showExitModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="w-full max-w-md bg-slate-900 border border-rose-500/50 rounded-2xl shadow-2xl p-6 space-y-4 text-xs">
            <div className="flex items-center space-x-3 text-rose-400">
              <UserX className="w-5 h-5" />
              <h3 className="text-base font-bold text-white">Exit Candidate from Pipeline</h3>
            </div>

            <p className="text-slate-300 leading-relaxed">
              Mark candidate <strong className="text-white">{candidate.candidateName}</strong> as exited. In accordance with HR governance, records are <strong>never deleted</strong> and remain archived with audit history.
            </p>

            <form onSubmit={handleConfirmExit} className="space-y-4">
              <div>
                <label className="text-slate-400 block mb-1">Exit Classification *</label>
                <select
                  value={exitType}
                  onChange={e => setExitType(e.target.value as any)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                >
                  <option value="Rejected">Rejected (Candidate did not meet criteria / medical / client)</option>
                  <option value="Withdrawn">Withdrawn (Candidate backed out or declined offer)</option>
                  <option value="No-Show">No-Show (Candidate failed to board flight / report to work)</option>
                </select>
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Documented Reason (Mandatory) *</label>
                <textarea
                  rows={3}
                  required
                  value={exitReason}
                  onChange={e => setExitReason(e.target.value)}
                  placeholder="Detail the circumstances, notifications, or failure reasons..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg p-2.5 text-white placeholder-slate-600 focus:outline-none focus:border-rose-400"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowExitModal(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl"
                >
                  Exit Candidate
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. Upload Document Modal */}
      {showUploadDocModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 space-y-4 text-xs">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Upload className="w-4 h-4 text-amber-400" />
              Attach Document to Candidate
            </h3>

            <form onSubmit={handleSaveUploadedDoc} className="space-y-4">
              <div>
                <label className="text-slate-400 block mb-1">Document Name *</label>
                <input
                  type="text"
                  required
                  value={newDocForm.name || ''}
                  onChange={e => setNewDocForm({ ...newDocForm, name: e.target.value })}
                  placeholder="e.g. GAMCA_Medical_Report.pdf"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Document Classification</label>
                <select
                  value={newDocForm.type || 'Other'}
                  onChange={e => setNewDocForm({ ...newDocForm, type: e.target.value as CandidateDocumentType })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                >
                  <option value="CV">CV / Resume</option>
                  <option value="Signed Offer">Signed Offer Letter</option>
                  <option value="Passport Copy">Passport Copy</option>
                  <option value="Visa Copy">Visa Copy</option>
                  <option value="QVC Certificate">QVC Clearance Certificate</option>
                  <option value="Air Ticket">Air Ticket E-Ticket</option>
                  <option value="Educational Certificate">Educational / Trade Certificate</option>
                  <option value="Bank Details">Bank IBAN Document</option>
                  <option value="Photo">Passport Photo</option>
                  <option value="Other">Other Document</option>
                </select>
              </div>

              <div>
                <label className="text-slate-400 block mb-1">File Size / Simulation Note</label>
                <input
                  type="text"
                  value={newDocForm.fileSize || ''}
                  onChange={e => setNewDocForm({ ...newDocForm, fileSize: e.target.value })}
                  placeholder="e.g. 1.5 MB"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowUploadDocModal(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl"
                >
                  Upload & Attach
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {candidate && (
        <EditCandidateModal
          candidate={candidate}
          isOpen={showEditProfileModal}
          onClose={() => setShowEditProfileModal(false)}
          onSuccess={() => triggerToast('Candidate profile updated successfully.')}
        />
      )}

      {/* Delete Candidate Modal */}
      {candidate && (
        <DeleteCandidateModal
          candidate={candidate}
          isOpen={showDeleteModal}
          onClose={() => setShowDeleteModal(false)}
          onConfirm={(candId) => {
            deleteRecruitmentCandidate(candId);
            onBack();
          }}
        />
      )}

    </div>
  );
};

// ============================================================================
// STAGE-SPECIFIC INTERACTIVE FORMS
// ============================================================================

// Stage 1: Selected
const Stage1SelectedForm: React.FC<{
  candidate: RecruitmentCandidate;
  updateCandidate: (id: string, data: Partial<RecruitmentCandidate>, logReason?: string) => void;
  onOpenPrint: () => void;
}> = ({ candidate, updateCandidate, onOpenPrint }) => {
  const { currentRole, currentUser } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);
  const [formData, setFormData] = useState({
    candidateName: candidate.candidateName || '',
    nationality: candidate.nationality || '',
    passportNo: candidate.passportNo || '',
    passportExpiry: candidate.passportExpiry || '',
    dob: candidate.dob || '',
    phone: candidate.phone || '',
    email: candidate.email || '',
    position: candidate.position || '',
    department: candidate.department || '',
    basicSalary: candidate.basicSalary || 0,
    housingAllowance: candidate.housingAllowance || 0,
    transportAllowance: candidate.transportAllowance || 0,
    foodAllowance: candidate.foodAllowance || 0,
    otherAllowance: candidate.otherAllowance || 0,
    totalSalary: candidate.totalSalary || 0
  });

  const handleSalaryChange = (field: string, val: number) => {
    const updated = { ...formData, [field]: val };
    const total = 
      (field === 'basicSalary' ? val : updated.basicSalary) +
      (field === 'housingAllowance' ? val : updated.housingAllowance) +
      (field === 'transportAllowance' ? val : updated.transportAllowance) +
      (field === 'foodAllowance' ? val : updated.foodAllowance) +
      (field === 'otherAllowance' ? val : updated.otherAllowance);
    updated.totalSalary = total;
    setFormData(updated);
  };

  const handleSave = () => {
    updateCandidate(candidate.id, {
      ...formData,
      offerLetter: {
        ...candidate.offerLetter,
        jobTitle: formData.position,
        basicSalary: formData.basicSalary,
        housingAllowance: formData.housingAllowance,
        transportAllowance: formData.transportAllowance,
        foodAllowance: formData.foodAllowance,
        otherAllowance: formData.otherAllowance,
        totalSalaryQAR: formData.totalSalary
      }
    }, 'Updated Stage 1 Selected profile & salary details');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800">
        <div>
          <h3 className="text-sm font-bold text-white">Stage 1: Selected Candidate Information</h3>
          <p className="text-xs text-slate-400">Personal identity, passport dates, position, and remuneration in QAR</p>
        </div>
        <div className="flex items-center gap-2">
          {canViewFinancial && (
            <button
              type="button"
              onClick={onOpenPrint}
              className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-amber-500/30 font-bold rounded-lg text-xs flex items-center gap-1.5 transition"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Issue Official Offer Letter</span>
            </button>
          )}
          <button
            onClick={handleSave}
            className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Changes</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
        <div>
          <label className="text-slate-400 block mb-1">Candidate Full Name *</label>
          <input
            type="text"
            value={formData.candidateName || ''}
            onChange={e => setFormData({ ...formData, candidateName: e.target.value })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Nationality *</label>
          <input
            type="text"
            value={formData.nationality || ''}
            onChange={e => setFormData({ ...formData, nationality: e.target.value })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Date of Birth (DD-MMM-YYYY) *</label>
          <input
            type="text"
            value={formData.dob || ''}
            onChange={e => setFormData({ ...formData, dob: e.target.value })}
            placeholder="e.g. 14-Jul-1988"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Passport Number *</label>
          <input
            type="text"
            value={formData.passportNo || ''}
            onChange={e => setFormData({ ...formData, passportNo: e.target.value })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Passport Expiry Date (DD-MMM-YYYY) *</label>
          <input
            type="text"
            value={formData.passportExpiry || ''}
            onChange={e => setFormData({ ...formData, passportExpiry: e.target.value })}
            placeholder="e.g. 18-Oct-2029"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Contact Phone *</label>
          <input
            type="text"
            value={formData.phone || ''}
            onChange={e => setFormData({ ...formData, phone: e.target.value })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Email Address *</label>
          <input
            type="email"
            value={formData.email || ''}
            onChange={e => setFormData({ ...formData, email: e.target.value })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Position / Job Title *</label>
          <input
            type="text"
            value={formData.position || ''}
            onChange={e => setFormData({ ...formData, position: e.target.value })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-semibold"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Department *</label>
          <input
            type="text"
            value={formData.department || ''}
            onChange={e => setFormData({ ...formData, department: e.target.value })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
          />
        </div>
      </div>

      {/* Remuneration Breakdown in QAR */}
      <div className="pt-4 border-t border-slate-800">
        <h4 className="text-xs font-bold text-amber-300 uppercase tracking-wider mb-3">
          Remuneration Package Breakdown (QAR)
        </h4>
        {canViewFinancial ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
            <div>
              <label className="text-slate-400 block mb-1">Basic Salary (QAR) *</label>
              <input
                type="number"
                min="0"
                value={formData.basicSalary ?? 0}
                onChange={e => handleSalaryChange('basicSalary', parseFloat(e.target.value) || 0)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono font-bold"
              />
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Housing Allowance (QAR)</label>
              <input
                type="number"
                min="0"
                value={formData.housingAllowance ?? 0}
                onChange={e => handleSalaryChange('housingAllowance', parseFloat(e.target.value) || 0)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Transport Allowance (QAR)</label>
              <input
                type="number"
                min="0"
                value={formData.transportAllowance ?? 0}
                onChange={e => handleSalaryChange('transportAllowance', parseFloat(e.target.value) || 0)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Food Allowance (QAR)</label>
              <input
                type="number"
                min="0"
                value={formData.foodAllowance ?? 0}
                onChange={e => handleSalaryChange('foodAllowance', parseFloat(e.target.value) || 0)}
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
              />
            </div>

            <div>
              <label className="text-slate-400 block mb-1">Monthly Total Remuneration</label>
              <div className="w-full bg-slate-950 border border-amber-500/50 rounded-lg px-3 py-2 text-amber-300 font-mono font-extrabold text-sm">
                QAR {formData.totalSalary.toLocaleString()}
              </div>
            </div>
          </div>
        ) : (
          <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center gap-2 text-xs text-amber-300">
            <Lock className="w-4 h-4 shrink-0" />
            <span>Remuneration package breakdown restricted to HR, General Manager, Management &amp; Super Admin.</span>
          </div>
        )}
      </div>
    </div>
  );
};

// Stage 2: Offer Letter
const Stage2OfferLetterForm: React.FC<{
  candidate: RecruitmentCandidate;
  updateCandidate: (id: string, data: Partial<RecruitmentCandidate>, logReason?: string) => void;
  onOpenPrint: () => void;
}> = ({ candidate, updateCandidate, onOpenPrint }) => {
  const { currentRole, currentUser, company } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);
  const { offerLetter } = candidate;
  const [probationMonths, setProbationMonths] = useState(offerLetter.probationMonths || 3);
  const [offerStatus, setOfferStatus] = useState(offerLetter.status || 'Draft');
  const [validityDate, setValidityDate] = useState(offerLetter.validityDate || '15-Oct-2026');
  const [noticePeriodMonths, setNoticePeriodMonths] = useState(offerLetter.noticePeriodMonths || 1);
  const [probationError, setProbationError] = useState<string | null>(null);

  const handleProbationChange = (val: number) => {
    if (val > 6) {
      setProbationError('Qatar Labour Law prohibits probation periods exceeding 6 months. Blocked.');
      setProbationMonths(6);
    } else {
      setProbationError(null);
      setProbationMonths(Math.max(1, val));
    }
  };

  const handleSave = () => {
    updateCandidate(candidate.id, {
      offerLetter: {
        ...offerLetter,
        probationMonths,
        status: offerStatus,
        validityDate,
        noticePeriodMonths,
        issuedAt: offerStatus === 'Issued' ? formatDDMMMYYYY(new Date()) : offerLetter.issuedAt
      }
    }, `Updated Stage 2 Offer Letter settings (Status: ${offerStatus}, Probation: ${probationMonths} mo)`);
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex items-center justify-between pb-3 border-b border-slate-800">
        <div>
          <h3 className="text-sm font-bold text-white">Stage 2: Official Offer Letter Generation</h3>
          <p className="text-slate-400">Generate printable/PDF employment contract formatted to {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} &amp; Qatar Labour Law standards</p>
        </div>
        <div className="flex items-center space-x-2">
          {canViewFinancial && (
            <button
              onClick={onOpenPrint}
              className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg flex items-center gap-1.5 shadow"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>View Printable Offer Letter</span>
            </button>
          )}
          <button
            onClick={handleSave}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-lg"
          >
            Save Settings
          </button>
        </div>
      </div>

      <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl flex items-center justify-between text-amber-200">
        <div className="flex items-center space-x-2">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Notice on Contract: <strong>"Review with legal counsel before use."</strong></span>
        </div>
        <span className="font-mono text-[11px] font-bold">Ref: {offerLetter.refNo}</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="text-slate-400 block mb-1">Offer Letter Status *</label>
          <select
            value={offerStatus || 'Draft'}
            onChange={e => setOfferStatus(e.target.value as any)}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-bold"
          >
            <option value="Draft">Draft (In Preparation)</option>
            <option value="Issued">Issued (Delivered to Candidate)</option>
            <option value="Signed">Signed (Countersigned by Candidate)</option>
            <option value="Rejected">Rejected</option>
            <option value="Expired">Expired</option>
          </select>
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Probation Period (Max 6 Months) *</label>
          <input
            type="number"
            min="1"
            max="6"
            value={probationMonths ?? 3}
            onChange={e => handleProbationChange(parseInt(e.target.value) || 3)}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono font-bold"
          />
          {probationError && (
            <p className="text-[10px] text-rose-400 mt-1 font-semibold">{probationError}</p>
          )}
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Offer Validity Date (DD-MMM-YYYY) *</label>
          <input
            type="text"
            value={validityDate || ''}
            onChange={e => setValidityDate(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>
      </div>

      {/* Qatar Labour Law Standard Inclusions */}
      <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
        <h4 className="font-bold text-white flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-emerald-400" />
          Qatar Labour Law Compliance Checklist (Pre-Filled)
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-300 text-[11px]">
          <div>&bull; Working Hours: <strong>48 hrs/week (10 hrs/day excluding lunch)</strong></div>
          <div>&bull; Annual Leave: <strong>{offerLetter.annualLeaveDays || 21} calendar days with full pay</strong></div>
          <div>&bull; End of Service Gratuity: <strong>Accrued under Article 54 (3 weeks basic/yr)</strong></div>
          <div>&bull; Air Ticket: <strong>Two-way ticket every 2 years</strong></div>
          <div>&bull; Visa & Mobilization Costs: <strong>Borne 100% by employer</strong></div>
          <div>&bull; Notice Period: <strong>{noticePeriodMonths} month(s)</strong></div>
        </div>
      </div>
    </div>
  );
};

// Stage 3: Offer Signed
const Stage3OfferSignedForm: React.FC<{
  candidate: RecruitmentCandidate;
  updateCandidate: (id: string, data: Partial<RecruitmentCandidate>, logReason?: string) => void;
}> = ({ candidate, updateCandidate }) => {
  const { offerLetter } = candidate;
  const [signedFileName, setSignedFileName] = useState(offerLetter.signedCopyFileName || '');
  const [signedDate, setSignedDate] = useState(offerLetter.signedAt || formatDDMMMYYYY(new Date()));

  const handleUploadSignedCopy = (e: React.FormEvent) => {
    e.preventDefault();
    if (!signedFileName.trim()) return;

    // Set status to Signed and automatically transition to Visa
    updateCandidate(candidate.id, {
      offerLetter: {
        ...offerLetter,
        status: 'Signed',
        signedCopyFileName: signedFileName,
        signedCopyUrl: '#',
        signedAt: signedDate
      },
      currentStage: 'Visa',
      visa: {
        ...candidate.visa,
        status: candidate.visa.status === 'Not Started' ? 'Submitted' : candidate.visa.status
      }
    }, `Signed offer letter uploaded ("${signedFileName}"). Automatically advanced candidate to Visa stage.`);
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="pb-3 border-b border-slate-800">
        <h3 className="text-sm font-bold text-white">Stage 3: Signed Offer Letter Receipt</h3>
        <p className="text-slate-400">
          Upload countersigned offer copy. When marked as Signed, the candidate will <strong>automatically advance to Visa stage</strong>.
        </p>
      </div>

      <form onSubmit={handleUploadSignedCopy} className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-4 max-w-lg">
        <div>
          <label className="text-slate-400 block mb-1">Signed Copy File Name *</label>
          <input
            type="text"
            required
            value={signedFileName || ''}
            onChange={e => setSignedFileName(e.target.value)}
            placeholder="e.g. Shah_Alam_Signed_Offer_TCM.pdf"
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Date Signed (DD-MMM-YYYY) *</label>
          <input
            type="text"
            required
            value={signedDate || ''}
            onChange={e => setSignedDate(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <button
          type="submit"
          className="w-full py-2.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-bold rounded-xl flex items-center justify-center gap-2 shadow-lg"
        >
          <FileCheck className="w-4 h-4" />
          <span>Confirm Signed & Move to Visa Stage</span>
        </button>
      </form>
    </div>
  );
};

// Stage 4: Visa
const Stage4VisaForm: React.FC<{
  candidate: RecruitmentCandidate;
  updateCandidate: (id: string, data: Partial<RecruitmentCandidate>, logReason?: string) => void;
  passportValidity: { valid: boolean; monthsRemaining: number; message?: string };
}> = ({ candidate, updateCandidate, passportValidity }) => {
  const { visa } = candidate;
  const [visaForm, setVisaForm] = useState({
    status: visa.status || 'Submitted',
    applicationRef: visa.applicationRef || `QA-MOI-2026-${Math.floor(10000 + Math.random() * 90000)}`,
    submissionDate: visa.submissionDate || formatDDMMMYYYY(new Date()),
    issueDate: visa.issueDate || '',
    expiryDate: visa.expiryDate || '',
    visaCopyFileName: visa.visaCopyFileName || ''
  });
  const [visaError, setVisaError] = useState<string | null>(null);

  const handleSave = () => {
    // Check passport validity before allowing submission
    if (!passportValidity.valid && visaForm.status !== 'Not Started') {
      setVisaError(`Blocked: ${passportValidity.message}`);
      return;
    }
    setVisaError(null);

    updateCandidate(candidate.id, {
      visa: {
        ...visa,
        ...visaForm,
        visaCopyUrl: visaForm.visaCopyFileName ? '#' : undefined
      }
    }, `Updated Stage 4 Visa details (Status: ${visaForm.status}, Ref: ${visaForm.applicationRef})`);
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between pb-3 border-b border-slate-800">
        <div>
          <h3 className="text-sm font-bold text-white">Stage 4: Visa Application & Processing</h3>
          <p className="text-slate-400">Manage Qatar Ministry of Interior (MOI / Metrash2) work visa application</p>
        </div>
        <button
          onClick={handleSave}
          className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg"
        >
          Save Visa Details
        </button>
      </div>

      {visaError && (
        <div className="p-3 bg-rose-950/80 border border-rose-500/70 rounded-xl text-rose-200 flex items-center space-x-2 text-xs">
          <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{visaError}</span>
        </div>
      )}

      {/* Passport 6-month validity warning/blocker card */}
      {!passportValidity.valid ? (
        <div className="p-3.5 bg-rose-950/80 border border-rose-500/70 rounded-xl text-rose-200 flex items-start space-x-3">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <h4 className="font-bold text-white text-xs">Visa Submission Blocked: Passport Expiry</h4>
            <p className="text-[11px] mt-0.5">{passportValidity.message}</p>
          </div>
        </div>
      ) : (
        <div className="p-3 bg-emerald-950/40 border border-emerald-500/30 rounded-xl text-emerald-300 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Passport Validity Verified: <strong>{passportValidity.monthsRemaining} months remaining</strong> (Expiry: {candidate.passportExpiry})</span>
          </div>
          <span className="text-[10px] font-mono font-bold text-emerald-400">&gt; 6 Months Valid</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="text-slate-400 block mb-1">Visa Processing Status *</label>
          <select
            value={visaForm.status || 'Submitted'}
            onChange={e => setVisaForm({ ...visaForm, status: e.target.value as any })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-bold"
          >
            <option value="Not Started">Not Started</option>
            <option value="Submitted">Submitted (MOI / Metrash2)</option>
            <option value="Under Process">Under Process</option>
            <option value="Issued">Issued (Visa Approved)</option>
            <option value="Rejected">Rejected</option>
          </select>
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Application Reference No *</label>
          <input
            type="text"
            value={visaForm.applicationRef || ''}
            onChange={e => setVisaForm({ ...visaForm, applicationRef: e.target.value })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Submission Date (DD-MMM-YYYY)</label>
          <input
            type="text"
            value={visaForm.submissionDate || ''}
            onChange={e => setVisaForm({ ...visaForm, submissionDate: e.target.value })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Visa Issue Date (DD-MMM-YYYY)</label>
          <input
            type="text"
            value={visaForm.issueDate || ''}
            onChange={e => setVisaForm({ ...visaForm, issueDate: e.target.value })}
            placeholder="e.g. 10-Oct-2026"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Visa Expiry Date (DD-MMM-YYYY)</label>
          <input
            type="text"
            value={visaForm.expiryDate || ''}
            onChange={e => setVisaForm({ ...visaForm, expiryDate: e.target.value })}
            placeholder="e.g. 10-Jan-2027"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Visa Copy File Name</label>
          <input
            type="text"
            value={visaForm.visaCopyFileName || ''}
            onChange={e => setVisaForm({ ...visaForm, visaCopyFileName: e.target.value })}
            placeholder="e.g. Work_Visa_QA_ShahAlam.pdf"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
          />
        </div>
      </div>
    </div>
  );
};

// Stage 5: QVC
const Stage5QvcForm: React.FC<{
  candidate: RecruitmentCandidate;
  updateCandidate: (id: string, data: Partial<RecruitmentCandidate>, logReason?: string) => void;
}> = ({ candidate, updateCandidate }) => {
  const { qvc } = candidate;
  const [qvcForm, setQvcForm] = useState({
    status: qvc.status || 'Appointment Pending',
    appointmentDate: qvc.appointmentDate || '',
    referenceNo: qvc.referenceNo || `QVC-${Math.floor(100000 + Math.random() * 900000)}`,
    centerLocation: qvc.centerLocation || 'New Delhi / Manila / Islamabad',
    certificateFileName: qvc.certificateFileName || '',
    remarks: qvc.remarks || ''
  });

  const handleSave = () => {
    updateCandidate(candidate.id, {
      qvc: {
        ...qvc,
        ...qvcForm,
        certificateUrl: qvcForm.certificateFileName ? '#' : undefined
      }
    }, `Updated Stage 5 QVC details (Status: ${qvcForm.status}, Ref: ${qvcForm.referenceNo})`);
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between pb-3 border-b border-slate-800">
        <div>
          <h3 className="text-sm font-bold text-white">Stage 5: Qatar Visa Center (QVC) Clearances</h3>
          <p className="text-slate-400">Overseas biometric registration, medical examination, and work contract signing</p>
        </div>
        <button
          onClick={handleSave}
          className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg"
        >
          Save QVC Details
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="text-slate-400 block mb-1">QVC Clearance Status *</label>
          <select
            value={qvcForm.status || 'Appointment Booked'}
            onChange={e => setQvcForm({ ...qvcForm, status: e.target.value as any })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-bold"
          >
            <option value="Appointment Pending">Appointment Pending</option>
            <option value="Booked">Booked (Appointment Scheduled)</option>
            <option value="Medical & Biometrics Done">Medical & Biometrics Done</option>
            <option value="Cleared">Cleared (Fit & Passed)</option>
            <option value="Failed">Failed (Unfit)</option>
          </select>
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Appointment Date (DD-MMM-YYYY)</label>
          <input
            type="text"
            value={qvcForm.appointmentDate || ''}
            onChange={e => setQvcForm({ ...qvcForm, appointmentDate: e.target.value })}
            placeholder="e.g. 15-Oct-2026"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">QVC Booking Ref No</label>
          <input
            type="text"
            value={qvcForm.referenceNo || ''}
            onChange={e => setQvcForm({ ...qvcForm, referenceNo: e.target.value })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">QVC Center City / Country</label>
          <input
            type="text"
            value={qvcForm.centerLocation || ''}
            onChange={e => setQvcForm({ ...qvcForm, centerLocation: e.target.value })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Medical / Biometric Certificate File</label>
          <input
            type="text"
            value={qvcForm.certificateFileName || ''}
            onChange={e => setQvcForm({ ...qvcForm, certificateFileName: e.target.value })}
            placeholder="e.g. QVC_Fit_Certificate.pdf"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">QVC Remarks & Notes</label>
          <input
            type="text"
            value={qvcForm.remarks || ''}
            onChange={e => setQvcForm({ ...qvcForm, remarks: e.target.value })}
            placeholder="e.g. Cleared all blood tests and biometric fingerprints"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
          />
        </div>
      </div>
    </div>
  );
};

// Stage 6: Air Ticket
const Stage6AirTicketForm: React.FC<{
  candidate: RecruitmentCandidate;
  updateCandidate: (id: string, data: Partial<RecruitmentCandidate>, logReason?: string) => void;
}> = ({ candidate, updateCandidate }) => {
  const { airTicket } = candidate;
  const [ticketForm, setTicketForm] = useState({
    status: airTicket.status || 'Requested',
    airline: airTicket.airline || 'Qatar Airways',
    flightNo: airTicket.flightNo || 'QR-571',
    travelDate: airTicket.travelDate || '',
    departureCity: airTicket.departureCity || 'Point of Origin',
    arrivalCity: airTicket.arrivalCity || 'Doha (DOH)',
    ticketNo: airTicket.ticketNo || '',
    ticketCopyFileName: airTicket.ticketCopyFileName || '',
    ticketCostQAR: airTicket.ticketCostQAR || 1400
  });

  const handleSave = () => {
    updateCandidate(candidate.id, {
      airTicket: {
        ...airTicket,
        ...ticketForm,
        ticketCopyUrl: ticketForm.ticketCopyFileName ? '#' : undefined
      },
      joining: {
        ...candidate.joining,
        arrivalDate: ticketForm.travelDate || candidate.joining.arrivalDate
      }
    }, `Updated Stage 6 Air Ticket (Airline: ${ticketForm.airline}, Flight: ${ticketForm.flightNo}, Date: ${ticketForm.travelDate})`);
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between pb-3 border-b border-slate-800">
        <div>
          <h3 className="text-sm font-bold text-white">Stage 6: Air Ticket Booking & Mobilization</h3>
          <p className="text-slate-400">Employer-provided flight ticket booking to Doha, Qatar</p>
        </div>
        <button
          onClick={handleSave}
          className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg"
        >
          Save Ticket Details
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="text-slate-400 block mb-1">Ticket Issuance Status *</label>
          <select
            value={ticketForm.status || 'Booked'}
            onChange={e => setTicketForm({ ...ticketForm, status: e.target.value as any })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-bold"
          >
            <option value="Requested">Requested (Travel Desk Pending)</option>
            <option value="Issued">Issued (Confirmed E-Ticket)</option>
          </select>
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Airline *</label>
          <input
            type="text"
            value={ticketForm.airline || ''}
            onChange={e => setTicketForm({ ...ticketForm, airline: e.target.value })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-semibold"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Flight Number *</label>
          <input
            type="text"
            value={ticketForm.flightNo || ''}
            onChange={e => setTicketForm({ ...ticketForm, flightNo: e.target.value })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Travel / Departure Date (DD-MMM-YYYY) *</label>
          <input
            type="text"
            value={ticketForm.travelDate || ''}
            onChange={e => setTicketForm({ ...ticketForm, travelDate: e.target.value })}
            placeholder="e.g. 20-Oct-2026"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Departure City / Airport</label>
          <input
            type="text"
            value={ticketForm.departureCity || ''}
            onChange={e => setTicketForm({ ...ticketForm, departureCity: e.target.value })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Arrival City</label>
          <input
            type="text"
            readOnly
            value={ticketForm.arrivalCity || ''}
            className="w-full bg-slate-950/60 border border-slate-800 rounded-lg px-3 py-2 text-slate-300 font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">E-Ticket Number</label>
          <input
            type="text"
            value={ticketForm.ticketNo || ''}
            onChange={e => setTicketForm({ ...ticketForm, ticketNo: e.target.value })}
            placeholder="e.g. 157-8829104819"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Ticket Cost (QAR)</label>
          <input
            type="number"
            value={ticketForm.ticketCostQAR ?? 0}
            onChange={e => setTicketForm({ ...ticketForm, ticketCostQAR: parseFloat(e.target.value) || 0 })}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">E-Ticket Copy File</label>
          <input
            type="text"
            value={ticketForm.ticketCopyFileName || ''}
            onChange={e => setTicketForm({ ...ticketForm, ticketCopyFileName: e.target.value })}
            placeholder="e.g. Ticket_QR571_ShahAlam.pdf"
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
          />
        </div>
      </div>
    </div>
  );
};

// Stage 7: Joining
const Stage7JoiningForm: React.FC<{
  candidate: RecruitmentCandidate;
  updateCandidate: (id: string, data: Partial<RecruitmentCandidate>, logReason?: string) => void;
}> = ({ candidate, updateCandidate }) => {
  const { joining } = candidate;
  const [arrivalDate, setArrivalDate] = useState(joining.arrivalDate || '');
  const [joiningDate, setJoiningDate] = useState(joining.joiningDate || formatDDMMMYYYY(new Date()));
  const [joiningStatus, setJoiningStatus] = useState(joining.status || 'Awaiting Arrival');
  const [bankName, setBankName] = useState(joining.bankName || 'Qatar National Bank (QNB)');
  const [iban, setIban] = useState(joining.iban || '');
  const [emergencyName, setEmergencyName] = useState(joining.emergencyContactName || '');
  const [emergencyPhone, setEmergencyPhone] = useState(joining.emergencyContactPhone || '');
  const [emergencyRelation, setEmergencyRelation] = useState(joining.emergencyContactRelation || '');

  const [checklist, setChecklist] = useState({ ...joining.checklist });

  const toggleChecklist = (key: keyof typeof checklist) => {
    setChecklist(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const percentage = calculateChecklistPercentage(checklist);
  const is100Percent = isChecklist100PercentDone(checklist);

  const handleSave = () => {
    updateCandidate(candidate.id, {
      joining: {
        ...joining,
        arrivalDate,
        joiningDate,
        status: joiningStatus,
        bankName,
        iban,
        emergencyContactName: emergencyName,
        emergencyContactPhone: emergencyPhone,
        emergencyContactRelation: emergencyRelation,
        checklist
      }
    }, `Updated Stage 7 Joining verification checklist (${percentage}% done)`);
  };

  return (
    <div className="space-y-5 text-xs">
      <div className="flex items-center justify-between pb-3 border-b border-slate-800">
        <div>
          <h3 className="text-sm font-bold text-white">Stage 7: Joining & Mandatory Verification Checklist</h3>
          <p className="text-slate-400">Complete 100% of checklist items to enable "Complete Joining" directory transfer</p>
        </div>
        <button
          onClick={handleSave}
          className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg"
        >
          Save Checklist & Data
        </button>
      </div>

      {/* Checklist Progress Meter */}
      <div className="p-4 bg-slate-950 rounded-xl border border-slate-800 space-y-2">
        <div className="flex items-center justify-between font-bold">
          <span className="text-white">Joining Document Checklist Completion</span>
          <span className={`font-mono text-sm ${is100Percent ? 'text-emerald-400' : 'text-amber-400'}`}>
            {percentage}% Complete (All 7 required)
          </span>
        </div>
        <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden">
          <div
            className={`h-full transition-all duration-300 ${
              is100Percent ? 'bg-emerald-500 shadow-[0_0_10px_rgba(16,185,129,0.5)]' : 'bg-amber-500'
            }`}
            style={{ width: `${percentage}%` }}
          />
        </div>
      </div>

      {/* 7 Checklist Checkbox Items */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {[
          { key: 'passportCopy', label: '1. Original Passport Copy' },
          { key: 'visaCopy', label: '2. Approved MOI Visa Copy' },
          { key: 'signedOffer', label: '3. Countersigned Offer Letter' },
          { key: 'certificates', label: '4. Educational / Trade Certificates' },
          { key: 'photo', label: '5. Passport Size Photos (Blue/White background)' },
          { key: 'bankDetails', label: '6. Bank IBAN Account Details' },
          { key: 'emergencyContact', label: '7. Emergency Contact Form' }
        ].map(item => (
          <label
            key={item.key}
            className={`p-3 rounded-xl border flex items-center space-x-3 cursor-pointer transition ${
              (checklist as any)[item.key]
                ? 'bg-emerald-950/30 border-emerald-500/50 text-emerald-200'
                : 'bg-slate-950 border-slate-800 text-slate-400 hover:border-slate-700'
            }`}
          >
            <input
              type="checkbox"
              checked={(checklist as any)[item.key]}
              onChange={() => toggleChecklist(item.key as any)}
              className="rounded bg-slate-900 border-slate-700 text-emerald-500 focus:ring-0 w-4 h-4"
            />
            <span className="text-xs font-semibold">{item.label}</span>
          </label>
        ))}
      </div>

      {/* Arrival, Joining Date and Status */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
        <div>
          <label className="text-slate-400 block mb-1">Arrival Date in Qatar (DD-MMM-YYYY)</label>
          <input
            type="text"
            value={arrivalDate || ''}
            onChange={e => setArrivalDate(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Official Joining Date (DD-MMM-YYYY) *</label>
          <input
            type="text"
            value={joiningDate || ''}
            onChange={e => setJoiningDate(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono font-bold"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Joining Status *</label>
          <select
            value={joiningStatus || 'Awaiting Arrival'}
            onChange={e => setJoiningStatus(e.target.value as any)}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-bold"
          >
            <option value="Awaiting Arrival">Awaiting Arrival</option>
            <option value="Joined">Joined (Physically Reported)</option>
            <option value="No-Show">No-Show (Did Not Report)</option>
          </select>
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Salary Bank Name</label>
          <input
            type="text"
            value={bankName || ''}
            onChange={e => setBankName(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">IBAN Number</label>
          <input
            type="text"
            value={iban || ''}
            onChange={e => setIban(e.target.value)}
            placeholder="e.g. QA28QNBA0000..."
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono"
          />
        </div>

        <div>
          <label className="text-slate-400 block mb-1">Emergency Contact Person & Phone</label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={emergencyName || ''}
              onChange={e => setEmergencyName(e.target.value)}
              placeholder="Name"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white"
            />
            <input
              type="text"
              value={emergencyPhone || ''}
              onChange={e => setEmergencyPhone(e.target.value)}
              placeholder="Phone"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-white font-mono"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

// Stage 8: Completed
const Stage8CompletedView: React.FC<{
  candidate: RecruitmentCandidate;
  onNavigateToEmployee?: (empId: string) => void;
}> = ({ candidate, onNavigateToEmployee }) => {
  return (
    <div className="p-8 bg-slate-950 rounded-2xl border-2 border-emerald-500/60 text-center space-y-4 shadow-2xl">
      <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto shadow-lg shadow-emerald-950/60">
        <UserCheck className="w-8 h-8" />
      </div>

      <div className="space-y-1">
        <h3 className="text-lg font-bold text-white">Recruitment Completed & Converted to Employee</h3>
        <p className="text-xs text-slate-300 max-w-lg mx-auto leading-relaxed">
          Candidate <strong className="text-emerald-300">{candidate.candidateName}</strong> has been successfully registered into the Master Employee Directory with sequentially allocated Employee No:
        </p>
      </div>

      <div className="inline-block px-6 py-2 bg-emerald-500/20 border-2 border-emerald-400 rounded-2xl font-mono text-2xl font-extrabold text-white tracking-widest shadow-lg">
        #{candidate.convertedEmployeeNo}
      </div>

      <div className="pt-2 text-xs text-slate-400 flex items-center justify-center gap-4">
        <span>Conversion Date: <strong className="text-slate-200">{candidate.convertedAt}</strong></span>
        <span>&bull;</span>
        <span>Status: <strong className="text-emerald-400">Active (Probation)</strong></span>
      </div>

      {candidate.convertedEmployeeId && onNavigateToEmployee && (
        <div className="pt-2">
          <button
            onClick={() => onNavigateToEmployee(candidate.convertedEmployeeId!)}
            className="px-6 py-2.5 bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-bold rounded-xl text-xs flex items-center gap-2 mx-auto shadow-lg shadow-emerald-950/40"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Open Employee Directory Profile (#{candidate.convertedEmployeeNo})</span>
          </button>
        </div>
      )}
    </div>
  );
};
