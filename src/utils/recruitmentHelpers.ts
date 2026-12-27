import { 
  RecruitmentCandidate, 
  RecruitmentPipelineStage, 
  RECRUITMENT_PIPELINE_STAGES, 
  JoiningChecklist 
} from '../types';

/**
 * Format date to strict DD-MMM-YYYY display format (e.g. 29-Sep-2026)
 */
export const formatDDMMMYYYY = (dateInput?: Date | string | null): string => {
  if (!dateInput) return '';
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (isNaN(d.getTime())) {
    // If already in DD-MMM-YYYY format, return trimmed
    if (typeof dateInput === 'string' && /^\d{1,2}-[A-Za-z]{3}-\d{4}$/.test(dateInput.trim())) {
      return dateInput.trim();
    }
    return String(dateInput);
  }
  const day = String(d.getDate()).padStart(2, '0');
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const month = monthNames[d.getMonth()];
  const year = d.getFullYear();
  return `${day}-${month}-${year}`;
};

/**
 * Parse DD-MMM-YYYY or ISO date string into JavaScript Date object
 */
export const parseCandidateDate = (dateStr?: string | null): Date | null => {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  const ddmmyyyyMatch = trimmed.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (ddmmyyyyMatch) {
    const day = parseInt(ddmmyyyyMatch[1], 10);
    const monthStr = ddmmyyyyMatch[2].toLowerCase();
    const year = parseInt(ddmmyyyyMatch[3], 10);
    const months: Record<string, number> = {
      jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
      jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11
    };
    const month = months[monthStr] ?? -1;
    if (month !== -1) {
      return new Date(year, month, day);
    }
  }
  const iso = new Date(trimmed);
  return isNaN(iso.getTime()) ? null : iso;
};

/**
 * Validates passport validity rule: Block visa submission if passport expires in under 6 months.
 */
export const checkPassportValidityForVisa = (passportExpiryStr?: string, referenceDateStr?: string): {
  valid: boolean;
  monthsRemaining: number;
  message?: string;
} => {
  if (!passportExpiryStr) {
    return {
      valid: false,
      monthsRemaining: 0,
      message: 'Passport expiry date is required before proceeding to Visa processing.'
    };
  }

  const expiry = parseCandidateDate(passportExpiryStr);
  if (!expiry) {
    return {
      valid: false,
      monthsRemaining: 0,
      message: 'Invalid passport expiry date format. Expected DD-MMM-YYYY.'
    };
  }

  const referenceDate = referenceDateStr ? parseCandidateDate(referenceDateStr) || new Date() : new Date();
  
  // Calculate difference in months
  const diffTime = expiry.getTime() - referenceDate.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  const diffMonths = +(diffDays / 30.4375).toFixed(1);

  if (diffMonths < 6) {
    return {
      valid: false,
      monthsRemaining: Math.max(0, diffMonths),
      message: `Passport validity is ${diffMonths} months. Qatar Immigration regulations strictly block Visa submission if passport expires in under 6 months (Must have at least 180 days remaining).`
    };
  }

  return {
    valid: true,
    monthsRemaining: diffMonths
  };
};

/**
 * Get index of stage in strict pipeline order (0 to 7)
 */
export const getStageIndex = (stage: RecruitmentPipelineStage): number => {
  return RECRUITMENT_PIPELINE_STAGES.indexOf(stage);
};

/**
 * Calculate checklist completion percentage
 */
export const calculateChecklistPercentage = (checklist: JoiningChecklist): number => {
  const keys: (keyof JoiningChecklist)[] = [
    'passportCopy',
    'visaCopy',
    'signedOffer',
    'certificates',
    'photo',
    'bankDetails',
    'emergencyContact'
  ];
  const completed = keys.filter(k => checklist[k] === true).length;
  return Math.round((completed / keys.length) * 100);
};

/**
 * Checks if 100% of joining checklist is completed
 */
export const isChecklist100PercentDone = (checklist: JoiningChecklist): boolean => {
  return (
    checklist.passportCopy &&
    checklist.visaCopy &&
    checklist.signedOffer &&
    checklist.certificates &&
    checklist.photo &&
    checklist.bankDetails &&
    checklist.emergencyContact
  );
};

/**
 * Validates mandatory fields before advancing from a current stage to next stage
 */
