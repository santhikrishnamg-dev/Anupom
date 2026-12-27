import React from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { RecruitmentCandidate, canViewSalary } from '../../types';
import { useHR } from '../../context/HRContext';

interface DeleteCandidateModalProps {
  candidate: RecruitmentCandidate | null;
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (candidateId: string) => void;
}

export const DeleteCandidateModal: React.FC<DeleteCandidateModalProps> = ({
  candidate,
  isOpen,
  onClose,
  onConfirm
}) => {
  const { currentRole, currentUser } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);

  if (!isOpen || !candidate) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md">
      <div className="w-full max-w-md bg-slate-900 border border-rose-500/40 rounded-2xl shadow-2xl overflow-hidden my-6 animate-fade-in">
        
        {/* Header */}
        <div className="p-4 bg-rose-950/50 border-b border-rose-900/60 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
              <Trash2 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Delete Candidate</h3>
              <p className="text-[11px] text-rose-300">Permanent Record Deletion</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-4 text-xs">
          <div className="flex items-start gap-3 p-3 bg-rose-950/30 border border-rose-900/50 rounded-xl">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div className="text-rose-200 text-xs leading-relaxed">
              Are you sure you want to permanently delete candidate <strong className="text-white underline">{candidate.candidateName}</strong>?
            </div>
          </div>

          {/* Candidate Card Summary */}
          <div className="p-3.5 bg-slate-950 rounded-xl border border-slate-800 space-y-1.5 text-xs">
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Passport Number:</span>
              <span className="font-mono font-bold text-white">{candidate.passportNo}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Position / Dept:</span>
              <span className="font-medium text-slate-200">{candidate.position} ({candidate.department})</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Current Stage:</span>
              <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[10px] font-bold">
                {candidate.currentStage}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-slate-400">Monthly Remuneration:</span>
              <span className="font-mono text-amber-300 font-bold">
                {canViewFinancial ? `QAR ${candidate.totalSalary?.toLocaleString()}` : 'Confidential'}
              </span>
            </div>
          </div>

          <p className="text-[11px] text-slate-400 leading-normal">
            This will permanently remove the candidate's complete recruitment workflow record, stage credentials, offer letter data, documents, and audit history. This action cannot be reversed.
          </p>

          {/* Actions */}
          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-medium transition"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onConfirm(candidate.id);
                onClose();
              }}
              className="px-5 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl shadow-lg transition flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              <span>Delete Permanently</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
