import React, { useState, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  FileText,
  Printer,
  CheckSquare,
  Square,
  Sliders,
  Eye,
  Sparkles,
  Layers,
  DollarSign,
  Calendar,
  UserCheck,
  ShieldCheck,
  Building2,
  Filter,
  CheckCircle2,
  Info,
  ChevronDown,
  Search,
  Check,
  FolderKanban,
  Users,
  MapPin,
  Landmark,
  RotateCcw
} from 'lucide-react';
import { PdfDownloadIcon, ExcelDownloadIcon } from './FileDownloadIcons';
import { CompanyLogo } from './CompanyLogo';
import { CompanyProfile, Employee, MonthlyPayrollApproval, PayrollAdjustmentRecord } from '../types';
import { useHR } from '../context/HRContext';
import {
  ALL_PAYROLL_COLUMNS,
  ProcessedPayrollExportRow,
  PayrollReportGroupBy,
  PayrollAggregationMode,
  CustomPayrollExportOptions,
  exportCustomMonthlyPayrollToPDF,
  exportCustomMonthlyPayrollToExcel,
  openCustomMonthlyPayrollPrintWindow,
  groupRecordsForPayrollReport,
  computeGroupNumericTotals,
  partitionRecordsByMonth,
  getDaysInMonth,
  parseMonthIndex
} from '../utils/monthlyPayrollExporter';
import { getEmployeePayrollHead } from '../utils/categoryUtils';
import {
  calculateEmployeePayrollRecord,
  computeAllPayrollDeductions,
  createPayrollLookupIndex
} from '../utils/payrollCalculator';
import { isEmployeeRecordActive, roundQAR } from '../utils/qatarDateMoney';
import { inferProjectStartDateIso, withEffectiveProjectForPeriod } from '../utils/careerHistoryUtils';

interface MonthlyPayrollReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  records: ProcessedPayrollExportRow[];
  company: CompanyProfile;
  month: string;
  year: number;
  defaultGroupBy?: PayrollReportGroupBy;
  defaultPeriodMode?: 'single' | 'range';
}

type PresetType = 'comprehensive' | 'wps' | 'contract_vs_actual' | 'condensed' | 'all';
type PeriodMode = 'single' | 'range';
type WpsRoutingFilter = 'all' | 'wps' | 'cash';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const GROUP_BY_OPTIONS: Array<{ value: PayrollReportGroupBy; label: string }> = [
  { value: 'payrollHead', label: 'Workforce Head (HO / Site Staff / Workers)' },
  { value: 'project', label: 'Project-wise' },
  { value: 'department', label: 'Department-wise' },
  { value: 'employee', label: 'Employee-wise' },
  { value: 'category', label: 'Category-wise (Exact Category)' },
  { value: 'period', label: 'Pay Period (Month-wise)' },
  { value: 'workLocation', label: 'Work Location-wise' },
  { value: 'wpsBank', label: 'Bank / WPS Routing-wise' },
  { value: 'none', label: 'Flat Register (No Grouping)' }
];

const WORKFORCE_HEADS: string[] = ['HO Staff', 'Site Staff', 'Site Workers'];

function normalizeDojToISO(doj?: string): string | null {
  if (!doj) return null;
  const raw = doj.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const parsed = Date.parse(raw);
  if (!isNaN(parsed)) {
    const d = new Date(parsed);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }
  return null;
}

function shiftYearMonth(monthIdx: number, year: number, deltaMonths: number): { month: string; year: number } {
  const total = year * 12 + monthIdx + deltaMonths;
  const newYear = Math.floor(total / 12);
  const newMonthIdx = ((total % 12) + 12) % 12;
  return { month: MONTH_NAMES[newMonthIdx], year: newYear };
}

function buildSnapshotEmployees(
  approval: MonthlyPayrollApproval,
  employees: Employee[]
): Employee[] {
  const snap = approval.lockedSnapshot;
  if (!snap?.employeeIds || snap.employeeIds.length === 0) return [];
  const empById = new Map(employees.map(e => [e.id, e]));
  return snap.employeeIds.map(id => {
    const liveEmp = empById.get(id);
    const meta = snap.employeeMeta?.[id];
    const row = snap.rows?.[id];
    if (liveEmp && !meta) return liveEmp;
    return {
      ...(liveEmp || {}),
      id,
      empNo: meta?.empNo || liveEmp?.empNo || '',
      name: meta?.name || liveEmp?.name || 'Employee',
      qid: meta?.qid ?? liveEmp?.qid ?? '',
      designation: meta?.designation ?? liveEmp?.designation ?? '',
      department: meta?.department ?? liveEmp?.department ?? '',
      project: meta?.project ?? liveEmp?.project ?? '',
      category: (meta?.category as any) || liveEmp?.category || 'Worker',
      payrollHead: meta?.payrollHead || (liveEmp as any)?.payrollHead,
      doj: meta?.doj ?? liveEmp?.doj ?? '',
      lastWorkingDay: meta?.lastWorkingDay ?? row?.lastWorkingDay ?? liveEmp?.lastWorkingDay,
      workLocation: (meta as any)?.workLocation ?? liveEmp?.workLocation ?? '',
      bankName: meta?.bankName ?? liveEmp?.bankName ?? '',
      bankShortCode: meta?.bankShortCode ?? liveEmp?.bankShortCode,
      iban: meta?.iban ?? liveEmp?.iban ?? '',
      basicSalary: row?.contractualBasicSalary ?? row?.basicSalary ?? liveEmp?.basicSalary ?? 0,
      housingAllowance: row?.housingAllowance ?? liveEmp?.housingAllowance ?? 0,
      foodAllowance: row?.foodAllowance ?? liveEmp?.foodAllowance ?? 0,
      transportAllowance: row?.transportAllowance ?? liveEmp?.transportAllowance ?? 0,
      otherAllowance: row?.contractualOtherAllowance ?? row?.otherAllowance ?? liveEmp?.otherAllowance ?? 0,
      otAllowance: row?.fixedOtAllowance ?? liveEmp?.otAllowance ?? 0,
      status: liveEmp?.status || 'Active',
      leaveBalance: liveEmp?.leaveBalance || { annual: 21, casual: 14, sick: 5, other: 0 }
    } as Employee;
  });
}

function consolidateRowsByEmployee(
  rows: ProcessedPayrollExportRow[],
  rangeShortLabel: string,
  groupBy?: PayrollReportGroupBy
): ProcessedPayrollExportRow[] {
  const byEmp = new Map<string, ProcessedPayrollExportRow[]>();
  rows.forEach(r => {
    let bucketKey = r.emp.id;
    if (groupBy === 'project') {
      bucketKey = `${r.emp.id}::proj::${(r.emp.project || 'Unassigned Project').trim()}`;
    } else if (groupBy === 'department') {
      bucketKey = `${r.emp.id}::dept::${(r.emp.department || 'Unassigned Department').trim()}`;
    }
    const list = byEmp.get(bucketKey);
    if (list) list.push(r);
    else byEmp.set(bucketKey, [r]);
  });

  const consolidated: ProcessedPayrollExportRow[] = [];
  byEmp.forEach(empRows => {
    const latest = empRows[empRows.length - 1];
    let calDays = 0;
    let presentDays = 0;
    let unpaidDays = 0;
    let earnedBasic = 0;
    let leaveSalary = 0;
    let fixedOtEarned = 0;
    let normalOtHours = 0;
    let normalOtAmount = 0;
    let specialOtHours = 0;
    let specialOtAmount = 0;
    let ramadanOtAmount = 0;
    let otAmount = 0;
    let arrearsAmount = 0;
    let grossEarnings = 0;
    let unpaidDeduction = 0;
    let gpExpiryAllowanceDeduction = 0;
    let slAllowanceDeduction = 0;
    let salaryAdvanceRecovery = 0;
    let loanRecovery = 0;
    let penaltyDeduction = 0;
    let otherDeduction = 0;
    let otherAllowanceEarned = 0;
    let otherAllowanceDeduction = 0;
    let fixedOtDeduction = 0;
    let totalDeductions = 0;
    let netSalary = 0;
    let allowancesSum = 0;
    let fixedAllowancesSum = 0;

    empRows.forEach(r => {
      const a = r.adj;
      const m = r.periodMonth || a.month;
      const y = r.periodYear || a.year;
      const rowCal = (a as any).totalCalendarDays || getDaysInMonth(m, y);
      const rowPresent = a.daysPresent !== undefined && a.daysPresent !== null
        ? a.daysPresent
        : Math.max(0, rowCal - (a.unpaidDays || 0));

      calDays += rowCal;
      presentDays += rowPresent;
      unpaidDays += a.unpaidDays || 0;
      earnedBasic += a.earnedBasicSalary !== undefined && a.earnedBasicSalary !== null
        ? a.earnedBasicSalary
        : Math.max(0, (a.basicSalary ?? r.emp.basicSalary ?? 0) - (a.unpaidDeduction || 0));
      leaveSalary += (a as any).leaveSalaryAmount || 0;
      fixedOtEarned += a.fixedOtEarned !== undefined ? a.fixedOtEarned : (a.fixedOtAllowance ?? r.emp.otAllowance ?? 0);
      normalOtHours += a.normalOtHours ?? a.otHoursNormal ?? 0;
      normalOtAmount += a.normalOtAmount ?? 0;
      specialOtHours += a.specialOtHours ?? a.otHoursSpecial ?? 0;
      specialOtAmount += a.specialOtAmount ?? 0;
      ramadanOtAmount += a.ramadanOtAmount ?? 0;
      otAmount += a.otAmount ?? 0;
      arrearsAmount += a.arrearsAmount ?? 0;
      grossEarnings += a.grossEarnings ?? 0;
      unpaidDeduction += a.unpaidDeduction ?? 0;
      gpExpiryAllowanceDeduction += a.gpExpiryAllowanceDeduction ?? 0;
      slAllowanceDeduction += a.slAllowanceDeduction ?? 0;
      salaryAdvanceRecovery += a.salaryAdvanceRecovery ?? 0;
      loanRecovery += a.loanRecovery ?? 0;
      penaltyDeduction += a.penaltyDeduction ?? 0;
      otherDeduction += a.otherDeduction ?? 0;
      otherAllowanceEarned += a.otherAllowanceEarned ?? a.otherAllowance ?? 0;
      otherAllowanceDeduction += a.otherAllowanceDeduction ?? 0;
      fixedOtDeduction += a.fixedOtDeduction ?? 0;
      totalDeductions += computeAllPayrollDeductions(a);
      netSalary += r.netPay ?? a.netSalary ?? 0;
      allowancesSum += r.allowances ?? 0;
      fixedAllowancesSum += r.fixedAllowances ?? 0;
    });

    const latestAdj = latest.adj;
    const mergedAdj: PayrollAdjustmentRecord & { totalCalendarDays?: number; leaveSalaryAmount?: number } = {
      ...latestAdj,
      totalCalendarDays: roundQAR(calDays),
      daysPresent: roundQAR(presentDays),
      unpaidDays: roundQAR(unpaidDays),
      earnedBasicSalary: roundQAR(earnedBasic),
      leaveSalaryAmount: roundQAR(leaveSalary),
      fixedOtEarned: roundQAR(fixedOtEarned),
      normalOtHours: roundQAR(normalOtHours),
      otHoursNormal: roundQAR(normalOtHours),
      normalOtAmount: roundQAR(normalOtAmount),
      specialOtHours: roundQAR(specialOtHours),
      otHoursSpecial: roundQAR(specialOtHours),
      specialOtAmount: roundQAR(specialOtAmount),
      ramadanOtAmount: roundQAR(ramadanOtAmount),
      otAmount: roundQAR(otAmount),
      arrearsAmount: roundQAR(arrearsAmount),
      grossEarnings: roundQAR(grossEarnings),
      unpaidDeduction: roundQAR(unpaidDeduction),
      gpExpiryAllowanceDeduction: roundQAR(gpExpiryAllowanceDeduction),
      slAllowanceDeduction: roundQAR(slAllowanceDeduction),
      salaryAdvanceRecovery: roundQAR(salaryAdvanceRecovery),
      loanRecovery: roundQAR(loanRecovery),
      penaltyDeduction: roundQAR(penaltyDeduction),
      otherDeduction: roundQAR(otherDeduction),
      otherAllowanceEarned: roundQAR(otherAllowanceEarned),
      otherAllowanceDeduction: roundQAR(otherAllowanceDeduction),
      fixedOtDeduction: roundQAR(fixedOtDeduction),
      totalDeductions: roundQAR(totalDeductions),
      netSalary: roundQAR(netSalary),
      netPayable: roundQAR(netSalary),
      deductionNotes: `${empRows.length} month(s) consolidated (${rangeShortLabel})`
    };

    const firstSub = empRows[0];
    const lastSub = empRows[empRows.length - 1];
    const subRangeLabel =
      empRows.length > 1 && firstSub?.periodMonth && lastSub?.periodMonth
        ? `${firstSub.periodMonth.slice(0, 3)} ${firstSub.periodYear}–${lastSub.periodMonth.slice(0, 3)} ${lastSub.periodYear}`
        : (firstSub?.periodMonth ? `${firstSub.periodMonth.slice(0, 3)} ${firstSub.periodYear}` : rangeShortLabel);

    consolidated.push({
      emp: latest.emp,
      adj: {
        ...mergedAdj,
        deductionNotes: `${empRows.length} month(s) consolidated (${subRangeLabel})`
      },
      fixedAllowances: roundQAR(fixedAllowancesSum),
      allowances: roundQAR(allowancesSum),
      deductions: roundQAR(totalDeductions),
      netPay: roundQAR(netSalary),
      periodMonth: latest.periodMonth,
      periodYear: latest.periodYear,
      periodLabel: `${empRows.length}M (${subRangeLabel})`,
      monthsCount: empRows.length
    });
  });

  return consolidated;
}

