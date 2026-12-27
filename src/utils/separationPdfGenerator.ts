import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import { SeparationRequest, Employee, CompanyProfile, DCFDepartment } from '../types';
import { COMPANY_LOGO_URL, COMPANY_LOGO_DATA_URL } from '../components/companyLogoData';
import { 
  OFFICIAL_HR_SIGNATURE_URL, 
  OFFICIAL_GM_SIGNATURE_URL, 
  OFFICIAL_SEAL_IMG_URL 
} from '../components/OfficialLetterHead';
import {
  DEFAULT_COMPANY_NAME_EN,
  DEFAULT_COMPANY_NAME_AR,
  translateCompanyNameToArabic,
} from './companyBrandSync';

/**
 * Formats date into standard legal presentation: DD MMMM YYYY
 */
export function formatSeparationDate(dateStr?: string): string {
  if (!dateStr) return 'N/A';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
}

/**
 * Format currency QAR
 */
export function formatQAR(amount?: number): string {
  if (amount === undefined || amount === null || isNaN(amount)) return 'QAR 0.00';
  return `QAR ${amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/**
 * Generate Printable HTML for Resignation / Termination Letter
 */
export async function generateSeparationLetterHTML(
  req: SeparationRequest,
  company?: CompanyProfile | null,
  signatory: { name: string; title: string; signatureUrl?: string } = {
    name: 'Authorized Signatory',
    title: 'HR & Administration Manager',
    signatureUrl: OFFICIAL_HR_SIGNATURE_URL
  }
): Promise<string> {
  const isResignation = req.requestType === 'Resignation';
  const docTitle = isResignation ? 'FORMAL ACCEPTANCE OF RESIGNATION' : 'NOTICE OF EMPLOYMENT TERMINATION';
  const docTitleArabic = isResignation ? 'إشعار قبول الاستقالة الرسمية' : 'إخطار إنهاء عقد العمل';
  const lawArticle = isResignation ? 'Qatar Labour Law No. 14 of 2004 - Article 49 & 51' : 'Qatar Labour Law No. 14 of 2004 - Article 49 / 61';

  // Verification QR
  let qrDataUrl = '';
  try {
    const payload = `VERIFY:ANUPOM-SEP\nRef: ${req.refNo}\nType: ${req.requestType}\nEmp: ${req.employeeName} (${req.empNo})\nQID: ${req.qid}\nStatus: ${req.status}\nLWD: ${req.actualLastWorkingDay || req.proposedLastWorkingDay}\nMOL/ADLSA Compliant`;
    qrDataUrl = await QRCode.toDataURL(payload, { width: 140, margin: 1 });
  } catch (err) {
    console.error('QR error', err);
  }

  const logoUrl = COMPANY_LOGO_DATA_URL || COMPANY_LOGO_URL;

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${req.refNo} - ${req.requestType} Letter</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 15mm 15mm 15mm;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 11pt;
      line-height: 1.5;
    }
    .page-container {
      width: 100%;
      max-width: 800px;
      margin: 0 auto;
      padding: 10px 0;
      position: relative;
    }
    .header-table {
      width: 100%;
      border-bottom: 2.5px solid #854d0e;
      padding-bottom: 12px;
      margin-bottom: 20px;
    }
    .brand-title {
      font-size: 18pt;
      font-weight: 800;
      color: #1e293b;
      letter-spacing: -0.5px;
    }
    .brand-sub {
      font-size: 9pt;
      color: #64748b;
      margin-top: 2px;
    }
    .arabic-title {
      font-size: 13pt;
      font-weight: 700;
      color: #854d0e;
      text-align: right;
      direction: rtl;
    }
    .arabic-sub {
      font-size: 8.5pt;
      color: #64748b;
      text-align: right;
      direction: rtl;
    }
    .meta-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 8px 14px;
      margin-bottom: 18px;
      font-size: 9.5pt;
    }
    .doc-banner {
      background: ${isResignation ? '#f0fdf4' : '#fef2f2'};
      border: 1.5px solid ${isResignation ? '#16a34a' : '#dc2626'};
      border-radius: 8px;
      padding: 12px 16px;
      text-align: center;
      margin-bottom: 20px;
    }
    .doc-banner h1 {
      font-size: 14pt;
      color: ${isResignation ? '#166534' : '#991b1b'};
      letter-spacing: 0.5px;
      text-transform: uppercase;
      font-weight: 800;
    }
    .doc-banner h2 {
      font-size: 11pt;
      color: ${isResignation ? '#15803d' : '#b91c1c'};
      direction: rtl;
      font-weight: 700;
      margin-top: 3px;
    }
    .law-cite {
      font-size: 8.5pt;
      color: #64748b;
      margin-top: 4px;
      font-weight: 600;
    }
    .info-grid {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 20px;
      font-size: 9.5pt;
    }
    .info-grid td {
      padding: 6px 10px;
      border: 1px solid #e2e8f0;
    }
    .info-grid td.label {
      background: #f8fafc;
      color: #475569;
      font-weight: 600;
      width: 25%;
    }
    .info-grid td.value {
      color: #0f172a;
      font-weight: 700;
      width: 25%;
    }
    .letter-body {
      font-size: 10pt;
      color: #1e293b;
      line-height: 1.6;
      margin-bottom: 24px;
    }
    .letter-body p {
      margin-bottom: 12px;
      text-align: justify;
    }
    .clause-box {
      background: #f8fafc;
      border-left: 3px solid #0284c7;
      padding: 10px 14px;
      margin: 12px 0;
      font-size: 9pt;
      border-radius: 0 6px 6px 0;
    }
    .signatures-table {
      width: 100%;
      margin-top: 24px;
      border-collapse: collapse;
      page-break-inside: avoid;
    }
    .signatures-table td {
      width: 33.33%;
      vertical-align: top;
      padding: 10px 12px;
      border: 1px solid #e2e8f0;
      background: #ffffff;
    }
    .sig-label {
      font-size: 8pt;
      text-transform: uppercase;
      font-weight: 700;
      color: #64748b;
      margin-bottom: 8px;
    }
    .sig-image-box {
      height: 55px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 6px;
    }
    .sig-image {
      max-height: 50px;
      max-width: 130px;
      object-fit: contain;
    }
    .sig-name {
      font-size: 9.5pt;
      font-weight: 700;
      color: #0f172a;
    }
    .sig-title {
      font-size: 8pt;
      color: #64748b;
    }
    .footer-bar {
      margin-top: 26px;
      padding-top: 10px;
      border-top: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 8pt;
      color: #64748b;
    }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="page-container">
    
    <!-- Official Letterhead Header -->
    <table class="header-table">
      <tr>
        <td style="width: 75px; vertical-align: middle;">
          <img src="${logoUrl}" alt="Company Logo" style="width: 65px; height: 65px; object-fit: contain;">
        </td>
        <td style="vertical-align: middle; padding-left: 10px;">
          <div class="brand-title">${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}</div>
          <div class="brand-sub">Commercial Registration No: ${company?.crNumber || ''} | Tax Card: ${company?.taxNumber || ''} | P.O. Box: ${company?.pobox || ''}</div>
        </td>
        <td style="width: 200px; vertical-align: middle; text-align: right;">
          <div class="arabic-title">${company?.nameArabic?.trim() || (company?.name?.trim() ? translateCompanyNameToArabic(company.name) : DEFAULT_COMPANY_NAME_AR)}</div>
          <div class="arabic-sub">سجل تجاري: ${company?.crNumber || ''} • الدوحة - قطر</div>
        </td>
      </tr>
    </table>

    <!-- Meta Information Bar -->
    <div class="meta-bar">
      <div><strong>Reference No:</strong> <span style="font-family: monospace; color: #0284c7;">${req.refNo}</span></div>
      <div><strong>Notice Date:</strong> ${formatSeparationDate(req.noticeDate)}</div>
      <div><strong>Effective Date:</strong> ${formatSeparationDate(req.submissionDate)}</div>
    </div>

    <!-- Document Banner Title -->
    <div class="doc-banner">
      <h1>${docTitle}</h1>
      <h2>${docTitleArabic}</h2>
      <div class="law-cite">${lawArticle}</div>
    </div>

    <!-- Employee Particulars Grid -->
    <table class="info-grid">
      <tr>
        <td class="label">Employee Name:</td>
        <td class="value">${req.employeeName}</td>
        <td class="label">Employee Badge No:</td>
        <td class="value" style="font-family: monospace;">${req.empNo}</td>
      </tr>
      <tr>
        <td class="label">Qatar ID (QID):</td>
        <td class="value" style="font-family: monospace;">${req.qid}</td>
        <td class="label">Designation:</td>
        <td class="value">${req.designation}</td>
      </tr>
      <tr>
        <td class="label">Project / Department:</td>
        <td class="value">${req.project || req.department}</td>
        <td class="label">Date of Joining:</td>
        <td class="value">${formatSeparationDate(req.doj)}</td>
      </tr>
      <tr>
        <td class="label">Notice Period:</td>
        <td class="value">${req.noticePeriodDays} Calendar Days ${req.waiveNoticePeriod ? '(Waived by Mutual Agreement)' : ''}</td>
        <td class="label">Last Working Day:</td>
        <td class="value" style="color: #b91c1c;">${formatSeparationDate(req.actualLastWorkingDay || req.proposedLastWorkingDay)}</td>
      </tr>
    </table>

    <!-- Letter Content Body -->
    <div class="letter-body">
      ${isResignation ? `
        <p>Dear <strong>${req.employeeName}</strong>,</p>
        <p>This is to formally acknowledge and confirm receipt of your letter of resignation dated <strong>${formatSeparationDate(req.noticeDate)}</strong>, submitted through your Site Manager / Project Engineer, citing <em>"${req.reason}"</em>.</p>
        <p>The Management has reviewed your resignation and wishes to advise that your resignation is hereby <strong>ACCEPTED</strong>. Your employment contract with <strong>${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}</strong> will formally conclude at the close of business on <strong>${formatSeparationDate(req.actualLastWorkingDay || req.proposedLastWorkingDay)}</strong>.</p>
        
        <div class="clause-box">
          <strong>Mandatory Departmental Clearance (DCF Requirement):</strong><br>
          As per company regulatory exit guidelines and Qatar Labour Law, you are required to complete full clearance with the five designated departments: <strong>(1) Site Operations & Project Engineering</strong>, <strong>(2) Central Store & Equipment Register</strong>, <strong>(3) IT & Digital Systems</strong>, <strong>(4) Accounts & Finance</strong>, and <strong>(5) Human Resources</strong>.
        </div>

        <p>Your Final Settlement (encompassing End of Service Gratuity under Article 54, Accrued Unutilized Annual Leave under Article 79, prorated pending salary, and repatriation ticket as applicable) will be processed through the Wage Protection System (WPS) immediately upon the full execution of your Departmental Clearance Form (DCF).</p>
        <p>We take this opportunity to convey our heartfelt gratitude for your diligent service and contributions to our project sites, and we wish you every success in your future personal and professional endeavors.</p>
      ` : `
        <p>To: <strong>${req.employeeName}</strong> (Emp No: ${req.empNo}),</p>
        <p>This serves as an official formal notice that your employment with <strong>${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}</strong> is terminated, effective from the close of business on <strong>${formatSeparationDate(req.actualLastWorkingDay || req.proposedLastWorkingDay)}</strong>, pursuant to the provisions of Qatar Labour Law No. 14 of 2004.</p>
        
        <div class="clause-box" style="border-left-color: #dc2626;">
          <strong>Grounds / Formal Reason for Termination:</strong><br>
          ${req.reason}. ${req.detailedNotes ? ` (${req.detailedNotes})` : ''}
        </div>

        <p>Your designated Site Manager has filed the site report, and Executive Management has approved this exit action. You are instructed to immediately surrender all company-owned properties, vehicles, gate access credentials, safety gear, IT equipment, and mobile SIM cards.</p>
        <p>Your statutory entitlements under Qatar Labour Law Articles 54 and 79, less any outstanding loans, advances, or site asset adjustments, will be calculated and disbursed in full upon complete sign-off of your Departmental Clearance Form (DCF).</p>
      `}
    </div>

    <!-- Signatures Table -->
    <table class="signatures-table">
      <tr>
        <td>
          <div class="sig-label">1. Site Manager / Project Review</div>
          <div class="sig-image-box">
            <img src="${OFFICIAL_HR_SIGNATURE_URL}" class="sig-image" alt="Site Signature">
          </div>
          <div class="sig-name">${req.submittedBy.name}</div>
          <div class="sig-title">${req.submittedBy.role}</div>
          <div style="font-size: 7.5pt; color: #64748b; margin-top: 2px;">Endorsed: ${formatSeparationDate(req.submittedBy.date)}</div>
        </td>
        <td>
          <div class="sig-label">2. HR & Administration Endorsement</div>
          <div class="sig-image-box">
            <img src="${OFFICIAL_HR_SIGNATURE_URL}" class="sig-image" alt="HR Signature">
          </div>
          <div class="sig-name">${req.hrReview?.reviewedBy || signatory.name}</div>
          <div class="sig-title">${signatory.title}</div>
          <div style="font-size: 7.5pt; color: #64748b; margin-top: 2px;">Reviewed: ${formatSeparationDate(req.hrReview?.date || req.submissionDate)}</div>
        </td>
        <td>
          <div class="sig-label">3. Executive Approval / Seal</div>
          <div class="sig-image-box" style="position: relative;">
            <img src="${OFFICIAL_GM_SIGNATURE_URL}" class="sig-image" alt="GM Signature">
            <img src="${OFFICIAL_SEAL_IMG_URL}" style="position: absolute; right: 0; top: -5px; width: 60px; height: 60px; opacity: 0.75;" alt="Seal">
          </div>
          <div class="sig-name">${req.managementApproval?.approvedBy || 'General Manager'}</div>
          <div class="sig-title">General Manager</div>
          <div style="font-size: 7.5pt; color: #64748b; margin-top: 2px;">Approved: ${formatSeparationDate(req.managementApproval?.date || req.submissionDate)}</div>
        </td>
      </tr>
      <tr>
        <td colspan="3" style="background: #f8fafc; padding: 10px 14px;">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div>
              <div class="sig-label">Employee Acceptance & Acknowledgment</div>
              <p style="font-size: 8.5pt; color: #475569; margin-top: 2px;">
                I, <strong>${req.employeeName}</strong>, hereby acknowledge receipt of this formal letter and confirm that I have reviewed the required clearance protocols.
              </p>
              <div style="margin-top: 14px; font-size: 8.5pt; color: #64748b;">
                Signature: _______________________________ &nbsp;&nbsp;&nbsp;&nbsp; Date: _____ / _____ / 20____
              </div>
            </div>
            ${qrDataUrl ? `
              <div style="text-align: center; margin-left: 15px;">
                <img src="${qrDataUrl}" alt="QR Code" style="width: 65px; height: 65px;">
                <div style="font-size: 7pt; color: #64748b; font-family: monospace;">ADLSA/MOL VERIFIED</div>
              </div>
            ` : ''}
          </div>
        </td>
      </tr>
    </table>

    <!-- Footer Bar -->
    <div class="footer-bar">
      <div>HRMIS Reference: ${req.refNo} | Generated: ${new Date().toLocaleDateString('en-GB')}</div>
      <div>Page 1 of 1 | Official HR Record - ${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}</div>
    </div>

  </div>
</body>
</html>
  `;
}

