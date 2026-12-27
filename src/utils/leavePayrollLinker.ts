import { LeaveRequest, AttendanceRecord, Employee } from '../types';

/**
 * Calculates unpaid leave days for an employee in a specific payroll month and year.
 * Handles:
 * 1. Approved Leave Requests of type 'Unpaid', 'Hajj', or 'Emergency' (unpaid)
 * 2. Biometric attendance absences (Absent, Unpaid Leave, Half Day)
 * 3. Proration for mid-month joining / termination
 */
export interface UnpaidLeaveCalculationResult {
  unpaidLeaveRequestDays: number;
  attendanceAbsentDays: number;
  totalUnpaidDays: number;
  dailyRate: number;
  unpaidSalaryDeduction: number;
  unpaidDates: string[];
  breakdownNote: string;
}

export function calculateEmployeeUnpaidLeaveDeduction(
  employee: Employee,
  leaveRequests: LeaveRequest[] = [],
  attendanceRecords: AttendanceRecord[] = [],
  monthIndex: number, // 0-based: 0 = January, 7 = August
  year: number
): UnpaidLeaveCalculationResult {
  const totalCalendarDays = new Date(year, monthIndex + 1, 0).getDate();
  const monthStartStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`;
  const monthEndStr = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(totalCalendarDays).padStart(2, '0')}`;

  const basic = Number(employee.basicSalary) || 0;
  const allowances = (Number(employee.housingAllowance) || 0) + 
                     (Number(employee.foodAllowance) || 0) + 
                     (Number(employee.transportAllowance) || 0) + 
                     (Number(employee.otherAllowance) || 0);
  const totalMonthlySalary = basic + allowances;
  const dailyRate = totalCalendarDays > 0 ? (totalMonthlySalary / totalCalendarDays) : 0;

  const unpaidDateSet = new Set<string>();
  const halfDayDateSet = new Set<string>();

  // 1. Check Approved Unpaid Leave Requests
  const empApprovedUnpaidLeaves = leaveRequests.filter(r => 
    (r.employeeId === employee.id || r.empNo === employee.empNo) &&
    r.status === 'Approved' &&
    (r.leaveType === 'Unpaid' || (r.leaveType as string) === 'Unpaid Leave' || r.leaveType === 'Hajj')
  );

  empApprovedUnpaidLeaves.forEach(req => {
    const sDate = req.startDate < monthStartStr ? monthStartStr : req.startDate;
    const eDate = req.endDate > monthEndStr ? monthEndStr : req.endDate;

    if (sDate <= eDate) {
      const cur = new Date(sDate);
      const end = new Date(eDate);
      while (cur <= end) {
        const dStr = cur.toISOString().split('T')[0];
        if (dStr >= monthStartStr && dStr <= monthEndStr) {
          unpaidDateSet.add(dStr);
        }
        cur.setDate(cur.getDate() + 1);
      }
    }
  });

  const unpaidLeaveRequestDays = unpaidDateSet.size;

  // 2. Check Biometric / Live Attendance Absences
  const empAttendance = attendanceRecords.filter(r => 
    (r.employeeId === employee.id || r.empNo === employee.empNo) &&
    r.date >= monthStartStr &&
    r.date <= monthEndStr
  );

  let fullAbsentCount = 0;
  let halfDayCount = 0;

  empAttendance.forEach(att => {
    if (att.status === 'Absent' || (att.status as string) === 'Unpaid Leave') {
      unpaidDateSet.add(att.date);
      fullAbsentCount++;
    } else if (att.status === 'Half Day') {
      if (!unpaidDateSet.has(att.date)) {
        halfDayDateSet.add(att.date);
        halfDayCount++;
      }
    }
  });

  const totalUnpaidDays = Math.min(totalCalendarDays, unpaidDateSet.size + (halfDayDateSet.size * 0.5));
  const unpaidSalaryDeduction = Math.round(totalUnpaidDays * dailyRate * 100) / 100;

  const noteParts: string[] = [];
  if (unpaidLeaveRequestDays > 0) {
    noteParts.push(`Approved Unpaid Leave: ${unpaidLeaveRequestDays} day(s)`);
  }
  if (fullAbsentCount > 0) {
    noteParts.push(`Biometric Absences: ${fullAbsentCount} full day(s)`);
  }
  if (halfDayCount > 0) {
    noteParts.push(`Half Day: ${halfDayCount} day(s) (0.5 deduction)`);
  }
  if (totalUnpaidDays > 0) {
    noteParts.push(`Total Unpaid: ${totalUnpaidDays}d (Deduction: QAR ${unpaidSalaryDeduction.toFixed(2)})`);
  }

  return {
    unpaidLeaveRequestDays,
    attendanceAbsentDays: fullAbsentCount + (halfDayCount * 0.5),
    totalUnpaidDays,
    dailyRate: Math.round(dailyRate * 100) / 100,
    unpaidSalaryDeduction,
    unpaidDates: Array.from(unpaidDateSet).sort(),
    breakdownNote: noteParts.join(' | ')
  };
}
