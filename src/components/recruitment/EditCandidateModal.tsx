import React, { useState, useEffect } from 'react';
import { X, Edit3, DollarSign, AlertTriangle, Check, UserCheck, Lock } from 'lucide-react';
import { RecruitmentCandidate, canViewSalary } from '../../types';
import { useHR } from '../../context/HRContext';
import { checkPassportValidityForVisa } from '../../utils/recruitmentHelpers';

interface EditCandidateModalProps {
  candidate: RecruitmentCandidate;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const EditCandidateModal: React.FC<EditCandidateModalProps> = ({
  candidate,
  isOpen,
  onClose,
  onSuccess
}) => {
  const { updateRecruitmentCandidate, departments, projects, manpowerRequisitions = [], currentUser, currentRole } = useHR();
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
    project: candidate.project || projects[0]?.name || 'General Operations',
    basicSalary: candidate.basicSalary || 0,
    housingAllowance: candidate.housingAllowance || 0,
    transportAllowance: candidate.transportAllowance || 0,
    foodAllowance: candidate.foodAllowance || 0,
    otherAllowance: candidate.otherAllowance || 0,
    totalSalary: candidate.totalSalary || 0,
    cvFileName: candidate.cvFileName || '',
    requisitionId: candidate.requisitionId || '',
    requisitionNo: candidate.requisitionNo || '',
    updateReason: ''
  });

  const [passportValidation, setPassportValidation] = useState(
    checkPassportValidityForVisa(candidate.passportExpiry)
  );

  useEffect(() => {
    setFormData({
      candidateName: candidate.candidateName || '',
      nationality: candidate.nationality || '',
      passportNo: candidate.passportNo || '',
      passportExpiry: candidate.passportExpiry || '',
      dob: candidate.dob || '',
      phone: candidate.phone || '',
      email: candidate.email || '',
      position: candidate.position || '',
      department: candidate.department || '',
      project: candidate.project || projects[0]?.name || 'General Operations',
      basicSalary: candidate.basicSalary || 0,
      housingAllowance: candidate.housingAllowance || 0,
      transportAllowance: candidate.transportAllowance || 0,
      foodAllowance: candidate.foodAllowance || 0,
      otherAllowance: candidate.otherAllowance || 0,
      totalSalary: candidate.totalSalary || 0,
      cvFileName: candidate.cvFileName || '',
      requisitionId: candidate.requisitionId || '',
      requisitionNo: candidate.requisitionNo || '',
      updateReason: ''
    });
    setPassportValidation(checkPassportValidityForVisa(candidate.passportExpiry));
  }, [candidate, projects]);

  if (!isOpen) return null;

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

  const handlePassportExpiryChange = (val: string) => {
    setFormData(prev => ({ ...prev, passportExpiry: val }));
    setPassportValidation(checkPassportValidityForVisa(val));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.candidateName.trim() || !formData.passportNo.trim()) return;

    const auditDetails = formData.updateReason.trim()
      ? formData.updateReason.trim()
      : `Profile edited by ${currentUser?.name || 'HR Admin'}: Position=${formData.position}${canViewFinancial ? `, Remuneration=QAR ${formData.totalSalary.toLocaleString()}` : ''}.`;

    updateRecruitmentCandidate(
      candidate.id,
      {
        candidateName: formData.candidateName.trim(),
        nationality: formData.nationality.trim(),
        passportNo: formData.passportNo.trim().toUpperCase(),
        passportExpiry: formData.passportExpiry.trim(),
        dob: formData.dob.trim(),
        phone: formData.phone.trim(),
        email: formData.email.trim(),
        position: formData.position.trim(),
        department: formData.department,
        project: formData.project,
        basicSalary: formData.basicSalary,
        housingAllowance: formData.housingAllowance,
        transportAllowance: formData.transportAllowance,
        foodAllowance: formData.foodAllowance,
        otherAllowance: formData.otherAllowance,
        totalSalary: formData.totalSalary,
        cvFileName: formData.cvFileName.trim(),
        requisitionId: formData.requisitionId || undefined,
        requisitionNo: formData.requisitionNo || undefined,
        // Keep offerLetter synced with updated jobTitle & salary breakdown
        offerLetter: {
          ...candidate.offerLetter,
          jobTitle: formData.position.trim(),
          basicSalary: formData.basicSalary,
          housingAllowance: formData.housingAllowance,
          transportAllowance: formData.transportAllowance,
          foodAllowance: formData.foodAllowance,
          otherAllowance: formData.otherAllowance,
          totalSalaryQAR: formData.totalSalary
        }
      },
      auditDetails
    );

    onClose();
    if (onSuccess) onSuccess();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto">
      <div className="w-full max-w-3xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl overflow-hidden my-6">
        
        {/* Modal Header */}
        <div className="p-4 border-b border-slate-800 bg-slate-950 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <Edit3 className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                Edit Candidate Profile
              </h3>
              <p className="text-[11px] text-slate-400">
                Editing: <span className="text-amber-300 font-semibold">{candidate.candidateName}</span> &bull; Current Stage: <span className="text-white font-mono">{candidate.currentStage}</span>
              </p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 text-xs max-h-[80vh] overflow-y-auto">
          
          {/* Section 1: Personal & Identification Details */}
          <div>
            <span className="font-bold text-slate-300 uppercase tracking-wider text-[10px] block mb-2.5">
              1. Personal & Passport Credentials
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
              <div>
                <label className="text-slate-400 block mb-1">Full Candidate Name *</label>
                <input
                  type="text"
                  required
                  value={formData.candidateName || ''}
                  onChange={e => setFormData({ ...formData, candidateName: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-semibold focus:border-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Nationality *</label>
                <input
                  type="text"
                  required
                  value={formData.nationality || ''}
                  onChange={e => setFormData({ ...formData, nationality: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:border-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Date of Birth (DD-MMM-YYYY) *</label>
                <input
                  type="text"
                  required
                  value={formData.dob || ''}
                  onChange={e => setFormData({ ...formData, dob: e.target.value })}
                  placeholder="15-Aug-1992"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Passport Number *</label>
                <input
                  type="text"
                  required
                  value={formData.passportNo || ''}
                  onChange={e => setFormData({ ...formData, passportNo: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono font-bold focus:border-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Passport Expiry (DD-MMM-YYYY) *</label>
                <input
                  type="text"
                  required
                  value={formData.passportExpiry || ''}
                  onChange={e => handlePassportExpiryChange(e.target.value)}
                  placeholder="18-Oct-2029"
                  className={`w-full bg-slate-950 border rounded-lg px-3 py-2 text-white font-mono focus:outline-none ${
                    passportValidation.valid ? 'border-slate-700 focus:border-amber-500' : 'border-rose-500 text-rose-300'
                  }`}
                />
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Passport Status</label>
                <div className="pt-1">
                  {passportValidation.valid ? (
                    <span className="text-[11px] text-emerald-400 flex items-center gap-1 font-mono">
                      <Check className="w-3.5 h-3.5" /> Valid ({passportValidation.monthsRemaining} mos remaining)
                    </span>
                  ) : (
                    <span className="text-[11px] text-rose-400 flex items-center gap-1 font-semibold">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {passportValidation.message || 'Passport invalid'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: Contact & Placement Information */}
          <div className="pt-3 border-t border-slate-800">
            <span className="font-bold text-slate-300 uppercase tracking-wider text-[10px] block mb-2.5">
              2. Job Placement & Contacts
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5">
              <div>
                <label className="text-slate-400 block mb-1">Designation / Position *</label>
                <input
                  type="text"
                  required
                  value={formData.position || ''}
                  onChange={e => setFormData({ ...formData, position: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-bold focus:border-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Department *</label>
                <select
                  value={formData.department || ''}
                  onChange={e => setFormData({ ...formData, department: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:border-amber-500 outline-none"
                >
                  {departments.map(d => (
                    <option key={d.id} value={d.name}>{d.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Assigned Project</label>
                <select
                  value={formData.project || ''}
                  onChange={e => setFormData({ ...formData, project: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:border-amber-500 outline-none"
                >
                  {projects.map(p => (
                    <option key={p.id} value={p.name}>{p.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Contact Phone *</label>
                <input
                  type="text"
                  required
                  value={formData.phone || ''}
                  onChange={e => setFormData({ ...formData, phone: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Email Address</label>
                <input
                  type="email"
                  value={formData.email || ''}
                  onChange={e => setFormData({ ...formData, email: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:border-amber-500 outline-none"
                />
              </div>

              <div>
                <label className="text-slate-400 block mb-1">CV File Name / Reference</label>
                <input
                  type="text"
                  value={formData.cvFileName || ''}
                  onChange={e => setFormData({ ...formData, cvFileName: e.target.value })}
                  placeholder="Candidate_CV.pdf"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:border-amber-500 outline-none"
                />
              </div>

              <div className="sm:col-span-2 md:col-span-3">
                <label className="text-slate-400 block mb-1">Linked Manpower Requisition (Approved / Open MRF)</label>
                <select
                  value={formData.requisitionId || ''}
                  onChange={e => {
                    const reqId = e.target.value;
                    const mrf = manpowerRequisitions.find(r => r.id === reqId);
                    setFormData(prev => ({
                      ...prev,
                      requisitionId: reqId,
                      requisitionNo: mrf?.requisitionNo || ''
                    }));
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-amber-500 outline-none"
                >
                  <option value="">-- Legacy / Unlinked Candidate --</option>
                  {manpowerRequisitions
                    .filter(r =>
                      r.id === formData.requisitionId ||
                      ((r.status === 'Approved' || r.status === 'Open for Recruitment') && (r.vacancies - (r.filledVacancies || 0)) > 0)
                    )
                    .map(r => (
                      <option key={r.id} value={r.id}>
                        {r.requisitionNo} — {r.jobTitle} ({r.department}, {r.status})
                      </option>
                    ))}
                </select>
              </div>
            </div>
          </div>

          {/* Section 3: Remuneration Breakdown */}
          <div className="pt-3 border-t border-slate-800">
            <span className="font-bold text-amber-300 uppercase tracking-wider text-[10px] block mb-2.5">
              3. Monthly Remuneration Package (QAR)
            </span>
            {canViewFinancial ? (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div>
                    <label className="text-slate-400 block mb-1">Basic Salary (QAR) *</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={formData.basicSalary ?? 0}
                      onChange={e => handleSalaryChange('basicSalary', parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono font-bold focus:border-amber-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1">Housing Allow (QAR)</label>
                    <input
                      type="number"
                      min="0"
                      value={formData.housingAllowance ?? 0}
                      onChange={e => handleSalaryChange('housingAllowance', parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-amber-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1">Transport Allow (QAR)</label>
                    <input
                      type="number"
                      min="0"
                      value={formData.transportAllowance ?? 0}
                      onChange={e => handleSalaryChange('transportAllowance', parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-amber-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1">Food Allow (QAR)</label>
                    <input
                      type="number"
                      min="0"
                      value={formData.foodAllowance ?? 0}
                      onChange={e => handleSalaryChange('foodAllowance', parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-amber-500 outline-none"
                    />
                  </div>

                  <div>
                    <label className="text-slate-400 block mb-1">Other Allow (QAR)</label>
                    <input
                      type="number"
                      min="0"
                      value={formData.otherAllowance ?? 0}
                      onChange={e => handleSalaryChange('otherAllowance', parseFloat(e.target.value) || 0)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white font-mono focus:border-amber-500 outline-none"
                    />
                  </div>
                </div>

                <div className="mt-3 p-3 bg-slate-950 rounded-xl border border-amber-500/40 flex items-center justify-between">
                  <span className="text-slate-300 font-semibold text-xs">Total Monthly Remuneration:</span>
                  <span className="font-mono text-base font-extrabold text-amber-300">
                    QAR {(formData.totalSalary || 0).toLocaleString()}
                  </span>
                </div>
              </>
            ) : (
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center gap-2 text-xs text-amber-300">
                <Lock className="w-4 h-4 shrink-0" />
                <span>Remuneration package details restricted to HR, General Manager, Management &amp; Super Admin.</span>
              </div>
            )}
          </div>

          {/* Section 4: Audit Change Reason */}
          <div className="pt-3 border-t border-slate-800">
            <label className="text-slate-400 block mb-1">
              Audit Note / Reason for Update (Optional)
            </label>
            <input
              type="text"
              value={formData.updateReason || ''}
              onChange={e => setFormData({ ...formData, updateReason: e.target.value })}
              placeholder="e.g. Adjusted basic salary and updated passport expiry date"
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white focus:border-amber-500 outline-none"
            />
          </div>

          {/* Modal Actions */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-800">
            <span className="text-[11px] text-slate-500">
              Changes will update the candidate profile, offer letter remuneration, and audit history.
            </span>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-medium transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl shadow-lg transition flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Save Changes</span>
              </button>
            </div>
          </div>

        </form>

      </div>
    </div>
  );
};
