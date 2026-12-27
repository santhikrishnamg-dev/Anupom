import { AttendanceRecord, Employee, LeaveRequest } from '../types';

export type LeaveTimesheetCode =
  | 'AL'
  | 'SL'
  | 'UL'
  | 'EL'
  | 'ML'
  | 'PL'
  | 'HL'
  | 'BL'
  | 'CL'
  | 'L';

export interface LeaveTypeDisplayMeta {
  code: LeaveTimesheetCode;
  shortLabel: string;
  label: string;
  normalizedType: string;
  colorTone: 'sky' | 'teal' | 'orange' | 'amber' | 'pink' | 'indigo' | 'emerald' | 'slate' | 'cyan';
  isPaidByDefault: boolean;
}

/**
 * Returns canonical display code, label, and color tone for any Leave Management leaveType.
 */
export function getLeaveTypeMeta(
  leaveType?: string,
  payType?: LeaveRequest['payType'] | string
): LeaveTypeDisplayMeta {
  const raw = String(leaveType || '').trim();
  const lower = raw.toLowerCase();

  if (lower === 'unpaid' || lower === 'unpaid leave' || lower === 'lop' || lower === 'loss of pay' || payType === 'Loss of Pay') {
    return {
      code: 'UL',
      shortLabel: 'UL',
      label: raw && lower !== 'unpaid' ? `${raw} (Unpaid)` : 'Unpaid Leave',
      normalizedType: raw || 'Unpaid',
      colorTone: 'orange',
      isPaidByDefault: false
    };
  }

  if (lower === 'annual' || lower === 'annual leave' || lower === 'vacation') {
    return {
      code: 'AL',
      shortLabel: 'AL',
      label: 'Annual Leave',
      normalizedType: 'Annual',
      colorTone: 'sky',
      isPaidByDefault: true
    };
  }

  if (lower === 'sick' || lower === 'sick leave' || lower === 'sl' || lower === 'medical') {
    return {
      code: 'SL',
      shortLabel: 'SL',
      label: 'Sick Leave',
      normalizedType: 'Sick',
      colorTone: 'teal',
      isPaidByDefault: true
    };
  }

  if (lower === 'emergency' || lower === 'emergency leave') {
    return {
      code: 'EL',
      shortLabel: 'EL',
      label: 'Emergency Leave',
      normalizedType: 'Emergency',
      colorTone: 'amber',
      isPaidByDefault: true
    };
  }

  if (lower === 'maternity' || lower === 'maternity leave') {
    return {
      code: 'ML',
      shortLabel: 'ML',
      label: 'Maternity Leave',
      normalizedType: 'Maternity',
      colorTone: 'pink',
      isPaidByDefault: true
    };
  }

  if (lower === 'paternity' || lower === 'paternity leave') {
    return {
      code: 'PL',
      shortLabel: 'PL',
      label: 'Paternity Leave',
      normalizedType: 'Paternity',
      colorTone: 'indigo',
      isPaidByDefault: true
    };
  }

  if (lower === 'hajj' || lower === 'hajj leave') {
    return {
      code: 'HL',
      shortLabel: 'HL',
      label: 'Hajj Leave',
      normalizedType: 'Hajj',
      colorTone: 'emerald',
      isPaidByDefault: payType !== 'Loss of Pay'
    };
  }

  if (lower === 'bereavement' || lower === 'compassionate' || lower === 'bereavement leave' || lower === 'compassionate leave') {
    return {
      code: 'BL',
      shortLabel: 'BL',
      label: lower.includes('compassionate') ? 'Compassionate Leave' : 'Bereavement Leave',
      normalizedType: raw || 'Bereavement',
      colorTone: 'slate',
      isPaidByDefault: true
    };
  }

  if (lower === 'casual' || lower === 'casual leave') {
    return {
      code: 'CL',
      shortLabel: 'CL',
      label: 'Casual Leave',
      normalizedType: 'Casual',
      colorTone: 'cyan',
      isPaidByDefault: true
    };
  }

  const label = raw
    ? (raw.toLowerCase().includes('leave') ? raw : `${raw} Leave`)
    : 'Approved Leave';

  return {
    code: 'L',
    shortLabel: 'L',
    label,
    normalizedType: raw || 'Approved',
    colorTone: 'sky',
    isPaidByDefault: payType !== 'Loss of Pay'
  };
}

