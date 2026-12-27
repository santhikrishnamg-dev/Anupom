/**
 * Pure engine for Task A: Supplier Register AP Linkage, Ageing & Statement of Account.
 * Combines Vendor master (incl. opening balance), AccVendorProfile, AccApBill, and AccApPayment.
 * Currency: QAR | Precision: 2 decimals
 */
import type { Vendor } from '../types';
import type { AccApBill, AccApPayment, AccVendorProfile } from '../services/accounting/accountingTypes';
import { diffDaysISO, formatQAR, roundQAR, sanitizeCsvCell } from './qatarDateMoney';

export interface SupplierAgeingBuckets {
  vendor: Vendor;
  profile?: AccVendorProfile;
  openingBalanceQAR: number;
  current: number;
  d1_30: number;
  d31_60: number;
  d61_90: number;
  d90Plus: number;
  totalOpenPayableQAR: number;
  unallocatedAdvancesQAR: number;
  netPayableQAR: number;
  openBillCount: number;
}

export interface SupplierStatementLine {
  id: string;
  date: string;
  docNo: string;
  type: 'Opening Balance' | 'Purchase Bill' | 'Debit Note' | 'Payment' | 'Advance';
  reference: string;
  description: string;
  debitQAR: number; // Reduces payable (payments, debit notes)
  creditQAR: number; // Increases payable (opening balance, bills)
  runningBalanceQAR: number;
}

export interface SupplierStatementResult {
  vendor: Vendor;
  fromDate: string;
  toDate: string;
  openingBalanceQAR: number;
  totalDebitQAR: number;
  totalCreditQAR: number;
  closingBalanceQAR: number;
  entries: SupplierStatementLine[];
  ageing: SupplierAgeingBuckets;
}

function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function computeSupplierAgeingBuckets(params: {
  vendors: Vendor[];
  profiles: AccVendorProfile[];
  bills: AccApBill[];
  payments: AccApPayment[];
  asOfDate: string;
}): {
  rows: SupplierAgeingBuckets[];
  totals: {
    openingBalanceQAR: number;
    current: number;
    d1_30: number;
    d31_60: number;
    d61_90: number;
    d90Plus: number;
    totalOpenPayableQAR: number;
    unallocatedAdvancesQAR: number;
    netPayableQAR: number;
  };
} {
  const { vendors, profiles, bills, payments, asOfDate } = params;
  const profileMap = new Map(profiles.map(p => [p.vendorId, p]));

  const rows: SupplierAgeingBuckets[] = vendors.map(vendor => {
    const profile = profileMap.get(vendor.id);
    const openingBal = roundQAR(Number(vendor.openingBalanceQAR || 0));
    const openingDate = vendor.openingBalanceDate || '1900-01-01';

    let current = 0;
    let d1_30 = 0;
    let d31_60 = 0;
    let d61_90 = 0;
    let d90Plus = 0;
    let openBillCount = 0;

    // Include opening balance in ageing bucket if dated on or before asOfDate
    if (Math.abs(openingBal) >= 0.005 && openingDate <= asOfDate) {
      const ageDays = openingDate === '1900-01-01' ? 0 : diffDaysISO(openingDate, asOfDate) ?? 0;
      if (ageDays <= 0) current = roundQAR(current + openingBal);
      else if (ageDays <= 30) d1_30 = roundQAR(d1_30 + openingBal);
      else if (ageDays <= 60) d31_60 = roundQAR(d31_60 + openingBal);
      else if (ageDays <= 90) d61_90 = roundQAR(d61_90 + openingBal);
      else d90Plus = roundQAR(d90Plus + openingBal);
    }

    bills
      .filter(b => b.vendorId === vendor.id && b.status !== 'Reversed' && b.billDate <= asOfDate)
      .forEach(bill => {
        const bal = roundQAR(Number(bill.balancePayableQAR || 0));
        if (Math.abs(bal) < 0.005) return;
        if (bill.kind === 'DebitNote') {
          current = roundQAR(current + bal);
          return;
        }
        openBillCount += 1;
        const overdueDays = diffDaysISO(bill.dueDate, asOfDate) ?? 0;
        if (overdueDays <= 0) current = roundQAR(current + bal);
        else if (overdueDays <= 30) d1_30 = roundQAR(d1_30 + bal);
        else if (overdueDays <= 60) d31_60 = roundQAR(d31_60 + bal);
        else if (overdueDays <= 90) d61_90 = roundQAR(d61_90 + bal);
        else d90Plus = roundQAR(d90Plus + bal);
      });

    const unallocatedAdvancesQAR = roundQAR(
      payments
        .filter(p => p.vendorId === vendor.id && p.status === 'Posted' && p.paymentDate <= asOfDate)
        .reduce((sum, p) => sum + Number(p.unallocatedAmountQAR || 0), 0)
    );

    const totalOpenPayableQAR = roundQAR(current + d1_30 + d31_60 + d61_90 + d90Plus);
    return {
      vendor,
      profile,
      openingBalanceQAR: openingBal,
      current,
      d1_30,
      d31_60,
      d61_90,
      d90Plus,
      totalOpenPayableQAR,
      unallocatedAdvancesQAR,
      netPayableQAR: roundQAR(totalOpenPayableQAR - unallocatedAdvancesQAR),
      openBillCount,
    };
  });

  const totals = rows.reduce(
    (acc, r) => ({
      openingBalanceQAR: roundQAR(acc.openingBalanceQAR + r.openingBalanceQAR),
      current: roundQAR(acc.current + r.current),
      d1_30: roundQAR(acc.d1_30 + r.d1_30),
      d31_60: roundQAR(acc.d31_60 + r.d31_60),
      d61_90: roundQAR(acc.d61_90 + r.d61_90),
      d90Plus: roundQAR(acc.d90Plus + r.d90Plus),
      totalOpenPayableQAR: roundQAR(acc.totalOpenPayableQAR + r.totalOpenPayableQAR),
      unallocatedAdvancesQAR: roundQAR(acc.unallocatedAdvancesQAR + r.unallocatedAdvancesQAR),
      netPayableQAR: roundQAR(acc.netPayableQAR + r.netPayableQAR),
    }),
    {
      openingBalanceQAR: 0,
      current: 0,
      d1_30: 0,
      d31_60: 0,
      d61_90: 0,
      d90Plus: 0,
      totalOpenPayableQAR: 0,
      unallocatedAdvancesQAR: 0,
      netPayableQAR: 0,
    }
  );

  return { rows, totals };
}

