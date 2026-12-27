import { CTCRow, CTCMatrixSummary, formatQAR } from './ctcCalculator';
import { CompanyProfile } from '../types';
import { COMPANY_LOGO_URL } from '../components/CompanyLogo';
import { printHtmlViaIframe } from './printIframe';
import {
  DEFAULT_COMPANY_NAME_EN,
  DEFAULT_COMPANY_NAME_AR,
  translateCompanyNameToArabic,
} from './companyBrandSync';

export function openCTCReportPrintWindow(
  rows: CTCRow[],
  summary: CTCMatrixSummary,
  company: CompanyProfile,
  reportTitle: string = 'Workforce Cost To Company (CTC) Report & Matrix'
): void {

  const todayStr = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>${reportTitle} - ${company.name}</title>
      <style>
        @page {
          size: A3 landscape;
          margin: 10mm 8mm 10mm 8mm;
        }
        * {
          box-sizing: border-box;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        }
        body {
          margin: 0;
          padding: 12px;
          background: #fff;
          color: #1e293b;
          font-size: 10px;
        }
        .header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-bottom: 2px solid #0284c7;
          padding-bottom: 12px;
          margin-bottom: 12px;
        }
        .company-info h1 {
          margin: 0;
          font-size: 18px;
          color: #0f172a;
          font-weight: 700;
          letter-spacing: -0.5px;
        }
        .company-info h2 {
          margin: 2px 0 0 0;
          font-size: 14px;
          color: #0284c7;
          font-weight: 600;
          direction: rtl;
        }
        .company-meta {
          font-size: 9px;
          color: #64748b;
          margin-top: 4px;
        }
        .report-badge {
          text-align: right;
        }
        .badge-title {
          font-size: 14px;
          font-weight: 800;
          color: #0369a1;
          text-transform: uppercase;
        }
        .badge-sub {
          font-size: 9px;
          color: #475569;
          margin-top: 2px;
        }
        .kpi-grid {
          display: grid;
          grid-template-columns: repeat(6, 1fr);
          gap: 8px;
          margin-bottom: 12px;
        }
        .kpi-card {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 4px;
          padding: 8px;
          text-align: center;
        }
        .kpi-label {
          font-size: 8px;
          text-transform: uppercase;
          font-weight: 700;
          color: #64748b;
        }
        .kpi-val {
          font-size: 14px;
          font-weight: 800;
          color: #0f172a;
          margin-top: 2px;
        }
        .kpi-sub {
          font-size: 8px;
          color: #0284c7;
          margin-top: 1px;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          font-size: 8.5px;
        }
        th, td {
          border: 1px solid #cbd5e1;
          padding: 4px 6px;
          text-align: right;
        }
        th {
          background: #f1f5f9;
          color: #334155;
          font-weight: 700;
          text-align: center;
        }
        .group-header {
          background: #e2e8f0;
          font-weight: 800;
          text-transform: uppercase;
          font-size: 9px;
          letter-spacing: 0.5px;
        }
        .gh-direct { background: #e0f2fe; color: #0369a1; }
        .gh-statutory { background: #fef3c7; color: #92400e; }
        .gh-indirect { background: #f1f5f9; color: #334155; }
        .gh-total { background: #dcfce7; color: #166534; }
        .text-left { text-align: left; }
        .text-center { text-align: center; }
        .row-even { background: #ffffff; }
        .row-odd { background: #f8fafc; }
        .total-row {
          background: #e2e8f0;
          font-weight: 800;
          font-size: 9px;
        }
        .footer-compliance {
          margin-top: 16px;
          padding-top: 8px;
          border-top: 1px dashed #cbd5e1;
          font-size: 8.5px;
          color: #64748b;
          display: flex;
          justify-content: space-between;
          align-items: center;
        }
        .signatures {
          margin-top: 24px;
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 20px;
        }
        .sign-box {
          border-top: 1px solid #94a3b8;
          padding-top: 6px;
          text-align: center;
          font-size: 9px;
          color: #334155;
        }
        .sign-title {
          font-weight: 700;
        }
        .sign-dept {
          color: #64748b;
          font-size: 8px;
        }
        @media print {
          body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .no-print { display: none; }
        }
      </style>
    </head>
    <body>
      <div class="header">
        <div class="company-info">
          <h1>${company.name}</h1>
          <h2>${company.nameArabic || (company.name ? translateCompanyNameToArabic(company.name) : DEFAULT_COMPANY_NAME_AR)}</h2>
          <div class="company-meta">
            CR No: ${company.crNumber || ''} &bull; Tax No: ${company.taxNumber || ''} &bull; ${company.address || ', Doha'} &bull; Tel: ${company.phone || ''}
          </div>
        </div>
        <div class="report-badge">
          <div class="badge-title">COST TO COMPANY (CTC) MATRIX</div>
          <div class="badge-sub">Standard Qatar Labour Law No. 14 of 2004 Accrual Model</div>
          <div class="badge-sub">Effective Date: ${todayStr}</div>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Total Headcount</div>
          <div class="kpi-val">${summary.totalHeadCount}</div>
          <div class="kpi-sub">${rows.length} Matrix Trades / Rows</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Monthly CTC</div>
          <div class="kpi-val" style="color: #0284c7;">${formatQAR(summary.totalMonthlyCtc)}</div>
          <div class="kpi-sub">Workforce Monthly Cost</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Annual CTC</div>
          <div class="kpi-val" style="color: #16a34a;">${formatQAR(summary.totalAnnualCtc)}</div>
          <div class="kpi-sub">12-Month Projected Budget</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Avg Monthly CTC / Head</div>
          <div class="kpi-val">${formatQAR(summary.avgMonthlyCtcPerHead)}</div>
          <div class="kpi-sub">${formatQAR(summary.avgAnnualCtcPerHead)} / yr</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Avg Hourly CTC Rate</div>
          <div class="kpi-val">${formatQAR(summary.avgHourlyCtcRate)} / hr</div>
          <div class="kpi-sub">Based on 260 billable hrs</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Cost Distribution</div>
          <div class="kpi-val" style="font-size: 11px;">
            ${summary.directSalaryPercentage}% Dir | ${summary.statutoryPercentage}% Stat | ${summary.indirectPercentage}% Ind
          </div>
          <div class="kpi-sub">Direct vs Statutory vs Site Provisions</div>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th colspan="6" class="group-header">Position & Labor Details</th>
            <th colspan="6" class="group-header gh-direct">Direct Monthly Compensation (QAR)</th>
            <th colspan="4" class="group-header gh-statutory">Statutory Accruals / Month (QAR)</th>
            <th colspan="6" class="group-header gh-indirect">Site Overheads & Welfare (QAR)</th>
            <th colspan="5" class="group-header gh-total">Total CTC Metrics (QAR)</th>
          </tr>
          <tr>
            <th style="width: 25px;">#</th>
            <th class="text-left" style="min-width: 110px;">Position / Name</th>
            <th class="text-left">Designation</th>
            <th>Category</th>
            <th>Dept</th>
            <th>Qty</th>

            <th>Basic</th>
            <th>OT Hrs</th>
            <th>OT Pay</th>
            <th>Food</th>
            <th>House</th>
            <th>Gross</th>

            <th>Leave</th>
            <th>EOSB</th>
            <th>Ticket</th>
            <th>Total Stat</th>

            <th>Insur/Visa</th>
            <th>PPE</th>
            <th>Camp</th>
            <th>Transport</th>
            <th>Support</th>
            <th>Training</th>
            <th>Other</th>
            <th>Total Ind</th>

            <th>Mth CTC/Hd</th>
            <th>Ann CTC/Hd</th>
            <th>Total Mth</th>
            <th>Total Ann</th>
            <th>Hourly</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((r, i) => `
            <tr class="${i % 2 === 0 ? 'row-even' : 'row-odd'}">
              <td class="text-center">${i + 1}</td>
              <td class="text-left" style="font-weight: 600;">${r.name}</td>
              <td class="text-left">${r.designation}</td>
              <td class="text-center">${r.category}</td>
              <td class="text-center">${r.department.replace(' Site Operations', '')}</td>
              <td class="text-center" style="font-weight: 700;">${r.headCount}</td>

              <td>${r.basicSalary.toLocaleString()}</td>
              <td class="text-center">${r.overtimeHoursPerDay}h x ${r.overtimeDaysPerMonth}d</td>
              <td style="font-weight: 600;">${r.overtimeAmount.toLocaleString()}</td>
              <td>${r.foodAllowance}</td>
              <td>${r.housingAllowance}</td>
              <td style="font-weight: 700; color: #0369a1;">${r.grossMonthlySalary.toLocaleString()}</td>

              <td>${r.leaveSalaryMonthly.toLocaleString()}</td>
              <td>${r.gratuityMonthly.toLocaleString()}</td>
              <td>${r.airTicketMonthly.toLocaleString()}</td>
              <td style="font-weight: 600; color: #b45309;">${r.totalStatutoryMonthly.toLocaleString()}</td>

              <td>${(r.workmensCompInsuranceMonthly + r.visaQidGovtFeesMonthly).toLocaleString()}</td>
              <td>${r.ppeSafetyGearMonthly}</td>
              <td>${(r.campAccommodationMonthly + r.campFoodCateringMonthly).toLocaleString()}</td>
              <td>${r.siteTransportationMonthly}</td>
              <td>${r.supportStaffCostMonthly || 0}</td>
              <td>${r.trainingCostMonthly || 0}</td>
              <td>${r.otherOverheadsMonthly}</td>
              <td style="font-weight: 600;">${r.totalIndirectMonthly.toLocaleString()}</td>

              <td style="font-weight: 700; color: #0284c7;">${r.monthlyCtcPerHead.toLocaleString()}</td>
              <td>${r.annualCtcPerHead.toLocaleString()}</td>
              <td style="font-weight: 800; color: #166534; background: #f0fdf4;">${r.totalMonthlyCtc.toLocaleString()}</td>
              <td style="font-weight: 800; color: #15803d;">${r.totalAnnualCtc.toLocaleString()}</td>
              <td class="text-center" style="font-weight: 600;">${r.hourlyCtcRate.toFixed(2)}</td>
            </tr>
          `).join('')}
        </tbody>
        <tfoot>
          <tr class="total-row">
            <td colspan="5" class="text-left" style="padding-left: 8px;">CUMULATIVE WORKFORCE TOTALS</td>
            <td class="text-center">${summary.totalHeadCount}</td>
            <td colspan="5" class="text-right">Total Monthly Direct Wages:</td>
            <td style="color: #0369a1;">${summary.totalDirectSalaryMonthly.toLocaleString()}</td>
            <td colspan="3" class="text-right">Total Statutory Provisions:</td>
            <td style="color: #b45309;">${summary.totalStatutoryMonthly.toLocaleString()}</td>
            <td colspan="5" class="text-right">Total Site Indirect Overheads:</td>
            <td>${summary.totalIndirectMonthly.toLocaleString()}</td>
            <td style="color: #0284c7;">${summary.avgMonthlyCtcPerHead.toLocaleString()}</td>
            <td>${summary.avgAnnualCtcPerHead.toLocaleString()}</td>
            <td style="color: #166534; font-size: 10px; background: #dcfce7;">${summary.totalMonthlyCtc.toLocaleString()}</td>
            <td style="color: #15803d; font-size: 10px;">${summary.totalAnnualCtc.toLocaleString()}</td>
            <td class="text-center">${summary.avgHourlyCtcRate.toFixed(2)}</td>
          </tr>
        </tfoot>
      </table>

      <div class="footer-compliance">
        <div>
          <strong>Statutory Compliance Basis:</strong> End of Service Gratuity computed at 21 days basic wage per completed year (Qatar Labour Law Art. 54). Annual leave salary amortized at 30 days/year (Art. 79). Overtime calculated at hourly rate &times; 1.25 (Art. 74). Minimum statutory basic wage conforms to Law No. 17 of 2020 (1,000 QAR).
        </div>
        <div>
          Official System Audit Record &bull; Confidential &bull; For Management Eyes Only
        </div>
      </div>

      <div class="signatures">
        <div class="sign-box">
          <div class="sign-title">Authorized Signatory</div>
          <div class="sign-dept">HR Director / Prepared By</div>
        </div>
        <div class="sign-box">
          <div class="sign-title">Finance & Payroll Officer</div>
          <div class="sign-dept">Accounts Department / Verified By</div>
        </div>
        <div class="sign-box">
          <div class="sign-title">General Manager</div>
          <div class="sign-dept">General Manager / Approved By</div>
        </div>
        <div class="sign-box">
          <div class="sign-title">Corporate Seal & Stamp</div>
          <div class="sign-dept">${company.name || DEFAULT_COMPANY_NAME_EN}</div>
        </div>
      </div>

      <script>
        window.onload = function() {
          setTimeout(function() {
            window.print();
          }, 400);
        };
      </script>
    </body>
    </html>
  `;

  printHtmlViaIframe(html, 'ctc-report-print-iframe');
}

/**
 * Opens a dedicated single-page portrait print view for an individual employee's CTC statement
 */
export function openIndividualEmployeePrintWindow(
  row: CTCRow,
  company: CompanyProfile,
  month: string = 'August',
  year: number = 2026
): void {

  const todayStr = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  });

  const html = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <title>CTC Statement - ${row.name} (${row.empNo || 'N/A'}) - ${company.name}</title>
      <style>
        @page {
          size: A4 portrait;
          margin: 12mm 10mm 12mm 10mm;
        }
        * {
          box-sizing: border-box;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        }
        body {
          margin: 0;
          padding: 16px;
          background: #fff;
          color: #0f172a;
          font-size: 11px;
        }
        .header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          border-bottom: 2px solid #0284c7;
          padding-bottom: 12px;
          margin-bottom: 14px;
        }
        .company-info h1 {
          margin: 0;
          font-size: 16px;
          color: #0f172a;
          font-weight: 800;
        }
        .company-meta {
          font-size: 9px;
          color: #64748b;
          margin-top: 3px;
        }
        .badge {
          text-align: right;
        }
        .badge-title {
          font-size: 13px;
          font-weight: 800;
          color: #0369a1;
          text-transform: uppercase;
        }
        .profile-card {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 6px;
          padding: 12px 16px;
          display: grid;
          grid-template-columns: 2fr 1fr;
          gap: 12px;
          margin-bottom: 16px;
        }
        .emp-name {
          font-size: 14px;
          font-weight: 800;
          color: #0f172a;
        }
        .emp-meta {
          font-size: 10px;
          color: #475569;
          margin-top: 4px;
          line-height: 1.5;
        }
        .ctc-highlight {
          text-align: right;
          background: #f0fdf4;
          border: 1px solid #bbf7d0;
          border-radius: 6px;
          padding: 8px 12px;
        }
        .ctc-val {
          font-size: 16px;
          font-weight: 800;
          color: #15803d;
        }
        .section-title {
          font-size: 11px;
          font-weight: 700;
          color: #ffffff;
          padding: 6px 10px;
          border-radius: 4px 4px 0 0;
          margin-top: 14px;
          text-transform: uppercase;
        }
        .sec-direct { background: #0369a1; }
        .sec-stat { background: #b45309; }
        .sec-indirect { background: #047857; }
        .sec-total { background: #4c1d95; }
        table {
          width: 100%;
          border-collapse: collapse;
          margin-bottom: 8px;
          font-size: 10.5px;
        }
        th, td {
          padding: 5px 8px;
          border: 1px solid #cbd5e1;
        }
        th { background: #f1f5f9; text-align: left; }
        td.val { text-align: right; font-weight: 600; }
        tr.total-sub { background: #f8fafc; font-weight: 700; }
        .compliance-note {
          font-size: 8.5px;
          color: #64748b;
          border-top: 1px dashed #cbd5e1;
          padding-top: 8px;
          margin-top: 16px;
          line-height: 1.4;
        }
        .signatures {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 16px;
          margin-top: 24px;
          text-align: center;
        }
        .sign-line {
          border-top: 1px solid #94a3b8;
          padding-top: 4px;
          font-weight: 700;
          font-size: 9.5px;
        }
        .sign-sub { font-size: 8px; color: #64748b; }
      </style>
    </head>
    <body>
      <div class="header">
        <div class="company-info">
          <h1>${company.name.toUpperCase()}</h1>
          <div class="company-meta">
            CR No: ${company.crNumber || ''} &bull; Tax Card: ${company.taxNumber || ''} &bull; State of Qatar
          </div>
        </div>
        <div class="badge">
          <div class="badge-title">Employee CTC Statement</div>
          <div style="font-size: 9px; color: #64748b;">Period: ${month} ${year} | Date: ${todayStr}</div>
        </div>
      </div>

      <div class="profile-card">
        <div>
          <div class="emp-name">${row.name}</div>
          <div class="emp-meta">
            <strong>Employee No:</strong> ${row.empNo || 'N/A'} &bull; <strong>Designation:</strong> ${row.designation}<br>
            <strong>Department:</strong> ${row.department} &bull; <strong>Category:</strong> ${row.category}
          </div>
        </div>
        <div class="ctc-highlight">
          <div style="font-size: 8.5px; font-weight: 700; color: #166534; text-transform: uppercase;">Total Monthly CTC</div>
          <div class="ctc-val">${formatQAR(row.monthlyCtcPerHead)}</div>
          <div style="font-size: 8px; color: #475569;">${formatQAR(row.annualCtcPerHead)} / year</div>
        </div>
      </div>

      <!-- 1. Direct Compensation -->
      <div class="section-title sec-direct">1. Direct Compensation & Overtime Pay (Take Home)</div>
      <table>
        <tr>
          <td>Contractual Basic Salary</td>
          <td class="val">${formatQAR(row.basicSalary)}</td>
        </tr>
        <tr>
          <td>Overtime Allowance (Actual / Worked OT Pay)</td>
          <td class="val">${formatQAR(row.overtimeAmount)}</td>
        </tr>
        <tr>
          <td>Food Allowance</td>
          <td class="val">${formatQAR(row.foodAllowance)}</td>
        </tr>
        <tr>
          <td>Housing Allowance</td>
          <td class="val">${formatQAR(row.housingAllowance)}</td>
        </tr>
        <tr>
          <td>Transportation Allowance</td>
          <td class="val">${formatQAR(row.transportAllowance)}</td>
        </tr>
        <tr>
          <td>Other Direct Site Allowances</td>
          <td class="val">${formatQAR(row.otherAllowance)}</td>
        </tr>
        <tr class="total-sub">
          <td>Total Gross Monthly Wages (Take-Home Pay)</td>
          <td class="val" style="color: #0369a1;">${formatQAR(row.grossMonthlySalary)}</td>
        </tr>
      </table>

      <!-- 2. Statutory Provisions -->
      <div class="section-title sec-stat">2. Statutory Accruals (Qatar Labour Law No. 14 of 2004)</div>
      <table>
        <tr>
          <td>Annual Leave Salary Provision (Basic / 30 &times; 21 / 12)</td>
          <td class="val">${formatQAR(row.leaveSalaryMonthly)}</td>
        </tr>
        <tr>
          <td>End of Service Gratuity EOSB Provision (Art. 54 - 21 days basic/yr amortized)</td>
          <td class="val">${formatQAR(row.gratuityMonthly)}</td>
        </tr>
        <tr>
          <td>Air Ticket Annual Allowance Monthly Amortization</td>
          <td class="val">${formatQAR(row.airTicketMonthly)}</td>
        </tr>
        <tr class="total-sub">
          <td>Total Statutory Monthly Accruals</td>
          <td class="val" style="color: #b45309;">${formatQAR(row.totalStatutoryMonthly)}</td>
        </tr>
      </table>

      <!-- 3. Site Overheads -->
      <div class="section-title sec-indirect">3. Indirect Site Welfare & Operational Overheads</div>
      <table>
        <tr>
          <td>Workmen's Compensation & Health Insurance (Monthly per Head)</td>
          <td class="val">${formatQAR(row.workmensCompInsuranceMonthly)}</td>
        </tr>
        <tr>
          <td>Visa, QID Residency & Labour Govt Fees (Amortized)</td>
          <td class="val">${formatQAR(row.visaQidGovtFeesMonthly)}</td>
        </tr>
        <tr>
          <td>PPE, Safety Helmet, Boots & Site Uniforms Amortization</td>
          <td class="val">${formatQAR(row.ppeSafetyGearMonthly)}</td>
        </tr>
        <tr>
          <td>Camp Accommodation & Camp Utilities (Company Provided)</td>
          <td class="val">${formatQAR(row.campAccommodationMonthly)}</td>
        </tr>
        <tr>
          <td>Camp Food Catering / Mess Facility (Company Provided)</td>
          <td class="val">${formatQAR(row.campFoodCateringMonthly)}</td>
        </tr>
        <tr>
          <td>Site Transportation & Bus Logistics (Company Provided)</td>
          <td class="val">${formatQAR(row.siteTransportationMonthly)}</td>
        </tr>
        <tr>
          <td>Support Staff Cost Allocation (Admin, Camp Boss, Safety Assistants)</td>
          <td class="val">${formatQAR(row.supportStaffCostMonthly || 0)}</td>
        </tr>
        <tr>
          <td>Technical & HSE Safety Training Amortization</td>
          <td class="val">${formatQAR(row.trainingCostMonthly || 0)}</td>
        </tr>
        <tr>
          <td>General Camp & Administrative Operational Overheads</td>
          <td class="val">${formatQAR(row.otherOverheadsMonthly)}</td>
        </tr>
        <tr class="total-sub">
          <td>Total Indirect Site Overheads Monthly</td>
          <td class="val" style="color: #047857;">${formatQAR(row.totalIndirectMonthly)}</td>
        </tr>
      </table>

      <!-- 4. Grand CTC Total -->
      <div class="section-title sec-total">4. Cost To Company (CTC) Summary</div>
      <table>
        <tr style="background: #f5f3ff; font-weight: 700; font-size: 11.5px;">
          <td>Total Monthly Cost To Company (CTC)</td>
          <td class="val" style="color: #4c1d95; font-size: 12px;">${formatQAR(row.monthlyCtcPerHead)}</td>
        </tr>
        <tr style="font-weight: 700;">
          <td>Total Annual Cost To Company (12 Months Budget)</td>
          <td class="val" style="color: #15803d;">${formatQAR(row.annualCtcPerHead)}</td>
        </tr>
        <tr>
          <td>Effective Hourly Cost Rate (${row.workingDays * (row.standardDailyHours + row.overtimeHoursPerDay)} hrs/mo)</td>
          <td class="val">${formatQAR(row.hourlyCtcRate)} / hr</td>
        </tr>
        <tr>
          <td>Effective Daily Cost Rate (${row.workingDays} working days/mo)</td>
          <td class="val">${formatQAR(row.dailyCtcRate)} / day</td>
        </tr>
      </table>

      <div class="compliance-note">
        <strong>Statutory Compliance Statement:</strong> This CTC breakdown is computed in accordance with Qatar Labour Law (Law No. 14 of 2004) and Minimum Wage Law No. 17 of 2020. Gratuity accrual is based on 21 days basic wage per completed year of service (Art. 54). Annual leave is amortized on 30 calendar days/year (Art. 79). Overtime calculations reflect statutory base rates &times; 1.25 multiplier (Art. 74).
      </div>

      <div class="signatures">
        <div>
          <div class="sign-line">HR Department</div>
          <div class="sign-sub">Prepared by Authorized Signatory</div>
        </div>
        <div>
          <div class="sign-line">Finance & Accounts</div>
          <div class="sign-sub">Verified & Controlled</div>
        </div>
        <div>
          <div class="sign-line">General Manager</div>
          <div class="sign-sub">Approved by General Manager</div>
        </div>
      </div>

      <script>
        window.onload = function() {
          setTimeout(function() {
            window.print();
          }, 350);
        };
      </script>
    </body>
    </html>
  `;

  printHtmlViaIframe(html, 'ctc-employee-print-iframe');
}
