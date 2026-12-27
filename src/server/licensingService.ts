import fs from 'fs';
import path from 'path';
import { Request, Response, NextFunction } from 'express';
import { TenantLicenseConfig, Employee } from '../types';

/**
 * Super Admin Licensing & Tier Control Module
 * Enforces dynamic limits strictly on ACTIVE employees per tenant/organization,
 * with full support for an UNLIMITED tier and automatic slot reusability when
 * employees become inactive.
 */

const BACKUP_DIR = path.join(process.cwd(), 'data-backup');
const LICENSES_FILE = path.join(BACKUP_DIR, 'tenant-licenses.json');
const CENTRAL_BACKUP_FILE = path.join(BACKUP_DIR, 'central-ledger-backup.json');

// Exact string required by enterprise specification
export const EXCEEDED_EMPLOYEES_ERROR_MESSAGE = "You Have exceeded the maximum Number of employees!!!";

// Default Master Tenant License
export const DEFAULT_TENANT_ID = 'anupom_trading';
export const DEFAULT_LICENSE: TenantLicenseConfig = {
  tenantId: DEFAULT_TENANT_ID,
  tenantName: 'Anupom Trading & Contracting Company',
  tierName: 'Enterprise Unlimited Tier',
  max_employee_limit: -1, // -1 or null denotes Unlimited
  is_unlimited: true,      // True bypasses numerical active count check
  updatedAt: new Date().toISOString(),
  updatedBy: 'System Super Admin'
};

/**
 * Ensure storage directory exists
 */
function ensureStorage() {
  try {
    if (!fs.existsSync(BACKUP_DIR)) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
    }
  } catch (err) {
    console.warn('Licensing service warning: could not ensure backup directory:', err);
  }
}

/**
 * In-memory cache of tenant licenses
 */
let licensesCache: Record<string, TenantLicenseConfig> = {};

/**
 * Load persisted tenant licenses from disk
 */
export function loadLicenses(): Record<string, TenantLicenseConfig> {
  ensureStorage();
  try {
    if (fs.existsSync(LICENSES_FILE)) {
      const content = fs.readFileSync(LICENSES_FILE, 'utf-8');
      const parsed = JSON.parse(content);
      if (parsed && typeof parsed === 'object') {
        licensesCache = { ...parsed };
        return licensesCache;
      }
    }
  } catch (err) {
    console.warn('Failed reading tenant licenses file, using defaults:', err);
  }

  // Seed default license if not present
  licensesCache = { [DEFAULT_TENANT_ID]: { ...DEFAULT_LICENSE } };
  saveLicenses(licensesCache);
  return licensesCache;
}

/**
 * Persist tenant licenses to disk
 */
export function saveLicenses(data: Record<string, TenantLicenseConfig>) {
  ensureStorage();
  try {
    licensesCache = { ...data };
    fs.writeFileSync(LICENSES_FILE, JSON.stringify(licensesCache, null, 2), 'utf-8');
  } catch (err) {
    console.warn('Failed saving tenant licenses to disk:', err);
  }
}

/**
 * Get license for a specific tenant
 */
export function getTenantLicense(tenantId: string = DEFAULT_TENANT_ID): TenantLicenseConfig {
  if (!licensesCache || Object.keys(licensesCache).length === 0) {
    loadLicenses();
  }
  const normalizedId = (tenantId || DEFAULT_TENANT_ID).trim().toLowerCase();
  
  // Find matching tenant license (case-insensitive)
  const key = Object.keys(licensesCache).find(k => k.toLowerCase() === normalizedId);
  if (key && licensesCache[key]) {
    return licensesCache[key];
  }

  // Return default configuration if not specifically configured
  const newLic: TenantLicenseConfig = {
    ...DEFAULT_LICENSE,
    tenantId: tenantId || DEFAULT_TENANT_ID
  };
  licensesCache[tenantId || DEFAULT_TENANT_ID] = newLic;
  saveLicenses(licensesCache);
  return newLic;
}

/**
 * Update license configuration for a tenant (Super Admin operation)
 */
