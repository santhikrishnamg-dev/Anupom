import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildConsolidatedInvoiceItems,
  buildInvoiceExportFilename,
  canPrintCompanySeal,
  formatDesignationWithFat,
  formatOtPercentLabel,
  isOtherChargeAlreadyBilled,
  verifyAnnexureReconciliation,
} from './invoiceItemBuilder';
import {
  checkDesignationRateOverlap,
  resolveEffectiveDesignationRate,
} from './clientRegisterUtils';
import { buildMonthlyInvoiceDrafts } from './monthlyInvoiceEngine';
import type { CompanyProfile, Employee } from '../types';
import type {
  ClientRecord,
  ClientSiteRecord,
  DesignationRateRecord,
  MonthlyInvoiceRecord,
  OtherChargeRateRecord,
  TimesheetRecord,
} from '../types/operationsTypes';

function makeInvoiceBase(overrides: Partial<MonthlyInvoiceRecord> = {}): MonthlyInvoiceRecord {
  return {
    id: 'inv-t1',
    invoiceNo: 'ATC-INV-202612-0001',
    clientId: 'c1',
    clientName: 'Client Alpha',
    projectName: 'North Expansion',
    projectCode: 'PRJ-01',
    periodKey: '2026-12',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    periodLabel: '1 Dec 2026 to 31 Dec 2026',
    invoiceDate: '2026-12-31',
    dueDate: '2027-01-30',
    paymentTermsDays: 30,
    lines: [
      {
        id: 'ln-1',
        employeeId: 'e1',
        empNo: '101',
        employeeName: 'Worker One',
        qid: '29500000001',
        billingDesignation: 'Steel Fixer',
        fatOption: 'Without FAT',
        siteId: 's1',
        siteName: 'North Expansion',
        normalHours: 200,
        normalRateQAR: 12,
        normalAmountQAR: 2400,
        normalOtHours: 40,
        normalOtRateQAR: 15,
        normalOtAmountQAR: 600,
        nightOtHours: 0,
        nightOtRateQAR: 0,
        nightOtAmountQAR: 0,
        fridayOtHours: 10,
        fridayOtRateQAR: 18,
        fridayOtAmountQAR: 180,
        holidayOtHours: 0,
        holidayOtRateQAR: 18,
        holidayOtAmountQAR: 0,
        totalHours: 250,
        lineTotalQAR: 3180,
        sourceRefs: [],
        estimatedWageCostQAR: 1800,
      },
    ],
    otherChargeLines: [
      {
        id: 'ocl-1',
        otherChargeId: 'oc-1',
        description: 'Equipment Rental',
        unit: 'Month',
        quantity: 1.9,
        unitRateQAR: 1000,
        amountQAR: 1900,
        billingPeriodKey: '2026-12',
      },
    ],
    siteSubtotals: [{ siteId: 's1', siteName: 'North Expansion', totalHours: 250, amountQAR: 3180 }],
    designationSubtotals: [],
    manualAdjustments: [],
    subtotalLinesQAR: 3180,
    subtotalOtherChargesQAR: 1900,
    adjustmentsNetQAR: 0,
    grossTotalQAR: 5080,
    retentionDeductionQAR: 0,
    advanceDeductionQAR: 0,
    netReceivableQAR: 5080,
    amountPaidQAR: 0,
    creditedAmountQAR: 0,
    balanceDueQAR: 5080,
    estimatedWageCostQAR: 1800,
    exceptions: [],
    status: 'Draft',
    auditLog: [],
    createdAt: '2026-12-31T00:00:00Z',
    createdBy: 'Admin',
    updatedAt: '2026-12-31T00:00:00Z',
    updatedBy: 'Admin',
    ...overrides,
  };
}

test('formatOtPercentLabel and formatDesignationWithFat produce clean invoice labels', () => {
  assert.equal(formatOtPercentLabel(15, 12, 125), '125%');
  assert.equal(formatOtPercentLabel(18, 12, 150), '150%');
  assert.equal(formatOtPercentLabel(0, 0, 150), '150%');
  assert.equal(formatDesignationWithFat('Steel Fixer', 'Without FAT'), 'Steel Fixer Without FAT');
  assert.equal(formatDesignationWithFat('Foreman With FAT', 'With FAT'), 'Foreman With FAT');
});

