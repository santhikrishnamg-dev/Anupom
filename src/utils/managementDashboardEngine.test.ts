import test from 'node:test';
import assert from 'node:assert/strict';
import { computeManagementDashboardData, resolveInvoiceTrackerStage } from './managementDashboardEngine';

test('resolveInvoiceTrackerStage follows 8-stage precedence correctly', () => {
  assert.equal(resolveInvoiceTrackerStage({ status: 'Draft' } as any), 'Draft');
  assert.equal(resolveInvoiceTrackerStage({ status: 'Approved' } as any), 'Approved');
  assert.equal(resolveInvoiceTrackerStage({ status: 'Issued' } as any), 'Issued');
  assert.equal(resolveInvoiceTrackerStage({ status: 'Issued' } as any, { submittedToClient: true } as any), 'Submitted to client');
  assert.equal(resolveInvoiceTrackerStage({ status: 'Issued' } as any, { submittedToClient: true, acknowledged: true } as any), 'Acknowledged');
  assert.equal(resolveInvoiceTrackerStage({ status: 'Issued' } as any, { isDisputed: true } as any), 'Disputed');
  assert.equal(resolveInvoiceTrackerStage({ status: 'Partially Paid' } as any, { isDisputed: true } as any), 'Partially Paid');
  assert.equal(resolveInvoiceTrackerStage({ status: 'Paid' } as any), 'Paid');
});

test('computeManagementDashboardData reconciles AR/AP ageing directly with Accounts and flags loss-making projects', () => {
  const res = computeManagementDashboardData({
    fromMonth: '2026-01',
    toMonth: '2026-12',
    clientFilterId: 'ALL',
    projectFilterId: 'ALL',
    todayISO: '2026-06-15',
    projects: [
      { id: 'p1', code: 'P1', name: 'Profitable' } as any,
      { id: 'p2', code: 'P2', name: 'Loss Project' } as any,
    ],
    invoices: [
      { id: 'inv1', invoiceNo: 'INV-1', clientId: 'c1', clientName: 'Client A', projectName: 'Profitable', periodKey: '2026-05', invoiceDate: '2026-05-01', dueDate: '2026-05-31', grossTotalQAR: 10000, netReceivableQAR: 10000, balanceDueQAR: 6000, status: 'Partially Paid', updatedAt: '2026-06-01' },
      { id: 'inv2', invoiceNo: 'INV-2', clientId: 'c1', clientName: 'Client A', projectName: 'Loss Project', periodKey: '2026-05', invoiceDate: '2026-05-01', dueDate: '2026-05-31', grossTotalQAR: 2000, netReceivableQAR: 2000, balanceDueQAR: 2000, status: 'Issued', updatedAt: '2026-06-01' },
    ] as any,
    creditNotes: [],
    trackerEntries: [{ id: 'inv2', invoiceId: 'inv2', submittedToClient: true, submittedDate: '2026-05-03', receivedBy: 'Reception' } as any],
    projectCosts: [
      { id: 'pc1', month: '2026-05', projectId: 'p1', projectName: 'Profitable', isOverhead: false, amountQAR: 4000 },
      { id: 'pc2', month: '2026-05', projectId: 'p2', projectName: 'Loss Project', isOverhead: false, amountQAR: 5000 },
    ] as any,
    timesheets: [
      {
        id: 'ts1',
        empNo: 'E1',
        employeeName: 'Ali',
        periodKey: '2026-06',
        status: 'Sent to Client',
        clientApprovals: {
          c1: { clientId: 'c1', clientName: 'Client A', status: 'Sent to Client' },
        },
        lines: [{ id: 'l1', clientId: 'c1', clientName: 'Client A', siteName: 'Profitable', normalHours: 80 }],
      } as any,
    ],
    designationRates: [],
    legalCases: [],
    accCustomers: [{ id: 'ac1', code: 'C1', nameEn: 'Client A', creditLimitQAR: 0 } as any],
    arInvoices: [
      { id: 'ar1', customerId: 'ac1', kind: 'Invoice', status: 'Partially Paid', invoiceDate: '2026-05-01', dueDate: '2026-05-31', balanceReceivableQAR: 6000, retentionBalanceQAR: 0 },
      { id: 'ar2', customerId: 'ac1', kind: 'Invoice', status: 'Posted', invoiceDate: '2026-02-01', dueDate: '2026-02-28', balanceReceivableQAR: 2000, retentionBalanceQAR: 0 },
    ] as any,
    arReceipts: [],
    vendors: [{ id: 'v1', name: 'Supplier 1' } as any],
    vendorProfiles: [],
    apBills: [
      { id: 'ab1', vendorId: 'v1', kind: 'Bill', status: 'Posted', billDate: '2026-05-01', dueDate: '2026-05-20', balancePayableQAR: 3000 },
    ] as any,
    apPayments: [],
  });

  assert.equal(res.kpis.revenueQAR, 12000);
  assert.equal(res.kpis.costQAR, 9000);
  assert.equal(res.kpis.profitQAR, 3000);
  assert.equal(res.kpis.receivablesQAR, 8000); // Exact Accounts AR match
  assert.equal(res.arTotals.d0_30, 6000);
  assert.equal(res.arTotals.d90Plus, 2000);
  assert.equal(res.kpis.payablesQAR, 3000); // Exact Accounts AP match
  assert.equal(res.lossMakingProjects.length, 1);
  assert.equal(res.lossMakingProjects[0].projectId, 'p2');
  assert.equal(res.timesheetsAwaitingApproval.length, 1);
  assert.equal(res.timesheetsAwaitingApproval[0].hours, 80);
  assert.equal(res.invoiceTrackerRows.find(r => r.invoice.id === 'inv2')?.stage, 'Submitted to client');
});
