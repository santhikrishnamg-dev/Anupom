import { Employee, LeaveRequest } from '../types';
import { CanonicalEmployeeCategory, getEmployeeCategory } from './categoryUtils';

export const MONTH_SHORT_NAMES = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
] as const;

export const MONTH_FULL_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
] as const;

const DAY_MS = 1000 * 60 * 60 * 24;

export function parseIsoToUtcMs(iso: string | undefined): number | null {
  if (!iso) return null;
  const clean = String(iso).trim().slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return null;
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  return Date.UTC(y, m - 1, d);
}

export function getMonthDateBounds(year: number, monthIndex: number): {
  monthStart: string;
  monthEnd: string;
  daysInMonth: number;
} {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const mm = String(monthIndex + 1).padStart(2, '0');
  const dd = String(daysInMonth).padStart(2, '0');
  return {
    monthStart: `${year}-${mm}-01`,
    monthEnd: `${year}-${mm}-${dd}`,
    daysInMonth
  };
}

export function doesRequestOverlapRange(req: LeaveRequest, rangeStart: string, rangeEnd: string): boolean {
  if (!req.startDate || !req.endDate) return false;
  const s = req.startDate.slice(0, 10);
  const e = req.endDate.slice(0, 10);
  return s <= rangeEnd && e >= rangeStart;
}

export function doesRequestOverlapMonth(req: LeaveRequest, year: number, monthIndex: number): boolean {
  const { monthStart, monthEnd } = getMonthDateBounds(year, monthIndex);
  return doesRequestOverlapRange(req, monthStart, monthEnd);
}

export function getRequestDaysInRange(req: LeaveRequest, rangeStart: string, rangeEnd: string): number {
  if (!req.startDate || !req.endDate) return 0;
  const s = req.startDate.slice(0, 10) < rangeStart ? rangeStart : req.startDate.slice(0, 10);
  const e = req.endDate.slice(0, 10) > rangeEnd ? rangeEnd : req.endDate.slice(0, 10);
  if (s > e) return 0;
  const sMs = parseIsoToUtcMs(s);
  const eMs = parseIsoToUtcMs(e);
  if (sMs === null || eMs === null) return 0;
  return Math.max(0, Math.round((eMs - sMs) / DAY_MS) + 1);
}

export function getRequestDaysInMonth(req: LeaveRequest, year: number, monthIndex: number): number {
  const { monthStart, monthEnd } = getMonthDateBounds(year, monthIndex);
  return getRequestDaysInRange(req, monthStart, monthEnd);
}

export function formatLeaveStatusLabel(status: string): 'Approved' | 'Rejected' | 'Cancelled' | 'Pending' {
  if (status === 'Approved') return 'Approved';
  if (status === 'Rejected') return 'Rejected';
  if (status === 'Cancelled') return 'Cancelled';
  return 'Pending';
}

export function formatReadableDate(iso: string | undefined): string {
  if (!iso) return '—';
  const ms = parseIsoToUtcMs(iso);
  if (ms === null) return iso;
  const dt = new Date(ms);
  const d = dt.getUTCDate();
  const m = MONTH_SHORT_NAMES[dt.getUTCMonth()];
  const y = dt.getUTCFullYear();
  return `${d} ${m} ${y}`;
}

export function formatReadableDateRange(start: string | undefined, end: string | undefined): string {
  if (!start) return '—';
  if (!end || start.slice(0, 10) === end.slice(0, 10)) {
    return formatReadableDate(start);
  }
  return `${formatReadableDate(start)} – ${formatReadableDate(end)}`;
}

/**
 * Resolves the canonical employee category ('HO Staff' | 'Site Staff' | 'Site Workers')
 * for a leave request using the live Employee Directory record when available.
 */
export function resolveRequestCanonicalCategory(
  req: LeaveRequest,
  employees: Employee[]
): CanonicalEmployeeCategory {
  const emp = employees.find(
    e => e.id === req.employeeId || (req.empNo && e.empNo && e.empNo === req.empNo)
  );
  if (emp) {
    return getEmployeeCategory(emp) as CanonicalEmployeeCategory;
  }
  return getEmployeeCategory({
    category: req.applicantCategory === 'Worker' ? 'Workers' : 'Staff',
    designation: req.designation || '',
    department: req.department || ''
  }) as CanonicalEmployeeCategory;
}

