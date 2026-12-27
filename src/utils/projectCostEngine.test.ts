import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAutoSyncedProjectCosts,
  buildDefaultProjectCostCategories,
  buildSharedCostAllocations,
} from './projectCostEngine';

const projects: any[] = [
  { id: 'p1', code: 'PRJ-01', name: 'North Field Site' },
  { id: 'p2', code: 'PRJ-02', name: 'Mesaieed Refinery' },
];

test('buildDefaultProjectCostCategories returns 11 default categories with Overhead flagged', () => {
  const cats = buildDefaultProjectCostCategories();
  assert.equal(cats.length, 11);
  assert.equal(cats.filter(c => c.isOverhead).length, 1);
  assert.equal(cats.find(c => c.id === 'cat-overhead')?.isOverhead, true);
});

test('buildAutoSyncedProjectCosts enforces single-counting (PO -> AP Bill -> Payment), splits payroll by approved hours, and skips service-linked maintenance', () => {
  const cats = buildDefaultProjectCostCategories();
  const res = buildAutoSyncedProjectCosts({
    month: '2026-11',
    projects,
    categories: cats,
    existingCosts: [],
    payrollEntries: [
      { employeeId: 'e1', empNo: 'EMP-01', employeeName: 'Worker One', grossPayQAR: 3000 },
    ],
    timesheets: [
      {
        id: 'ts1',
        employeeId: 'e1',
        empNo: 'EMP-01',
        periodKey: '2026-11',
        status: 'Approved for Invoicing',
        clientApprovals: {
          cl1: { clientId: 'cl1', clientName: 'Client A', status: 'Approved for Invoicing' },
          cl2: { clientId: 'cl2', clientName: 'Client B', status: 'Approved for Invoicing' },
        },
        lines: [
          { id: 'l1', clientId: 'cl1', siteName: 'North Field Site', normalHours: 100, normalOtHours: 0, nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0 },
          { id: 'l2', clientId: 'cl2', siteName: 'Mesaieed Refinery', normalHours: 200, normalOtHours: 0, nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0 },
        ],
      } as any,
    ],
    purchaseOrders: [
      { id: 'po1', poNumber: 'LPO-001', date: '2026-11-05', status: 'Approved', project: 'North Field Site', totalAmount: 5000, items: [] },
      { id: 'po2', poNumber: 'LPO-002', date: '2026-11-06', status: 'Issued', project: 'Mesaieed Refinery', totalAmount: 2000, items: [] },
    ] as any,
    apBills: [
      { id: 'bill1', docNo: 'AP-001', kind: 'Bill', status: 'Paid', billDate: '2026-11-10', poId: 'po1', poNumber: 'LPO-001', grossAmountQAR: 5000, lines: [{ project: 'North Field Site', description: 'PPE helmets' }] },
    ] as any,
    pettyCashStatements: [],
    fleetFuelEntries: [],
    fleetServiceRecords: [
      { id: 'svc1', vehicleId: 'v1', outDate: '2026-11-12', scheduledDate: '2026-11-12', serviceType: 'Preventive', totalCostQAR: 800, status: 'Completed' },
    ] as any,
    fleetMaintenanceRecords: [
      { id: 'mnt1', vehicleId: 'v1', date: '2026-11-12', serviceRecordId: 'svc1', maintenanceType: 'Oil', description: 'Linked', costQAR: 800 },
    ] as any,
    assets: [],
    actorName: 'Tester',
  });

  // Payroll split 100/300 = 1000 and 200/300 = 2000
  const payRows = res.candidates.filter(c => c.sourceType === 'payroll');
  assert.equal(payRows.length, 2);
  assert.equal(payRows.find(r => r.projectId === 'p1')?.amountQAR, 1000);
  assert.equal(payRows.find(r => r.projectId === 'p2')?.amountQAR, 2000);

  // PO1 billed via AP bill => PO1 skipped, AP bill uses po::po1 key; PO2 unbilled => included
  const apRows = res.candidates.filter(c => c.sourceType === 'ap_bill');
  const poRows = res.candidates.filter(c => c.sourceType === 'po');
  assert.equal(apRows.length, 1);
  assert.equal(apRows[0].sourceKey, 'po::po1');
  assert.equal(poRows.length, 1);
  assert.equal(poRows[0].sourceKey, 'po::po2');
  assert.ok(res.skippedDuplicates.some(s => s.reference === 'LPO-001'));

  // Service-linked maintenance skipped
  assert.ok(res.skippedDuplicates.some(s => s.reference === 'mnt1'));
});

test('buildSharedCostAllocations enforces 100% total and allocates accurately by hours', () => {
  const cat = buildDefaultProjectCostCategories().find(c => c.id === 'cat-overhead')!;
  const bad = buildSharedCostAllocations({
    date: '2026-11-20',
    description: 'HQ Overhead',
    category: cat,
    reference: 'OVH-1',
    totalAmountQAR: 1000,
    method: 'percentage',
    targets: [
      { projectId: 'p1', projectName: 'North', percentage: 40 },
      { projectId: 'p2', projectName: 'Mesaieed', percentage: 50 },
    ],
    paidStatus: 'Paid',
    actorName: 'Tester',
  });
  assert.ok(bad.error);

  const ok = buildSharedCostAllocations({
    date: '2026-11-20',
    description: 'Camp Rent',
    category: cat,
    reference: 'CMP-1',
    totalAmountQAR: 1000,
    method: 'hours',
    targets: [
      { projectId: 'p1', projectName: 'North', hours: 1 },
      { projectId: 'p2', projectName: 'Mesaieed', hours: 2 },
    ],
    paidStatus: 'Paid',
    actorName: 'Tester',
  });
  assert.equal(ok.error, undefined);
  assert.equal(ok.records[0].amountQAR, 333.33);
  assert.equal(ok.records[1].amountQAR, 666.67);
});
