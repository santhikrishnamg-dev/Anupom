import React, { useState, useMemo } from 'react';
import {
  Printer,
  Download,
  Loader2,
  Save,
  RotateCcw,
  Edit3,
  Eye,
  Check,
  X,
  Sliders,
  Lock,
  Send
} from 'lucide-react';
import { RecruitmentCandidate, canViewSalary } from '../../types';
import { useHR } from '../../context/HRContext';
import {
  AUTHORIZED_SIGNATORIES,
  buildCompanyHeaderDetails
} from '../OfficialLetterHead';
import {
  EmploymentOfferDocumentData,
  DEFAULT_OFFER_CLAUSES,
  offerFromRecruitmentCandidate,
  formatOfferSalaryDisplay,
  openEmploymentOfferPrintWindow,
  downloadEmploymentOfferPdf,
  computeNextSequentialOfferRefNo
} from '../../utils/offerLetterTemplateUtils';
import { EmploymentOfferPreviewSheet } from './EmploymentOfferPreviewSheet';
import { formatDDMMMYYYY, validateStageMandatoryFields } from '../../utils/recruitmentHelpers';

interface OfferLetterDocumentProps {
  candidate: RecruitmentCandidate;
  onClose?: () => void;
}

export const OfferLetterDocument: React.FC<OfferLetterDocumentProps> = ({
  candidate,
  onClose
}) => {
  const {
    updateRecruitmentCandidate,
    advanceCandidateStage,
    recruitmentCandidates,
    onboardingCandidates,
    company,
    currentRole,
    currentUser
  } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);

  const [mode, setMode] = useState<'preview' | 'edit'>('edit');
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [activeFormTab, setActiveFormTab] = useState<'terms' | 'clauses' | 'signatories'>('terms');

  const headerDetails = useMemo(
    () =>
      buildCompanyHeaderDetails({
        companyName: company?.name,
        companyNameArabic: company?.nameArabic,
        companyCrNumber: company?.crNumber,
        companyTaxNumber: company?.taxNumber,
        companyAddress: company?.address,
        companyCity: company?.city,
        companyCountry: company?.country,
        companyPhone: company?.phone,
        companyEmail: company?.email,
        companyWebsite: company?.website,
        companyPobox: company?.pobox,
        logoUrl: company?.logo || company?.logoUrl
      }),
    [company]
  );

  const [offerDoc, setOfferDoc] = useState<EmploymentOfferDocumentData>(() => {
    const nextSequentialRef = computeNextSequentialOfferRefNo({
      recruitmentCandidates,
      onboardingCandidates
    });
    return offerFromRecruitmentCandidate(
      candidate,
      headerDetails.shortCompanyName,
      nextSequentialRef
    );
  });

  const updateField = (patch: Partial<EmploymentOfferDocumentData>) => {
    setOfferDoc(prev => {
      const next = { ...prev, ...patch };
      if (patch.offeredSalary !== undefined && patch.remunerationText === undefined) {
        next.remunerationText = formatOfferSalaryDisplay(patch.offeredSalary);
      }
      return next;
    });
  };

  const handlePrint = () => {
    if (!canViewFinancial) return;
    openEmploymentOfferPrintWindow([offerDoc], headerDetails);
  };

  const handleDownloadPdf = async () => {
    if (!canViewFinancial || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    try {
      await downloadEmploymentOfferPdf([offerDoc], headerDetails);
    } catch (err) {
      console.error('Offer letter PDF download failed:', err);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleSaveToCandidate = (markIssued = false) => {
    if (!canViewFinancial) return;
    const todayStr = formatDDMMMYYYY(new Date());
    const nextStatus = markIssued ? 'Issued' : candidate.offerLetter.status || 'Draft';

    updateRecruitmentCandidate(
      candidate.id,
      {
        candidateName: offerDoc.candidateName,
        passportNo: offerDoc.passportNo,
        position: offerDoc.jobTrade,
        totalSalary: offerDoc.offeredSalary,
        offerLetter: {
          ...candidate.offerLetter,
          refNo: offerDoc.refNo,
          issueDate: offerDoc.date,
          jobTitle: offerDoc.jobTrade,
          totalSalaryQAR: offerDoc.offeredSalary,
          status: nextStatus,
          issuedAt: markIssued ? todayStr : candidate.offerLetter.issuedAt,
          dateOfJoining: offerDoc.dateOfJoining,
          contractDuration: offerDoc.contractDuration,
          contractType: offerDoc.contractType,
          sponsorship: offerDoc.sponsorship,
          remunerationText: offerDoc.remunerationText,
          accommodationText: offerDoc.accommodationText,
          transportationText: offerDoc.transportationText,
          foodAllowanceText: offerDoc.foodAllowanceText,
          hoursOfWorkText: offerDoc.hoursOfWorkText,
          airTicketText: offerDoc.airTicketText,
          probationText: offerDoc.probationText,
          annualLeaveText: offerDoc.annualLeaveText,
          sickLeaveText: offerDoc.sickLeaveText,
          medicalCoverageText: offerDoc.medicalCoverageText,
          workmensCompText: offerDoc.workmensCompText,
          eosbText: offerDoc.eosbText,
          openingText: offerDoc.openingText,
          closingPolicyText: offerDoc.closingPolicyText,
          forCompanyLabel: offerDoc.forCompanyLabel,
          hrManagerName: offerDoc.hrManagerName,
          hrManagerTitle: offerDoc.hrManagerTitle,
          showSignatoryName: offerDoc.showSignatoryName,
          useLetterhead: offerDoc.useLetterhead,
          includeSignature: offerDoc.includeSignature,
          includeSeal: offerDoc.includeSeal,
          signatureSize: offerDoc.signatureSize,
          sealSize: offerDoc.sealSize,
          sealOffset: offerDoc.sealOffset,
          signatureOffset: offerDoc.signatureOffset,
          signatureOffsetY: offerDoc.signatureOffsetY
        }
      },
      markIssued
        ? `Generated & Issued official Employment Offer (${offerDoc.refNo}) for ${offerDoc.jobTrade}.`
        : 'Saved draft Employment Offer edits.'
    );

    if (markIssued) {
      setOfferDoc(prev => ({ ...prev, status: 'Issued', issuedAt: todayStr }));
      if (
        candidate.currentStage === 'Selected' &&
        validateStageMandatoryFields(candidate, 'Offer Letter').canAdvance
      ) {
        advanceCandidateStage(candidate.id, 'Offer Letter', currentUser?.name);
      }
    }

    setSaveSuccess(markIssued ? 'Issued!' : 'Saved!');
    setTimeout(() => setSaveSuccess(null), 3000);
  };

  const handleResetToStandardTemplate = () => {
    setOfferDoc(prev => ({
      ...prev,
      ...DEFAULT_OFFER_CLAUSES,
      openingText: `Following your application with ${headerDetails.shortCompanyName}, we are pleased to offer you a position subject to the terms and conditions detailed below.`,
      forCompanyLabel: `For ${headerDetails.shortCompanyName}`,
      remunerationText: formatOfferSalaryDisplay(prev.offeredSalary)
    }));
  };

  if (!canViewFinancial) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/90 backdrop-blur-md">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-white">Confidential Offer Letter Restricted</h3>
          <p className="text-xs text-slate-400">
            Official Employment Offer Letters containing remuneration schedules are restricted to HR, General Manager, Management, and Super Admin.
          </p>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold transition"
            >
              Close
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/90 backdrop-blur-md flex justify-center p-2 sm:p-4">
      <div className="w-full max-w-6xl bg-slate-900 border border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col my-auto">
        {/* TOP TOOLBAR */}
        <div className="bg-slate-950 border-b border-slate-800 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-bold text-amber-400 tracking-wide uppercase">
              Employment Offer Letter
            </span>
            <span className="text-slate-600">&middot;</span>
            <span className="text-slate-200 font-semibold">{offerDoc.candidateName}</span>
            <span className="font-mono text-slate-400">({offerDoc.passportNo})</span>
            {offerDoc.status === 'Issued' && (
              <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold">
                Issued
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Letterhead Mode Toggle */}
            <div className="flex items-center bg-slate-900 p-1 rounded-lg border border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => updateField({ useLetterhead: true })}
                className={`px-2.5 py-1 rounded font-semibold transition whitespace-nowrap ${
                  offerDoc.useLetterhead ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Salary Statement Letterhead
              </button>
              <button
                type="button"
                onClick={() => updateField({ useLetterhead: false })}
                className={`px-2.5 py-1 rounded font-semibold transition whitespace-nowrap ${
                  !offerDoc.useLetterhead ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
              >
                Plain Paper
              </button>
            </div>

            {/* View / Edit Mode Switcher */}
            <div className="flex items-center bg-slate-900 p-1 rounded-lg border border-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setMode('edit')}
                className={`px-3 py-1 rounded font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                  mode === 'edit' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Offer</span>
              </button>
              <button
                type="button"
                onClick={() => setMode('preview')}
                className={`px-3 py-1 rounded font-semibold flex items-center gap-1.5 transition whitespace-nowrap ${
                  mode === 'preview' ? 'bg-slate-700 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Preview Only</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleResetToStandardTemplate}
              className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded-lg text-xs font-medium flex items-center gap-1.5 transition whitespace-nowrap"
              title="Reset clauses to standard Employment Offer template"
            >
              <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={() => handleSaveToCandidate(false)}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Draft</span>
            </button>

            <button
              type="button"
              onClick={() => handleSaveToCandidate(true)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition whitespace-nowrap ${
                saveSuccess ? 'bg-emerald-600 text-white' : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              }`}
            >
              {saveSuccess ? <Check className="w-3.5 h-3.5" /> : <Send className="w-3.5 h-3.5" />}
              <span>{saveSuccess || 'Generate & Issue Offer'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              className="px-3.5 py-1.5 bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5 transition whitespace-nowrap"
            >
              {isDownloadingPdf ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{isDownloadingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5 transition whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              <span>Print</span>
            </button>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg transition"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* EDIT FORM DRAWER */}
        {mode === 'edit' && (
          <div className="bg-slate-950 border-b border-slate-800 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <Sliders className="w-4 h-4 text-amber-400" />
                <span className="text-xs font-bold text-white uppercase tracking-wider">
                  Editable Offer Letter Content
                </span>
              </div>

              <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-lg border border-slate-800 text-xs overflow-x-auto whitespace-nowrap max-w-full">
                <button
                  type="button"
                  onClick={() => setActiveFormTab('terms')}
                  className={`px-3 py-1 rounded font-medium shrink-0 ${
                    activeFormTab === 'terms' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400'
                  }`}
                >
                  1. Candidate, Role &amp; Salary (1.1–1.7)
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFormTab('clauses')}
                  className={`px-3 py-1 rounded font-medium shrink-0 ${
                    activeFormTab === 'clauses' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400'
                  }`}
                >
                  2–12. Benefits &amp; Legal Clauses
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFormTab('signatories')}
                  className={`px-3 py-1 rounded font-medium shrink-0 ${
                    activeFormTab === 'signatories' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400'
                  }`}
                >
                  Signatory &amp; Seal
                </button>
              </div>
            </div>

            {activeFormTab === 'terms' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="text-slate-400 block mb-1">Candidate Name («Name_»)</label>
                  <input
                    type="text"
                    value={offerDoc.candidateName}
                    onChange={e => updateField({ candidateName: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-bold"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Offer Date («Date»)</label>
                  <input
                    type="text"
                    value={offerDoc.date}
                    onChange={e => updateField({ date: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">1.1. Position / Title («Job_Trade»)</label>
                  <input
                    type="text"
                    value={offerDoc.jobTrade}
                    onChange={e => updateField({ jobTrade: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-semibold"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">1.2. Date of Joining</label>
                  <input
                    type="text"
                    value={offerDoc.dateOfJoining}
                    onChange={e => updateField({ dateOfJoining: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">1.3. Passport No.</label>
                  <input
                    type="text"
                    value={offerDoc.passportNo}
                    onChange={e => updateField({ passportNo: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">1.4. Contract Duration</label>
                  <input
                    type="text"
                    value={offerDoc.contractDuration}
                    onChange={e => updateField({ contractDuration: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">1.5. Contract Type</label>
                  <input
                    type="text"
                    value={offerDoc.contractType}
                    onChange={e => updateField({ contractType: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">1.6. Sponsorship</label>
                  <input
                    type="text"
                    value={offerDoc.sponsorship}
                    onChange={e => updateField({ sponsorship: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Offered Salary (QAR Numeric)</label>
                  <input
                    type="number"
                    min={0}
                    value={offerDoc.offeredSalary}
                    onChange={e => {
                      const sal = parseFloat(e.target.value) || 0;
                      updateField({
                        offeredSalary: sal,
                        remunerationText: formatOfferSalaryDisplay(sal)
                      });
                    }}
                    className="w-full bg-slate-900 border border-amber-500/60 rounded-lg px-3 py-1.5 text-amber-300 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">1.7. Monthly Total Remuneration</label>
                  <input
                    type="text"
                    value={offerDoc.remunerationText}
                    onChange={e => updateField({ remunerationText: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Reference No</label>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={offerDoc.refNo}
                      onChange={e => updateField({ refNo: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-300 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const nextSequentialRef = computeNextSequentialOfferRefNo({
                          recruitmentCandidates,
                          onboardingCandidates
                        });
                        updateField({ refNo: nextSequentialRef });
                      }}
                      title="Assign next sequential Ref No after last issued offer"
                      className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-lg text-[10px] font-semibold whitespace-nowrap shrink-0 transition"
                    >
                      Next Ref
                    </button>
                  </div>
                </div>
                <div className="sm:col-span-2 lg:col-span-4">
                  <label className="text-slate-400 block mb-1">Opening Paragraph</label>
                  <input
                    type="text"
                    value={offerDoc.openingText}
                    onChange={e => updateField({ openingText: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
              </div>
            )}

            {activeFormTab === 'clauses' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs max-h-64 overflow-y-auto pr-1">
                <div>
                  <label className="text-slate-400 block mb-1">2. Accommodation</label>
                  <input
                    type="text"
                    value={offerDoc.accommodationText}
                    onChange={e => updateField({ accommodationText: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">3. Transportation</label>
                  <input
                    type="text"
                    value={offerDoc.transportationText}
                    onChange={e => updateField({ transportationText: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">4. Food Allowance</label>
                  <input
                    type="text"
                    value={offerDoc.foodAllowanceText}
                    onChange={e => updateField({ foodAllowanceText: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">5. Hours of Work</label>
                  <input
                    type="text"
                    value={offerDoc.hoursOfWorkText}
                    onChange={e => updateField({ hoursOfWorkText: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">6. Air Ticket</label>
                  <input
                    type="text"
                    value={offerDoc.airTicketText}
                    onChange={e => updateField({ airTicketText: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">7. Probation Period</label>
                  <input
                    type="text"
                    value={offerDoc.probationText}
                    onChange={e => updateField({ probationText: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">8. Annual Leave Provisions</label>
                  <input
                    type="text"
                    value={offerDoc.annualLeaveText}
                    onChange={e => updateField({ annualLeaveText: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">9. Sick Leave Entitlement</label>
                  <input
                    type="text"
                    value={offerDoc.sickLeaveText}
                    onChange={e => updateField({ sickLeaveText: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">10. Medical Coverage</label>
                  <input
                    type="text"
                    value={offerDoc.medicalCoverageText}
                    onChange={e => updateField({ medicalCoverageText: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">11. Workmen’s Compensation Insurance</label>
                  <input
                    type="text"
                    value={offerDoc.workmensCompText}
                    onChange={e => updateField({ workmensCompText: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-slate-400 block mb-1">12. End of Service Benefits</label>
                  <input
                    type="text"
                    value={offerDoc.eosbText}
                    onChange={e => updateField({ eosbText: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-slate-400 block mb-1">Closing Policy Paragraph</label>
                  <input
                    type="text"
                    value={offerDoc.closingPolicyText}
                    onChange={e => updateField({ closingPolicyText: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
              </div>
            )}

            {activeFormTab === 'signatories' && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs items-end">
                  <div>
                    <label className="text-slate-400 block mb-1">For Company Heading</label>
                    <input
                      type="text"
                      value={offerDoc.forCompanyLabel}
                      onChange={e => updateField({ forCompanyLabel: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-bold"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Authorized Signatory</label>
                    <select
                      value={offerDoc.hrManagerName}
                      onChange={e => {
                        const match = AUTHORIZED_SIGNATORIES.find(s => s.name === e.target.value);
                        updateField({
                          hrManagerName: e.target.value,
                          hrManagerTitle: match?.designation || offerDoc.hrManagerTitle
                        });
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-200"
                    >
                      {AUTHORIZED_SIGNATORIES.map(s => (
                        <option key={s.id} value={s.name}>
                          {s.name} ({s.designation})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">Signatory Title</label>
                    <input
                      type="text"
                      value={offerDoc.hrManagerTitle}
                      onChange={e => updateField({ hrManagerTitle: e.target.value })}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-3 pb-1">
                    <label className="flex items-center space-x-1.5 cursor-pointer text-slate-200">
                      <input
                        type="checkbox"
                        checked={offerDoc.showSignatoryName}
                        onChange={e => updateField({ showSignatoryName: e.target.checked })}
                        className="rounded bg-slate-900 border-slate-700 text-amber-500 w-4 h-4"
                      />
                      <span>Show Name</span>
                    </label>
                    <label className="flex items-center space-x-1.5 cursor-pointer text-slate-200">
                      <input
                        type="checkbox"
                        checked={offerDoc.includeSignature}
                        onChange={e => updateField({ includeSignature: e.target.checked })}
                        className="rounded bg-slate-900 border-slate-700 text-amber-500 w-4 h-4"
                      />
                      <span>Signature</span>
                    </label>
                    <label className="flex items-center space-x-1.5 cursor-pointer text-slate-200">
                      <input
                        type="checkbox"
                        checked={offerDoc.includeSeal}
                        onChange={e => updateField({ includeSeal: e.target.checked })}
                        className="rounded bg-slate-900 border-slate-700 text-amber-500 w-4 h-4"
                      />
                      <span>Seal</span>
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-800/80 text-xs items-center">
                  <div>
                    <label className="text-slate-400 block mb-1">
                      Signature Size ({offerDoc.signatureSize}px)
                    </label>
                    <input
                      type="range"
                      min={35}
                      max={240}
                      value={offerDoc.signatureSize}
                      onChange={e => updateField({ signatureSize: Number(e.target.value) })}
                      className="w-full accent-amber-500"
                    />
                  </div>
                  <div>
                    <label className="text-slate-400 block mb-1">
                      Official Seal Size ({offerDoc.sealSize}px)
                    </label>
                    <input
                      type="range"
                      min={45}
                      max={220}
                      value={offerDoc.sealSize}
                      onChange={e => updateField({ sealSize: Number(e.target.value) })}
                      className="w-full accent-amber-500"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                    <span>Drag signature/seal corners in preview</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateField({
                          signatureSize: 78,
                          sealSize: 96,
                          sealOffset: 0,
                          signatureOffset: 0,
                          signatureOffsetY: 0
                        })
                      }
                      className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg font-semibold whitespace-nowrap shrink-0 transition"
                    >
                      Reset Sign &amp; Seal
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* LIVE SALARY STATEMENT LETTERHEAD DOCUMENT PREVIEW */}
        <div className="p-4 sm:p-8 bg-slate-800/40 overflow-x-auto flex-1">
          <EmploymentOfferPreviewSheet
            offer={offerDoc}
            companyInfo={{
              companyName: company?.name,
              companyNameArabic: company?.nameArabic,
              companyCrNumber: company?.crNumber,
              companyTaxNumber: company?.taxNumber,
              companyAddress: company?.address,
              companyCity: company?.city,
              companyCountry: company?.country,
              companyPhone: company?.phone,
              companyEmail: company?.email,
              companyWebsite: company?.website,
              companyPobox: company?.pobox,
              logoUrl: company?.logo || company?.logoUrl
            }}
            onSignatureSizeChange={newSize => updateField({ signatureSize: newSize })}
            onSignatureOffsetChange={(newX, newY) =>
              updateField({ signatureOffset: newX, signatureOffsetY: newY })
            }
            onSealSizeChange={newSize => updateField({ sealSize: newSize })}
            onSealOffsetChange={newOffset => updateField({ sealOffset: newOffset })}
          />
        </div>
      </div>
    </div>
  );
};
