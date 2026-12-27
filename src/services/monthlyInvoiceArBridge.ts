/**
 * Accounts Receivable bridge for Monthly Invoices (Prompt 5).
 * - Posts issued Monthly Invoices via createAndPostArInvoice (NO VAT line).
 * - Reverses AR journal via reversePostedJournal on cancellation.
 * - Posts Credit Notes via createAndPostArInvoice with kind: 'CreditNote'.
 * - Links/reuses AccCustomer without creating duplicates.
 */
import { collection, doc, getDoc, getDocs, limit, query } from 'firebase/firestore';
import { auth, db, isFirestoreQuotaExhausted } from '../firebase';
import type {
  AccAccount,
  AccActor,
  AccArInvoice,
  AccCustomer,
  AccFiscalYear,
  AccPeriod,
  AccSettings,
} from './accounting/accountingTypes';
import {
  createAndPostArInvoice,
  fetchArCustomers,
  fetchArInvoices,
  findMatchingPeriod,
} from './accounting/arService';
import { reversePostedJournal } from './accounting/postingEngine';
import type {
  ClientRecord,
  MonthlyInvoiceCreditNoteRecord,
  MonthlyInvoiceRecord,
} from '../types/operationsTypes';
import { linkOrCreateAccCustomerForClient } from './manpowerOperationsService';
import { roundMoney2 } from '../utils/clientRegisterUtils';

interface AccountingRuntimeContext {
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  settings: AccSettings;
  customers: AccCustomer[];
  arInvoices: AccArInvoice[];
}

async function loadAccountingRuntimeContext(): Promise<AccountingRuntimeContext> {
  if (!auth.currentUser || isFirestoreQuotaExhausted()) {
    throw new Error('Sign in with an active Firestore connection to post to Accounts Receivable.');
  }
  const [accSnap, fySnap, perSnap, settingsSnap, customers, arInvoices] = await Promise.all([
    getDocs(query(collection(db, 'acc_accounts'), limit(500))),
    getDocs(query(collection(db, 'acc_fiscal_years'), limit(50))),
    getDocs(query(collection(db, 'acc_periods'), limit(300))),
    getDoc(doc(db, 'acc_settings', 'default')),
    fetchArCustomers(),
    fetchArInvoices(),
  ]);

  const accounts = accSnap.docs.map(d => d.data() as AccAccount);
  const fiscalYears = fySnap.docs.map(d => d.data() as AccFiscalYear);
  const periods = perSnap.docs.map(d => d.data() as AccPeriod);
  const settings = settingsSnap.exists() ? (settingsSnap.data() as AccSettings) : null;

  if (!settings) {
    throw new Error('Accounting settings (acc_settings/default) are not initialized yet. Open Finance & Accounting setup first.');
  }
  return { accounts, fiscalYears, periods, settings, customers, arInvoices };
}

function resolveManpowerRevenueAccount(accounts: AccAccount[]): AccAccount {
  const postingRev = accounts.filter(
    a => a.active && a.level === 'Posting' && a.type === 'Revenue'
  );
  if (postingRev.length === 0) {
    throw new Error('No active Posting Revenue account found in the Chart of Accounts.');
  }
  const preferred = postingRev.find(a =>
    /manpower|contract|service|supply|operations/i.test(a.nameEn || '')
  );
  return preferred || postingRev[0];
}

function resolveReceivableAccountId(accounts: AccAccount[], settings: AccSettings): string {
  const arAccId = (settings as any).arControlAccountId || (settings as any).tradeReceivablesAccountId;
  if (arAccId && accounts.some(a => a.id === arAccId && a.active)) {
    return arAccId;
  }
  const found = accounts.find(
    a => a.active && a.level === 'Posting' && /receivable/i.test(a.nameEn || '')
  );
  return found?.id || 'acc_1122';
}

