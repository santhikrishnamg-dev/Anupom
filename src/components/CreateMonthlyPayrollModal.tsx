import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useHR } from '../context/HRContext';
import { Employee, PayrollAdjustmentRecord, PublicHoliday } from '../types';
import { getEmployeeCategory } from '../utils/categoryUtils';
import { getWorkingDaysDetails, getDaysInMonth } from './PayrollView';
import {
  getStatutoryHourlyRate,
  calculateNormalOtAmount,
  calculateSpecialOtAmount,
  calculateProratedFixedOt,
  calculateProratedOtherAllowance,
  calculateAllOvertime
} from '../utils/overtimeCalculator';
import { calculateEmployeeLeavePayrollImpact } from '../utils/leavePayrollSync';
import { getEffectiveEmployeeSalaryForMonth } from '../utils/careerHistoryUtils';
import { computeAllPayrollDeductions } from '../utils/payrollCalculator';
import { printHtmlViaIframe } from '../utils/printIframe';
import { 
  Calculator, 
  X, 
  CheckCircle2, 
  AlertTriangle, 
  Building2, 
  Users, 
  TrendingUp, 
  MinusCircle, 
  Clock, 
  Save, 
  Download, 
  Printer, 
  RotateCcw, 
  Sparkles, 
  Search, 
  Filter, 
  CalendarDays, 
  DollarSign, 
  Info, 
  CheckSquare, 
  Layers,
  ArrowRight,
  RefreshCw,
  Plus,
  Lock
} from 'lucide-react';

interface CreateMonthlyPayrollModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMonth?: string;
  initialYear?: number;
  onSuccessNotification?: (message: string) => void;
}

interface EditablePayrollRow {
  employeeId: string;
  empNo: string;
  name: string;
  department: string;
  project: string;
  designation: string;
  category: string;
  iban: string;
  bankName: string;
  doj: string;
  lastWorkingDay?: string;
  
  // Salary base
  basicSalary: number;
  housingAllowance: number;
  foodAllowance: number;
  transportAllowance: number;
  otherAllowance: number;
  contractualOtherAllowance?: number;
  otherAllowanceEarned?: number;
  otherAllowanceDeduction?: number;
  fixedOtAllowance: number;
  fixedOtEarned: number;
  fixedOtDeduction: number;
  totalMonthlySalary: number;

  // Attendance & working days
  totalCalendarDays: number;
  daysPresent: number;
  unpaidDays: number;
  unpaidDeduction: number;
  sickLeaveDays?: number;
  slAllowanceDeduction?: number;
  gpExpiryDays?: number;
  gpExpiryAllowanceDeduction?: number;

  // Overtime & Additions
  normalOtHours: number;
  normalOtAmount: number;
  specialOtHours: number;
  specialOtAmount: number;
  otHoursRamadan?: number;
  ramadanOtAmount?: number;
  otAmount: number;
  arrearsAmount: number;

  // Deductions & Recoveries
  salaryAdvanceRecovery: number;
  loanRecovery: number;
  penaltyDeduction: number;
  otherDeduction: number;
  totalDeductions: number;

  // Computed
  grossEarnings: number;
  netPay: number;
  notes: string;
  isModified: boolean;

  // Leave Impact
  leaveSalaryDays?: number;
  leaveSalaryAmount?: number;
  unpaidLeaveDays?: number;
}

