/**
 * Pure planner for batch-assigning outside-sponsored employees to Clients/Contractors
 * and their Projects/Sites from the Clients Register (e.g. 15 / 15 / 15 across Client-1, Client-2, Client-3).
 */
import type { CompanyProfile, Employee } from '../types';
import type {
  ClientRecord,
  ClientSiteRecord,
  EmployeeAssignmentRecord,
} from '../types/operationsTypes';
import { planEmployeeAssignmentTransfer } from './clientRegisterUtils';
import { isOutsideSponsoredEmployee } from './standardTimesheetGenerator';

export interface ClientAssignmentBucket {
  clientId: string;
  siteId?: string;
  count: number;
}

export interface PlannedEmployeeClientPatch {
  employeeId: string;
  empNo: string;
  employeeName: string;
  designation: string;
  sponsor: string;
  previousClientName?: string;
  clientId: string;
  clientName: string;
  siteId?: string;
  siteName?: string;
  projectName: string;
  patch: Partial<Employee>;
}

export interface BulkClientAssignmentPlan {
  buckets: Array<{
    clientId: string;
    clientCode: string;
    clientName: string;
    siteId?: string;
    siteName?: string;
    requestedCount: number;
    assignedCount: number;
    hasSiteInRegister: boolean;
    employees: PlannedEmployeeClientPatch[];
  }>;
  employeePatches: PlannedEmployeeClientPatch[];
  closedUpdates: Array<{ id: string; toDate: string }>;
  newAssignments: EmployeeAssignmentRecord[];
  eligibleTotal: number;
  outsideTotal: number;
  unassignedOutsideTotal: number;
  leftoverEmployees: Employee[];
  warnings: string[];
}

function isEmployeeActiveForAssignment(emp: Employee): boolean {
  const status = String(emp.status || 'Active').trim().toLowerCase();
  if (status === 'inactive' || status === 'terminated' || status === 'resigned' || status === 'archived') {
    return false;
  }
  return true;
}

function compareByEmpNo(a: Employee, b: Employee): number {
  const na = Number(String(a.empNo || '').replace(/\D+/g, ''));
  const nb = Number(String(b.empNo || '').replace(/\D+/g, ''));
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb && na > 0 && nb > 0) {
    return na - nb;
  }
  const cmp = String(a.empNo || '').localeCompare(String(b.empNo || ''));
  if (cmp !== 0) return cmp;
  return String(a.name || '').localeCompare(String(b.name || ''));
}

/**
 * Finds the best matching client in Clients Register for slot 1, 2, or 3
 * (e.g., Client-1 / Client 1 / ATC-CL-001). Falls back to active clients ordered by code.
 */
export function resolveClientForSlot(clients: ClientRecord[], slotNumber: number): ClientRecord | undefined {
  const active = clients
    .filter(c => c.status !== 'Inactive')
    .sort((a, b) => a.code.localeCompare(b.code) || a.name.localeCompare(b.name));
  const pool = active.length > 0 ? active : [...clients].sort((a, b) => a.code.localeCompare(b.code));
  if (pool.length === 0) return undefined;

  const patterns = [
    new RegExp(`^client[\\s\\-_]*0*${slotNumber}$`, 'i'),
    new RegExp(`\\bclient[\\s\\-_]*0*${slotNumber}\\b`, 'i'),
    new RegExp(`cl[\\s\\-_]*0*${slotNumber}$`, 'i'),
  ];
  for (const re of patterns) {
    const found = pool.find(c => re.test(String(c.name || '').trim()) || re.test(String(c.code || '').trim()));
    if (found) return found;
  }
  return pool[slotNumber - 1];
}

/**
 * Selects the default project/site for a client from the Clients Register.
 * Prefers Active sites, then sorts deterministically by code/name.
 */
export function resolveDefaultSiteForClient(
  sites: ClientSiteRecord[],
  clientId: string
): ClientSiteRecord | undefined {
  const clientSites = sites.filter(s => s.clientId === clientId);
  if (clientSites.length === 0) return undefined;
  const sorted = [...clientSites].sort((a, b) => {
    const aActive = a.status === 'Active' ? 0 : 1;
    const bActive = b.status === 'Active' ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;
    return String(a.code || '').localeCompare(String(b.code || '')) || String(a.name || '').localeCompare(String(b.name || ''));
  });
  return sorted[0];
}

/**
 * Builds the default 15 / 15 / 15 allocation buckets for Client-1, Client-2, Client-3
 * paired with each client's primary project/site from the Clients Register.
 */
export function buildDefaultOutsideSponsorBuckets(
  clients: ClientRecord[],
  sites: ClientSiteRecord[],
  perClientCount: number = 15
): ClientAssignmentBucket[] {
  const used = new Set<string>();
  const buckets: ClientAssignmentBucket[] = [];

  for (const slot of [1, 2, 3]) {
    const matched = resolveClientForSlot(clients, slot);
    if (matched && !used.has(matched.id)) {
      used.add(matched.id);
      const site = resolveDefaultSiteForClient(sites, matched.id);
      buckets.push({
        clientId: matched.id,
        siteId: site?.id || '',
        count: perClientCount,
      });
    }
  }

  // If fewer than 3 matched by name, fill remaining from other available clients
  if (buckets.length < 3) {
    const sorted = [...clients].sort((a, b) => a.code.localeCompare(b.code) || a.name.localeCompare(b.name));
    for (const c of sorted) {
      if (used.has(c.id)) continue;
      used.add(c.id);
      const site = resolveDefaultSiteForClient(sites, c.id);
      buckets.push({
        clientId: c.id,
        siteId: site?.id || '',
        count: perClientCount,
      });
      if (buckets.length === 3) break;
    }
  }

  return buckets;
}

