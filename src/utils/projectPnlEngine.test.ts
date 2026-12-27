import test from 'node:test';
import assert from 'node:assert/strict';
import { computeProjectPnlReport } from './projectPnlEngine';

test('computeProjectPnlReport calculates issued - credit notes, splits direct vs overhead, and excludes unbilled approved hours from revenue', () => {
  const report = computeProjectPnlReport({
    projects: [{ id: 'p1', code: 'PRJ-01', name: 'North Field Site' } as any],
    invoices: [
      { id: 'inv1', invoiceNo: 'INV-1', periodKey: '2026-11', status: 'Issued', projectName: 'North Field Site', grossTotalQAR: 10000, lines: [] },
      { id: 'inv2', invoiceNo: 'INV-2', periodKey: '2026-11', status: 'Draft', projectName: 'North Field Site', grossTotalQAR: 99999, lines: [] },
      { id: 'inv3', invoiceNo: 'INV-3', periodKey: '2026-11', status: 'Cancelled', projectName: 'North Field Site', grossTotalQAR: 88888, lines: [] },
    ] as any,
    creditNotes: [
      { id: 'cn1', invoiceId: 'inv1', creditDate: '2026-11-25', amountQAR: 1000, clientName: 'Client A', reason: 'Adj' },
    ] as any,
    projectCosts: [
      { id: 'c1', month: '2026-11', projectId: 'p1', projectName: 'North Field Site', isOverhead: false, amountQAR: 5000 },
      { id: 'c2', month: '2026-11', projectId: 'p1', projectName: 'North Field Site', isOverhead: true, amountQAR: 1000 },
    ] as any,
    timesheets: [
      {
        id: 'ts1',
        empNo: 'E1',
        employeeName: 'Ali',
        designation: 'Helper',
        periodKey: '2026-11',
        status: 'Approved for Invoicing',
        clientApprovals: {
          cl1: { clientId: 'cl1', clientName: 'Client A', status: 'Approved for Invoicing' },
        },
        lines: [
          {
            id: 'l1',
            date: '2026-11-05',
            clientId: 'cl1',
            clientName: 'Client A',
            siteId: 's1',
            siteName: 'North Field Site',
            normalHours: 100,
            normalOtHours: 0,
            nightOtHours: 0,
            fridayOtHours: 0,
            holidayOtHours: 0,
          },
        ],
      } as any,
    ],
    designationRates: [
      {
        id: 'r1',
        clientId: 'cl1',
        designation: 'Helper',
        effectiveFrom: '2026-01-01',
        normalRateQAR: 20,
      } as any,
    ],
    mode: 'monthly',
    month: '2026-11',
  });

  const row = report.rows.find(r => r.projectId === 'p1')!;
  assert.equal(row.grossInvoicedQAR, 10000);
  assert.equal(row.creditNotesQAR, 1000);
  assert.equal(row.revenueQAR, 9000); // Unbilled 2000 MUST NOT be in revenue!
  assert.equal(row.directCostsQAR, 5000);
  assert.equal(row.allocatedOverheadQAR, 1000);
  assert.equal(row.grossProfitQAR, 4000);
  assert.equal(row.netProfitQAR, 3000);
  assert.equal(row.marginPct, 33.33);
  assert.equal(row.unbilledApprovedHours, 100);
  assert.equal(row.unbilledEstimatedValueQAR, 2000);
  assert.equal(row.revenueInvoices.length, 1);
  assert.equal(row.creditNotes.length, 1);
  assert.equal(row.directCostRecords.length, 1);
  assert.equal(row.overheadCostRecords.length, 1);
  assert.equal(row.unbilledLines.length, 1);
});