export const validateStageMandatoryFields = (
  candidate: RecruitmentCandidate,
  targetStage: RecruitmentPipelineStage
): { canAdvance: boolean; errors: string[] } => {
  const errors: string[] = [];
  const currentIdx = getStageIndex(candidate.currentStage);
  const targetIdx = getStageIndex(targetStage);

  // Enforce strict sequential order: cannot skip stages
  if (targetIdx > currentIdx + 1) {
    errors.push(`Strict Pipeline Rule: Cannot skip stage. Next required stage is "${RECRUITMENT_PIPELINE_STAGES[currentIdx + 1]}".`);
    return { canAdvance: false, errors };
  }

  // Stage 1 -> Stage 2 validation (Selected -> Offer Letter)
  if (targetStage === 'Offer Letter') {
    if (!candidate.candidateName?.trim()) errors.push('Candidate name is required.');
    if (!candidate.nationality?.trim()) errors.push('Nationality is required.');
    if (!candidate.passportNo?.trim()) errors.push('Passport number is required.');
    if (!candidate.passportExpiry?.trim()) errors.push('Passport expiry date is required.');
    if (!candidate.dob?.trim()) errors.push('Date of birth is required.');
    if (!candidate.phone?.trim()) errors.push('Phone number is required.');
    if (!candidate.email?.trim()) errors.push('Email address is required.');
    if (!candidate.position?.trim()) errors.push('Position/Job title is required.');
    if (!candidate.department?.trim()) errors.push('Department is required.');
    if (!candidate.basicSalary || candidate.basicSalary <= 0) errors.push('Basic salary must be greater than 0 QAR.');
  }

  // Stage 2 -> Stage 3 validation (Offer Letter -> Offer Signed)
  if (targetStage === 'Offer Signed') {
    if (candidate.offerLetter.probationMonths > 6) {
      errors.push('Probation period exceeds Qatar Labour Law maximum limit of 6 months.');
    }
    if (candidate.offerLetter.status !== 'Issued' && candidate.offerLetter.status !== 'Signed') {
      errors.push('Offer letter must be issued before it can be marked as signed.');
    }
    if (!candidate.offerLetter.signedCopyUrl && !candidate.offerLetter.signedCopyFileName) {
      errors.push('Signed copy of the offer letter must be uploaded.');
    }
  }

  // Stage 3 -> Stage 4 validation (Offer Signed -> Visa)
  if (targetStage === 'Visa') {
    if (candidate.offerLetter.status !== 'Signed') {
      errors.push('Offer letter status must be "Signed" to proceed to Visa stage.');
    }
    // Block if passport expires in under 6 months
    const passportCheck = checkPassportValidityForVisa(candidate.passportExpiry);
    if (!passportCheck.valid) {
      errors.push(passportCheck.message || 'Passport validity must exceed 6 months for Visa processing.');
    }
  }

  // Stage 4 -> Stage 5 validation (Visa -> QVC)
  if (targetStage === 'QVC') {
    if (candidate.visa.status !== 'Issued') {
      errors.push('Work Visa must have status "Issued" before advancing to Qatar Visa Center (QVC) clearance.');
    }
    if (!candidate.visa.visaCopyUrl && !candidate.visa.visaCopyFileName) {
      errors.push('Issued Visa copy must be uploaded before QVC stage.');
    }
  }

  // Stage 5 -> Stage 6 validation (QVC -> Air Ticket)
  if (targetStage === 'Air Ticket') {
    if (candidate.qvc.status !== 'Cleared') {
      errors.push('QVC status must be "Cleared" (Medical and Biometrics) before Air Ticket issuance.');
    }
    if (!candidate.qvc.certificateUrl && !candidate.qvc.certificateFileName) {
      errors.push('QVC clearance certificate copy must be uploaded.');
    }
  }

  // Stage 6 -> Stage 7 validation (Air Ticket -> Joining)
  if (targetStage === 'Joining') {
    if (candidate.airTicket.status !== 'Issued') {
      errors.push('Air Ticket status must be "Issued" before initiating candidate Joining.');
    }
    if (!candidate.airTicket.travelDate) {
      errors.push('Travel/flight date must be specified for candidate arrival.');
    }
  }

  // Stage 7 -> Stage 8 validation (Joining -> Completed)
  if (targetStage === 'Completed') {
    if (!isChecklist100PercentDone(candidate.joining.checklist)) {
      errors.push('Complete Joining is blocked: All 7 checklist items must be 100% verified.');
    }
    if (candidate.joining.status !== 'Joined') {
      errors.push('Joining status must be marked as "Joined" (cannot complete if Awaiting Arrival or No-Show).');
    }
    if (!candidate.joining.joiningDate) {
      errors.push('Official Joining Date must be recorded.');
    }
  }

  return {
    canAdvance: errors.length === 0,
    errors
  };
};
