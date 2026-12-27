import React from 'react';
import QRCode from 'qrcode';
import {
  COMPANY_LOGO_URL,
  COMPANY_LOGO_DATA_URL,
  OFFICIAL_SEAL_IMG_URL as ATC_SEAL_IMG_URL,
  OFFICIAL_HR_SIGNATURE_URL as ATC_HR_SIGNATURE_URL,
  OFFICIAL_GM_SIGNATURE_URL as ATC_GM_SIGNATURE_URL,
  OFFICIAL_ENG_SIGNATURE_URL as ATC_ENG_SIGNATURE_URL
} from './companyLogoData';
import { InteractiveSignatureSeal } from './InteractiveSignatureSeal';
import { getQatarTodayISO } from '../utils/qatarDateMoney';
import {
  DEFAULT_COMPANY_NAME_EN,
  getCompanyShortName,
} from '../utils/companyBrandSync';

export const OFFICIAL_LOGO_URL = COMPANY_LOGO_URL;
export const OFFICIAL_LETTERHEAD_IMG_URL = '';
export const OFFICIAL_SEAL_IMG_URL = ATC_SEAL_IMG_URL;
export const OFFICIAL_HR_SIGNATURE_URL = ATC_HR_SIGNATURE_URL;
export const OFFICIAL_GM_SIGNATURE_URL = ATC_GM_SIGNATURE_URL;
export const OFFICIAL_ENG_SIGNATURE_URL = ATC_ENG_SIGNATURE_URL;

export const DEFAULT_COMPANY_NAME = DEFAULT_COMPANY_NAME_EN.toUpperCase();
export const DEFAULT_COMPANY_CR = '';
export const DEFAULT_COMPANY_ADDRESS = '';

export interface CompanyHeaderInfo {
  companyName?: string;
  companyNameArabic?: string;
  companyCrNumber?: string;
  companyTaxNumber?: string;
  companyAddress?: string;
  companyCity?: string;
  companyCountry?: string;
  companyPhone?: string;
  companyEmail?: string;
  companyWebsite?: string;
  companyPobox?: string;
  logoUrl?: string;
}

export function buildCompanyHeaderDetails(info: CompanyHeaderInfo) {
  const name = (info.companyName?.trim() || DEFAULT_COMPANY_NAME).toUpperCase();
  const nameArabic = info.companyNameArabic?.trim() || '';
  const crNumber = info.companyCrNumber?.trim() || DEFAULT_COMPANY_CR;

  const addrParts: string[] = [];
  const rawAddr = info.companyAddress?.trim() || '';
  const rawCity = info.companyCity?.trim() || '';
  const rawCountry = info.companyCountry?.trim() || '';

  if (rawAddr) addrParts.push(rawAddr);
  if (rawCity && !addrParts.join(', ').toLowerCase().includes(rawCity.toLowerCase())) {
    addrParts.push(rawCity);
  }
  if (rawCountry && !addrParts.join(', ').toLowerCase().includes(rawCountry.toLowerCase())) {
    addrParts.push(rawCountry);
  }

  const address = addrParts.length > 0 ? addrParts.join(', ') : DEFAULT_COMPANY_ADDRESS;
  const pobox = info.companyPobox?.trim() || '';
  const crAndAddressLine = [
    `CR No: ${crNumber}`,
    address,
    pobox && !address.toLowerCase().includes(pobox.toLowerCase()) ? `P.O. Box: ${pobox}` : ''
  ]
    .filter(Boolean)
    .join('  •  ');

  const contactParts = [
    info.companyPhone?.trim() ? `Tel: ${info.companyPhone.trim()}` : '',
    info.companyEmail?.trim() ? `Email: ${info.companyEmail.trim()}` : '',
    info.companyWebsite?.trim() ? `Web: ${info.companyWebsite.trim()}` : ''
  ].filter(Boolean);

  const contactLine = contactParts.join('  |  ');
  const logo = info.logoUrl?.trim() || COMPANY_LOGO_DATA_URL || OFFICIAL_LOGO_URL;
  const shortCompanyName = info.companyName?.trim() || DEFAULT_COMPANY_NAME_EN;

  return {
    name,
    nameArabic,
    crNumber,
    address,
    crAndAddressLine,
    contactLine,
    logo,
    shortCompanyName
  };
}

export interface OfficialLetterHeadProps extends CompanyHeaderInfo {
  children?: React.ReactNode;
  docTitle?: string;
  docRefNo?: string;
  docDate?: string;
  isRtl?: boolean;
  className?: string;
  showWatermark?: boolean;
  useImageBackground?: boolean;
  useLetterhead?: boolean;
  companyTitleVariant?: 'default' | 'offer-maroon';
}

export interface AuthorizedSignatory {
  id: string;
  name: string;
  designation: string;
  department: string;
  signatureUrl?: string;
  isDefault?: boolean;
}

export const AUTHORIZED_SIGNATORIES: AuthorizedSignatory[] = [
  {
    id: 'nadia_al_mahmoud',
    name: 'Authorized Signatory',
    designation: 'HR Director',
    department: 'Human Resources & Administration',
    signatureUrl: OFFICIAL_HR_SIGNATURE_URL,
    isDefault: true
  },
  {
    id: 'tariq_al_mansoori',
    name: 'General Manager',
    designation: 'General Manager',
    department: 'Executive Directorate',
    signatureUrl: OFFICIAL_GM_SIGNATURE_URL,
    isDefault: false
  },
  {
    id: 'arjun_menon',
    name: 'Arjun Menon',
    designation: 'Site Operations & Project Engineer',
    department: 'North Field Site Operations',
    signatureUrl: OFFICIAL_ENG_SIGNATURE_URL,
    isDefault: false
  }
];

/**
 * Dynamically resolves signature image based on signatory name, id, or custom URL.
 */
export function getSignatorySignature(nameOrId?: string, customUrl?: string | null): string | null {
  if (customUrl) return customUrl;
  if (!nameOrId) return OFFICIAL_HR_SIGNATURE_URL;
  const lower = nameOrId.toLowerCase();
  if (lower.includes('nadia') || lower.includes('mahmoud') || lower.includes('hr manager') || lower.includes('hr director')) {
    return OFFICIAL_HR_SIGNATURE_URL;
  }
  if (lower.includes('tariq') || lower.includes('mansoori') || lower.includes('general manager')) {
    return OFFICIAL_GM_SIGNATURE_URL;
  }
  if (lower.includes('arjun') || lower.includes('menon') || lower.includes('site')) {
    return OFFICIAL_ENG_SIGNATURE_URL;
  }
  const match = AUTHORIZED_SIGNATORIES.find(s => s.id === nameOrId || s.name.toLowerCase() === lower);
  if (match?.signatureUrl) return match.signatureUrl;
  return OFFICIAL_HR_SIGNATURE_URL;
}

export const EGACLogoSVG: React.FC = () => (
  <div className="flex flex-col items-center justify-center text-[7px] font-bold text-slate-800 leading-none">
    <div className="flex items-center space-x-0.5">
      <span className="text-[#00529B] font-black text-[9px] tracking-tighter">iso</span>
      <div className="w-3 h-3 rounded-full border border-red-600 flex items-center justify-center text-[5px] text-red-600 font-bold">
        QAS
      </div>
    </div>
    <span className="text-[6px] text-slate-600 mt-0.5 font-sans">QATAR ACCREDITATION</span>
  </div>
);

export const IAFLogoSVG: React.FC = () => (
  <div className="flex flex-col items-center justify-center text-[7px] font-bold text-slate-800 leading-none border border-slate-400 rounded p-0.5 px-1 bg-white">
    <span className="text-[#003366] font-black text-[7px]">IAF</span>
    <span className="text-[5px] text-slate-500 tracking-tighter">MULTILATERAL ARRANGEMENT</span>
  </div>
);

/**
 * Official Letterhead Container Component
 * Uses the Salary Statement boxed letterhead format (outer black border, top left logo,
 * centered blue company title & black CR/address subtitle, and solid black divider line).
 */
