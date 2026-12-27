import {
  AttendanceRecord,
  Employee,
  FinalSettlementRecord,
  LeaveRequest,
  SeparationRequest
} from '../types';
import {
  daysInCalendarMonth,
  diffDaysISO,
  formatISODateParts,
  getQatarTodayISO,
  parseISODateParts,
} from './qatarDateMoney';

export interface TargetHeadcountMonth {
  name: string;
  monthLabel: string;
  year: number;
  monthIndex: number; // 0-11
  endDate: Date;
}

export interface MonthlyHeadcountPoint {
  month: string;
  monthLabel: string;
  year: number;
  monthIndex: number;
  count: number;
  deductedLastMonth: number;
  totalDeductedPrior: number;
  joiners: number;
  exits: number;
}

export type OnLeaveTodayCategory =
  | 'Annual Leave'
  | 'Absent'
  | 'Sick Leave'
  | 'GP Expiry'
  | 'Other Leave';

export interface OnLeaveTodayEntry {
  employeeId: string;
  empNo: string;
  employeeName: string;
  department: string;
  designation: string;
  category: OnLeaveTodayCategory;
  rawLabel: string;
  source: 'Attendance' | 'Leave Management';
}

export interface OnLeaveTodaySummary {
  total: number;
  annualLeave: number;
  absent: number;
  sickLeave: number;
  gpExpiry: number;
  otherLeave: number;
  entries: OnLeaveTodayEntry[];
}

export interface LiveAttritionExitRecord {
  id: string;
  empNo: string;
  employeeName: string;
  department: string;
  designation: string;
  category: string;
  doj: string;
  lastWorkingDay: string;
  tenureYears: number;
  exitType: string;
  exitReason: string;
  settlementQAR: number;
  clearanceStatus: string;
}

export interface LiveMonthlyAttritionPoint {
  month: string;
  monthKey: string;
  activeHeadcount: number;
  joiners: number;
  exits: number;
  attritionRatePct: number;
  retentionRatePct: number;
}

export interface LiveDepartmentAttritionPoint {
  department: string;
  activeHeadcount: number;
  exits: number;
  attritionRatePct: number;
  color: string;
}

export interface LiveAttritionSummary {
  totalExits: number;
  exitsLastMonth: number;
  exitsThisMonth: number;
  activeHeadcount: number;
  attritionRatePct: number;
  retentionRatePct: number;
  totalSettlementQAR: number;
  exitRecords: LiveAttritionExitRecord[];
  monthlySeries: LiveMonthlyAttritionPoint[];
  departmentBreakdown: LiveDepartmentAttritionPoint[];
  reasonBreakdown: Array<{ reason: string; count: number; percentage: number; color: string }>;
}

const MONTH_ABBR: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11
};

export function formatLocalIsoDate(d: Date): string {
  return getQatarTodayISO(d);
}