export interface SameCategoryOverlapPartner {
  otherRequestId: string;
  otherEmployeeId: string;
  otherEmployeeName: string;
  otherEmpNo?: string;
  otherStatus: string;
  otherStartDate: string;
  otherEndDate: string;
  overlapStart: string;
  overlapEnd: string;
  overlapDays: number;
  category: CanonicalEmployeeCategory;
}

export interface SameCategoryOverlapInfo {
  requestId: string;
  category: CanonicalEmployeeCategory;
  partners: SameCategoryOverlapPartner[];
  totalOverlapDays: number;
}

export interface SameCategoryOverlapGroup {
  category: CanonicalEmployeeCategory;
  requestCount: number;
  employeeNames: string[];
  overlapStart: string;
  overlapEnd: string;
}

export interface SameCategoryOverlapResult {
  byRequestId: Record<string, SameCategoryOverlapInfo>;
  groups: SameCategoryOverlapGroup[];
  overlappingRequestCount: number;
}

/**
 * Detects overlapping leave applications (Pending or Approved; excludes Rejected & Cancelled)
 * among employees belonging to the SAME canonical employee category
 * ('HO Staff', 'Site Staff', or 'Site Workers').
 */
export function detectSameCategoryOverlaps(
  requests: LeaveRequest[],
  employees: Employee[],
  scope?: { year?: number; monthIndex?: number }
): SameCategoryOverlapResult {
  let rangeStart: string | null = null;
  let rangeEnd: string | null = null;

  if (scope?.year !== undefined) {
    if (scope.monthIndex !== undefined) {
      const bounds = getMonthDateBounds(scope.year, scope.monthIndex);
      rangeStart = bounds.monthStart;
      rangeEnd = bounds.monthEnd;
    } else {
      rangeStart = `${scope.year}-01-01`;
      rangeEnd = `${scope.year}-12-31`;
    }
  }

  const eligible = requests.filter(req => {
    if (!req.startDate || !req.endDate) return false;
    if (req.status === 'Rejected' || req.status === 'Cancelled') return false;
    if (rangeStart && rangeEnd) {
      return doesRequestOverlapRange(req, rangeStart, rangeEnd);
    }
    return true;
  });

  const catMap = new Map<string, CanonicalEmployeeCategory>();
  eligible.forEach(req => {
    catMap.set(req.id, resolveRequestCanonicalCategory(req, employees));
  });

  const byRequestId: Record<string, SameCategoryOverlapInfo> = {};

  for (let i = 0; i < eligible.length; i++) {
    const a = eligible[i];
    const catA = catMap.get(a.id)!;
    const aStart = rangeStart && a.startDate.slice(0, 10) < rangeStart ? rangeStart : a.startDate.slice(0, 10);
    const aEnd = rangeEnd && a.endDate.slice(0, 10) > rangeEnd ? rangeEnd : a.endDate.slice(0, 10);

    for (let j = i + 1; j < eligible.length; j++) {
      const b = eligible[j];
      if (a.employeeId === b.employeeId) continue;
      const catB = catMap.get(b.id)!;
      if (catA !== catB) continue;

      const bStart = rangeStart && b.startDate.slice(0, 10) < rangeStart ? rangeStart : b.startDate.slice(0, 10);
      const bEnd = rangeEnd && b.endDate.slice(0, 10) > rangeEnd ? rangeEnd : b.endDate.slice(0, 10);

      const ovStart = aStart > bStart ? aStart : bStart;
      const ovEnd = aEnd < bEnd ? aEnd : bEnd;
      if (ovStart > ovEnd) continue;

      const ovStartMs = parseIsoToUtcMs(ovStart);
      const ovEndMs = parseIsoToUtcMs(ovEnd);
      if (ovStartMs === null || ovEndMs === null) continue;
      const overlapDays = Math.max(1, Math.round((ovEndMs - ovStartMs) / DAY_MS) + 1);

      if (!byRequestId[a.id]) {
        byRequestId[a.id] = { requestId: a.id, category: catA, partners: [], totalOverlapDays: 0 };
      }
      if (!byRequestId[b.id]) {
        byRequestId[b.id] = { requestId: b.id, category: catB, partners: [], totalOverlapDays: 0 };
      }

      byRequestId[a.id].partners.push({
        otherRequestId: b.id,
        otherEmployeeId: b.employeeId,
        otherEmployeeName: b.employeeName,
        otherEmpNo: b.empNo,
        otherStatus: b.status,
        otherStartDate: b.startDate,
        otherEndDate: b.endDate,
        overlapStart: ovStart,
        overlapEnd: ovEnd,
        overlapDays,
        category: catA
      });
      byRequestId[a.id].totalOverlapDays = Math.max(byRequestId[a.id].totalOverlapDays, overlapDays);

      byRequestId[b.id].partners.push({
        otherRequestId: a.id,
        otherEmployeeId: a.employeeId,
        otherEmployeeName: a.employeeName,
        otherEmpNo: a.empNo,
        otherStatus: a.status,
        otherStartDate: a.startDate,
        otherEndDate: a.endDate,
        overlapStart: ovStart,
        overlapEnd: ovEnd,
        overlapDays,
        category: catB
      });
      byRequestId[b.id].totalOverlapDays = Math.max(byRequestId[b.id].totalOverlapDays, overlapDays);
    }
  }

  // Group summary per category
  const catSummary = new Map<CanonicalEmployeeCategory, {
    names: Set<string>;
    reqIds: Set<string>;
    minStart: string;
    maxEnd: string;
  }>();

  Object.values(byRequestId).forEach(info => {
    const req = eligible.find(r => r.id === info.requestId);
    if (!req) return;
    const entry = catSummary.get(info.category) || {
      names: new Set<string>(),
      reqIds: new Set<string>(),
      minStart: '9999-12-31',
      maxEnd: '0000-01-01'
    };
    entry.names.add(req.employeeName);
    entry.reqIds.add(req.id);
    info.partners.forEach(p => {
      if (p.overlapStart < entry.minStart) entry.minStart = p.overlapStart;
      if (p.overlapEnd > entry.maxEnd) entry.maxEnd = p.overlapEnd;
    });
    catSummary.set(info.category, entry);
  });

  const groups: SameCategoryOverlapGroup[] = Array.from(catSummary.entries()).map(([category, v]) => ({
    category,
    requestCount: v.reqIds.size,
    employeeNames: Array.from(v.names),
    overlapStart: v.minStart,
    overlapEnd: v.maxEnd
  }));

  return {
    byRequestId,
    groups,
    overlappingRequestCount: Object.keys(byRequestId).length
  };
}

