import type { AttendanceRecord, Employee, LeaveRequest, PublicHoliday } from '../types';
import { auth } from '../firebase';
import {
  getCachedTimesheets,
  loadEmployeeAssignments,
  loadTimesheetSettings,
  saveTimesheetRecordsBatch,
} from '../services/manpowerOperationsService';
import { buildLiveAttendanceTimesheets } from './attendanceRealtimeBridge';
import { getMonthStartEnd } from './hourlyPayrollEngine';
import type { TimesheetRecord } from '../types/operationsTypes';

export interface AttendanceSyncTarget {
  employeeId?: string;
  empNo?: string;
  date: string; // YYYY-MM-DD
}

export interface AffectedTimesheetBucket {
  periodKey: string; // YYYY-MM
  periodStart: string;
  periodEnd: string;
  employeeIds: Set<string>;
}

/**
 * Pure helper: coalesces arbitrary Attendance & Clock edit targets into unique
 * (periodKey -> Set<employeeId>) buckets so rapid or bulk edits trigger ONE batch sync per month.
 */
export function collectAffectedTimesheetBuckets(
  targets: AttendanceSyncTarget[],
  employees: Pick<Employee, 'id' | 'empNo'>[]
): AffectedTimesheetBucket[] {
  const empById = new Map<string, string>();
  const empByNo = new Map<string, string>();
  for (const e of employees || []) {
    if (e.id) empById.set(e.id, e.id);
    if (e.empNo) empByNo.set(e.empNo, e.id);
  }

  const bucketMap = new Map<string, AffectedTimesheetBucket>();
  for (const t of targets || []) {
    if (!t || !/^\d{4}-\d{2}-\d{2}$/.test(t.date || '')) continue;
    const resolvedId =
      (t.employeeId && empById.get(t.employeeId)) ||
      (t.empNo && empByNo.get(t.empNo)) ||
      '';
    if (!resolvedId) continue;

    const periodKey = t.date.slice(0, 7);
    let bucket = bucketMap.get(periodKey);
    if (!bucket) {
      const range = getMonthStartEnd(periodKey);
      bucket = {
        periodKey,
        periodStart: range.start,
        periodEnd: range.end,
        employeeIds: new Set<string>(),
      };
      bucketMap.set(periodKey, bucket);
    }
    bucket.employeeIds.add(resolvedId);
  }
  return Array.from(bucketMap.values());
}

type AutoSyncContextGetters = {
  getEmployees: () => Employee[];
  getAttendanceRecords: () => AttendanceRecord[];
  getHolidays: () => PublicHoliday[];
  getLeaveRequests: () => LeaveRequest[];
  getActorName: () => string;
};

let registeredGetters: AutoSyncContextGetters | null = null;
let pendingTargets: AttendanceSyncTarget[] = [];
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let isFlushing = false;

const AUTO_SYNC_DEBOUNCE_MS = 1200;

/**
 * Registers live state getters from HRContext so explicit Attendance & Clock mutations
 * can flush debounced Timesheet updates to Firestore without extra onSnapshot listeners
 * or writes inside render cycles.
 */
export function configureAttendanceAutoSync(getters: AutoSyncContextGetters | null): void {
  registeredGetters = getters;
}

/**
 * Queues one or more explicit Attendance & Clock edits to automatically sync into
 * the affected employee(s)' Firestore timesheet record(s) after a short trailing debounce.
 * NEVER call this from onSnapshot or React render effects.
 */
export function scheduleAttendanceToTimesheetSync(targets: AttendanceSyncTarget[]): void {
  if (!registeredGetters || !targets || targets.length === 0) return;
  for (const t of targets) {
    if (t && t.date && (t.employeeId || t.empNo)) {
      pendingTargets.push(t);
    }
  }
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void flushPendingAttendanceToTimesheetSync();
  }, AUTO_SYNC_DEBOUNCE_MS);
}

/**
 * Flushes queued Attendance & Clock edits into Firestore timesheets in a single batch per period.
 * - Skips locked, invoiced, paid, client-approved, and manually entered lines.
 * - Skips no-op writes (only saves sheets where at least one line actually changed).
 * - Never fakes "synced" on offline/error (delegates to saveTimesheetRecordsBatch).
 */
export async function flushPendingAttendanceToTimesheetSync(): Promise<TimesheetRecord[]> {
  if (isFlushing || !registeredGetters || pendingTargets.length === 0) return [];
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return [];
  if (!auth.currentUser) return [];

  const batchTargets = pendingTargets;
  pendingTargets = [];
  isFlushing = true;

  try {
    const employees = registeredGetters.getEmployees();
    const attendanceRecords = registeredGetters.getAttendanceRecords();
    const holidays = registeredGetters.getHolidays();
    const leaveRequests = registeredGetters.getLeaveRequests();
    const actorName = registeredGetters.getActorName() || 'Attendance Auto-Sync';

    const buckets = collectAffectedTimesheetBuckets(batchTargets, employees);
    if (buckets.length === 0) return [];

    const [assignments, settings] = await Promise.all([
      loadEmployeeAssignments(),
      loadTimesheetSettings(),
    ]);
    const cachedSheets = getCachedTimesheets();
    const nowIso = new Date().toISOString();
    const toPersist: TimesheetRecord[] = [];

    for (const bucket of buckets) {
      const targetEmps = employees.filter(e => bucket.employeeIds.has(e.id));
      if (targetEmps.length === 0) continue;

      const targetEmpIds = new Set(targetEmps.map(e => e.id));
      const existingForBucket = cachedSheets.filter(
        ts =>
          ts.periodStart === bucket.periodStart &&
          ts.periodEnd === bucket.periodEnd &&
          targetEmpIds.has(ts.employeeId)
      );
      const attendanceForBucket = attendanceRecords.filter(
        r =>
          r &&
          r.date >= bucket.periodStart &&
          r.date <= bucket.periodEnd &&
          (targetEmpIds.has(r.employeeId) ||
            (Boolean(r.empNo) && targetEmps.some(e => e.empNo === r.empNo)))
      );

      const merged = buildLiveAttendanceTimesheets({
        employees: targetEmps,
        attendanceRecords: attendanceForBucket,
        existingTimesheets: existingForBucket,
        periodStart: bucket.periodStart,
        periodEnd: bucket.periodEnd,
        assignments,
        holidays,
        settings,
        leaveRequests,
      });

      for (const changed of merged.changedSheets) {
        toPersist.push({
          ...changed,
          updatedAt: nowIso,
          updatedBy: `${actorName} (Attendance Sync)`,
        });
      }
    }

    if (toPersist.length === 0) return [];

    await saveTimesheetRecordsBatch(toPersist);
    return toPersist;
  } catch (err) {
    console.warn('[AttendanceAutoSync] Could not sync attendance to timesheets:', err);
    return [];
  } finally {
    isFlushing = false;
    // If more edits arrived while flushing, schedule another pass
    if (pendingTargets.length > 0 && !debounceTimer) {
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        void flushPendingAttendanceToTimesheetSync();
      }, AUTO_SYNC_DEBOUNCE_MS);
    }
  }
}