test('buildConsolidatedInvoiceItems groups manpower with FAT & OT % and appends decimal Other Charges', () => {
  const inv = makeInvoiceBase();
  const items = buildConsolidatedInvoiceItems(inv);
  assert.equal(items.length, 4);
  assert.equal(items[0].code, 'ITEM-01');
  assert.equal(items[0].description, 'Supply of Steel Fixer Without FAT — Normal Hours');
  assert.equal(items[1].description, 'Normal Overtime charges for Steel Fixer Without FAT @ 125%');
  assert.equal(items[2].description, 'Friday Overtime charges for Steel Fixer Without FAT @ 150%');
  assert.equal(items[3].code, 'ITEM-04');
  assert.equal(items[3].kind, 'other_charge');
  assert.equal(items[3].unit, 'Month');
  assert.equal(items[3].qty, 1.9);
  assert.equal(items[3].amount, 1900);

  const recon = verifyAnnexureReconciliation(inv);
  assert.equal(recon.isReconciled, true);
  assert.equal(recon.diffQAR, 0);
  assert.equal(recon.manpowerItemTotalQAR, 3180);
  assert.equal(recon.annexureHoursTotal, 250);
});

test('canPrintCompanySeal strictly gates signature & stamp on approved status + setting toggle + image', () => {
  const company = {
    companySignatureDataUrl: 'data:image/png;base64,SIG',
    companyStampDataUrl: 'data:image/png;base64,STAMP',
    printSignatureOnApprovedInvoices: true,
    printStampOnApprovedInvoices: true,
  } as CompanyProfile;

  // Draft must never show signature or stamp
  const draftSeal = canPrintCompanySeal({ status: 'Draft' }, company);
  assert.equal(draftSeal.showSignature, false);
  assert.equal(draftSeal.showStamp, false);

  // Approved with toggle ON shows both
  const appSeal = canPrintCompanySeal({ status: 'Approved' }, company);
  assert.equal(appSeal.showSignature, true);
  assert.equal(appSeal.showStamp, true);

  // Issued with stamp toggle OFF hides stamp only
  const offSeal = canPrintCompanySeal(
    { status: 'Issued' },
    { ...company, printStampOnApprovedInvoices: false }
  );
  assert.equal(offSeal.showSignature, true);
  assert.equal(offSeal.showStamp, false);
});

test('FAT option allows separate With FAT and Without FAT rates without overlap and matches employee FAT', () => {
  const existing: DesignationRateRecord[] = [
    {
      id: 'r-with',
      clientId: 'c1',
      designation: 'Steel Fixer',
      fatOption: 'With FAT',
      normalRateQAR: 18,
      normalOtRateQAR: 22.5,
      fridayOtRateQAR: 27,
      holidayOtRateQAR: 27,
      effectiveFrom: '2026-01-01',
      createdAt: '2026-01-01T00:00:00Z',
      createdBy: 'Admin',
    },
    {
      id: 'r-without',
      clientId: 'c1',
      designation: 'Steel Fixer',
      fatOption: 'Without FAT',
      normalRateQAR: 12,
      normalOtRateQAR: 15,
      fridayOtRateQAR: 18,
      holidayOtRateQAR: 18,
      effectiveFrom: '2026-01-01',
      createdAt: '2026-01-01T00:00:00Z',
      createdBy: 'Admin',
    },
  ];

  // Different FAT option does not overlap
  const overlap = checkDesignationRateOverlap(
    {
      clientId: 'c1',
      designation: 'Steel Fixer',
      fatOption: 'Without FAT',
      effectiveFrom: '2026-06-01',
    },
    [existing[0]]
  );
  assert.equal(overlap.hasOverlap, false);

  // Resolution picks exact FAT rate
  const matchedWith = resolveEffectiveDesignationRate(existing, 'c1', undefined, 'Steel Fixer', '2026-12-05', 'With FAT');
  const matchedWithout = resolveEffectiveDesignationRate(existing, 'c1', undefined, 'Steel Fixer', '2026-12-05', 'Without FAT');
  assert.equal(matchedWith?.normalRateQAR, 18);
  assert.equal(matchedWithout?.normalRateQAR, 12);
});

test('isOtherChargeAlreadyBilled blocks double billing for the same period', () => {
  const charge: OtherChargeRateRecord = {
    id: 'oc-1',
    clientId: 'c1',
    description: 'Compressor Rental',
    unit: 'Month',
    quantity: 1.9,
    unitRateQAR: 2500,
    billingPeriodKey: '2026-12',
    createdAt: '2026-12-01T00:00:00Z',
    createdBy: 'Admin',
    updatedAt: '2026-12-01T00:00:00Z',
    updatedBy: 'Admin',
  };
  const issued = makeInvoiceBase({ status: 'Issued' });
  const checkDup = isOtherChargeAlreadyBilled(charge, '2026-12', [issued]);
  assert.equal(checkDup.billed, true);
  assert.equal(checkDup.invoiceNo, issued.invoiceNo);

  const checkOtherPeriod = isOtherChargeAlreadyBilled(charge, '2027-01', [issued]);
  assert.equal(checkOtherPeriod.billed, false);
});