export interface MonthlyLeaveChartDatum {
  monthIndex: number;
  shortLabel: string;
  monthName: string;
  approved: number;
  pending: number;
  rejected: number;
  cancelled: number;
  totalApplications: number;
  totalLeaveDays: number;
  overlapCount: number;
}

export function getMonthlyLeaveChartData(
  requests: LeaveRequest[],
  employees: Employee[],
  year: number
): MonthlyLeaveChartDatum[] {
  return MONTH_SHORT_NAMES.map((shortLabel, monthIndex) => {
    const matching = requests.filter(r => doesRequestOverlapMonth(r, year, monthIndex));
    let approved = 0;
    let pending = 0;
    let rejected = 0;
    let cancelled = 0;
    let totalLeaveDays = 0;

    matching.forEach(req => {
      const bucket = formatLeaveStatusLabel(req.status);
      if (bucket === 'Approved') {
        approved++;
        totalLeaveDays += getRequestDaysInMonth(req, year, monthIndex);
      } else if (bucket === 'Pending') {
        pending++;
        totalLeaveDays += getRequestDaysInMonth(req, year, monthIndex);
      } else if (bucket === 'Rejected') {
        rejected++;
      } else {
        cancelled++;
      }
    });

    const overlaps = detectSameCategoryOverlaps(matching, employees, { year, monthIndex });

    return {
      monthIndex,
      shortLabel,
      monthName: MONTH_FULL_NAMES[monthIndex],
      approved,
      pending,
      rejected,
      cancelled,
      totalApplications: matching.length,
      totalLeaveDays,
      overlapCount: overlaps.overlappingRequestCount
    };
  });
}

export interface EmployeeMonthlyLeaveDatum {
  monthIndex: number;
  shortLabel: string;
  monthName: string;
  days: number;
  approvedDays: number;
  pendingDays: number;
  requestCount: number;
}

export function getEmployeeYearlyLeaveStats(
  myRequests: LeaveRequest[],
  year: number
): EmployeeMonthlyLeaveDatum[] {
  return MONTH_SHORT_NAMES.map((shortLabel, monthIndex) => {
    let approvedDays = 0;
    let pendingDays = 0;
    let requestCount = 0;

    myRequests.forEach(req => {
      if (req.status === 'Rejected' || req.status === 'Cancelled') return;
      if (!doesRequestOverlapMonth(req, year, monthIndex)) return;
      const d = getRequestDaysInMonth(req, year, monthIndex);
      if (d <= 0) return;
      requestCount++;
      if (req.status === 'Approved') {
        approvedDays += d;
      } else {
        pendingDays += d;
      }
    });

    return {
      monthIndex,
      shortLabel,
      monthName: MONTH_FULL_NAMES[monthIndex],
      days: approvedDays + pendingDays,
      approvedDays,
      pendingDays,
      requestCount
    };
  });
}

