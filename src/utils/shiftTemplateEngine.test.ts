import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Employee, LeaveRequest, PublicHoliday } from '../types';
import type {
  ClientSiteRecord,
  EmployeeAssignmentRecord,
  ShiftTemplateRecord,
  TimesheetRecord,
} from '../types/operationsTypes';
import {
  previewApplyDefaultTime,
  resolveShiftTemplateForContext,
} from './shiftTemplateEngine';
import { getTimesheetId } from './timesheetEngine';

const makeTpl = (overrides: Partial<ShiftTemplateRecord>): ShiftTemplateRecord => ({
  id: 'tpl-1',
  name: 'Base Template',
  scopeType: 'Client',
  scopeId: 'cli-1',
  scopeName: 'Client A',
  timeIn: '08:00',
  timeOut: '17:00',
  breakHours: 1,
  weeklyOffDay: 5,
  effectiveFrom: '2026-01-01',
  isActive: true,
  createdAt: '2026-01-01T00:00:00Z',
  createdBy: 'Tester',
  updatedAt: '2026-01-01T00:00:00Z',
  updatedBy: 'Tester',
  ...overrides,
});

const makeEmp = (overrides: Partial<Employee> = {}): Employee =>
  ({
    id: 'emp-1',
    empNo: '2001',
    name: 'Test Worker',
    qid: '29000000001',
    nationality: 'India',
    designation: 'Helper',
    billingDesignation: 'Skilled Helper',
    department: 'Operations',
    sponsor: 'Outside',
    payType: 'Hourly',
    basicSalary: 0,
    status: 'Active',
    doj: '2026-01-01',
    clientId: 'cli-1',
    clientName: 'Client A',
    siteId: 'site-1',
    siteName: 'Site North',
    ...overrides,
  }) as Employee;

const makeSite = (overrides: Partial<ClientSiteRecord> = {}): ClientSiteRecord => ({
  id: 'site-1',
  clientId: 'cli-1',
  projectId: 'proj-1',
  code: 'SITE-01',
  name: 'Site North',
  location: 'Lusail',
  job: 'Insulation Works',
  contractPoRef: 'PO-12345',
  status: 'Active',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  ...overrides,
});

const makeHoliday = (id: string, title: string, date: string): PublicHoliday => ({
  id,
  title,
  titleArabic: '',
  startDate: date,
  endDate: date,
  daysCount: 1,
  isMandatory: true,
});