export function toIsoDate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  // YYYY-MM-DD or YYYY-MM-DDTHH:mm...
  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // DD-MMM-YY or DD-MMM-YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[-\s/]([A-Za-z]{3})[-\s/](\d{2,4})$/);
  if (dmyMatch) {
    const dayNum = parseInt(dmyMatch[1], 10);
    const monIdx = MONTH_ABBR[dmyMatch[2].toLowerCase()];
    let yrNum = parseInt(dmyMatch[3], 10);
    if (!isNaN(dayNum) && monIdx !== undefined && !isNaN(yrNum)) {
      if (yrNum < 100) yrNum += 2000;
      return `${yrNum}-${String(monIdx + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    }
  }

  const parsed = new Date(trimmed);
  if (!isNaN(parsed.getTime())) {
    return getQatarTodayISO(parsed);
  }
  return null;
}

export function resolveEmployeeExitInfo(
  emp: Employee,
  separationRequests: SeparationRequest[] = [],
  finalSettlements: FinalSettlementRecord[] = []
): {
  isInactive: boolean;
  exitIso: string | null;
  exitType: string;
  exitReason: string;
  settlementQAR: number;
  clearanceStatus: string;
} {
  const st = (emp.status || '').toLowerCase().trim();
  const isInactiveStatus =
    st === 'inactive' ||
    st === 'terminated' ||
    st === 'resigned' ||
    st === 'separated' ||
    emp.is_active === false ||
    Boolean(emp.eosbSettled);

  const matchingSettlement = finalSettlements.find(
    f => (emp.finalSettlementId && f.id === emp.finalSettlementId) || f.employeeId === emp.id || (emp.empNo && f.empNo === emp.empNo)
  );

  const matchingSep = separationRequests.find(
    r =>
      (r.employeeId === emp.id || (emp.empNo && r.empNo === emp.empNo)) &&
      r.status !== 'Rejected' &&
      (r.status === 'Completed/Closed' ||
        r.status === 'Completed' ||
        Boolean(r.settlement?.isPaid) ||
        isInactiveStatus)
  );

  const hasClosedSeparation = Boolean(
    matchingSettlement ||
      (matchingSep &&
        (matchingSep.status === 'Completed/Closed' ||
          matchingSep.status === 'Completed' ||
          Boolean(matchingSep.settlement?.isPaid)))
  );

  const isInactive = isInactiveStatus || hasClosedSeparation;

  if (!isInactive) {
    return {
      isInactive: false,
      exitIso: null,
      exitType: '',
      exitReason: '',
      settlementQAR: 0,
      clearanceStatus: 'Active'
    };
  }

  // Note: On Leave employees sometimes store pre-vacation lastWorkingDay for payroll;
  // only reached here when employee is genuinely Inactive/Terminated/Resigned/Separated/Settled.
  const exitIso =
    toIsoDate(emp.lastWorkingDay) ||
    toIsoDate(matchingSep?.actualLastWorkingDay || matchingSep?.proposedLastWorkingDay) ||
    toIsoDate(matchingSettlement?.lastWorkingDay || matchingSettlement?.settlementDate) ||
    toIsoDate(emp.updatedAt);

  const exitType =
    matchingSep?.requestType ||
    (st === 'terminated'
      ? 'Termination'
      : st === 'resigned'
        ? 'Resignation'
        : st === 'separated'
          ? 'Separated (Exit Clearance)'
          : 'Inactive / Exit');

  const exitReason =
    emp.terminationReason ||
    matchingSep?.reason ||
    matchingSettlement?.notes ||
    (st === 'inactive' ? 'Marked Inactive' : `${emp.status} Separation`);

  const settlementQAR =
    matchingSettlement?.netSettlementPayout ??
    matchingSep?.settlement?.netPayable ??
    0;

  const clearanceStatus =
    matchingSettlement?.status ||
    (matchingSep?.status === 'Completed/Closed' || matchingSep?.status === 'Completed'
      ? 'Completed'
      : emp.eosbSettled
        ? 'Settled'
        : 'Inactive');

  return {
    isInactive: true,
    exitIso,
    exitType,
    exitReason,
    settlementQAR,
    clearanceStatus
  };
}

/**
 * Computes monthly Employee Headcount where each month shows the MAX daily active
 * employee count during that month, while deducting employees who became inactive
 * in the previous month (or earlier).
 */
export function computeMonthlyActiveHeadcount(
  employees: Employee[],
  targetMonths: TargetHeadcountMonth[],
  today: Date,
  separationRequests: SeparationRequest[] = [],
  finalSettlements: FinalSettlementRecord[] = []
): MonthlyHeadcountPoint[] {
  const prepared = employees.map(emp => {
    const dojIso = toIsoDate(emp.doj);
    const exitInfo = resolveEmployeeExitInfo(emp, separationRequests, finalSettlements);
    return {
      dojIso,
      isInactive: exitInfo.isInactive,
      exitIso: exitInfo.exitIso
    };
  });

  const qatarToday = parseISODateParts(getQatarTodayISO(today))!;
  const currentYear = qatarToday.year;
  const currentMonthIdx = qatarToday.month - 1;
  const todayDay = qatarToday.day;

  return targetMonths.map(tm => {
    const yearStr = String(tm.year);
    const monthStr = String(tm.monthIndex + 1).padStart(2, '0');
    const monthPrefix = `${yearStr}-${monthStr}`;
    const monthStartIso = `${monthPrefix}-01`;

    // Previous month prefix (YYYY-MM) for counting last month's inactive deductions
    const prevMonthYear = tm.monthIndex === 0 ? tm.year - 1 : tm.year;
    const prevMonth1Based = tm.monthIndex === 0 ? 12 : tm.monthIndex;
    const prevMonthPrefix = `${prevMonthYear}-${String(prevMonth1Based).padStart(2, '0')}`;

    const daysInMonth = daysInCalendarMonth(tm.year, tm.monthIndex + 1);
    const isCurrentMonth = tm.year === currentYear && tm.monthIndex === currentMonthIdx;
    const isFutureMonth =
      tm.year > currentYear || (tm.year === currentYear && tm.monthIndex > currentMonthIdx);
    const lastDayToCheck = isFutureMonth ? daysInMonth : isCurrentMonth ? Math.max(1, todayDay) : daysInMonth;

    const deductedLastMonth = prepared.filter(
      p => p.isInactive && p.exitIso && p.exitIso.startsWith(prevMonthPrefix)
    ).length;

    const totalDeductedPrior = prepared.filter(
      p => p.isInactive && (!p.exitIso || p.exitIso < monthStartIso)
    ).length;

    const joiners = prepared.filter(
      p => p.dojIso && p.dojIso.startsWith(monthPrefix)
    ).length;

    const exits = prepared.filter(
      p => p.isInactive && p.exitIso && p.exitIso.startsWith(monthPrefix)
    ).length;

    let maxActive = 0;
    for (let day = 1; day <= lastDayToCheck; day++) {
      const dayIso = `${monthPrefix}-${String(day).padStart(2, '0')}`;
      let activeOnDay = 0;

      for (const p of prepared) {
        if (p.dojIso && p.dojIso > dayIso) continue;

        if (p.isInactive) {
          // Inactive employees without a recorded exit date are excluded;
          // employees whose exitIso was last month (< monthStartIso) or earlier than dayIso are excluded.
          if (!p.exitIso || dayIso > p.exitIso) continue;
        }

        activeOnDay++;
      }

      if (activeOnDay > maxActive) {
        maxActive = activeOnDay;
      }
    }

    return {
      month: tm.name,
      monthLabel: tm.monthLabel,
      year: tm.year,
      monthIndex: tm.monthIndex,
      count: maxActive,
      deductedLastMonth,
      totalDeductedPrior,
      joiners,
      exits
    };
  });
}

function classifyLeaveTypeLabel(rawType?: string, payType?: string): OnLeaveTodayCategory {
  const lower = String(rawType || '').trim().toLowerCase();

  if (lower === 'gp expiry' || lower.includes('gp expiry') || lower.includes('gate pass')) {
    return 'GP Expiry';
  }
  if (lower === 'sick' || lower === 'sick leave' || lower === 'sl' || lower === 'medical') {
    return 'Sick Leave';
  }
  if (lower === 'annual' || lower === 'annual leave' || lower === 'vacation' || lower === 'on leave') {
    return 'Annual Leave';
  }
  if (lower === 'absent' || lower === 'unpaid' || lower === 'unpaid leave' || lower === 'lop' || lower === 'loss of pay') {
    return 'Absent';
  }
  if (lower === '') {
    return payType === 'Loss of Pay' ? 'Absent' : 'Annual Leave';
  }
  return 'Other Leave';
}

/**
 * Computes deduplicated On Leave Today summary covering:
 * - Annual Leave (from Approved Leave Requests & Attendance 'On Leave')
 * - Absent (from Attendance 'Absent' & Approved Unpaid/LOP)
 * - Sick Leave (from Attendance 'Sick Leave'/'SL' & Approved Sick Leave)
 * - GP Expiry (from Attendance 'GP Expiry')
 * - Any other approved leave types
 */
export function computeOnLeaveTodayBreakdown(
  employeesPool: Employee[],
  leaveRequests: LeaveRequest[],
  attendanceRecords: AttendanceRecord[],
  todayStr: string
): OnLeaveTodaySummary {
  const entriesByEmpKey = new Map<string, OnLeaveTodayEntry>();

  const findEmp = (empId?: string, empNo?: string) =>
    employeesPool.find(e => (empId && e.id === empId) || (empNo && e.empNo === empNo));

  // Build quick key helper so Attendance and LeaveRequests deduplicate cleanly per employee
  const empKeyFor = (emp: Employee | undefined, fallbackId?: string, fallbackNo?: string) =>
    emp?.id || fallbackId || emp?.empNo || fallbackNo || '';

  // 1. Attendance records for today
  attendanceRecords.forEach(rec => {
    if (rec.date !== todayStr) return;
    const st = rec.status;
    if (
      st !== 'Absent' &&
      st !== 'Sick Leave' &&
      st !== 'SL' &&
      st !== 'GP Expiry' &&
      st !== 'On Leave'
    ) {
      return;
    }

    const emp = findEmp(rec.employeeId, rec.empNo);
    if (!emp) return;

    let category: OnLeaveTodayCategory;
    let rawLabel: string;

    if (st === 'Absent') {
      category = 'Absent';
      rawLabel = 'Absent';
    } else if (st === 'Sick Leave' || st === 'SL') {
      category = 'Sick Leave';
      rawLabel = 'Sick Leave';
    } else if (st === 'GP Expiry') {
      category = 'GP Expiry';
      rawLabel = 'GP Expiry';
    } else {
      // 'On Leave' — inspect approvedLeaveType if synced from Leave Management
      const matchingLeave = leaveRequests.find(
        l =>
          l.status === 'Approved' &&
          l.startDate <= todayStr &&
          l.endDate >= todayStr &&
          ((rec.approvedLeaveId && l.id === rec.approvedLeaveId) ||
            l.employeeId === emp.id ||
            (emp.empNo && l.empNo === emp.empNo))
      );
      const leaveTypeStr = rec.approvedLeaveType || matchingLeave?.leaveType || 'Annual';
      const payTypeStr = rec.approvedLeavePayType || matchingLeave?.payType;
      category = classifyLeaveTypeLabel(leaveTypeStr, payTypeStr);
      rawLabel = rec.approvedLeaveType
        ? `${rec.approvedLeaveType} Leave`
        : matchingLeave?.leaveType
          ? `${matchingLeave.leaveType} Leave`
          : 'Annual Leave';
    }

    const key = empKeyFor(emp, rec.employeeId, rec.empNo);
    if (!key) return;
    entriesByEmpKey.set(key, {
      employeeId: emp.id,
      empNo: emp.empNo,
      employeeName: emp.name,
      department: emp.department || 'General',
      designation: emp.designation || 'Staff',
      category,
      rawLabel,
      source: rec.isLockedByApprovedLeave ? 'Leave Management' : 'Attendance'
    });
  });

  // 2. Approved Leave Requests covering today (if not already covered by an Attendance record)
  leaveRequests.forEach(req => {
    if (req.status !== 'Approved') return;
    if (!req.startDate || !req.endDate || req.startDate > todayStr || req.endDate < todayStr) return;

    const emp = findEmp(req.employeeId, req.empNo);
    if (!emp) return;

    const key = empKeyFor(emp, req.employeeId, req.empNo);
    if (!key || entriesByEmpKey.has(key)) return;

    const category = classifyLeaveTypeLabel(req.leaveType, req.payType);
    entriesByEmpKey.set(key, {
      employeeId: emp.id,
      empNo: emp.empNo,
      employeeName: emp.name,
      department: emp.department || req.department || 'General',
      designation: emp.designation || req.designation || 'Staff',
      category,
      rawLabel: req.leaveType ? `${req.leaveType} Leave` : 'Annual Leave',
      source: 'Leave Management'
    });
  });

  const entries = Array.from(entriesByEmpKey.values()).sort((a, b) =>
    a.employeeName.localeCompare(b.employeeName)
  );

  let annualLeave = 0;
  let absent = 0;
  let sickLeave = 0;
  let gpExpiry = 0;
  let otherLeave = 0;

  entries.forEach(e => {
    if (e.category === 'Annual Leave') annualLeave++;
    else if (e.category === 'Absent') absent++;
    else if (e.category === 'Sick Leave') sickLeave++;
    else if (e.category === 'GP Expiry') gpExpiry++;
    else otherLeave++;
  });

  return {
    total: entries.length,
    annualLeave,
    absent,
    sickLeave,
    gpExpiry,
    otherLeave,
    entries
  };
}

/**
 * Computes live Attrition & Turnover metrics from actual employees, separationRequests,
 * and finalSettlements so Dashboard Attrition matches real HR records.
 */
export function computeLiveAttritionReport(
  employees: Employee[],
  separationRequests: SeparationRequest[],
  finalSettlements: FinalSettlementRecord[],
  today: Date
): LiveAttritionSummary {
  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const qatarToday = parseISODateParts(getQatarTodayISO(today))!;
  const currentYear = qatarToday.year;
  const currentMonthIdx = qatarToday.month - 1;

  // Build last 6 months target window using UTC calendar arithmetic
  const targetMonths: TargetHeadcountMonth[] = [];
  for (let i = 5; i >= 0; i--) {
    const totalMonths = currentYear * 12 + currentMonthIdx - i;
    const y = Math.floor(totalMonths / 12);
    const mIdx = ((totalMonths % 12) + 12) % 12;
    const lastDay = daysInCalendarMonth(y, mIdx + 1);
    targetMonths.push({
      name: `${monthNames[mIdx]} ${String(y).slice(-2)}`,
      monthLabel: `${monthNames[mIdx]} ${y}`,
      year: y,
      monthIndex: mIdx,
      endDate: new Date(Date.UTC(y, mIdx, lastDay))
    });
  }

  const headcountPoints = computeMonthlyActiveHeadcount(
    employees,
    targetMonths,
    today,
    separationRequests,
    finalSettlements
  );

  const monthlySeries: LiveMonthlyAttritionPoint[] = headcountPoints.map(pt => {
    const monthKey = `${pt.year}-${String(pt.monthIndex + 1).padStart(2, '0')}`;
    const rate = pt.count > 0 ? Number(((pt.exits / pt.count) * 100).toFixed(2)) : 0;
    const retention = Number(Math.max(0, 100 - rate).toFixed(2));
    return {
      month: pt.month,
      monthKey,
      activeHeadcount: pt.count,
      joiners: pt.joiners,
      exits: pt.exits,
      attritionRatePct: rate,
      retentionRatePct: retention
    };
  });

  const exitRecords: LiveAttritionExitRecord[] = [];
  let activeHeadcount = 0;

  employees.forEach(emp => {
    const exitInfo = resolveEmployeeExitInfo(emp, separationRequests, finalSettlements);
    if (!exitInfo.isInactive) {
      activeHeadcount++;
      return;
    }

    const dojIso = toIsoDate(emp.doj) || '';
    const lwdIso = exitInfo.exitIso || '';
    let tenureYears = 0;
    if (dojIso && lwdIso) {
      const diff = diffDaysISO(dojIso, lwdIso);
      if (diff !== null && diff >= 0) {
        tenureYears = Number((diff / 365.25).toFixed(1));
      }
    }

    exitRecords.push({
      id: emp.id,
      empNo: emp.empNo,
      employeeName: emp.name,
      department: emp.department || 'Operations',
      designation: emp.designation || 'Staff',
      category: emp.category || 'Staff',
      doj: dojIso || 'N/A',
      lastWorkingDay: lwdIso || 'N/A',
      tenureYears,
      exitType: exitInfo.exitType,
      exitReason: exitInfo.exitReason,
      settlementQAR: exitInfo.settlementQAR,
      clearanceStatus: exitInfo.clearanceStatus
    });
  });

  exitRecords.sort((a, b) => (b.lastWorkingDay || '').localeCompare(a.lastWorkingDay || ''));

  const curPrefix = formatISODateParts(currentYear, currentMonthIdx + 1, 1).slice(0, 7);
  const prevYear = currentMonthIdx === 0 ? currentYear - 1 : currentYear;
  const prevMonth = currentMonthIdx === 0 ? 12 : currentMonthIdx;
  const prevPrefix = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;

  const exitsThisMonth = exitRecords.filter(r => r.lastWorkingDay.startsWith(curPrefix)).length;
  const exitsLastMonth = exitRecords.filter(r => r.lastWorkingDay.startsWith(prevPrefix)).length;

  const avgHeadcountWindow =
    monthlySeries.length > 0
      ? monthlySeries.reduce((s, p) => s + p.activeHeadcount, 0) / monthlySeries.length
      : activeHeadcount;

  const totalExits = exitRecords.length;
  const denom = Math.max(1, avgHeadcountWindow || activeHeadcount);
  const attritionRatePct = Number(((totalExits / denom) * 100).toFixed(2));
  const retentionRatePct = Number(Math.max(0, 100 - attritionRatePct).toFixed(2));
  const totalSettlementQAR = exitRecords.reduce((s, r) => s + (r.settlementQAR || 0), 0);

  // Department Breakdown
  const deptMap: Record<string, { active: number; exits: number }> = {};
  employees.forEach(emp => {
    const dept = (emp.department || 'Operations').trim();
    if (!deptMap[dept]) deptMap[dept] = { active: 0, exits: 0 };
    const exitInfo = resolveEmployeeExitInfo(emp, separationRequests, finalSettlements);
    if (exitInfo.isInactive) deptMap[dept].exits++;
    else deptMap[dept].active++;
  });

  const palette = ['#f43f5e', '#f59e0b', '#06b6d4', '#8b5cf6', '#10b981', '#3b82f6'];
  const departmentBreakdown: LiveDepartmentAttritionPoint[] = Object.entries(deptMap)
    .map(([department, stats], idx) => {
      const totalInDept = stats.active + stats.exits;
      const pct = totalInDept > 0 ? Number(((stats.exits / totalInDept) * 100).toFixed(1)) : 0;
      return {
        department,
        activeHeadcount: stats.active,
        exits: stats.exits,
        attritionRatePct: pct,
        color: palette[idx % palette.length]
      };
    })
    .filter(d => d.exits > 0 || d.activeHeadcount > 0)
    .sort((a, b) => b.exits - a.exits || b.activeHeadcount - a.activeHeadcount)
    .slice(0, 6);

  // Exit Reasons Breakdown
  const reasonMap: Record<string, number> = {};
  exitRecords.forEach(rec => {
    const key = rec.exitReason || rec.exitType || 'Marked Inactive';
    reasonMap[key] = (reasonMap[key] || 0) + 1;
  });
  const reasonColors = ['#f43f5e', '#f59e0b', '#38bdf8', '#10b981', '#a855f7'];
  const reasonBreakdown = Object.entries(reasonMap)
    .map(([reason, count], idx) => ({
      reason,
      count,
      percentage: totalExits > 0 ? Math.round((count / totalExits) * 100) : 0,
      color: reasonColors[idx % reasonColors.length]
    }))
    .sort((a, b) => b.count - a.count);

  return {
    totalExits,
    exitsLastMonth,
    exitsThisMonth,
    activeHeadcount,
    attritionRatePct,
    retentionRatePct,
    totalSettlementQAR,
    exitRecords,
    monthlySeries,
    departmentBreakdown,
    reasonBreakdown
  };
}
