import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMonthlyInvoiceHTML } from './monthlyInvoicePrintUtils';
import type { CompanyProfile } from '../types';
import type { MonthlyInvoiceRecord } from '../types/operationsTypes';

const company: CompanyProfile = {
  id: 'comp-1',
  name: 'Anupom Trading & Contracting Company',
  nameArabic: 'أنوبوم للتجارة والمقاولات',
  crNumber: '123456',
  taxNumber: '',
  address: 'Doha, Qatar',
  city: 'Doha',
  country: 'Qatar',
  phone: '+97444001122',
  email: 'accounts@example.com',
  website: '',
  pobox: '9999',
  iban: 'QA00TEST000000000000000000123',
  costCenters: [],
} as unknown as CompanyProfile;

function makeInvoice(overrides: Partial<MonthlyInvoiceRecord> = {}): MonthlyInvoiceRecord {
  return {
    id: 'inv-1',
    invoiceNo: 'ATC-INV-202612-0001',
    clientId: 'cl-1',
    clientName: 'Client-1 <Alpha>',
    clientCode: 'ATC-CL-001',
    clientCrNumber: '77777',
    clientAddress: 'Lusail, Qatar',
    clientContactPerson: 'Tariq Hassan',
    periodKey: '2026-12',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    periodLabel: '1 Dec 2026 to 31 Dec 2026',
    invoiceDate: '2026-12-31',
    dueDate: '2027-01-30',
    paymentTermsDays: 30,
    clientPoRef: 'PO-2026-88',
    lines: [
      {
        id: 'ln-1',
        employeeId: 'e1',
        empNo: '2006',
        employeeName: 'NARESH ADHIKARI',
        qid: '29500000001',
        billingDesignation: 'MASON',
        siteId: 's1',
        siteName: 'Lusail Site',
        normalHours: 160,
        normalRateQAR: 20,
        normalAmountQAR: 3200,
        normalOtHours: 10,
        normalOtRateQAR: 25,
        normalOtAmountQAR: 250,
        nightOtHours: 0,
        nightOtRateQAR: 0,
        nightOtAmountQAR: 0,
        fridayOtHours: 0,
        fridayOtRateQAR: 30,
        fridayOtAmountQAR: 0,
        holidayOtHours: 0,
        holidayOtRateQAR: 30,
        holidayOtAmountQAR: 0,
        totalHours: 170,
        lineTotalQAR: 3450,
        sourceRefs: [],
        estimatedWageCostQAR: 2000,
      },
    ],
    siteSubtotals: [
      { siteId: 's1', siteName: 'Lusail Site', totalHours: 170, amountQAR: 3450 },
    ],
    designationSubtotals: [
      {
        billingDesignation: 'MASON',
        employeeCount: 1,
        normalHours: 160,
        normalOtHours: 10,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
        totalHours: 170,
        amountQAR: 3450,
      },
    ],
    manualAdjustments: [],
    subtotalLinesQAR: 3450,
    adjustmentsNetQAR: 0,
    grossTotalQAR: 3450,
    retentionDeductionQAR: 0,
    advanceDeductionQAR: 0,
    netReceivableQAR: 3450,
    amountPaidQAR: 0,
    creditedAmountQAR: 0,
    balanceDueQAR: 3450,
    status: 'Issued',
    auditLog: [],
    createdAt: '2026-12-31T00:00:00Z',
    createdBy: 'Finance Officer',
    issuedBy: 'GM',
    updatedAt: '2026-12-31T00:00:00Z',
    updatedBy: 'GM',
    ...overrides,
  } as MonthlyInvoiceRecord;
}

test('renders reference-style A4 Portrait INVOICE using strictly real app data, itemized rows, no VAT, and Landscape Annexure', () => {
  const html = generateMonthlyInvoiceHTML(makeInvoice(), company);
  assert.match(html, /@page\s*\{\s*size:\s*A4 portrait;/);
  assert.match(html, /@page annex\s*\{\s*size:\s*A4 landscape;/);
  assert.match(html, /<h2 class="inv-heading">INVOICE<\/h2>/);
  assert.match(html, /ATC-INV-202612-0001/);
  assert.match(html, /Client \/ Employer Details/);
  assert.match(html, /Project &amp; Invoice Details/);
  assert.match(html, /Client-1 &lt;Alpha&gt;/);
  assert.match(html, /PO Ref: PO-2026-88/);
  assert.match(html, /ITEM-01/);
  assert.match(html, /Supply of MASON — Normal Hours/);
  assert.match(html, /ITEM-02/);
  assert.match(html, /Normal Overtime charges for MASON/);
  assert.match(html, /3,200\.00/);
  assert.match(html, /250\.00/);
  assert.match(html, /Remittance \/ Bank Instructions/);
  assert.match(html, /QA00TEST000000000000000000123/);
  assert.match(html, /Invoice Financial Summary/);
  assert.match(html, /Total Amount Due/);
  assert.match(html, /3,450\.00/);
  assert.match(html, /Amount in Words:/);
  assert.match(html, /Company Stamp/);
  assert.match(html, /Received &amp; Approved By/);
  assert.match(html, /ANNEXURE TOTAL \(1 Employee\(s\)\)/);

  // Strict real-data & no-VAT checks
  assert.doesNotMatch(html, /\bVAT\b/i);
  assert.doesNotMatch(html, /AL JAMEH|INECO|INV-1126-1004|QIBKQAQA|Renju|251600927|184143/i);
  assert.doesNotMatch(html, /SWIFT:/); // omitted when blank
});

test('splits mid-month rate revisions into distinct ITEM rows, includes adjustments, Night OT, and Balance Due', () => {
  const baseLine = makeInvoice().lines[0];
  const inv = makeInvoice({
    lines: [
      { ...baseLine, id: 'ln-a', normalHours: 80, normalRateQAR: 20, normalAmountQAR: 1600, nightOtHours: 4, nightOtRateQAR: 25, nightOtAmountQAR: 100, lineTotalQAR: 1700 },
      { ...baseLine, id: 'ln-b', normalHours: 80, normalRateQAR: 22, normalAmountQAR: 1760, normalOtHours: 0, normalOtAmountQAR: 0, nightOtHours: 0, nightOtAmountQAR: 0, lineTotalQAR: 1760 },
    ],
    manualAdjustments: [
      { id: 'adj-1', type: 'Deduction', description: 'Penalty', reason: 'Late mobilization', amountQAR: 100 },
    ],
    grossTotalQAR: 3360,
    netReceivableQAR: 3360,
    amountPaidQAR: 1000,
    balanceDueQAR: 2360,
  });
  const html = generateMonthlyInvoiceHTML(inv, company);
  assert.match(html, /ITEM-01/);
  assert.match(html, /1,600\.00/);
  assert.match(html, /1,760\.00/);
  assert.match(html, /Night Overtime charges for MASON/);
  assert.match(html, /ADJ-01/);
  assert.match(html, /Penalty/);
  assert.match(html, /Less: Amount Received/);
  assert.match(html, /Balance Due/);
  assert.match(html, /2,360\.00/);
});
