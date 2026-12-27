import jsPDF from 'jspdf';
import { Employee, CompanyProfile } from '../types';
import { getEmployeeCategory } from './categoryUtils';
import { buildEmployeeQRPayload, generateQRCodeDataURL } from './qrCodeGenerator';
import { COMPANY_LOGO_URL } from '../components/CompanyLogo';
import { printHtmlViaIframe } from './printIframe';
import { DEFAULT_COMPANY_NAME_AR, DEFAULT_COMPANY_NAME_EN, translateCompanyNameToArabic } from './companyBrandSync';

/**
 * Generates an isolated, printable HTML document for single or batch ID card printing.
 * Works 100% reliably in iframes, modal dialogs, and across all browsers.
 */
const escapeHtml = (value: unknown): string =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const sanitizeImageUrl = (url: unknown): string => {
  const raw = String(url ?? '').trim();
  if (!raw) return '';
  if (
    raw.startsWith('data:image/') ||
    raw.startsWith('https://') ||
    raw.startsWith('http://') ||
    raw.startsWith('/')
  ) {
    return raw;
  }
  return '';
};

export async function generateIDCardPrintHTML(
  employees: Employee[],
  company: CompanyProfile,
  side: 'both' | 'front' | 'back' = 'both'
): Promise<string> {
  const isBatch = employees.length > 1;
  const companyDisplayName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const companyDisplayArabic = company?.nameArabic?.trim() || (company?.name ? translateCompanyNameToArabic(company.name) : DEFAULT_COMPANY_NAME_AR);
  const companyAddress = company?.address?.trim() || ', Al Dafna, Doha, Qatar';
  const companyPhone = company?.phone?.trim() || '';
  const companyEmail = company?.email?.trim() || '';
  const companyWebsite = company?.website?.trim() || '';
  const companyCr = company?.crNumber?.trim() || 'N/A';

  // Pre-generate QR codes for all employees
  const qrMap: Record<string, string> = {};
  for (const emp of employees) {
    try {
      const payload = buildEmployeeQRPayload(emp, companyDisplayName, companyCr);
      const url = await generateQRCodeDataURL(payload, 250);
      qrMap[emp.empNo] = url;
    } catch {
      qrMap[emp.empNo] = '';
    }
  }

  const renderSingleCardFront = (emp: Employee) => {
    const cat = getEmployeeCategory(emp);
    const qrUrl = qrMap[emp.empNo];
    const payload = buildEmployeeQRPayload(emp, companyDisplayName, companyCr);
    const safeName = escapeHtml(emp.name || 'Employee');
    const safeInitials = escapeHtml((emp.name || 'EM').slice(0, 2).toUpperCase());
    const safePhoto = sanitizeImageUrl(emp.photoUrl);

    const catBg = cat === 'Management' ? '#581c87' : cat === 'Staff' ? '#1e3a8a' : '#d97706';
    const catText = '#ffffff';

    return `
    <div class="id-card-wrapper">
      <div class="id-card id-card-front">
        <!-- Top Maroon Header -->
        <div class="card-header">
          <div class="header-inner">
            <img src="${escapeHtml(company?.logo || COMPANY_LOGO_URL)}" alt="${escapeHtml(companyDisplayName)} Logo" class="card-logo" onerror="this.style.display='none'">
            <div class="company-text">
              <div class="comp-title">${escapeHtml(companyDisplayName.toUpperCase())}</div>
              <div class="comp-sub">${escapeHtml(companyDisplayArabic || 'STATE OF QATAR')}</div>
              <div class="comp-cr">C.R. No: ${escapeHtml(companyCr)} • Doha, Qatar</div>
            </div>
          </div>
          <div class="cat-badge" style="background-color: ${catBg}; color: ${catText};">
            ${escapeHtml(cat.toUpperCase())} IDENTITY BADGE
          </div>
        </div>

        <!-- Card Body -->
        <div class="card-body">
          <div class="photo-box">
            ${safePhoto ? `
              <img src="${escapeHtml(safePhoto)}" alt="${safeName}" class="emp-photo" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='flex';">
              <div class="initials" style="display:none">${safeInitials}</div>
            ` : `
              <div class="initials">${safeInitials}</div>
            `}
          </div>

          <div class="emp-names">
            <div class="emp-name">${safeName}</div>
            <div class="emp-desig">${escapeHtml(emp.designation || 'Staff')}</div>
            <div class="emp-dept">${escapeHtml(emp.department || 'Operations')}</div>
          </div>

          <div class="meta-grid">
            <div class="meta-row">
              <span class="meta-label">Emp No:</span>
              <span class="meta-val font-mono">${escapeHtml(emp.empNo)}</span>
            </div>
            <div class="meta-row">
              <span class="meta-label">Qatar ID (QID):</span>
              <span class="meta-val font-mono">${escapeHtml(emp.qid || 'N/A')}</span>
            </div>
            <div class="meta-row">
              <span class="meta-label">Project:</span>
              <span class="meta-val">${escapeHtml(emp.project || 'General Site Operations')}</span>
            </div>
            <div class="meta-row">
              <span class="meta-label">Joined / Expiry:</span>
              <span class="meta-val font-mono">${escapeHtml(emp.doj || 'N/A')} / ${escapeHtml(emp.qidExpiry || 'N/A')}</span>
            </div>
          </div>

          <div class="qr-strip">
            <div class="qr-info">
              <div class="qr-code-lbl">VALIDATION CODE</div>
              <div class="qr-hash font-mono">${escapeHtml(payload.hash)}</div>
              <div class="qr-verified">✓ DB Verifiable (Law 14/2004)</div>
            </div>
            ${qrUrl ? `<img src="${escapeHtml(qrUrl)}" alt="QR" class="qr-img">` : ''}
          </div>
        </div>

        <!-- Footer Strip -->
        <div class="card-footer">
          STATE OF QATAR • OFFICIAL WORKFORCE CREDENTIAL
        </div>
      </div>
    </div>`;
  };

  const renderSingleCardBack = (emp: Employee) => {
    return `
    <div class="id-card-wrapper">
      <div class="id-card id-card-back">
        <div class="mag-strip"></div>
        <div class="card-back-body">
          <div class="terms-block">
            <div class="terms-title">TERMS OF IDENTIFICATION BADGE</div>
            <p>1. This card is property of <strong>${escapeHtml(companyDisplayName)}</strong>.</p>
            <p>2. The cardholder must visibly display this badge on all client project sites and premises.</p>
            <p>3. If found, please return to Human Resources or drop in any Qatar Post mailbox.</p>
          </div>

          <div class="address-box">
            <div class="addr-title">${escapeHtml(companyDisplayName.toUpperCase())} HEAD OFFICE</div>
            <p>📍 ${escapeHtml(companyAddress)}</p>
            <p>📞 Phone: ${escapeHtml(companyPhone)} | ✉️ ${escapeHtml(companyEmail)}</p>
            <p>💳 Commercial Registration (CR): ${escapeHtml(companyCr)}${companyWebsite ? ` • ${escapeHtml(companyWebsite)}` : ''}</p>
          </div>

          <div class="barcode-box">
            <div class="barcode-lines">
              ${Array.from({ length: 32 }).map((_, i) => `<div class="bar ${i % 3 === 0 ? 'w-thick' : i % 5 === 0 ? 'w-med' : 'w-thin'}"></div>`).join('')}
            </div>
            <div class="barcode-num font-mono">*${escapeHtml(emp.empNo)}*</div>
          </div>

          <div class="sig-block">
            <div class="sig-left">
              <div class="sig-name">Authorized Signatory</div>
              <div class="sig-role">HR Directorate</div>
            </div>
            <div class="sig-right">
              <div class="cert-title">${escapeHtml(companyDisplayName)}</div>
              <div class="cert-sub">Qatar Labour Law Verified</div>
            </div>
          </div>
        </div>
        <div class="back-footer">
          EMERGENCY HELPLINE: ${escapeHtml(companyPhone)}
        </div>
      </div>
    </div>`;
  };

  let cardsContent = '';
  if (isBatch) {
    cardsContent = employees.map(emp => `
      <div class="batch-pair">
        ${renderSingleCardFront(emp)}
        ${renderSingleCardBack(emp)}
      </div>
    `).join('');
  } else {
    const emp = employees[0];
    if (side === 'both') {
      cardsContent = `
        <div class="single-pair">
          ${renderSingleCardFront(emp)}
          ${renderSingleCardBack(emp)}
        </div>`;
    } else if (side === 'front') {
      cardsContent = renderSingleCardFront(emp);
    } else {
      cardsContent = renderSingleCardBack(emp);
    }
  }

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>ID_Badges_${company.name.replace(/[^a-zA-Z0-9]/g, '_')}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 8mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      margin: 0;
      padding: 10px;
      background: #f1f5f9;
      color: #0f172a;
    }
    @media print {
      body {
        background: transparent;
        padding: 0;
      }
      .no-print {
        display: none !important;
      }
      .id-card-wrapper {
        page-break-inside: avoid;
        break-inside: avoid;
      }
    }
    .print-toolbar {
      max-width: 800px;
      margin: 0 auto 16px auto;
      background: #0f172a;
      color: #ffffff;
      padding: 12px 20px;
      border-radius: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    }
    .print-btn {
      background: #f59e0b;
      color: #0f172a;
      border: none;
      font-weight: bold;
      padding: 8px 18px;
      border-radius: 8px;
      cursor: pointer;
      font-size: 13px;
    }
    .print-btn:hover {
      background: #fbbf24;
    }

    .cards-container {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 16px;
      margin: 0 auto;
      max-width: 900px;
    }
    .batch-pair, .single-pair {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      justify-content: center;
      margin-bottom: 12px;
    }

    /* Standard CR80 Size (approx 85.6mm x 54mm scaled to screen 300px x 460px) */
    .id-card {
      width: 290px;
      height: 450px;
      background: #ffffff;
      border-radius: 14px;
      border: 1.5px solid #cbd5e1;
      box-shadow: 0 4px 14px rgba(0,0,0,0.08);
      overflow: hidden;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      position: relative;
    }

    .card-header {
      background: #8B1D24;
      color: #ffffff;
      padding: 8px 10px;
      text-align: center;
    }
    .header-inner {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .card-logo {
      width: 36px;
      height: 36px;
      object-fit: contain;
      filter: brightness(0) invert(1);
    }
    .company-text {
      text-align: right;
      line-height: 1.1;
    }
    .comp-title {
      font-weight: 900;
      font-size: 11px;
      letter-spacing: -0.2px;
    }
    .comp-sub {
      font-size: 6.5px;
      font-weight: 700;
      color: #fde68a;
      margin-top: 1px;
    }
    .comp-cr {
      font-size: 6px;
      color: #f1f5f9;
      margin-top: 1px;
    }
    .cat-badge {
      margin-top: 6px;
      padding: 2px 8px;
      border-radius: 20px;
      font-size: 7.5px;
      font-weight: 800;
      letter-spacing: 0.5px;
      display: inline-block;
    }

    .card-body {
      padding: 8px 12px;
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: space-between;
      text-align: center;
    }
    .photo-box {
      width: 82px;
      height: 82px;
      border-radius: 12px;
      background: #f8fafc;
      border: 2px solid #8B1D24;
      overflow: hidden;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-top: 2px;
      box-shadow: 0 2px 6px rgba(0,0,0,0.1);
    }
    .emp-photo {
      width: 100%;
      height: 100%;
      object-fit: cover;
    }
    .initials {
      font-weight: 900;
      font-size: 24px;
      color: #8B1D24;
    }

    .emp-names {
      margin: 4px 0;
      line-height: 1.2;
    }
    .emp-name {
      font-weight: 900;
      font-size: 12px;
      color: #0f172a;
      text-transform: uppercase;
    }
    .emp-desig {
      font-size: 9.5px;
      font-weight: 800;
      color: #8B1D24;
      text-transform: uppercase;
      margin-top: 1px;
    }
    .emp-dept {
      font-size: 8.5px;
      color: #475569;
      font-weight: 600;
    }

    .meta-grid {
      width: 100%;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 5px 8px;
      font-size: 8.5px;
      line-height: 1.35;
    }
    .meta-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .meta-label {
      color: #64748b;
      font-weight: 600;
    }
    .meta-val {
      color: #0f172a;
      font-weight: 700;
    }
    .font-mono {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }

    .qr-strip {
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-top: 1px solid #e2e8f0;
      padding-top: 4px;
      margin-top: 4px;
    }
    .qr-info {
      text-align: left;
    }
    .qr-code-lbl {
      font-size: 6.5px;
      font-weight: 800;
      color: #64748b;
      text-transform: uppercase;
    }
    .qr-hash {
      font-size: 7.5px;
      font-weight: 900;
      color: #8B1D24;
    }
    .qr-verified {
      font-size: 6.5px;
      font-weight: 700;
      color: #059669;
    }
    .qr-img {
      width: 44px;
      height: 44px;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      padding: 1px;
      background: #ffffff;
    }

    .card-footer {
      background: #8B1D24;
      color: #ffffff;
      font-size: 6.5px;
      font-weight: 800;
      text-align: center;
      padding: 3px;
      letter-spacing: 0.5px;
    }

    /* Back side */
    .mag-strip {
      width: 100%;
      height: 28px;
      background: #0f172a;
      margin-top: 10px;
    }
    .card-back-body {
      padding: 8px 12px;
      flex: 1;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      font-size: 7.5px;
      color: #334155;
    }
    .terms-block {
      line-height: 1.3;
    }
    .terms-title {
      font-weight: 800;
      font-size: 8px;
      color: #0f172a;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 2px;
      margin-bottom: 3px;
    }
    .address-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 4px 6px;
      line-height: 1.3;
    }
    .addr-title {
      font-weight: 800;
      color: #8B1D24;
      font-size: 7.5px;
    }

    .barcode-box {
      text-align: center;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      padding: 3px;
    }
    .barcode-lines {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 1.5px;
      height: 20px;
    }
    .bar {
      height: 100%;
      background: #0f172a;
    }
    .w-thin { width: 1px; }
    .w-med { width: 2px; }
    .w-thick { width: 3px; }
    .barcode-num {
      font-size: 7.5px;
      font-weight: bold;
      color: #0f172a;
      margin-top: 2px;
      letter-spacing: 1px;
    }

    .sig-block {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      border-top: 1px solid #cbd5e1;
      padding-top: 3px;
    }
    .sig-name {
      font-family: Georgia, serif;
      font-style: italic;
      font-size: 8px;
      color: #475569;
      border-bottom: 1px dashed #64748b;
      width: 60px;
    }
    .sig-role {
      font-size: 6.5px;
      font-weight: 700;
      color: #64748b;
    }
    .cert-title {
      font-size: 7px;
      font-weight: 800;
      color: #0f172a;
      text-align: right;
    }
    .cert-sub {
      font-size: 6px;
      color: #64748b;
      text-align: right;
    }
    .back-footer {
      background: #0f172a;
      color: #ffffff;
      font-size: 6.5px;
      font-weight: 700;
      text-align: center;
      padding: 3px;
      letter-spacing: 0.5px;
    }
  </style>
