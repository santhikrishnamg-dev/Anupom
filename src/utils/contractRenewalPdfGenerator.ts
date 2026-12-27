import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import { Employee, CompanyProfile } from '../types';
import { COMPANY_LOGO_URL, COMPANY_LOGO_DATA_URL } from '../components/companyLogoData';
import { 
  OFFICIAL_HR_SIGNATURE_URL, 
  OFFICIAL_GM_SIGNATURE_URL, 
  OFFICIAL_SEAL_IMG_URL 
} from '../components/OfficialLetterHead';
import { printHtmlViaIframe } from './printIframe';
import {
  DEFAULT_COMPANY_NAME_EN,
  DEFAULT_COMPANY_NAME_AR,
  getCompanySlug,
  translateCompanyNameToArabic,
} from './companyBrandSync';

export interface ContractRenewalLetterOptions {
  noticeDate?: string; // Date notice is issued (defaults to 30 days prior to QID expiry or current date)
  proposedDurationYears?: number; // 1, 2, 3, or 0 for unlimited
  proposedContractType?: 'limited' | 'unlimited';
  renewalStartDate?: string;
  renewalEndDate?: string;
  revisedBasicSalary?: number;
  revisedHousingAllowance?: number;
  revisedTransportAllowance?: number;
  revisedFoodAllowance?: number;
  revisedOtherAllowance?: number;
  signatoryName?: string;
  signatoryTitle?: string;
  customNotes?: string;
  refNo?: string;
}

/**
 * Calculates continuous service years and months from DOJ
 */
export function calculateTenure(dojStr?: string, refDateStr?: string): { years: number; months: number; text: string } {
  if (!dojStr) return { years: 0, months: 0, text: 'N/A' };
  const doj = new Date(dojStr);
  const ref = refDateStr ? new Date(refDateStr) : new Date();
  if (isNaN(doj.getTime())) return { years: 0, months: 0, text: 'N/A' };

  let years = ref.getFullYear() - doj.getFullYear();
  let months = ref.getMonth() - doj.getMonth();
  if (ref.getDate() < doj.getDate()) {
    months--;
  }
  if (months < 0) {
    years--;
    months += 12;
  }
  years = Math.max(0, years);
  months = Math.max(0, months);

  let text = '';
  if (years > 0 && months > 0) text = `${years} yr${years > 1 ? 's' : ''}, ${months} mo${months > 1 ? 's' : ''}`;
  else if (years > 0) text = `${years} year${years > 1 ? 's' : ''}`;
  else text = `${months} month${months > 1 ? 's' : ''}`;

  return { years, months, text };
}

/**
 * Formats a date string to clean standard format: DD MMMM YYYY
 */
export function formatFullDate(dateStr?: string): string {
  if (!dateStr) return 'N/A';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
}

/**
 * Generates an official reference number for the contract renewal notice
 */
export function generateRenewalRefNo(empNo?: string, dateStr?: string): string {
  const d = dateStr ? new Date(dateStr) : new Date();
  const year = d.getFullYear() || 2026;
  const month = String((d.getMonth() + 1)).padStart(2, '0');
  const code = empNo || 'STAFF';
  return `ATC/HR/CR-${year}/${month}-${code}`;
}

/**
 * Generates the full standalone HTML for the Qatar Labor Law Contract Renewal Letter
 */
