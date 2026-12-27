import React, { useState, useEffect } from 'react';
import { 
  X, 
  Printer, 
  Download,
  Loader2,
  Send, 
  CheckCircle2, 
  DollarSign, 
  FileText, 
  Award, 
  Check, 
  Copy, 
  ShieldCheck, 
  Briefcase,
  AlertCircle,
  Lock
} from 'lucide-react';
import jsPDF from 'jspdf';
import { OnboardingCandidate, canViewSalary } from '../types';
import { useHR } from '../context/HRContext';
import { printHtmlViaIframe } from '../utils/printIframe';
import {
  OfficialLetterHead,
  buildCompanyHeaderDetails,
  OFFICIAL_SEAL_IMG_URL,
  OFFICIAL_GM_SIGNATURE_URL,
  OFFICIAL_HR_SIGNATURE_URL
} from './OfficialLetterHead';
import { InteractiveSignatureSeal } from './InteractiveSignatureSeal';
import {
  computeNextSequentialOfferRefNo,
  resolveOfferImageAsDataUrl,
  waitForContainerImages
} from '../utils/offerLetterTemplateUtils';
import { DEFAULT_COMPANY_NAME_EN, getCompanyShortName } from '../utils/companyBrandSync';

const escapeOfferHtml = (unsafe: string) =>
  String(unsafe || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');

interface OfferLetterIssuanceModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidate: OnboardingCandidate | null;
  onUpdateCandidate: (id: string, data: Partial<OnboardingCandidate>) => void;
  onIssueOffer: (candidateId: string, offerDetails: Partial<OnboardingCandidate>) => void;
}