export const CreateMonthlyPayrollModal: React.FC<CreateMonthlyPayrollModalProps> = ({
  isOpen,
  onClose,
  initialMonth = 'August',
  initialYear = 2026,
  onSuccessNotification
}) => {
  const { 
    company, 
    employees, 
    holidays = [], 
    payrollAdjustments = {}, 
    setPayrollAdjustments, 
    payrollApprovals = {},
    appendPayrollAuditLog,
    loans = [],
    attendanceRecords = [],
    leaveRequests = [],
    employeeHistory = []
  } = useHR();

  const [month, setMonth] = useState<string>(initialMonth);
  const [year, setYear] = useState<number>(initialYear);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [deptFilter, setDeptFilter] = useState<string>('All');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');

  // Matrix rows state
  const [rows, setRows] = useState<Record<string, EditablePayrollRow>>({});
  const [isInitialized, setIsInitialized] = useState(false);

  const currentApproval = payrollApprovals[`${month}_${year}`];
  const isPeriodLocked = Boolean(currentApproval?.locked || currentApproval?.status === 'Approved by GM');

  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const workingDaysInfo = useMemo(() => {
    return getWorkingDaysDetails(month, year, holidays);
  }, [month, year, holidays]);

  const totalCalDays = useMemo(() => {
    return getDaysInMonth(month, year);
  }, [month, year]);

  /**
   * Helper: Calculate Overtime Amount
   * Normal OT = (Basic / total calendar days / 8) * 1.25 * hours
   * Special/Holiday OT = (Basic / total calendar days / 8) * 1.50 * hours
   */
  const calculateOTAmounts = (basic: number, normalHrs: number, specialHrs: number, calDays: number = totalCalDays): {
    normalAmount: number;
    specialAmount: number;
    totalVariable: number;
  } => {
    const normalAmount = calculateNormalOtAmount(basic, normalHrs, calDays);
    const specialAmount = calculateSpecialOtAmount(basic, specialHrs, calDays);
    return {
      normalAmount,
      specialAmount,
      totalVariable: Math.round((normalAmount + specialAmount) * 100) / 100
    };
  };

  /**
   * Helper: Calculate Row Totals
   */
  const calculateRowTotals = (row: Partial<EditablePayrollRow>): {
    totalMonthlySalary: number;
    contractualOtherAllowance: number;
    otherAllowanceEarned: number;
    otherAllowanceDeduction: number;
    unpaidDeduction: number;
    gpExpiryDays: number;
    gpExpiryAllowanceDeduction: number;
    sickLeaveDays: number;
    slAllowanceDeduction: number;
    fixedOtEarned: number;
    fixedOtDeduction: number;
    normalOtAmount: number;
    specialOtAmount: number;
    ramadanOtAmount: number;
    otAmount: number;
    grossEarnings: number;
    totalDeductions: number;
    netPay: number;
  } => {
    const basic = Number(row.basicSalary || 0);
    const housing = Number(row.housingAllowance || 0);
    const food = Number(row.foodAllowance || 0);
    const transport = Number(row.transportAllowance || 0);
    const contractualOther = Number(
      row.contractualOtherAllowance !== undefined
        ? row.contractualOtherAllowance
        : (row.otherAllowance || 0)
    );

    const calDays = Number(row.totalCalendarDays || totalCalDays || 30);
    const unpaidDays = Number(row.unpaidDays || 0);
    const gpExpiryDays = Number(row.gpExpiryDays || 0);
    const sickLeaveDays = Number(row.sickLeaveDays || 0);

    // Prorate Other Allowance based on eligible attendance days and monthly calendar days
    const { otherAllowanceEarned, otherAllowanceDeduction } = calculateProratedOtherAllowance(
      contractualOther,
      calDays,
      unpaidDays,
      gpExpiryDays,
      sickLeaveDays
    );

    const baseMonthlySalary = basic + housing + food + transport;
    const totalMonthlySalary = baseMonthlySalary + contractualOther;

    const dailyRate = calDays > 0 ? (baseMonthlySalary / calDays) : 0;
    const unpaidDeduction = Math.round(unpaidDays * dailyRate * 100) / 100;

    const monthlyCoreAllowances = housing + food + transport;
    const dailyAllowanceRate = calDays > 0 ? (monthlyCoreAllowances / calDays) : 0;
    const gpExpiryAllowanceDeduction = Math.round(gpExpiryDays * dailyAllowanceRate * 100) / 100;
    const slAllowanceDeduction = Math.round(sickLeaveDays * dailyAllowanceRate * 100) / 100;

    // Normal, Special & Ramadan OT from actual hours worked
    const normHrs = Number(row.normalOtHours || 0);
    const specHrs = Number(row.specialOtHours || 0);
    const ramHrs = Number(row.otHoursRamadan || 0);
    const fixedOtAllowance = Number(row.fixedOtAllowance || 0);

    const {
      normalOtAmount,
      specialOtAmount,
      ramadanOtAmount,
      fixedOtEarned,
      fixedOtDeduction,
      totalOtAmount: otAmount
    } = calculateAllOvertime({
      basicSalary: basic,
      fixedOtAllowance,
      totalCalendarDays: calDays,
      unpaidDays,
      gpExpiryDays,
      sickLeaveDays,
      normalOtHours: normHrs,
      specialOtHours: specHrs,
      ramadanOtHours: ramHrs
    });

    const arrears = Number(row.arrearsAmount || 0);
    const grossEarnings = Math.max(0, Math.round(((baseMonthlySalary - unpaidDeduction - gpExpiryAllowanceDeduction - slAllowanceDeduction) + otherAllowanceEarned + otAmount + arrears) * 100) / 100);

    const adv = Number(row.salaryAdvanceRecovery || 0);
    const loan = Number(row.loanRecovery || 0);
    const penalty = Number(row.penaltyDeduction || 0);
    const otherDed = Number(row.otherDeduction || 0);
    const totalDeductions = computeAllPayrollDeductions({
      unpaidDeduction,
      gpExpiryAllowanceDeduction,
      slAllowanceDeduction,
      otherAllowanceDeduction,
      fixedOtDeduction,
      salaryAdvanceRecovery: adv,
      loanRecovery: loan,
      penaltyDeduction: penalty,
      otherDeduction: otherDed
    });

    const netPay = Math.max(0, Math.round((grossEarnings - (adv + loan + penalty + otherDed)) * 100) / 100);

    return {
      totalMonthlySalary,
      contractualOtherAllowance: contractualOther,
      otherAllowanceEarned,
      otherAllowanceDeduction,
      unpaidDeduction,
      gpExpiryDays,
      gpExpiryAllowanceDeduction,
      sickLeaveDays,
      slAllowanceDeduction,
      fixedOtEarned,
      fixedOtDeduction,
      normalOtAmount,
      specialOtAmount,
      ramadanOtAmount,
      otAmount,
      grossEarnings,
      totalDeductions,
      netPay
    };
  };

  /**
   * Initialize or reload matrix defaults for selected month & year
   */
  const initializePayrollMatrix = () => {
    const periodApproval = payrollApprovals[`${month}_${year}`];
    const lockedPeriod = Boolean(periodApproval?.locked || periodApproval?.status === 'Approved by GM');

    if (lockedPeriod && periodApproval?.lockedSnapshot?.employeeIds?.length) {
      const snap = periodApproval.lockedSnapshot;
      const newRows: Record<string, EditablePayrollRow> = {};
      snap.employeeIds.forEach(empId => {
        const stored = snap.rows?.[empId];
        if (!stored) return;
        const meta = snap.employeeMeta?.[empId];
        const liveEmp = employees.find(e => e.id === empId);
        const basicSalary = stored.contractualBasicSalary ?? stored.basicSalary ?? 0;
        const housingAllowance = stored.housingAllowance ?? 0;
        const foodAllowance = stored.foodAllowance ?? 0;
        const transportAllowance = stored.transportAllowance ?? 0;
        const contractualOtherAllowance = stored.contractualOtherAllowance ?? stored.otherAllowance ?? 0;
        const otherAllowanceEarned = stored.otherAllowanceEarned ?? stored.otherAllowance ?? 0;
        const fixedOtAllowance = stored.fixedOtAllowance ?? 0;

        newRows[empId] = {
          employeeId: empId,
          empNo: meta?.empNo || liveEmp?.empNo || '',
          name: meta?.name || liveEmp?.name || '',
          department: meta?.department || liveEmp?.department || 'Operations',
          project: meta?.project || liveEmp?.project || meta?.department || 'General',
          designation: meta?.designation || liveEmp?.designation || '',
          category: meta?.category || liveEmp?.category || 'Staff',
          iban: meta?.iban || liveEmp?.iban || '',
          bankName: meta?.bankName || liveEmp?.bankName || '',
          doj: meta?.doj || liveEmp?.doj || '',
          lastWorkingDay: meta?.lastWorkingDay ?? stored.lastWorkingDay ?? liveEmp?.lastWorkingDay,

          basicSalary,
          housingAllowance,
          foodAllowance,
          transportAllowance,
          contractualOtherAllowance,
          otherAllowance: otherAllowanceEarned,
          otherAllowanceEarned,
          otherAllowanceDeduction: stored.otherAllowanceDeduction ?? Math.max(0, Math.round((contractualOtherAllowance - otherAllowanceEarned) * 100) / 100),
          fixedOtAllowance,
          fixedOtEarned: stored.fixedOtEarned ?? fixedOtAllowance,
          fixedOtDeduction: stored.fixedOtDeduction ?? Math.max(0, Math.round((fixedOtAllowance - (stored.fixedOtEarned ?? fixedOtAllowance)) * 100) / 100),
          totalMonthlySalary: basicSalary + housingAllowance + foodAllowance + transportAllowance + contractualOtherAllowance,

          totalCalendarDays: totalCalDays,
          daysPresent: stored.daysPresent ?? totalCalDays,
          unpaidDays: stored.unpaidDays ?? 0,
          unpaidDeduction: stored.unpaidDeduction ?? 0,
          gpExpiryDays: stored.gpExpiryDays ?? 0,
          gpExpiryAllowanceDeduction: stored.gpExpiryAllowanceDeduction ?? 0,
          sickLeaveDays: stored.sickLeaveDays ?? 0,
          slAllowanceDeduction: stored.slAllowanceDeduction ?? 0,

          normalOtHours: stored.normalOtHours ?? stored.otHoursNormal ?? 0,
          normalOtAmount: stored.normalOtAmount ?? 0,
          specialOtHours: stored.specialOtHours ?? stored.otHoursSpecial ?? 0,
          specialOtAmount: stored.specialOtAmount ?? 0,
          otHoursRamadan: stored.otHoursRamadan ?? 0,
          ramadanOtAmount: stored.ramadanOtAmount ?? 0,
          otAmount: stored.otAmount ?? 0,
          arrearsAmount: stored.arrearsAmount ?? 0,

          salaryAdvanceRecovery: stored.salaryAdvanceRecovery ?? 0,
          loanRecovery: stored.loanRecovery ?? 0,
          penaltyDeduction: stored.penaltyDeduction ?? 0,
          otherDeduction: stored.otherDeduction ?? 0,
          totalDeductions: computeAllPayrollDeductions(stored),

          grossEarnings: stored.grossEarnings ?? 0,
          netPay: stored.netSalary ?? stored.netPayable ?? 0,
          notes: stored.notes ?? '',
          isModified: false,
          leaveSalaryDays: stored.leaveSalaryDays,
          leaveSalaryAmount: stored.leaveSalaryAmount,
          unpaidLeaveDays: stored.unpaidLeaveDays
        };
      });
      setRows(newRows);
      setIsInitialized(true);
      return;
    }

    const monthIdx = months.indexOf(month);
    const monthNumStr = String(monthIdx + 1).padStart(2, '0');
    const monthStartStr = `${year}-${monthNumStr}-01`;
    const monthEndStr = `${year}-${monthNumStr}-${String(totalCalDays).padStart(2, '0')}`;

    const newRows: Record<string, EditablePayrollRow> = {};

    // Only pick active workforce (Active, Probation, On Leave) - Exclude Inactive / Terminated / Resigned
    // Employees with a Last Working Day (LWD) stay in payroll up to and including the LWD month.
    const eligibleEmployees = employees.filter(emp => {
      const isLiveStatus = emp.status === 'Active' || emp.status === 'Probation' || emp.status === 'On Leave';
      const isLeaver = !isLiveStatus || !!emp.eosbSettled;
      if (emp.lastWorkingDay && isLeaver) return emp.lastWorkingDay >= monthStartStr;
      return isLiveStatus;
    });

    eligibleEmployees.forEach(emp => {
      const key = `${month}_${year}_${emp.id}`;
      const stored = payrollAdjustments[key];

      // Auto-detect attendance unpaid records & approved LOP leaves
      const leaveImpact = calculateEmployeeLeavePayrollImpact(emp, leaveRequests, month, year);
      const absentDateSet = new Set<string>();
      const empAttendance = attendanceRecords.filter(r => 
        (r.employeeId === emp.id || r.empNo === emp.empNo) && 
        r.date >= monthStartStr && 
        r.date <= monthEndStr
      );
      empAttendance.forEach(r => {
        if (r.status === 'Absent' || (r.status as string) === 'Unpaid Leave') {
          absentDateSet.add(r.date);
        }
      });
      leaveImpact.lopDates.forEach(d => absentDateSet.add(d));
      const halfDays = empAttendance.filter(r => r.status === 'Half Day').length;
      const attendanceAbsentDays = absentDateSet.size + (halfDays * 0.5);

      // Auto-detect join / last working day proration
      let startDayInMonth = 1;
      let endDayInMonth = totalCalDays;

      if (emp.doj) {
        if (emp.doj > monthEndStr) {
          startDayInMonth = totalCalDays + 1;
        } else if (emp.doj >= monthStartStr && emp.doj <= monthEndStr) {
          const joinDay = parseInt(emp.doj.split('-')[2], 10);
          startDayInMonth = Math.min(totalCalDays, Math.max(1, joinDay));
        }
      }

      if (emp.lastWorkingDay) {
        if (emp.lastWorkingDay < monthStartStr) {
          endDayInMonth = 0;
        } else if (emp.lastWorkingDay >= monthStartStr && emp.lastWorkingDay <= monthEndStr) {
          const dayNum = parseInt(emp.lastWorkingDay.split('-')[2], 10);
          endDayInMonth = Math.min(totalCalDays, Math.max(0, dayNum));
        }
      } else if (emp.status === 'Inactive' || emp.status === 'Terminated' || emp.status === 'Resigned') {
        endDayInMonth = 0;
      }

      const workedDaysBase = Math.max(0, Math.min(totalCalDays, endDayInMonth - startDayInMonth + 1));
      const proratedUnpaidDays = Math.max(0, totalCalDays - workedDaysBase);
      const autoDefaultUnpaidDays = Math.min(totalCalDays, proratedUnpaidDays + attendanceAbsentDays);

      // Active loans installment auto-detection
      const activeLoan = loans.find(l => l.employeeId === emp.id && l.status === 'Active' && l.remainingBalance > 0);
      const defaultLoanInst = activeLoan ? Math.min(activeLoan.remainingBalance, activeLoan.monthlyInstallment || 0) : 0;

      // Base Contract Figures from career revisions & effective date
      const effSalary = getEffectiveEmployeeSalaryForMonth(emp, month, year, employeeHistory);
      const basicSalary = (effSalary.hasCareerChange || !stored?.basicSalary) ? effSalary.basicSalary : (stored?.basicSalary ?? emp.basicSalary ?? 0);
      const housingAllowance = (effSalary.hasCareerChange || stored?.housingAllowance === undefined) ? effSalary.housingAllowance : (stored?.housingAllowance ?? emp.housingAllowance ?? 0);
      const foodAllowance = (effSalary.hasCareerChange || stored?.foodAllowance === undefined) ? effSalary.foodAllowance : (stored?.foodAllowance ?? emp.foodAllowance ?? 0);
      const transportAllowance = (effSalary.hasCareerChange || stored?.transportAllowance === undefined) ? effSalary.transportAllowance : (stored?.transportAllowance ?? emp.transportAllowance ?? 0);
      const contractualOtherAllowance = (effSalary.hasCareerChange || stored?.otherAllowance === undefined) 
        ? effSalary.otherAllowance 
        : (stored?.contractualOtherAllowance !== undefined 
            ? stored.contractualOtherAllowance 
            : (stored?.otherAllowance ?? emp.otherAllowance ?? 0));
      const fixedOtAllowance = (effSalary.hasCareerChange || stored?.fixedOtAllowance === undefined) ? (effSalary.otAllowance ?? 0) : (stored?.fixedOtAllowance ?? emp.otAllowance ?? 0);

      const unpaidDays = stored?.unpaidDays !== undefined ? stored.unpaidDays : autoDefaultUnpaidDays;
      const daysPresent = Math.max(0, totalCalDays - unpaidDays);

      const autoGpExpiry = empAttendance.filter(r => r.status === 'GP Expiry').length;
      const autoSickLeave = empAttendance.filter(r => r.status === 'Sick Leave' || (r.status as string) === 'SL').length;

      const normalOtHours = stored?.normalOtHours ?? stored?.otHoursNormal ?? 0;
      const specialOtHours = stored?.specialOtHours ?? stored?.otHoursSpecial ?? 0;
      const otHoursRamadan = stored?.otHoursRamadan ?? 0;
      const gpExpiryDays = stored?.gpExpiryDays !== undefined ? stored.gpExpiryDays : autoGpExpiry;
      const sickLeaveDays = stored?.sickLeaveDays !== undefined ? stored.sickLeaveDays : autoSickLeave;
      const arrearsAmount = stored?.arrearsAmount ?? 0;

      const salaryAdvanceRecovery = stored?.salaryAdvanceRecovery ?? 0;
      const loanRecovery = stored?.loanRecovery ?? defaultLoanInst;
      const penaltyDeduction = stored?.penaltyDeduction ?? 0;
      const otherDeduction = stored?.otherDeduction ?? 0;
      const defaultNotes = effSalary.revisionNote ? effSalary.revisionNote : (proratedUnpaidDays > 0 ? 'Prorated Mid-Month' : '');
      const notes = stored?.notes ?? defaultNotes;

      const initialTotals = calculateRowTotals({
        basicSalary,
        housingAllowance,
        foodAllowance,
        transportAllowance,
        contractualOtherAllowance,
        otherAllowance: contractualOtherAllowance,
        fixedOtAllowance,
        totalCalendarDays: totalCalDays,
        unpaidDays,
        gpExpiryDays,
        sickLeaveDays,
        normalOtHours,
        specialOtHours,
        otHoursRamadan,
        arrearsAmount,
        salaryAdvanceRecovery,
        loanRecovery,
        penaltyDeduction,
        otherDeduction
      });

      newRows[emp.id] = {
        employeeId: emp.id,
        empNo: emp.empNo,
        name: emp.name,
        department: emp.department || 'Operations',
        project: emp.project || emp.department || 'General',
        designation: emp.designation,
        category: getEmployeeCategory(emp),
        iban: emp.iban || '',
        bankName: emp.bankName || '',
        doj: emp.doj,
        lastWorkingDay: emp.lastWorkingDay,

        basicSalary,
        housingAllowance,
        foodAllowance,
        transportAllowance,
        contractualOtherAllowance,
        otherAllowance: initialTotals.otherAllowanceEarned,
        otherAllowanceEarned: initialTotals.otherAllowanceEarned,
        otherAllowanceDeduction: initialTotals.otherAllowanceDeduction,
        fixedOtAllowance,
        fixedOtEarned: initialTotals.fixedOtEarned,
        fixedOtDeduction: initialTotals.fixedOtDeduction,
        totalMonthlySalary: initialTotals.totalMonthlySalary,

        totalCalendarDays: totalCalDays,
        daysPresent,
        unpaidDays,
        unpaidDeduction: initialTotals.unpaidDeduction,
        gpExpiryDays,
        gpExpiryAllowanceDeduction: initialTotals.gpExpiryAllowanceDeduction,
        sickLeaveDays,
        slAllowanceDeduction: initialTotals.slAllowanceDeduction,

        normalOtHours,
        normalOtAmount: initialTotals.normalOtAmount,
        specialOtHours,
        specialOtAmount: initialTotals.specialOtAmount,
        otHoursRamadan,
        ramadanOtAmount: initialTotals.ramadanOtAmount,
        otAmount: initialTotals.otAmount,
        arrearsAmount,

        salaryAdvanceRecovery,
        loanRecovery,
        penaltyDeduction,
        otherDeduction,
        totalDeductions: initialTotals.totalDeductions,

        grossEarnings: initialTotals.grossEarnings,
        netPay: initialTotals.netPay,
        notes,
        isModified: !!stored,
        leaveSalaryDays: stored?.leaveSalaryDays !== undefined ? stored.leaveSalaryDays : leaveImpact.paidLeaveDays,
        leaveSalaryAmount: stored?.leaveSalaryAmount !== undefined ? stored.leaveSalaryAmount : leaveImpact.leaveSalaryAmount,
        unpaidLeaveDays: stored?.unpaidLeaveDays !== undefined ? stored.unpaidLeaveDays : leaveImpact.lopDays
      };
    });

    setRows(newRows);
    setIsInitialized(true);
  };

  useEffect(() => {
    if (isOpen) {
      setMonth(initialMonth);
      setYear(initialYear);
    }
  }, [isOpen, initialMonth, initialYear]);

  useEffect(() => {
    if (isOpen) {
      initializePayrollMatrix();
    }
  }, [isOpen, month, year, employees, isPeriodLocked, payrollApprovals]);

  /**
   * Handle field updates for a single row with instant real-time recalculation
   */
  const handleFieldChange = (empId: string, field: keyof EditablePayrollRow, value: any) => {
    if (isPeriodLocked) return;
    setRows(prev => {
      const current = prev[empId];
      if (!current) return prev;

      const updated = { ...current, [field]: value, isModified: true };

      // If otherAllowance changed, update contractual base
      if (field === 'otherAllowance') {
        updated.contractualOtherAllowance = Number(value) || 0;
      }

      // If unpaid days changed, update daysPresent
      if (field === 'unpaidDays') {
        const unp = Number(value) || 0;
        updated.unpaidDays = Math.max(0, Math.min(totalCalDays, unp));
        updated.daysPresent = Math.max(0, totalCalDays - updated.unpaidDays);
      }

      // Recompute all dependent totals
      const totals = calculateRowTotals(updated);
      updated.totalMonthlySalary = totals.totalMonthlySalary;
      updated.otherAllowance = totals.otherAllowanceEarned;
      updated.otherAllowanceEarned = totals.otherAllowanceEarned;
      updated.otherAllowanceDeduction = totals.otherAllowanceDeduction;
      updated.contractualOtherAllowance = totals.contractualOtherAllowance;
      updated.unpaidDeduction = totals.unpaidDeduction;
      updated.fixedOtEarned = totals.fixedOtEarned;
      updated.fixedOtDeduction = totals.fixedOtDeduction;
      updated.normalOtAmount = totals.normalOtAmount;
      updated.specialOtAmount = totals.specialOtAmount;
      updated.otAmount = totals.otAmount;
      updated.grossEarnings = totals.grossEarnings;
      updated.totalDeductions = totals.totalDeductions;
      updated.netPay = totals.netPay;

      return {
        ...prev,
        [empId]: updated
      };
    });
  };

  /**
   * Batch Tools: Set all to Full Working Days (0 Unpaid Absences)
   */
  const handleBulkSetFullWorkingDays = () => {
    if (isPeriodLocked) return;
    setRows(prev => {
      const next: Record<string, EditablePayrollRow> = {};
      Object.keys(prev).forEach(id => {
        const row = { ...prev[id], unpaidDays: 0, daysPresent: totalCalDays, isModified: true };
        const totals = calculateRowTotals(row);
        row.totalMonthlySalary = totals.totalMonthlySalary;
        row.otherAllowance = totals.otherAllowanceEarned;
        row.otherAllowanceEarned = totals.otherAllowanceEarned;
        row.otherAllowanceDeduction = totals.otherAllowanceDeduction;
        row.unpaidDeduction = totals.unpaidDeduction;
        row.fixedOtEarned = totals.fixedOtEarned;
        row.fixedOtDeduction = totals.fixedOtDeduction;
        row.grossEarnings = totals.grossEarnings;
        row.totalDeductions = totals.totalDeductions;
        row.netPay = totals.netPay;
        next[id] = row;
      });
      return next;
    });
    if (onSuccessNotification) onSuccessNotification('All employees updated to 100% full working attendance (0 unpaid days).');
  };

  /**
   * Batch Tools: Bulk Add Standard Site OT Hours (e.g. 20 hours to Workers)
   */
  const handleBulkAddOT = (hours: number, target: 'all' | 'workers') => {
    if (isPeriodLocked) return;
    setRows(prev => {
      const next: Record<string, EditablePayrollRow> = {};
      Object.keys(prev).forEach(id => {
        const row = { ...prev[id] };
        if (target === 'all' || row.category === 'Worker') {
          row.normalOtHours = (row.normalOtHours || 0) + hours;
          const totals = calculateRowTotals(row);
          row.normalOtAmount = totals.normalOtAmount;
          row.otAmount = totals.otAmount;
          row.grossEarnings = totals.grossEarnings;
          row.netPay = totals.netPay;
          row.isModified = true;
        }
        next[id] = row;
      });
      return next;
    });
    if (onSuccessNotification) onSuccessNotification(`Applied +${hours}h standard overtime to ${target === 'workers' ? 'all site workers' : 'all employees'}.`);
  };

  /**
   * Filtered rows for fast matrix navigation
   */
  const filteredRowsList = useMemo(() => {
    const list = Object.values(rows) as EditablePayrollRow[];
    return list.filter((r: EditablePayrollRow) => {
      const matchSearch = searchTerm === '' || 
        r.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.empNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.designation.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.iban.toLowerCase().includes(searchTerm.toLowerCase());

      const matchDept = deptFilter === 'All' || r.department === deptFilter || r.project === deptFilter;
      const matchCat = categoryFilter === 'All' || r.category === categoryFilter;

      return matchSearch && matchDept && matchCat;
    });
  }, [rows, searchTerm, deptFilter, categoryFilter]);

  // Overall Live Totals for Ribbon
  const liveTotals = useMemo(() => {
    const all = Object.values(rows) as EditablePayrollRow[];
    return all.reduce((acc, r: EditablePayrollRow) => {
      acc.headcount++;
      acc.totalBasic += r.basicSalary || 0;
      acc.totalAllowances += (r.housingAllowance || 0) + (r.foodAllowance || 0) + (r.transportAllowance || 0) + (r.otherAllowance || 0);
      acc.totalOT += r.otAmount || 0;
      acc.totalArrears += r.arrearsAmount || 0;
      acc.totalGross += r.grossEarnings || 0;
      acc.totalUnpaidDeduction += r.unpaidDeduction || 0;
      acc.totalDeductions += r.totalDeductions || 0;
      acc.totalNetPay += r.netPay || 0;
      if (r.basicSalary < 1000) acc.belowMinWageCount++;
      return acc;
    }, {
      headcount: 0,
      totalBasic: 0,
      totalAllowances: 0,
      totalOT: 0,
      totalArrears: 0,
      totalGross: 0,
      totalUnpaidDeduction: 0,
      totalDeductions: 0,
      totalNetPay: 0,
      belowMinWageCount: 0
    });
  }, [rows]);

  /**
   * Commit and Save Monthly Payroll to System State
   */
  const handleSaveAndGenerate = () => {
    if (isPeriodLocked) {
      if (onSuccessNotification) {
        onSuccessNotification(`Payroll for ${month} ${year} is locked and read-only. Reopen it with a reason before making edits.`);
      }
      return;
    }

    const prefix = `${month}_${year}_`;
    let beforeNetPool = 0;
    Object.entries(payrollAdjustments).forEach(([k, v]) => {
      if (k.startsWith(prefix) && v) {
        beforeNetPool += Number(v.netSalary ?? v.netPayable ?? 0);
      }
    });
    beforeNetPool = Math.round(beforeNetPool * 100) / 100;

    const updatedAdjustments = { ...payrollAdjustments };
    let afterNetPool = 0;

    (Object.values(rows) as EditablePayrollRow[]).forEach((row: EditablePayrollRow) => {
      const key = `${month}_${year}_${row.employeeId}`;
      const record: PayrollAdjustmentRecord = {
        employeeId: row.employeeId,
        month,
        year,
        basicSalary: row.basicSalary,
        housingAllowance: row.housingAllowance,
        foodAllowance: row.foodAllowance,
        transportAllowance: row.transportAllowance,
        contractualOtherAllowance: row.contractualOtherAllowance,
        otherAllowance: row.otherAllowance,
        otherAllowanceEarned: row.otherAllowanceEarned,
        otherAllowanceDeduction: row.otherAllowanceDeduction,
        fixedOtAllowance: row.fixedOtAllowance,
        fixedOtEarned: row.fixedOtEarned,
        fixedOtDeduction: row.fixedOtDeduction,
        unpaidDays: row.unpaidDays,
        daysPresent: row.daysPresent,
        gpExpiryDays: row.gpExpiryDays || 0,
        gpExpiryAllowanceDeduction: row.gpExpiryAllowanceDeduction || 0,
        sickLeaveDays: row.sickLeaveDays || 0,
        slAllowanceDeduction: row.slAllowanceDeduction || 0,
        normalOtHours: row.normalOtHours,
        normalOtAmount: row.normalOtAmount,
        otHoursNormal: row.normalOtHours,
        specialOtHours: row.specialOtHours,
        specialOtAmount: row.specialOtAmount,
        otHoursSpecial: row.specialOtHours,
        otHoursRamadan: row.otHoursRamadan || 0,
        ramadanOtAmount: row.ramadanOtAmount || 0,
        otAmount: row.otAmount,
        arrearsAmount: row.arrearsAmount,
        salaryAdvanceRecovery: row.salaryAdvanceRecovery,
        loanRecovery: row.loanRecovery,
        penaltyDeduction: row.penaltyDeduction,
        otherDeduction: row.otherDeduction,
        totalDeductions: row.totalDeductions,
        grossEarnings: row.grossEarnings,
        netPayable: row.netPay,
        netSalary: row.netPay,
        lastWorkingDay: row.lastWorkingDay,
        notes: row.notes,
        unpaidDeduction: row.unpaidDeduction,
        leaveSalaryDays: row.leaveSalaryDays,
        leaveSalaryAmount: row.leaveSalaryAmount,
        unpaidLeaveDays: row.unpaidLeaveDays
      };

      updatedAdjustments[key] = record;
      afterNetPool += row.netPay || 0;
    });

    afterNetPool = Math.round(afterNetPool * 100) / 100;
    setPayrollAdjustments(updatedAdjustments);

    appendPayrollAuditLog?.({
      periodKey: `${month}_${year}`,
      month,
      year,
      action: 'MATRIX_SAVE',
      beforeNetPool,
      afterNetPool,
      reason: 'Saved & committed monthly payroll matrix',
      summary: `Saved Payroll Matrix for ${month} ${year} (${Object.keys(rows).length} Staff · Net QAR ${afterNetPool.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}).`
    });

    if (onSuccessNotification) {
      onSuccessNotification(`Successfully generated and committed official Monthly Payroll for ${month} ${year} (${Object.keys(rows).length} Staff)!`);
    }

    onClose();
  };

  /**
   * Export Live WPS CSV (SIF format) directly from active modal
   */
  const handleExportWPS = () => {
    let csv = "Record Type,Employee QID,Employee Visa ID,Employee Name,Employee Account / IBAN,Bank Short Code,Branch Code,Basic Salary,Extra Hours,Extra Income,Deductions,Payment Type\n";
    const all = Object.values(rows) as EditablePayrollRow[];

    all.forEach((r: EditablePayrollRow) => {
      const emp = employees.find(e => e.id === r.employeeId);
      const qid = emp?.qid || '';
      const iban = r.iban || emp?.iban || '';
      const bankCode = emp?.bankShortCode || (iban.slice(4, 8)) || 'QNBA';
      const basicStr = r.basicSalary.toFixed(2);
      const extraHrsStr = r.otAmount.toFixed(2);
      const extraIncomeStr = (r.housingAllowance + r.foodAllowance + r.transportAllowance + r.otherAllowance + r.arrearsAmount).toFixed(2);
      const deductionsStr = r.totalDeductions.toFixed(2);

      csv += `SALARY,${qid},,"${r.name}",${iban},${bankCode},001,${basicStr},${extraHrsStr},${extraIncomeStr},${deductionsStr},TRANSFER\n`;
    });

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `WPS_SIF_Generated_${month}_${year}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    if (onSuccessNotification) onSuccessNotification(`WPS SIF CSV downloaded for ${month} ${year}.`);
  };

  /**
   * Direct Print Payroll Matrix
   */
  const handlePrintMatrix = () => {
    const rowsHtml = (Object.values(rows) as EditablePayrollRow[]).map((r: EditablePayrollRow) => `
      <tr>
        <td><code>${r.empNo}</code></td>
        <td><strong>${r.name}</strong></td>
        <td>${r.department}</td>
        <td>${r.category}</td>
        <td style="text-align:center;">${r.daysPresent} / ${r.totalCalendarDays}</td>
        <td style="text-align:right; font-family:monospace;">${r.basicSalary.toFixed(2)}</td>
        <td style="text-align:right; font-family:monospace;">${(r.housingAllowance + r.foodAllowance + r.transportAllowance + r.otherAllowance).toFixed(2)}</td>
        <td style="text-align:right; font-family:monospace;">${r.otAmount.toFixed(2)}</td>
        <td style="text-align:right; font-family:monospace; font-weight:bold;">${r.grossEarnings.toFixed(2)}</td>
        <td style="text-align:right; font-family:monospace; color:#dc2626;">${r.totalDeductions.toFixed(2)}</td>
        <td style="text-align:right; font-family:monospace; font-weight:bold; color:#047857;">${r.netPay.toFixed(2)}</td>
      </tr>
    `).join('');

    const html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Monthly Payroll Matrix - ${month} ${year}</title>
        <style>
          @page { size: A4 landscape; margin: 10mm; }
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 9.5px; color: #0f172a; margin: 0; padding: 14px; }
          table { width: 100%; border-collapse: collapse; margin-top: 10px; }
          th, td { border: 1px solid #cbd5e1; padding: 4.5px 6px; }
          th { background: #f1f5f9; text-transform: uppercase; font-size: 8.5px; text-align: left; }
          .header { display: flex; justify-content: space-between; border-bottom: 2px solid #d97706; padding-bottom: 8px; margin-bottom: 8px; }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h2 style="margin:0; font-size:16px;">${company.name}</h2>
            <div style="font-size:11px; color:#b45309;">${company.nameArabic}</div>
          </div>
          <div style="text-align:right;">
            <h3 style="margin:0;">Monthly Payroll Register (${month} ${year})</h3>
            <div style="font-size:10px; color:#64748b;">Qatar Labour Law & WPS Standard • Headcount: ${liveTotals.headcount}</div>
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>Emp No</th>
              <th>Name</th>
              <th>Department</th>
              <th>Cat</th>
              <th style="text-align:center;">Days</th>
              <th style="text-align:right;">Basic (QAR)</th>
              <th style="text-align:right;">Allowances</th>
              <th style="text-align:right;">OT Pay</th>
              <th style="text-align:right;">Gross</th>
              <th style="text-align:right;">Deductions</th>
              <th style="text-align:right;">Net Pay (QAR)</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
            <tr style="background:#f1f5f9; font-weight:bold;">
              <td colspan="4">GRAND TOTALS (${liveTotals.headcount} Staff)</td>
              <td style="text-align:center;">${workingDaysInfo.totalWorkingDays}d Wk</td>
              <td style="text-align:right;">${liveTotals.totalBasic.toFixed(2)}</td>
              <td style="text-align:right;">${liveTotals.totalAllowances.toFixed(2)}</td>
              <td style="text-align:right;">${liveTotals.totalOT.toFixed(2)}</td>
              <td style="text-align:right;">${liveTotals.totalGross.toFixed(2)}</td>
              <td style="text-align:right; color:#dc2626;">${liveTotals.totalDeductions.toFixed(2)}</td>
              <td style="text-align:right; color:#047857;">${liveTotals.totalNetPay.toFixed(2)}</td>
            </tr>
          </tbody>
        </table>
      </body>
      </html>
    `;
    printHtmlViaIframe(html, 'payroll-matrix-print-iframe');
  };

  // Lock page scroll while this window is open (rendered on top of the current view)
  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-7xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden animate-fade-in text-slate-100">
        
        {/* MODAL HEADER: Title, Month Selector & Action Controls */}
        <div className="p-4 sm:p-5 bg-slate-950 border-b border-slate-800 flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <div className="p-3 bg-amber-500/20 text-amber-300 rounded-xl border border-amber-500/30 shrink-0">
              <Calculator className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center space-x-2 flex-wrap gap-1">
                <h2 className="text-lg font-bold text-white tracking-tight">Create Monthly Payroll & Quick Entry Matrix</h2>
                <span className="bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[10px] px-2 py-0.5 rounded-full font-semibold flex items-center space-x-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                  <span>Real-Time WPS Engine</span>
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Populate default contract payroll, adjust worked days, overtime, recoveries, and commit directly to WPS salary ledger.
              </p>
            </div>
          </div>

          {/* Month, Year & Action Controls */}
          <div className="flex items-center space-x-2 w-full xl:w-auto justify-between xl:justify-end flex-wrap gap-2">
            <div className="flex items-center space-x-2 bg-slate-900 p-1.5 rounded-xl border border-slate-800 text-xs">
              <span className="text-slate-400 text-[11px] font-semibold pl-1">Month:</span>
              <select
                value={month}
                onChange={e => setMonth(e.target.value)}
                className="bg-slate-950 border border-slate-700 text-amber-300 font-bold px-3 py-1.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
              >
                {months.map(m => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>

              <select
                value={year}
                onChange={e => setYear(parseInt(e.target.value))}
                className="bg-slate-950 border border-slate-700 text-slate-200 font-mono font-bold px-2.5 py-1.5 rounded-lg focus:outline-none focus:ring-1 focus:ring-amber-500"
              >
                <option value={2025}>2025</option>
                <option value={2026}>2026</option>
                <option value={2027}>2027</option>
              </select>

              <div className="px-2 py-1 bg-slate-800/80 rounded-lg text-[10px] text-slate-300 font-mono hidden sm:block">
                <span>{totalCalDays}d Cal • {workingDaysInfo.totalWorkingDays}d Wk</span>
              </div>
            </div>

            <button
              onClick={initializePayrollMatrix}
              disabled={isPeriodLocked}
              className={`p-2 rounded-xl transition text-xs flex items-center space-x-1 ${
                isPeriodLocked
                  ? 'bg-slate-900 text-slate-500 cursor-not-allowed border border-slate-800'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
              }`}
              title={isPeriodLocked ? 'Locked payroll period cannot be reset' : 'Reload defaults from employee contracts & attendance logs'}
            >
              <RotateCcw className="w-4 h-4 text-amber-400" />
              <span className="hidden sm:inline">Reset Defaults</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-xl transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* LOCKED PERIOD READ-ONLY BANNER */}
        {isPeriodLocked && (
          <div className="bg-emerald-950/60 border-b border-emerald-500/40 px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-emerald-200">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>
                <strong>Locked Payroll Period ({month} {year}):</strong> Read-only snapshot mode. Figures are frozen and cannot be modified until reopened with an audit reason on the Payroll Register.
              </span>
            </div>
            <span className="text-[11px] font-mono text-emerald-300 shrink-0">
              {currentApproval?.gmApproval?.approvedBy ? `Approved by ${currentApproval.gmApproval.approvedBy}` : 'GM Locked'}
            </span>
          </div>
        )}

        {/* REAL-TIME LIVE TOTALS KPI RIBBON */}
        <div className="bg-slate-950/80 border-b border-slate-800 p-3 sm:p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div className="bg-slate-900 border border-slate-800 p-2.5 rounded-xl">
            <span className="text-[10px] text-slate-400 font-bold uppercase block">Workforce</span>
            <span className="text-base font-bold text-white font-mono">{liveTotals.headcount} Staff</span>
            <span className="text-[10px] text-emerald-400 block">{filteredRowsList.length} In Current Filter</span>
          </div>

          <div className="bg-slate-900 border border-slate-800 p-2.5 rounded-xl">
            <span className="text-[10px] text-slate-400 font-bold uppercase block">Basic Salary Pool</span>
            <span className="text-base font-bold text-slate-200 font-mono">QAR {liveTotals.totalBasic.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            <span className="text-[10px] text-slate-400 block">Base wages</span>
          </div>

          <div className="bg-slate-900 border border-slate-800 p-2.5 rounded-xl">
            <span className="text-[10px] text-amber-400 font-bold uppercase block">Fixed Allowances</span>
            <span className="text-base font-bold text-amber-300 font-mono">QAR {liveTotals.totalAllowances.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            <span className="text-[10px] text-slate-400 block">Housing, food & transport</span>
          </div>

          <div className="bg-slate-900 border border-slate-800 p-2.5 rounded-xl">
            <span className="text-[10px] text-blue-400 font-bold uppercase block">Overtime & Arrears</span>
            <span className="text-base font-bold text-blue-300 font-mono">QAR {(liveTotals.totalOT + liveTotals.totalArrears).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            <span className="text-[10px] text-blue-400 block">OT: QAR {liveTotals.totalOT.toLocaleString()}</span>
          </div>

          <div className="bg-slate-900 border border-slate-800 p-2.5 rounded-xl">
            <span className="text-[10px] text-red-400 font-bold uppercase block">Total Deductions</span>
            <span className="text-base font-bold text-red-400 font-mono">QAR {liveTotals.totalDeductions.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            <span className="text-[10px] text-red-400 block">Unpaid: QAR {liveTotals.totalUnpaidDeduction.toLocaleString()}</span>
          </div>

          <div className="bg-emerald-950/40 border border-emerald-500/40 p-2.5 rounded-xl">
            <span className="text-[10px] text-emerald-400 font-bold uppercase block">Net WPS Disbursal</span>
            <span className="text-base font-bold text-emerald-300 font-mono">QAR {liveTotals.totalNetPay.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
            <span className="text-[10px] text-emerald-400 font-semibold block">✓ 100% SIF Ready</span>
          </div>
        </div>

        {/* BATCH ACTION & MATRIX FILTER TOOLBAR */}
        <div className="bg-slate-900 border-b border-slate-800 p-3 px-4 flex flex-col md:flex-row items-start md:items-center justify-between gap-3 text-xs">
          
          {/* Quick Filters */}
          <div className="flex items-center space-x-2 flex-wrap gap-2 w-full md:w-auto">
            {/* Search Input */}
            <div className="relative min-w-[200px]">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Filter by Name, ID, IBAN..."
                className="w-full bg-slate-950 border border-slate-700 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-amber-500"
              />
              {searchTerm && (
                <button onClick={() => setSearchTerm('')} className="absolute right-2 top-2 text-slate-400 hover:text-white">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Department Filter */}
            <select
              value={deptFilter}
              onChange={e => setDeptFilter(e.target.value)}
              className="bg-slate-950 border border-slate-700 text-slate-200 px-2.5 py-1.5 rounded-lg focus:outline-none"
            >
              <option value="All">All Departments / Projects</option>
              <option value="Executive Management">Executive Management</option>
              <option value="Civil Engineering & Construction">Civil Engineering & Construction</option>
              <option value="MEP Division">MEP Division</option>
              <option value="Fit-out & Interiors">Fit-out & Interiors</option>
              <option value="Al Sadd Commercial Complex">Al Sadd Commercial Complex</option>
              <option value="Lusail Waterfront Towers">Lusail Waterfront Towers</option>
              <option value="Qatar Rail Metro Phase 2">Qatar Rail Metro Phase 2</option>
              <option value="Hamad Port Logistics Hub">Hamad Port Logistics Hub</option>
              <option value="Operations & Fleet">Operations & Fleet</option>
            </select>

            {/* Category Filter */}
            <select
              value={categoryFilter}
              onChange={e => setCategoryFilter(e.target.value)}
              className="bg-slate-950 border border-slate-700 text-slate-200 px-2.5 py-1.5 rounded-lg focus:outline-none"
            >
              <option value="All">All Categories</option>
              <option value="Worker">Worker</option>
              <option value="Staff">Staff</option>
            </select>
          </div>

          {/* Quick Bulk Action Buttons */}
          <div className="flex items-center space-x-1.5 flex-wrap gap-1.5 w-full md:w-auto justify-end">
            <button
              onClick={handleBulkSetFullWorkingDays}
              disabled={isPeriodLocked}
              className={`border px-2.5 py-1.5 rounded-lg font-semibold transition text-xs flex items-center space-x-1 ${
                isPeriodLocked
                  ? 'bg-slate-900 text-slate-500 border-slate-800 cursor-not-allowed'
                  : 'bg-slate-800 hover:bg-slate-700 text-emerald-300 border-slate-700'
              }`}
              title={isPeriodLocked ? 'Locked period is read-only' : 'Set all unpaid absences to 0 for the month'}
            >
              <CheckSquare className="w-3.5 h-3.5 text-emerald-400" />
              <span>Full Worked Days</span>
            </button>

            <button
              onClick={() => handleBulkAddOT(20, 'workers')}
              disabled={isPeriodLocked}
              className={`border px-2.5 py-1.5 rounded-lg font-semibold transition text-xs flex items-center space-x-1 ${
                isPeriodLocked
                  ? 'bg-slate-900 text-slate-500 border-slate-800 cursor-not-allowed'
                  : 'bg-slate-800 hover:bg-slate-700 text-amber-300 border-slate-700'
              }`}
              title={isPeriodLocked ? 'Locked period is read-only' : 'Add +20 hours normal overtime to all site workers'}
            >
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              <span>+20h Worker OT</span>
            </button>
          </div>

        </div>

        {/* SCROLLABLE SPREADSHEET MATRIX TABLE */}
        <div className="flex-1 overflow-x-auto overflow-y-auto p-2 sm:p-4 min-h-[350px]">
          <table className="w-full text-left text-xs border-collapse min-w-[1280px]">
            <thead className="bg-slate-950 sticky top-0 z-20 text-slate-400 uppercase text-[10px] font-bold shadow-sm">
              <tr className="border-b border-slate-800">
                <th className="py-2.5 px-3 sticky left-0 bg-slate-950 z-30 min-w-[180px]">Employee Details</th>
                <th className="py-2.5 px-2 min-w-[100px]">Category & Dept</th>
                <th className="py-2.5 px-2 text-right min-w-[105px]">Basic Salary</th>
                <th className="py-2.5 px-2 text-right min-w-[100px]">Fixed Allow.</th>
                <th className="py-2.5 px-2 text-center min-w-[100px]">Worked / Unpaid Days</th>
                <th className="py-2.5 px-2 text-right min-w-[95px]">Unpaid Ded.</th>
                <th className="py-2.5 px-2 text-right min-w-[105px]">Fixed OT (Prorated)</th>
                <th className="py-2.5 px-2 text-center min-w-[95px]">Normal OT (Hrs)</th>
                <th className="py-2.5 px-2 text-right min-w-[95px]">Normal OT (QAR)</th>
                <th className="py-2.5 px-2 text-center min-w-[95px]">Special OT (Hrs)</th>
                <th className="py-2.5 px-2 text-right min-w-[95px]">Total OT Pay</th>
                <th className="py-2.5 px-2 text-right min-w-[90px]">Arrears (+)</th>
                <th className="py-2.5 px-2 text-right min-w-[90px]">Adv Recov (-)</th>
                <th className="py-2.5 px-2 text-right min-w-[90px]">Loan Recov (-)</th>
                <th className="py-2.5 px-2 text-right min-w-[90px]">Penalty (-)</th>
                <th className="py-2.5 px-2 text-right min-w-[110px] bg-slate-950 sticky right-0 z-30">Net Pay (QAR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {filteredRowsList.map(r => (
                <tr key={r.employeeId} className={`hover:bg-slate-800/40 transition ${r.isModified ? 'bg-amber-500/5' : ''}`}>
                  
                  {/* Sticky Column: Emp Details */}
                  <td className="py-2 px-3 sticky left-0 bg-slate-900/95 z-10 border-r border-slate-800">
                    <div className="font-bold text-slate-100 line-clamp-1">{r.name}</div>
                    <div className="flex items-center space-x-2 text-[10px] text-slate-400 font-mono mt-0.5">
                      <span className="text-amber-400 font-semibold">{r.empNo}</span>
                      <span>•</span>
                      <span className="truncate max-w-[110px]">{r.designation}</span>
                    </div>
                    {(r.leaveSalaryAmount || 0) > 0 && (
                      <div className="text-[9px] text-sky-400 font-sans font-medium mt-0.5" title={`Leave Salary: QAR ${(r.leaveSalaryAmount || 0).toFixed(2)}`}>
                        🏖️ {r.leaveSalaryDays}d Paid Leave (QAR {(r.leaveSalaryAmount || 0).toFixed(2)})
                      </div>
                    )}
                    {(r.unpaidLeaveDays || 0) > 0 && (
                      <div className="text-[9px] text-red-400 font-sans font-medium mt-0.5" title={`${r.unpaidLeaveDays} day(s) Loss of Pay`}>
                        ⚠️ {r.unpaidLeaveDays}d Approved LOP
                      </div>
                    )}
                    {(r.sickLeaveDays || 0) > 0 && (
                      <div className="text-[9px] text-teal-400 font-sans font-medium mt-0.5" title={`Sick Leave (Basic Only, -QAR ${(r.slAllowanceDeduction || 0).toFixed(2)} allowances excluded)`}>
                        🏥 {r.sickLeaveDays}d Sick Leave (SL)
                      </div>
                    )}
                    {(r.gpExpiryDays || 0) > 0 && (
                      <div className="text-[9px] text-amber-400 font-sans font-medium mt-0.5" title={`GP Expiry (Basic Only, -QAR ${(r.gpExpiryAllowanceDeduction || 0).toFixed(2)} allowances excluded)`}>
                        🛡️ {r.gpExpiryDays}d GP Expiry
                      </div>
                    )}
                  </td>

                  {/* Category & Department */}
                  <td className="py-2 px-2">
                    <span className={`text-[9px] px-1.5 py-0.5 rounded font-semibold ${r.category === 'Worker' ? 'bg-amber-500/20 text-amber-300' : 'bg-purple-500/20 text-purple-300'}`}>
                      {r.category}
                    </span>
                    <div className="text-[10px] text-slate-400 truncate max-w-[100px] mt-0.5">{r.project || r.department}</div>
                  </td>

                  {/* Basic Salary (Editable) */}
                  <td className="py-2 px-2 text-right">
                    <input
                      type="number"
                      disabled={isPeriodLocked}
                      value={r.basicSalary || ''}
                      onChange={e => handleFieldChange(r.employeeId, 'basicSalary', parseFloat(e.target.value) || 0)}
                      className="w-24 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-right font-mono text-xs text-slate-100 focus:ring-1 focus:ring-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </td>

                  {/* Fixed Allowances (Sum of Housing, Food, Transport, Other) */}
                  <td className="py-2 px-2 text-right">
                    <span className="font-mono text-slate-300 font-medium">
                      {(r.housingAllowance + r.foodAllowance + r.transportAllowance + r.otherAllowance).toFixed(2)}
                    </span>
                    <div className="text-[9px] text-slate-500 font-mono">
                      <span>H:{r.housingAllowance} F:{r.foodAllowance}</span>
                      {(r.contractualOtherAllowance || 0) > 0 && (
                        <span className={`block font-sans ${((r.otherAllowanceDeduction || 0) > 0) ? 'text-amber-400 font-medium' : 'text-slate-400'}`} title={`Contract Base: QAR ${r.contractualOtherAllowance} | Attendance Earned: QAR ${r.otherAllowance.toFixed(2)} (-QAR ${(r.otherAllowanceDeduction || 0).toFixed(2)})`}>
                          Other: QAR {r.otherAllowance.toFixed(2)} {((r.otherAllowanceDeduction || 0) > 0) ? `(${r.daysPresent}/${r.totalCalendarDays}d)` : ''}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Worked / Unpaid Days Inputs */}
                  <td className="py-2 px-2 text-center">
                    <div className="flex items-center justify-center space-x-1">
                      <div className="text-center">
                        <input
                          type="number"
                          disabled={isPeriodLocked}
                          min={0}
                          max={totalCalDays}
                          step={0.5}
                          value={r.unpaidDays ?? 0}
                          onChange={e => handleFieldChange(r.employeeId, 'unpaidDays', parseFloat(e.target.value) || 0)}
                          className="w-14 bg-slate-950 border border-red-500/50 rounded px-1.5 py-1 text-center font-mono text-xs text-red-300 font-bold focus:ring-1 focus:ring-red-500 disabled:opacity-60 disabled:cursor-not-allowed"
                          title="Unpaid absence or prorated leave days"
                        />
                        <span className="text-[8.5px] text-red-400 block">unpaid</span>
                      </div>
                      <span className="text-slate-500 font-mono text-xs">/</span>
                      <div className="text-center">
                        <span className="font-mono font-bold text-slate-200 text-xs">{r.daysPresent}d</span>
                        <span className="text-[8.5px] text-slate-400 block">worked</span>
                      </div>
                    </div>
                  </td>

                  {/* Unpaid Deduction */}
                  <td className="py-2 px-2 text-right">
                    <span className={`font-mono ${r.unpaidDeduction > 0 ? 'text-red-400 font-bold' : 'text-slate-500'}`}>
                      {r.unpaidDeduction > 0 ? `-${r.unpaidDeduction.toFixed(2)}` : '0.00'}
                    </span>
                    {(r.slAllowanceDeduction || 0) > 0 && (
                      <div className="text-[8.5px] text-teal-400 font-mono" title="Sick Leave allowance deduction (Basic salary only rule)">
                        -{(r.slAllowanceDeduction || 0).toFixed(2)} (SL)
                      </div>
                    )}
                    {(r.gpExpiryAllowanceDeduction || 0) > 0 && (
                      <div className="text-[8.5px] text-amber-400 font-mono" title="GP Expiry allowance deduction (Basic salary only rule)">
                        -{(r.gpExpiryAllowanceDeduction || 0).toFixed(2)} (GP)
                      </div>
                    )}
                  </td>

                  {/* Fixed OT Allowance (Contractual, Prorated on Absences Only) */}
                  <td className="py-2 px-2 text-right">
                    {r.fixedOtAllowance > 0 ? (
                      <div>
                        <span className="font-mono text-emerald-300 font-semibold">{r.fixedOtEarned.toFixed(2)}</span>
                        <div className="text-[8.5px] text-slate-500 font-mono">
                          {r.unpaidDays > 0 ? `Prorated (${r.daysPresent}/${totalCalDays}d)` : 'Fixed Base'}
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-600 font-mono">—</span>
                    )}
                  </td>

                  {/* Normal OT Hours */}
                  <td className="py-2 px-2 text-center">
                    <input
                      type="number"
                      disabled={isPeriodLocked}
                      min={0}
                      step={1}
                      value={r.normalOtHours || ''}
                      onChange={e => handleFieldChange(r.employeeId, 'normalOtHours', parseFloat(e.target.value) || 0)}
                      placeholder="0h"
                      className="w-16 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-center font-mono text-xs text-amber-300 font-semibold focus:ring-1 focus:ring-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </td>

                  {/* Normal OT Amount (Calculated based on actual hours) */}
                  <td className="py-2 px-2 text-right font-mono text-sky-300 font-medium">
                    {r.normalOtAmount.toFixed(2)}
                  </td>

                  {/* Special OT Hours */}
                  <td className="py-2 px-2 text-center">
                    <input
                      type="number"
                      disabled={isPeriodLocked}
                      min={0}
                      step={1}
                      value={r.specialOtHours || ''}
                      onChange={e => handleFieldChange(r.employeeId, 'specialOtHours', parseFloat(e.target.value) || 0)}
                      placeholder="0h"
                      className="w-16 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-center font-mono text-xs text-blue-300 font-semibold focus:ring-1 focus:ring-blue-500 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </td>

                  {/* OT Total Amount */}
                  <td className="py-2 px-2 text-right font-mono text-amber-300 font-bold">
                    {r.otAmount.toFixed(2)}
                  </td>

                  {/* Arrears (+) */}
                  <td className="py-2 px-2 text-right">
                    <input
                      type="number"
                      disabled={isPeriodLocked}
                      value={r.arrearsAmount || ''}
                      onChange={e => handleFieldChange(r.employeeId, 'arrearsAmount', parseFloat(e.target.value) || 0)}
                      placeholder="0.00"
                      className="w-18 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-right font-mono text-xs text-slate-200 focus:ring-1 focus:ring-amber-500 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </td>

                  {/* Salary Advance Recovery (-) */}
                  <td className="py-2 px-2 text-right">
                    <input
                      type="number"
                      disabled={isPeriodLocked}
                      value={r.salaryAdvanceRecovery || ''}
                      onChange={e => handleFieldChange(r.employeeId, 'salaryAdvanceRecovery', parseFloat(e.target.value) || 0)}
                      placeholder="0.00"
                      className="w-18 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-right font-mono text-xs text-red-300 focus:ring-1 focus:ring-red-500 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </td>

                  {/* Loan Recovery (-) */}
                  <td className="py-2 px-2 text-right">
                    <input
                      type="number"
                      disabled={isPeriodLocked}
                      value={r.loanRecovery || ''}
                      onChange={e => handleFieldChange(r.employeeId, 'loanRecovery', parseFloat(e.target.value) || 0)}
                      placeholder="0.00"
                      className="w-18 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-right font-mono text-xs text-red-300 focus:ring-1 focus:ring-red-500 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </td>

                  {/* Penalty (-) */}
                  <td className="py-2 px-2 text-right">
                    <input
                      type="number"
                      disabled={isPeriodLocked}
                      value={r.penaltyDeduction || ''}
                      onChange={e => handleFieldChange(r.employeeId, 'penaltyDeduction', parseFloat(e.target.value) || 0)}
                      placeholder="0.00"
                      className="w-18 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-right font-mono text-xs text-red-300 focus:ring-1 focus:ring-red-500 disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </td>

                  {/* Sticky Right Column: Net Pay */}
                  <td className="py-2 px-3 text-right sticky right-0 bg-slate-900/95 z-10 border-l border-slate-800 font-mono font-bold text-sm text-emerald-400">
                    QAR {r.netPay.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>

                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* MODAL FOOTER: Commit & Export Action Bar */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          
          <div className="flex items-center space-x-2 text-slate-400 text-[11px]">
            <Info className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              All adjustments compute in real-time according to Qatar Labour Law Article 66 & 70 hourly rules.
            </span>
          </div>

          <div className="flex items-center space-x-2 flex-wrap gap-2 w-full sm:w-auto justify-end">
            <button
              onClick={handlePrintMatrix}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3.5 py-2 rounded-xl font-bold transition flex items-center space-x-1.5 shadow"
              title="Print full monthly payroll ledger"
            >
              <Printer className="w-4 h-4 text-amber-400" />
              <span>Print Matrix</span>
            </button>

            <button
              onClick={handleExportWPS}
              className="bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 px-3.5 py-2 rounded-xl font-bold transition flex items-center space-x-1.5 shadow"
              title="Download Qatar WPS SIF CSV"
            >
              <Download className="w-4 h-4 text-emerald-400" />
              <span>Export WPS CSV</span>
            </button>

            <button
              onClick={onClose}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl transition font-medium"
            >
              {isPeriodLocked ? 'Close' : 'Cancel'}
            </button>

            {isPeriodLocked ? (
              <div className="px-5 py-2.5 bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 font-bold rounded-xl flex items-center space-x-2">
                <Lock className="w-4 h-4" />
                <span>Period Locked (Read-Only)</span>
              </div>
            ) : (
              <button
                onClick={handleSaveAndGenerate}
                className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl transition flex items-center space-x-2 shadow-lg shadow-amber-500/20"
              >
                <Save className="w-4 h-4" />
                <span>Generate & Save Payroll ({month} {year})</span>
              </button>
            )}
          </div>

        </div>

      </div>
    </div>
  , document.body);
};
