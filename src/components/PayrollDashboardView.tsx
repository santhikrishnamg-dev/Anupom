import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  AreaChart,
  Area,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip
} from 'recharts';
import {
  Wallet,
  Clock,
  FileCheck,
  TrendingUp,
  AlertTriangle,
  CreditCard,
  IdCard,
  FileWarning,
  ArrowUpRight,
  ChevronRight,
  Users,
  Calendar,
  ShieldAlert,
  Calculator
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { Employee } from '../types';
import { calculateEmployeePayrollRecord, createPayrollLookupIndex, parseMonthIndex } from '../utils/payrollCalculator';
import {
  getQatarTodayISO,
  parseISODateParts,
  diffDaysISO,
  isValidQatarQID,
  isValidQatarIBAN,
  isEmployeeRecordActive
} from '../utils/qatarDateMoney';

export type DirectoryWarningFilter =
  | 'all'
  | 'missing-bank'
  | 'missing-qid'
  | 'expiring-contract'
  | 'expiring-docs';

interface PayrollDashboardViewProps {
  onNavigateTab: (
    tab: string,
    focusEmpId?: string,
    complianceFilter?: DirectoryWarningFilter
  ) => void;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const SHORT_MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
];

const BREAKDOWN_COLORS = ['#0ea5e9', '#10b981', '#f59e0b', '#8b5cf6', '#14b8a6'];

const formatQar = (val: number, decimals = 0): string => {
  return `QAR ${Math.round(val * Math.pow(10, decimals) / Math.pow(10, decimals)).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  })}`;
};

const formatCompactQar = (val: number): string => {
  if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (Math.abs(val) >= 1_000) return `${Math.round(val / 1_000)}k`;
  return `${Math.round(val)}`;
};

function diffDaysFromToday(dateStr?: string | null, todayIso?: string): number | null {
  if (!dateStr || !dateStr.trim()) return null;
  const baseIso = todayIso || getQatarTodayISO();
  return diffDaysISO(baseIso, dateStr);
}

export interface EmployeeComplianceWarning {
  id: string;
  emp: Employee;
  category: Exclude<DirectoryWarningFilter, 'all'>;
  categoryLabel: string;
  severity: 'critical' | 'warning';
  reason: string;
  detail: string;
  dueDate?: string;
  daysLeft?: number | null;
}

export const PayrollDashboardView: React.FC<PayrollDashboardViewProps> = ({ onNavigateTab }) => {
  const {
    employees,
    documents,
    payrollAdjustments,
    loans,
    leaveRequests,
    attendanceRecords,
    employeeHistory,
    selectedPayrollMonth,
    selectedPayrollYear,
    setSelectedPayrollPeriod,
    getPayrollApproval
  } = useHR();

  const [historyScope, setHistoryScope] = useState<'ytd' | 'full'>('ytd');
  const [warningCategory, setWarningCategory] = useState<DirectoryWarningFilter>('all');
  const [warningSearch, setWarningSearch] = useState('');

  const todayRef = useMemo(() => getQatarTodayISO(), []);
  const todayParts = useMemo(() => parseISODateParts(todayRef) || { year: 2026, month: 1, day: 1 }, [todayRef]);

  const selectedMonthIdx = useMemo(() => parseMonthIndex(selectedPayrollMonth), [selectedPayrollMonth]);
  const selectedYear = selectedPayrollYear || todayParts.year;

  const currentCalYear = todayParts.year;
  const currentCalMonthIdx = todayParts.month - 1;

  const payrollLookupIndex = useMemo(
    () => createPayrollLookupIndex({ leaveRequests, attendanceRecords, loans, employeeHistory }),
    [leaveRequests, attendanceRecords, loans, employeeHistory]
  );

  // Compute authoritative month-by-month payroll history for the selected year
  const monthlySeries = useMemo(() => {
    const activeCutoffMonthIdx =
      selectedYear < currentCalYear
        ? 11
        : selectedYear > currentCalYear
          ? selectedMonthIdx
          : Math.max(currentCalMonthIdx, selectedMonthIdx);

    return MONTH_NAMES.map((mName, mIdx) => {
      const approval = getPayrollApproval ? getPayrollApproval(mName, selectedYear) : null;
      const isLockedMonth = Boolean(approval?.locked || approval?.status === 'Approved by GM');
      const monthEmployees: Employee[] =
        isLockedMonth && approval?.lockedSnapshot?.employeeIds?.length
          ? approval.lockedSnapshot.employeeIds.map(id => {
              const live = employees.find(e => e.id === id);
              const meta = approval.lockedSnapshot?.employeeMeta?.[id];
              const row = approval.lockedSnapshot?.rows?.[id];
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
                basicSalary: row?.contractualBasicSalary ?? row?.basicSalary ?? 0,
                housingAllowance: row?.housingAllowance ?? 0,
                foodAllowance: row?.foodAllowance ?? 0,
                transportAllowance: row?.transportAllowance ?? 0,
                otherAllowance: row?.otherAllowance ?? 0,
                otAllowance: row?.fixedOtAllowance ?? 0,
                grossSalary: row?.grossEarnings ?? 0,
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
              if (!meta) return base;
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
            })
          : employees;

      let basicTotal = 0;
      let housingTotal = 0;
      let foodTransportTotal = 0;
      let otherAllowTotal = 0;
      let otTotal = 0;
      let arrearsTotal = 0;
      let allowancesAndOtTotal = 0;
      let deductionsTotal = 0;
      let loansAdvanceTotal = 0;
      let grossTotal = 0;
      let netTotal = 0;
      let headcount = 0;

      monthEmployees.forEach(emp => {
        const res = calculateEmployeePayrollRecord({
          emp,
          month: mName,
          year: selectedYear,
          adjustments: payrollAdjustments,
          loans,
          leaveRequests,
          attendanceRecords,
          employeeHistory,
          approval: approval || undefined,
          lookupIndex: payrollLookupIndex
        });

        const adj = res.adj;
        if (adj.daysPresent <= 0 && res.netPayable <= 0 && res.grossPayable <= 0) {
          return;
        }

        headcount += 1;
        const allowAndOt =
          (adj.housingAllowance || 0) +
          (adj.foodAllowance || 0) +
          (adj.transportAllowance || 0) +
          (adj.otherAllowance || 0) +
          (adj.otAmount || 0) +
          (adj.arrearsAmount || 0);

        basicTotal += adj.contractualBasicSalary ?? adj.basicSalary ?? 0;
        housingTotal += adj.housingAllowance || 0;
        foodTransportTotal += (adj.foodAllowance || 0) + (adj.transportAllowance || 0);
        otherAllowTotal += adj.otherAllowance || 0;
        otTotal += adj.otAmount || 0;
        arrearsTotal += adj.arrearsAmount || 0;
        allowancesAndOtTotal += allowAndOt;
        deductionsTotal += res.deductionsTotal || 0;
        loansAdvanceTotal += (adj.salaryAdvanceRecovery || 0) + (adj.loanRecovery || 0);
        grossTotal += res.grossPayable || 0;
        netTotal += res.netPayable || 0;
      });

      const isElapsed = mIdx <= activeCutoffMonthIdx;

      return {
        monthIndex: mIdx,
        monthName: mName,
        shortMonth: SHORT_MONTHS[mIdx],
        headcount,
        basic: Math.round(basicTotal),
        housing: Math.round(housingTotal),
        foodTransport: Math.round(foodTransportTotal),
        otherAllowance: Math.round(otherAllowTotal),
        overtime: Math.round(otTotal),
        arrears: Math.round(arrearsTotal),
        allowancesAndOt: Math.round(allowancesAndOtTotal),
        deductions: Math.round(deductionsTotal),
        loansAdvance: Math.round(loansAdvanceTotal),
        gross: Math.round(grossTotal),
        netPay: Math.round(netTotal),
        isElapsed,
        isSelected: mIdx === selectedMonthIdx,
        approvalStatus: approval?.status || 'Draft'
      };
    });
  }, [
    employees,
    selectedYear,
    selectedMonthIdx,
    currentCalYear,
    currentCalMonthIdx,
    payrollAdjustments,
    loans,
    leaveRequests,
    attendanceRecords,
    employeeHistory,
    payrollLookupIndex,
    getPayrollApproval
  ]);

  const currentMonthSummary = monthlySeries[selectedMonthIdx] || monthlySeries[0];

  // Filter chart series based on YTD elapsed vs Full 12 Months
  const visibleHistorySeries = useMemo(() => {
    if (historyScope === 'full') return monthlySeries;
    const elapsed = monthlySeries.filter(m => m.isElapsed);
    return elapsed.length > 0 ? elapsed : monthlySeries;
  }, [monthlySeries, historyScope]);

  // YTD Cumulative Series (January up through current/selected month)
  const ytdSeries = useMemo(() => {
    let cumGross = 0;
    let cumNet = 0;
    let cumBasic = 0;
    let cumAllowancesOt = 0;
    let cumDeductions = 0;

    return monthlySeries
      .filter(m => m.isElapsed)
      .map(m => {
        cumGross += m.gross;
        cumNet += m.netPay;
        cumBasic += m.basic;
        cumAllowancesOt += m.allowancesAndOt;
        cumDeductions += m.deductions;

        return {
          ...m,
          cumGross: Math.round(cumGross),
          cumNet: Math.round(cumNet),
          cumBasic: Math.round(cumBasic),
          cumAllowancesOt: Math.round(cumAllowancesOt),
          cumDeductions: Math.round(cumDeductions)
        };
      });
  }, [monthlySeries]);

  const ytdTotals = useMemo(() => {
    const last = ytdSeries[ytdSeries.length - 1];
    return {
      monthsCount: ytdSeries.length,
      gross: last?.cumGross || 0,
      netPay: last?.cumNet || 0,
      basic: last?.cumBasic || 0,
      allowancesAndOt: last?.cumAllowancesOt || 0,
      deductions: last?.cumDeductions || 0,
      monthlyAvgNet: ytdSeries.length > 0 ? Math.round((last?.cumNet || 0) / ytdSeries.length) : 0
    };
  }, [ytdSeries]);

  // Breakdown data for Selected Month Donut & Ledger
  const thisMonthBreakdown = useMemo(() => {
    const c = currentMonthSummary;
    const parts = [
      { name: 'Basic Salary', value: c.basic, color: BREAKDOWN_COLORS[0] },
      { name: 'Housing Allowance', value: c.housing, color: BREAKDOWN_COLORS[1] },
      { name: 'Food & Transport', value: c.foodTransport, color: BREAKDOWN_COLORS[2] },
      { name: 'Overtime Pay', value: c.overtime, color: BREAKDOWN_COLORS[3] },
      { name: 'Other & Arrears', value: c.otherAllowance + c.arrears, color: BREAKDOWN_COLORS[4] }
    ].filter(p => p.value > 0);
    const totalGrossComponents = parts.reduce((s, p) => s + p.value, 0);
    return {
      parts,
      totalGrossComponents
    };
  }, [currentMonthSummary]);

  // Real-time Workforce Compliance Warnings Scanner (Linked live to Employee Directory & Documents)
  const complianceAudit = useMemo(() => {
    const activeEmployees = employees.filter(isEmployeeRecordActive);
    const warnings: EmployeeComplianceWarning[] = [];

    const missingBankEmpIds = new Set<string>();
    const missingQidEmpIds = new Set<string>();
    const expiringContractEmpIds = new Set<string>();
    const expiringDocsEmpIds = new Set<string>();

    activeEmployees.forEach(emp => {
      const bankClean = (emp.bankName || '').trim();
      const ibanClean = (emp.iban || '').trim().toUpperCase();

      // 1. Bank Account / WPS IBAN check
      if (!bankClean && !ibanClean) {
        missingBankEmpIds.add(emp.id);
        warnings.push({
          id: `bank-both-${emp.id}`,
          emp,
          category: 'missing-bank',
          categoryLabel: 'No Bank Account',
          severity: 'critical',
          reason: 'Missing Bank Name & IBAN',
          detail: 'Required for Qatar WPS SIF salary transfer'
        });
      } else if (!ibanClean) {
        missingBankEmpIds.add(emp.id);
        warnings.push({
          id: `bank-iban-${emp.id}`,
          emp,
          category: 'missing-bank',
          categoryLabel: 'No Bank IBAN',
          severity: 'critical',
          reason: `Missing Bank IBAN (${bankClean})`,
          detail: 'Add 29-char Qatar IBAN in Employee Directory'
        });
      } else if (!bankClean) {
        missingBankEmpIds.add(emp.id);
        warnings.push({
          id: `bank-name-${emp.id}`,
          emp,
          category: 'missing-bank',
          categoryLabel: 'No Bank Name',
          severity: 'warning',
          reason: 'Missing Bank Name',
          detail: `IBAN on file (${ibanClean.slice(0, 10)}...) needs Bank Name`
        });
      } else if (!isValidQatarIBAN(ibanClean)) {
        missingBankEmpIds.add(emp.id);
        warnings.push({
          id: `bank-invalid-${emp.id}`,
          emp,
          category: 'missing-bank',
          categoryLabel: 'Invalid IBAN',
          severity: 'warning',
          reason: 'Invalid Qatar IBAN Format / Checksum',
          detail: `Current IBAN "${ibanClean}" must be valid QA 29-char IBAN`
        });
      }

      // 2. QID Number check
      const qidClean = (emp.qid || '').trim();
      if (!qidClean) {
        missingQidEmpIds.add(emp.id);
        warnings.push({
          id: `qid-missing-${emp.id}`,
          emp,
          category: 'missing-qid',
          categoryLabel: 'Missing QID',
          severity: 'critical',
          reason: 'Missing Qatar ID (QID)',
          detail: 'Mandatory 11-digit QID required for WPS & MOL compliance'
        });
      } else if (!isValidQatarQID(qidClean)) {
        missingQidEmpIds.add(emp.id);
        warnings.push({
          id: `qid-invalid-${emp.id}`,
          emp,
          category: 'missing-qid',
          categoryLabel: 'Invalid QID',
          severity: 'warning',
          reason: `Invalid QID (${qidClean})`,
          detail: 'Qatar ID must be exactly 11 numeric digits'
        });
      }

      // 3. Expiring Contracts check
      const explicitContractExpiry =
        (emp as any).contractEndDate ||
        (emp as any).contractExpiryDate ||
        '';
      const contractDoc = documents.find(d =>
        (d.employeeId === emp.id || (emp.empNo && d.empNo === emp.empNo)) &&
        ((d.docType || '').toLowerCase().includes('contract')) &&
        Boolean(d.expiryDate)
      );
      const qidDays = diffDaysFromToday(emp.qidExpiry, todayRef);
      const workPermitDays = diffDaysFromToday(emp.workPermitExpiry, todayRef);
      const probationDays = emp.status === 'Probation' ? diffDaysFromToday(emp.probationEndDate, todayRef) : null;
      const contractDateStr = explicitContractExpiry || contractDoc?.expiryDate || '';
      const contractDays = diffDaysFromToday(contractDateStr, todayRef);

      if (contractDays !== null && contractDays <= 60) {
        expiringContractEmpIds.add(emp.id);
        warnings.push({
          id: `contract-exp-${emp.id}`,
          emp,
          category: 'expiring-contract',
          categoryLabel: contractDays < 0 ? 'Contract Expired' : 'Expiring Contract',
          severity: contractDays <= 15 ? 'critical' : 'warning',
          reason: contractDays < 0
            ? `Contract expired ${Math.abs(contractDays)}d ago`
            : `Contract expires in ${contractDays}d`,
          detail: `${emp.contractType === 'limited' ? 'Limited' : 'Employment'} contract due ${contractDateStr}`,
          dueDate: contractDateStr,
          daysLeft: contractDays
        });
      } else if (emp.contractType === 'limited' && ((qidDays !== null && qidDays <= 60) || (workPermitDays !== null && workPermitDays <= 60))) {
        const useWorkPermit = workPermitDays !== null && (qidDays === null || workPermitDays < qidDays);
        const days = useWorkPermit ? workPermitDays! : qidDays!;
        const refDate = useWorkPermit ? emp.workPermitExpiry : emp.qidExpiry;
        expiringContractEmpIds.add(emp.id);
        warnings.push({
          id: `contract-limited-${emp.id}`,
          emp,
          category: 'expiring-contract',
          categoryLabel: days < 0 ? 'Contract Renewal Overdue' : 'Contract Renewal Due',
          severity: days <= 15 ? 'critical' : 'warning',
          reason: days < 0
            ? `Limited contract renewal overdue (${Math.abs(days)}d)`
            : `Limited contract renewal in ${days}d`,
          detail: `${useWorkPermit ? 'Work Permit' : 'QID-linked'} renewal due ${refDate}`,
          dueDate: refDate,
          daysLeft: days
        });
      } else if (probationDays !== null && probationDays <= 30) {
        expiringContractEmpIds.add(emp.id);
        warnings.push({
          id: `contract-prob-${emp.id}`,
          emp,
          category: 'expiring-contract',
          categoryLabel: 'Probation Ending',
          severity: probationDays <= 7 ? 'critical' : 'warning',
          reason: probationDays < 0
            ? `Probation ended ${Math.abs(probationDays)}d ago`
            : `Probation ends in ${probationDays}d`,
          detail: `Confirm contract conversion (${emp.probationEndDate})`,
          dueDate: emp.probationEndDate,
          daysLeft: probationDays
        });
      }

      // 4. Expiring QID / Passport / Gate Pass check
      const docChecks = [
        { label: 'QID', date: emp.qidExpiry },
        { label: 'Passport', date: emp.passportExpiry },
        { label: 'Gate Pass', date: emp.gatePassExpiry }
      ];
      docChecks.forEach(check => {
        const d = diffDaysFromToday(check.date, todayRef);
        if (d !== null && d <= 60) {
          expiringDocsEmpIds.add(emp.id);
          warnings.push({
            id: `doc-${check.label}-${emp.id}`,
            emp,
            category: 'expiring-docs',
            categoryLabel: d < 0 ? `${check.label} Expired` : `${check.label} Expiring`,
            severity: d <= 15 ? 'critical' : 'warning',
            reason: d < 0
              ? `${check.label} expired ${Math.abs(d)}d ago`
              : `${check.label} expires in ${d}d`,
            detail: `Expiry date: ${check.date}`,
            dueDate: check.date,
            daysLeft: d
          });
        }
      });
    });

    // Sort critical first, then fewest daysLeft
    warnings.sort((a, b) => {
      if (a.severity !== b.severity) return a.severity === 'critical' ? -1 : 1;
      const da = a.daysLeft ?? 9999;
      const db = b.daysLeft ?? 9999;
      return da - db;
    });

    return {
      activeCount: activeEmployees.length,
      warnings,
      counts: {
        all: warnings.length,
        'missing-bank': missingBankEmpIds.size,
        'missing-qid': missingQidEmpIds.size,
        'expiring-contract': expiringContractEmpIds.size,
        'expiring-docs': expiringDocsEmpIds.size
      }
    };
  }, [employees, documents, todayRef]);

  const filteredWarnings = useMemo(() => {
    const q = warningSearch.trim().toLowerCase();
    return complianceAudit.warnings.filter(w => {
      if (warningCategory !== 'all' && w.category !== warningCategory) return false;
      if (!q) return true;
      return (
        w.emp.name.toLowerCase().includes(q) ||
        w.emp.empNo.toLowerCase().includes(q) ||
        (w.emp.department || '').toLowerCase().includes(q) ||
        w.reason.toLowerCase().includes(q)
      );
    });
  }, [complianceAudit.warnings, warningCategory, warningSearch]);

  const totalUniqueWarningEmployees = useMemo(() => {
    return new Set(complianceAudit.warnings.map(w => w.emp.id)).size;
  }, [complianceAudit.warnings]);

  return (
    <div className="space-y-5">
      {/* Compact Executive Header + Module Launcher Strip */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl px-5 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-sky-400 font-semibold">
            <Wallet className="w-4 h-4 shrink-0" />
            <span>Payroll &amp; Benefits</span>
            <span className="text-slate-600">/</span>
            <span className="text-slate-400 font-normal">
              {selectedPayrollMonth} {selectedYear} · {currentMonthSummary.headcount} Active Payroll Staff · Approval: {currentMonthSummary.approvalStatus}
            </span>
          </div>
          <h1 className="text-xl font-semibold text-white tracking-tight mt-0.5">
            Payroll Executive Dashboard
          </h1>
        </div>

        {/* Period Selector + Direct Sub-Module Links */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl p-1 gap-1">
            <select
              value={selectedPayrollMonth}
              onChange={e => setSelectedPayrollPeriod(e.target.value, selectedYear)}
              className="bg-transparent text-xs font-semibold text-slate-200 px-2 py-1 rounded-lg focus:outline-none cursor-pointer"
              aria-label="Select Payroll Month"
            >
              {MONTH_NAMES.map(m => (
                <option key={m} value={m} className="bg-slate-900">{m}</option>
              ))}
            </select>
            <select
              value={selectedYear}
              onChange={e => setSelectedPayrollPeriod(selectedPayrollMonth, parseInt(e.target.value, 10))}
              className="bg-transparent text-xs font-mono font-semibold text-slate-200 px-2 py-1 rounded-lg focus:outline-none cursor-pointer tabular-nums"
              aria-label="Select Payroll Year"
            >
              <option value={2025} className="bg-slate-900">2025</option>
              <option value={2026} className="bg-slate-900">2026</option>
              <option value={2027} className="bg-slate-900">2027</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab('payroll')}
            className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Calculator className="w-3.5 h-3.5 shrink-0" />
            <span>Payroll &amp; WPS</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('attendance')}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>Attendance &amp; Clock</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('full-final-settlement')}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Full &amp; Final</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip (4 Single-Elevation Cards, Tabular Numbers) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium">Net Payroll ({SHORT_MONTHS[selectedMonthIdx]} {selectedYear})</span>
            <Wallet className="w-4 h-4 text-emerald-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-white font-mono tabular-nums mt-2">
            {formatQar(currentMonthSummary.netPay)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
            Gross {formatQar(currentMonthSummary.gross)} · Less {formatQar(currentMonthSummary.deductions)} deductions
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium">Basic &amp; Allowances ({SHORT_MONTHS[selectedMonthIdx]})</span>
            <TrendingUp className="w-4 h-4 text-sky-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-sky-300 font-mono tabular-nums mt-2">
            {formatQar(currentMonthSummary.basic)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
            Allowances {formatQar(currentMonthSummary.allowancesAndOt - currentMonthSummary.overtime)} · OT {formatQar(currentMonthSummary.overtime)}
          </p>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span className="font-medium">YTD Cumulative Net ({selectedYear})</span>
            <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
          </div>
          <p className="text-2xl font-bold text-amber-300 font-mono tabular-nums mt-2">
            {formatQar(ytdTotals.netPay)}
          </p>
          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
            {ytdTotals.monthsCount} months elapsed · Avg {formatQar(ytdTotals.monthlyAvgNet)}/mo
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setWarningCategory('all');
            const el = document.getElementById('payroll-compliance-warnings');
            el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          className="bg-slate-900 border border-slate-800 hover:border-amber-500/40 rounded-2xl p-4 text-left flex flex-col justify-between transition cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-400 w-full">
            <span className="font-medium">Compliance &amp; WPS Warnings</span>
            <AlertTriangle className={`w-4 h-4 shrink-0 ${totalUniqueWarningEmployees > 0 ? 'text-amber-400' : 'text-emerald-400'}`} />
          </div>
          <p className={`text-2xl font-bold font-mono tabular-nums mt-2 ${totalUniqueWarningEmployees > 0 ? 'text-amber-300' : 'text-emerald-400'}`}>
            {complianceAudit.warnings.length} Alerts
          </p>
          <p className="text-[11px] text-slate-400 mt-1 tabular-nums truncate w-full">
            {complianceAudit.counts['missing-bank']} No Bank · {complianceAudit.counts['missing-qid']} No QID · {complianceAudit.counts['expiring-contract']} Contracts
          </p>
        </button>
      </div>

      {/* Charts Row 1: Month-wise Payroll History + This Month Payroll Breakdown */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Month-wise Payroll History Chart */}
        <div className="xl:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Month-wise Payroll History ({selectedYear})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Monthly Basic, Allowances &amp; OT, Deductions and Net Disbursal trajectory
              </p>
            </div>
            <div className="inline-flex bg-slate-950 p-1 rounded-xl border border-slate-800 text-xs shrink-0 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setHistoryScope('ytd')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition whitespace-nowrap cursor-pointer ${
                  historyScope === 'ytd' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                YTD Elapsed
              </button>
              <button
                type="button"
                onClick={() => setHistoryScope('full')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition whitespace-nowrap cursor-pointer ${
                  historyScope === 'full' ? 'bg-slate-800 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Full 12 Mo
              </button>
            </div>
          </div>

          <div className="h-72 w-full mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={visibleHistorySeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="shortMonth" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} tickFormatter={v => formatCompactQar(Number(v))} />
                <RechartsTooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#f8fafc'
                  }}
                  formatter={(value: any, name: any) => [formatQar(Number(value)), String(name)]}
                />
                <Bar dataKey="basic" name="Basic Salary" stackId="gross" fill="#0ea5e9" radius={[0, 0, 0, 0]} />
                <Bar dataKey="allowancesAndOt" name="Allowances & OT" stackId="gross" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="deductions" name="Deductions" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                <Line
                  type="monotone"
                  dataKey="netPay"
                  name="Net Payable"
                  stroke="#f59e0b"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#f59e0b' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 mt-2 border-t border-slate-800/80 text-[11px] text-slate-400">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-sky-500 inline-block" />
                <span>Basic Salary</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                <span>Allowances &amp; OT</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" />
                <span>Deductions</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-0.5 bg-amber-400 inline-block" />
                <span>Net Payable</span>
              </span>
            </div>
            <span className="font-mono tabular-nums text-slate-300">
              Selected: {SHORT_MONTHS[selectedMonthIdx]} · {formatQar(currentMonthSummary.netPay)}
            </span>
          </div>
        </div>

        {/* This Month Payroll Breakdown */}
        <div className="xl:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Payroll Breakdown ({selectedPayrollMonth} {selectedYear})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Component distribution across {currentMonthSummary.headcount} salaried employees
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('payroll')}
              className="text-xs font-semibold text-amber-400 hover:text-amber-300 flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Open Register</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center my-3 flex-1">
            <div className="sm:col-span-5 relative h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={thisMonthBreakdown.parts}
                    cx="50%"
                    cy="50%"
                    innerRadius={48}
                    outerRadius={76}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {thisMonthBreakdown.parts.map((entry, idx) => (
                      <Cell key={`mb-${idx}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      fontSize: '12px',
                      color: '#f8fafc'
                    }}
                    formatter={(value: any) => [formatQar(Number(value)), 'Amount']}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                <span className="text-[10px] text-slate-400 uppercase tracking-wider">Net Pay</span>
                <span className="text-sm font-bold text-white font-mono tabular-nums">
                  {formatCompactQar(currentMonthSummary.netPay)}
                </span>
              </div>
            </div>

            <div className="sm:col-span-7 space-y-2 text-xs">
              {thisMonthBreakdown.parts.map(item => {
                const pct =
                  thisMonthBreakdown.totalGrossComponents > 0
                    ? Math.round((item.value / thisMonthBreakdown.totalGrossComponents) * 100)
                    : 0;
                return (
                  <div key={item.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-300 flex items-center gap-2 truncate">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                        <span className="truncate">{item.name}</span>
                      </span>
                      <span className="font-mono tabular-nums text-white font-semibold shrink-0">
                        {formatQar(item.value)} <span className="text-slate-500 font-normal">({pct}%)</span>
                      </span>
                    </div>
                  </div>
                );
              })}

              <div className="pt-2 mt-2 border-t border-slate-800 space-y-1">
                <div className="flex items-center justify-between text-rose-400">
                  <span>Deductions &amp; Loans</span>
                  <span className="font-mono tabular-nums font-semibold">-{formatQar(currentMonthSummary.deductions)}</span>
                </div>
                <div className="flex items-center justify-between text-emerald-400 font-bold text-sm pt-1">
                  <span>Net Payable</span>
                  <span className="font-mono tabular-nums">{formatQar(currentMonthSummary.netPay)}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Charts Row 2: YTD Cumulative Charts + Real-Time Compliance Warnings Center */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* YTD Cumulative Payroll Trend */}
        <div className="xl:col-span-5 bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
          <div className="pb-3 border-b border-slate-800 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Year-to-Date (YTD) Cumulative ({selectedYear})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Running Gross vs Net Pay cumulative spend ({ytdTotals.monthsCount} months)
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-amber-300 font-semibold">
              {formatQar(ytdTotals.netPay)}
            </span>
          </div>

          <div className="h-64 w-full mt-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={ytdSeries} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="ytdGrossGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0ea5e9" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="ytdNetGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="shortMonth" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} tickFormatter={v => formatCompactQar(Number(v))} />
                <RechartsTooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    fontSize: '12px',
                    color: '#f8fafc'
                  }}
                  formatter={(value: any, name: any) => [formatQar(Number(value)), String(name)]}
                />
                <Area
                  type="monotone"
                  dataKey="cumGross"
                  name="YTD Gross Payroll"
                  stroke="#0ea5e9"
                  strokeWidth={2}
                  fill="url(#ytdGrossGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="cumNet"
                  name="YTD Net Disbursed"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill="url(#ytdNetGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* Compact YTD Totals Summary Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 mt-3 border-t border-slate-800/80 text-xs">
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5">
              <span className="text-[11px] text-slate-400 block">YTD Basic</span>
              <span className="font-mono tabular-nums font-bold text-white mt-0.5 block">
                {formatQar(ytdTotals.basic)}
              </span>
            </div>
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5">
              <span className="text-[11px] text-slate-400 block">YTD Allow. &amp; OT</span>
              <span className="font-mono tabular-nums font-bold text-emerald-300 mt-0.5 block">
                {formatQar(ytdTotals.allowancesAndOt)}
              </span>
            </div>
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-2.5">
              <span className="text-[11px] text-slate-400 block">YTD Deductions</span>
              <span className="font-mono tabular-nums font-bold text-rose-400 mt-0.5 block">
                {formatQar(ytdTotals.deductions)}
              </span>
            </div>
          </div>
        </div>

        {/* Real-Time Workforce & WPS Compliance Warnings (Direct Employee Directory Links) */}
        <div
          id="payroll-compliance-warnings"
          className="xl:col-span-7 bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between"
        >
          <div className="space-y-3 pb-3 border-b border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>Payroll Readiness &amp; Employee Compliance Warnings</span>
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Live audit of {complianceAudit.activeCount} active staff synced directly with Employee Directory
                </p>
              </div>

              <button
                type="button"
                onClick={() => onNavigateTab('employees', undefined, warningCategory)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Open Filtered in Directory</span>
                <ChevronRight className="w-3.5 h-3.5 shrink-0" />
              </button>
            </div>

            {/* Summary Warning Category Selector Cards / Tabs */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-xs">
              {[
                { id: 'all' as const, label: 'All Alerts', count: complianceAudit.counts.all, icon: AlertTriangle, accent: 'text-amber-300' },
                { id: 'missing-bank' as const, label: 'No Bank / IBAN', count: complianceAudit.counts['missing-bank'], icon: CreditCard, accent: 'text-rose-300' },
                { id: 'missing-qid' as const, label: 'No QID Number', count: complianceAudit.counts['missing-qid'], icon: IdCard, accent: 'text-orange-300' },
                { id: 'expiring-contract' as const, label: 'Expiring Contracts', count: complianceAudit.counts['expiring-contract'], icon: FileWarning, accent: 'text-amber-300' },
                { id: 'expiring-docs' as const, label: 'Expiring QID / Docs', count: complianceAudit.counts['expiring-docs'], icon: Calendar, accent: 'text-sky-300' }
              ].map(cat => {
                const Icon = cat.icon;
                const active = warningCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setWarningCategory(cat.id)}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      active
                        ? 'bg-slate-800 border-amber-400/50 text-white'
                        : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${cat.accent}`} />
                      <span className="font-mono tabular-nums font-bold text-sm text-white">{cat.count}</span>
                    </div>
                    <span className="text-[11px] font-medium block mt-1 truncate">{cat.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2">
              <input
                type="text"
                value={warningSearch}
                onChange={e => setWarningSearch(e.target.value)}
                placeholder="Filter warnings by employee name, ID, department or reason..."
                className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500/60"
              />
            </div>
          </div>

          {/* Scrollable Real-Time Warning Rows */}
          <div className="divide-y divide-slate-800/80 max-h-64 overflow-y-auto mt-2 pr-1">
            {filteredWarnings.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                No compliance warnings match the selected filter. All active records in this category are compliant.
              </div>
            ) : (
              filteredWarnings.map(item => (
                <div
                  key={item.id}
                  className="py-2.5 flex items-center justify-between gap-3 hover:bg-slate-800/40 px-2 rounded-lg transition"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono tabular-nums text-amber-400 font-semibold shrink-0">
                        #{item.emp.empNo}
                      </span>
                      <span className="font-semibold text-white truncate">{item.emp.name}</span>
                      <span className="text-slate-500 hidden sm:inline">·</span>
                      <span className="text-slate-400 text-[11px] truncate hidden sm:inline">
                        {item.emp.department}
                      </span>
                    </div>
                    <div className="text-[11px] mt-0.5 flex flex-wrap items-center gap-x-2">
                      <span className={item.severity === 'critical' ? 'text-rose-400 font-semibold' : 'text-amber-300 font-semibold'}>
                        {item.reason}
                      </span>
                      <span className="text-slate-500">·</span>
                      <span className="text-slate-400 truncate">{item.detail}</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigateTab('employees', item.emp.id, warningCategory)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 hover:text-white border border-slate-700 text-[11px] font-semibold transition flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    title={`Open ${item.emp.name} in Employee Directory to resolve`}
                  >
                    <span>Fix in Directory</span>
                    <ArrowUpRight className="w-3 h-3 shrink-0" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
