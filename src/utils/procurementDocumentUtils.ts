import jsPDF from 'jspdf';
import { PurchaseOrder, PurchaseRequest, CompanyProfile } from '../types';
import { COMPANY_LOGO_DATA_URL } from '../components/companyLogoData';
import {
  OFFICIAL_SEAL_IMG_URL,
  OFFICIAL_HR_SIGNATURE_URL,
  OFFICIAL_GM_SIGNATURE_URL,
  numberToWordsQAR
} from '../components/OfficialLetterHead';
import {
  resolveOfferImageAsDataUrl,
  waitForContainerImages
} from './offerLetterTemplateUtils';
import { printHtmlViaIframe } from './printIframe';
import {
  DEFAULT_COMPANY_NAME_EN,
  DEFAULT_COMPANY_NAME_AR,
  getCompanyShortName,
  translateCompanyNameToArabic,
} from './companyBrandSync';

export const DEFAULT_PO_TERMS = {
  clause1:
    '1. Precedence of Terms: This Purchase Order constitutes the entire agreement between Contractor and Vendor, superseding any referred vendor quotation.',
  clause2:
    '2. Delivery & QA/QC Inspection: Supplies must be delivered to specified site depot and are subject to mandatory on-site inspection for technical compliance.',
  clause3:
    '3. Invoicing & Payment: Vendor invoices will strictly NOT be processed unless accompanied by a signed Delivery Note and system Goods Receipt Note (GRN).',
  clause4:
    '4. Warranty: Vendor provides full warranty against defective materials or workmanship. Defective supplies shall be replaced promptly at Vendor\'s sole expense.'
};

export const DEFAULT_PR_JUSTIFICATION =
  'All requisitioned items and civil subcontract works must adhere to Qatar Construction Specifications (QCS 2014) and approved material submittals. Final procurement issuance is contingent upon management budget verification.';

export const DEFAULT_PR_STAMP_GEOMETRY = {
  prepSig: { x: 72, y: 14, w: 96, h: 36 },
  seal: { x: 328, y: 2, w: 66, h: 66 },
  apprSig: { x: 554, y: 14, w: 96, h: 36 }
};

export const DEFAULT_PO_STAMP_GEOMETRY = {
  prepSig: { x: 36, y: 20, w: 106, h: 42 },
  seal: { x: 268, y: 3, w: 78, h: 78 },
  apprSig: { x: 406, y: 18, w: 106, h: 42 }
};

export function escapeProcHtml(value?: string | number | null): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatProcAmountWords(amount: number): string {
  const words = numberToWordsQAR(Number(amount) || 0);
  // Normalize trailing "Only" -> "only" to match corporate PR/PO style
  return `*${words.replace(/\s+Only$/i, ' only')}*`;
}

export function getProcurementHeaderMeta(company?: Partial<CompanyProfile> | null) {
  const contractorName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const contractorArabic =
    company?.nameArabic?.trim() ||
    (company?.name?.trim() ? translateCompanyNameToArabic(company.name) : `${DEFAULT_COMPANY_NAME_AR} - قطر`);
  return {
    contractorName,
    contractorArabic,
    addressLine:
      `P.O. Box ${company?.pobox || ''}, ${company?.address || ''} | C.R. No: ${company?.crNumber || ''} | Tel: ${company?.phone || ''}`,
    taxWebLine: `Tax Card: ${company?.taxNumber || ''} | Web: ${company?.website || ''}`,
    logo: company?.logo || COMPANY_LOGO_DATA_URL
  };
}

function getSharedDocStyles(scopePrefix = ''): string {
  const p = scopePrefix ? `${scopePrefix} ` : '';
  return `
    ${p}* {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    ${p}.proc-a4-page {
      width: 210mm;
      height: 296mm;
      max-height: 296mm;
      margin: 0 auto;
      padding: 8mm 9.5mm 7mm 9.5mm;
      background: #ffffff;
      color: #0f172a;
      font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
      font-size: 9px;
      line-height: 1.28;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
      position: relative;
    }
    ${p}.proc-a4-body {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    ${p}.proc-band {
      background: #c5d9ed !important;
      color: #0f172a;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.35px;
      font-size: 8px;
      text-align: center;
      padding: 3px 6px;
      border-bottom: 1px solid #1e293b;
    }
    ${p}.proc-header-box {
      border: 1.5px solid #1e293b;
      display: grid;
      grid-template-columns: 61% 39%;
      background: #ffffff;
    }
    ${p}.proc-header-left {
      padding: 7px 9px;
      display: flex;
      align-items: center;
      gap: 10px;
    }
    ${p}.proc-logo-img {
      width: 50px;
      height: 50px;
      object-fit: contain;
      border-radius: 50%;
      flex-shrink: 0;
    }
    ${p}.proc-company-title {
      font-size: 11.5px;
      font-weight: 900;
      color: #0f172a;
      letter-spacing: 0.1px;
      line-height: 1.15;
      margin: 1px 0 2px 0;
    }
    ${p}.proc-company-ar {
      font-size: 9px;
      font-weight: 700;
      color: #334155;
      margin-bottom: 2px;
      direction: rtl;
      text-align: left;
    }
    ${p}.proc-company-meta {
      font-size: 7.5px;
      color: #475569;
      line-height: 1.3;
    }
    ${p}.proc-header-right {
      border-left: 1.5px solid #1e293b;
      display: flex;
      flex-direction: column;
    }
    ${p}.proc-kv-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      padding: 2px 7px;
      font-size: 8.2px;
      gap: 6px;
    }
    ${p}.proc-two-col {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 7px;
    }
    ${p}.proc-box {
      border: 1px solid #1e293b;
      background: #ffffff;
    }
    ${p}.proc-info-table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8.2px;
    }
    ${p}.proc-info-table td {
      padding: 2px 6px;
      vertical-align: top;
    }
    ${p}.proc-info-label {
      width: 92px;
      font-weight: 700;
      color: #0f172a;
      white-space: nowrap;
    }
    ${p}.proc-items-table {
      width: 100%;
      border-collapse: collapse;
      border: 1.5px solid #1e293b;
      font-size: 8.2px;
      table-layout: fixed;
    }
    ${p}.proc-items-table th {
      background: #c5d9ed !important;
      color: #0f172a;
      font-weight: 800;
      text-transform: uppercase;
      font-size: 7.8px;
      padding: 4px 5px;
      border: 1px solid #1e293b;
    }
    ${p}.proc-items-table td {
      border: 1px solid #1e293b;
      padding: 4px 5px;
      vertical-align: middle;
      color: #0f172a;
      word-break: break-word;
    }
    ${p}.proc-footer-bar {
      border-top: 1px solid #94a3b8;
      padding-top: 4px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 7.8px;
      color: #475569;
    }
  `;
}

