import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultOutsideSponsorBuckets,
  planBulkOutsideSponsorClientAssignments,
  resolveClientForSlot,
  resolveDefaultSiteForClient,
} from './bulkClientAssignment';
import type { CompanyProfile, Employee } from '../types';
import type { ClientRecord, ClientSiteRecord, EmployeeAssignmentRecord } from '../types/operationsTypes';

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
  phone: '+97400000000',
  email: 'info@example.com',
  website: '',
  currency: 'QAR',
  logoUrl: '',
} as unknown as CompanyProfile;

const clients: ClientRecord[] = [
  {
    id: 'cl-2',
    code: 'ATC-CL-002',
    name: 'Client-2',
    type: 'Client',
    paymentTermsDays: 30,
    status: 'Active',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'Admin',
    updatedAt: '2026-01-01T00:00:00Z',
    updatedBy: 'Admin',
  },
  {
    id: 'cl-3',
    code: 'ATC-CL-003',
    name: 'Client-3',
    type: 'Client',
    paymentTermsDays: 30,
    status: 'Active',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'Admin',
    updatedAt: '2026-01-01T00:00:00Z',
    updatedBy: 'Admin',
  },
  {
    id: 'cl-1',
    code: 'ATC-CL-001',
    name: 'Client-1',
    type: 'Client',
    paymentTermsDays: 30,
    status: 'Active',
    createdAt: '2026-01-01T00:00:00Z',
    createdBy: 'Admin',
    updatedAt: '2026-01-01T00:00:00Z',
    updatedBy: 'Admin',
  },
];