/**
 * Returns the paid-day weight (0..1) of a leave day for Timesheet Paid Days summary.
 */
export function getApprovedLeavePaidFraction(
  leave?: Pick<LeaveRequest, 'leaveType' | 'payType' | 'paidDays' | 'days'> | { leaveType?: string; payType?: string; paidDays?: number; days?: number }
): number {
  if (!leave) return 1;
  const lt = String(leave.leaveType || '').trim().toLowerCase();
  if (lt === 'unpaid' || lt === 'unpaid leave' || leave.payType === 'Loss of Pay') {
    return 0;
  }
  if (leave.payType === 'Partial' && typeof leave.days === 'number' && leave.days > 0) {
    const paid = Math.max(0, Math.min(leave.days, Number(leave.paidDays) || 0));
    return paid / leave.days;
  }
  return 1;
}

/**
 * Returns the YYYY-MM-DD calendar day immediately before dateStr (UTC-safe).
 */
export function subtractOneCalendarDay(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-').map(n => parseInt(n, 10));
  if (parts.length !== 3 || parts.some(isNaN)) return '';
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().split('T')[0];
}

/**
 * Computes the effective final leave day (inclusive) considering early duty resumption.
 * If employee joined back on actualResumptionDate, leave days end on actualResumptionDate - 1.
 */
export function getEffectiveLeaveEndDate(
  leave: Pick<LeaveRequest, 'startDate' | 'endDate' | 'rejoinedDuty' | 'actualResumptionDate'>
): string {
  if (!leave.endDate) return '';
  if (leave.rejoinedDuty && leave.actualResumptionDate) {
    const dayBeforeResumption = subtractOneCalendarDay(leave.actualResumptionDate);
    if (!dayBeforeResumption) return leave.endDate;
    return dayBeforeResumption < leave.endDate ? dayBeforeResumption : leave.endDate;
  }
  return leave.endDate;
}

/**
 * Returns true if the LeaveRequest represents an Annual Vacation leave type.
 */
export function isAnnualVacationLeave(
  leave?: Pick<LeaveRequest, 'leaveType'> | null
): boolean {
  const lower = String(leave?.leaveType || '').trim().toLowerCase();
  return (
    lower === 'annual' ||
    lower === 'annual leave' ||
    lower === 'vacation' ||
    lower.includes('annual')
  );
}

/**
 * Returns true once the employee has resumed duty (explicitly marked rejoined on/before today, or leave endDate has passed).
 */
export function hasJoinedBackFromLeave(
  leave: Pick<LeaveRequest, 'startDate' | 'endDate' | 'rejoinedDuty' | 'actualResumptionDate'>,
  todayStr: string
): boolean {
  if (!todayStr) return false;
  if (leave.rejoinedDuty) {
    if (!leave.actualResumptionDate) return true;
    return todayStr >= leave.actualResumptionDate;
  }
  return Boolean(leave.endDate && todayStr > leave.endDate);
}

/**
 * Finds an active Approved Annual Leave covering the employee on todayStr.
 */
export function findActiveApprovedAnnualLeaveForEmployee(
  leaveRequests: LeaveRequest[],
  emp: Pick<Employee, 'id' | 'empNo'> | { employeeId?: string; empNo?: string },
  todayStr: string
): LeaveRequest | undefined {
  if (!todayStr || !Array.isArray(leaveRequests) || leaveRequests.length === 0) return undefined;
  const targetId = 'id' in emp ? emp.id : emp.employeeId;
  const targetNo = emp.empNo;

  return leaveRequests.find(r => {
    if (!r || r.status !== 'Approved' || !isAnnualVacationLeave(r)) return false;
    const matchesEmp =
      (targetId && r.employeeId === targetId) ||
      (targetNo && r.empNo === targetNo);
    if (!matchesEmp) return false;
    if (!r.startDate || !r.endDate) return false;
    if (todayStr < r.startDate || todayStr > r.endDate) return false;
    return !hasJoinedBackFromLeave(r, todayStr);
  });
}