describe('resolveShiftTemplateForContext', () => {
  it('enforces priority: Site > Project > Client > Location > Company Default', () => {
    const templates: ShiftTemplateRecord[] = [
      makeTpl({ id: 't-loc', name: 'Location Shift', scopeType: 'Location', scopeId: '', location: 'Lusail', timeIn: '06:00', timeOut: '15:00' }),
      makeTpl({ id: 't-cli', name: 'Client Shift', scopeType: 'Client', scopeId: 'cli-1', timeIn: '07:00', timeOut: '16:00' }),
      makeTpl({ id: 't-prj', name: 'Project Shift', scopeType: 'Project', scopeId: 'proj-1', timeIn: '07:30', timeOut: '16:30' }),
      makeTpl({ id: 't-site', name: 'Site Shift', scopeType: 'Site', scopeId: 'site-1', timeIn: '06:30', timeOut: '17:30' }),
    ];

    const s1 = resolveShiftTemplateForContext({
      templates,
      clientId: 'cli-1',
      projectId: 'proj-1',
      siteId: 'site-1',
      location: 'Lusail',
      date: '2026-05-10',
    });
    assert.equal(s1.source, 'Site');
    assert.equal(s1.templateId, 't-site');

    const s2 = resolveShiftTemplateForContext({
      templates: templates.filter(t => t.id !== 't-site'),
      clientId: 'cli-1',
      projectId: 'proj-1',
      siteId: 'site-1',
      location: 'Lusail',
      date: '2026-05-10',
    });
    assert.equal(s2.source, 'Project');
    assert.equal(s2.templateId, 't-prj');

    const s3 = resolveShiftTemplateForContext({
      templates: templates.filter(t => t.id !== 't-site' && t.id !== 't-prj'),
      clientId: 'cli-1',
      projectId: 'proj-1',
      siteId: 'site-1',
      location: 'Lusail',
      date: '2026-05-10',
    });
    assert.equal(s3.source, 'Client');
    assert.equal(s3.templateId, 't-cli');

    const s4 = resolveShiftTemplateForContext({
      templates: templates.filter(t => t.id === 't-loc'),
      clientId: 'cli-1',
      projectId: 'proj-1',
      siteId: 'site-1',
      location: 'lusail',
      date: '2026-05-10',
    });
    assert.equal(s4.source, 'Location');
    assert.equal(s4.templateId, 't-loc');

    const s5 = resolveShiftTemplateForContext({
      templates: [],
      clientId: 'cli-1',
      projectId: 'proj-1',
      siteId: 'site-1',
      location: 'Doha',
      date: '2026-05-10',
    });
    assert.equal(s5.source, 'Company Default');
    assert.equal(s5.timeIn, '08:00');
  });

  it('respects effectiveFrom, effectiveTo, and isActive flags', () => {
    const templates: ShiftTemplateRecord[] = [
      makeTpl({
        id: 't-inactive',
        scopeType: 'Site',
        scopeId: 'site-1',
        isActive: false,
        timeIn: '05:00',
        timeOut: '14:00',
      }),
      makeTpl({
        id: 't-expired',
        scopeType: 'Project',
        scopeId: 'proj-1',
        effectiveFrom: '2026-01-01',
        effectiveTo: '2026-03-31',
        timeIn: '06:00',
        timeOut: '15:00',
      }),
      makeTpl({
        id: 't-active',
        scopeType: 'Client',
        scopeId: 'cli-1',
        effectiveFrom: '2026-04-01',
        timeIn: '07:00',
        timeOut: '16:00',
      }),
    ];

    const may = resolveShiftTemplateForContext({
      templates,
      clientId: 'cli-1',
      projectId: 'proj-1',
      siteId: 'site-1',
      date: '2026-05-10',
    });
    assert.equal(may.templateId, 't-active');

    const feb = resolveShiftTemplateForContext({
      templates,
      clientId: 'cli-1',
      projectId: 'proj-1',
      siteId: 'site-1',
      date: '2026-02-10',
    });
    assert.equal(feb.templateId, 't-expired');
  });
});

