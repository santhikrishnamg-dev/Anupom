import test from 'node:test';
import assert from 'node:assert/strict';
import { detectDraftInvoiceHourChanges } from './liveDraftRecalc';
import type { MonthlyInvoiceRecord } from '../types/operationsTypes';

function makeInvoice(overrides: Partial<MonthlyInvoiceRecord> = {}): MonthlyInvoiceRecord {
  return {
    id: 'minv_1',
    invoiceNo: 'ATC-INV-202612-0001',
    clientId: 'c1',
    clientName: 'Client Alpha',
    periodKey: '2026-12',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    periodLabel: '1 Dec 2026 to 31 Dec 2026',
    invoiceDate: '2026-12-31',
    dueDate: '2027-01-30',
    paymentTermsDays: 30,
    lines: [
      {
        id: 'l1',
        siteId: 's1',
        siteName: 'Site A',
        employeeId: 'e1',
        empNo: '2001',
        employeeName: 'Worker 1',
        qid: '29500000001',
        billingDesignation: 'MASON',
        normalHours: 8,
        normalRateQAR: 20,
        normalAmountQAR: 160,
        normalOtHours: 0,
        normalOtRateQAR: 25,
        normalOtAmountQAR: 0,
        nightOtHours: 0,
        nightOtRateQAR: 30,
        nightOtAmountQAR: 0,
        fridayOtHours: 0,
        fridayOtRateQAR: 30,
        fridayOtAmountQAR: 0,
        holidayOtHours: 0,
        holidayOtRateQAR: 30,
        holidayOtAmountQAR: 0,
        totalHours: 8,
        lineTotalQAR: 160,
        sourceRefs: [],
        estimatedWageCostQAR: 80,
      },
    ],
    siteSubtotals: [],
    designationSubtotals: [],
    manualAdjustments: [
      { id: 'adj1', type: 'Addition', description: 'Transport Fee', reason: 'Contracted transport', amountQAR: 50 },
    ],
    subtotalLinesQAR: 160,
    adjustmentsNetQAR: 50,
    grossTotalQAR: 210,
    retentionPercent: 10,
    retentionDeductionQAR: 21,
    advanceDeductionQAR: 0,
    netReceivableQAR: 189,
    amountPaidQAR: 0,
    creditedAmountQAR: 0,
    balanceDueQAR: 189,
    estimatedWageCostQAR: 80,
    exceptions: [],
    status: 'Draft',
    clientPoRef: 'PO-9988',
    notes: 'Keep me',
    auditLog: [],
    createdAt: '2026-12-20T00:00:00.000Z',
    createdBy: 'Admin',
    updatedAt: '2026-12-20T00:00:00.000Z',
    updatedBy: 'Admin',
    ...overrides,
  };
}

test('detectDraftInvoiceHourChanges recalculates Draft invoices while preserving adjustments/PO/notes and ignoring Issued/Paid', () => {
  const savedDraft = makeInvoice({ id: 'draft-1', status: 'Draft' });
  const issuedInv = makeInvoice({ id: 'issued-1', status: 'Issued' });
  const paidInv = makeInvoice({ id: 'paid-1', status: 'Paid' });

  const fresh = makeInvoice({
    id: 'fresh-1',
    lines: [
      {
        ...savedDraft.lines[0],
        normalHours: 16,
        normalAmountQAR: 320,
        totalHours: 16,
        lineTotalQAR: 320,
      },
    ],
    subtotalLinesQAR: 320,
    manualAdjustments: [],
    retentionPercent: 0,
  });

  const diffs = detectDraftInvoiceHourChanges([savedDraft, issuedInv, paidInv], [fresh], 'Live Sync', 'System', '2026-12-24T10:00:00.000Z');
  assert.equal(diffs.length, 1);
  assert.equal(diffs[0].invoiceId, 'draft-1');
  assert.equal(diffs[0].previousHours, 8);
  assert.equal(diffs[0].freshHours, 16);
  // Preserved manual adjustment (+50) and retention (10% of 370 = 37 -> net 333)
  assert.equal(diffs[0].updatedDraft.subtotalLinesQAR, 320);
  assert.equal(diffs[0].updatedDraft.grossTotalQAR, 370);
  assert.equal(diffs[0].updatedDraft.retentionDeductionQAR, 37);
  assert.equal(diffs[0].updatedDraft.netReceivableQAR, 333);
  assert.equal(diffs[0].updatedDraft.clientPoRef, 'PO-9988');
  assert.equal(diffs[0].updatedDraft.notes, 'Keep me');
});