export const OfficialLetterHead: React.FC<OfficialLetterHeadProps> = ({
  children,
  isRtl = false,
  className = '',
  useLetterhead = true,
  companyName,
  companyNameArabic,
  companyCrNumber,
  companyTaxNumber,
  companyAddress,
  companyCity,
  companyCountry,
  companyPhone,
  companyEmail,
  companyWebsite,
  companyPobox,
  logoUrl,
  companyTitleVariant = 'default'
}) => {
  const header = buildCompanyHeaderDetails({
    companyName,
    companyNameArabic,
    companyCrNumber,
    companyTaxNumber,
    companyAddress,
    companyCity,
    companyCountry,
    companyPhone,
    companyEmail,
    companyWebsite,
    companyPobox,
    logoUrl
  });

  if (useLetterhead) {
    return (
      <div
        className={`relative bg-white text-slate-900 w-full max-w-[794px] min-h-[1123px] mx-auto p-[10mm] flex flex-col font-sans shadow-2xl border border-slate-200 print:shadow-none print:border-none print:p-0 print:m-0 print:w-full print:min-h-screen ${className}`}
        dir={isRtl ? 'rtl' : 'ltr'}
      >
        {/* Outer Salary-Statement Style Rectangular Black Border */}
        <div className="flex-1 flex flex-col border-[1.5px] border-black bg-white">
          {/* Symmetrical 3-Column Header Strip (True Center Alignment + Live Company Settings) */}
          <div
            className={`w-full grid items-center bg-white ${
              companyTitleVariant === 'offer-maroon'
                ? 'grid-cols-[56px_1fr_24px] gap-1.5 px-2.5 py-2.5'
                : 'grid-cols-[76px_1fr_76px] gap-2 px-3.5 py-2.5'
            }`}
            dir="ltr"
          >
            <div className="flex items-center justify-start shrink-0">
              <img
                src={header.logo}
                alt={header.name}
                className={`w-auto object-contain block ${
                  companyTitleVariant === 'offer-maroon'
                    ? 'max-h-[52px] max-w-[56px]'
                    : 'max-h-[54px] max-w-[74px]'
                }`}
              />
            </div>
            <div className="text-center min-w-0">
              <div
                className={
                  companyTitleVariant === 'offer-maroon'
                    ? 'text-[16.5px] font-extrabold text-[#6b0f1a] uppercase tracking-normal leading-[1.2] whitespace-nowrap'
                    : 'text-[13.5px] font-bold text-[#0284c7] uppercase tracking-[0.15px] leading-[1.2]'
                }
              >
                {header.name}
              </div>
              {header.nameArabic && (
                <div className="text-[11.5px] font-bold text-slate-900 mt-0.5 leading-snug" dir="rtl">
                  {header.nameArabic}
                </div>
              )}
              <div className="text-[10px] font-medium text-black mt-[3px] leading-[1.35]">
                {header.crAndAddressLine}
              </div>
              {header.contactLine && (
                <div className="text-[9px] font-medium text-slate-600 mt-[2px] leading-[1.3]">
                  {header.contactLine}
                </div>
              )}
            </div>
            <div aria-hidden="true" />
          </div>

          {/* Solid Horizontal Divider Line */}
          <div className="border-t border-black w-full" />

          {/* Letter Body Area Inside Boxed Frame (Flows naturally from top down) */}
          <div className="px-7 py-6 flex-1 flex flex-col relative z-10 text-xs md:text-[12.5px] text-slate-900 leading-normal max-w-full">
            <div className="relative z-10 flex flex-col">
              {children}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`relative bg-white text-slate-900 w-full max-w-[794px] min-h-[1123px] mx-auto flex flex-col font-sans shadow-2xl border border-dashed border-slate-300 print:shadow-none print:border-none print:p-0 print:m-0 print:w-full print:min-h-screen ${className}`}
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      {/* Visual guide indicator in preview for physical stationery mode */}
      <div className="absolute top-2 left-4 right-4 text-[9px] font-mono text-slate-400 border-b border-slate-200 pb-1 flex items-center justify-between print:hidden select-none">
        <span className="flex items-center space-x-1">
          <span className="w-2 h-2 rounded-full bg-amber-500 inline-block"></span>
          <span className="font-semibold text-slate-600">Stationery Mode (Plain Paper / Without Letterhead Header)</span>
        </span>
        <span>Clean Top &amp; Bottom Margins</span>
      </div>

      <div className="pt-[38mm] pb-[26mm] px-[18mm] flex-1 flex flex-col relative z-10 text-xs md:text-[12.5px] text-slate-900 leading-normal max-w-full">
        <div className="relative z-10 flex flex-col">
          {children}
        </div>
      </div>
    </div>
  );
};

/**
 * Universal letter matter cleaner that extracts metadata and strips any duplicate
 * company sign-off closings, signatory footers, or employee acceptance matter.
 * Ensures body text sentences are NEVER truncated, mutilated, or corrupted.
 */