/**
 * Plans the bulk assignment of outside-sponsored employees across the supplied client buckets,
 * keeping Employee Directory records and Employee Assignment History in sync without overwriting history.
 */
export function planBulkOutsideSponsorClientAssignments(params: {
  employees: Employee[];
  company?: CompanyProfile | null;
  clients: ClientRecord[];
  sites: ClientSiteRecord[];
  existingAssignments: EmployeeAssignmentRecord[];
  buckets: ClientAssignmentBucket[];
  effectiveDate: string;
  actorName: string;
  includeAlreadyAssigned?: boolean;
  nowIso?: string;
}): BulkClientAssignmentPlan {
  const {
    employees,
    company,
    clients,
    sites,
    existingAssignments,
    buckets,
    effectiveDate,
    actorName,
    includeAlreadyAssigned = false,
    nowIso = new Date().toISOString(),
  } = params;

  const clientMap = new Map(clients.map(c => [c.id, c]));
  const siteMap = new Map(sites.map(s => [s.id, s]));

  const outsideEmployees = employees
    .filter(e => isEmployeeActiveForAssignment(e) && isOutsideSponsoredEmployee(e, company))
    .sort(compareByEmpNo);

  const unassignedOutside = outsideEmployees.filter(e => !String(e.clientId || '').trim());
  const pool = includeAlreadyAssigned ? outsideEmployees : unassignedOutside;

  const closedUpdates: Array<{ id: string; toDate: string }> = [];
  const newAssignments: EmployeeAssignmentRecord[] = [];
  const employeePatches: PlannedEmployeeClientPatch[] = [];
  const warnings: string[] = [];
  const plannedBuckets: BulkClientAssignmentPlan['buckets'] = [];

  // Track rolling assignments so multiple calls for the same employee won't conflict
  let cursor = 0;
  const rollingAssignments = [...existingAssignments];
  const cleanEffective = String(effectiveDate || '').trim().slice(0, 10) || nowIso.slice(0, 10);

  for (const bucket of buckets) {
    const client = clientMap.get(bucket.clientId);
    const requestedCount = Math.max(0, Math.floor(Number(bucket.count) || 0));
    if (!client) {
      if (requestedCount > 0) warnings.push('One allocation row does not have a valid client selected.');
      continue;
    }

    const explicitSite = bucket.siteId ? siteMap.get(bucket.siteId) : undefined;
    const site =
      explicitSite && explicitSite.clientId === client.id
        ? explicitSite
        : resolveDefaultSiteForClient(sites, client.id);

    const hasSiteInRegister = Boolean(site);
    if (!hasSiteInRegister && requestedCount > 0) {
      warnings.push(`${client.name} has no Project/Site in Clients Register — project will default to "${client.name}".`);
    }

    const slice = pool.slice(cursor, cursor + requestedCount);
    cursor += slice.length;

    const bucketPatches: PlannedEmployeeClientPatch[] = [];
    for (const emp of slice) {
      const projectName = site?.name || client.name;
      const patch: Partial<Employee> = {
        clientId: client.id,
        clientName: client.name,
        siteId: site?.id || '',
        siteName: site?.name || '',
        project: projectName,
        assignmentEffectiveDate: cleanEffective,
      };

      const plannedPatch: PlannedEmployeeClientPatch = {
        employeeId: emp.id,
        empNo: emp.empNo,
        employeeName: emp.name,
        designation: emp.designation || '',
        sponsor: emp.sponsor || '',
        previousClientName: emp.clientName || undefined,
        clientId: client.id,
        clientName: client.name,
        siteId: site?.id,
        siteName: site?.name,
        projectName,
        patch,
      };
      bucketPatches.push(plannedPatch);
      employeePatches.push(plannedPatch);

      const transfer = planEmployeeAssignmentTransfer(
        rollingAssignments,
        {
          employeeId: emp.id,
          empNo: emp.empNo,
          employeeName: emp.name,
          clientId: client.id,
          clientName: client.name,
          siteId: site?.id,
          siteName: site?.name,
          billingDesignation: emp.billingDesignation || emp.designation || undefined,
          effectiveDate: cleanEffective,
          remarks: `Bulk assigned via Employee Directory (${client.name}${site?.name ? ` / ${site.name}` : ''})`,
        },
        actorName,
        nowIso
      );

      closedUpdates.push(...transfer.closedUpdates);
      newAssignments.push(transfer.newRecord);
      // Reflect closure & new row for subsequent iterations
      const closedIds = new Set(transfer.closedUpdates.map(u => u.id));
      for (let i = 0; i < rollingAssignments.length; i++) {
        if (closedIds.has(rollingAssignments[i].id)) {
          const upd = transfer.closedUpdates.find(u => u.id === rollingAssignments[i].id);
          if (upd) rollingAssignments[i] = { ...rollingAssignments[i], toDate: upd.toDate };
        }
      }
      rollingAssignments.push(transfer.newRecord);
    }

    plannedBuckets.push({
      clientId: client.id,
      clientCode: client.code,
      clientName: client.name,
      siteId: site?.id,
      siteName: site?.name,
      requestedCount,
      assignedCount: bucketPatches.length,
      hasSiteInRegister,
      employees: bucketPatches,
    });
  }

  const leftoverEmployees = pool.slice(cursor);
  if (leftoverEmployees.length > 0) {
    warnings.push(`${leftoverEmployees.length} eligible outside-sponsored employee(s) remain unassigned after these allocations.`);
  }

  return {
    buckets: plannedBuckets,
    employeePatches,
    closedUpdates,
    newAssignments,
    eligibleTotal: pool.length,
    outsideTotal: outsideEmployees.length,
    unassignedOutsideTotal: unassignedOutside.length,
    leftoverEmployees,
    warnings,
  };
}
