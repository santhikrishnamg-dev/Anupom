import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useHR } from '../context/HRContext';
import { CompanyLogo, COMPANY_LOGO_URL, COMPANY_LOGO_DATA_URL } from './CompanyLogo';
import { openMasterReportPrintWindow, downloadMasterReportHTML } from '../utils/masterReportGenerator';
import { calculateEmployeePayrollRecord } from '../utils/payrollCalculator';
import { 
  FileText, 
  Users, 
  Calculator, 
  Building2, 
  Briefcase, 
  Download, 
  Printer, 
  Filter, 
  Search, 
  Calendar, 
  AlertTriangle, 
  CheckCircle2, 
  Clock, 
  ShieldCheck, 
  DollarSign,
  PieChart,
  BarChart3,
  Layers,
  ChevronRight,
  TrendingDown,
  TrendingUp,
  UserMinus,
  UserCheck,
  Percent,
  Award,
  Lock,
  Sliders,
  RefreshCw,
  LayoutGrid
} from 'lucide-react';
import { 
  ResponsiveContainer, 
  LineChart, 
  Line, 
  AreaChart, 
  Area, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip as RechartsTooltip, 
  Legend 
} from 'recharts';
import { Employee, EmployeeCategory, EmployeeDocument } from '../types';
import { getEmployeeCategory, getCategoryStyle } from '../utils/categoryUtils';
import { calculateEmployeeLeavePayrollImpact } from '../utils/leavePayrollSync';
import { withEffectiveProjectForPeriod } from '../utils/careerHistoryUtils';
import { computeLiveAttritionReport } from '../utils/dashboardMetricsUtils';
import {
  daysInCalendarMonth,
  escapeHtml,
  getQatarDateTimeParts,
  getQatarTodayISO,
  parseISODateParts,
  sanitizeCsvCell
} from '../utils/qatarDateMoney';
import { CTCReportView } from './CTCReportView';
import { MonthlyPayrollReportModal } from './MonthlyPayrollReportModal';
import { ExcelDownloadIcon, PdfDownloadIcon } from './FileDownloadIcons';
import {
  ALL_PAYROLL_COLUMNS,
  exportCustomMonthlyPayrollToExcel,
  exportCustomMonthlyPayrollToPDF,
  ProcessedPayrollExportRow
} from '../utils/monthlyPayrollExporter';
import {
  ACCOUNTING_COMPANY_SYNCED_EVENT,
  ACCOUNTING_OPERATIONS_SYNCED_EVENT,
  ACCOUNTING_PAYROLL_SYNCED_EVENT,
  AccActor,
} from '../services/accounting';
import {
  createEmptyAccountingSnapshot,
  fetchLiveReportingAccountingSnapshot,
  LiveAccountingReportingSnapshot,
  LiveHRReportingSnapshot,
} from '../services/reports/misAndCustomReportService';
import { CustomReportDatasetId } from '../services/reports/customReportBuilderService';
import { MonthlyMisReportTab } from './reports/MonthlyMisReportTab';
import { CustomReportBuilderTab } from './reports/CustomReportBuilderTab';
import { AllModulesReportHubTab, BuiltInReportRouteTab } from './reports/AllModulesReportHubTab';
import { HrmisExecutiveManpowerReportTab } from './reports/HrmisExecutiveManpowerReportTab';

export interface ReportsViewProps {
  initialTab?: BuiltInReportRouteTab;
}