/**
 * Generate Printable HTML for Departmental Clearance Form (DCF)
 */
export async function generateDCFPrintHTML(
  req: SeparationRequest,
  company?: CompanyProfile | null
): Promise<string> {
  const dcf = req.dcf;
  if (!dcf) return '<p>DCF has not been generated for this separation request yet.</p>';

  const logoUrl = COMPANY_LOGO_DATA_URL || COMPANY_LOGO_URL;
  let qrDataUrl = '';
  try {
    const payload = `VERIFY:ANUPOM-DCF\nDCF: ${dcf.dcfNumber}\nEmp: ${req.employeeName} (${req.empNo})\nStatus: ${dcf.allCleared ? '100% CLEARED' : 'PENDING'}\nDate: ${dcf.clearedDate || dcf.generatedDate}\nQatar Labour Law Clearance`;
    qrDataUrl = await QRCode.toDataURL(payload, { width: 140, margin: 1 });
  } catch (err) {
    console.error('QR error', err);
  }

  const departments: DCFDepartment[] = ['Site', 'Store/Assets', 'IT', 'Accounts', 'HR'];

  const rowsHTML = departments.map((dept, index) => {
    const row = dcf.rows[dept];
    const isCleared = row?.status === 'Cleared';
    const isHold = row?.status === 'Hold';
    const statusColor = isCleared ? '#166534' : isHold ? '#991b1b' : '#854d0e';
    const statusBg = isCleared ? '#f0fdf4' : isHold ? '#fef2f2' : '#fefce8';
    const statusBorder = isCleared ? '#bbf7d0' : isHold ? '#fecaca' : '#fef08a';

    const checklistHTML = row?.checklist && row.checklist.length > 0 ? `
      <ul style="list-style: none; padding: 0; margin-top: 4px; font-size: 7.5pt; color: #475569;">
        ${row.checklist.map(item => `
          <li style="margin-bottom: 2px; display: flex; align-items: center;">
            <span style="display: inline-block; width: 12px; height: 12px; border: 1px solid ${item.checked ? '#16a34a' : '#94a3b8'}; background: ${item.checked ? '#16a34a' : '#ffffff'}; color: #fff; font-size: 8px; text-align: center; line-height: 10px; margin-right: 5px; border-radius: 2px;">
              ${item.checked ? '✓' : ''}
            </span>
            <span style="${item.checked ? 'color: #0f172a;' : 'color: #64748b;'}">${item.label}</span>
          </li>
        `).join('')}
      </ul>
    ` : '';

    return `
      <tr>
        <td style="text-align: center; font-weight: 700; background: #f8fafc; width: 35px; border: 1px solid #cbd5e1;">
          ${index + 1}
        </td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 10px; width: 200px;">
          <div style="font-weight: 700; color: #0f172a; font-size: 9.5pt;">${row?.departmentLabel || dept}</div>
          <div style="font-size: 8pt; color: #64748b;">${dept === 'Site' ? 'Operations & Tools' : dept === 'Store/Assets' ? 'Vehicles & Machinery' : dept === 'IT' ? 'Accounts & Hardware' : dept === 'Accounts' ? 'Loans & Advances' : 'Exit Visa & Insurance'}</div>
          ${checklistHTML}
        </td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 10px; text-align: center; width: 95px;">
          <span style="display: inline-block; padding: 4px 8px; border-radius: 4px; font-weight: 800; font-size: 8.5pt; color: ${statusColor}; background: ${statusBg}; border: 1px solid ${statusBorder};">
            ${isCleared ? '✓ CLEARED' : isHold ? '⚠ ON HOLD' : 'PENDING'}
          </span>
          <div style="font-size: 7.5pt; color: #64748b; margin-top: 4px;">
            ${row?.date ? formatSeparationDate(row.date) : 'Awaiting'}
          </div>
        </td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 10px; font-size: 8.5pt; color: #334155;">
          <div>${row?.remarks || 'No specific remarks recorded.'}</div>
        </td>
        <td style="border: 1px solid #cbd5e1; padding: 8px 10px; width: 140px; text-align: center; background: #fafafa;">
          ${isCleared ? `
            <img src="${OFFICIAL_HR_SIGNATURE_URL}" style="max-height: 28px; max-width: 90px; object-fit: contain; margin-bottom: 2px;" alt="Signature">
          ` : `
            <div style="height: 28px; border-bottom: 1px dashed #cbd5e1; margin-bottom: 2px;"></div>
          `}
          <div style="font-weight: 700; font-size: 8.5pt; color: #0f172a;">${row?.signatoryName || 'Pending Signatory'}</div>
          <div style="font-size: 7pt; color: #64748b;">${row?.signatoryRole || dept + ' Representative'}</div>
        </td>
      </tr>
    `;
  }).join('');

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${dcf.dcfNumber} - Departmental Clearance Form</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 10mm 12mm 12mm 12mm;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, Roboto, Helvetica, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 9.5pt;
      line-height: 1.45;
    }
    .page-container {
      width: 100%;
      max-width: 820px;
      margin: 0 auto;
    }
    .header-table {
      width: 100%;
      border-bottom: 2.5px solid #0284c7;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .brand-title {
      font-size: 16pt;
      font-weight: 800;
      color: #0f172a;
    }
    .doc-badge {
      background: #0284c7;
      color: #ffffff;
      padding: 6px 14px;
      border-radius: 6px;
      text-align: center;
      display: inline-block;
      font-weight: 800;
      font-size: 11pt;
      letter-spacing: 0.5px;
    }
    .emp-meta-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
      font-size: 9pt;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
    }
    .emp-meta-table td {
      padding: 5px 8px;
      border: 1px solid #cbd5e1;
    }
    .emp-meta-table td.lbl {
      font-weight: 600;
      color: #475569;
      width: 18%;
      background: #f1f5f9;
    }
    .emp-meta-table td.val {
      font-weight: 700;
      color: #0f172a;
      width: 32%;
    }
    .dcf-grid {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 16px;
    }
    .dcf-grid th {
      background: #0f172a;
      color: #ffffff;
      padding: 8px 10px;
      font-size: 8.5pt;
      text-transform: uppercase;
      font-weight: 700;
      border: 1px solid #0f172a;
    }
    .verdict-box {
      border: 2px solid ${dcf.allCleared ? '#16a34a' : '#ea580c'};
      background: ${dcf.allCleared ? '#f0fdf4' : '#fff7ed'};
      border-radius: 8px;
      padding: 10px 14px;
      margin-bottom: 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .final-signatures {
      width: 100%;
      border-collapse: collapse;
      page-break-inside: avoid;
    }
    .final-signatures td {
      width: 33.33%;
      padding: 10px 12px;
      border: 1px solid #cbd5e1;
      vertical-align: top;
      background: #ffffff;
    }
    .footer-bar {
      margin-top: 14px;
      padding-top: 8px;
      border-top: 1px solid #cbd5e1;
      display: flex;
      justify-content: space-between;
      font-size: 7.5pt;
      color: #64748b;
    }
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  </style>
</head>
<body>
  <div class="page-container">
    
    <!-- Header -->
    <table class="header-table">
      <tr>
        <td style="width: 65px; vertical-align: middle;">
          <img src="${logoUrl}" alt="Logo" style="width: 55px; height: 55px; object-fit: contain;">
        </td>
        <td style="vertical-align: middle; padding-left: 10px;">
          <div class="brand-title">${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}</div>
          <div style="font-size: 8.5pt; color: #64748b;">Human Resources & Administration Division • Head Office Doha, Qatar</div>
        </td>
        <td style="vertical-align: middle; text-align: right;">
          <div class="doc-badge">DEPARTMENTAL CLEARANCE FORM (DCF)</div>
          <div style="font-size: 8.5pt; font-family: monospace; font-weight: 700; color: #0284c7; margin-top: 3px;">
            ${dcf.dcfNumber}
          </div>
        </td>
      </tr>
    </table>

    <!-- Employee Information Grid -->
    <table class="emp-meta-table">
      <tr>
        <td class="lbl">Employee Name:</td>
        <td class="val">${req.employeeName}</td>
        <td class="lbl">Employee No:</td>
        <td class="val" style="font-family: monospace;">${req.empNo}</td>
      </tr>
      <tr>
        <td class="lbl">Qatar ID (QID):</td>
        <td class="val" style="font-family: monospace;">${req.qid}</td>
        <td class="lbl">Designation:</td>
        <td class="val">${req.designation}</td>
      </tr>
      <tr>
        <td class="lbl">Department / Project:</td>
        <td class="val">${req.project || req.department}</td>
        <td class="lbl">Exit Type:</td>
        <td class="val" style="color: ${req.requestType === 'Resignation' ? '#0369a1' : '#b91c1c'};">${req.requestType}</td>
      </tr>
      <tr>
        <td class="lbl">Date of Joining:</td>
        <td class="val">${formatSeparationDate(req.doj)}</td>
        <td class="lbl">Last Working Day:</td>
        <td class="val" style="color: #b91c1c;">${formatSeparationDate(dcf.lastWorkingDay)}</td>
      </tr>
    </table>

    <!-- Department Sign-Off Grid -->
    <table class="dcf-grid">
      <thead>
        <tr>
          <th style="width: 35px;">#</th>
          <th>Department & Required Handover Items</th>
          <th style="width: 95px;">Sign-Off Status</th>
          <th>Remarks / Ledger Clearance Reference</th>
          <th style="width: 140px;">Signatory & Role</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHTML}
      </tbody>
    </table>

    <!-- Overall Clearance Verdict -->
    <div class="verdict-box">
      <div>
        <div style="font-weight: 800; font-size: 11pt; color: ${dcf.allCleared ? '#166534' : '#c2410c'};">
          ${dcf.allCleared ? '✓ ALL 5 DEPARTMENTS FULLY CLEARED & SIGNED OFF' : '⚠ CLEARANCE INCOMPLETE - PENDING DEPARTMENTS'}
        </div>
        <div style="font-size: 8.5pt; color: #475569; margin-top: 3px;">
          ${dcf.allCleared 
            ? `Clearance successfully confirmed on ${formatSeparationDate(dcf.clearedDate || dcf.generatedDate)}. Final Settlement (Gratuity, Leave, Salary) is UNLOCKED for disbursement.` 
            : 'Final Settlement and exit travel tickets remain strictly LOCKED until all 5 department sign-offs are completed.'}
        </div>
      </div>
      ${qrDataUrl ? `
        <div style="text-align: center; margin-left: 15px;">
          <img src="${qrDataUrl}" alt="DCF QR" style="width: 58px; height: 58px;">
          <div style="font-size: 6.5pt; color: #64748b; font-family: monospace;">AUDIT VERIFIED</div>
        </div>
      ` : ''}
    </div>

    <!-- Final Approval Signatures -->
    <table class="final-signatures">
      <tr>
        <td>
          <div style="font-size: 7.5pt; text-transform: uppercase; font-weight: 700; color: #64748b;">Employee Acknowledgment</div>
          <div style="height: 38px; border-bottom: 1px dashed #cbd5e1; margin-bottom: 3px;"></div>
          <div style="font-weight: 700; font-size: 8.5pt;">${req.employeeName}</div>
          <div style="font-size: 7.5pt; color: #64748b;">Departing Employee</div>
        </td>
        <td>
          <div style="font-size: 7.5pt; text-transform: uppercase; font-weight: 700; color: #64748b;">HR Manager Clearance Verification</div>
          <div style="height: 38px; display: flex; align-items: center; justify-content: center; margin-bottom: 3px;">
            <img src="${OFFICIAL_HR_SIGNATURE_URL}" style="max-height: 34px; max-width: 100px; object-fit: contain;" alt="HR Signature">
          </div>
          <div style="font-weight: 700; font-size: 8.5pt;">Authorized Signatory</div>
          <div style="font-size: 7.5pt; color: #64748b;">HR & Administration Manager</div>
        </td>
        <td>
          <div style="font-size: 7.5pt; text-transform: uppercase; font-weight: 700; color: #64748b;">General Manager Settlement Authorization</div>
          <div style="height: 38px; display: flex; align-items: center; justify-content: center; position: relative; margin-bottom: 3px;">
            <img src="${OFFICIAL_GM_SIGNATURE_URL}" style="max-height: 34px; max-width: 100px; object-fit: contain;" alt="GM Signature">
            <img src="${OFFICIAL_SEAL_IMG_URL}" style="position: absolute; right: 0; width: 45px; height: 45px; opacity: 0.6;" alt="Seal">
          </div>
          <div style="font-weight: 700; font-size: 8.5pt;">General Manager</div>
          <div style="font-size: 7.5pt; color: #64748b;">General Manager</div>
        </td>
      </tr>
    </table>

    <div class="footer-bar">
      <div>DCF Ref: ${dcf.dcfNumber} | Generated: ${formatSeparationDate(dcf.generatedDate)}</div>
      <div>${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} Internal Governance • Qatar Labour Law Compliance Form</div>
    </div>

  </div>