const sites: ClientSiteRecord[] = [
  {
    id: 's-1',
    clientId: 'cl-1',
    code: 'CL1-S01',
    name: 'Lusail Tower Project',
    status: 'Active',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 's-2-old',
    clientId: 'cl-2',
    code: 'CL2-S00',
    name: 'Completed Old Site',
    status: 'Completed',
    createdAt: '2025-01-01T00:00:00Z',
    updatedAt: '2025-12-31T00:00:00Z',
  },
  {
    id: 's-2',
    clientId: 'cl-2',
    code: 'CL2-S01',
    name: 'West Bay Site',
    status: 'Active',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 's-3',
    clientId: 'cl-3',
    code: 'CL3-S01',
    name: 'Industrial Area Depot',
    status: 'Active',
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

function makeEmployees(countOutside: number, countCompany: number = 5): Employee[] {
  const list: Employee[] = [];
  for (let i = 1; i <= countCompany; i++) {
    list.push({
      id: `comp-emp-${i}`,
      empNo: String(2000 + i),
      name: `Staff ${i}`,
      designation: 'MANAGER',
      sponsor: 'Anupom Trading & Contracting Company',
      status: 'Active',
    } as Employee);
  }
  for (let i = 1; i <= countOutside; i++) {
    list.push({
      id: `ext-emp-${i}`,
      empNo: String(2005 + i),
      name: `Worker ${i}`,
      designation: i % 2 === 0 ? 'HELPER' : 'MASON',
      sponsor: 'External Manpower Secondment',
      status: 'Active',
    } as Employee);
  }
  return list;
}

test('resolveClientForSlot & resolveDefaultSiteForClient pick Client-1/2/3 and active projects', () => {
  assert.equal(resolveClientForSlot(clients, 1)?.id, 'cl-1');
  assert.equal(resolveClientForSlot(clients, 2)?.id, 'cl-2');
  assert.equal(resolveClientForSlot(clients, 3)?.id, 'cl-3');
  // Prefers Active site over Completed site
  assert.equal(resolveDefaultSiteForClient(sites, 'cl-2')?.id, 's-2');
});

test('buildDefaultOutsideSponsorBuckets defaults to 15/15/15 across Client-1, Client-2, Client-3', () => {
  const buckets = buildDefaultOutsideSponsorBuckets(clients, sites, 15);
  assert.equal(buckets.length, 3);
  assert.deepEqual(
    buckets.map(b => [b.clientId, b.siteId, b.count]),
    [
      ['cl-1', 's-1', 15],
      ['cl-2', 's-2', 15],
      ['cl-3', 's-3', 15],
    ]
  );
});

test('planBulkOutsideSponsorClientAssignments assigns 15/15/15 to outside-sponsored employees only and skips company staff', () => {
  const employees = makeEmployees(45, 5);
  const buckets = buildDefaultOutsideSponsorBuckets(clients, sites, 15);
  const plan = planBulkOutsideSponsorClientAssignments({
    employees,
    company,
    clients,
    sites,
    existingAssignments: [],
    buckets,
    effectiveDate: '2026-12-01',
    actorName: 'HR Admin',
    nowIso: '2026-12-24T10:00:00.000Z',
  });

  assert.equal(plan.outsideTotal, 45);
  assert.equal(plan.unassignedOutsideTotal, 45);
  assert.equal(plan.employeePatches.length, 45);
  assert.equal(plan.newAssignments.length, 45);
  assert.equal(plan.leftoverEmployees.length, 0);
  assert.equal(plan.warnings.length, 0);

  assert.equal(plan.buckets[0].assignedCount, 15);
  assert.equal(plan.buckets[0].siteName, 'Lusail Tower Project');
  assert.equal(plan.buckets[0].employees[0].empNo, '2006');
  assert.equal(plan.buckets[0].employees[14].empNo, '2020');

  assert.equal(plan.buckets[1].assignedCount, 15);
  assert.equal(plan.buckets[1].siteName, 'West Bay Site');
  assert.equal(plan.buckets[1].employees[0].empNo, '2021');
  assert.equal(plan.buckets[1].employees[14].empNo, '2035');

  assert.equal(plan.buckets[2].assignedCount, 15);
  assert.equal(plan.buckets[2].siteName, 'Industrial Area Depot');
  assert.equal(plan.buckets[2].employees[0].empNo, '2036');
  assert.equal(plan.buckets[2].employees[14].empNo, '2050');

  // Ensure company-sponsored staff are untouched
  assert.equal(plan.employeePatches.some(p => p.empNo === '2001'), false);
  // Ensure patch carries clientId, clientName, siteId, siteName, project
  assert.equal(plan.employeePatches[0].patch.project, 'Lusail Tower Project');
  assert.equal(plan.employeePatches[0].patch.clientId, 'cl-1');
  assert.equal(plan.employeePatches[0].patch.siteId, 's-1');
});

test('planBulkOutsideSponsorClientAssignments closes prior open assignment on reassignment and warns when site missing', () => {
  const employees = makeEmployees(2, 0);
  employees[0].clientId = 'cl-1';
  employees[0].clientName = 'Client-1';

  const existingAssignments: EmployeeAssignmentRecord[] = [
    {
      id: 'asgn-old-1',
      employeeId: employees[0].id,
      empNo: employees[0].empNo,
      employeeName: employees[0].name,
      clientId: 'cl-1',
      clientName: 'Client-1',
      fromDate: '2026-10-01',
      createdAt: '2026-10-01T00:00:00Z',
      createdBy: 'Admin',
    },
  ];

  // Test includeAlreadyAssigned = true and a client without any site in Clients Register
  const clientNoSite: ClientRecord = { ...clients[0], id: 'cl-x', code: 'ATC-CL-009', name: 'No Site Client' };
  const plan = planBulkOutsideSponsorClientAssignments({
    employees,
    company,
    clients: [...clients, clientNoSite],
    sites,
    existingAssignments,
    buckets: [{ clientId: 'cl-x', count: 1 }],
    effectiveDate: '2026-12-01',
    actorName: 'Admin',
    includeAlreadyAssigned: true,
    nowIso: '2026-12-24T10:00:00.000Z',
  });

  assert.equal(plan.closedUpdates.length, 1);
  assert.equal(plan.closedUpdates[0].id, 'asgn-old-1');
  assert.equal(plan.closedUpdates[0].toDate, '2026-11-30');
  assert.equal(plan.newAssignments[0].clientId, 'cl-x');
  assert.equal(plan.employeePatches[0].projectName, 'No Site Client');
  assert.equal(plan.warnings.length, 2); // missing site + 1 leftover employee
});