export function updateTenantLicense(
  tenantId: string = DEFAULT_TENANT_ID,
  updates: Partial<TenantLicenseConfig>
): TenantLicenseConfig {
  const current = getTenantLicense(tenantId);
  const isUnlimited = updates.is_unlimited !== undefined 
    ? Boolean(updates.is_unlimited) 
    : (updates.max_employee_limit === null || updates.max_employee_limit === -1 || (current.is_unlimited && updates.max_employee_limit === undefined));

  const updated: TenantLicenseConfig = {
    ...current,
    ...updates,
    tenantId: tenantId || current.tenantId || DEFAULT_TENANT_ID,
    is_unlimited: isUnlimited,
    max_employee_limit: isUnlimited 
      ? (updates.max_employee_limit ?? -1) 
      : (typeof updates.max_employee_limit === 'number' && updates.max_employee_limit > 0 ? updates.max_employee_limit : 50),
    updatedAt: new Date().toISOString()
  };

  licensesCache[updated.tenantId] = updated;
  saveLicenses(licensesCache);
  return updated;
}

/**
 * Helper to determine if an employee record or candidate has ACTIVE status.
 * Reusability of Inactive Slots:
 * 'inactive', 'terminated', 'resigned', 'separated' employees do NOT count against the active quota.
 */
export function isEmployeeActive(emp: Partial<Employee> | { status?: string; is_active?: boolean }): boolean {
  if (!emp) return false;

  // Direct boolean flag takes highest precedence if explicitly provided
  if (typeof emp.is_active === 'boolean') {
    return emp.is_active;
  }

  const rawStatus = (emp.status || '').trim().toLowerCase();
  
  // Explicit inactive status definitions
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

  // Active status definitions (Active, On Leave, Probation)
  return (
    rawStatus === 'active' ||
    rawStatus === 'probation' ||
    rawStatus === 'on leave' ||
    rawStatus === '' // default newly entered without status is treated as active candidate
  );
}

/**
 * Retrieve all employees for a tenant from server central backup or in-memory ledger
 */
export function getEmployeesForTenant(
  tenantId: string = DEFAULT_TENANT_ID,
  inMemoryEmployees?: Employee[]
): Employee[] {
  let list: Employee[] = [];

  // Check in-memory list first
  if (Array.isArray(inMemoryEmployees) && inMemoryEmployees.length > 0) {
    list = inMemoryEmployees;
  } else {
    // Read from central ledger backup on disk
    try {
      if (fs.existsSync(CENTRAL_BACKUP_FILE)) {
        const fileContent = fs.readFileSync(CENTRAL_BACKUP_FILE, 'utf-8');
        const parsed = JSON.parse(fileContent);
        if (parsed && Array.isArray(parsed.employees)) {
          list = parsed.employees;
        }
      }
    } catch (err) {
      console.warn('Could not read employees from central backup:', err);
    }
  }

  const normalizedTenant = (tenantId || DEFAULT_TENANT_ID).trim().toLowerCase();

  // If multi-tenant tagging is used, filter by tenant; otherwise Anupom Trading & Contracting Company is single primary tenant
  return list.filter(emp => {
    if (!emp.tenantId) return true; // Default shared tenant
    return emp.tenantId.trim().toLowerCase() === normalizedTenant;
  });
}

/**
 * Count ACTIVE employees for a specific tenant:
 * SQL Equivalent:
 * `SELECT COUNT(*) FROM employees WHERE tenant_id = :tenantId AND status = 'active'`
 */
export function countActiveEmployees(
  tenantId: string = DEFAULT_TENANT_ID,
  inMemoryEmployees?: Employee[]
): number {
  const allEmployees = getEmployeesForTenant(tenantId, inMemoryEmployees);
  return allEmployees.filter(emp => isEmployeeActive(emp)).length;
}

export interface LimitValidationResult {
  allowed: boolean;
  isUnlimited: boolean;
  activeCount: number;
  maxLimit: number | null;
  availableSlots: number | null;
  errorMessage?: string;
  statusCode?: number;
}

