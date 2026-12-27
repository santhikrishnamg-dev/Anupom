import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import {
  JobApplicant,
  OnboardingCandidate,
  RecruitmentCandidate
} from '../types';
import { formatDDMMMYYYY } from './recruitmentHelpers';
import {
  OFFICIAL_SEAL_IMG_URL,
  getSignatorySignature
} from '../components/OfficialLetterHead';
import { printHtmlViaIframe } from './printIframe';
import { DEFAULT_COMPANY_NAME_EN, getCompanyShortName, getCompanySlug } from './companyBrandSync';

export type OfferSourceType = 'pipeline-8stage' | 'onboarding' | 'ats' | 'excel' | 'manual';

export interface EmploymentOfferDocumentData {
  id: string;
  sourceType: OfferSourceType;
  sourceId?: string;
  refNo: string;
  date: string;
  candidateName: string;
  jobTrade: string;
  dateOfJoining: string;
  passportNo: string;
  contractDuration: string;
  contractType: string;
  sponsorship: string;
  offeredSalary: number;
  remunerationText: string;

  // Optional candidate metadata for pipeline synchronization
  nationality: string;
  department: string;
  project: string;
  phone: string;
  email: string;
  passportExpiry: string;
  dob: string;
  basicSalary: number;
  housingAllowance: number;
  transportAllowance: number;
  foodAllowance: number;
  otherAllowance: number;

  // Editable Clauses (1 - 12 + Opening + Closing + Signatory)
  openingText: string;
  accommodationText: string;
  transportationText: string;
  foodAllowanceText: string;
  hoursOfWorkText: string;
  airTicketText: string;
  probationText: string;
  annualLeaveText: string;
  sickLeaveText: string;
  medicalCoverageText: string;
  workmensCompText: string;
  eosbText: string;
  closingPolicyText: string;

  forCompanyLabel: string;
  hrManagerTitle: string;
  hrManagerName: string;
  showSignatoryName: boolean;
  includeSignature: boolean;
  includeSeal: boolean;
  useLetterhead: boolean;

  signatureSize: number;
  sealSize: number;
  sealOffset: number;
  signatureOffset: number;
  signatureOffsetY: number;

  status: 'Draft' | 'Issued' | 'Signed';
  issuedAt?: string;
  validationErrors?: string[];
}

export interface CompanyLetterheadDetails {
  name: string;
  nameArabic?: string;
  crAndAddressLine: string;
  contactLine?: string;
  logo: string;
  shortCompanyName: string;
}

export const DEFAULT_OFFER_CLAUSES = {
  openingText:
    `Following your application with ${DEFAULT_COMPANY_NAME_EN}, we are pleased to offer you a position subject to the terms and conditions detailed below.`,
  dateOfJoining: 'ASAP',
  contractDuration: '1 year',
  contractType: 'Full-time, Single Contract',
  sponsorship: 'Company',
  accommodationText: 'Provided by Company.',
  transportationText: 'Provided by Company.',
  foodAllowanceText: 'Provided by the company',
  hoursOfWorkText:
    'The normal working days and hours for the employee shall be 48 hours per week (excluding lunch break per day) 8hrs/day; 6days/week. (Article 73 of Qatar Labor Law).',
  airTicketText: 'Provided by Company every 2 years.',
  probationText: '6 months commencing on the date of joining.',
  annualLeaveText: '21 calendar days.',
  sickLeaveText:
    'Paid after completing 3 months of service subject to the submission of a medical sick leave certificate from a physician licensed by the MOPH.',
  medicalCoverageText:
    'Provided Health Card, which can be used in Hamad Medical Corporation (HMC) or to a network of Primary Healthcare Centers (PHCC).',
  workmensCompText: 'Provided throughout employment.',
  eosbText:
    'Entitled after completing 12 months of continuous employment from the date of joining. (Article 54 of Qatar Labor Law)',
  closingPolicyText:
    'All other provisions not stated in this Employment Offer are subject to the Company Policy and Procedure and the Labor Law in the State of Qatar.',
  forCompanyLabel: `For ${DEFAULT_COMPANY_NAME_EN}`,
  hrManagerTitle: 'HR Manager',
  hrManagerName: 'Authorized Signatory'
};

export function formatOfferSalaryDisplay(amount: number, customText?: string): string {
  if (customText && customText.trim()) return customText.trim();
  const num = Number(amount) || 0;
  if (num <= 0) return 'QR 0/-';
  return `QR ${num.toLocaleString('en-US')}/-`;
}

export function generateOfferRefNo(seqIndex = 1, year = new Date().getFullYear()): string {
  const suffix = String(Math.max(1, seqIndex)).padStart(3, '0');
  return `TC/HR/OFFER/${year}/${suffix}`;
}

export interface ParsedOfferRefNo {
  prefix: string;
  seq: number;
  padLength: number;
}

export function parseOfferRefNo(refNo?: string | null): ParsedOfferRefNo | null {
  if (!refNo || typeof refNo !== 'string') return null;
  const trimmed = refNo.trim();
  const match = trimmed.match(/^(.+[/\-])(\d+)$/);
  if (!match) return null;
  const [, prefix, digits] = match;
  const seq = parseInt(digits, 10);
  if (!Number.isFinite(seq) || seq < 0) return null;
  return {
    prefix,
    seq,
    padLength: Math.max(3, digits.length)
  };
}

export function collectIssuedOfferRefs(
  recruitmentCandidates: RecruitmentCandidate[] = [],
  onboardingCandidates: OnboardingCandidate[] = []
): string[] {
  const refs: string[] = [];

  recruitmentCandidates.forEach(c => {
    const ol = c.offerLetter;
    if (!ol?.refNo) return;
    if (ol.status === 'Issued' || ol.status === 'Signed' || Boolean(ol.issuedAt)) {
      refs.push(ol.refNo.trim());
    }
  });

  onboardingCandidates.forEach(c => {
    if (!c.offerLetterRefNo) return;
    const isIssued =
      c.offerStatus === 'Issued' ||
      c.offerStatus === 'Accepted' ||
      ['Offer Letter Issued', 'Pre-Joining Clearances', 'Ready to Join', 'Joined'].includes(c.stage);
    if (isIssued) {
      refs.push(c.offerLetterRefNo.trim());
    }
  });

  return refs;
}

/**
 * Generates the next sequential Internal Ref No continuing directly after
 * the last / highest issued offer letter (and avoiding reserved/queued refs).
 */
export function getNextSequentialOfferRefNo(options: {
  issuedRefs?: (string | undefined | null)[];
  reservedRefs?: (string | undefined | null)[];
  batchOffset?: number;
  year?: number;
}): string {
  const year = options.year ?? new Date().getFullYear();
  const defaultPrefix = `TC/HR/OFFER/${year}/`;

  const parsedIssued = (options.issuedRefs || [])
    .map(r => parseOfferRefNo(r))
    .filter((p): p is ParsedOfferRefNo => p !== null);

  // Prefer the prefix used by issued offers containing current year, else latest issued prefix, else default
  const yearToken = String(year);
  const currentYearIssued = parsedIssued.filter(p => p.prefix.includes(yearToken));
  const issuedPool = currentYearIssued.length > 0 ? currentYearIssued : parsedIssued;

  let chosenPrefix = defaultPrefix;
  let padLength = 3;
  let maxSeq = 0;

  if (issuedPool.length > 0) {
    // Pick the issued entry with the highest sequence number as the continuation anchor
    let highest = issuedPool[0];
    issuedPool.forEach(item => {
      if (item.seq > highest.seq) highest = item;
    });
    chosenPrefix = highest.prefix;
    padLength = highest.padLength;
    maxSeq = highest.seq;
  }

  // Ensure we don't collide with any already-reserved/queued Ref Nos sharing the same prefix
  (options.reservedRefs || []).forEach(raw => {
    const parsed = parseOfferRefNo(raw);
    if (parsed && parsed.prefix.toLowerCase() === chosenPrefix.toLowerCase()) {
      if (parsed.seq > maxSeq) maxSeq = parsed.seq;
      if (parsed.padLength > padLength) padLength = parsed.padLength;
    }
  });

  const nextSeq = maxSeq + 1 + Math.max(0, options.batchOffset || 0);
  return `${chosenPrefix}${String(nextSeq).padStart(padLength, '0')}`;
}

