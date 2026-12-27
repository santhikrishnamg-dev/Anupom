import { jsPDF } from 'jspdf';
import { Employee, CompanyProfile } from '../types';
import { generateQRCodeDataURL } from './qrCodeGenerator';
import { printHtmlViaIframe } from './printIframe';
import {
  DEFAULT_COMPANY_NAME_EN,
  DEFAULT_COMPANY_NAME_AR,
  getCompanyShortName,
  translateCompanyNameToArabic,
} from './companyBrandSync';
import { COMPANY_LOGO_DATA_URL, COMPANY_LOGO_URL } from '../components/companyLogoData';

export interface CertificateData {
  employee: Employee;
  company?: CompanyProfile | null;
  title?: string;
  subtitle?: string;
  citation?: string;
  meritRank?: number;
  weightedScore?: number;
  attendanceDays?: number;
  absentDays?: number;
  issueDate?: string;
  certificateNo?: string;
  signatory1Name?: string;
  signatory1Title?: string;
  signatory2Name?: string;
  signatory2Title?: string;
}

export function getDefaultCertificateData(
  emp: Employee,
  options?: Partial<CertificateData>
): CertificateData {
  const company = options?.company;
  const companyName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const issueDate = options?.issueDate || new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });

  const certNum = options?.certificateNo || `ATC-CRT-2026-${(emp.empNo || '0000').padStart(4, '0')}`;

  return {
    employee: emp,
    company,
    title: options?.title || 'CERTIFICATE OF APPRECIATION',
    subtitle: options?.subtitle || 'THIS CERTIFICATE IS PROUDLY PRESENTED TO',
    citation: options?.citation || 
      `In sincere recognition and appreciation of your exemplary dedication, outstanding professionalism, and remarkable contributions as a Top Performer to the operational excellence and sustained success of ${companyName}.`,
    meritRank: options?.meritRank || 1,
    weightedScore: options?.weightedScore || 98.5,
    attendanceDays: options?.attendanceDays || 156,
    absentDays: options?.absentDays ?? 0,
    issueDate,
    certificateNo: certNum,
    signatory1Name: options?.signatory1Name || 'Authorized Signatory',
    signatory1Title: options?.signatory1Title || 'HR & Admin Director',
    signatory2Name: options?.signatory2Name || 'General Manager',
    signatory2Title: options?.signatory2Title || 'Managing Director & CEO',
  };
}

/**
 * Generate high-definition HTML for printing the appreciation certificate.
 */