export const MonthlyPayrollReportModal: React.FC<MonthlyPayrollReportModalProps> = ({
  isOpen,
  onClose,
  records,
  company,
  month,
  year,
  defaultGroupBy = 'payrollHead',
  defaultPeriodMode = 'single'
}) => {
  const {
    employees = [],
    payrollAdjustments = {},
    payrollApprovals = {},
    loans = [],
    leaveRequests = [],
    attendanceRecords = [],
    employeeHistory = [],
    employeeChangeLogs = [],
    projects = []
  } = useHR();

  // Period configuration state
  const [periodMode, setPeriodMode] = useState<PeriodMode>(defaultPeriodMode);
  const [fromMonth, setFromMonth] = useState<string>(month);
  const [fromYear, setFromYear] = useState<number>(year);
  const [toMonth, setToMonth] = useState<string>(month);
  const [toYear, setToYear] = useState<number>(year);
  const [aggregationMode, setAggregationMode] = useState<PayrollAggregationMode>('itemized');
  const [groupBy, setGroupBy] = useState<PayrollReportGroupBy>(defaultGroupBy);

  // Sync defaults when modal opens
  useEffect(() => {
    if (isOpen) {
      setFromMonth(month);
      setFromYear(year);
      setToMonth(month);
      setToYear(year);
      setPeriodMode(defaultPeriodMode);
      setGroupBy(defaultGroupBy);
    }
  }, [isOpen, month, year, defaultGroupBy, defaultPeriodMode]);

  // Column selection state (default to all defaultSelected columns)
  const [selectedColIds, setSelectedColIds] = useState<string[]>(() =>
    ALL_PAYROLL_COLUMNS.filter(c => c.defaultSelected).map(c => c.id)
  );

  // Automatically include Pay Period column when viewing multi-month range reports (itemized or consolidated)
  useEffect(() => {
    if (periodMode === 'range') {
      setSelectedColIds(prev => (prev.includes('period') ? prev : ['sno', 'period', ...prev.filter(id => id !== 'sno')]));
    }
  }, [periodMode]);

  // Active sub-tab inside modal: 'columns' (chooser) vs 'preview' (live preview)
  const [activeTab, setActiveTab] = useState<'columns' | 'preview'>('columns');

  // Dimension Multi-Select Filters
  const [selectedHeads, setSelectedHeads] = useState<string[]>(WORKFORCE_HEADS);
  const [selectedRawCategories, setSelectedRawCategories] = useState<string[]>([]);
  const [selectedProjects, setSelectedProjects] = useState<string[]>([]);
  const [selectedDepts, setSelectedDepts] = useState<string[]>([]);
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [selectedLocations, setSelectedLocations] = useState<string[]>([]);
  const [wpsRoutingFilter, setWpsRoutingFilter] = useState<WpsRoutingFilter>('all');
  const [selectedBank, setSelectedBank] = useState<string>('all');
  const [searchFilter, setSearchFilter] = useState<string>('');

  const [includeSignatures, setIncludeSignatures] = useState<boolean>(true);
  const [includeWpsFooter, setIncludeWpsFooter] = useState<boolean>(true);
  const [printStatus, setPrintStatus] = useState<{ message: string; type: 'info' | 'success' | 'warning' } | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);

  // Dropdown open states & search inputs
  const [openDropdown, setOpenDropdown] = useState<null | 'category' | 'project' | 'department' | 'employee' | 'location'>(null);
  const [projectSearchText, setProjectSearchText] = useState<string>('');
  const [deptSearchText, setDeptSearchText] = useState<string>('');
  const [empPickerSearch, setEmpPickerSearch] = useState<string>('');
  const filtersContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!openDropdown) return;
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (filtersContainerRef.current && !filtersContainerRef.current.contains(e.target as Node)) {
        setOpenDropdown(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenDropdown(null);
    };
    document.addEventListener('mousedown', handleClickOutside, true);
    document.addEventListener('touchstart', handleClickOutside, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
      document.removeEventListener('touchstart', handleClickOutside, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openDropdown]);

  // Available years for selectors (centered around current/selected year + any historical approvals)
  const yearOptions = useMemo(() => {
    const set = new Set<number>([year - 2, year - 1, year, year + 1]);
    Object.keys(payrollApprovals).forEach(k => {
      const yr = parseInt(k.split('_')[1] || '', 10);
      if (!isNaN(yr) && yr > 2000) set.add(yr);
    });
    return Array.from(set).sort((a, b) => a - b);
  }, [year, payrollApprovals]);

  // Build ordered list of (month, year) periods for the selected range
  const periodsInRange = useMemo(() => {
    if (periodMode === 'single') {
      return [{ month: fromMonth, year: fromYear }];
    }
    const startIdx = fromYear * 12 + parseMonthIndex(fromMonth);
    const endIdx = toYear * 12 + parseMonthIndex(toMonth);
    const lo = Math.min(startIdx, endIdx);
    const hi = Math.min(Math.max(startIdx, endIdx), lo + 35); // cap at 36 months

    const list: Array<{ month: string; year: number }> = [];
    for (let idx = lo; idx <= hi; idx++) {
      const y = Math.floor(idx / 12);
      const m = MONTH_NAMES[idx % 12];
      list.push({ month: m, year: y });
    }
    return list;
  }, [periodMode, fromMonth, fromYear, toMonth, toYear]);

  // Memoized payroll lookup index for fast multi-month computation
  const lookupIndex = useMemo(() => {
    return createPayrollLookupIndex({
      leaveRequests,
      attendanceRecords,
      loans,
      employeeHistory
    });
  }, [leaveRequests, attendanceRecords, loans, employeeHistory]);

  // Compute authoritative payroll rows across all periods in range
  const periodRecords = useMemo<ProcessedPayrollExportRow[]>(() => {
    if (!isOpen) return [];

    // Fast path when viewing the exact current single month passed from parent
    if (periodsInRange.length === 1 && periodsInRange[0].month === month && periodsInRange[0].year === year) {
      const singlePeriodKey = `${month}_${year}`;
      const singleApproval = payrollApprovals[singlePeriodKey];
      const singleIsLocked = Boolean(singleApproval?.locked || singleApproval?.status === 'Approved by GM');
      return records.map(r => {
        const lockedMeta = singleIsLocked ? singleApproval?.lockedSnapshot?.employeeMeta?.[r.emp.id] : undefined;
        const resolvedEmp = withEffectiveProjectForPeriod(
          r.emp,
          month,
          year,
          employeeHistory,
          employeeChangeLogs,
          lockedMeta,
          projects
        );
        return {
          ...r,
          emp: resolvedEmp,
          periodMonth: month,
          periodYear: year,
          periodLabel: `${month.slice(0, 3)} ${year}`
        };
      });
    }

    const combined: ProcessedPayrollExportRow[] = [];

    for (const period of periodsInRange) {
      const periodKey = `${period.month}_${period.year}`;
      const approval = payrollApprovals[periodKey];
      const isLocked = Boolean(approval?.locked || approval?.status === 'Approved by GM');

      if (period.month === month && period.year === year && records.length > 0) {
        records.forEach(r => {
          const lockedMeta = isLocked ? approval?.lockedSnapshot?.employeeMeta?.[r.emp.id] : undefined;
          const resolvedEmp = withEffectiveProjectForPeriod(
            r.emp,
            month,
            year,
            employeeHistory,
            employeeChangeLogs,
            lockedMeta,
            projects
          );
          combined.push({
            ...r,
            emp: resolvedEmp,
            periodMonth: month,
            periodYear: year,
            periodLabel: `${month.slice(0, 3)} ${year}`
          });
        });
        continue;
      }

      const mIdx = parseMonthIndex(period.month);
      const numDays = getDaysInMonth(period.month, period.year);
      const monthStart = `${period.year}-${String(mIdx + 1).padStart(2, '0')}-01`;
      const monthEnd = `${period.year}-${String(mIdx + 1).padStart(2, '0')}-${String(numDays).padStart(2, '0')}`;

      let monthEmployees: Employee[] = [];
      if (isLocked && approval?.lockedSnapshot?.employeeIds?.length) {
        monthEmployees = buildSnapshotEmployees(approval, employees).map(snapEmp => {
          const lockedMeta = approval?.lockedSnapshot?.employeeMeta?.[snapEmp.id];
          return withEffectiveProjectForPeriod(
            snapEmp,
            period.month,
            period.year,
            employeeHistory,
            employeeChangeLogs,
            lockedMeta,
            projects
          );
        });
      } else {
        monthEmployees = employees
          .filter(emp => {
            const adjKey = `${period.month}_${period.year}_${emp.id}`;
            if (payrollAdjustments[adjKey]) return true;
            const isLiveStatus = isEmployeeRecordActive(emp);
            const isLeaver = !isLiveStatus || !!emp.eosbSettled;
            if (emp.lastWorkingDay && isLeaver) {
              if (emp.lastWorkingDay < monthStart) return false;
            } else if (!isLiveStatus) {
              return false;
            }
            const dojIso = normalizeDojToISO(emp.doj);
            if (dojIso && dojIso > monthEnd) return false;
            return true;
          })
          .map(emp =>
            withEffectiveProjectForPeriod(
              emp,
              period.month,
              period.year,
              employeeHistory,
              employeeChangeLogs,
              undefined,
              projects
            )
          );
      }

      for (const emp of monthEmployees) {
        const calc = calculateEmployeePayrollRecord({
          emp,
          month: period.month,
          year: period.year,
          adjustments: payrollAdjustments,
          loans,
          leaveRequests,
          attendanceRecords,
          employeeHistory,
          approval,
          payrollApprovals,
          lookupIndex
        });

        const fixedAllowances =
          (calc.adj.housingAllowance || 0) +
          (calc.adj.foodAllowance || 0) +
          (calc.adj.transportAllowance || 0) +
          (calc.adj.otherAllowance || 0);

        combined.push({
          emp,
          adj: calc.adj,
          fixedAllowances,
          allowances: calc.allowancesTotal,
          deductions: calc.deductionsTotal,
          netPay: calc.netPayable,
          periodMonth: period.month,
          periodYear: period.year,
          periodLabel: `${period.month.slice(0, 3)} ${period.year}`
        });
      }
    }

    return combined;
  }, [
    isOpen,
    periodsInRange,
    month,
    year,
    records,
    employees,
    payrollAdjustments,
    payrollApprovals,
    loans,
    leaveRequests,
    attendanceRecords,
    employeeHistory,
    employeeChangeLogs,
    projects,
    lookupIndex
  ]);

  // Extract distinct filter options from the active period dataset
  const {
    projectOptions,
    departmentOptions,
    rawCategoryOptions,
    locationOptions,
    bankOptions,
    employeePickerOptions
  } = useMemo(() => {
    const projSet = new Set<string>();
    const deptSet = new Set<string>();
    const catSet = new Set<string>();
    const locSet = new Set<string>();
    const bankSet = new Set<string>();
    const empMap = new Map<string, Employee>();

    periodRecords.forEach(r => {
      projSet.add(r.emp.project?.trim() || 'Unassigned Project');
      deptSet.add(r.emp.department?.trim() || 'Unassigned Department');
      catSet.add(r.emp.category?.trim() || getEmployeePayrollHead(r.emp));
      if (r.emp.workLocation?.trim()) locSet.add(r.emp.workLocation.trim());
      if (r.emp.bankName?.trim()) bankSet.add(r.emp.bankName.trim());
      if (!empMap.has(r.emp.id)) empMap.set(r.emp.id, r.emp);
    });

    const sortAlpha = (arr: string[]) =>
      arr.sort((a, b) => {
        if (a.startsWith('Unassigned') && !b.startsWith('Unassigned')) return 1;
        if (!a.startsWith('Unassigned') && b.startsWith('Unassigned')) return -1;
        return a.localeCompare(b, undefined, { numeric: true });
      });

    return {
      projectOptions: sortAlpha(Array.from(projSet)),
      departmentOptions: sortAlpha(Array.from(deptSet)),
      rawCategoryOptions: Array.from(catSet).sort(),
      locationOptions: Array.from(locSet).sort(),
      bankOptions: Array.from(bankSet).sort(),
      employeePickerOptions: Array.from(empMap.values()).sort((a, b) =>
        (a.empNo || '').localeCompare(b.empNo || '', undefined, { numeric: true })
      )
    };
  }, [periodRecords]);

  // Apply all dimension filters
  const filteredItemizedRecords = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    return periodRecords.filter(r => {
      const head = getEmployeePayrollHead(r.emp);
      const matchHead = selectedHeads.length === 0 || selectedHeads.includes(head);

      const rawCat = r.emp.category?.trim() || head;
      const matchRawCat = selectedRawCategories.length === 0 || selectedRawCategories.includes(rawCat);

      const proj = r.emp.project?.trim() || 'Unassigned Project';
      const matchProject = selectedProjects.length === 0 || selectedProjects.includes(proj);

      const dept = r.emp.department?.trim() || 'Unassigned Department';
      const matchDept = selectedDepts.length === 0 || selectedDepts.includes(dept);

      const matchEmployee = selectedEmployeeIds.length === 0 || selectedEmployeeIds.includes(r.emp.id);

      const loc = r.emp.workLocation?.trim() || '';
      const matchLocation = selectedLocations.length === 0 || selectedLocations.includes(loc);

      const hasIban = Boolean(r.emp.iban && r.emp.iban.trim());
      const matchWps =
        wpsRoutingFilter === 'all' ||
        (wpsRoutingFilter === 'wps' && hasIban) ||
        (wpsRoutingFilter === 'cash' && !hasIban);

      const bank = r.emp.bankName?.trim() || '';
      const matchBank = selectedBank === 'all' || bank === selectedBank;

      const matchSearch =
        !q ||
        r.emp.name.toLowerCase().includes(q) ||
        r.emp.empNo.toLowerCase().includes(q) ||
        (r.emp.qid || '').toLowerCase().includes(q) ||
        (r.emp.designation || '').toLowerCase().includes(q) ||
        (r.emp.project || '').toLowerCase().includes(q) ||
        (r.emp.department || '').toLowerCase().includes(q);

      return matchHead && matchRawCat && matchProject && matchDept && matchEmployee && matchLocation && matchWps && matchBank && matchSearch;
    });
  }, [
    periodRecords,
    selectedHeads,
    selectedRawCategories,
    selectedProjects,
    selectedDepts,
    selectedEmployeeIds,
    selectedLocations,
    wpsRoutingFilter,
    selectedBank,
    searchFilter
  ]);

  // Period descriptors
  const firstPeriod = periodsInRange[0];
  const lastPeriod = periodsInRange[periodsInRange.length - 1];
  const isMultiMonth = periodsInRange.length > 1;
  const effectiveAggMode: PayrollAggregationMode = isMultiMonth ? aggregationMode : 'itemized';

  const rangeShortLabel = isMultiMonth
    ? `${firstPeriod.month.slice(0, 3)} ${firstPeriod.year}–${lastPeriod.month.slice(0, 3)} ${lastPeriod.year}`
    : `${firstPeriod.month.slice(0, 3)} ${firstPeriod.year}`;

  const periodTitle = isMultiMonth
    ? `${firstPeriod.month.slice(0, 3).toUpperCase()} ${firstPeriod.year} – ${lastPeriod.month.slice(0, 3).toUpperCase()} ${lastPeriod.year}`
    : `${firstPeriod.month.toUpperCase()} ${firstPeriod.year}`;

  const periodRangeText = isMultiMonth
    ? `01 ${firstPeriod.month.slice(0, 3)} ${firstPeriod.year} – ${getDaysInMonth(lastPeriod.month, lastPeriod.year)} ${lastPeriod.month.slice(0, 3)} ${lastPeriod.year} (${periodsInRange.length} Months · ${effectiveAggMode === 'consolidated' ? 'Consolidated Per Employee' : 'Monthly Itemized'})`
    : `01 ${firstPeriod.month.slice(0, 3)} ${firstPeriod.year} – ${getDaysInMonth(firstPeriod.month, firstPeriod.year)} ${firstPeriod.month.slice(0, 3)} ${firstPeriod.year}`;

  // Final export/preview rows (either itemized or consolidated across period)
  const finalRecords = useMemo(() => {
    if (effectiveAggMode === 'consolidated' && isMultiMonth) {
      return consolidateRowsByEmployee(filteredItemizedRecords, rangeShortLabel, groupBy);
    }
    return filteredItemizedRecords;
  }, [filteredItemizedRecords, effectiveAggMode, isMultiMonth, rangeShortLabel, groupBy]);

  // Human-readable filter & grouping summary badge for report headers
  const filterSummary = useMemo(() => {
    const parts: string[] = [];
    const grpLabel = GROUP_BY_OPTIONS.find(g => g.value === groupBy)?.label || groupBy;
    parts.push(`Group: ${grpLabel}`);
    if (selectedProjects.length > 0) parts.push(`Project: ${selectedProjects.slice(0, 2).join(', ')}${selectedProjects.length > 2 ? ` +${selectedProjects.length - 2}` : ''}`);
    if (selectedDepts.length > 0) parts.push(`Dept: ${selectedDepts.slice(0, 2).join(', ')}${selectedDepts.length > 2 ? ` +${selectedDepts.length - 2}` : ''}`);
    if (selectedEmployeeIds.length > 0) parts.push(`Employees: ${selectedEmployeeIds.length} Selected`);
    if (selectedHeads.length > 0 && selectedHeads.length < 3) parts.push(`Head: ${selectedHeads.join(', ')}`);
    if (selectedRawCategories.length > 0) parts.push(`Cat: ${selectedRawCategories.join(', ')}`);
    if (selectedLocations.length > 0) parts.push(`Loc: ${selectedLocations.join(', ')}`);
    if (wpsRoutingFilter !== 'all') parts.push(wpsRoutingFilter === 'wps' ? 'WPS Direct' : 'Cash Disbursal');
    if (selectedBank !== 'all') parts.push(`Bank: ${selectedBank}`);
    if (searchFilter.trim()) parts.push(`Query: "${searchFilter.trim()}"`);
    return parts.join(' • ');
  }, [groupBy, selectedProjects, selectedDepts, selectedEmployeeIds, selectedHeads, selectedRawCategories, selectedLocations, wpsRoutingFilter, selectedBank, searchFilter]);

  const fileSlug = useMemo(() => {
    const periodPart = isMultiMonth
      ? `${firstPeriod.month.slice(0, 3)}${firstPeriod.year}_to_${lastPeriod.month.slice(0, 3)}${lastPeriod.year}`
      : `${firstPeriod.month.slice(0, 3)}_${firstPeriod.year}`;
    return `${periodPart}_${groupBy}`;
  }, [isMultiMonth, firstPeriod, lastPeriod, groupBy]);

  const activeFilterCount =
    (selectedHeads.length < 3 ? 1 : 0) +
    (selectedRawCategories.length > 0 ? 1 : 0) +
    (selectedProjects.length > 0 ? 1 : 0) +
    (selectedDepts.length > 0 ? 1 : 0) +
    (selectedEmployeeIds.length > 0 ? 1 : 0) +
    (selectedLocations.length > 0 ? 1 : 0) +
    (wpsRoutingFilter !== 'all' ? 1 : 0) +
    (selectedBank !== 'all' ? 1 : 0) +
    (searchFilter.trim() ? 1 : 0);

  const resetAllFilters = () => {
    setSelectedHeads(WORKFORCE_HEADS);
    setSelectedRawCategories([]);
    setSelectedProjects([]);
    setSelectedDepts([]);
    setSelectedEmployeeIds([]);
    setSelectedLocations([]);
    setWpsRoutingFilter('all');
    setSelectedBank('all');
    setSearchFilter('');
  };

  // Period quick preset handlers
  const applyPeriodPreset = (preset: 'current' | 'last3' | 'last6' | 'ytd' | 'fullyear') => {
    const curIdx = parseMonthIndex(month);
    if (preset === 'current') {
      setPeriodMode('single');
      setFromMonth(month);
      setFromYear(year);
      setToMonth(month);
      setToYear(year);
      return;
    }
    setPeriodMode('range');
    if (preset === 'last3') {
      const start = shiftYearMonth(curIdx, year, -2);
      setFromMonth(start.month);
      setFromYear(start.year);
      setToMonth(month);
      setToYear(year);
    } else if (preset === 'last6') {
      const start = shiftYearMonth(curIdx, year, -5);
      setFromMonth(start.month);
      setFromYear(start.year);
      setToMonth(month);
      setToYear(year);
    } else if (preset === 'ytd') {
      setFromMonth('January');
      setFromYear(year);
      setToMonth(month);
      setToYear(year);
    } else if (preset === 'fullyear') {
      setFromMonth('January');
      setFromYear(year);
      setToMonth('December');
      setToYear(year);
    }
  };

  // Preset Column Configurations
  const applyPreset = (preset: PresetType) => {
    let base: string[] = [];
    switch (preset) {
      case 'comprehensive':
        base = ALL_PAYROLL_COLUMNS.filter(c => c.defaultSelected).map(c => c.id);
        break;
      case 'wps':
        base = [
          'sno', 'empNo', 'name', 'qid', 'bankName', 'iban', 'contractBasic', 'contractHousing', 'contractTransport', 'grossEarnings', 'totalDeductions', 'netSalary', 'wpsStatus'
        ];
        break;
      case 'contract_vs_actual':
        base = [
          'sno', 'empNo', 'name', 'project', 'exactDepartment', 'contractBasic', 'contractHousing', 'contractFood', 'contractTransport', 'contractFixedOt', 'contractTotal', 'daysPresent', 'unpaidDays', 'earnedFixedOt', 'grossEarnings', 'totalDeductions', 'netSalary'
        ];
        break;
      case 'condensed':
        base = [
          'sno', 'empNo', 'name', 'designation', 'project', 'exactDepartment', 'daysPresent', 'contractBasic', 'grossEarnings', 'totalDeductions', 'netSalary'
        ];
        break;
      case 'all':
        base = ALL_PAYROLL_COLUMNS.map(c => c.id);
        break;
    }
    if (isMultiMonth && !base.includes('period')) {
      base = ['sno', 'period', ...base.filter(id => id !== 'sno')];
    }
    setSelectedColIds(base);
  };

  const toggleColumn = (colId: string) => {
    setSelectedColIds(prev => {
      if (prev.includes(colId)) {
        if (prev.length <= 2) return prev;
        return prev.filter(id => id !== colId);
      } else {
        return [...prev, colId];
      }
    });
  };

  const toggleCategoryCols = (cat: 'employee' | 'contract' | 'earnings' | 'deductions' | 'summary') => {
    const catCols = ALL_PAYROLL_COLUMNS.filter(c => c.category === cat).map(c => c.id);
    const allSelected = catCols.every(id => selectedColIds.includes(id));

    if (allSelected) {
      setSelectedColIds(prev => prev.filter(id => !catCols.includes(id)));
    } else {
      setSelectedColIds(prev => Array.from(new Set([...prev, ...catCols])));
    }
  };

  const selectAll = () => setSelectedColIds(ALL_PAYROLL_COLUMNS.map(c => c.id));
  const deselectAll = () => setSelectedColIds(['sno', 'empNo', 'name', 'netSalary']);

  const employeeCols = ALL_PAYROLL_COLUMNS.filter(c => c.category === 'employee');
  const contractCols = ALL_PAYROLL_COLUMNS.filter(c => c.category === 'contract');
  const earningsCols = ALL_PAYROLL_COLUMNS.filter(c => c.category === 'earnings');
  const deductionCols = ALL_PAYROLL_COLUMNS.filter(c => c.category === 'deductions');
  const summaryCols = ALL_PAYROLL_COLUMNS.filter(c => c.category === 'summary');

  const activeColumns = useMemo(() => {
    const set = new Set(selectedColIds);
    return ALL_PAYROLL_COLUMNS.filter(c => set.has(c.id));
  }, [selectedColIds]);

  const previewGroups = useMemo(() => {
    return groupRecordsForPayrollReport(finalRecords, activeColumns, groupBy, firstPeriod.month, firstPeriod.year);
  }, [finalRecords, activeColumns, groupBy, firstPeriod]);

  const previewGrandTotals = useMemo(() => {
    return computeGroupNumericTotals(finalRecords, activeColumns, firstPeriod.month, firstPeriod.year);
  }, [finalRecords, activeColumns, firstPeriod]);

  const previewMonthlyBuckets = useMemo(() => {
    if (effectiveAggMode === 'consolidated' || finalRecords.some(r => (r.monthsCount || 1) > 1)) {
      return [];
    }
    return partitionRecordsByMonth(finalRecords, activeColumns, firstPeriod.month, firstPeriod.year);
  }, [finalRecords, activeColumns, firstPeriod, effectiveAggMode]);

  // Aggregate Stats
  const totalRecordsCount = finalRecords.length;
  const uniqueStaffCount = useMemo(() => new Set(finalRecords.map(r => r.emp.id)).size, [finalRecords]);
  const totalBasic = finalRecords.reduce((sum, r) => sum + (r.adj.contractualBasicSalary ?? r.adj.basicSalary ?? r.emp.basicSalary ?? 0), 0);
  const totalGross = finalRecords.reduce((sum, r) => sum + (r.adj.grossEarnings ?? 0), 0);
  const totalDeductions = finalRecords.reduce((sum, r) => sum + computeAllPayrollDeductions(r.adj), 0);
  const totalNet = finalRecords.reduce((sum, r) => sum + (r.netPay ?? r.adj.netSalary ?? 0), 0);

  // Filtered picker lists
  const filteredProjectList = useMemo(() => {
    if (!projectSearchText.trim()) return projectOptions;
    const q = projectSearchText.toLowerCase();
    return projectOptions.filter(p => p.toLowerCase().includes(q));
  }, [projectOptions, projectSearchText]);

  const filteredDeptList = useMemo(() => {
    if (!deptSearchText.trim()) return departmentOptions;
    const q = deptSearchText.toLowerCase();
    return departmentOptions.filter(d => d.toLowerCase().includes(q));
  }, [departmentOptions, deptSearchText]);

  const filteredEmployeePickerList = useMemo(() => {
    if (!empPickerSearch.trim()) return employeePickerOptions;
    const q = empPickerSearch.toLowerCase();
    return employeePickerOptions.filter(
      e =>
        e.name.toLowerCase().includes(q) ||
        e.empNo.toLowerCase().includes(q) ||
        (e.project || '').toLowerCase().includes(q) ||
        (e.department || '').toLowerCase().includes(q)
    );
  }, [employeePickerOptions, empPickerSearch]);

  const exportOptions: CustomPayrollExportOptions = {
    selectedColumnIds: selectedColIds,
    includeSignatures,
    includeWpsFooter,
    groupBy,
    periodTitle,
    periodRangeText,
    filterSummary,
    aggregationMode: effectiveAggMode,
    fileSlug
  };

  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-sm overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[93vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* MODAL HEADER */}
        <div className="bg-gradient-to-r from-blue-950 via-slate-900 to-blue-900/80 px-6 py-4 border-b border-blue-800/60 flex items-center justify-between flex-wrap gap-3 shrink-0">
          <div className="flex items-center space-x-3">
            <CompanyLogo size={42} shape="circle" />
            <div>
              <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                <h2 className="text-lg font-bold text-white tracking-wide">
                  Payroll &amp; WPS Custom Period Report Generator
                </h2>
                <span className="bg-blue-500/20 text-blue-300 text-xs font-semibold px-2.5 py-0.5 rounded-full border border-blue-500/30">
                  {periodTitle}
                </span>
              </div>
              <p className="text-xs text-blue-200/70 mt-0.5">
                Generate Excel, PDF &amp; Print statements for any period — grouped Project-wise, Department-wise, Employee-wise, Category-wise &amp; more.
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <div className="bg-slate-950 border border-slate-800 p-1 rounded-xl flex items-center space-x-1">
              <button
                type="button"
                onClick={() => setActiveTab('columns')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition ${
                  activeTab === 'columns' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Report Builder</span>
                <span className="bg-blue-950/80 text-[10px] px-1.5 py-0.2 rounded-full ml-1">
                  {selectedColIds.length}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('preview')}
                className={`px-3 py-1 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition ${
                  activeTab === 'preview' ? 'bg-blue-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Live Preview</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition ml-2"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* SUMMARY METRIC STRIP */}
        <div className="bg-blue-950/40 border-b border-blue-900/50 px-6 py-2.5 flex items-center justify-between flex-wrap gap-3 text-xs shrink-0">
          <div className="flex items-center space-x-4 flex-wrap gap-2 text-slate-300">
            <div className="flex items-center space-x-1.5">
              <UserCheck className="w-4 h-4 text-amber-400" />
              <span>
                {totalRecordsCount !== uniqueStaffCount ? 'Entries / Staff: ' : 'Employees: '}
                <strong className="text-white">
                  {totalRecordsCount !== uniqueStaffCount
                    ? `${totalRecordsCount} (${uniqueStaffCount} Staff)`
                    : totalRecordsCount}
                </strong>
              </span>
            </div>
            <div className="flex items-center space-x-1.5">
              <DollarSign className="w-4 h-4 text-blue-400" />
              <span>Basic Pool: <strong className="text-white">QAR {totalBasic.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong></span>
            </div>
            <div className="flex items-center space-x-1.5">
              <Sparkles className="w-4 h-4 text-emerald-400" />
              <span>Gross Earned: <strong className="text-white">QAR {totalGross.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong></span>
            </div>
            <div className="flex items-center space-x-1.5">
              <Info className="w-4 h-4 text-rose-400" />
              <span>Deductions: <strong className="text-rose-300">QAR {totalDeductions.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong></span>
            </div>
            <div className="flex items-center space-x-1.5 bg-emerald-950/60 border border-emerald-500/30 px-2.5 py-1 rounded-lg">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Net Disbursal: <strong className="text-emerald-300 font-mono text-xs">QAR {totalNet.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span>
            </div>
          </div>

          <div className="flex items-center space-x-2 text-[11px] text-slate-400">
            <span className="bg-blue-900/60 border border-blue-700/60 px-2 py-0.5 rounded text-blue-200 font-semibold font-mono">
              {previewGroups.length} Group(s) • {selectedColIds.length} Cols
            </span>
          </div>
        </div>

        {/* MAIN BODY CONTENT */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">

          {/* SPECIFIED PERIOD & GROUPING CONFIGURATION BAR */}
          <div className="bg-slate-950/80 border border-blue-900/40 rounded-xl p-4 space-y-3.5 text-xs">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center space-x-2">
                <Calendar className="w-4 h-4 text-cyan-400" />
                <span className="font-bold text-white uppercase tracking-wider">
                  1. Specified Period &amp; Breakdown Mode
                </span>
              </div>

              {/* Quick Period Presets */}
              <div className="flex items-center flex-wrap gap-1.5">
                <span className="text-[11px] text-slate-400 mr-1">Quick Period:</span>
                {[
                  { id: 'current' as const, label: `${month.slice(0, 3)} ${year}` },
                  { id: 'last3' as const, label: 'Last 3 Months' },
                  { id: 'last6' as const, label: 'Last 6 Months' },
                  { id: 'ytd' as const, label: `YTD ${year}` },
                  { id: 'fullyear' as const, label: `Full Year ${year}` }
                ].map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPeriodPreset(p.id)}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-blue-950/60 border border-slate-700 hover:border-blue-500/50 text-[11px] font-semibold text-slate-200 transition"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
              {/* Period Mode Toggle */}
              <div className="md:col-span-3">
                <label className="block text-slate-400 font-semibold mb-1">Period Selection</label>
                <div className="grid grid-cols-2 bg-slate-900 border border-slate-700 rounded-lg p-0.5">
                  <button
                    type="button"
                    onClick={() => setPeriodMode('single')}
                    className={`py-1.5 rounded-md font-semibold text-[11px] transition ${
                      periodMode === 'single' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Single Month
                  </button>
                  <button
                    type="button"
                    onClick={() => setPeriodMode('range')}
                    className={`py-1.5 rounded-md font-semibold text-[11px] transition ${
                      periodMode === 'range' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Period Range
                  </button>
                </div>
              </div>

              {/* From Month / Year */}
              <div className={periodMode === 'single' ? 'md:col-span-4' : 'md:col-span-3'}>
                <label className="block text-slate-400 font-semibold mb-1">
                  {periodMode === 'single' ? 'Select Month & Year' : 'From Month / Year'}
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={fromMonth}
                    onChange={e => {
                      setFromMonth(e.target.value);
                      if (periodMode === 'single') setToMonth(e.target.value);
                    }}
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-200 text-xs focus:ring-1 focus:ring-blue-500"
                  >
                    {MONTH_NAMES.map(m => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                  </select>
                  <select
                    value={fromYear}
                    onChange={e => {
                      const yr = Number(e.target.value);
                      setFromYear(yr);
                      if (periodMode === 'single') setToYear(yr);
                    }}
                    className="w-24 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-200 text-xs focus:ring-1 focus:ring-blue-500"
                  >
                    {yearOptions.map(yr => (
                      <option key={yr} value={yr}>{yr}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* To Month / Year (when range mode) */}
              {periodMode === 'range' && (
                <div className="md:col-span-3">
                  <label className="block text-slate-400 font-semibold mb-1">To Month / Year</label>
                  <div className="flex gap-1.5">
                    <select
                      value={toMonth}
                      onChange={e => setToMonth(e.target.value)}
                      className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-200 text-xs focus:ring-1 focus:ring-blue-500"
                    >
                      {MONTH_NAMES.map(m => (
                        <option key={m} value={m}>{m}</option>
                      ))}
                    </select>
                    <select
                      value={toYear}
                      onChange={e => setToYear(Number(e.target.value))}
                      className="w-24 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-200 text-xs focus:ring-1 focus:ring-blue-500"
                    >
                      {yearOptions.map(yr => (
                        <option key={yr} value={yr}>{yr}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Group Report By */}
              <div className={periodMode === 'single' ? 'md:col-span-5' : 'md:col-span-3'}>
                <label className="block text-slate-400 font-semibold mb-1 flex items-center space-x-1">
                  <Layers className="w-3.5 h-3.5 text-blue-400" />
                  <span>Group / Breakdown By</span>
                </label>
                <select
                  value={groupBy}
                  onChange={e => setGroupBy(e.target.value as PayrollReportGroupBy)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-100 font-semibold text-xs focus:ring-1 focus:ring-blue-500"
                >
                  {GROUP_BY_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Multi-Month Row Mode Toggle */}
            {isMultiMonth && (
              <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between flex-wrap gap-2">
                <div className="text-[11px] text-cyan-300 font-medium">
                  Selected Span: <strong className="text-white">{periodsInRange.length} Months</strong> ({periodRangeText})
                </div>
                <div className="flex items-center space-x-2">
                  <span className="text-[11px] text-slate-400">Multi-Month Output:</span>
                  <div className="inline-flex bg-slate-900 border border-slate-700 rounded-lg p-0.5">
                    <button
                      type="button"
                      onClick={() => setAggregationMode('itemized')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                        aggregationMode === 'itemized' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Monthly Itemized Rows
                    </button>
                    <button
                      type="button"
                      onClick={() => setAggregationMode('consolidated')}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                        aggregationMode === 'consolidated' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Consolidated Per Employee
                    </button>
                  </div>
                </div>
              </div>
            )}

            {(groupBy === 'project' || selectedProjects.length > 0) && (
              <div className="pt-2 border-t border-slate-800/80 flex items-center space-x-2 text-[11px] text-amber-200/90">
                <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>
                  Project expenses follow each employee&apos;s historical assignment &amp; project start month — pre-assignment months stay under their prior project.
                </span>
              </div>
            )}
          </div>

          {/* MULTI-DIMENSION FILTERS BAR */}
          <div ref={filtersContainerRef} className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 space-y-3 text-xs">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center space-x-2">
                <Filter className="w-4 h-4 text-blue-400" />
                <span className="font-bold text-slate-200 uppercase tracking-wider">
                  2. Filter by Project, Department, Employee, Category, Location &amp; WPS Bank
                </span>
              </div>
              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="text-[11px] text-amber-300 hover:text-amber-200 font-semibold flex items-center space-x-1 px-2 py-0.5 bg-amber-950/40 border border-amber-500/30 rounded-lg transition"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset Filters ({activeFilterCount})</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Filter 1: Project-wise */}
              <div className="relative">
                <label className="block text-slate-300 font-semibold mb-1 flex items-center justify-between">
                  <span className="flex items-center space-x-1.5">
                    <FolderKanban className="w-3.5 h-3.5 text-blue-400" />
                    <span>Project</span>
                  </span>
                  <span className="text-[10px] font-mono text-blue-400 font-bold">
                    {selectedProjects.length === 0 ? `All (${projectOptions.length})` : `${selectedProjects.length} selected`}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => setOpenDropdown(openDropdown === 'project' ? null : 'project')}
                  className="w-full bg-slate-900 hover:bg-slate-800/80 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-200 text-xs flex items-center justify-between transition"
                >
                  <span className="truncate font-medium">
                    {selectedProjects.length === 0
                      ? `All Projects (${projectOptions.length})`
                      : selectedProjects.length === 1
                        ? selectedProjects[0]
                        : `${selectedProjects.length} Projects Selected`}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 ml-1" />
                </button>

                {openDropdown === 'project' && (
                  <div className="absolute z-50 left-0 top-full mt-1 w-80 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-2.5 space-y-2">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 text-[11px]">
                      <span className="font-bold text-slate-300">Filter by Project</span>
                      <div className="flex items-center space-x-2">
                        <button type="button" onClick={() => setSelectedProjects([...projectOptions])} className="text-blue-400 hover:text-blue-300 font-semibold">Select All</button>
                        <span className="text-slate-600">•</span>
                        <button type="button" onClick={() => setSelectedProjects([])} className="text-slate-400 hover:text-slate-200">Clear (All)</button>
                      </div>
                    </div>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-2 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search project..."
                        value={projectSearchText}
                        onChange={e => setProjectSearchText(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-7 pr-2 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                      {filteredProjectList.map(proj => {
                        const isSelected = selectedProjects.includes(proj);
                        const count = new Set(periodRecords.filter(r => (r.emp.project?.trim() || 'Unassigned Project') === proj).map(r => r.emp.id)).size;
                        const matchedProj = projects.find(
                          p =>
                            (p.name || '').trim().toLowerCase() === proj.trim().toLowerCase() ||
                            (p.code || '').trim().toLowerCase() === proj.trim().toLowerCase()
                        );
                        const startIso = inferProjectStartDateIso(matchedProj);
                        let startTag = '';
                        if (startIso && /^\d{4}-\d{2}/.test(startIso)) {
                          const [sy, sm] = startIso.split('-').map(Number);
                          if (sy && sm >= 1 && sm <= 12) {
                            startTag = `${MONTH_NAMES[sm - 1].slice(0, 3)} ${sy}`;
                          }
                        }
                        return (
                          <button
                            key={proj}
                            type="button"
                            onClick={() => setSelectedProjects(prev => prev.includes(proj) ? prev.filter(x => x !== proj) : [...prev, proj])}
                            className={`w-full flex items-center justify-between p-1.5 rounded-lg text-xs transition text-left ${
                              isSelected ? 'bg-blue-950/70 text-blue-200 border border-blue-800/80' : 'text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            <div className="flex items-center space-x-2 min-w-0 pr-2">
                              <div className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${isSelected ? 'bg-blue-600 border-blue-500 text-white' : 'border-slate-600 bg-slate-800'}`}>
                                {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </div>
                              <span className="truncate">{proj}</span>
                            </div>
                            <div className="flex items-center space-x-1 shrink-0">
                              {startTag && (
                                <span className="text-[9px] text-amber-300/90 bg-amber-950/60 border border-amber-800/60 px-1.5 py-0.5 rounded font-mono">
                                  From {startTag}
                                </span>
                              )}
                              <span className="text-[10px] text-slate-400 bg-slate-800/80 px-1.5 py-0.5 rounded font-mono">{count}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Filter 2: Department-wise */}
              <div className="relative">
                <label className="block text-slate-300 font-semibold mb-1 flex items-center justify-between">
                  <span className="flex items-center space-x-1.5">
                    <Building2 className="w-3.5 h-3.5 text-sky-400" />
                    <span>Department</span>
                  </span>
                  <span className="text-[10px] font-mono text-blue-400 font-bold">
                    {selectedDepts.length === 0 ? `All (${departmentOptions.length})` : `${selectedDepts.length} selected`}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => setOpenDropdown(openDropdown === 'department' ? null : 'department')}
                  className="w-full bg-slate-900 hover:bg-slate-800/80 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-200 text-xs flex items-center justify-between transition"
                >
                  <span className="truncate font-medium">
                    {selectedDepts.length === 0
                      ? `All Departments (${departmentOptions.length})`
                      : selectedDepts.length === 1
                        ? selectedDepts[0]
                        : `${selectedDepts.length} Departments`}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 ml-1" />
                </button>

                {openDropdown === 'department' && (
                  <div className="absolute z-50 left-0 top-full mt-1 w-80 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-2.5 space-y-2">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 text-[11px]">
                      <span className="font-bold text-slate-300">Filter by Department</span>
                      <div className="flex items-center space-x-2">
                        <button type="button" onClick={() => setSelectedDepts([...departmentOptions])} className="text-blue-400 hover:text-blue-300 font-semibold">Select All</button>
                        <span className="text-slate-600">•</span>
                        <button type="button" onClick={() => setSelectedDepts([])} className="text-slate-400 hover:text-slate-200">Clear (All)</button>
                      </div>
                    </div>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-2 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search department..."
                        value={deptSearchText}
                        onChange={e => setDeptSearchText(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-7 pr-2 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                      {filteredDeptList.map(dept => {
                        const isSelected = selectedDepts.includes(dept);
                        const count = new Set(periodRecords.filter(r => (r.emp.department?.trim() || 'Unassigned Department') === dept).map(r => r.emp.id)).size;
                        return (
                          <button
                            key={dept}
                            type="button"
                            onClick={() => setSelectedDepts(prev => prev.includes(dept) ? prev.filter(d => d !== dept) : [...prev, dept])}
                            className={`w-full flex items-center justify-between p-1.5 rounded-lg text-xs transition text-left ${
                              isSelected ? 'bg-blue-950/70 text-blue-200 border border-blue-800/80' : 'text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            <div className="flex items-center space-x-2 min-w-0 pr-2">
                              <div className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${isSelected ? 'bg-blue-600 border-blue-500 text-white' : 'border-slate-600 bg-slate-800'}`}>
                                {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </div>
                              <span className="truncate">{dept}</span>
                            </div>
                            <span className="text-[10px] text-slate-400 bg-slate-800/80 px-1.5 py-0.5 rounded font-mono shrink-0">{count}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Filter 3: Employee-wise Multi-Select */}
              <div className="relative">
                <label className="block text-slate-300 font-semibold mb-1 flex items-center justify-between">
                  <span className="flex items-center space-x-1.5">
                    <Users className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Employee-wise Picker</span>
                  </span>
                  <span className="text-[10px] font-mono text-blue-400 font-bold">
                    {selectedEmployeeIds.length === 0 ? `All (${employeePickerOptions.length})` : `${selectedEmployeeIds.length} picked`}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => setOpenDropdown(openDropdown === 'employee' ? null : 'employee')}
                  className="w-full bg-slate-900 hover:bg-slate-800/80 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-200 text-xs flex items-center justify-between transition"
                >
                  <span className="truncate font-medium">
                    {selectedEmployeeIds.length === 0
                      ? `All Employees (${employeePickerOptions.length})`
                      : `${selectedEmployeeIds.length} Employee(s) Selected`}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 ml-1" />
                </button>

                {openDropdown === 'employee' && (
                  <div className="absolute z-50 left-0 top-full mt-1 w-80 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-2.5 space-y-2">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 text-[11px]">
                      <span className="font-bold text-slate-300">Pick Specific Employees</span>
                      <button type="button" onClick={() => setSelectedEmployeeIds([])} className="text-slate-400 hover:text-slate-200 font-semibold">Clear (All)</button>
                    </div>
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-2 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Search ID, name, project..."
                        value={empPickerSearch}
                        onChange={e => setEmpPickerSearch(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-7 pr-2 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
                      {filteredEmployeePickerList.map(emp => {
                        const isSelected = selectedEmployeeIds.includes(emp.id);
                        return (
                          <button
                            key={emp.id}
                            type="button"
                            onClick={() => setSelectedEmployeeIds(prev => prev.includes(emp.id) ? prev.filter(id => id !== emp.id) : [...prev, emp.id])}
                            className={`w-full flex items-center justify-between p-1.5 rounded-lg text-xs transition text-left ${
                              isSelected ? 'bg-emerald-950/60 text-emerald-200 border border-emerald-800/70' : 'text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            <div className="flex items-center space-x-2 min-w-0 pr-2">
                              <div className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${isSelected ? 'bg-emerald-600 border-emerald-500 text-white' : 'border-slate-600 bg-slate-800'}`}>
                                {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </div>
                              <span className="truncate">
                                <strong className="font-mono text-slate-400">{emp.empNo}</strong> {emp.name}
                              </span>
                            </div>
                            <span className="text-[10px] text-slate-500 truncate max-w-[70px]">{emp.project || emp.department || ''}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Filter 4: Category & Workforce Head */}
              <div className="relative">
                <label className="block text-slate-300 font-semibold mb-1 flex items-center justify-between">
                  <span className="flex items-center space-x-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-purple-400" />
                    <span>Category / Head</span>
                  </span>
                  <span className="text-[10px] font-mono text-blue-400 font-bold">
                    {selectedHeads.length === 3 && selectedRawCategories.length === 0 ? 'All' : 'Filtered'}
                  </span>
                </label>
                <button
                  type="button"
                  onClick={() => setOpenDropdown(openDropdown === 'category' ? null : 'category')}
                  className="w-full bg-slate-900 hover:bg-slate-800/80 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-200 text-xs flex items-center justify-between transition"
                >
                  <span className="truncate font-medium">
                    {selectedHeads.length === 0
                      ? 'None Selected'
                      : selectedHeads.length === 3 && selectedRawCategories.length === 0
                        ? 'All Categories & Heads'
                        : `${selectedHeads.join(', ')}${selectedRawCategories.length ? ` (${selectedRawCategories.length})` : ''}`}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 ml-1" />
                </button>

                {openDropdown === 'category' && (
                  <div className="absolute z-50 right-0 sm:left-0 top-full mt-1 w-72 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-2.5 space-y-2.5">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 text-[11px]">
                      <span className="font-bold text-slate-300">Workforce Heads</span>
                      <div className="flex items-center space-x-2">
                        <button type="button" onClick={() => setSelectedHeads(WORKFORCE_HEADS)} className="text-blue-400 hover:text-blue-300 font-semibold">All</button>
                        <span className="text-slate-600">•</span>
                        <button type="button" onClick={() => setSelectedHeads([])} className="text-slate-400 hover:text-slate-200">Clear</button>
                      </div>
                    </div>
                    <div className="space-y-1">
                      {WORKFORCE_HEADS.map(head => {
                        const isSelected = selectedHeads.includes(head);
                        const count = new Set(periodRecords.filter(r => getEmployeePayrollHead(r.emp) === head).map(r => r.emp.id)).size;
                        return (
                          <button
                            key={head}
                            type="button"
                            onClick={() => setSelectedHeads(prev => prev.includes(head) ? prev.filter(c => c !== head) : [...prev, head])}
                            className={`w-full flex items-center justify-between p-1.5 rounded-lg text-xs transition ${
                              isSelected ? 'bg-blue-950/70 text-blue-200 border border-blue-800/80' : 'text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            <div className="flex items-center space-x-2">
                              <div className={`w-3.5 h-3.5 rounded flex items-center justify-center border ${isSelected ? 'bg-blue-600 border-blue-500 text-white' : 'border-slate-600 bg-slate-800'}`}>
                                {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                              </div>
                              <span className="font-semibold">{head}</span>
                            </div>
                            <span className="text-[10px] text-slate-400 bg-slate-800/80 px-1.5 py-0.5 rounded font-mono">{count}</span>
                          </button>
                        );
                      })}
                    </div>

                    {rawCategoryOptions.length > 0 && (
                      <>
                        <div className="flex items-center justify-between border-t border-slate-800 pt-2 text-[11px]">
                          <span className="font-bold text-slate-400">Exact Employee Category</span>
                          {selectedRawCategories.length > 0 && (
                            <button type="button" onClick={() => setSelectedRawCategories([])} className="text-slate-400 hover:text-slate-200">All</button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {rawCategoryOptions.map(cat => {
                            const active = selectedRawCategories.includes(cat);
                            return (
                              <button
                                key={cat}
                                type="button"
                                onClick={() => setSelectedRawCategories(prev => prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat])}
                                className={`px-2 py-0.5 rounded-md text-[11px] font-medium border transition ${
                                  active ? 'bg-purple-600/30 border-purple-500 text-purple-200' : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                {cat}
                              </button>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Second Filter Row: Work Location, WPS Bank/Routing, Search, Options */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
              {/* Work Location Multi-Select */}
              <div className="relative">
                <label className="block text-slate-400 font-semibold mb-1 flex items-center space-x-1">
                  <MapPin className="w-3.5 h-3.5 text-amber-400" />
                  <span>Work Location</span>
                </label>
                <button
                  type="button"
                  onClick={() => setOpenDropdown(openDropdown === 'location' ? null : 'location')}
                  className="w-full bg-slate-900 hover:bg-slate-800/80 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-200 text-xs flex items-center justify-between transition"
                >
                  <span className="truncate font-medium">
                    {selectedLocations.length === 0
                      ? `All Locations (${locationOptions.length})`
                      : `${selectedLocations.length} Location(s)`}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0 ml-1" />
                </button>
                {openDropdown === 'location' && (
                  <div className="absolute z-50 left-0 top-full mt-1 w-72 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl p-2.5 space-y-2">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-1.5 text-[11px]">
                      <span className="font-bold text-slate-300">Work Locations</span>
                      <button type="button" onClick={() => setSelectedLocations([])} className="text-slate-400 hover:text-slate-200">Clear (All)</button>
                    </div>
                    <div className="max-h-44 overflow-y-auto space-y-1">
                      {locationOptions.length === 0 ? (
                        <div className="text-slate-500 text-center py-2">No location metadata</div>
                      ) : locationOptions.map(loc => {
                        const isSelected = selectedLocations.includes(loc);
                        return (
                          <button
                            key={loc}
                            type="button"
                            onClick={() => setSelectedLocations(prev => prev.includes(loc) ? prev.filter(x => x !== loc) : [...prev, loc])}
                            className={`w-full flex items-center space-x-2 p-1.5 rounded-lg text-xs text-left ${
                              isSelected ? 'bg-amber-950/60 text-amber-200 border border-amber-800/70' : 'text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            <div className={`w-3.5 h-3.5 rounded flex items-center justify-center border shrink-0 ${isSelected ? 'bg-amber-600 border-amber-500 text-white' : 'border-slate-600 bg-slate-800'}`}>
                              {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                            </div>
                            <span className="truncate">{loc}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* WPS Routing & Bank */}
              <div>
                <label className="block text-slate-400 font-semibold mb-1 flex items-center space-x-1">
                  <Landmark className="w-3.5 h-3.5 text-emerald-400" />
                  <span>WPS Routing / Bank</span>
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={wpsRoutingFilter}
                    onChange={e => setWpsRoutingFilter(e.target.value as WpsRoutingFilter)}
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-slate-200 text-xs focus:ring-1 focus:ring-blue-500"
                  >
                    <option value="all">All (WPS &amp; Cash)</option>
                    <option value="wps">WPS Direct (IBAN)</option>
                    <option value="cash">Cash Disbursal</option>
                  </select>
                  {bankOptions.length > 0 && (
                    <select
                      value={selectedBank}
                      onChange={e => setSelectedBank(e.target.value)}
                      className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2 py-2 text-slate-200 text-xs focus:ring-1 focus:ring-blue-500"
                    >
                      <option value="all">All Banks</option>
                      {bankOptions.map(b => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* Quick Text Search */}
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Quick Search</label>
                <div className="relative">
                  <input
                    type="text"
                    value={searchFilter}
                    onChange={e => setSearchFilter(e.target.value)}
                    placeholder="Name, Emp No, QID, Role..."
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-200 text-xs focus:ring-1 focus:ring-blue-500 placeholder-slate-500"
                  />
                  {searchFilter && (
                    <button
                      type="button"
                      onClick={() => setSearchFilter('')}
                      className="absolute right-2 top-2 text-slate-400 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Footer Checkboxes */}
              <div className="flex flex-col justify-center space-y-1.5 pt-2">
                <label className="flex items-center space-x-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeSignatures}
                    onChange={e => setIncludeSignatures(e.target.checked)}
                    className="rounded border-slate-700 text-blue-600 focus:ring-blue-500"
                  />
                  <span>Signatures Sign-off Block</span>
                </label>
                <label className="flex items-center space-x-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeWpsFooter}
                    onChange={e => setIncludeWpsFooter(e.target.checked)}
                    className="rounded border-slate-700 text-blue-600 focus:ring-blue-500"
                  />
                  <span>WPS QCB Compliance Footer</span>
                </label>
              </div>
            </div>
          </div>

          {/* PRESET BUTTONS */}
          <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center space-x-2">
                <Layers className="w-4 h-4 text-blue-400" />
                <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                  3. Report Column Presets
                </span>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => applyPreset('comprehensive')}
                  className="text-xs text-emerald-300 hover:text-emerald-200 font-semibold px-2.5 py-1 bg-emerald-950/50 border border-emerald-500/40 rounded-lg hover:bg-emerald-900/50 transition"
                >
                  Default Heads
                </button>
                <button
                  type="button"
                  onClick={selectAll}
                  className="text-xs text-blue-400 hover:text-blue-300 font-semibold px-2 py-1 bg-slate-900 border border-slate-700 rounded-lg hover:bg-slate-800 transition"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={deselectAll}
                  className="text-xs text-slate-400 hover:text-slate-300 font-semibold px-2 py-1 bg-slate-900 border border-slate-700 rounded-lg hover:bg-slate-800 transition"
                >
                  Minimal
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => applyPreset('comprehensive')}
                className="bg-slate-900 hover:bg-slate-800 border border-blue-500/40 hover:border-blue-500 p-2.5 rounded-xl text-left transition group shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-300 group-hover:text-blue-200">Comprehensive 3-Part</span>
                  <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                </div>
                <p className="text-[10px] text-slate-400 mt-1 leading-snug">Structure + Attendance Earned + Deductions + Net Pay</p>
              </button>

              <button
                type="button"
                onClick={() => applyPreset('wps')}
                className="bg-slate-900 hover:bg-slate-800 border border-emerald-500/30 hover:border-emerald-500 p-2.5 rounded-xl text-left transition group shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-300 group-hover:text-emerald-200">WPS Bank Register</span>
                  <Building2 className="w-3.5 h-3.5 text-emerald-400" />
                </div>
                <p className="text-[10px] text-slate-400 mt-1 leading-snug">QID, IBAN, Basic, Allowances &amp; Net for QCB file</p>
              </button>

              <button
                type="button"
                onClick={() => applyPreset('contract_vs_actual')}
                className="bg-slate-900 hover:bg-slate-800 border border-amber-500/30 hover:border-amber-500 p-2.5 rounded-xl text-left transition group shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-300 group-hover:text-amber-200">Contract vs Actuals</span>
                  <DollarSign className="w-3.5 h-3.5 text-amber-400" />
                </div>
                <p className="text-[10px] text-slate-400 mt-1 leading-snug">Fixed contracted salary compared to actual gross &amp; net</p>
              </button>

              <button
                type="button"
                onClick={() => applyPreset('condensed')}
                className="bg-slate-900 hover:bg-slate-800 border border-purple-500/30 hover:border-purple-500 p-2.5 rounded-xl text-left transition group shadow-sm"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-purple-300 group-hover:text-purple-200">Executive Summary</span>
                  <FileText className="w-3.5 h-3.5 text-purple-400" />
                </div>
                <p className="text-[10px] text-slate-400 mt-1 leading-snug">Compact view with Project, Dept, Gross, Ded &amp; Net</p>
              </button>
            </div>
          </div>

          {/* TAB 1: COLUMN CONFIGURATION GRID */}
          {activeTab === 'columns' && (
            <div className="space-y-4">
              {/* CATEGORY 1: EMPLOYEE IDENTIFICATION */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4">
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-2 mb-3">
                  <div className="flex items-center space-x-2">
                    <UserCheck className="w-4 h-4 text-blue-400" />
                    <div>
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider">Employee Identification &amp; Dimensions</h3>
                      <span className="text-[10px] text-blue-400/80">Pay Period, Project, Department, Location, Category, Bank &amp; IBAN</span>
                    </div>
                  </div>
                  <button type="button" onClick={() => toggleCategoryCols('employee')} className="text-[11px] text-blue-400 hover:text-blue-300 font-semibold">Toggle Category</button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                  {employeeCols.map(col => {
                    const isSelected = selectedColIds.includes(col.id);
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => toggleColumn(col.id)}
                        className={`flex items-center space-x-2 p-2 rounded-lg text-xs font-medium border text-left transition ${
                          isSelected ? 'bg-blue-950/60 border-blue-500/50 text-blue-200' : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        {isSelected ? <CheckSquare className="w-3.5 h-3.5 text-blue-400 shrink-0" /> : <Square className="w-3.5 h-3.5 text-slate-600 shrink-0" />}
                        <span className="truncate">{col.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* CATEGORY 2: CONTRACT SALARY STRUCTURE */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4">
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-2 mb-3">
                  <div className="flex items-center space-x-2">
                    <DollarSign className="w-4 h-4 text-emerald-400" />
                    <div>
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider">Part 1: Contract Salary Structure (Fixed Allowances)</h3>
                      <span className="text-[10px] text-emerald-400/80">Fixed contracted breakdown according to QID &amp; Ministry of Labour contract</span>
                    </div>
                  </div>
                  <button type="button" onClick={() => toggleCategoryCols('contract')} className="text-[11px] text-emerald-400 hover:text-emerald-300 font-semibold">Toggle Category</button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                  {contractCols.map(col => {
                    const isSelected = selectedColIds.includes(col.id);
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => toggleColumn(col.id)}
                        className={`flex items-center space-x-2 p-2 rounded-lg text-xs font-medium border text-left transition ${
                          isSelected ? 'bg-emerald-950/50 border-emerald-500/50 text-emerald-200' : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        {isSelected ? <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> : <Square className="w-3.5 h-3.5 text-slate-600 shrink-0" />}
                        <span className="truncate">{col.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* CATEGORY 3: ATTENDANCE & EARNINGS */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4">
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-2 mb-3">
                  <div className="flex items-center space-x-2">
                    <Calendar className="w-4 h-4 text-amber-400" />
                    <div>
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider">Part 2: Attendance &amp; Actual Earnings</h3>
                      <span className="text-[10px] text-amber-400/80">Present days, unpaid leaves, regular/Friday overtime hours &amp; total gross earned</span>
                    </div>
                  </div>
                  <button type="button" onClick={() => toggleCategoryCols('earnings')} className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold">Toggle Category</button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
                  {earningsCols.map(col => {
                    const isSelected = selectedColIds.includes(col.id);
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => toggleColumn(col.id)}
                        className={`flex items-center space-x-2 p-2 rounded-lg text-xs font-medium border text-left transition ${
                          isSelected ? 'bg-amber-950/50 border-amber-500/50 text-amber-200' : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        {isSelected ? <CheckSquare className="w-3.5 h-3.5 text-amber-400 shrink-0" /> : <Square className="w-3.5 h-3.5 text-slate-600 shrink-0" />}
                        <span className="truncate">{col.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* CATEGORY 4: DEDUCTIONS & NET PAY */}
              <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-4">
                <div className="flex items-center justify-between border-b border-slate-800/80 pb-2 mb-3">
                  <div className="flex items-center space-x-2">
                    <ShieldCheck className="w-4 h-4 text-rose-400" />
                    <div>
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider">Part 3: Deductions &amp; Net Disbursal</h3>
                      <span className="text-[10px] text-rose-400/80">Unpaid days deductions, advance/loan recoveries, net payable &amp; WPS routing</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      toggleCategoryCols('deductions');
                      toggleCategoryCols('summary');
                    }}
                    className="text-[11px] text-rose-400 hover:text-rose-300 font-semibold"
                  >
                    Toggle Category
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                  {[...deductionCols, ...summaryCols].map(col => {
                    const isSelected = selectedColIds.includes(col.id);
                    return (
                      <button
                        key={col.id}
                        type="button"
                        onClick={() => toggleColumn(col.id)}
                        className={`flex items-center space-x-2 p-2 rounded-lg text-xs font-medium border text-left transition ${
                          isSelected ? 'bg-rose-950/50 border-rose-500/50 text-rose-200' : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:border-slate-700'
                        }`}
                      >
                        {isSelected ? <CheckSquare className="w-3.5 h-3.5 text-rose-400 shrink-0" /> : <Square className="w-3.5 h-3.5 text-slate-600 shrink-0" />}
                        <span className="truncate">{col.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: LIVE GROUPED TABLE PREVIEW */}
          {activeTab === 'preview' && (
            <div className="space-y-3">
              <div className="bg-white text-slate-900 rounded-xl p-3.5 border border-slate-300 flex items-center justify-between flex-wrap gap-3 shadow-sm">
                <div className="flex items-center space-x-3">
                  <CompanyLogo size={46} shape="circle" />
                  <div>
                    <h4 className="text-xs font-black text-blue-900 uppercase tracking-tight">{company.name}</h4>
                    <p className="text-[10px] text-slate-600 font-medium">
                      CR NUMBER: {company.crNumber || ''} · , Doha
                    </p>
                  </div>
                </div>
                <div className="text-center">
                  <div className="text-xs font-black text-blue-800 uppercase tracking-wide">
                    PAYROLL STATEMENT: {periodTitle}
                  </div>
                  <div className="text-[10px] text-blue-600 font-semibold">{periodRangeText}</div>
                  <div className="text-[10px] text-slate-500">{filterSummary}</div>
                </div>
                <div className="text-right text-[10px] text-slate-600 font-semibold">
                  <div>{finalRecords.length} Rows · {activeColumns.length} Columns</div>
                  <div className="text-emerald-700 font-bold">Total Disbursal: QAR {totalNet.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl overflow-x-auto max-h-[28rem]">
                {finalRecords.length === 0 ? (
                  <div className="p-8 text-center text-slate-400 text-xs">
                    No payroll records match the selected period and filter criteria.
                  </div>
                ) : (
                  <table className="w-full text-xs text-left border-collapse min-w-[700px]">
                    <thead>
                      <tr className="bg-blue-900 text-blue-100 border-b border-blue-700 sticky top-0 z-10">
                        {activeColumns.map(col => (
                          <th
                            key={col.id}
                            className={`p-2.5 font-bold whitespace-nowrap ${
                              col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                            }`}
                          >
                            {col.label}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {(() => {
                        let renderedDataRows = 0;
                        const MAX_PREVIEW_ROWS = 60;
                        let globalRowIdx = 0;
                        const isConsol = effectiveAggMode === 'consolidated' || finalRecords.some(r => (r.monthsCount || 1) > 1);
                        const hasOverallMultiMonth = !isConsol && previewMonthlyBuckets.length > 1;

                        const renderSummaryCells = (
                          tag: string,
                          detail: string,
                          totalsMap: Record<string, number>,
                          variant: 'month' | 'group' | 'grand'
                        ) => {
                          const firstNumColIdx = activeColumns.findIndex(c => c.isNumeric && c.id !== 'sno');
                          const detailColIdx = firstNumColIdx > 1 ? 1 : -1;
                          return activeColumns.map((col, cIdx) => {
                            if (cIdx === 0 && (!col.isNumeric || col.id === 'sno')) {
                              return (
                                <td
                                  key={col.id}
                                  className={`p-2 whitespace-nowrap ${detailColIdx === -1 ? 'text-left' : 'text-center'} ${
                                    variant === 'grand' ? 'text-white' : variant === 'group' ? 'text-blue-300' : 'text-slate-300'
                                  }`}
                                >
                                  {detailColIdx === -1 ? `${tag}: ${detail}` : tag}
                                </td>
                              );
                            }
                            if (cIdx === detailColIdx) {
                              return (
                                <td
                                  key={col.id}
                                  className={`p-2 whitespace-nowrap ${
                                    variant === 'grand' ? 'text-white' : variant === 'group' ? 'text-blue-200' : 'text-slate-200'
                                  }`}
                                >
                                  {detail}
                                </td>
                              );
                            }
                            if (col.isNumeric && col.id !== 'sno') {
                              const totVal = totalsMap[col.id] || 0;
                              const totStr = (col.id.includes('Days') || col.id.includes('Hours')) ? totVal.toString() : totVal.toFixed(2);
                              const colorCls =
                                variant === 'grand'
                                  ? (col.id === 'netSalary' ? 'text-amber-300' : 'text-white')
                                  : (col.id === 'netSalary' ? 'text-emerald-300' : col.id === 'totalDeductions' ? 'text-rose-300' : variant === 'group' ? 'text-blue-200' : 'text-slate-200');
                              return (
                                <td key={col.id} className={`p-2 text-right font-mono whitespace-nowrap ${colorCls}`}>
                                  {totStr}
                                </td>
                              );
                            }
                            return <td key={col.id} className="p-2" />;
                          });
                        };

                        const renderDataRow = (row: ProcessedPayrollExportRow) => {
                          const curIdx = globalRowIdx++;
                          const recMonth = row.periodMonth || firstPeriod.month;
                          const recYear = row.periodYear || firstPeriod.year;
                          return (
                            <tr key={`${row.emp.id}_${recMonth}_${recYear}_${curIdx}`} className="hover:bg-slate-900/50 transition">
                              {activeColumns.map(col => {
                                const val = col.getValue(row, curIdx, recMonth, recYear);
                                let text = String(val ?? '');
                                if (col.isNumeric && typeof val === 'number') {
                                  text = (col.id === 'sno' || col.id.includes('Days') || col.id.includes('Hours'))
                                    ? val.toString()
                                    : val.toFixed(2);
                                }
                                return (
                                  <td
                                    key={col.id}
                                    className={`p-2 text-slate-200 whitespace-nowrap ${
                                      col.align === 'right' ? 'text-right font-mono' : col.align === 'center' ? 'text-center' : 'text-left'
                                    } ${col.id === 'netSalary' ? 'text-emerald-400 font-bold bg-emerald-950/20' : ''}`}
                                  >
                                    {text}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        };

                        return (
                          <>
                            {previewGroups.map(group => {
                              const bannerColor =
                                group.accent === 'purple' ? 'bg-purple-950/60 text-purple-200 border-purple-700/50'
                                : group.accent === 'sky' ? 'bg-sky-950/60 text-sky-200 border-sky-700/50'
                                : group.accent === 'amber' ? 'bg-amber-950/60 text-amber-200 border-amber-700/50'
                                : group.accent === 'emerald' ? 'bg-emerald-950/60 text-emerald-200 border-emerald-700/50'
                                : 'bg-blue-950/60 text-blue-200 border-blue-700/50';

                              const groupMonthBuckets = !isConsol
                                ? partitionRecordsByMonth(group.records, activeColumns, firstPeriod.month, firstPeriod.year)
                                : [];
                              const splitByMonthInsideGroup =
                                groupBy !== 'period' && !isConsol && groupMonthBuckets.length > 1;

                              return (
                                <React.Fragment key={group.key}>
                                  {groupBy !== 'none' && (
                                    <tr className={`border-y ${bannerColor}`}>
                                      <td colSpan={activeColumns.length} className="px-3 py-2 font-bold text-[11px] uppercase tracking-wide">
                                        {group.title} — ({group.employeeCount} {group.employeeCount !== group.uniqueEmployeeCount ? `Entries · ${group.uniqueEmployeeCount} Staff` : 'Personnel'})
                                      </td>
                                    </tr>
                                  )}

                                  {splitByMonthInsideGroup ? (
                                    groupMonthBuckets.map(mBucket => {
                                      const remainingBudget = Math.max(0, MAX_PREVIEW_ROWS - renderedDataRows);
                                      const rowsToShow = mBucket.records.slice(0, remainingBudget);
                                      renderedDataRows += rowsToShow.length;
                                      return (
                                        <React.Fragment key={`${group.key}_${mBucket.periodKey}`}>
                                          {rowsToShow.map(renderDataRow)}
                                          <tr className="bg-slate-900/90 border-y border-slate-700/80 font-semibold text-[11px]">
                                            {renderSummaryCells(
                                              'MONTH SUB',
                                              `${mBucket.label} Sub-Total (${mBucket.employeeCount})`,
                                              mBucket.totals,
                                              'month'
                                            )}
                                          </tr>
                                        </React.Fragment>
                                      );
                                    })
                                  ) : (
                                    (() => {
                                      const orderedRecords = hasOverallMultiMonth && groupMonthBuckets.length > 0
                                        ? groupMonthBuckets.flatMap(b => b.records)
                                        : group.records;
                                      const remainingBudget = Math.max(0, MAX_PREVIEW_ROWS - renderedDataRows);
                                      const rowsToShow = orderedRecords.slice(0, remainingBudget);
                                      renderedDataRows += rowsToShow.length;
                                      return rowsToShow.map(renderDataRow);
                                    })()
                                  )}

                                  {groupBy !== 'none' && (
                                    <tr className="bg-blue-950/40 border-y border-blue-800/50 font-bold">
                                      {renderSummaryCells(
                                        'SUB-TOTAL',
                                        `${group.key} (${group.employeeCount})`,
                                        group.totals,
                                        'group'
                                      )}
                                    </tr>
                                  )}
                                </React.Fragment>
                              );
                            })}

                            {hasOverallMultiMonth && groupBy !== 'period' && groupBy !== 'none' && previewMonthlyBuckets.length > 1 && (
                              <>
                                <tr className="bg-sky-950/70 text-sky-200 border-y border-sky-700/60">
                                  <td colSpan={activeColumns.length} className="px-3 py-2 font-bold text-[11px] uppercase tracking-wide">
                                    MONTHLY TOTALS SUMMARY — ({previewMonthlyBuckets.length} Months)
                                  </td>
                                </tr>
                                {previewMonthlyBuckets.map(mBucket => (
                                  <tr key={`summary_${mBucket.periodKey}`} className="bg-sky-950/30 border-y border-sky-800/40 font-bold">
                                    {renderSummaryCells(
                                      'MONTH TOTAL',
                                      `${mBucket.label} Total (${mBucket.employeeCount} Staff)`,
                                      mBucket.totals,
                                      'month'
                                    )}
                                  </tr>
                                ))}
                              </>
                            )}

                            <tr className="bg-blue-900/90 border-t-2 border-blue-500 font-black text-xs sticky bottom-0 z-10">
                              {renderSummaryCells(
                                'GRAND TOTAL',
                                `Total: ${totalRecordsCount !== uniqueStaffCount ? `${totalRecordsCount} Entries (${uniqueStaffCount} Staff)` : `${totalRecordsCount} Staff`}`,
                                previewGrandTotals,
                                'grand'
                              )}
                            </tr>
                          </>
                        );
                      })()}
                    </tbody>
                  </table>
                )}
              </div>
              {finalRecords.length > 60 && (
                <p className="text-[11px] text-slate-500 text-center">
                  Showing first 60 rows across {previewGroups.length} group(s). Full {finalRecords.length}-row register will be exported to Excel / PDF / Print.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Print / Feedback Banner */}
        {printStatus && (
          <div className={`px-6 py-2.5 text-xs font-semibold flex items-center justify-between border-t transition-all ${
            printStatus.type === 'success' ? 'bg-emerald-950/90 border-emerald-800/80 text-emerald-300' :
            printStatus.type === 'warning' ? 'bg-amber-950/90 border-amber-800/80 text-amber-300' :
            'bg-blue-950/90 border-blue-800/80 text-blue-200'
          }`}>
            <div className="flex items-center space-x-2">
              <CheckCircle2 className={`w-4 h-4 shrink-0 ${
                printStatus.type === 'success' ? 'text-emerald-400' :
                printStatus.type === 'warning' ? 'text-amber-400' :
                'text-blue-400'
              }`} />
              <span>{printStatus.message}</span>
            </div>
            <button onClick={() => setPrintStatus(null)} className="text-slate-400 hover:text-white ml-3 p-1 rounded hover:bg-slate-800/50">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* MODAL FOOTER ACTIONS */}
        <div className="bg-slate-950 px-6 py-4 border-t border-slate-800 flex items-center justify-between flex-wrap gap-3 shrink-0">
          <div className="text-xs text-slate-400">
            <span>
              Ready to export <strong className="text-white">{finalRecords.length}</strong> row(s) across{' '}
              <strong className="text-blue-300">{previewGroups.length}</strong> group(s) ({periodTitle})
            </span>
          </div>

          <div className="flex items-center space-x-2.5 flex-wrap gap-y-2">
            <button
              type="button"
              onClick={onClose}
              className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl text-xs font-semibold transition"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={() => {
                if (finalRecords.length === 0) {
                  setPrintStatus({ message: 'No matching payroll records to print.', type: 'warning' });
                  return;
                }
                setIsPrinting(true);
                setPrintStatus({ message: 'Initiating grouped print report...', type: 'info' });
                try {
                  openCustomMonthlyPayrollPrintWindow(
                    finalRecords,
                    company,
                    firstPeriod.month,
                    firstPeriod.year,
                    selectedColIds,
                    exportOptions
                  );
                  setPrintStatus({
                    message: 'Print dialog initiated for your specified period & grouping.',
                    type: 'success'
                  });
                } catch (err) {
                  console.warn('Error during print report:', err);
                  exportCustomMonthlyPayrollToPDF(finalRecords, company, firstPeriod.month, firstPeriod.year, exportOptions);
                  setPrintStatus({ message: 'Downloaded printable Master Payroll PDF!', type: 'success' });
                } finally {
                  setIsPrinting(false);
                  setTimeout(() => setPrintStatus(null), 6000);
                }
              }}
              disabled={isPrinting || finalRecords.length === 0}
              className="bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow disabled:opacity-50"
            >
              <Printer className={`w-4 h-4 text-blue-400 ${isPrinting ? 'animate-spin' : ''}`} />
              <span>{isPrinting ? 'Preparing Print...' : 'Print Report'}</span>
            </button>

            <button
              type="button"
              disabled={finalRecords.length === 0}
              onClick={() => exportCustomMonthlyPayrollToExcel(finalRecords, company, firstPeriod.month, firstPeriod.year, selectedColIds, exportOptions)}
              className="group bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow hover:shadow-emerald-500/20"
            >
              <ExcelDownloadIcon size={20} className="drop-shadow-sm" />
              <span>Export Excel (.xlsx)</span>
            </button>

            <button
              type="button"
              disabled={finalRecords.length === 0}
              onClick={() => exportCustomMonthlyPayrollToPDF(finalRecords, company, firstPeriod.month, firstPeriod.year, exportOptions)}
              className="group bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow-lg shadow-rose-600/20"
            >
              <PdfDownloadIcon size={20} className="drop-shadow-sm" />
              <span>Download PDF</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
