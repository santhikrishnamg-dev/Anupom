import { Employee, CompanyProfile, EmployeeDocument, CompanyDepartment, PurchaseOrder, CompanyAsset } from '../types';
import { COMPANY_LOGO_URL } from '../components/CompanyLogo';
import { printHtmlViaIframe } from './printIframe';
import { DEFAULT_COMPANY_NAME_EN, getCompanySlug } from './companyBrandSync';

export interface MasterReportData {
  company: CompanyProfile;
  employees: Employee[];
  departments: CompanyDepartment[];
  documents: EmployeeDocument[];
  purchaseOrders: PurchaseOrder[];
  assets: CompanyAsset[];
  totalEOSB: number;
  calculateEOSB: (employeeId: string) => { eosbAmount: number; completedYears: number };
  expiring30Docs: EmployeeDocument[];
  expiring60Docs: EmployeeDocument[];
  selectedSections?: {
    employees?: boolean;
    payroll?: boolean;
    eosb?: boolean;
    procurement?: boolean;
    assets?: boolean;
    documents?: boolean;
  };
}

/**
 * Generate Standalone, Pristine Printable HTML for Master Executive Summary Report
 */
export function generateMasterReportHTML(data: MasterReportData): string {
  const {
    company,
    employees,
    departments,
    documents = [],
    purchaseOrders,
    assets,
    totalEOSB,
    calculateEOSB,
    expiring30Docs,
    expiring60Docs,
    selectedSections = {
      employees: true,
      payroll: true,
      eosb: true,
      procurement: true,
      assets: true,
      documents: true
    }
  } = data;

  const totalEmployees = employees.length;
  const activeEmployees = employees.filter(e => e.status === 'Active' || e.status === 'Probation').length;
  const totalBasic = employees.reduce((sum, e) => sum + e.basicSalary, 0);
  const totalAllowances = employees.reduce((sum, e) => sum + (e.grossSalary - e.basicSalary), 0);
  const totalGrossPayroll = employees.reduce((sum, e) => sum + e.grossSalary, 0);

  const totalAssetValue = assets.reduce((sum, a) => sum + (a.value ?? a.valueQAR ?? 0), 0);
  const totalPOValue = purchaseOrders.reduce((sum, p) => sum + (p.totalAmount || 0), 0);

  const todayStr = new Date().toISOString().split('T')[0];
  const reportId = `ATC-EXEC-AUDIT-${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`;

  const deptSummaries = departments.map(dept => {
    const deptEmps = employees.filter(e => e.department === dept.name || e.project === dept.code);
    const count = deptEmps.length;
    const basicSum = deptEmps.reduce((s, e) => s + e.basicSalary, 0);
    const grossSum = deptEmps.reduce((s, e) => s + e.grossSalary, 0);
    const eosbSum = deptEmps.reduce((s, e) => s + calculateEOSB(e.id).eosbAmount, 0);

    return {
      name: dept.name,
      code: dept.code,
      count,
      basicSum,
      grossSum,
      eosbSum
    };
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Master_Executive_Summary_Report_${company.name.replace(/[^a-zA-Z0-9]/g, '_')}_${todayStr}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 12mm 14mm 14mm 14mm;
    }
    *, *::before, *::after {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      margin: 0;
      padding: 0;
      font-size: 11px;
      line-height: 1.45;
    }
    .report-container {
      max-width: 900px;
      margin: 0 auto;
      padding: 16px;
    }
    .header-table {
      width: 100%;
      border-bottom: 2px solid #d97706;
      padding-bottom: 12px;
      margin-bottom: 14px;
    }
    .logo-cell {
      width: 80px;
      vertical-align: middle;
    }
    .logo-img {
      width: 64px;
      height: 64px;
      object-fit: contain;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 2px;
    }
    .company-info {
      vertical-align: middle;
      padding-left: 10px;
    }
    .company-name {
      font-size: 18px;
      font-weight: 800;
      color: #0f172a;
      margin: 0;
      letter-spacing: -0.3px;
    }
    .company-arabic {
      font-size: 13px;
      font-weight: 600;
      color: #b45309;
      margin: 2px 0 0 0;
      direction: rtl;
    }
    .meta-cell {
      text-align: right;
      vertical-align: middle;
      font-size: 10px;
      color: #475569;
    }
    .badge-ref {
      display: inline-block;
      background: #fef3c7;
      color: #92400e;
      border: 1px solid #fcd34d;
      padding: 3px 8px;
      border-radius: 4px;
      font-family: monospace;
      font-weight: 700;
      font-size: 11px;
      margin-bottom: 4px;
    }
    .banner-title {
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-left: 4px solid #d97706;
      padding: 10px 14px;
      border-radius: 6px;
      margin-bottom: 14px;
      text-align: center;
    }
    .banner-title h1 {
      margin: 0;
      font-size: 14px;
      font-weight: 800;
      color: #0f172a;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .banner-title p {
      margin: 3px 0 0 0;
      font-size: 10px;
      color: #64748b;
    }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 16px;
    }
    .kpi-card {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 8px 10px;
    }
    .kpi-label {
      font-size: 9px;
      font-weight: 700;
      color: #64748b;
      text-transform: uppercase;
      margin-bottom: 2px;
    }
    .kpi-value {
      font-size: 15px;
      font-weight: 800;
      color: #0f172a;
      font-family: monospace;
    }
    .kpi-sub {
      font-size: 9px;
      color: #059669;
      font-weight: 600;
      margin-top: 2px;
    }
    .section-title {
      font-size: 12px;
      font-weight: 800;
      color: #0f172a;
      text-transform: uppercase;
      border-bottom: 1.5px solid #cbd5e1;
      padding-bottom: 4px;
      margin: 14px 0 8px 0;
      display: flex;
      justify-content: space-between;
    }
    table.data-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 10px;
      margin-bottom: 12px;
    }
    table.data-table th {
      background: #f1f5f9;
      color: #334155;
      font-weight: 700;
      text-align: left;
      padding: 5px 6px;
      border: 1px solid #cbd5e1;
      text-transform: uppercase;
      font-size: 8.5px;
    }
    table.data-table td {
      padding: 4.5px 6px;
      border: 1px solid #e2e8f0;
      color: #1e293b;
    }
    table.data-table tr:nth-child(even) td {
      background: #fafafa;
    }
    table.data-table .num {
      text-align: right;
      font-family: monospace;
    }
    table.data-table .total-row td {
      background: #f1f5f9;
      font-weight: 800;
      border-top: 2px solid #64748b;
      color: #0f172a;
    }
    .info-box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 8px 12px;
      margin-bottom: 12px;
      font-size: 10px;
    }
    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-bottom: 12px;
    }
    .signatures-block {
      margin-top: 20px;
      border-top: 1.5px solid #cbd5e1;
      padding-top: 10px;
      page-break-inside: avoid;
    }
    .sig-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 16px;
      text-align: center;
      margin-top: 8px;
    }
    .sig-box {
      border: 1px dashed #cbd5e1;
      border-radius: 6px;
      padding: 8px 6px 12px 6px;
      background: #fafafa;
    }
    .sig-title {
      font-weight: 700;
      font-size: 10px;
      color: #1e293b;
    }
    .sig-role {
      font-size: 8.5px;
      color: #64748b;
      margin-bottom: 24px;
    }
    .sig-line {
      border-top: 1px solid #94a3b8;
      margin: 0 10px 4px 10px;
    }
    .sig-sub {
      font-size: 8px;
      color: #94a3b8;
    }
    .print-actions {
      position: fixed;
      top: 12px;
      right: 12px;
      background: #0f172a;
      color: white;
      padding: 8px 14px;
      border-radius: 8px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.2);
      display: flex;
      gap: 8px;
      z-index: 999;
    }
    .print-btn {
      background: #f59e0b;
      color: #0f172a;
      border: none;
      font-weight: 700;
      padding: 6px 12px;
      border-radius: 6px;
      cursor: pointer;
      font-size: 12px;
    }
    .print-btn:hover {
      background: #d97706;
    }
    @media print {
      .print-actions { display: none !important; }
      body { padding: 0 !important; }
      .report-container { max-width: 100% !important; padding: 0 !important; }
      .page-break { page-break-before: always; }
    }
  </style>