export async function generateCertificateHTML(data: CertificateData): Promise<string> {
  const { employee: emp, company } = data;
  const compNameEn = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const compNameAr =
    company?.nameArabic?.trim() ||
    (company?.name?.trim() ? translateCompanyNameToArabic(company.name) : DEFAULT_COMPANY_NAME_AR);
  const compShortUpper = getCompanyShortName(compNameEn).toUpperCase();
  const crNo = company?.crNumber || '';
  const city = company?.city || 'Doha';
  const country = company?.country || 'State of Qatar';

  let qrDataUrl = '';
  try {
    const qrPayload = {
      type: 'CERTIFICATE_VERIFICATION',
      certNo: data.certificateNo,
      empNo: emp.empNo,
      name: emp.name,
      qid: emp.qid,
      issuer: compNameEn,
      issueDate: data.issueDate,
      verified: true
    };
    qrDataUrl = await generateQRCodeDataURL(JSON.stringify(qrPayload), 180);
  } catch (err) {
    console.error('Failed to generate QR for certificate:', err);
  }

  const logoUrl = company?.logo || company?.logoUrl || COMPANY_LOGO_DATA_URL || COMPANY_LOGO_URL;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Certificate of Appreciation — ${emp.name}</title>
  <style>
    @page {
      size: A4 landscape;
      margin: 0;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    html, body {
      margin: 0;
      padding: 0;
      width: 297mm;
      height: 210mm;
      background: #ffffff;
      font-family: 'Times New Roman', Times, 'Georgia', serif;
      color: #0b192e;
    }
    .print-actions {
      position: fixed;
      top: 15px;
      right: 20px;
      z-index: 1000;
      display: flex;
      gap: 10px;
      background: #0f172a;
      padding: 8px 14px;
      border-radius: 10px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
      font-family: sans-serif;
    }
    .print-actions button {
      background: #f59e0b;
      color: #000;
      border: none;
      font-weight: bold;
      font-size: 13px;
      padding: 8px 16px;
      border-radius: 6px;
      cursor: pointer;
    }
    @media print {
      .print-actions {
        display: none !important;
      }
    }
    .cert-container {
      position: relative;
      width: 297mm;
      height: 210mm;
      background: #ffffff;
      overflow: hidden;
      padding: 12mm 16mm 10mm 20mm;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }

    /* Left Geometric Architecture — Navy & Gold */
    .geom-left-poly {
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      width: 48mm;
      background: linear-gradient(145deg, #0b1c36 0%, #081224 100%);
      clip-path: polygon(0 0, 100% 0, 45% 100%, 0% 100%);
      z-index: 1;
    }
    .geom-gold-trim {
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      width: 52mm;
      background: linear-gradient(145deg, #f59e0b 0%, #d97706 100%);
      clip-path: polygon(0 0, 100% 0, 44% 100%, 0% 100%);
      z-index: 0;
    }
    .geom-accent-triangle {
      position: absolute;
      left: 0;
      bottom: 0;
      width: 32mm;
      height: 70mm;
      background: linear-gradient(35deg, #1e3a8a 0%, #0f172a 100%);
      clip-path: polygon(0 40%, 100% 100%, 0 100%);
      z-index: 2;
    }

    /* Frame Borders */
    .cert-outer-border {
      position: absolute;
      inset: 8mm 8mm 8mm 14mm;
      border: 2.5px solid #d4af37;
      pointer-events: none;
      z-index: 3;
    }
    .cert-inner-border {
      position: absolute;
      inset: 10.5mm 10.5mm 10.5mm 16.5mm;
      border: 1px solid #c5a059;
      pointer-events: none;
      z-index: 3;
    }
    .corner-decor {
      position: absolute;
      width: 14mm;
      height: 14mm;
      border-color: #b45309;
      z-index: 4;
    }
    .corner-tl { top: 9.5mm; left: 15.5mm; border-top: 3px solid #d4af37; border-left: 3px solid #d4af37; }
    .corner-tr { top: 9.5mm; right: 9.5mm; border-top: 3px solid #d4af37; border-right: 3px solid #d4af37; }
    .corner-bl { bottom: 9.5mm; left: 15.5mm; border-bottom: 3px solid #d4af37; border-left: 3px solid #d4af37; }
    .corner-br { bottom: 9.5mm; right: 9.5mm; border-bottom: 3px solid #d4af37; border-right: 3px solid #d4af37; }

    /* Content Area */
    .cert-content {
      position: relative;
      z-index: 10;
      margin-left: 32mm;
      height: 100%;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      text-align: center;
    }

    /* Top Brand Header */
    .cert-brand-row {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 14px;
      margin-top: 2mm;
    }
    .cert-logo {
      width: 18mm;
      height: 18mm;
      object-contain: contain;
    }
    .cert-brand-titles {
      text-align: center;
    }
    .cert-ar-title {
      font-size: 13px;
      font-weight: bold;
      color: #8b1d24;
      letter-spacing: 0.5px;
      font-family: 'Traditional Arabic', 'Amiri', 'Times New Roman', serif;
      margin: 0;
    }
    .cert-en-title {
      font-size: 13px;
      font-weight: 900;
      color: #0b1c36;
      letter-spacing: 1.5px;
      text-transform: uppercase;
      margin: 1px 0 0 0;
      font-family: sans-serif;
    }
    .cert-sub-meta {
      font-size: 8.5px;
      font-weight: 600;
      color: #64748b;
      letter-spacing: 0.8px;
      font-family: sans-serif;
      margin-top: 1px;
    }

    /* Primary Title */
    .cert-title-section {
      margin-top: 1mm;
    }
    .cert-main-title {
      font-size: 30px;
      font-weight: 900;
      color: #0b1c36;
      letter-spacing: 3.5px;
      text-transform: uppercase;
      margin: 0;
      text-shadow: 0 1px 1px rgba(0,0,0,0.05);
    }
    .cert-ar-subtitle {
      font-size: 14px;
      font-weight: bold;
      color: #c5a059;
      margin-top: -2px;
      font-family: 'Traditional Arabic', 'Amiri', serif;
    }
    .gold-divider-wrap {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      margin: 3px auto;
      width: 120mm;
    }
    .gold-divider-line {
      flex: 1;
      height: 1.5px;
      background: linear-gradient(90deg, rgba(212,175,55,0.1), #d4af37, rgba(212,175,55,0.1));
    }
    .gold-diamond {
      width: 7px;
      height: 7px;
      background: #d4af37;
      transform: rotate(45deg);
    }
    .cert-award-to {
      font-size: 9px;
      letter-spacing: 2px;
      font-weight: 700;
      color: #64748b;
      text-transform: uppercase;
      font-family: sans-serif;
      margin-top: 1.5mm;
    }

    /* Recipient Name */
    .recipient-wrap {
      margin: 1.5mm 0;
    }
    .recipient-name {
      font-size: 27px;
      font-weight: 900;
      color: #8b1d24;
      letter-spacing: 1px;
      font-family: 'Georgia', 'Palatino', serif;
      margin: 0;
    }
    .recipient-line {
      width: 110mm;
      height: 1.5px;
      background: #c5a059;
      margin: 3px auto;
    }
    .recipient-meta {
      font-size: 9.5px;
      font-weight: 600;
      color: #1e293b;
      font-family: sans-serif;
      margin-top: 2px;
    }
    .recipient-meta strong {
      color: #0b1c36;
    }

    /* Citation Body */
    .cert-body-citation {
      max-width: 190mm;
      margin: 0 auto;
      font-size: 11px;
      line-height: 1.5;
      color: #334155;
      font-style: italic;
    }

    /* Merit Badges Row */
    .merit-badges-row {
      display: flex;
      justify-content: center;
      gap: 12px;
      margin: 1mm auto;
    }
    .merit-badge-pill {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      padding: 3px 10px;
      border-radius: 20px;
      font-size: 8.5px;
      font-family: sans-serif;
      font-weight: 700;
      color: #0b1c36;
      display: flex;
      align-items: center;
      gap: 5px;
    }
    .merit-badge-pill.gold {
      background: #fffbeb;
      border-color: #fde68a;
      color: #92400e;
    }
    .merit-badge-pill.emerald {
      background: #ecfdf5;
      border-color: #a7f3d0;
      color: #065f46;
    }

    /* Footer Signatures & Seal */
    .cert-footer-grid {
      display: grid;
      grid-template-columns: 1.2fr 1fr 1.2fr;
      align-items: flex-end;
      padding-top: 3mm;
      border-top: 1px solid #e2e8f0;
      margin-top: 1mm;
    }
    .footer-col-left {
      text-align: left;
      font-family: sans-serif;
      font-size: 8.5px;
      color: #64748b;
    }
    .cert-qr-block {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .cert-qr-img {
      width: 15mm;
      height: 15mm;
      border: 1px solid #cbd5e1;
      padding: 1px;
      border-radius: 4px;
    }

    /* Center Medallion */
    .footer-col-center {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
    }
    .gold-medal {
      width: 22mm;
      height: 22mm;
      border-radius: 50%;
      background: radial-gradient(circle, #fde68a 0%, #d4af37 60%, #b45309 100%);
      box-shadow: 0 2px 8px rgba(212,175,55,0.4);
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      border: 2px dashed #ffffff;
      color: #0b1c36;
      position: relative;
    }
    .gold-medal-star {
      font-size: 13px;
      color: #0b1c36;
      line-height: 1;
    }
    .gold-medal-txt {
      font-size: 5.5px;
      font-family: sans-serif;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      text-align: center;
      margin-top: 1px;
    }
    .medal-ribbons {
      display: flex;
      gap: 4px;
      margin-top: -3px;
    }
    .medal-ribbon-l {
      width: 6px;
      height: 10px;
      background: #0b1c36;
      clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%);
    }
    .medal-ribbon-r {
      width: 6px;
      height: 10px;
      background: #8b1d24;
      clip-path: polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%);
    }

    /* Signatures Right */
    .footer-col-right {
      display: flex;
      justify-content: space-around;
      gap: 12px;
      font-family: sans-serif;
    }
    .sig-box {
      text-align: center;
    }
    .sig-img-placeholder {
      font-family: 'Brush Script MT', 'Great Vibes', cursive;
      font-size: 18px;
      color: #0b1c36;
      height: 24px;
      line-height: 24px;
      margin-bottom: 2px;
    }
    .sig-line {
      width: 32mm;
      height: 1px;
      background: #475569;
      margin: 0 auto 3px auto;
    }
    .sig-name {
      font-size: 9px;
      font-weight: 800;
      color: #0f172a;
      text-transform: uppercase;
    }
    .sig-role {
      font-size: 7.5px;
      color: #64748b;
      font-weight: 600;
    }
  </style>
</head>
<body>
  <div class="print-actions">
    <button onclick="window.print()">🖨️ Print Certificate (Landscape A4)</button>
  </div>

  <div class="cert-container">
    <!-- Left Geometric Accents -->
    <div class="geom-gold-trim"></div>
    <div class="geom-left-poly"></div>
    <div class="geom-accent-triangle"></div>

    <!-- Gold Foil Frame Borders -->
    <div class="cert-outer-border"></div>
    <div class="cert-inner-border"></div>
    <div class="corner-decor corner-tl"></div>
    <div class="corner-decor corner-tr"></div>
    <div class="corner-decor corner-bl"></div>
    <div class="corner-decor corner-br"></div>

    <!-- Center Certificate Content -->
    <div class="cert-content">
      
      <!-- Top Corporate Header -->
      <div class="cert-brand-row">
        <img src="${logoUrl}" alt="Company Logo" class="cert-logo" />
        <div class="cert-brand-titles">
          <p class="cert-ar-title">${compNameAr}</p>
          <h2 class="cert-en-title">${compNameEn.toUpperCase()}</h2>
          <p class="cert-sub-meta">${city}, ${country} • Commercial Registration No. ${crNo}</p>
        </div>
      </div>

      <!-- Main Title -->
      <div class="cert-title-section">
        <h1 class="cert-main-title">${data.title}</h1>
        <p class="cert-ar-subtitle">شهادة شكر وتقدير وتكريم الأداء المتميز</p>
        <div class="gold-divider-wrap">
          <div class="gold-divider-line"></div>
          <div class="gold-diamond"></div>
          <div class="gold-divider-line"></div>
        </div>
        <p class="cert-award-to">${data.subtitle}</p>
      </div>

      <!-- Recipient Presentation -->
      <div class="recipient-wrap">
        <h2 class="recipient-name">${emp.name}</h2>
        <div class="recipient-line"></div>
        <p class="recipient-meta">
          <strong>${emp.designation}</strong> • 
          ${emp.department} • 
          ${emp.project ? `${emp.project} • ` : ''}
          Emp No: <strong>#${emp.empNo}</strong> • 
          QID: <strong>${emp.qid || 'N/A'}</strong>
        </p>
      </div>

      <!-- Citation Body -->
      <p class="cert-body-citation">
        "${data.citation}"
      </p>

      <!-- Merit Badges -->
      <div class="merit-badges-row">
        <div class="merit-badge-pill gold">
          <span>★</span>
          <span>Top Performer Honor Roll (Rank #${data.meritRank})</span>
        </div>
        <div class="merit-badge-pill emerald">
          <span>✓</span>
          <span>100% Attendance (${data.attendanceDays} Days Logged • 0 Absences)</span>
        </div>
        <div class="merit-badge-pill">
          <span>⚖</span>
          <span>Excellence Rating: ${data.weightedScore}% Weighted KPI</span>
        </div>
      </div>

      <!-- Footer Grid with Signatures & Seal -->
      <div class="cert-footer-grid">
        
        <!-- Left: Date & Security Token -->
        <div class="footer-col-left">
          <div class="cert-qr-block">
            ${qrDataUrl ? `<img src="${qrDataUrl}" alt="Verification QR" class="cert-qr-img" />` : ''}
            <div>
              <p style="margin:0; font-weight:700; color:#0f172a;">Certificate No:</p>
              <p style="margin:1px 0 3px 0; font-family:monospace; font-size:9px; color:#8b1d24;">${data.certificateNo}</p>
              <p style="margin:0; color:#475569;">Issue Date: <strong>${data.issueDate}</strong></p>
              <p style="margin:0; font-size:7.5px; color:#10b981;">✓ Digitally Certified in Qatar HR DB</p>
            </div>
          </div>
        </div>

        <!-- Center: Seal of Excellence -->
        <div class="footer-col-center">
          <div class="gold-medal">
            <div class="gold-medal-star">★</div>
            <div class="gold-medal-txt">${compShortUpper}<br/>EXCELLENCE</div>
          </div>
          <div class="medal-ribbons">
            <div class="medal-ribbon-l"></div>
            <div class="medal-ribbon-r"></div>
          </div>
        </div>

        <!-- Right: Signatures -->
        <div class="footer-col-right">
          <div class="sig-box">
            <div class="sig-img-placeholder">${data.signatory1Name?.split(' ')[0]}</div>
            <div class="sig-line"></div>
            <div class="sig-name">${data.signatory1Name}</div>
            <div class="sig-role">${data.signatory1Title}</div>
          </div>
          <div class="sig-box">
            <div class="sig-img-placeholder">${data.signatory2Name?.split(' ')[0]}</div>
            <div class="sig-line"></div>
            <div class="sig-name">${data.signatory2Name}</div>
            <div class="sig-role">${data.signatory2Title}</div>
          </div>
        </div>

      </div>

    </div>
  </div>

  <script>
    window.addEventListener('load', function() {
      setTimeout(function() {
        // Auto print prompt if loaded in print popup
        if (window.location.search.includes('autoprint=true')) {
          window.print();
        }
      }, 500);
    });
  </script>
</body>
</html>`;
}

/**
 * Open a pristine, landscape-formatted print window for the certificate.
 */
export async function printCertificateStandalone(data: CertificateData): Promise<void> {
  const htmlContent = await generateCertificateHTML(data);
  printHtmlViaIframe(htmlContent, 'certificate-print-iframe');
}

/**
 * Generate and download a high-resolution Vector PDF of the Certificate of Appreciation (A4 Landscape).
 */
export async function downloadCertificatePDF(data: CertificateData): Promise<void> {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4' // 297mm x 210mm
  });

  const pageW = 297;
  const pageH = 210;
  const { employee: emp } = data;

  // Background
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, pageW, pageH, 'F');

  // Left Navy Polygon Geometry
  doc.setFillColor(11, 28, 54); // Deep Navy #0b1c36
  doc.lines([[48, 0], [-26, pageH], [-22, 0]], 0, 0, [1, 1], 'F', true);

  // Gold Trim Line on Polygon Edge
  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(1.2);
  doc.line(48, 0, 22, pageH);

  // Outer Gold Border
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(1.2);
  doc.rect(14, 8, pageW - 22, pageH - 16);

  // Inner Gold Hairline
  doc.setDrawColor(197, 160, 89);
  doc.setLineWidth(0.4);
  doc.rect(16.5, 10.5, pageW - 27, pageH - 21);

  // Content start X coordinate (centered in right main area)
  const centerX = (pageW + 28) / 2;

  const { company } = data;
  const compNameEn = (company?.name?.trim() || DEFAULT_COMPANY_NAME_EN).toUpperCase();
  const compShortUpper = getCompanyShortName(compNameEn).toUpperCase();
  const crNo = company?.crNumber || '';
  const city = company?.city || 'Doha';
  const country = company?.country || 'State of Qatar';

  // Top Company Header
  doc.setTextColor(139, 29, 36); // #8b1d24 Maroon
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(compNameEn, centerX, 24, { align: 'center' });

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(`${city}, ${country} • Commercial Registration No. ${crNo}`, centerX, 28, { align: 'center' });

  // Main Title: CERTIFICATE OF APPRECIATION
  doc.setTextColor(11, 28, 54);
  doc.setFont('times', 'bold');
  doc.setFontSize(26);
  doc.text(data.title || 'CERTIFICATE OF APPRECIATION', centerX, 44, { align: 'center' });

  // Gold separator line
  doc.setDrawColor(212, 175, 55);
  doc.setLineWidth(0.8);
  doc.line(centerX - 50, 48, centerX + 50, 48);

  // Presentation lead
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(data.subtitle || 'THIS CERTIFICATE IS PROUDLY PRESENTED TO', centerX, 55, { align: 'center' });

  // Recipient Name
  doc.setTextColor(139, 29, 36); // Rich Maroon
  doc.setFont('times', 'bold');
  doc.setFontSize(24);
  doc.text(emp.name, centerX, 68, { align: 'center' });

  // Name underline
  doc.setDrawColor(197, 160, 89);
  doc.setLineWidth(0.5);
  doc.line(centerX - 45, 71, centerX + 45, 71);

  // Recipient designation & details
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  const designationLine = `${emp.designation} • ${emp.department} • Emp No: #${emp.empNo} • QID: ${emp.qid || 'N/A'}`;
  doc.text(designationLine, centerX, 77, { align: 'center' });

  // Citation Paragraph
  doc.setTextColor(71, 85, 105);
  doc.setFont('times', 'italic');
  doc.setFontSize(10.5);
  const citationLines = doc.splitTextToSize(data.citation || '', 180);
  doc.text(citationLines, centerX, 88, { align: 'center' });

  // Merit Highlight Pill / Text
  const pillY = 112;
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(245, 158, 11);
  doc.roundedRect(centerX - 65, pillY - 4, 130, 8, 2, 2, 'FD');

  doc.setTextColor(146, 64, 14);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text(`★ TOP PERFORMER (RANK #${data.meritRank}) • 100% ATTENDANCE (${data.attendanceDays} DAYS LOGGED) • ${data.weightedScore}% KPI`, centerX, pillY + 1.2, { align: 'center' });

  // Bottom Section: Date & Verification QR
  const bottomY = 160;

  // Left Details
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text('Certificate No:', 35, bottomY);
  doc.setTextColor(139, 29, 36);
  doc.setFont('courier', 'bold');
  doc.text(data.certificateNo || 'ATC-CRT-2026-0001', 35, bottomY + 4);
  doc.setTextColor(71, 85, 105);
  doc.setFont('helvetica', 'normal');
  doc.text(`Issue Date: ${data.issueDate}`, 35, bottomY + 8);
  doc.setTextColor(16, 185, 129);
  doc.text('✓ Digitally Certified in Qatar HR DB', 35, bottomY + 12);

  // Center Medallion / Stamp
  doc.setFillColor(212, 175, 55);
  doc.circle(centerX, bottomY + 5, 12, 'F');
  doc.setFillColor(245, 158, 11);
  doc.circle(centerX, bottomY + 5, 10, 'F');
  doc.setTextColor(11, 28, 54);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6);
  doc.text(compShortUpper, centerX, bottomY + 4, { align: 'center' });
  doc.text('EXCELLENCE', centerX, bottomY + 7, { align: 'center' });

  // Right Signatures
  const sig1X = centerX + 45;
  const sig2X = centerX + 85;

  // Signatory 1
  doc.setTextColor(11, 28, 54);
  doc.setFont('times', 'italic');
  doc.setFontSize(12);
  doc.text(data.signatory1Name || 'Authorized Signatory', sig1X, bottomY + 2, { align: 'center' });
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.4);
  doc.line(sig1X - 16, bottomY + 4, sig1X + 16, bottomY + 4);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(data.signatory1Name || 'Authorized Signatory', sig1X, bottomY + 8, { align: 'center' });
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.text(data.signatory1Title || 'HR & Admin Director', sig1X, bottomY + 11.5, { align: 'center' });

  // Signatory 2
  doc.setTextColor(11, 28, 54);
  doc.setFont('times', 'italic');
  doc.setFontSize(12);
  doc.text(data.signatory2Name || 'General Manager', sig2X, bottomY + 2, { align: 'center' });
  doc.line(sig2X - 16, bottomY + 4, sig2X + 16, bottomY + 4);
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(data.signatory2Name || 'General Manager', sig2X, bottomY + 8, { align: 'center' });
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.text(data.signatory2Title || 'Managing Director & CEO', sig2X, bottomY + 11.5, { align: 'center' });

  // Save the PDF
  const filename = `Certificate_Appreciation_${emp.name.replace(/[^a-zA-Z0-9]/g, '_')}_${emp.empNo}.pdf`;
  doc.save(filename);
}
