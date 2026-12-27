import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { FinalSettlementRecord, CompanyProfile } from '../types';
import { COMPANY_LOGO_URL, COMPANY_LOGO_DATA_URL } from '../components/companyLogoData';
import { OFFICIAL_SEAL_IMG_URL } from '../components/OfficialLetterHead';
import {
  DEFAULT_COMPANY_NAME_EN,
  DEFAULT_COMPANY_NAME_AR,
  translateCompanyNameToArabic,
} from './companyBrandSync';

/**
 * Universal print helper via hidden iframe (safe for iframe / dev environments)
 */
export async function printHTMLViaIframe(htmlContent: string): Promise<void> {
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
      try { document.body.removeChild(iframe); } catch (_) {}
      resolve();
      return;
    }

    doc.open();
    doc.write(htmlContent);
    doc.close();

    const doPrint = () => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch (e) {
        console.error('Error invoking print inside iframe:', e);
      }
      setTimeout(() => {
        try { document.body.removeChild(iframe); } catch (_) {}
        resolve();
      }, 1200);
    };

    if (iframe.contentWindow?.document.readyState === 'complete') {
      setTimeout(doPrint, 300);
    } else {
      iframe.onload = () => setTimeout(doPrint, 300);
    }
  });
}

/**
 * Resolves the logo to show on the voucher: the logo saved in Company Settings first,
 * then the bundled default logo. Works for every company (white-label safe).
 */
export function resolveVoucherLogo(company?: CompanyProfile | null): string {
  return company?.logo || company?.logoUrl || COMPANY_LOGO_DATA_URL || COMPANY_LOGO_URL;
}

/**
 * Loads an image (data URL or remote URL) and returns it as a PNG data URL with its
 * pixel size, so jsPDF can embed it keeping the correct aspect ratio. Returns null on failure.
 */
async function loadLogoForPdf(src: string): Promise<{ dataUrl: string; w: number; h: number } | null> {
  if (!src) return null;
  return new Promise((resolve) => {
    let settled = false;
    const done = (v: { dataUrl: string; w: number; h: number } | null) => {
      if (!settled) { settled = true; resolve(v); }
    };
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const w = img.naturalWidth || img.width || 300;
          const h = img.naturalHeight || img.height || 300;
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return done(null);
          ctx.drawImage(img, 0, 0, w, h);
          done({ dataUrl: canvas.toDataURL('image/png'), w, h });
        } catch (e) {
          done(null);
        }
      };
      img.onerror = () => done(null);
      img.src = src;
      setTimeout(() => done(null), 6000);
    } catch (e) {
      done(null);
    }
  });
}

/**
 * Generates an official, clean A4 printable HTML document for EOSB Final Settlement Voucher
 */
