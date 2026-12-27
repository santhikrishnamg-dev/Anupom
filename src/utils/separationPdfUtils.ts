import { SeparationRequest, Employee, CompanyProfile, DCFDepartment } from '../types';
import { 
  OFFICIAL_LOGO_URL, 
  OFFICIAL_SEAL_IMG_URL, 
  OFFICIAL_HR_SIGNATURE_URL, 
  OFFICIAL_GM_SIGNATURE_URL 
} from '../components/OfficialLetterHead';
import {
  DEFAULT_COMPANY_NAME_EN,
  DEFAULT_COMPANY_NAME_AR,
  translateCompanyNameToArabic,
} from './companyBrandSync';

function triggerIframePrint(htmlContent: string) {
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
    iframe.remove();
    return;
  }

  doc.open();
  doc.write(htmlContent);
  doc.close();

  iframe.contentWindow?.focus();
  setTimeout(() => {
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 6000);
  }, 400);
}

/**
 * Printable Resignation Acceptance or Termination Notice Letter
 */
export function printSeparationLetter(
  req: SeparationRequest,
  emp: Employee,
  company?: CompanyProfile | null
) {
  const isResignation = req.requestType === 'Resignation';
  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const compNameAr =
    company?.nameArabic?.trim() ||
    (company?.name?.trim() ? translateCompanyNameToArabic(company.name) : DEFAULT_COMPANY_NAME_AR);
  const crNo = company?.crNumber || '';
  const address = company?.address || '';
  const phone = company?.phone || '';
  const email = company?.email || '';

  const docTitleEn = isResignation ? 'FORMAL ACCEPTANCE OF RESIGNATION' : 'NOTICE OF EMPLOYMENT TERMINATION';
  const docTitleAr = isResignation ? 'قبول رسمي للاستقالة وإنهاء الخدمة' : 'إخطار رسمي بإنهاء عقد العمل';
  const refNo = req.refNo || `TC/SEP/${new Date().getFullYear()}/${req.id.slice(-3)}`;
  const issueDate = req.managementApproval?.date || req.submissionDate || new Date().toISOString().split('T')[0];
  const lastWorkDay = req.actualLastWorkingDay || req.proposedLastWorkingDay;

  const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>${docTitleEn} - ${emp.name} (${emp.empNo})</title>
      <style>
        @page { size: A4 portrait; margin: 12mm 15mm; }
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          color: #0f172a;
          background: #ffffff;
          line-height: 1.5;
          margin: 0;
          padding: 0;
          font-size: 11pt;
        }
        .header-table { width: 100%; border-bottom: 2px solid #0284c7; padding-bottom: 8px; margin-bottom: 16px; }
        .logo-img { max-height: 64px; }
        .company-title-en { font-size: 13pt; font-weight: 800; color: #0f172a; text-transform: uppercase; letter-spacing: 0.5px; }
        .company-title-ar { font-size: 13pt; font-weight: bold; color: #881337; direction: rtl; }
        .sub-meta { font-size: 8.5pt; color: #475569; margin-top: 2px; }
        .doc-badge {
          display: inline-block;
          background: #f1f5f9;
          border: 1px solid #cbd5e1;
          padding: 4px 14px;
          border-radius: 4px;
          font-size: 11pt;
          font-weight: 700;
          letter-spacing: 1px;
          margin: 12px 0 6px 0;
        }
        .meta-grid {
          display: flex;
          justify-content: space-between;
          border-top: 1px solid #e2e8f0;
          border-bottom: 1px solid #e2e8f0;
          padding: 6px 0;
          margin-bottom: 16px;
          font-size: 9.5pt;
        }
        .info-card {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 6px;
          padding: 10px 14px;
          margin-bottom: 16px;
          font-size: 9.5pt;
        }
        .info-card table { width: 100%; border-collapse: collapse; }
        .info-card td { padding: 3px 6px; }
        .info-card .label { color: #64748b; font-weight: 600; width: 18%; }
        .info-card .val { color: #0f172a; font-weight: 700; }
        .content-body p { margin: 8px 0; text-align: justify; font-size: 10pt; }
        .legal-box {
          background: #fdf2f8;
          border-left: 4px solid #be185d;
          padding: 8px 12px;
          margin: 14px 0;
          font-size: 9pt;
          color: #831843;
        }
        .steps-list { margin: 8px 0 14px 18px; padding: 0; font-size: 9.5pt; }
        .steps-list li { margin-bottom: 4px; }
        .signatures {
          margin-top: 24px;
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
          page-break-inside: avoid;
        }
        .sig-block { width: 45%; text-align: center; }
        .sig-img { max-height: 48px; margin-bottom: -10px; }
        .seal-img { max-height: 70px; opacity: 0.85; }
        .sig-line { border-top: 1px dashed #94a3b8; margin-top: 10px; padding-top: 4px; font-size: 9pt; }
        .ack-box {
          margin-top: 24px;
          border: 1px solid #cbd5e1;
          background: #f8fafc;
          border-radius: 6px;
          padding: 10px 14px;
          font-size: 8.5pt;
          page-break-inside: avoid;
        }
      </style>
    </head>
    <body>
      <!-- Header -->
      <table class="header-table">
        <tr>
          <td style="width: 15%; vertical-align: middle;">
            <img src="${OFFICIAL_LOGO_URL}" class="logo-img" alt="Company Logo" />
          </td>
          <td style="width: 55%; vertical-align: middle; text-align: left;">
            <div class="company-title-en">${compName}</div>
            <div class="sub-meta">Commercial Registration No: <strong>${crNo}</strong> • Doha, State of Qatar</div>
            <div class="sub-meta">Tel: ${phone} • Email: ${email}</div>
          </td>
          <td style="width: 30%; vertical-align: middle; text-align: right;">
            <div class="company-title-ar">${compNameAr}</div>
            <div class="sub-meta" style="direction: rtl;">سجل تجاري: ${crNo} • الدوحة - قطر</div>
          </td>
        </tr>
      </table>

      <!-- Document Header -->
      <div style="text-align: center;">
        <div class="doc-badge">${docTitleEn}</div>
        <div style="font-size: 10pt; color: #881337; font-weight: bold; direction: rtl;">${docTitleAr}</div>
      </div>

      <!-- Ref & Date -->
      <div class="meta-grid">
        <div><strong>Ref No:</strong> ${refNo}</div>
        <div><strong>Date of Issue:</strong> ${issueDate}</div>
        <div><strong>State of Qatar</strong></div>
      </div>

      <!-- Employee Information Card -->
      <div class="info-card">
        <table>
          <tr>
            <td class="label">Employee Name:</td>
            <td class="val">${emp.name}</td>
            <td class="label">Employee ID:</td>
            <td class="val">${emp.empNo}</td>
          </tr>
          <tr>
            <td class="label">Designation:</td>
            <td class="val">${emp.designation}</td>
            <td class="label">QID No:</td>
            <td class="val">${emp.qid || 'N/A'}</td>
          </tr>
          <tr>
            <td class="label">Department:</td>
            <td class="val">${emp.department}</td>
            <td class="label">Project / Site:</td>
            <td class="val">${emp.project || 'General'}</td>
          </tr>
          <tr>
            <td class="label">Date of Joining:</td>
            <td class="val">${emp.doj || 'N/A'}</td>
            <td class="label">Last Working Day:</td>
            <td class="val" style="color: #be185d;">${lastWorkDay}</td>
          </tr>
        </table>
      </div>

      <!-- Content -->
      <div class="content-body">
        <p>Dear <strong>${emp.name}</strong>,</p>

        ${isResignation ? `
          <p>
            With reference to your formal resignation letter dated <strong>${req.noticeDate}</strong>, the Management of <strong>${compName}</strong> hereby formally confirms acceptance of your resignation from the position of <strong>${emp.designation}</strong>.
          </p>
          <p>
            In accordance with your employment agreement and mutual agreement under <strong>State of Qatar Labour Law No. (14) of 2004 (Article 49 & 54)</strong>, your final working day with the Company shall be <strong>${lastWorkDay}</strong>.
          </p>
        ` : `
          <p>
            This letter serves as formal notification that your employment with <strong>${compName}</strong> as <strong>${emp.designation}</strong> is hereby terminated effective from the close of business on <strong>${lastWorkDay}</strong>.
          </p>
          <p>
            <strong>Reason for Termination:</strong> ${req.reason}. ${req.detailedNotes ? `(${req.detailedNotes})` : ''}
          </p>
          <p>
            This action has been taken in full adherence to the provisions of <strong>State of Qatar Labour Law No. (14) of 2004</strong> and the terms of your limited/unlimited employment contract.
          </p>
        `}

        <div class="legal-box">
          <strong>Mandatory Departmental Clearance & Settlement Protocol:</strong><br/>
          As per ${compName} Standard Operating Procedure, all final statutory settlements (including End of Service Gratuity under Article 54, unutilized annual leave encashment under Article 79, and pending monthly wages) remain conditionally locked and will be disbursed only upon 100% completion of the <strong>Departmental Clearance Form (DCF)</strong>.
        </div>

        <p><strong>Required Handover & Clearance Steps:</strong></p>
        <ol class="steps-list">
          <li><strong>Site Operations:</strong> Return all site access gate passes, security passes, project drawings, documents, company tools, safety equipment/PPE, and handover daily site logs.</li>
          <li><strong>Central Store / Assets:</strong> Surrender company vehicles, equipment, power tools, specialized apparel, and obtain storekeeper clearance.</li>
          <li><strong>IT & Digital Systems:</strong> Deactivate email/ERP access and surrender company laptops, tablets, phones, and corporate SIM cards.</li>
          <li><strong>Accounts & Finance:</strong> Reconcile all outstanding petty cash advances, corporate cards, and resolve personal loan/advance balances.</li>
          <li><strong>Human Resources:</strong> Surrender original QID for exit permit/transfer processing and return health insurance cards.</li>
        </ol>

        <p>
          We thank you for your service and contributions to ${compName} and wish you the very best in your future endeavors.
        </p>
      </div>

      <!-- Signatures -->
      <div class="signatures">
        <div class="sig-block">
          <img src="${OFFICIAL_HR_SIGNATURE_URL}" class="sig-img" alt="HR Signature" /><br/>
          <img src="${OFFICIAL_SEAL_IMG_URL}" class="seal-img" alt="Official Seal" />
          <div class="sig-line">
            <strong>Authorized Signatory</strong><br/>
            Head of Human Resources & Admin<br/>
            ${compName}
          </div>
        </div>

        <div class="sig-block">
          <img src="${OFFICIAL_GM_SIGNATURE_URL}" class="sig-img" alt="GM Signature" /><br/>
          <div style="height: 38px;"></div>
          <div class="sig-line">
            <strong>General Manager</strong><br/>
            General Manager<br/>
            ${compName}
          </div>
        </div>
      </div>

      <!-- Employee Acknowledgment -->
      <div class="ack-box">
        <strong>EMPLOYEE RECEIPT & ACKNOWLEDGMENT:</strong><br/>
        I, <strong>${emp.name}</strong> (QID: ${emp.qid || '__________________'}), hereby acknowledge receipt of this formal letter. I understand the requirements of the Departmental Clearance Form (DCF) and agree to complete all handovers prior to the release of my Final Settlement.
        <br/><br/>
        Signature: __________________________ &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Date: ____________________
      </div>
    </body>
    </html>
  `;

  triggerIframePrint(html);
}

/**
 * Printable Departmental Clearance Form (DCF) Certificate
 */
export function printDCFForm(
  req: SeparationRequest,
  emp: Employee,
  company?: CompanyProfile | null
) {
  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const crNo = company?.crNumber || '';
  const dcf = req.dcf;
  const dcfNo = dcf?.dcfNumber || `TC/DCF/${new Date().getFullYear()}/${req.id.slice(-3)}`;
  const genDate = dcf?.generatedDate || req.submissionDate;
  const lastWorkDay = req.actualLastWorkingDay || req.proposedLastWorkingDay;

  const departments: DCFDepartment[] = ['Site', 'Store/Assets', 'IT', 'Accounts', 'HR'];

  const rowsHtml = departments.map((dept, idx) => {
    const row = dcf?.rows[dept];
    const isCleared = row?.status === 'Cleared';
    const isPending = row?.status === 'Pending';
    const statusColor = isCleared ? '#059669' : isPending ? '#d97706' : '#dc2626';

    const checklistHtml = (row?.checklist || []).map(item => `
      <div style="margin-bottom: 2px; font-size: 8pt; color: ${item.checked ? '#0f172a' : '#64748b'};">
        ${item.checked ? '☑' : '☐'} ${item.label}
      </div>
    `).join('');

    return `
      <tr style="border-bottom: 1px solid #cbd5e1; background: ${idx % 2 === 0 ? '#ffffff' : '#f8fafc'};">
        <td style="padding: 8px 10px; font-weight: bold; vertical-align: top; width: 18%;">
          ${idx + 1}. ${row?.departmentLabel || dept}<br/>
          <span style="font-size: 8pt; font-weight: normal; color: #64748b;">Dept Code: ${dept}</span>
        </td>
        <td style="padding: 8px 10px; vertical-align: top; width: 42%;">
          <div style="font-weight: 600; font-size: 8.5pt; color: #334155; margin-bottom: 4px;">Clearance Items / Checklist:</div>
          ${checklistHtml}
          <div style="margin-top: 6px; font-size: 8pt; color: #1e293b; font-style: italic;">
            <strong>Remarks:</strong> ${row?.remarks || 'None'}
          </div>
        </td>
        <td style="padding: 8px 10px; text-align: center; vertical-align: top; width: 15%;">
          <span style="display: inline-block; padding: 3px 8px; border-radius: 4px; font-weight: bold; font-size: 8.5pt; color: #ffffff; background: ${statusColor};">
            ${row?.status || 'Pending'}
          </span>
          ${row?.date ? `<div style="font-size: 7.5pt; color: #475569; margin-top: 4px;">Date: ${row.date}</div>` : ''}
        </td>
        <td style="padding: 8px 10px; text-align: left; vertical-align: top; width: 25%;">
          ${row?.signatoryName ? `
            <div style="font-weight: bold; font-size: 9pt; color: #0f172a;">${row.signatoryName}</div>
            <div style="font-size: 8pt; color: #64748b;">${row.signatoryRole || 'Signatory'}</div>
            <div style="margin-top: 4px; font-size: 7.5pt; color: #059669; font-weight: 600;">✓ Verified & Signed</div>
          ` : `
            <div style="border-bottom: 1px dashed #94a3b8; height: 24px; margin-bottom: 2px;"></div>
            <div style="font-size: 7.5pt; color: #94a3b8; text-align: center;">Authorized Sign & Stamp</div>
          `}
        </td>
      </tr>
    `;
  }).join('');

  const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>Departmental Clearance Form (DCF) - ${emp.name}</title>
      <style>
        @page { size: A4 portrait; margin: 10mm 12mm; }
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          color: #0f172a;
          background: #ffffff;
          line-height: 1.4;
          margin: 0;
          padding: 0;
          font-size: 9.5pt;
        }
        .header-table { width: 100%; border-bottom: 2px solid #0284c7; padding-bottom: 6px; margin-bottom: 10px; }
        .logo-img { max-height: 56px; }
        .title-box { text-align: center; margin-bottom: 10px; }
        .title-main { font-size: 13pt; font-weight: 800; color: #0f172a; letter-spacing: 0.5px; }
        .title-ar { font-size: 11pt; font-weight: bold; color: #881337; direction: rtl; }
        .badge {
          display: inline-block;
          background: #f1f5f9;
          border: 1px solid #cbd5e1;
          padding: 2px 10px;
          border-radius: 4px;
          font-size: 9pt;
          font-weight: 700;
        }
        .meta-strip {
          display: flex;
          justify-content: space-between;
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          padding: 6px 12px;
          border-radius: 6px;
          margin-bottom: 10px;
          font-size: 8.5pt;
        }
        .meta-strip div strong { color: #0f172a; }
        .dcf-table { width: 100%; border-collapse: collapse; border: 1px solid #cbd5e1; margin-bottom: 12px; }
        .dcf-table th { background: #0f172a; color: #ffffff; padding: 6px 10px; font-size: 8.5pt; text-align: left; }
        .status-summary {
          border: 1px solid #cbd5e1;
          background: ${dcf?.allCleared ? '#ecfdf5' : '#fffbeb'};
          padding: 8px 12px;
          border-radius: 6px;
          margin-bottom: 12px;
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 9pt;
        }
        .signatures-grid {
          display: flex;
          justify-content: space-between;
          margin-top: 14px;
          border-top: 1px solid #cbd5e1;
          padding-top: 10px;
          page-break-inside: avoid;
        }
        .sig-col { width: 48%; }
        .sig-box { border: 1px solid #e2e8f0; border-radius: 4px; padding: 8px; font-size: 8pt; background: #f8fafc; }
      </style>
    </head>
    <body>
      <!-- Header -->
      <table class="header-table">
        <tr>
          <td style="width: 15%; vertical-align: middle;">
            <img src="${OFFICIAL_LOGO_URL}" class="logo-img" alt="Company Logo" />
          </td>
          <td style="width: 55%; vertical-align: middle;">
            <div style="font-size: 11pt; font-weight: bold; text-transform: uppercase;">${compName}</div>
            <div style="font-size: 8pt; color: #475569;">Commercial Registration: ${crNo} • Doha, Qatar</div>
          </td>
          <td style="width: 30%; vertical-align: middle; text-align: right;">
            <div class="badge">DCF No: ${dcfNo}</div>
            <div style="font-size: 8pt; color: #475569; margin-top: 4px;">Issued: ${genDate}</div>
          </td>
        </tr>
      </table>

      <!-- Title -->
      <div class="title-box">
        <div class="title-main">DEPARTMENTAL CLEARANCE FORM (DCF)</div>
        <div class="title-ar">نموذج براءة الذمة وإخلاء الطرف بين الأقسام</div>
      </div>

      <!-- Employee Details Strip -->
      <div class="meta-strip">
        <div><strong>Employee:</strong> ${emp.name} (${emp.empNo})</div>
        <div><strong>QID:</strong> ${emp.qid || 'N/A'}</div>
        <div><strong>Designation:</strong> ${emp.designation}</div>
        <div><strong>Dept/Project:</strong> ${emp.department}</div>
        <div><strong>Last Day:</strong> <span style="color: #be185d; font-weight: bold;">${lastWorkDay}</span></div>
      </div>

      <!-- Status Banner -->
      <div class="status-summary">
        <div>
          <strong>Clearance Status:</strong> 
          ${dcf?.allCleared 
            ? '<span style="color: #059669; font-weight: bold;">✓ 100% CLEARED ACROSS ALL 5 DEPARTMENTS</span>' 
            : '<span style="color: #d97706; font-weight: bold;">⏳ IN PROGRESS (Clearance Pending from one or more departments)</span>'
          }
        </div>
        <div>
          <strong>Final Settlement Lock:</strong>
          ${dcf?.allCleared 
            ? '<span style="color: #059669; font-weight: bold;">UNLOCKED FOR DISBURSEMENT</span>'
            : '<span style="color: #dc2626; font-weight: bold;">🔒 LOCKED (Settlement cannot be paid until all cleared)</span>'
          }
        </div>
      </div>

      <!-- Department Rows Table -->
      <table class="dcf-table">
        <thead>
          <tr>
            <th>Department / Unit</th>
            <th>Required Checkpoints & Asset Verification</th>
            <th style="text-align: center;">Status & Date</th>
            <th>Signatory Verification</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      <!-- Declarations and Sign-offs -->
      <div class="signatures-grid">
        <div class="sig-col">
          <div class="sig-box">
            <strong>EMPLOYEE CLEARANCE DECLARATION:</strong><br/>
            I hereby certify that I have handed over all company-owned properties, vehicles, equipment, documentation, files, access keys, and security passes in my custody. I confirm that all handover protocols have been completed faithfully.
            <br/><br/>
            Employee Signature: __________________________ &nbsp;&nbsp;&nbsp;&nbsp; Date: ______________
          </div>
        </div>

        <div class="sig-col">
          <div class="sig-box">
            <strong>HR & MANAGEMENT FINAL AUTHORIZATION:</strong><br/>
            Having verified clearance from all five specified operational departments (Site, Store, IT, Accounts, HR), the Departmental Clearance is hereby formally certified and authorization is granted to unlock the Final Settlement.
            <br/><br/>
            HR Manager: ______________________ &nbsp;&nbsp;&nbsp;&nbsp; General Manager: ______________________
          </div>
        </div>
      </div>
    </body>
    </html>
  `;

  triggerIframePrint(html);
}

/**
 * Printable Final Settlement Statement Voucher
 */
export function printFinalSettlementVoucher(
  req: SeparationRequest,
  emp: Employee,
  company?: CompanyProfile | null
) {
  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const crNo = company?.crNumber || '';
  const sett = req.settlement;
  const refNo = `TC/FS/${new Date().getFullYear()}/${req.id.slice(-3)}`;
  const dateStr = sett?.approvedDate || new Date().toISOString().split('T')[0];
  const lastWorkDay = req.actualLastWorkingDay || req.proposedLastWorkingDay;

  const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>Final Settlement Statement Voucher - ${emp.name}</title>
      <style>
        @page { size: A4 portrait; margin: 10mm 14mm; }
        body {
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
          color: #0f172a;
          background: #ffffff;
          line-height: 1.4;
          margin: 0;
          padding: 0;
          font-size: 9.5pt;
        }
        .header-table { width: 100%; border-bottom: 2px solid #0284c7; padding-bottom: 6px; margin-bottom: 8px; }
        .logo-img { max-height: 56px; }
        .title-box { text-align: center; margin-bottom: 12px; }
        .title-main { font-size: 13pt; font-weight: 800; color: #0f172a; letter-spacing: 0.5px; }
        .title-ar { font-size: 11pt; font-weight: bold; color: #881337; direction: rtl; }
        .emp-grid {
          width: 100%;
          border-collapse: collapse;
          border: 1px solid #cbd5e1;
          background: #f8fafc;
          margin-bottom: 12px;
          font-size: 9pt;
        }
        .emp-grid td { padding: 4px 8px; border: 1px solid #e2e8f0; }
        .emp-grid .lbl { color: #475569; font-weight: 600; width: 20%; }
        .emp-grid .val { color: #0f172a; font-weight: 700; width: 30%; }
        .calc-table { width: 100%; border-collapse: collapse; border: 1px solid #94a3b8; margin-bottom: 12px; }
        .calc-table th { background: #0f172a; color: #ffffff; padding: 6px 10px; font-size: 8.5pt; text-align: left; }
        .calc-table td { padding: 5px 10px; border-bottom: 1px solid #e2e8f0; font-size: 9pt; }
        .calc-table .amt { text-align: right; font-family: monospace; font-weight: 700; }
        .section-header { background: #e2e8f0; font-weight: bold; color: #1e293b; font-size: 8.5pt; }
        .total-row { background: #f1f5f9; font-weight: bold; font-size: 9.5pt; border-top: 2px solid #94a3b8; }
        .net-box {
          background: #ecfdf5;
          border: 2px solid #059669;
          border-radius: 6px;
          padding: 10px 16px;
          margin-bottom: 14px;
          display: flex;
          justify-content: space-between;
          align-items: center;
        }
        .net-amt { font-size: 15pt; font-family: monospace; font-weight: 800; color: #065f46; }
        .sigs {
          display: flex;
          justify-content: space-between;
          margin-top: 18px;
          page-break-inside: avoid;
        }
        .sig-cell { width: 23%; text-align: center; border: 1px solid #cbd5e1; border-radius: 4px; padding: 8px 4px; font-size: 7.5pt; background: #f8fafc; }
        .sig-line { border-top: 1px dashed #94a3b8; margin-top: 36px; padding-top: 4px; }
        .discharge-text {
          font-size: 8pt;
          color: #475569;
          border: 1px solid #e2e8f0;
          background: #fafafa;
          padding: 8px 10px;
          border-radius: 4px;
          margin-top: 12px;
          line-height: 1.35;
        }
      </style>
    </head>
    <body>
      <!-- Header -->
      <table class="header-table">
        <tr>
          <td style="width: 15%; vertical-align: middle;">
            <img src="${OFFICIAL_LOGO_URL}" class="logo-img" alt="Company Logo" />
          </td>
          <td style="width: 55%; vertical-align: middle;">
            <div style="font-size: 11pt; font-weight: bold; text-transform: uppercase;">${compName}</div>
            <div style="font-size: 8pt; color: #475569;">Commercial Registration: ${crNo} • Doha, Qatar</div>
          </td>
          <td style="width: 30%; vertical-align: middle; text-align: right;">
            <div style="font-weight: bold; font-size: 9pt;">Voucher Ref: ${refNo}</div>
            <div style="font-size: 8pt; color: #475569;">Date: ${dateStr}</div>
          </td>
        </tr>
      </table>

      <!-- Title -->
      <div class="title-box">
        <div class="title-main">FINAL SETTLEMENT STATEMENT VOUCHER</div>
        <div class="title-ar">كشف حساب المستحقات النهائية وتصفية نهاية الخدمة</div>
      </div>

      <!-- Employee Details Grid -->
      <table class="emp-grid">
        <tr>
          <td class="lbl">Employee Name:</td>
          <td class="val">${emp.name}</td>
          <td class="lbl">Employee ID:</td>
          <td class="val">${emp.empNo}</td>
        </tr>
        <tr>
          <td class="lbl">Designation:</td>
          <td class="val">${emp.designation}</td>
          <td class="lbl">QID Number:</td>
          <td class="val">${emp.qid || 'N/A'}</td>
        </tr>
        <tr>
          <td class="lbl">Department / Project:</td>
          <td class="val">${emp.department}</td>
          <td class="lbl">Date of Joining:</td>
          <td class="val">${emp.doj || 'N/A'}</td>
        </tr>
        <tr>
          <td class="lbl">Reason for Separation:</td>
          <td class="val">${req.requestType} (${req.reason})</td>
          <td class="lbl">Last Working Day:</td>
          <td class="val" style="color: #be185d;">${lastWorkDay}</td>
        </tr>
        <tr>
          <td class="lbl">Total Service Tenure:</td>
          <td class="val">${sett?.serviceYearsFormatted || 'N/A'} (${sett?.serviceDays || 0} Days)</td>
          <td class="lbl">Basic Monthly Wage:</td>
          <td class="val">QAR ${(sett?.basicSalary || emp.basicSalary || 0).toLocaleString()} (Daily: QAR ${sett?.dailyBasicSalary || 0})</td>
        </tr>
      </table>

      <!-- Earnings & Deductions Breakdown Table -->
      <table class="calc-table">
        <thead>
          <tr>
            <th style="width: 8%;">S.No</th>
            <th style="width: 67%;">Description & Statutory Calculation Basis</th>
            <th style="width: 25%; text-align: right;">Amount (QAR)</th>
          </tr>
        </thead>
        <tbody>
          <!-- Earnings -->
          <tr class="section-header">
            <td colspan="3">A. GROSS STATUTORY & CONTRACTUAL ENTITLEMENTS</td>
          </tr>
          <tr>
            <td>1</td>
            <td>
              <strong>End-of-Service Gratuity (EOSB)</strong><br/>
              <span style="font-size: 8pt; color: #64748b;">
                As per Qatar Labour Law Article 54 (21 days basic salary per year). Completed years: ${sett?.completedYearsDecimal || 0} years.
              </span>
            </td>
            <td class="amt">QAR ${(sett?.gratuityAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
          <tr>
            <td>2</td>
            <td>
              <strong>Unutilized Leave Salary Encashment</strong><br/>
              <span style="font-size: 8pt; color: #64748b;">
                As per Qatar Labour Law Article 79: ${sett?.unutilizedLeaveDays || 0} days × QAR ${sett?.dailyBasicSalary || 0} basic daily wage.
              </span>
            </td>
            <td class="amt">QAR ${(sett?.leaveSalaryAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
          <tr>
            <td>3</td>
            <td>
              <strong>Pending Working Salary for Final Month</strong><br/>
              <span style="font-size: 8pt; color: #64748b;">
                Payable for worked period (${sett?.pendingSalaryDays || 0} days) up to last working day (${lastWorkDay}).
              </span>
            </td>
            <td class="amt">QAR ${(sett?.pendingSalaryAmount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
          ${(sett?.airTicketRepatriation || 0) > 0 ? `
            <tr>
              <td>4</td>
              <td>
                <strong>Repatriation Air Ticket Allowance</strong><br/>
                <span style="font-size: 8pt; color: #64748b;">Return flight entitlement to home country under Qatar Labour Law Article 57.</span>
              </td>
              <td class="amt">QAR ${(sett?.airTicketRepatriation || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
          ` : ''}
          ${(sett?.otherAdditions || 0) > 0 ? `
            <tr>
              <td>5</td>
              <td><strong>Other Additions / Allowances:</strong> ${sett?.otherAdditionsReason || 'Special Bonus / Overtime adjustment'}</td>
              <td class="amt">QAR ${(sett?.otherAdditions || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
          ` : ''}
          <tr class="total-row">
            <td colspan="2">TOTAL GROSS ENTITLEMENTS (A)</td>
            <td class="amt">QAR ${(sett?.totalGrossSettlement || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>

          <!-- Deductions -->
          <tr class="section-header">
            <td colspan="3">B. RECOVERIES & AUTHORIZED DEDUCTIONS</td>
          </tr>
          <tr>
            <td>1</td>
            <td>Outstanding Salary Advance / Petty Cash Balance</td>
            <td class="amt">QAR ${(sett?.deductionsAdvance || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
          <tr>
            <td>2</td>
            <td>Staff Personal Loan Deductions</td>
            <td class="amt">QAR ${(sett?.deductionsLoan || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
          <tr>
            <td>3</td>
            <td>Unreturned / Damaged Asset Recovery (per DCF clearance)</td>
            <td class="amt">QAR ${(sett?.deductionsAssetDamage || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
          ${(sett?.deductionsOther || 0) > 0 ? `
            <tr>
              <td>4</td>
              <td>Other Deductions: ${sett?.deductionsOtherReason || 'Administrative recovery'}</td>
              <td class="amt">QAR ${(sett?.deductionsOther || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            </tr>
          ` : ''}
          <tr class="total-row">
            <td colspan="2">TOTAL DEDUCTIONS (B)</td>
            <td class="amt" style="color: #dc2626;">-QAR ${(sett?.totalDeductions || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
        </tbody>
      </table>

      <!-- Net Payable Card -->
      <div class="net-box">
        <div>
          <div style="font-size: 10pt; font-weight: bold; color: #064e3b; text-transform: uppercase;">NET FINAL SETTLEMENT AMOUNT PAYABLE (A - B)</div>
          <div style="font-size: 8.5pt; color: #047857; margin-top: 2px;">
            Payment Method: <strong>${sett?.disbursementMethod || 'WPS Bank Transfer'}</strong> 
            ${sett?.paymentReference ? `• Ref: <strong>${sett.paymentReference}</strong>` : ''}
          </div>
        </div>
        <div class="net-amt">QAR ${(sett?.netPayable || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
      </div>

      <!-- Legal Discharge Acknowledgment -->
      <div class="discharge-text">
        <strong>FULL & FINAL SETTLEMENT DISCHARGE VOUCHER:</strong><br/>
        I, <strong>${emp.name}</strong>, hereby acknowledge receipt of the sum of <strong>QAR ${(sett?.netPayable || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong> as full and final settlement of all my financial dues, gratuity, leave salary, and wages from <strong>${compName}</strong>. I hereby release and discharge the Company from all claims, rights, and demands under Qatar Labour Law No. (14) of 2004 or my employment contract.
      </div>

      <!-- 4 Signatures Grid -->
      <div class="sigs">
        <div class="sig-cell">
          <strong>PREPARED BY:</strong><br/>
          <div class="sig-line">
            HR Officer / Timekeeper<br/>
            ${compName}
          </div>
        </div>

        <div class="sig-cell">
          <strong>VERIFIED BY:</strong><br/>
          <div class="sig-line">
            Accounts & Finance<br/>
            ${compName}
          </div>
        </div>

        <div class="sig-cell">
          <strong>APPROVED BY:</strong><br/>
          <div class="sig-line">
            General Manager<br/>
            ${compName}
          </div>
        </div>

        <div class="sig-cell">
          <strong>RECEIVED & DISCHARGED BY:</strong><br/>
          <div class="sig-line">
            Employee Signature<br/>
            ${emp.name}
          </div>
        </div>
      </div>
    </body>
    </html>
  `;

  triggerIframePrint(html);
}