export function computeNextSequentialOfferRefNo(params: {
  recruitmentCandidates?: RecruitmentCandidate[];
  onboardingCandidates?: OnboardingCandidate[];
  reservedRefs?: (string | undefined | null)[];
  batchOffset?: number;
}): string {
  const issuedRefs = collectIssuedOfferRefs(
    params.recruitmentCandidates,
    params.onboardingCandidates
  );
  return getNextSequentialOfferRefNo({
    issuedRefs,
    reservedRefs: params.reservedRefs,
    batchOffset: params.batchOffset
  });
}

export function validateOfferDocument(offer: EmploymentOfferDocumentData): string[] {
  const errors: string[] = [];
  if (!offer.candidateName?.trim()) errors.push('Candidate Name is required');
  if (!offer.jobTrade?.trim()) errors.push('Position / Trade is required');
  if (!offer.passportNo?.trim()) errors.push('Passport No is required');
  if ((!offer.offeredSalary || offer.offeredSalary <= 0) && !offer.remunerationText?.trim()) {
    errors.push('Offered Salary is required');
  }
  return errors;
}

export function buildDefaultOfferData(
  partial: Partial<EmploymentOfferDocumentData>,
  shortCompanyName = getCompanyShortName(DEFAULT_COMPANY_NAME_EN)
): EmploymentOfferDocumentData {
  const todayFormatted = formatDDMMMYYYY(new Date());
  const companyLabel = shortCompanyName?.trim() || DEFAULT_COMPANY_NAME_EN;
  const salaryNum = Number(partial.offeredSalary) || 0;
  const basic = Number(partial.basicSalary) || Math.round(salaryNum * 0.65);
  const housing = Number(partial.housingAllowance) || 0;
  const transport = Number(partial.transportAllowance) || 0;
  const food = Number(partial.foodAllowance) || 0;
  const other = Number(partial.otherAllowance) || Math.max(0, salaryNum - basic - housing - transport - food);

  const built: EmploymentOfferDocumentData = {
    id: partial.id || `offer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sourceType: partial.sourceType || 'manual',
    sourceId: partial.sourceId,
    refNo: partial.refNo || generateOfferRefNo(),
    date: partial.date || todayFormatted,
    candidateName: partial.candidateName || '',
    jobTrade: partial.jobTrade || '',
    dateOfJoining: partial.dateOfJoining || DEFAULT_OFFER_CLAUSES.dateOfJoining,
    passportNo: partial.passportNo || '',
    contractDuration: partial.contractDuration || DEFAULT_OFFER_CLAUSES.contractDuration,
    contractType: partial.contractType || DEFAULT_OFFER_CLAUSES.contractType,
    sponsorship: partial.sponsorship || DEFAULT_OFFER_CLAUSES.sponsorship,
    offeredSalary: salaryNum,
    remunerationText:
      partial.remunerationText?.trim() || formatOfferSalaryDisplay(salaryNum),

    nationality: partial.nationality || 'Indian',
    department: partial.department || 'Operations Division',
    project: partial.project || 'General Operations',
    phone: partial.phone || '',
    email: partial.email || '',
    passportExpiry: partial.passportExpiry || '',
    dob: partial.dob || '',
    basicSalary: basic > 0 ? basic : salaryNum,
    housingAllowance: housing,
    transportAllowance: transport,
    foodAllowance: food,
    otherAllowance: other,

    openingText:
      partial.openingText ||
      `Following your application with ${companyLabel}, we are pleased to offer you a position subject to the terms and conditions detailed below.`,
    accommodationText: partial.accommodationText || DEFAULT_OFFER_CLAUSES.accommodationText,
    transportationText: partial.transportationText || DEFAULT_OFFER_CLAUSES.transportationText,
    foodAllowanceText: partial.foodAllowanceText || DEFAULT_OFFER_CLAUSES.foodAllowanceText,
    hoursOfWorkText: partial.hoursOfWorkText || DEFAULT_OFFER_CLAUSES.hoursOfWorkText,
    airTicketText: partial.airTicketText || DEFAULT_OFFER_CLAUSES.airTicketText,
    probationText: partial.probationText || DEFAULT_OFFER_CLAUSES.probationText,
    annualLeaveText: partial.annualLeaveText || DEFAULT_OFFER_CLAUSES.annualLeaveText,
    sickLeaveText: partial.sickLeaveText || DEFAULT_OFFER_CLAUSES.sickLeaveText,
    medicalCoverageText: partial.medicalCoverageText || DEFAULT_OFFER_CLAUSES.medicalCoverageText,
    workmensCompText: partial.workmensCompText || DEFAULT_OFFER_CLAUSES.workmensCompText,
    eosbText: partial.eosbText || DEFAULT_OFFER_CLAUSES.eosbText,
    closingPolicyText: partial.closingPolicyText || DEFAULT_OFFER_CLAUSES.closingPolicyText,

    forCompanyLabel: partial.forCompanyLabel || `For ${companyLabel}`,
    hrManagerTitle: partial.hrManagerTitle || DEFAULT_OFFER_CLAUSES.hrManagerTitle,
    hrManagerName: partial.hrManagerName || DEFAULT_OFFER_CLAUSES.hrManagerName,
    showSignatoryName: partial.showSignatoryName ?? false,
    includeSignature: partial.includeSignature ?? true,
    includeSeal: partial.includeSeal ?? true,
    useLetterhead: partial.useLetterhead ?? true,

    signatureSize: partial.signatureSize ?? 78,
    sealSize: partial.sealSize ?? 96,
    sealOffset: partial.sealOffset ?? 0,
    signatureOffset: partial.signatureOffset ?? 0,
    signatureOffsetY: partial.signatureOffsetY ?? 0,

    status: partial.status || 'Draft',
    issuedAt: partial.issuedAt
  };

  built.validationErrors = validateOfferDocument(built);
  return built;
}

export function offerFromRecruitmentCandidate(
  c: RecruitmentCandidate,
  shortCompanyName = getCompanyShortName(DEFAULT_COMPANY_NAME_EN),
  nextSequentialRefNo?: string
): EmploymentOfferDocumentData {
  const ol = c.offerLetter;
  const totalSal = ol?.totalSalaryQAR || c.totalSalary || 0;
  const isAlreadyIssued = ol?.status === 'Issued' || ol?.status === 'Signed' || Boolean(ol?.issuedAt);
  const resolvedRefNo = isAlreadyIssued
    ? ol?.refNo || nextSequentialRefNo || generateOfferRefNo(1)
    : nextSequentialRefNo || ol?.refNo || generateOfferRefNo(1);

  return buildDefaultOfferData(
    {
      id: `offer-rec-${c.id}`,
      sourceType: 'pipeline-8stage',
      sourceId: c.id,
      refNo: resolvedRefNo,
      date: ol?.issueDate || formatDDMMMYYYY(new Date()),
      candidateName: c.candidateName,
      jobTrade: ol?.jobTitle || c.position,
      dateOfJoining: ol?.dateOfJoining || c.joining?.joiningDate || DEFAULT_OFFER_CLAUSES.dateOfJoining,
      passportNo: c.passportNo,
      contractDuration: ol?.contractDuration || DEFAULT_OFFER_CLAUSES.contractDuration,
      contractType: ol?.contractType || DEFAULT_OFFER_CLAUSES.contractType,
      sponsorship: ol?.sponsorship || DEFAULT_OFFER_CLAUSES.sponsorship,
      offeredSalary: totalSal,
      remunerationText: ol?.remunerationText || formatOfferSalaryDisplay(totalSal),
      nationality: c.nationality,
      department: c.department,
      project: c.project || 'General Operations',
      phone: c.phone,
      email: c.email,
      passportExpiry: c.passportExpiry,
      dob: c.dob,
      basicSalary: c.basicSalary,
      housingAllowance: c.housingAllowance,
      transportAllowance: c.transportAllowance,
      foodAllowance: c.foodAllowance,
      otherAllowance: c.otherAllowance,
      openingText: ol?.openingText,
      accommodationText: ol?.accommodationText,
      transportationText: ol?.transportationText,
      foodAllowanceText: ol?.foodAllowanceText,
      hoursOfWorkText: ol?.hoursOfWorkText,
      airTicketText: ol?.airTicketText,
      probationText: ol?.probationText,
      annualLeaveText: ol?.annualLeaveText,
      sickLeaveText: ol?.sickLeaveText,
      medicalCoverageText: ol?.medicalCoverageText,
      workmensCompText: ol?.workmensCompText,
      eosbText: ol?.eosbText,
      closingPolicyText: ol?.closingPolicyText,
      forCompanyLabel: ol?.forCompanyLabel,
      hrManagerTitle: ol?.hrManagerTitle,
      hrManagerName: ol?.hrManagerName,
      showSignatoryName: ol?.showSignatoryName,
      includeSignature: ol?.includeSignature,
      includeSeal: ol?.includeSeal,
      useLetterhead: ol?.useLetterhead,
      signatureSize: ol?.signatureSize,
      sealSize: ol?.sealSize,
      sealOffset: ol?.sealOffset,
      signatureOffset: ol?.signatureOffset,
      signatureOffsetY: ol?.signatureOffsetY,
      status: ol?.status === 'Signed' ? 'Signed' : ol?.status === 'Issued' ? 'Issued' : 'Draft',
      issuedAt: ol?.issuedAt
    },
    shortCompanyName
  );
}

export function offerFromOnboardingCandidate(
  c: OnboardingCandidate,
  shortCompanyName = getCompanyShortName(DEFAULT_COMPANY_NAME_EN),
  nextSequentialRefNo?: string
): EmploymentOfferDocumentData {
  const totalSal =
    c.grossSalary ||
    (c.basicSalary || 0) + (c.housingAllowance || 0) + (c.transportAllowance || 0) + (c.foodAllowance || 0) + (c.otherAllowance || 0);
  const isAlreadyIssued =
    c.offerStatus === 'Issued' ||
    c.offerStatus === 'Accepted' ||
    Boolean(c.offerIssuedAt) ||
    ['Offer Letter Issued', 'Pre-Joining Clearances', 'Ready to Join', 'Joined'].includes(c.stage);
  const resolvedRefNo = isAlreadyIssued
    ? c.offerLetterRefNo || nextSequentialRefNo || generateOfferRefNo(1)
    : nextSequentialRefNo || c.offerLetterRefNo || generateOfferRefNo(1);

  return buildDefaultOfferData(
    {
      id: `offer-onb-${c.id}`,
      sourceType: 'onboarding',
      sourceId: c.id,
      refNo: resolvedRefNo,
      date: formatDDMMMYYYY(c.offerDate || new Date()),
      candidateName: c.candidateName,
      jobTrade: c.designation || c.jobTitle,
      dateOfJoining: c.proposedJoiningDate ? formatDDMMMYYYY(c.proposedJoiningDate) : 'ASAP',
      passportNo: c.passportNo || '',
      contractDuration: c.contractType === 'Fixed-Term (2 Years)' ? '2 years' : '1 year',
      contractType: 'Full-time, Single Contract',
      sponsorship: 'Company',
      offeredSalary: totalSal,
      nationality: c.nationality,
      department: c.department,
      project: c.project,
      phone: c.phone,
      email: c.email,
      passportExpiry: c.passportExpiry || '',
      basicSalary: c.basicSalary,
      housingAllowance: c.housingAllowance,
      transportAllowance: c.transportAllowance,
      foodAllowance: c.foodAllowance,
      otherAllowance: c.otherAllowance || 0,
      status: c.offerStatus === 'Accepted' ? 'Signed' : c.offerStatus === 'Issued' ? 'Issued' : 'Draft',
      issuedAt: c.offerIssuedAt
    },
    shortCompanyName
  );
}

export function offerFromAtsApplicant(
  a: JobApplicant,
  department = 'Operations Division',
  project = 'General Operations',
  shortCompanyName = getCompanyShortName(DEFAULT_COMPANY_NAME_EN),
  nextSequentialRefNo?: string
): EmploymentOfferDocumentData {
  const totalSal = a.offerSalaryQAR || a.expectedSalaryQAR || 0;
  return buildDefaultOfferData(
    {
      id: `offer-ats-${a.id}`,
      sourceType: 'ats',
      sourceId: a.id,
      refNo: nextSequentialRefNo || generateOfferRefNo(1),
      date: formatDDMMMYYYY(new Date()),
      candidateName: a.candidateName,
      jobTrade: a.currentDesignation || a.jobTitle,
      dateOfJoining: 'ASAP',
      passportNo: a.qidNumber || '',
      offeredSalary: totalSal,
      nationality: a.nationality || 'Resident',
      department,
      project,
      phone: a.phone,
      email: a.email,
      status: a.stage === 'Offer Letter Issued' ? 'Issued' : 'Draft'
    },
    shortCompanyName
  );
}

// ============================================================================
// SAMPLE EXCEL TEMPLATE DOWNLOAD & EXCEL IMPORT PARSER (ExcelJS)
// ============================================================================

export const BULK_OFFER_EXCEL_COLUMNS = [
  { header: 'Candidate Name *', key: 'candidateName', width: 28 },
  { header: 'Job / Trade (Position) *', key: 'jobTrade', width: 26 },
  { header: 'Passport No *', key: 'passportNo', width: 18 },
  { header: 'Offered Salary (QAR) *', key: 'offeredSalary', width: 22 },
  { header: 'Offer Date (DD-MMM-YYYY)', key: 'date', width: 22 },
  { header: 'Date of Joining', key: 'dateOfJoining', width: 18 },
  { header: 'Contract Duration', key: 'contractDuration', width: 18 },
  { header: 'Contract Type', key: 'contractType', width: 24 },
  { header: 'Sponsorship', key: 'sponsorship', width: 16 },
  { header: 'Nationality', key: 'nationality', width: 16 },
  { header: 'Department', key: 'department', width: 22 },
  { header: 'Project / Worksite', key: 'project', width: 26 },
  { header: 'Accommodation', key: 'accommodationText', width: 24 },
  { header: 'Transportation', key: 'transportationText', width: 24 },
  { header: 'Food Allowance', key: 'foodAllowanceText', width: 24 },
  { header: 'Phone', key: 'phone', width: 18 },
  { header: 'Email', key: 'email', width: 26 },
  { header: 'Ref No', key: 'refNo', width: 22 }
] as const;

export const BULK_OFFER_SAMPLE_ROWS = [
  {
    candidateName: 'SHAH ALAM',
    jobTrade: 'Site Supervisor',
    passportNo: 'W6234258',
    offeredSalary: 4500,
    date: formatDDMMMYYYY(new Date()),
    dateOfJoining: 'ASAP',
    contractDuration: '1 year',
    contractType: 'Full-time, Single Contract',
    sponsorship: 'Company',
    nationality: 'Bangladeshi',
    department: 'Operations Division',
    project: 'Lusail Marina Infrastructure Phase 2',
    accommodationText: 'Provided by Company.',
    transportationText: 'Provided by Company.',
    foodAllowanceText: 'Provided by the company',
    phone: '+974 5510 2233',
    email: 'shah.alam@candidate.example',
    refNo: ''
  },
  {
    candidateName: 'SANJAY THAPA',
    jobTrade: 'Fireproofing Applicator',
    passportNo: 'N8192041',
    offeredSalary: 2200,
    date: formatDDMMMYYYY(new Date()),
    dateOfJoining: 'ASAP',
    contractDuration: '1 year',
    contractType: 'Full-time, Single Contract',
    sponsorship: 'Company',
    nationality: 'Nepali',
    department: 'Operations Division',
    project: 'Lusail Marina Infrastructure Phase 2',
    accommodationText: 'Provided by Company.',
    transportationText: 'Provided by Company.',
    foodAllowanceText: 'Provided by the company',
    phone: '+974 5520 3344',
    email: 'sanjay.t@candidate.example',
    refNo: ''
  },
  {
    candidateName: 'MOHAMMED ARIF KHAN',
    jobTrade: 'QA/QC Inspector',
    passportNo: 'P4490123',
    offeredSalary: 6500,
    date: formatDDMMMYYYY(new Date()),
    dateOfJoining: 'ASAP',
    contractDuration: '1 year',
    contractType: 'Full-time, Single Contract',
    sponsorship: 'Company',
    nationality: 'Indian',
    department: 'Quality & Safety',
    project: 'North Field East Expansion',
    accommodationText: 'Provided by Company.',
    transportationText: 'Provided by Company.',
    foodAllowanceText: 'Provided by the company',
    phone: '+974 5530 4455',
    email: 'arif.khan@candidate.example',
    refNo: ''
  }
];

export async function createBulkOfferSampleWorkbook(companyName?: string): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  wb.creator = `${companyName?.trim() || DEFAULT_COMPANY_NAME_EN} HRMIS`;
  wb.created = new Date();

  const ws = wb.addWorksheet('Offer_Candidates', {
    views: [{ state: 'frozen', ySplit: 1 }]
  });

  ws.columns = BULK_OFFER_EXCEL_COLUMNS.map(col => ({
    header: col.header,
    key: col.key,
    width: col.width
  }));

  const headerRow = ws.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell((cell, colNumber) => {
    const isRequired = BULK_OFFER_EXCEL_COLUMNS[colNumber - 1]?.header.includes('*');
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10.5 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: isRequired ? 'FF0369A1' : 'FF1E293B' }
    };
    cell.alignment = { vertical: 'middle', horizontal: 'left', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF334155' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } }
    };
  });

  BULK_OFFER_SAMPLE_ROWS.forEach((sample, idx) => {
    const row = ws.addRow(sample);
    row.height = 22;
    row.eachCell((cell, colNumber) => {
      if (colNumber === 4) {
        cell.numFmt = '#,##0';
      }
      cell.font = { size: 10, color: { argb: 'FF0F172A' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: idx % 2 === 0 ? 'FFF8FAFC' : 'FFFFFFFF' }
      };
      cell.alignment = { vertical: 'middle', horizontal: colNumber === 4 ? 'right' : 'left' };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };
    });
  });

  const wsGuide = wb.addWorksheet('Instructions');
  wsGuide.columns = [
    { header: 'Column / Placeholder', key: 'col', width: 32 },
    { header: 'Required', key: 'req', width: 14 },
    { header: 'Default Value & Formatting Notes', key: 'note', width: 78 }
  ];

  const guideHeader = wsGuide.getRow(1);
  guideHeader.height = 26;
  guideHeader.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10.5 };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'left' };
  });

  const guideRows = [
    {
      col: 'Candidate Name * («Name_»)',
      req: 'Mandatory',
      note: 'Full name shown in "Dear «Name_»" and Employee Acknowledgment.'
    },
    {
      col: 'Job / Trade (Position) * («Job_Trade»)',
      req: 'Mandatory',
      note: 'Shown under 1.1. Position/Title (e.g. Site Supervisor, Mason, Pipe Fitter).'
    },
    {
      col: 'Passport No * («Passport_No»)',
      req: 'Mandatory',
      note: 'Shown under 1.3. Passport No.'
    },
    {
      col: 'Offered Salary (QAR) * («Offered_Salary_»)',
      req: 'Mandatory',
      note: 'Numeric monthly total remuneration in QAR (rendered as QR <amount>/- under 1.7).'
    },
    {
      col: 'Offer Date («Date»)',
      req: 'Optional',
      note: 'Defaults to today (DD-MMM-YYYY) if blank. Accepts Excel dates or text.'
    },
    {
      col: 'Date of Joining (1.2)',
      req: 'Optional',
      note: 'Defaults to "ASAP" if left blank.'
    },
    {
      col: 'Contract Duration (1.4)',
      req: 'Optional',
      note: 'Defaults to "1 year" if left blank.'
    },
    {
      col: 'Contract Type (1.5)',
      req: 'Optional',
      note: 'Defaults to "Full-time, Single Contract" if left blank.'
    },
    {
      col: 'Sponsorship (1.6)',
      req: 'Optional',
      note: 'Defaults to "Company" if left blank.'
    },
    {
      col: 'Accommodation / Transportation / Food Allowance',
      req: 'Optional',
      note: 'Defaults to standard clauses (Provided by Company. / Provided by the company) if blank. All 12 clauses remain editable in the portal before final issuance.'
    }
  ];
  guideRows.forEach(r => wsGuide.addRow(r));

  return wb;
}

export async function downloadBulkOfferSampleExcel(companyName?: string): Promise<void> {
  const wb = await createBulkOfferSampleWorkbook(companyName);
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${getCompanySlug(companyName || DEFAULT_COMPANY_NAME_EN)}_Bulk_Offer_Letter_Template.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}

function unwrapExcelCellValue(rawVal: ExcelJS.CellValue): string {
  if (rawVal === null || rawVal === undefined) return '';
  if (rawVal instanceof Date) {
    return formatDDMMMYYYY(rawVal);
  }
  if (typeof rawVal === 'object') {
    if ('result' in rawVal && rawVal.result !== undefined) {
      return unwrapExcelCellValue(rawVal.result as ExcelJS.CellValue);
    }
    if ('richText' in rawVal && Array.isArray(rawVal.richText)) {
      return rawVal.richText.map(t => t.text).join('').trim();
    }
    if ('text' in rawVal && typeof rawVal.text === 'string') {
      return rawVal.text.trim();
    }
    if ('hyperlink' in rawVal && typeof rawVal.hyperlink === 'string') {
      return rawVal.hyperlink.trim();
    }
  }
  return String(rawVal).trim();
}

function normalizeHeaderKey(rawHeader: string): string {
  return rawHeader
    .toLowerCase()
    .replace(/[*«»()/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchColumnField(normalizedHeader: string): keyof EmploymentOfferDocumentData | null {
  if (!normalizedHeader) return null;
  if (
    normalizedHeader === 'name' ||
    normalizedHeader === 'name_' ||
    normalizedHeader.includes('candidate name') ||
    normalizedHeader.includes('employee name') ||
    normalizedHeader.includes('full name')
  ) {
    return 'candidateName';
  }
  if (
    normalizedHeader.includes('job trade') ||
    normalizedHeader.includes('job_trade') ||
    normalizedHeader.includes('position') ||
    normalizedHeader.includes('designation') ||
    normalizedHeader === 'trade' ||
    normalizedHeader === 'job title' ||
    normalizedHeader === 'role'
  ) {
    return 'jobTrade';
  }
  if (normalizedHeader.includes('passport expiry') || normalizedHeader.includes('pp expiry')) {
    return 'passportExpiry';
  }
  if (normalizedHeader.includes('passport')) {
    return 'passportNo';
  }
  if (
    normalizedHeader.includes('offered salary') ||
    normalizedHeader.includes('offered_salary') ||
    normalizedHeader.includes('total remuneration') ||
    normalizedHeader.includes('monthly salary') ||
    normalizedHeader === 'salary' ||
    normalizedHeader.includes('gross salary')
  ) {
    return 'offeredSalary';
  }
  if (normalizedHeader.includes('date of joining') || normalizedHeader === 'doj' || normalizedHeader === 'joining date') {
    return 'dateOfJoining';
  }
  if (normalizedHeader === 'date' || normalizedHeader.includes('offer date')) {
    return 'date';
  }
  if (normalizedHeader.includes('contract duration') || normalizedHeader === 'duration') {
    return 'contractDuration';
  }
  if (normalizedHeader.includes('contract type')) {
    return 'contractType';
  }
  if (normalizedHeader.includes('sponsorship') || normalizedHeader === 'sponsor') {
    return 'sponsorship';
  }
  if (normalizedHeader.includes('nationality')) {
    return 'nationality';
  }
  if (normalizedHeader.includes('department') || normalizedHeader === 'dept') {
    return 'department';
  }
  if (normalizedHeader.includes('project') || normalizedHeader.includes('worksite') || normalizedHeader.includes('site')) {
    return 'project';
  }
  if (normalizedHeader.includes('accommodation')) {
    return 'accommodationText';
  }
  if (normalizedHeader.includes('transportation') || normalizedHeader.includes('transport')) {
    return 'transportationText';
  }
  if (normalizedHeader.includes('food')) {
    return 'foodAllowanceText';
  }
  if (normalizedHeader.includes('phone') || normalizedHeader.includes('mobile')) {
    return 'phone';
  }
  if (normalizedHeader.includes('email') || normalizedHeader.includes('e mail')) {
    return 'email';
  }
  if (normalizedHeader.includes('ref no') || normalizedHeader.includes('reference')) {
    return 'refNo';
  }
  return null;
}

export interface ParsedBulkOfferResult {
  fileName: string;
  offers: EmploymentOfferDocumentData[];
  validCount: number;
  invalidCount: number;
}

export async function parseBulkOfferExcelFile(
  source: File | ArrayBuffer,
  options?: {
    fileName?: string;
    shortCompanyName?: string;
    defaultClauses?: Partial<EmploymentOfferDocumentData>;
    existingIssuedRefs?: (string | undefined | null)[];
    existingReservedRefs?: (string | undefined | null)[];
  }
): Promise<ParsedBulkOfferResult> {
  const fileName =
    options?.fileName || (source instanceof File ? source.name : 'Imported_Offer_Candidates.xlsx');
  const buffer = source instanceof File ? await source.arrayBuffer() : source;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);

  const ws =
    wb.worksheets.find(s => s.name.toLowerCase() !== 'instructions' && s.rowCount > 1) ||
    wb.worksheets[0];

  if (!ws || ws.rowCount < 2) {
    return { fileName, offers: [], validCount: 0, invalidCount: 0 };
  }

  const headerRow = ws.getRow(1);
  const columnFieldMap = new Map<number, keyof EmploymentOfferDocumentData>();
  headerRow.eachCell((cell, colNumber) => {
    const rawHeader = unwrapExcelCellValue(cell.value);
    const matched = matchColumnField(normalizeHeaderKey(rawHeader));
    if (matched) {
      columnFieldMap.set(colNumber, matched);
    }
  });

  const shortCompanyName = options?.shortCompanyName || getCompanyShortName(DEFAULT_COMPANY_NAME_EN);
  const offers: EmploymentOfferDocumentData[] = [];
  const runningReservedRefs: (string | undefined | null)[] = [...(options?.existingReservedRefs || [])];

  for (let r = 2; r <= ws.rowCount; r++) {
    const row = ws.getRow(r);
    const extracted: Record<string, string> = {};
    let hasAnyValue = false;

    columnFieldMap.forEach((fieldKey, colNumber) => {
      const val = unwrapExcelCellValue(row.getCell(colNumber).value);
      if (val) hasAnyValue = true;
      extracted[fieldKey] = val;
    });

    if (!hasAnyValue) continue;

    const salaryStr = (extracted.offeredSalary || '').replace(/[^\d.]/g, '');
    const parsedSalary = salaryStr ? parseFloat(salaryStr) : 0;
    const assignedRefNo =
      extracted.refNo?.trim() ||
      getNextSequentialOfferRefNo({
        issuedRefs: options?.existingIssuedRefs,
        reservedRefs: runningReservedRefs,
        batchOffset: 0
      });
    runningReservedRefs.push(assignedRefNo);

    const offer = buildDefaultOfferData(
      {
        ...options?.defaultClauses,
        id: `offer-xlsx-${Date.now()}-${r}`,
        sourceType: 'excel',
        refNo: assignedRefNo,
        date: extracted.date || options?.defaultClauses?.date || formatDDMMMYYYY(new Date()),
        candidateName: extracted.candidateName || '',
        jobTrade: extracted.jobTrade || '',
        passportNo: extracted.passportNo || '',
        offeredSalary: isNaN(parsedSalary) ? 0 : parsedSalary,
        remunerationText:
          parsedSalary > 0
            ? formatOfferSalaryDisplay(parsedSalary)
            : extracted.offeredSalary
              ? extracted.offeredSalary
              : 'QR 0/-',
        dateOfJoining: extracted.dateOfJoining || options?.defaultClauses?.dateOfJoining || 'ASAP',
        contractDuration: extracted.contractDuration || options?.defaultClauses?.contractDuration || '1 year',
        contractType:
          extracted.contractType || options?.defaultClauses?.contractType || 'Full-time, Single Contract',
        sponsorship: extracted.sponsorship || options?.defaultClauses?.sponsorship || 'Company',
        nationality: extracted.nationality || 'Indian',
        department: extracted.department || 'Operations Division',
        project: extracted.project || 'General Operations',
        accommodationText:
          extracted.accommodationText ||
          options?.defaultClauses?.accommodationText ||
          DEFAULT_OFFER_CLAUSES.accommodationText,
        transportationText:
          extracted.transportationText ||
          options?.defaultClauses?.transportationText ||
          DEFAULT_OFFER_CLAUSES.transportationText,
        foodAllowanceText:
          extracted.foodAllowanceText ||
          options?.defaultClauses?.foodAllowanceText ||
          DEFAULT_OFFER_CLAUSES.foodAllowanceText,
        phone: extracted.phone || '',
        email: extracted.email || '',
        passportExpiry: extracted.passportExpiry || '',
        status: 'Draft'
      },
      shortCompanyName
    );

    offers.push(offer);
  }

  const validCount = offers.filter(o => (o.validationErrors?.length || 0) === 0).length;
  return {
    fileName,
    offers,
    validCount,
    invalidCount: offers.length - validCount
  };
}

// ============================================================================
// EXACT PDF TEMPLATE + SALARY STATEMENT LETTERHEAD HTML PRINT BUILDER
// ============================================================================

const escapeHtml = (unsafe: string) =>
  String(unsafe ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

export function generateEmploymentOfferPageInnerHTML(
  offer: EmploymentOfferDocumentData,
  headerDetails: CompanyLetterheadDetails,
  options?: { hasNextPage?: boolean; resolvedImages?: Map<string, string> }
): string {
  const resolveSrc = (url: string) => options?.resolvedImages?.get(url) || url;
  const activeSigUrlRaw = offer.includeSignature
    ? getSignatorySignature(offer.hrManagerName)
    : null;
  const activeSigUrl = activeSigUrlRaw ? resolveSrc(activeSigUrlRaw) : null;
  const sealUrl = resolveSrc(OFFICIAL_SEAL_IMG_URL);
  const logoUrl = resolveSrc(headerDetails.logo);
  const sigHeight = offer.signatureSize || 78;
  const renderedSigH = Math.max(28, Math.round(sigHeight * 0.72));
  const sigZoneHeight = 56;
  const stampSize = offer.sealSize || 96;
  const stampOffset = offer.sealOffset || 0;
  const sigOffX = offer.signatureOffset || 0;
  const sigOffY = offer.signatureOffsetY || 0;
  const salaryLabel = offer.remunerationText?.trim() || formatOfferSalaryDisplay(offer.offeredSalary);

  const clauses = [
    { num: '2', title: 'Accommodation', body: offer.accommodationText },
    { num: '3', title: 'Transportation', body: offer.transportationText },
    { num: '4', title: 'Food Allowance', body: offer.foodAllowanceText },
    { num: '5', title: 'Hours of Work', body: offer.hoursOfWorkText },
    { num: '6', title: 'Air Ticket', body: offer.airTicketText },
    { num: '7', title: 'Probation Period', body: offer.probationText },
    { num: '8', title: 'Annual Leave Provisions', body: offer.annualLeaveText },
    { num: '9', title: 'Sick Leave Entitlement', body: offer.sickLeaveText },
    { num: '10', title: 'Medical Coverage', body: offer.medicalCoverageText },
    { num: '11', title: 'Workmen’s Compensation Insurance', body: offer.workmensCompText },
    { num: '12', title: 'End of Service Benefits', body: offer.eosbText }
  ];

  const bodyHTML = `
    <div class="offer-title-wrap">
      <span class="offer-title">EMPLOYMENT OFFER</span>
    </div>

    <div class="greeting-date-row">
      <div>Dear <strong>${escapeHtml(offer.candidateName)}</strong></div>
      <div>Date: <strong>${escapeHtml(offer.date)}</strong></div>
    </div>

    <p class="opening-p">${escapeHtml(offer.openingText)}</p>

    <div class="sec1-heading">1. &nbsp; Position/Title, Salary and Benefits</div>
    <table class="sec1-table">
      <tbody>
        <tr>
          <td class="sec1-num">1.1.</td>
          <td class="sec1-label">Position/Title:</td>
          <td class="sec1-val">${escapeHtml(offer.jobTrade)}</td>
        </tr>
        <tr>
          <td class="sec1-num">1.2.</td>
          <td class="sec1-label">Date of Joining:</td>
          <td class="sec1-val">${escapeHtml(offer.dateOfJoining)}</td>
        </tr>
        <tr>
          <td class="sec1-num">1.3.</td>
          <td class="sec1-label">Passport No.</td>
          <td class="sec1-val">${escapeHtml(offer.passportNo)}</td>
        </tr>
        <tr>
          <td class="sec1-num">1.4.</td>
          <td class="sec1-label">Contract Duration:</td>
          <td class="sec1-val">${escapeHtml(offer.contractDuration)}</td>
        </tr>
        <tr>
          <td class="sec1-num">1.5.</td>
          <td class="sec1-label">Contract Type:</td>
          <td class="sec1-val">${escapeHtml(offer.contractType)}</td>
        </tr>
        <tr>
          <td class="sec1-num">1.6.</td>
          <td class="sec1-label">Sponsorship:</td>
          <td class="sec1-val">${escapeHtml(offer.sponsorship)}</td>
        </tr>
        <tr class="sec1-salary-row">
          <td class="sec1-num">1.7.</td>
          <td class="sec1-label">Monthly Total Remuneration:</td>
          <td class="sec1-val"><strong>${escapeHtml(salaryLabel)}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="clauses-list">
      ${clauses
        .map(
          c => `
        <div class="clause-item">
          <span class="clause-num">${c.num}.</span>
          <div class="clause-text"><strong>${escapeHtml(c.title)}:</strong> ${escapeHtml(c.body)}</div>
        </div>`
        )
        .join('')}
    </div>

    <p class="closing-p">${escapeHtml(offer.closingPolicyText)}</p>

    <div class="company-signoff">
      <div class="for-company">${escapeHtml(offer.forCompanyLabel)}</div>
      <div class="sig-area" style="height: ${sigZoneHeight}px;">
        ${
          activeSigUrl
            ? `<img src="${activeSigUrl}" crossorigin="anonymous" alt="Authorized Signature" style="position: absolute; left: ${4 + sigOffX}px; bottom: ${2 - sigOffY}px; height: ${renderedSigH}px; width: auto; max-width: none; object-fit: contain; mix-blend-mode: multiply; filter: brightness(1.06) contrast(1.15); z-index: 20;" />`
            : ''
        }
        ${
          offer.includeSeal
            ? `<img src="${sealUrl}" crossorigin="anonymous" alt="Official Seal" style="position: absolute; left: ${155 + stampOffset}px; top: 50%; transform: translate(-50%, -48%); width: ${stampSize}px; height: ${stampSize}px; max-width: ${stampSize}px; max-height: ${stampSize}px; object-fit: contain; opacity: 0.88; mix-blend-mode: multiply; z-index: 10;" />`
            : ''
        }
      </div>
      <div class="hr-sign-line"></div>
      ${
        offer.showSignatoryName && offer.hrManagerName
          ? `<div class="hr-sign-name">${escapeHtml(offer.hrManagerName)}</div>`
          : ''
      }
      <div class="hr-sign-title">${escapeHtml(offer.hrManagerTitle)}</div>
    </div>

    <div class="ack-block">
      <div class="ack-heading">Employee Acknowledgment &amp; Acceptance</div>
      <div class="ack-emp-name">Employee Name: <strong>${escapeHtml(offer.candidateName)}</strong></div>
      <div class="ack-sig-row">
        <span>Signature: ________________________________________</span>
        <span>Date: _____________________</span>
      </div>
    </div>
  `;

  const pageClass = options?.hasNextPage ? 'page-container has-next-page' : 'page-container';

  if (offer.useLetterhead) {
    return `
      <div class="${pageClass}">
        <div class="lh-frame">
          <div class="lh-header-grid" dir="ltr">
            <div class="lh-header-logo">
              <img src="${logoUrl}" crossorigin="anonymous" alt="${escapeHtml(headerDetails.name)}" onerror="this.style.display='none'" />
            </div>
            <div class="lh-header-center">
              <div class="company-title">${escapeHtml(headerDetails.name)}</div>
              ${
                headerDetails.nameArabic
                  ? `<div class="company-title-ar" dir="rtl">${escapeHtml(headerDetails.nameArabic)}</div>`
                  : ''
              }
              <div class="company-address">${escapeHtml(headerDetails.crAndAddressLine)}</div>
              ${
                headerDetails.contactLine
                  ? `<div class="company-contact">${escapeHtml(headerDetails.contactLine)}</div>`
                  : ''
              }
            </div>
            <div class="lh-header-spacer" aria-hidden="true"></div>
          </div>
          <div class="lh-divider"></div>
          <div class="lh-body">${bodyHTML}</div>
        </div>
      </div>
    `;
  }

  return `
    <div class="${pageClass} page-plain">
      <div class="lh-body lh-body-plain">${bodyHTML}</div>
    </div>
  `;
}

function buildOfferDocumentCss(scopePrefix = ''): string {
  const s = scopePrefix ? `${scopePrefix} ` : '';
  return `
    ${s}.page-container {
      width: 210mm;
      height: 296mm;
      max-height: 296mm;
      padding: 10mm;
      background: #ffffff;
      overflow: hidden;
      box-sizing: border-box;
      font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
      color: #000000;
      font-size: 11px;
      line-height: 1.42;
    }
    ${s}.page-container.page-plain {
      padding: 38mm 18mm 20mm 18mm;
    }
    ${s}.page-container.has-next-page {
      page-break-after: always;
      break-after: page;
    }
    /* Salary Statement Boxed Letterhead Frame */
    ${s}.lh-frame {
      width: 100%;
      height: 100%;
      border: 1.5px solid #000000;
      display: flex;
      flex-direction: column;
      background: #ffffff;
      box-sizing: border-box;
    }
  `;
}

function getOfferContentStyles(scopePrefix = ''): string {
  const s = scopePrefix ? `${scopePrefix} ` : '';
  return `
    ${buildOfferDocumentCss(scopePrefix)}
    ${s}.lh-header-grid {
      width: 100%;
      display: grid;
      grid-template-columns: 56px 1fr 24px;
      align-items: center;
      gap: 6px;
      padding: 10px 10px;
      background: #ffffff;
    }
    ${s}.lh-header-logo {
      display: flex;
      align-items: center;
      justify-content: flex-start;
    }
    ${s}.lh-header-logo img {
      max-height: 52px;
      max-width: 56px;
      width: auto;
      object-fit: contain;
      display: block;
    }
    ${s}.lh-header-center {
      text-align: center;
      min-width: 0;
    }
    ${s}.lh-header-spacer {
      width: 24px;
    }
    ${s}.company-title {
      font-family: "Helvetica Neue", Arial, Helvetica, sans-serif;
      font-size: 16.5px;
      font-weight: 800;
      color: #6b0f1a;
      margin: 0;
      text-transform: uppercase;
      letter-spacing: 0px;
      line-height: 1.2;
      white-space: nowrap;
    }
    ${s}.company-title-ar {
      font-size: 11.5px;
      font-weight: 700;
      color: #0f172a;
      margin: 2px 0 0 0;
      line-height: 1.3;
    }
    ${s}.company-address {
      font-size: 10px;
      color: #000000;
      margin: 3px 0 0 0;
      font-weight: 500;
      line-height: 1.35;
    }
    ${s}.company-contact {
      font-size: 9px;
      color: #475569;
      margin: 2px 0 0 0;
      font-weight: 500;
      line-height: 1.3;
    }
    ${s}.lh-divider {
      border-top: 1px solid #000000;
      width: 100%;
    }
    ${s}.lh-body {
      padding: 16px 28px 18px 28px;
      flex: 1;
      display: flex;
      flex-direction: column;
    }
    ${s}.lh-body-plain {
      padding: 0;
    }
    ${s}.offer-title-wrap {
      text-align: center;
      margin-bottom: 14px;
    }
    ${s}.offer-title {
      font-size: 14px;
      font-weight: 700;
      text-decoration: underline;
      letter-spacing: 0.6px;
      color: #000000;
      text-transform: uppercase;
    }
    ${s}.greeting-date-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      margin-bottom: 10px;
      font-size: 11px;
    }
    ${s}.opening-p {
      margin: 0 0 10px 0;
      font-size: 11px;
      line-height: 1.45;
      color: #000000;
    }
    ${s}.sec1-heading {
      font-weight: 700;
      font-size: 11px;
      margin-bottom: 4px;
      color: #000000;
    }
    ${s}.sec1-table {
      width: calc(100% - 14px);
      border-collapse: collapse;
      margin-left: 14px;
      margin-bottom: 8px;
      font-size: 10.8px;
    }
    ${s}.sec1-table td {
      padding: 1.5px 4px;
      vertical-align: top;
      border: none;
    }
    ${s}.sec1-num {
      width: 30px;
      font-weight: 500;
    }
    ${s}.sec1-label {
      width: 195px;
    }
    ${s}.sec1-val {
      color: #000000;
    }
    ${s}.sec1-salary-row td {
      padding-top: 3px;
    }
    ${s}.clauses-list {
      display: flex;
      flex-direction: column;
      gap: 4.5px;
      font-size: 10.8px;
      line-height: 1.42;
      margin-top: 4px;
      color: #000000;
    }
    ${s}.clause-item {
      display: flex;
      align-items: baseline;
      gap: 8px;
    }
    ${s}.clause-num {
      width: 20px;
      flex-shrink: 0;
      font-weight: 700;
    }
    ${s}.clause-text {
      flex: 1;
    }
    ${s}.closing-p {
      margin: 10px 0 10px 0;
      font-size: 10.8px;
      line-height: 1.42;
      color: #000000;
    }
    ${s}.company-signoff {
      margin-top: 4px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    ${s}.for-company {
      font-weight: 700;
      font-size: 11px;
      margin-bottom: 4px;
      color: #000000;
    }
    ${s}.sig-area {
      position: relative;
      width: 260px;
    }
    ${s}.hr-sign-line {
      width: 190px;
      border-top: 1px solid #000000;
      margin-bottom: 3px;
    }
    ${s}.hr-sign-name {
      font-weight: 700;
      font-size: 10.5px;
      color: #000000;
    }
    ${s}.hr-sign-title {
      font-size: 10.8px;
      font-weight: 500;
      color: #000000;
    }
    ${s}.ack-block {
      margin-top: 16px;
      break-inside: avoid;
      page-break-inside: avoid;
      font-size: 10.8px;
      color: #000000;
    }
    ${s}.ack-heading {
      font-weight: 700;
      text-decoration: underline;
      margin-bottom: 8px;
      font-size: 11px;
    }
    ${s}.ack-emp-name {
      font-weight: 700;
      margin-bottom: 14px;
    }
    ${s}.ack-sig-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      font-weight: 700;
      gap: 16px;
    }
  `;
}

export function generateEmploymentOfferPrintHTML(
  offers: EmploymentOfferDocumentData[],
  headerDetails: CompanyLetterheadDetails,
  documentTitle?: string
): string {
  const title =
    documentTitle ||
    (offers.length === 1
      ? `Employment Offer - ${offers[0].candidateName}`
      : `Bulk Employment Offers (${offers.length} Candidates)`);

  return `<!DOCTYPE html>
<html dir="ltr" lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      width: 210mm;
      margin: 0;
      padding: 0;
      background: #ffffff;
      font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
      color: #000000;
      font-size: 11px;
      line-height: 1.42;
    }
    ${getOfferContentStyles()}
    @media print {
      html, body {
        width: 210mm;
        background: #ffffff !important;
      }
      .page-container {
        width: 210mm !important;
        height: 296mm !important;
        max-height: 296mm !important;
        overflow: hidden !important;
      }
      .page-container.has-next-page {
        page-break-after: always !important;
        break-after: page !important;
      }
    }
  </style>
