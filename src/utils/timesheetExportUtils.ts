import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Employee, AttendanceRecord, CompanyProfile, LeaveRequest, PublicHoliday } from '../types';
import {
  getLeaveTypeMeta,
  getApprovedLeavePaidFraction,
  findApprovedLeaveForEmployeeOnDate,
  LeaveTimesheetCode
} from './leaveAttendanceUtils';
import { escapeHtml, getQatarTodayISO, parseISODateParts } from './qatarDateMoney';
import { DEFAULT_COMPANY_NAME_EN, getCompanySlug } from './companyBrandSync';

export interface TimesheetDayInfo {
  dayNumber: number;
  dateKey: string; // YYYY-MM-DD
  dayName: string; // Sun, Mon, etc.
  isFriday: boolean;
  isHoliday: boolean;
  holidayName?: string;
}

export type TimesheetStatusCode = 'P' | 'A' | 'HD' | 'LT' | 'GP' | 'OFF' | 'PH' | LeaveTimesheetCode;

export interface EmployeeTimesheetRow {
  employee: Employee;
  days: {
    dateKey: string;
    dayNumber: number;
    statusCode: TimesheetStatusCode;
    statusLabel: string;
    checkIn: string;
    checkOut: string;
    isRegularized: boolean;
    isApprovedLeave?: boolean;
    approvedLeaveType?: string;
    leavePayType?: string;
    regularizationReason?: string;
    regularizedBy?: string;
    notes?: string;
  }[];
  totals: {
    totalDays: number;
    presentDays: number;
    weeklyOffDays: number;
    leaveDays: number;
    paidDays: number;
    absentDays: number;
    halfDays: number;
    lateMarks: number;
    gpExpiryDays: number;
    sickLeaveDays: number;
    regularizedDays: number;
    totalHoursWorked: number;
  };
}

/**
 * Helper to get days in month
 */
export function getMonthDaysArray(year: number, monthIndex: number, holidays: PublicHoliday[] = []): TimesheetDayInfo[] {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const days: TimesheetDayInfo[] = [];

  for (let day = 1; day <= daysInMonth; day++) {
    const dayStr = String(day).padStart(2, '0');
    const monthStr = String(monthIndex + 1).padStart(2, '0');
    const dateKey = `${year}-${monthStr}-${dayStr}`;
    const dObj = new Date(year, monthIndex, day);
    const dayName = dObj.toLocaleDateString('en-US', { weekday: 'short' });
    const isFriday = dObj.getDay() === 5; // Friday in Qatar

    const matchedHoliday = holidays.find(h => 
      (h as any).date === dateKey || 
      (h.startDate && h.endDate && dateKey >= h.startDate && dateKey <= h.endDate) ||
      h.startDate === dateKey
    );

    days.push({
      dayNumber: day,
      dateKey,
      dayName,
      isFriday,
      isHoliday: !!matchedHoliday,
      holidayName: matchedHoliday?.title || (matchedHoliday as any)?.name
    });
  }

  return days;
}

/**
 * Computes the full monthly timesheet rows for all given employees
 */