export function generateEOSBFinalSettlementHTML(
  record: FinalSettlementRecord,
  company?: CompanyProfile | null
): string {
  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const compNameAr =
    company?.nameArabic?.trim() ||
    (company?.name?.trim() ? translateCompanyNameToArabic(company.name) : DEFAULT_COMPANY_NAME_AR);
  const crNo = company?.crNumber || '';
  const taxId = company?.taxNumber || '';
  const address = company?.address ? `${company.address}, ${company.city || 'Doha'}, Qatar` : '';
  const phone = company?.phone || '';
  const logoUrl = resolveVoucherLogo(company);

  const refNo = `FS-${record.id.slice(-6).toUpperCase()}`;
  const effectiveLWD = record.lastWorkingDay || record.settlementDate;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Final Settlement Voucher - ${record.empNo} - ${record.employeeName}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 14mm 12mm 14mm;
    }
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
      font-size: 9.5pt;
      line-height: 1.35;
    }
    .voucher-sheet {
      width: 100%;
      max-width: 800px;
      margin: 0 auto;
      padding: 4px;
    }
    .header-table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
      border-bottom: 2.5px solid #d97706;
      margin-bottom: 10px;
    }
    .header-table td {
      vertical-align: middle;
      padding: 0 0 8px 0;
    }
    .header-table .logo-cell {
      width: 88px;
      padding-right: 12px;
    }
    .header-table .company-cell {
      text-align: left;
    }
    .company-logo {
      display: block;
      width: 76px;
      height: 76px;
      object-fit: contain;
    }
    .company-name {
      font-size: 13pt;
      font-weight: 800;
      color: #0f172a;
      letter-spacing: 0.3px;
      text-transform: uppercase;
    }
    .company-name-ar {
      font-size: 10.5pt;
      font-weight: 700;
      color: #78350f;
      direction: rtl;
      unicode-bidi: plaintext;
      text-align: left;
      margin-top: 1px;
    }
    .company-meta {
      font-size: 8pt;
      color: #475569;
      margin-top: 2px;
    }
    .voucher-ref-box {
      text-align: right;
    }
    .ref-badge {
      display: inline-block;
      font-family: monospace;
      font-weight: 800;
      font-size: 10.5pt;
      color: #b45309;
      background: #fef3c7;
      padding: 3px 8px;
      border-radius: 4px;
      border: 1px solid #fde68a;
    }
    .date-label {
      font-size: 8pt;
      color: #64748b;
      margin-top: 3px;
    }
    .title-banner {
      background: #fef3c7;
      border: 1px solid #f59e0b;
      border-radius: 6px;
      text-align: center;
      padding: 6px 10px;
      margin-bottom: 12px;
    }
    .title-en {
      font-size: 12pt;
      font-weight: 800;
      color: #92400e;
      letter-spacing: 0.5px;
      text-transform: uppercase;
    }
    .title-ar {
      font-size: 10pt;
      font-weight: bold;
      color: #78350f;
      direction: rtl;
      margin-top: 1px;
    }
    .title-sub {
      font-size: 7.5pt;
      color: #64748b;
      margin-top: 1px;
    }
    .grid-table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      margin-bottom: 12px;
      font-size: 8.5pt;
    }
    .grid-table td {
      padding: 5px 8px;
      border: 1px solid #e2e8f0;
      vertical-align: middle;
    }
    .grid-table .lbl {
      color: #475569;
      font-weight: 600;
      width: 18%;
      background: #f1f5f9;
    }
    .grid-table .val {
      color: #0f172a;
      font-weight: 700;
      width: 32%;
    }
    .mono {
      font-family: monospace;
    }
    .highlight-val {
      color: #b45309;
    }
    .calc-table {
      width: 100%;
      border-collapse: collapse;
      border: 1px solid #94a3b8;
      margin-bottom: 12px;
    }
    .calc-table th {
      background: #0f172a;
      color: #ffffff;
      padding: 6px 10px;
      font-size: 8pt;
      text-transform: uppercase;
      letter-spacing: 0.4px;
    }
    .calc-table td {
      padding: 5px 10px;
      border-bottom: 1px solid #e2e8f0;
      font-size: 8.5pt;
    }
    .section-head {
      background: #f1f5f9;
      font-weight: 800;
      color: #1e293b;
      font-size: 8pt;
      text-transform: uppercase;
      padding: 4px 10px !important;
      border-top: 1.5px solid #cbd5e1;
    }
    .num {
      text-align: right;
      font-family: monospace;
      font-weight: 700;
    }
    .entitlement-val {
      color: #047857;
    }
    .deduction-val {
      color: #be123c;
    }
    .net-payable-card {
      background: #ecfdf5;
      border: 2px solid #059669;
      border-radius: 6px;
      padding: 8px 16px;
      margin-bottom: 12px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .net-lbl {
      font-size: 10pt;
      font-weight: 800;
      color: #065f46;
      text-transform: uppercase;
    }
    .net-sub {
      font-size: 8pt;
      color: #047857;
      margin-top: 1px;
    }
    .net-amt {
      font-size: 16pt;
      font-family: monospace;
      font-weight: 900;
      color: #047857;
    }
    .discharge-box {
      font-size: 7.5pt;
      color: #334155;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 5px;
      padding: 8px 10px;
      margin-bottom: 14px;
      line-height: 1.35;
    }
    .discharge-title {
      font-weight: 800;
      color: #0f172a;
      margin-bottom: 3px;
      text-transform: uppercase;
    }
    .sigs-table {
      width: 100%;
      border-collapse: collapse;
      page-break-inside: avoid;
    }
    .sigs-table td {
      width: 25%;
      padding: 6px;
      vertical-align: top;
    }
    .sig-cell {
      border: 1px solid #cbd5e1;
      border-radius: 5px;
      padding: 8px 6px;
      text-align: center;
      background: #ffffff;
      font-size: 7.5pt;
      height: 95px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .sig-role {
      font-weight: 700;
      color: #0f172a;
      text-transform: uppercase;
    }
    .sig-line {
      border-top: 1px dashed #94a3b8;
      padding-top: 3px;
      color: #64748b;
      font-size: 7pt;
    }
  </style>
</head>
<body>
  <div class="voucher-sheet">
    
    <!-- Letterhead -->
    <table class="header-table">
      <colgroup>
        <col style="width: 88px;" />
        <col />
        <col style="width: 215px;" />
      </colgroup>
      <tr>
        <td class="logo-cell">
          <img class="company-logo" src="${logoUrl}" onerror="this.onerror=null;this.src='${COMPANY_LOGO_URL}';" alt="Company Logo" />
        </td>
        <td class="company-cell">
          <div class="company-name">${compName}</div>
          <div class="company-name-ar">${compNameAr}</div>
          <div class="company-meta">
            CR No: <strong>${crNo}</strong> • Tax Reg: <strong>${taxId}</strong><br/>
            ${address} • Tel: ${phone}
          </div>
        </td>
        <td class="voucher-ref-box">
          <div class="ref-badge">VOUCHER: ${refNo}</div>
          <div class="date-label">Settlement Date: <strong>${record.settlementDate}</strong></div>
          <div class="date-label">Effective LWD: <strong>${effectiveLWD}</strong></div>
        </td>
      </tr>
    </table>

    <!-- Title Banner -->
    <div class="title-banner">
      <div class="title-en">Final Settlement & End of Service Clearance Voucher</div>
      <div class="title-ar">كشف حساب مستحقات نهاية الخدمة والتصفية المالية النهائية</div>
      <div class="title-sub">Computed in Full Compliance with State of Qatar Labour Law No. 14 of 2004 (Articles 54, 72 & 79)</div>
    </div>

    <!-- Employee Particulars Grid -->
    <table class="grid-table">
      <tr>
        <td class="lbl">Employee Name:</td>
        <td class="val">${record.employeeName}</td>
        <td class="lbl">Employee ID / No:</td>
        <td class="val mono highlight-val">${record.empNo}</td>
      </tr>
      <tr>
        <td class="lbl">QID Number:</td>
        <td class="val mono">${record.qid}</td>
        <td class="lbl">Designation / Role:</td>
        <td class="val">${record.designation}</td>
      </tr>
      <tr>
        <td class="lbl">Department / Project:</td>
        <td class="val">${record.department}</td>
        <td class="lbl">Reason for Exit:</td>
        <td class="val">${record.reasonForLeaving}</td>
      </tr>
      <tr>
        <td class="lbl">Date of Joining (DOJ):</td>
        <td class="val mono">${record.doj}</td>
        <td class="lbl">Last Working Day:</td>
        <td class="val mono highlight-val">${effectiveLWD}</td>
      </tr>
      <tr>
        <td class="lbl">Continuous Service:</td>
        <td class="val mono highlight-val">${record.serviceYearsFormatted}</td>
        <td class="lbl">Basic Monthly Wage:</td>
        <td class="val mono">QAR ${record.basicSalary.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} (Daily: QAR ${record.dailyBasicSalary.toFixed(2)})</td>
      </tr>
    </table>

    <!-- Settlement Calculation Ledger -->
    <table class="calc-table">
      <thead>
        <tr>
          <th style="width: 5%;">#</th>
          <th style="width: 55%; text-align: left;">Entitlement / Statutory Item Description</th>
          <th style="width: 20%; text-align: right;">Days / Basis</th>
          <th style="width: 20%; text-align: right;">Amount (QAR)</th>
        </tr>
      </thead>
      <tbody>
        <tr class="section-head">
          <td colspan="4">A. STATUTORY & CONTRACTUAL EARNINGS / ENTITLEMENTS</td>
        </tr>
        <tr>
          <td>1</td>
          <td>
            <strong>Article 54 End-of-Service Benefit (EOSB / Gratuity)</strong><br/>
            <span style="font-size: 7.5pt; color: #64748b;">
              Statutory 21 days basic salary per year of service. Duration: ${record.serviceYearsFormatted}.
            </span>
          </td>
          <td class="num">${record.gratuityDays} Days</td>
          <td class="num entitlement-val">+ ${record.gratuityAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>
        <tr>
          <td>2</td>
          <td>
            <strong>Article 79 Unutilized Annual Leave Salary Encashment</strong><br/>
            <span style="font-size: 7.5pt; color: #64748b;">
              Accrued unutilized paid vacation days × Basic daily wage (QAR ${record.dailyBasicSalary.toFixed(2)}/day).
            </span>
          </td>
          <td class="num">${record.unutilizedLeaveDays.toFixed(1)} Days</td>
          <td class="num entitlement-val">+ ${record.leaveEncashmentAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>
        ${record.proratedDays > 0 ? `
        <tr>
          <td>3</td>
          <td>
            <strong>Final Month Pro-Rated Working Days Pay</strong><br/>
            <span style="font-size: 7.5pt; color: #64748b;">
              Wages earned for ${record.proratedDays} worked days in departure month up to last working day.
            </span>
          </td>
          <td class="num">${record.proratedDays} Days</td>
          <td class="num entitlement-val">+ ${record.proratedSalaryAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>` : ''}
        ${record.otherAdditions > 0 ? `
        <tr>
          <td>4</td>
          <td>
            <strong>Other Approved Additions & Allowances</strong><br/>
            <span style="font-size: 7.5pt; color: #64748b;">
              ${record.otherAdditionsNotes || 'Air ticket / relocation / expense reimbursement'}
            </span>
          </td>
          <td class="num">Approved</td>
          <td class="num entitlement-val">+ ${record.otherAdditions.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>` : ''}

        ${(record.pendingLoansDeduction > 0 || record.otherDeductions > 0) ? `
        <tr class="section-head">
          <td colspan="4">B. AUTHORIZED CLEARANCE DEDUCTIONS & ADVANCES RECOVERY</td>
        </tr>` : ''}
        ${record.pendingLoansDeduction > 0 ? `
        <tr>
          <td>5</td>
          <td>
            <strong>Active Loans & Salary Advances Full Recovery</strong><br/>
            <span style="font-size: 7.5pt; color: #64748b;">
              Full recovery and payoff of all outstanding employee company loans and salary advances.
            </span>
          </td>
          <td class="num">Full Clearance</td>
          <td class="num deduction-val">- ${record.pendingLoansDeduction.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>` : ''}
        ${record.otherDeductions > 0 ? `
        <tr>
          <td>6</td>
          <td>
            <strong>Other Statutory Deductions / Asset Clearances</strong><br/>
            <span style="font-size: 7.5pt; color: #64748b;">
              ${record.otherDeductionsNotes || 'Authorized deductions as per company policy and handover protocol'}
            </span>
          </td>
          <td class="num">Deduction</td>
          <td class="num deduction-val">- ${record.otherDeductions.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
        </tr>` : ''}
      </tbody>
    </table>

    <!-- Net Settlement Payout Card -->
    <div class="net-payable-card">
      <div>
        <div class="net-lbl">Net Final Settlement Payout</div>
        <div class="net-sub">Net Payable via Wage Protection System (WPS Bank Transfer / Corporate Cheque)</div>
      </div>
      <div class="net-amt">
        QAR ${record.netSettlementPayout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </div>
    </div>

    <!-- Legal Full & Final Discharge Clause -->
    <div class="discharge-box">
      <div class="discharge-title">Employee Full & Final Clearance & Discharge Acknowledgement:</div>
      <p>
        I, <strong>${record.employeeName}</strong> (Holder of QID No: <strong>${record.qid}</strong>, Employee ID: <strong>${record.empNo}</strong>), hereby confirm and acknowledge that the detailed above calculations represent the full and final settlement of all my financial rights, statutory benefits, basic wages, overtime, allowances, unutilized leave encashment (Article 79), and End of Service Gratuity (Article 54) due to me from <strong>${compName}</strong> in accordance with Qatar Labour Law No. 14 of 2004 and my employment contract. Upon receipt of the Net Final Settlement Payout of <strong>QAR ${record.netSettlementPayout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>, I confirm that the Company has fully discharged all its legal and contractual liabilities towards me, and I declare that I have no further claims, dues, or actions whatsoever against the Company.
      </p>
    </div>

    <!-- Official Authorization Signatures -->
    <table class="sigs-table">
      <tr>
        <td>
          <div class="sig-cell">
            <span class="sig-role">Prepared By:</span>
            <div class="sig-line">
              HR & Payroll Officer<br/>
              ${record.createdOn}
            </div>
          </div>
        </td>
        <td>
          <div class="sig-cell">
            <span class="sig-role">Checked & Audited:</span>
            <div class="sig-line">
              Finance & Accounts<br/>
              Internal Audit
            </div>
          </div>
        </td>
        <td>
          <div class="sig-cell">
            <span class="sig-role">Approved By:</span>
            <div class="sig-line">
              General Manager<br/>
              ${compName}
            </div>
          </div>
        </td>
        <td>
          <div class="sig-cell">
            <span class="sig-role">Employee Acceptance:</span>
            <div class="sig-line">
              Signature & Date<br/>
              ${record.employeeName}
            </div>
          </div>
        </td>
      </tr>
    </table>

  </div>
</body>
</html>`;
}

/**
 * Prints the Final Settlement Voucher via hidden iframe (safe in sandboxed environments),
 * falling back to downloading the A4 PDF voucher if printing fails.
 */
export async function printEOSBFinalSettlementVoucher(
  record: FinalSettlementRecord,
  company?: CompanyProfile | null
): Promise<void> {
  const html = generateEOSBFinalSettlementHTML(record, company);

  try {
    await printHTMLViaIframe(html);
  } catch (err) {
    console.warn('Iframe print failed, falling back to PDF download:', err);
    await downloadEOSBFinalSettlementPDF(record, company);
  }
}

/**
 * Generates and downloads a clean, vector PDF document of the Final Settlement Statement
 */
export async function downloadEOSBFinalSettlementPDF(
  record: FinalSettlementRecord,
  company?: CompanyProfile | null
): Promise<void> {
  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const crNo = company?.crNumber || '';
  const taxId = company?.taxNumber || '';
  const effectiveLWD = record.lastWorkingDay || record.settlementDate;
  const refNo = `FS-${record.id.slice(-6).toUpperCase()}`;
  const pdfAddress = company?.address
    ? `${company.address}, ${company.city || 'Doha'}, Qatar`
    : 'Doha, State of Qatar';
  const pdfPhone = company?.phone ? `  |  Tel: ${company.phone}` : '';

  // Load the company logo (Company Settings logo first, then bundled default)
  const logoCandidates = [resolveVoucherLogo(company), COMPANY_LOGO_DATA_URL, COMPANY_LOGO_URL]
    .filter((v, i, a) => !!v && a.indexOf(v) === i);
  let logo: { dataUrl: string; w: number; h: number } | null = null;
  for (const src of logoCandidates) {
    logo = await loadLogoForPdf(src);
    if (logo) break;
  }

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  let currentY = 14;

  // ---- Letterhead: logo (left) | company details | voucher reference (right) ----
  const margin = 14;
  const headerTop = 10;
  const logoSlot = 22; // mm square slot reserved for the logo
  if (logo) {
    const ratio = logo.w / logo.h;
    let dw = logoSlot;
    let dh = logoSlot;
    if (ratio >= 1) { dh = logoSlot / ratio; } else { dw = logoSlot * ratio; }
    // centred inside the slot so every logo shape lines up with the text block
    doc.addImage(logo.dataUrl, 'PNG', margin + (logoSlot - dw) / 2, headerTop + (logoSlot - dh) / 2, dw, dh);
  }

  const textX = margin + (logo ? logoSlot + 5 : 0);
  const refBoxW = 56;
  const textMaxW = pageWidth - margin - refBoxW - 4 - textX;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  const nameLines = doc.splitTextToSize(compName.toUpperCase(), textMaxW) as string[];
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  const metaLines: string[] = [
    `CR No: ${crNo}  |  Tax Reg: ${taxId}`,
    ...(doc.splitTextToSize(`${pdfAddress}${pdfPhone}`, textMaxW) as string[])
  ];

  const nameLH = 5;
  const metaLH = 3.7;
  const textH = nameLines.length * nameLH + metaLines.length * metaLH;
  let ty = headerTop + Math.max(0, (logoSlot - textH) / 2) + 3.6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(15, 23, 42); // slate-900
  nameLines.forEach((ln) => { doc.text(ln, textX, ty); ty += nameLH; });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  metaLines.forEach((ln) => { doc.text(ln, textX, ty); ty += metaLH; });

  // Voucher reference block (right aligned, vertically centred against the logo)
  const refH = 4.8 + 4.2 + 4.2;
  let ry = headerTop + (logoSlot - refH) / 2 + 3.6;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(180, 83, 9); // amber-700
  doc.text(`VOUCHER REF: ${refNo}`, pageWidth - margin, ry, { align: 'right' });
  ry += 4.8;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(`Settlement Date: ${record.settlementDate}`, pageWidth - margin, ry, { align: 'right' });
  ry += 4.2;
  doc.text(`Effective LWD: ${effectiveLWD}`, pageWidth - margin, ry, { align: 'right' });

  currentY = headerTop + logoSlot + 3;
  doc.setDrawColor(217, 119, 6); // amber-600
  doc.setLineWidth(0.8);
  doc.line(margin, currentY, pageWidth - margin, currentY);

  // Document Title Box
  currentY += 4;
  doc.setFillColor(254, 243, 199); // amber-100
  doc.setDrawColor(245, 158, 11); // amber-500
  doc.setLineWidth(0.3);
  doc.roundedRect(14, currentY, pageWidth - 28, 12, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(146, 64, 14); // amber-800
  doc.text('FINAL SETTLEMENT & END OF SERVICE CLEARANCE VOUCHER', pageWidth / 2, currentY + 5.5, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text('State of Qatar Labour Law No. 14 of 2004 Compliance (Articles 54, 72 & 79)', pageWidth / 2, currentY + 9.5, { align: 'center' });

  currentY += 15;

  // Employee Particulars Table
  autoTable(doc, {
    startY: currentY,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, valign: 'middle' },
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    body: [
      [
        { content: 'Employee Name:', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: record.employeeName, styles: { fontStyle: 'bold' } },
        { content: 'Employee ID:', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: record.empNo, styles: { fontStyle: 'bold', textColor: [180, 83, 9] } }
      ],
      [
        { content: 'QID Number:', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: record.qid },
        { content: 'Designation:', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: record.designation }
      ],
      [
        { content: 'Department:', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: record.department },
        { content: 'Exit Reason:', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: record.reasonForLeaving }
      ],
      [
        { content: 'Date of Joining:', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: record.doj },
        { content: 'Last Working Day:', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: effectiveLWD, styles: { fontStyle: 'bold', textColor: [180, 83, 9] } }
      ],
      [
        { content: 'Service Duration:', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: record.serviceYearsFormatted, styles: { fontStyle: 'bold', textColor: [180, 83, 9] } },
        { content: 'Basic Monthly Wage:', styles: { fontStyle: 'bold', fillColor: [241, 245, 249] } },
        { content: `QAR ${record.basicSalary.toLocaleString()} (Daily: QAR ${record.dailyBasicSalary.toFixed(2)})` }
      ]
    ]
  });

  currentY = (doc as any).lastAutoTable.finalY + 4;

  // Breakdown Ledger Table
  const calcBody: any[] = [
    [
      { content: 'A. STATUTORY & CONTRACTUAL EARNINGS', colSpan: 4, styles: { fontStyle: 'bold', fillColor: [241, 245, 249], textColor: [30, 41, 59] } }
    ],
    [
      '1',
      'Article 54 End-of-Service Benefit (EOSB Gratuity)\n21 days basic wage per completed year of continuous service.',
      `${record.gratuityDays} Days`,
      `+ QAR ${record.gratuityAmount.toFixed(2)}`
    ],
    [
      '2',
      `Article 79 Unutilized Annual Leave Salary Encashment\nAccrued leave balance encashed at basic daily wage rate (QAR ${record.dailyBasicSalary.toFixed(2)}/day).`,
      `${record.unutilizedLeaveDays.toFixed(1)} Days`,
      `+ QAR ${record.leaveEncashmentAmount.toFixed(2)}`
    ]
  ];

  if (record.proratedDays > 0) {
    calcBody.push([
      '3',
      `Final Month Pro-Rated Working Days Pay\nPay for ${record.proratedDays} days worked up to last working day.`,
      `${record.proratedDays} Days`,
      `+ QAR ${record.proratedSalaryAmount.toFixed(2)}`
    ]);
  }

  if (record.otherAdditions > 0) {
    calcBody.push([
      '4',
      `Other Approved Additions & Allowances\n${record.otherAdditionsNotes || 'Air ticket / relocation / expense reimbursement'}`,
      'Approved',
      `+ QAR ${record.otherAdditions.toFixed(2)}`
    ]);
  }

  if (record.pendingLoansDeduction > 0 || record.otherDeductions > 0) {
    calcBody.push([
      { content: 'B. AUTHORIZED DEDUCTIONS & ADVANCES RECOVERY', colSpan: 4, styles: { fontStyle: 'bold', fillColor: [241, 245, 249], textColor: [190, 18, 60] } }
    ]);
  }

  if (record.pendingLoansDeduction > 0) {
    calcBody.push([
      '5',
      'Active Loans & Salary Advances Full Recovery\nFull recovery and settlement of outstanding company loans.',
      'Full Clearance',
      `- QAR ${record.pendingLoansDeduction.toFixed(2)}`
    ]);
  }

  if (record.otherDeductions > 0) {
    calcBody.push([
      '6',
      `Other Deductions & Asset Clearances\n${record.otherDeductionsNotes || 'Deductions as per exit clearance'}`,
      'Authorized',
      `- QAR ${record.otherDeductions.toFixed(2)}`
    ]);
  }

  autoTable(doc, {
    startY: currentY,
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, valign: 'middle' },
    head: [['#', 'Entitlement / Deduction Description', 'Basis / Days', 'Amount (QAR)']],
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 105 },
      2: { cellWidth: 32, halign: 'right', fontStyle: 'bold' },
      3: { cellWidth: 37, halign: 'right', fontStyle: 'bold' }
    },
    body: calcBody
  });

  currentY = (doc as any).lastAutoTable.finalY + 4;

  // Net Payable Highlight Box
  doc.setFillColor(236, 253, 245); // emerald-50
  doc.setDrawColor(5, 150, 105); // emerald-600
  doc.setLineWidth(0.6);
  doc.roundedRect(14, currentY, pageWidth - 28, 12, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(6, 95, 70); // emerald-800
  doc.text('NET FINAL SETTLEMENT PAYOUT:', 18, currentY + 5.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(4, 120, 87);
  doc.text('Disbursed via WPS Bank Transfer / Corporate Cheque', 18, currentY + 9.5);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(4, 120, 87);
  doc.text(`QAR ${record.netSettlementPayout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, pageWidth - 18, currentY + 7.5, { align: 'right' });

  currentY += 16;

  // Legal Discharge Clause
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.2);
  doc.roundedRect(14, currentY, pageWidth - 28, 20, 1, 1, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42);
  doc.text('EMPLOYEE FULL & FINAL CLEARANCE & DISCHARGE ACKNOWLEDGEMENT:', 17, currentY + 4);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(71, 85, 105);
  const dischargeText = `I, ${record.employeeName} (QID: ${record.qid}, Emp No: ${record.empNo}), confirm that the detailed calculations represent the full and final settlement of all my financial rights, basic wages, overtime, allowances, unutilized leave encashment (Art. 79), and End of Service Gratuity (Art. 54) due to me from ${compName} under Qatar Labour Law No. 14 of 2004 and my employment contract. Upon receipt of the Net Final Settlement Payout of QAR ${record.netSettlementPayout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}, I confirm that the Company has fully discharged all its legal and contractual liabilities towards me, and I declare that I have no further claims, dues, or actions whatsoever against the Company.`;
  const splitText = doc.splitTextToSize(dischargeText, pageWidth - 34);
  doc.text(splitText, 17, currentY + 8);

  currentY += 24;

  // 4 Signature Boxes
  const sigBoxWidth = (pageWidth - 28 - 9) / 4;
  const sigTitles = [
    { title: 'PREPARED BY', sub: `HR & Payroll\n${record.createdOn}` },
    { title: 'CHECKED & AUDITED', sub: 'Finance & Accounts\nInternal Audit' },
    { title: 'APPROVED BY', sub: `General Manager\n${compName}` },
    { title: 'EMPLOYEE SIGNATURE', sub: `Received & Discharged\n${record.employeeName}` }
  ];

  sigTitles.forEach((st, idx) => {
    const x = 14 + idx * (sigBoxWidth + 3);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(203, 213, 225);
    doc.roundedRect(x, currentY, sigBoxWidth, 24, 1, 1, 'D');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text(st.title, x + sigBoxWidth / 2, currentY + 4, { align: 'center' });

    doc.setDrawColor(148, 163, 184);
    doc.setLineDashPattern([1, 1], 0);
    doc.line(x + 3, currentY + 12, x + sigBoxWidth - 3, currentY + 12);
    doc.setLineDashPattern([], 0);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(100, 116, 139);
    const subLines = doc.splitTextToSize(st.sub, sigBoxWidth - 4) as string[];
    doc.text(subLines, x + sigBoxWidth / 2, currentY + 15.5, { align: 'center' });
  });

  // Save PDF
  const safeName = record.employeeName.replace(/[^a-zA-Z0-9]/g, '_');
  doc.save(`Final_Settlement_Voucher_${record.empNo}_${safeName}.pdf`);
}
