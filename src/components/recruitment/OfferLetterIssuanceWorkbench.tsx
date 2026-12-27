import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  FileText,
  Upload,
  Download,
  Printer,
  CheckCircle2,
  AlertCircle,
  Users,
  Edit3,
  Eye,
  Plus,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Sliders,
  Sparkles,
  Check,
  RotateCcw,
  Search,
  Lock,
  Layers,
  Send,
  Loader2
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import {
  canViewSalary,
  RecruitmentCandidate
} from '../../types';
import { DEFAULT_COMPANY_NAME_EN, getCompanySlug } from '../../utils/companyBrandSync';
import {
  AUTHORIZED_SIGNATORIES,
  buildCompanyHeaderDetails
} from '../OfficialLetterHead';
import {
  EmploymentOfferDocumentData,
  DEFAULT_OFFER_CLAUSES,
  buildDefaultOfferData,
  offerFromRecruitmentCandidate,
  offerFromOnboardingCandidate,
  offerFromAtsApplicant,
  downloadBulkOfferSampleExcel,
  parseBulkOfferExcelFile,
  formatOfferSalaryDisplay,
  validateOfferDocument,
  openEmploymentOfferPrintWindow,
  downloadEmploymentOfferPdf,
  buildOfferPdfFilename,
  generateOfferRefNo,
  collectIssuedOfferRefs,
  computeNextSequentialOfferRefNo,
  getNextSequentialOfferRefNo
} from '../../utils/offerLetterTemplateUtils';
import { EmploymentOfferPreviewSheet } from './EmploymentOfferPreviewSheet';
import { formatDDMMMYYYY, validateStageMandatoryFields } from '../../utils/recruitmentHelpers';

interface OfferLetterIssuanceWorkbenchProps {
  initialCandidateId?: string | null;
  onConsumeInitialCandidate?: () => void;
  onOpenCandidateDetail?: (candidateId: string) => void;
}

