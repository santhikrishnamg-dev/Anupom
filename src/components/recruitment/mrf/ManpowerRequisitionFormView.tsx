import React, { useMemo, useState, useEffect } from 'react';
import {
  Save,
  Send,
  Upload,
  FileText,
  Trash2,
  AlertCircle,
  CheckCircle2,
  XCircle,
  BookOpen,
  Plus,
  X,
  ArrowLeft,
  ShieldAlert,
} from 'lucide-react';
import { useHR } from '../../../context/HRContext';
import {
  Employee,
  MANPOWER_GRADE_OPTIONS,
  ManpowerGradeLevel,
  ManpowerRequisition,
  MRFDocumentType,
  RequisitionDocument,
  RequisitionEmploymentType,
  RequisitionJD,
  RequisitionPriority,
  RequisitionReason,
  RequisitionRequestType,
} from '../../../types';
import { EmployeeSearchPicker } from '../../EmployeeSearchPicker';
import {
  ALLOWED_JD_EXTENSIONS,
  ALLOWED_SUPPORTING_EXTENSIONS,
  computeJdTextLength,
  generateNextRequisitionNumber,
  isAllowedJdFile,
  isAllowedSupportingFile,
  MAX_MRF_FILE_BYTES,
  REASONS_BY_REQUEST_TYPE,
  validateRequisitionForSubmission,
} from '../../../utils/manpowerRequisitionService';

interface ManpowerRequisitionFormViewProps {
  editingReqId?: string | null;
  onCancel: () => void;
  onSavedOrSubmitted: (reqId: string, msg: string) => void;
}

const SUPPORTING_DOC_TYPES: MRFDocumentType[] = [
  'Resignation Letter',
  'Transfer Order',
  'Termination Letter',
  'Promotion Memo',
  'Appraisal / PIP Notice',
  'BOQ / Budget Approval',
  'Supporting Document',
];