export function buildSupplierStatementOfAccount(params: {
  vendor: Vendor;
  profile?: AccVendorProfile;
  bills: AccApBill[];
  payments: AccApPayment[];
  fromDate: string;
  toDate: string;
}): SupplierStatementResult {
  const { vendor, profile, bills, payments, fromDate, toDate } = params;
  const raw: Array<Omit<SupplierStatementLine, 'runningBalanceQAR'>> = [];

  const vendorOpening = roundQAR(Number(vendor.openingBalanceQAR || 0));
  const openingDate = vendor.openingBalanceDate || '';

  let carriedOpeningQAR = 0;

  if (Math.abs(vendorOpening) >= 0.005) {
    if (!openingDate || (fromDate && openingDate < fromDate)) {
      carriedOpeningQAR = roundQAR(carriedOpeningQAR + vendorOpening);
    } else if (!toDate || openingDate <= toDate) {
      raw.push({
        id: `open-${vendor.id}`,
        date: openingDate,
        docNo: 'OPEN-BAL',
        type: 'Opening Balance',
        reference: 'Master Opening',
        description: 'Supplier opening balance brought into register',
        debitQAR: vendorOpening < 0 ? roundQAR(Math.abs(vendorOpening)) : 0,
        creditQAR: vendorOpening > 0 ? vendorOpening : 0,
      });
    }
  }

  bills
    .filter(b => b.vendorId === vendor.id && b.status !== 'Reversed')
    .forEach(bill => {
      raw.push({
        id: bill.id,
        date: bill.billDate,
        docNo: bill.docNo,
        type: bill.kind === 'Bill' ? 'Purchase Bill' : 'Debit Note',
        reference: bill.supplierInvoiceNo,
        description:
          bill.kind === 'Bill'
            ? `${bill.poNumber ? `LPO ${bill.poNumber} • ` : ''}Net Payable${bill.retentionAmountQAR > 0 ? ` (excl. Ret QAR ${bill.retentionAmountQAR.toFixed(2)})` : ''}`
            : bill.linkedDebitForDocNo
              ? `Debit Note against ${bill.linkedDebitForDocNo}`
              : 'Supplier Debit Note',
        debitQAR: bill.kind === 'DebitNote' ? roundQAR(bill.netPayableQAR) : 0,
        creditQAR: bill.kind === 'Bill' ? roundQAR(bill.netPayableQAR) : 0,
      });
    });

  payments
    .filter(p => p.vendorId === vendor.id && p.status === 'Posted' && p.paymentKind !== 'RetentionRelease')
    .forEach(p => {
      raw.push({
        id: p.id,
        date: p.paymentDate,
        docNo: p.docNo,
        type: p.paymentKind === 'AdvancePayment' ? 'Advance' : 'Payment',
        reference: p.chequeNo || p.referenceNo || '—',
        description:
          p.whtAmountQAR > 0
            ? `${p.paymentMethod} settlement incl. WHT QAR ${p.whtAmountQAR.toFixed(2)} (${p.whtRatePct}%)`
            : `${p.paymentMethod}${p.notes ? ` — ${p.notes}` : ' supplier payment'}`,
        debitQAR: roundQAR(p.grossAmountQAR),
        creditQAR: 0,
      });
    });

  raw.sort((a, b) => a.date.localeCompare(b.date) || a.docNo.localeCompare(b.docNo));

  let totalDebitQAR = 0;
  let totalCreditQAR = 0;
  const entries: SupplierStatementLine[] = [];

  for (const item of raw) {
    if (fromDate && item.date < fromDate) {
      carriedOpeningQAR = roundQAR(carriedOpeningQAR + item.creditQAR - item.debitQAR);
    } else if (!toDate || item.date <= toDate) {
      totalDebitQAR = roundQAR(totalDebitQAR + item.debitQAR);
      totalCreditQAR = roundQAR(totalCreditQAR + item.creditQAR);
      entries.push({ ...item, runningBalanceQAR: 0 });
    }
  }

  let running = carriedOpeningQAR;
  for (const entry of entries) {
    running = roundQAR(running + entry.creditQAR - entry.debitQAR);
    entry.runningBalanceQAR = running;
  }

  const ageingRes = computeSupplierAgeingBuckets({
    vendors: [vendor],
    profiles: profile ? [profile] : [],
    bills,
    payments,
    asOfDate: toDate || fromDate,
  });

  return {
    vendor,
    fromDate,
    toDate,
    openingBalanceQAR: carriedOpeningQAR,
    totalDebitQAR,
    totalCreditQAR,
    closingBalanceQAR: running,
    entries,
    ageing: ageingRes.rows[0],
  };
}

