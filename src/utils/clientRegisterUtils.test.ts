import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDefaultDesignationOtRates,
  checkDesignationRateOverlap,
  findMatchingAccCustomer,
  generateNextClientCode,
  planDesignationRateRevision,
  planEmployeeAssignmentTransfer,
  planEmployeeRateChange,
  resolveEffectiveDesignationRate,
} from './clientRegisterUtils';
import type { DesignationRateRecord, EmployeeAssignmentRecord, EmployeeRateHistoryRecord } from '../types/operationsTypes';
import type { AccCustomer } from '../services/accounting/accountingTypes';

test('generateNextClientCode increments sequentially and skips duplicates', () => {
  assert.equal(generateNextClientCode([]), 'ATC-CL-001');
  assert.equal(generateNextClientCode([{ code: 'ATC-CL-001' }, { code: 'ATC-CL-004' }]), 'ATC-CL-005');
});

test('calculateDefaultDesignationOtRates applies 1.25 / 1.50 / 1.50 rounded to 2 decimals', () => {
  const r = calculateDefaultDesignationOtRates(15.33);
  assert.equal(r.normalRateQAR, 15.33);
  assert.equal(r.normalOtRateQAR, 19.16); // 15.33 * 1.25 = 19.1625
  assert.equal(r.fridayOtRateQAR, 23); // 15.33 * 1.5 = 22.995 -> 23.00
  assert.equal(r.holidayOtRateQAR, 23);
});

test('checkDesignationRateOverlap blocks overlapping dates for same client+site+designation', () => {
  const existing: DesignationRateRecord[] = [
    {
      id: 'r1',
      clientId: 'c1',
      siteId: 's1',
      siteName: 'Lusail',
      designation: 'Helper',
      normalRateQAR: 12,
      normalOtRateQAR: 15,
      fridayOtRateQAR: 18,
      holidayOtRateQAR: 18,
      effectiveFrom: '2026-01-01',
      effectiveTo: '2026-06-30',
      createdAt: '2026-01-01T00:00:00Z',
      createdBy: 'Admin',
    },
  ];
  const overlap = checkDesignationRateOverlap(
    { clientId: 'c1', siteId: 's1', designation: 'helper', effectiveFrom: '2026-06-15', effectiveTo: '2026-12-31' },
    existing
  );
  assert.equal(overlap.hasOverlap, true);

  const differentSite = checkDesignationRateOverlap(
    { clientId: 'c1', siteId: 's2', designation: 'Helper', effectiveFrom: '2026-06-15', effectiveTo: '2026-12-31' },
    existing
  );
  assert.equal(differentSite.hasOverlap, false);

  const consecutive = checkDesignationRateOverlap(
    { clientId: 'c1', siteId: 's1', designation: 'Helper', effectiveFrom: '2026-07-01', effectiveTo: '2026-12-31' },
    existing
  );
  assert.equal(consecutive.hasOverlap, false);
});

test('planDesignationRateRevision closes open predecessor instead of overwriting history', () => {
  const existing: DesignationRateRecord[] = [
    {
      id: 'r1',
      clientId: 'c1',
      designation: 'Mason',
      normalRateQAR: 18,
      normalOtRateQAR: 22.5,
      fridayOtRateQAR: 27,
      holidayOtRateQAR: 27,
      effectiveFrom: '2026-01-01',
      createdAt: '2026-01-01T00:00:00Z',
      createdBy: 'Admin',
    },
  ];
  const plan = planDesignationRateRevision(
    {
      clientId: 'c1',
      designation: 'Mason',
      normalRateQAR: 20,
      normalOtRateQAR: 25,
      fridayOtRateQAR: 30,
      holidayOtRateQAR: 30,
      effectiveFrom: '2026-07-01',
    },
    existing,
    'Finance Officer'
  );
  assert.equal(plan.ok, true);
  assert.deepEqual(plan.closePredecessor, { id: 'r1', effectiveTo: '2026-06-30' });
  assert.equal(plan.newRecord?.normalRateQAR, 20);
});