</head>
<body>
  <div class="print-toolbar no-print">
    <div>
      <strong>Official Employee ID Badges</strong> — ${employees.length} Badge${employees.length > 1 ? 's' : ''} Ready to Print
    </div>
    <button class="print-btn" onclick="window.print()">🖨️ Print Badges Now</button>
  </div>

  <div class="cards-container">
    ${cardsContent}
  </div>

  <script>
    function doPrint() {
      setTimeout(function() {
        try {
          window.focus();
          window.print();
        } catch (err) {
          console.warn('Auto print trigger:', err);
        }
      }, 350);
    }
    if (document.readyState === 'complete' || document.readyState === 'interactive') {
      doPrint();
    } else {
      window.addEventListener('DOMContentLoaded', doPrint);
      window.addEventListener('load', doPrint);
      setTimeout(doPrint, 600);
    }
  </script>
</body>
</html>`;
}

/**
 * Open a dedicated, pristine print window for ID cards.
 * Triggers reliable popup print or iframe print without modal darkness issues.
 */
export async function printIDCardStandalone(
  emp: Employee,
  company: CompanyProfile,
  side: 'both' | 'front' | 'back' = 'both'
): Promise<void> {
  const htmlContent = await generateIDCardPrintHTML([emp], company, side);
  openPrintDocument(htmlContent);
}

/**
 * Print batch ID cards for multiple employees.
 */
export async function printBatchIDCardsStandalone(
  employees: Employee[],
  company: CompanyProfile
): Promise<void> {
  const htmlContent = await generateIDCardPrintHTML(employees, company, 'both');
  openPrintDocument(htmlContent);
}

function openPrintDocument(htmlContent: string) {
  const printed = printHtmlViaIframe(htmlContent, 'id-card-print-frame');
  if (!printed) {
    document.body.classList.add('is-printing-id-card');
    window.print();
    setTimeout(() => {
      document.body.classList.remove('is-printing-id-card');
    }, 2000);
  }
}

/**
 * Download High-Resolution Vector PDF for Batch of Employee ID Cards (Front & Back)
 */
export async function downloadBatchIDCardsPDF(
  employees: Employee[],
  company: CompanyProfile
): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const cardW = 70; // 70mm width
  const cardH = 110; // 110mm height

  for (let idx = 0; idx < employees.length; idx++) {
    const emp = employees[idx];
    if (idx > 0) {
      doc.addPage('a4', 'portrait');
    }

    const cat = getEmployeeCategory(emp);
    const payload = buildEmployeeQRPayload(emp);
    let qrDataUrl = '';
    try {
      qrDataUrl = await generateQRCodeDataURL(payload, 250);
    } catch {
      qrDataUrl = '';
    }

    // Header on Page
    doc.setFillColor(139, 29, 36);
    doc.rect(14, 12, 182, 14, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(`${company.name.toUpperCase()} — OFFICIAL EMPLOYEE ID BADGE`, 18, 19);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.text(`CR80 Security Badge • Badge ${idx + 1} of ${employees.length} • ${emp.name} (${emp.empNo})`, 18, 23);

    const startX1 = 26;
    const startX2 = startX1 + cardW + 18;
    const startY = 32;

    // Draw Front
    // Outer border & card background
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(startX1, startY, cardW, cardH, 3, 3, 'FD');

    // Maroon Header
    doc.setFillColor(139, 29, 36);
    doc.rect(startX1, startY, cardW, 20, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(company.name.toUpperCase(), startX1 + cardW / 2, startY + 6, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5);
    doc.text('ENTERPRISE WORKFORCE & OPERATIONS', startX1 + cardW / 2, startY + 9.5, { align: 'center' });
    doc.text(`C.R. No: ${company.crNumber} • Doha, Qatar`, startX1 + cardW / 2, startY + 12.5, { align: 'center' });

    // Category pill
    doc.setFillColor(cat === 'Management' ? 88 : cat === 'Staff' ? 30 : 217, 
                     cat === 'Management' ? 28 : cat === 'Staff' ? 58 : 119, 
                     cat === 'Management' ? 135 : cat === 'Staff' ? 138 : 6);
    doc.roundedRect(startX1 + 12, startY + 14.5, cardW - 24, 4, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5);
    doc.setTextColor(255, 255, 255);
    doc.text(`${cat.toUpperCase()} IDENTITY BADGE`, startX1 + cardW / 2, startY + 17.5, { align: 'center' });

    // Photo Box Placeholder / Initials
    const photoY = startY + 23;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(139, 29, 36);
    doc.roundedRect(startX1 + cardW / 2 - 11, photoY, 22, 22, 2, 2, 'FD');

    doc.setTextColor(139, 29, 36);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(emp.name.slice(0, 2).toUpperCase(), startX1 + cardW / 2, photoY + 12.5, { align: 'center' });

    // Name & Designation
    const nameY = photoY + 26;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(emp.name.substring(0, 24).toUpperCase(), startX1 + cardW / 2, nameY, { align: 'center' });

    doc.setTextColor(139, 29, 36);
    doc.setFontSize(6);
    doc.text((emp.designation || 'Staff').substring(0, 26).toUpperCase(), startX1 + cardW / 2, nameY + 3.5, { align: 'center' });

    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.text(emp.department || 'Operations', startX1 + cardW / 2, nameY + 6.5, { align: 'center' });

    // Details Grid Box
    const gridY = nameY + 8.5;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(startX1 + 3, gridY, cardW - 6, 20, 1.5, 1.5, 'FD');

    const drawLine = (lbl: string, val: string, lineY: number) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(4.8);
      doc.setTextColor(100, 116, 139);
      doc.text(lbl, startX1 + 5, lineY);
      doc.setTextColor(15, 23, 42);
      doc.text(val, startX1 + cardW - 5, lineY, { align: 'right' });
    };

    drawLine('Emp No:', emp.empNo, gridY + 4);
    drawLine('Qatar ID (QID):', emp.qid || 'N/A', gridY + 8);
    drawLine('Project Site:', (emp.project || 'General Operations').substring(0, 16), gridY + 12);
    drawLine('Joined / Expiry:', `${emp.doj || 'N/A'} / ${emp.qidExpiry || 'N/A'}`, gridY + 16);

    // QR strip
    const qrY = gridY + 21.5;
    doc.setDrawColor(226, 232, 240);
    doc.line(startX1 + 3, qrY, startX1 + cardW - 3, qrY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.5);
    doc.setTextColor(100, 116, 139);
    doc.text('VALIDATION CODE', startX1 + 5, qrY + 3.5);

    doc.setTextColor(139, 29, 36);
    doc.setFontSize(5);
    doc.text(payload.hash, startX1 + 5, qrY + 6.5);

    doc.setTextColor(5, 150, 105);
    doc.setFontSize(4.5);
    doc.text('✓ Qatar DB Verifiable', startX1 + 5, qrY + 9.5);

    if (qrDataUrl) {
      doc.addImage(qrDataUrl, 'PNG', startX1 + cardW - 16, qrY + 1, 12, 12);
    }

    // Bottom red strip
    doc.setFillColor(139, 29, 36);
    doc.rect(startX1, startY + cardH - 5, cardW, 5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.5);
    doc.text('STATE OF QATAR • ISO 9001:2015 CERTIFIED', startX1 + cardW / 2, startY + cardH - 1.8, { align: 'center' });

    // Draw Back
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(startX2, startY, cardW, cardH, 3, 3, 'FD');

    // Magnetic Strip
    doc.setFillColor(15, 23, 42);
    doc.rect(startX2, startY + 4, cardW, 8, 'F');

    // Terms
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(15, 23, 42);
    doc.text('TERMS OF IDENTIFICATION BADGE', startX2 + 5, startY + 16);
    doc.setDrawColor(203, 213, 225);
    doc.line(startX2 + 5, startY + 17.5, startX2 + cardW - 5, startY + 17.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(4.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`1. Property of ${(company?.name || 'Employer').substring(0, 42)}.`, startX2 + 5, startY + 21);
    doc.text('2. Badge must be carried & visibly displayed on all project sites.', startX2 + 5, startY + 24.5);
    doc.text('3. If found, please return to HR Directorate or Qatar Post box.', startX2 + 5, startY + 28);

    // Office Address Box
    const addrY = startY + 32;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(startX2 + 3, addrY, cardW - 6, 24, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(139, 29, 36);
    doc.text(`${(company?.name || 'HEAD OFFICE').toUpperCase().substring(0, 32)}`, startX2 + 5, addrY + 4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(4.5);
    doc.setTextColor(51, 65, 85);
    doc.text((company?.address || ', Al Dafna, Doha, Qatar').substring(0, 52), startX2 + 5, addrY + 8);
    doc.text(`Phone: ${company?.phone || ''} | ${company?.email || ''}`, startX2 + 5, addrY + 12);
    doc.text(`Commercial Registration (CR): ${company?.crNumber || 'N/A'}`, startX2 + 5, addrY + 16);
    doc.text(`${company?.website || 'State of Qatar'}`, startX2 + 5, addrY + 20);

    // Barcode box
    const barY = addrY + 27;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(startX2 + 8, barY, cardW - 16, 12, 1, 1, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5);
    doc.setTextColor(15, 23, 42);
    doc.text(`* ${emp.empNo} *`, startX2 + cardW / 2, barY + 9, { align: 'center' });

    // Signatures
    const sigY = barY + 16;
    doc.setDrawColor(203, 213, 225);
    doc.line(startX2 + 5, sigY, startX2 + cardW - 5, sigY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5);
    doc.setTextColor(71, 85, 105);
    doc.text('Authorized HR Signatory', startX2 + 5, sigY + 3.5);

    doc.text('Qatar HRMIS', startX2 + cardW - 5, sigY + 3.5, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(4);
    doc.text('Verified Credential', startX2 + cardW - 5, sigY + 6.5, { align: 'right' });

    // Bottom strip
    doc.setFillColor(15, 23, 42);
    doc.rect(startX2, startY + cardH - 5, cardW, 5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.5);
    doc.text(`EMERGENCY HELPLINE: ${company?.phone || ''}`, startX2 + cardW / 2, startY + cardH - 1.8, { align: 'center' });

    // Cutting guidelines note
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('✂️ Print on standard CR80 PVC card stock or high-resolution cardstock with 1:1 scale.', 105, startY + cardH + 10, { align: 'center' });
  }

  doc.save(`Official_Employee_ID_Badges_Batch_${employees.length}.pdf`);
}

/**
 * Download High-Resolution Vector PDF for an Employee ID Card (Front & Back)
 */
export async function downloadSingleIDCardPDF(
  emp: Employee,
  company: CompanyProfile,
  side: 'both' | 'front' | 'back' = 'both'
): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const cat = getEmployeeCategory(emp);
  const payload = buildEmployeeQRPayload(emp);
  const qrDataUrl = await generateQRCodeDataURL(payload, 250);

  const cardW = 70; // 70mm width
  const cardH = 110; // 110mm height
  const margin = 20;

  const drawCardFront = (x: number, y: number) => {
    // Outer border & card background
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, cardW, cardH, 3, 3, 'FD');

    // Maroon Header
    doc.setFillColor(139, 29, 36); // #8B1D24
    doc.rect(x, y, cardW, 20, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text(company.name.toUpperCase(), x + cardW / 2, y + 6, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5);
    doc.text('MANAGEMENT SOLUTIONS W.L.L.', x + cardW / 2, y + 9.5, { align: 'center' });
    doc.text(`C.R. No: ${company.crNumber} • Doha, Qatar`, x + cardW / 2, y + 12.5, { align: 'center' });

    // Category pill
    doc.setFillColor(cat === 'Management' ? 88 : cat === 'Staff' ? 30 : 217, 
                     cat === 'Management' ? 28 : cat === 'Staff' ? 58 : 119, 
                     cat === 'Management' ? 135 : cat === 'Staff' ? 138 : 6);
    doc.roundedRect(x + 12, y + 14.5, cardW - 24, 4, 2, 2, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5);
    doc.setTextColor(255, 255, 255);
    doc.text(`${cat.toUpperCase()} IDENTITY BADGE`, x + cardW / 2, y + 17.5, { align: 'center' });

    // Photo Box Placeholder / Initials
    const photoY = y + 23;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(139, 29, 36);
    doc.roundedRect(x + cardW / 2 - 11, photoY, 22, 22, 2, 2, 'FD');

    doc.setTextColor(139, 29, 36);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(emp.name.slice(0, 2).toUpperCase(), x + cardW / 2, photoY + 12.5, { align: 'center' });

    // Name & Designation
    const nameY = photoY + 26;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.text(emp.name.substring(0, 24).toUpperCase(), x + cardW / 2, nameY, { align: 'center' });

    doc.setTextColor(139, 29, 36);
    doc.setFontSize(6);
    doc.text((emp.designation || 'Staff').substring(0, 26).toUpperCase(), x + cardW / 2, nameY + 3.5, { align: 'center' });

    doc.setTextColor(100, 116, 139);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.text(emp.department || 'Operations', x + cardW / 2, nameY + 6.5, { align: 'center' });

    // Details Grid Box
    const gridY = nameY + 8.5;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x + 3, gridY, cardW - 6, 20, 1.5, 1.5, 'FD');

    const drawLine = (lbl: string, val: string, lineY: number) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(4.8);
      doc.setTextColor(100, 116, 139);
      doc.text(lbl, x + 5, lineY);
      doc.setTextColor(15, 23, 42);
      doc.text(val, x + cardW - 5, lineY, { align: 'right' });
    };

    drawLine('Emp No:', emp.empNo, gridY + 4);
    drawLine('Qatar ID (QID):', emp.qid || 'N/A', gridY + 8);
    drawLine('Project Site:', (emp.project || 'General Operations').substring(0, 16), gridY + 12);
    drawLine('Joined / Expiry:', `${emp.doj || 'N/A'} / ${emp.qidExpiry || 'N/A'}`, gridY + 16);

    // QR strip
    const qrY = gridY + 21.5;
    doc.setDrawColor(226, 232, 240);
    doc.line(x + 3, qrY, x + cardW - 3, qrY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.5);
    doc.setTextColor(100, 116, 139);
    doc.text('VALIDATION CODE', x + 5, qrY + 3.5);

    doc.setTextColor(139, 29, 36);
    doc.setFontSize(5);
    doc.text(payload.hash, x + 5, qrY + 6.5);

    doc.setTextColor(5, 150, 105);
    doc.setFontSize(4.5);
    doc.text('✓ Qatar DB Verifiable', x + 5, qrY + 9.5);

    if (qrDataUrl) {
      doc.addImage(qrDataUrl, 'PNG', x + cardW - 16, qrY + 1, 12, 12);
    }

    // Bottom red strip
    doc.setFillColor(139, 29, 36);
    doc.rect(x, y + cardH - 5, cardW, 5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.5);
    doc.text('STATE OF QATAR • ISO 9001:2015 CERTIFIED', x + cardW / 2, y + cardH - 1.8, { align: 'center' });
  };

  const drawCardBack = (x: number, y: number) => {
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(x, y, cardW, cardH, 3, 3, 'FD');

    // Magnetic Strip
    doc.setFillColor(15, 23, 42);
    doc.rect(x, y + 4, cardW, 8, 'F');

    // Terms
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(15, 23, 42);
    doc.text('TERMS OF IDENTIFICATION BADGE', x + 5, y + 16);
    doc.setDrawColor(203, 213, 225);
    doc.line(x + 5, y + 17.5, x + cardW - 5, y + 17.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(4.5);
    doc.setTextColor(51, 65, 85);
    doc.text(`1. Property of ${(company?.name || 'Employer').substring(0, 42)}.`, x + 5, y + 21);
    doc.text('2. Badge must be carried & visibly displayed on all project sites.', x + 5, y + 24.5);
    doc.text('3. If found, please return to HR Directorate or Qatar Post box.', x + 5, y + 28);

    // Office Address Box
    const addrY = y + 32;
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x + 3, addrY, cardW - 6, 24, 1.5, 1.5, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.5);
    doc.setTextColor(139, 29, 36);
    doc.text(`${(company?.name || 'HEAD OFFICE').toUpperCase().substring(0, 32)}`, x + 5, addrY + 4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(4.5);
    doc.setTextColor(51, 65, 85);
    doc.text((company?.address || ', Al Dafna, Doha, Qatar').substring(0, 52), x + 5, addrY + 8);
    doc.text(`Phone: ${company?.phone || ''} | ${company?.email || ''}`, x + 5, addrY + 12);
    doc.text(`Commercial Registration (CR): ${company?.crNumber || 'N/A'}`, x + 5, addrY + 16);
    doc.text(`${company?.website || 'State of Qatar'}`, x + 5, addrY + 20);

    // Barcode box
    const barY = addrY + 27;
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(x + 8, barY, cardW - 16, 12, 1, 1, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5);
    doc.setTextColor(15, 23, 42);
    doc.text(`* ${emp.empNo} *`, x + cardW / 2, barY + 9, { align: 'center' });

    // Signatures
    const sigY = barY + 16;
    doc.setDrawColor(203, 213, 225);
    doc.line(x + 5, sigY, x + cardW - 5, sigY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5);
    doc.setTextColor(71, 85, 105);
    doc.text('Authorized HR Signatory', x + 5, sigY + 3.5);

    doc.text('Qatar HRMIS', x + cardW - 5, sigY + 3.5, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(4);
    doc.text('Verified Credential', x + cardW - 5, sigY + 6.5, { align: 'right' });

    // Bottom strip
    doc.setFillColor(15, 23, 42);
    doc.rect(x, y + cardH - 5, cardW, 5, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.5);
    doc.text(`EMERGENCY HELPLINE: ${company?.phone || ''}`, x + cardW / 2, y + cardH - 1.8, { align: 'center' });
  };

  // Header on Page
  doc.setFillColor(139, 29, 36);
  doc.rect(14, 12, 182, 14, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`${company.name.toUpperCase()} — OFFICIAL EMPLOYEE ID BADGE`, 18, 19);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text(`CR80 Security Badge • Generated for ${emp.name} (${emp.empNo})`, 18, 23);

  // Position the cards side-by-side on A4
  const startX1 = 26;
  const startX2 = startX1 + cardW + 18;
  const startY = 32;

  if (side === 'both' || side === 'front') {
    drawCardFront(startX1, startY);
  }
  if (side === 'both' || side === 'back') {
    drawCardBack(startX2, startY);
  }

  // Cutting guidelines note
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('✂️ Print on standard CR80 PVC card stock or high-resolution cardstock with 1:1 scale.', 105, startY + cardH + 10, { align: 'center' });

  const cleanName = emp.name.replace(/[^a-zA-Z0-9]/g, '_');
  doc.save(`Employee_ID_Badge_${cleanName}_${emp.empNo}.pdf`);
}
