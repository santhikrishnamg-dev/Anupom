import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSingleTimesheetPrintHtml } from './timesheetPrintUtils';
import type { CompanyProfile, Employee } from '../types';
import type { TimesheetRecord } from '../types/operationsTypes';

const company: CompanyProfile = {
  id: 'comp-1',
  name: 'Anupom Trading & Contracting Company',
  nameArabic: 'أنوبوم للتجارة والمقاولات',
  crNumber: '12345',
  computerCard: '67890',
  taxNumber: '',
  address: 'Doha, Qatar',
  city: 'Doha',
  country: 'Qatar',
  phone: '+97444000000',
  email: 'info@example.com',
  website: '',
  currency: 'QAR',
  logoUrl: '',
} as unknown as CompanyProfile;

const emp: Employee = {
  id: 'e1',
  empNo: '2006',
  name: 'NARESH ADHIKARI',
  qid: '29500000001',
  designation: 'MASON',
  nationality: 'Nepal',
  department: 'Civil Operations',
  sponsor: 'External Partner Secondment',
  payType: 'Hourly',
  status: 'Active',
} as Employee;

function makeFullMonthSheet(): TimesheetRecord {
  const lines = Array.from({ length: 31 }, (_, i) => {
    const day = String(i + 1).padStart(2, '0');
    const isClient2 = i >= 20;
    return {
      id: `ln-${day}`,
      date: `2026-12-${day}`,
      dayLabel: i % 7 === 3 ? 'Fri' : 'Mon',
      dayType: (i % 7 === 3 ? 'Friday' : 'Regular') as 'Friday' | 'Regular',
      attendanceFlag: 'Work' as const,
      clientId: isClient2 ? 'c2' : 'c1',
      clientName: isClient2 ? 'Client-2' : 'Client-1',
      siteId: isClient2 ? 's2' : 's1',
      siteName: isClient2 ? 'West Bay Site' : 'Lusail Site',
      timeIn: '08:00',
      timeOut: '17:00',
      breakHours: 1,
      totalHours: 8,
      normalHours: i % 7 === 3 ? 0 : 8,
      normalOtHours: 0,
      nightOtHours: 0,
      fridayOtHours: i % 7 === 3 ? 8 : 0,
      holidayOtHours: 0,
    };
  });

  return {
    id: 'e1__2026-12-01__2026-12-31',
    employeeId: 'e1',
    empNo: '2006',
    employeeName: 'NARESH ADHIKARI',
    qid: '29500000001',
    designation: 'MASON',
    payType: 'Hourly',
    periodKey: '2026-12',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    periodLabel: '1 Dec 2026 to 31 Dec 2026',
    primaryClientId: 'c1',
    primaryClientName: 'Client-1',
    primarySiteId: 's1',
    primarySiteName: 'Lusail Site',
    lines,
    totals: {
      workedDays: 31,
      absentDays: 0,
      leaveDays: 0,
      totalHours: 248,
      normalHours: 216,
      normalOtHours: 0,
      nightOtHours: 0,
      fridayOtHours: 32,
      holidayOtHours: 0,
      warningDaysCount: 0,
    },
    clientSummaries: [
      { clientId: 'c1', clientName: 'Client-1', siteId: 's1', siteName: 'Lusail Site', lineCount: 20, totalHours: 160, normalHours: 136, normalOtHours: 0, nightOtHours: 0, fridayOtHours: 24, holidayOtHours: 0 },
      { clientId: 'c2', clientName: 'Client-2', siteId: 's2', siteName: 'West Bay Site', lineCount: 11, totalHours: 88, normalHours: 80, normalOtHours: 0, nightOtHours: 0, fridayOtHours: 8, holidayOtHours: 0 },
    ],
    clientApprovals: {
      c1: { clientId: 'c1', clientName: 'Client-1', status: 'Contractor Approved', approvedBy: 'Client Rep 1', approvedAt: '2026-12-24T00:00:00Z' },
      c2: { clientId: 'c2', clientName: 'Client-2', status: 'Pending' },
    },
    status: 'Contractor Approved',
    employeeSignatureDataUrl: 'data:image/png;base64,EMP',
    supervisorApprovedBy: 'Site Eng Omar',
    supervisorApprovedAt: '2026-12-23T00:00:00Z',
    supervisorSignatureDataUrl: 'data:image/png;base64,SUP',
    contractorApprovedBy: 'Client Rep Main',
    contractorApprovedAt: '2026-12-24T00:00:00Z',
    contractorSignatureDataUrl: 'data:image/png;base64,CLI',
    auditLog: [],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-24T00:00:00Z',
    updatedBy: 'Admin',
  };
}

test('defaults to A4 Portrait with full employee details, Site Supervisor Signature, Client Approval, and stamp box', () => {
  const html = buildSingleTimesheetPrintHtml(makeFullMonthSheet(), company, {}, emp);
  assert.match(html, /@page\s*\{\s*size:\s*A4 portrait;/);
  assert.match(html, /NARESH ADHIKARI/);
  assert.match(html, /2006/);
  assert.match(html, /29500000001/);
  assert.match(html, /MASON/);
  assert.match(html, /Nepal/);
  assert.match(html, /Civil Operations/);
  assert.match(html, /External Partner Secondment/);
  assert.match(html, /Employee Signature/);
  assert.match(html, /Site Supervisor Signature/);
  assert.match(html, /Client Approval/);
  assert.match(html, /Company Stamp/);
  assert.match(html, /Site Eng Omar/);
  assert.match(html, /Client Rep Main/);
  assert.match(html, /data:image\/png;base64,SUP/);
  assert.match(html, /data:image\/png;base64,CLI/);
  assert.match(html, /Pro-Rata Client \/ Project Summary/);
});

test('supports disabling Site Supervisor Signature, Client Approval, Stamp Box, and Pro-Rata Summary, plus landscape mode', () => {
  const html = buildSingleTimesheetPrintHtml(
    makeFullMonthSheet(),
    company,
    {
      orientation: 'landscape',
      showEmployeeSignature: true,
      showSiteSupervisorSignature: false,
      showClientApproval: false,
      showStampBox: false,
      showProRataSummary: false,
    },
    emp
  );
  assert.match(html, /@page\s*\{\s*size:\s*A4 landscape;/);
  assert.match(html, /Employee Signature/);
  assert.doesNotMatch(html, /Site Supervisor Signature/);
  assert.doesNotMatch(html, /<div class="ts-sig-title">Client Approval<\/div>/);
  assert.doesNotMatch(html, /class="ts-stamp-box"/);
  assert.doesNotMatch(html, /Pro-Rata Client \/ Project Summary/);
});

test('supports client copy filtering and name overrides with HTML escaping', () => {
  const html = buildSingleTimesheetPrintHtml(
    makeFullMonthSheet(),
    company,
    {
      filterClientId: 'c1',
      supervisorNameOverride: 'Sup <Alpha>',
      clientApproverNameOverride: 'Client & Co',
    },
    emp
  );
  assert.match(html, /Client Copy/);
  assert.doesNotMatch(html, /Client Rep 1/);
  assert.match(html, /Sup &lt;Alpha&gt;/);
  assert.match(html, /Client &amp; Co/);
  assert.match(html, /160\.00/);
  assert.doesNotMatch(html, /West Bay Site/);
});