/**
 * Enumerates YYYY-MM-DD calendar dates inclusively between startDate and endDate (UTC-safe).
 */
export function enumerateLeaveDates(startDate: string, endDate: string): string[] {
  if (!startDate || !endDate || startDate > endDate) return [];
  const startParts = startDate.split('-').map(n => parseInt(n, 10));
  const endParts = endDate.split('-').map(n => parseInt(n, 10));
  if (startParts.length !== 3 || endParts.length !== 3 || startParts.some(isNaN) || endParts.some(isNaN)) {
    return [];
  }

  const cur = new Date(Date.UTC(startParts[0], startParts[1] - 1, startParts[2]));
  const end = new Date(Date.UTC(endParts[0], endParts[1] - 1, endParts[2]));
  const dates: string[] = [];

  // Safety guard against malformed multi-year ranges (> 366 days)
  let guard = 0;
  while (cur <= end && guard < 400) {
    dates.push(cur.toISOString().split('T')[0]);
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard++;
  }
  return dates;
}

/**
 * Finds an Approved LeaveRequest covering the employee on the given YYYY-MM-DD date.
 * Automatically respects early duty resumption so attendance cells from actualResumptionDate onward are unlocked.
 */
export function findApprovedLeaveForEmployeeOnDate(
  leaveRequests: LeaveRequest[],
  emp: Pick<Employee, 'id' | 'empNo'> | { employeeId?: string; empNo?: string },
  dateStr: string
): LeaveRequest | undefined {
  if (!dateStr || !Array.isArray(leaveRequests) || leaveRequests.length === 0) return undefined;
  const targetId = 'id' in emp ? emp.id : emp.employeeId;
  const targetNo = emp.empNo;

  return leaveRequests.find(r => {
    if (!r || r.status !== 'Approved') return false;
    const matchesEmp =
      (targetId && r.employeeId === targetId) ||
      (targetNo && r.empNo === targetNo);
    if (!matchesEmp) return false;
    const effectiveEnd = getEffectiveLeaveEndDate(r);
    return Boolean(r.startDate && effectiveEnd && dateStr >= r.startDate && dateStr <= effectiveEnd);
  });
}

/**
 * Deterministic ID for auto-synced approved leave attendance records.
 */
export function getApprovedLeaveAttendanceId(leaveId: string, dateStr: string): string {
  return `att-leave-${leaveId}-${dateStr}`;
}

/**
 * Removes all auto-synced attendance records linked to a specific leave request ID.
 */
export function removeApprovedLeaveAttendanceRecords(
  leaveId: string,
  currentRecords: AttendanceRecord[]
): AttendanceRecord[] {
  if (!leaveId) return currentRecords;
  const prefix = `att-leave-${leaveId}-`;
  const filtered = currentRecords.filter(
    r => !(r.approvedLeaveId === leaveId || (r.id && r.id.startsWith(prefix)))
  );
  return filtered.length === currentRecords.length ? currentRecords : filtered;
}

/**
 * Syncs an Approved LeaveRequest into AttendanceRecord entries (one per calendar date),
 * locking those dates in Attendance & Clock and displaying the leave type.
 */