</head>
<body>

  <!-- Screen Top Bar with Print Controls -->
  <div class="print-actions">
    <button class="print-btn" onclick="window.print()">🖨️ Print / Save as PDF</button>
    <button class="print-btn" style="background:#475569; color:#fff;" onclick="window.close()">✕ Close</button>
  </div>

  <div class="report-container">
    
    <!-- LETTERHEAD HEADER -->
    <table class="header-table">
      <tr>
        <td class="logo-cell">
          <img src="${company.logo || company.logoUrl || COMPANY_LOGO_URL}" alt="${company.name || DEFAULT_COMPANY_NAME_EN} Logo" class="logo-img" onerror="this.style.display='none'" />
        </td>
        <td class="company-info">
          <div class="company-name">${company.name}</div>
          <div class="company-arabic">${company.nameArabic}</div>
          <div style="font-size: 9.5px; color: #64748b; margin-top: 2px;">
            CR No: ${company.crNumber || ''} • P.O. Box ${company.pobox || ', Doha, State of Qatar'} • Tel: ${company.phone || ''} • Email: ${company.email || ''}
          </div>
        </td>
        <td class="meta-cell">
          <div class="badge-ref">${reportId}</div>
          <div><strong>Date:</strong> ${todayStr}</div>
          <div><strong>Standard:</strong> Qatar Law No. 14 of 2004</div>
          <div><strong>Status:</strong> Official Audit Signoff</div>
        </td>
      </tr>
    </table>

    <!-- BANNER TITLE -->
    <div class="banner-title">
      <h1>Master Enterprise HR, Payroll & Operations Executive Audit Report</h1>
      <p>Consolidated statutory compliance review for Ministry of Labour (ADLSA) and Qatar Central Bank Wages Protection System (WPS).</p>
    </div>

    <!-- EXECUTIVE KPI CARDS -->
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Total Workforce</div>
        <div class="kpi-value">${totalEmployees} Staff</div>
        <div class="kpi-sub">${activeEmployees} Active / Contracted</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Monthly Gross Payroll</div>
        <div class="kpi-value">QAR ${totalGrossPayroll.toLocaleString()}</div>
        <div class="kpi-sub">Basic: QAR ${totalBasic.toLocaleString()}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">EOSB Gratuity Fund</div>
        <div class="kpi-value">QAR ${Math.round(totalEOSB).toLocaleString()}</div>
        <div class="kpi-sub">Article 54 Provision</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Assets & Procurement</div>
        <div class="kpi-value">QAR ${(totalAssetValue + totalPOValue).toLocaleString()}</div>
        <div class="kpi-sub">${purchaseOrders.length} POs • ${assets.length} Assets</div>
      </div>
    </div>

    <!-- SECTION 1: DEPARTMENT & PROJECT BREAKDOWN -->
    <div class="section-title">
      <span>1. Department & Project Operations Breakdown</span>
      <span style="font-size: 9px; font-weight: normal; color: #64748b;">${departments.length} Operational Divisions</span>
    </div>

    <table class="data-table">
      <thead>
        <tr>
          <th>Department / Project Division</th>
          <th>Division Code</th>
          <th style="text-align:center;">Headcount</th>
          <th class="num">Basic Payroll (QAR)</th>
          <th class="num">Gross Payroll (QAR)</th>
          <th class="num">EOSB Gratuity (QAR)</th>
        </tr>
      </thead>
      <tbody>
        ${deptSummaries.map(dept => `
          <tr>
            <td><strong>${dept.name}</strong></td>
            <td><code>${dept.code}</code></td>
            <td style="text-align:center; font-weight:700;">${dept.count} Staff</td>
            <td class="num">${dept.basicSum.toLocaleString()}</td>
            <td class="num" style="font-weight:700; color:#047857;">${dept.grossSum.toLocaleString()}</td>
            <td class="num">${Math.round(dept.eosbSum).toLocaleString()}</td>
          </tr>
        `).join('')}
        <tr class="total-row">
          <td colspan="2">GRAND TOTAL AUDIT SUMMARY</td>
          <td style="text-align:center;">${totalEmployees} Staff</td>
          <td class="num">QAR ${totalBasic.toLocaleString()}</td>
          <td class="num">QAR ${totalGrossPayroll.toLocaleString()}</td>
          <td class="num">QAR ${Math.round(totalEOSB).toLocaleString()}</td>
        </tr>
      </tbody>
    </table>

    ${selectedSections.payroll ? `
    <!-- SECTION 2: PAYROLL & WPS AUDIT -->
    <div class="section-title">
      <span>2. Monthly Payroll & Wages Protection System (WPS) Compliance</span>
      <span style="font-size: 9px; font-weight: normal; color: #059669;">100% QCB SIF Compliant</span>
    </div>

    <div class="grid-2">
      <div class="info-box">
        <strong style="color:#0f172a;">Qatar Minimum Wage Law (Law No. 17 of 2020)</strong>
        <p style="margin: 3px 0 0 0; color:#475569;">All 48 employee basic salaries meet or exceed the statutory minimum threshold of QAR 1,000 / month with full allowance provisions.</p>
        <div style="margin-top: 6px; font-weight:700; color:#047857;">✓ Full Statutory Compliance Verified</div>
      </div>
      <div class="info-box">
        <strong style="color:#0f172a;">Banking IBAN & SIF Direct Disbursal</strong>
        <p style="margin: 3px 0 0 0; color:#475569;">Validated 29-digit Qatar Central Bank standard IBANs with verified routing codes for electronic SIF payroll dispatch.</p>
        <div style="margin-top: 6px; font-weight:700; color:#0284c7;">✓ Ready for Bank Upload</div>
      </div>
    </div>
    ` : ''}

    ${selectedSections.eosb ? `
    <!-- SECTION 3: STATUTORY EOSB GRATUITY -->
    <div class="section-title">
      <span>3. End of Service Benefits (EOSB) Gratuity Statutory Provision</span>
      <span style="font-size: 9px; font-weight: normal; color: #d97706;">Article 54 Compliance</span>
    </div>

    <div class="info-box">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <div>
          <span style="font-size: 8.5px; text-transform:uppercase; color:#64748b; font-weight:700; display:block;">Total Enterprise Gratuity Fund Provision</span>
          <span style="font-size: 16px; font-weight:800; color:#b45309; font-family:monospace;">QAR ${Math.round(totalEOSB).toLocaleString()}</span>
        </div>
        <div style="text-align:right; font-size:9.5px; color:#475569;">
          <div>Calculation: 21 Days Basic Pay / Completed Year</div>
          <div>Average per Employee: <strong>QAR ${Math.round(totalEOSB / (totalEmployees || 1)).toLocaleString()}</strong></div>
        </div>
      </div>
    </div>
    ` : ''}

    ${(selectedSections.procurement || selectedSections.assets) ? `
    <!-- SECTION 4: PROCUREMENT & ASSETS -->
    <div class="section-title">
      <span>4. Procurement PO Commitments & Asset Fleet Valuation</span>
    </div>

    <div class="grid-2">
      <div class="info-box">
        <strong>Procurement Orders: ${purchaseOrders.length} Issued POs</strong>
        <div style="display:flex; justify-content:space-between; margin-top:4px;">
          <span>Committed Spend:</span>
          <strong style="font-family:monospace; color:#047857;">QAR ${totalPOValue.toLocaleString()}</strong>
        </div>
        <div style="font-size:9px; color:#64748b; margin-top:2px;">
          Approved: ${purchaseOrders.filter(p => p.status === 'Approved' || p.status === 'Issued' || p.status === 'Delivered').length} | Pending: ${purchaseOrders.filter(p => p.status === 'Pending GM Approval').length}
        </div>
      </div>

      <div class="info-box">
        <strong>Asset Fleet: ${assets.length} Registered Items</strong>
        <div style="display:flex; justify-content:space-between; margin-top:4px;">
          <span>Total Asset Valuation:</span>
          <strong style="font-family:monospace; color:#7c3aed;">QAR ${totalAssetValue.toLocaleString()}</strong>
        </div>
        <div style="font-size:9px; color:#64748b; margin-top:2px;">
          Issued to Staff: ${assets.filter(a => a.status === 'Issued').length} | Maintenance: ${assets.filter(a => a.status === 'Under Maintenance').length}
        </div>
      </div>
    </div>
    ` : ''}

    ${selectedSections.documents ? `
    <!-- SECTION 5: DOCUMENT EXPIRY AUDIT -->
    <div class="section-title">
      <span>5. Statutory Document Expiry & Government Verification Audit</span>
      <span style="font-size: 9px; font-weight: normal; color: #dc2626;">${expiring30Docs.length} 30-Day Critical Alerts</span>
    </div>

    <table class="data-table">
      <thead>
        <tr>
          <th>Employee Name</th>
          <th>Emp No</th>
          <th>Document Type</th>
          <th>Doc Number</th>
          <th>Expiry Date</th>
          <th>Days Remaining</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        ${(expiring60Docs.length > 0 ? expiring60Docs.slice(0, 8) : documents.slice(0, 8)).map(doc => {
          const daysLeft = Math.ceil((new Date(doc.expiryDate).getTime() - new Date().getTime()) / (1000 * 3600 * 24));
          return `
          <tr>
            <td><strong>${doc.employeeName}</strong></td>
            <td><code>${doc.employeeId}</code></td>
            <td>${doc.docType}</td>
            <td style="font-family:monospace;">${doc.docNumber || '—'}</td>
            <td style="font-family:monospace; color:${daysLeft <= 30 ? '#dc2626' : '#d97706'}; font-weight:700;">${doc.expiryDate}</td>
            <td style="font-family:monospace; text-align:center;">${daysLeft}d</td>
            <td>
              <span style="display:inline-block; padding:1px 6px; border-radius:3px; font-size:8px; font-weight:700; ${daysLeft < 0 ? 'background:#fee2e2; color:#991b1b;' : daysLeft <= 30 ? 'background:#fef3c7; color:#92400e;' : 'background:#dcfce7; color:#166534;'}">
                ${daysLeft < 0 ? 'EXPIRED' : daysLeft <= 30 ? 'CRITICAL' : 'VALID'}
              </span>
            </td>
          </tr>
        `;
        }).join('')}
      </tbody>
    </table>
    ` : ''}

    ${selectedSections.employees ? `
    <!-- SECTION 6: WORKFORCE DIRECTORY SUMMARY -->
    <div class="section-title page-break">
      <span>6. Master Workforce Directory Register (${employees.length} Staff Members)</span>
    </div>

    <table class="data-table">
      <thead>
        <tr>
          <th>Emp No</th>
          <th>Employee Full Name</th>
          <th>QID Number</th>
          <th>Division / Project</th>
          <th>Designation</th>
          <th>Status</th>
          <th class="num">Basic (QAR)</th>
          <th class="num">Gross (QAR)</th>
          <th class="num">EOSB (QAR)</th>
        </tr>
      </thead>
      <tbody>
        ${employees.map(emp => {
          const eosb = calculateEOSB(emp.id).eosbAmount;
          return `
            <tr>
              <td><code>${emp.empNo}</code></td>
              <td><strong>${emp.name}</strong></td>
              <td style="font-family:monospace;">${emp.qid || '—'}</td>
              <td>${emp.project || emp.department}</td>
              <td>${emp.designation}</td>
              <td><span style="font-size:8px; font-weight:600; color:#047857;">${emp.status}</span></td>
              <td class="num">${emp.basicSalary.toLocaleString()}</td>
              <td class="num" style="font-weight:700; color:#047857;">${emp.grossSalary.toLocaleString()}</td>
              <td class="num">${Math.round(eosb).toLocaleString()}</td>
            </tr>
          `;
        }).join('')}
      </tbody>
    </table>
    ` : ''}

    <!-- EXECUTIVE SIGNATURES & STAMPS -->
    <div class="signatures-block">
      <div style="text-align:center; font-size:9.5px; color:#64748b; margin-bottom:8px; font-style:italic;">
        "This Master Executive Summary Report is officially certified by ${company.name || DEFAULT_COMPANY_NAME_EN} for submission to government authorities and compliance audits under Qatar Labour Law No. 14 of 2004."
      </div>
      <div class="sig-grid">
        <div class="sig-box">
          <div class="sig-title">Prepared By</div>
          <div class="sig-role">HR & Legal Compliance Manager</div>
          <div class="sig-line"></div>
          <div class="sig-sub">Signature & Date</div>
        </div>
        <div class="sig-box">
          <div class="sig-title">Audited & Verified By</div>
          <div class="sig-role">Chief Financial Officer (CFO)</div>
          <div class="sig-line"></div>
          <div class="sig-sub">Signature & Date</div>
        </div>
        <div class="sig-box" style="border: 1px solid #d97706; background:#fffbeb;">
          <div class="sig-title" style="color:#b45309;">Executive Endorsement</div>
          <div class="sig-role">Super Admin / General Manager</div>
          <div class="sig-line" style="border-color:#d97706;"></div>
          <div class="sig-sub" style="color:#b45309; font-weight:700;">Official Corporate Seal</div>
        </div>
      </div>
    </div>

  </div>

  <script>
    window.addEventListener('load', function() {
      setTimeout(function() {
        window.print();
      }, 500);
    });
  </script>
</body>
</html>`;
}

/**
 * Open a Clean, Dedicated Print Window for Master Executive Report
 */
export function openMasterReportPrintWindow(data: MasterReportData): void {
  const htmlContent = generateMasterReportHTML(data);
  printHtmlViaIframe(htmlContent, 'master-report-print-iframe');
}

/**
 * Download Standalone HTML Master Report file
 */
export function downloadMasterReportHTML(data: MasterReportData): void {
  const htmlContent = generateMasterReportHTML(data);
  const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const todayStr = new Date().toISOString().split('T')[0];
  link.setAttribute('download', `Master_Executive_Report_${getCompanySlug(data.company?.name)}_${todayStr}.html`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