export const OfferLetterIssuanceWorkbench: React.FC<OfferLetterIssuanceWorkbenchProps> = ({
  initialCandidateId = null,
  onConsumeInitialCandidate,
  onOpenCandidateDetail
}) => {
  const {
    company,
    currentRole,
    currentUser,
    recruitmentCandidates,
    onboardingCandidates,
    jobApplicants,
    jobPostings,
    departments,
    projects,
    addBatchRecruitmentCandidates,
    updateBatchRecruitmentCandidates,
    updateOnboardingCandidate,
    updateApplicantStage,
    updateJobApplicant
  } = useHR();

  const canViewFinancial = canViewSalary(currentRole, currentUser);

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

  // Workbench section mode: 'selected' | 'bulk-excel' | 'studio'
  const [activeMode, setActiveMode] = useState<'selected' | 'bulk-excel' | 'studio'>('selected');

  // Queued offers (staged for editing & final generation)
  const [offerQueue, setOfferQueue] = useState<EmploymentOfferDocumentData[]>([]);
  const [activeOfferIndex, setActiveOfferIndex] = useState<number>(0);

  // Selected candidates table selection state
  const [sourceSearch, setSourceSearch] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'ready' | 'issued' | 'all'>('ready');
  const [checkedSourceKeys, setCheckedSourceKeys] = useState<Record<string, boolean>>({});

  // Excel import options & status
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isImportingExcel, setIsImportingExcel] = useState(false);
  const [importedFileName, setImportedFileName] = useState<string | null>(null);
  const [syncExcelToPipeline, setSyncExcelToPipeline] = useState(true);

  // Editor Studio sub-tab & live view layout
  const [editorTab, setEditorTab] = useState<'terms' | 'clauses' | 'letterhead'>('terms');
  const [studioLayout, setStudioLayout] = useState<'split' | 'preview'>('split');

  // Notification banner & PDF download state
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [notice, setNotice] = useState<{ message: string; isError?: boolean } | null>(null);
  const showNotice = (message: string, isError = false) => {
    setNotice({ message, isError });
    setTimeout(() => setNotice(null), 6500);
  };

  // Preload initial candidate if navigated from 8-stage pipeline card
  useEffect(() => {
    if (!initialCandidateId) return;
    const found = recruitmentCandidates.find(c => c.id === initialCandidateId);
    if (found) {
      setOfferQueue(prev => {
        const existingIdx = prev.findIndex(
          o => o.sourceType === 'pipeline-8stage' && o.sourceId === found.id
        );
        if (existingIdx >= 0) {
          setActiveOfferIndex(existingIdx);
          return prev;
        }
        const nextSeqRef = computeNextSequentialOfferRefNo({
          recruitmentCandidates,
          onboardingCandidates,
          reservedRefs: prev.map(q => q.refNo)
        });
        const offer = offerFromRecruitmentCandidate(found, headerDetails.shortCompanyName, nextSeqRef);
        const next = [offer, ...prev];
        setActiveOfferIndex(0);
        return next;
      });
      setActiveMode('studio');
    }
    onConsumeInitialCandidate?.();
  }, [
    initialCandidateId,
    recruitmentCandidates,
    onboardingCandidates,
    headerDetails.shortCompanyName,
    onConsumeInitialCandidate
  ]);

  // Unified list of Selected / Pre-Offer / Offer-Stage candidates across Recruitment & Joining
  const unifiedCandidateDirectory = useMemo(() => {
    const items: Array<{
      key: string;
      sourceType: 'pipeline-8stage' | 'onboarding' | 'ats';
      sourceId: string;
      name: string;
      position: string;
      department: string;
      passportNo: string;
      salary: number;
      stageLabel: string;
      isReadyForOffer: boolean;
      isOfferIssued: boolean;
      offerRefNo?: string;
      buildOffer: (nextSeqRef?: string) => EmploymentOfferDocumentData;
    }> = [];

    // 1. 8-Stage Pipeline Candidates
    recruitmentCandidates
      .filter(c => c.exitStatus === 'Active')
      .forEach(c => {
        const isReady = c.currentStage === 'Selected' || (c.currentStage === 'Offer Letter' && c.offerLetter?.status === 'Draft');
        const isIssued = c.offerLetter?.status === 'Issued' || c.offerLetter?.status === 'Signed';
        items.push({
          key: `p8-${c.id}`,
          sourceType: 'pipeline-8stage',
          sourceId: c.id,
          name: c.candidateName,
          position: c.position,
          department: c.department,
          passportNo: c.passportNo || '—',
          salary: c.totalSalary || 0,
          stageLabel: `8-Stage: ${c.currentStage}`,
          isReadyForOffer: isReady,
          isOfferIssued: isIssued,
          offerRefNo: c.offerLetter?.refNo,
          buildOffer: nextSeqRef =>
            offerFromRecruitmentCandidate(c, headerDetails.shortCompanyName, nextSeqRef)
        });
      });

    // 2. Onboarding Candidates
    onboardingCandidates
      .filter(c => c.stage !== 'Joined')
      .forEach(c => {
        const isReady = c.stage === 'Interview Cleared' || (c.stage === 'Offer Letter Issued' && c.offerStatus !== 'Accepted');
        const isIssued = c.offerStatus === 'Issued' || c.offerStatus === 'Accepted' || c.stage === 'Offer Letter Issued';
        items.push({
          key: `onb-${c.id}`,
          sourceType: 'onboarding',
          sourceId: c.id,
          name: c.candidateName,
          position: c.designation || c.jobTitle,
          department: c.department,
          passportNo: c.passportNo || '—',
          salary: c.grossSalary || 0,
          stageLabel: `Onboarding: ${c.stage}`,
          isReadyForOffer: isReady,
          isOfferIssued: isIssued,
          offerRefNo: c.offerLetterRefNo,
          buildOffer: nextSeqRef =>
            offerFromOnboardingCandidate(c, headerDetails.shortCompanyName, nextSeqRef)
        });
      });

    // 3. ATS Applicants (Selected / Interview / Trade Test / Offer stage)
    jobApplicants
      .filter(a => a.stage !== 'Hired')
      .forEach(a => {
        const job = jobPostings.find(j => j.id === a.jobPostingId);
        const isReady = ['Screening / Review', 'Technical Interview', 'Trade Test', 'Medical Commission'].includes(a.stage);
        const isIssued = a.stage === 'Offer Letter Issued';
        items.push({
          key: `ats-${a.id}`,
          sourceType: 'ats',
          sourceId: a.id,
          name: a.candidateName,
          position: a.currentDesignation || a.jobTitle,
          department: job?.department || departments[0]?.name || 'Operations Division',
          passportNo: a.qidNumber || '—',
          salary: a.offerSalaryQAR || a.expectedSalaryQAR || 0,
          stageLabel: `ATS: ${a.stage}`,
          isReadyForOffer: isReady,
          isOfferIssued: isIssued,
          buildOffer: nextSeqRef =>
            offerFromAtsApplicant(
              a,
              job?.department || departments[0]?.name || 'Operations Division',
              job?.project || projects[0]?.name || 'General Operations',
              headerDetails.shortCompanyName,
              nextSeqRef
            )
        });
      });

    return items;
  }, [
    recruitmentCandidates,
    onboardingCandidates,
    jobApplicants,
    jobPostings,
    departments,
    projects,
    headerDetails.shortCompanyName
  ]);

  const filteredDirectory = useMemo(() => {
    const q = sourceSearch.trim().toLowerCase();
    return unifiedCandidateDirectory.filter(item => {
      if (sourceFilter === 'ready' && !item.isReadyForOffer) return false;
      if (sourceFilter === 'issued' && !item.isOfferIssued) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.position.toLowerCase().includes(q) ||
        item.department.toLowerCase().includes(q) ||
        item.passportNo.toLowerCase().includes(q)
      );
    });
  }, [unifiedCandidateDirectory, sourceSearch, sourceFilter]);

  const selectedSourceCount = useMemo(
    () => Object.values(checkedSourceKeys).filter(Boolean).length,
    [checkedSourceKeys]
  );

  // Queue helpers
  const appendOffersToQueue = (newOffers: EmploymentOfferDocumentData[], openStudio = true) => {
    setOfferQueue(prev => {
      const existingMap = new Map<string, number>();
      prev.forEach((o, idx) => {
        if (o.sourceId) existingMap.set(`${o.sourceType}:${o.sourceId}`, idx);
      });
      const updated = [...prev];
      let firstNewIndex = -1;
      newOffers.forEach(item => {
        if (item.sourceId && existingMap.has(`${item.sourceType}:${item.sourceId}`)) {
          const idx = existingMap.get(`${item.sourceType}:${item.sourceId}`)!;
          if (firstNewIndex === -1) firstNewIndex = idx;
        } else {
          if (firstNewIndex === -1) firstNewIndex = updated.length;
          updated.push(item);
        }
      });
      if (openStudio && firstNewIndex >= 0) {
        setActiveOfferIndex(firstNewIndex);
      }
      return updated;
    });
    if (openStudio) setActiveMode('studio');
  };

  const handleQueueCheckedCandidates = () => {
    const chosen = unifiedCandidateDirectory.filter(i => checkedSourceKeys[i.key]);
    if (chosen.length === 0) {
      showNotice('Select at least one candidate to prepare offer letters.', true);
      return;
    }
    const existingKeys = new Set(
      offerQueue.filter(q => q.sourceId).map(q => `${q.sourceType}:${q.sourceId}`)
    );
    const runningReserved: (string | undefined | null)[] = offerQueue.map(q => q.refNo);
    const built = chosen.map(item => {
      if (existingKeys.has(`${item.sourceType}:${item.sourceId}`)) {
        return item.buildOffer();
      }
      const nextSeqRef = computeNextSequentialOfferRefNo({
        recruitmentCandidates,
        onboardingCandidates,
        reservedRefs: runningReserved
      });
      const offer = item.buildOffer(nextSeqRef);
      runningReserved.push(offer.refNo);
      return offer;
    });
    appendOffersToQueue(built, true);
    setCheckedSourceKeys({});
    showNotice(`${built.length} selected candidate(s) loaded into Offer Letter Editor.`);
  };

  const handleOpenSingleSourceCandidate = (
    item: (typeof unifiedCandidateDirectory)[number]
  ) => {
    const nextSeqRef = computeNextSequentialOfferRefNo({
      recruitmentCandidates,
      onboardingCandidates,
      reservedRefs: offerQueue.map(q => q.refNo)
    });
    appendOffersToQueue([item.buildOffer(nextSeqRef)], true);
  };

  const handleAddManualCandidateRow = () => {
    const nextSeqRef = computeNextSequentialOfferRefNo({
      recruitmentCandidates,
      onboardingCandidates,
      reservedRefs: offerQueue.map(q => q.refNo)
    });
    const blank = buildDefaultOfferData(
      {
        sourceType: 'manual',
        refNo: nextSeqRef,
        candidateName: 'New Selected Candidate',
        jobTrade: 'Site Engineer',
        passportNo: '',
        offeredSalary: 3500,
        department: departments[0]?.name || 'Operations Division',
        project: projects[0]?.name || 'General Operations'
      },
      headerDetails.shortCompanyName
    );
    setOfferQueue(prev => {
      const next = [...prev, blank];
      setActiveOfferIndex(next.length - 1);
      return next;
    });
    setActiveMode('studio');
  };

  const handleDownloadSampleExcel = async () => {
    try {
      const targetCompany = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
      await downloadBulkOfferSampleExcel(targetCompany);
      showNotice(`Sample Excel template downloaded: ${getCompanySlug(targetCompany)}_Bulk_Offer_Letter_Template.xlsx`);
    } catch (err) {
      showNotice('Unable to generate sample Excel template.', true);
    }
  };

  const handleExcelFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsImportingExcel(true);
    try {
      const issuedRefs = collectIssuedOfferRefs(recruitmentCandidates, onboardingCandidates);
      const result = await parseBulkOfferExcelFile(file, {
        fileName: file.name,
        shortCompanyName: headerDetails.shortCompanyName,
        existingIssuedRefs: issuedRefs,
        existingReservedRefs: offerQueue.map(q => q.refNo)
      });
      if (result.offers.length === 0) {
        showNotice(
          `No candidate rows found in "${file.name}". Download the sample template to verify column headers.`,
          true
        );
      } else {
        setImportedFileName(file.name);
        setOfferQueue(prev => {
          const next = [...prev, ...result.offers];
          setActiveOfferIndex(prev.length);
          return next;
        });
        showNotice(
          `Imported ${result.offers.length} candidate(s) from "${file.name}" (${result.validCount} ready, ${result.invalidCount} need review).`
        );
      }
    } catch (err) {
      showNotice(
        `Failed to read "${file.name}". Please ensure it is a valid .xlsx Excel workbook.`,
        true
      );
    } finally {
      setIsImportingExcel(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const activeOffer = offerQueue[activeOfferIndex] || null;

  const updateOfferAtIndex = (
    index: number,
    patch: Partial<EmploymentOfferDocumentData>
  ) => {
    setOfferQueue(prev =>
      prev.map((item, idx) => {
        if (idx !== index) return item;
        const merged: EmploymentOfferDocumentData = { ...item, ...patch };
        if (patch.offeredSalary !== undefined && patch.remunerationText === undefined) {
          merged.remunerationText = formatOfferSalaryDisplay(patch.offeredSalary);
        }
        merged.validationErrors = validateOfferDocument(merged);
        return merged;
      })
    );
  };

  const handleApplyTemplateClausesToAll = () => {
    if (!activeOffer || offerQueue.length <= 1) return;
    setOfferQueue(prev =>
      prev.map(item => ({
        ...item,
        date: activeOffer.date,
        dateOfJoining: activeOffer.dateOfJoining,
        contractDuration: activeOffer.contractDuration,
        contractType: activeOffer.contractType,
        sponsorship: activeOffer.sponsorship,
        openingText: activeOffer.openingText,
        accommodationText: activeOffer.accommodationText,
        transportationText: activeOffer.transportationText,
        foodAllowanceText: activeOffer.foodAllowanceText,
        hoursOfWorkText: activeOffer.hoursOfWorkText,
        airTicketText: activeOffer.airTicketText,
        probationText: activeOffer.probationText,
        annualLeaveText: activeOffer.annualLeaveText,
        sickLeaveText: activeOffer.sickLeaveText,
        medicalCoverageText: activeOffer.medicalCoverageText,
        workmensCompText: activeOffer.workmensCompText,
        eosbText: activeOffer.eosbText,
        closingPolicyText: activeOffer.closingPolicyText,
        forCompanyLabel: activeOffer.forCompanyLabel,
        hrManagerTitle: activeOffer.hrManagerTitle,
        hrManagerName: activeOffer.hrManagerName,
        showSignatoryName: activeOffer.showSignatoryName,
        includeSignature: activeOffer.includeSignature,
        includeSeal: activeOffer.includeSeal,
        useLetterhead: activeOffer.useLetterhead,
        signatureSize: activeOffer.signatureSize,
        sealSize: activeOffer.sealSize,
        sealOffset: activeOffer.sealOffset,
        signatureOffset: activeOffer.signatureOffset,
        signatureOffsetY: activeOffer.signatureOffsetY
      }))
    );
    showNotice(
      `Applied template terms, clauses (2–12), letterhead & signatory settings to all ${offerQueue.length} queued offer(s).`
    );
  };

  const handleResetActiveClauses = () => {
    if (!activeOffer) return;
    updateOfferAtIndex(activeOfferIndex, {
      ...DEFAULT_OFFER_CLAUSES,
      openingText: `Following your application with ${headerDetails.shortCompanyName}, we are pleased to offer you a position subject to the terms and conditions detailed below.`,
      forCompanyLabel: `For ${headerDetails.shortCompanyName}`,
      remunerationText: formatOfferSalaryDisplay(activeOffer.offeredSalary)
    });
    showNotice('Reset clauses to standard Employment Offer template.');
  };

  const removeQueueItem = (index: number) => {
    setOfferQueue(prev => {
      const next = prev.filter((_, i) => i !== index);
      if (activeOfferIndex >= next.length) {
        setActiveOfferIndex(Math.max(0, next.length - 1));
      }
      return next;
    });
  };

  // Persist issued offer letters cleanly to HRContext (8-stage pipeline, Onboarding, ATS, and Bulk Excel)
  const persistOffersAsIssued = (
    offersToIssue: EmploymentOfferDocumentData[],
    printAfter = false
  ) => {
    const validOffers = offersToIssue.filter(o => validateOfferDocument(o).length === 0);
    if (validOffers.length === 0) {
      showNotice(
        'Cannot generate final offer letters: fill in Candidate Name, Position/Trade, Passport No, and Offered Salary for at least one row.',
        true
      );
      return;
    }

    const todayStr = formatDDMMMYYYY(new Date());
    const todayIso = new Date().toISOString().split('T')[0];

    // Ensure every newly issued offer has a unique sequential Ref No continuing from last issued
    const baseIssuedRefs = collectIssuedOfferRefs(recruitmentCandidates, onboardingCandidates);
    const seenIssuedSet = new Set(baseIssuedRefs.map(r => r.toUpperCase()));
    const normalizedOffers = validOffers.map(o => {
      const trimmedRef = o.refNo?.trim();
      const shouldPreserveOwnRef = o.status === 'Issued' || o.status === 'Signed';
      if (trimmedRef && (shouldPreserveOwnRef || !seenIssuedSet.has(trimmedRef.toUpperCase()))) {
        seenIssuedSet.add(trimmedRef.toUpperCase());
        return o;
      }
      const nextRef = getNextSequentialOfferRefNo({
        issuedRefs: baseIssuedRefs,
        reservedRefs: Array.from(seenIssuedSet)
      });
      seenIssuedSet.add(nextRef.toUpperCase());
      return { ...o, refNo: nextRef };
    });
    const normalizedById = new Map(normalizedOffers.map(o => [o.id, o]));

    const pipelineUpdates: Array<{
      id: string;
      data: Partial<RecruitmentCandidate>;
      logReason?: string;
      logAction?: string;
      newStage?: RecruitmentCandidate['currentStage'];
    }> = [];
    const newPipelineCreations: Array<
      Omit<RecruitmentCandidate, 'id' | 'createdAt' | 'updatedAt' | 'history' | 'documents'> & {
        initialHistoryAction?: string;
        initialHistoryDetails?: string;
      }
    > = [];

    const buildOfferDetailsPayload = (
      o: EmploymentOfferDocumentData,
      existing?: RecruitmentCandidate['offerLetter']
    ): RecruitmentCandidate['offerLetter'] => ({
      refNo: o.refNo || generateOfferRefNo(),
      issueDate: o.date || todayStr,
      validityDate:
        existing?.validityDate ||
        formatDDMMMYYYY(new Date(Date.now() + 15 * 24 * 60 * 60 * 1000)),
      jobTitle: o.jobTrade,
      basicSalary: o.basicSalary || o.offeredSalary,
      housingAllowance: o.housingAllowance || 0,
      foodAllowance: o.foodAllowance || 0,
      transportAllowance: o.transportAllowance || 0,
      otherAllowance: o.otherAllowance || 0,
      totalSalaryQAR: o.offeredSalary,
      probationMonths: 6,
      workingHoursPerWeek: 48,
      annualLeaveDays: 21,
      gratuityTerms: o.eosbText,
      airTicketEntitlement: o.airTicketText,
      visaExpensesBorneByEmployer: true,
      noticePeriodMonths: 1,
      status: 'Issued',
      issuedAt: todayStr,
      legalCounselNote: existing?.legalCounselNote || 'Standard Employment Offer',
      dateOfJoining: o.dateOfJoining,
      contractDuration: o.contractDuration,
      contractType: o.contractType,
      sponsorship: o.sponsorship,
      remunerationText: o.remunerationText,
      accommodationText: o.accommodationText,
      transportationText: o.transportationText,
      foodAllowanceText: o.foodAllowanceText,
      hoursOfWorkText: o.hoursOfWorkText,
      airTicketText: o.airTicketText,
      probationText: o.probationText,
      annualLeaveText: o.annualLeaveText,
      sickLeaveText: o.sickLeaveText,
      medicalCoverageText: o.medicalCoverageText,
      workmensCompText: o.workmensCompText,
      eosbText: o.eosbText,
      openingText: o.openingText,
      closingPolicyText: o.closingPolicyText,
      forCompanyLabel: o.forCompanyLabel,
      hrManagerName: o.hrManagerName,
      hrManagerTitle: o.hrManagerTitle,
      showSignatoryName: o.showSignatoryName,
      useLetterhead: o.useLetterhead,
      includeSignature: o.includeSignature,
      includeSeal: o.includeSeal,
      signatureSize: o.signatureSize,
      sealSize: o.sealSize,
      sealOffset: o.sealOffset,
      signatureOffset: o.signatureOffset,
      signatureOffsetY: o.signatureOffsetY
    });

    normalizedOffers.forEach(o => {
      if (o.sourceType === 'pipeline-8stage' && o.sourceId) {
        const existingCand = recruitmentCandidates.find(c => c.id === o.sourceId);
        if (existingCand) {
          const canAdvanceToOffer =
            existingCand.currentStage === 'Selected' &&
            validateStageMandatoryFields(existingCand, 'Offer Letter').canAdvance;
          pipelineUpdates.push({
            id: existingCand.id,
            newStage: canAdvanceToOffer ? 'Offer Letter' : undefined,
            logAction:
              canAdvanceToOffer
                ? 'Offer Letter Issued & Advanced to Stage 2'
                : 'Official Offer Letter Issued',
            logReason: `Generated Employment Offer (${o.refNo}) for ${o.jobTrade} at ${o.remunerationText}.`,
            data: {
              candidateName: o.candidateName,
              position: o.jobTrade,
              passportNo: o.passportNo,
              totalSalary: o.offeredSalary,
              offerLetter: buildOfferDetailsPayload(o, existingCand.offerLetter)
            }
          });
        }
      } else if (o.sourceType === 'onboarding' && o.sourceId) {
        updateOnboardingCandidate(o.sourceId, {
          designation: o.jobTrade,
          jobTitle: o.jobTrade,
          passportNo: o.passportNo,
          grossSalary: o.offeredSalary,
          offerLetterRefNo: o.refNo,
          offerDate: todayIso,
          offerStatus: 'Issued',
          offerIssuedAt: todayIso,
          stage: 'Offer Letter Issued'
        });
      } else if (o.sourceType === 'ats' && o.sourceId) {
        updateJobApplicant(o.sourceId, {
          offerSalaryQAR: o.offeredSalary
        });
        updateApplicantStage(
          o.sourceId,
          'Offer Letter Issued',
          `Issued Employment Offer ${o.refNo}`
        );
      } else if (
        (o.sourceType === 'excel' || o.sourceType === 'manual') &&
        syncExcelToPipeline &&
        !o.sourceId
      ) {
        newPipelineCreations.push({
          candidateName: o.candidateName.trim(),
          nationality: o.nationality || 'Indian',
          passportNo: o.passportNo.trim(),
          passportExpiry: o.passportExpiry || '31-Dec-2030',
          dob: o.dob || '01-Jan-1992',
          phone: o.phone || '—',
          email: o.email || `${o.candidateName.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@candidate.local`,
          position: o.jobTrade.trim(),
          department: o.department || departments[0]?.name || 'Operations Division',
          project: o.project || projects[0]?.name || 'General Operations',
          basicSalary: o.basicSalary || o.offeredSalary,
          housingAllowance: o.housingAllowance || 0,
          transportAllowance: o.transportAllowance || 0,
          foodAllowance: o.foodAllowance || 0,
          otherAllowance: o.otherAllowance || 0,
          totalSalary: o.offeredSalary,
          currentStage: 'Offer Letter',
          exitStatus: 'Active',
          offerLetter: buildOfferDetailsPayload(o),
          visa: { status: 'Not Started' },
          qvc: { status: 'Appointment Pending' },
          airTicket: { status: 'Requested' },
          joining: {
            status: 'Awaiting Arrival',
            joiningDate: o.dateOfJoining !== 'ASAP' ? o.dateOfJoining : undefined,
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
          convertedToEmployee: false,
          initialHistoryAction:
            o.sourceType === 'excel'
              ? 'Bulk Excel Offer Letter Issued'
              : 'Offer Letter Issued',
          initialHistoryDetails: `Employment Offer ${o.refNo} generated & issued for ${o.jobTrade} (${o.remunerationText}).`
        });
      }
    });

    if (pipelineUpdates.length > 0) {
      updateBatchRecruitmentCandidates(pipelineUpdates);
    }

    let createdRecords: RecruitmentCandidate[] = [];
    if (newPipelineCreations.length > 0) {
      createdRecords = addBatchRecruitmentCandidates(newPipelineCreations);
    }

    // Update queue statuses & link newly created 8-stage IDs so re-issuing updates rather than duplicates
    let createdCursor = 0;
    setOfferQueue(prev =>
      prev.map(item => {
        const issuedOffer = normalizedById.get(item.id);
        if (!issuedOffer) return item;
        let nextSourceType = item.sourceType;
        let nextSourceId = item.sourceId;
        if (
          (item.sourceType === 'excel' || item.sourceType === 'manual') &&
          syncExcelToPipeline &&
          !item.sourceId &&
          createdRecords[createdCursor]
        ) {
          nextSourceType = 'pipeline-8stage';
          nextSourceId = createdRecords[createdCursor].id;
          createdCursor += 1;
        }
        return {
          ...item,
          refNo: issuedOffer.refNo,
          sourceType: nextSourceType,
          sourceId: nextSourceId,
          status: 'Issued',
          issuedAt: todayStr
        };
      })
    );

    showNotice(
      `Successfully generated & issued ${normalizedOffers.length} final offer letter(s)${
        createdRecords.length > 0 ? ` (${createdRecords.length} added to 8-Stage Pipeline at Offer Letter stage)` : ''
      }.`
    );

    if (printAfter) {
      openEmploymentOfferPrintWindow(normalizedOffers, headerDetails);
    }
  };

  const handleDownloadPdf = async (
    offersToDownload: EmploymentOfferDocumentData[],
    requireValidOnly = false
  ) => {
    if (!canViewFinancial || isDownloadingPdf) return;
    const targets = requireValidOnly
      ? offersToDownload.filter(o => validateOfferDocument(o).length === 0)
      : offersToDownload;

    if (targets.length === 0) {
      showNotice(
        'Cannot download PDF: fill in Candidate Name, Position/Trade, Passport No, and Offered Salary for at least one row.',
        true
      );
      return;
    }

    setIsDownloadingPdf(true);
    try {
      const targetFilename = buildOfferPdfFilename(targets);
      await downloadEmploymentOfferPdf(targets, headerDetails, targetFilename);
      showNotice(`Downloaded PDF: ${targetFilename}`);
    } catch (err) {
      console.error('Failed to export offer letter PDF:', err);
      showNotice('Failed to generate offer letter PDF. Please try Print or retry.', true);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  if (!canViewFinancial) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center space-y-3">
        <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
          <Lock className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-white">Offer Letter Issuance Restricted</h3>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Generating and issuing Employment Offer Letters with salary packages is restricted to HR, General Manager, Management, and Super Admin.
        </p>
      </div>
    );
  }

  const validQueueCount = offerQueue.filter(o => validateOfferDocument(o).length === 0).length;

  return (
    <div className="space-y-5">
      {/* Feedback Banner */}
      {notice && (
        <div
          className={`p-4 rounded-xl flex items-center justify-between gap-4 border text-xs shadow-lg ${
            notice.isError
              ? 'bg-rose-950/90 border-rose-500/60 text-rose-200'
              : 'bg-emerald-950/90 border-emerald-500/60 text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {notice.isError ? (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span className="font-medium">{notice.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs underline opacity-80 hover:opacity-100 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Workbench Header & Workflow Mode Switcher */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-white tracking-tight flex items-center gap-2">
              <FileText className="w-5 h-5 text-amber-400" />
              <span>Offer Letter Issuance &amp; Bulk Excel Center</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Issue editable Employment Offer Letters using the official Salary Statement letterhead for selected candidates or bulk-imported Excel batches.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownloadSampleExcel}
              className="px-3.5 py-2 bg-slate-950 hover:bg-slate-800 text-sky-300 border border-sky-500/40 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Sample Excel Template</span>
            </button>

            <button
              type="button"
              onClick={handleAddManualCandidateRow}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition"
            >
              <Plus className="w-3.5 h-3.5 text-amber-400" />
              <span>New Custom Offer</span>
            </button>
          </div>
        </div>

        {/* 3-Step Workflow Switcher */}
        <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveMode('selected')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition ${
                activeMode === 'selected'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>1. Selected Employees ({unifiedCandidateDirectory.filter(i => i.isReadyForOffer).length} ready)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveMode('bulk-excel')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition ${
                activeMode === 'bulk-excel'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              <span>2. Bulk Excel Import</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveMode('studio')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition ${
                activeMode === 'studio'
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>3. Edit &amp; Generate Offer Letters</span>
              <span
                className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                  activeMode === 'studio'
                    ? 'bg-slate-950 text-amber-300 font-bold'
                    : 'bg-slate-800 text-amber-300'
                }`}
              >
                {offerQueue.length}
              </span>
            </button>
          </div>

          {offerQueue.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isDownloadingPdf}
                onClick={() => handleDownloadPdf(offerQueue, true)}
                className="px-3.5 py-2 bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5 shadow transition"
              >
                {isDownloadingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{isDownloadingPdf ? 'Generating PDF...' : `Download All PDF (${validQueueCount})`}</span>
              </button>
              <button
                type="button"
                onClick={() => persistOffersAsIssued(offerQueue, true)}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5 shadow transition"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Generate, Issue &amp; Print All ({validQueueCount})</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* MODE 1: SELECTED EMPLOYEES / CANDIDATES FROM RECRUITMENT & JOINING */}
      {/* ===================================================================== */}
      {activeMode === 'selected' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
          <div className="p-4 border-b border-slate-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={sourceSearch}
                  onChange={e => setSourceSearch(e.target.value)}
                  placeholder="Search selected candidates by name, trade, passport..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg p-1 text-xs">
                {(
                  [
                    { id: 'ready', label: 'Selected / Ready' },
                    { id: 'issued', label: 'Offer Issued' },
                    { id: 'all', label: 'All Active' }
                  ] as const
                ).map(tab => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSourceFilter(tab.id)}
                    className={`px-3 py-1 rounded font-medium transition ${
                      sourceFilter === tab.id
                        ? 'bg-amber-500 text-slate-950 font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {selectedSourceCount > 0 && (
                <button
                  type="button"
                  onClick={handleQueueCheckedCandidates}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5 shadow transition"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit &amp; Issue Selected ({selectedSourceCount})</span>
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[760px]">
              <thead className="bg-slate-950 text-slate-400 uppercase font-mono text-[10px] border-b border-slate-800">
                <tr>
                  <th className="py-3 px-3 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all visible candidates"
                      checked={
                        filteredDirectory.length > 0 &&
                        filteredDirectory.every(i => checkedSourceKeys[i.key])
                      }
                      onChange={e => {
                        const next = { ...checkedSourceKeys };
                        filteredDirectory.forEach(i => {
                          next[i.key] = e.target.checked;
                        });
                        setCheckedSourceKeys(next);
                      }}
                      className="rounded border-slate-600 bg-slate-900 text-amber-500"
                    />
                  </th>
                  <th className="py-3 px-3">Candidate Name</th>
                  <th className="py-3 px-3">Position / Trade</th>
                  <th className="py-3 px-3">Passport / ID</th>
                  <th className="py-3 px-3">Pipeline Source &amp; Stage</th>
                  <th className="py-3 px-3 text-right">Offered Salary (QAR)</th>
                  <th className="py-3 px-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredDirectory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-500">
                      No matching candidates found. Switch filter to "All Active" or import a bulk Excel sheet.
                    </td>
                  </tr>
                ) : (
                  filteredDirectory.map(item => (
                    <tr key={item.key} className="hover:bg-slate-800/40 transition">
                      <td className="py-2.5 px-3">
                        <input
                          type="checkbox"
                          checked={!!checkedSourceKeys[item.key]}
                          onChange={e =>
                            setCheckedSourceKeys(prev => ({
                              ...prev,
                              [item.key]: e.target.checked
                            }))
                          }
                          className="rounded border-slate-600 bg-slate-900 text-amber-500"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-white">{item.name}</div>
                        <div className="text-[11px] text-slate-400">{item.department}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-200 font-medium">
                        {item.position}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-300">
                        {item.passportNo}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                              item.isOfferIssued
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            }`}
                          >
                            {item.stageLabel}
                          </span>
                          {item.offerRefNo && (
                            <span className="font-mono text-[10px] text-slate-400">
                              {item.offerRefNo}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-300 tabular-nums">
                        {item.salary > 0 ? `QAR ${item.salary.toLocaleString()}` : '—'}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleOpenSingleSourceCandidate(item)}
                          className="px-3 py-1.5 bg-amber-500/15 hover:bg-amber-500 text-amber-300 hover:text-slate-950 border border-amber-500/40 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>{item.isOfferIssued ? 'Edit / Reprint' : 'Issue Offer'}</span>
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODE 2: BULK EXCEL IMPORT & STAGING TABLE */}
      {/* ===================================================================== */}
      {activeMode === 'bulk-excel' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
              <div className="lg:col-span-7 space-y-2">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Upload className="w-4 h-4 text-amber-400" />
                  <span>Import Selected Candidates from Excel (.xlsx)</span>
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Download the sample Excel template, fill in your selected candidates (Name, Job/Trade, Passport No, Offered Salary QAR, plus optional DOJ/contract details), and upload it here. Every row remains fully editable before final generation.
                </p>
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleDownloadSampleExcel}
                    className="px-4 py-2 bg-sky-600 hover:bg-sky-500 text-white font-bold rounded-lg text-xs flex items-center gap-1.5 transition"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Sample Excel Template (.xlsx)</span>
                  </button>

                  <label className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5 cursor-pointer transition">
                    <Upload className="w-4 h-4" />
                    <span>{isImportingExcel ? 'Reading Workbook...' : 'Upload Excel File (.xlsx)'}</span>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xlsx,.xls"
                      onChange={handleExcelFileSelected}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="lg:col-span-5 bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2.5 text-xs">
                <div className="font-bold text-slate-200">Required Template Columns:</div>
                <ul className="space-y-1 text-slate-400 text-[11px] list-disc list-inside">
                  <li>
                    <strong className="text-slate-200">Candidate Name</strong> (maps to <code>«Name_»</code>)
                  </li>
                  <li>
                    <strong className="text-slate-200">Job / Trade (Position)</strong> (maps to <code>1.1</code>)
                  </li>
                  <li>
                    <strong className="text-slate-200">Passport No</strong> (maps to <code>1.3</code>)
                  </li>
                  <li>
                    <strong className="text-slate-200">Offered Salary (QAR)</strong> (maps to <code>1.7 QR .../-</code>)
                  </li>
                </ul>
                <label className="pt-2 border-t border-slate-800 flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={syncExcelToPipeline}
                    onChange={e => setSyncExcelToPipeline(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-900 text-amber-500"
                  />
                  <span>Also register Excel candidates in 8-Stage Pipeline (Stage 2: Offer Letter)</span>
                </label>
              </div>
            </div>
          </div>

          {/* Bulk Staging Table */}
          {offerQueue.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
              <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Staged Bulk Offer Queue ({offerQueue.length})
                    {importedFileName && (
                      <span className="ml-2 text-xs font-normal text-slate-400">
                        from {importedFileName}
                      </span>
                    )}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Edit any cell inline or click "Edit Letter" to customize the full offer text &amp; clauses before generating.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOfferQueue([])}
                    className="px-3 py-1.5 bg-rose-950/50 hover:bg-rose-900/70 text-rose-300 border border-rose-800/60 rounded-lg text-xs font-semibold"
                  >
                    Clear Queue
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveMode('studio')}
                    className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5"
                  >
                    <Eye className="w-3.5 h-3.5 text-amber-400" />
                    <span>Open Offer Editor &amp; Preview</span>
                  </button>
                  <button
                    type="button"
                    disabled={isDownloadingPdf}
                    onClick={() => handleDownloadPdf(offerQueue, true)}
                    className="px-3.5 py-1.5 bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5"
                  >
                    {isDownloadingPdf ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>{isDownloadingPdf ? 'Generating PDF...' : `Download All PDF (${validQueueCount})`}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => persistOffersAsIssued(offerQueue, true)}
                    className="px-4 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Generate All &amp; Print ({validQueueCount})</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs min-w-[920px]">
                  <thead className="bg-slate-950 text-slate-400 uppercase font-mono text-[10px] border-b border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">Candidate Name *</th>
                      <th className="py-2.5 px-3">Job / Trade *</th>
                      <th className="py-2.5 px-3">Passport No *</th>
                      <th className="py-2.5 px-3">Offered Salary (QAR) *</th>
                      <th className="py-2.5 px-3">Offer Date</th>
                      <th className="py-2.5 px-3">Date of Joining</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {offerQueue.map((row, idx) => {
                      const errs = validateOfferDocument(row);
                      return (
                        <tr key={row.id} className="hover:bg-slate-800/30">
                          <td className="py-2 px-3 font-mono text-slate-500">{idx + 1}</td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              value={row.candidateName}
                              onChange={e =>
                                updateOfferAtIndex(idx, { candidateName: e.target.value })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white font-semibold"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              value={row.jobTrade}
                              onChange={e =>
                                updateOfferAtIndex(idx, { jobTrade: e.target.value })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              value={row.passportNo}
                              onChange={e =>
                                updateOfferAtIndex(idx, { passportNo: e.target.value })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-white font-mono"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="number"
                              min={0}
                              value={row.offeredSalary}
                              onChange={e => {
                                const sal = parseFloat(e.target.value) || 0;
                                updateOfferAtIndex(idx, {
                                  offeredSalary: sal,
                                  remunerationText: formatOfferSalaryDisplay(sal)
                                });
                              }}
                              className="w-28 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-amber-300 font-mono font-bold text-right"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              value={row.date}
                              onChange={e => updateOfferAtIndex(idx, { date: e.target.value })}
                              className="w-28 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200 font-mono"
                            />
                          </td>
                          <td className="py-2 px-2">
                            <input
                              type="text"
                              value={row.dateOfJoining}
                              onChange={e =>
                                updateOfferAtIndex(idx, { dateOfJoining: e.target.value })
                              }
                              className="w-24 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-200"
                            />
                          </td>
                          <td className="py-2 px-3">
                            {errs.length > 0 ? (
                              <span
                                className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-950 text-rose-300 border border-rose-700"
                                title={errs.join(' | ')}
                              >
                                Missing ({errs.length})
                              </span>
                            ) : row.status === 'Issued' ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-700">
                                Issued
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-950 text-amber-300 border border-amber-700">
                                Ready
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveOfferIndex(idx);
                                  setActiveMode('studio');
                                }}
                                className="px-2.5 py-1 bg-slate-800 hover:bg-amber-500 hover:text-slate-950 text-amber-300 rounded font-semibold transition"
                              >
                                Edit Letter
                              </button>
                              <button
                                type="button"
                                onClick={() => removeQueueItem(idx)}
                                className="p-1 text-rose-400 hover:text-rose-200"
                                title="Remove from queue"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODE 3: EDITABLE CREATOR STUDIO + LIVE SALARY STATEMENT LETTERHEAD */}
      {/* ===================================================================== */}
      {activeMode === 'studio' && (
        <>
          {!activeOffer ? (
            <div className="bg-slate-900 border border-dashed border-slate-800 rounded-xl p-10 text-center space-y-4">
              <FileText className="w-10 h-10 text-amber-400 mx-auto" />
              <div className="space-y-1">
                <h3 className="text-base font-bold text-white">No Offer Letters in Queue</h3>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Select candidates from Recruitment &amp; Joining, upload a bulk Excel file, or create a custom offer letter to edit and generate.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveMode('selected')}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs"
                >
                  Choose Selected Candidates
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMode('bulk-excel')}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white font-semibold rounded-lg text-xs border border-slate-700"
                >
                  Import Bulk Excel File
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Studio Action Bar */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={activeOfferIndex <= 0}
                    onClick={() => setActiveOfferIndex(i => Math.max(0, i - 1))}
                    className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40"
                    title="Previous candidate"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <select
                    value={activeOfferIndex}
                    onChange={e => setActiveOfferIndex(Number(e.target.value))}
                    className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-semibold text-white max-w-[260px]"
                  >
                    {offerQueue.map((item, idx) => (
                      <option key={item.id} value={idx}>
                        {idx + 1}. {item.candidateName || 'Unnamed'} — {item.jobTrade || 'Role'} ({item.status})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={activeOfferIndex >= offerQueue.length - 1}
                    onClick={() =>
                      setActiveOfferIndex(i => Math.min(offerQueue.length - 1, i + 1))
                    }
                    className="p-1.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 hover:text-white disabled:opacity-40"
                    title="Next candidate"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                  <span className="text-[11px] font-mono text-slate-400">
                    {activeOfferIndex + 1} / {offerQueue.length}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center bg-slate-950 border border-slate-800 rounded-lg p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setStudioLayout('split')}
                      className={`px-2.5 py-1 rounded font-semibold ${
                        studioLayout === 'split'
                          ? 'bg-slate-800 text-amber-300'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Edit + Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => setStudioLayout('preview')}
                      className={`px-2.5 py-1 rounded font-semibold ${
                        studioLayout === 'preview'
                          ? 'bg-slate-800 text-amber-300'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Full Page Preview
                    </button>
                  </div>

                  {offerQueue.length > 1 && (
                    <button
                      type="button"
                      onClick={handleApplyTemplateClausesToAll}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-sky-300 border border-sky-500/30 rounded-lg text-xs font-semibold flex items-center gap-1.5"
                      title="Copy clauses 2-12, date, joining, contract & letterhead settings to all queued offers"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>Apply Terms to All ({offerQueue.length})</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => persistOffersAsIssued([activeOffer], false)}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-xs flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Issue Current Offer</span>
                  </button>

                  <button
                    type="button"
                    disabled={isDownloadingPdf}
                    onClick={() => handleDownloadPdf([activeOffer], false)}
                    className="px-3.5 py-1.5 bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5"
                  >
                    {isDownloadingPdf ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5" />
                    )}
                    <span>{isDownloadingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openEmploymentOfferPrintWindow([activeOffer], headerDetails)}
                    className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-1.5"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Current</span>
                  </button>

                  {activeOffer.sourceType === 'pipeline-8stage' &&
                    activeOffer.sourceId &&
                    onOpenCandidateDetail && (
                      <button
                        type="button"
                        onClick={() => onOpenCandidateDetail(activeOffer.sourceId!)}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-semibold"
                      >
                        Open Pipeline Card
                      </button>
                    )}
                </div>
              </div>

              {/* Split Editor + Live Preview */}
              <div
                className={`grid gap-5 items-start ${
                  studioLayout === 'split' ? 'grid-cols-1 xl:grid-cols-12' : 'grid-cols-1'
                }`}
              >
                {/* Left Editable Creator Controls */}
                {studioLayout === 'split' && (
                  <div className="xl:col-span-5 bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                      <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
                        <Sliders className="w-4 h-4 text-amber-400" />
                        <span>Editable Offer Fields</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleResetActiveClauses}
                        className="text-xs text-slate-300 hover:text-amber-300 flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset Clauses</span>
                      </button>
                    </div>

                    {/* Sub-tabs */}
                    <div className="grid grid-cols-3 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 text-xs">
                      <button
                        type="button"
                        onClick={() => setEditorTab('terms')}
                        className={`py-1.5 px-2 rounded font-semibold transition ${
                          editorTab === 'terms'
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        1.1–1.7 &amp; Header
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditorTab('clauses')}
                        className={`py-1.5 px-2 rounded font-semibold transition ${
                          editorTab === 'clauses'
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Clauses 2–12
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditorTab('letterhead')}
                        className={`py-1.5 px-2 rounded font-semibold transition ${
                          editorTab === 'letterhead'
                            ? 'bg-amber-500 text-slate-950'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        Letterhead &amp; Sign
                      </button>
                    </div>

                    {editorTab === 'terms' && (
                      <div className="space-y-3 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-slate-400 block mb-1">Candidate Name («Name_») *</label>
                            <input
                              type="text"
                              value={activeOffer.candidateName}
                              onChange={e =>
                                updateOfferAtIndex(activeOfferIndex, {
                                  candidateName: e.target.value
                                })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-bold"
                            />
                          </div>
                          <div>
                            <label className="text-slate-400 block mb-1">Offer Date («Date»)</label>
                            <input
                              type="text"
                              value={activeOffer.date}
                              onChange={e =>
                                updateOfferAtIndex(activeOfferIndex, { date: e.target.value })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-slate-400 block mb-1">1.1. Position / Title («Job_Trade») *</label>
                            <input
                              type="text"
                              value={activeOffer.jobTrade}
                              onChange={e =>
                                updateOfferAtIndex(activeOfferIndex, { jobTrade: e.target.value })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-semibold"
                            />
                          </div>
                          <div>
                            <label className="text-slate-400 block mb-1">1.2. Date of Joining</label>
                            <input
                              type="text"
                              value={activeOffer.dateOfJoining}
                              onChange={e =>
                                updateOfferAtIndex(activeOfferIndex, {
                                  dateOfJoining: e.target.value
                                })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                            />
                          </div>
                          <div>
                            <label className="text-slate-400 block mb-1">1.3. Passport No *</label>
                            <input
                              type="text"
                              value={activeOffer.passportNo}
                              onChange={e =>
                                updateOfferAtIndex(activeOfferIndex, {
                                  passportNo: e.target.value
                                })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-slate-400 block mb-1">1.4. Contract Duration</label>
                            <input
                              type="text"
                              value={activeOffer.contractDuration}
                              onChange={e =>
                                updateOfferAtIndex(activeOfferIndex, {
                                  contractDuration: e.target.value
                                })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                            />
                          </div>
                          <div>
                            <label className="text-slate-400 block mb-1">1.5. Contract Type</label>
                            <input
                              type="text"
                              value={activeOffer.contractType}
                              onChange={e =>
                                updateOfferAtIndex(activeOfferIndex, {
                                  contractType: e.target.value
                                })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                            />
                          </div>
                          <div>
                            <label className="text-slate-400 block mb-1">1.6. Sponsorship</label>
                            <input
                              type="text"
                              value={activeOffer.sponsorship}
                              onChange={e =>
                                updateOfferAtIndex(activeOfferIndex, {
                                  sponsorship: e.target.value
                                })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                            />
                          </div>
                          <div>
                            <label className="text-slate-400 block mb-1">Offered Salary (QAR Numeric) *</label>
                            <input
                              type="number"
                              min={0}
                              value={activeOffer.offeredSalary}
                              onChange={e => {
                                const sal = parseFloat(e.target.value) || 0;
                                updateOfferAtIndex(activeOfferIndex, {
                                  offeredSalary: sal,
                                  remunerationText: formatOfferSalaryDisplay(sal)
                                });
                              }}
                              className="w-full bg-slate-950 border border-amber-500/60 rounded-lg px-3 py-1.5 text-amber-300 font-mono font-bold"
                            />
                          </div>
                          <div>
                            <label className="text-slate-400 block mb-1">1.7. Printed Remuneration Text</label>
                            <input
                              type="text"
                              value={activeOffer.remunerationText}
                              onChange={e =>
                                updateOfferAtIndex(activeOfferIndex, {
                                  remunerationText: e.target.value
                                })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-mono"
                            />
                          </div>
                          <div>
                            <label className="text-slate-400 block mb-1">Internal Ref No</label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={activeOffer.refNo}
                                onChange={e =>
                                  updateOfferAtIndex(activeOfferIndex, { refNo: e.target.value })
                                }
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-300 font-mono"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const nextSeqRef = computeNextSequentialOfferRefNo({
                                    recruitmentCandidates,
                                    onboardingCandidates,
                                    reservedRefs: offerQueue
                                      .filter((_, idx) => idx !== activeOfferIndex)
                                      .map(q => q.refNo)
                                  });
                                  updateOfferAtIndex(activeOfferIndex, { refNo: nextSeqRef });
                                }}
                                title="Assign next sequential Ref No after last issued offer"
                                className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-lg text-[10px] font-semibold whitespace-nowrap shrink-0 transition"
                              >
                                Next Ref
                              </button>
                            </div>
                          </div>
                          <div>
                            <label className="text-slate-400 block mb-1">Department</label>
                            <input
                              type="text"
                              value={activeOffer.department}
                              onChange={e =>
                                updateOfferAtIndex(activeOfferIndex, { department: e.target.value })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-slate-200"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="text-slate-400 block mb-1">Opening Paragraph</label>
                          <textarea
                            rows={2}
                            value={activeOffer.openingText}
                            onChange={e =>
                              updateOfferAtIndex(activeOfferIndex, { openingText: e.target.value })
                            }
                            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-white"
                          />
                        </div>
                      </div>
                    )}

                    {editorTab === 'clauses' && (
                      <div className="space-y-2.5 text-xs max-h-[600px] overflow-y-auto pr-1">
                        {(
                          [
                            ['2. Accommodation', 'accommodationText', 1],
                            ['3. Transportation', 'transportationText', 1],
                            ['4. Food Allowance', 'foodAllowanceText', 1],
                            ['5. Hours of Work', 'hoursOfWorkText', 2],
                            ['6. Air Ticket', 'airTicketText', 1],
                            ['7. Probation Period', 'probationText', 1],
                            ['8. Annual Leave Provisions', 'annualLeaveText', 1],
                            ['9. Sick Leave Entitlement', 'sickLeaveText', 2],
                            ['10. Medical Coverage', 'medicalCoverageText', 2],
                            ['11. Workmen’s Compensation Insurance', 'workmensCompText', 1],
                            ['12. End of Service Benefits', 'eosbText', 2],
                            ['Closing Policy Paragraph', 'closingPolicyText', 2]
                          ] as const
                        ).map(([label, fieldKey, rows]) => (
                          <div key={fieldKey}>
                            <label className="text-slate-400 block mb-1 font-medium">{label}</label>
                            {rows === 1 ? (
                              <input
                                type="text"
                                value={activeOffer[fieldKey] as string}
                                onChange={e =>
                                  updateOfferAtIndex(activeOfferIndex, {
                                    [fieldKey]: e.target.value
                                  })
                                }
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                              />
                            ) : (
                              <textarea
                                rows={rows}
                                value={activeOffer[fieldKey] as string}
                                onChange={e =>
                                  updateOfferAtIndex(activeOfferIndex, {
                                    [fieldKey]: e.target.value
                                  })
                                }
                                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                              />
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {editorTab === 'letterhead' && (
                      <div className="space-y-3 text-xs">
                        <div>
                          <label className="text-slate-400 block mb-1">Letterhead Format</label>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                updateOfferAtIndex(activeOfferIndex, { useLetterhead: true })
                              }
                              className={`py-2 px-3 rounded-lg border font-semibold transition ${
                                activeOffer.useLetterhead
                                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                                  : 'bg-slate-950 text-slate-300 border-slate-800'
                              }`}
                            >
                              Salary Statement Letterhead
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                updateOfferAtIndex(activeOfferIndex, { useLetterhead: false })
                              }
                              className={`py-2 px-3 rounded-lg border font-semibold transition ${
                                !activeOffer.useLetterhead
                                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                                  : 'bg-slate-950 text-slate-300 border-slate-800'
                              }`}
                            >
                              Plain Paper Stationery
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-slate-400 block mb-1">Company Sign-off Heading</label>
                            <input
                              type="text"
                              value={activeOffer.forCompanyLabel}
                              onChange={e =>
                                updateOfferAtIndex(activeOfferIndex, {
                                  forCompanyLabel: e.target.value
                                })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-bold"
                            />
                          </div>
                          <div>
                            <label className="text-slate-400 block mb-1">Signatory Designation Title</label>
                            <input
                              type="text"
                              value={activeOffer.hrManagerTitle}
                              onChange={e =>
                                updateOfferAtIndex(activeOfferIndex, {
                                  hrManagerTitle: e.target.value
                                })
                              }
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                            />
                          </div>
                          <div>
                            <label className="text-slate-400 block mb-1">Authorized Signatory</label>
                            <select
                              value={activeOffer.hrManagerName}
                              onChange={e => {
                                const chosen = AUTHORIZED_SIGNATORIES.find(
                                  s => s.name === e.target.value
                                );
                                updateOfferAtIndex(activeOfferIndex, {
                                  hrManagerName: e.target.value,
                                  hrManagerTitle: chosen?.designation || activeOffer.hrManagerTitle
                                });
                              }}
                              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
                            >
                              {AUTHORIZED_SIGNATORIES.map(s => (
                                <option key={s.id} value={s.name}>
                                  {s.name} ({s.designation})
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="flex flex-col justify-end gap-1.5">
                            <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={activeOffer.showSignatoryName}
                                onChange={e =>
                                  updateOfferAtIndex(activeOfferIndex, {
                                    showSignatoryName: e.target.checked
                                  })
                                }
                                className="rounded border-slate-600 bg-slate-950 text-amber-500"
                              />
                              <span>Print Signatory Name Above Title</span>
                            </label>
                            <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={activeOffer.includeSignature}
                                onChange={e =>
                                  updateOfferAtIndex(activeOfferIndex, {
                                    includeSignature: e.target.checked
                                  })
                                }
                                className="rounded border-slate-600 bg-slate-950 text-amber-500"
                              />
                              <span>Include Digital Signature</span>
                            </label>
                            <label className="flex items-center gap-2 text-slate-200 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={activeOffer.includeSeal}
                                onChange={e =>
                                  updateOfferAtIndex(activeOfferIndex, {
                                    includeSeal: e.target.checked
                                  })
                                }
                                className="rounded border-slate-600 bg-slate-950 text-amber-500"
                              />
                              <span>Include Company Official Seal</span>
                            </label>
                          </div>
                        </div>

                        <div className="space-y-2 pt-2 border-t border-slate-800">
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="text-slate-400 block mb-1">
                                Signature Size ({activeOffer.signatureSize}px)
                              </label>
                              <input
                                type="range"
                                min={35}
                                max={240}
                                value={activeOffer.signatureSize}
                                onChange={e =>
                                  updateOfferAtIndex(activeOfferIndex, {
                                    signatureSize: Number(e.target.value)
                                  })
                                }
                                className="w-full accent-amber-500"
                              />
                            </div>
                            <div>
                              <label className="text-slate-400 block mb-1">
                                Official Seal Size ({activeOffer.sealSize}px)
                              </label>
                              <input
                                type="range"
                                min={45}
                                max={220}
                                value={activeOffer.sealSize}
                                onChange={e =>
                                  updateOfferAtIndex(activeOfferIndex, {
                                    sealSize: Number(e.target.value)
                                  })
                                }
                                className="w-full accent-amber-500"
                              />
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                            <span>Tip: Click &amp; drag signature or seal directly on the preview to resize or move.</span>
                            <button
                              type="button"
                              onClick={() =>
                                updateOfferAtIndex(activeOfferIndex, {
                                  signatureSize: 78,
                                  sealSize: 96,
                                  sealOffset: 0,
                                  signatureOffset: 0,
                                  signatureOffsetY: 0
                                })
                              }
                              className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded font-semibold whitespace-nowrap shrink-0 transition"
                            >
                              Reset Position &amp; Size
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Right Live A4 Preview */}
                <div
                  className={`${
                    studioLayout === 'split' ? 'xl:col-span-7' : 'col-span-1'
                  } bg-slate-950 border border-slate-800 rounded-xl p-3 sm:p-5 overflow-x-auto`}
                >
                  <EmploymentOfferPreviewSheet
                    offer={activeOffer}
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
                    onSignatureSizeChange={newSize =>
                      updateOfferAtIndex(activeOfferIndex, { signatureSize: newSize })
                    }
                    onSignatureOffsetChange={(newX, newY) =>
                      updateOfferAtIndex(activeOfferIndex, {
                        signatureOffset: newX,
                        signatureOffsetY: newY
                      })
                    }
                    onSealSizeChange={newSize =>
                      updateOfferAtIndex(activeOfferIndex, { sealSize: newSize })
                    }
                    onSealOffsetChange={newOffset =>
                      updateOfferAtIndex(activeOfferIndex, { sealOffset: newOffset })
                    }
                  />
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