export const ReportsView: React.FC<ReportsViewProps> = ({ initialTab }) => {
  const { 
    company,
    employees, 
    documents, 
    departments, 
    designations, 
    employeeCategories,
    payrollAdjustments = {}, 
    payrollApprovals = {},
    loans = [],
    employeeHistory = [],
    employeeChangeLogs = [],
    projects = [],
    projectRevenues = [],
    dailyProgressReports = [],
    attendanceRecords = [],
    leaveRequests = [],
    leaveSalarySettlements = [],
    separationRequests = [],
    finalSettlements = [],
    purchaseRequests = [],
    purchaseOrders = [],
    vendors = [],
    inventoryItems = [],
    itemIssuances = [],
    assets = [],
    fleetServiceRecords = [],
    fleetMaintenanceRecords = [],
    fleetPartReplacements = [],
    fleetAccidentCases = [],
    fleetFines = [],
    fleetFuelEntries = [],
    recruitmentCandidates = [],
    jobPostings = [],
    appraisalRequests = [],
    pettyCashStatements = [],
    visaRequisitions = [],
    approvalWorkflowConfigs = [],
    getExpiringDocuments,
    currentRole,
    currentUser,
    canViewSalary,
    canUserViewModule,
    getTotalEOSBLiability,
    calculateEOSBLiability
  } = useHR();

  const canViewFinancial = canViewSalary(currentRole, currentUser);
  const canAccessAccounting = canUserViewModule('accounting', currentUser, currentRole);

  // Selected Report Selection Tab
  const [reportTab, setReportTab] = useState<BuiltInReportRouteTab>(() => initialTab || 'all-modules');
  const [customBuilderDatasetId, setCustomBuilderDatasetId] = useState<CustomReportDatasetId | undefined>(undefined);

  useEffect(() => {
    if (initialTab) {
      setReportTab(initialTab);
    }
  }, [initialTab]);

  // Live Accounting Firestore Snapshot + Auto-Sync Listener
  const [accSnapshot, setAccSnapshot] = useState<LiveAccountingReportingSnapshot>(() =>
    createEmptyAccountingSnapshot()
  );
  const [isSyncingAcc, setIsSyncingAcc] = useState<boolean>(false);

  const refreshLiveAccounting = useCallback(async () => {
    setIsSyncingAcc(true);
    try {
      const snap = await fetchLiveReportingAccountingSnapshot(company);
      setAccSnapshot(snap);
    } finally {
      setIsSyncingAcc(false);
    }
  }, [company]);

  useEffect(() => {
    refreshLiveAccounting();
  }, [refreshLiveAccounting]);

  useEffect(() => {
    const handler = () => {
      refreshLiveAccounting();
    };
    window.addEventListener(ACCOUNTING_PAYROLL_SYNCED_EVENT, handler);
    window.addEventListener(ACCOUNTING_OPERATIONS_SYNCED_EVENT, handler);
    window.addEventListener(ACCOUNTING_COMPANY_SYNCED_EVENT, handler);
    return () => {
      window.removeEventListener(ACCOUNTING_PAYROLL_SYNCED_EVENT, handler);
      window.removeEventListener(ACCOUNTING_OPERATIONS_SYNCED_EVENT, handler);
      window.removeEventListener(ACCOUNTING_COMPANY_SYNCED_EVENT, handler);
    };
  }, [refreshLiveAccounting]);

  const hrSnapshot: LiveHRReportingSnapshot = useMemo(() => ({
    company,
    employees,
    departments,
    projects,
    projectRevenues,
    dailyProgressReports,
    documents,
    leaveRequests,
    leaveSalarySettlements,
    attendanceRecords,
    separationRequests,
    finalSettlements,
    loans,
    payrollAdjustments,
    payrollApprovals,
    employeeHistory,
    employeeChangeLogs,
    purchaseRequests,
    purchaseOrders,
    vendors,
    inventoryItems,
    itemIssuances,
    assets,
    fleetServiceRecords,
    fleetMaintenanceRecords,
    fleetPartReplacements,
    fleetAccidentCases,
    fleetFines,
    fleetFuelEntries,
    recruitmentCandidates,
    jobPostings,
    appraisalRequests,
    pettyCashStatements,
    visaRequisitions,
    getExpiringDocuments,
  }), [
    company,
    employees,
    departments,
    projects,
    projectRevenues,
    dailyProgressReports,
    documents,
    leaveRequests,
    leaveSalarySettlements,
    attendanceRecords,
    separationRequests,
    finalSettlements,
    loans,
    payrollAdjustments,
    payrollApprovals,
    employeeHistory,
    employeeChangeLogs,
    purchaseRequests,
    purchaseOrders,
    vendors,
    inventoryItems,
    itemIssuances,
    assets,
    fleetServiceRecords,
    fleetMaintenanceRecords,
    fleetPartReplacements,
    fleetAccidentCases,
    fleetFines,
    fleetFuelEntries,
    recruitmentCandidates,
    jobPostings,
    appraisalRequests,
    pettyCashStatements,
    visaRequisitions,
    getExpiringDocuments,
  ]);

  const reportActor: AccActor = useMemo(() => ({
    userId: currentUser?.id || 'system',
    empNo: currentUser?.empNo || 'ADMIN',
    userName: currentUser?.name || currentRole || 'System User',
    role: currentRole || 'Admin',
  }), [currentUser, currentRole]);

  const handleOpenCustomBuilderWithDataset = useCallback((dsId: CustomReportDatasetId) => {
    setCustomBuilderDatasetId(dsId);
    setReportTab('custom');
  }, []);

  // Attrition Report Filters
  const [attritionDeptFilter, setAttritionDeptFilter] = useState<string>('All');
  const [attritionTypeFilter, setAttritionTypeFilter] = useState<string>('All');
  const [attritionSearch, setAttritionSearch] = useState<string>('');

  // Employee Report Filters
  const [empViewType, setEmpViewType] = useState<'category' | 'department' | 'designation' | 'all'>('category');
  const [empDeptFilter, setEmpDeptFilter] = useState<string>('All');
  const [empDesignationFilter, setEmpDesignationFilter] = useState<string>('All');
  const [empStatusFilter, setEmpStatusFilter] = useState<string>('All');
  const [empSearch, setEmpSearch] = useState<string>('');

  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const qatarTodayParts = useMemo(
    () => parseISODateParts(getQatarTodayISO()) || { year: 2026, month: 8, day: 15 },
    []
  );

  // Payroll Report Filters
  const [payrollMonth, setPayrollMonth] = useState<string>(() => months[(qatarTodayParts.month || 1) - 1] || 'August');
  const [payrollYear, setPayrollYear] = useState<number>(() => qatarTodayParts.year || 2026);
  const [payrollDeptFilter, setPayrollDeptFilter] = useState<string>('All');
  const [isMasterReportModalOpen, setIsMasterReportModalOpen] = useState<boolean>(false);

  // Documents Report Filters
  const [docTypeFilter, setDocTypeFilter] = useState<string>('All');
  const [docExpiryWindow, setDocExpiryWindow] = useState<string>('all'); // 'all' | 'expired' | '30' | '60' | '90'
  const [docDeptFilter, setDocDeptFilter] = useState<string>('All');

  const daysInMonth = (m: string, y: number) => {
    const idx = months.indexOf(m);
    return daysInCalendarMonth(y, idx >= 0 ? idx + 1 : 1);
  };

  // Helper for payroll record calculation (unified with Salary Ledger & locked snapshots)
  const getEmpPayroll = (emp: Employee, month: string, year: number) => {
    const approval = payrollApprovals?.[`${month}_${year}`];
    const calc = calculateEmployeePayrollRecord({
      emp,
      month,
      year,
      adjustments: payrollAdjustments,
      loans,
      leaveRequests,
      attendanceRecords,
      employeeHistory,
      approval,
      payrollApprovals
    });
    const adj = calc.adj;
    return {
      adj,
      basic: adj.contractualBasicSalary ?? adj.basicSalary ?? 0,
      housing: adj.housingAllowance || 0,
      food: adj.foodAllowance || 0,
      transport: adj.transportAllowance || 0,
      other: adj.otherAllowance || 0,
      totalAllowances: (adj.housingAllowance || 0) + (adj.foodAllowance || 0) + (adj.transportAllowance || 0) + (adj.otherAllowance || 0),
      fixedOtAllowance: adj.fixedOtAllowance || 0,
      fixedOtEarned: adj.fixedOtEarned || 0,
      fixedOtDeduction: adj.fixedOtDeduction || 0,
      otherAllowanceDeduction: adj.otherAllowanceDeduction || 0,
      normalOtHours: adj.normalOtHours ?? adj.otHoursNormal ?? 0,
      normalOtAmount: adj.normalOtAmount || 0,
      specialOtHours: adj.specialOtHours ?? adj.otHoursSpecial ?? 0,
      specialOtAmount: adj.specialOtAmount || 0,
      otAmount: adj.otAmount || 0,
      arrearsAmount: adj.arrearsAmount || 0,
      unpaidDays: adj.unpaidDays || 0,
      daysPresent: calc.workingDays,
      unpaidDeduction: adj.unpaidDeduction || 0,
      gpExpiryDays: adj.gpExpiryDays || 0,
      gpExpiryAllowanceDeduction: adj.gpExpiryAllowanceDeduction || 0,
      slAllowanceDeduction: adj.slAllowanceDeduction || 0,
      salaryAdvanceRecovery: adj.salaryAdvanceRecovery || 0,
      loanRecovery: adj.loanRecovery || 0,
      penaltyDeduction: adj.penaltyDeduction || 0,
      otherDeduction: adj.otherDeduction || 0,
      deductions: calc.deductionsTotal,
      gross: calc.grossPayable,
      netPay: calc.netPayable,
      lastWorkingDay: adj.lastWorkingDay,
      leaveSalaryDays: adj.leaveSalaryDays || 0,
      leaveSalaryAmount: adj.leaveSalaryAmount || 0,
      lopDays: adj.unpaidLeaveDays || 0
    };
  };

  // Filtered Employees Data
  const filteredEmployees = employees.filter(emp => {
    const matchesSearch = 
      emp.name.toLowerCase().includes(empSearch.toLowerCase()) ||
      emp.empNo.toLowerCase().includes(empSearch.toLowerCase()) ||
      emp.qid.includes(empSearch) ||
      emp.designation.toLowerCase().includes(empSearch.toLowerCase());

    const matchesDept = empDeptFilter === 'All' || emp.department === empDeptFilter || emp.project === empDeptFilter;
    const matchesDesignation = empDesignationFilter === 'All' || emp.designation === empDesignationFilter;
    const matchesStatus = empStatusFilter === 'All' || emp.status === empStatusFilter;

    return matchesSearch && matchesDept && matchesDesignation && matchesStatus;
  });

  // Employee Department Breakdown Grouping (Active & On Leave)
  const deptGrouped = departments.map((d: any) => {
    const dName = typeof d === 'object' && d !== null ? (d.name || String(d)) : String(d);
    const dCode = typeof d === 'object' && d !== null ? (d.code || dName) : dName;
    const deptEmps = filteredEmployees.filter(e => 
      (String(e.department || '').trim().toLowerCase() === dName.trim().toLowerCase() ||
       String(e.project || '').trim().toLowerCase() === dCode.trim().toLowerCase()) &&
      (e.status === 'Active' || e.status === 'Probation' || e.status === 'On Leave')
    );
    const totalBasic = deptEmps.reduce((sum, e) => sum + e.basicSalary, 0);
    const totalGross = deptEmps.reduce((sum, e) => sum + e.grossSalary, 0);
    const activeCount = deptEmps.filter(e => e.status === 'Active' || e.status === 'Probation').length;
    const onLeaveCount = deptEmps.filter(e => e.status === 'On Leave').length;

    return {
      dept: typeof d === 'object' && d !== null ? d : { id: `d-${dName}`, name: dName, code: dCode, employeeCount: deptEmps.length },
      employees: deptEmps,
      count: deptEmps.length,
      activeCount,
      onLeaveCount,
      totalBasic,
      totalGross
    };
  });

  // Employee Designation Breakdown Grouping
  const designationGrouped = Array.from(new Set(employees.map(e => {
    if (typeof e.designation === 'object' && e.designation !== null) {
      return (e.designation as any).title || (e.designation as any).name || 'Staff';
    }
    return String(e.designation || 'Staff');
  }))).filter(Boolean).map(desig => {
    const desigEmps = filteredEmployees.filter(e => e.designation === desig && (e.status === 'Active' || e.status === 'Probation' || e.status === 'On Leave'));
    const totalBasic = desigEmps.reduce((sum, e) => sum + e.basicSalary, 0);
    const totalGross = desigEmps.reduce((sum, e) => sum + e.grossSalary, 0);

    return {
      designation: desig,
      employees: desigEmps,
      count: desigEmps.length,
      totalBasic,
      totalGross
    };
  }).filter(g => g.count > 0);

  // Employee Category Breakdown Grouping (Active & On Leave)
  const categoryGrouped = employeeCategories.map(cat => {
    const catEmps = filteredEmployees.filter(e => 
      getEmployeeCategory(e) === cat &&
      (e.status === 'Active' || e.status === 'Probation' || e.status === 'On Leave')
    );
    const totalBasic = catEmps.reduce((sum, e) => sum + e.basicSalary, 0);
    const totalGross = catEmps.reduce((sum, e) => sum + e.grossSalary, 0);
    const activeCount = catEmps.filter(e => e.status === 'Active' || e.status === 'Probation').length;
    const onLeaveCount = catEmps.filter(e => e.status === 'On Leave').length;

    return {
      category: cat,
      employees: catEmps,
      count: catEmps.length,
      activeCount,
      onLeaveCount,
      totalBasic,
      totalGross
    };
  });

  // Payroll Report Calculation (honor frozen snapshot when month is locked)
  const payrollReportApproval = payrollApprovals?.[`${payrollMonth}_${payrollYear}`];
  const isPayrollReportLocked = Boolean(payrollReportApproval?.locked || payrollReportApproval?.status === 'Approved by GM');
  const payrollReportEmployees: Employee[] = useMemo(() => {
    if (isPayrollReportLocked && payrollReportApproval?.lockedSnapshot?.employeeIds?.length) {
      const empById = new Map(employees.map(e => [e.id, e]));
      return payrollReportApproval.lockedSnapshot.employeeIds.map(id => {
        const live = empById.get(id);
        const meta = payrollReportApproval.lockedSnapshot?.employeeMeta?.[id];
        const snapRow = payrollReportApproval.lockedSnapshot?.rows?.[id];
        const base: Employee = live || {
          id,
          empNo: meta?.empNo || id,
          name: meta?.name || id,
          qid: meta?.qid || '',
          qidExpiry: '',
          passportNo: '',
          passportExpiry: '',
          nationality: '',
          doj: meta?.doj || '',
          designation: meta?.designation || '',
          department: meta?.department || '',
          project: meta?.project || '',
          category: (meta?.category as any) || 'Site Workers',
          status: 'Active',
          basicSalary: snapRow?.contractualBasicSalary ?? snapRow?.basicSalary ?? 0,
          housingAllowance: snapRow?.housingAllowance ?? 0,
          foodAllowance: snapRow?.foodAllowance ?? 0,
          transportAllowance: snapRow?.transportAllowance ?? 0,
          otherAllowance: snapRow?.otherAllowance ?? 0,
          otAllowance: snapRow?.fixedOtAllowance ?? 0,
          grossSalary: snapRow?.grossEarnings ?? 0,
          bankName: meta?.bankName || '',
          bankShortCode: meta?.bankShortCode || '',
          iban: meta?.iban || '',
          phone: '',
          email: '',
          visaType: 'Employment',
          visaExpiry: '',
          workPermitExpiry: '',
          sponsor: '',
          maritalStatus: 'Single',
          dependents: 0,
          contractType: 'unlimited',
          probationEndDate: '',
          workLocation: meta?.project || 'Head Office',
          role: 'Employee'
        };
        if (!meta) {
          return withEffectiveProjectForPeriod(base, payrollMonth, payrollYear, employeeHistory, employeeChangeLogs, undefined, projects);
        }
        return {
          ...base,
          empNo: meta.empNo || base.empNo,
          name: meta.name || base.name,
          qid: meta.qid ?? base.qid,
          designation: meta.designation || base.designation,
          department: meta.department || base.department,
          project: meta.project ?? base.project,
          doj: meta.doj || base.doj,
          bankName: meta.bankName ?? base.bankName,
          bankShortCode: meta.bankShortCode ?? base.bankShortCode,
          iban: meta.iban ?? base.iban,
          category: (meta.category as any) || base.category
        };
      });
    }
    return employees.map(emp =>
      withEffectiveProjectForPeriod(emp, payrollMonth, payrollYear, employeeHistory, employeeChangeLogs, undefined, projects)
    );
  }, [employees, isPayrollReportLocked, payrollReportApproval, payrollMonth, payrollYear, employeeHistory, employeeChangeLogs, projects]);

  const payrollRecords = payrollReportEmployees
    .filter(emp => payrollDeptFilter === 'All' || emp.department === payrollDeptFilter || emp.project === payrollDeptFilter)
    .map(emp => {
      const p = getEmpPayroll(emp, payrollMonth, payrollYear);
      return {
        emp,
        payroll: p
      };
    });

  const defaultMasterPayrollColIds = useMemo(
    () => ALL_PAYROLL_COLUMNS.filter(c => c.defaultSelected).map(c => c.id),
    []
  );

  const masterPayrollExportRows: ProcessedPayrollExportRow[] = useMemo(() => {
    return payrollRecords.map(({ emp, payroll }) => {
      const adj = payroll.adj;
      const fixedAllowances =
        (adj.housingAllowance || 0) +
        (adj.foodAllowance || 0) +
        (adj.transportAllowance || 0) +
        (adj.otherAllowance || 0);
      const allowances = fixedAllowances + (adj.otAmount || 0) + (adj.arrearsAmount || 0);
      return {
        emp,
        adj,
        fixedAllowances,
        allowances,
        deductions: payroll.deductions,
        netPay: payroll.netPay
      };
    });
  }, [payrollRecords]);

  const payrollTotals = payrollRecords.reduce((acc, curr) => {
    acc.totalBasic += curr.payroll.basic;
    acc.totalAllowances += curr.payroll.totalAllowances;
    acc.totalOT += curr.payroll.otAmount;
    acc.totalArrears += curr.payroll.arrearsAmount;
    acc.totalGross += curr.payroll.gross;
    acc.totalDeductions += curr.payroll.deductions;
    acc.totalNet += curr.payroll.netPay;
    acc.totalLeaveSalary += curr.payroll.leaveSalaryAmount || 0;
    if ((curr.payroll.leaveSalaryAmount || 0) > 0) acc.paidLeaveStaffCount++;
    if ((curr.payroll.lopDays || 0) > 0) acc.lopStaffCount++;
    if (curr.payroll.netPay > 0) acc.activePayrollCount++;
    else acc.zeroSalaryCount++;
    return acc;
  }, {
    totalBasic: 0,
    totalAllowances: 0,
    totalOT: 0,
    totalArrears: 0,
    totalGross: 0,
    totalDeductions: 0,
    totalNet: 0,
    totalLeaveSalary: 0,
    paidLeaveStaffCount: 0,
    lopStaffCount: 0,
    activePayrollCount: 0,
    zeroSalaryCount: 0
  });

  // Documents Report Calculation - Filter strictly for QID and Gate Pass expiry
  const ALLOWED_EXPIRY_TYPES = ['QID', 'Gate Pass'];

  const filteredDocuments = documents.filter(doc => {
    const emp = employees.find(e => e.id === doc.employeeId || e.empNo === doc.empNo);
    if (!emp) return false;

    // Strict constraint: only QID and Gate Pass
    if (!ALLOWED_EXPIRY_TYPES.includes(doc.docType)) return false;

    const matchesType = docTypeFilter === 'All' || doc.docType === docTypeFilter;
    const matchesDept = docDeptFilter === 'All' || emp.department === docDeptFilter || emp.project === docDeptFilter;

    let matchesExpiry = true;
    if (docExpiryWindow === 'expired') {
      matchesExpiry = doc.daysRemaining < 0;
    } else if (docExpiryWindow === '30') {
      matchesExpiry = doc.daysRemaining >= 0 && doc.daysRemaining <= 30;
    } else if (docExpiryWindow === '60') {
      matchesExpiry = doc.daysRemaining >= 0 && doc.daysRemaining <= 60;
    } else if (docExpiryWindow === '90') {
      matchesExpiry = doc.daysRemaining >= 0 && doc.daysRemaining <= 90;
    }

    return matchesType && matchesDept && matchesExpiry;
  });

  const statutoryDocs = documents.filter(d => ALLOWED_EXPIRY_TYPES.includes(d.docType));

  const docStats = {
    total: statutoryDocs.length,
    expired: statutoryDocs.filter(d => d.daysRemaining < 0).length,
    within30: statutoryDocs.filter(d => d.daysRemaining >= 0 && d.daysRemaining <= 30).length,
    within60: statutoryDocs.filter(d => d.daysRemaining > 30 && d.daysRemaining <= 60).length,
    within90: statutoryDocs.filter(d => d.daysRemaining > 60 && d.daysRemaining <= 90).length,
    valid: statutoryDocs.filter(d => d.daysRemaining > 90).length
  };

  // Live Attrition Analytics computed strictly from real employees, separations, and final settlements
  const liveAttrition = useMemo(
    () => computeLiveAttritionReport(employees, separationRequests, finalSettlements, new Date()),
    [employees, separationRequests, finalSettlements]
  );

  const tenureAtExitData = useMemo(() => {
    const total = liveAttrition.exitRecords.length;
    const defs = [
      {
        tenureRange: '< 1 Year',
        label: 'Probation & Early Onboarding',
        min: -1,
        max: 1,
        riskFactor: 'High Early Attrition Risk'
      },
      {
        tenureRange: '1 - 3 Years',
        label: 'Core Project Cycle',
        min: 1,
        max: 3,
        riskFactor: 'Medium Rotation'
      },
      {
        tenureRange: '3 - 5 Years',
        label: 'Experienced Specialists',
        min: 3,
        max: 5,
        riskFactor: 'Low Retention Risk'
      },
      {
        tenureRange: '5+ Years',
        label: 'Long-Term Core Workforce',
        min: 5,
        max: Number.POSITIVE_INFINITY,
        riskFactor: 'Low Retention Risk'
      }
    ];
    return defs.map(d => {
      const count = liveAttrition.exitRecords.filter(
        r => r.tenureYears >= d.min && r.tenureYears < d.max
      ).length;
      const percentage = total > 0 ? Math.round((count / total) * 100) : 0;
      return { ...d, count, percentage };
    });
  }, [liveAttrition.exitRecords]);

  const peakAttritionPoint = useMemo(() => {
    if (liveAttrition.monthlySeries.length === 0) return null;
    return liveAttrition.monthlySeries.reduce(
      (best, pt) => (pt.attritionRatePct > best.attritionRatePct ? pt : best),
      liveAttrition.monthlySeries[0]
    );
  }, [liveAttrition.monthlySeries]);

  const avgMonthlyAttritionRate = useMemo(() => {
    if (liveAttrition.monthlySeries.length === 0) return 0;
    const sum = liveAttrition.monthlySeries.reduce((acc, pt) => acc + pt.attritionRatePct, 0);
    return Number((sum / liveAttrition.monthlySeries.length).toFixed(2));
  }, [liveAttrition.monthlySeries]);

  // CSV Export Handlers
  const exportEmployeeCSV = () => {
    let csv = '\uFEFF' + "Emp No,QID,Full Name,Category,Department,Project,Designation,Status,Last Working Day,DOJ,Basic Salary (QAR),Gross Salary (QAR),IBAN,Bank Name\n";
    filteredEmployees.forEach(e => {
      const cat = getEmployeeCategory(e);
      const basicVal = canViewFinancial ? e.basicSalary : 'Confidential';
      const grossVal = canViewFinancial ? e.grossSalary : 'Confidential';
      const row = [
        sanitizeCsvCell(e.empNo, true),
        sanitizeCsvCell(e.qid || '', true),
        sanitizeCsvCell(e.name, true),
        sanitizeCsvCell(cat, true),
        sanitizeCsvCell(e.department, true),
        sanitizeCsvCell(e.project, true),
        sanitizeCsvCell(e.designation, true),
        sanitizeCsvCell(e.status, true),
        sanitizeCsvCell(e.lastWorkingDay || '', true),
        sanitizeCsvCell(e.doj, true),
        sanitizeCsvCell(basicVal, !canViewFinancial),
        sanitizeCsvCell(grossVal, !canViewFinancial),
        sanitizeCsvCell(e.iban || '', true),
        sanitizeCsvCell(e.bankName || '', true)
      ];
      csv += row.join(',') + '\n';
    });
    downloadCSV(csv, `Employee_Report_${empDeptFilter}_${empDesignationFilter}.csv`);
  };

  const filteredExitRecords = useMemo(() => {
    return liveAttrition.exitRecords.filter(rec => {
      const matchDept = attritionDeptFilter === 'All' || rec.department === attritionDeptFilter;
      const matchType =
        attritionTypeFilter === 'All' ||
        rec.exitType.toLowerCase().includes(attritionTypeFilter.toLowerCase()) ||
        rec.exitReason.toLowerCase().includes(attritionTypeFilter.toLowerCase());
      const q = attritionSearch.trim().toLowerCase();
      const matchSearch =
        q === '' ||
        rec.employeeName.toLowerCase().includes(q) ||
        rec.empNo.toLowerCase().includes(q) ||
        rec.designation.toLowerCase().includes(q) ||
        rec.exitReason.toLowerCase().includes(q);
      return matchDept && matchType && matchSearch;
    });
  }, [liveAttrition.exitRecords, attritionDeptFilter, attritionTypeFilter, attritionSearch]);

  const exportAttritionCSV = () => {
    let csv = '\uFEFF' + (canViewFinancial
      ? "Emp No,Name,Category,Department,Designation,Exit Date,Tenure (Years),Exit Type,Separation Reason,Settlement (QAR),Clearance Status\n"
      : "Emp No,Name,Category,Department,Designation,Exit Date,Tenure (Years),Exit Type,Separation Reason,Clearance Status\n");
    filteredExitRecords.forEach(rec => {
      const row = [
        sanitizeCsvCell(rec.empNo, true),
        sanitizeCsvCell(rec.employeeName, true),
        sanitizeCsvCell(rec.category, true),
        sanitizeCsvCell(rec.department, true),
        sanitizeCsvCell(rec.designation, true),
        sanitizeCsvCell(rec.lastWorkingDay, true),
        sanitizeCsvCell(rec.tenureYears),
        sanitizeCsvCell(rec.exitType, true),
        sanitizeCsvCell(rec.exitReason, true),
        ...(canViewFinancial ? [sanitizeCsvCell(rec.settlementQAR)] : []),
        sanitizeCsvCell(rec.clearanceStatus, true)
      ];
      csv += row.join(',') + '\n';
    });
    downloadCSV(csv, `Attrition_Turnover_Report_${attritionDeptFilter}_${attritionTypeFilter}.csv`);
  };

  const exportPayrollCSV = () => {
    if (!canViewFinancial) return;
    let csv = '\uFEFF' + `Emp No,QID,Full Name,Category,Department,Designation,Status,Last Working Day,Days Worked,LOP Days,Leave Salary Days,Leave Salary (QAR),Basic Salary (QAR),Allowances (QAR),OT Pay (QAR),Arrears (QAR),Gross Pay (QAR),Deductions (QAR),Net Pay (QAR)\n`;
    payrollRecords.forEach(({ emp, payroll }) => {
      const cat = getEmployeeCategory(emp);
      const row = [
        sanitizeCsvCell(emp.empNo, true),
        sanitizeCsvCell(emp.qid || '', true),
        sanitizeCsvCell(emp.name, true),
        sanitizeCsvCell(cat, true),
        sanitizeCsvCell(emp.department, true),
        sanitizeCsvCell(emp.designation, true),
        sanitizeCsvCell(emp.status, true),
        sanitizeCsvCell(payroll.lastWorkingDay || '', true),
        sanitizeCsvCell(payroll.daysPresent),
        sanitizeCsvCell(payroll.lopDays || 0),
        sanitizeCsvCell(payroll.leaveSalaryDays || 0),
        sanitizeCsvCell((payroll.leaveSalaryAmount || 0).toFixed(2)),
        sanitizeCsvCell(payroll.basic.toFixed(2)),
        sanitizeCsvCell(payroll.totalAllowances.toFixed(2)),
        sanitizeCsvCell(payroll.otAmount.toFixed(2)),
        sanitizeCsvCell(payroll.arrearsAmount.toFixed(2)),
        sanitizeCsvCell(payroll.gross.toFixed(2)),
        sanitizeCsvCell(payroll.deductions.toFixed(2)),
        sanitizeCsvCell(payroll.netPay.toFixed(2))
      ];
      csv += row.join(',') + '\n';
    });
    downloadCSV(csv, `Payroll_Report_${payrollMonth}_${payrollYear}.csv`);
  };

  const exportDocumentsCSV = () => {
    let csv = '\uFEFF' + "Doc ID,Emp No,Employee Name,Department,Document Type,Document Number,Expiry Date,Days Remaining,Status,Verification Status\n";
    filteredDocuments.forEach(doc => {
      const row = [
        sanitizeCsvCell(doc.id, true),
        sanitizeCsvCell(doc.empNo, true),
        sanitizeCsvCell(doc.employeeName, true),
        sanitizeCsvCell(doc.department || '', true),
        sanitizeCsvCell(doc.docType, true),
        sanitizeCsvCell(doc.docNumber || '', true),
        sanitizeCsvCell(doc.expiryDate, true),
        sanitizeCsvCell(doc.daysRemaining),
        sanitizeCsvCell(doc.daysRemaining < 0 ? 'EXPIRED' : doc.daysRemaining <= 30 ? 'CRITICAL' : 'VALID', true),
        sanitizeCsvCell(doc.verificationStatus, true)
      ];
      csv += row.join(',') + '\n';
    });
    downloadCSV(csv, `Documents_Report_${docTypeFilter}_${docExpiryWindow}.csv`);
  };

  const downloadCSV = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handlePrintMasterReport = () => {
    openMasterReportPrintWindow({
      company,
      employees,
      departments,
      documents,
      purchaseOrders,
      assets,
      totalEOSB: canViewFinancial ? getTotalEOSBLiability() : 0,
      calculateEOSB: (empId: string) => canViewFinancial ? calculateEOSBLiability(empId) : { eosbAmount: 0, completedYears: 0 },
      expiring30Docs: getExpiringDocuments(30),
      expiring60Docs: getExpiringDocuments(60),
      selectedSections: {
        employees: true,
        payroll: canViewFinancial,
        eosb: canViewFinancial,
        procurement: true,
        assets: true,
        documents: true
      }
    });
  };

  const printHtmlDocument = (title: string, bodyContent: string) => {
    const qParts = getQatarDateTimeParts();
    const qatarDisplayDate = `${qParts.dd}/${qParts.mm}/${qParts.yyyy}`;
    const qatarGeneratedStamp = `${qParts.isoDate} ${qParts.hh}:${qParts.mi} AST`;
    const safeTitle = escapeHtml(title);
    const safeCompanyName = escapeHtml(company.name);
    const safeCompanyArabic = escapeHtml(company.nameArabic || '');
    const safeCr = escapeHtml(company.crNumber);
    const safeCity = escapeHtml(company.city);
    const safeCountry = escapeHtml(company.country);
    const logoSrc = company?.logo || company?.logoUrl || COMPANY_LOGO_DATA_URL || COMPANY_LOGO_URL;

    const fullHtml = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>${safeTitle}</title>
        <style>
          @page { size: A4 landscape; margin: 10mm; }
          * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
          body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 10px; color: #0f172a; margin: 0; padding: 16px; background: #fff; }
          table { width: 100%; border-collapse: collapse; margin-top: 12px; }
          th, td { border: 1px solid #cbd5e1; padding: 5px 6px; }
          th { background: #f1f5f9; text-transform: uppercase; font-size: 9px; text-align: left; }
          .header { display: flex; justify-content: space-between; border-bottom: 2px solid #1e40af; padding-bottom: 8px; margin-bottom: 10px; }
          .signatures-grid { margin-top: 24px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; page-break-inside: avoid; }
          .sig-card { border: 1px solid #cbd5e1; border-radius: 6px; background: #f8fafc; padding: 10px 12px; font-size: 8.5px; display: flex; flex-direction: column; justify-content: space-between; min-height: 110px; }
          .sig-card-header { font-size: 9px; font-weight: 800; color: #1e3a8a; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-bottom: 6px; text-transform: uppercase; letter-spacing: 0.3px; }
          .sig-role-name { font-weight: 700; font-size: 9.5px; color: #0f172a; }
          .sig-dept-title { color: #64748b; font-size: 8px; margin-top: 1px; }
          .sig-status-badge { display: inline-block; margin-top: 6px; padding: 2px 6px; border-radius: 3px; font-weight: 700; font-size: 7.5px; }
          .badge-gm { background: #ecfdf5; color: #047857; border: 1px solid #a7f3d0; }
          .badge-acc { background: #eff6ff; color: #1d4ed8; border: 1px solid #bfdbfe; }
          .badge-hr { background: #fefce8; color: #a16207; border: 1px solid #fef08a; }
          .sig-sign-line { margin-top: 22px; border-top: 1px dashed #94a3b8; padding-top: 4px; display: flex; justify-content: space-between; color: #475569; font-size: 7.5px; font-weight: 600; }
        </style>
      </head>
      <body>
        <div class="header">
          <div style="display:flex; align-items:center; gap:12px;">
            <img src="${escapeHtml(logoSrc)}" alt="${safeCompanyName}" style="width:48px; height:48px; object-fit:contain; border-radius:9999px; background:#fff; padding:2px; border:1px solid #cbd5e1;" />
            <div>
              <h2 style="margin:0; font-size:16px; color:#1e293b;">${safeCompanyName}</h2>
              <div style="font-size:11px; color:#1e40af; font-weight:bold;">${safeCompanyArabic}</div>
              <div style="font-size:9px; color:#64748b; margin-top:2px;">CR: ${safeCr} • ${safeCity}, ${safeCountry}</div>
            </div>
          </div>
          <div style="text-align:right;">
            <h3 style="margin:0; color:#1e293b;">${safeTitle}</h3>
            <div style="font-size:10px; color:#64748b;">Generated: ${qatarGeneratedStamp}</div>
            <div style="font-size:9px; color:#1e40af; font-weight:600;">Official HRMIS Regulatory Report</div>
          </div>
        </div>

        ${bodyContent}

        <div class="signatures-grid">
          <div class="sig-card">
            <div>
              <div class="sig-card-header">1. Prepared By (HR Department)</div>
              <div class="sig-role-name">HR &amp; Administration</div>
              <div class="sig-dept-title">HR &amp; Administration Manager</div>
              <div class="sig-status-badge badge-hr">✓ Master Register Compiled &amp; Certified</div>
            </div>
            <div class="sig-sign-line">
              <span>Signature: __________________</span>
              <span>Date: ${qatarDisplayDate}</span>
            </div>
          </div>

          <div class="sig-card" style="border-color: #93c5fd; background: #f0fdf4;">
            <div>
              <div class="sig-card-header" style="color: #065f46;">2. GM Approval Section (General Manager)</div>
              <div class="sig-role-name">General Manager</div>
              <div class="sig-dept-title">General Manager / Operations Director</div>
              <div class="sig-status-badge badge-gm">✓ Approved &amp; Endorsed by GM</div>
            </div>
            <div class="sig-sign-line" style="border-color: #86efac;">
              <span>GM Signature: __________________</span>
              <span>Date: ${qatarDisplayDate}</span>
            </div>
          </div>

          <div class="sig-card" style="border-color: #bfdbfe; background: #f0f9ff;">
            <div>
              <div class="sig-card-header" style="color: #1e40af;">3. Accounts &amp; Finance Section</div>
              <div class="sig-role-name">Finance Controller / Accounts Head</div>
              <div class="sig-dept-title">Accounts &amp; Financial Audit Department</div>
              <div class="sig-status-badge badge-acc">✓ Financial Clearance &amp; Audit Verified</div>
            </div>
            <div class="sig-sign-line" style="border-color: #93c5fd;">
              <span>Accounts Sign: __________________</span>
              <span>Date: ${qatarDisplayDate}</span>
            </div>
          </div>
        </div>

        <div style="margin-top:16px; font-size:8.5px; color:#64748b; text-align:center; border-top:1px solid #e2e8f0; padding-top:6px;">
          This official report is generated in compliance with Qatar Labour Law No. 14 of 2004 and Qatar Central Bank WPS standards.
        </div>
      </body>
      </html>
    `;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document || iframe.contentDocument;
    if (doc) {
      doc.open();
      doc.write(fullHtml);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => {
          if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
        }, 3000);
      }, 400);
    }
  };

  const handlePrint = () => {
    if (reportTab === 'payroll') {
      if (!canViewFinancial) return;
      const title = `Payroll Report - ${payrollMonth} ${payrollYear}`;
      const rowsHtml = payrollRecords.map(({ emp, payroll }) => `
        <tr>
          <td><code>${escapeHtml(emp.empNo)}</code></td>
          <td><strong>${escapeHtml(emp.name)}</strong></td>
          <td>${escapeHtml(emp.department || emp.project)}</td>
          <td>${escapeHtml(emp.designation)}</td>
          <td style="text-align:center;">${payroll.daysPresent}d</td>
          <td style="text-align:right; font-family:monospace;">${payroll.basic.toFixed(2)}</td>
          <td style="text-align:right; font-family:monospace;">${payroll.totalAllowances.toFixed(2)}</td>
          <td style="text-align:right; font-family:monospace;">${payroll.otAmount.toFixed(2)}</td>
          <td style="text-align:right; font-family:monospace; font-weight:bold;">${payroll.gross.toFixed(2)}</td>
          <td style="text-align:right; font-family:monospace; color:#dc2626;">${payroll.deductions.toFixed(2)}</td>
          <td style="text-align:right; font-family:monospace; font-weight:bold; color:#047857;">${payroll.netPay.toFixed(2)}</td>
        </tr>
      `).join('');

      const tableContent = `
        <table>
          <thead>
            <tr>
              <th>Emp No</th>
              <th>Employee Name</th>
              <th>Dept / Project</th>
              <th>Designation</th>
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
              <td colspan="4">TOTALS (${payrollRecords.length} Staff)</td>
              <td></td>
              <td style="text-align:right;">${payrollTotals.totalBasic.toFixed(2)}</td>
              <td style="text-align:right;">${payrollTotals.totalAllowances.toFixed(2)}</td>
              <td style="text-align:right;">${payrollTotals.totalOT.toFixed(2)}</td>
              <td style="text-align:right;">${payrollTotals.totalGross.toFixed(2)}</td>
              <td style="text-align:right; color:#dc2626;">${payrollTotals.totalDeductions.toFixed(2)}</td>
              <td style="text-align:right; color:#047857;">${payrollTotals.totalNet.toFixed(2)}</td>
            </tr>
          </tbody>
        </table>
      `;
      printHtmlDocument(title, tableContent);
      return;
    }

    if (reportTab === 'employee') {
      const title = `Employee Directory Report - ${empDeptFilter}`;
      const rowsHtml = filteredEmployees.map(emp => `
        <tr>
          <td><code>${escapeHtml(emp.empNo)}</code></td>
          <td><strong>${escapeHtml(emp.name)}</strong></td>
          <td>${escapeHtml(emp.qid || '—')}</td>
          <td>${escapeHtml(getEmployeeCategory(emp))}</td>
          <td>${escapeHtml(emp.department || emp.project)}</td>
          <td>${escapeHtml(emp.designation)}</td>
          <td>${escapeHtml(emp.status)}</td>
          <td style="text-align:right; font-family:monospace;">${canViewFinancial ? emp.basicSalary.toLocaleString() : '••••••'}</td>
          <td style="text-align:right; font-family:monospace; font-weight:bold;">${canViewFinancial ? emp.grossSalary.toLocaleString() : '••••••'}</td>
        </tr>
      `).join('');

      const tableContent = `
        <table>
          <thead>
            <tr>
              <th>Emp No</th>
              <th>Employee Name</th>
              <th>QID</th>
              <th>Category</th>
              <th>Dept / Project</th>
              <th>Designation</th>
              <th>Status</th>
              <th style="text-align:right;">Basic (QAR)</th>
              <th style="text-align:right;">Gross (QAR)</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      `;
      printHtmlDocument(title, tableContent);
      return;
    }

    if (reportTab === 'documents') {
      const title = `Legal Documents & Compliance Expiry Audit Report`;
      const rowsHtml = filteredDocuments.map(doc => {
        const emp = employees.find(e => e.id === doc.employeeId || e.empNo === doc.empNo);
        const statusText = doc.daysRemaining < 0 ? 'EXPIRED' : doc.daysRemaining <= 30 ? 'CRITICAL' : 'VALID';
        return `
          <tr>
            <td><code>${escapeHtml(doc.empNo || emp?.empNo || 'N/A')}</code></td>
            <td><strong>${escapeHtml(doc.employeeName || emp?.name || 'Unknown')}</strong></td>
            <td>${escapeHtml(doc.docType)}</td>
            <td>${escapeHtml(doc.docNumber || '—')}</td>
            <td>${doc.daysRemaining < 0 ? `${Math.abs(doc.daysRemaining)}d Overdue` : `${doc.daysRemaining}d Left`}</td>
            <td style="font-weight:bold;">${escapeHtml(doc.expiryDate || '—')}</td>
            <td>${escapeHtml(statusText)} (${escapeHtml(doc.verificationStatus || 'Active')})</td>
          </tr>
        `;
      }).join('');

      const tableContent = `
        <table>
          <thead>
            <tr>
              <th>Emp No</th>
              <th>Employee Name</th>
              <th>Document Type</th>
              <th>Doc Number</th>
              <th>Days Remaining</th>
              <th>Expiry Date</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      `;
      printHtmlDocument(title, tableContent);
      return;
    }

    if (reportTab === 'attrition') {
      const title = `Workforce Turnover & Attrition Analysis Report`;
      const rowsHtml = filteredExitRecords.map(rec => `
        <tr>
          <td><code>${escapeHtml(rec.empNo)}</code></td>
          <td><strong>${escapeHtml(rec.employeeName)}</strong></td>
          <td>${escapeHtml(rec.department)}</td>
          <td>${escapeHtml(rec.designation)}</td>
          <td>${escapeHtml(rec.lastWorkingDay)}</td>
          <td>${rec.tenureYears} Years</td>
          <td>${escapeHtml(rec.exitType)}</td>
          <td>${escapeHtml(rec.exitReason)}</td>
          ${canViewFinancial ? `<td style="text-align:right; font-family:monospace; font-weight:bold;">QAR ${rec.settlementQAR.toLocaleString()}</td>` : ''}
        </tr>
      `).join('');

      const tableContent = `
        <table>
          <thead>
            <tr>
              <th>Emp No</th>
              <th>Employee Name</th>
              <th>Department</th>
              <th>Designation</th>
              <th>Exit Date</th>
              <th>Tenure</th>
              <th>Exit Type</th>
              <th>Reason</th>
              ${canViewFinancial ? '<th style="text-align:right;">EOSB Paid (QAR)</th>' : ''}
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      `;
      printHtmlDocument(title, tableContent);
      return;
    }

    // Default to Master Executive Report
    handlePrintMasterReport();
  };

  return (
    <div className="space-y-6">
      
      {/* Top Banner Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <CompanyLogo className="w-14 h-14 ring-2 ring-amber-500/30 shrink-0 shadow-md bg-white" size={56} />
          <div>
            <div className="flex items-center space-x-2 text-amber-400 text-xs font-semibold uppercase tracking-wider mb-0.5">
              <PieChart className="w-4 h-4" />
              <span>{company.name} • Qatar Labour Law Compliance</span>
            </div>
            <h1 className="text-xl font-bold text-white tracking-tight">Reports & Analytics Selection Center</h1>
            <p className="text-xs text-slate-400 mt-0.5 leading-tight">
              {company.nameArabic} • Generate, filter, print and export workforce, payroll, documents & attrition analytics.
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2 flex-wrap gap-2">
          <button
            type="button"
            onClick={() => refreshLiveAccounting()}
            disabled={isSyncingAcc}
            className="bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow cursor-pointer disabled:opacity-60"
            title="Refresh real-time HR & Accounting ledger data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingAcc ? 'animate-spin' : ''}`} />
            <span>{isSyncingAcc ? 'Syncing...' : 'Refresh Live Link'}</span>
          </button>

          <button
            onClick={handlePrintMasterReport}
            className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-md cursor-pointer"
            title="Print Master Executive Audit Report (All Modules)"
          >
            <Printer className="w-4 h-4" />
            <span>Master Executive Report</span>
          </button>

          <button
            onClick={handlePrint}
            className="bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow cursor-pointer"
            title="Print Current Active Report Tab"
          >
            <Printer className="w-4 h-4 text-amber-400" />
            <span>Print Current Tab</span>
          </button>
        </div>
      </div>

      {/* SELECTION TABS BAR (Home Menu Style) */}
      <div className="bg-slate-900/80 border border-slate-800/90 p-2 rounded-2xl backdrop-blur-xl flex flex-wrap items-center justify-between gap-2 shadow-lg">
        <div className="flex flex-wrap items-center gap-1.5">

          {/* TAB 0: ALL-MODULE REPORTS HUB */}
          <button
            type="button"
            onClick={() => setReportTab('all-modules')}
            className={`px-3.5 py-2.5 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2.5 cursor-pointer ${
              reportTab === 'all-modules'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <LayoutGrid className={`w-4 h-4 shrink-0 transition-colors ${reportTab === 'all-modules' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <div className="text-left">
              <span className="block leading-tight font-semibold">All-Module Hub</span>
              <span className={`text-[10px] block ${reportTab === 'all-modules' ? 'text-cyan-300/80 font-medium' : 'text-slate-500'}`}>
                Live Directory &amp; IFRS Statements
              </span>
            </div>
          </button>

          {/* TAB: HRMIS EXECUTIVE MANAGEMENT REPORT (PROJECT MANPOWER ACTUAL VS REQUIRED) */}
          <button
            type="button"
            onClick={() => setReportTab('hrmis-executive')}
            className={`px-3.5 py-2.5 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2.5 cursor-pointer ${
              reportTab === 'hrmis-executive'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <Building2 className={`w-4 h-4 shrink-0 transition-colors ${reportTab === 'hrmis-executive' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <div className="text-left">
              <span className="block leading-tight font-semibold">HRMIS Executive Report</span>
              <span className={`text-[10px] block ${reportTab === 'hrmis-executive' ? 'text-cyan-300/80 font-medium' : 'text-slate-500'}`}>
                Project Manpower (Actual vs. Required)
              </span>
            </div>
          </button>

          {/* TAB: MONTHLY MIS REPORT */}
          <button
            type="button"
            onClick={() => setReportTab('mis')}
            className={`px-3.5 py-2.5 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2.5 cursor-pointer ${
              reportTab === 'mis'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <BarChart3 className={`w-4 h-4 shrink-0 transition-colors ${reportTab === 'mis' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <div className="text-left">
              <span className="block leading-tight font-semibold">Monthly MIS Report</span>
              <span className={`text-[10px] block ${reportTab === 'mis' ? 'text-cyan-300/80 font-medium' : 'text-slate-500'}`}>
                Executive GL, HR, Payroll &amp; Ops
              </span>
            </div>
          </button>

          {/* TAB: CUSTOM REPORT BUILDER */}
          <button
            type="button"
            onClick={() => setReportTab('custom')}
            className={`px-3.5 py-2.5 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2.5 cursor-pointer ${
              reportTab === 'custom'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <Sliders className={`w-4 h-4 shrink-0 transition-colors ${reportTab === 'custom' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <div className="text-left">
              <span className="block leading-tight font-semibold">Custom Report Builder</span>
              <span className={`text-[10px] block ${reportTab === 'custom' ? 'text-cyan-300/80 font-medium' : 'text-slate-500'}`}>
                HR, Accounting &amp; Saved Templates
              </span>
            </div>
          </button>
          
          {/* TAB 1: EMPLOYEE REPORT */}
          <button
            onClick={() => setReportTab('employee')}
            className={`px-3.5 py-2.5 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2.5 cursor-pointer ${
              reportTab === 'employee'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <Users className={`w-4 h-4 shrink-0 transition-colors ${reportTab === 'employee' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <div className="text-left">
              <span className="block leading-tight font-semibold">Employee Report</span>
              <span className={`text-[10px] block ${reportTab === 'employee' ? 'text-cyan-300/80 font-medium' : 'text-slate-500'}`}>
                Department &amp; Designation Wise
              </span>
            </div>
          </button>

          {/* TAB 2: PAYROLL REPORT */}
          {canViewFinancial && (
            <button
              onClick={() => setReportTab('payroll')}
              className={`px-3.5 py-2.5 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2.5 cursor-pointer ${
                reportTab === 'payroll'
                  ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
              }`}
            >
              <Calculator className={`w-4 h-4 shrink-0 transition-colors ${reportTab === 'payroll' ? 'text-cyan-300' : 'text-slate-400'}`} />
              <div className="text-left">
                <span className="block leading-tight font-semibold">Payroll Report</span>
                <span className={`text-[10px] block ${reportTab === 'payroll' ? 'text-cyan-300/80 font-medium' : 'text-slate-500'}`}>
                  Monthly Salary &amp; WPS Compliance
                </span>
              </div>
            </button>
          )}

          {/* TAB 3: DOCUMENTS REPORT */}
          <button
            onClick={() => setReportTab('documents')}
            className={`px-3.5 py-2.5 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2.5 cursor-pointer ${
              reportTab === 'documents'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <FileText className={`w-4 h-4 shrink-0 transition-colors ${reportTab === 'documents' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <div className="text-left">
              <span className="block leading-tight font-semibold">Documents Report</span>
              <span className={`text-[10px] block ${reportTab === 'documents' ? 'text-cyan-300/80 font-medium' : 'text-slate-500'}`}>
                QID, Passport &amp; Expiry Audit
              </span>
            </div>
          </button>

          {/* TAB 4: ATTRITION & TURNOVER REPORT */}
          <button
            onClick={() => setReportTab('attrition')}
            className={`px-3.5 py-2.5 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2.5 cursor-pointer ${
              reportTab === 'attrition'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <TrendingDown className={`w-4 h-4 shrink-0 transition-colors ${reportTab === 'attrition' ? 'text-rose-300' : 'text-rose-400/70'}`} />
            <div className="text-left">
              <span className="block leading-tight font-semibold">Attrition &amp; Turnover</span>
              <span className={`text-[10px] block ${reportTab === 'attrition' ? 'text-cyan-300/80 font-medium' : 'text-slate-500'}`}>
                Rate Trends, Graphs &amp; Exits
              </span>
            </div>
          </button>

          {/* TAB 5: COST TO COMPANY (CTC) REPORT */}
          {canViewFinancial && (
            <button
              onClick={() => setReportTab('ctc')}
              className={`px-3.5 py-2.5 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2.5 cursor-pointer ${
                reportTab === 'ctc'
                  ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
              }`}
            >
              <Calculator className={`w-4 h-4 shrink-0 transition-colors ${reportTab === 'ctc' ? 'text-cyan-300' : 'text-slate-400'}`} />
              <div className="text-left">
                <span className="block leading-tight font-semibold">CTC Report</span>
                <span className={`text-[10px] block ${reportTab === 'ctc' ? 'text-cyan-300/80 font-medium' : 'text-slate-500'}`}>
                  Qatar Matrix &amp; Modeling
                </span>
              </div>
            </button>
          )}
        </div>

        {/* Quick Export CSV Button */}
        {reportTab === 'employee' && (
          <button
            onClick={exportEmployeeCSV}
            className="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Export Employee CSV</span>
          </button>
        )}
        {reportTab === 'payroll' && canViewFinancial && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsMasterReportModalOpen(true)}
              className="bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
              title="Open Master Payroll Report Generator (Excel/PDF) with Default & Custom Head Selection"
            >
              <Sliders className="w-4 h-4" />
              <span>Master Payroll Report (Excel/PDF)</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportCustomMonthlyPayrollToExcel(
                  masterPayrollExportRows,
                  company,
                  payrollMonth,
                  payrollYear,
                  defaultMasterPayrollColIds
                )
              }
              className="bg-emerald-700 hover:bg-emerald-600 text-white px-3 py-2.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
              title="Quick Download Master Payroll Excel (.xlsx) with Default Heads"
            >
              <ExcelDownloadIcon size={15} />
              <span>Excel</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportCustomMonthlyPayrollToPDF(
                  masterPayrollExportRows,
                  company,
                  payrollMonth,
                  payrollYear,
                  {
                    selectedColumnIds: defaultMasterPayrollColIds,
                    includeSignatures: true,
                    includeWpsFooter: true
                  }
                )
              }
              className="bg-rose-700 hover:bg-rose-600 text-white px-3 py-2.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
              title="Quick Download Master Payroll PDF with Default Heads"
            >
              <PdfDownloadIcon size={15} />
              <span>PDF</span>
            </button>
            <button
              onClick={exportPayrollCSV}
              className="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
            >
              <Download className="w-4 h-4" />
              <span>CSV</span>
            </button>
          </div>
        )}
        {reportTab === 'documents' && (
          <button
            onClick={exportDocumentsCSV}
            className="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Export Documents CSV</span>
          </button>
        )}
        {reportTab === 'attrition' && (
          <button
            onClick={exportAttritionCSV}
            className="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Export Attrition CSV</span>
          </button>
        )}
      </div>

      {/* ========================================================================= */}
      {/* SELECTION 1: EMPLOYEE REPORT (DEPARTMENT WISE / DESIGNATION WISE) */}
      {/* ========================================================================= */}
      {reportTab === 'employee' && (
        <div className="space-y-6">
          
          {/* Controls & Breakdown Mode Switcher */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row items-center justify-between gap-3 text-xs">
              
              {/* Breakdown Mode Selector */}
              <div className="flex items-center space-x-1 bg-slate-950 p-1 rounded-xl border border-slate-800 w-full lg:w-auto">
                <button
                  onClick={() => setEmpViewType('category')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition ${
                    empViewType === 'category'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Category-Wise Report
                </button>
                <button
                  onClick={() => setEmpViewType('department')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition ${
                    empViewType === 'department'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Department-Wise Report
                </button>
                <button
                  onClick={() => setEmpViewType('designation')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition ${
                    empViewType === 'designation'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Designation-Wise Report
                </button>
                <button
                  onClick={() => setEmpViewType('all')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition ${
                    empViewType === 'all'
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  All Employees Detailed List
                </button>
              </div>

              {/* Filters */}
              <div className="flex flex-wrap items-center gap-2.5 w-full lg:w-auto">
                {/* Search */}
                <div className="relative flex-1 sm:w-48">
                  <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
                  <input
                    type="text"
                    placeholder="Search name, QID..."
                    value={empSearch}
                    onChange={e => setEmpSearch(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-3 py-1.5 text-slate-200 focus:outline-none"
                  />
                </div>

                {/* Dept Filter */}
                <select
                  value={empDeptFilter}
                  onChange={e => setEmpDeptFilter(e.target.value)}
                  className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-200 focus:outline-none"
                >
                  <option value="All">All Departments</option>
                  {departments.map((d: any) => {
                    const id = typeof d === 'object' && d !== null ? (d.id || d.name) : String(d);
                    const name = typeof d === 'object' && d !== null ? (d.name || d.code || d.id) : String(d);
                    return <option key={id} value={name}>{name}</option>;
                  })}
                </select>

                {/* Designation Filter */}
                <select
                  value={empDesignationFilter}
                  onChange={e => setEmpDesignationFilter(e.target.value)}
                  className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-200 focus:outline-none"
                >
                  <option value="All">All Designations</option>
                  {Array.from(new Set(employees.map(e => {
                    if (typeof e.designation === 'object' && e.designation !== null) {
                      return (e.designation as any).title || (e.designation as any).name || 'Staff';
                    }
                    return String(e.designation || 'Staff');
                  }))).filter(Boolean).map(d => (
                    <option key={String(d)} value={String(d)}>{String(d)}</option>
                  ))}
                </select>

                {/* Status Filter */}
                <select
                  value={empStatusFilter}
                  onChange={e => setEmpStatusFilter(e.target.value)}
                  className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-200 focus:outline-none"
                >
                  <option value="All">All Active Workforce (Active & On Leave)</option>
                  <option value="Active">Active</option>
                  <option value="Probation">Probation</option>
                  <option value="On Leave">On Leave</option>
                </select>
              </div>

            </div>
          </div>

          {/* Category-Wise Summary Cards */}
          {empViewType === 'category' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {categoryGrouped.map(group => {
                  const style = getCategoryStyle(group.category);
                  return (
                    <div key={group.category} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 hover:border-slate-700 transition">
                      <div className="flex items-start justify-between border-b border-slate-800 pb-3">
                        <div>
                          <span className={`px-2.5 py-1 rounded-lg text-xs font-bold border ${style.pill}`}>
                            {group.category}
                          </span>
                        </div>
                        <span className="text-2xl font-black text-white font-mono">{group.count}</span>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                        <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                          <span className="text-[10px] text-emerald-400 block font-sans">Active / Probation</span>
                          <span className="text-sm font-bold text-emerald-300">{group.activeCount} Staff</span>
                        </div>
                        <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                          <span className="text-[10px] text-blue-400 block font-sans">On Leave</span>
                          <span className="text-sm font-bold text-blue-300">{group.onLeaveCount} Staff</span>
                        </div>
                        {canViewFinancial && (
                          <>
                            <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                              <span className="text-[10px] text-slate-400 block font-sans">Basic Payroll</span>
                              <span className="text-xs font-bold text-slate-200">QAR {group.totalBasic.toLocaleString()}</span>
                            </div>
                            <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                              <span className="text-[10px] text-amber-400 block font-sans">Gross Payroll</span>
                              <span className="text-xs font-bold text-amber-300">QAR {group.totalGross.toLocaleString()}</span>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Department-Wise Summary Cards */}
          {empViewType === 'department' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {deptGrouped.map(group => (
                  <div key={group.dept.id} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 hover:border-slate-700 transition">
                    <div className="flex items-start justify-between border-b border-slate-800 pb-3">
                      <div>
                        <span className="text-[10px] font-bold font-mono text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20 uppercase">
                          {group.dept.code}
                        </span>
                        <h3 className="text-sm font-bold text-white mt-1">{group.dept.name}</h3>
                        <p className="text-[11px] text-slate-400">Head: {group.dept.headOfDepartment}</p>
                      </div>
                      <span className="text-2xl font-bold text-white font-mono">{group.count}</span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                      <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                        <span className="text-[10px] text-emerald-400 block font-sans">Active / Probation</span>
                        <span className="text-sm font-bold text-emerald-300">{group.activeCount} Staff</span>
                      </div>
                      <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                        <span className="text-[10px] text-blue-400 block font-sans">On Leave</span>
                        <span className="text-sm font-bold text-blue-300">{group.onLeaveCount} Staff</span>
                      </div>
                      {canViewFinancial && (
                        <>
                          <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                            <span className="text-[10px] text-slate-400 block font-sans">Total Basic Wager</span>
                            <span className="text-xs font-bold text-slate-200">QAR {group.totalBasic.toLocaleString()}</span>
                          </div>
                          <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                            <span className="text-[10px] text-amber-400 block font-sans">Total Gross Salary</span>
                            <span className="text-xs font-bold text-amber-300">QAR {group.totalGross.toLocaleString()}</span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Designation-Wise Summary Cards */}
          {empViewType === 'designation' && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
                <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                  Designation Workforce Breakdown ({designationGrouped.length} Designations)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300 font-mono">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                    <tr>
                      <th className="py-3 px-4 font-sans">Designation Title</th>
                      <th className="py-3 px-4">Headcount</th>
                      {canViewFinancial && (
                        <>
                          <th className="py-3 px-4">Total Basic Wages (QAR)</th>
                          <th className="py-3 px-4 text-amber-400">Total Monthly Gross (QAR)</th>
                          <th className="py-3 px-4 font-sans text-right">Avg Salary / Person</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {designationGrouped.map(group => (
                      <tr key={group.designation} className="hover:bg-slate-800/50 transition">
                        <td className="py-3 px-4 font-bold text-slate-100 font-sans">{group.designation}</td>
                        <td className="py-3 px-4">
                          <span className="bg-amber-500/10 text-amber-300 px-2.5 py-0.5 rounded-full font-bold border border-amber-500/20">
                            {group.count} Staff
                          </span>
                        </td>
                        {canViewFinancial && (
                          <>
                            <td className="py-3 px-4 text-slate-200">QAR {group.totalBasic.toLocaleString()}</td>
                            <td className="py-3 px-4 text-amber-300 font-bold">QAR {group.totalGross.toLocaleString()}</td>
                            <td className="py-3 px-4 text-right font-bold text-emerald-400">
                              QAR {(group.totalGross / (group.count || 1)).toFixed(2)}
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Detailed Employee Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                <Users className="w-4 h-4 text-amber-400" />
                <span>Employee Report Detail Roster ({filteredEmployees.length} Records)</span>
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300 font-mono">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Emp No</th>
                    <th className="py-3 px-4 font-sans">Employee Name</th>
                    <th className="py-3 px-4">QID Number</th>
                    <th className="py-3 px-4 font-sans">Department / Project</th>
                    <th className="py-3 px-4 font-sans">Designation</th>
                    <th className="py-3 px-4 font-sans">Status</th>
                    <th className="py-3 px-4 font-sans">Last Work Day</th>
                    <th className="py-3 px-4">Basic Wage</th>
                    <th className="py-3 px-4 text-amber-400">Gross Wage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredEmployees.map(emp => (
                    <tr key={emp.id} className="hover:bg-slate-800/50 transition">
                      <td className="py-3 px-4 font-bold text-amber-400">{emp.empNo}</td>
                      <td className="py-3 px-4 font-bold text-slate-100 font-sans">{emp.name}</td>
                      <td className="py-3 px-4 text-slate-300">{emp.qid}</td>
                      <td className="py-3 px-4 font-sans text-slate-300">{emp.department}</td>
                      <td className="py-3 px-4 font-sans text-slate-300">{emp.designation}</td>
                      <td className="py-3 px-4 font-sans">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          emp.status === 'Active' ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' :
                          emp.status === 'Probation' ? 'bg-sky-500/10 text-sky-400 border-sky-500/20' :
                          emp.status === 'On Leave' ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' :
                          'bg-red-500/10 text-red-400 border-red-500/20'
                        }`}>
                          {emp.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-sans text-[11px] text-amber-300 font-mono">
                        {emp.lastWorkingDay || 'N/A'}
                      </td>
                      <td className="py-3 px-4 text-slate-200">
                        {canViewFinancial ? (
                          `QAR ${emp.basicSalary.toLocaleString()}`
                        ) : (
                          <span className="text-slate-500 font-mono text-xs italic">•••••• (Confidential)</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-bold text-amber-300">
                        {canViewFinancial ? (
                          `QAR ${emp.grossSalary.toLocaleString()}`
                        ) : (
                          <span className="text-slate-500 font-mono text-xs italic">•••••• (Confidential)</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      )}

      {/* ========================================================================= */}
      {/* SELECTION 2: PAYROLL REPORT */}
      {/* ========================================================================= */}
      {reportTab === 'payroll' && (
        !canViewFinancial ? (
          <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-10 text-center space-y-3">
            <Lock className="w-10 h-10 text-amber-400 mx-auto" />
            <h3 className="text-base font-bold text-white">Payroll Report Restricted</h3>
            <p className="text-xs text-slate-400 max-w-md mx-auto">Monthly salary registers and WPS disbursements are restricted strictly to HR / HR Manager, GM, Super Admin &amp; Management.</p>
          </div>
        ) : (
        <div className="space-y-6">
          
          {/* Payroll Controls */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Select Month</label>
                <select
                  value={payrollMonth}
                  onChange={e => setPayrollMonth(e.target.value)}
                  className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-amber-300 font-bold focus:outline-none"
                >
                  {months.map(m => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Select Year</label>
                <select
                  value={payrollYear}
                  onChange={e => setPayrollYear(parseInt(e.target.value))}
                  className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-amber-300 font-bold focus:outline-none"
                >
                  <option value={2026}>2026</option>
                  <option value={2025}>2025</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Department</label>
                <select
                  value={payrollDeptFilter}
                  onChange={e => setPayrollDeptFilter(e.target.value)}
                  className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-200 focus:outline-none"
                >
                  <option value="All">All Departments</option>
                  {departments.map((d: any) => {
                    const id = typeof d === 'object' && d !== null ? (d.id || d.name) : String(d);
                    const name = typeof d === 'object' && d !== null ? (d.name || d.code || d.id) : String(d);
                    return <option key={id} value={name}>{name}</option>;
                  })}
                </select>
              </div>
            </div>

            <div className="text-right text-xs font-mono">
              <span className="text-slate-400 block">Period Days:</span>
              <span className="text-amber-400 font-bold">{daysInMonth(payrollMonth, payrollYear)} Calendar Days</span>
            </div>
          </div>

          {/* Payroll KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <span className="text-xs text-slate-400 block font-medium">Total Basic Salaries</span>
              <p className="text-xl font-bold text-white font-mono mt-1">
                QAR {payrollTotals.totalBasic.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <span className="text-[10px] text-slate-500 mt-1 block">Contractual basic wages</span>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <span className="text-xs text-amber-400 block font-medium">Total Allowances & OT</span>
              <p className="text-xl font-bold text-amber-300 font-mono mt-1">
                QAR {(payrollTotals.totalAllowances + payrollTotals.totalOT).toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <span className="text-[10px] text-slate-500 mt-1 block">Fixed allowances + OT pay</span>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 border-l-4 border-l-sky-500">
              <span className="text-xs text-sky-400 block font-medium">Leave Salary (Paid Leaves)</span>
              <p className="text-xl font-bold text-sky-300 font-mono mt-1">
                QAR {payrollTotals.totalLeaveSalary.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <span className="text-[10px] text-slate-500 mt-1 block">
                {payrollTotals.paidLeaveStaffCount} staff on paid leave {payrollTotals.lopStaffCount > 0 ? `• ${payrollTotals.lopStaffCount} LOP` : ''}
              </span>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <span className="text-xs text-red-400 block font-medium">Total Deductions</span>
              <p className="text-xl font-bold text-red-300 font-mono mt-1">
                QAR {payrollTotals.totalDeductions.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <span className="text-[10px] text-slate-500 mt-1 block">All Contract &amp; Gross salary deductions</span>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 border-l-4 border-l-emerald-500">
              <span className="text-xs text-emerald-400 block font-medium">Net Payroll Payout</span>
              <p className="text-xl font-bold text-emerald-400 font-mono mt-1">
                QAR {payrollTotals.totalNet.toLocaleString('en-US', { minimumFractionDigits: 2 })}
              </p>
              <span className="text-[10px] text-emerald-500/80 mt-1 block">WPS Bank Credit Total</span>
            </div>
          </div>

          {/* Detailed Payroll Roster */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center space-x-3">
                <CompanyLogo size={38} shape="circle" />
                <div>
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                    <Calculator className="w-4 h-4 text-amber-400" />
                    <span>Payroll Statutory Statement — {payrollMonth} {payrollYear} ({payrollRecords.length} Staff)</span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">{company.name}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsMasterReportModalOpen(true)}
                  className="bg-blue-600 hover:bg-blue-500 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow cursor-pointer"
                  title="Select custom payroll heads or export with default head selection (Excel/PDF)"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Master Payroll Report (Excel/PDF)</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportCustomMonthlyPayrollToExcel(
                      masterPayrollExportRows,
                      company,
                      payrollMonth,
                      payrollYear,
                      defaultMasterPayrollColIds
                    )
                  }
                  className="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow cursor-pointer"
                  title="Download Master Payroll Excel (.xlsx) with Default Head Selection"
                >
                  <ExcelDownloadIcon size={14} />
                  <span>Master Excel</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportCustomMonthlyPayrollToPDF(
                      masterPayrollExportRows,
                      company,
                      payrollMonth,
                      payrollYear,
                      {
                        selectedColumnIds: defaultMasterPayrollColIds,
                        includeSignatures: true,
                        includeWpsFooter: true
                      }
                    )
                  }
                  className="bg-rose-600 hover:bg-rose-500 text-white px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow cursor-pointer"
                  title="Download Master Payroll PDF with Default Head Selection"
                >
                  <PdfDownloadIcon size={14} />
                  <span>Master PDF</span>
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300 font-mono">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Emp No</th>
                    <th className="py-3 px-4 font-sans">Employee Name</th>
                    <th className="py-3 px-4">QID Number</th>
                    <th className="py-3 px-4 font-sans">Department</th>
                    <th className="py-3 px-4">Worked Days</th>
                    <th className="py-3 px-4">Basic Wage</th>
                    <th className="py-3 px-4">Allowances</th>
                    <th className="py-3 px-4 text-sky-400">Leave Salary</th>
                    <th className="py-3 px-4 text-emerald-400">Fixed OT (Prorated)</th>
                    <th className="py-3 px-4 text-amber-400">Normal OT</th>
                    <th className="py-3 px-4">Gross Earnings</th>
                    <th className="py-3 px-4 text-red-400">Deductions</th>
                    <th className="py-3 px-4 text-emerald-400 font-bold">Net Pay (QAR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {payrollRecords.map(({ emp, payroll }) => (
                    <tr key={emp.id} className="hover:bg-slate-800/50 transition">
                      <td className="py-3 px-4 font-bold text-amber-400">{emp.empNo}</td>
                      <td className="py-3 px-4 font-bold text-slate-100 font-sans">
                        <div>
                          <span>{emp.name}</span>
                          {payroll.lastWorkingDay && (
                            <span className="text-[10px] text-amber-400 block font-normal font-mono">
                              Last Work Day: {payroll.lastWorkingDay}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-300">{emp.qid}</td>
                      <td className="py-3 px-4 font-sans text-slate-300">{emp.department}</td>
                      <td className="py-3 px-4 font-bold text-slate-200">
                        <div>
                          <span>{payroll.daysPresent} / {daysInMonth(payrollMonth, payrollYear)}</span>
                          {payroll.lopDays > 0 && (
                            <span className="text-[10px] text-red-400 font-medium block font-sans">
                              {payroll.lopDays}d LOP
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-200">QAR {payroll.basic.toFixed(2)}</td>
                      <td className="py-3 px-4 text-slate-300">QAR {payroll.totalAllowances.toFixed(2)}</td>
                      <td className="py-3 px-4 font-mono text-sky-300">
                        {payroll.leaveSalaryAmount > 0 ? (
                          <div>
                            <span className="font-bold">QAR {payroll.leaveSalaryAmount.toFixed(2)}</span>
                            <span className="text-[10px] text-sky-400/90 block font-sans">
                              {payroll.leaveSalaryDays}d Paid Leave
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-emerald-400">
                        QAR {payroll.fixedOtEarned.toFixed(2)}
                        {payroll.fixedOtAllowance > payroll.fixedOtEarned && (
                          <span className="text-[10px] text-slate-500 block font-sans">
                            Base: {payroll.fixedOtAllowance.toFixed(2)}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-amber-300">
                        QAR {payroll.normalOtAmount.toFixed(2)}
                        {payroll.normalOtHours > 0 && (
                          <span className="text-[10px] text-slate-500 block font-sans">
                            {payroll.normalOtHours} hrs
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-100">QAR {payroll.gross.toFixed(2)}</td>
                      <td className="py-3 px-4 text-red-400 font-bold">
                        <div>-QAR {payroll.deductions.toFixed(2)}</div>
                        {(payroll.unpaidDeduction > 0 || payroll.gpExpiryAllowanceDeduction > 0 || payroll.slAllowanceDeduction > 0 || payroll.otherAllowanceDeduction > 0 || payroll.fixedOtDeduction > 0 || payroll.salaryAdvanceRecovery > 0 || payroll.loanRecovery > 0 || payroll.penaltyDeduction > 0 || payroll.otherDeduction > 0) && (
                          <div className="text-[9.5px] font-sans font-normal text-slate-400 mt-0.5 space-y-0.5">
                            {payroll.unpaidDeduction > 0 && <div>Unpaid: -{payroll.unpaidDeduction.toFixed(2)}</div>}
                            {payroll.otherAllowanceDeduction > 0 && <div>Other Allow.: -{payroll.otherAllowanceDeduction.toFixed(2)}</div>}
                            {payroll.fixedOtDeduction > 0 && <div>Fixed OT: -{payroll.fixedOtDeduction.toFixed(2)}</div>}
                            {payroll.gpExpiryAllowanceDeduction > 0 && <div>GP Expiry: -{payroll.gpExpiryAllowanceDeduction.toFixed(2)}</div>}
                            {payroll.slAllowanceDeduction > 0 && <div>Sick Leave: -{payroll.slAllowanceDeduction.toFixed(2)}</div>}
                            {(payroll.salaryAdvanceRecovery + payroll.loanRecovery) > 0 && (
                              <div>Adv/Loan: -{(payroll.salaryAdvanceRecovery + payroll.loanRecovery).toFixed(2)}</div>
                            )}
                            {(payroll.penaltyDeduction + payroll.otherDeduction) > 0 && (
                              <div>Pen/Other: -{(payroll.penaltyDeduction + payroll.otherDeduction).toFixed(2)}</div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-bold text-emerald-400 text-sm">
                        QAR {payroll.netPay.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

        </div>
        )
      )}

      {/* ========================================================================= */}
      {/* SELECTION 3: DOCUMENTS REPORT */}
      {/* ========================================================================= */}
      {reportTab === 'documents' && (
        <div className="space-y-6">
          
          {/* Document Controls */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              
              {/* Doc Type */}
              <select
                value={docTypeFilter}
                onChange={e => setDocTypeFilter(e.target.value)}
                className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-200 focus:outline-none font-medium"
              >
                <option value="All">All Documents (QID & Gate Pass)</option>
                <option value="QID">Qatar ID (QID)</option>
                <option value="Gate Pass">Gate Pass</option>
              </select>

              {/* Expiry Window */}
              <select
                value={docExpiryWindow}
                onChange={e => setDocExpiryWindow(e.target.value)}
                className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-amber-300 font-bold focus:outline-none"
              >
                <option value="all">All Expiry Windows</option>
                <option value="expired">Expired Already</option>
                <option value="30">Critical: Within 30 Days</option>
                <option value="60">Warning: Within 60 Days</option>
                <option value="90">Notice: Within 90 Days</option>
              </select>

              {/* Dept Filter */}
              <select
                value={docDeptFilter}
                onChange={e => setDocDeptFilter(e.target.value)}
                className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-200 focus:outline-none"
              >
                <option value="All">All Departments</option>
                {departments.map((d: any) => {
                  const id = typeof d === 'object' && d !== null ? (d.id || d.name) : String(d);
                  const name = typeof d === 'object' && d !== null ? (d.name || d.code || d.id) : String(d);
                  return <option key={id} value={name}>{name}</option>;
                })}
              </select>

            </div>

            <span className="text-slate-400 font-mono">
              Filtered Records: <strong className="text-amber-400">{filteredDocuments.length}</strong>
            </span>
          </div>

          {/* Doc Stats Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <span className="text-xs text-red-400 block font-medium flex items-center space-x-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>Expired Documents</span>
              </span>
              <p className="text-2xl font-bold text-red-400 font-mono mt-1">{docStats.expired}</p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <span className="text-xs text-amber-400 block font-medium flex items-center space-x-1">
                <Clock className="w-3.5 h-3.5" />
                <span>Expiring in 30 Days</span>
              </span>
              <p className="text-2xl font-bold text-amber-300 font-mono mt-1">{docStats.within30}</p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <span className="text-xs text-sky-400 block font-medium flex items-center space-x-1">
                <Clock className="w-3.5 h-3.5" />
                <span>Expiring in 60 Days</span>
              </span>
              <p className="text-2xl font-bold text-sky-300 font-mono mt-1">{docStats.within60}</p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
              <span className="text-xs text-emerald-400 block font-medium flex items-center space-x-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Valid & Verified</span>
              </span>
              <p className="text-2xl font-bold text-emerald-400 font-mono mt-1">{docStats.valid}</p>
            </div>
          </div>

          {/* Document Roster Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                <FileText className="w-4 h-4 text-amber-400" />
                <span>Qatar Official Documents Compliance Audit Register</span>
              </h3>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300 font-mono">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Emp No</th>
                    <th className="py-3 px-4 font-sans">Employee Name</th>
                    <th className="py-3 px-4 font-sans">Department</th>
                    <th className="py-3 px-4 font-sans">Document Type</th>
                    <th className="py-3 px-4">Doc Number</th>
                    <th className="py-3 px-4">Expiry Date</th>
                    <th className="py-3 px-4">Days Remaining</th>
                    <th className="py-3 px-4 font-sans">Audit Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredDocuments.map(doc => (
                    <tr key={doc.id} className="hover:bg-slate-800/50 transition">
                      <td className="py-3 px-4 font-bold text-amber-400">{doc.empNo}</td>
                      <td className="py-3 px-4 font-bold text-slate-100 font-sans">{doc.employeeName}</td>
                      <td className="py-3 px-4 font-sans text-slate-300">{doc.department}</td>
                      <td className="py-3 px-4 font-sans font-bold text-slate-200">{doc.docType}</td>
                      <td className="py-3 px-4 font-bold text-slate-100">{doc.docNumber || 'N/A'}</td>
                      <td className="py-3 px-4 text-slate-300">{doc.expiryDate}</td>
                      <td className="py-3 px-4 font-bold">
                        <span className={doc.daysRemaining < 0 ? 'text-red-400' : doc.daysRemaining <= 30 ? 'text-amber-400' : 'text-emerald-400'}>
                          {doc.daysRemaining < 0 ? `${Math.abs(doc.daysRemaining)} Days Overdue` : `${doc.daysRemaining} Days Left`}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-sans">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          doc.daysRemaining < 0 
                            ? 'bg-red-500/10 text-red-400 border-red-500/20' 
                            : doc.daysRemaining <= 30 
                            ? 'bg-amber-500/10 text-amber-400 border-amber-500/20' 
                            : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                        }`}>
                          {doc.daysRemaining < 0 ? 'EXPIRED' : doc.daysRemaining <= 30 ? 'CRITICAL' : 'VALID'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: ATTRITION & TURNOVER REPORT (GRAPHS, METRICS & EXIT REGISTER)     */}
      {/* ========================================================================= */}
      {reportTab === 'attrition' && (
        <div className="space-y-6">
          
          {/* FILTER CONTROLS BAR */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              
              <div className="flex flex-wrap items-center gap-3">
                {/* Department Filter */}
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-bold text-slate-400">Department:</span>
                  <select
                    value={attritionDeptFilter}
                    onChange={(e) => setAttritionDeptFilter(e.target.value)}
                    className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 font-bold focus:outline-none focus:border-amber-500"
                  >
                    <option value="All">All Departments</option>
                    {departments.map((d: any) => {
                      const id = typeof d === 'object' && d !== null ? (d.id || d.name) : String(d);
                      const name = typeof d === 'object' && d !== null ? (d.name || d.code || d.id) : String(d);
                      return <option key={id} value={name}>{name}</option>;
                    })}
                  </select>
                </div>

                {/* Exit Type Filter */}
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-bold text-slate-400">Separation Type:</span>
                  <select
                    value={attritionTypeFilter}
                    onChange={(e) => setAttritionTypeFilter(e.target.value)}
                    className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 font-bold focus:outline-none focus:border-amber-500"
                  >
                    <option value="All">All Types (Voluntary &amp; Involuntary)</option>
                    <option value="Resignation">Resignation / Voluntary</option>
                    <option value="Termination">Termination</option>
                    <option value="Contract">Contract Completion</option>
                    <option value="Retirement">Retirement</option>
                  </select>
                </div>
              </div>

              {/* Search Box */}
              <div className="relative min-w-[240px]">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
                <input
                  type="text"
                  placeholder="Search staff, emp no, reason..."
                  value={attritionSearch}
                  onChange={(e) => setAttritionSearch(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-200 w-full placeholder-slate-500 focus:outline-none focus:border-amber-500"
                />
              </div>

            </div>
          </div>

          {/* 4 SUMMARY STAT CARDS */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase">
                <span>Annualized Attrition Rate</span>
                <Percent className="w-3.5 h-3.5 text-rose-400" />
              </div>
              <div className="flex items-baseline space-x-2">
                <span className="text-2xl font-black text-rose-400">{liveAttrition.attritionRatePct.toFixed(2)}%</span>
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                  liveAttrition.attritionRatePct <= 5
                    ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                    : liveAttrition.attritionRatePct <= 14
                    ? 'text-amber-300 bg-amber-500/10 border-amber-500/20'
                    : 'text-rose-300 bg-rose-500/10 border-rose-500/20'
                }`}>
                  {liveAttrition.attritionRatePct <= 5 ? 'LOW TURNOVER' : liveAttrition.attritionRatePct <= 14 ? 'MODERATE' : 'ELEVATED'}
                </span>
              </div>
              <p className="text-[10px] text-slate-400">Qatar Industry Benchmark: ~14%</p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase">
                <span>Annual Retention Rate</span>
                <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
              </div>
              <div className="flex items-baseline space-x-2">
                <span className="text-2xl font-black text-emerald-400">{liveAttrition.retentionRatePct.toFixed(2)}%</span>
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${
                  liveAttrition.retentionRatePct >= 90
                    ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20'
                    : 'text-amber-300 bg-amber-500/10 border-amber-500/20'
                }`}>
                  {liveAttrition.retentionRatePct >= 90 ? 'HEALTHY' : 'MONITOR'}
                </span>
              </div>
              <p className="text-[10px] text-slate-400">{liveAttrition.activeHeadcount} Active Headcount Retained</p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase">
                <span>Total Recorded Exits</span>
                <UserMinus className="w-3.5 h-3.5 text-amber-400" />
              </div>
              <div className="flex items-baseline space-x-2">
                <span className="text-2xl font-black text-amber-300">{filteredExitRecords.length} Exits</span>
              </div>
              <p className="text-[10px] text-slate-400">Live Separation Registry ({liveAttrition.totalExits} Total)</p>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-slate-400 uppercase">
                <span>Total EOSB Gratuity Paid</span>
                {canViewFinancial ? <Award className="w-3.5 h-3.5 text-sky-400" /> : <Lock className="w-3.5 h-3.5 text-amber-400" />}
              </div>
              <div className="flex items-baseline space-x-2">
                {canViewFinancial ? (
                  <span className="text-2xl font-black text-sky-300">
                    QAR {filteredExitRecords.reduce((acc, r) => acc + (r.settlementQAR || 0), 0).toLocaleString()}
                  </span>
                ) : (
                  <span className="text-sm font-bold text-amber-300">Confidential (HR / GM Only)</span>
                )}
              </div>
              <p className="text-[10px] text-slate-400">Article 54 End of Service Disbursed</p>
            </div>
          </div>

          {/* MAIN ATTRITION GRAPHS ROW */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* Graph 1: Monthly Attrition Rate (%) Trend Area Chart */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4 lg:col-span-2">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                    <TrendingDown className="w-4 h-4 text-rose-400" />
                    <span>Monthly Attrition Rate (%) &amp; Retention Curve (6-Month Trend)</span>
                  </h3>
                  <p className="text-[10px] text-slate-400 mt-0.5">Calculated as (Monthly Exits / Active Workforce) × 100</p>
                </div>
                <span className="text-[10px] bg-slate-800 text-rose-400 px-2 py-0.5 rounded font-mono font-bold">AREA CHART</span>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={liveAttrition.monthlySeries}>
                    <defs>
                      <linearGradient id="reportsAttritionGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.4}/>
                        <stop offset="95%" stopColor="#f43f5e" stopOpacity={0.0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis dataKey="month" stroke="#64748b" fontSize={10} />
                    <YAxis stroke="#64748b" fontSize={11} domain={[0, 'auto']} unit="%" />
                    <RechartsTooltip 
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }}
                      formatter={(val: any) => [`${Number(val).toFixed(2)}%`, 'Attrition Rate']}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px', paddingTop: '8px' }} />
                    <Area 
                      type="monotone" 
                      dataKey="attritionRatePct" 
                      name="Monthly Attrition Rate (%)" 
                      stroke="#f43f5e" 
                      strokeWidth={2.5} 
                      fillOpacity={1} 
                      fill="url(#reportsAttritionGrad)" 
                      dot={{ r: 4, fill: '#f43f5e' }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <div className="flex flex-wrap items-center justify-between text-[11px] bg-slate-950 p-2.5 rounded-xl border border-slate-800 text-slate-400">
                <span>
                  Peak Attrition Month:{' '}
                  <strong className="text-rose-400">
                    {peakAttritionPoint ? `${peakAttritionPoint.month} (${peakAttritionPoint.attritionRatePct.toFixed(2)}%)` : 'No exits'}
                  </strong>
                </span>
                <span>
                  Average Monthly Rate:{' '}
                  <strong className="text-emerald-400">{avgMonthlyAttritionRate.toFixed(2)}%</strong>
                </span>
              </div>
            </div>

            {/* Graph 2: Department Attrition Bar Chart */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Department Attrition Rate</h3>
                <span className="text-[10px] bg-slate-800 text-amber-400 px-2 py-0.5 rounded font-mono font-bold">BY DEPT</span>
              </div>

              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={liveAttrition.departmentBreakdown} layout="vertical">
                    <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                    <XAxis type="number" stroke="#64748b" fontSize={11} domain={[0, 'auto']} unit="%" />
                    <YAxis dataKey="department" type="category" stroke="#94a3b8" fontSize={10} width={95} />
                    <RechartsTooltip 
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '12px', fontSize: '12px' }}
                      formatter={(val: any) => [`${val}% Attrition`, 'Rate']}
                    />
                    <Bar dataKey="attritionRatePct" fill="#f59e0b" radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="text-[11px] text-slate-400 text-center">
                Live attrition share across active and separated department staff.
              </div>
            </div>

          </div>

          {/* Graph 3 & 4: Reasons Breakdown & Tenure Buckets */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Primary Exit Drivers */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Separation Driver Breakdown</h3>
                <span className="text-[10px] bg-slate-800 text-sky-400 px-2 py-0.5 rounded font-mono font-bold">REASONS</span>
              </div>

              <div className="space-y-3">
                {liveAttrition.reasonBreakdown.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    No separation records logged yet.
                  </div>
                ) : (
                  liveAttrition.reasonBreakdown.map((item) => (
                    <div key={item.reason} className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <div className="flex items-center space-x-2">
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: item.color }} />
                          <span className="font-bold text-slate-200">{item.reason}</span>
                        </div>
                        <span className="font-mono text-slate-300 font-bold">{item.count} staff ({item.percentage}%)</span>
                      </div>
                      <div className="w-full bg-slate-900 rounded-full h-2 overflow-hidden">
                        <div 
                          className="h-full rounded-full transition-all duration-500" 
                          style={{ width: `${item.percentage}%`, backgroundColor: item.color }} 
                        />
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span>Source: <strong className="text-slate-400">Live Separation Registry</strong></span>
                        <span>Qatar Labour Law Verified</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Tenure at Exit Distribution */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wider">Tenure at Separation &amp; Early Exit Risk</h3>
                <span className="text-[10px] bg-slate-800 text-purple-400 px-2 py-0.5 rounded font-mono font-bold">TENURE</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 text-[10px] font-bold uppercase">
                      <th className="pb-2">Tenure Range</th>
                      <th className="pb-2 text-right">Exits</th>
                      <th className="pb-2 text-right">Share %</th>
                      <th className="pb-2">Risk Classification</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 font-mono">
                    {tenureAtExitData.map((t) => (
                      <tr key={t.tenureRange} className="hover:bg-slate-800/40">
                        <td className="py-2.5">
                          <span className="font-bold text-slate-200 font-sans block">{t.tenureRange}</span>
                          <span className="text-[10px] text-slate-500 font-sans">{t.label}</span>
                        </td>
                        <td className="py-2.5 text-right font-bold text-rose-400">
                          {t.count}
                        </td>
                        <td className="py-2.5 text-right font-semibold text-slate-300">
                          {t.percentage}%
                        </td>
                        <td className="py-2.5">
                          <span className={`text-[10px] font-sans px-2 py-0.5 rounded-full font-bold border ${
                            t.riskFactor.includes('High') 
                              ? 'bg-red-500/20 text-red-300 border-red-500/30' 
                              : t.riskFactor.includes('Medium')
                              ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                              : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                          }`}>
                            {t.riskFactor}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

          </div>

          {/* HISTORICAL EXIT REGISTER TABLE */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-lg">
            <div className="p-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
              <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center space-x-2">
                <UserMinus className="w-4 h-4 text-rose-400" />
                <span>Historical Employee Separation & Exit Register ({filteredExitRecords.length} Records)</span>
              </h3>
              <span className="text-[10px] bg-slate-800 text-slate-400 px-2.5 py-1 rounded-lg font-mono">
                Qatar Labour Law Article 49 & 54 Compliance
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300 font-mono">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Emp No</th>
                    <th className="py-3 px-4 font-sans">Employee Name</th>
                    <th className="py-3 px-4 font-sans">Category</th>
                    <th className="py-3 px-4 font-sans">Department</th>
                    <th className="py-3 px-4 font-sans">Designation</th>
                    <th className="py-3 px-4">Exit Date</th>
                    <th className="py-3 px-4 text-right">Tenure</th>
                    <th className="py-3 px-4 font-sans">Exit Type</th>
                    <th className="py-3 px-4 font-sans">Separation Reason</th>
                    {canViewFinancial && <th className="py-3 px-4 text-right">Settlement (QAR)</th>}
                    <th className="py-3 px-4 font-sans">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredExitRecords.map(rec => (
                    <tr key={rec.id} className="hover:bg-slate-800/50 transition">
                      <td className="py-3 px-4 font-bold text-amber-400">{rec.empNo}</td>
                      <td className="py-3 px-4 font-bold text-slate-100 font-sans">{rec.employeeName}</td>
                      <td className="py-3 px-4 font-sans">
                        <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded font-bold border border-slate-700">
                          {rec.category}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-sans text-slate-300">{rec.department}</td>
                      <td className="py-3 px-4 font-sans text-slate-200">{rec.designation}</td>
                      <td className="py-3 px-4 text-slate-300">{rec.lastWorkingDay}</td>
                      <td className="py-3 px-4 text-right font-bold text-slate-200">{rec.tenureYears} Yrs</td>
                      <td className="py-3 px-4 font-sans">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                          rec.exitType.includes('Voluntary')
                            ? 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                            : 'bg-sky-500/10 text-sky-400 border-sky-500/20'
                        }`}>
                          {rec.exitType}
                        </span>
                      </td>
                      <td className="py-3 px-4 font-sans text-slate-300 text-[11px]">{rec.exitReason}</td>
                      {canViewFinancial && (
                        <td className="py-3 px-4 text-right font-bold text-emerald-400">
                          QAR {rec.settlementQAR.toLocaleString()}
                        </td>
                      )}
                      <td className="py-3 px-4 font-sans">
                        <span className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded text-[10px] font-bold">
                          {rec.clearanceStatus}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {filteredExitRecords.length === 0 && (
                    <tr>
                      <td colSpan={11} className="py-8 text-center text-slate-400 font-sans">
                        No exit records match the selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      )}

      {/* 5. CTC REPORT TAB */}
      {reportTab === 'ctc' && (
        <div className="pt-2">
          <CTCReportView />
        </div>
      )}

      {/* 6. ALL-MODULE REPORTS HUB TAB */}
      {reportTab === 'all-modules' && (
        <AllModulesReportHubTab
          company={company}
          hrSnapshot={hrSnapshot}
          accSnapshot={accSnapshot}
          workflowConfigs={approvalWorkflowConfigs}
          actor={reportActor}
          canViewFinancial={canViewFinancial}
          canAccessAccounting={canAccessAccounting}
          onRefreshSync={refreshLiveAccounting}
          isSyncing={isSyncingAcc}
          onNavigateTab={(t) => setReportTab(t)}
          onOpenCustomDataset={handleOpenCustomBuilderWithDataset}
        />
      )}

      {/* 6B. HRMIS EXECUTIVE MANAGEMENT REPORT (PROJECT MANPOWER ACTUAL VS REQUIRED) */}
      {reportTab === 'hrmis-executive' && (
        <HrmisExecutiveManpowerReportTab accBudgets={accSnapshot.budgets} />
      )}

      {/* 7. MONTHLY MIS REPORT TAB */}
      {reportTab === 'mis' && (
        <MonthlyMisReportTab
          company={company}
          departments={departments}
          hrSnapshot={hrSnapshot}
          accSnapshot={accSnapshot}
          canViewFinancial={canViewFinancial}
          canAccessAccounting={canAccessAccounting}
          onRefreshSync={refreshLiveAccounting}
          isSyncing={isSyncingAcc}
          onOpenCustomBuilder={handleOpenCustomBuilderWithDataset}
        />
      )}

      {/* 8. CUSTOM REPORT BUILDER TAB (HR, ACCOUNTING & OPERATIONS) */}
      {reportTab === 'custom' && (
        <CustomReportBuilderTab
          company={company}
          departments={departments}
          hrSnapshot={hrSnapshot}
          accSnapshot={accSnapshot}
          canViewFinancial={canViewFinancial}
          canAccessAccounting={canAccessAccounting}
          actorName={reportActor.userName}
          initialDatasetId={customBuilderDatasetId}
          onRefreshSync={refreshLiveAccounting}
          isSyncing={isSyncingAcc}
        />
      )}

      {/* MASTER PAYROLL REPORT DOWNLOAD MODAL (DEFAULT & CUSTOM HEAD SELECTION) */}
      <MonthlyPayrollReportModal
        isOpen={isMasterReportModalOpen}
        onClose={() => setIsMasterReportModalOpen(false)}
        records={masterPayrollExportRows}
        company={company}
        month={payrollMonth}
        year={payrollYear}
      />

    </div>
  );
};
