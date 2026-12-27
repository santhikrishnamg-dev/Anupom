import React, { useState, useMemo, useEffect } from 'react';
import { 
  X, 
  Calendar, 
  FileSpreadsheet, 
  ShieldCheck, 
  Clock, 
  Building2, 
  Users, 
  CheckSquare, 
  Square, 
  Search, 
  TrendingUp, 
  TrendingDown, 
  Award, 
  DollarSign, 
  CheckCircle2, 
  AlertCircle,
  Sparkles,
  Info
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { Employee } from '../types';
import { getTodayISO } from '../utils/eosbCalculator';
import {
  getQatarTodayISO,
  parseISODateParts,
  daysInCalendarMonth,
  addMonthsISO,
  diffDaysISO,
  isEmployeeRecordActive
} from '../utils/qatarDateMoney';
import { exportEOSBDraftReportToExcel, getEosbProjectedRow, EosbProjectedRow } from '../utils/eosbDraftExcelExporter';
import { ExcelDownloadIcon } from './FileDownloadIcons';
import { getCompanyShortName } from '../utils/companyBrandSync';

interface DraftEOSBReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSelectedEmpIds?: string[];
}

export const DraftEOSBReportModal: React.FC<DraftEOSBReportModalProps> = ({
  isOpen,
  onClose,
  initialSelectedEmpIds = []
}) => {
  const { 
    employees, 
    company, 
    loans, 
    calculateEOSBLiability, 
    calculateAccruedLeave 
  } = useHR();

  // Active workforce only (excludes Inactive/Terminated/Resigned/Separated/Left and is_active=false)
  const activeEmployees = useMemo(() => {
    return employees.filter(isEmployeeRecordActive);
  }, [employees]);

  // Compute future date presets anchored to Asia/Qatar today
  const todayISO = getQatarTodayISO();
  const todayParts = parseISODateParts(todayISO) || { year: 2026, month: 1, day: 1 };
  const presets = useMemo(() => {
    const endDay = daysInCalendarMonth(todayParts.year, todayParts.month);
    const endOfMonth = `${String(todayParts.year).padStart(4, '0')}-${String(todayParts.month).padStart(2, '0')}-${String(endDay).padStart(2, '0')}`;
    const endOfYear = `${String(todayParts.year).padStart(4, '0')}-12-31`;
    const plus6Months = addMonthsISO(todayISO, 6);
    const plus1Year = addMonthsISO(todayISO, 12);
    const plus2Years = addMonthsISO(todayISO, 24);

    return {
      today: todayISO,
      endOfMonth,
      endOfYear,
      plus6Months,
      plus1Year,
      plus2Years
    };
  }, [todayISO, todayParts.year, todayParts.month]);

  // Default target date: End of Year (or +6 Months if currently December)
  const [targetDate, setTargetDate] = useState<string>(() => {
    return todayParts.month === 12 ? presets.plus6Months : presets.endOfYear;
  });

  // Scope: 'all_active' | 'eligible_only' | 'selected'
  const [scope, setScope] = useState<'all_active' | 'eligible_only' | 'selected'>(
    initialSelectedEmpIds && initialSelectedEmpIds.length > 0 ? 'selected' : 'all_active'
  );

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set(initialSelectedEmpIds));
  const [scenarioName, setScenarioName] = useState<string>('Workforce EOSB Draft Projection');
  const [includeDepartmentBreakdown, setIncludeDepartmentBreakdown] = useState<boolean>(true);
  const [searchEmployeeQuery, setSearchEmployeeQuery] = useState<string>('');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportSuccessMsg, setExportSuccessMsg] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Sync initialSelectedEmpIds when modal opens or initial selection changes + Escape handler
  useEffect(() => {
    if (initialSelectedEmpIds && initialSelectedEmpIds.length > 0) {
      setSelectedIds(new Set(initialSelectedEmpIds));
      setScope('selected');
    }
  }, [initialSelectedEmpIds, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  // Compute which employees are in scope
  const targetEmployees = useMemo(() => {
    if (scope === 'selected') {
      return activeEmployees.filter(emp => selectedIds.has(emp.id));
    }
    if (scope === 'eligible_only') {
      return activeEmployees.filter(emp => {
        const calc = calculateEOSBLiability(emp, targetDate);
        return calc.isEligible;
      });
    }
    return activeEmployees;
  }, [activeEmployees, scope, selectedIds, targetDate, calculateEOSBLiability]);

  // Calculate live projection figures for all in-scope employees
  const projectedData = useMemo(() => {
    const rows: EosbProjectedRow[] = targetEmployees.map((emp, idx) =>
      getEosbProjectedRow(emp, targetDate, loans, calculateEOSBLiability, calculateAccruedLeave, idx + 1)
    );

    const totalHeadcount = rows.length;
    const eligibleCount = rows.filter(r => r.calc.isEligible).length;
    const underOneYearCount = rows.filter(r => r.calc.isAnupomSponsored && !r.calc.hasCompletedOneYear).length;
    const nonAnupomCount = rows.filter(r => !r.calc.isAnupomSponsored).length;

    const totalBasic = rows.reduce((s, r) => s + (r.emp.basicSalary || 0), 0);
    const totalGratuity = rows.reduce((s, r) => s + (r.calc.isEligible ? r.calc.totalGratuityQAR : 0), 0);
    const totalLeaveLiability = rows.reduce((s, r) => s + r.leaveEncashment, 0);
    const totalLoans = rows.reduce((s, r) => s + r.pendingLoans, 0);
    const totalNetPayout = rows.reduce((s, r) => s + r.netPayout, 0);

    return {
      rows,
      totalHeadcount,
      eligibleCount,
      underOneYearCount,
      nonAnupomCount,
      totalBasic,
      totalGratuity,
      totalLeaveLiability,
      totalLoans,
      totalNetPayout
    };
  }, [targetEmployees, targetDate, loans, calculateEOSBLiability, calculateAccruedLeave]);

  // Format date helper for human reading (timezone-safe)
  const formattedTargetDate = useMemo(() => {
    const p = parseISODateParts(targetDate);
    if (!p) return targetDate;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${p.day} ${months[p.month - 1]} ${p.year}`;
  }, [targetDate]);

  // Calendar day difference from Asia/Qatar today
  const timeDifferenceText = useMemo(() => {
    const diffDays = diffDaysISO(todayISO, targetDate);
    if (diffDays === null) return '';
    if (diffDays === 0) return 'Today (Current Baseline)';
    if (diffDays < 0) return `${Math.abs(diffDays)} days in the past`;
    if (diffDays < 31) return `+${diffDays} days from now`;
    const diffMonths = Math.round(diffDays / 30.4);
    if (diffMonths < 12) return `+${diffMonths} month${diffMonths > 1 ? 's' : ''} ahead`;
    const diffYears = (diffDays / 365.25).toFixed(1);
    return `+${diffYears} years ahead`;
  }, [targetDate, todayISO]);

  // Toggle single employee in selection
  const toggleEmployeeSelection = (empId: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(empId)) {
        next.delete(empId);
      } else {
        next.add(empId);
      }
      return next;
    });
  };

  // Select all / Deselect all
  const selectAllActive = () => {
    setSelectedIds(new Set(activeEmployees.map(e => e.id)));
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  // Filtered employees for the employee selection picker
  const filteredPickerEmployees = useMemo(() => {
    if (!searchEmployeeQuery) return activeEmployees;
    const q = searchEmployeeQuery.toLowerCase();
    return activeEmployees.filter(emp =>
      emp.name.toLowerCase().includes(q) ||
      emp.empNo.toLowerCase().includes(q) ||
      (emp.qid || '').includes(q) ||
      (emp.department || '').toLowerCase().includes(q)
    );
  }, [activeEmployees, searchEmployeeQuery]);

  // Trigger export
  const handleExportExcel = async () => {
    if (targetEmployees.length === 0) {
      setErrorMessage('Please select at least 1 employee to export.');
      return;
    }

    setErrorMessage(null);
    setIsExporting(true);

    try {
      let scopeLabel = `Active Workforce (${targetEmployees.length} Staff)`;
      if (scope === 'selected') {
        scopeLabel = `Selected Employees (${targetEmployees.length} Staff)`;
      } else if (scope === 'eligible_only') {
        scopeLabel = `Eligible Staff Only (${targetEmployees.length} Staff)`;
      }

      await exportEOSBDraftReportToExcel(targetEmployees, {
        targetDate,
        company,
        loans,
        calculateEOSB: (emp, asOf) => calculateEOSBLiability(emp, asOf),
        calculateLeave: (emp, asOf) => calculateAccruedLeave(emp, asOf),
        scopeLabel,
        scenarioName: scenarioName || `EOSB Draft Projection (${targetDate})`,
        includeDepartmentBreakdown
      });

      setExportSuccessMsg(`Draft EOSB Excel report downloaded successfully for ${targetEmployees.length} employees as of ${targetDate}!`);
      setTimeout(() => setExportSuccessMsg(null), 6000);
    } catch (err: any) {
      console.error('Error generating Excel EOSB draft:', err);
      setErrorMessage(err.message || 'Failed to generate Excel report. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-4xl bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden my-auto max-h-[92vh] flex flex-col">
        
        {/* MODAL HEADER */}
        <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 px-6 py-5 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-500/20 via-emerald-500/10 to-blue-500/20 border border-amber-500/30 flex items-center justify-center shadow-inner">
              <FileSpreadsheet className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-bold text-white tracking-tight">
                  Excel EOSB Draft Report Generator
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 flex items-center space-x-1">
                  <Sparkles className="w-3 h-3" />
                  <span>Future Date Projection</span>
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Simulate and export statutory End-of-Service Benefits (Art. 54) & Leave Encashment (Art. 79) for all or selected employees.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
            title="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* MODAL BODY (SCROLLABLE) */}
        <div className="p-6 space-y-6 overflow-y-auto flex-1 text-xs text-slate-300">
          
          {/* SUCCESS NOTIFICATION */}
          {exportSuccessMsg && (
            <div className="bg-emerald-950/70 border border-emerald-500/50 rounded-2xl p-4 flex items-start space-x-3 text-emerald-200 animate-fadeIn">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-bold text-sm text-emerald-300">Report Generated & Downloaded!</p>
                <p className="text-xs text-emerald-300/80 mt-0.5">{exportSuccessMsg}</p>
              </div>
            </div>
          )}

          {/* ERROR NOTIFICATION */}
          {errorMessage && (
            <div className="bg-rose-950/70 border border-rose-500/50 rounded-2xl p-4 flex items-start space-x-3 text-rose-200 animate-fadeIn">
              <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-bold text-sm text-rose-300">Validation Error</p>
                <p className="text-xs text-rose-300/80 mt-0.5">{errorMessage}</p>
              </div>
            </div>
          )}

          {/* STEP 1: FUTURE AS-OF PROJECTION DATE */}
          <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center space-x-2">
                <Calendar className="w-4 h-4 text-cyan-400" />
                <span className="font-bold text-white text-xs uppercase tracking-wider">
                  1. Future As-Of Projection Date (Simulation Cut-off)
                </span>
              </div>
              <span className="text-[11px] font-mono text-cyan-300 bg-cyan-950/60 border border-cyan-800/60 px-2.5 py-0.5 rounded-full">
                {timeDifferenceText}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              <div className="sm:col-span-1">
                <label className="text-[11px] text-slate-400 font-medium block mb-1">
                  Target Projection Date:
                </label>
                <input
                  type="date"
                  value={targetDate}
                  onChange={e => setTargetDate(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono font-semibold focus:ring-1 focus:ring-cyan-500 focus:outline-none"
                />
              </div>

              {/* Quick Presets */}
              <div className="sm:col-span-2">
                <label className="text-[11px] text-slate-400 font-medium block mb-1">
                  Quick Future Presets:
                </label>
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setTargetDate(presets.today)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                      targetDate === presets.today
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 font-bold'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetDate(presets.endOfMonth)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                      targetDate === presets.endOfMonth
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 font-bold'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    Month-End
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetDate(presets.endOfYear)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                      targetDate === presets.endOfYear
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 font-bold'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    Year-End {todayParts.year}
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetDate(presets.plus6Months)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                      targetDate === presets.plus6Months
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 font-bold'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    +6 Months
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetDate(presets.plus1Year)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                      targetDate === presets.plus1Year
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 font-bold'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    +1 Year Ahead
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetDate(presets.plus2Years)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition ${
                      targetDate === presets.plus2Years
                        ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 font-bold'
                        : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    +2 Years
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-slate-900/60 border border-slate-800/80 rounded-xl p-3 flex items-start space-x-2.5 text-[11px] text-slate-400">
              <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" />
              <span>
                All continuous service periods, 1-year eligibility rules, and statutory leave accruals will be calculated as if the employment continued uninterrupted up to <strong>{formattedTargetDate}</strong>.
              </span>
            </div>
          </div>

          {/* STEP 2: EMPLOYEE SELECTION & SCOPE */}
          <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <Users className="w-4 h-4 text-emerald-400" />
                <span className="font-bold text-white text-xs uppercase tracking-wider">
                  2. Select Employee Scope
                </span>
              </div>
              <span className="text-slate-400 text-[11px]">
                {targetEmployees.length} of {activeEmployees.length} active employees selected
              </span>
            </div>

            {/* Scope Radio Options */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => setScope('all_active')}
                className={`p-3 rounded-xl border text-left transition flex flex-col justify-between ${
                  scope === 'all_active'
                    ? 'bg-emerald-950/40 border-emerald-500/50 text-white shadow-sm'
                    : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-xs text-white">All Active Employees</span>
                  {scope === 'all_active' && <CheckSquare className="w-4 h-4 text-emerald-400" />}
                </div>
                <p className="text-[10px] text-slate-400">
                  Full workforce master draft register ({activeEmployees.length} active staff)
                </p>
              </button>

              <button
                type="button"
                onClick={() => setScope('eligible_only')}
                className={`p-3 rounded-xl border text-left transition flex flex-col justify-between ${
                  scope === 'eligible_only'
                    ? 'bg-emerald-950/40 border-emerald-500/50 text-white shadow-sm'
                    : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-xs text-white">Eligible Only</span>
                  {scope === 'eligible_only' && <CheckSquare className="w-4 h-4 text-emerald-400" />}
                </div>
                <p className="text-[10px] text-slate-400">
                  {getCompanyShortName(company?.name)} sponsored staff with &ge;1 yr service as of {formattedTargetDate}
                </p>
              </button>

              <button
                type="button"
                onClick={() => setScope('selected')}
                className={`p-3 rounded-xl border text-left transition flex flex-col justify-between ${
                  scope === 'selected'
                    ? 'bg-emerald-950/40 border-emerald-500/50 text-white shadow-sm'
                    : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="font-bold text-xs text-white">Custom Selection</span>
                  {scope === 'selected' && <CheckSquare className="w-4 h-4 text-emerald-400" />}
                </div>
                <p className="text-[10px] text-slate-400">
                  Pick specific employees ({selectedIds.size} currently checked)
                </p>
              </button>
            </div>

            {/* Custom Employee Selector Drawer if scope === 'selected' */}
            {scope === 'selected' && (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center space-x-2 flex-1 max-w-sm">
                    <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      placeholder="Filter employees by Name, Emp No, Dept..."
                      value={searchEmployeeQuery}
                      onChange={e => setSearchEmployeeQuery(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1 text-xs text-white focus:outline-none"
                    />
                  </div>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={selectAllActive}
                      className="text-[11px] text-cyan-400 hover:text-cyan-300 font-semibold"
                    >
                      Select All ({activeEmployees.length})
                    </button>
                    <span className="text-slate-600">•</span>
                    <button
                      type="button"
                      onClick={clearSelection}
                      className="text-[11px] text-slate-400 hover:text-rose-400 font-semibold"
                    >
                      Clear Selection
                    </button>
                  </div>
                </div>

                <div className="max-h-48 overflow-y-auto divide-y divide-slate-800/80 border border-slate-800/80 rounded-lg">
                  {filteredPickerEmployees.map(emp => {
                    const isChecked = selectedIds.has(emp.id);
                    return (
                      <div
                        key={emp.id}
                        onClick={() => toggleEmployeeSelection(emp.id)}
                        className={`px-3 py-2 flex items-center justify-between cursor-pointer transition ${
                          isChecked ? 'bg-emerald-950/20 text-white' : 'hover:bg-slate-800/40 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center space-x-2.5">
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4 text-emerald-400 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-600 shrink-0" />
                          )}
                          <div>
                            <span className="font-semibold text-xs">{emp.name}</span>
                            <span className="text-[10px] text-slate-400 ml-2 font-mono">({emp.empNo})</span>
                            <p className="text-[10px] text-slate-500">{emp.designation} • {emp.project || emp.department}</p>
                          </div>
                        </div>
                        <span className="text-[10px] font-mono text-slate-400">DOJ: {emp.doj}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* STEP 3: LIVE PROJECTION SUMMARY KPI CARDS */}
          <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white text-xs uppercase tracking-wider flex items-center space-x-2">
                <TrendingUp className="w-4 h-4 text-amber-400" />
                <span>3. Live Projected Liability as of {formattedTargetDate}</span>
              </span>
              <span className="text-[11px] text-slate-400 font-mono">
                {projectedData.eligibleCount} Eligible / {projectedData.totalHeadcount} Staff
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-slate-900 border border-slate-800 p-3 rounded-xl">
                <span className="text-[10px] text-amber-400 font-semibold uppercase block">Projected Gratuity (Art. 54)</span>
                <p className="text-base font-bold text-amber-300 font-mono mt-0.5">
                  QAR {projectedData.totalGratuity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
                <span className="text-[9px] text-slate-500">21 days basic wage / yr</span>
              </div>

              <div className="bg-slate-900 border border-slate-800 p-3 rounded-xl">
                <span className="text-[10px] text-emerald-400 font-semibold uppercase block">Leave Encashment (Art. 79)</span>
                <p className="text-base font-bold text-emerald-300 font-mono mt-0.5">
                  QAR {projectedData.totalLeaveLiability.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
                <span className="text-[9px] text-slate-500">Accrued leave days &times; basic/30</span>
              </div>

              <div className="bg-slate-900 border border-slate-800 p-3 rounded-xl">
                <span className="text-[10px] text-rose-400 font-semibold uppercase block">Active Loan Deductions</span>
                <p className="text-base font-bold text-rose-300 font-mono mt-0.5">
                  QAR {projectedData.totalLoans.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
                <span className="text-[9px] text-slate-500">Pending balances deducted</span>
              </div>

              <div className="bg-gradient-to-br from-emerald-950/60 to-slate-900 border border-emerald-500/40 p-3 rounded-xl shadow-inner">
                <span className="text-[10px] text-emerald-300 font-bold uppercase block">Net Projected Settlement</span>
                <p className="text-lg font-bold text-emerald-200 font-mono mt-0.5">
                  QAR {projectedData.totalNetPayout.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
                <span className="text-[9px] text-emerald-400/80">Estimated net disbursal pool</span>
              </div>
            </div>
          </div>

          {/* STEP 4: EXPORT CONFIGURATION */}
          <div className="bg-slate-950/60 border border-slate-800/80 rounded-2xl p-5 space-y-3">
            <span className="font-bold text-white text-xs uppercase tracking-wider block">
              4. Report Title & Worksheet Options
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-slate-400 block mb-1">Scenario / Report Name:</label>
                <input
                  type="text"
                  value={scenarioName}
                  onChange={e => setScenarioName(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none"
                  placeholder="e.g. Year-End 2026 EOSB Provisioning"
                />
              </div>

              <div className="flex flex-col justify-end space-y-2">
                <label className="flex items-center space-x-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDepartmentBreakdown}
                    onChange={e => setIncludeDepartmentBreakdown(e.target.checked)}
                    className="rounded border-slate-700 text-emerald-500 focus:ring-0"
                  />
                  <span>Include "Department Summary" aggregation tab in Excel</span>
                </label>
              </div>
            </div>
          </div>
        </div>

        {/* MODAL FOOTER */}
        <div className="bg-slate-950 px-6 py-4 border-t border-slate-800 flex items-center justify-between flex-wrap gap-3 shrink-0">
          <div className="text-xs text-slate-400">
            <span>Ready to project for <strong className="text-white">{targetEmployees.length}</strong> staff as of <strong className="text-cyan-300">{formattedTargetDate}</strong></span>
          </div>

          <div className="flex items-center space-x-2.5">
            <button
              type="button"
              onClick={onClose}
              className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl text-xs font-semibold transition"
            >
              Cancel
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExporting || targetEmployees.length === 0}
              className="bg-emerald-600 hover:bg-emerald-500 text-white px-5 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow-lg shadow-emerald-600/20 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <ExcelDownloadIcon size={18} className={isExporting ? 'animate-bounce' : 'drop-shadow-sm'} />
              <span>{isExporting ? 'Generating Excel Workbook...' : 'Download Excel Draft Report (.xlsx)'}</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