test('buildMonthlyInvoiceDrafts with groupByClientAndSite creates one consolidated invoice per client+project+month', () => {
  const clients: ClientRecord[] = [
    {
      id: 'c1',
      code: 'CL-001',
      name: 'Client Alpha',
      type: 'Client',
      paymentTermsDays: 30,
      status: 'Active',
      createdAt: '',
      createdBy: '',
      updatedAt: '',
      updatedBy: '',
    },
  ];
  const sites: ClientSiteRecord[] = [
    { id: 's1', clientId: 'c1', code: 'PRJ-01', name: 'Site One', contractPoRef: 'PO-11', status: 'Active', createdAt: '', updatedAt: '' },
    { id: 's2', clientId: 'c1', code: 'PRJ-02', name: 'Site Two', contractPoRef: 'PO-22', status: 'Active', createdAt: '', updatedAt: '' },
  ];
  const rates: DesignationRateRecord[] = [
    {
      id: 'r1',
      clientId: 'c1',
      designation: 'Helper',
      fatOption: 'With FAT',
      normalRateQAR: 14,
      normalOtRateQAR: 17.5,
      fridayOtRateQAR: 21,
      holidayOtRateQAR: 21,
      effectiveFrom: '2026-01-01',
      createdAt: '',
      createdBy: '',
    },
  ];
  const employees: Employee[] = [
    { id: 'e1', empNo: '001', name: 'Emp 1', designation: 'Helper', fatOption: 'With FAT' } as Employee,
  ];
  const ts: TimesheetRecord = {
    id: 'ts-1',
    employeeId: 'e1',
    empNo: '001',
    employeeName: 'Emp 1',
    qid: '29500000001',
    designation: 'Helper',
    payType: 'Hourly',
    periodKey: '2026-12',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    periodLabel: 'Dec 2026',
    status: 'Approved for Invoicing',
    lines: [
      { id: 'l1', date: '2026-12-01', dayLabel: 'Tue', dayType: 'Regular', attendanceFlag: 'Work', clientId: 'c1', siteId: 's1', siteName: 'Site One', breakHours: 1, totalHours: 8, normalHours: 8, normalOtHours: 0, nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0 },
      { id: 'l2', date: '2026-12-02', dayLabel: 'Wed', dayType: 'Regular', attendanceFlag: 'Work', clientId: 'c1', siteId: 's2', siteName: 'Site Two', breakHours: 1, totalHours: 8, normalHours: 8, normalOtHours: 0, nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0 },
    ],
    totals: { workedDays: 2, absentDays: 0, leaveDays: 0, totalHours: 16, normalHours: 16, normalOtHours: 0, nightOtHours: 0, fridayOtHours: 0, holidayOtHours: 0, warningDaysCount: 0 },
    clientSummaries: [],
    clientApprovals: {
      c1: { clientId: 'c1', clientName: 'Client Alpha', status: 'Approved for Invoicing' },
    },
    auditLog: [],
    createdAt: '',
    updatedAt: '',
    updatedBy: '',
  };
  const otherCharges: OtherChargeRateRecord[] = [
    { id: 'oc-1', clientId: 'c1', siteId: 's1', description: 'Tool Rental', unit: 'Month', quantity: 1.9, unitRateQAR: 500, billingPeriodKey: '2026-12', createdAt: '', createdBy: '', updatedAt: '', updatedBy: '' },
  ];

  const { drafts } = buildMonthlyInvoiceDrafts({
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    invoiceDate: '2026-12-31',
    timesheets: [ts],
    clients,
    sites,
    designationRates: rates,
    otherCharges,
    groupByClientAndSite: true,
    employees,
    employeeAssignments: [],
    employeeRateHistory: [],
    existingInvoices: [],
    actorName: 'Tester',
    actorRole: 'Accounts',
  });

  assert.equal(drafts.length, 2);
  const d1 = drafts.find(d => d.siteFilterId === 's1');
  const d2 = drafts.find(d => d.siteFilterId === 's2');
  assert.ok(d1 && d2);
  assert.equal(d1.projectCode, 'PRJ-01');
  assert.equal(d1.clientPoRef, 'PO-11');
  assert.equal(d1.subtotalLinesQAR, 112);
  assert.equal(d1.subtotalOtherChargesQAR, 950);
  assert.equal(d1.grossTotalQAR, 1062);
  assert.equal(d2.projectCode, 'PRJ-02');
  assert.equal(d2.subtotalOtherChargesQAR, 0);
});

test('buildInvoiceExportFilename creates clean Client_Project_Period_INV names', () => {
  const name = buildInvoiceExportFilename(
    {
      clientName: 'Alpha Trading Co.',
      projectName: 'Site / Zone 4',
      periodKey: '2026-12',
      invoiceNo: 'ATC-INV-202612-0001',
    },
    'pdf'
  );
  assert.equal(name, 'Alpha_Trading_Co_Site_Zone_4_2026_12_ATC_INV_202612_0001.pdf');
});