export function calculateWorkforceTimesheet(
  employees: Employee[],
  attendanceRecords: AttendanceRecord[],
  year: number,
  monthIndex: number,
  leaveRequests: LeaveRequest[] = [],
  holidays: PublicHoliday[] = []
): { daysInfo: TimesheetDayInfo[]; rows: EmployeeTimesheetRow[] } {
  const daysInfo = getMonthDaysArray(year, monthIndex, holidays);

  // Index attendance records by `${empId || empNo}_${date}`
  const recordMap = new Map<string, AttendanceRecord>();
  attendanceRecords.forEach(r => {
    if (r.employeeId && r.date) {
      recordMap.set(`${r.employeeId}_${r.date}`, r);
    }
    if (r.empNo && r.date) {
      recordMap.set(`${r.empNo}_${r.date}`, r);
    }
  });

  // Approved leaves
  const approvedLeaves = leaveRequests.filter(l => l.status === 'Approved');

  const rows: EmployeeTimesheetRow[] = employees.map(emp => {
    let presentCount = 0;
    let absentCount = 0;
    let leaveCount = 0;
    let paidLeaveCount = 0;
    let halfDayCount = 0;
    let lateCount = 0;
    let gpExpiryCount = 0;
    let sickLeaveCount = 0;
    let offCount = 0;
    let regularizedCount = 0;

    const daysData = daysInfo.map(dInfo => {
      const rec = recordMap.get(`${emp.id}_${dInfo.dateKey}`) || recordMap.get(`${emp.empNo}_${dInfo.dateKey}`);

      // Approved leave from Leave Management always takes authoritative precedence and is locked
      const approvedLeave = findApprovedLeaveForEmployeeOnDate(approvedLeaves, emp, dInfo.dateKey);
      const isLockedLeaveRec = Boolean(rec?.isLockedByApprovedLeave || rec?.approvedLeaveId);

      let statusCode: TimesheetStatusCode = 'P';
      let statusLabel = 'Present';
      let checkIn = rec?.checkIn || '08:00';
      let checkOut = rec?.checkOut || '17:00';
      let isApprovedLeave = false;
      let approvedLeaveType: string | undefined;
      let leavePayType: string | undefined;
      const isRegularized = !approvedLeave && !isLockedLeaveRec && Boolean(rec?.isRegularized);

      if (isRegularized) {
        regularizedCount++;
      }

      if (approvedLeave || isLockedLeaveRec) {
        const leaveType = approvedLeave?.leaveType || rec?.approvedLeaveType;
        const payType = approvedLeave?.payType || rec?.approvedLeavePayType;
        const meta = getLeaveTypeMeta(leaveType, payType);
        statusCode = meta.code;
        statusLabel = meta.label;
        checkIn = '--:--';
        checkOut = '--:--';
        isApprovedLeave = true;
        approvedLeaveType = leaveType;
        leavePayType = payType;
        leaveCount++;
        paidLeaveCount += getApprovedLeavePaidFraction(approvedLeave || { leaveType, payType });
      } else if (rec) {
        if (rec.status === 'Absent') {
          statusCode = 'A';
          statusLabel = 'Absent';
          checkIn = rec.checkIn || '--:--';
          checkOut = rec.checkOut || '--:--';
          absentCount++;
        } else if (rec.status === 'On Leave') {
          statusCode = 'L';
          statusLabel = 'On Leave';
          checkIn = rec.checkIn || '--:--';
          checkOut = rec.checkOut || '--:--';
          leaveCount++;
          paidLeaveCount += 1;
        } else if (rec.status === 'Half Day') {
          statusCode = 'HD';
          statusLabel = 'Half Day';
          halfDayCount++;
          presentCount += 0.5;
        } else if (rec.status === 'Late') {
          statusCode = 'LT';
          statusLabel = 'Late Arrival';
          lateCount++;
          presentCount++;
        } else if (rec.status === 'GP Expiry') {
          statusCode = 'GP';
          statusLabel = 'Gate Pass Expiry';
          gpExpiryCount++;
          presentCount++;
        } else if (rec.status === 'Sick Leave' || (rec.status as string) === 'SL') {
          statusCode = 'SL';
          statusLabel = 'Sick Leave (GP Rule)';
          sickLeaveCount++;
          presentCount++;
        } else {
          statusCode = 'P';
          statusLabel = 'Present';
          presentCount++;
        }
      } else if (dInfo.isHoliday) {
        statusCode = 'PH';
        statusLabel = dInfo.holidayName || 'Public Holiday';
        offCount++;
      } else if (dInfo.isFriday) {
        statusCode = 'OFF';
        statusLabel = 'Weekly Off (Friday)';
        offCount++;
      } else {
        // Default on standard working day in Qatar is Present
        statusCode = 'P';
        statusLabel = 'Present';
        presentCount++;
      }

      return {
        dateKey: dInfo.dateKey,
        dayNumber: dInfo.dayNumber,
        statusCode,
        statusLabel,
        checkIn,
        checkOut,
        isRegularized,
        isApprovedLeave,
        approvedLeaveType,
        leavePayType,
        regularizationReason: rec?.regularizationReason,
        regularizedBy: rec?.regularizedBy,
        notes: rec?.notes
      };
    });

    // Total Paid days in Qatar standard (Present + Off days + Paid Approved Leaves)
    const paidDays = Math.round((presentCount + offCount + paidLeaveCount) * 10) / 10;
    const totalHoursWorked = Math.round(presentCount * 8 * 10) / 10;

    return {
      employee: emp,
      days: daysData,
      totals: {
        totalDays: daysInfo.length,
        presentDays: Math.round(presentCount * 10) / 10,
        weeklyOffDays: offCount,
        leaveDays: leaveCount,
        paidDays,
        absentDays: absentCount,
        halfDays: halfDayCount,
        lateMarks: lateCount,
        gpExpiryDays: gpExpiryCount,
        sickLeaveDays: sickLeaveCount,
        regularizedDays: regularizedCount,
        totalHoursWorked
      }
    };
  });

  return { daysInfo, rows };
}

/**
 * Export Monthly Timesheet to formatted Excel Workbook (.xlsx)
 */