export function buildPurchaseRequestPageInnerHTML(
  pr: PurchaseRequest,
  company?: Partial<CompanyProfile> | null,
  resolvedImages?: Map<string, string>
): string {
  const header = getProcurementHeaderMeta(company);
  const logoSrc = resolvedImages?.get(header.logo) || header.logo;
  const sigSrc = resolvedImages?.get(OFFICIAL_HR_SIGNATURE_URL) || OFFICIAL_HR_SIGNATURE_URL;
  const gmSigSrc = resolvedImages?.get(OFFICIAL_GM_SIGNATURE_URL) || OFFICIAL_GM_SIGNATURE_URL;
  const items = pr.items && pr.items.length > 0 ? pr.items : [];
  const totalEst = items.reduce((s, it) => s + (Number(it.estTotal) || Number(it.quantity) * Number(it.estRate) || 0), 0);
  const words = formatProcAmountWords(totalEst);
  const compact = items.length > 8;
  const cellPad = compact ? '2.5px 4px' : '4.5px 5px';

  return `
  <div class="proc-a4-page">
    <div class="proc-a4-body" style="gap:${compact ? '4px' : '7px'};">
      <!-- HEADER BOX -->
      <div class="proc-header-box">
        <div class="proc-header-left">
          <img src="${logoSrc}" class="proc-logo-img" alt="Company Logo" />
          <div style="min-width:0;flex:1;">
            <div style="font-size:8.5px;color:#475569;font-style:italic;">Contractor :</div>
            <div class="proc-company-title">${escapeProcHtml(header.contractorName)}</div>
            <div class="proc-company-ar">${escapeProcHtml(header.contractorArabic)}</div>
            <div class="proc-company-meta">${escapeProcHtml(header.addressLine)}</div>
          </div>
        </div>
        <div class="proc-header-right">
          <div style="text-align:center;font-size:11px;font-weight:900;text-decoration:underline;text-transform:uppercase;padding:4px 6px;border-bottom:1px solid #1e293b;">
            PURCHASE REQUISITION (PR)
          </div>
          <div class="proc-kv-row" style="border-bottom:1px solid #cbd5e1;">
            <span style="font-weight:700;">Request Date :</span>
            <span>${escapeProcHtml(pr.requestDate)}</span>
          </div>
          <div class="proc-kv-row" style="border-bottom:1px solid #1e293b;">
            <span style="font-weight:700;">PR Ref :</span>
            <span style="font-weight:800;">${escapeProcHtml(pr.prNumber)}</span>
          </div>
          <div class="proc-band">REQUISITION DIVISION</div>
          <table class="proc-info-table">
            <tr>
              <td class="proc-info-label" style="width:74px;">Department</td>
              <td>: ${escapeProcHtml(pr.department)}</td>
            </tr>
            <tr>
              <td class="proc-info-label" style="width:74px;">Requester</td>
              <td>: ${escapeProcHtml(pr.requesterName)}</td>
            </tr>
            <tr>
              <td class="proc-info-label" style="width:74px;">Designation</td>
              <td>: ${escapeProcHtml(pr.requesterDesignation)}</td>
            </tr>
          </table>
        </div>
      </div>

      <!-- PARTICULARS & PROJECT SCHEDULE -->
      <div class="proc-two-col">
        <div class="proc-box">
          <div class="proc-band">REQUISITION PARTICULARS &amp; CLASSIFICATION</div>
          <table class="proc-info-table">
            <tr><td class="proc-info-label">Flow / Category</td><td>: ${escapeProcHtml(pr.flowCategory)}</td></tr>
            <tr><td class="proc-info-label">Sub-Category</td><td>: ${escapeProcHtml(pr.subCategory)}</td></tr>
            <tr><td class="proc-info-label">Priority Status</td><td>: ${escapeProcHtml(pr.priorityStatus)}</td></tr>
            <tr><td class="proc-info-label">Approval Status</td><td>: ${escapeProcHtml(pr.approvalStatusLabel || pr.status)}</td></tr>
          </table>
        </div>
        <div class="proc-box">
          <div class="proc-band">PROJECT SITE &amp; DELIVERY SCHEDULE</div>
          <table class="proc-info-table">
            <tr><td class="proc-info-label">Project Name</td><td style="font-weight:800;">: ${escapeProcHtml(pr.projectName)}</td></tr>
            <tr><td class="proc-info-label">Project Code</td><td>: ${escapeProcHtml(pr.projectCode)}</td></tr>
            <tr><td class="proc-info-label">Target Date</td><td>: ${escapeProcHtml(pr.targetDate)}</td></tr>
            <tr><td class="proc-info-label">Site / Warehouse</td><td>: ${escapeProcHtml(pr.siteWarehouse)}</td></tr>
          </table>
        </div>
      </div>

      <!-- REFERENCE STRIP -->
      <table class="proc-items-table" style="border-width:1px;">
        <thead>
          <tr>
            <th style="width:22%;">PR Reference #</th>
            <th style="width:56%;">Requisition Title / Subject</th>
            <th style="width:22%;">Target Site Date</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="text-align:center;font-weight:700;">${escapeProcHtml(pr.prNumber)}</td>
            <td style="text-align:center;font-weight:700;">${escapeProcHtml(pr.titleSubject)}</td>
            <td style="text-align:center;">${escapeProcHtml(pr.targetDate)}</td>
          </tr>
        </tbody>
      </table>

      <!-- LINE ITEMS TABLE -->
      <table class="proc-items-table">
        <thead>
          <tr>
            <th style="width:32px;text-align:center;">SL.</th>
            <th style="width:74px;text-align:center;">ITEM CODE</th>
            <th style="text-align:left;">DESCRIPTION / TECHNICAL SPECIFICATIONS</th>
            <th style="width:48px;text-align:center;">U.M.</th>
            <th style="width:52px;text-align:right;">QTY.</th>
            <th style="width:76px;text-align:right;">EST. RATE (QAR)</th>
            <th style="width:82px;text-align:right;">EST. TOTAL (QAR)</th>
          </tr>
        </thead>
        <tbody>
          ${items
            .map((it, idx) => {
              const qty = Number(it.quantity) || 0;
              const rate = Number(it.estRate) || 0;
              const lineTot = Number(it.estTotal) || qty * rate;
              return `
              <tr>
                <td style="text-align:center;padding:${cellPad};">${it.slno || idx + 1}</td>
                <td style="text-align:center;padding:${cellPad};font-family:monospace;">${escapeProcHtml(it.itemCode || `ITEM-${String(idx + 1).padStart(3, '0')}`)}</td>
                <td style="padding:${cellPad};font-weight:700;">${escapeProcHtml(it.description)}</td>
                <td style="text-align:center;padding:${cellPad};">${escapeProcHtml(it.unit)}</td>
                <td style="text-align:right;padding:${cellPad};font-weight:700;">${qty.toLocaleString('en-US')}</td>
                <td style="text-align:right;padding:${cellPad};font-family:monospace;">${rate.toFixed(2)}</td>
                <td style="text-align:right;padding:${cellPad};font-family:monospace;font-weight:800;">${lineTot.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
              </tr>`;
            })
            .join('')}
        </tbody>
      </table>

      <!-- TOTAL COMMITMENT & AMOUNT IN WORDS -->
      <div class="proc-box">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 8px;font-weight:800;font-size:9.5px;">
          <span>TOTAL ESTIMATED COMMITMENT (QAR)</span>
          <span style="font-family:monospace;font-size:10.5px;">QAR ${totalEst.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
        </div>
        <div style="border-top:1px solid #1e293b;padding:4px 8px;font-size:8.5px;display:flex;gap:12px;">
          <span style="font-weight:800;white-space:nowrap;">Amount in Words:</span>
          <span style="font-weight:800;font-style:italic;">${escapeProcHtml(words)}</span>
        </div>
      </div>

      <!-- JUSTIFICATION / SCOPE -->
      <div class="proc-box" style="padding:6px 8px;display:flex;gap:12px;align-items:flex-start;">
        <span style="font-weight:800;font-size:8.2px;white-space:nowrap;">JUSTIFICATION / SCOPE:</span>
        <span style="font-size:8.2px;line-height:1.35;">${escapeProcHtml(pr.justificationScope || DEFAULT_PR_JUSTIFICATION)}</span>
      </div>

      <!-- APPROVAL SIGN-OFF BOX -->
      <div style="margin-top:4px;">
        <div class="proc-box" style="display:grid;grid-template-columns:1fr 1fr 1fr;height:70px;min-height:70px;position:relative;overflow:visible;">
          ${pr.showSignatures !== false ? `<img src="${resolvedImages?.get(pr.preparedBySignatureUrl || OFFICIAL_HR_SIGNATURE_URL) || pr.preparedBySignatureUrl || sigSrc}" style="position:absolute;left:${pr.prepSigX ?? DEFAULT_PR_STAMP_GEOMETRY.prepSig.x}px;top:${pr.prepSigY ?? DEFAULT_PR_STAMP_GEOMETRY.prepSig.y}px;width:${pr.prepSigW ?? DEFAULT_PR_STAMP_GEOMETRY.prepSig.w}px;height:${pr.prepSigH ?? DEFAULT_PR_STAMP_GEOMETRY.prepSig.h}px;object-fit:contain;pointer-events:none;z-index:1;mix-blend-mode:multiply;opacity:0.9;" alt="" />` : ''}
          ${pr.showSeal !== false ? `<img src="${resolvedImages?.get(pr.sealUrl || OFFICIAL_SEAL_IMG_URL) || pr.sealUrl || OFFICIAL_SEAL_IMG_URL}" style="position:absolute;left:${pr.sealX ?? DEFAULT_PR_STAMP_GEOMETRY.seal.x}px;top:${pr.sealY ?? DEFAULT_PR_STAMP_GEOMETRY.seal.y}px;width:${pr.sealW ?? DEFAULT_PR_STAMP_GEOMETRY.seal.w}px;height:${pr.sealH ?? DEFAULT_PR_STAMP_GEOMETRY.seal.h}px;object-fit:contain;pointer-events:none;z-index:1;mix-blend-mode:multiply;opacity:0.92;" alt="Official Seal" />` : ''}
          ${(pr.status === 'Approved for PO Issuance' || pr.status === 'PO Issued') && pr.showSignatures !== false ? `<img src="${resolvedImages?.get(pr.approvedBySignatureUrl || OFFICIAL_GM_SIGNATURE_URL) || pr.approvedBySignatureUrl || gmSigSrc}" style="position:absolute;left:${pr.apprSigX ?? DEFAULT_PR_STAMP_GEOMETRY.apprSig.x}px;top:${pr.apprSigY ?? DEFAULT_PR_STAMP_GEOMETRY.apprSig.y}px;width:${pr.apprSigW ?? DEFAULT_PR_STAMP_GEOMETRY.apprSig.w}px;height:${pr.apprSigH ?? DEFAULT_PR_STAMP_GEOMETRY.apprSig.h}px;object-fit:contain;pointer-events:none;z-index:1;mix-blend-mode:multiply;" alt="" />` : ''}
          <div style="padding:7px 8px;border-right:1px solid #1e293b;text-align:center;display:flex;flex-direction:column;justify-content:space-between;position:relative;z-index:2;">
            <div style="font-weight:800;font-size:8.5px;">Prepared By</div>
            <div style="font-size:7.8px;color:#334155;">${escapeProcHtml(pr.preparedByName || pr.requesterName)} (${escapeProcHtml(pr.preparedByRole || pr.requesterDesignation)})</div>
          </div>
          <div style="padding:7px 8px;border-right:1px solid #1e293b;text-align:center;display:flex;flex-direction:column;justify-content:space-between;position:relative;z-index:2;">
            <div style="font-weight:800;font-size:8.5px;">Reviewed By</div>
            <div style="font-size:7.8px;color:#334155;">${escapeProcHtml(pr.reviewedByName || 'Project Manager / Site In-Charge')}</div>
          </div>
          <div style="padding:7px 8px;text-align:center;display:flex;flex-direction:column;justify-content:space-between;position:relative;z-index:2;">
            <div style="font-weight:800;font-size:8.5px;">Approved By</div>
            <div style="font-size:7.8px;color:#334155;">${escapeProcHtml(pr.approvedByRole || 'Management / Finance Director')}</div>
          </div>
        </div>
        <div style="text-align:center;font-weight:800;font-size:7.5px;text-transform:uppercase;padding:5px 0 2px 0;border-bottom:1.5px solid #1e293b;">
          ALL PURCHASE REQUESTS SHALL BEAR THE APPROVAL SIGNATURE OF THE MANAGEMENT FOR VALIDATION
        </div>
      </div>
    </div>

    <!-- PAGE FOOTER -->
    <div class="proc-footer-bar">
      <span>Document no.: ${escapeProcHtml(pr.prNumber)}</span>
      <span>${escapeProcHtml(header.contractorName)} Requisition System &bull; Page 1 of 1</span>
    </div>
  </div>`;
}

export function buildPurchaseOrderPageInnerHTML(
  po: PurchaseOrder,
  company?: Partial<CompanyProfile> | null,
  resolvedImages?: Map<string, string>
): string {
  const header = getProcurementHeaderMeta(company);
  const logoSrc = resolvedImages?.get(header.logo) || header.logo;
  const sealUrl = po.sealUrl || OFFICIAL_SEAL_IMG_URL;
  const sealSrc = resolvedImages?.get(sealUrl) || sealUrl;
  const prepSigUrl = po.preparedBySignatureUrl || OFFICIAL_HR_SIGNATURE_URL;
  const prepSigSrc = resolvedImages?.get(prepSigUrl) || prepSigUrl;
  const gmSigUrl = po.signatureUrl || OFFICIAL_GM_SIGNATURE_URL;
  const gmSigSrc = resolvedImages?.get(gmSigUrl) || gmSigUrl;

  const items = po.items && po.items.length > 0 ? po.items : [];
  const subtotal = items.reduce(
    (s, it) => s + (Number(it.totalPrice) || Number(it.quantity) * Number(it.unitPrice) || 0),
    0
  );
  const totalAmount = Number(po.totalAmount) > 0 ? Number(po.totalAmount) : subtotal;
  const words = formatProcAmountWords(totalAmount);
  const compact = items.length > 7;
  const cellPad = compact ? '2.5px 4px' : '4px 5px';
  const showPrepSig = po.showPreparedSignature !== false;
  const showApprSig =
    po.showApprovedSignature ?? (po.status === 'Approved' || po.status === 'Issued' || po.status === 'Delivered');
  const showSeal = po.showSeal !== false;

  return `
  <div class="proc-a4-page">
    <div class="proc-a4-body" style="gap:${compact ? '4px' : '6px'};">
      <!-- HEADER BOX -->
      <div class="proc-header-box">
        <div class="proc-header-left">
          <img src="${logoSrc}" class="proc-logo-img" alt="Company Logo" />
          <div style="min-width:0;flex:1;">
            <div style="font-size:8.5px;color:#475569;">Contractor / Buyer:</div>
            <div class="proc-company-title">${escapeProcHtml(po.contractorName || header.contractorName)}</div>
            <div class="proc-company-ar">${escapeProcHtml(po.contractorArabicName || header.contractorArabic)}</div>
            <div class="proc-company-meta">${escapeProcHtml(header.addressLine)}</div>
            <div class="proc-company-meta">${escapeProcHtml(
              `Tax Card: ${po.contractorTaxCard || company?.taxNumber || ''} | Web: ${po.contractorWeb || company?.website || ''}`
            )}</div>
          </div>
        </div>
        <div class="proc-header-right">
          <div class="proc-band" style="font-size:10px;padding:3.5px 6px;">PURCHASE ORDER</div>
          <div class="proc-kv-row" style="border-bottom:1px solid #cbd5e1;">
            <span style="font-weight:700;">PO Ref :</span>
            <span style="font-weight:800;">${escapeProcHtml(po.poNumber)}</span>
          </div>
          <div class="proc-kv-row" style="border-bottom:1px solid #1e293b;">
            <span style="font-weight:700;">Order Date :</span>
            <span>${escapeProcHtml(po.date)}</span>
          </div>
          <div class="proc-band">ISSUING DEPARTMENT</div>
          <table class="proc-info-table">
            <tr><td class="proc-info-label" style="width:78px;">Contact :</td><td>${escapeProcHtml(po.issuingContact || 'General Manager')}</td></tr>
            <tr><td class="proc-info-label" style="width:78px;">Phone / Tel :</td><td>${escapeProcHtml(po.issuingPhone || '')}</td></tr>
            <tr><td class="proc-info-label" style="width:78px;">Email :</td><td>${escapeProcHtml(po.issuingEmail || '')}</td></tr>
          </table>
        </div>
      </div>

      <!-- VENDOR & DELIVERY SPECIFICATIONS -->
      <div class="proc-two-col">
        <div class="proc-box">
          <div class="proc-band">VENDOR / SUPPLIER INFORMATION</div>
          <table class="proc-info-table">
            <tr><td class="proc-info-label">Company Name</td><td style="font-weight:800;">: ${escapeProcHtml(po.vendorName)}</td></tr>
            <tr><td class="proc-info-label">Address / City</td><td>: ${escapeProcHtml(po.vendorAddress || 'Doha, State of Qatar')}</td></tr>
            <tr><td class="proc-info-label">Contact Person</td><td>: ${escapeProcHtml(po.vendorContactPerson || 'Sales Representative')}</td></tr>
            <tr><td class="proc-info-label">Telephone / Mob</td><td>: ${escapeProcHtml(po.vendorPhone || '—')}</td></tr>
            <tr><td class="proc-info-label">CR / Tax Card</td><td>: ${escapeProcHtml(po.vendorCR || po.vendorTaxCard || '—')}</td></tr>
          </table>
        </div>
        <div class="proc-box">
          <div class="proc-band">DELIVERY &amp; SITE SPECIFICATIONS</div>
          <table class="proc-info-table">
            <tr><td class="proc-info-label">Project Name</td><td style="font-weight:800;">: ${escapeProcHtml(po.project)}</td></tr>
            <tr><td class="proc-info-label">Delivery Site</td><td>: ${escapeProcHtml(po.deliverySite || po.deliveryLocation)}</td></tr>
            <tr><td class="proc-info-label">Delivery Date</td><td>: ${escapeProcHtml(po.deliveryDate || po.mobilizationDate || po.date)}</td></tr>
            <tr><td class="proc-info-label">Site Contact</td><td>: ${escapeProcHtml(po.siteContact || po.requestedBy || 'Site Engineer')}</td></tr>
            <tr><td class="proc-info-label">Dispatch Depot</td><td>: ${escapeProcHtml(po.dispatchDepot || po.deliveryLocation || 'Raslaffan')}</td></tr>
          </table>
        </div>
      </div>

      <!-- TWO-TIER REFERENCE GRID -->
      <div class="proc-box">
        <table class="proc-items-table" style="border:none;">
          <thead>
            <tr>
              <th style="width:28%;border-top:none;border-left:none;">PO REFERENCE</th>
              <th style="width:44%;border-top:none;">PAYMENT TERMS</th>
              <th style="width:28%;border-top:none;border-right:none;">QUOTATION / OFFER REF.</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="text-align:center;font-weight:800;border-left:none;">${escapeProcHtml(po.poNumber)}</td>
              <td style="text-align:center;">
                <div>${escapeProcHtml(po.paymentTerms)}</div>
                ${po.creditPeriodText ? `<div style="color:#1d4ed8;font-weight:700;font-size:7.6px;">${escapeProcHtml(po.creditPeriodText)}</div>` : ''}
              </td>
              <td style="text-align:center;border-right:none;">${escapeProcHtml(po.quotationRef || '—')}</td>
            </tr>
          </tbody>
        </table>
        <table class="proc-items-table" style="border:none;">
          <thead>
            <tr>
              <th style="width:22%;border-left:none;">PR REFERENCE #</th>
              <th style="width:28%;">REQUESTED BY</th>
              <th style="width:20%;">COST CENTER</th>
              <th style="width:30%;border-right:none;">CATEGORY / SCOPE</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style="text-align:center;border-left:none;border-bottom:none;">${escapeProcHtml(po.prReferenceNumber || 'Direct PO')}</td>
              <td style="text-align:center;border-bottom:none;">${escapeProcHtml(po.requestedBy)}</td>
              <td style="text-align:center;border-bottom:none;">${escapeProcHtml(po.costCenter || 'CC-QA-2026-01')}</td>
              <td style="text-align:center;border-right:none;border-bottom:none;">${escapeProcHtml(po.categoryScope || po.scopeOfWork || 'Supply of Material')}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- LINE ITEMS TABLE -->
      <table class="proc-items-table">
        <thead>
          <tr>
            <th style="width:30px;text-align:center;">SL.</th>
            <th style="width:72px;text-align:center;">ITEM CODE</th>
            <th style="text-align:left;">ITEM DESCRIPTION / SPECIFICATIONS</th>
            <th style="width:44px;text-align:center;">U.M.</th>
            <th style="width:52px;text-align:right;">QTY.</th>
            <th style="width:66px;text-align:right;">UNIT PRICE</th>
            <th style="width:76px;text-align:right;">TOTAL (QAR)</th>
          </tr>
        </thead>
        <tbody>
          ${items
            .map((it, idx) => {
              const qty = Number(it.quantity) || 0;
              const unitP = Number(it.unitPrice) || 0;
              const tot = Number(it.totalPrice) || qty * unitP;
              return `
              <tr>
                <td style="text-align:center;padding:${cellPad};">${it.slno || idx + 1}</td>
                <td style="text-align:center;padding:${cellPad};font-family:monospace;">${escapeProcHtml(it.itemCode || it.costCode || `ITEM-${String(idx + 1).padStart(3, '0')}`)}</td>
                <td style="padding:${cellPad};font-weight:700;">${escapeProcHtml(it.description)}</td>
                <td style="text-align:center;padding:${cellPad};">${escapeProcHtml((it.unit || 'PCS').toUpperCase())}</td>
                <td style="text-align:right;padding:${cellPad};">${qty.toFixed(2)}</td>
                <td style="text-align:right;padding:${cellPad};font-family:monospace;">${unitP.toFixed(2)}</td>
                <td style="text-align:right;padding:${cellPad};font-family:monospace;font-weight:800;">${tot.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
              </tr>`;
            })
            .join('')}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="6" style="text-align:right;font-weight:800;padding:4px 6px;">SUB-TOTAL (QAR)</td>
            <td style="text-align:right;font-family:monospace;font-weight:800;padding:4px 5px;">${subtotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
          <tr>
            <td colspan="6" style="text-align:right;font-weight:900;font-size:8.8px;padding:4.5px 6px;">TOTAL PURCHASE ORDER VALUE (QAR)</td>
            <td style="text-align:right;font-family:monospace;font-weight:900;font-size:9px;padding:4.5px 5px;">${totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
          </tr>
        </tfoot>
      </table>

      <!-- AMOUNT IN WORDS -->
      <div class="proc-box" style="padding:4px 8px;display:flex;gap:14px;align-items:center;font-size:8.3px;">
        <span style="font-weight:800;white-space:nowrap;">AMOUNT IN WORDS:</span>
        <span style="font-weight:800;font-style:italic;">${escapeProcHtml(words)}</span>
      </div>

      <!-- TERMS & CONDITIONS + REMARKS -->
      <div class="proc-box">
        <div style="padding:4px 8px 2px 8px;font-weight:800;font-size:8px;text-transform:uppercase;">
          STANDARD PROCUREMENT &amp; SUPPLY TERMS AND CONDITIONS
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 14px;padding:2px 8px 5px 8px;font-size:7.3px;line-height:1.25;color:#1e293b;">
          <div>${escapeProcHtml(po.termsClause1 || DEFAULT_PO_TERMS.clause1)}</div>
          <div>${escapeProcHtml(po.termsClause2 || DEFAULT_PO_TERMS.clause2)}</div>
          <div>${escapeProcHtml(po.termsClause3 || DEFAULT_PO_TERMS.clause3)}</div>
          <div>${escapeProcHtml(po.termsClause4 || DEFAULT_PO_TERMS.clause4)}</div>
        </div>
        <div style="border-top:1px solid #1e293b;padding:4px 8px;font-size:7.6px;">
          <strong>Remarks:</strong> ${escapeProcHtml(po.remarks || po.notes || `Official PO raised against ${po.prReferenceNumber || 'Approved Request'}.`)}
        </div>
      </div>

      <!-- 4-COLUMN SIGNATORY & OFFICIAL SEAL BOX -->
      <div class="proc-box" style="position:relative;">
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;height:84px;min-height:84px;position:relative;overflow:visible;">
          ${showPrepSig ? `<img src="${prepSigSrc}" style="position:absolute;left:${po.prepSigX ?? DEFAULT_PO_STAMP_GEOMETRY.prepSig.x}px;top:${po.prepSigY ?? DEFAULT_PO_STAMP_GEOMETRY.prepSig.y}px;width:${po.prepSigW ?? DEFAULT_PO_STAMP_GEOMETRY.prepSig.w}px;height:${po.prepSigH ?? DEFAULT_PO_STAMP_GEOMETRY.prepSig.h}px;object-fit:contain;pointer-events:none;z-index:1;mix-blend-mode:multiply;" alt="" />` : ''}
          ${showSeal ? `<img src="${sealSrc}" style="position:absolute;left:${po.sealX ?? DEFAULT_PO_STAMP_GEOMETRY.seal.x}px;top:${po.sealY ?? DEFAULT_PO_STAMP_GEOMETRY.seal.y}px;width:${po.sealW ?? po.sealSize ?? DEFAULT_PO_STAMP_GEOMETRY.seal.w}px;height:${po.sealH ?? po.sealSize ?? DEFAULT_PO_STAMP_GEOMETRY.seal.h}px;object-fit:contain;pointer-events:none;z-index:1;mix-blend-mode:multiply;opacity:0.95;" alt="Official Seal" />` : ''}
          ${showApprSig ? `<img src="${gmSigSrc}" style="position:absolute;left:${po.apprSigX ?? DEFAULT_PO_STAMP_GEOMETRY.apprSig.x}px;top:${po.apprSigY ?? DEFAULT_PO_STAMP_GEOMETRY.apprSig.y}px;width:${po.apprSigW ?? DEFAULT_PO_STAMP_GEOMETRY.apprSig.w}px;height:${po.apprSigH ?? DEFAULT_PO_STAMP_GEOMETRY.apprSig.h}px;object-fit:contain;pointer-events:none;z-index:1;mix-blend-mode:multiply;" alt="" />` : ''}

          <div style="padding:5px 6px;border-right:1px solid #1e293b;display:flex;flex-direction:column;justify-content:space-between;position:relative;z-index:2;">
            <div>
              <div style="font-weight:800;font-size:7.8px;">Prepared By</div>
              <div style="font-size:7px;color:#475569;">(${escapeProcHtml(po.preparedByTitle || 'Procurement Dept')})</div>
              <div style="font-weight:700;font-size:7.4px;color:#1d4ed8;margin-top:2px;">${escapeProcHtml(po.preparedByName || `Admin ${getCompanyShortName(company?.name || po.contractorName)}`)}</div>
            </div>
            <div style="font-size:7px;color:#334155;border-top:1px dotted #94a3b8;padding-top:2px;">Sign &amp; Date:</div>
          </div>

          <div style="padding:5px 6px;border-right:1px solid #1e293b;display:flex;flex-direction:column;justify-content:space-between;position:relative;z-index:2;">
            <div>
              <div style="font-weight:800;font-size:7.8px;">Verified By</div>
              <div style="font-size:7px;color:#475569;">(${escapeProcHtml(po.verifiedByTitle || 'Finance / Cost Control')})</div>
              <div style="font-weight:700;font-size:7.4px;color:#1d4ed8;margin-top:2px;">${escapeProcHtml(po.verifiedByName || 'Authorized Management')}</div>
            </div>
            <div style="font-size:7px;color:#334155;border-top:1px dotted #94a3b8;padding-top:2px;">Sign &amp; Date:</div>
          </div>

          <div style="padding:5px 6px;border-right:1px solid #1e293b;display:flex;flex-direction:column;justify-content:space-between;position:relative;z-index:2;">
            <div>
              <div style="font-weight:800;font-size:7.8px;">Approved By</div>
              <div style="font-size:7px;color:#475569;">(${escapeProcHtml(po.authorizedSignatoryRole || 'Authorized Management')})</div>
              <div style="font-weight:700;font-size:7.4px;color:#1d4ed8;margin-top:2px;">${escapeProcHtml(po.authorizedSignatoryName || 'Authorized Management')}</div>
            </div>
            <div style="font-size:7px;color:#334155;border-top:1px dotted #94a3b8;padding-top:2px;">Sign &amp; Date:</div>
          </div>

          <div style="padding:5px 6px;display:flex;flex-direction:column;justify-content:space-between;position:relative;z-index:2;">
            <div>
              <div style="font-weight:800;font-size:7.8px;">Vendor Acceptance</div>
              <div style="font-size:7px;color:#475569;">(Authorized Sign &amp; Stamp)</div>
              <div style="font-weight:700;font-size:7.4px;color:#1d4ed8;margin-top:2px;">${escapeProcHtml(po.vendorAcceptanceName || po.vendorContactPerson || po.vendorName)}</div>
            </div>
            <div style="font-size:7px;color:#334155;border-top:1px dotted #94a3b8;padding-top:2px;">Stamp:</div>
          </div>
        </div>

        <div class="proc-band" style="border-top:1px solid #1e293b;border-bottom:none;font-size:7.4px;padding:3.5px 6px;">
          ALL PURCHASE ORDERS SHALL BEAR AUTHORIZED MANAGEMENT APPROVAL AND OFFICIAL VENDOR SIGN-OFF
        </div>
      </div>
    </div>

    <!-- PAGE FOOTER -->
    <div class="proc-footer-bar">
      <span>Document Ref: ${escapeProcHtml(po.poNumber)}</span>
      <span>Page 1 of 1</span>
      <span>LPO Issue Date: ${escapeProcHtml(po.date)}</span>
    </div>
  </div>`;
}

export function generatePurchaseRequestPrintHTML(
  pr: PurchaseRequest,
  company?: Partial<CompanyProfile> | null
): string {
  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Purchase Requisition ${escapeProcHtml(pr.prNumber)} - ${escapeProcHtml(compName)}</title>
  <style>
    @page { size: A4 portrait; margin: 0; }
    html, body { width: 210mm; margin: 0; padding: 0; background: #ffffff; }
    ${getSharedDocStyles()}
    @media print {
      html, body { width: 210mm; margin: 0 !important; padding: 0 !important; background: #ffffff !important; }
      .proc-a4-page { width: 210mm !important; height: 296mm !important; max-height: 296mm !important; overflow: hidden !important; }
    }
  </style>
</head>
<body>
  ${buildPurchaseRequestPageInnerHTML(pr, company)}
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 350);
    };
  </script>
</body>
</html>`;
}

export function generateOfficialPOPdfHtml(
  po: PurchaseOrder,
  company?: Partial<CompanyProfile> | null
): string {
  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Purchase Order ${escapeProcHtml(po.poNumber)} - ${escapeProcHtml(compName)}</title>
  <style>
    @page { size: A4 portrait; margin: 0; }
    html, body { width: 210mm; margin: 0; padding: 0; background: #ffffff; }
    ${getSharedDocStyles()}
    @media print {
      html, body { width: 210mm; margin: 0 !important; padding: 0 !important; background: #ffffff !important; }
      .proc-a4-page { width: 210mm !important; height: 296mm !important; max-height: 296mm !important; overflow: hidden !important; }
    }
  </style>
</head>
<body>
  ${buildPurchaseOrderPageInnerHTML(po, company)}
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 350);
    };
  </script>
</body>
</html>`;
}

export function openProcurementPrintWindow(htmlContent: string): void {
  printHtmlViaIframe(htmlContent, 'procurement-print-iframe');
}

async function renderHtmlPageToPdf(
  innerHtml: string,
  fileName: string,
  urlsToResolve: string[]
): Promise<void> {
  const resolvedImages = new Map<string, string>();
  await Promise.all(
    Array.from(new Set(urlsToResolve.filter(Boolean))).map(async url => {
      const dataUrl = await resolveOfferImageAsDataUrl(url);
      resolvedImages.set(url, dataUrl);
    })
  );

  const scopeId = `proc-pdf-${Date.now()}`;
  const container = document.createElement('div');
  container.id = scopeId;
  container.style.position = 'fixed';
  container.style.left = '-12000px';
  container.style.top = '0';
  container.style.width = '794px';
  container.style.background = '#ffffff';
  container.style.zIndex = '-1';
  container.style.pointerEvents = 'none';

  container.innerHTML = `
    <style>
      ${getSharedDocStyles(`#${scopeId}`)}
      #${scopeId} .proc-a4-page {
        width: 794px !important;
        height: 1122px !important;
        max-height: 1122px !important;
        overflow: hidden !important;
      }
    </style>
    ${innerHtml}
  `;

  document.body.appendChild(container);
  try {
    await waitForContainerImages(container);
    const html2canvas = (await import('html2canvas-pro')).default;
    const pageEl = container.querySelector<HTMLElement>('.proc-a4-page');
    if (!pageEl) return;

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
  } finally {
    if (container.parentNode) container.parentNode.removeChild(container);
  }
}

export async function downloadPurchaseRequestPdf(
  pr: PurchaseRequest,
  company?: Partial<CompanyProfile> | null
): Promise<void> {
  const header = getProcurementHeaderMeta(company);
  const urls = [
    header.logo,
    pr.sealUrl || OFFICIAL_SEAL_IMG_URL,
    pr.preparedBySignatureUrl || OFFICIAL_HR_SIGNATURE_URL,
    pr.approvedBySignatureUrl || OFFICIAL_GM_SIGNATURE_URL
  ];
  const resolvedImages = new Map<string, string>();
  await Promise.all(
    urls.map(async u => {
      resolvedImages.set(u, await resolveOfferImageAsDataUrl(u));
    })
  );
  const safeRef = (pr.prNumber || 'PR').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const html = buildPurchaseRequestPageInnerHTML(pr, company, resolvedImages);
  await renderHtmlPageToPdf(html, `${safeRef}_Official_Purchase_Request.pdf`, urls);
}

export async function downloadPurchaseOrderPdf(
  po: PurchaseOrder,
  company?: Partial<CompanyProfile> | null
): Promise<void> {
  const header = getProcurementHeaderMeta(company);
  const urls = [
    header.logo,
    po.sealUrl || OFFICIAL_SEAL_IMG_URL,
    po.preparedBySignatureUrl || OFFICIAL_HR_SIGNATURE_URL,
    po.signatureUrl || OFFICIAL_GM_SIGNATURE_URL
  ];
  const resolvedImages = new Map<string, string>();
  await Promise.all(
    urls.map(async u => {
      resolvedImages.set(u, await resolveOfferImageAsDataUrl(u));
    })
  );
  const safeRef = (po.poNumber || 'PO').replace(/[^a-zA-Z0-9_-]+/g, '_');
  const html = buildPurchaseOrderPageInnerHTML(po, company, resolvedImages);
  await renderHtmlPageToPdf(html, `${safeRef}_Purchase_Order.pdf`, urls);
}