export function syncApprovedLeaveToAttendanceRecords(
  leave: LeaveRequest,
  employees: Employee[],
  currentRecords: AttendanceRecord[]
): AttendanceRecord[] {
  if (!leave || leave.status !== 'Approved') return currentRecords;

  const effectiveEnd = getEffectiveLeaveEndDate(leave);
  const dates = enumerateLeaveDates(leave.startDate, effectiveEnd);
  const prefix = `att-leave-${leave.id}-`;
  if (dates.length === 0) {
    return removeApprovedLeaveAttendanceRecords(leave.id, currentRecords);
  }

  const emp = employees.find(
    e => e.id === leave.employeeId || (leave.empNo && e.empNo === leave.empNo)
  );
  const resolvedEmpId = emp?.id || leave.employeeId;
  const resolvedEmpNo = emp?.empNo || leave.empNo || '';
  const resolvedName = emp?.name || leave.employeeName || 'Employee';
  const resolvedDept = emp?.department || leave.department || 'General';

  const meta = getLeaveTypeMeta(leave.leaveType, leave.payType);
  const dateSet = new Set(dates);

  // Remove any stale records belonging to this leaveId OR any conflicting non-locked records for the same emp+dates
  const remaining = currentRecords.filter(r => {
    if (r.approvedLeaveId === leave.id || (r.id && r.id.startsWith(prefix))) {
      return false;
    }
    const matchesEmp =
      (resolvedEmpId && r.employeeId === resolvedEmpId) ||
      (resolvedEmpNo && r.empNo === resolvedEmpNo);
    if (matchesEmp && dateSet.has(r.date)) {
      return false;
    }
    return true;
  });

  const syncedRecords: AttendanceRecord[] = dates.map(dateStr => ({
    id: getApprovedLeaveAttendanceId(leave.id, dateStr),
    employeeId: resolvedEmpId,
    employeeName: resolvedName,
    empNo: resolvedEmpNo,
    department: resolvedDept,
    date: dateStr,
    checkIn: '--:--',
    checkOut: '--:--',
    status: 'On Leave',
    source: 'manual',
    manualEnteredBy: 'Leave Management Auto-Sync',
    approvedLeaveId: leave.id,
    approvedLeaveType: leave.leaveType,
    approvedLeavePayType: leave.payType || (meta.isPaidByDefault ? 'Paid Leave' : 'Loss of Pay'),
    isLockedByApprovedLeave: true,
    notes: `Approved ${meta.label} (${meta.code}) · ${leave.startDate} to ${leave.endDate} · Locked from Leave Management`
  }));

  return [...syncedRecords, ...remaining];
}

/**
 * Reconciles all AttendanceRecords against the authoritative leaveRequests list.
 * - Ensures every Approved leave has its locked daily AttendanceRecord entries up to getEffectiveLeaveEndDate.
 * - Cleans up stale locked leave records whose leave was Rejected/Cancelled/Deleted, dates changed, or employee rejoined early.
 * Returns the exact previous array reference if nothing changed (safe for React useEffect).
 */