export async function exportMonthlyTimesheetToExcel(
  employees: Employee[],
  attendanceRecords: AttendanceRecord[],
  monthStr: string, // YYYY-MM
  company?: CompanyProfile,
  filterDept: string = 'All',
  leaveRequests: LeaveRequest[] = [],
  holidays: PublicHoliday[] = []
): Promise<void> {
  const [yearStr, mIndexStr] = monthStr.split('-');
  const qatarYm = parseISODateParts(getQatarTodayISO()) || { year: 2026, month: 1, day: 1 };
  const parsedYear = parseInt(yearStr, 10);
  const parsedMonth = parseInt(mIndexStr, 10);
  const year = !isNaN(parsedYear) && parsedYear > 1900 ? parsedYear : qatarYm.year;
  const monthIndex = (!isNaN(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth : qatarYm.month) - 1;

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const monthName = monthNames[monthIndex] || monthNames[qatarYm.month - 1];

  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const filteredEmployees = filterDept && filterDept !== 'All'
    ? employees.filter(e => e.department === filterDept)
    : employees;

  const { daysInfo, rows } = calculateWorkforceTimesheet(
    filteredEmployees,
    attendanceRecords,
    year,
    monthIndex,
    leaveRequests,
    holidays
  );

  const workbook = new ExcelJS.Workbook();
  workbook.creator = `${compName} Human Resources`;
  workbook.lastModifiedBy = `${compName} Human Resources`;
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet(`${monthName} ${year} Timesheet`, {
    views: [{ state: 'frozen', xSplit: 5, ySplit: 6 }]
  });

  // Calculate total columns: 5 info cols + days + 11 totals cols
  const totalDaysCount = daysInfo.length;
  const totalColsCount = 5 + totalDaysCount + 10;

  // 1. Title Row
  worksheet.mergeCells(1, 1, 1, totalColsCount);
  const titleCell = worksheet.getCell(1, 1);
  titleCell.value = `${compName.toUpperCase()} — MONTHLY ATTENDANCE TIMESHEET`;
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } }; // Slate 900
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  worksheet.getRow(1).height = 30;

  // 2. Subtitle / Metadata Row
  worksheet.mergeCells(2, 1, 2, totalColsCount);
  const subCell = worksheet.getCell(2, 1);
  subCell.value = `Attendance Period: ${monthName} ${year} | Department Filter: ${filterDept} | Total Workforce: ${rows.length} Staff | State of Qatar Labour Law No. (14) Article (73) & WPS Compliant`;
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FFE2E8F0' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } }; // Slate 800
  subCell.alignment = { horizontal: 'center', vertical: 'middle' };
  worksheet.getRow(2).height = 20;

  // 3. Legend Row
  worksheet.mergeCells(3, 1, 3, totalColsCount);
  const legendCell = worksheet.getCell(3, 1);
  legendCell.value = 'LEGEND:  [ P ] Present  |  [ A ] Absent  |  [ AL ] Annual Leave  |  [ SL ] Sick Leave  |  [ UL ] Unpaid Leave  |  [ EL ] Emergency  |  [ ML/PL/HL/BL/CL/L ] Other Leave  |  [ HD ] Half Day  |  [ LT ] Late  |  [ GP ] Gate Pass Expiry  |  [ OFF ] Friday Rest Day  |  [ * ] Regularized';
  legendCell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FF334155' } };
  legendCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } }; // Slate 100
  legendCell.alignment = { horizontal: 'center', vertical: 'middle' };
  worksheet.getRow(3).height = 18;

  // 4. Super Header Groups (Row 4)
  // Employee Information
  worksheet.mergeCells('A4:E4');
  const empGroupCell = worksheet.getCell('A4');
  empGroupCell.value = 'EMPLOYEE PARTICULARS';
  empGroupCell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
  empGroupCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E3A8A' } }; // Navy Blue
  empGroupCell.alignment = { horizontal: 'center', vertical: 'middle' };

  // Daily Days Span
  const firstDayCol = 6;
  const lastDayCol = 5 + totalDaysCount;
  worksheet.mergeCells(4, firstDayCol, 4, lastDayCol);
  const daysGroupCell = worksheet.getCell(4, firstDayCol);
  daysGroupCell.value = `DAILY ATTENDANCE RECORD (${monthName.toUpperCase()} 1 – ${totalDaysCount})`;
  daysGroupCell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
  daysGroupCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0369A1' } }; // Sky 700
  daysGroupCell.alignment = { horizontal: 'center', vertical: 'middle' };

  // Totals Span
  const firstTotalCol = lastDayCol + 1;
  worksheet.mergeCells(4, firstTotalCol, 4, totalColsCount);
  const totalsGroupCell = worksheet.getCell(4, firstTotalCol);
  totalsGroupCell.value = 'MONTHLY ATTENDANCE SUMMARY & PAYROLL DAYS';
  totalsGroupCell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
  totalsGroupCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF047857' } }; // Emerald 700
  totalsGroupCell.alignment = { horizontal: 'center', vertical: 'middle' };
  worksheet.getRow(4).height = 20;

  // 5. Column Headers (Row 5 - Day Numbers & Names)
  const headerCols: { label: string; width: number }[] = [
    { label: '#', width: 5 },
    { label: 'Emp No', width: 10 },
    { label: 'Employee Name', width: 22 },
    { label: 'Designation', width: 20 },
    { label: 'Department / Site', width: 20 }
  ];

  daysInfo.forEach(d => {
    headerCols.push({
      label: `${d.dayNumber}\n${d.dayName}`,
      width: 5
    });
  });

  const totalsHeaders: { label: string; width: number }[] = [
    { label: 'Total\nDays', width: 8 },
    { label: 'Present\n(P)', width: 8 },
    { label: 'Weekly\nOffs', width: 8 },
    { label: 'Approved\nLeave', width: 9 },
    { label: 'PAID\nDAYS', width: 9 },
    { label: 'Absent\n(A)', width: 8 },
    { label: 'Half\nDay', width: 7 },
    { label: 'Late\nMarks', width: 7 },
    { label: 'Gate Pass\nExpiry', width: 9 },
    { label: 'Regularized\n(REG)', width: 11 }
  ];

  totalsHeaders.forEach(th => headerCols.push(th));

  const row5 = worksheet.getRow(5);
  row5.height = 28;

  headerCols.forEach((col, idx) => {
    const colNumber = idx + 1;
    const cell = row5.getCell(colNumber);
    cell.value = col.label;
    cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF334155' } }; // Slate 700
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF64748B' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FF475569' } },
      right: { style: 'thin', color: { argb: 'FF475569' } }
    };
    worksheet.getColumn(colNumber).width = col.width;

    // Highlight Friday header
    if (colNumber >= 6 && colNumber < firstTotalCol) {
      const dayIdx = colNumber - 6;
      if (daysInfo[dayIdx]?.isFriday) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF475569' } };
      }
    }
  });

  // 6. Data Rows
  let currentRowIdx = 6;
  rows.forEach((r, rIdx) => {
    const dataRow = worksheet.getRow(currentRowIdx);
    dataRow.height = 20;
    const isEven = rIdx % 2 === 0;

    // Info columns
    dataRow.getCell(1).value = rIdx + 1;
    dataRow.getCell(2).value = r.employee.empNo;
    dataRow.getCell(3).value = r.employee.name;
    dataRow.getCell(4).value = r.employee.designation;
    dataRow.getCell(5).value = `${r.employee.department} (${r.employee.project})`;

    dataRow.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    dataRow.getCell(2).alignment = { horizontal: 'center', vertical: 'middle' };
    dataRow.getCell(3).alignment = { horizontal: 'left', vertical: 'middle' };
    dataRow.getCell(4).alignment = { horizontal: 'left', vertical: 'middle' };
    dataRow.getCell(5).alignment = { horizontal: 'left', vertical: 'middle' };

    for (let c = 1; c <= 5; c++) {
      const cell = dataRow.getCell(c);
      cell.font = { name: 'Calibri', size: 9, bold: c === 2 || c === 3 };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isEven ? 'FFFFFFFF' : 'FFF8FAFC' } };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };
    }

    // Daily attendance cells
    r.days.forEach((dayData, dIdx) => {
      const colNum = 6 + dIdx;
      const cell = dataRow.getCell(colNum);
      const isFriday = daysInfo[dIdx]?.isFriday;

      const code = dayData.isRegularized ? `${dayData.statusCode}*` : dayData.statusCode;
      cell.value = code;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.font = { name: 'Calibri', size: 8.5, bold: true };

      // Border
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };

      // Styling based on status
      if (dayData.statusCode === 'P') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } }; // Light green
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FF15803D' } };
      } else if (dayData.statusCode === 'A') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } }; // Light red
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FFB91C1C' } };
      } else if (dayData.statusCode === 'AL') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } }; // Light sky
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FF0369A1' } };
      } else if (dayData.statusCode === 'UL') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFEDD5' } }; // Light orange
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FFC2410C' } };
      } else if (dayData.statusCode === 'EL') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } }; // Light amber
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FFB45309' } };
      } else if (dayData.statusCode === 'ML') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFCE7F3' } }; // Light pink
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FFBE185D' } };
      } else if (dayData.statusCode === 'PL') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0E7FF' } }; // Light indigo
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FF4338CA' } };
      } else if (dayData.statusCode === 'HL') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD1FAE5' } }; // Light emerald
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FF047857' } };
      } else if (dayData.statusCode === 'BL') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } }; // Slate
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FF334155' } };
      } else if (dayData.statusCode === 'CL') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCFFAFE' } }; // Light cyan
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FF0E7490' } };
      } else if (dayData.statusCode === 'L') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEF3C7' } }; // Light amber
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FFB45309' } };
      } else if (dayData.statusCode === 'HD') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3E8FF' } }; // Purple
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FF7E22CE' } };
      } else if (dayData.statusCode === 'LT') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFEDD5' } }; // Orange
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FFC2410C' } };
      } else if (dayData.statusCode === 'GP') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFE4E6' } }; // Rose
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FFBE123C' } };
      } else if (dayData.statusCode === 'SL') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCCFBF1' } }; // Teal
        cell.font = { name: 'Calibri', size: 8.5, bold: true, color: { argb: 'FF0F766E' } };
      } else if (isFriday || dayData.statusCode === 'OFF') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } }; // Slate light
        cell.font = { name: 'Calibri', size: 8, color: { argb: 'FF64748B' } };
      }

      // If approved leave or regularized, add note
      if (dayData.isApprovedLeave) {
        cell.note = `Locked: Approved ${dayData.statusLabel} (Leave Management)`;
      } else if (dayData.isRegularized && dayData.regularizationReason) {
        cell.note = `Regularized by ${dayData.regularizedBy || 'Admin'}: ${dayData.regularizationReason}`;
      }
    });

    // Summary Totals
    const totalsValues = [
      r.totals.totalDays,
      r.totals.presentDays,
      r.totals.weeklyOffDays,
      r.totals.leaveDays,
      r.totals.paidDays,
      r.totals.absentDays,
      r.totals.halfDays,
      r.totals.lateMarks,
      r.totals.gpExpiryDays,
      r.totals.regularizedDays
    ];

    totalsValues.forEach((val, idx) => {
      const colNum = firstTotalCol + idx;
      const cell = dataRow.getCell(colNum);
      cell.value = val;
      cell.alignment = { horizontal: 'right', vertical: 'middle' };
      cell.font = { name: 'Calibri', size: 9, bold: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } }
      };

      // Special highlight for Paid Days column
      if (idx === 4) { // PAID DAYS
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDCFCE7' } };
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF15803D' } };
      } else if (idx === 5 && val > 0) { // ABSENT
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFEE2E2' } };
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFB91C1C' } };
      } else if (idx === 9 && val > 0) { // REGULARIZED
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE0F2FE' } };
        cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF0369A1' } };
      } else {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: isEven ? 'FFFFFFFF' : 'FFF8FAFC' } };
      }
    });

    currentRowIdx++;
  });

  // 7. Grand Totals Summary Row (Bottom)
  const totalRow = worksheet.getRow(currentRowIdx);
  totalRow.height = 24;

  for (let c = 1; c <= totalColsCount; c++) {
    const cell = totalRow.getCell(c);
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } }; // Slate 900
    cell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF0284C7' } },
      bottom: { style: 'double', color: { argb: 'FF0284C7' } },
      left: { style: 'thin', color: { argb: 'FF334155' } },
      right: { style: 'thin', color: { argb: 'FF334155' } }
    };
  }

  worksheet.mergeCells(currentRowIdx, 1, currentRowIdx, 5);
  const totalTitle = totalRow.getCell(1);
  totalTitle.value = `DAILY TOTAL PRESENT & SUMMARY (${rows.length} WORKFORCE)`;
  totalTitle.alignment = { horizontal: 'left', vertical: 'middle' };

  // Calculate sum of present people per day
  daysInfo.forEach((d, dIdx) => {
    const colNum = 6 + dIdx;
    const presentOnThisDay = rows.filter(r => {
      const day = r.days[dIdx];
      return day?.statusCode === 'P' || day?.statusCode === 'LT' || day?.statusCode === 'GP' || (day?.statusCode === 'SL' && !day?.isApprovedLeave);
    }).length;
    const cell = totalRow.getCell(colNum);
    cell.value = presentOnThisDay;
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  // Calculate cumulative sums for Totals columns
  const startRow = 6;
  const endRow = currentRowIdx - 1;
  for (let i = 0; i < 10; i++) {
    const colNum = firstTotalCol + i;
    const colLetter = worksheet.getColumn(colNum).letter;
    const cell = totalRow.getCell(colNum);
    cell.value = { formula: `SUM(${colLetter}${startRow}:${colLetter}${endRow})` };
    cell.alignment = { horizontal: 'right', vertical: 'middle' };
    cell.numFmt = '#,##0.0';
  }

  // 8. Signatory Footer Rows
  currentRowIdx += 3;
  const sigRow1 = worksheet.getRow(currentRowIdx);
  sigRow1.height = 22;
  worksheet.mergeCells(currentRowIdx, 2, currentRowIdx, 6);
  worksheet.getCell(currentRowIdx, 2).value = 'PREPARED BY:';
  worksheet.getCell(currentRowIdx, 2).font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF475569' } };

  worksheet.mergeCells(currentRowIdx, 12, currentRowIdx, 18);
  worksheet.getCell(currentRowIdx, 12).value = 'VERIFIED BY (HR MANAGER):';
  worksheet.getCell(currentRowIdx, 12).font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF475569' } };

  worksheet.mergeCells(currentRowIdx, 24, currentRowIdx, 30);
  worksheet.getCell(currentRowIdx, 24).value = 'APPROVED BY (GENERAL MANAGER):';
  worksheet.getCell(currentRowIdx, 24).font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF475569' } };

  currentRowIdx++;
  const sigRow2 = worksheet.getRow(currentRowIdx);
  sigRow2.height = 20;
  worksheet.mergeCells(currentRowIdx, 2, currentRowIdx, 6);
  worksheet.getCell(currentRowIdx, 2).value = 'Site Timekeeper / Engineer';
  worksheet.getCell(currentRowIdx, 2).font = { name: 'Calibri', size: 9, italic: true };

  worksheet.mergeCells(currentRowIdx, 12, currentRowIdx, 18);
  worksheet.getCell(currentRowIdx, 12).value = 'Authorized Signatory';
  worksheet.getCell(currentRowIdx, 12).font = { name: 'Calibri', size: 9, bold: true };

  worksheet.mergeCells(currentRowIdx, 24, currentRowIdx, 30);
  worksheet.getCell(currentRowIdx, 24).value = 'General Manager';
  worksheet.getCell(currentRowIdx, 24).font = { name: 'Calibri', size: 9, bold: true };

  // Write workbook to buffer and trigger browser download
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const cleanDept = filterDept.replace(/[^a-zA-Z0-9]/g, '_');
  const compSlug = getCompanySlug(compName);
  link.download = `${compSlug}_Monthly_Timesheet_${monthName}_${year}_${cleanDept}.xlsx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Printable HTML generator for Landscape Timesheet
 */
export function generateMonthlyTimesheetHTML(
  employees: Employee[],
  attendanceRecords: AttendanceRecord[],
  monthStr: string,
  company?: CompanyProfile,
  filterDept: string = 'All',
  leaveRequests: LeaveRequest[] = [],
  holidays: PublicHoliday[] = []
): string {
  const [yearStr, mIndexStr] = monthStr.split('-');
  const qatarYm = parseISODateParts(getQatarTodayISO()) || { year: 2026, month: 1, day: 1 };
  const parsedYear = parseInt(yearStr, 10);
  const parsedMonth = parseInt(mIndexStr, 10);
  const year = !isNaN(parsedYear) && parsedYear > 1900 ? parsedYear : qatarYm.year;
  const monthIndex = (!isNaN(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth : qatarYm.month) - 1;

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const monthName = monthNames[monthIndex] || monthNames[qatarYm.month - 1];
  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const crNo = company?.crNumber || '';
  const filteredEmployees = filterDept && filterDept !== 'All'
    ? employees.filter(e => e.department === filterDept)
    : employees;

  const { daysInfo, rows } = calculateWorkforceTimesheet(
    filteredEmployees,
    attendanceRecords,
    year,
    monthIndex,
    leaveRequests,
    holidays
  );

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Monthly Attendance Timesheet - ${monthName} ${year}</title>
  <style>
    @page {
      size: A3 landscape;
      margin: 8mm;
    }
    * {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    body {
      margin: 0;
      padding: 0;
      font-family: 'Calibri', 'Segoe UI', Arial, sans-serif;
      color: #0f172a;
      background: #ffffff;
      font-size: 8.5px;
    }
    .header {
      border-bottom: 2px solid #800000;
      padding-bottom: 6px;
      margin-bottom: 8px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .title-en {
      font-size: 13px;
      font-weight: 800;
      color: #800000;
      text-transform: uppercase;
    }
    .sub-en {
      font-size: 8.5px;
      color: #475569;
    }
    .legend {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 4px;
      padding: 4px 8px;
      font-size: 8px;
      display: flex;
      gap: 12px;
      margin-bottom: 8px;
      flex-wrap: wrap;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8px;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 3px 2px;
      text-align: center;
    }
    th {
      background: #1e293b;
      color: #ffffff;
      font-weight: bold;
    }
    .th-sub {
      background: #334155;
      font-size: 7.5px;
    }
    .th-friday {
      background: #475569 !important;
    }
    .cell-p { background: #dcfce7; color: #15803d; font-weight: bold; }
    .cell-a { background: #fee2e2; color: #b91c1c; font-weight: bold; }
    .cell-l { background: #fef3c7; color: #b45309; font-weight: bold; }
    .cell-al { background: #e0f2fe; color: #0369a1; font-weight: bold; }
    .cell-ul { background: #ffedd5; color: #c2410c; font-weight: bold; }
    .cell-el { background: #fef3c7; color: #b45309; font-weight: bold; }
    .cell-ml { background: #fce7f3; color: #be185d; font-weight: bold; }
    .cell-pl { background: #e0e7ff; color: #4338ca; font-weight: bold; }
    .cell-hl { background: #d1fae5; color: #047857; font-weight: bold; }
    .cell-bl { background: #e2e8f0; color: #334155; font-weight: bold; }
    .cell-cl { background: #cffafe; color: #0e7490; font-weight: bold; }
    .cell-hd { background: #f3e8ff; color: #7e22ce; font-weight: bold; }
    .cell-lt { background: #ffedd5; color: #c2410c; font-weight: bold; }
    .cell-gp { background: #ffe4e6; color: #be123c; font-weight: bold; }
    .cell-sl { background: #ccfbf1; color: #0f766e; font-weight: bold; }
    .cell-off { background: #f1f5f9; color: #64748b; }
    .tfoot-row td {
      background: #0f172a;
      color: #ffffff;
      font-weight: bold;
    }
    .sig-table {
      width: 100%;
      margin-top: 15px;
      border: none;
    }
    .sig-table td {
      border: none;
      text-align: left;
      font-size: 8.5px;
      padding: 4px 10px;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="title-en">${escapeHtml(compName)}</div>
      <div class="sub-en">MONTHLY ATTENDANCE TIMESHEET · ${escapeHtml(monthName.toUpperCase())} ${year} · C.R. No: ${escapeHtml(crNo)}</div>
    </div>
    <div style="text-align: right; font-size: 8px; color: #475569;">
      <div>Department: <strong>${escapeHtml(filterDept)}</strong> | Staff Count: <strong>${rows.length}</strong></div>
      <div>Qatar Labour Law Article 73 & Wage Protection System (WPS) Compliant</div>
    </div>
  </div>

  <div class="legend">
    <span><strong>[ P ]</strong> Present</span>
    <span><strong>[ A ]</strong> Absent</span>
    <span><strong>[ AL ]</strong> Annual Leave</span>
    <span><strong>[ SL ]</strong> Sick Leave</span>
    <span><strong>[ UL ]</strong> Unpaid Leave</span>
    <span><strong>[ EL ]</strong> Emergency Leave</span>
    <span><strong>[ ML/PL/HL/BL/CL/L ]</strong> Other Approved Leave</span>
    <span><strong>[ HD ]</strong> Half Day (0.5)</span>
    <span><strong>[ LT ]</strong> Late Arrival</span>
    <span><strong>[ GP ]</strong> Gate Pass Expiry</span>
    <span><strong>[ OFF ]</strong> Friday Rest Day</span>
    <span><strong>[ * ]</strong> Regularized</span>
  </div>

  <table>
    <thead>
      <tr>
        <th rowspan="2" style="width: 25px;">#</th>
        <th rowspan="2" style="width: 50px;">Emp ID</th>
        <th rowspan="2" style="width: 110px; text-align: left;">Employee Name</th>
        <th rowspan="2" style="width: 90px; text-align: left;">Designation</th>
        <th rowspan="2" style="width: 80px; text-align: left;">Department</th>
        <th colspan="${daysInfo.length}">Daily Attendance Record (${monthName} ${year})</th>
        <th colspan="7">Monthly Totals</th>
      </tr>
      <tr class="th-sub">
        ${daysInfo.map(d => `
          <th class="${d.isFriday ? 'th-friday' : ''}">
            ${d.dayNumber}<br/>${d.dayName}
          </th>
        `).join('')}
        <th style="background: #047857;">Paid Days</th>
        <th>Present</th>
        <th>Off</th>
        <th>Leave</th>
        <th>Absent</th>
        <th>Half</th>
        <th>Reg</th>
      </tr>
    </thead>
    <tbody>
      ${rows.map((r, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td style="font-family: monospace; font-weight: bold;">${escapeHtml(r.employee.empNo)}</td>
          <td style="text-align: left; font-weight: 600;">${escapeHtml(r.employee.name)}</td>
          <td style="text-align: left;">${escapeHtml(r.employee.designation)}</td>
          <td style="text-align: left;">${escapeHtml(r.employee.department)}</td>
          ${r.days.map(d => {
            let cls = 'cell-off';
            if (d.statusCode === 'P') cls = 'cell-p';
            else if (d.statusCode === 'A') cls = 'cell-a';
            else if (d.statusCode === 'AL') cls = 'cell-al';
            else if (d.statusCode === 'UL') cls = 'cell-ul';
            else if (d.statusCode === 'EL') cls = 'cell-el';
            else if (d.statusCode === 'ML') cls = 'cell-ml';
            else if (d.statusCode === 'PL') cls = 'cell-pl';
            else if (d.statusCode === 'HL') cls = 'cell-hl';
            else if (d.statusCode === 'BL') cls = 'cell-bl';
            else if (d.statusCode === 'CL') cls = 'cell-cl';
            else if (d.statusCode === 'L') cls = 'cell-l';
            else if (d.statusCode === 'HD') cls = 'cell-hd';
            else if (d.statusCode === 'LT') cls = 'cell-lt';
            else if (d.statusCode === 'GP') cls = 'cell-gp';
            else if (d.statusCode === 'SL') cls = 'cell-sl';

            return `<td class="${cls}" title="${escapeHtml(d.statusLabel)}">${escapeHtml(d.isRegularized ? `${d.statusCode}*` : d.statusCode)}</td>`;
          }).join('')}
          <td style="background: #dcfce7; font-weight: bold; color: #15803d;">${r.totals.paidDays}</td>
          <td>${r.totals.presentDays}</td>
          <td>${r.totals.weeklyOffDays}</td>
          <td>${r.totals.leaveDays}</td>
          <td style="${r.totals.absentDays > 0 ? 'background: #fee2e2; color: #b91c1c; font-weight: bold;' : ''}">${r.totals.absentDays}</td>
          <td>${r.totals.halfDays}</td>
          <td>${r.totals.regularizedDays}</td>
        </tr>
      `).join('')}
    </tbody>
    <tfoot>
      <tr class="tfoot-row">
        <td colspan="5" style="text-align: left; padding-left: 8px;">CUMULATIVE DAILY PRESENT HEADCOUNT:</td>
        ${daysInfo.map((d, dIdx) => {
          const presentCount = rows.filter(r => {
            const day = r.days[dIdx];
            return day?.statusCode === 'P' || day?.statusCode === 'LT' || day?.statusCode === 'GP' || (day?.statusCode === 'SL' && !day?.isApprovedLeave);
          }).length;
          return `<td>${presentCount}</td>`;
        }).join('')}
        <td>—</td>
        <td>—</td>
        <td>—</td>
        <td>—</td>
        <td>—</td>
        <td>—</td>
        <td>—</td>
      </tr>
    </tfoot>
  </table>

  <table class="sig-table">
    <tr>
      <td style="width: 33%;">
        <div><strong>PREPARED BY:</strong></div>
        <div style="margin-top: 25px; border-top: 1px dashed #64748b; width: 180px;">Site Timekeeper / Operations Lead</div>
      </td>
      <td style="width: 33%;">
        <div><strong>VERIFIED BY:</strong></div>
        <div style="margin-top: 25px; border-top: 1px dashed #64748b; width: 180px;">Authorized Signatory (HR & Admin Manager)</div>
      </td>
      <td style="width: 33%;">
        <div><strong>APPROVED BY:</strong></div>
        <div style="margin-top: 25px; border-top: 1px dashed #64748b; width: 180px;">General Manager (General Manager)</div>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Print Monthly Timesheet via invisible iframe
 */