describe('previewApplyDefaultTime', () => {
  it('respects DOJ, LWD, assignment bounds, approved leave, holidays, and Fridays', () => {
    // May 2026: 2026-05-01 is Friday
    const emp = makeEmp({ doj: '2026-05-03', lastWorkingDay: '2026-05-07' });
    const site = makeSite();
    const assignments: EmployeeAssignmentRecord[] = [
      {
        id: 'asg-1',
        employeeId: 'emp-1',
        empNo: '2001',
        employeeName: 'Test Worker',
        clientId: 'cli-1',
        clientName: 'Client A',
        siteId: 'site-1',
        siteName: 'Site North',
        fromDate: '2026-05-01',
        toDate: '2026-05-06',
        createdAt: '2026-05-01T00:00:00Z',
        createdBy: 'Tester',
      },
    ];
    const holidays: PublicHoliday[] = [makeHoliday('h-1', 'Test Holiday', '2026-05-05')];
    const leaveRequests: LeaveRequest[] = [
      {
        id: 'lr-1',
        employeeId: 'emp-1',
        leaveType: 'Sick Leave',
        status: 'Approved',
        startDate: '2026-05-04',
        endDate: '2026-05-04',
      } as LeaveRequest,
    ];

    const res = previewApplyDefaultTime({
      employees: [emp],
      assignments,
      sites: [site],
      existingTimesheets: [],
      templates: [makeTpl({ timeIn: '07:00', timeOut: '17:00', breakHours: 1 })],
      holidays,
      leaveRequests,
      periodStart: '2026-05-01',
      periodEnd: '2026-05-08',
      scopeFilter: { siteIds: ['site-1'] },
    });

    assert.equal(res.previews.length, 1);
    const prev = res.previews[0];
    // 05-01 (Fri, before DOJ), 05-02 (before DOJ), 05-07 (after assignment), 05-08 (after LWD & assignment) => 4 skipped emp/assign
    assert.equal(prev.daysSkippedEmploymentOrAssign, 4);
    assert.equal(prev.daysSkippedLeave, 1); // 05-04
    assert.equal(prev.daysSkippedHoliday, 1); // 05-05
    // Filled: 05-03 (Sun) and 05-06 (Wed)
    assert.equal(prev.daysToFill, 2);
    assert.equal(res.generatedSheets.length, 1);
    const sheet = res.generatedSheets[0];
    assert.equal(sheet.lines.find(l => l.date === '2026-05-04')?.attendanceFlag, 'Leave');
    assert.equal(sheet.lines.find(l => l.date === '2026-05-05')?.totalHours, 0);
    assert.equal(sheet.lines.find(l => l.date === '2026-05-03')?.source, 'DefaultTemplate');
    assert.equal(sheet.lines.find(l => l.date === '2026-05-06')?.source, 'DefaultTemplate');
  });

  it('skips Fridays unless includeWeeklyOff is true, and skips public holidays unless includeHolidays is true', () => {
    const emp = makeEmp();
    const site = makeSite();
    const holidays: PublicHoliday[] = [makeHoliday('h-1', 'National Day', '2026-05-04')];

    const defaultRun = previewApplyDefaultTime({
      employees: [emp],
      assignments: [],
      sites: [site],
      existingTimesheets: [],
      templates: [makeTpl({ timeIn: '08:00', timeOut: '17:00', breakHours: 1 })],
      holidays,
      leaveRequests: [],
      periodStart: '2026-05-01', // Friday
      periodEnd: '2026-05-04', // Monday (Holiday)
      scopeFilter: { clientIds: ['cli-1'] },
    });
    assert.equal(defaultRun.previews[0].daysSkippedOff, 1);
    assert.equal(defaultRun.previews[0].daysSkippedHoliday, 1);
    assert.equal(defaultRun.previews[0].daysToFill, 2);

    const optInRun = previewApplyDefaultTime({
      employees: [emp],
      assignments: [],
      sites: [site],
      existingTimesheets: [],
      templates: [makeTpl({ timeIn: '08:00', timeOut: '17:00', breakHours: 1 })],
      holidays,
      leaveRequests: [],
      periodStart: '2026-05-01',
      periodEnd: '2026-05-04',
      scopeFilter: { clientIds: ['cli-1'] },
      includeWeeklyOff: true,
      includeHolidays: true,
    });
    assert.equal(optInRun.previews[0].daysSkippedOff, 0);
    assert.equal(optInRun.previews[0].daysSkippedHoliday, 0);
    assert.equal(optInRun.previews[0].daysToFill, 4);
  });

  it('never overwrites Manual/Excel/Attendance/Bulk/Locked lines, and overwrites Draft DefaultTemplate only when overwriteDrafts is true', () => {
    const emp = makeEmp();
    const site = makeSite();
    const existingDraft: TimesheetRecord = {
      id: getTimesheetId('emp-1', '2026-05-01', '2026-05-05'),
      employeeId: 'emp-1',
      empNo: '2001',
      employeeName: 'Test Worker',
      qid: '29000000001',
      designation: 'Helper',
      payType: 'Hourly',
      isRamadanEligible: true,
      periodKey: '2026-05',
      periodStart: '2026-05-01',
      periodEnd: '2026-05-05',
      periodLabel: 'May 2026',
      status: 'Draft',
      primaryClientId: 'cli-1',
      primaryClientName: 'Client A',
      primarySiteId: 'site-1',
      primarySiteName: 'Site North',
      lines: [
        {
          id: 'l-2',
          date: '2026-05-02',
          dayLabel: 'Sat',
          dayType: 'Regular',
          attendanceFlag: 'Work',
          clientId: 'cli-1',
          clientName: 'Client A',
          siteId: 'site-1',
          siteName: 'Site North',
          timeIn: '09:00',
          timeOut: '18:00',
          breakHours: 1,
          directEntry: false,
          directHoursEntry: 0,
          totalHours: 8,
          normalHours: 8,
          normalOtHours: 0,
          nightOtHours: 0,
          fridayOtHours: 0,
          holidayOtHours: 0,
          remarks: 'Manual edit',
          source: 'Manual',
        },
        {
          id: 'l-3',
          date: '2026-05-03',
          dayLabel: 'Sun',
          dayType: 'Regular',
          attendanceFlag: 'Work',
          clientId: 'cli-1',
          clientName: 'Client A',
          siteId: 'site-1',
          siteName: 'Site North',
          timeIn: '08:00',
          timeOut: '17:00',
          breakHours: 1,
          directEntry: false,
          directHoursEntry: 0,
          totalHours: 8,
          normalHours: 8,
          normalOtHours: 0,
          nightOtHours: 0,
          fridayOtHours: 0,
          holidayOtHours: 0,
          remarks: 'Excel import',
          source: 'Excel',
        },
        {
          id: 'l-4',
          date: '2026-05-04',
          dayLabel: 'Mon',
          dayType: 'Regular',
          attendanceFlag: 'Work',
          clientId: 'cli-1',
          clientName: 'Client A',
          siteId: 'site-1',
          siteName: 'Site North',
          timeIn: '08:00',
          timeOut: '17:00',
          breakHours: 1,
          directEntry: false,
          directHoursEntry: 0,
          totalHours: 8,
          normalHours: 8,
          normalOtHours: 0,
          nightOtHours: 0,
          fridayOtHours: 0,
          holidayOtHours: 0,
          remarks: 'Shift: Old',
          source: 'DefaultTemplate',
        },
      ],
      totals: {
        totalHours: 24,
        normalHours: 24,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
        workedDays: 3,
        absentDays: 0,
        leaveDays: 0,
        warningDaysCount: 0,
      },
      clientSummaries: [],
      clientApprovals: {},
      auditLog: [],
      createdAt: '2026-05-01T00:00:00Z',
      updatedAt: '2026-05-01T00:00:00Z',
      updatedBy: 'Tester',
    };

    const keepDrafts = previewApplyDefaultTime({
      employees: [emp],
      assignments: [],
      sites: [site],
      existingTimesheets: [existingDraft],
      templates: [makeTpl({ timeIn: '06:00', timeOut: '16:00', breakHours: 1 })],
      holidays: [],
      leaveRequests: [],
      periodStart: '2026-05-01',
      periodEnd: '2026-05-05',
      scopeFilter: {},
      overwriteDrafts: false,
    });
    // 05-01 skipped (Fri), 05-02/03/04 protected, only 05-05 filled
    assert.equal(keepDrafts.previews[0].daysSkippedManualOrLocked, 3);
    assert.equal(keepDrafts.previews[0].daysToFill, 1);

    const overwriteDrafts = previewApplyDefaultTime({
      employees: [emp],
      assignments: [],
      sites: [site],
      existingTimesheets: [existingDraft],
      templates: [makeTpl({ timeIn: '06:00', timeOut: '16:00', breakHours: 1 })],
      holidays: [],
      leaveRequests: [],
      periodStart: '2026-05-01',
      periodEnd: '2026-05-05',
      scopeFilter: {},
      overwriteDrafts: true,
    });
    // 05-02 (Manual) and 05-03 (Excel) stay protected; 05-04 (DefaultTemplate) + 05-05 (blank) filled
    assert.equal(overwriteDrafts.previews[0].daysSkippedManualOrLocked, 2);
    assert.equal(overwriteDrafts.previews[0].daysToFill, 2);
    const updatedSheet = overwriteDrafts.generatedSheets[0];
    assert.equal(updatedSheet.lines.find(l => l.date === '2026-05-02')?.remarks, 'Manual edit');
    assert.equal(updatedSheet.lines.find(l => l.date === '2026-05-03')?.remarks, 'Excel import');
    assert.equal(updatedSheet.lines.find(l => l.date === '2026-05-04')?.timeIn, '06:00');

    // Locked / Sent to Client sheets are skipped completely
    const sentSheet: TimesheetRecord = { ...existingDraft, status: 'Sent to Client' };
    const lockedRun = previewApplyDefaultTime({
      employees: [emp],
      assignments: [],
      sites: [site],
      existingTimesheets: [sentSheet],
      templates: [makeTpl({})],
      holidays: [],
      leaveRequests: [],
      periodStart: '2026-05-01',
      periodEnd: '2026-05-05',
      scopeFilter: {},
      overwriteDrafts: true,
    });
    assert.equal(lockedRun.previews[0].sheetLocked, true);
    assert.equal(lockedRun.generatedSheets.length, 0);
    assert.equal(lockedRun.totals.employeesSkippedLocked, 1);
  });
});