export async function generateContractRenewalHTML(
  employee: Employee,
  options: ContractRenewalLetterOptions = {},
  company?: CompanyProfile
): Promise<string> {
  const compNameEn = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const compNameAr =
    company?.nameArabic?.trim() ||
    (company?.name?.trim() ? translateCompanyNameToArabic(company.name) : DEFAULT_COMPANY_NAME_AR);
  const crNumber = company?.crNumber || '';
  const taxNumber = company?.taxNumber || '';
  const phone = company?.phone || '';
  const email = company?.email || '';
  const address = company?.address || '';

  // Dates
  const qidExpiryDate = employee.qidExpiry || '2026-09-30';
  const noticeDate = options.noticeDate || new Date().toISOString().split('T')[0];
  const refNo = options.refNo || generateRenewalRefNo(employee.empNo, noticeDate);

  // Renewal period calculation
  const durationYears = options.proposedDurationYears !== undefined ? options.proposedDurationYears : 1;
  const proposedType = options.proposedContractType || employee.contractType || 'limited';
  
  // Calculate renewal start date (day after current QID/contract expiry)
  const qidExpObj = new Date(qidExpiryDate);
  const nextDayObj = new Date(qidExpObj);
  nextDayObj.setDate(nextDayObj.getDate() + 1);
  const renewalStartDate = options.renewalStartDate || nextDayObj.toISOString().split('T')[0];

  // Calculate renewal end date
  let renewalEndDate = options.renewalEndDate;
  if (!renewalEndDate && proposedType === 'limited' && durationYears > 0) {
    const endObj = new Date(nextDayObj);
    endObj.setFullYear(endObj.getFullYear() + durationYears);
    endObj.setDate(endObj.getDate() - 1);
    renewalEndDate = endObj.toISOString().split('T')[0];
  }

  // Wage structure
  const basic = options.revisedBasicSalary !== undefined ? options.revisedBasicSalary : (employee.basicSalary || 0);
  const housing = options.revisedHousingAllowance !== undefined ? options.revisedHousingAllowance : (employee.housingAllowance || 0);
  const transport = options.revisedTransportAllowance !== undefined ? options.revisedTransportAllowance : (employee.transportAllowance || 0);
  const food = options.revisedFoodAllowance !== undefined ? options.revisedFoodAllowance : (employee.foodAllowance || 0);
  const other = options.revisedOtherAllowance !== undefined ? options.revisedOtherAllowance : (employee.otherAllowance || 0);
  const gross = basic + housing + transport + food + other;

  // Signatory
  const signatoryName = options.signatoryName || 'Authorized Signatory';
  const signatoryTitle = options.signatoryTitle || 'HR & Admin Director';
  const isGM = signatoryName.toLowerCase().includes('tariq') || signatoryTitle.toLowerCase().includes('general manager');
  const signatureUrl = isGM ? OFFICIAL_GM_SIGNATURE_URL : OFFICIAL_HR_SIGNATURE_URL;

  // Continuous Service
  const tenure = calculateTenure(employee.doj, noticeDate);

  // QR Code payload
  let qrDataUrl = '';
  try {
    const qrPayload = JSON.stringify({
      issuer: compNameEn,
      doc: 'Contract Renewal Notice (30-Day QID Advance)',
      refNo: refNo,
      empNo: employee.empNo,
      empName: employee.name,
      qid: employee.qid,
      qidExpiry: qidExpiryDate,
      renewTerm: `${durationYears} Year(s) (${proposedType})`,
      effectiveDate: renewalStartDate,
      lawBasis: 'Qatar Labour Law No. 14 of 2004 (Art. 38, 40, 54) & Law 21 of 2015',
      verified: true
    });
    qrDataUrl = await QRCode.toDataURL(qrPayload, {
      margin: 1,
      width: 140,
      color: { dark: '#0f172a', light: '#ffffff' }
    });
  } catch (e) {
    console.error('Error creating QR code for contract renewal letter:', e);
  }

  const logoSrc = COMPANY_LOGO_DATA_URL || COMPANY_LOGO_URL;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${refNo} - Contract Renewal Notice - ${employee.name}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 10mm 12mm 10mm 12mm;
    }
    *, *::before, *::after {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      margin: 0;
      padding: 0;
      background-color: #ffffff;
      color: #0f172a;
      font-size: 11.5px;
      line-height: 1.45;
    }
    .page-container {
      width: 100%;
      max-width: 186mm;
      margin: 0 auto;
      padding: 2mm 0;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    /* HEADER */
    .header-table {
      width: 100%;
      border-collapse: collapse;
      border-bottom: 2px solid #b45309;
      padding-bottom: 8px;
      margin-bottom: 12px;
    }
    .header-table td {
      vertical-align: middle;
    }
    .company-logo {
      width: 58px;
      height: 58px;
      object-fit: contain;
    }
    .company-info-en {
      font-size: 13px;
      font-weight: 900;
      color: #0f172a;
      letter-spacing: -0.2px;
      text-transform: uppercase;
      margin-bottom: 2px;
    }
    .company-info-ar {
      font-size: 13px;
      font-weight: 800;
      color: #b45309;
      direction: rtl;
      font-family: "Segoe UI", Tahoma, Arial, sans-serif;
      margin-bottom: 3px;
    }
    .company-meta {
      font-size: 9px;
      color: #64748b;
      font-weight: 500;
    }

    /* REF & DATE BAR */
    .meta-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      background-color: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 5px 12px;
      margin-bottom: 12px;
      font-size: 10.5px;
    }
    .meta-item strong {
      color: #334155;
    }

    /* TITLE */
    .doc-title-box {
      text-align: center;
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
      color: #ffffff;
      padding: 9px 14px;
      border-radius: 6px;
      margin-bottom: 12px;
      border-left: 5px solid #d97706;
    }
    .doc-title-en {
      font-size: 13.5px;
      font-weight: 800;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      margin-bottom: 2px;
    }
    .doc-title-ar {
      font-size: 13px;
      font-weight: 700;
      color: #fde68a;
      direction: rtl;
      font-family: "Segoe UI", Tahoma, sans-serif;
    }
    .doc-subtitle {
      font-size: 9.5px;
      color: #cbd5e1;
      margin-top: 2px;
      font-weight: 500;
    }

    /* EMPLOYEE DETAILS GRID */
    .details-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 11px;
      font-size: 10.5px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      overflow: hidden;
    }
    .details-table th, .details-table td {
      border: 1px solid #e2e8f0;
      padding: 4px 8px;
      vertical-align: middle;
    }
    .details-table th {
      background-color: #f1f5f9;
      color: #334155;
      font-weight: 700;
      text-align: left;
      width: 20%;
    }
    .details-table td {
      background-color: #ffffff;
      color: #0f172a;
    }
    .highlight-pill {
      display: inline-block;
      padding: 1px 7px;
      border-radius: 4px;
      font-weight: 700;
      font-size: 10px;
    }
    .pill-urgent {
      background-color: #fef3c7;
      color: #92400e;
      border: 1px solid #f59e0b;
    }
    .pill-active {
      background-color: #dbeafe;
      color: #1e40af;
      border: 1px solid #93c5fd;
    }

    /* SALARY TABLE */
    .wage-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 12px;
      font-size: 10px;
      text-align: center;
      border: 1px solid #cbd5e1;
    }
    .wage-table th {
      background-color: #0f172a;
      color: #ffffff;
      padding: 5px 6px;
      font-weight: 700;
      font-size: 9.5px;
    }
    .wage-table td {
      border: 1px solid #e2e8f0;
      padding: 5px 6px;
      font-weight: 600;
      background-color: #f8fafc;
      color: #0f172a;
    }
    .wage-total {
      background-color: #fef3c7 !important;
      color: #78350f !important;
      font-weight: 800 !important;
      font-size: 11px;
    }

    /* SECTION TITLE */
    .section-heading {
      font-size: 11px;
      font-weight: 800;
      color: #0f172a;
      border-bottom: 1.5px solid #cbd5e1;
      padding-bottom: 3px;
      margin-bottom: 6px;
      text-transform: uppercase;
      letter-spacing: 0.3px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    /* CLAUSES LIST */
    .clauses-box {
      background-color: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 8px 10px;
      margin-bottom: 12px;
      font-size: 9.8px;
      color: #334155;
    }
    .clause-item {
      margin-bottom: 6px;
      line-height: 1.4;
      display: flex;
      gap: 6px;
    }
    .clause-num {
      font-weight: 800;
      color: #b45309;
      min-width: 16px;
    }
    .clause-content {
      flex: 1;
    }
    .clause-ar {
      display: block;
      color: #475569;
      direction: rtl;
      font-size: 9.2px;
      font-family: "Segoe UI", Tahoma, sans-serif;
      margin-top: 1px;
    }

    /* SIGNATURE BLOCK */
    .signatures-table {
      width: 100%;
      border-collapse: collapse;
      margin-top: 6px;
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      overflow: hidden;
    }
    .signatures-table td {
      width: 50%;
      vertical-align: top;
      padding: 8px 12px;
      background-color: #ffffff;
    }
    .signatures-table td:first-child {
      border-right: 1px solid #e2e8f0;
    }
    .sig-party-title {
      font-size: 11px;
      font-weight: 800;
      color: #0f172a;
      margin-bottom: 2px;
      text-transform: uppercase;
    }
    .sig-party-ar {
      font-size: 10px;
      font-weight: 700;
      color: #64748b;
      direction: rtl;
      font-family: "Segoe UI", Tahoma, sans-serif;
      margin-bottom: 6px;
    }
    .sig-img-container {
      height: 48px;
      display: flex;
      align-items: center;
      margin: 4px 0;
      position: relative;
    }
    .sig-img {
      max-height: 44px;
      object-fit: contain;
    }
    .seal-img {
      max-height: 52px;
      position: absolute;
      left: 110px;
      top: -6px;
      opacity: 0.88;
      pointer-events: none;
    }
    .sig-placeholder-line {
      border-bottom: 1px dashed #94a3b8;
      height: 28px;
      margin-bottom: 4px;
    }
    .sig-meta {
      font-size: 9.5px;
      color: #475569;
      line-height: 1.4;
    }

    /* FOOTER */
    .footer-table {
      width: 100%;
      border-collapse: collapse;
      border-top: 1px solid #cbd5e1;
      margin-top: 10px;
      padding-top: 6px;
      font-size: 8.5px;
      color: #64748b;
    }
    .footer-table td {
      vertical-align: middle;
    }
    .qr-img {
      width: 44px;
      height: 44px;
    }
  </style>
</head>
<body>

<div class="page-container">
  <!-- 1. CORPORATE HEADER -->
  <table class="header-table">
    <tr>
      <td style="width: 65px;">
        <img src="${logoSrc}" alt="Company Logo" class="company-logo" />
      </td>
      <td style="text-align: left; padding-left: 8px;">
        <div class="company-info-en">${compNameEn}</div>
        <div class="company-info-ar">${compNameAr}</div>
        <div class="company-meta">
          C.R. No: <strong>${crNumber}</strong> | Tax Card: <strong>${taxNumber}</strong> | Doha, State of Qatar
        </div>
      </td>
      <td style="text-align: right; font-size: 9px; color: #475569; line-height: 1.4;">
        <div>${address}</div>
        <div>Tel: ${phone} | Email: ${email}</div>
        <div style="font-weight: 700; color: #b45309; margin-top: 2px;">Qatar Labour Law Compliant (Law 14/2004)</div>
      </td>
    </tr>
  </table>

  <!-- 2. REFERENCE & NOTICE DATE -->
  <div class="meta-bar">
    <div class="meta-item">
      <span>Ref No:</span> <strong>${refNo}</strong>
    </div>
    <div class="meta-item">
      <span>Statutory Window:</span> <strong style="color: #b45309;">30 Days Advance Notice</strong>
    </div>
    <div class="meta-item">
      <span>Notice Date:</span> <strong>${formatFullDate(noticeDate)}</strong>
    </div>
  </div>

  <!-- 3. TITLE BANNER -->
  <div class="doc-title-box">
    <div class="doc-title-en">30-Day Advance Notice & Employment Contract Renewal Agreement</div>
    <div class="doc-title-ar">إشعار مسبق قبل ثلاثين يوماً واتفاقية تجديد عقد العمل وفقاً لقانون العمل القطري</div>
    <div class="doc-subtitle">Pursuant to Qatar Labour Law No. (14) of 2004, Law No. (21) of 2015 & Ministry of Labour (MoL) Regulations</div>
  </div>

  <!-- 4. EMPLOYEE & CONTRACT MATRIX -->
  <div class="section-heading">
    <span>Part I: Employee Identification & Contract Renewal Schedule</span>
    <span style="font-size: 9.5px; color: #64748b; text-transform: none;">بيانات الموظف وجدول تجديد العقد</span>
  </div>

  <table class="details-table">
    <tr>
      <th>Employee Name / الاسم:</th>
      <td style="font-weight: 800; font-size: 11px;">${employee.name}</td>
      <th>Employee No / الرقم الوظيفي:</th>
      <td><strong>${employee.empNo || 'N/A'}</strong></td>
    </tr>
    <tr>
      <th>QID / RP No / البطاقة الشخصية:</th>
      <td style="font-weight: 700; color: #0284c7;">${employee.qid}</td>
      <th>Current QID Expiry / انتهاء الإقامة:</th>
      <td>
        <span class="highlight-pill pill-urgent">${formatFullDate(qidExpiryDate)} (Renewal Due)</span>
      </td>
    </tr>
    <tr>
      <th>Nationality / الجنسية:</th>
      <td>${employee.nationality || 'N/A'}</td>
      <th>Passport No / رقم الجواز:</th>
      <td>${employee.passportNo || 'N/A'}</td>
    </tr>
    <tr>
      <th>Designation / المهنة:</th>
      <td style="font-weight: 600;">${employee.designation || 'Specialist'}</td>
      <th>Department / Project / المشروع:</th>
      <td>${employee.project || employee.department || 'Head Office Operations'}</td>
    </tr>
    <tr>
      <th>Date of Joining / تاريخ الالتحاق:</th>
      <td>${formatFullDate(employee.doj)}</td>
      <th>Continuous Service / مدة الخدمة:</th>
      <td><strong>${tenure.text}</strong> (Uninterrupted Service)</td>
    </tr>
    <tr>
      <th>Current Contract Type / نوع العقد:</th>
      <td><span class="highlight-pill pill-active">${employee.contractType === 'unlimited' ? 'Unlimited / غير محدد المدة' : 'Limited / محدد المدة'}</span></td>
      <th>Proposed Renewal Period / مدة التجديد:</th>
      <td style="font-weight: 700; color: #b45309;">
        ${durationYears > 0 ? `${durationYears} Year(s) (${proposedType})` : 'Unlimited / Indefinite (غير محدد)'}
      </td>
    </tr>
    <tr>
      <th>Renewal Effective Date / تاريخ السريان:</th>
      <td style="font-weight: 700; color: #059669;">${formatFullDate(renewalStartDate)}</td>
      <th>Renewal Expiry Date / تاريخ الانتهاء:</th>
      <td>${renewalEndDate ? formatFullDate(renewalEndDate) : 'Indefinite / Continuous'}</td>
    </tr>
  </table>

  <!-- 5. WAGE & REMUNERATION STRUCTURE -->
  <div class="section-heading">
    <span>Part II: Remuneration & Wage Schedule (QAR / Monthly - WPS Compliant)</span>
    <span style="font-size: 9.5px; color: #64748b; text-transform: none;">جدول الأجور والبدلات الشهرية وفقاً لنظام حماية الأجور</span>
  </div>

  <table class="wage-table">
    <thead>
      <tr>
        <th>Basic Wage<br/><span style="font-weight: normal; font-size: 8.5px;">الأساسي</span></th>
        <th>Housing Allowance<br/><span style="font-weight: normal; font-size: 8.5px;">السكن</span></th>
        <th>Transport Allowance<br/><span style="font-weight: normal; font-size: 8.5px;">المواصلات</span></th>
        <th>Food Allowance<br/><span style="font-weight: normal; font-size: 8.5px;">الغذاء</span></th>
        <th>Other Allowance<br/><span style="font-weight: normal; font-size: 8.5px;">أخرى</span></th>
        <th style="background-color: #b45309;">Total Gross Wage<br/><span style="font-weight: normal; font-size: 8.5px;">إجمالي الراتب</span></th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>${basic.toLocaleString()} QAR</td>
        <td>${housing.toLocaleString()} QAR</td>
        <td>${transport.toLocaleString()} QAR</td>
        <td>${food.toLocaleString()} QAR</td>
        <td>${other.toLocaleString()} QAR</td>
        <td class="wage-total">${gross.toLocaleString()} QAR</td>
      </tr>
    </tbody>
  </table>

  <!-- 6. STATUTORY LABOUR LAW CLAUSES -->
  <div class="section-heading">
    <span>Part III: Statutory Clauses & Qatar Labour Law Undertakings</span>
    <span style="font-size: 9.5px; color: #64748b; text-transform: none;">الشروط والالتزامات القانونية بموجب قانون العمل</span>
  </div>

  <div class="clauses-box">
    <div class="clause-item">
      <div class="clause-num">1.</div>
      <div class="clause-content">
        <strong>30-Day Advance Renewal Notification (إشعار التجديد المسبق):</strong> Pursuant to Article (40) of Qatar Labour Law No. (14) of 2004 and standard Ministry of Labour regulations, ${compNameEn} serves this official written notice 30 days prior to QID and contract expiration, formally offering to renew the Employee's contract under the terms stipulated above.
        <span class="clause-ar">عملاً بأحكام المادة (40) من قانون العمل القطري رقم 14 لسنة 2004، تخطر الشركة الموظف رسمياً قبل 30 يوماً من انتهاء الإقامة/العقد برغبتها في تجديد عقد العمل.</span>
      </div>
    </div>

    <div class="clause-item">
      <div class="clause-num">2.</div>
      <div class="clause-content">
        <strong>Continuous Service & EOSB Entitlement (استمرارية الخدمة ومكافأة نهاية الخدمة):</strong> This renewal represents a continuous, uninterrupted continuation of the Employee's legal employment tenure dating back to <strong>${formatFullDate(employee.doj)}</strong>. All accrued End of Service Gratuity (EOSB) rights under <strong>Article (54)</strong> of Qatar Labour Law remain fully vested and continue accumulating based on the final basic wage.
        <span class="clause-ar">يعتبر هذا التجديد امتداداً مستمراً لخدمة الموظف منذ تاريخ التحاقه، وتظل حقوق مكافأة نهاية الخدمة المنصوص عليها في المادة (54) محفوظة وتتراكم دون أي انقطاع.</span>
      </div>
    </div>

    <div class="clause-item">
      <div class="clause-num">3.</div>
      <div class="clause-content">
        <strong>Statutory Employer Liability for QID & Visa Fees (تحمل صاحب العمل لرسوم الإقامة):</strong> Under <strong>Article (33)</strong> of the Labour Law and <strong>Law No. (21) of 2015</strong>, the Employer undertakes full financial and procedural liability for all Ministry of Interior (Metrash2) residence permit (QID) renewal fees, medical examination charges, and labour authentication fees. Zero charges or payroll deductions shall be levied upon the Employee.
        <span class="clause-ar">وفقاً للمادة (33) من قانون العمل والقانون رقم 21 لسنة 2015، تتحمل الشركة حصرياً كافة رسوم تجديد الإقامة وتصريح العمل والفحص الطبي دون أي استقطاع من أجر الموظف.</span>
      </div>
    </div>

    <div class="clause-item">
      <div class="clause-num">4.</div>
      <div class="clause-content">
        <strong>Annual Leave & Repatriation Airfare (الإجازة السنوية وتذاكر السفر):</strong> The Employee retains all statutory annual leave entitlements under <strong>Article (79)</strong> with full pay, in addition to employer-provided return repatriation flight tickets upon completion of contractual service cycles.
        <span class="clause-ar">يحتفظ الموظف بحقه الكامل في الإجازة السنوية مدفوعة الأجر وتذاكر السفر للعودة لموطنه وفقاً لأحكام المادة (79) من قانون العمل واللوائح المعتمدة.</span>
      </div>
    </div>
  </div>

  <!-- 7. EXECUTION & SIGNATURES -->
  <table class="signatures-table">
    <tr>
      <!-- EMPLOYEE ACKNOWLEDGMENT -->
      <td>
        <div class="sig-party-title">Employee Acknowledgment & Consent</div>
        <div class="sig-party-ar">إقرار وموافقة الموظف الموقّع أدناه</div>
        <p style="font-size: 8.8px; color: #475569; margin: 0 0 6px 0; line-height: 1.35;">
          I hereby confirm receipt of this 30-day advance renewal notice and accept the renewal of my employment contract under the terms and wage schedule stated above.
        </p>
        <div class="sig-placeholder-line"></div>
        <div class="sig-meta">
          <div><strong>Employee Name:</strong> ${employee.name}</div>
          <div><strong>QID Number:</strong> ${employee.qid}</div>
          <div><strong>Signature Date:</strong> _____ / _____ / 2026</div>
        </div>
      </td>

      <!-- COMPANY AUTHORIZED SIGNATORY -->
      <td>
        <div class="sig-party-title">For ${compNameEn}</div>
        <div class="sig-party-ar">عن شركة ${compNameAr}</div>
        <div class="sig-img-container">
          <img src="${signatureUrl}" alt="Authorized Signature" class="sig-img" />
          <img src="${OFFICIAL_SEAL_IMG_URL}" alt="Company Seal" class="seal-img" />
        </div>
        <div class="sig-meta">
          <div><strong>Authorized Signatory:</strong> ${signatoryName}</div>
          <div><strong>Designation:</strong> ${signatoryTitle}</div>
          <div><strong>Corporate Office:</strong> Doha, State of Qatar</div>
        </div>
      </td>
    </tr>
  </table>

  <!-- 8. FOOTER / QR BAR -->
  <table class="footer-table">
    <tr>
      <td style="width: 50px;">
        ${qrDataUrl ? `<img src="${qrDataUrl}" alt="Verification QR" class="qr-img" />` : ''}
      </td>
      <td style="padding-left: 8px; line-height: 1.35;">
        <div><strong>Official Document Authentication:</strong> This contract renewal document is digitally recorded under ${compNameEn} Human Resources & complies with the Ministry of Labour (MoL) unified digital contract system.</div>
        <div>Calculated as per Qatar Labour Law No. 14 of 2004, Law No. 21 of 2015, and Ministerial Decision No. 17 of 2020 on Minimum Wage.</div>
      </td>
      <td style="text-align: right; width: 120px; font-weight: 700;">
        <div>Page 1 of 1</div>
        <div style="color: #059669;">Verified by Human Resources</div>
      </td>
    </tr>
  </table>
</div>

<script>
  window.onload = function() {
    // If opened directly as print preview window
    if (window.location.search.includes('autoprint=true')) {
      window.print();
    }
  };
</script>
</body>
</html>`;
}

/**
 * Triggers clean print of the Contract Renewal Letter
 */
export async function printContractRenewalLetter(
  employee: Employee,
  options: ContractRenewalLetterOptions = {},
  company?: CompanyProfile
): Promise<void> {
  const html = await generateContractRenewalHTML(employee, options, company);

  // Use print iframe
  const existingIframe = document.getElementById('contract-renewal-print-iframe');
  if (existingIframe) existingIframe.remove();

  printHtmlViaIframe(html, 'contract-renewal-print-iframe');
}

/**
 * Generates and downloads a high fidelity A4 PDF of the Contract Renewal Notice
 */
export async function downloadContractRenewalPdf(
  employee: Employee,
  options: ContractRenewalLetterOptions = {},
  company?: CompanyProfile
): Promise<void> {
  const html = await generateContractRenewalHTML(employee, options, company);
  
  // Render via temporary offscreen iframe / html2pdf / jsPDF
  // Create hidden container to render DOM
  const hiddenContainer = document.createElement('div');
  hiddenContainer.style.position = 'fixed';
  hiddenContainer.style.top = '-9999px';
  hiddenContainer.style.left = '-9999px';
  hiddenContainer.style.width = '210mm';
  hiddenContainer.style.padding = '0';
  hiddenContainer.style.background = '#ffffff';
  hiddenContainer.innerHTML = html;
  document.body.appendChild(hiddenContainer);

  try {
    // Dynamically import html2canvas-pro or html2canvas
    const html2canvas = (await import('html2canvas-pro')).default;
    const pageEl = hiddenContainer.querySelector('.page-container') as HTMLElement || hiddenContainer;

    const canvas = await html2canvas(pageEl, {
      scale: 2,
      useCORS: true,
      logging: false,
      backgroundColor: '#ffffff'
    });

    const imgData = canvas.toDataURL('image/jpeg', 0.95);
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pdfWidth = 210;
    const pdfHeight = 297;

    pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, pdfHeight, undefined, 'FAST');
    const filename = `${getCompanySlug(company?.name)}_Contract_Renewal_Notice_${employee.empNo || 'Staff'}_${employee.name.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.pdf`;
    pdf.save(filename);
  } catch (err) {
    console.error('Failed to create canvas PDF, falling back to print dialog:', err);
    printContractRenewalLetter(employee, options, company);
  } finally {
    hiddenContainer.remove();
  }
}
