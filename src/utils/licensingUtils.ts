import { Employee, TenantLicenseConfig } from '../types';
import { apiFetch } from './apiAuthFetch';

export const EXCEEDED_EMPLOYEES_ERROR_MESSAGE = "You Have exceeded the maximum Number of employees!!!";
export const DEFAULT_TENANT_ID = 'anupom_trading';

/**
 * Determine if an employee occupies an Active slot under license rules.
 * Inactive statuses (Inactive, Terminated, Resigned, Separated, Left) do NOT count,
 * automatically freeing up slots for reuse when an employee's status changes.
 */
export function isEmployeeActiveStatus(emp: Partial<Employee> | { status?: string; is_active?: boolean }): boolean {
  if (!emp) return false;

  if (typeof emp.is_active === 'boolean') {
    return emp.is_active;
  }

  const rawStatus = (emp.status || '').trim().toLowerCase();
  
  if (
    rawStatus === 'inactive' ||
    rawStatus === 'terminated' ||
    rawStatus === 'resigned' ||
    rawStatus === 'separated' ||
    rawStatus === 'left' ||
    rawStatus === 'disabled' ||
    rawStatus === 'archived'
  ) {
    return false;
  }

  return (
    rawStatus === 'active' ||
    rawStatus === 'probation' ||
    rawStatus === 'on leave' ||
    rawStatus === ''
  );
}

/**
 * Count active employees for a tenant
 */
export function countActiveEmployeesClient(
  employees: Employee[],
  tenantId: string = DEFAULT_TENANT_ID
): { activeCount: number; inactiveCount: number; totalCount: number } {
  let activeCount = 0;
  let inactiveCount = 0;

  employees.forEach(emp => {
    // If tenantId specified on employee, match it; otherwise assume master tenant
    const empTenant = (emp.tenantId || DEFAULT_TENANT_ID).trim().toLowerCase();
    if (empTenant === tenantId.trim().toLowerCase()) {
      if (isEmployeeActiveStatus(emp)) {
        activeCount++;
      } else {
        inactiveCount++;
      }
    }
  });

  return {
    activeCount,
    inactiveCount,
    totalCount: activeCount + inactiveCount
  };
}

/**
 * Client-side validation helper before network calls
 */
export function checkClientLicenseLimit(
  activeCount: number,
  maxLimit: number | null | undefined,
  isUnlimited: boolean | undefined
): { allowed: boolean; availableSlots: number | null; errorMessage?: string } {
  // Step A: Unlimited Check
  const unlimited = isUnlimited === true || maxLimit === null || maxLimit === undefined || maxLimit === -1;
  if (unlimited) {
    return {
      allowed: true,
      availableSlots: null
    };
  }

  // Step B: Active Count Check
  const numericLimit = Number(maxLimit);
  if (activeCount >= numericLimit) {
    return {
      allowed: false,
      availableSlots: 0,
      errorMessage: EXCEEDED_EMPLOYEES_ERROR_MESSAGE
    };
  }

  return {
    allowed: true,
    availableSlots: Math.max(0, numericLimit - activeCount)
  };
}

/**
 * Fetch tenant license from backend Express API
 */
export async function fetchTenantLicense(tenantId: string = DEFAULT_TENANT_ID): Promise<TenantLicenseConfig | null> {
  try {
    const res = await apiFetch(`/api/tenant/license?tenantId=${encodeURIComponent(tenantId)}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data.license || data;
  } catch (err) {
    console.error('Error fetching tenant license:', err);
    return null;
  }
}

/**
 * Save tenant license to backend Express API
 */
export async function saveTenantLicense(
  tenantId: string = DEFAULT_TENANT_ID,
  updates: Partial<TenantLicenseConfig>
): Promise<{ success: boolean; license?: TenantLicenseConfig; message?: string }> {
  try {
    const res = await apiFetch('/api/tenant/license', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId, ...updates })
    });
    const data = await res.json();
    return data;
  } catch (err: any) {
    return { success: false, message: err?.message || 'Failed updating license' };
  }
}

/**
 * Test validation endpoint (/api/employees/validate-limit)
 */
export async function testValidateLimitAPI(
  tenantId: string = DEFAULT_TENANT_ID,
  candidate: { status?: string; is_active?: boolean } = { status: 'Active' }
): Promise<{ status: number; data: any }> {
  try {
    const res = await apiFetch('/api/employees/validate-limit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tenantId, candidate })
    });
    const data = await res.json();
    return { status: res.status, data };
  } catch (err: any) {
    return { status: 500, data: { error: err?.message || 'Network error' } };
  }
}