export const OfferLetterIssuanceModal: React.FC<OfferLetterIssuanceModalProps> = ({
  isOpen,
  onClose,
  candidate,
  onUpdateCandidate,
  onIssueOffer
}) => {
  const {
    company,
    currentRole,
    currentUser,
    recruitmentCandidates,
    onboardingCandidates,
    canProceedCandidateOfferOrJoining
  } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);

  const todayStr = new Date().toISOString().split('T')[0];

  // Editable Offer Details (hooks declared unconditionally before early return)
  const [refNo, setRefNo] = useState(
    () =>
      candidate?.offerLetterRefNo ||
      computeNextSequentialOfferRefNo({
        recruitmentCandidates,
        onboardingCandidates
      })
  );
  const [offerDate, setOfferDate] = useState(candidate?.offerDate || todayStr);
  const [joiningDate, setJoiningDate] = useState(candidate?.proposedJoiningDate || '2026-10-15');
  const [designation, setDesignation] = useState(candidate?.designation || candidate?.jobTitle || 'Specialist');
  const [department, setDepartment] = useState(candidate?.department || 'Operations Division');
  const [project, setProject] = useState(candidate?.project || 'Lusail Marina Infrastructure Phase 2');
  const [workLocation, setWorkLocation] = useState(candidate?.workLocation || 'Lusail City, Qatar');

  // Salary
  const [basicSalary, setBasicSalary] = useState<number>(candidate?.basicSalary || 4500);
  const [housingAllowance, setHousingAllowance] = useState<number>(candidate?.housingAllowance || 1500);
  const [transportAllowance, setTransportAllowance] = useState<number>(candidate?.transportAllowance || 750);
  const [foodAllowance, setFoodAllowance] = useState<number>(candidate?.foodAllowance || 0);
  const [probationMonths, setProbationMonths] = useState<number>(candidate?.probationMonths || 6);

  // Signatory, Letterhead & Seal
  const [signatoryId, setSignatoryId] = useState<'tariq' | 'nadia'>('tariq');
  const [includeSeal, setIncludeSeal] = useState(true);
  const [useLetterhead, setUseLetterhead] = useState(true);
  const [signatureSize, setSignatureSize] = useState<number>(90);
  const [sealSize, setSealSize] = useState<number>(125);
  const [sealOffset, setSealOffset] = useState<number>(0);
  const [signatureOffset, setSignatureOffset] = useState<number>(0);
  const [signatureOffsetY, setSignatureOffsetY] = useState<number>(0);
  const [copied, setCopied] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [issueNotice, setIssueNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !candidate) return;
    setRefNo(
      candidate.offerLetterRefNo ||
        computeNextSequentialOfferRefNo({
          recruitmentCandidates,
          onboardingCandidates
        })
    );
    setOfferDate(candidate.offerDate || todayStr);
    setJoiningDate(candidate.proposedJoiningDate || '2026-10-15');
    setDesignation(candidate.designation || candidate.jobTitle || 'Specialist');
    setDepartment(candidate.department || 'Operations Division');
    setProject(candidate.project || 'Lusail Marina Infrastructure Phase 2');
    setWorkLocation(candidate.workLocation || 'Lusail City, Qatar');
    setBasicSalary(candidate.basicSalary || 4500);
    setHousingAllowance(candidate.housingAllowance || 1500);
    setTransportAllowance(candidate.transportAllowance || 750);
    setFoodAllowance(candidate.foodAllowance || 0);
    setProbationMonths(candidate.probationMonths || 6);
    setSignatureOffset(0);
    setSignatureOffsetY(0);
    setIssueNotice(null);
  }, [isOpen, candidate?.id]);

  if (!isOpen || !candidate) return null;

  const grossSalary = Number(basicSalary) + Number(housingAllowance) + Number(transportAllowance) + Number(foodAllowance);

  const headerDetails = buildCompanyHeaderDetails({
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
  });

  const formattedOfferDate = (() => {
    const d = new Date(offerDate);
    if (isNaN(d.getTime())) return offerDate;
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
  })();

  const buildModalOfferParts = (
    scopePrefix = '',
    resolvedImages?: Map<string, string>
  ) => {
    const s = scopePrefix ? `${scopePrefix} ` : '';
    const resolveSrc = (url: string) => resolvedImages?.get(url) || url;

    const rawSigUrl =
      signatoryId === 'tariq' ? OFFICIAL_GM_SIGNATURE_URL : OFFICIAL_HR_SIGNATURE_URL;
    const signatureUrl = resolveSrc(rawSigUrl);
    const sealUrl = resolveSrc(OFFICIAL_SEAL_IMG_URL);
    const logoUrl = resolveSrc(headerDetails.logo);
    const signatoryName = signatoryId === 'tariq' ? 'General Manager' : 'Authorized Signatory';
    const signatoryTitle = signatoryId === 'tariq' ? 'General Manager' : 'HR Manager';
    const sigHeight = signatureSize || 90;
    const renderedSigH = Math.max(28, Math.round(sigHeight * 0.72));
    const sigZoneHeight = 74;
    const stampSize = sealSize || 125;
    const stampOffset = sealOffset || 0;
    const sigOffX = signatureOffset || 0;
    const sigOffY = signatureOffsetY || 0;

    const sanitizeFilePart = (v: string) =>
      (v || 'Candidate')
        .trim()
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'Candidate';

    const styles = `
      ${s}.page-container {
        width: 210mm;
        height: 296mm;
        max-height: 296mm;
        padding: ${useLetterhead ? '10mm' : '28mm 14mm 16mm 14mm'};
        background: #ffffff;
        overflow: hidden;
        box-sizing: border-box;
        font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
        color: #0f172a;
        font-size: 10.8px;
        line-height: 1.48;
      }
      ${s}.lh-frame {
        width: 100%;
        height: 100%;
        border: 1.5px solid #000000;
        display: flex;
        flex-direction: column;
        background: #ffffff;
        box-sizing: border-box;
      }
      ${s}.lh-header-table {
        width: 100%;
        border-collapse: collapse;
        table-layout: fixed;
      }
      ${s}.lh-header-logo {
        width: 66px;
        vertical-align: middle;
        text-align: left;
        padding: 10px 2px 10px 10px;
      }
      ${s}.lh-header-logo img {
        max-height: 52px;
        max-width: 56px;
        width: auto;
        object-fit: contain;
        display: block;
      }
      ${s}.lh-header-center {
        vertical-align: middle;
        text-align: center;
        padding: 10px 4px;
      }
      ${s}.lh-header-spacer {
        width: 34px;
        padding: 10px 10px 10px 2px;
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
        font-weight: bold;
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
        padding: ${useLetterhead ? '16px 24px 20px 24px' : '0'};
        flex: 1;
        display: flex;
        flex-direction: column;
      }
      ${s}.header-meta-grid {
        display: grid;
        grid-template-columns: 1.25fr 1fr;
        gap: 4px 20px;
        padding-bottom: 8px;
        border-bottom: 1px solid #cbd5e1;
      }
      ${s}.meta-item {
        display: flex;
        align-items: baseline;
        gap: 8px;
      }
      ${s}.meta-label {
        width: 92px;
        flex-shrink: 0;
        font-size: 9.5px;
        font-weight: bold;
        text-transform: uppercase;
        letter-spacing: 0.35px;
        color: #475569;
      }
      ${s}.meta-value {
        font-size: 11px;
        font-weight: 600;
        color: #0f172a;
      }
      ${s}.meta-value.strong { font-weight: bold; }
      ${s}.meta-value.mono { font-family: monospace; }
      ${s}.subject-band {
        border-bottom: 1px solid #cbd5e1;
        background: #f8fafc;
        padding: 6px 10px;
        margin-top: 8px;
        margin-bottom: 12px;
        text-align: center;
        font-size: 12px;
        font-weight: bold;
        letter-spacing: 0.65px;
        text-transform: uppercase;
        color: #0f172a;
      }
      ${s}.salary-table {
        width: 100%;
        border-collapse: collapse;
        margin: 12px 0;
        font-size: 10.5px;
      }
      ${s}.salary-table th, ${s}.salary-table td {
        border: 1px solid #cbd5e1;
        padding: 5.5px 10px;
      }
      ${s}.salary-table th {
        background-color: #f8fafc;
        text-align: left;
        font-weight: bold;
        color: #334155;
      }
      ${s}.salary-table .num {
        text-align: right;
        font-family: monospace;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
      ${s}.salary-table .total-row td {
        background-color: #f0f9ff;
        font-weight: bold;
        color: #0c4a6e;
      }
      ${s}ul {
        margin: 6px 0 10px 0;
        padding-left: 18px;
        font-size: 10.2px;
      }
      ${s}li {
        margin-bottom: 4px;
        text-align: justify;
      }
      ${s}.accept-box {
        border: 1px solid #cbd5e1;
        padding: 8px 10px;
        margin-top: 10px;
        font-size: 9.8px;
        background-color: #f8fafc;
        text-align: justify;
      }
      ${s}.sig-section {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 28px;
        align-items: start;
        margin-top: auto;
        padding-top: 14px;
        border-top: 1px solid #cbd5e1;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      ${s}.sig-col {
        display: flex;
        flex-direction: column;
      }
      ${s}.sig-heading {
        font-weight: bold;
        font-size: 10.5px;
        color: #0f172a;
        margin-bottom: 6px;
      }
      ${s}.sig-zone {
        position: relative;
        height: 64px;
        width: 100%;
        border-bottom: 1px solid #94a3b8;
      }
      ${s}.ack-zone {
        height: 64px;
        width: 100%;
        border-bottom: 1px solid #94a3b8;
        display: flex;
        align-items: flex-end;
        padding-bottom: 4px;
      }
      ${s}.ack-placeholder {
        font-size: 9.5px;
        color: #94a3b8;
      }
      ${s}.sig-caption {
        padding-top: 6px;
      }
      ${s}.sig-name {
        font-weight: bold;
        font-size: 11px;
        color: #0f172a;
      }
      ${s}.sig-role {
        font-size: 9.5px;
        font-weight: 600;
        color: #475569;
        margin-top: 1px;
      }
    `;

    const pageHtml = `
      <div class="page-container">
        ${
          useLetterhead
            ? `<div class="lh-frame">
                <table class="lh-header-table" dir="ltr">
                  <tr>
                    <td class="lh-header-logo">
                      <img src="${logoUrl}" crossorigin="anonymous" alt="${escapeOfferHtml(headerDetails.name)}" onerror="this.style.display='none'" />
                    </td>
                    <td class="lh-header-center">
                      <div class="company-title">${escapeOfferHtml(headerDetails.name)}</div>
                      ${
                        headerDetails.nameArabic
                          ? `<div class="company-title-ar" dir="rtl">${escapeOfferHtml(headerDetails.nameArabic)}</div>`
                          : ''
                      }
                      <div class="company-address">${escapeOfferHtml(headerDetails.crAndAddressLine)}</div>
                      ${
                        headerDetails.contactLine
                          ? `<div class="company-contact">${escapeOfferHtml(headerDetails.contactLine)}</div>`
                          : ''
                      }
                    </td>
                    <td class="lh-header-spacer"></td>
                  </tr>
                </table>
                <div class="lh-divider"></div>
                <div class="lh-body">`
            : `<div class="lh-body">`
        }
          <div class="header-meta-grid">
            <div class="meta-item">
              <span class="meta-label">TO:</span>
              <span class="meta-value strong">${escapeOfferHtml(candidate.candidateName)}</span>
            </div>
            <div class="meta-item">
              <span class="meta-label">DATE:</span>
              <span class="meta-value mono">${escapeOfferHtml(formattedOfferDate)}</span>
            </div>
            <div class="meta-item">
              <span class="meta-label">PASSPORT / QID:</span>
              <span class="meta-value mono">${escapeOfferHtml(candidate.qidNumber || candidate.passportNo || 'Verified on Record')}</span>
            </div>
            <div class="meta-item">
              <span class="meta-label">REF NO:</span>
              <span class="meta-value mono">${escapeOfferHtml(refNo)}</span>
            </div>
            <div class="meta-item">
              <span class="meta-label">NATIONALITY:</span>
              <span class="meta-value">${escapeOfferHtml(candidate.nationality)}</span>
            </div>
            <div class="meta-item">
              <span class="meta-label">JOINING DATE:</span>
              <span class="meta-value mono">${escapeOfferHtml(joiningDate)}</span>
            </div>
          </div>

          <div class="subject-band">FORMAL OFFER &amp; APPOINTMENT LETTER</div>

          <p style="margin: 0 0 6px 0;">Dear <strong>${escapeOfferHtml(candidate.candidateName)}</strong>,</p>
          <p style="margin: 0 0 8px 0; text-align: justify;">
            On behalf of <strong>${escapeOfferHtml(headerDetails.name)}</strong>, we are pleased to extend this formal offer of employment for the position of <strong>${escapeOfferHtml(designation)}</strong> under our <strong>${escapeOfferHtml(department)}</strong>, initially assigned to project <strong>${escapeOfferHtml(project)}</strong>, located at <strong>${escapeOfferHtml(workLocation)}</strong>.
          </p>
          <p style="margin: 0 0 4px 0;">
            The detailed terms and conditions of your remuneration and employment governed by Qatar Labour Law No. 14 of 2004 are set out below:
          </p>

          <table class="salary-table">
            <thead>
              <tr>
                <th>Remuneration Component</th>
                <th>Basis / Frequency</th>
                <th class="num">Amount (QAR)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Basic Monthly Salary</td>
                <td>Fixed / WPS Direct Bank Transfer</td>
                <td class="num">${basicSalary.toLocaleString()}</td>
              </tr>
              <tr>
                <td>Housing Allowance</td>
                <td>Company Provided or Cash Allowance</td>
                <td class="num">${housingAllowance.toLocaleString()}</td>
              </tr>
              <tr>
                <td>Transportation Allowance</td>
                <td>Site Transportation or Cash Allowance</td>
                <td class="num">${transportAllowance.toLocaleString()}</td>
              </tr>
              ${
                foodAllowance > 0
                  ? `<tr>
                      <td>Food / Site Catering Allowance</td>
                      <td>Monthly Operational Allowance</td>
                      <td class="num">${foodAllowance.toLocaleString()}</td>
                    </tr>`
                  : ''
              }
              <tr class="total-row">
                <td>TOTAL MONTHLY GROSS REMUNERATION</td>
                <td>Paid strictly in accordance with Qatar WPS</td>
                <td class="num">${grossSalary.toLocaleString()} QAR</td>
              </tr>
            </tbody>
          </table>

          <div style="font-weight: bold; margin-bottom: 4px; color: #0f172a;">Key Employment Terms &amp; Statutory Benefits:</div>
          <ul>
            <li><strong>Probationary Period:</strong> A probationary period of <strong>${probationMonths} months</strong> from your date of joining (${escapeOfferHtml(joiningDate)}) pursuant to Article 39 of Qatar Labour Law.</li>
            <li><strong>Contract Type &amp; Tenure:</strong> Unlimited / 2-Year Renewable Employment Contract subject to mutual agreement and Ministry of Labour ratification.</li>
            <li><strong>Working Hours:</strong> 8 hours per day, 48 hours per week in accordance with Article 73 of Qatar Labour Law. Overtime shall be compensated as per statutory guidelines.</li>
            <li><strong>Annual Leave &amp; Air Ticket:</strong> Eligible for <strong>21 calendar days paid annual leave</strong> per completed year of service (increasing to 28 days after 5 years, Article 79) plus economy class round-trip flight ticket every 2-year cycle.</li>
            <li><strong>End of Service Benefit (Gratuity):</strong> Accrued at a minimum rate of 21 days basic wage per completed continuous year of service in accordance with Article 54.</li>
            <li><strong>Medical Coverage:</strong> Hamad Health Card / Group Medical &amp; Workmen's Compensation Insurance provided in accordance with Qatar MOPH standards.</li>
          </ul>

          <div class="accept-box">
            <strong>Candidate Acceptance Declaration:</strong>
            I, <em>${escapeOfferHtml(candidate.candidateName)}</em>, hereby unconditionally accept this offer of employment and agree to the terms, salary breakdown, and probationary period stated herein. I confirm my expected date of reporting for duty on <strong>${escapeOfferHtml(joiningDate)}</strong>.
          </div>

          <div class="sig-section">
            <div class="sig-col">
              <div class="sig-heading">For ${escapeOfferHtml(headerDetails.shortCompanyName)}</div>
              <div class="sig-zone" style="height: ${sigZoneHeight}px;">
                <img src="${signatureUrl}" crossorigin="anonymous" alt="Authorized Signature" style="position: absolute; left: ${4 + sigOffX}px; bottom: ${2 - sigOffY}px; height: ${renderedSigH}px; width: auto; max-width: none; object-fit: contain; mix-blend-mode: multiply; filter: brightness(1.06) contrast(1.15); z-index: 20;" />
                ${
                  includeSeal
                    ? `<img src="${sealUrl}" crossorigin="anonymous" alt="Official Seal" style="position: absolute; left: calc(70% + ${stampOffset}px); top: 50%; transform: translate(-50%, -46%); width: ${stampSize}px; height: ${stampSize}px; max-width: ${stampSize}px; max-height: ${stampSize}px; object-fit: contain; opacity: 0.9; mix-blend-mode: multiply; z-index: 10;" />`
                    : ''
                }
              </div>
              <div class="sig-caption">
                <div class="sig-name">${escapeOfferHtml(signatoryName)}</div>
                <div class="sig-role">${escapeOfferHtml(signatoryTitle)}</div>
              </div>
            </div>

            <div class="sig-col">
              <div class="sig-heading">Employee Acknowledgment &amp; Acceptance</div>
              <div class="ack-zone" style="height: ${sigZoneHeight}px;">
                <span class="ack-placeholder">Candidate Signature</span>
              </div>
              <div class="sig-caption">
                <div class="sig-name">${escapeOfferHtml(candidate.candidateName)}</div>
                <div class="sig-role">ID / Passport: ${escapeOfferHtml(candidate.qidNumber || candidate.passportNo || 'Verified')}  &bull;  Date Signed: ____________</div>
              </div>
            </div>
          </div>
        ${useLetterhead ? `</div></div>` : `</div>`}
      </div>
    `;

    const fileName = `Offer_Letter_${sanitizeFilePart(candidate.candidateName)}${
      refNo ? `_${sanitizeFilePart(refNo)}` : ''
    }.pdf`;

    return {
      styles,
      pageHtml,
      rawSigUrl,
      fileName
    };
  };

  const handlePrint = () => {
    if (!canViewFinancial) return;
    const { styles, pageHtml } = buildModalOfferParts('');

    const html = `<!DOCTYPE html>
<html dir="ltr" lang="en">
<head>
  <meta charset="utf-8" />
  <title>Offer Letter - ${escapeOfferHtml(candidate.candidateName)} - ${escapeOfferHtml(refNo)}</title>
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
      color: #0f172a;
      font-size: 10.8px;
      line-height: 1.48;
    }
    ${styles}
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
    }
  </style>
</head>
<body>
  ${pageHtml}
</body>
</html>`;

    printHtmlViaIframe(html, 'offer-letter-modal-print-iframe');
  };

  const handleDownloadPdf = async () => {
    if (!canViewFinancial || isDownloadingPdf) return;
    setIsDownloadingPdf(true);

    const scopeId = `modal-offer-pdf-${Date.now()}`;
    const rawSigUrl =
      signatoryId === 'tariq' ? OFFICIAL_GM_SIGNATURE_URL : OFFICIAL_HR_SIGNATURE_URL;
    const urlsToResolve = [headerDetails.logo, rawSigUrl, ...(includeSeal ? [OFFICIAL_SEAL_IMG_URL] : [])].filter(
      Boolean
    );

    const resolvedImages = new Map<string, string>();
    await Promise.all(
      urlsToResolve.map(async url => {
        const resolved = await resolveOfferImageAsDataUrl(url);
        resolvedImages.set(url, resolved);
      })
    );

    const { styles, pageHtml, fileName } = buildModalOfferParts(`#${scopeId}`, resolvedImages);

    const hiddenContainer = document.createElement('div');
    hiddenContainer.id = scopeId;
    hiddenContainer.style.position = 'fixed';
    hiddenContainer.style.left = '-12000px';
    hiddenContainer.style.top = '0';
    hiddenContainer.style.width = '794px';
    hiddenContainer.style.background = '#ffffff';
    hiddenContainer.style.zIndex = '-1';
    hiddenContainer.style.pointerEvents = 'none';

    hiddenContainer.innerHTML = `
      <style>
        #${scopeId} * { box-sizing: border-box; }
        ${styles}
        #${scopeId} .page-container {
          width: 794px !important;
          height: 1122px !important;
          max-height: 1122px !important;
          padding: ${useLetterhead ? '37.8px' : '105.8px 52.9px 60.5px 52.9px'} !important;
          overflow: hidden !important;
        }
      </style>
      ${pageHtml}
    `;

    document.body.appendChild(hiddenContainer);

    try {
      await waitForContainerImages(hiddenContainer);
      const html2canvas = (await import('html2canvas-pro')).default;
      const pageEl = hiddenContainer.querySelector<HTMLElement>('.page-container');
      if (pageEl) {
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
        const pdf = new jsPDF({
          orientation: 'portrait',
          unit: 'mm',
          format: 'a4',
          compress: true
        });
        pdf.setProperties({ title: fileName.replace(/\.pdf$/i, '') });
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, 210, 297, undefined, 'FAST');
        pdf.save(fileName);
        setIssueNotice(`Downloaded PDF: ${fileName}`);
        setTimeout(() => setIssueNotice(null), 4000);
      }
    } catch (err) {
      console.error('Failed to export onboarding offer letter PDF:', err);
      setIssueNotice('Unable to generate PDF directly. Please use Print.');
    } finally {
      if (hiddenContainer.parentNode) {
        hiddenContainer.parentNode.removeChild(hiddenContainer);
      }
      setIsDownloadingPdf(false);
    }
  };

  const handleIssueOffer = () => {
    if (candidate.requisitionId) {
      const check = canProceedCandidateOfferOrJoining(candidate.requisitionId, 'offer');
      if (!check.allowed) {
        setIssueNotice(`Blocked: ${check.message}`);
        return;
      }
    }
    const updatedData: Partial<OnboardingCandidate> = {
      offerLetterRefNo: refNo,
      offerDate,
      proposedJoiningDate: joiningDate,
      designation,
      department,
      project,
      workLocation,
      basicSalary,
      housingAllowance,
      transportAllowance,
      foodAllowance,
      grossSalary,
      probationMonths,
      offerStatus: 'Issued',
      offerIssuedAt: todayStr,
      stage: 'Offer Letter Issued'
    };

    onIssueOffer(candidate.id, updatedData);
    setIssueNotice(`Offer Letter Ref: ${refNo} successfully issued to ${candidate.candidateName}! Candidate stage updated to "Offer Letter Issued".`);
    setTimeout(() => {
      setIssueNotice(null);
      onClose();
    }, 1800);
  };

  const handleMarkAccepted = () => {
    onUpdateCandidate(candidate.id, {
      offerStatus: 'Accepted',
      offerAcceptedAt: todayStr,
      stage: 'Offer Accepted'
    });
    setIssueNotice(`Candidate ${candidate.candidateName} accepted the offer! Advanced to Pre-Joining Clearances.`);
    setTimeout(() => {
      setIssueNotice(null);
      onClose();
    }, 1500);
  };

  const handleCopySummary = () => {
    const summary = `OFFER LETTER SUMMARY - ${(company?.name?.trim() || DEFAULT_COMPANY_NAME_EN).toUpperCase()}
Candidate: ${candidate.candidateName}
Position: ${designation} (${department})
Project: ${project} - ${workLocation}
Reference: ${refNo}
Date: ${offerDate} | Joining Date: ${joiningDate}
Monthly Gross: ${grossSalary} QAR (Basic: ${basicSalary}, Housing: ${housingAllowance}, Transport: ${transportAllowance}, Food: ${foodAllowance})
Probation: ${probationMonths} Months per Qatar Labour Law`;

    navigator.clipboard.writeText(summary);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!canViewFinancial) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
        <div className="w-full max-w-md bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto text-amber-400">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-white">Confidential Compensation Restricted</h3>
          <p className="text-xs text-slate-400">
            Offer letter financial packages and salary breakdowns are restricted to HR, General Manager, Management, and Super Admin.
          </p>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold transition"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-md">
      <div className="relative w-full max-w-[96vw] xl:max-w-[1400px] h-[92vh] bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="p-2 bg-amber-500/10 rounded-xl text-amber-400 border border-amber-500/30 shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white whitespace-nowrap">
                  Official Offer Letter Issuance
                </h2>
                <span className="text-slate-600" aria-hidden="true">&middot;</span>
                <span className="text-xs font-mono text-cyan-400 font-semibold whitespace-nowrap">{refNo}</span>
                <span className="text-slate-600" aria-hidden="true">&middot;</span>
                <span
                  className={`text-xs font-semibold whitespace-nowrap ${
                    candidate.offerStatus === 'Accepted'
                      ? 'text-emerald-400'
                      : candidate.offerStatus === 'Issued'
                      ? 'text-amber-400'
                      : 'text-slate-400'
                  }`}
                >
                  Status: {candidate.offerStatus}
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                Candidate: <strong className="text-slate-200">{candidate.candidateName}</strong> ({candidate.nationality}) &middot; Position: {candidate.designation}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition shrink-0"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Notice Toast */}
        {issueNotice && (
          <div className="mx-5 mt-3 p-3 bg-emerald-950/90 border border-emerald-500/60 rounded-xl text-emerald-200 text-xs flex items-center gap-2 shrink-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{issueNotice}</span>
          </div>
        )}

        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[360px_1fr] xl:grid-cols-[400px_1fr] overflow-hidden text-xs">
          
          {/* Left Column: Form Parameters */}
          <div className="overflow-y-auto p-4 sm:p-5 space-y-4 border-b lg:border-b-0 lg:border-r border-slate-800 bg-slate-900/60">
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-cyan-400 uppercase tracking-wider flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5" /> Appointment Details
              </h3>

              <div>
                <label className="text-slate-400 block mb-1">Offer Reference Number</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={refNo || ''}
                    onChange={e => setRefNo(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 font-mono focus:outline-none focus:border-cyan-500"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setRefNo(
                        computeNextSequentialOfferRefNo({
                          recruitmentCandidates,
                          onboardingCandidates
                        })
                      )
                    }
                    title="Assign next sequential Ref No after last issued offer"
                    className="px-2 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-lg text-[10px] font-semibold whitespace-nowrap shrink-0 transition"
                  >
                    Next Ref
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 block mb-1">Issue Date</label>
                  <input
                    type="date"
                    value={offerDate || ''}
                    onChange={e => setOfferDate(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Proposed Joining</label>
                  <input
                    type="date"
                    value={joiningDate || ''}
                    onChange={e => setJoiningDate(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 font-semibold text-emerald-300 focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Offered Designation</label>
                <input
                  type="text"
                  value={designation || ''}
                  onChange={e => setDesignation(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 font-semibold focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 block mb-1">Department</label>
                  <input
                    type="text"
                    value={department || ''}
                    onChange={e => setDepartment(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Project Assignment</label>
                  <input
                    type="text"
                    value={project || ''}
                    onChange={e => setProject(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-cyan-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Work Location</label>
                <input
                  type="text"
                  value={workLocation || ''}
                  onChange={e => setWorkLocation(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            {/* Salary Breakdown Box */}
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-amber-400 uppercase tracking-wider flex items-center justify-between">
                <span className="flex items-center gap-1.5"><DollarSign className="w-3.5 h-3.5" /> Salary Breakdown (QAR)</span>
                <span className="text-[10px] text-slate-400 font-normal">WPS Compliant</span>
              </h3>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 block mb-1">Basic Salary</label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={basicSalary ?? 0}
                    onChange={e => setBasicSalary(parseFloat(e.target.value) || 0)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Housing Allowance</label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={housingAllowance ?? 0}
                    onChange={e => setHousingAllowance(parseFloat(e.target.value) || 0)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-400 block mb-1">Transport Allowance</label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={transportAllowance ?? 0}
                    onChange={e => setTransportAllowance(parseFloat(e.target.value) || 0)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
                <div>
                  <label className="text-slate-400 block mb-1">Food / Site Allowance</label>
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={foodAllowance ?? 0}
                    onChange={e => setFoodAllowance(parseFloat(e.target.value) || 0)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 font-bold focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="p-2.5 bg-amber-950/30 border border-amber-500/30 rounded-lg flex items-center justify-between">
                <div>
                  <div className="text-[10px] text-amber-300/80">TOTAL MONTHLY GROSS</div>
                  <div className="text-base font-extrabold text-amber-300 font-mono">
                    {grossSalary.toLocaleString()} QAR
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[10px] text-slate-400">Annual Package</div>
                  <div className="text-xs font-semibold text-slate-300 font-mono">
                    {(grossSalary * 12).toLocaleString()} QAR/yr
                  </div>
                </div>
              </div>

              <div>
                <label className="text-slate-400 block mb-1">Probation Period (Months)</label>
                <select
                  value={probationMonths ?? 6}
                  onChange={e => setProbationMonths(parseInt(e.target.value) || 6)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 focus:outline-none focus:border-amber-500"
                >
                  <option value={3}>3 Months (Article 39 Standard)</option>
                  <option value={6}>6 Months (Executive & Technical Standard)</option>
                </select>
              </div>
            </div>

            {/* Signatory Settings */}
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" /> Authorized Signatory & Official Seal
              </h3>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSignatoryId('tariq')}
                  className={`p-2.5 rounded-lg border text-left transition ${
                    signatoryId === 'tariq' 
                      ? 'bg-cyan-950/50 border-cyan-500 text-white font-semibold' 
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:border-slate-600'
                  }`}
                >
                  <div className="text-[11px] font-bold text-slate-200">General Manager</div>
                  <div className="text-[10px] text-cyan-400">General Manager</div>
                </button>

                <button
                  type="button"
                  onClick={() => setSignatoryId('nadia')}
                  className={`p-2.5 rounded-lg border text-left transition ${
                    signatoryId === 'nadia' 
                      ? 'bg-cyan-950/50 border-cyan-500 text-white font-semibold' 
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:border-slate-600'
                  }`}
                >
                  <div className="text-[11px] font-bold text-slate-200">Authorized Signatory</div>
                  <div className="text-[10px] text-cyan-400">HR Manager</div>
                </button>
              </div>

              <label className="flex items-center space-x-2 text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={includeSeal}
                  onChange={e => setIncludeSeal(e.target.checked)}
                  className="rounded border-slate-700 bg-slate-900 text-cyan-500 focus:ring-cyan-500"
                />
                <span className="text-[11px]">Include Official {getCompanyShortName(company?.name)} Seal Stamp</span>
              </label>

              <div className="pt-2 border-t border-slate-800 flex items-center justify-between gap-2 text-[10.5px] text-slate-400">
                <span className="font-mono tabular-nums">
                  Drag handles on preview · Sign: <strong className="text-sky-400">{signatureSize}px</strong> · Seal: <strong className="text-amber-400">{sealSize}px</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSignatureSize(90);
                    setSealSize(125);
                    setSealOffset(0);
                    setSignatureOffset(0);
                    setSignatureOffsetY(0);
                  }}
                  className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold transition"
                >
                  Reset
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Live Full-Width A4 Official Offer Letter Preview */}
          <div className="flex flex-col min-h-0 overflow-hidden bg-slate-950/50">
            <div className="px-4 py-2.5 border-b border-slate-800 bg-slate-900/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <Award className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                  Offer Letter Preview
                </span>
                <span className="hidden sm:inline text-[10.5px] text-slate-400">
                  &middot; Drag signature or seal corners at bottom to resize
                </span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center bg-slate-950 border border-slate-800 p-0.5 rounded-lg text-[11px]">
                  <button
                    type="button"
                    onClick={() => setUseLetterhead(true)}
                    className={`px-2.5 py-1 rounded font-semibold transition whitespace-nowrap ${
                      useLetterhead ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    With Letterhead
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseLetterhead(false)}
                    className={`px-2.5 py-1 rounded font-semibold transition whitespace-nowrap ${
                      !useLetterhead ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Plain Paper
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs flex items-center gap-1 transition whitespace-nowrap"
                  title="Copy text summary"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>

                <button
                  type="button"
                  disabled={isDownloadingPdf}
                  onClick={handleDownloadPdf}
                  className="px-3 py-1.5 bg-sky-500 hover:bg-sky-400 disabled:opacity-60 text-slate-950 rounded-lg text-xs font-bold flex items-center gap-1.5 shadow transition whitespace-nowrap"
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
                  onClick={handlePrint}
                  className="px-3 py-1.5 bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 shadow transition whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
              </div>
            </div>

            {/* Document Sheet Preview rendered cleanly at A4 proportions inside OfficialLetterHead */}
            <div className="flex-1 min-h-0 overflow-auto p-4 sm:p-6 bg-slate-800/40">
              <div className="min-w-[680px] max-w-[794px] mx-auto">
                <OfficialLetterHead
                  useLetterhead={useLetterhead}
                  companyName={company?.name}
                  companyNameArabic={company?.nameArabic}
                  companyCrNumber={company?.crNumber}
                  companyTaxNumber={company?.taxNumber}
                  companyAddress={company?.address}
                  companyCity={company?.city}
                  companyCountry={company?.country}
                  companyPhone={company?.phone}
                  companyEmail={company?.email}
                  companyWebsite={company?.website}
                  companyPobox={company?.pobox}
                  logoUrl={company?.logo || company?.logoUrl}
                  companyTitleVariant="offer-maroon"
                  className="!min-h-0 !shadow-xl"
                >
                  {/* Metadata Grid matching HR Letters */}
                  <div className="grid grid-cols-[1.25fr_1fr] gap-x-6 gap-y-1.5 pb-2.5 border-b border-slate-300 text-[11px]">
                    <div className="flex items-baseline gap-2">
                      <span className="w-24 shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-500">TO:</span>
                      <span className="font-bold text-slate-950">{candidate.candidateName}</span>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="w-20 shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-500">DATE:</span>
                      <span className="font-mono font-semibold text-slate-900 whitespace-nowrap">{formattedOfferDate}</span>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="w-24 shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-500">PASSPORT:</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {candidate.qidNumber || candidate.passportNo || 'Verified on Record'}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="w-20 shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-500">REF NO:</span>
                      <span className="font-mono font-semibold text-slate-900 whitespace-nowrap">{refNo}</span>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="w-24 shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-500">NATIONALITY:</span>
                      <span className="text-slate-800">{candidate.nationality}</span>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="w-20 shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-500">JOINING:</span>
                      <span className="font-mono font-bold text-emerald-700 whitespace-nowrap">{joiningDate}</span>
                    </div>
                  </div>

                  {/* Title Band */}
                  <div className="bg-slate-50 border-b border-slate-300 py-1.5 px-3 mt-2.5 mb-3 text-center font-bold uppercase tracking-wider text-[12px] text-slate-950">
                    FORMAL OFFER &amp; APPOINTMENT LETTER
                  </div>

                  <div className="text-[11px] leading-relaxed text-slate-900">
                    <p className="mb-2">
                      Dear <strong>{candidate.candidateName}</strong>,
                    </p>

                    <p className="mb-3 text-justify">
                      On behalf of <strong>{headerDetails.name}</strong>, we are pleased to extend this formal offer of employment for the position of <strong>{designation}</strong> in <strong>{department}</strong>, initially assigned to <strong>{project}</strong>, located at <strong>{workLocation}</strong>.
                    </p>

                    {/* Remuneration Table */}
                    <table className="w-full border-collapse border border-slate-300 text-[10.5px] mb-3">
                      <thead>
                        <tr className="bg-slate-50 text-slate-800">
                          <th className="border border-slate-300 px-2.5 py-1.5 text-left font-bold">Remuneration Component</th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-left font-bold">Basis</th>
                          <th className="border border-slate-300 px-2.5 py-1.5 text-right font-bold">Monthly (QAR)</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr>
                          <td className="border border-slate-300 px-2.5 py-1.5">Basic Monthly Salary</td>
                          <td className="border border-slate-300 px-2.5 py-1.5 text-slate-600">WPS Bank Transfer</td>
                          <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono tabular-nums font-semibold">
                            {basicSalary.toLocaleString()}
                          </td>
                        </tr>
                        <tr>
                          <td className="border border-slate-300 px-2.5 py-1.5">Housing Allowance</td>
                          <td className="border border-slate-300 px-2.5 py-1.5 text-slate-600">Company Provided / Cash</td>
                          <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono tabular-nums">
                            {housingAllowance.toLocaleString()}
                          </td>
                        </tr>
                        <tr>
                          <td className="border border-slate-300 px-2.5 py-1.5">Transportation Allowance</td>
                          <td className="border border-slate-300 px-2.5 py-1.5 text-slate-600">Site Vehicle / Cash</td>
                          <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono tabular-nums">
                            {transportAllowance.toLocaleString()}
                          </td>
                        </tr>
                        {foodAllowance > 0 && (
                          <tr>
                            <td className="border border-slate-300 px-2.5 py-1.5">Food / Site Allowance</td>
                            <td className="border border-slate-300 px-2.5 py-1.5 text-slate-600">Monthly Operational</td>
                            <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono tabular-nums">
                              {foodAllowance.toLocaleString()}
                            </td>
                          </tr>
                        )}
                        <tr className="bg-sky-50 font-bold text-sky-950">
                          <td className="border border-slate-300 px-2.5 py-1.5">TOTAL MONTHLY GROSS REMUNERATION</td>
                          <td className="border border-slate-300 px-2.5 py-1.5">Qatar WPS Compliant</td>
                          <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono tabular-nums text-[11px]">
                            {grossSalary.toLocaleString()} QAR
                          </td>
                        </tr>
                      </tbody>
                    </table>

                    {/* Key Terms */}
                    <div className="text-[10.2px] text-slate-800 space-y-1 mb-3 text-justify">
                      <p><strong>1. Probationary Period:</strong> {probationMonths} months from joining date ({joiningDate}) pursuant to Article 39 of Qatar Labour Law.</p>
                      <p><strong>2. Working Hours:</strong> 8 hours/day, 48 hours/week in accordance with Article 73 of Qatar Labour Law.</p>
                      <p><strong>3. Annual Leave &amp; Flights:</strong> 21 calendar days paid leave per annum (Article 79) plus economy class round-trip flight ticket every 2 years.</p>
                      <p><strong>4. End of Service Benefit:</strong> Minimum 21 days basic salary per continuous year of service (Article 54).</p>
                      <p><strong>5. Medical Coverage:</strong> Hamad Medical Corporation health coverage and Workmen's Compensation insurance.</p>
                    </div>

                    {/* Declaration */}
                    <div className="p-2.5 bg-slate-50 border border-slate-300 text-[9.8px] text-slate-700 mb-4 text-justify">
                      <strong>Candidate Acceptance Declaration:</strong> I, <em>{candidate.candidateName}</em>, unconditionally accept this offer of employment and confirm my expected reporting date on <strong>{joiningDate}</strong>.
                    </div>

                    {/* Interactive Drag-to-Resize Signatory & Candidate Acceptance Block */}
                    <InteractiveSignatureSeal
                      companyLabel={headerDetails.shortCompanyName}
                      signatoryName={signatoryId === 'tariq' ? 'General Manager' : 'Authorized Signatory'}
                      signatoryRole={signatoryId === 'tariq' ? 'General Manager' : 'HR Manager'}
                      signatureUrl={signatoryId === 'tariq' ? OFFICIAL_GM_SIGNATURE_URL : OFFICIAL_HR_SIGNATURE_URL}
                      sealImageUrl={OFFICIAL_SEAL_IMG_URL}
                      showSignature={true}
                      showSeal={includeSeal}
                      signatureSize={signatureSize}
                      sealSize={sealSize}
                      sealOffset={sealOffset}
                      signatureOffset={signatureOffset}
                      signatureOffsetY={signatureOffsetY}
                      employeeName={candidate.candidateName}
                      employeeSubline={`ID: ${candidate.qidNumber || candidate.passportNo || 'Verified'} · Date: ____________`}
                      employeePlaceholder="Candidate Signature"
                      acknowledgementTitle="Employee Acknowledgment & Acceptance"
                      onSignatureSizeChange={setSignatureSize}
                      onSignatureOffsetChange={(x, y) => {
                        setSignatureOffset(x);
                        setSignatureOffsetY(y);
                      }}
                      onSealSizeChange={setSealSize}
                      onSealOffsetChange={setSealOffset}
                    />
                  </div>
                </OfficialLetterHead>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Actions Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/90 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-400">
            {candidate.offerStatus === 'Issued' ? (
              <span className="text-amber-400 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4" /> Offer already issued. Click below to re-issue or record candidate acceptance.
              </span>
            ) : candidate.offerStatus === 'Accepted' ? (
              <span className="text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" /> Candidate has accepted this offer. Ready for Pre-joining clearances.
              </span>
            ) : (
              <span>Review terms, print or issue formal offer letter to update candidate status.</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs transition"
            >
              Close
            </button>

            {candidate.offerStatus === 'Issued' && (
              <button
                onClick={handleMarkAccepted}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow flex items-center gap-1.5 transition"
              >
                <Check className="w-4 h-4" />
                <span>Mark as Accepted by Candidate</span>
              </button>
            )}

            <button
              onClick={handleIssueOffer}
              className="px-5 py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold rounded-xl text-xs shadow-lg transition flex items-center gap-2"
            >
              <Send className="w-4 h-4" />
              <span>{candidate.offerStatus === 'Issued' ? 'Update & Re-Issue Offer' : 'Issue Official Offer Letter'}</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
