/**
 * Formal A4 Printable Monthly Invoice export via hidden iframe.
 * Layout follows the clean executive Qatar A4 Portrait commercial invoice format:
 * - Page 1+ (A4 Portrait): Letterhead + right INVOICE box, 2-col Client & Project cards,
 *   dark-header "INVOICE ITEMS & SERVICES" table (ITEM CODE | DESCRIPTION | UNIT | QTY | UNIT RATE | AMOUNT)
 *   with repeating headers and full text wrap (no "..." truncation),
 *   Remittance/Bank box + Financial Summary with green TOTAL AMOUNT DUE + Amount in Words,
 *   and 3-column signature & gated Company Stamp area.
 * - Next Page(s) (A4 Landscape): Employee-Wise Annexure with repeating headers, totals row,
 *   and exact reconciliation check against the invoice manpower items.
 * Strictly uses real data from the invoice & CompanyProfile records — NO VAT line, NO sample data.
 */
import type { CompanyProfile } from '../types';
import type { MonthlyInvoiceRecord } from '../types/operationsTypes';
import { numberToQARWords } from './payslipGenerator';
import { printHtmlViaIframe } from './printIframe';
import { DEFAULT_COMPANY_NAME_EN } from './companyBrandSync';
import {
  buildConsolidatedInvoiceItems,
  canPrintCompanySeal,
  formatInvoiceQty,
  verifyAnnexureReconciliation,
} from './invoiceItemBuilder';
import { buildAttachedTimesheetGroups } from './monthlyInvoiceEngine';

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmt(n: number | undefined): string {
  return (Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function buildSingleInvoiceSections(
  invoice: MonthlyInvoiceRecord,
  company: CompanyProfile
): string {
  const lines = invoice.lines || [];
  const siteList = invoice.siteSubtotals || [];
  const showNightOt = lines.some(l => (l.nightOtHours || 0) > 0);
  const seal = canPrintCompanySeal(invoice, company);
  const recon = verifyAnnexureReconciliation(invoice);
  const isApprovedOrBeyond = ['Approved', 'Issued', 'Partially Paid', 'Paid'].includes(
    String(invoice.status || '')
  );

  const logoSrc = company?.logo || company?.logoUrl || '';
  const companyName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const companyAddressLine = [
    company?.address?.trim(),
    company?.city?.trim(),
    company?.country?.trim(),
    company?.pobox?.trim() ? `P.O. Box ${company.pobox.trim()}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  const companyLine2 = [
    company?.crNumber?.trim() ? `CR: ${company.crNumber.trim()}` : '',
    company?.taxNumber?.trim() ? `TIN: ${company.taxNumber.trim()}` : '',
    company?.phone?.trim() ? `Phone: ${company.phone.trim()}` : '',
  ]
    .filter(Boolean)
    .join('  •  ');
  const companyLine3 = [
    company?.email?.trim() ? `Email: ${company.email.trim()}` : '',
    company?.website?.trim() ? `Web: ${company.website.trim()}` : '',
  ]
    .filter(Boolean)
    .join('  •  ');

  const projectTitle =
    invoice.projectName?.trim() ||
    invoice.siteFilterName?.trim() ||
    (siteList.length > 0
      ? Array.from(new Set(siteList.map(s => s.siteName).filter(Boolean))).join(', ')
      : `Manpower Supply — ${invoice.periodLabel}`);
  const projectCode = invoice.projectCode?.trim() || '';

  const serviceItems = buildConsolidatedInvoiceItems(invoice);
  const serviceRows = serviceItems
    .map(
      item => `
      <tr>
        <td class="col-code mono">${esc(item.code)}</td>
        <td class="col-desc wrap-text">${esc(item.description)}</td>
        <td class="col-unit">${esc(item.unit)}</td>
        <td class="col-qty"><strong>${formatInvoiceQty(item.qty)}</strong></td>
        <td class="col-rate">${fmt(Math.abs(item.unitRate))}</td>
        <td class="col-amt" style="${item.isDeduction ? 'color:#b91c1c;' : ''}"><strong>${item.isDeduction ? '-' : ''}${fmt(Math.abs(item.amount))}</strong></td>
      </tr>`
    )
    .join('');

  const totalDueDisplay =
    (Number(invoice.amountPaidQAR) || 0) > 0 || (Number(invoice.creditedAmountQAR) || 0) > 0
      ? invoice.balanceDueQAR
      : invoice.netReceivableQAR;
  const amountWords = numberToQARWords(totalDueDisplay);
  const uniqueEmployeesCount = new Set(lines.map(l => l.employeeId)).size;

  // Real bank fields only — never fabricate placeholders
  const bankName = String(company?.bankName || '').trim();
  const bankAccountName = String(company?.bankAccountName || companyName).trim();
  const accountNo = String(company?.bankAccountNumber || (company as any)?.accountNumber || '').trim();
  const iban = String(company?.iban || '').trim();
  const swift = String(company?.swiftCode || '').trim();

  const signatoryName =
    String(company?.authorizedSignatoryName || '').trim() ||
    invoice.approvedBy ||
    invoice.issuedBy ||
    invoice.createdBy ||
    'Authorized Signatory';
  const signatoryTitle =
    String(company?.authorizedSignatoryTitle || '').trim() || 'Authorized Signatory';

  const hasDeductions =
    (Number(invoice.retentionDeductionQAR) || 0) > 0 ||
    (Number(invoice.advanceDeductionQAR) || 0) > 0 ||
    (Number(invoice.creditedAmountQAR) || 0) > 0 ||
    (Number(invoice.amountPaidQAR) || 0) > 0;

  // Annexure totals
  const annexTotals = lines.reduce(
    (acc, l) => ({
      normalHours: acc.normalHours + (Number(l.normalHours) || 0),
      normalAmountQAR: acc.normalAmountQAR + (Number(l.normalAmountQAR) || 0),
      normalOtHours: acc.normalOtHours + (Number(l.normalOtHours) || 0),
      normalOtAmountQAR: acc.normalOtAmountQAR + (Number(l.normalOtAmountQAR) || 0),
      nightOtHours: acc.nightOtHours + (Number(l.nightOtHours) || 0),
      nightOtAmountQAR: acc.nightOtAmountQAR + (Number(l.nightOtAmountQAR) || 0),
      fridayOtHours: acc.fridayOtHours + (Number(l.fridayOtHours) || 0),
      fridayOtAmountQAR: acc.fridayOtAmountQAR + (Number(l.fridayOtAmountQAR) || 0),
      holidayOtHours: acc.holidayOtHours + (Number(l.holidayOtHours) || 0),
      holidayOtAmountQAR: acc.holidayOtAmountQAR + (Number(l.holidayOtAmountQAR) || 0),
      lineTotalQAR: acc.lineTotalQAR + (Number(l.lineTotalQAR) || 0),
    }),
    {
      normalHours: 0,
      normalAmountQAR: 0,
      normalOtHours: 0,
      normalOtAmountQAR: 0,
      nightOtHours: 0,
      nightOtAmountQAR: 0,
      fridayOtHours: 0,
      fridayOtAmountQAR: 0,
      holidayOtHours: 0,
      holidayOtAmountQAR: 0,
      lineTotalQAR: 0,
    }
  );

  const annexRows = lines
    .map(
      (l, idx) => `
      <tr>
        <td class="center">${idx + 1}</td>
        <td class="mono">${esc(l.empNo)}</td>
        <td class="wrap-text"><strong>${esc(l.employeeName)}</strong></td>
        <td class="mono">${esc(l.qid || '-')}</td>
        <td class="wrap-text">${esc(l.billingDesignation)}${l.fatOption ? ` (${esc(l.fatOption)})` : ''}<div class="sub">${esc(l.siteName)}${l.rateRevisionLabel ? ` &bull; ${esc(l.rateRevisionLabel)}` : ''}</div></td>
        <td class="num">${fmt(l.normalHours)}</td>
        <td class="num">${fmt(l.normalRateQAR)}</td>
        <td class="num">${fmt(l.normalAmountQAR)}</td>
        <td class="num">${fmt(l.normalOtHours)}</td>
        <td class="num">${fmt(l.normalOtRateQAR)}</td>
        <td class="num">${fmt(l.normalOtAmountQAR)}</td>
        ${
          showNightOt
            ? `<td class="num">${fmt(l.nightOtHours)}</td>
               <td class="num">${fmt(l.nightOtRateQAR)}</td>
               <td class="num">${fmt(l.nightOtAmountQAR)}</td>`
            : ''
        }
        <td class="num">${fmt(l.fridayOtHours)}</td>
        <td class="num">${fmt(l.fridayOtRateQAR)}</td>
        <td class="num">${fmt(l.fridayOtAmountQAR)}</td>
        <td class="num">${fmt(l.holidayOtHours)}</td>
        <td class="num">${fmt(l.holidayOtRateQAR)}</td>
        <td class="num">${fmt(l.holidayOtAmountQAR)}</td>
        <td class="num"><strong>${fmt(l.lineTotalQAR)}</strong></td>
      </tr>`
    )
    .join('');

  const stampMarkup = seal.showStamp && seal.stampDataUrl
    ? `<img src="${esc(seal.stampDataUrl)}" alt="Company Stamp" class="stamp-img" />`
    : isApprovedOrBeyond
      ? `<div class="stamp-ring">
           <div class="stamp-inner">
             <div class="stamp-name">${esc(companyName)}</div>
             <div class="stamp-label">Company Stamp</div>
             ${company?.crNumber?.trim() ? `<div class="stamp-cr">CR: ${esc(company.crNumber.trim())}</div>` : ''}
           </div>
         </div>`
      : `<div class="stamp-draft-note">Stamp prints upon approval</div>`;

  const sigImageMarkup =
    seal.showSignature && seal.signatureDataUrl
      ? `<div class="sig-space has-img"><img src="${esc(seal.signatureDataUrl)}" alt="Authorized Signature" class="sig-img" /></div>`
      : `<div class="sig-space"></div>`;

  const otherChargesTotal = Number(invoice.subtotalOtherChargesQAR) || 0;

  return `
  <section class="summary-page">
    <header class="inv-header">
      <div class="brand-left">
        <div class="logo-wrap">
          ${
            logoSrc
              ? `<img src="${esc(logoSrc)}" alt="${esc(companyName)}" class="logo-img" />`
              : `<div class="logo-fallback">${esc(companyName.split(/\s+/).map(w => w[0]).slice(0, 3).join('').toUpperCase())}</div>`
          }
        </div>
        <div class="brand-text">
          <h1 class="company-name wrap-text">${esc(companyName)}</h1>
          ${company?.nameArabic?.trim() ? `<div class="company-ar wrap-text">${esc(company.nameArabic.trim())}</div>` : ''}
          ${companyAddressLine ? `<div class="company-meta wrap-text">${esc(companyAddressLine)}</div>` : ''}
          ${companyLine2 ? `<div class="company-meta wrap-text">${esc(companyLine2)}</div>` : ''}
          ${companyLine3 ? `<div class="company-meta wrap-text">${esc(companyLine3)}</div>` : ''}
        </div>
      </div>

      <div class="invoice-box">
        <h2 class="inv-heading">INVOICE</h2>
        <div class="inv-no mono">${esc(invoice.invoiceNo)}</div>
        <div class="inv-dates">
          Date: ${esc(invoice.invoiceDate)}<br/>
          Due: ${esc(invoice.dueDate)}
        </div>
        ${invoice.clientPoRef ? `<div class="inv-po wrap-text">PO Ref: ${esc(invoice.clientPoRef)}</div>` : ''}
      </div>
    </header>

    <div class="cards-grid">
      <div class="detail-card">
        <div class="detail-title">Client / Employer Details</div>
        <div class="detail-primary wrap-text">${esc(invoice.clientName)}</div>
        ${invoice.clientCode ? `<div class="detail-line">Code: <strong class="mono">${esc(invoice.clientCode)}</strong></div>` : ''}
        ${invoice.clientCrNumber ? `<div class="detail-line">CR No: <strong class="mono">${esc(invoice.clientCrNumber)}</strong></div>` : ''}
        ${invoice.clientContactPerson ? `<div class="detail-line wrap-text">Attn: <strong>${esc(invoice.clientContactPerson)}</strong></div>` : ''}
        ${invoice.clientAddress ? `<div class="detail-line wrap-text">${esc(invoice.clientAddress)}</div>` : ''}
      </div>
      <div class="detail-card">
        <div class="detail-title">Project &amp; Invoice Details</div>
        <div class="detail-primary wrap-text">${esc(projectTitle)}</div>
        ${projectCode ? `<div class="detail-line">Project Code: <strong class="mono">${esc(projectCode)}</strong></div>` : ''}
        <div class="detail-line wrap-text">
          Terms: <strong>${Number(invoice.paymentTermsDays) || 0} days</strong>
          ${invoice.clientPoRef ? ` &nbsp; PO: <strong class="mono">${esc(invoice.clientPoRef)}</strong>` : ''}
        </div>
        <div class="detail-line wrap-text"><strong>Invoice Period: ${esc(invoice.periodLabel)}</strong></div>
      </div>
    </div>

    <div class="items-head-row">
      <div class="items-title">Invoice Items &amp; Services</div>
      <div class="muted">All figures in QAR</div>
    </div>

    <table class="items-table">
      <thead>
        <tr>
          <th class="col-code">Item Code</th>
          <th>Description of Goods / Services</th>
          <th class="col-unit">Unit</th>
          <th class="col-qty">Qty</th>
          <th class="col-rate">Unit Rate</th>
          <th class="col-amt">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${serviceRows || `<tr><td colspan="6" class="center muted" style="padding:12px;">No billable items recorded.</td></tr>`}
      </tbody>
    </table>

    <div class="lower-grid">
      <div>
        <div class="bank-card">
          <div class="bank-title">Remittance / Bank Instructions</div>
          ${bankName ? `<div class="bank-line wrap-text">Bank: <strong>${esc(bankName)}</strong></div>` : ''}
          <div class="bank-line wrap-text">Account Name: <strong>${esc(bankAccountName)}</strong></div>
          ${accountNo ? `<div class="bank-line wrap-text">Account #: <strong class="mono">${esc(accountNo)}</strong> (QAR)</div>` : ''}
          ${
            iban || swift
              ? `<div class="bank-line wrap-text">${iban ? `IBAN: <strong class="mono">${esc(iban)}</strong>` : ''}${iban && swift ? ' &nbsp;&bull;&nbsp; ' : ''}${swift ? `SWIFT: <strong class="mono">${esc(swift)}</strong>` : ''}</div>`
              : ''
          }
        </div>

        ${
          invoice.notes
            ? `<div class="remarks-block">
                 <span class="remarks-label">Remarks:</span>
                 <span class="wrap-text">${esc(invoice.notes)}</span>
               </div>`
            : ''
        }
      </div>

      <div>
        <div class="summary-card">
          <div class="sum-title">Invoice Financial Summary</div>
          ${
            otherChargesTotal > 0
              ? `<div class="sum-row">
                   <span>Manpower Subtotal</span>
                   <strong>QAR ${fmt(invoice.subtotalLinesQAR)}</strong>
                 </div>
                 <div class="sum-row">
                   <span>Equipment &amp; Other Charges</span>
                   <strong>QAR ${fmt(otherChargesTotal)}</strong>
                 </div>`
              : ''
          }
          <div class="sum-row">
            <span>Subtotal (Gross Amount)</span>
            <strong>QAR ${fmt(invoice.grossTotalQAR)}</strong>
          </div>
          ${
            invoice.retentionDeductionQAR > 0
              ? `<div class="sum-row">
                   <span>Less: Retention${invoice.retentionPercent ? ` (${invoice.retentionPercent}%)` : ''}</span>
                   <strong style="color:#b91c1c;">- QAR ${fmt(invoice.retentionDeductionQAR)}</strong>
                 </div>`
              : ''
          }
          ${
            invoice.advanceDeductionQAR > 0
              ? `<div class="sum-row">
                   <span>Less: Advance Deduction</span>
                   <strong style="color:#b91c1c;">- QAR ${fmt(invoice.advanceDeductionQAR)}</strong>
                 </div>`
              : ''
          }
          ${
            hasDeductions && ((Number(invoice.creditedAmountQAR) || 0) > 0 || (Number(invoice.amountPaidQAR) || 0) > 0)
              ? `<div class="sum-row">
                   <span>Net Invoice Payable</span>
                   <strong>QAR ${fmt(invoice.netReceivableQAR)}</strong>
                 </div>`
              : ''
          }
          ${
            invoice.creditedAmountQAR > 0
              ? `<div class="sum-row">
                   <span>Less: Credit Notes</span>
                   <strong style="color:#b91c1c;">- QAR ${fmt(invoice.creditedAmountQAR)}</strong>
                 </div>`
              : ''
          }
          ${
            invoice.amountPaidQAR > 0
              ? `<div class="sum-row">
                   <span>Less: Amount Received</span>
                   <strong style="color:#047857;">- QAR ${fmt(invoice.amountPaidQAR)}</strong>
                 </div>`
              : ''
          }
          <div class="sum-divider"></div>
          <div class="sum-total-row">
            <span class="sum-total-label">${(Number(invoice.amountPaidQAR) || 0) > 0 ? 'Balance Due' : 'Total Amount Due'}</span>
            <span class="sum-total-amount">QAR ${fmt(totalDueDisplay)}</span>
          </div>
        </div>

        <div class="words-block">
          <div class="words-label">Amount in Words:</div>
          <div class="words-val wrap-text">*${esc(amountWords)}*</div>
        </div>
      </div>
    </div>

    <div class="spacer"></div>

    <div class="sig-section">
      <div class="sig-col">
        <div class="sig-org wrap-text">${esc(companyName)}</div>
        <div class="sig-accent wrap-text">${esc(signatoryName)}</div>
        ${sigImageMarkup}
        <div class="sig-role">${esc(signatoryTitle)}</div>
      </div>

      <div class="stamp-col">
        ${stampMarkup}
      </div>

      <div class="sig-col">
        <div class="sig-org wrap-text">${esc(invoice.clientName)}</div>
        <div class="sig-accent">Authorized Signatory</div>
        <div class="sig-space"></div>
        <div class="sig-role">Received &amp; Approved By</div>
      </div>
    </div>

    <footer class="page-footer">
      <span class="mono">${esc(invoice.invoiceNo)}</span> &bull; Page 1 (Summary) &bull; Supporting Employee-Wise Annexure Attached
    </footer>
  </section>

  <section class="annex-page">
    <div class="annex-header">
      <div>
        <div style="font-size:13px;font-weight:900;letter-spacing:0.04em;text-transform:uppercase;">INVOICE ANNEXURE &mdash; Employee-Wise Hours &amp; Billing Breakdown</div>
        <div class="muted wrap-text">${esc(companyName)} &bull; Client: <strong>${esc(invoice.clientName)}</strong>${projectTitle ? ` &bull; Project: <strong>${esc(projectTitle)}</strong>` : ''} &bull; ${esc(invoice.periodLabel)}</div>
      </div>
      <div style="text-align:right;font-size:9px;flex-shrink:0;">
        <div><strong>Invoice No.:</strong> <span class="mono">${esc(invoice.invoiceNo)}</span></div>
        <div class="muted">Date: ${esc(invoice.invoiceDate)}</div>
      </div>
    </div>

    <table class="annex-table">
      <thead>
        <tr>
          <th class="center" style="width:22px;">#</th>
          <th style="width:42px;">Emp ID</th>
          <th>Employee Name</th>
          <th style="width:68px;">QID</th>
          <th>Designation / Site</th>
          <th class="num">N.Hrs</th>
          <th class="num">N.Rate</th>
          <th class="num">N.Amt</th>
          <th class="num">OT.Hrs</th>
          <th class="num">OT.Rate</th>
          <th class="num">OT.Amt</th>
          ${
            showNightOt
              ? `<th class="num">Nt.Hrs</th>
                 <th class="num">Nt.Rate</th>
                 <th class="num">Nt.Amt</th>`
              : ''
          }
          <th class="num">Fri.Hrs</th>
          <th class="num">Fri.Rate</th>
          <th class="num">Fri.Amt</th>
          <th class="num">Hol.Hrs</th>
          <th class="num">Hol.Rate</th>
          <th class="num">Hol.Amt</th>
          <th class="num">Line Total</th>
        </tr>
      </thead>
      <tbody>
        ${annexRows}
      </tbody>
      <tfoot>
        <tr>
          <td colspan="5" style="text-align:right;">ANNEXURE TOTAL (${uniqueEmployeesCount} Employee(s))</td>
          <td class="num">${fmt(annexTotals.normalHours)}</td>
          <td></td>
          <td class="num">${fmt(annexTotals.normalAmountQAR)}</td>
          <td class="num">${fmt(annexTotals.normalOtHours)}</td>
          <td></td>
          <td class="num">${fmt(annexTotals.normalOtAmountQAR)}</td>
          ${
            showNightOt
              ? `<td class="num">${fmt(annexTotals.nightOtHours)}</td>
                 <td></td>
                 <td class="num">${fmt(annexTotals.nightOtAmountQAR)}</td>`
              : ''
          }
          <td class="num">${fmt(annexTotals.fridayOtHours)}</td>
          <td></td>
          <td class="num">${fmt(annexTotals.fridayOtAmountQAR)}</td>
          <td class="num">${fmt(annexTotals.holidayOtHours)}</td>
          <td></td>
          <td class="num">${fmt(annexTotals.holidayOtAmountQAR)}</td>
          <td class="num">QAR ${fmt(annexTotals.lineTotalQAR)}</td>
        </tr>
      </tfoot>
    </table>

    <div class="recon-strip">
      <span><strong>Reconciliation Check:</strong> Manpower Invoice Items: <strong>QAR ${fmt(recon.manpowerItemTotalQAR)}</strong> (${fmt(recon.manpowerHoursTotal)} hrs)</span>
      <span>Annexure Total: <strong>QAR ${fmt(recon.annexureLineTotalQAR)}</strong> (${fmt(recon.annexureHoursTotal)} hrs)</span>
      <span style="color:${recon.isReconciled ? '#047857' : '#b91c1c'};font-weight:800;">${recon.isReconciled ? 'RECONCILED (Diff: 0.00)' : `DIFF: QAR ${fmt(recon.diffQAR)}`}</span>
    </div>

    <footer class="page-footer">
      <span class="mono">${esc(invoice.invoiceNo)}</span> &bull; Supporting Employee-Wise Annexure &bull; All figures in QAR
    </footer>
  </section>
  ${(() => {
    const tsGroups = buildAttachedTimesheetGroups(invoice);
    if (!tsGroups.length) return '';
    const showNight = tsGroups.some(g => g.nightOtHours > 0);
    return tsGroups
      .map(g => {
        const rows = g.entries
          .map(
            e => `
          <tr>
            <td class="mono">${esc(e.date)}</td>
            <td class="center">${esc(e.dayLabel || '')}</td>
            <td class="wrap-text">${esc(e.siteName || '')}</td>
            <td class="num">${fmt(e.normalHours)}</td>
            <td class="num">${fmt(e.normalOtHours)}</td>
            ${showNight ? `<td class="num">${fmt(e.nightOtHours)}</td>` : ''}
            <td class="num">${fmt(e.fridayOtHours)}</td>
            <td class="num">${fmt(e.holidayOtHours)}</td>
            <td class="num" style="font-weight:700;">${fmt(e.totalHours)}</td>
            <td class="wrap-text">${esc(e.remarks || '')}</td>
          </tr>`
          )
          .join('');
        return `
  <section class="annex-page" style="page-break-before: always;">
    <div class="annex-header">
      <div>
        <div style="font-size:12px;font-weight:900;letter-spacing:0.04em;text-transform:uppercase;">ATTACHED EMPLOYEE TIMESHEET &mdash; ${esc(g.employeeName)} (${esc(g.empNo)})</div>
        <div class="muted wrap-text">${esc(companyName)} &bull; Client: <strong>${esc(invoice.clientName)}</strong>${projectTitle ? ` &bull; Project: <strong>${esc(projectTitle)}</strong>` : ''} &bull; Designation: <strong>${esc(g.billingDesignation)}</strong>${g.qid ? ` &bull; QID: <span class="mono">${esc(g.qid)}</span>` : ''} &bull; Period: ${esc(invoice.periodLabel)}</div>
        <div class="muted" style="font-size:7px;margin-top:2px;">Showing ONLY dates &amp; working hours worked under <strong>${esc(invoice.clientName)}</strong>${projectTitle ? ` / <strong>${esc(projectTitle)}</strong>` : ''}.</div>
      </div>
      <div style="text-align:right;font-size:9px;flex-shrink:0;">
        <div><strong>Invoice No.:</strong> <span class="mono">${esc(invoice.invoiceNo)}</span></div>
        <div class="muted">Worked Days: <strong>${g.workedDays}</strong> &bull; Total: <strong>${fmt(g.totalHours)} hrs</strong></div>
      </div>
    </div>
    <table class="annex-table">
      <thead>
        <tr>
          <th style="width:74px;">Date</th>
          <th class="center" style="width:40px;">Day</th>
          <th>Project / Site</th>
          <th class="num" style="width:54px;">Normal Hrs</th>
          <th class="num" style="width:54px;">Norm OT</th>
          ${showNight ? '<th class="num" style="width:54px;">Night OT</th>' : ''}
          <th class="num" style="width:54px;">Fri OT</th>
          <th class="num" style="width:54px;">Hol OT</th>
          <th class="num" style="width:62px;">Total Hrs</th>
          <th>Remarks</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
      <tfoot>
        <tr>
          <td colspan="3" style="text-align:right;">TOTAL (${g.workedDays} day(s) under ${esc(invoice.clientName)})</td>
          <td class="num">${fmt(g.normalHours)}</td>
          <td class="num">${fmt(g.normalOtHours)}</td>
          ${showNight ? `<td class="num">${fmt(g.nightOtHours)}</td>` : ''}
          <td class="num">${fmt(g.fridayOtHours)}</td>
          <td class="num">${fmt(g.holidayOtHours)}</td>
          <td class="num">${fmt(g.totalHours)}</td>
          <td></td>
        </tr>
      </tfoot>
    </table>
    <footer class="page-footer">
      <span class="mono">${esc(invoice.invoiceNo)}</span> &bull; Attached Supporting Timesheet &bull; ${esc(g.empNo)} ${esc(g.employeeName)}
    </footer>
  </section>`;
      })
      .join('\n');
  })()}`;
}

const PRINT_STYLES = `
    @page {
      size: A4 portrait;
      margin: 11mm 12mm 14mm 12mm;
      @bottom-right {
        content: "Page " counter(page) " of " counter(pages);
        font-family: 'Segoe UI', Arial, sans-serif;
        font-size: 7.5px;
        color: #64748b;
      }
    }
    @page annex {
      size: A4 landscape;
      margin: 8mm 8mm 12mm 8mm;
      @bottom-right {
        content: "Page " counter(page) " of " counter(pages);
        font-family: 'Segoe UI', Arial, sans-serif;
        font-size: 7.5px;
        color: #64748b;
      }
    }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: 'Segoe UI', Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 9.5px; background: #fff; line-height: 1.38; }
    .summary-page { page-break-after: always; display: flex; flex-direction: column; min-height: 268mm; }
    .annex-page { page: annex; page-break-after: always; }
    .annex-page:last-of-type { page-break-after: auto; }
    .mono { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .center { text-align: center; }
    .muted { color: #64748b; font-size: 8px; }
    .sub { font-size: 6.6px; color: #64748b; }
    .wrap-text { white-space: normal; word-break: break-word; overflow-wrap: anywhere; }

    /* Top Header */
    .inv-header { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; padding-bottom: 11px; border-bottom: 1.5px solid #cbd5e1; margin-bottom: 14px; }
    .brand-left { display: flex; align-items: flex-start; gap: 12px; min-width: 0; flex: 1; }
    .brand-text { min-width: 0; flex: 1; }
    .logo-wrap { width: 58px; height: 58px; border-radius: 50%; border: 1.5px solid #cbd5e1; display: flex; align-items: center; justify-content: center; overflow: hidden; flex-shrink: 0; background: #fff; }
    .logo-img { max-width: 54px; max-height: 54px; object-fit: contain; }
    .logo-fallback { font-weight: 900; font-size: 16px; color: #0f172a; letter-spacing: 0.04em; }
    .company-name { font-size: 15px; font-weight: 900; color: #0f172a; margin: 0; text-transform: uppercase; letter-spacing: 0.01em; line-height: 1.2; }
    .company-ar { font-size: 11px; font-weight: 700; color: #334155; direction: rtl; text-align: left; margin-top: 1px; }
    .company-meta { font-size: 8px; color: #475569; margin-top: 2px; line-height: 1.35; }

    .invoice-box { background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 6px; padding: 9px 13px; text-align: right; min-width: 192px; max-width: 230px; flex-shrink: 0; }
    .inv-heading { margin: 0; font-size: 10px; font-weight: 800; color: #1d4ed8; letter-spacing: 0.14em; text-transform: uppercase; }
    .inv-no { font-size: 15.5px; font-weight: 900; color: #0f172a; margin: 2px 0 3px; letter-spacing: 0.01em; word-break: break-all; }
    .inv-dates { font-size: 8px; color: #475569; line-height: 1.4; }
    .inv-po { font-size: 8px; font-weight: 700; color: #1e3a8a; margin-top: 3px; }

    /* Two-column Details Cards */
    .cards-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 14px; }
    .detail-card { background: #f8fafc; border: 1px solid #e2e8f0; border-top: 2px solid #cbd5e1; border-radius: 5px; padding: 9px 12px; min-width: 0; }
    .detail-title { font-size: 7.5px; font-weight: 800; text-transform: uppercase; color: #64748b; letter-spacing: 0.06em; margin-bottom: 5px; }
    .detail-primary { font-size: 10.5px; font-weight: 800; color: #0f172a; margin-bottom: 3px; line-height: 1.28; }
    .detail-line { font-size: 8.2px; color: #334155; margin-top: 1.5px; line-height: 1.35; }
    .detail-line strong { color: #0f172a; }

    /* INVOICE ITEMS & SERVICES Table */
    .items-head-row { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 4px; }
    .items-title { font-size: 8.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: #0f172a; }
    table.items-table { width: 100%; border-collapse: collapse; margin-bottom: 14px; table-layout: fixed; }
    table.items-table thead { display: table-header-group; }
    table.items-table thead th { background: #0f172a; color: #fff; font-size: 7.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; padding: 7px 8px; border: 1px solid #0f172a; text-align: left; }
    table.items-table thead th.col-unit, table.items-table tbody td.col-unit { text-align: center; width: 58px; }
    table.items-table thead th.col-qty, table.items-table tbody td.col-qty { text-align: right; width: 56px; font-variant-numeric: tabular-nums; }
    table.items-table thead th.col-rate, table.items-table tbody td.col-rate { text-align: right; width: 74px; font-variant-numeric: tabular-nums; }
    table.items-table thead th.col-amt, table.items-table tbody td.col-amt { text-align: right; width: 86px; font-variant-numeric: tabular-nums; }
    table.items-table thead th.col-code, table.items-table tbody td.col-code { width: 64px; color: #334155; }
    table.items-table tbody td { padding: 6.5px 8px; border: 1px solid #e2e8f0; border-bottom: 1px solid #cbd5e1; font-size: 8.3px; vertical-align: top; color: #0f172a; }
    table.items-table tbody tr:nth-child(even) td { background: #f8fafc; }
    table.items-table tr { page-break-inside: avoid; }

    /* Lower Two-Column: Bank + Financial Summary */
    .lower-grid { display: grid; grid-template-columns: 1.05fr 1fr; gap: 16px; align-items: start; page-break-inside: avoid; }
    .bank-card { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 5px; padding: 9px 12px; }
    .bank-title { font-size: 7.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: #334155; margin-bottom: 5px; }
    .bank-line { font-size: 8.2px; color: #334155; margin-top: 2px; line-height: 1.38; }
    .bank-line strong { color: #0f172a; }
    .remarks-block { display: flex; gap: 10px; margin-top: 9px; font-size: 8px; color: #334155; line-height: 1.35; }
    .remarks-label { font-weight: 800; color: #0f172a; flex-shrink: 0; }

    .summary-card { border: 1px solid #cbd5e1; border-radius: 5px; padding: 10px 13px; background: #fff; }
    .sum-title { font-size: 7.8px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: #0f172a; margin-bottom: 7px; }
    .sum-row { display: flex; justify-content: space-between; align-items: baseline; padding: 3.5px 0; font-size: 8.6px; color: #334155; font-variant-numeric: tabular-nums; }
    .sum-row strong { color: #0f172a; }
    .sum-divider { border-top: 1.5px solid #0f172a; margin: 7px 0 6px; }
    .sum-total-row { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
    .sum-total-label { font-size: 9.5px; font-weight: 800; text-transform: uppercase; color: #0f172a; }
    .sum-total-amount { font-size: 15px; font-weight: 900; color: #047857; font-variant-numeric: tabular-nums; }
    .words-block { margin-top: 9px; font-size: 8px; color: #475569; }
    .words-label { font-size: 7px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; }
    .words-val { font-size: 8.4px; font-weight: 700; font-style: italic; color: #0f172a; margin-top: 2px; line-height: 1.35; }

    /* Bottom 3-Column Sign-Off & Stamp */
    .spacer { flex: 1; min-height: 16px; }
    .sig-section { display: grid; grid-template-columns: 1fr 126px 1fr; gap: 14px; align-items: center; padding-top: 12px; border-top: 1px solid #cbd5e1; page-break-inside: avoid; }
    .sig-col { text-align: center; min-width: 0; }
    .stamp-col { text-align: center; }
    .sig-org { font-size: 8.6px; font-weight: 800; text-transform: uppercase; color: #0f172a; letter-spacing: 0.02em; }
    .sig-accent { font-size: 8px; font-weight: 700; color: #1d4ed8; margin-top: 2px; }
    .sig-space { height: 50px; display: flex; align-items: flex-end; justify-content: center; }
    .sig-img { max-height: 46px; max-width: 150px; object-fit: contain; margin-bottom: 2px; }
    .sig-role { font-size: 7.5px; color: #64748b; border-top: 1px solid #cbd5e1; display: inline-block; padding: 3px 18px 0; }

    .stamp-img { width: 106px; height: 106px; object-fit: contain; margin: 0 auto; display: block; }
    .stamp-ring { width: 106px; height: 106px; border: 2px dashed #1e3a8a; border-radius: 50%; margin: 0 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 9px; color: #1e3a8a; }
    .stamp-inner { width: 88px; height: 88px; border: 1px solid #94a3b8; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 6px; }
    .stamp-name { font-size: 6.3px; font-weight: 800; text-transform: uppercase; line-height: 1.15; color: #1e3a8a; word-break: break-word; }
    .stamp-label { font-size: 6.8px; font-weight: 700; color: #64748b; margin-top: 4px; text-transform: uppercase; letter-spacing: 0.06em; }
    .stamp-cr { font-size: 6px; color: #475569; margin-top: 2px; font-family: ui-monospace, SFMono-Regular, monospace; }
    .stamp-draft-note { font-size: 7px; color: #94a3b8; font-style: italic; border: 1px dashed #cbd5e1; border-radius: 6px; padding: 10px 6px; }

    .page-footer { text-align: center; font-size: 7.3px; color: #64748b; margin-top: 10px; }

    /* Landscape Annexure */
    .annex-header { display: flex; justify-content: space-between; align-items: flex-end; gap: 12px; border-bottom: 2px solid #0f172a; padding-bottom: 5px; margin-bottom: 6px; }
    table.annex-table { width: 100%; border-collapse: collapse; }
    table.annex-table thead { display: table-header-group; }
    table.annex-table th, table.annex-table td { border: 1px solid #94a3b8; padding: 2.6px 3.2px; font-size: 7.1px; line-height: 1.24; }
    table.annex-table thead th { background: #0f172a; color: #fff; font-weight: 700; font-size: 6.6px; text-transform: uppercase; }
    table.annex-table tbody tr:nth-child(even) td { background: #f8fafc; }
    table.annex-table tfoot td { background: #e2e8f0; font-weight: 800; border-top: 2px solid #0f172a; font-size: 7.3px; }
    table.annex-table tr { page-break-inside: avoid; }
    .recon-strip { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-top: 7px; padding: 5px 8px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px; font-size: 7.4px; }
`;

export function generateMonthlyInvoiceHTML(
  invoice: MonthlyInvoiceRecord,
  company: CompanyProfile
): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>INVOICE_${esc(invoice.invoiceNo)}</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>
${buildSingleInvoiceSections(invoice, company)}
</body>
</html>`;
}

export function generateBatchMonthlyInvoicesHTML(
  invoices: MonthlyInvoiceRecord[],
  company: CompanyProfile
): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>INVOICES_BATCH_${invoices.length}</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>
${invoices.map(inv => buildSingleInvoiceSections(inv, company)).join('\n')}
</body>
</html>`;
}

export function printMonthlyInvoicePDF(
  invoice: MonthlyInvoiceRecord,
  company: CompanyProfile,
  options?: { onError?: (err: unknown) => void }
): boolean {
  try {
    const html = generateMonthlyInvoiceHTML(invoice, company);
    return printHtmlViaIframe(html, `monthly-invoice-print-${invoice.invoiceNo}`, options);
  } catch (err) {
    options?.onError?.(err);
    return false;
  }
}

export function printBatchMonthlyInvoicesPDF(
  invoices: MonthlyInvoiceRecord[],
  company: CompanyProfile,
  options?: { onError?: (err: unknown) => void }
): boolean {
  if (!invoices.length) return false;
  try {
    const html = generateBatchMonthlyInvoicesHTML(invoices, company);
    return printHtmlViaIframe(html, `monthly-invoices-batch-${Date.now()}`, options);
  } catch (err) {
    options?.onError?.(err);
    return false;
  }
}