export function printMonthlyTimesheet(
  employees: Employee[],
  attendanceRecords: AttendanceRecord[],
  monthStr: string,
  company?: CompanyProfile,
  filterDept: string = 'All',
  leaveRequests: LeaveRequest[] = [],
  holidays: PublicHoliday[] = []
): void {
  const html = generateMonthlyTimesheetHTML(
    employees,
    attendanceRecords,
    monthStr,
    company,
    filterDept,
    leaveRequests,
    holidays
  );

  const existing = document.getElementById('timesheet-print-iframe');
  if (existing) existing.remove();

  const iframe = document.createElement('iframe');
  iframe.id = 'timesheet-print-iframe';
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch (e) {
      console.warn('Iframe print failed', e);
    }
  }, 400);

  setTimeout(() => iframe.remove(), 6000);
}

/**
 * Export Monthly Timesheet directly to PDF using jsPDF + autoTable
 */
export function exportMonthlyTimesheetToPDF(
  employees: Employee[],
  attendanceRecords: AttendanceRecord[],
  monthStr: string,
  company?: CompanyProfile,
  filterDept: string = 'All',
  leaveRequests: LeaveRequest[] = [],
  holidays: PublicHoliday[] = []
): void {
  const filteredEmployees = filterDept && filterDept !== 'All'
    ? employees.filter(e => e.department === filterDept)
    : employees;

  const [yearStr, mIndexStr] = monthStr.split('-');
  const qatarYm = parseISODateParts(getQatarTodayISO()) || { year: 2026, month: 1, day: 1 };
  const parsedYear = parseInt(yearStr, 10);
  const parsedMonth = parseInt(mIndexStr, 10);
  const year = !isNaN(parsedYear) && parsedYear > 1900 ? parsedYear : qatarYm.year;
  const monthIndex = (!isNaN(parsedMonth) && parsedMonth >= 1 && parsedMonth <= 12 ? parsedMonth : qatarYm.month) - 1;

  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const monthName = monthNames[monthIndex] || monthNames[qatarYm.month - 1];
  const compName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const crNo = company?.crNumber || '';

  const { daysInfo, rows } = calculateWorkforceTimesheet(
    filteredEmployees,
    attendanceRecords,
    year,
    monthIndex,
    leaveRequests,
    holidays
  );

  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a3'
  });

  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Banner
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(10, 10, pageWidth - 20, 22, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.text(compName, 15, 18);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(203, 213, 225); // slate-300
  doc.text(
    `MONTHLY ATTENDANCE TIMESHEET · ${monthName.toUpperCase()} ${year} · C.R. No: ${crNo} | Department: ${filterDept} | Total Workforce: ${rows.length} Staff`,
    15,
    26
  );

  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184); // slate-400
  doc.text(
    'State of Qatar Labour Law No. (14) Article (73) & Wage Protection System (WPS) Compliant | [*] Regularized Attendance',
    pageWidth - 15,
    26,
    { align: 'right' }
  );

  // Table Columns
  const tableHeaders = [
    '#',
    'Emp No',
    'Employee Name',
    'Designation',
    'Department',
    ...daysInfo.map(d => `${d.dayNumber}\n${d.dayName}`),
    'Paid\nDays',
    'Present\n(P)',
    'Off\n(OFF)',
    'Leave\n(L)',
    'Absent\n(A)',
    'Half\n(HD)',
    'Reg\n(*)'
  ];

  const tableBody: (string | number)[][] = rows.map((r, idx) => [
    idx + 1,
    r.employee.empNo,
    r.employee.name,
    r.employee.designation,
    r.employee.department,
    ...r.days.map(d => (d.isRegularized ? `${d.statusCode}*` : d.statusCode)),
    r.totals.paidDays,
    r.totals.presentDays,
    r.totals.weeklyOffDays,
    r.totals.leaveDays,
    r.totals.absentDays,
    r.totals.halfDays,
    r.totals.regularizedDays
  ]);

  // Total summary row
  const totalPaid = Math.round(rows.reduce((sum, r) => sum + r.totals.paidDays, 0) * 10) / 10;
  const totalPresent = Math.round(rows.reduce((sum, r) => sum + r.totals.presentDays, 0) * 10) / 10;
  const totalOffs = rows.reduce((sum, r) => sum + r.totals.weeklyOffDays, 0);
  const totalLeaves = rows.reduce((sum, r) => sum + r.totals.leaveDays, 0);
  const totalAbsents = rows.reduce((sum, r) => sum + r.totals.absentDays, 0);
  const totalHalfs = rows.reduce((sum, r) => sum + r.totals.halfDays, 0);
  const totalRegs = rows.reduce((sum, r) => sum + r.totals.regularizedDays, 0);

  const summaryRow: (string | number)[] = [
    '',
    '',
    'CUMULATIVE DAILY PRESENT HEADCOUNT',
    '',
    '',
    ...daysInfo.map((d, dIdx) => {
      return rows.filter(r => {
        const day = r.days[dIdx];
        return day?.statusCode === 'P' || day?.statusCode === 'LT' || day?.statusCode === 'GP' || (day?.statusCode === 'SL' && !day?.isApprovedLeave);
      }).length;
    }),
    totalPaid,
    totalPresent,
    totalOffs,
    totalLeaves,
    totalAbsents,
    totalHalfs,
    totalRegs
  ];
  tableBody.push(summaryRow);

  autoTable(doc, {
    startY: 35,
    head: [tableHeaders],
    body: tableBody,
    theme: 'grid',
    styles: {
      fontSize: 6.5,
      cellPadding: 1,
      halign: 'center',
      valign: 'middle',
      lineColor: [203, 213, 225],
      lineWidth: 0.1
    },
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center'
    },
    columnStyles: {
      0: { cellWidth: 7 },
      1: { cellWidth: 14, halign: 'left', fontStyle: 'bold' },
      2: { cellWidth: 32, halign: 'left' },
      3: { cellWidth: 26, halign: 'left' },
      4: { cellWidth: 26, halign: 'left' }
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        const val = String(data.cell.raw);
        if (data.row.index === tableBody.length - 1) {
          // Bottom summary row
          data.cell.styles.fillColor = [15, 23, 42];
          data.cell.styles.textColor = [255, 255, 255];
          data.cell.styles.fontStyle = 'bold';
        } else if (val.startsWith('P') && val !== 'PL' && val !== 'PH') {
          data.cell.styles.fillColor = [220, 252, 231];
          data.cell.styles.textColor = [21, 128, 61];
          data.cell.styles.fontStyle = 'bold';
        } else if (val.startsWith('A') && val !== 'AL') {
          data.cell.styles.fillColor = [254, 226, 226];
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fontStyle = 'bold';
        } else if (val === 'AL' || val === 'CL') {
          data.cell.styles.fillColor = [224, 242, 254];
          data.cell.styles.textColor = [3, 105, 161];
          data.cell.styles.fontStyle = 'bold';
        } else if (val === 'SL') {
          data.cell.styles.fillColor = [204, 251, 241];
          data.cell.styles.textColor = [15, 118, 110];
          data.cell.styles.fontStyle = 'bold';
        } else if (val === 'UL') {
          data.cell.styles.fillColor = [255, 237, 213];
          data.cell.styles.textColor = [194, 65, 12];
          data.cell.styles.fontStyle = 'bold';
        } else if (val === 'ML') {
          data.cell.styles.fillColor = [252, 231, 243];
          data.cell.styles.textColor = [190, 24, 93];
          data.cell.styles.fontStyle = 'bold';
        } else if (val === 'PL') {
          data.cell.styles.fillColor = [224, 231, 255];
          data.cell.styles.textColor = [67, 56, 202];
          data.cell.styles.fontStyle = 'bold';
        } else if (val === 'HL') {
          data.cell.styles.fillColor = [209, 250, 229];
          data.cell.styles.textColor = [4, 120, 87];
          data.cell.styles.fontStyle = 'bold';
        } else if (val === 'BL') {
          data.cell.styles.fillColor = [226, 232, 240];
          data.cell.styles.textColor = [51, 65, 85];
          data.cell.styles.fontStyle = 'bold';
        } else if (val.startsWith('L') || val === 'EL') {
          data.cell.styles.fillColor = [254, 243, 199];
          data.cell.styles.textColor = [180, 83, 9];
          data.cell.styles.fontStyle = 'bold';
        } else if (val.startsWith('HD')) {
          data.cell.styles.fillColor = [243, 232, 255];
          data.cell.styles.textColor = [126, 34, 206];
        } else if (val.startsWith('LT')) {
          data.cell.styles.fillColor = [255, 237, 213];
          data.cell.styles.textColor = [194, 65, 12];
        } else if (val === 'OFF') {
          data.cell.styles.fillColor = [241, 245, 249];
          data.cell.styles.textColor = [100, 116, 139];
        }
      }
    },
    margin: { left: 10, right: 10, top: 35, bottom: 25 }
  });

  const cleanDept = filterDept.replace(/[^a-zA-Z0-9]/g, '_');
  const compSlug = getCompanySlug(compName);
  doc.save(`${compSlug}_Monthly_Timesheet_${monthName}_${year}_${cleanDept}.pdf`);
}