export function reconcileApprovedLeavesWithAttendance(
  leaveRequests: LeaveRequest[],
  employees: Employee[],
  currentRecords: AttendanceRecord[]
): AttendanceRecord[] {
  const approvedLeaves = (leaveRequests || []).filter(r => r && r.status === 'Approved');
  const expectedByKey = new Map<string, AttendanceRecord>();

  approvedLeaves.forEach(leave => {
    const effectiveEnd = getEffectiveLeaveEndDate(leave);
    const dates = enumerateLeaveDates(leave.startDate, effectiveEnd);
    if (dates.length === 0) return;
    const emp = employees.find(
      e => e.id === leave.employeeId || (leave.empNo && e.empNo === leave.empNo)
    );
    const resolvedEmpId = emp?.id || leave.employeeId;
    const resolvedEmpNo = emp?.empNo || leave.empNo || '';
    const resolvedName = emp?.name || leave.employeeName || 'Employee';
    const resolvedDept = emp?.department || leave.department || 'General';
    const meta = getLeaveTypeMeta(leave.leaveType, leave.payType);
    const payType = leave.payType || (meta.isPaidByDefault ? 'Paid Leave' : 'Loss of Pay');

    dates.forEach(dateStr => {
      const rec: AttendanceRecord = {
        id: getApprovedLeaveAttendanceId(leave.id, dateStr),
        employeeId: resolvedEmpId,
        employeeName: resolvedName,
        empNo: resolvedEmpNo,
        department: resolvedDept,
        date: dateStr,
        checkIn: '--:--',
        checkOut: '--:--',
        status: 'On Leave',
        source: 'manual',
        manualEnteredBy: 'Leave Management Auto-Sync',
        approvedLeaveId: leave.id,
        approvedLeaveType: leave.leaveType,
        approvedLeavePayType: payType,
        isLockedByApprovedLeave: true,
        notes: `Approved ${meta.label} (${meta.code}) · ${leave.startDate} to ${leave.endDate} · Locked from Leave Management`
      };
      expectedByKey.set(`${resolvedEmpId}_${dateStr}`, rec);
    });
  });

  // Quick check: do we already match expected state?
  let changed = false;
  const coveredEmpDates = new Set<string>();
  const nextList: AttendanceRecord[] = [];

  for (const r of currentRecords) {
    const isAutoLeaveRec = Boolean(r.isLockedByApprovedLeave || r.approvedLeaveId || (r.id && r.id.startsWith('att-leave-')));
    const matchedById = expectedByKey.get(`${r.employeeId}_${r.date}`);
    const matchedByNo = !matchedById && r.empNo
      ? Array.from(expectedByKey.values()).find(exp => exp.empNo === r.empNo && exp.date === r.date)
      : undefined;
    const expected = matchedById || matchedByNo;

    if (expected) {
      const empDateKey = `${expected.employeeId}_${expected.date}`;
      if (coveredEmpDates.has(empDateKey)) {
        changed = true;
        continue;
      }
      coveredEmpDates.add(empDateKey);
      if (
        r.id === expected.id &&
        r.status === expected.status &&
        r.isLockedByApprovedLeave === true &&
        r.approvedLeaveId === expected.approvedLeaveId &&
        r.approvedLeaveType === expected.approvedLeaveType &&
        r.approvedLeavePayType === expected.approvedLeavePayType
      ) {
        nextList.push(r);
      } else {
        nextList.push(expected);
        changed = true;
      }
    } else if (isAutoLeaveRec) {
      // Stale auto-synced leave record (leave was rejected, cancelled, deleted, narrowed, or employee rejoined early)
      changed = true;
    } else {
      nextList.push(r);
    }
  }

  for (const exp of expectedByKey.values()) {
    const empDateKey = `${exp.employeeId}_${exp.date}`;
    if (!coveredEmpDates.has(empDateKey)) {
      nextList.unshift(exp);
      changed = true;
    }
  }

  return changed ? nextList : currentRecords;
}

export interface AutoLeaveStatusTransition {
  employeeId: string;
  empNo: string;
  employeeName: string;
  fromStatus: Employee['status'];
  toStatus: Employee['status'];
  leaveId?: string;
  reason: string;
}

const SEPARATED_EMPLOYEE_STATUSES = new Set<string>(['Inactive', 'Terminated', 'Resigned', 'Separated']);
const DUTY_WORKING_ATTENDANCE_STATUSES = new Set<string>(['Present', 'Late', 'Half Day', 'Early Leave']);

/**
 * Reconciles Employee Directory statuses with Approved Annual Vacations & Duty Resumption:
 * - Active / Probation -> 'On Leave' automatically when an Approved Annual leave covers todayStr.
 * - 'On Leave' -> 'Active' automatically when the approved annual vacation ends (todayStr > endDate),
 *   employee is marked rejoined to duty, leave is cancelled/removed, or employee records Present/Late attendance today.
 * Separated/EOSB-settled/inactive employees and unrelated manual 'On Leave' entries are left untouched.
 */