test('resolveEffectiveDesignationRate prefers site-specific over all-sites', () => {
  const rates: DesignationRateRecord[] = [
    {
      id: 'all',
      clientId: 'c1',
      designation: 'Electrician',
      normalRateQAR: 20,
      normalOtRateQAR: 25,
      fridayOtRateQAR: 30,
      holidayOtRateQAR: 30,
      effectiveFrom: '2026-01-01',
      createdAt: '',
      createdBy: '',
    },
    {
      id: 'site',
      clientId: 'c1',
      siteId: 's9',
      designation: 'Electrician',
      normalRateQAR: 24,
      normalOtRateQAR: 30,
      fridayOtRateQAR: 36,
      holidayOtRateQAR: 36,
      effectiveFrom: '2026-03-01',
      createdAt: '',
      createdBy: '',
    },
  ];
  assert.equal(resolveEffectiveDesignationRate(rates, 'c1', 's9', 'Electrician', '2026-04-01')?.id, 'site');
  assert.equal(resolveEffectiveDesignationRate(rates, 'c1', 's2', 'Electrician', '2026-04-01')?.id, 'all');
  assert.equal(resolveEffectiveDesignationRate(rates, 'c1', 's9', 'Electrician', '2026-02-15')?.id, 'all');
});

test('findMatchingAccCustomer prevents duplicates by ID, CR number, or normalized name', () => {
  const customers: AccCustomer[] = [
    {
      id: 'cust-1',
      code: 'CUST-001',
      nameEn: 'Al Jaber Contracting W.L.L.',
      crNumber: '12345/1',
      paymentTermsDays: 30,
      creditLimitQAR: 0,
      receivableAccountId: 'acc_1122',
      active: true,
      createdAt: '',
      createdBy: '',
      updatedAt: '',
      updatedBy: '',
    },
  ];
  assert.equal(findMatchingAccCustomer({ name: 'Other', crNumber: '12345-1' }, customers)?.id, 'cust-1');
  assert.equal(findMatchingAccCustomer({ name: 'al jaber contracting wll' }, customers)?.id, 'cust-1');
  assert.equal(findMatchingAccCustomer({ name: 'Brand New Co' }, customers), null);
});

test('planEmployeeAssignmentTransfer closes old assignment and opens new one', () => {
  const existing: EmployeeAssignmentRecord[] = [
    {
      id: 'a1',
      employeeId: 'e1',
      empNo: '101',
      employeeName: 'Ali',
      clientId: 'c1',
      clientName: 'Client A',
      fromDate: '2026-01-01',
      createdAt: '',
      createdBy: '',
    },
  ];
  const res = planEmployeeAssignmentTransfer(
    existing,
    {
      employeeId: 'e1',
      empNo: '101',
      employeeName: 'Ali',
      clientId: 'c2',
      clientName: 'Client B',
      siteId: 's2',
      siteName: 'Site B',
      effectiveDate: '2026-12-15',
    },
    'HR'
  );
  assert.deepEqual(res.closedUpdates, [{ id: 'a1', toDate: '2026-12-14' }]);
  assert.equal(res.newRecord.clientId, 'c2');
  assert.equal(res.newRecord.toDate, undefined);
});

test('planEmployeeAssignmentTransfer supports fixed-term Start/End Day window without closing ongoing home assignment', () => {
  const existing: EmployeeAssignmentRecord[] = [
    {
      id: 'home',
      employeeId: 'e1',
      empNo: '101',
      employeeName: 'Ali',
      clientId: 'c1',
      clientName: 'Client A',
      fromDate: '2026-12-01',
      createdAt: '2026-12-01T00:00:00Z',
      createdBy: 'HR',
    },
  ];
  const res = planEmployeeAssignmentTransfer(
    existing,
    {
      employeeId: 'e1',
      empNo: '101',
      employeeName: 'Ali',
      clientId: 'c2',
      clientName: 'Client B',
      effectiveDate: '2026-12-10',
      endDate: '2026-12-20',
    },
    'HR'
  );
  assert.deepEqual(res.closedUpdates, []);
  assert.equal(res.newRecord.fromDate, '2026-12-10');
  assert.equal(res.newRecord.toDate, '2026-12-20');
});

test('planEmployeeRateChange preserves prior rate history with closing date', () => {
  const history: EmployeeRateHistoryRecord[] = [
    {
      id: 'h1',
      employeeId: 'e1',
      empNo: '101',
      employeeName: 'Ali',
      payType: 'Hourly',
      hourlyRateQAR: 10,
      basicMonthlyWageQAR: 1800,
      effectiveFrom: '2026-01-01',
      createdAt: '',
      createdBy: '',
    },
  ];
  const res = planEmployeeRateChange(
    history,
    {
      employeeId: 'e1',
      empNo: '101',
      employeeName: 'Ali',
      payType: 'Hourly',
      hourlyRateQAR: 12.5,
      basicMonthlyWageQAR: 2000,
      effectiveFrom: '2026-12-01',
      reason: 'Annual review',
    },
    'HR'
  );
  assert.deepEqual(res.closedUpdates, [{ id: 'h1', effectiveTo: '2026-11-30' }]);
  assert.equal(res.newRecord.hourlyRateQAR, 12.5);
});