export function supplierStatementToCsv(statement: SupplierStatementResult): string {
  const headers = ['Date', 'Doc No', 'Type', 'Reference', 'Description', 'Debit (QAR)', 'Credit (QAR)', 'Balance (QAR)'];
  const rows: Array<Array<string | number>> = [
    [statement.fromDate, 'OPEN', 'Opening Balance', '', 'Balance brought forward', '', '', statement.openingBalanceQAR.toFixed(2)],
    ...statement.entries.map(e => [
      e.date,
      e.docNo,
      e.type,
      e.reference,
      e.description,
      e.debitQAR ? e.debitQAR.toFixed(2) : '',
      e.creditQAR ? e.creditQAR.toFixed(2) : '',
      e.runningBalanceQAR.toFixed(2),
    ]),
    [statement.toDate, 'CLOSE', 'Closing Balance', '', '', statement.totalDebitQAR.toFixed(2), statement.totalCreditQAR.toFixed(2), statement.closingBalanceQAR.toFixed(2)],
  ];
  return '\uFEFF' + [headers, ...rows].map(r => r.map(c => sanitizeCsvCell(c)).join(',')).join('\r\n');
}

export function buildSupplierStatementPrintHtml(statement: SupplierStatementResult, companyName: string): string {
  const v = statement.vendor;
  const rowsHtml = statement.entries
    .map(
      e => `
      <tr>
        <td>${escapeHtml(e.date)}</td>
        <td class="mono">${escapeHtml(e.docNo)}</td>
        <td>${escapeHtml(e.type)}</td>
        <td>${escapeHtml(e.reference)}</td>
        <td>${escapeHtml(e.description)}</td>
        <td class="num">${e.debitQAR ? e.debitQAR.toFixed(2) : '—'}</td>
        <td class="num">${e.creditQAR ? e.creditQAR.toFixed(2) : '—'}</td>
        <td class="num bold">${e.runningBalanceQAR.toFixed(2)}</td>
      </tr>`
    )
    .join('');

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Supplier Statement — ${escapeHtml(v.name)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    body { font-family: Arial, sans-serif; font-size: 11px; color: #0f172a; margin: 0; }
    h1 { font-size: 18px; margin: 0 0 2px; }
    .sub { color: #475569; font-size: 11px; margin-bottom: 12px; }
    .hdr { display: flex; justify-content: space-between; border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 12px; }
    .grid { display: grid; grid-template-columns: repeat(5, 1fr); gap: 8px; margin: 12px 0; }
    .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px; background: #f8fafc; }
    .box .lbl { font-size: 9px; color: #64748b; text-transform: uppercase; }
    .box .val { font-size: 12px; font-weight: bold; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th { background: #0f172a; color: #fff; padding: 6px 8px; text-align: left; font-size: 10px; }
    td { padding: 5px 8px; border-bottom: 1px solid #e2e8f0; vertical-align: top; word-break: break-word; }
    .num { text-align: right; font-family: monospace; white-space: nowrap; }
    .mono { font-family: monospace; }
    .bold { font-weight: bold; }
    tfoot td { font-weight: bold; background: #f1f5f9; border-top: 2px solid #0f172a; }
  </style></head><body>
    <div class="hdr">
      <div>
        <h1>${escapeHtml(companyName || 'Company')}</h1>
        <div class="sub">Supplier Statement of Account (QAR)</div>
      </div>
      <div style="text-align:right">
        <div class="bold">${escapeHtml(v.code)} — ${escapeHtml(v.name)}</div>
        <div class="sub">CR: ${escapeHtml(v.crNumber || '—')} | Terms: ${escapeHtml(v.paymentTerms || '—')}</div>
        <div class="sub">Period: ${escapeHtml(statement.fromDate)} to ${escapeHtml(statement.toDate)}</div>
      </div>
    </div>
    <div class="grid">
      <div class="box"><div class="lbl">Current</div><div class="val">${formatQAR(statement.ageing.current)}</div></div>
      <div class="box"><div class="lbl">1–30 Days</div><div class="val">${formatQAR(statement.ageing.d1_30)}</div></div>
      <div class="box"><div class="lbl">31–60 Days</div><div class="val">${formatQAR(statement.ageing.d31_60)}</div></div>
      <div class="box"><div class="lbl">61–90 Days</div><div class="val">${formatQAR(statement.ageing.d61_90)}</div></div>
      <div class="box"><div class="lbl">90+ Days</div><div class="val">${formatQAR(statement.ageing.d90Plus)}</div></div>
    </div>
    <table>
      <thead><tr><th>Date</th><th>Doc No</th><th>Type</th><th>Reference</th><th>Description</th><th class="num">Debit</th><th class="num">Credit</th><th class="num">Balance</th></tr></thead>
      <tbody>
        <tr>
          <td>${escapeHtml(statement.fromDate)}</td><td class="mono">OPEN</td><td>Opening Balance</td><td>—</td><td>Balance brought forward</td>
          <td class="num">—</td><td class="num">—</td><td class="num bold">${statement.openingBalanceQAR.toFixed(2)}</td>
        </tr>
        ${rowsHtml}
      </tbody>
      <tfoot>
        <tr>
          <td colspan="5">Closing Balance Payable (QAR)</td>
          <td class="num">${statement.totalDebitQAR.toFixed(2)}</td>
          <td class="num">${statement.totalCreditQAR.toFixed(2)}</td>
          <td class="num">${statement.closingBalanceQAR.toFixed(2)}</td>
        </tr>
      </tfoot>
    </table>
  </body></html>`;
}