export interface EmployeeLeaveTypeItem {
  code: string;
  label: string;
  consumedDays: number;
  pendingDays: number;
  entitlementDays: number | null;
  ratio: number; // 0..1
  colorHex: string;
}

export interface EmployeeLeaveTypeBreakdownResult {
  items: EmployeeLeaveTypeItem[];
  totalConsumedDays: number;
  totalEntitlementDays: number;
  annualRemainingDays: number;
}

export function getEmployeeLeaveTypeBreakdown(
  myRequests: LeaveRequest[],
  year: number,
  annualEntitlement: number,
  annualRemainingDays: number,
  accruedAnnualTakenDays?: number
): EmployeeLeaveTypeBreakdownResult {
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;

  let annualApproved = 0;
  let annualPending = 0;
  let sickApproved = 0;
  let sickPending = 0;
  let emergencyApproved = 0;
  let emergencyPending = 0;
  let unpaidApproved = 0;
  let unpaidPending = 0;

  myRequests.forEach(req => {
    if (req.status === 'Rejected' || req.status === 'Cancelled') return;
    const daysInYear = getRequestDaysInRange(req, yearStart, yearEnd);
    if (daysInYear <= 0) return;

    const isApproved = req.status === 'Approved';
    const typeLower = (req.leaveType || '').toLowerCase();

    if (typeLower.includes('unpaid') || req.payType === 'Loss of Pay') {
      if (isApproved) unpaidApproved += daysInYear;
      else unpaidPending += daysInYear;
    } else if (typeLower.includes('sick')) {
      if (isApproved) sickApproved += daysInYear;
      else sickPending += daysInYear;
    } else if (typeLower.includes('annual')) {
      if (isApproved) annualApproved += daysInYear;
      else annualPending += daysInYear;
    } else {
      // Emergency, Casual, Hajj, Maternity, Bereavement, Paternity, Compassionate
      if (isApproved) emergencyApproved += daysInYear;
      else emergencyPending += daysInYear;
    }
  });

  const effectiveAnnualConsumed = accruedAnnualTakenDays !== undefined
    ? Math.max(annualApproved, Math.round(accruedAnnualTakenDays * 10) / 10)
    : annualApproved;

  const sickEnt = 14; // Qatar Labour Law Art. 82 full-pay sick leave
  const emergencyEnt = 5;

  const items: EmployeeLeaveTypeItem[] = [
    {
      code: 'AL',
      label: 'Annual Leave (Art. 79)',
      consumedDays: effectiveAnnualConsumed,
      pendingDays: annualPending,
      entitlementDays: annualEntitlement,
      ratio: annualEntitlement > 0 ? Math.min(1, effectiveAnnualConsumed / annualEntitlement) : 0,
      colorHex: '#f97316'
    },
    {
      code: 'SL',
      label: 'Sick Leave (Art. 82)',
      consumedDays: sickApproved,
      pendingDays: sickPending,
      entitlementDays: sickEnt,
      ratio: Math.min(1, sickApproved / sickEnt),
      colorHex: '#fb7185'
    },
    {
      code: 'EM',
      label: 'Emergency / Casual',
      consumedDays: emergencyApproved,
      pendingDays: emergencyPending,
      entitlementDays: emergencyEnt,
      ratio: Math.min(1, emergencyApproved / emergencyEnt),
      colorHex: '#fb923c'
    },
    {
      code: 'UP',
      label: 'Unpaid / LOP',
      consumedDays: unpaidApproved,
      pendingDays: unpaidPending,
      entitlementDays: null,
      ratio: unpaidApproved > 0 ? 1 : 0,
      colorHex: '#94a3b8'
    }
  ];

  const totalConsumedDays = Math.round((effectiveAnnualConsumed + sickApproved + emergencyApproved + unpaidApproved) * 10) / 10;
  const totalEntitlementDays = annualEntitlement + sickEnt + emergencyEnt;

  return {
    items,
    totalConsumedDays,
    totalEntitlementDays,
    annualRemainingDays
  };
}