</body>
</html>
  `;
}

/**
 * Generate Printable HTML for Final Settlement Voucher (Article 54 & 79)
 */
export async function generateSeparationSettlementHTML(
  req: SeparationRequest,
  company?: CompanyProfile | null
): Promise<string> {
  const settlement = req.settlement;
  if (!settlement) return '<p>No settlement computed for this request.</p>';

  const logoUrl = COMPANY_LOGO_DATA_URL || COMPANY_LOGO_URL;

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>${req.refNo} - Final Settlement Voucher</title>
  <style>
    @page { size: A4 portrait; margin: 12mm 15mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Segoe UI', -apple-system, sans-serif; color: #0f172a; font-size: 9.5pt; }
    .page-container { width: 100%; max-width: 800px; margin: 0 auto; }
    .header-table { width: 100%; border-bottom: 2.5px solid #059669; padding-bottom: 10px; margin-bottom: 14px; }
    .meta-box { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; margin-bottom: 16px; }
    .settlement-table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    .settlement-table td, .settlement-table th { padding: 6px 10px; border: 1px solid #cbd5e1; font-size: 9pt; }
    .settlement-table th { background: #0f172a; color: #ffffff; text-align: left; }
    .total-row { background: #f0fdf4; font-weight: 800; font-size: 11pt; color: #166534; }
  </style>
</head>
<body>
  <div class="page-container">
    <table class="header-table">
      <tr>
        <td style="width: 60px;"><img src="${logoUrl}" style="width: 50px; height: 50px;" alt="Logo"></td>
        <td style="padding-left: 10px;">
          <h1 style="font-size: 14pt; color: #0f172a;">${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}</h1>
          <p style="font-size: 8.5pt; color: #64748b;">FINAL SETTLEMENT STATEMENT & END OF SERVICE GRATUITY VOUCHER</p>
        </td>
        <td style="text-align: right;">
          <div style="font-family: monospace; font-size: 9.5pt; font-weight: 700; color: #059669;">${req.refNo}</div>
          <div style="font-size: 8pt; color: #64748b;">Qatar Labour Law No. 14 (Articles 54 & 79)</div>
        </td>
      </tr>
    </table>

    <div class="meta-box">
      <table style="width: 100%; border-collapse: collapse; font-size: 9pt;">
        <tr>
          <td style="width: 25%; font-weight: 600; color: #64748b;">Employee Name:</td>
          <td style="width: 25%; font-weight: 700;">${req.employeeName}</td>
          <td style="width: 25%; font-weight: 600; color: #64748b;">Badge No:</td>
          <td style="width: 25%; font-weight: 700; font-family: monospace;">${req.empNo}</td>
        </tr>
        <tr>
          <td style="font-weight: 600; color: #64748b;">Qatar ID (QID):</td>
          <td style="font-weight: 700; font-family: monospace;">${req.qid}</td>
          <td style="font-weight: 600; color: #64748b;">Designation:</td>
          <td style="font-weight: 700;">${req.designation}</td>
        </tr>
        <tr>
          <td style="font-weight: 600; color: #64748b;">Date of Joining:</td>
          <td>${formatSeparationDate(req.doj)}</td>
          <td style="font-weight: 600; color: #64748b;">Last Working Day:</td>
          <td style="color: #b91c1c; font-weight: 700;">${formatSeparationDate(req.actualLastWorkingDay || req.proposedLastWorkingDay)}</td>
        </tr>
        <tr>
          <td style="font-weight: 600; color: #64748b;">Total Continuous Service:</td>
          <td style="font-weight: 700; color: #059669;">${settlement.serviceYearsFormatted} (${settlement.serviceDays} days)</td>
          <td style="font-weight: 600; color: #64748b;">Basic Salary:</td>
          <td style="font-weight: 700;">${formatQAR(settlement.basicSalary)} / month</td>
        </tr>
      </table>
    </div>

    <!-- Settlement Breakdown Table -->
    <table class="settlement-table">
      <thead>
        <tr>
          <th style="width: 40px;">#</th>
          <th>Earnings & Entitlements Description</th>
          <th style="width: 140px;">Calculation Basis</th>
          <th style="width: 130px; text-align: right;">Amount (QAR)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>1</td>
          <td><strong>End of Service Gratuity (EOSB)</strong><br><span style="font-size: 8pt; color: #64748b;">Article 54: 21 days basic salary per continuous service year</span></td>
          <td>${settlement.gratuityDays?.toFixed(2)} Days @ ${formatQAR(settlement.dailyBasicSalary)}</td>
          <td style="text-align: right; font-weight: 700;">${formatQAR(settlement.gratuityAmount)}</td>
        </tr>
        <tr>
          <td>2</td>
          <td><strong>Unutilized Annual Leave Encashment</strong><br><span style="font-size: 8pt; color: #64748b;">Article 79: Statutory leave encashment at basic salary</span></td>
          <td>${settlement.unutilizedLeaveDays} Days Balance</td>
          <td style="text-align: right; font-weight: 700;">${formatQAR(settlement.leaveSalaryAmount)}</td>
        </tr>
        <tr>
          <td>3</td>
          <td><strong>Pending Current Month Salary</strong><br><span style="font-size: 8pt; color: #64748b;">Prorated work days up to last working day</span></td>
          <td>${settlement.pendingSalaryDays} Days</td>
          <td style="text-align: right; font-weight: 700;">${formatQAR(settlement.pendingSalaryAmount)}</td>
        </tr>
        ${settlement.airTicketRepatriation > 0 ? `
          <tr>
            <td>4</td>
            <td><strong>Repatriation Air Ticket Allowance</strong><br><span style="font-size: 8pt; color: #64748b;">Flight ticket to home country as per employment contract</span></td>
            <td>Lump-Sum Flight Fare</td>
            <td style="text-align: right; font-weight: 700;">${formatQAR(settlement.airTicketRepatriation)}</td>
          </tr>
        ` : ''}
        ${settlement.noticePeriodPay > 0 ? `
          <tr>
            <td>5</td>
            <td><strong>Notice Period Compensation Pay</strong></td>
            <td>Contractual Notice Pay</td>
            <td style="text-align: right; font-weight: 700;">${formatQAR(settlement.noticePeriodPay)}</td>
          </tr>
        ` : ''}
        <tr style="background: #f8fafc; font-weight: 700;">
          <td colspan="3" style="text-align: right;">TOTAL GROSS SETTLEMENT EARNINGS:</td>
          <td style="text-align: right; color: #0284c7;">${formatQAR(settlement.totalGrossSettlement)}</td>
        </tr>
      </tbody>
    </table>

    <!-- Deductions Table -->
    <table class="settlement-table">
      <thead>
        <tr>
          <th style="width: 40px; background: #991b1b;">#</th>
          <th style="background: #991b1b;">Deductions & Recoveries Description</th>
          <th style="width: 140px; background: #991b1b;">Ledger Reference</th>
          <th style="width: 130px; text-align: right; background: #991b1b;">Amount (QAR)</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>1</td>
          <td>Staff Personal Loans & Salary Advances</td>
          <td>Accounts Ledger</td>
          <td style="text-align: right; color: #991b1b;">${formatQAR(settlement.deductionsLoan + settlement.deductionsAdvance)}</td>
        </tr>
        <tr>
          <td>2</td>
          <td>Store/Asset Loss, Vehicle Damage or Penalty Recoveries</td>
          <td>Store Sign-Off</td>
          <td style="text-align: right; color: #991b1b;">${formatQAR(settlement.deductionsAssetDamage)}</td>
        </tr>
        <tr style="background: #fef2f2; font-weight: 700;">
          <td colspan="3" style="text-align: right;">TOTAL DEDUCTIONS:</td>
          <td style="text-align: right; color: #991b1b;">- ${formatQAR(settlement.totalDeductions)}</td>
        </tr>
        <tr class="total-row">
          <td colspan="3" style="text-align: right; font-size: 11pt;">FINAL NET PAYABLE TO EMPLOYEE:</td>
          <td style="text-align: right; font-size: 12pt;">${formatQAR(settlement.netPayable)}</td>
        </tr>
      </tbody>
    </table>

    <div style="background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px; margin-bottom: 20px; font-size: 8.5pt;">
      <strong>Payment & Disbursement Governance:</strong><br>
      Disbursement Method: <strong>${settlement.disbursementMethod || 'WPS Bank Transfer'}</strong> | Reference: <strong>${settlement.paymentReference || 'Pending Authorization'}</strong><br>
      Status: <span style="font-weight: 800; color: ${(settlement.isPaid || settlement.settlementStatus === 'Disbursed') ? '#16a34a' : '#ea580c'};">${(settlement.isPaid || settlement.settlementStatus === 'Disbursed') ? 'PAID (DISBURSED)' : settlement.settlementStatus}</span>
      ${(settlement.paidDate || settlement.disbursedDate) ? ` • Paid on ${formatSeparationDate(settlement.paidDate || settlement.disbursedDate)} by ${settlement.paidBy || settlement.disbursedBy || 'HR / Accounts'}` : ''}
    </div>

    <!-- Signatures -->
    <table style="width: 100%; border-collapse: collapse; font-size: 8.5pt;">
      <tr>
        <td style="width: 25%; padding: 8px; border: 1px solid #cbd5e1; text-align: center;">
          <div style="color: #64748b; font-size: 7.5pt; text-transform: uppercase;">Prepared By (HR)</div>
          <div style="height: 35px; display: flex; align-items: center; justify-content: center;">
            <img src="${OFFICIAL_HR_SIGNATURE_URL}" style="max-height: 28px;" alt="HR">
          </div>
          <strong>Authorized Signatory</strong>
        </td>
        <td style="width: 25%; padding: 8px; border: 1px solid #cbd5e1; text-align: center;">
          <div style="color: #64748b; font-size: 7.5pt; text-transform: uppercase;">Audited (Accounts)</div>
          <div style="height: 35px; border-bottom: 1px dashed #cbd5e1;"></div>
          <strong>Accounts & Finance</strong>
        </td>
        <td style="width: 25%; padding: 8px; border: 1px solid #cbd5e1; text-align: center;">
          <div style="color: #64748b; font-size: 7.5pt; text-transform: uppercase;">Approved (GM)</div>
          <div style="height: 35px; display: flex; align-items: center; justify-content: center;">
            <img src="${OFFICIAL_GM_SIGNATURE_URL}" style="max-height: 28px;" alt="GM">
          </div>
          <strong>General Manager</strong>
        </td>
        <td style="width: 25%; padding: 8px; border: 1px solid #cbd5e1; text-align: center;">
          <div style="color: #64748b; font-size: 7.5pt; text-transform: uppercase;">Received & Discharged</div>
          <div style="height: 35px; border-bottom: 1px dashed #cbd5e1;"></div>
          <strong>${req.employeeName}</strong>
        </td>
      </tr>
    </table>

  </div>
</body>
</html>
  `;
}

/**
 * Universal print helper via hidden iframe
 */
export async function printHTMLDocument(htmlContent: string): Promise<void> {
  return new Promise((resolve) => {
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      resolve();
      return;
    }

    doc.open();
    doc.write(htmlContent);
    doc.close();

    iframe.onload = () => {
      setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch (e) {
          console.error('Print iframe error', e);
        }
        setTimeout(() => {
          try {
            document.body.removeChild(iframe);
          } catch (err) {}
          resolve();
        }, 1000);
      }, 300);
    };
  });
}