export function parseAndCleanseLetter(rawText: string, defaultDate: string = 'August 21, 2026') {
  if (!rawText || typeof rawText !== 'string') {
    return { subject: '', dateStr: defaultDate, paragraphs: [] };
  }

  // 1. Cleanse raw text to strip any duplicate company headers that may have been generated
  let cleaned = rawText
    .replace(/^\s*#+\s*(ANUPOM|أنوبوم).*$/gim, '')
    .replace(/^\s*\*\*.*(Trading & Contracting|للتجارة والمقاولات|P\.O\. Box|Doha, State of Qatar|C\.R\. No|CR No).*$/gim, '')
    .replace(/^\s*Tel:.*\+974.*$/gim, '')
    .replace(/^\s*Email:.*@anupom.*$/gim, '')
    .replace(/^\s*Web:.*www\.anupom.*$/gim, '')
    .trim();

  // Extract Date if present at start of a line
  let dateStr = defaultDate;
  const dateMatch = cleaned.match(/^\s*(?:\*\*Date:?\*\*|Date\s*:|التاريخ\s*:|दिनांक\s*:|തീയതി\s*:|তারিখ\s*:)\s*([^\n\r]+)/im);
  if (dateMatch && dateMatch[1]) {
    const extracted = dateMatch[1].replace(/[*_#]/g, '').trim();
    if (extracted.length > 2) {
      dateStr = extracted;
    }
  }

  // Extract Subject line if present at start of a line
  let subject = '';
  const subjMatch = cleaned.match(/^\s*(?:#+\s*)?(?:\*\*Subject:?\*\*|Subject\s*:|الموضوع\s*:|विषय\s*:|വിഷയം\s*:|বিষয়\s*:)\s*([^\n\r]+)/im);
  if (subjMatch && subjMatch[1]) {
    subject = subjMatch[1].replace(/[*_#]/g, '').trim();
  }

  // Strip ONLY metadata header lines that appear at the very start of a line (ANCHORED with ^\s*)
  cleaned = cleaned
    .replace(/^\s*(?:\*\*(?:DATE|TO|EMPLOYEE ID|EMP ID|POSITION|DESIGNATION|DEPARTMENT|DEPT|REF NO|SUBJECT)\s*:?\*\*|(?:DATE|TO|EMPLOYEE ID|EMP ID|POSITION|DESIGNATION|DEPARTMENT|DEPT|REF NO|SUBJECT)\s*:|التاريخ\s*:|إلى\s*:|الرقم الوظيفي\s*:|المسمى الوظيفي\s*:|القسم \/ المشروع\s*:|الموضوع\s*:|الرقم المرجعي\s*:|सेवा में\s*:|दिनांक\s*:|विषय\s*:|कर्मचारी आईडी\s*:|पदनाम\s*:|विभाग \/ साइट\s*:|സ്വീകർത്താവ്\s*:|തീയതി\s*:|വിഷയം\s*:|എംപ്ലോയി ഐഡി\s*:|തസ്തിക\s*:|ഡിപ്പാർട്ട്മെന്റ് \/ സൈറ്റ്\s*:|প্রাপক\s*:|তারিখ\s*:|বিষয়\s*:|এমপ্লয়ি আইডি\s*:|পদবী\s*:|বিভাগ \/ সাইট\s*:)\s*[^\n\r]*/gim, '')
    .trim();

  // Parse lines into paragraphs
  const rawParagraphs = cleaned
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .filter(Boolean);

  // Filter out redundant sign-offs, closing footers, signatory text, and employee acceptance matter
  const paragraphs: string[] = [];

  for (const rawP of rawParagraphs) {
    const p = rawP.trim();
    if (!p) continue;
    const lower = p.toLowerCase();

    // 1. Markdown dividers
    if (/^[-*_~=]{2,}$/.test(p)) continue;

    // 2. Private & Confidential standalone labels
    if (/^(private & confidential|سري وخاص|confidential)$/i.test(p)) continue;

    // 3. Trailing Sign-offs like "Sincerely,", "Regards,", etc.
    if (/^(sincerely|yours sincerely|yours truly|yours faithfully|best regards|regards|warm regards|with regards|thanks|thank you|شكراً|شكرا|وتفضلوا بقبول|تحياتنا|धन्यवाद|നന്ദി|ധন্যবাদ)[,\s.:]*$/i.test(p)) {
      continue;
    }

    // 4. Explicit standalone signatory / company closing sign-off block
    if (
      /^(for\s+anupom|عن\s+شركة\s+أنوبوم|عن\s+أنوبوم)/i.test(p) ||
      ((lower.includes('Authorized Signatory') || lower.includes('General Manager')) && p.length < 140)
    ) {
      continue;
    }

    // 5. Employee Acknowledgment / Acceptance Header & Text
    if (
      lower.includes('employee acknowledgment') ||
      lower.includes('employee acknowledgement') ||
      lower.includes('employee acceptance') ||
      lower.includes('receipt acknowledgment') ||
      lower.includes('acknowledgment of receipt') ||
      lower.includes('acknowledgement of receipt') ||
      lower.includes('i confirm receipt') ||
      lower.includes('i hereby acknowledge') ||
      lower.includes('i acknowledge receipt') ||
      p.includes('إقرار استلام') ||
      p.includes('إقرار بالاستلام') ||
      p.includes('أقر أنا الموظف') ||
      p.includes('कर्मचारी पावती') ||
      p.includes('ജീവനക്കാരന്റെ കൈപ്പറ്റ്') ||
      p.includes('প্রাপ্তি স্বীকার')
    ) {
      continue;
    }

    // 6. Standalone Signature & Date placeholder lines (e.g. "Signature: ____________ Date: ____________")
    if (
      (lower.includes('signature:') || lower.includes('sign:') || p.includes('التوقيع') || p.includes('हस्ताक्षर') || p.includes('ഒപ്പ്') || p.includes('স্বাক্ষর')) &&
      (lower.includes('date:') || p.includes('___') || p.includes('...') || p.includes('التاريخ') || p.includes('दिनांक')) &&
      p.length < 120
    ) {
      continue;
    }

    if (/^(signature|date|sign|التوقيع|التاريخ|हस्ताक्षर|दिनांक|ഒപ്പ്|തീയതി|স্বাক্ষর|তারিখ):?\s*[_.\s-]*$/i.test(p)) {
      continue;
    }

    paragraphs.push(p);
  }

  return {
    subject,
    dateStr,
    paragraphs
  };
}

/**
 * Official Letter Content Formatter Component
 * Formats letter text into an exact corporate layout aligned identically
 * with the standard Anupom Trading & Contracting Company letter format (without unwanted boxes or duplicate footers).
 */
export const OfficialLetterRenderer: React.FC<{
  rawText: string;
  isRtl?: boolean;
  refNo?: string;
  companyName?: string;
  employeeDetails?: {
    name?: string;
    empNo?: string;
    qid?: string;
    designation?: string;
    department?: string;
    nationality?: string;
    doj?: string;
    basicSalary?: number;
  };
  signatoryName?: string;
  signatoryRole?: string;
  signatureUrl?: string | null;
  showSignature?: boolean;
  showSeal?: boolean;
  sealColor?: 'blue' | 'red' | 'navy';
  signatureSize?: number; // height in px, default: 95
  sealSize?: number; // width/height in px, default: 135
  sealOffset?: number; // horizontal offset in px, default: 0
  signatureOffset?: number;
  signatureOffsetY?: number;
  onSignatureSizeChange?: (newSize: number) => void;
  onSignatureOffsetChange?: (newX: number, newY: number) => void;
  onSealSizeChange?: (newSize: number) => void;
  onSealOffsetChange?: (newOffset: number) => void;
  letterDate?: string;
  letterType?: string;
  lawRef?: string;
}> = ({ 
  rawText, 
  isRtl = false, 
  refNo,
  companyName,
  employeeDetails,
  signatoryName = 'Authorized Signatory',
  signatoryRole = 'HR Director',
  signatureUrl = null,
  showSignature = true,
  showSeal = true,
  sealColor = 'blue',
  signatureSize = 95,
  sealSize = 135,
  sealOffset = 0,
  signatureOffset,
  signatureOffsetY,
  onSignatureSizeChange,
  onSignatureOffsetChange,
  onSealSizeChange,
  onSealOffsetChange,
  letterDate
}) => {
  const defaultQatarDate = letterDate || getQatarTodayISO();
  const { subject, dateStr, paragraphs } = parseAndCleanseLetter(rawText, defaultQatarDate);

  const activeSignatureUrl = showSignature 
    ? (signatureUrl || getSignatorySignature(signatoryName)) 
    : null;

  const empName = employeeDetails?.name || 'Employee';
  const empNo = employeeDetails?.empNo || '—';
  const empPosition = employeeDetails?.designation || '—';
  const empDept = employeeDetails?.department || '—';
  const displayRefNo = refNo || `ATC/HR/LTR/${dateStr.slice(0, 4) || getQatarTodayISO().slice(0, 4)}/${empNo !== '—' ? empNo : '001'}`;
  const forCompanyLabel = companyName?.trim() || DEFAULT_COMPANY_NAME_EN;

  const sigHeight = signatureSize || 95;
  const stampSize = sealSize || 135;
  const stampOffset = sealOffset || 0;

  const formatParagraphHtml = (text: string) => {
    const escaped = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return escaped
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/^###\s*(.*$)/gim, '<h4 class="font-bold text-slate-950 text-xs uppercase mt-2 mb-0.5">$1</h4>')
      .replace(/^\*\s*(.*$)/gim, '• $1')
      .replace(/\n/g, '<br />');
  };

  const isShortOrListPara = (p: string) => {
    const trimmed = p.trim();
    return trimmed.length < 65 || trimmed.includes('\n') || /^[•*-]\s|^###\s/i.test(trimmed);
  };

  return (
    <div className="flex flex-col font-sans text-slate-900 leading-normal text-xs md:text-[12.5px]" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* 1. EXECUTIVE RECIPIENT & LETTER METADATA GRID */}
      <div className="grid grid-cols-[1.25fr_1fr] gap-x-6 gap-y-1.5 pb-3 border-b border-slate-300 select-text">
        <div className="flex items-baseline gap-2">
          <span className="w-[92px] shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-600">
            {isRtl ? 'إلى:' : 'TO:'}
          </span>
          <span className="text-[11.5px] font-bold text-slate-950">{empName}</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="w-[92px] shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-600">
            {isRtl ? 'التاريخ:' : 'DATE:'}
          </span>
          <span className="text-[11.5px] font-semibold text-slate-900 font-mono">{dateStr}</span>
        </div>

        <div className="flex items-baseline gap-2">
          <span className="w-[92px] shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-600">
            {isRtl ? 'المسمى الوظيفي:' : 'POSITION:'}
          </span>
          <span className="text-[11.5px] font-semibold text-slate-900">{empPosition}</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="w-[92px] shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-600">
            {isRtl ? 'الرقم الوظيفي:' : 'EMPLOYEE ID:'}
          </span>
          <span className="text-[11.5px] font-semibold text-slate-900 font-mono">{empNo}</span>
        </div>

        <div className="flex items-baseline gap-2">
          <span className="w-[92px] shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-600">
            {isRtl ? 'القسم / المشروع:' : 'DEPARTMENT:'}
          </span>
          <span className="text-[11.5px] font-semibold text-slate-900">{empDept}</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="w-[92px] shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-600">
            {isRtl ? 'المرجع:' : 'REF NO:'}
          </span>
          <span className="text-[11px] font-semibold text-slate-800 font-mono">{displayRefNo}</span>
        </div>
      </div>

      {/* SUBJECT BAND */}
      <div className="border-b border-slate-300 bg-slate-50/90 px-3 py-2 mt-2 mb-4 flex items-baseline gap-2">
        <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-700 shrink-0">
          {isRtl ? 'الموضوع:' : 'SUBJECT:'}
        </span>
        <span className="text-[12px] md:text-[12.5px] font-bold text-slate-950 leading-snug">
          {subject || 'Official Administrative Communication'}
        </span>
      </div>

      {/* 2. LETTER BODY PARAGRAPHS (Strictly from inserted Incident / Reason Details) */}
      <div className="space-y-3 text-slate-900 leading-[1.65]">
        {paragraphs.length > 0 ? (
          paragraphs.map((p, idx) => (
            <p
              key={idx}
              dangerouslySetInnerHTML={{ __html: formatParagraphHtml(p) }}
              className={`text-slate-900 text-[11.5px] md:text-[12px] ${
                isShortOrListPara(p) ? 'text-start' : 'text-justify'
              }`}
            />
          ))
        ) : (
          <p className="text-slate-400 italic text-[11.5px] print:hidden">
            Enter details in Incident / Reason Details to draft the letter body. No additional details will be added.
          </p>
        )}
      </div>

      {/* 3. COMPANY SIGNATURE & EMPLOYEE ACKNOWLEDGEMENT (Interactive drag-to-resize in preview) */}
      <InteractiveSignatureSeal
        companyLabel={forCompanyLabel}
        signatoryName={signatoryName}
        signatoryRole={signatoryRole}
        signatureUrl={activeSignatureUrl}
        sealImageUrl={OFFICIAL_SEAL_IMG_URL}
        showSignature={showSignature}
        showSeal={showSeal}
        sealColor={sealColor}
        signatureSize={sigHeight}
        sealSize={stampSize}
        sealOffset={stampOffset}
        signatureOffset={signatureOffset}
        signatureOffsetY={signatureOffsetY}
        isRtl={isRtl}
        employeeName={empName}
        employeeSubline={
          isRtl
            ? `الرقم الوظيفي: ${empNo}  •  التاريخ: ____________`
            : `ID: ${empNo}  •  Date Signed: ____________`
        }
        employeePlaceholder={isRtl ? 'توقيع الموظف' : 'Employee Signature'}
        acknowledgementTitle={isRtl ? 'إقرار استلام الموظف' : 'Employee Acknowledgement'}
        onSignatureSizeChange={onSignatureSizeChange}
        onSignatureOffsetChange={onSignatureOffsetChange}
        onSealSizeChange={onSealSizeChange}
        onSealOffsetChange={onSealOffsetChange}
      />
    </div>
  );
};

/**
 * Letter Paragraph Paginator
 * Intelligently determines whether a letter fits comfortably on 1 standard A4 page,
 * or requires multi-page continuation.
 */
export function paginateLetterParagraphs(
  paragraphs: string[]
): string[][] {
  if (!paragraphs || paragraphs.length === 0) return [[]];

  const splitLongPara = (para: string, maxLen: number): string[] => {
    if (para.length <= maxLen) return [para];
    const sentences = para.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) || [para];
    const chunks: string[] = [];
    let current = '';
    for (const s of sentences) {
      if ((current + s).length > maxLen && current.length > 0) {
        chunks.push(current.trim());
        current = s;
      } else {
        current += s;
      }
    }
    if (current.trim().length > 0) {
      chunks.push(current.trim());
    }
    return chunks;
  };

  const refinedParas: string[] = [];
  for (const p of paragraphs) {
    if (p.length > 900) {
      refinedParas.push(...splitLongPara(p, 600));
    } else {
      refinedParas.push(p);
    }
  }

  const estimateHeight = (p: string): number => {
    const isHeading = /^###\s/i.test(p) || (p.length < 50 && p.endsWith(':'));
    if (isHeading) return 28;
    const isBullet = /^[•*-]\s/i.test(p);
    const explicitLines = p.split('\n');
    const lineChars = 82;
    const lines = explicitLines.reduce(
      (sum, line) => sum + Math.max(1, Math.ceil((line.trim().length || 1) / lineChars)),
      0
    );
    return isBullet ? lines * 17 + 8 : lines * 17 + 11;
  };

  const totalParaHeight = refinedParas.reduce((sum, p) => sum + estimateHeight(p), 0);

  if (totalParaHeight <= 530) {
    return [refinedParas];
  }

  const pages: string[][] = [];
  let currentPage: string[] = [];
  let currentHeight = 0;
  let isFirstPage = true;

  for (let i = 0; i < refinedParas.length; i++) {
    const p = refinedParas[i];
    const pHeight = estimateHeight(p);
    const maxLimit = isFirstPage ? 670 : 610;

    if (currentHeight + pHeight > maxLimit && currentPage.length > 0) {
      pages.push(currentPage);
      currentPage = [p];
      currentHeight = pHeight;
      isFirstPage = false;
    } else {
      currentPage.push(p);
      currentHeight += pHeight;
    }
  }

  if (currentPage.length > 0) {
    pages.push(currentPage);
  }

  return pages;
}

/**
 * Generate 100% compliant HTML document string for window.print()
 * Uses the Salary Statement boxed letterhead format (outer 1.5px black border,
 * left logo, centered sky-blue company name + black CR/address, solid black divider)
 * or Plain Paper mode without letterhead graphics.
 */
export function generateOfficialPrintHTML(options: {
  title: string;
  bodyContentHTML?: string;
  rawText?: string;
  isRtl?: boolean;
  refNo?: string;
  dateStr?: string;
  employeeDetails?: {
    name?: string;
    empNo?: string;
    qid?: string;
    designation?: string;
    department?: string;
    nationality?: string;
    doj?: string;
  };
  signatoryName?: string;
  signatoryRole?: string;
  signatureUrl?: string | null;
  showSignature?: boolean;
  showSeal?: boolean;
  sealColor?: 'blue' | 'red' | 'navy';
  signatureSize?: number;
  sealSize?: number;
  sealOffset?: number;
  signatureOffset?: number;
  signatureOffsetY?: number;
  letterType?: string;
  lawRef?: string;
  useLetterhead?: boolean;
  companyName?: string;
  companyNameArabic?: string;
  companyCrNumber?: string;
  companyTaxNumber?: string;
  companyAddress?: string;
  companyCity?: string;
  companyCountry?: string;
  companyPhone?: string;
  companyEmail?: string;
  companyWebsite?: string;
  companyPobox?: string;
  logoUrl?: string;
}): string {
  const { 
    title, 
    rawText,
    isRtl = false, 
    refNo = 'ATC/HR/LTR/2026',
    dateStr = new Date().toISOString().split('T')[0],
    employeeDetails = {
      name: 'Employee',
      empNo: '—',
      qid: 'N/A',
      designation: '—',
      department: '—',
      nationality: '',
      doj: ''
    },
    signatoryName = 'Authorized Signatory',
    signatoryRole = 'HR Director',
    signatureUrl = null,
    showSignature = true,
    showSeal = true,
    sealColor = 'blue',
    signatureSize = 95,
    sealSize = 135,
    sealOffset = 0,
    signatureOffset = 0,
    signatureOffsetY = 0,
    useLetterhead = true,
    companyName,
    companyNameArabic,
    companyCrNumber,
    companyTaxNumber,
    companyAddress,
    companyCity,
    companyCountry,
    companyPhone,
    companyEmail,
    companyWebsite,
    companyPobox,
    logoUrl
  } = options;

  const escapeHtml = (val: string) =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const header = buildCompanyHeaderDetails({
    companyName,
    companyNameArabic,
    companyCrNumber,
    companyTaxNumber,
    companyAddress,
    companyCity,
    companyCountry,
    companyPhone,
    companyEmail,
    companyWebsite,
    companyPobox,
    logoUrl
  });

  // 1. Parse and extract paragraphs cleanly — strictly what was inserted, zero fabricated boilerplate
  const { subject: parsedSubject, paragraphs: rawParagraphs } = parseAndCleanseLetter(rawText || '', dateStr);
  const displaySubject = title?.trim() || parsedSubject || 'Official Administrative Communication';
  const paragraphs = rawParagraphs;

  // 2. Paginate into multi-page chunks if content exceeds 1 page
  const paginatedPages = paginateLetterParagraphs(paragraphs);
  const totalPages = paginatedPages.length;

  const activeSigUrl = showSignature !== false 
    ? (signatureUrl || getSignatorySignature(signatoryName)) 
    : null;

  const sealFilter = sealColor === 'red' 
    ? 'filter: hue-rotate(140deg) saturate(200%);' 
    : sealColor === 'navy' 
    ? 'filter: brightness(50%) contrast(125%);' 
    : '';

  const sigHeight = signatureSize || 95;
  const renderedSigH = Math.max(28, Math.round(sigHeight * 0.72));
  const sigZoneHeight = 74;
  const stampSize = sealSize || 135;
  const stampOffset = sealOffset || 0;
  const sigOffX = signatureOffset || 0;
  const sigOffY = signatureOffsetY || 0;

  // Format paragraphs cleanly while escaping raw HTML and preserving user newlines
  const formatParagraph = (p: string) => {
    const trimmed = p.trim();
    const isShortOrList = trimmed.length < 65 || trimmed.includes('\n') || /^[•*-]\s|^###\s/i.test(trimmed);
    const escaped = escapeHtml(p);
    const formatted = escaped
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/^###\s*(.*$)/gim, '<h4 style="font-weight: bold; color: #0f172a; font-size: 11px; text-transform: uppercase; margin-top: 8px; margin-bottom: 2px;">$1</h4>')
      .replace(/^\*\s*(.*$)/gim, '• $1')
      .replace(/\n/g, '<br />');
    return `<p style="margin: 0 0 11px 0; text-align: ${isShortOrList ? 'start' : 'justify'}; text-justify: inter-word;">${formatted}</p>`;
  };

  return `<!DOCTYPE html>
<html dir="${isRtl ? 'rtl' : 'ltr'}" lang="${isRtl ? 'ar' : 'en'}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(displaySubject)} - ${escapeHtml(header.name)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 10mm;
    }

    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    html, body {
      width: 100%;
      margin: 0;
      padding: 0;
      background: #ffffff;
      font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
      color: #0f172a;
      font-size: 11.5px;
      line-height: 1.55;
    }

    .page-container {
      width: 210mm;
      min-height: 297mm;
      margin: 0 auto;
      padding: ${useLetterhead ? '10mm' : '38mm 18mm 26mm 18mm'};
      background: #ffffff;
      display: flex;
      flex-direction: column;
      page-break-after: always;
      break-after: page;
    }

    .page-container:last-child {
      page-break-after: avoid;
      break-after: avoid;
    }

    /* Salary Statement Boxed Letterhead Frame */
    .lh-frame {
      width: 100%;
      flex: 1;
      border: 1.5px solid #000000;
      display: flex;
      flex-direction: column;
      background: #ffffff;
    }

    .lh-header-table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }

    .lh-header-logo {
      width: 90px;
      vertical-align: middle;
      text-align: left;
      padding: 10px 4px 10px 14px;
    }

    .lh-header-logo img {
      max-height: 54px;
      max-width: 74px;
      width: auto;
      object-fit: contain;
      display: block;
    }

    .lh-header-center {
      vertical-align: middle;
      text-align: center;
      padding: 10px 8px;
    }

    .lh-header-spacer {
      width: 90px;
      padding: 10px 14px 10px 4px;
    }

    .company-title {
      font-size: 13.5px;
      font-weight: bold;
      color: #0284c7;
      margin: 0;
      text-transform: uppercase;
      letter-spacing: 0.15px;
      line-height: 1.2;
    }

    .company-title-ar {
      font-size: 11.5px;
      font-weight: bold;
      color: #0f172a;
      margin: 2px 0 0 0;
      line-height: 1.3;
    }

    .company-address {
      font-size: 10px;
      color: #000000;
      margin: 3px 0 0 0;
      font-weight: 500;
      line-height: 1.35;
    }

    .company-contact {
      font-size: 9px;
      color: #475569;
      margin: 2px 0 0 0;
      font-weight: 500;
      line-height: 1.3;
    }

    .lh-divider {
      border-top: 1px solid #000000;
      width: 100%;
    }

    .lh-body {
      position: relative;
      z-index: 10;
      width: 100%;
      flex: 1;
      padding: ${useLetterhead ? '20px 26px 24px 26px' : '0'};
      display: flex;
      flex-direction: column;
      justify-content: flex-start;
      background: transparent;
    }

    /* Executive 2-Column Metadata Grid */
    .header-meta-grid {
      display: grid;
      grid-template-columns: 1.25fr 1fr;
      gap: 6px 24px;
      padding-bottom: 10px;
      border-bottom: 1px solid #cbd5e1;
    }

    .meta-item {
      display: flex;
      align-items: baseline;
      gap: 8px;
    }

    .meta-label {
      width: 92px;
      flex-shrink: 0;
      font-size: 10px;
      font-weight: bold;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #475569;
    }

    .meta-value {
      font-size: 11.5px;
      font-weight: 600;
      color: #0f172a;
    }

    .meta-value.strong {
      font-weight: bold;
    }

    .meta-value.mono {
      font-family: monospace;
    }

    .subject-band {
      border-bottom: 1px solid #cbd5e1;
      background: #f8fafc;
      padding: 7px 10px;
      margin-top: 8px;
      margin-bottom: 16px;
      display: flex;
      align-items: baseline;
      gap: 8px;
    }

    .subject-label {
      font-size: 10.5px;
      font-weight: bold;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #334155;
      flex-shrink: 0;
    }

    .subject-text {
      font-size: 12px;
      font-weight: bold;
      color: #0f172a;
      line-height: 1.35;
    }

    /* Continuation Header Strip for Page 2+ */
    .continuation-header {
      border-bottom: 1px solid #000000;
      padding-bottom: 5px;
      margin-bottom: 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 9.5px;
      color: #334155;
    }

    .continuation-subject {
      font-weight: bold;
      color: #0284c7;
      font-size: 10.5px;
      text-transform: uppercase;
    }

    .continuation-meta {
      font-family: monospace;
      font-size: 9px;
      color: #475569;
    }

    .letter-paragraphs {
      font-size: 11.5px;
      line-height: 1.65;
      color: #0f172a;
    }

    /* Continuation Footer Notice */
    .continuation-footer {
      border-top: 1px dashed #cbd5e1;
      padding-top: 6px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 9px;
      font-weight: bold;
      color: #64748b;
      margin-top: auto;
    }

    .cont-indicator {
      color: #0284c7;
      font-weight: bold;
    }

    /* Signature & Employee Acknowledgement Section (Flows automatically directly beneath letter body) */
    .sig-section {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 32px;
      align-items: start;
      font-size: 11px;
      margin-top: 26px;
      padding-top: 18px;
      border-top: 1px solid #cbd5e1;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .sig-col {
      display: flex;
      flex-direction: column;
      position: relative;
    }

    .sig-heading-wrap {
      min-height: 30px;
      display: flex;
      align-items: flex-end;
      margin-bottom: 8px;
    }

    .sig-heading {
      font-weight: bold;
      font-size: 11px;
      color: #0f172a;
      line-height: 1.3;
    }

    .sig-zone {
      position: relative;
      width: 100%;
      border-bottom: 1px solid #94a3b8;
    }

    .ack-zone {
      width: 100%;
      border-bottom: 1px solid #94a3b8;
      display: flex;
      align-items: flex-end;
      padding-bottom: 4px;
    }

    .ack-placeholder {
      font-size: 9.5px;
      color: #94a3b8;
      font-weight: 500;
    }

    .sig-caption {
      padding-top: 8px;
    }

    .sig-name {
      font-weight: bold;
      font-size: 11.5px;
      color: #0f172a;
      line-height: 1.25;
    }

    .sig-role {
      font-size: 10px;
      font-weight: 600;
      color: #475569;
      margin-top: 2px;
      line-height: 1.25;
    }

    @media print {
      html, body {
        width: 100%;
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
      }
      .page-container {
        width: 100%;
        min-height: 276mm;
        height: 276mm;
        padding: ${useLetterhead ? '0' : '28mm 8mm 16mm 8mm'} !important;
        margin: 0 !important;
        box-shadow: none;
        page-break-after: always !important;
        break-after: page !important;
      }
      .page-container:last-child {
        page-break-after: avoid !important;
        break-after: avoid !important;
      }
    }
  </style>
</head>
<body>
  ${paginatedPages.map((pageParas, pageIdx) => {
    const pageNum = pageIdx + 1;
    const isFirst = pageIdx === 0;
    const isLast = pageIdx === totalPages - 1;
    const empName = escapeHtml(employeeDetails.name || 'Employee');
    const empNo = escapeHtml(employeeDetails.empNo || '—');
    const empDesig = escapeHtml(employeeDetails.designation || '—');
    const empDept = escapeHtml(employeeDetails.department || '—');

    const innerContent = `
      <div class="lh-body">
        ${isFirst ? `
          <!-- Executive Metadata Grid -->
          <div class="header-meta-grid">
            <div class="meta-item">
              <span class="meta-label">${isRtl ? 'إلى:' : 'TO:'}</span>
              <span class="meta-value strong">${empName}</span>
            </div>
            <div class="meta-item">
              <span class="meta-label">${isRtl ? 'التاريخ:' : 'DATE:'}</span>
              <span class="meta-value mono">${escapeHtml(dateStr)}</span>
            </div>
            <div class="meta-item">
              <span class="meta-label">${isRtl ? 'الوظيفة:' : 'POSITION:'}</span>
              <span class="meta-value">${empDesig}</span>
            </div>
            <div class="meta-item">
              <span class="meta-label">${isRtl ? 'الرقم الوظيفي:' : 'EMPLOYEE ID:'}</span>
              <span class="meta-value mono">${empNo}</span>
            </div>
            <div class="meta-item">
              <span class="meta-label">${isRtl ? 'القسم:' : 'DEPARTMENT:'}</span>
              <span class="meta-value">${empDept}</span>
            </div>
            <div class="meta-item">
              <span class="meta-label">${isRtl ? 'المرجع:' : 'REF NO:'}</span>
              <span class="meta-value mono" style="font-size: 11px;">${escapeHtml(refNo)}</span>
            </div>
          </div>

          <!-- Subject Band -->
          <div class="subject-band">
            <span class="subject-label">${isRtl ? 'الموضوع:' : 'SUBJECT:'}</span>
            <span class="subject-text">${escapeHtml(displaySubject)}</span>
          </div>
        ` : `
          <!-- Continuation Header Bar -->
          <div class="continuation-header">
            <div class="continuation-subject">${isRtl ? 'الموضوع:' : 'SUBJECT:'} ${escapeHtml(displaySubject)}</div>
            <div class="continuation-meta">Ref: <strong>${escapeHtml(refNo)}</strong> • Date: <strong>${escapeHtml(dateStr)}</strong> • <strong>Page ${pageNum} of ${totalPages}</strong></div>
          </div>
        `}

        <!-- Page Letter Paragraphs -->
        <div class="letter-paragraphs">
          ${pageParas.map(formatParagraph).join('')}
        </div>

        ${!isLast ? `
          <!-- Continuation Footer Notice -->
          <div class="continuation-footer">
            <span>Ref: ${escapeHtml(refNo)}</span>
            <span class="cont-indicator">${isRtl ? `صفحة ${pageNum} من ${totalPages} — يتبع في الصفحة التالية »` : `Page ${pageNum} of ${totalPages} — Continued on Page ${pageNum + 1} »`}</span>
          </div>
        ` : `
          <!-- Final Page Signatures & Employee Acknowledgement (Flows right after letter body) -->
          <div class="sig-section">
            <div class="sig-col">
              <div class="sig-heading-wrap">
                <div class="sig-heading">${isRtl ? `عن ${escapeHtml(header.shortCompanyName)}` : `For ${escapeHtml(header.shortCompanyName)}`}</div>
              </div>
              <div class="sig-zone" style="height: ${sigZoneHeight}px;">
                ${activeSigUrl ? (() => {
                  return `
                  <img
                    src="${activeSigUrl}"
                    alt="Authorized Signature"
                    style="position: absolute; ${isRtl ? `right: ${4 - sigOffX}px;` : `left: ${4 + sigOffX}px;`} bottom: ${2 - sigOffY}px; height: ${renderedSigH}px; width: auto; max-width: none; object-fit: contain; pointer-events: none; z-index: 20; mix-blend-mode: multiply; filter: brightness(1.06) contrast(1.15);"
                  />
                  `;
                })() : ''}

                ${showSeal ? `
                  <img
                    src="${OFFICIAL_SEAL_IMG_URL}"
                    alt="Official Seal"
                    style="position: absolute; ${
                      isRtl
                        ? `right: calc(70% - ${stampOffset}px); transform: translate(50%, -46%);`
                        : `left: calc(70% + ${stampOffset}px); transform: translate(-50%, -46%);`
                    } top: 50%; width: ${stampSize}px; height: ${stampSize}px; max-width: ${stampSize}px; max-height: ${stampSize}px; object-fit: contain; pointer-events: none; opacity: 0.9; mix-blend-mode: multiply; z-index: 10; ${sealFilter}"
                  />
                ` : ''}
              </div>
              <div class="sig-caption">
                <div class="sig-name">${escapeHtml(signatoryName)}</div>
                <div class="sig-role">${escapeHtml(signatoryRole)}</div>
              </div>
            </div>

            <div class="sig-col">
              <div class="sig-heading-wrap">
                <div class="sig-heading">${isRtl ? 'إقرار استلام الموظف' : 'Employee Acknowledgement'}</div>
              </div>
              <div class="ack-zone" style="height: ${sigZoneHeight}px;">
                <span class="ack-placeholder">${isRtl ? 'توقيع الموظف' : 'Employee Signature'}</span>
              </div>
              <div class="sig-caption">
                <div class="sig-name">${empName}</div>
                <div class="sig-role">${isRtl ? `الرقم الوظيفي: ${empNo}  •  التاريخ: ____________` : `ID: ${empNo}  •  Date Signed: ____________`}</div>
              </div>
            </div>
          </div>
        `}
      </div>
    `;

    return `
    <div class="page-container">
      ${useLetterhead ? `
        <div class="lh-frame">
          <table class="lh-header-table" dir="ltr">
            <tr>
              <td class="lh-header-logo">
                <img src="${header.logo}" alt="${escapeHtml(header.name)}" onerror="this.style.display='none'" />
              </td>
              <td class="lh-header-center">
                <div class="company-title">${escapeHtml(header.name)}</div>
                ${header.nameArabic ? `<div class="company-title-ar" dir="rtl">${escapeHtml(header.nameArabic)}</div>` : ''}
                <div class="company-address">${escapeHtml(header.crAndAddressLine)}</div>
                ${header.contactLine ? `<div class="company-contact">${escapeHtml(header.contactLine)}</div>` : ''}
              </td>
              <td class="lh-header-spacer"></td>
            </tr>
          </table>
          <div class="lh-divider"></div>
          ${innerContent}
        </div>
      ` : innerContent}
    </div>
    `;
  }).join('')}

  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 400);
    };
  </script>
</body>
</html>`;
}

/**
 * Utility: Convert QAR numerical amount to formal English words
 * Accurately formats units, tens, hundreds, thousands, millions, and dirhams.
 * Strictly avoids confusing "00/100" suffixes when there are no decimals.
 */
export function numberToWordsQAR(amount: number): string {
  const num = Number(amount);
  if (isNaN(num) || num === 0) return 'Qatari Riyals Zero Only';

  const units = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen'
  ];
  const tens = [
    '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'
  ];

  function convertBelowThousand(n: number): string {
    let str = '';
    if (n >= 100) {
      str += units[Math.floor(n / 100)] + ' Hundred';
      n %= 100;
      if (n > 0) str += ' and ';
    }
    if (n >= 20) {
      str += tens[Math.floor(n / 10)];
      if (n % 10 !== 0) str += '-' + units[n % 10];
    } else if (n > 0) {
      str += units[n];
    }
    return str.trim();
  }

  function convertNumber(n: number): string {
    if (n === 0) return '';

    const billions = Math.floor(n / 1000000000);
    n %= 1000000000;
    const millions = Math.floor(n / 1000000);
    n %= 1000000;
    const thousands = Math.floor(n / 1000);
    const remainder = n % 1000;

    const parts: string[] = [];

    if (billions > 0) {
      parts.push(convertBelowThousand(billions) + ' Billion');
    }
    if (millions > 0) {
      parts.push(convertBelowThousand(millions) + ' Million');
    }
    if (thousands > 0) {
      parts.push(convertBelowThousand(thousands) + ' Thousand');
    }
    if (remainder > 0) {
      parts.push(convertBelowThousand(remainder));
    }

    return parts.join(' ').trim();
  }

  const rounded = Math.round(Math.abs(num) * 100) / 100;
  const wholePart = Math.floor(rounded);
  const decimalPart = Math.round((rounded - wholePart) * 100);

  const wholeWords = convertNumber(wholePart);
  const decimalWords = decimalPart > 0 ? convertBelowThousand(decimalPart) : '';

  if (wholePart > 0 && decimalPart > 0) {
    return `Qatari Riyals ${wholeWords} and ${decimalWords} Dirhams Only`;
  } else if (wholePart > 0) {
    return `Qatari Riyals ${wholeWords} Only`;
  } else if (decimalPart > 0) {
    return `Qatari Riyals ${decimalWords} Dirhams Only`;
  }

  return 'Qatari Riyals Zero Only';
}

export interface GeneratePurchaseOrderPrintOptions {
  po: {
    poNumber: string;
    date: string;
    project?: string;
    department?: string;
    vendorName: string;
    vendorCR?: string;
    vendorPhone?: string;
    vendorAddress?: string;
    contractorName?: string;
    contractorCrNumber?: string;
    contractorAddress?: string;
    issuingPhone?: string;
    issuingEmail?: string;
    deliveryLocation?: string;
    paymentTerms?: string;
    mobilizationDate?: string;
    scopeOfWork?: string;
    terminationClause?: string;
    authorizedSignatoryName?: string;
    authorizedSignatoryRole?: string;
    authorizedSignatoryDate?: string;
    showSeal?: boolean;
    sealUrl?: string;
    signatureUrl?: string;
    status?: string;
    approvedBy?: string;
    approvedDate?: string;
    items: {
      slno?: number;
      costCode?: string;
      description: string;
      unit: string;
      quantity: number;
      unitPrice: number;
      totalPrice: number;
    }[];
    totalAmount: number;
  };
  sealColor?: 'blue' | 'red' | 'navy';
  useLetterhead?: boolean;
}

/**
 * Generates an official Purchase Order print document with multi-page support
 * adhering strictly to Anupom Trading & Contracting Company standards and Qatar commercial procurement practices.
 * Automatically flows onto continuation pages when item count or commercial details exceed 1 page.
 */
export function generatePurchaseOrderPrintHTML(options: GeneratePurchaseOrderPrintOptions): string {
  const { po, sealColor = 'blue', useLetterhead = true } = options;
  const amountInWords = numberToWordsQAR(po.totalAmount);
  
  const allItems = po.items && po.items.length > 0 ? po.items : [
    { slno: 1, costCode: 'QAR', description: 'Supply of Specified Material & Associated Works', unit: 'LOT', quantity: 1, unitPrice: po.totalAmount || 0, totalPrice: po.totalAmount || 0 }
  ];

  // Pagination for PO line items:
  // Single-page limit: up to 7 items fit comfortably with full terms and dual signature boxes.
  // If > 7 items: Page 1 holds 7 items; subsequent pages hold 8-10 items.
  const itemPages: (typeof allItems)[] = [];
  if (allItems.length <= 7) {
    itemPages.push(allItems);
  } else {
    // Page 1 gets 7 items
    itemPages.push(allItems.slice(0, 7));
    let start = 7;
    while (start < allItems.length) {
      // If remaining items fit with signatures on final page (<= 8 items), take all remaining
      const remaining = allItems.length - start;
      if (remaining <= 8) {
        itemPages.push(allItems.slice(start));
        break;
      } else {
        // Take next 10 items
        itemPages.push(allItems.slice(start, start + 10));
        start += 10;
      }
    }
  }

  const totalPages = itemPages.length;
  const isMultiPage = totalPages > 1;

  const bgStyle = `background-color: #ffffff; background-image: none;`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Purchase Order ${po.poNumber} - ${po.contractorName || DEFAULT_COMPANY_NAME_EN}</title>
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
      width: 100%;
      margin: 0;
      padding: 0;
      background: #ffffff;
      font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
      color: #0f172a;
      font-size: 9.5px;
      line-height: 1.3;
    }

    .po-page {
      width: 210mm;
      height: 297mm;
      max-height: 297mm;
      box-sizing: border-box;
      margin: 0 auto;
      padding: 48mm 14mm 28mm 14mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      position: relative;
      ${bgStyle}
      overflow: hidden;
      page-break-after: always;
      break-after: page;
    }

    .po-page:last-child {
      page-break-after: avoid;
      break-after: avoid;
    }

    .po-content {
      position: relative;
      z-index: 10;
      width: 100%;
      height: 100%;
      max-height: calc(297mm - 76mm);
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 3.5px;
      background: transparent;
    }

    /* Centered Heading Directly Below Letterhead Header */
    .po-heading-container {
      text-align: center;
      margin: 0 auto;
      width: 100%;
      padding-bottom: 2px;
      border-bottom: 2px solid #8B1D24;
      background: transparent;
    }

    .po-title {
      font-size: 15px;
      font-weight: 900;
      color: #8B1D24;
      letter-spacing: 2px;
      text-transform: uppercase;
      margin: 0;
      line-height: 1.1;
    }

    .po-title-ar {
      font-size: 11px;
      font-weight: bold;
      color: #1e293b;
      margin-top: 1px;
      letter-spacing: 0.5px;
    }

    .po-ref-strip {
      display: flex;
      justify-content: center;
      align-items: center;
      gap: 12px;
      font-size: 8px;
      color: #475569;
      margin-top: 2px;
      font-family: monospace;
      font-weight: bold;
    }

    /* Continuation Header for Page 2+ */
    .po-cont-header {
      border-bottom: 2px solid #8B1D24;
      padding-bottom: 3px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 8.5px;
      color: #334155;
    }

    .po-cont-title {
      font-size: 11px;
      font-weight: 900;
      color: #8B1D24;
      text-transform: uppercase;
      letter-spacing: 1px;
    }

    .po-cont-meta {
      font-family: monospace;
      font-size: 8.5px;
      color: #475569;
      font-weight: bold;
    }

    /* Metadata Box (Transparent Background) */
    .meta-box {
      border: 1px solid #0f172a;
      font-size: 9px;
      background: transparent;
    }

    .meta-top-row {
      display: grid;
      grid-template-columns: 1.2fr 1.5fr 1fr;
      border-bottom: 1px solid #0f172a;
      padding: 3px 6px;
      font-weight: 600;
      background: transparent;
    }

    .meta-top-row div span {
      color: #475569;
      font-size: 7.5px;
      text-transform: uppercase;
      display: block;
      font-weight: bold;
    }

    .parties-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      background: transparent;
    }

    .party-col {
      padding: 3.5px 6px;
      line-height: 1.25;
      background: transparent;
    }

    .party-col:first-child {
      border-right: 1px solid #0f172a;
    }

    .party-heading {
      font-weight: 900;
      font-size: 8px;
      color: #8B1D24;
      text-transform: uppercase;
      margin-bottom: 2px;
      border-bottom: 1px dashed #94a3b8;
      padding-bottom: 1px;
    }

    .party-name {
      font-weight: 900;
      font-size: 9px;
      color: #0f172a;
    }

    .party-details {
      color: #1e293b;
      font-size: 7.5px;
      white-space: pre-line;
      line-height: 1.2;
    }

    /* Items Table */
    .items-table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #0f172a;
      font-size: 7.5pt;
      background: transparent;
      table-layout: fixed;
    }

    .items-table th {
      border: 1px solid #0f172a;
      padding: 2.5px 4px;
      font-weight: 900;
      text-transform: uppercase;
      font-size: 7.5pt;
      color: #0f172a;
      text-align: center;
      background: transparent;
    }

    .items-table td {
      border: 1px solid #0f172a;
      padding: 2.5px 4px;
      vertical-align: middle;
      color: #0f172a;
      background: transparent;
    }

    .items-table tfoot td {
      border-top: 2px solid #0f172a;
      font-weight: 900;
      padding: 2.5px 5px;
      background: transparent;
    }

    .amount-words-row {
      border: 1px solid #0f172a;
      padding: 2.5px 6px;
      font-size: 7.8px;
      color: #0f172a;
      background: transparent;
    }

    /* Terms Box */
    .terms-box {
      border: 1px solid #0f172a;
      background: transparent;
      font-size: 7.8px;
      line-height: 1.2;
    }

    .terms-header {
      font-weight: 900;
      font-size: 7.5px;
      text-transform: uppercase;
      color: #0f172a;
      padding: 1.5px 6px;
      border-bottom: 1px solid #0f172a;
      background: transparent;
    }

    .terms-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      padding: 2.5px 6px;
      gap: 1px 10px;
      background: transparent;
    }

    /* Signatures & Seal Section */
    .signatures-container {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-top: 1px;
      background: transparent;
    }

    .sig-card {
      border: 1px solid #0f172a;
      border-radius: 3px;
      padding: 3.5px 6px;
      background: transparent;
      position: relative;
      height: 90px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    .sig-title {
      font-size: 7.5px;
      font-weight: 900;
      text-transform: uppercase;
      color: #0f172a;
      border-bottom: 1px solid #94a3b8;
      padding-bottom: 1px;
    }

    .sig-person {
      font-size: 8.5px;
      font-weight: 900;
      color: #0f172a;
      margin-top: 1px;
    }

    .sig-role {
      font-size: 7.5px;
      color: #475569;
      margin: 0;
      font-weight: 600;
    }

    .sig-line {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-top: 1px solid #0f172a;
      padding-top: 1px;
      font-size: 7px;
      color: #475569;
      font-weight: 600;
    }

    .official-seal-img {
      position: absolute;
      right: 6px;
      bottom: 2px;
      width: 95px;
      height: 95px;
      max-height: calc(100% + 12px);
      object-fit: contain;
      pointer-events: none;
      z-index: 10;
      opacity: 0.95;
    }

    .official-signature-img {
      position: absolute;
      left: 12px;
      bottom: 6px;
      height: 55px;
      max-height: calc(100% - 18px);
      max-width: 180px;
      object-fit: contain;
      pointer-events: none;
      z-index: 15;
    }

    .po-page-footer {
      border-top: 1px solid #cbd5e1;
      padding-top: 2px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 7.5px;
      color: #64748b;
      font-family: monospace;
      margin-top: auto;
    }

    @media print {
      html, body {
        width: 210mm;
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
      }
      .po-page {
        width: 210mm;
        height: 297mm;
        max-height: 297mm;
        padding: 48mm 14mm 28mm 14mm !important;
        box-shadow: none;
        page-break-after: always !important;
        break-after: page !important;
        overflow: hidden;
      }
      .po-page:last-child {
        page-break-after: avoid !important;
        break-after: avoid !important;
      }
    }
  </style>
</head>
<body>
  ${itemPages.map((pageItems, pageIdx) => {
    const pageNum = pageIdx + 1;
    const isFirst = pageIdx === 0;
    const isLast = pageIdx === totalPages - 1;
    const pageSubtotal = pageItems.reduce((sum, it) => sum + (Number(it.totalPrice) || 0), 0);

    return `
    <div class="po-page">
      <div class="po-content">
        
        ${isFirst ? `
          <!-- Page 1 Heading Directly Below Letterhead Header -->
          <div class="po-heading-container">
            <h1 class="po-title">PURCHASE ORDER</h1>
            <div class="po-title-ar">أمر شراء وتوريد</div>
            <div class="po-ref-strip">
              <span>DOC NO: <strong>${po.poNumber}</strong></span>
              <span>•</span>
              <span>DATE: <strong>${po.date}</strong></span>
              <span>•</span>
              <span>ORIGIN: <strong>ATC-PROC-STD-2026</strong></span>
            </div>
          </div>

          <!-- Metadata & Parties Section -->
          <div class="meta-box">
            <div class="meta-top-row">
              <div>
                <span>PO Number:</span>
                <strong style="font-family: monospace; font-size: 9.5px; color: #8B1D24;">${po.poNumber}</strong>
              </div>
              <div>
                <span>Project / Cost Center:</span>
                <strong style="font-size: 8.5px;">${po.project || 'NF-OPS1 (North Field)'}</strong>
              </div>
              <div>
                <span>Order Date:</span>
                <strong style="font-size: 8.5px;">${po.date}</strong>
              </div>
            </div>

            <div class="parties-grid">
              <div class="party-col">
                <div class="party-heading">SUPPLIER / VENDOR</div>
                <div class="party-name">${po.vendorName}</div>
                <div class="party-details">
                  ${po.vendorCR ? `CR No: <strong>${po.vendorCR}</strong><br/>` : ''}
                  ${po.vendorAddress ? `${po.vendorAddress}<br/>` : 'Doha - State of Qatar<br/>'}
                  ${po.vendorPhone ? `Tel: ${po.vendorPhone}` : ''}
                </div>
              </div>

              <div class="party-col">
                <div class="party-heading">BUYER / CONTRACTOR</div>
                <div class="party-name">${po.contractorName || DEFAULT_COMPANY_NAME_EN}</div>
                <div class="party-details">
                  ${[po.contractorCrNumber || DEFAULT_COMPANY_CR ? `CR No: <strong>${po.contractorCrNumber || DEFAULT_COMPANY_CR}</strong>` : '', 'Doha - State of Qatar'].filter(Boolean).join(' | ')}<br/>
                  ${(po.contractorAddress || DEFAULT_COMPANY_ADDRESS) ? `${po.contractorAddress || DEFAULT_COMPANY_ADDRESS}<br/>` : ''}
                  ${[po.issuingPhone ? `Tel: ${po.issuingPhone}` : '', po.issuingEmail ? `Email: ${po.issuingEmail}` : ''].filter(Boolean).join(' | ')}
                </div>
              </div>
            </div>
          </div>
        ` : `
          <!-- Continuation Header Bar for Page 2+ -->
          <div class="po-cont-header">
            <div class="po-cont-title">PURCHASE ORDER: ${po.poNumber} (CONTINUATION)</div>
            <div class="po-cont-meta">PROJECT: <strong>${po.project || 'Lusail Marina Infrastructure Phase 2'}</strong> • VENDOR: <strong>${po.vendorName}</strong> • <strong>PAGE ${pageNum} OF ${totalPages}</strong></div>
          </div>
        `}

        <!-- Line Items Table -->
        <table class="items-table">
          <thead>
            <tr>
              <th style="width: 24px;">SL</th>
              <th style="width: 48px;">CODE</th>
              <th style="text-align: left;">ITEM DESCRIPTION & SPECIFICATION</th>
              <th style="width: 36px;">UOM</th>
              <th style="width: 30px;">QTY</th>
              <th style="width: 54px; text-align: right;">UNIT PRICE</th>
              <th style="width: 62px; text-align: right;">TOTAL (QAR)</th>
            </tr>
          </thead>
          <tbody>
            ${pageItems.map((it, idx) => `
              <tr>
                <td style="text-align: center; font-weight: bold; color: #475569;">${it.slno || (pageIdx * 7) + idx + 1}</td>
                <td style="text-align: center; font-family: monospace; font-size: 7pt; color: #475569;">${it.costCode || 'QAR'}</td>
                <td style="font-weight: 600; text-transform: uppercase; font-size: 7.2pt;">${it.description}</td>
                <td style="text-align: center; font-weight: bold;">${it.unit}</td>
                <td style="text-align: center; font-weight: 800;">${it.quantity}</td>
                <td style="text-align: right; font-family: monospace;">${Number(it.unitPrice).toFixed(2)}</td>
                <td style="text-align: right; font-family: monospace; font-weight: 800; color: #0f172a;">${Number(it.totalPrice).toFixed(2)}</td>
              </tr>
            `).join('')}
          </tbody>
          <tfoot>
            ${!isLast ? `
              <tr>
                <td colspan="6" style="text-align: right; text-transform: uppercase; font-size: 7.5px; color: #64748b;">
                  PAGE ${pageNum} SUBTOTAL (QAR):
                </td>
                <td style="text-align: right; font-family: monospace; font-size: 8.5px; font-weight: bold; color: #0f172a;">
                  ${pageSubtotal.toFixed(2)}
                </td>
              </tr>
            ` : `
              <tr>
                <td colspan="6" style="text-align: right; text-transform: uppercase; font-size: 8px; letter-spacing: 0.5px;">
                  TOTAL ORDER AMOUNT (QAR):
                </td>
                <td style="text-align: right; font-family: monospace; font-size: 10px; font-weight: 900; color: #8B1D24;">
                  ${po.totalAmount.toFixed(2)}
                </td>
              </tr>
            `}
          </tfoot>
        </table>

        ${!isLast ? `
          <!-- Continuation Notice at Bottom of Page -->
          <div style="border: 1px dashed #8B1D24; padding: 4px 8px; text-align: center; font-size: 8px; font-weight: bold; color: #8B1D24; background: rgba(139, 29, 36, 0.03);">
            PAGE ${pageNum} OF ${totalPages} — CONTINUED ON NEXT PAGE (TERMS & SIGNATURES) »
          </div>
        ` : `
          <!-- Amount in Words -->
          <div class="amount-words-row">
            <strong>Amount in Words:</strong> <span style="font-style: italic; font-weight: bold; color: #8B1D24;">${amountInWords}</span>
          </div>

          <!-- Commercial Terms & Conditions -->
          <div class="terms-box">
            <div class="terms-header">COMMERCIAL TERMS & CONDITIONS</div>
            <div class="terms-grid">
              <div><strong>1. Payment Terms:</strong> ${po.paymentTerms || '90 Days from approved delivery & invoice'}</div>
              <div><strong>2. Delivery Location:</strong> ${po.deliveryLocation || 'Ras Laffan Site, Qatar'}</div>
              <div><strong>3. Mobilization / Delivery:</strong> ${po.mobilizationDate || 'As per project schedule'}</div>
              <div><strong>4. Quality & Compliance:</strong> Goods subject to site engineer inspection and standard specifications.</div>
            </div>
          </div>

          <!-- Dual Signatures & Seal Section -->
          <div class="signatures-container">
            <div class="sig-card">
              <div style="position: relative; z-index: 5;">
                <div class="sig-title">FOR ${(po.contractorName || DEFAULT_COMPANY_NAME_EN).toUpperCase()} (BUYER)</div>
                <div class="sig-person">${po.authorizedSignatoryName || 'General Manager'}</div>
                <div class="sig-role">${po.authorizedSignatoryRole || 'General Manager'}</div>
                ${po.status === 'Pending GM Approval' ? `
                  <div style="margin-top: 1px; display: inline-block; font-size: 6pt; font-weight: 800; color: #92400e; background: #fef3c7; border: 1px solid #fcd34d; padding: 1px 3px; border-radius: 2px;">
                    PENDING GM APPROVAL
                  </div>
                ` : po.status === 'Approved' ? `
                  <div style="margin-top: 1px; display: inline-block; font-size: 6pt; font-weight: 800; color: #065f46; background: #d1fae5; border: 1px solid #a7f3d0; padding: 1px 3px; border-radius: 2px;">
                    ✓ GM APPROVED & AUTHORIZED
                  </div>
                ` : ''}
              </div>

              ${po.showSeal !== false ? `
                <img src="${po.sealUrl || OFFICIAL_SEAL_IMG_URL}" class="official-seal-img" alt="Official Seal" />
              ` : ''}

              ${(po.status === 'Approved' || po.status === 'Issued' || po.status === 'Delivered' || po.signatureUrl) ? `
                <img src="${po.signatureUrl || OFFICIAL_GM_SIGNATURE_URL}" class="official-signature-img" alt="General Manager Signature" />
              ` : ''}

              <div class="sig-line" style="position: relative; z-index: 20;">
                <span>Authorized Signatory</span>
                <span>Date: ${po.approvedDate || po.authorizedSignatoryDate || po.date}</span>
              </div>
            </div>

            <div class="sig-card">
              <div>
                <div class="sig-title">SUPPLIER CONFIRMATION & ACCEPTANCE</div>
                <div style="font-size: 7.5px; color: #334155; margin-top: 2px; font-style: italic;">
                  Accepted & confirmed for <strong>${po.vendorName}</strong>
                </div>
              </div>
              <div class="sig-line">
                <span>Authorized Signatory & Stamp</span>
                <span>Date: ____/____/2026</span>
              </div>
            </div>
          </div>
        `}

        <div class="po-page-footer">
          <span>PO: ${po.poNumber}</span>
          <span>Page ${pageNum} of ${totalPages} • ${getCompanyShortName(po.contractorName || DEFAULT_COMPANY_NAME_EN)} Corporate Procurement</span>
        </div>

      </div>
    </div>
    `;
  }).join('')}

  <script>
    window.onload = function() {
      setTimeout(function() {
        window.print();
      }, 350);
    };
  </script>
</body>
</html>`;
}