/**
 * Status-Aware & Unlimited-Check Validation Logic:
 * 
 * Step A (Unlimited Check):
 * First, check if the tenant's license is marked as unlimited (max_employee_limit IS NULL,
 * max_employee_limit == -1, or is_unlimited == true). If unlimited, bypass the count check entirely.
 * 
 * Step B (Active Count Check):
 * If a numerical limit is set, query only the active employees for the specific tenant:
 *   SELECT COUNT(*) FROM employees WHERE tenant_id = :tenantId AND status = 'active'
 * Compare active_count against max_employee_limit.
 * 
 * If active_count >= max_employee_limit, block creation and return:
 *   "You Have exceeded the maximum Number of employees!!!"
 */
export function checkActiveEmployeeLimit(
  tenantId: string = DEFAULT_TENANT_ID,
  candidate?: Partial<Employee> | { status?: string; is_active?: boolean },
  inMemoryEmployees?: Employee[]
): LimitValidationResult {
  const license = getTenantLicense(tenantId);

  // STEP A: UNLIMITED CHECK
  const isUnlimited = (
    license.is_unlimited === true ||
    license.max_employee_limit === null ||
    license.max_employee_limit === undefined ||
    license.max_employee_limit === -1 ||
    license.max_employee_limit <= 0
  );

  const activeCount = countActiveEmployees(tenantId, inMemoryEmployees);

  if (isUnlimited) {
    return {
      allowed: true,
      isUnlimited: true,
      activeCount,
      maxLimit: -1,
      availableSlots: null
    };
  }

  const maxLimit = license.max_employee_limit as number;

  // STEP B: CANDIDATE STATUS CHECK
  // If the employee being registered is specifically marked as inactive,
  // they do not take up an active slot!
  if (candidate && !isEmployeeActive(candidate)) {
    return {
      allowed: true,
      isUnlimited: false,
      activeCount,
      maxLimit,
      availableSlots: Math.max(0, maxLimit - activeCount)
    };
  }

  // STEP C: ACTIVE COUNT CHECK AGAINST DYNAMIC NUMERICAL LIMIT
  if (activeCount >= maxLimit) {
    return {
      allowed: false,
      isUnlimited: false,
      activeCount,
      maxLimit,
      availableSlots: 0,
      statusCode: 403,
      errorMessage: EXCEEDED_EMPLOYEES_ERROR_MESSAGE
    };
  }

  return {
    allowed: true,
    isUnlimited: false,
    activeCount,
    maxLimit,
    availableSlots: Math.max(0, maxLimit - activeCount)
  };
}

/**
 * Express Middleware:
 * Executes whenever a request is made to add, enroll, or activate an employee.
 * Blocks the creation/enrollment transaction with HTTP 403 if the active limit is reached.
 */
export function checkActiveEmployeeLimitMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const tenantId = (
      req.body?.tenantId ||
      req.params?.tenantId ||
      req.headers['x-tenant-id'] ||
      DEFAULT_TENANT_ID
    ) as string;

    const candidateData = req.body || {};

    const validation = checkActiveEmployeeLimit(tenantId, candidateData);

    if (!validation.allowed) {
      return res.status(403).json({
        success: false,
        error: EXCEEDED_EMPLOYEES_ERROR_MESSAGE,
        message: EXCEEDED_EMPLOYEES_ERROR_MESSAGE,
        statusCode: 403,
        details: {
          tenantId,
          active_count: validation.activeCount,
          max_employee_limit: validation.maxLimit,
          is_unlimited: false
        }
      });
    }

    // Attach license info to request for downstream handlers
    (req as any).tenantLicense = {
      tenantId,
      isUnlimited: validation.isUnlimited,
      activeCount: validation.activeCount,
      maxLimit: validation.maxLimit
    };

    return next();
  } catch (err: any) {
    console.error('Error in checkActiveEmployeeLimitMiddleware:', err);
    return res.status(500).json({ error: 'Internal licensing validation error' });
  }
}
