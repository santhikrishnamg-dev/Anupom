import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSupplierStatementOfAccount,
  buildSupplierStatementPrintHtml,
  computeSupplierAgeingBuckets,
  supplierStatementToCsv,
} from './supplierStatementEngine';

const vendorBase: any = {
  id: 'v1',
  name: 'Gulf Steel Trading <Co>',
  category: 'Materials',
  contactPerson: 'Ali',
  phone: '+974 5555 0001',
  email: 'ali@example.com',
  address: 'Doha',
  openingBalanceQAR: 1000,
  openingBalanceDate: '2026-01-01',
};

const sampleBills: any[] = [
  { id: 'b1', docNo: 'AP-001', vendorId: 'v1', kind: 'Bill', status: 'Posted', billDate: '2026-02-01', dueDate: '2026-06-20', grossAmountQAR: 500, balancePayableQAR: 500 },
  { id: 'b2', docNo: 'AP-002', vendorId: 'v1', kind: 'Bill', status: 'Posted', billDate: '2026-02-15', dueDate: '2026-05-25', grossAmountQAR: 700, balancePayableQAR: 700 },
  { id: 'b3', docNo: 'AP-003', vendorId: 'v1', kind: 'Bill', status: 'Posted', billDate: '2026-03-01', dueDate: '2026-04-20', grossAmountQAR: 800, balancePayableQAR: 800 },
  { id: 'b4', docNo: 'AP-004', vendorId: 'v1', kind: 'Bill', status: 'Posted', billDate: '2026-03-10', dueDate: '2026-03-01', grossAmountQAR: 900, balancePayableQAR: 900 },
  { id: 'b5', docNo: 'AP-REV', vendorId: 'v1', kind: 'Bill', status: 'Reversed', billDate: '2026-03-12', dueDate: '2026-03-12', grossAmountQAR: 9999, balancePayableQAR: 9999 },
  { id: 'dn1', docNo: 'DN-001', vendorId: 'v1', kind: 'DebitNote', status: 'Posted', billDate: '2026-06-05', dueDate: '2026-06-05', grossAmountQAR: 200, balancePayableQAR: -200 },
];

const samplePayments: any[] = [
  { id: 'p1', docNo: 'PV-001', vendorId: 'v1', status: 'Posted', paymentDate: '2026-06-02', netPaidQAR: 400, unallocatedAmountQAR: 150 },
];

test('computeSupplierAgeingBuckets buckets opening balance, bills, debit note, advances and excludes reversed bills', () => {
  const res = computeSupplierAgeingBuckets({
    vendors: [vendorBase],
    profiles: [],
    bills: sampleBills,
    payments: samplePayments,
    asOfDate: '2026-06-15',
  });
  const row = res.rows[0];
  assert.equal(row.current, 300); // +500 bill - 200 debit note
  assert.equal(row.d1_30, 700);
  assert.equal(row.d31_60, 800);
  assert.equal(row.d90Plus, 1900); // 1000 opening (2026-01-01) + 900 bill (2026-03-01)
  assert.equal(row.totalOpenPayableQAR, 3700);
  assert.equal(row.unallocatedAdvancesQAR, 150);
  assert.equal(row.netPayableQAR, 3550);
  assert.equal(res.totals.totalOpenPayableQAR, 3700);
});

test('buildSupplierStatementOfAccount carries opening balance, escapes HTML, and builds CSV', () => {
  const stmt = buildSupplierStatementOfAccount({
    vendor: vendorBase,
    bills: sampleBills,
    payments: samplePayments,
    fromDate: '2026-06-01',
    toDate: '2026-06-30',
  });
  assert.ok(stmt.openingBalanceQAR > 0);
  const csv = supplierStatementToCsv(stmt);
  assert.ok(csv.includes('DN-001'));
  const html = buildSupplierStatementPrintHtml(stmt, 'Anupom <Trading>');
  assert.ok(html.includes('&lt;Co&gt;'));
  assert.ok(html.includes('Anupom &lt;Trading&gt;'));
  assert.ok(!html.includes('<Co>'));
});