</head>
<body>
  ${offers
    .map((o, idx) =>
      generateEmploymentOfferPageInnerHTML(o, headerDetails, {
        hasNextPage: idx < offers.length - 1
      })
    )
    .join('\n')}
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 400);
    };
  </script>
</body>
</html>`;
}

export function openEmploymentOfferPrintWindow(
  offers: EmploymentOfferDocumentData[],
  headerDetails: CompanyLetterheadDetails,
  documentTitle?: string
): void {
  if (!offers || offers.length === 0) return;
  const htmlContent = generateEmploymentOfferPrintHTML(offers, headerDetails, documentTitle);
  printHtmlViaIframe(htmlContent, 'employment-offer-print-iframe');
}

const offerImageDataUrlCache = new Map<string, string>();

export async function resolveOfferImageAsDataUrl(url: string): Promise<string> {
  if (!url || url.startsWith('data:')) return url;
  const cached = offerImageDataUrlCache.get(url);
  if (cached) return cached;

  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { mode: 'cors', signal: controller.signal });
    window.clearTimeout(timer);
    if (!res.ok) return url;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : url);
      reader.onerror = () => reject(new Error('FileReader error'));
      reader.readAsDataURL(blob);
    });
    offerImageDataUrlCache.set(url, dataUrl);
    return dataUrl;
  } catch {
    return url;
  }
}

export function waitForContainerImages(container: HTMLElement): Promise<void> {
  const imgs = Array.from(container.querySelectorAll('img'));
  return Promise.all(
    imgs.map(
      img =>
        new Promise<void>(resolve => {
          if (img.complete) {
            resolve();
            return;
          }
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          window.setTimeout(done, 4000);
        })
    )
  ).then(() => undefined);
}

export function buildOfferPdfFilename(offers: EmploymentOfferDocumentData[], companyName?: string): string {
  const sanitize = (v: string) =>
    (v || 'Candidate')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'Candidate';

  if (offers.length === 1) {
    const o = offers[0];
    const namePart = sanitize(o.candidateName || 'Candidate');
    const refPart = o.refNo ? `_${sanitize(o.refNo)}` : '';
    return `Offer_Letter_${namePart}${refPart}.pdf`;
  }
  const dateTag = new Date().toISOString().split('T')[0];
  return `${getCompanySlug(companyName || DEFAULT_COMPANY_NAME_EN)}_Bulk_Offer_Letters_${offers.length}_Candidates_${dateTag}.pdf`;
}

export async function downloadEmploymentOfferPdf(
  offers: EmploymentOfferDocumentData[],
  headerDetails: CompanyLetterheadDetails,
  fileName?: string
): Promise<void> {
  if (!offers || offers.length === 0) return;

  const uniqueUrls = new Set<string>();
  if (headerDetails.logo) uniqueUrls.add(headerDetails.logo);
  offers.forEach(o => {
    if (o.includeSeal) uniqueUrls.add(OFFICIAL_SEAL_IMG_URL);
    if (o.includeSignature) {
      const sigUrl = getSignatorySignature(o.hrManagerName);
      if (sigUrl) uniqueUrls.add(sigUrl);
    }
  });

  const resolvedImages = new Map<string, string>();
  await Promise.all(
    Array.from(uniqueUrls).map(async url => {
      const resolved = await resolveOfferImageAsDataUrl(url);
      resolvedImages.set(url, resolved);
    })
  );

  const scopeId = `offer-pdf-export-${Date.now()}`;
  const hiddenContainer = document.createElement('div');
  hiddenContainer.id = scopeId;
  hiddenContainer.style.position = 'fixed';
  hiddenContainer.style.left = '-12000px';
  hiddenContainer.style.top = '0';
  hiddenContainer.style.width = '794px';
  hiddenContainer.style.background = '#ffffff';
  hiddenContainer.style.zIndex = '-1';
  hiddenContainer.style.pointerEvents = 'none';

  const pagesHtml = offers
    .map(o =>
      generateEmploymentOfferPageInnerHTML(o, headerDetails, {
        hasNextPage: false,
        resolvedImages
      })
    )
    .join('\n');

  hiddenContainer.innerHTML = `
    <style>
      #${scopeId} * { box-sizing: border-box; }
      ${getOfferContentStyles(`#${scopeId}`)}
      #${scopeId} .page-container {
        width: 794px !important;
        height: 1122px !important;
        max-height: 1122px !important;
        padding: 37.8px !important;
        overflow: hidden !important;
      }
      #${scopeId} .page-container.page-plain {
        padding: 143.6px 68px 75.6px 68px !important;
      }
    </style>
    ${pagesHtml}
  `;

  document.body.appendChild(hiddenContainer);

  try {
    await waitForContainerImages(hiddenContainer);
    const html2canvas = (await import('html2canvas-pro')).default;
    const pageEls = Array.from(
      hiddenContainer.querySelectorAll<HTMLElement>('.page-container')
    );

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true
    });

    const targetFileName = fileName || buildOfferPdfFilename(offers);
    pdf.setProperties({
      title: targetFileName.replace(/\.pdf$/i, '')
    });

    for (let i = 0; i < pageEls.length; i++) {
      const pageEl = pageEls[i];
      const canvas = await html2canvas(pageEl, {
        scale: 2.2,
        useCORS: true,
        allowTaint: false,
        logging: false,
        backgroundColor: '#ffffff',
        width: 794,
        height: 1122,
        windowWidth: 794,
        windowHeight: 1122
      });
      const imgData = canvas.toDataURL('image/png');
      if (i > 0) pdf.addPage();
      pdf.addImage(imgData, 'PNG', 0, 0, 210, 297, undefined, 'FAST');
    }

    pdf.save(targetFileName);
  } finally {
    if (hiddenContainer.parentNode) {
      hiddenContainer.parentNode.removeChild(hiddenContainer);
    }
  }
}