export const ManpowerRequisitionFormView: React.FC<ManpowerRequisitionFormViewProps> = ({
  editingReqId,
  onCancel,
  onSavedOrSubmitted,
}) => {
  const {
    manpowerRequisitions,
    requisitionJDs,
    requisitionDocuments,
    jdTemplates,
    employees,
    departments,
    projects,
    workLocations,
    currentUser,
    saveRequisitionDraft,
    submitManpowerRequisition,
  } = useHR();

  const existingReq = useMemo(
    () => (editingReqId ? manpowerRequisitions.find(r => r.id === editingReqId) : undefined),
    [editingReqId, manpowerRequisitions]
  );

  const existingJd = useMemo(() => {
    if (!existingReq) return undefined;
    return (
      requisitionJDs.find(j => j.id === existingReq.currentJdId) ||
      requisitionJDs.find(j => j.requisitionId === existingReq.id && j.isCurrent)
    );
  }, [existingReq, requisitionJDs]);

  const initialDocs = useMemo(
    () => (existingReq ? requisitionDocuments.filter(d => d.requisitionId === existingReq.id) : []),
    [existingReq, requisitionDocuments]
  );

  const [reqForm, setReqForm] = useState<Partial<ManpowerRequisition>>(() => {
    if (existingReq) return { ...existingReq };
    return {
      requisitionNo: generateNextRequisitionNumber(manpowerRequisitions),
      requisitionDate: new Date().toISOString().split('T')[0],
      requestType: 'New Position',
      reason: 'New Project Mobilization',
      department: currentUser?.department || departments[0]?.name || 'Operations Division',
      requestedById: currentUser?.id,
      requestedByName: currentUser?.name || 'Department User',
      requestedByEmail: currentUser?.email || '',
      reportingManagerName: '',
      jobTitle: '',
      gradeLevel: 'Grade 3',
      employmentType: 'Permanent',
      workLocation: workLocations[0]?.name || 'Doha, Qatar',
      vacancies: 1,
      requiredByDate: new Date(Date.now() + 21 * 86400000).toISOString().split('T')[0],
      priority: 'Medium',
      isBudgeted: true,
    };
  });

  const [jdForm, setJdForm] = useState<Partial<RequisitionJD>>(() => {
    if (existingJd) return { ...existingJd };
    return {
      purposeOfRole: '',
      keyResponsibilities: '',
      reportingLine: '',
      minimumEducation: '',
      preferredCertifications: '',
      minExperienceYears: 2,
      maxExperienceYears: 5,
      industryExperience: '',
      technicalSkills: [],
      softSkills: [],
    };
  });

  const [docs, setDocs] = useState<RequisitionDocument[]>(initialDocs);
  const [techSkillInput, setTechSkillInput] = useState('');
  const [softSkillInput, setSoftSkillInput] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState(existingJd?.templateId || '');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sync requestType -> valid default reason if mismatched
  useEffect(() => {
    const type = (reqForm.requestType || 'New Position') as RequisitionRequestType;
    const allowed = REASONS_BY_REQUEST_TYPE[type];
    if (reqForm.reason && !allowed.includes(reqForm.reason)) {
      setReqForm(prev => ({ ...prev, reason: allowed[0] }));
    }
  }, [reqForm.requestType, reqForm.reason]);

  const approvedTemplates = useMemo(
    () => jdTemplates.filter(t => t.status === 'Approved'),
    [jdTemplates]
  );

  const liveValidation = useMemo(
    () => validateRequisitionForSubmission(reqForm, jdForm, docs),
    [reqForm, jdForm, docs]
  );

  const jdCharCount = useMemo(() => computeJdTextLength(jdForm), [jdForm]);

  const handleApplyTemplate = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tpl = jdTemplates.find(t => t.id === templateId);
    if (!tpl) return;
    setReqForm(prev => ({
      ...prev,
      jobTitle: prev.jobTitle?.trim() ? prev.jobTitle : tpl.jobTitle,
      gradeLevel: tpl.gradeLevel || prev.gradeLevel,
    }));
    setJdForm(prev => ({
      ...prev,
      templateId: tpl.id,
      purposeOfRole: tpl.purposeOfRole,
      keyResponsibilities: tpl.keyResponsibilities,
      reportingLine: tpl.reportingLine,
      minimumEducation: tpl.minimumEducation,
      preferredCertifications: tpl.preferredCertifications || '',
      minExperienceYears: tpl.minExperienceYears,
      maxExperienceYears: tpl.maxExperienceYears,
      industryExperience: tpl.industryExperience,
      technicalSkills: [...tpl.technicalSkills],
      softSkills: [...tpl.softSkills],
    }));
  };

  const handleSelectReplacementEmployee = (emp: Employee) => {
    setReqForm(prev => ({
      ...prev,
      replacedEmployeeId: emp.id,
      replacedEmployeeNo: emp.empNo,
      replacedEmployeeName: `${emp.name} (#${emp.empNo})`,
      jobTitle: prev.jobTitle?.trim() ? prev.jobTitle : emp.designation,
      department: prev.department || emp.department,
    }));
  };

  const handleSelectProject = (projectId: string) => {
    const p = projects.find(pr => pr.id === projectId);
    setReqForm(prev => ({
      ...prev,
      projectId,
      projectName: p?.name || '',
    }));
  };

  const handleAddSkill = (kind: 'tech' | 'soft') => {
    const raw = (kind === 'tech' ? techSkillInput : softSkillInput).trim();
    if (!raw) return;
    const parts = raw.split(',').map(s => s.trim()).filter(Boolean);
    if (kind === 'tech') {
      const merged = Array.from(new Set([...(jdForm.technicalSkills || []), ...parts]));
      setJdForm(prev => ({ ...prev, technicalSkills: merged }));
      setTechSkillInput('');
    } else {
      const merged = Array.from(new Set([...(jdForm.softSkills || []), ...parts]));
      setJdForm(prev => ({ ...prev, softSkills: merged }));
      setSoftSkillInput('');
    }
  };

  const handleRemoveSkill = (kind: 'tech' | 'soft', skill: string) => {
    if (kind === 'tech') {
      setJdForm(prev => ({
        ...prev,
        technicalSkills: (prev.technicalSkills || []).filter(s => s !== skill),
      }));
    } else {
      setJdForm(prev => ({
        ...prev,
        softSkills: (prev.softSkills || []).filter(s => s !== skill),
      }));
    }
  };

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed reading file'));
      reader.readAsDataURL(file);
    });

  const handleJdFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isAllowedJdFile(file.name)) {
      setUploadError(`JD file must be ${ALLOWED_JD_EXTENSIONS.join(' or ')}.`);
      return;
    }
    if (file.size > MAX_MRF_FILE_BYTES) {
      setUploadError('JD file exceeds 5 MB limit.');
      return;
    }
    const dataUrl = await readFileAsDataUrl(file);
    setJdForm(prev => ({
      ...prev,
      jdFileName: file.name,
      jdFileType: file.type || 'application/pdf',
      jdFileSize: file.size,
      jdFileUrl: dataUrl,
    }));
  };

  const [pendingSupportDocType, setPendingSupportDocType] = useState<MRFDocumentType>('Resignation Letter');

  const handleSupportingDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isAllowedSupportingFile(file.name)) {
      setUploadError(`Supporting document must be ${ALLOWED_SUPPORTING_EXTENSIONS.join(', ')}.`);
      return;
    }
    if (file.size > MAX_MRF_FILE_BYTES) {
      setUploadError('Supporting document exceeds 5 MB limit.');
      return;
    }
    const dataUrl = await readFileAsDataUrl(file);
    const newDoc: RequisitionDocument = {
      id: `mrf-doc-${Date.now()}`,
      requisitionId: reqForm.id || '',
      docType: pendingSupportDocType,
      fileName: file.name,
      fileType: file.type || 'application/octet-stream',
      fileSize: file.size,
      fileUrl: dataUrl,
      uploadedBy: currentUser?.name || 'User',
      uploadedAt: new Date().toISOString(),
    };
    setDocs(prev => [newDoc, ...prev]);
    e.target.value = '';
  };

  const handleSaveDraft = () => {
    const { requisition } = saveRequisitionDraft(reqForm, jdForm, docs);
    onSavedOrSubmitted(
      requisition.id,
      `${requisition.requisitionNo} saved as Draft (you can complete remaining fields later).`
    );
  };

  const handleSubmit = async () => {
    setSubmitMessage(null);
    if (!liveValidation.valid) {
      setSubmitMessage('Submission blocked (NO JD = NO SUBMISSION): Please resolve all red items in the checklist.');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await submitManpowerRequisition(reqForm, jdForm, docs);
      if (!res.success || !res.requisition) {
        setSubmitMessage(res.message);
        return;
      }
      onSavedOrSubmitted(res.requisition.id, res.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const reason = (reqForm.reason || 'New Project Mobilization') as RequisitionReason;
  const availableReasons = REASONS_BY_REQUEST_TYPE[(reqForm.requestType || 'New Position') as RequisitionRequestType];

  const FieldErr: React.FC<{ name: string }> = ({ name }) =>
    liveValidation.errors[name] ? (
      <p className="text-[11px] text-rose-400 mt-1 flex items-center gap-1">
        <AlertCircle className="w-3 h-3 shrink-0" />
        {liveValidation.errors[name]}
      </p>
    ) : null;

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="p-2 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 hover:text-white"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-white">
                {existingReq ? `Edit ${existingReq.requisitionNo}` : 'New Manpower Requisition'}
              </h2>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                {reqForm.requisitionNo}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Hard Rule: No Job Description (JD) = No Submission. Drafts can always be saved incomplete.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSaveDraft}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            Save as Draft
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!liveValidation.valid || isSubmitting}
            className={`px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all ${
              liveValidation.valid && !isSubmitting
                ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-sm'
                : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            {isSubmitting ? 'Submitting...' : 'Submit for Approval'}
          </button>
        </div>
      </div>

      {existingReq?.status === 'Returned for Correction' && existingReq.returnedReason && (
        <div className="p-3.5 rounded-xl bg-orange-950/50 border border-orange-500/40 text-xs text-orange-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-orange-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Returned for Correction</div>
            <div className="mt-0.5 text-orange-200/90">{existingReq.returnedReason}</div>
          </div>
        </div>
      )}

      {submitMessage && (
        <div className="p-3.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{submitMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left Main Form */}
        <div className="xl:col-span-8 space-y-5">
          {/* 1. Request Type & Dynamic Reason */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-white border-b border-slate-800 pb-2.5">
              1. Request Type &amp; Reason Details
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Request Type <span className="text-rose-400">*</span>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['New Position', 'Replacement'] as RequisitionRequestType[]).map(type => (
                    <button
                      key={type}
                      type="button"
                      onClick={() =>
                        setReqForm(prev => ({
                          ...prev,
                          requestType: type,
                          reason: REASONS_BY_REQUEST_TYPE[type][0],
                        }))
                      }
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-colors ${
                        reqForm.requestType === type
                          ? 'bg-amber-500/20 border-amber-500 text-amber-200'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Requisition Reason <span className="text-rose-400">*</span>
                </label>
                <select
                  value={reason}
                  onChange={e =>
                    setReqForm(prev => ({ ...prev, reason: e.target.value as RequisitionReason }))
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                >
                  {availableReasons.map(rs => (
                    <option key={rs} value={rs}>{rs}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Dynamic Mandatory Reason Fields */}
            <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-4">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                Mandatory Details for: {reason}
              </div>

              {reason === 'New Project Mobilization' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Project (Project Master) <span className="text-rose-400">*</span>
                    </label>
                    <select
                      value={reqForm.projectId || ''}
                      onChange={e => handleSelectProject(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                    >
                      <option value="">Select Project...</option>
                      {projects.map(p => (
                        <option key={p.id} value={p.id}>{p.name} ({p.code})</option>
                      ))}
                    </select>
                    <FieldErr name="projectId" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Mobilization Date <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="date"
                      value={reqForm.mobilizationDate || ''}
                      onChange={e => setReqForm(prev => ({ ...prev, mobilizationDate: e.target.value }))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                    />
                    <FieldErr name="mobilizationDate" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Project Duration <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={reqForm.projectDuration || ''}
                      onChange={e => setReqForm(prev => ({ ...prev, projectDuration: e.target.value }))}
                      placeholder="e.g. 24 Months"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                    />
                    <FieldErr name="projectDuration" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Budget / BOQ Reference <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={reqForm.budgetBoqReference || ''}
                      onChange={e => setReqForm(prev => ({ ...prev, budgetBoqReference: e.target.value }))}
                      placeholder="e.g. BOQ-LUSAIL-MAN-2026"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                    />
                    <FieldErr name="budgetBoqReference" />
                  </div>
                </div>
              )}

              {reqForm.requestType === 'Replacement' && (
                <div>
                  <EmployeeSearchPicker
                    employees={employees}
                    selectedEmployeeId={reqForm.replacedEmployeeId || ''}
                    onSelectEmployee={handleSelectReplacementEmployee}
                    label="Employee Being Replaced (Strictly from Employee Master)"
                    required
                  />
                  <FieldErr name="replacedEmployeeId" />
                </div>
              )}

              {reason === 'Resignation' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Resignation Date <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="date"
                      value={reqForm.resignationDate || ''}
                      onChange={e => setReqForm(prev => ({ ...prev, resignationDate: e.target.value }))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                    />
                    <FieldErr name="resignationDate" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Last Working Day <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="date"
                      value={reqForm.lastWorkingDay || ''}
                      onChange={e => setReqForm(prev => ({ ...prev, lastWorkingDay: e.target.value }))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                    />
                    <FieldErr name="lastWorkingDay" />
                  </div>
                </div>
              )}

              {reason === 'Promotion' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      New Position of Promoted Employee <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={reqForm.newPosition || ''}
                      onChange={e => setReqForm(prev => ({ ...prev, newPosition: e.target.value }))}
                      placeholder="e.g. Senior Site Supervisor"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                    />
                    <FieldErr name="newPosition" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Promotion Effective Date <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="date"
                      value={reqForm.promotionEffectiveDate || ''}
                      onChange={e => setReqForm(prev => ({ ...prev, promotionEffectiveDate: e.target.value }))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                    />
                    <FieldErr name="promotionEffectiveDate" />
                  </div>
                </div>
              )}

              {reason === 'Transfer' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Transferred To Department <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={reqForm.transferredToDepartment || ''}
                      onChange={e => setReqForm(prev => ({ ...prev, transferredToDepartment: e.target.value }))}
                      placeholder="Target Department"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                    />
                    <FieldErr name="transferredToDepartment" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Transferred To Location
                    </label>
                    <input
                      type="text"
                      value={reqForm.transferredToLocation || ''}
                      onChange={e => setReqForm(prev => ({ ...prev, transferredToLocation: e.target.value }))}
                      placeholder="Target Site/Location"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Transfer Effective Date <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="date"
                      value={reqForm.transferEffectiveDate || ''}
                      onChange={e => setReqForm(prev => ({ ...prev, transferEffectiveDate: e.target.value }))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                    />
                    <FieldErr name="transferEffectiveDate" />
                  </div>
                </div>
              )}

              {reason === 'Termination' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Termination Date <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="date"
                      value={reqForm.terminationDate || ''}
                      onChange={e => setReqForm(prev => ({ ...prev, terminationDate: e.target.value }))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                    />
                    <FieldErr name="terminationDate" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      HR Approval Reference <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={reqForm.hrApprovalReference || ''}
                      onChange={e => setReqForm(prev => ({ ...prev, hrApprovalReference: e.target.value }))}
                      placeholder="e.g. HR-TERM-2026-041"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                    />
                    <FieldErr name="hrApprovalReference" />
                  </div>
                </div>
              )}

              {reason === 'Non-Performance' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Appraisal / PIP Reference <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={reqForm.appraisalPipReference || ''}
                      onChange={e => setReqForm(prev => ({ ...prev, appraisalPipReference: e.target.value }))}
                      placeholder="e.g. PIP-2026-Q3-09"
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                    />
                    <FieldErr name="appraisalPipReference" />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Separation Date <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="date"
                      value={reqForm.separationDate || ''}
                      onChange={e => setReqForm(prev => ({ ...prev, separationDate: e.target.value }))}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100"
                    />
                    <FieldErr name="separationDate" />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 2. Common Requisition Fields */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-white border-b border-slate-800 pb-2.5">
              2. Position, Headcount &amp; Budget Details
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Requesting Department <span className="text-rose-400">*</span>
                </label>
                <select
                  value={reqForm.department || ''}
                  onChange={e => setReqForm(prev => ({ ...prev, department: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100"
                >
                  <option value="">Select Department</option>
                  {departments.map(d => (
                    <option key={d.id} value={d.name}>{d.name}</option>
                  ))}
                </select>
                <FieldErr name="department" />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Requested By <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={reqForm.requestedByName || ''}
                  onChange={e => setReqForm(prev => ({ ...prev, requestedByName: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100"
                />
                <FieldErr name="requestedByName" />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Reporting Manager <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={reqForm.reportingManagerName || ''}
                  onChange={e => setReqForm(prev => ({ ...prev, reportingManagerName: e.target.value }))}
                  placeholder="Manager name"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100"
                />
                <FieldErr name="reportingManagerName" />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Job Title <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={reqForm.jobTitle || ''}
                  onChange={e => setReqForm(prev => ({ ...prev, jobTitle: e.target.value }))}
                  placeholder="e.g. Mechanical Foreman, QA/QC Civil Engineer"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100"
                />
                <FieldErr name="jobTitle" />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Grade / Level <span className="text-rose-400">*</span>
                </label>
                <select
                  value={reqForm.gradeLevel || 'Grade 3'}
                  onChange={e =>
                    setReqForm(prev => ({ ...prev, gradeLevel: e.target.value as ManpowerGradeLevel }))
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100"
                >
                  {MANPOWER_GRADE_OPTIONS.map(g => (
                    <option key={g.grade} value={g.grade}>{g.label}</option>
                  ))}
                </select>
                <FieldErr name="gradeLevel" />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Employment Type <span className="text-rose-400">*</span>
                </label>
                <select
                  value={reqForm.employmentType || 'Permanent'}
                  onChange={e =>
                    setReqForm(prev => ({
                      ...prev,
                      employmentType: e.target.value as RequisitionEmploymentType,
                    }))
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100"
                >
                  <option value="Permanent">Permanent</option>
                  <option value="Contract">Contract</option>
                  <option value="Temporary">Temporary</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Work Location <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  list="mrf-work-locations"
                  value={reqForm.workLocation || ''}
                  onChange={e => setReqForm(prev => ({ ...prev, workLocation: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100"
                />
                <datalist id="mrf-work-locations">
                  {workLocations.map(w => (
                    <option key={w.id} value={w.name} />
                  ))}
                </datalist>
                <FieldErr name="workLocation" />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  No. of Vacancies <span className="text-rose-400">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  value={reqForm.vacancies ?? 1}
                  onChange={e => setReqForm(prev => ({ ...prev, vacancies: Number(e.target.value) }))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 tabular-nums"
                />
                <FieldErr name="vacancies" />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Required-By Date <span className="text-rose-400">*</span>
                </label>
                <input
                  type="date"
                  value={reqForm.requiredByDate || ''}
                  onChange={e => setReqForm(prev => ({ ...prev, requiredByDate: e.target.value }))}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100"
                />
                <FieldErr name="requiredByDate" />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Priority</label>
                <select
                  value={reqForm.priority || 'Medium'}
                  onChange={e =>
                    setReqForm(prev => ({ ...prev, priority: e.target.value as RequisitionPriority }))
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Budgeted Position?
                </label>
                <div className="flex items-center gap-2 pt-1">
                  {[
                    { label: 'Budgeted', val: true },
                    { label: 'Non-Budgeted', val: false },
                  ].map(opt => (
                    <button
                      key={opt.label}
                      type="button"
                      onClick={() => setReqForm(prev => ({ ...prev, isBudgeted: opt.val }))}
                      className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold border ${
                        reqForm.isBudgeted === opt.val
                          ? opt.val
                            ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                            : 'bg-purple-500/20 border-purple-500/50 text-purple-200'
                          : 'bg-slate-950 border-slate-800 text-slate-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-slate-500 mt-1">
                  Budgeted Replacements skip Finance step automatically.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Salary Band Min (QAR)
                </label>
                <input
                  type="number"
                  min={0}
                  value={reqForm.salaryBandMin ?? ''}
                  onChange={e =>
                    setReqForm(prev => ({
                      ...prev,
                      salaryBandMin: e.target.value ? Number(e.target.value) : undefined,
                    }))
                  }
                  placeholder="e.g. 5000"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Salary Band Max (QAR)
                </label>
                <input
                  type="number"
                  min={0}
                  value={reqForm.salaryBandMax ?? ''}
                  onChange={e =>
                    setReqForm(prev => ({
                      ...prev,
                      salaryBandMax: e.target.value ? Number(e.target.value) : undefined,
                    }))
                  }
                  placeholder="e.g. 7500"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 tabular-nums"
                />
                <FieldErr name="salaryBandMax" />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Budgeted Monthly CTC (QAR)
                </label>
                <input
                  type="number"
                  min={0}
                  value={reqForm.budgetedCtcQAR ?? ''}
                  onChange={e =>
                    setReqForm(prev => ({
                      ...prev,
                      budgetedCtcQAR: e.target.value ? Number(e.target.value) : undefined,
                    }))
                  }
                  placeholder="e.g. 6800"
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* 3. Mandatory Job Description (NO JD = NO SUBMISSION) */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <span>3. Job Description, Qualification, Experience &amp; Skills</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                      jdCharCount >= 200 || jdForm.jdFileName
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                    }`}
                  >
                    Mandatory for Submit
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Structured JD minimum 200 characters (current: <strong className={jdCharCount >= 200 ? 'text-emerald-400' : 'text-rose-400'}>{jdCharCount}/200</strong>) and/or attach an approved JD file (PDF/DOCX).
                </p>
              </div>

              {/* JD Template Library Picker */}
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-amber-400 shrink-0" />
                <select
                  value={selectedTemplateId}
                  onChange={e => handleApplyTemplate(e.target.value)}
                  className="bg-slate-950 border border-amber-500/40 rounded-lg px-2.5 py-1.5 text-xs text-amber-200 focus:outline-none"
                >
                  <option value="">Load from JD Template Library...</option>
                  {approvedTemplates.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.jobTitle} ({t.department} &middot; v{t.version})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Purpose of Role <span className="text-rose-400">*</span>
                </label>
                <textarea
                  rows={2}
                  value={jdForm.purposeOfRole || ''}
                  onChange={e => setJdForm(prev => ({ ...prev, purposeOfRole: e.target.value }))}
                  placeholder="Describe why this position exists and its primary operational outcome..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Key Responsibilities <span className="text-rose-400">*</span>
                </label>
                <textarea
                  rows={4}
                  value={jdForm.keyResponsibilities || ''}
                  onChange={e => setJdForm(prev => ({ ...prev, keyResponsibilities: e.target.value }))}
                  placeholder="List core duties, safety compliance, reporting, and deliverables..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-xs text-slate-100 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Reporting Line <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={jdForm.reportingLine || ''}
                    onChange={e => setJdForm(prev => ({ ...prev, reportingLine: e.target.value }))}
                    placeholder="e.g. Reports to Project Manager (Site Execution)"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Upload JD Document (PDF / DOCX, max 5MB)
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="flex-1 cursor-pointer bg-slate-950 hover:bg-slate-800 border border-dashed border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-300 flex items-center justify-between">
                      <span className="truncate">
                        {jdForm.jdFileName ? jdForm.jdFileName : 'Attach JD PDF / DOCX...'}
                      </span>
                      <Upload className="w-3.5 h-3.5 text-amber-400 shrink-0 ml-2" />
                      <input
                        type="file"
                        accept=".pdf,.doc,.docx"
                        onChange={handleJdFileUpload}
                        className="hidden"
                      />
                    </label>
                    {jdForm.jdFileName && (
                      <button
                        type="button"
                        onClick={() =>
                          setJdForm(prev => ({
                            ...prev,
                            jdFileName: undefined,
                            jdFileSize: undefined,
                            jdFileUrl: undefined,
                          }))
                        }
                        className="p-2 rounded bg-slate-800 text-rose-400 hover:bg-rose-950/60"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <FieldErr name="jdText" />
              <FieldErr name="jdFile" />

              {/* Qualification & Experience */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-2 border-t border-slate-800/80">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Minimum Education <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={jdForm.minimumEducation || ''}
                    onChange={e => setJdForm(prev => ({ ...prev, minimumEducation: e.target.value }))}
                    placeholder="e.g. B.E. Civil / Mechanical Diploma"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100"
                  />
                  <FieldErr name="minimumEducation" />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Min Experience (Years) <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={jdForm.minExperienceYears ?? 0}
                    onChange={e => setJdForm(prev => ({ ...prev, minExperienceYears: Number(e.target.value) }))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 tabular-nums"
                  />
                  <FieldErr name="minExperienceYears" />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Max Experience (Years) <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={jdForm.maxExperienceYears ?? 0}
                    onChange={e => setJdForm(prev => ({ ...prev, maxExperienceYears: Number(e.target.value) }))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100 tabular-nums"
                  />
                  <FieldErr name="maxExperienceYears" />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Preferred Certifications
                  </label>
                  <input
                    type="text"
                    value={jdForm.preferredCertifications || ''}
                    onChange={e => setJdForm(prev => ({ ...prev, preferredCertifications: e.target.value }))}
                    placeholder="e.g. NEBOSH IGC, PMP, MMUP/UPDA"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Industry / Domain Experience <span className="text-rose-400">*</span>
                  </label>
                  <input
                    type="text"
                    value={jdForm.industryExperience || ''}
                    onChange={e => setJdForm(prev => ({ ...prev, industryExperience: e.target.value }))}
                    placeholder="e.g. Oil & Gas EPC, Civil Infrastructure"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-100"
                  />
                  <FieldErr name="industryExperience" />
                </div>
              </div>

              {/* Technical & Soft Skills */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-800/80">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Technical Skills (Tags) <span className="text-rose-400">*</span>
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={techSkillInput}
                      onChange={e => setTechSkillInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddSkill('tech');
                        }
                      }}
                      placeholder="Add skill & press Enter"
                      className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddSkill('tech')}
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-xs text-amber-300"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {(jdForm.technicalSkills || []).map(sk => (
                      <span
                        key={sk}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[11px]"
                      >
                        {sk}
                        <button type="button" onClick={() => handleRemoveSkill('tech', sk)}>
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <FieldErr name="technicalSkills" />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Soft Skills (Tags) <span className="text-rose-400">*</span>
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={softSkillInput}
                      onChange={e => setSoftSkillInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddSkill('soft');
                        }
                      }}
                      placeholder="Add soft skill & press Enter"
                      className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddSkill('soft')}
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 rounded-lg text-xs text-cyan-300"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {(jdForm.softSkills || []).map(sk => (
                      <span
                        key={sk}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 text-[11px]"
                      >
                        {sk}
                        <button type="button" onClick={() => handleRemoveSkill('soft', sk)}>
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                  <FieldErr name="softSkills" />
                </div>
              </div>
            </div>
          </div>

          {/* 4. Supporting Documents */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-white border-b border-slate-800 pb-2">
              4. Supporting Documents (Resignation / Transfer / Termination / BOQ)
            </h3>
            {uploadError && (
              <div className="p-2.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-300">
                {uploadError}
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <select
                value={pendingSupportDocType}
                onChange={e => setPendingSupportDocType(e.target.value as MRFDocumentType)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-200"
              >
                {SUPPORTING_DOC_TYPES.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <label className="flex-1 cursor-pointer bg-slate-950 hover:bg-slate-800 border border-dashed border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-300 flex items-center justify-center gap-2">
                <Upload className="w-3.5 h-3.5 text-amber-400" />
                Upload Supporting File (PDF / DOCX / PNG / JPG, max 5MB)
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.png,.jpg,.jpeg"
                  onChange={handleSupportingDocUpload}
                  className="hidden"
                />
              </label>
            </div>
            {docs.length > 0 && (
              <div className="space-y-1.5 pt-2">
                {docs.map(d => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-amber-400 shrink-0" />
                      <div className="truncate">
                        <span className="font-semibold text-white">{d.fileName}</span>
                        <span className="text-slate-400 ml-2">({d.docType})</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setDocs(prev => prev.filter(x => x.id !== d.id))}
                      className="text-rose-400 hover:text-rose-300 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Sticky Completeness Checklist */}
        <div className="xl:col-span-4 xl:sticky xl:top-4 space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Submission Readiness</h3>
              <span
                className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                  liveValidation.valid
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                }`}
              >
                {liveValidation.valid ? 'READY TO SUBMIT' : 'BLOCKED'}
              </span>
            </div>

            <div className="space-y-2">
              {liveValidation.checklist.map(item => (
                <div
                  key={item.key}
                  className={`p-2.5 rounded-lg border text-xs flex items-start gap-2.5 ${
                    item.completed
                      ? 'bg-emerald-950/25 border-emerald-500/30 text-emerald-200'
                      : 'bg-rose-950/35 border-rose-500/40 text-rose-200'
                  }`}
                >
                  {item.completed ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <div className="font-semibold">{item.label}</div>
                    {item.errorMessage && (
                      <div className="text-[11px] opacity-80">{item.errorMessage}</div>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-slate-800 space-y-2">
              <button
                type="button"
                onClick={handleSubmit}
                disabled={!liveValidation.valid || isSubmitting}
                className={`w-full py-2.5 rounded-lg text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                  liveValidation.valid && !isSubmitting
                    ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                    : 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                }`}
              >
                <Send className="w-4 h-4" />
                {liveValidation.valid ? 'Submit for Approval' : 'Complete Red Items to Submit'}
              </button>
              <button
                type="button"
                onClick={handleSaveDraft}
                className="w-full py-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center justify-center gap-2"
              >
                <Save className="w-3.5 h-3.5" />
                Save Incomplete Draft
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