export function computeAutoLeaveEmployeeStatusChanges(
  employees: Employee[],
  leaveRequests: LeaveRequest[],
  attendanceRecords: AttendanceRecord[],
  todayStr: string
): {
  nextEmployees: Employee[];
  changed: boolean;
  transitions: AutoLeaveStatusTransition[];
} {
  if (!todayStr || !Array.isArray(employees) || employees.length === 0) {
    return { nextEmployees: employees, changed: false, transitions: [] };
  }

  // Index today's non-locked duty punches for O(1) lookup per employee
  const dutyPunchedTodayKeys = new Set<string>();
  for (const rec of attendanceRecords || []) {
    if (!rec || rec.date !== todayStr || rec.isLockedByApprovedLeave) continue;
    if (!DUTY_WORKING_ATTENDANCE_STATUSES.has(rec.status)) continue;
    if (rec.employeeId) dutyPunchedTodayKeys.add(`id:${rec.employeeId}`);
    if (rec.empNo) dutyPunchedTodayKeys.add(`no:${rec.empNo}`);
  }

  const nowEpoch = Date.now();
  const nowIso = new Date(nowEpoch).toISOString();
  let changed = false;
  const transitions: AutoLeaveStatusTransition[] = [];

  const nextEmployees = employees.map(emp => {
    if (!emp || emp.eosbSettled || emp.is_active === false || SEPARATED_EMPLOYEE_STATUSES.has(emp.status)) {
      return emp;
    }

    const punchedDutyToday =
      dutyPunchedTodayKeys.has(`id:${emp.id}`) ||
      Boolean(emp.empNo && dutyPunchedTodayKeys.has(`no:${emp.empNo}`));

    const activeAnnualLeave = findActiveApprovedAnnualLeaveForEmployee(leaveRequests, emp, todayStr);

    // 1. Vacation active today (and employee has not punched duty today) -> On Leave
    if (activeAnnualLeave && !punchedDutyToday) {
      if (emp.status === 'Active' || emp.status === 'Probation') {
        changed = true;
        transitions.push({
          employeeId: emp.id,
          empNo: emp.empNo,
          employeeName: emp.name,
          fromStatus: emp.status,
          toStatus: 'On Leave',
          leaveId: activeAnnualLeave.id,
          reason: `Approved annual vacation active (${activeAnnualLeave.startDate} to ${activeAnnualLeave.endDate})`
        });
        return {
          ...emp,
          status: 'On Leave' as const,
          autoOnLeaveLeaveId: activeAnnualLeave.id,
          updatedAt: nowIso,
          updatedBy: 'Leave Status Auto-Sync',
          _updatedAt: nowEpoch
        };
      }
      if (emp.status === 'On Leave' && emp.autoOnLeaveLeaveId !== activeAnnualLeave.id) {
        changed = true;
        return {
          ...emp,
          autoOnLeaveLeaveId: activeAnnualLeave.id
        };
      }
      return emp;
    }

    // 2. Employee currently On Leave, and either no active annual vacation covers today OR duty punched today -> Active
    if (emp.status === 'On Leave') {
      const wasAutoOnLeave = Boolean(emp.autoOnLeaveLeaveId);
      const completedAnnualLeave = (leaveRequests || []).find(
        r =>
          r &&
          r.status === 'Approved' &&
          isAnnualVacationLeave(r) &&
          (r.employeeId === emp.id || (emp.empNo && r.empNo === emp.empNo)) &&
          hasJoinedBackFromLeave(r, todayStr)
      );

      if (wasAutoOnLeave || completedAnnualLeave || punchedDutyToday) {
        changed = true;
        const reason = punchedDutyToday
          ? `Recorded working duty attendance on ${todayStr}`
          : completedAnnualLeave?.rejoinedDuty
            ? `Joined back to duty on ${completedAnnualLeave.actualResumptionDate || todayStr}`
            : completedAnnualLeave
              ? `Approved annual vacation completed (ended ${completedAnnualLeave.endDate})`
              : `Annual leave no longer active on ${todayStr}`;

        transitions.push({
          employeeId: emp.id,
          empNo: emp.empNo,
          employeeName: emp.name,
          fromStatus: 'On Leave',
          toStatus: 'Active',
          leaveId: completedAnnualLeave?.id || emp.autoOnLeaveLeaveId,
          reason
        });

        const updated: Employee = {
          ...emp,
          status: 'Active' as const,
          autoOnLeaveLeaveId: undefined,
          lastWorkingDay: undefined,
          updatedAt: nowIso,
          updatedBy: 'Leave Status Auto-Sync',
          _updatedAt: nowEpoch
        };
        return updated;
      }
    }

    return emp;
  });

  return {
    nextEmployees: changed ? nextEmployees : employees,
    changed,
    transitions
  };
}