export async function postMonthlyInvoiceToAr(params: {
  invoice: MonthlyInvoiceRecord;
  client: ClientRecord;
  actor: AccActor;
}): Promise<{ arInvoice: AccArInvoice; customer: AccCustomer }> {
  const ctx = await loadAccountingRuntimeContext();
  const revAcc = resolveManpowerRevenueAccount(ctx.accounts);
  const receivableAccountId = resolveReceivableAccountId(ctx.accounts, ctx.settings);

  const { customer } = await linkOrCreateAccCustomerForClient(
    params.client,
    ctx.customers,
    params.actor.userName,
    receivableAccountId
  );

  const matched = findMatchingPeriod(params.invoice.invoiceDate, ctx.periods, ctx.fiscalYears);
  if (!matched || !matched.fiscalYear || !matched.period) {
    throw new Error(
      `No open fiscal period found for invoice date ${params.invoice.invoiceDate}. Open the period in Accounting first.`
    );
  }
  const { fiscalYear, period } = matched;

  // Group AR revenue lines by billing designation (NO VAT line)
  const arLines = (params.invoice.designationSubtotals || [])
    .filter(d => d.amountQAR > 0)
    .map(d => ({
      description: `${params.invoice.invoiceNo} — Manpower Supply (${d.billingDesignation}, ${d.totalHours.toFixed(2)} hrs, ${params.invoice.periodLabel})`,
      revenueAccountId: revAcc.id,
      costCentre: params.invoice.siteFilterName || 'General Site',
      quantity: 1,
      unitPriceForeign: roundMoney2(d.amountQAR),
    }));

  if (params.invoice.adjustmentsNetQAR !== 0) {
    if (params.invoice.adjustmentsNetQAR > 0) {
      arLines.push({
        description: `${params.invoice.invoiceNo} — Manual Invoice Additions (${params.invoice.periodLabel})`,
        revenueAccountId: revAcc.id,
        costCentre: params.invoice.siteFilterName || 'General Site',
        quantity: 1,
        unitPriceForeign: roundMoney2(params.invoice.adjustmentsNetQAR),
      });
    } else if (arLines.length > 0) {
      // Absorb net negative manual adjustment proportionally into the last line so gross equals invoice.grossTotalQAR
      const last = arLines[arLines.length - 1];
      last.unitPriceForeign = Math.max(0.01, roundMoney2(last.unitPriceForeign + params.invoice.adjustmentsNetQAR));
    }
  }

  const arInvoice = await createAndPostArInvoice({
    kind: 'Invoice',
    customer,
    fiscalYear,
    period,
    invoiceDate: params.invoice.invoiceDate,
    dueDate: params.invoice.dueDate,
    currency: 'QAR',
    exchangeRate: 1,
    advanceDeductionQAR: roundMoney2(params.invoice.advanceDeductionQAR || 0),
    retentionAmountQAR: roundMoney2(params.invoice.retentionDeductionQAR || 0),
    notes: [
      `Source: Monthly Invoice ${params.invoice.invoiceNo}`,
      params.invoice.clientPoRef ? `Client PO: ${params.invoice.clientPoRef}` : '',
      `Period: ${params.invoice.periodLabel}`,
    ]
      .filter(Boolean)
      .join(' | '),
    lines: arLines,
    accounts: ctx.accounts,
    settings: ctx.settings,
    actor: params.actor,
  });

  return { arInvoice, customer };
}

export async function reverseMonthlyInvoiceInAr(params: {
  invoice: MonthlyInvoiceRecord;
  reason: string;
  actor: AccActor;
}): Promise<{ reversalJournalId: string; reversalDocNo: string }> {
  if (!params.invoice.arJournalId) {
    throw new Error('This invoice does not have a linked AR journal to reverse.');
  }
  const today = new Date().toISOString().slice(0, 10);
  const res = await reversePostedJournal({
    journalId: params.invoice.arJournalId,
    reversalDate: today,
    reason: `Cancelled Monthly Invoice ${params.invoice.invoiceNo}: ${params.reason}`,
    actor: params.actor,
  });
  return {
    reversalJournalId: res.reversalJournal.id,
    reversalDocNo: res.reversalJournal.docNo,
  };
}

export async function postMonthlyInvoiceCreditNoteToAr(params: {
  creditNote: MonthlyInvoiceCreditNoteRecord;
  invoice: MonthlyInvoiceRecord;
  client: ClientRecord;
  actor: AccActor;
}): Promise<{ arCreditNote: AccArInvoice }> {
  const ctx = await loadAccountingRuntimeContext();
  const revAcc = resolveManpowerRevenueAccount(ctx.accounts);
  const receivableAccountId = resolveReceivableAccountId(ctx.accounts, ctx.settings);

  const { customer } = await linkOrCreateAccCustomerForClient(
    params.client,
    ctx.customers,
    params.actor.userName,
    receivableAccountId
  );

  const matched = findMatchingPeriod(params.creditNote.creditDate, ctx.periods, ctx.fiscalYears);
  if (!matched || !matched.fiscalYear || !matched.period) {
    throw new Error(`No open fiscal period found for credit note date ${params.creditNote.creditDate}.`);
  }
  const { fiscalYear, period } = matched;

  const linkedAr = params.invoice.arInvoiceId
    ? ctx.arInvoices.find(i => i.id === params.invoice.arInvoiceId) || null
    : null;

  const arCreditNote = await createAndPostArInvoice({
    kind: 'CreditNote',
    customer,
    fiscalYear,
    period,
    invoiceDate: params.creditNote.creditDate,
    dueDate: params.creditNote.creditDate,
    currency: 'QAR',
    exchangeRate: 1,
    advanceDeductionQAR: 0,
    retentionAmountQAR: 0,
    linkedCreditForInvoice: linkedAr,
    notes: `Credit Note ${params.creditNote.creditNoteNo} against ${params.invoice.invoiceNo}: ${params.creditNote.reason}`,
    lines: [
      {
        description: `${params.creditNote.creditNoteNo} — ${params.creditNote.reason}`,
        revenueAccountId: revAcc.id,
        costCentre: params.invoice.siteFilterName || 'General Site',
        quantity: 1,
        unitPriceForeign: roundMoney2(params.creditNote.amountQAR),
      },
    ],
    accounts: ctx.accounts,
    settings: ctx.settings,
    actor: params.actor,
  });

  return { arCreditNote };
}
