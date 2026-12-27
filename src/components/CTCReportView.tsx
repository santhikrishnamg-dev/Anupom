import React, { useState, useMemo, useEffect } from 'react';
import { useHR } from '../context/HRContext';
import { Employee, PayrollAdjustmentRecord } from '../types';
import { getQatarTodayISO, parseISODateParts } from '../utils/qatarDateMoney';
import { 
  CTCRow, 
  CTCMatrixSummary, 
  calculateCTCRow, 
  calculateMatrixSummary, 
  getDefaultQatarCTCMatrix, 
  syncAllEmployeesFromPayroll,
  createCTCRowFromEmployeePayroll,
  extractEmployeePayrollComponents,
  EmployeePayrollComponents,
  MasterOverheadMatrix,
  DEFAULT_MASTER_OVERHEAD_MATRIX,
  calculateMasterOverheads,
  applyMasterOverheadsToRow,
  formatQAR, 
  formatNum,
  exportCTCToCSV 
} from '../utils/ctcCalculator';
import { 
  exportCTCToExcel, 
  downloadCTCPdf, 
  downloadIndividualEmployeePdf, 
  downloadIndividualEmployeeExcel 
} from '../utils/ctcExportUtils';
import { 
  openCTCReportPrintWindow, 
  openIndividualEmployeePrintWindow 
} from '../utils/ctcReportPdfGenerator';
import { 
  Calculator, 
  Users, 
  Download, 
  Printer, 
  Plus, 
  Trash2, 
  Copy, 
  RotateCcw, 
  Building2, 
  Search, 
  Filter, 
  ShieldCheck, 
  TrendingUp, 
  PieChart, 
  CheckCircle2, 
  AlertCircle, 
  Briefcase, 
  DollarSign, 
  Layers, 
  ChevronRight, 
  HelpCircle,
  FileSpreadsheet,
  ArrowUpDown,
  Edit3,
  Sliders,
  Save,
  Maximize2,
  UserCheck,
  RefreshCw,
  FileText,
  Calendar,
  Check,
  Zap,
  Sparkles,
  User,
  CheckSquare,
  Square,
  X,
  Eye,
  ListFilter,
  CheckCheck,
  Plane
} from 'lucide-react';
import { PdfDownloadIcon, ExcelDownloadIcon } from './FileDownloadIcons';
import { DraftProjectCTCReportView } from './ctc/DraftProjectCTCReportView';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';
import { 
  ResponsiveContainer, 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip as RechartsTooltip, 
  Legend, 
  PieChart as RechartsPieChart, 
  Pie, 
  Cell 
} from 'recharts';

const LOCAL_STORAGE_KEY = 'anupom_hrms_ctc_matrix_v2';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export const CTCReportView: React.FC = () => {
  const { 
    company, 
    employees = [], 
    payrollAdjustments = {}, 
    payrollApprovals = {},
    employeeHistory = [],
    employeeChangeLogs = [],
    projects = [],
    selectedPayrollMonth,
    selectedPayrollYear,
    departments = [] 
  } = useHR();

  // Payroll Period Selection (defaults to active payroll period / current month in Asia/Qatar)
  const [selectedMonth, setSelectedMonth] = useState(
    () => selectedPayrollMonth || MONTH_NAMES[parseISODateParts(getQatarTodayISO()).month - 1] || 'November'
  );
  const [selectedYear, setSelectedYear] = useState(
    () => selectedPayrollYear || parseISODateParts(getQatarTodayISO()).year || 2026
  );

  const userEditedMasterRef = React.useRef(false);
  const userEditedRowsRef = React.useRef(false);

  // Master Overhead Matrix State (Air Ticket=1200/24, QID=1220/12, Insurance=45/12, PPE=200/6, Camp Acc.=2300/4, Mess=16X30, Site Transp=2500/5)
  const [masterMatrix, setMasterMatrix] = useState<MasterOverheadMatrix>(() => {
    try {
      const saved = localStorage.getItem('anupom_ctc_master_overhead_matrix_v2');
      if (saved) {
        return { ...DEFAULT_MASTER_OVERHEAD_MATRIX, ...JSON.parse(saved) };
      }
    } catch (e) {
      console.error('Failed to parse saved master matrix:', e);
    }
    return DEFAULT_MASTER_OVERHEAD_MATRIX;
  });

  useEffect(() => {
    if (!userEditedMasterRef.current) return;
    try {
      localStorage.setItem('anupom_ctc_master_overhead_matrix_v2', JSON.stringify(masterMatrix));
    } catch (e) {
      console.error('Failed to persist master matrix:', e);
    }
  }, [masterMatrix]);

  // Calculated master overhead values
  const masterOverheadsCalc = useMemo(() => {
    return calculateMasterOverheads(masterMatrix);
  }, [masterMatrix]);

  // Load from localStorage or initialize from live employees synced with payroll
  const [rows, setRows] = useState<CTCRow[]>(() => {
    let savedRows: CTCRow[] | undefined;
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          savedRows = parsed.map(calculateCTCRow);
        }
      }
    } catch (err) {
      console.error('Failed to parse saved CTC matrix:', err);
    }
    const qParts = parseISODateParts(getQatarTodayISO());
    const initMonth = selectedPayrollMonth || MONTH_NAMES[qParts.month - 1] || 'November';
    const initYear = selectedPayrollYear || qParts.year || 2026;
    if (employees && employees.length > 0) {
      const synced = syncAllEmployeesFromPayroll(
        employees,
        initMonth,
        initYear,
        payrollAdjustments,
        savedRows,
        DEFAULT_MASTER_OVERHEAD_MATRIX,
        employeeHistory,
        payrollApprovals,
        employeeChangeLogs,
        projects
      );
      const customRows = (savedRows || []).filter(
        r => !r.employeeId && !r.empNo && !r.id.startsWith('ctc-emp-') && !r.id.startsWith('ctc-trade-')
      );
      return [...customRows, ...synced];
    }
    return savedRows || getDefaultQatarCTCMatrix();
  });

  // Automatically re-synchronize CTC Matrix whenever employee salaries, career history,
  // payroll adjustments, or selected payroll period change.
  useEffect(() => {
    if (!employees || employees.length === 0) return;
    setRows(prevRows => {
      const customRows = prevRows.filter(
        r => !r.employeeId && !r.empNo && !r.id.startsWith('ctc-emp-') && !r.id.startsWith('ctc-trade-')
      );
      const synced = syncAllEmployeesFromPayroll(
        employees,
        selectedMonth,
        selectedYear,
        payrollAdjustments,
        prevRows,
        masterMatrix,
        employeeHistory,
        payrollApprovals,
        employeeChangeLogs,
        projects
      );
      const nextRows = [...customRows, ...synced];
      if (nextRows.length === prevRows.length && JSON.stringify(nextRows) === JSON.stringify(prevRows)) {
        return prevRows;
      }
      return nextRows;
    });
  }, [employees, employeeHistory, employeeChangeLogs, projects, payrollAdjustments, payrollApprovals, selectedMonth, selectedYear, masterMatrix]);

  // Save only after explicit user edits so fresh browsers don't overwrite cloud data
  useEffect(() => {
    if (!userEditedRowsRef.current) return;
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(rows));
    } catch (err) {
      console.error('Failed to persist CTC matrix:', err);
    }
  }, [rows]);

  // Live hydration from Cloud Firestore mirror
  useEffect(() => {
    const handleMirrorHydrated = (ev: Event) => {
      const keys: string[] | undefined = (ev as CustomEvent)?.detail?.keys;
      let latestMaster = masterMatrix;
      if (!keys || keys.includes('anupom_ctc_master_overhead_matrix_v2')) {
        try {
          const savedM = localStorage.getItem('anupom_ctc_master_overhead_matrix_v2');
          if (savedM) {
            latestMaster = { ...DEFAULT_MASTER_OVERHEAD_MATRIX, ...JSON.parse(savedM) };
            userEditedMasterRef.current = false;
            setMasterMatrix(latestMaster);
          }
        } catch (_) {}
      }
      if (!keys || keys.includes(LOCAL_STORAGE_KEY)) {
        try {
          const savedR = localStorage.getItem(LOCAL_STORAGE_KEY);
          if (savedR) {
            const parsed = JSON.parse(savedR);
            if (Array.isArray(parsed) && parsed.length > 0) {
              const savedRows = parsed.map(calculateCTCRow);
              userEditedRowsRef.current = false;
              if (employees && employees.length > 0) {
                const customRows = savedRows.filter(
                  r => !r.employeeId && !r.empNo && !r.id.startsWith('ctc-emp-') && !r.id.startsWith('ctc-trade-')
                );
                const synced = syncAllEmployeesFromPayroll(
                  employees,
                  selectedMonth,
                  selectedYear,
                  payrollAdjustments,
                  savedRows,
                  latestMaster,
                  employeeHistory,
                  payrollApprovals,
                  employeeChangeLogs,
                  projects
                );
                setRows([...customRows, ...synced]);
              } else {
                setRows(savedRows);
              }
            }
          }
        } catch (_) {}
      }
    };
    window.addEventListener('anupom:mirror-hydrated', handleMirrorHydrated);
    return () => window.removeEventListener('anupom:mirror-hydrated', handleMirrorHydrated);
  }, [employees, employeeHistory, employeeChangeLogs, projects, payrollAdjustments, payrollApprovals, selectedMonth, selectedYear, masterMatrix]);

  // Filtering & View state
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [deptFilter, setDeptFilter] = useState<string>('All');
  const [activeSubTab, setActiveSubTab] = useState<'matrix' | 'draft-local' | 'draft-intl' | 'analytics' | 'guidelines'>('matrix');
  const [viewMode, setViewMode] = useState<'all' | 'direct' | 'statutory' | 'overheads'>('all');
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [editingRowModal, setEditingRowModal] = useState<CTCRow | null>(null);
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);
  const [saveToast, setSaveToast] = useState(false);
  const [toastIsError, setToastIsError] = useState(false);
  const [toastMessage, setToastMessage] = useState('CTC Matrix updated successfully!');
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);

  // Dedicated Employee Scope & Selection Filter: 'all' | 'single' | 'multiple'
  const [employeeSelectionMode, setEmployeeSelectionMode] = useState<'all' | 'single' | 'multiple'>('all');
  const [selectedSingleEmpId, setSelectedSingleEmpId] = useState<string>('');
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [onlyShowSelected, setOnlyShowSelected] = useState<boolean>(false);
  const [isMultiSelectModalOpen, setIsMultiSelectModalOpen] = useState(false);
  const [multiSelectSearch, setMultiSelectSearch] = useState('');
  const [multiSelectDeptFilter, setMultiSelectDeptFilter] = useState('All');
  const [multiSelectCategoryFilter, setMultiSelectCategoryFilter] = useState('All');
  const [batchTarget, setBatchTarget] = useState<'all' | 'selected'>('all');

  // Dedicated Employee Auto-Picker & Calculator Modal State
  const [isEmployeeCalculatorOpen, setIsEmployeeCalculatorOpen] = useState(false);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [calculatedEmployeeRow, setCalculatedEmployeeRow] = useState<CTCRow | null>(null);
  const [extractedPayrollData, setExtractedPayrollData] = useState<EmployeePayrollComponents | null>(null);

  // Batch Parameter adjustment state
  const [batchParams, setBatchParams] = useState({
    overtimeHoursPerDay: 2,
    overtimeMultiplier: 1.25,
    annualAirTicketCost: 1200,
    campAccommodationMonthly: 350,
    campFoodCateringMonthly: 350,
    siteTransportationMonthly: 200,
    supportStaffCostMonthly: 100,
    trainingCostMonthly: 50,
    ppeSafetyGearMonthly: 50,
    visaQidGovtFeesMonthly: 100,
    workmensCompInsuranceMonthly: 50,
    otherOverheadsMonthly: 50
  });

  const triggerToast = (msg: string, isError = false) => {
    setToastMessage(msg);
    setToastIsError(isError);
    setSaveToast(true);
    setTimeout(() => setSaveToast(false), isError ? 4500 : 3000);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showResetConfirmModal) { setShowResetConfirmModal(false); return; }
      if (editingRowModal) { setEditingRowModal(null); return; }
      if (showBatchModal) { setShowBatchModal(false); return; }
      if (isMultiSelectModalOpen) { setIsMultiSelectModalOpen(false); return; }
      if (isEmployeeCalculatorOpen) { setIsEmployeeCalculatorOpen(false); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showResetConfirmModal, editingRowModal, showBatchModal, isMultiSelectModalOpen, isEmployeeCalculatorOpen]);

  // Calculate row on the fly when edited inline
  const handleCellChange = (id: string, field: keyof CTCRow, value: any) => {
    userEditedRowsRef.current = true;
    setRows(prevRows =>
      prevRows.map(row => {
        if (row.id !== id) return row;
        const updated = { ...row, [field]: value };
        return calculateCTCRow(updated);
      })
    );
  };

  // Live recalculation triggered by any change in the Master Overhead Matrix
  const handleMasterMatrixChange = (field: keyof MasterOverheadMatrix, val: number) => {
    const updated = {
      ...masterMatrix,
      [field]: Math.max(0, val)
    };
    userEditedMasterRef.current = true;
    userEditedRowsRef.current = true;
    setMasterMatrix(updated);
    // Real-time automatic cascade recalculation of CTC across all workforce positions!
    setRows(prevRows => prevRows.map(r => applyMasterOverheadsToRow(r, updated)));
    // Also update individual employee calculator row if open
    if (calculatedEmployeeRow) {
      setCalculatedEmployeeRow(applyMasterOverheadsToRow(calculatedEmployeeRow, updated));
    }
  };

  // Sync all employees from current payroll report
  const handleSyncAllFromPayroll = () => {
    const customRows = rows.filter(
      r => !r.employeeId && !r.empNo && !r.id.startsWith('ctc-emp-') && !r.id.startsWith('ctc-trade-')
    );
    const synced = syncAllEmployeesFromPayroll(
      employees,
      selectedMonth,
      selectedYear,
      payrollAdjustments,
      rows,
      masterMatrix,
      employeeHistory,
      payrollApprovals,
      employeeChangeLogs,
      projects
    );
    userEditedRowsRef.current = true;
    setRows([...customRows, ...synced]);
    triggerToast(`Synchronized ${synced.length} employees with ${selectedMonth} ${selectedYear} Payroll Report and Master Overhead Matrix!`);
  };

  // When an employee is chosen in the Employee Selector & Auto-Calculator
  const handleSelectEmployeeForCalculation = (empId: string) => {
    setSelectedEmployeeId(empId);
    if (!empId) {
      setCalculatedEmployeeRow(null);
      setExtractedPayrollData(null);
      return;
    }

    const emp = employees.find(e => e.id === empId);
    if (!emp) return;

    // Check if an existing row already exists in matrix
    const existing = rows.find(r => r.employeeId === emp.id || r.empNo === emp.empNo);

    // 1. Extract raw payroll components from payroll report & career salary timeline
    const payrollComponents = extractEmployeePayrollComponents(emp, selectedMonth, selectedYear, payrollAdjustments, employeeHistory, payrollApprovals, employeeChangeLogs, projects);
    setExtractedPayrollData(payrollComponents);

    // 2. Build or update CTCRow
    const customOverheads = existing ? {
      headCount: existing.headCount,
      calendarDays: existing.calendarDays,
      workingDays: existing.workingDays,
      standardDailyHours: existing.standardDailyHours,
      overtimeHoursPerDay: existing.overtimeHoursPerDay,
      overtimeDaysPerMonth: existing.overtimeDaysPerMonth,
      overtimeMultiplier: existing.overtimeMultiplier,
      leaveDaysPerYear: existing.leaveDaysPerYear,
      gratuityDaysPerYear: existing.gratuityDaysPerYear,
      annualAirTicketCost: existing.annualAirTicketCost,
      airTicketMonthly: existing.airTicketMonthly,
      workmensCompInsuranceMonthly: existing.workmensCompInsuranceMonthly,
      visaQidGovtFeesMonthly: existing.visaQidGovtFeesMonthly,
      ppeSafetyGearMonthly: existing.ppeSafetyGearMonthly,
      campAccommodationMonthly: (existing.housingAllowance > 0) === (payrollComponents.housingAllowance > 0) ? existing.campAccommodationMonthly : undefined,
      campFoodCateringMonthly: (existing.foodAllowance > 0) === (payrollComponents.foodAllowance > 0) ? existing.campFoodCateringMonthly : undefined,
      siteTransportationMonthly: (existing.transportAllowance > 0) === (payrollComponents.transportAllowance > 0) ? existing.siteTransportationMonthly : undefined,
      supportStaffCostMonthly: existing.supportStaffCostMonthly,
      trainingCostMonthly: existing.trainingCostMonthly,
      otherOverheadsMonthly: existing.otherOverheadsMonthly
    } : undefined;

    const row = createCTCRowFromEmployeePayroll(emp, selectedMonth, selectedYear, payrollAdjustments, customOverheads, masterMatrix, employeeHistory, payrollApprovals, employeeChangeLogs, projects);
    setCalculatedEmployeeRow(row);
  };

  // Keep open individual employee calculator automatically synced when salaries or period change
  useEffect(() => {
    if (!isEmployeeCalculatorOpen || !selectedEmployeeId) return;
    const emp = employees.find(e => e.id === selectedEmployeeId);
    if (!emp) return;
    const payrollComponents = extractEmployeePayrollComponents(emp, selectedMonth, selectedYear, payrollAdjustments, employeeHistory, payrollApprovals, employeeChangeLogs, projects);
    setExtractedPayrollData(payrollComponents);
    const existing = rows.find(r => r.employeeId === emp.id || r.empNo === emp.empNo);
    const customOverheads = existing ? {
      headCount: existing.headCount,
      calendarDays: existing.calendarDays,
      workingDays: existing.workingDays,
      standardDailyHours: existing.standardDailyHours,
      overtimeHoursPerDay: existing.overtimeHoursPerDay,
      overtimeDaysPerMonth: existing.overtimeDaysPerMonth,
      overtimeMultiplier: existing.overtimeMultiplier,
      leaveDaysPerYear: existing.leaveDaysPerYear,
      gratuityDaysPerYear: existing.gratuityDaysPerYear,
      annualAirTicketCost: existing.annualAirTicketCost,
      airTicketMonthly: existing.airTicketMonthly,
      workmensCompInsuranceMonthly: existing.workmensCompInsuranceMonthly,
      visaQidGovtFeesMonthly: existing.visaQidGovtFeesMonthly,
      ppeSafetyGearMonthly: existing.ppeSafetyGearMonthly,
      campAccommodationMonthly: (existing.housingAllowance > 0) === (payrollComponents.housingAllowance > 0) ? existing.campAccommodationMonthly : undefined,
      campFoodCateringMonthly: (existing.foodAllowance > 0) === (payrollComponents.foodAllowance > 0) ? existing.campFoodCateringMonthly : undefined,
      siteTransportationMonthly: (existing.transportAllowance > 0) === (payrollComponents.transportAllowance > 0) ? existing.siteTransportationMonthly : undefined,
      supportStaffCostMonthly: existing.supportStaffCostMonthly,
      trainingCostMonthly: existing.trainingCostMonthly,
      otherOverheadsMonthly: existing.otherOverheadsMonthly
    } : undefined;
    setCalculatedEmployeeRow(createCTCRowFromEmployeePayroll(emp, selectedMonth, selectedYear, payrollAdjustments, customOverheads, masterMatrix, employeeHistory, payrollApprovals, employeeChangeLogs, projects));
  }, [isEmployeeCalculatorOpen, selectedEmployeeId, employees, employeeHistory, employeeChangeLogs, projects, payrollAdjustments, payrollApprovals, selectedMonth, selectedYear, masterMatrix]);

  // Update field in the individual employee calculator
  const handleEmployeeCalculatorFieldChange = (field: keyof CTCRow, value: any) => {
    if (!calculatedEmployeeRow) return;
    const updated = calculateCTCRow({
      ...calculatedEmployeeRow,
      [field]: value
    });
    setCalculatedEmployeeRow(updated);
  };

  // Save the calculated employee row into the main CTC matrix table
  const handleSaveCalculatedEmployeeToMatrix = () => {
    if (!calculatedEmployeeRow) return;
    userEditedRowsRef.current = true;
    setRows(prev => {
      const idx = prev.findIndex(r => r.id === calculatedEmployeeRow.id || (r.employeeId && r.employeeId === calculatedEmployeeRow.employeeId));
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = calculatedEmployeeRow;
        return copy;
      }
      return [calculatedEmployeeRow, ...prev];
    });
    triggerToast(`Added ${calculatedEmployeeRow.name} into the CTC Matrix table!`);
    setIsEmployeeCalculatorOpen(false);
  };

  // Add blank position row
  const handleAddRow = () => {
    const newRow = calculateCTCRow({
      name: 'New Site Position',
      designation: 'Technician',
      department: 'Operations Division',
      category: 'Skilled',
      headCount: 1,
      basicSalary: 1500,
      calendarDays: 30,
      workingDays: 26,
      standardDailyHours: 8,
      overtimeHoursPerDay: 2,
      overtimeDaysPerMonth: 26,
      overtimeMultiplier: 1.25,
      foodAllowance: 0,
      housingAllowance: 0,
      transportAllowance: 0,
      otherAllowance: 0,
      leaveDaysPerYear: 30,
      gratuityDaysPerYear: 21,
      annualAirTicketCost: 1200,
      workmensCompInsuranceMonthly: 50,
      visaQidGovtFeesMonthly: 100,
      ppeSafetyGearMonthly: 50,
      campAccommodationMonthly: 350,
      campFoodCateringMonthly: 350,
      siteTransportationMonthly: 200,
      otherOverheadsMonthly: 50,
      notes: 'Custom position entry'
    });
    userEditedRowsRef.current = true;
    setRows(prev => [newRow, ...prev]);
    triggerToast('New custom position row added.');
  };

  // Duplicate row
  const handleDuplicateRow = (row: CTCRow) => {
    const dup = calculateCTCRow({
      ...row,
      id: `ctc-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: `${row.name} (Copy)`
    });
    userEditedRowsRef.current = true;
    setRows(prev => [dup, ...prev]);
    triggerToast(`Duplicated ${row.name}`);
  };

  // Delete row
  const handleDeleteRow = (id: string) => {
    if (rows.length <= 1) {
      triggerToast('At least one employee/position row must remain in the CTC matrix.', true);
      return;
    }
    userEditedRowsRef.current = true;
    setRows(prev => prev.filter(r => r.id !== id));
    triggerToast('Position row removed.');
  };

  // Reset to Qatar Default Matrix
  const handleResetToQatarDefault = () => {
    setShowResetConfirmModal(true);
  };

  const confirmResetToQatarDefault = () => {
    const def = getDefaultQatarCTCMatrix();
    userEditedRowsRef.current = true;
    setRows(def);
    setShowResetConfirmModal(false);
    triggerToast('Reset to default Qatar trade matrix.');
  };

  // Apply Batch Parameters across rows (all or selected)
  const handleApplyBatchParameters = () => {
    const isTargetingSelected = batchTarget === 'selected' && selectedRowIds.length > 0;
    const targetCount = isTargetingSelected ? selectedRowIds.length : rows.length;

    userEditedRowsRef.current = true;
    setRows(prevRows =>
      prevRows.map(row => {
        if (isTargetingSelected && !selectedRowIds.includes(row.id)) {
          return row;
        }
        const isStaff = row.category === 'Staff';
        return calculateCTCRow({
          ...row,
          overtimeHoursPerDay: isStaff ? row.overtimeHoursPerDay : batchParams.overtimeHoursPerDay,
          overtimeMultiplier: batchParams.overtimeMultiplier,
          annualAirTicketCost: isStaff ? row.annualAirTicketCost : batchParams.annualAirTicketCost,
          campAccommodationMonthly: (row.housingAllowance > 0 || isStaff) ? row.campAccommodationMonthly : batchParams.campAccommodationMonthly,
          campFoodCateringMonthly: (row.foodAllowance > 0 || isStaff) ? row.campFoodCateringMonthly : batchParams.campFoodCateringMonthly,
          siteTransportationMonthly: (row.transportAllowance > 0 || isStaff) ? row.siteTransportationMonthly : batchParams.siteTransportationMonthly,
          supportStaffCostMonthly: batchParams.supportStaffCostMonthly,
          trainingCostMonthly: batchParams.trainingCostMonthly,
          ppeSafetyGearMonthly: batchParams.ppeSafetyGearMonthly,
          visaQidGovtFeesMonthly: batchParams.visaQidGovtFeesMonthly,
          workmensCompInsuranceMonthly: batchParams.workmensCompInsuranceMonthly,
          otherOverheadsMonthly: batchParams.otherOverheadsMonthly
        });
      })
    );
    setShowBatchModal(false);
    triggerToast(isTargetingSelected 
      ? `Batch parameters applied to ${targetCount} selected employee(s).`
      : 'Batch parameters applied to all workforce positions.'
    );
  };

  // Toggle individual row selection
  const toggleRowSelection = (rowId: string) => {
    setSelectedRowIds(prev =>
      prev.includes(rowId) ? prev.filter(id => id !== rowId) : [...prev, rowId]
    );
  };

  // Filtered rows based on search, category, department, and employee scope
  const filteredRows = useMemo(() => {
    return rows.filter(r => {
      // 1. Employee Scope / Selection filter
      if (employeeSelectionMode === 'single' && selectedSingleEmpId) {
        const matchesSingle = 
          r.id === selectedSingleEmpId || 
          r.employeeId === selectedSingleEmpId || 
          (r.empNo && r.empNo === selectedSingleEmpId);
        if (!matchesSingle) return false;
      } else if (employeeSelectionMode === 'multiple') {
        if (selectedRowIds.length > 0 && !selectedRowIds.includes(r.id) && !selectedRowIds.includes(r.employeeId || '')) {
          return false;
        }
      }

      // If "onlyShowSelected" toggle is turned on from row checkboxes
      if (onlyShowSelected && selectedRowIds.length > 0) {
        if (!selectedRowIds.includes(r.id) && !selectedRowIds.includes(r.employeeId || '')) {
          return false;
        }
      }

      // 2. Search query filter
      const matchesSearch = 
        r.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.designation.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.department.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (r.empNo && r.empNo.toLowerCase().includes(searchQuery.toLowerCase()));

      // 3. Category & Department filters
      const matchesCategory = categoryFilter === 'All' || r.category === categoryFilter;
      const matchesDept = deptFilter === 'All' || r.department === deptFilter;

      return matchesSearch && matchesCategory && matchesDept;
    });
  }, [rows, employeeSelectionMode, selectedSingleEmpId, selectedRowIds, onlyShowSelected, searchQuery, categoryFilter, deptFilter]);

  // Selected helper list and combined CTC
  const selectedRowsList = useMemo(() => {
    return rows.filter(r => selectedRowIds.includes(r.id) || selectedRowIds.includes(r.employeeId || ''));
  }, [rows, selectedRowIds]);

  const selectedCombinedMonthlyCTC = useMemo(() => {
    return selectedRowsList.reduce((sum, r) => sum + r.totalMonthlyCtc, 0);
  }, [selectedRowsList]);

  const selectedSingleRow = useMemo(() => {
    if (!selectedSingleEmpId) return null;
    return rows.find(r => r.id === selectedSingleEmpId || r.employeeId === selectedSingleEmpId || (r.empNo && r.empNo === selectedSingleEmpId)) || null;
  }, [rows, selectedSingleEmpId]);

  // Selection toggle for all filtered rows
  const isAllFilteredSelected = useMemo(() => {
    return filteredRows.length > 0 && filteredRows.every(r => selectedRowIds.includes(r.id));
  }, [filteredRows, selectedRowIds]);

  const isSomeFilteredSelected = useMemo(() => {
    return filteredRows.some(r => selectedRowIds.includes(r.id)) && !isAllFilteredSelected;
  }, [filteredRows, selectedRowIds, isAllFilteredSelected]);

  const toggleSelectAllFiltered = () => {
    const visibleIds = filteredRows.map(r => r.id);
    if (isAllFilteredSelected) {
      setSelectedRowIds(prev => prev.filter(id => !visibleIds.includes(id)));
    } else {
      setSelectedRowIds(prev => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  // Filtered employees for the Multi-Select modal
  const modalFilteredEmployees = useMemo(() => {
    return rows.filter(r => {
      const matchesSearch = 
        r.name.toLowerCase().includes(multiSelectSearch.toLowerCase()) ||
        r.designation.toLowerCase().includes(multiSelectSearch.toLowerCase()) ||
        r.department.toLowerCase().includes(multiSelectSearch.toLowerCase()) ||
        (r.empNo && r.empNo.toLowerCase().includes(multiSelectSearch.toLowerCase()));

      const matchesDept = multiSelectDeptFilter === 'All' || r.department === multiSelectDeptFilter;
      const matchesCat = multiSelectCategoryFilter === 'All' || r.category === multiSelectCategoryFilter;

      return matchesSearch && matchesDept && matchesCat;
    });
  }, [rows, multiSelectSearch, multiSelectDeptFilter, multiSelectCategoryFilter]);

  // Overall matrix summary
  const summary: CTCMatrixSummary = useMemo(() => {
    return calculateMatrixSummary(filteredRows);
  }, [filteredRows]);

  // Dynamic Report Title
  const getReportTitle = () => {
    if (filteredRows.length === 1) {
      return `Cost to Company (CTC) Report - ${filteredRows[0].name} (${filteredRows[0].empNo || 'Staff'})`;
    }
    if (employeeSelectionMode === 'multiple' || (onlyShowSelected && selectedRowIds.length > 0)) {
      return `Cost to Company (CTC) Report - ${filteredRows.length} Selected Employees`;
    }
    return 'Workforce Cost To Company (CTC) Report & Matrix';
  };

  // Chart data for cost comparison
  const distributionData = useMemo(() => [
    { name: 'Direct Salary & OT', value: summary.totalDirectSalaryMonthly, color: '#0284c7' },
    { name: 'Statutory Accruals (Leave, EOSB, Air)', value: summary.totalStatutoryMonthly, color: '#f59e0b' },
    { name: 'Indirect & Site Overheads', value: summary.totalIndirectMonthly, color: '#10b981' }
  ], [summary]);

  const topTradesChartData = useMemo(() => {
    return filteredRows.slice(0, 10).map(r => ({
      name: r.name.length > 15 ? r.name.slice(0, 14) + '...' : r.name,
      'Direct Salary': r.grossMonthlySalary,
      'Statutory': r.totalStatutoryMonthly,
      'Overheads': r.totalIndirectMonthly,
      'Total CTC': r.monthlyCtcPerHead
    }));
  }, [filteredRows]);

  // Handle Excel download with progress
  const handleExportExcel = async () => {
    try {
      setIsExportingExcel(true);
      await exportCTCToExcel(filteredRows, summary, company.name, selectedMonth, selectedYear, masterMatrix);
      triggerToast(`Master CTC Report Excel (.xlsx) downloaded successfully!`);
    } catch (err) {
      console.error('Excel export failed:', err);
      triggerToast('Failed to generate Excel report. Please try again.', true);
    } finally {
      setIsExportingExcel(false);
    }
  };

  // Handle PDF download
  const handleExportPDF = () => {
    try {
      setIsExportingPdf(true);
      downloadCTCPdf(filteredRows, summary, company, selectedMonth, selectedYear, masterMatrix);
      triggerToast(`Landscape CTC Report PDF downloaded successfully!`);
    } catch (err) {
      console.error('PDF export failed:', err);
      triggerToast('Failed to generate PDF report. Please try again.', true);
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {saveToast && (
        <div className={`fixed top-20 right-6 z-50 px-4 py-2.5 rounded-lg shadow-xl flex items-center space-x-2 text-white ${
          toastIsError ? 'bg-rose-600' : 'bg-emerald-600'
        }`}>
          {toastIsError ? <AlertCircle className="w-5 h-5 flex-shrink-0" /> : <CheckCircle2 className="w-5 h-5 flex-shrink-0" />}
          <span className="text-sm font-semibold">{toastMessage}</span>
        </div>
      )}

      {/* 1. EXECUTIVE HEADER & ACTION CONTROLS */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-xl p-6 backdrop-blur shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20"></div>

        <div className="flex flex-col xl:flex-row justify-between xl:items-center gap-4 relative z-10">
          <div>
            <div className="flex items-center space-x-3 mb-1">
              <div className="p-2.5 bg-gradient-to-tr from-cyan-500/20 to-blue-500/20 border border-cyan-500/30 rounded-lg">
                <Calculator className="w-6 h-6 text-cyan-400" />
              </div>
              <div>
                <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2">
                  Cost To Company (CTC) Report & Matrix
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                    Qatar Labour Law No. 14
                  </span>
                </h1>
                <p className="text-xs text-slate-400">
                  Real-time Cost to Company calculation against each employee using actual basic salary, overtime allowance (OT), and allowances from their monthly payroll report.
                </p>
              </div>
            </div>

            {/* Payroll Sync Period Selector */}
            <div className="flex flex-wrap items-center gap-2 mt-3 pt-2 border-t border-slate-800/80">
              <div className="flex items-center space-x-1.5 bg-slate-950/80 border border-slate-700/80 rounded-lg px-2.5 py-1 text-xs">
                <Calendar className="w-3.5 h-3.5 text-cyan-400" />
                <span className="text-slate-400 font-medium">Payroll Basis:</span>
                <select
                  value={selectedMonth}
                  onChange={e => setSelectedMonth(e.target.value)}
                  className="bg-transparent text-slate-200 font-semibold focus:outline-none cursor-pointer"
                >
                  {MONTH_NAMES.map(m => (
                    <option key={m} value={m} className="bg-slate-900 text-slate-200">{m}</option>
                  ))}
                </select>
                <select
                  value={selectedYear}
                  onChange={e => setSelectedYear(parseInt(e.target.value))}
                  className="bg-transparent text-slate-200 font-semibold focus:outline-none cursor-pointer"
                >
                  {[2024, 2025, 2026, 2027].map(y => (
                    <option key={y} value={y} className="bg-slate-900 text-slate-200">{y}</option>
                  ))}
                </select>
              </div>

              <button
                onClick={handleSyncAllFromPayroll}
                className="px-3 py-1 rounded-lg bg-cyan-700/60 hover:bg-cyan-600 border border-cyan-500/40 text-cyan-100 text-xs font-medium flex items-center space-x-1.5 transition shadow"
                title="Sync all employees with their actual basic and OT allowance from the selected payroll report"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Sync from Payroll Report</span>
              </button>

              <div className="text-[11px] text-slate-400 flex items-center gap-1.5 ml-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>Active Roster: <strong className="text-slate-200">{employees.filter(e => e.status === 'Active').length} Active Employees</strong></span>
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex flex-wrap items-center gap-2">
            {/* 1. SELECT EMPLOYEE & AUTO-CALCULATE CTC BUTTON */}
            <button
              onClick={() => {
                if (employees.length > 0 && !selectedEmployeeId) {
                  handleSelectEmployeeForCalculation(employees[0].id);
                }
                setIsEmployeeCalculatorOpen(true);
              }}
              className="px-3.5 py-2 rounded-lg bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white text-xs font-bold flex items-center space-x-1.5 shadow-lg shadow-cyan-600/30 transition border border-cyan-400/30"
              title="Select any employee and automatically pick their payroll components to calculate CTC"
            >
              <UserCheck className="w-4 h-4 text-cyan-200" />
              <span>Select Employee & Auto-Calculate CTC</span>
            </button>

            <button
              onClick={handleAddRow}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center space-x-1.5 transition"
              title="Add a custom position row"
            >
              <Plus className="w-4 h-4 text-cyan-400" />
              <span>Add Position</span>
            </button>

            <button
              onClick={() => setShowBatchModal(true)}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-medium flex items-center space-x-1.5 transition"
              title="Batch adjust site overheads or OT hours across all positions"
            >
              <Sliders className="w-4 h-4 text-amber-400" />
              <span>Batch Overheads</span>
            </button>

            <button
              onClick={handleResetToQatarDefault}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-400 hover:text-slate-200 text-xs font-medium flex items-center space-x-1.5 transition"
              title="Reset matrix to standard Qatar enterprise workforce trade matrix"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset</span>
            </button>

            {/* DRAFT CTC LOCAL QUICK BUTTON */}
            <button
              onClick={() => setActiveSubTab('draft-local')}
              className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition border ${
                activeSubTab === 'draft-local'
                  ? 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-md shadow-emerald-950/40'
                  : 'bg-emerald-950/70 hover:bg-emerald-900 border-emerald-500/50 text-emerald-300'
              }`}
              title="Open Draft CTC Report Local for new project costing"
            >
              <Building2 className="w-4 h-4 text-emerald-400" />
              <span>Draft CTC (Local)</span>
            </button>

            {/* DRAFT CTC INTERNATIONAL QUICK BUTTON */}
            <button
              onClick={() => setActiveSubTab('draft-intl')}
              className={`px-3 py-2 rounded-lg text-xs font-bold flex items-center space-x-1.5 transition border ${
                activeSubTab === 'draft-intl'
                  ? 'bg-indigo-500 text-slate-950 border-indigo-400 shadow-md shadow-indigo-950/40'
                  : 'bg-indigo-950/70 hover:bg-indigo-900 border-indigo-500/50 text-indigo-300'
              }`}
              title="Open Draft CTC Report International for new project overseas mobilization"
            >
              <Plane className="w-4 h-4 text-indigo-400" />
              <span>Draft CTC (Intl)</span>
            </button>

            {/* DOWNLOAD EXCEL (.xlsx) */}
            <button
              onClick={handleExportExcel}
              disabled={isExportingExcel}
              className="group px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 border border-emerald-600/60 text-white text-xs font-semibold flex items-center space-x-2 shadow-lg shadow-emerald-700/20 transition disabled:opacity-50"
              title="Download formatted Excel Workbook (.xlsx) with color codes and formulas"
            >
              <ExcelDownloadIcon size={18} />
              <span>
                {isExportingExcel 
                  ? 'Exporting...' 
                  : filteredRows.length === 1 
                    ? `Excel (${filteredRows[0].name.split(' ')[0]})` 
                    : filteredRows.length < rows.length 
                      ? `Excel (${filteredRows.length} Selected)` 
                      : 'Download Excel (.xlsx)'}
              </span>
            </button>

            {/* DOWNLOAD PDF (.pdf) */}
            <button
              onClick={handleExportPDF}
              disabled={isExportingPdf}
              className="group px-3.5 py-2 rounded-lg bg-rose-700 hover:bg-rose-600 border border-rose-600/60 text-white text-xs font-semibold flex items-center space-x-2 shadow-lg shadow-rose-700/20 transition disabled:opacity-50"
              title="Download Landscape Vector PDF report"
            >
              <PdfDownloadIcon size={18} />
              <span>
                {isExportingPdf 
                  ? 'Exporting...' 
                  : filteredRows.length === 1 
                    ? `PDF (${filteredRows[0].name.split(' ')[0]})` 
                    : filteredRows.length < rows.length 
                      ? `PDF (${filteredRows.length} Selected)` 
                      : 'Download PDF (.pdf)'}
              </span>
            </button>

            {/* PRINT OFFICIAL REPORT */}
            <button
              onClick={() => openCTCReportPrintWindow(filteredRows, summary, company, getReportTitle())}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center space-x-1.5 shadow-lg shadow-blue-600/20 transition"
              title={`Print official landscape report with ${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} letterhead & sign-offs`}
            >
              <Printer className="w-4 h-4" />
              <span>
                {filteredRows.length === 1 
                  ? `Print (${filteredRows[0].name.split(' ')[0]})` 
                  : filteredRows.length < rows.length 
                    ? `Print (${filteredRows.length} Selected)` 
                    : 'Print Report'}
              </span>
            </button>

            {/* EXPORT CSV */}
            <button
              onClick={() => exportCTCToCSV(filteredRows, summary, company.name)}
              className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 text-xs font-medium transition"
              title="Download raw CSV"
            >
              <span>CSV</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-800 mt-6 pt-2 gap-4 sm:gap-6 text-sm overflow-x-auto scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent w-full min-w-0 flex-nowrap">
          <button
            onClick={() => setActiveSubTab('matrix')}
            className={`pb-3 font-semibold transition border-b-2 flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'matrix'
                ? 'border-cyan-400 text-cyan-400 font-bold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span className="shrink-0">Master CTC Matrix ({filteredRows.length})</span>
          </button>

          <button
            onClick={() => setActiveSubTab('draft-local')}
            className={`pb-3 font-semibold transition border-b-2 flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'draft-local'
                ? 'border-emerald-400 text-emerald-400 font-bold'
                : 'border-transparent text-slate-400 hover:text-emerald-300'
            }`}
          >
            <Building2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="shrink-0">Draft CTC Report Local</span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono shrink-0 ${
              activeSubTab === 'draft-local' ? 'bg-emerald-400 text-slate-950 font-bold' : 'bg-emerald-950/80 text-emerald-300 border border-emerald-700/60'
            }`}>
              New Project
            </span>
          </button>

          <button
            onClick={() => setActiveSubTab('draft-intl')}
            className={`pb-3 font-semibold transition border-b-2 flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'draft-intl'
                ? 'border-indigo-400 text-indigo-400 font-bold'
                : 'border-transparent text-slate-400 hover:text-indigo-300'
            }`}
          >
            <Plane className="w-4 h-4 text-indigo-400 shrink-0" />
            <span className="shrink-0">Draft CTC Report International</span>
            <span className={`text-[10px] px-2 py-0.5 rounded-full font-mono shrink-0 ${
              activeSubTab === 'draft-intl' ? 'bg-indigo-400 text-slate-950 font-bold' : 'bg-indigo-950/80 text-indigo-300 border border-indigo-700/60'
            }`}>
              New Project
            </span>
          </button>

          <button
            onClick={() => setActiveSubTab('analytics')}
            className={`pb-3 font-semibold transition border-b-2 flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'analytics'
                ? 'border-cyan-400 text-cyan-400 font-bold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <PieChart className="w-4 h-4 shrink-0" />
            <span className="shrink-0">Cost Distribution & Visual Charts</span>
          </button>

          <button
            onClick={() => setActiveSubTab('guidelines')}
            className={`pb-3 font-semibold transition border-b-2 flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer ${
              activeSubTab === 'guidelines'
                ? 'border-cyan-400 text-cyan-400 font-bold'
                : 'border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span className="shrink-0">Qatar Labour Law Accrual Rules</span>
          </button>
        </div>
      </div>

      {/* 2. STATUTORY & OPERATIONAL OVERHEADS MASTER MATRIX (FORMULA DRIVEN - ACTIVE ON MASTER MATRIX TAB) */}
      {activeSubTab === 'matrix' && (
      <>
      <div className="bg-slate-900/95 border-2 border-cyan-500/40 rounded-xl p-5 shadow-2xl relative overflow-hidden backdrop-blur">
        <div className="absolute top-0 right-0 w-80 h-80 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none -mr-16 -mt-16"></div>

        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3 pb-3 border-b border-slate-800 relative z-10">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 bg-cyan-500/20 border border-cyan-500/30 rounded-lg text-cyan-400">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
                Statutory & Operational Overheads Master Matrix
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 uppercase tracking-wide">
                  Live Formula Engine
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Formula components directly drive monthly overhead allocations per employee. Edit any value below to instantly calculate CTC across all positions.
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <div className="px-3 py-1.5 bg-slate-950 rounded-lg border border-slate-800 text-xs">
              <span className="text-slate-400">Standard Overhead Burden:</span>{' '}
              <strong className="text-emerald-400 font-extrabold">{formatQAR(masterOverheadsCalc.totalMonthlyOverheadsPerHead)} / mo</strong>
            </div>

            <button
              onClick={() => {
                userEditedMasterRef.current = true;
                userEditedRowsRef.current = true;
                setMasterMatrix(DEFAULT_MASTER_OVERHEAD_MATRIX);
                setRows(prevRows => prevRows.map(r => applyMasterOverheadsToRow(r, DEFAULT_MASTER_OVERHEAD_MATRIX)));
                triggerToast('Reset to standard matrix: Air Ticket=1200/24, QID=1220/12, Insurance=45/12, PPE=200/6, Camp Acc.=2300/4, Mess=16X30, Site Transp=2500/5, Other Overheads=50');
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white text-xs font-medium flex items-center space-x-1 transition"
              title="Reset formulas to standard defaults: 1200/24, 1220/12, 45/12, 200/6, 2300/4, 16X30, 2500/5, Other Overheads=50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Formulas</span>
            </button>
          </div>
        </div>

        {/* 10 Formula Input Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 xl:grid-cols-10 gap-2.5 mt-4 relative z-10">
          {/* 1. Air Ticket = 1200 / 24 */}
          <div className="bg-slate-950/80 border border-slate-800 hover:border-amber-500/50 rounded-xl p-3 shadow transition">
            <div className="flex justify-between items-center text-[11px] font-bold text-amber-400 mb-1.5">
              <span>Air Ticket</span>
              <span className="text-[10px] text-slate-400 font-normal">Cost &divide; Tenure</span>
            </div>
            <div className="flex items-center space-x-1.5 text-xs">
              <input
                type="number"
                min="0"
                step="50"
                value={masterMatrix.airTicketCost ?? 0}
                onChange={e => handleMasterMatrixChange('airTicketCost', parseFloat(e.target.value) || 0)}
                className="w-16 bg-slate-900 border border-slate-700 hover:border-amber-500/70 focus:border-amber-400 rounded px-1.5 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Air ticket cost in QAR (default 1200)"
              />
              <span className="text-slate-500 font-bold">&divide;</span>
              <input
                type="number"
                min="1"
                max="60"
                value={masterMatrix.airTicketTenureMonths ?? 0}
                onChange={e => handleMasterMatrixChange('airTicketTenureMonths', parseInt(e.target.value) || 24)}
                className="w-12 bg-slate-900 border border-slate-700 hover:border-amber-500/70 focus:border-amber-400 rounded px-1 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Tenure in months (default 24 for 2-year contract)"
              />
            </div>
            <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex justify-between items-center">
              <span className="text-[10px] text-slate-400">Monthly:</span>
              <span className="text-xs font-extrabold text-amber-300">
                {formatQAR(masterOverheadsCalc.airTicketMonthly)}/mo
              </span>
            </div>
          </div>

          {/* 2. QID Calculation = 1220 / 12 */}
          <div className="bg-slate-950/80 border border-slate-800 hover:border-cyan-500/50 rounded-xl p-3 shadow transition">
            <div className="flex justify-between items-center text-[11px] font-bold text-cyan-400 mb-1.5">
              <span>QID Calculation</span>
              <span className="text-[10px] text-slate-400 font-normal">Govt &divide; 12 mo</span>
            </div>
            <div className="flex items-center space-x-1.5 text-xs">
              <input
                type="number"
                min="0"
                step="20"
                value={masterMatrix.qidAnnualFee ?? 0}
                onChange={e => handleMasterMatrixChange('qidAnnualFee', parseFloat(e.target.value) || 0)}
                className="w-16 bg-slate-900 border border-slate-700 hover:border-cyan-500/70 focus:border-cyan-400 rounded px-1.5 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Annual QID/residence fee in QAR (default 1220)"
              />
              <span className="text-slate-500 font-bold">&divide;</span>
              <input
                type="number"
                min="1"
                max="24"
                value={masterMatrix.qidMonths ?? 0}
                onChange={e => handleMasterMatrixChange('qidMonths', parseInt(e.target.value) || 12)}
                className="w-12 bg-slate-900 border border-slate-700 hover:border-cyan-500/70 focus:border-cyan-400 rounded px-1 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Amortization period in months (default 12)"
              />
            </div>
            <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex justify-between items-center">
              <span className="text-[10px] text-slate-400">Monthly:</span>
              <span className="text-xs font-extrabold text-cyan-300">
                {formatQAR(masterOverheadsCalc.qidMonthly)}/mo
              </span>
            </div>
          </div>

          {/* 3. Insurance = 45 / 12 */}
          <div className="bg-slate-950/80 border border-slate-800 hover:border-emerald-500/50 rounded-xl p-3 shadow transition">
            <div className="flex justify-between items-center text-[11px] font-bold text-emerald-400 mb-1.5">
              <span>Insurance</span>
              <span className="text-[10px] text-slate-400 font-normal">Annual &divide; 12 mo</span>
            </div>
            <div className="flex items-center space-x-1.5 text-xs">
              <input
                type="number"
                min="0"
                step="5"
                value={masterMatrix.insuranceAnnualFee ?? 0}
                onChange={e => handleMasterMatrixChange('insuranceAnnualFee', parseFloat(e.target.value) || 0)}
                className="w-16 bg-slate-900 border border-slate-700 hover:border-emerald-500/70 focus:border-emerald-400 rounded px-1.5 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Annual Workmen's Compensation & Medical Insurance in QAR (default 45)"
              />
              <span className="text-slate-500 font-bold">&divide;</span>
              <input
                type="number"
                min="1"
                max="24"
                value={masterMatrix.insuranceMonths ?? 0}
                onChange={e => handleMasterMatrixChange('insuranceMonths', parseInt(e.target.value) || 12)}
                className="w-12 bg-slate-900 border border-slate-700 hover:border-emerald-500/70 focus:border-emerald-400 rounded px-1 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Amortization period in months (default 12)"
              />
            </div>
            <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex justify-between items-center">
              <span className="text-[10px] text-slate-400">Monthly:</span>
              <span className="text-xs font-extrabold text-emerald-300">
                {formatQAR(masterOverheadsCalc.insuranceMonthly)}/mo
              </span>
            </div>
          </div>

          {/* 4. PPE = 200 / 6 */}
          <div className="bg-slate-950/80 border border-slate-800 hover:border-orange-500/50 rounded-xl p-3 shadow transition">
            <div className="flex justify-between items-center text-[11px] font-bold text-orange-400 mb-1.5">
              <span>PPE</span>
              <span className="text-[10px] text-slate-400 font-normal">Kit &divide; 6 mo</span>
            </div>
            <div className="flex items-center space-x-1.5 text-xs">
              <input
                type="number"
                min="0"
                step="25"
                value={masterMatrix.ppeCost ?? 0}
                onChange={e => handleMasterMatrixChange('ppeCost', parseFloat(e.target.value) || 0)}
                className="w-16 bg-slate-900 border border-slate-700 hover:border-orange-500/70 focus:border-orange-400 rounded px-1.5 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="PPE safety gear kit cost in QAR (default 200)"
              />
              <span className="text-slate-500 font-bold">&divide;</span>
              <input
                type="number"
                min="1"
                max="24"
                value={masterMatrix.ppeMonths ?? 0}
                onChange={e => handleMasterMatrixChange('ppeMonths', parseInt(e.target.value) || 6)}
                className="w-12 bg-slate-900 border border-slate-700 hover:border-orange-500/70 focus:border-orange-400 rounded px-1 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Lifespan/replacement in months (default 6)"
              />
            </div>
            <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex justify-between items-center">
              <span className="text-[10px] text-slate-400">Monthly:</span>
              <span className="text-xs font-extrabold text-orange-300">
                {formatQAR(masterOverheadsCalc.ppeMonthly)}/mo
              </span>
            </div>
          </div>

          {/* 5. Camp Acc. = 2300 / 4 */}
          <div className="bg-slate-950/80 border border-slate-800 hover:border-sky-500/50 rounded-xl p-3 shadow transition">
            <div className="flex justify-between items-center text-[11px] font-bold text-sky-400 mb-1.5">
              <span>Camp Acc.</span>
              <span className="text-[10px] text-slate-400 font-normal">Rent &divide; 4 heads</span>
            </div>
            <div className="flex items-center space-x-1.5 text-xs">
              <input
                type="number"
                min="0"
                step="50"
                value={masterMatrix.campRoomRent ?? 0}
                onChange={e => handleMasterMatrixChange('campRoomRent', parseFloat(e.target.value) || 0)}
                className="w-16 bg-slate-900 border border-slate-700 hover:border-sky-500/70 focus:border-sky-400 rounded px-1.5 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Room rent and utilities in QAR (default 2300)"
              />
              <span className="text-slate-500 font-bold">&divide;</span>
              <input
                type="number"
                min="1"
                max="12"
                value={masterMatrix.campOccupantsPerRoom ?? 0}
                onChange={e => handleMasterMatrixChange('campOccupantsPerRoom', parseInt(e.target.value) || 4)}
                className="w-12 bg-slate-900 border border-slate-700 hover:border-sky-500/70 focus:border-sky-400 rounded px-1 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Occupancy per room (default 4 occupants)"
              />
            </div>
            <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex justify-between items-center">
              <span className="text-[10px] text-slate-400">Monthly / Head:</span>
              <span className="text-xs font-extrabold text-sky-300">
                {formatQAR(masterOverheadsCalc.campAccMonthly)}/mo
              </span>
            </div>
          </div>

          {/* 6. Mess = 16 X 30 */}
          <div className="bg-slate-950/80 border border-slate-800 hover:border-purple-500/50 rounded-xl p-3 shadow transition">
            <div className="flex justify-between items-center text-[11px] font-bold text-purple-400 mb-1.5">
              <span>Mess</span>
              <span className="text-[10px] text-slate-400 font-normal">Daily &times; 30 days</span>
            </div>
            <div className="flex items-center space-x-1.5 text-xs">
              <input
                type="number"
                min="0"
                step="1"
                value={masterMatrix.messDailyRate ?? 0}
                onChange={e => handleMasterMatrixChange('messDailyRate', parseFloat(e.target.value) || 0)}
                className="w-16 bg-slate-900 border border-slate-700 hover:border-purple-500/70 focus:border-purple-400 rounded px-1.5 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Daily catering cost in QAR (default 16)"
              />
              <span className="text-slate-500 font-bold">&times;</span>
              <input
                type="number"
                min="1"
                max="31"
                value={masterMatrix.messDaysPerMonth ?? 0}
                onChange={e => handleMasterMatrixChange('messDaysPerMonth', parseInt(e.target.value) || 30)}
                className="w-12 bg-slate-900 border border-slate-700 hover:border-purple-500/70 focus:border-purple-400 rounded px-1 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Days per month (default 30)"
              />
            </div>
            <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex justify-between items-center">
              <span className="text-[10px] text-slate-400">Monthly / Head:</span>
              <span className="text-xs font-extrabold text-purple-300">
                {formatQAR(masterOverheadsCalc.messMonthly)}/mo
              </span>
            </div>
          </div>

          {/* 7. Site Transportation = 2500 / 5 */}
          <div className="bg-slate-950/80 border border-slate-800 hover:border-teal-500/50 rounded-xl p-3 shadow transition">
            <div className="flex justify-between items-center text-[11px] font-bold text-teal-400 mb-1.5">
              <span>Site Transportation</span>
              <span className="text-[10px] text-slate-400 font-normal">Cost &divide; 5 heads</span>
            </div>
            <div className="flex items-center space-x-1.5 text-xs">
              <input
                type="number"
                min="0"
                step="100"
                value={masterMatrix.transportationCost ?? 0}
                onChange={e => handleMasterMatrixChange('transportationCost', parseFloat(e.target.value) || 0)}
                className="w-16 bg-slate-900 border border-slate-700 hover:border-teal-500/70 focus:border-teal-400 rounded px-1.5 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Site Transportation cost in QAR (default 2500)"
              />
              <span className="text-slate-500 font-bold">&divide;</span>
              <input
                type="number"
                min="1"
                max="20"
                value={masterMatrix.transportationHeads ?? 0}
                onChange={e => handleMasterMatrixChange('transportationHeads', parseInt(e.target.value) || 5)}
                className="w-12 bg-slate-900 border border-slate-700 hover:border-teal-500/70 focus:border-teal-400 rounded px-1 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Occupants/Heads sharing transportation (default 5 heads)"
              />
            </div>
            <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex justify-between items-center">
              <span className="text-[10px] text-slate-400">Monthly / Head:</span>
              <span className="text-xs font-extrabold text-teal-300">
                {formatQAR(masterOverheadsCalc.transportationMonthly)}/mo
              </span>
            </div>
          </div>

          {/* 8. Support Staff Cost = 100 / 1 */}
          <div className="bg-slate-950/80 border border-slate-800 hover:border-blue-500/50 rounded-xl p-3 shadow transition">
            <div className="flex justify-between items-center text-[11px] font-bold text-blue-400 mb-1.5">
              <span>Support Staff</span>
              <span className="text-[10px] text-slate-400 font-normal">Cost &divide; Heads</span>
            </div>
            <div className="flex items-center space-x-1.5 text-xs">
              <input
                type="number"
                min="0"
                step="25"
                value={masterMatrix.supportStaffCost ?? 100}
                onChange={e => handleMasterMatrixChange('supportStaffCost', parseFloat(e.target.value) || 0)}
                className="w-16 bg-slate-900 border border-slate-700 hover:border-blue-500/70 focus:border-blue-400 rounded px-1.5 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Support staff allocation cost per head in QAR (default 100.00)"
              />
              <span className="text-slate-500 font-bold">&divide;</span>
              <input
                type="number"
                min="1"
                max="50"
                value={masterMatrix.supportStaffHeads || 1}
                onChange={e => handleMasterMatrixChange('supportStaffHeads', parseInt(e.target.value) || 1)}
                className="w-12 bg-slate-900 border border-slate-700 hover:border-blue-500/70 focus:border-blue-400 rounded px-1 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Staff pool divisor/heads (default 1)"
              />
            </div>
            <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex justify-between items-center">
              <span className="text-[10px] text-slate-400">Monthly / Head:</span>
              <span className="text-xs font-extrabold text-blue-300">
                {formatQAR(masterOverheadsCalc.supportStaffMonthly)}/mo
              </span>
            </div>
          </div>

          {/* 9. Training Cost = 600 / 12 */}
          <div className="bg-slate-950/80 border border-slate-800 hover:border-amber-500/50 rounded-xl p-3 shadow transition">
            <div className="flex justify-between items-center text-[11px] font-bold text-amber-400 mb-1.5">
              <span>Training Cost</span>
              <span className="text-[10px] text-slate-400 font-normal">Annual &divide; 12 mo</span>
            </div>
            <div className="flex items-center space-x-1.5 text-xs">
              <input
                type="number"
                min="0"
                step="50"
                value={masterMatrix.trainingCost ?? 600}
                onChange={e => handleMasterMatrixChange('trainingCost', parseFloat(e.target.value) || 0)}
                className="w-16 bg-slate-900 border border-slate-700 hover:border-amber-500/70 focus:border-amber-400 rounded px-1.5 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Annual HSE, technical & induction training cost in QAR (default 600)"
              />
              <span className="text-slate-500 font-bold">&divide;</span>
              <input
                type="number"
                min="1"
                max="24"
                value={masterMatrix.trainingMonths || 12}
                onChange={e => handleMasterMatrixChange('trainingMonths', parseInt(e.target.value) || 12)}
                className="w-12 bg-slate-900 border border-slate-700 hover:border-amber-500/70 focus:border-amber-400 rounded px-1 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Amortization period in months (default 12)"
              />
            </div>
            <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex justify-between items-center">
              <span className="text-[10px] text-slate-400">Monthly / Head:</span>
              <span className="text-xs font-extrabold text-amber-300">
                {formatQAR(masterOverheadsCalc.trainingMonthly)}/mo
              </span>
            </div>
          </div>

          {/* 10. Other Overheads = 50 */}
          <div className="bg-slate-950/80 border border-slate-800 hover:border-violet-500/50 rounded-xl p-3 shadow transition">
            <div className="flex justify-between items-center text-[11px] font-bold text-violet-400 mb-1.5">
              <span>Other Overheads</span>
              <span className="text-[10px] text-slate-400 font-normal">Site & Admin</span>
            </div>
            <div className="flex items-center space-x-1.5 text-xs">
              <input
                type="number"
                min="0"
                step="5"
                value={masterMatrix.otherOverheadsMonthly ?? 50}
                onChange={e => handleMasterMatrixChange('otherOverheadsMonthly', parseFloat(e.target.value) || 0)}
                className="w-full bg-slate-900 border border-slate-700 hover:border-violet-500/70 focus:border-violet-400 rounded px-1.5 py-1 text-center font-bold text-slate-100 focus:outline-none"
                title="Other site operational overheads per head in QAR (default 50.00)"
              />
            </div>
            <div className="mt-2 pt-1.5 border-t border-slate-800/80 flex justify-between items-center">
              <span className="text-[10px] text-slate-400">Monthly / Head:</span>
              <span className="text-xs font-extrabold text-violet-300">
                {formatQAR(masterOverheadsCalc.otherOverheadsMonthly)}/mo
              </span>
            </div>
          </div>
        </div>

        {/* Live recalculation status & formula breakdown */}
        <div className="mt-3.5 pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between text-[11px] text-slate-400 gap-2 relative z-10">
          <div className="flex items-center space-x-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
            <span>
              <strong>Formula Rule:</strong> Air Ticket ({formatQAR(masterOverheadsCalc.airTicketMonthly)}) + QID ({formatQAR(masterOverheadsCalc.qidMonthly)}) + Insurance ({formatQAR(masterOverheadsCalc.insuranceMonthly)}) + PPE ({formatQAR(masterOverheadsCalc.ppeMonthly)}) + Camp ({formatQAR(masterOverheadsCalc.campAccMonthly)}) + Mess ({formatQAR(masterOverheadsCalc.messMonthly)}) + Site Transp ({formatQAR(masterOverheadsCalc.transportationMonthly)}) + Support Staff ({formatQAR(masterOverheadsCalc.supportStaffMonthly)}) + Training ({formatQAR(masterOverheadsCalc.trainingMonthly)}) + Other Overheads ({formatQAR(masterOverheadsCalc.otherOverheadsMonthly)}) = <strong className="text-emerald-300">{formatQAR(masterOverheadsCalc.totalMonthlyOverheadsPerHead)}/mo</strong>
            </span>
          </div>

          <button
            onClick={() => {
              userEditedRowsRef.current = true;
              setRows(prevRows => prevRows.map(r => applyMasterOverheadsToRow(r, masterMatrix)));
              triggerToast('Re-applied Master Overhead Matrix across all workforce positions!');
            }}
            className="text-cyan-400 hover:text-cyan-300 font-semibold underline underline-offset-2 flex items-center space-x-1"
          >
            <span>Force Re-Apply to All Rows</span>
          </button>
        </div>
      </div>

      {/* 3. EXECUTIVE METRIC KPI CARDS */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-slate-900/80 border border-slate-800/80 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Headcount</div>
          <div className="text-2xl font-extrabold text-white mt-1">{summary.totalHeadCount}</div>
          <div className="text-[10px] text-cyan-400 mt-0.5">{filteredRows.length} Employee Records</div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800/80 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Monthly CTC</div>
          <div className="text-2xl font-extrabold text-cyan-400 mt-1">{formatQAR(summary.totalMonthlyCtc)}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Direct + Stat + Overheads</div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800/80 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Total Annual CTC</div>
          <div className="text-2xl font-extrabold text-emerald-400 mt-1">{formatQAR(summary.totalAnnualCtc)}</div>
          <div className="text-[10px] text-slate-400 mt-0.5">12-Month Projected Budget</div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800/80 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Avg CTC / Head / Mth</div>
          <div className="text-2xl font-extrabold text-white mt-1">{formatQAR(summary.avgMonthlyCtcPerHead)}</div>
          <div className="text-[10px] text-amber-400 mt-0.5">{formatQAR(summary.avgAnnualCtcPerHead)} / year</div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800/80 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Avg Hourly CTC Rate</div>
          <div className="text-2xl font-extrabold text-purple-400 mt-1">{formatQAR(summary.avgHourlyCtcRate)}/hr</div>
          <div className="text-[10px] text-slate-400 mt-0.5">Based on working + OT hours</div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800/80 rounded-xl p-4 shadow-sm relative overflow-hidden">
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Cost Split %</div>
          <div className="text-xs font-bold text-white mt-1.5 flex justify-between">
            <span className="text-cyan-400">Dir: {summary.directSalaryPercentage}%</span>
            <span className="text-amber-400">Stat: {summary.statutoryPercentage}%</span>
            <span className="text-emerald-400">Ind: {summary.indirectPercentage}%</span>
          </div>
          <div className="w-full bg-slate-800 h-2 rounded-full mt-2 overflow-hidden flex">
            <div style={{ width: `${summary.directSalaryPercentage}%` }} className="bg-cyan-500 h-full" title="Direct Wages"></div>
            <div style={{ width: `${summary.statutoryPercentage}%` }} className="bg-amber-500 h-full" title="Statutory Benefits"></div>
            <div style={{ width: `${summary.indirectPercentage}%` }} className="bg-emerald-500 h-full" title="Indirect Overheads"></div>
          </div>
        </div>
      </div>
      </>
      )}

      {/* 3. TAB CONTENT */}
      {activeSubTab === 'matrix' && (
        <div className="space-y-4">
          {/* Quick Filter & View Bar */}
          <div className="bg-slate-900/80 border border-slate-800 p-4 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
              {/* Search */}
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Search by Employee ID, Name, Designation, Dept..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                />
              </div>

              {/* Category Filter */}
              <div className="flex items-center space-x-1.5">
                <span className="text-slate-400 font-medium">Category:</span>
                <select
                  value={categoryFilter}
                  onChange={e => setCategoryFilter(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-cyan-500"
                >
                  <option value="All">All Categories</option>
                  <option value="Staff">Staff</option>
                  <option value="Skilled">Skilled</option>
                  <option value="Semi-Skilled">Semi-Skilled</option>
                  <option value="Unskilled">Unskilled</option>
                </select>
              </div>

              {/* Department Filter */}
              <div className="flex items-center space-x-1.5">
                <span className="text-slate-400 font-medium">Department:</span>
                <select
                  value={deptFilter}
                  onChange={e => setDeptFilter(e.target.value)}
                  className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-slate-200 focus:outline-none focus:border-cyan-500"
                >
                  <option value="All">All Departments</option>
                  {departments.map((d: any) => {
                    const id = typeof d === 'object' && d !== null ? (d.id || d.name) : String(d);
                    const name = typeof d === 'object' && d !== null ? (d.name || d.code || d.id) : String(d);
                    return <option key={id} value={name}>{name}</option>;
                  })}
                </select>
              </div>

              {/* Dedicated Employee Scope & Selection Filter */}
              <div className="flex flex-wrap items-center space-x-1.5 border-t sm:border-t-0 sm:border-l border-slate-800 pt-2 sm:pt-0 sm:pl-3">
                <span className="text-slate-400 font-medium">Employee:</span>
                <div className="flex items-center space-x-1 bg-slate-950 border border-slate-800 p-0.5 rounded-lg">
                  <button
                    onClick={() => {
                      setEmployeeSelectionMode('all');
                      setSelectedSingleEmpId('');
                      setOnlyShowSelected(false);
                    }}
                    className={`px-2 py-1 rounded text-xs font-semibold transition flex items-center space-x-1 ${
                      employeeSelectionMode === 'all' && !onlyShowSelected
                        ? 'bg-cyan-600 text-white shadow'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title="Show all workforce positions"
                  >
                    <Users className="w-3 h-3" />
                    <span>All ({rows.length})</span>
                  </button>

                  <button
                    onClick={() => {
                      setEmployeeSelectionMode('single');
                      if (!selectedSingleEmpId && rows.length > 0) {
                        setSelectedSingleEmpId(rows[0].id);
                      }
                    }}
                    className={`px-2 py-1 rounded text-xs font-semibold transition flex items-center space-x-1 ${
                      employeeSelectionMode === 'single'
                        ? 'bg-cyan-600 text-white shadow'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title="Select a particular employee to calculate CTC"
                  >
                    <User className="w-3 h-3" />
                    <span>Single</span>
                  </button>

                  <button
                    onClick={() => {
                      setEmployeeSelectionMode('multiple');
                      setIsMultiSelectModalOpen(true);
                    }}
                    className={`px-2 py-1 rounded text-xs font-semibold transition flex items-center space-x-1 ${
                      employeeSelectionMode === 'multiple' || selectedRowIds.length > 0
                        ? 'bg-cyan-600 text-white shadow'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title="Select one or more specific employees"
                  >
                    <CheckSquare className="w-3 h-3" />
                    <span>One or More {selectedRowIds.length > 0 ? `(${selectedRowIds.length})` : ''}</span>
                  </button>
                </div>

                {/* If Single Employee Mode: Searchable Select */}
                {employeeSelectionMode === 'single' && (
                  <div className="flex items-center space-x-1 animate-in fade-in">
                    <select
                      value={selectedSingleEmpId}
                      onChange={e => setSelectedSingleEmpId(e.target.value)}
                      className="bg-slate-950 border border-cyan-500/60 rounded-lg px-2 py-1 text-xs text-cyan-200 focus:outline-none focus:border-cyan-400 max-w-[220px] font-medium"
                    >
                      <option value="">-- Choose Employee --</option>
                      {rows.map(r => (
                        <option key={r.id} value={r.id} className="bg-slate-900 text-slate-200">
                          {r.empNo ? `[${r.empNo}] ` : ''}{r.name} - {r.designation}
                        </option>
                      ))}
                    </select>
                    {selectedSingleEmpId && (
                      <button
                        onClick={() => {
                          setSelectedSingleEmpId('');
                          setEmployeeSelectionMode('all');
                        }}
                        className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded"
                        title="Clear filter & show all employees"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {/* If Multiple Employee Mode: Open Multi-Select Modal */}
                {employeeSelectionMode === 'multiple' && (
                  <div className="flex items-center space-x-1.5 animate-in fade-in">
                    <button
                      onClick={() => setIsMultiSelectModalOpen(true)}
                      className="px-2.5 py-1 bg-slate-950 hover:bg-slate-900 border border-cyan-500/50 text-cyan-300 rounded-lg text-xs font-semibold flex items-center space-x-1 shadow-sm"
                    >
                      <Sliders className="w-3 h-3 text-cyan-400" />
                      <span>Choose ({selectedRowIds.length})</span>
                    </button>
                    {selectedRowIds.length > 0 && (
                      <button
                        onClick={() => {
                          setSelectedRowIds([]);
                          setEmployeeSelectionMode('all');
                        }}
                        className="p-1 hover:bg-slate-800 text-slate-400 hover:text-white rounded text-xs"
                        title="Clear employee filter"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* View Mode Switcher */}
            <div className="flex items-center space-x-1 bg-slate-950 border border-slate-800 p-1 rounded-lg">
              <button
                onClick={() => setViewMode('all')}
                className={`px-2.5 py-1 rounded font-medium transition ${
                  viewMode === 'all' ? 'bg-cyan-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Full Matrix
              </button>
              <button
                onClick={() => setViewMode('direct')}
                className={`px-2.5 py-1 rounded font-medium transition ${
                  viewMode === 'direct' ? 'bg-cyan-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Direct Wages & OT
              </button>
              <button
                onClick={() => setViewMode('statutory')}
                className={`px-2.5 py-1 rounded font-medium transition ${
                  viewMode === 'statutory' ? 'bg-cyan-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Statutory Accruals
              </button>
              <button
                onClick={() => setViewMode('overheads')}
                className={`px-2.5 py-1 rounded font-medium transition ${
                  viewMode === 'overheads' ? 'bg-cyan-600 text-white shadow' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                Site Overheads
              </button>
            </div>
          </div>

          {/* Active Single Employee Filter Banner */}
          {employeeSelectionMode === 'single' && selectedSingleRow && (
            <div className="bg-cyan-950/40 border border-cyan-800/60 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs animate-in fade-in">
              <div className="flex flex-wrap items-center gap-2">
                <UserCheck className="w-4 h-4 text-cyan-400 flex-shrink-0" />
                <span className="text-slate-300">
                  Showing CTC Report for Particular Employee: <strong className="text-white font-bold">{selectedSingleRow.name}</strong> ({selectedSingleRow.empNo ? `Emp #${selectedSingleRow.empNo} • ` : ''}{selectedSingleRow.designation} • {selectedSingleRow.department})
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 font-bold border border-emerald-800">
                  Monthly CTC: {formatQAR(selectedSingleRow.monthlyCtcPerHead)}
                </span>
                <span className="px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 font-bold border border-cyan-800">
                  Basic: {formatQAR(selectedSingleRow.basicSalary)}
                </span>
              </div>
              <button
                onClick={() => {
                  setSelectedSingleEmpId('');
                  setEmployeeSelectionMode('all');
                }}
                className="text-cyan-400 hover:text-cyan-300 font-semibold underline underline-offset-2 flex items-center space-x-1"
              >
                <span>Clear Filter & Show All Workforce</span>
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Active Multiple Selected Employees Banner */}
          {employeeSelectionMode === 'multiple' && selectedRowIds.length > 0 && (
            <div className="bg-cyan-950/40 border border-cyan-800/60 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs animate-in fade-in">
              <div className="flex items-center space-x-2">
                <Users className="w-4 h-4 text-cyan-400 flex-shrink-0" />
                <span className="text-slate-300">
                  Showing CTC Report for <strong className="text-cyan-300 font-bold">{filteredRows.length} Selected Employees</strong> out of {rows.length} total.
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 font-bold border border-emerald-800">
                  Combined Monthly CTC: {formatQAR(summary.totalMonthlyCtc)}
                </span>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => setIsMultiSelectModalOpen(true)}
                  className="text-cyan-400 hover:text-cyan-300 font-semibold underline underline-offset-2"
                >
                  Modify Selection
                </button>
                <span className="text-slate-600">&bull;</span>
                <button
                  onClick={() => {
                    setSelectedRowIds([]);
                    setEmployeeSelectionMode('all');
                  }}
                  className="text-slate-400 hover:text-white flex items-center space-x-1"
                >
                  <span>Show All</span>
                  <X className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}

          {/* Selection Action Toolbar (Active whenever rows are checked) */}
          {selectedRowIds.length > 0 && (
            <div className="bg-gradient-to-r from-cyan-950/80 via-slate-900 to-indigo-950/80 border border-cyan-500/40 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 shadow-lg animate-in fade-in">
              <div className="flex items-center space-x-2 text-xs">
                <div className="w-6 h-6 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 flex items-center justify-center font-bold">
                  {selectedRowIds.length}
                </div>
                <span className="text-white font-bold">
                  {selectedRowIds.length} employee{selectedRowIds.length > 1 ? 's' : ''} checked
                </span>
                <span className="text-slate-400">
                  (Combined CTC: <strong className="text-emerald-400">{formatQAR(selectedCombinedMonthlyCTC)}/mo</strong>)
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() => setOnlyShowSelected(!onlyShowSelected)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1.5 transition ${
                    onlyShowSelected
                      ? 'bg-cyan-600 text-white shadow-md'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700'
                  }`}
                  title="Toggle table filter to show only checked employees"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{onlyShowSelected ? 'Showing Only Checked' : 'Filter to Checked'}</span>
                </button>

                <button
                  onClick={async () => {
                    try {
                      setIsExportingExcel(true);
                      await exportCTCToExcel(selectedRowsList, calculateMatrixSummary(selectedRowsList), company.name, selectedMonth, selectedYear, masterMatrix);
                      triggerToast(`Downloaded Excel for ${selectedRowsList.length} checked employee(s)!`);
                    } catch (e) {
                      console.error(e);
                      triggerToast('Failed to export selected rows to Excel.', true);
                    } finally {
                      setIsExportingExcel(false);
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center space-x-1.5 transition shadow"
                  title="Export checked employees to Excel"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Export Checked Excel</span>
                </button>

                <button
                  onClick={() => {
                    try {
                      setIsExportingPdf(true);
                      downloadCTCPdf(selectedRowsList, calculateMatrixSummary(selectedRowsList), company, selectedMonth, selectedYear, masterMatrix);
                      triggerToast(`Downloaded PDF for ${selectedRowsList.length} checked employee(s)!`);
                    } catch (e) {
                      console.error(e);
                      triggerToast('Failed to export selected rows to PDF.', true);
                    } finally {
                      setIsExportingPdf(false);
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-700 hover:bg-indigo-600 text-white text-xs font-semibold flex items-center space-x-1.5 transition shadow"
                  title="Export checked employees to PDF"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export Checked PDF</span>
                </button>

                <button
                  onClick={() => {
                    openCTCReportPrintWindow(
                      selectedRowsList,
                      calculateMatrixSummary(selectedRowsList),
                      company,
                      `Cost to Company (CTC) Report - ${selectedRowsList.length} Selected Employees`
                    );
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center space-x-1.5 transition shadow"
                  title="Print checked employees statement"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Checked</span>
                </button>

                <button
                  onClick={() => {
                    setBatchTarget('selected');
                    setShowBatchModal(true);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 text-xs font-medium flex items-center space-x-1.5 transition"
                  title="Batch adjust site overheads for checked employees only"
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>Batch Overheads ({selectedRowIds.length})</span>
                </button>

                <button
                  onClick={() => {
                    setSelectedRowIds([]);
                    setOnlyShowSelected(false);
                    if (employeeSelectionMode === 'multiple') {
                      setEmployeeSelectionMode('all');
                    }
                  }}
                  className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white text-xs font-medium flex items-center space-x-1 transition"
                  title="Clear all checked rows"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            </div>
          )}

          {/* Interactive Editable Matrix Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-2xl relative">
            <div className="overflow-x-auto max-h-[640px] text-xs">
              <table className="w-full border-collapse whitespace-nowrap">
                <thead className="sticky top-0 z-20 bg-slate-950 shadow-md">
                  {/* Category Headers */}
                  <tr className="border-b border-slate-800 text-[10px] tracking-wider uppercase">
                    <th colSpan={6} className="py-2 px-3 text-left font-bold text-slate-400 bg-slate-950 border-r border-slate-800">
                      Employee Identification & Role
                    </th>
                    {(viewMode === 'all' || viewMode === 'direct') && (
                      <th colSpan={8} className="py-2 px-3 text-center font-bold text-cyan-400 bg-cyan-950/40 border-r border-slate-800">
                        Direct Compensation & OT Allowance (Actual Payroll Basis)
                      </th>
                    )}
                    {(viewMode === 'all' || viewMode === 'statutory') && (
                      <th colSpan={4} className="py-2 px-3 text-center font-bold text-amber-400 bg-amber-950/40 border-r border-slate-800">
                        Monthly Statutory Accruals (Leave, EOSB, Flights)
                      </th>
                    )}
                    {(viewMode === 'all' || viewMode === 'overheads') && (
                      <th colSpan={8} className="py-2 px-3 text-center font-bold text-emerald-400 bg-emerald-950/40 border-r border-slate-800">
                        Welfare, Accommodation & Site Operational Overheads
                      </th>
                    )}
                    <th colSpan={6} className="py-2 px-3 text-center font-bold text-indigo-400 bg-indigo-950/40">
                      Consolidated Cost To Company (CTC)
                    </th>
                  </tr>

                  {/* Column Headers */}
                  <tr className="border-b border-slate-800 text-slate-300 font-semibold bg-slate-900/95">
                    <th className="py-2.5 px-2 text-center w-8">
                      <input
                        type="checkbox"
                        checked={isAllFilteredSelected}
                        ref={el => {
                          if (el) el.indeterminate = isSomeFilteredSelected;
                        }}
                        onChange={toggleSelectAllFiltered}
                        className="w-3.5 h-3.5 rounded border-slate-700 bg-slate-900 text-cyan-600 focus:ring-cyan-500 cursor-pointer"
                        title={isAllFilteredSelected ? "Deselect all visible" : "Select all visible"}
                      />
                    </th>
                    <th className="py-2.5 px-2 text-center w-8">#</th>
                    <th className="py-2.5 px-2 text-center w-16">Emp ID</th>
                    <th className="py-2.5 px-3 text-left min-w-[160px]">Employee / Position</th>
                    <th className="py-2.5 px-3 text-left min-w-[130px]">Designation</th>
                    <th className="py-2.5 px-2 text-center w-12 border-r border-slate-800">Qty</th>

                    {(viewMode === 'all' || viewMode === 'direct') && (
                      <>
                        <th className="py-2.5 px-2 text-right min-w-[90px] text-cyan-300">Basic (QAR)</th>
                        <th className="py-2.5 px-2 text-right min-w-[95px] text-cyan-300" title="Actual Overtime Allowance from Payroll">OT Pay (QAR)</th>
                        <th className="py-2.5 px-2 text-right min-w-[75px]" title="Food Cash Allowance">Food</th>
                        <th className="py-2.5 px-2 text-right min-w-[75px]" title="Housing Cash Allowance">Housing</th>
                        <th className="py-2.5 px-2 text-right min-w-[75px]" title="Transport Cash Allowance">Transport</th>
                        <th className="py-2.5 px-2 text-right min-w-[75px]" title="Other Allowances">Other</th>
                        <th className="py-2.5 px-2 text-center w-14 text-slate-400" title="Working Days per Month">W.Days</th>
                        <th className="py-2.5 px-2 text-right min-w-[95px] text-cyan-400 font-bold border-r border-slate-800">Gross Monthly</th>
                      </>
                    )}

                    {(viewMode === 'all' || viewMode === 'statutory') && (
                      <>
                        <th className="py-2.5 px-2 text-right min-w-[85px] text-amber-300" title="Monthly Leave Salary Provision (Basic / 30 * 21 / 12)">Leave Sal.</th>
                        <th className="py-2.5 px-2 text-right min-w-[85px] text-amber-300" title="Monthly End of Service Gratuity (21 days/year)">EOSB Grat.</th>
                        <th className="py-2.5 px-2 text-right min-w-[80px] text-amber-300" title="Monthly Air Ticket Provision (Annual Ticket / 12)">Air Ticket</th>
                        <th className="py-2.5 px-2 text-right min-w-[95px] text-amber-400 font-bold border-r border-slate-800">Total Stat.</th>
                      </>
                    )}

                    {(viewMode === 'all' || viewMode === 'overheads') && (
                      <>
                        <th className="py-2.5 px-2 text-right min-w-[80px] text-emerald-300" title="Workmens Compensation & Medical Insurance">Insur.</th>
                        <th className="py-2.5 px-2 text-right min-w-[80px] text-emerald-300" title="QID & Visa Govt Fees Monthly">QID / Visa</th>
                        <th className="py-2.5 px-2 text-right min-w-[75px] text-emerald-300" title="PPE & Safety Equipment">PPE</th>
                        <th className="py-2.5 px-2 text-right min-w-[80px] text-emerald-300" title="Camp Accommodation Rent, Kahramaa & Maintenance">Camp Acc.</th>
                        <th className="py-2.5 px-2 text-right min-w-[80px] text-emerald-300" title="Camp Central Mess & Food Catering">Camp Mess</th>
                        <th className="py-2.5 px-2 text-right min-w-[85px] text-emerald-300" title="Site Transportation per Head (Master Matrix: 2500/5 = 500 QAR/mo). Click to edit.">Site Transp</th>
                        <th className="py-2.5 px-2 text-right min-w-[85px] text-emerald-300" title="Support Staff Cost per Head Monthly (Admin, Camp Boss, Safety Assistants). Click to edit.">Support Staff</th>
                        <th className="py-2.5 px-2 text-right min-w-[85px] text-emerald-300" title="Technical & HSE Training Cost per Head Monthly. Click to edit.">Training Cost</th>
                        <th className="py-2.5 px-2 text-right min-w-[85px] text-emerald-300" title="Other Operational & Site Overheads Monthly (Master Matrix default: 50.00 QAR/mo). Click to edit.">Other Overheads</th>
                        <th className="py-2.5 px-2 text-right min-w-[95px] text-emerald-400 font-bold border-r border-slate-800">Total Indirect</th>
                      </>
                    )}

                    <th className="py-2.5 px-2 text-right min-w-[100px] text-indigo-300 font-bold">Mth CTC/Hd</th>
                    <th className="py-2.5 px-2 text-right min-w-[100px] text-indigo-300">Ann CTC/Hd</th>
                    <th className="py-2.5 px-2 text-right min-w-[110px] text-emerald-400 font-extrabold bg-emerald-950/20">Total Monthly</th>
                    <th className="py-2.5 px-2 text-right min-w-[110px] text-emerald-400 font-bold">Total Annual</th>
                    <th className="py-2.5 px-2 text-center min-w-[75px] text-purple-300" title="Effective CTC per Working/OT Hour">QAR/hr</th>
                    <th className="py-2.5 px-2 text-center w-28">Actions</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-800/60">
                  {filteredRows.map((row, idx) => (
                    <tr 
                      key={row.id}
                      className={`hover:bg-slate-800/40 transition group ${selectedRowIds.includes(row.id) ? 'bg-cyan-950/20' : ''}`}
                    >
                      {/* Selection Checkbox */}
                      <td className="py-2 px-2 text-center">
                        <input
                          type="checkbox"
                          checked={selectedRowIds.includes(row.id)}
                          onChange={() => toggleRowSelection(row.id)}
                          className="w-3.5 h-3.5 rounded border-slate-700 bg-slate-900 text-cyan-600 focus:ring-cyan-500 cursor-pointer"
                          title="Select employee for batch overheads, export, or print"
                        />
                      </td>

                      {/* # */}
                      <td className="py-2 px-2 text-center text-slate-500 font-mono text-[11px]">
                        {idx + 1}
                      </td>

                      {/* Emp ID */}
                      <td className="py-2 px-2 text-center">
                        <span className="font-mono text-cyan-400 font-bold text-[11px] bg-cyan-950/40 px-1.5 py-0.5 rounded border border-cyan-800/40">
                          {row.empNo || (row.employeeId ? `E-${row.employeeId.slice(-4)}` : `#${idx + 1}`)}
                        </span>
                      </td>

                      {/* Position / Name (Editable) */}
                      <td className="py-1 px-2">
                        <div className="flex items-center space-x-1.5">
                          <input
                            type="text"
                            value={row.name || ''}
                            onChange={e => handleCellChange(row.id, 'name', e.target.value)}
                            className="w-full bg-transparent hover:bg-slate-950 focus:bg-slate-950 border border-transparent hover:border-slate-700 focus:border-cyan-500 rounded px-1.5 py-1 text-slate-100 font-medium focus:outline-none"
                            placeholder="Employee Name"
                          />
                          {row.hasPayrollAdjustment && (
                            <span className="px-1 py-0.5 text-[9px] font-bold rounded bg-cyan-950 text-cyan-300 border border-cyan-800" title="Synced with live payroll report">
                              PR
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Designation (Editable) */}
                      <td className="py-1 px-2">
                        <input
                          type="text"
                          value={row.designation || ''}
                          onChange={e => handleCellChange(row.id, 'designation', e.target.value)}
                          className="w-full bg-transparent hover:bg-slate-950 focus:bg-slate-950 border border-transparent hover:border-slate-700 focus:border-cyan-500 rounded px-1.5 py-1 text-slate-300 focus:outline-none"
                          placeholder="Designation"
                        />
                      </td>

                      {/* Head Count (Qty - Editable) */}
                      <td className="py-1 px-1 text-center border-r border-slate-800">
                        <input
                          type="number"
                          min="1"
                          value={row.headCount ?? 0}
                          onChange={e => handleCellChange(row.id, 'headCount', parseInt(e.target.value) || 1)}
                          className="w-10 bg-slate-950/80 border border-slate-700/80 rounded px-1 py-1 text-center font-bold text-cyan-300 focus:outline-none focus:border-cyan-400"
                        />
                      </td>

                      {/* DIRECT COMPENSATION COLUMNS */}
                      {(viewMode === 'all' || viewMode === 'direct') && (
                        <>
                          {/* Basic Salary */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              step="50"
                              value={row.basicSalary ?? 0}
                              onChange={e => handleCellChange(row.id, 'basicSalary', parseFloat(e.target.value) || 0)}
                              className="w-20 bg-slate-950/70 border border-cyan-900/60 rounded px-1.5 py-1 text-right font-semibold text-cyan-200 focus:outline-none focus:border-cyan-400"
                              title="Basic Salary in QAR (editable)"
                            />
                          </td>

                          {/* OT Allowance Pay (Actual from Payroll or custom) */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              step="25"
                              value={row.overtimeAmount ?? 0}
                              onChange={e => {
                                handleCellChange(row.id, 'isOtManual', true);
                                handleCellChange(row.id, 'overtimeAmount', parseFloat(e.target.value) || 0);
                              }}
                              className="w-20 bg-slate-950/70 border border-cyan-900/60 rounded px-1.5 py-1 text-right font-semibold text-cyan-300 focus:outline-none focus:border-cyan-400"
                              title="Overtime Allowance (Fixed + Variable OT from Payroll Report). Click to edit."
                            />
                          </td>

                          {/* Food Allowance */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              value={row.foodAllowance ?? 0}
                              onChange={e => handleCellChange(row.id, 'foodAllowance', parseFloat(e.target.value) || 0)}
                              className="w-14 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-slate-300 focus:outline-none focus:border-cyan-500"
                            />
                          </td>

                          {/* Housing Allowance */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              value={row.housingAllowance ?? 0}
                              onChange={e => handleCellChange(row.id, 'housingAllowance', parseFloat(e.target.value) || 0)}
                              className="w-14 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-slate-300 focus:outline-none focus:border-cyan-500"
                            />
                          </td>

                          {/* Transport Allowance */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              value={row.transportAllowance ?? 0}
                              onChange={e => handleCellChange(row.id, 'transportAllowance', parseFloat(e.target.value) || 0)}
                              className="w-14 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-slate-300 focus:outline-none focus:border-cyan-500"
                            />
                          </td>

                          {/* Other Allowance */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              value={row.otherAllowance ?? 0}
                              onChange={e => handleCellChange(row.id, 'otherAllowance', parseFloat(e.target.value) || 0)}
                              className="w-14 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-slate-300 focus:outline-none focus:border-cyan-500"
                            />
                          </td>

                          {/* Working Days */}
                          <td className="py-1 px-1 text-center">
                            <input
                              type="number"
                              min="1"
                              max="31"
                              value={row.workingDays ?? 0}
                              onChange={e => handleCellChange(row.id, 'workingDays', parseInt(e.target.value) || 26)}
                              className="w-10 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-center text-slate-400 focus:outline-none focus:border-cyan-500"
                            />
                          </td>

                          {/* Gross Salary (Calculated) */}
                          <td className="py-2 px-2 text-right font-bold text-cyan-400 border-r border-slate-800 bg-cyan-950/10">
                            {formatNum(row.grossMonthlySalary)}
                          </td>
                        </>
                      )}

                      {/* STATUTORY PROVISIONS COLUMNS */}
                      {(viewMode === 'all' || viewMode === 'statutory') && (
                        <>
                          {/* Leave Salary Monthly */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              value={row.leaveSalaryMonthly ?? 0}
                              onChange={e => {
                                handleCellChange(row.id, 'isLeaveSalaryManual', true);
                                handleCellChange(row.id, 'leaveSalaryMonthly', parseFloat(e.target.value) || 0);
                              }}
                              className="w-16 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-amber-200 focus:outline-none focus:border-amber-400"
                              title="Auto Formula: Basic / 30 * 21 / 12. Click to override."
                            />
                          </td>

                          {/* Gratuity Monthly */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              value={row.gratuityMonthly ?? 0}
                              onChange={e => {
                                handleCellChange(row.id, 'isGratuityManual', true);
                                handleCellChange(row.id, 'gratuityMonthly', parseFloat(e.target.value) || 0);
                              }}
                              className="w-16 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-amber-200 focus:outline-none focus:border-amber-400"
                              title="Auto: (Basic * 21 / 30) / 12 (Art. 54). Click to override."
                            />
                          </td>

                          {/* Air Ticket Monthly */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              value={row.airTicketMonthly ?? 0}
                              onChange={e => {
                                handleCellChange(row.id, 'isAirTicketManual', true);
                                handleCellChange(row.id, 'airTicketMonthly', parseFloat(e.target.value) || 0);
                              }}
                              className="w-14 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-amber-200 focus:outline-none focus:border-amber-400"
                              title="Auto: Annual Ticket / 12. Click to override."
                            />
                          </td>

                          {/* Total Statutory */}
                          <td className="py-2 px-2 text-right font-bold text-amber-400 border-r border-slate-800 bg-amber-950/10">
                            {formatNum(row.totalStatutoryMonthly)}
                          </td>
                        </>
                      )}

                      {/* OVERHEADS COLUMNS */}
                      {(viewMode === 'all' || viewMode === 'overheads') && (
                        <>
                          {/* Insurance */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              value={row.workmensCompInsuranceMonthly ?? 0}
                              onChange={e => handleCellChange(row.id, 'workmensCompInsuranceMonthly', parseFloat(e.target.value) || 0)}
                              className="w-14 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-emerald-200 focus:outline-none focus:border-emerald-400"
                            />
                          </td>

                          {/* QID / Visa */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              value={row.visaQidGovtFeesMonthly ?? 0}
                              onChange={e => handleCellChange(row.id, 'visaQidGovtFeesMonthly', parseFloat(e.target.value) || 0)}
                              className="w-14 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-emerald-200 focus:outline-none focus:border-emerald-400"
                            />
                          </td>

                          {/* PPE */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              value={row.ppeSafetyGearMonthly ?? 0}
                              onChange={e => handleCellChange(row.id, 'ppeSafetyGearMonthly', parseFloat(e.target.value) || 0)}
                              className="w-14 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-emerald-200 focus:outline-none focus:border-emerald-400"
                            />
                          </td>

                          {/* Camp Accommodation */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              value={row.campAccommodationMonthly ?? 0}
                              onChange={e => handleCellChange(row.id, 'campAccommodationMonthly', parseFloat(e.target.value) || 0)}
                              className="w-14 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-emerald-200 focus:outline-none focus:border-emerald-400"
                            />
                          </td>

                          {/* Camp Food Catering */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              value={row.campFoodCateringMonthly ?? 0}
                              onChange={e => handleCellChange(row.id, 'campFoodCateringMonthly', parseFloat(e.target.value) || 0)}
                              className="w-14 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-emerald-200 focus:outline-none focus:border-emerald-400"
                            />
                          </td>

                          {/* Site Transportation (2500/5) */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              value={row.siteTransportationMonthly ?? 0}
                              onChange={e => handleCellChange(row.id, 'siteTransportationMonthly', parseFloat(e.target.value) || 0)}
                              className="w-14 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-emerald-200 focus:outline-none focus:border-emerald-400"
                              title="Site Transportation Overhead per Head (Master Matrix: 2500/5 = 500 QAR/mo). Click to edit."
                            />
                          </td>

                          {/* Support Staff Cost (Editable per Head) */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              step="25"
                              value={row.supportStaffCostMonthly ?? 0}
                              onChange={e => handleCellChange(row.id, 'supportStaffCostMonthly', parseFloat(e.target.value) || 0)}
                              className="w-14 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-emerald-200 focus:outline-none focus:border-emerald-400 font-medium"
                              title="Support Staff Allocation per Head in QAR/mo (Master Matrix default: 100 QAR/mo). Click to edit."
                            />
                          </td>

                          {/* Training Cost (Editable per Head) */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              step="25"
                              value={row.trainingCostMonthly ?? 0}
                              onChange={e => handleCellChange(row.id, 'trainingCostMonthly', parseFloat(e.target.value) || 0)}
                              className="w-14 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-emerald-200 focus:outline-none focus:border-emerald-400 font-medium"
                              title="Technical & Safety Training Cost per Head in QAR/mo (Master Matrix: 600/12 = 50 QAR/mo). Click to edit."
                            />
                          </td>

                          {/* Other Overheads (Editable per Head) */}
                          <td className="py-1 px-1 text-right">
                            <input
                              type="number"
                              min="0"
                              step="5"
                              value={row.otherOverheadsMonthly ?? 0}
                              onChange={e => handleCellChange(row.id, 'otherOverheadsMonthly', parseFloat(e.target.value) || 0)}
                              className="w-14 bg-transparent hover:bg-slate-950 border border-transparent hover:border-slate-700 rounded px-1 py-1 text-right text-emerald-200 focus:outline-none focus:border-emerald-400 font-medium"
                              title="Other Operational & Site Overheads per Head (Master Matrix: 50.00 QAR/mo). Click to edit."
                            />
                          </td>

                          {/* Total Indirect */}
                          <td className="py-2 px-2 text-right font-bold text-emerald-400 border-r border-slate-800 bg-emerald-950/10">
                            {formatNum(row.totalIndirectMonthly)}
                          </td>
                        </>
                      )}

                      {/* CONSOLIDATED CTC METRICS */}
                      <td className="py-2 px-2 text-right font-bold text-indigo-300">
                        {formatNum(row.monthlyCtcPerHead)}
                      </td>

                      <td className="py-2 px-2 text-right text-indigo-300">
                        {formatNum(row.annualCtcPerHead)}
                      </td>

                      <td className="py-2 px-2 text-right font-extrabold text-emerald-300 bg-emerald-950/20">
                        {formatNum(row.totalMonthlyCtc)}
                      </td>

                      <td className="py-2 px-2 text-right font-bold text-emerald-400">
                        {formatNum(row.totalAnnualCtc)}
                      </td>

                      <td className="py-2 px-2 text-center font-mono font-semibold text-purple-300">
                        {row.hourlyCtcRate.toFixed(2)}
                      </td>

                      {/* Row Action Buttons */}
                      <td className="py-1.5 px-2 text-center">
                        <div className="flex items-center justify-center space-x-1">
                          {/* Calculator / Inspector */}
                          <button
                            onClick={() => {
                              const emp = employees.find(e => e.id === row.employeeId || e.empNo === row.empNo);
                              if (emp) {
                                handleSelectEmployeeForCalculation(emp.id);
                              } else {
                                setCalculatedEmployeeRow(row);
                              }
                              setIsEmployeeCalculatorOpen(true);
                            }}
                            className="p-1 hover:bg-slate-800 text-slate-400 hover:text-cyan-400 rounded transition"
                            title="Open interactive CTC calculator for this employee"
                          >
                            <Calculator className="w-3.5 h-3.5" />
                          </button>

                          {/* Individual PDF Download */}
                          <button
                            onClick={() => downloadIndividualEmployeePdf(row, company, selectedMonth, selectedYear)}
                            className="group p-1 hover:bg-slate-800 text-slate-400 hover:text-rose-400 rounded transition"
                            title="Download Individual Employee CTC Statement PDF"
                          >
                            <PdfDownloadIcon size={16} />
                          </button>

                          {/* Individual Excel Download */}
                          <button
                            onClick={() => downloadIndividualEmployeeExcel(row, company.name, selectedMonth, selectedYear)}
                            className="group p-1 hover:bg-slate-800 text-slate-400 hover:text-emerald-400 rounded transition"
                            title="Download Individual Employee CTC Statement Excel (.xlsx)"
                          >
                            <ExcelDownloadIcon size={16} />
                          </button>

                          {/* Print Individual */}
                          <button
                            onClick={() => openIndividualEmployeePrintWindow(row, company, selectedMonth, selectedYear)}
                            className="p-1 hover:bg-slate-800 text-slate-400 hover:text-blue-400 rounded transition"
                            title="Print Individual Employee CTC Statement"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>

                          {/* Delete */}
                          <button
                            onClick={() => handleDeleteRow(row.id)}
                            className="p-1 hover:bg-slate-800 text-slate-400 hover:text-rose-400 rounded transition"
                            title="Delete row"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>

                {/* Matrix Totals Footer */}
                <tfoot className="sticky bottom-0 z-20 bg-slate-950 border-t-2 border-slate-700 shadow-xl font-bold">
                  <tr className="text-slate-100 text-xs">
                    <td colSpan={5} className="py-3 px-3 text-left tracking-wide font-extrabold text-cyan-400">
                      CUMULATIVE WORKFORCE TOTALS ({summary.totalHeadCount} EMPLOYEES)
                    </td>
                    <td className="py-3 px-2 text-center text-cyan-300 font-extrabold border-r border-slate-800">
                      {summary.totalHeadCount}
                    </td>

                    {(viewMode === 'all' || viewMode === 'direct') && (
                      <>
                        <td colSpan={7} className="py-3 px-3 text-right text-slate-400">
                          Total Direct Wages & Overtime:
                        </td>
                        <td className="py-3 px-2 text-right font-extrabold text-cyan-300 border-r border-slate-800 bg-cyan-950/20">
                          {formatNum(summary.totalDirectSalaryMonthly)}
                        </td>
                      </>
                    )}

                    {(viewMode === 'all' || viewMode === 'statutory') && (
                      <>
                        <td colSpan={3} className="py-3 px-3 text-right text-slate-400">
                          Total Statutory Provisions:
                        </td>
                        <td className="py-3 px-2 text-right font-extrabold text-amber-300 border-r border-slate-800 bg-amber-950/20">
                          {formatNum(summary.totalStatutoryMonthly)}
                        </td>
                      </>
                    )}

                    {(viewMode === 'all' || viewMode === 'overheads') && (
                      <>
                        <td colSpan={9} className="py-3 px-3 text-right text-slate-400">
                          Total Site & Camp Overheads:
                        </td>
                        <td className="py-3 px-2 text-right font-extrabold text-emerald-300 border-r border-slate-800 bg-emerald-950/20">
                          {formatNum(summary.totalIndirectMonthly)}
                        </td>
                      </>
                    )}

                    <td className="py-3 px-2 text-right text-indigo-300">
                      {formatNum(summary.avgMonthlyCtcPerHead)}
                    </td>

                    <td className="py-3 px-2 text-right text-slate-400">
                      {formatNum(summary.avgAnnualCtcPerHead)}
                    </td>

                    <td className="py-3 px-2 text-right font-extrabold text-emerald-300 text-sm bg-emerald-950/40">
                      {formatNum(summary.totalMonthlyCtc)}
                    </td>

                    <td className="py-3 px-2 text-right font-extrabold text-emerald-400">
                      {formatNum(summary.totalAnnualCtc)}
                    </td>

                    <td className="py-3 px-2 text-center text-purple-300 font-mono">
                      {summary.avgHourlyCtcRate.toFixed(2)}
                    </td>

                    <td></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 3.1 DRAFT CTC REPORT LOCAL TAB (INDEPENDENT NEW PROJECT COSTING) */}
      {activeSubTab === 'draft-local' && (
        <DraftProjectCTCReportView type="local" />
      )}

      {/* 3.2 DRAFT CTC REPORT INTERNATIONAL TAB (INDEPENDENT NEW PROJECT COSTING) */}
      {activeSubTab === 'draft-intl' && (
        <DraftProjectCTCReportView type="international" />
      )}

      {/* 4. VISUAL ANALYTICS & CHARTS TAB */}
      {activeSubTab === 'analytics' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Component Distribution Pie Chart */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <PieChart className="w-5 h-5 text-cyan-400" />
              Workforce CTC Cost Breakdown (Monthly)
            </h3>
            <p className="text-xs text-slate-400">
              Proportion of monthly expenditures allocated across direct wages, statutory accruals, and indirect site overheads.
            </p>

            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <RechartsPieChart>
                  <Pie
                    data={distributionData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={95}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {distributionData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <RechartsTooltip 
                    formatter={(val: any) => [`${formatQAR(Number(val))}`, 'Total Cost']}
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px' }}
                  />
                  <Legend />
                </RechartsPieChart>
              </ResponsiveContainer>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-4 border-t border-slate-800 text-center">
              <div className="p-3 bg-slate-950/60 rounded-lg border border-slate-800">
                <div className="text-[11px] text-slate-400">Direct Wages</div>
                <div className="text-sm font-bold text-cyan-400 mt-1">{formatQAR(summary.totalDirectSalaryMonthly)}</div>
                <div className="text-[10px] text-slate-500">{summary.directSalaryPercentage}% of Total</div>
              </div>
              <div className="p-3 bg-slate-950/60 rounded-lg border border-slate-800">
                <div className="text-[11px] text-slate-400">Statutory Accruals</div>
                <div className="text-sm font-bold text-amber-400 mt-1">{formatQAR(summary.totalStatutoryMonthly)}</div>
                <div className="text-[10px] text-slate-500">{summary.statutoryPercentage}% of Total</div>
              </div>
              <div className="p-3 bg-slate-950/60 rounded-lg border border-slate-800">
                <div className="text-[11px] text-slate-400">Site Overheads</div>
                <div className="text-sm font-bold text-emerald-400 mt-1">{formatQAR(summary.totalIndirectMonthly)}</div>
                <div className="text-[10px] text-slate-500">{summary.indirectPercentage}% of Total</div>
              </div>
            </div>
          </div>

          {/* Top Positions CTC Comparison Bar Chart */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <BarChart className="w-5 h-5 text-cyan-400" />
              Top 10 Roles - CTC Component Stack (QAR / Head)
            </h3>
            <p className="text-xs text-slate-400">
              Stack analysis of direct wages vs. statutory vs. site overheads for the first 10 workforce positions.
            </p>

            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topTradesChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
                  <XAxis dataKey="name" stroke="#94a3b8" fontSize={10} />
                  <YAxis stroke="#94a3b8" fontSize={10} />
                  <RechartsTooltip 
                    formatter={(val: any) => [`QAR ${Number(val).toLocaleString()}`, '']}
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: '8px' }}
                  />
                  <Legend />
                  <Bar dataKey="Direct Salary" stackId="a" fill="#0284c7" />
                  <Bar dataKey="Statutory" stackId="a" fill="#f59e0b" />
                  <Bar dataKey="Overheads" stackId="a" fill="#10b981" />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="p-3 bg-cyan-950/30 border border-cyan-800/40 rounded-lg text-xs text-cyan-300 flex items-start space-x-2">
              <Sparkles className="w-4 h-4 text-cyan-400 flex-shrink-0 mt-0.5" />
              <span>
                <strong>Cost Optimization Insight:</strong> Statutory accruals scale strictly with Basic Salary (Leave Salary: Basic/12, EOSB: Basic*21/360). For site staff, direct accommodation and mess facilities can be optimized based on trade category.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* 5. STATUTORY COMPLIANCE GUIDELINES TAB */}
      {activeSubTab === 'guidelines' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow space-y-3">
            <div className="flex items-center space-x-2 text-cyan-400 font-bold text-sm">
              <Building2 className="w-4 h-4" />
              <span>Qatar Labour Law (Law No. 14 / 2004)</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Standard workweek consists of 48 hours maximum (8 hours per day, 6 days per week). During Ramadan, maximum regular hours are reduced to 36 hours per week (6 hours per day).
            </p>
            <div className="text-[11px] text-slate-400 space-y-1.5 pt-2 border-t border-slate-800">
              <div>&bull; <strong>Article 74 (Overtime):</strong> Payable at standard hourly wage + minimum 25% premium (1.25x).</div>
              <div>&bull; <strong>Article 75 (Fridays/Holidays):</strong> Rest day work requires wage + 50% premium (1.50x) plus alternative day off.</div>
              <div>&bull; <strong>Law No. 17 of 2020:</strong> Non-discriminatory statutory minimum wage of QAR 1,000 basic plus food (QAR 300) and housing (QAR 500) if not provided in kind.</div>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow space-y-3">
            <div className="flex items-center space-x-2 text-amber-400 font-bold text-sm">
              <ShieldCheck className="w-4 h-4" />
              <span>Statutory Provisions (Leave & EOSB)</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Employers must maintain monthly provisions for end-of-service benefits and annual leave wages so liability is fully recognized in monthly cost accounting.
            </p>
            <div className="text-[11px] text-slate-400 space-y-1.5 pt-2 border-t border-slate-800">
              <div>&bull; <strong>Article 54 (End of Service Gratuity):</strong> Minimum 21 days basic salary per completed year of service after 1 full year.</div>
              <div>&bull; <strong>Article 79 (Annual Leave):</strong> 3 weeks (1-5 years) or 4 weeks (5+ years) paid annual leave. Standardly accrued at 1/12th of basic monthly salary.</div>
              <div>&bull; <strong>Repatriation Air Ticket:</strong> Mandatory return air ticket to home country every 1 or 2 years as stipulated in employment contract.</div>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 shadow space-y-3">
            <div className="flex items-center space-x-2 text-emerald-400 font-bold text-sm">
              <Briefcase className="w-4 h-4" />
              <span>Site Burden & Welfare Overheads</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Industrial and field operations require ongoing compliance expenses that constitute true direct site overhead burden per head:
            </p>
            <div className="text-[11px] text-slate-400 space-y-1.5 pt-2 border-t border-slate-800">
              <div>&bull; <strong>Workmen's Compensation:</strong> Mandatory occupational injury insurance coverage.</div>
              <div>&bull; <strong>Residency & QID Amortization:</strong> QID, medical commission, fingerprinting, and labour approval fees.</div>
              <div>&bull; <strong>PPE & Safety Gear:</strong> Site boots, helmets, high-vis vests, goggles, and welding/sprayer protection.</div>
              <div>&bull; <strong>Camp Logistics:</strong> Accommodation rent, utilities (Kahramaa), catering mess, and site bus transportation.</div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 6. MODAL: DEDICATED EMPLOYEE PICKER & AUTOMATIC CTC CALCULATOR */}
      {/* ========================================================================= */}
      {isEmployeeCalculatorOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in-95">
            {/* Modal Header */}
            <div className="flex justify-between items-start border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-cyan-400" />
                  Select Employee & Auto-Calculate CTC
                </h3>
                <p className="text-xs text-slate-400">
                  Select any employee from Human Resources to automatically pull their actual Basic, OT Allowance, and payroll components to compute their exact CTC. All fields are live editable.
                </p>
              </div>
              <button
                onClick={() => setIsEmployeeCalculatorOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg text-lg font-bold"
              >
                &times;
              </button>
            </div>

            {/* Employee Selection Dropdown Bar */}
            <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
              <label className="block text-xs font-bold text-slate-300">
                Choose Employee from Directory ({employees.length} available):
              </label>
              <div className="flex flex-col sm:flex-row gap-3">
                <select
                  value={selectedEmployeeId}
                  onChange={e => handleSelectEmployeeForCalculation(e.target.value)}
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-500 font-medium"
                >
                  <option value="">-- Choose an employee to auto-pick payroll data --</option>
                  {employees.map(emp => {
                    const deptStr = typeof emp.department === 'object' && emp.department !== null ? ((emp.department as any).name || (emp.department as any).code || 'Site') : (emp.department || 'Site');
                    const desigStr = typeof emp.designation === 'object' && emp.designation !== null ? ((emp.designation as any).title || (emp.designation as any).name || 'Staff') : (emp.designation || 'Staff');
                    return (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} (Emp #{emp.empNo || 'N/A'}) - {desigStr} [{deptStr}] - Basic: QAR {emp.basicSalary || 0}
                      </option>
                    );
                  })}
                </select>

                <div className="flex items-center space-x-2">
                  <div className="px-3 py-2 bg-slate-800/80 rounded-lg border border-slate-700 text-xs text-slate-300">
                    Month: <strong className="text-cyan-400">{selectedMonth} {selectedYear}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Calculated Breakdown Display */}
            {calculatedEmployeeRow && (
              <div className="space-y-4">
                {/* Profile Banner */}
                <div className="bg-gradient-to-r from-slate-950 via-slate-900 to-cyan-950/40 p-4 rounded-xl border border-cyan-900/40 flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
                  <div>
                    <div className="text-base font-extrabold text-white flex items-center gap-2">
                      {calculatedEmployeeRow.name}
                      <span className="text-xs px-2 py-0.5 rounded bg-cyan-950 text-cyan-300 border border-cyan-700 font-mono">
                        Emp #{calculatedEmployeeRow.empNo || 'N/A'}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                        {calculatedEmployeeRow.category}
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 mt-1">
                      {calculatedEmployeeRow.designation} &bull; {calculatedEmployeeRow.department}
                    </div>
                  </div>

                  {/* CTC Highlight Cards */}
                  <div className="flex items-center space-x-3">
                    <div className="bg-slate-900/90 border border-slate-700 px-3.5 py-2 rounded-lg text-right">
                      <div className="text-[10px] text-slate-400 uppercase font-bold">Monthly CTC</div>
                      <div className="text-lg font-extrabold text-emerald-400">
                        {formatQAR(calculatedEmployeeRow.monthlyCtcPerHead)}
                      </div>
                    </div>

                    <div className="bg-slate-900/90 border border-slate-700 px-3.5 py-2 rounded-lg text-right">
                      <div className="text-[10px] text-slate-400 uppercase font-bold">Annual CTC</div>
                      <div className="text-lg font-extrabold text-cyan-400">
                        {formatQAR(calculatedEmployeeRow.annualCtcPerHead)}
                      </div>
                    </div>

                    <div className="bg-slate-900/90 border border-slate-700 px-3.5 py-2 rounded-lg text-right">
                      <div className="text-[10px] text-slate-400 uppercase font-bold">Hourly Rate</div>
                      <div className="text-lg font-extrabold text-purple-400">
                        {formatQAR(calculatedEmployeeRow.hourlyCtcRate)}/hr
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live Payroll Extracted Data Notice */}
                {extractedPayrollData && (
                  <div className="p-3 bg-cyan-950/40 border border-cyan-800/40 rounded-lg text-xs text-cyan-200 flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <Zap className="w-4 h-4 text-cyan-400 flex-shrink-0" />
                      <span>
                        <strong>Live Payroll Sync ({selectedMonth} {selectedYear}):</strong> Actual Basic: <strong>QAR {extractedPayrollData.actualBasic}</strong> | Actual OT Pay: <strong>QAR {extractedPayrollData.totalOtPay}</strong> (Fixed OT: QAR {extractedPayrollData.fixedOtAllowance} + Normal: QAR {extractedPayrollData.normalOtPay} + Special: QAR {extractedPayrollData.specialOtPay}) | Gross Earnings: <strong>QAR {extractedPayrollData.grossEarnings}</strong>
                      </span>
                    </div>
                    {extractedPayrollData.hasPayrollAdjustment && (
                      <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 text-[10px] font-bold border border-emerald-800">
                        Adjusted in Payroll
                      </span>
                    )}
                  </div>
                )}

                {/* 4 Editable CTC Sections Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {/* Section 1: Direct Compensation & OT */}
                  <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                    <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                      <div className="font-bold text-cyan-400 flex items-center gap-1.5">
                        <DollarSign className="w-4 h-4" />
                        <span>1. Direct Compensation & OT Pay</span>
                      </div>
                      <span className="font-bold text-white bg-slate-800 px-2 py-0.5 rounded text-[11px]">
                        Gross: {formatQAR(calculatedEmployeeRow.grossMonthlySalary)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-slate-400 mb-1">Basic Salary (QAR)</label>
                        <input
                          type="number"
                          step="50"
                          value={calculatedEmployeeRow.basicSalary ?? 0}
                          onChange={e => handleEmployeeCalculatorFieldChange('basicSalary', parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-900 border border-cyan-800 rounded px-2.5 py-1.5 text-white font-bold"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1">OT Allowance Pay (QAR)</label>
                        <input
                          type="number"
                          step="25"
                          value={calculatedEmployeeRow.overtimeAmount ?? 0}
                          onChange={e => {
                            handleEmployeeCalculatorFieldChange('isOtManual', true);
                            handleEmployeeCalculatorFieldChange('overtimeAmount', parseFloat(e.target.value) || 0);
                          }}
                          className="w-full bg-slate-900 border border-cyan-800 rounded px-2.5 py-1.5 text-cyan-300 font-bold"
                          title="Actual OT Allowance from Payroll Report. Editable."
                        />
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1">Food Allowance (QAR)</label>
                        <input
                          type="number"
                          value={calculatedEmployeeRow.foodAllowance ?? 0}
                          onChange={e => handleEmployeeCalculatorFieldChange('foodAllowance', parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1">Housing Allowance (QAR)</label>
                        <input
                          type="number"
                          value={calculatedEmployeeRow.housingAllowance ?? 0}
                          onChange={e => handleEmployeeCalculatorFieldChange('housingAllowance', parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1">Transport Allowance (QAR)</label>
                        <input
                          type="number"
                          value={calculatedEmployeeRow.transportAllowance ?? 0}
                          onChange={e => handleEmployeeCalculatorFieldChange('transportAllowance', parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1">Other Allowances (QAR)</label>
                        <input
                          type="number"
                          value={calculatedEmployeeRow.otherAllowance ?? 0}
                          onChange={e => handleEmployeeCalculatorFieldChange('otherAllowance', parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Section 2: Statutory Accruals */}
                  <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                    <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                      <div className="font-bold text-amber-400 flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4" />
                        <span>2. Statutory Accruals (Monthly Provision)</span>
                      </div>
                      <span className="font-bold text-white bg-slate-800 px-2 py-0.5 rounded text-[11px]">
                        Stat: {formatQAR(calculatedEmployeeRow.totalStatutoryMonthly)}
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      <div>
                        <div className="flex justify-between text-slate-400 mb-1">
                          <span>Leave Salary Accrual (Basic / 30 &times; 21 / 12)</span>
                          <span className="text-amber-300 font-bold">{formatQAR(calculatedEmployeeRow.leaveSalaryMonthly)}/mo</span>
                        </div>
                        <input
                          type="number"
                          value={calculatedEmployeeRow.leaveSalaryMonthly ?? 0}
                          onChange={e => {
                            handleEmployeeCalculatorFieldChange('isLeaveSalaryManual', true);
                            handleEmployeeCalculatorFieldChange('leaveSalaryMonthly', parseFloat(e.target.value) || 0);
                          }}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-slate-400 mb-1">
                          <span>EOSB Gratuity (Art. 54 - 21 days/yr)</span>
                          <span className="text-amber-300 font-bold">{formatQAR(calculatedEmployeeRow.gratuityMonthly)}/mo</span>
                        </div>
                        <input
                          type="number"
                          value={calculatedEmployeeRow.gratuityMonthly ?? 0}
                          onChange={e => {
                            handleEmployeeCalculatorFieldChange('isGratuityManual', true);
                            handleEmployeeCalculatorFieldChange('gratuityMonthly', parseFloat(e.target.value) || 0);
                          }}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-slate-400 mb-1">
                          <span>Annual Air Ticket Amortization</span>
                          <span className="text-amber-300 font-bold">{formatQAR(calculatedEmployeeRow.airTicketMonthly)}/mo</span>
                        </div>
                        <input
                          type="number"
                          step="100"
                          value={calculatedEmployeeRow.annualAirTicketCost ?? 0}
                          onChange={e => handleEmployeeCalculatorFieldChange('annualAirTicketCost', parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                          placeholder="Annual air ticket cost in QAR (default 1200 or 1800)"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Section 3: Site & Camp Overheads */}
                  <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                    <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                      <div className="font-bold text-emerald-400 flex items-center gap-1.5">
                        <Briefcase className="w-4 h-4" />
                        <span>3. Camp, Welfare & Operational Overheads</span>
                      </div>
                      <span className="font-bold text-white bg-slate-800 px-2 py-0.5 rounded text-[11px]">
                        Overheads: {formatQAR(calculatedEmployeeRow.totalIndirectMonthly)}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-slate-400 mb-1">Camp Housing (QAR/mo)</label>
                        <input
                          type="number"
                          value={calculatedEmployeeRow.campAccommodationMonthly ?? 0}
                          onChange={e => handleEmployeeCalculatorFieldChange('campAccommodationMonthly', parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1">Camp Mess / Catering</label>
                        <input
                          type="number"
                          value={calculatedEmployeeRow.campFoodCateringMonthly ?? 0}
                          onChange={e => handleEmployeeCalculatorFieldChange('campFoodCateringMonthly', parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1">Site Transport</label>
                        <input
                          type="number"
                          value={calculatedEmployeeRow.siteTransportationMonthly ?? 0}
                          onChange={e => handleEmployeeCalculatorFieldChange('siteTransportationMonthly', parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1">Workmen's Comp Ins.</label>
                        <input
                          type="number"
                          value={calculatedEmployeeRow.workmensCompInsuranceMonthly ?? 0}
                          onChange={e => handleEmployeeCalculatorFieldChange('workmensCompInsuranceMonthly', parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1">Visa / QID Fees</label>
                        <input
                          type="number"
                          value={calculatedEmployeeRow.visaQidGovtFeesMonthly ?? 0}
                          onChange={e => handleEmployeeCalculatorFieldChange('visaQidGovtFeesMonthly', parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1">PPE & Safety Gear</label>
                        <input
                          type="number"
                          value={calculatedEmployeeRow.ppeSafetyGearMonthly ?? 0}
                          onChange={e => handleEmployeeCalculatorFieldChange('ppeSafetyGearMonthly', parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1">Support Staff Allocation</label>
                        <input
                          type="number"
                          step="25"
                          value={calculatedEmployeeRow.supportStaffCostMonthly ?? 0}
                          onChange={e => handleEmployeeCalculatorFieldChange('supportStaffCostMonthly', parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white font-medium"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1">Training & Safety Induction</label>
                        <input
                          type="number"
                          step="25"
                          value={calculatedEmployeeRow.trainingCostMonthly ?? 0}
                          onChange={e => handleEmployeeCalculatorFieldChange('trainingCostMonthly', parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white font-medium"
                        />
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1">Other Overheads</label>
                        <input
                          type="number"
                          step="5"
                          value={calculatedEmployeeRow.otherOverheadsMonthly ?? 0}
                          onChange={e => handleEmployeeCalculatorFieldChange('otherOverheadsMonthly', parseFloat(e.target.value) || 0)}
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Section 4: Consolidated Summary & Rates */}
                  <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3 flex flex-col justify-between">
                    <div>
                      <div className="flex justify-between items-center border-b border-slate-800 pb-2">
                        <div className="font-bold text-indigo-400 flex items-center gap-1.5">
                          <Layers className="w-4 h-4" />
                          <span>4. Consolidated Cost To Company</span>
                        </div>
                      </div>

                      <div className="space-y-2 pt-3">
                        <div className="flex justify-between items-center p-2 bg-slate-900 rounded">
                          <span className="text-slate-300 font-medium">Monthly CTC per Head</span>
                          <span className="text-emerald-400 font-extrabold text-sm">{formatQAR(calculatedEmployeeRow.monthlyCtcPerHead)}</span>
                        </div>

                        <div className="flex justify-between items-center p-2 bg-slate-900 rounded">
                          <span className="text-slate-300 font-medium">Annual Projected CTC (12 Mths)</span>
                          <span className="text-cyan-400 font-bold text-sm">{formatQAR(calculatedEmployeeRow.annualCtcPerHead)}</span>
                        </div>

                        <div className="flex justify-between items-center p-2 bg-slate-900 rounded">
                          <span className="text-slate-300 font-medium">Hourly CTC Cost Rate</span>
                          <span className="text-purple-400 font-bold font-mono">{formatQAR(calculatedEmployeeRow.hourlyCtcRate)} / hr</span>
                        </div>

                        <div className="flex justify-between items-center p-2 bg-slate-900 rounded">
                          <span className="text-slate-300 font-medium">Daily CTC Cost Rate</span>
                          <span className="text-slate-200 font-bold font-mono">{formatQAR(calculatedEmployeeRow.dailyCtcRate)} / day</span>
                        </div>
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-800">
                      Direct Wage Ratio: <strong className="text-cyan-400">{Math.round((calculatedEmployeeRow.grossMonthlySalary / calculatedEmployeeRow.monthlyCtcPerHead) * 100)}%</strong> &bull; Overhead Ratio: <strong className="text-emerald-400">{Math.round((calculatedEmployeeRow.totalIndirectMonthly / calculatedEmployeeRow.monthlyCtcPerHead) * 100)}%</strong>
                    </div>
                  </div>
                </div>

                {/* Individual Export Actions Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800">
                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => downloadIndividualEmployeePdf(calculatedEmployeeRow, company, selectedMonth, selectedYear)}
                      className="group px-3.5 py-2 rounded-lg bg-rose-700 hover:bg-rose-600 text-white text-xs font-semibold flex items-center space-x-2 transition shadow"
                    >
                      <PdfDownloadIcon size={18} />
                      <span>Download Employee PDF</span>
                    </button>

                    <button
                      onClick={() => downloadIndividualEmployeeExcel(calculatedEmployeeRow, company.name, selectedMonth, selectedYear)}
                      className="group px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-semibold flex items-center space-x-2 transition shadow"
                    >
                      <ExcelDownloadIcon size={18} />
                      <span>Download Employee Excel (.xlsx)</span>
                    </button>

                    <button
                      onClick={() => openIndividualEmployeePrintWindow(calculatedEmployeeRow, company, selectedMonth, selectedYear)}
                      className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center space-x-1.5 transition shadow"
                    >
                      <Printer className="w-4 h-4" />
                      <span>Print Statement</span>
                    </button>
                  </div>

                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => {
                        if (calculatedEmployeeRow) {
                          setSelectedSingleEmpId(calculatedEmployeeRow.id);
                          setEmployeeSelectionMode('single');
                          setOnlyShowSelected(false);
                          setIsEmployeeCalculatorOpen(false);
                          triggerToast(`Filtered CTC Report to ${calculatedEmployeeRow.name}`);
                        }
                      }}
                      className="px-3 py-2 bg-indigo-900/60 hover:bg-indigo-800 border border-indigo-700/60 text-indigo-200 text-xs font-semibold rounded-lg transition flex items-center space-x-1"
                      title="Filter main report to show this employee"
                    >
                      <Eye className="w-3.5 h-3.5 text-indigo-300" />
                      <span>View in Report</span>
                    </button>

                    <button
                      onClick={() => setIsEmployeeCalculatorOpen(false)}
                      className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-lg transition"
                    >
                      Close
                    </button>

                    <button
                      onClick={handleSaveCalculatedEmployeeToMatrix}
                      className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold rounded-lg shadow-lg shadow-cyan-600/30 transition flex items-center space-x-1.5"
                    >
                      <Save className="w-4 h-4" />
                      <span>Save / Update in Matrix Table</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 7. MODAL: BATCH OVERHEADS ADJUSTMENT */}
      {/* ========================================================================= */}
      {showBatchModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Sliders className="w-5 h-5 text-amber-400" />
                  Batch Adjust Operational Parameters
                </h3>
                <p className="text-xs text-slate-400">
                  Update camp accommodation, meals, PPE or OT multiplier simultaneously.
                </p>
              </div>
              <button
                onClick={() => setShowBatchModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                &times;
              </button>
            </div>

            {/* Target Scope */}
            {selectedRowIds.length > 0 && (
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-2 text-xs">
                <span className="text-slate-300 font-bold block">Apply Adjustments To:</span>
                <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                  <label className="flex items-center space-x-2 cursor-pointer text-cyan-300 font-semibold">
                    <input
                      type="radio"
                      name="batchTarget"
                      checked={batchTarget === 'selected'}
                      onChange={() => setBatchTarget('selected')}
                      className="text-cyan-600 focus:ring-cyan-500"
                    />
                    <span>Selected Employees Only ({selectedRowIds.length} heads)</span>
                  </label>
                  <label className="flex items-center space-x-2 cursor-pointer text-slate-300">
                    <input
                      type="radio"
                      name="batchTarget"
                      checked={batchTarget === 'all'}
                      onChange={() => setBatchTarget('all')}
                      className="text-cyan-600 focus:ring-cyan-500"
                    />
                    <span>All Workforce Rows ({rows.length})</span>
                  </label>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-slate-400 font-medium mb-1">OT Hours per Day</label>
                <input
                  type="number"
                  step="0.5"
                  value={batchParams.overtimeHoursPerDay ?? 0}
                  onChange={e => setBatchParams({ ...batchParams, overtimeHoursPerDay: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">OT Multiplier</label>
                <input
                  type="number"
                  step="0.05"
                  value={batchParams.overtimeMultiplier ?? 0}
                  onChange={e => setBatchParams({ ...batchParams, overtimeMultiplier: parseFloat(e.target.value) || 1.25 })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Annual Air Ticket (QAR/yr)</label>
                <input
                  type="number"
                  step="100"
                  value={batchParams.annualAirTicketCost ?? 0}
                  onChange={e => setBatchParams({ ...batchParams, annualAirTicketCost: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Camp Housing (QAR/mo)</label>
                <input
                  type="number"
                  step="25"
                  value={batchParams.campAccommodationMonthly ?? 0}
                  onChange={e => setBatchParams({ ...batchParams, campAccommodationMonthly: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Camp Mess / Catering (QAR/mo)</label>
                <input
                  type="number"
                  step="25"
                  value={batchParams.campFoodCateringMonthly ?? 0}
                  onChange={e => setBatchParams({ ...batchParams, campFoodCateringMonthly: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Site Transport (QAR/mo)</label>
                <input
                  type="number"
                  step="25"
                  value={batchParams.siteTransportationMonthly ?? 0}
                  onChange={e => setBatchParams({ ...batchParams, siteTransportationMonthly: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">PPE & Safety Gear (QAR/mo)</label>
                <input
                  type="number"
                  step="10"
                  value={batchParams.ppeSafetyGearMonthly ?? 0}
                  onChange={e => setBatchParams({ ...batchParams, ppeSafetyGearMonthly: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Workmen's Comp Ins. (QAR/mo)</label>
                <input
                  type="number"
                  step="5"
                  value={batchParams.workmensCompInsuranceMonthly ?? 0}
                  onChange={e => setBatchParams({ ...batchParams, workmensCompInsuranceMonthly: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Support Staff Cost (QAR/mo)</label>
                <input
                  type="number"
                  step="25"
                  value={batchParams.supportStaffCostMonthly ?? 0}
                  onChange={e => setBatchParams({ ...batchParams, supportStaffCostMonthly: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Training & HSE Induction (QAR/mo)</label>
                <input
                  type="number"
                  step="25"
                  value={batchParams.trainingCostMonthly ?? 0}
                  onChange={e => setBatchParams({ ...batchParams, trainingCostMonthly: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-medium mb-1">Other Overheads (QAR/mo)</label>
                <input
                  type="number"
                  step="5"
                  value={batchParams.otherOverheadsMonthly ?? 0}
                  onChange={e => setBatchParams({ ...batchParams, otherOverheadsMonthly: parseFloat(e.target.value) || 0 })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
            </div>

            <div className="flex justify-end space-x-3 pt-3 border-t border-slate-800">
              <button
                onClick={() => setShowBatchModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-lg transition"
              >
                Cancel
              </button>
              <button
                onClick={handleApplyBatchParameters}
                className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold rounded-lg shadow-lg shadow-cyan-600/20 transition"
              >
                Apply to {batchTarget === 'selected' && selectedRowIds.length > 0 ? `${selectedRowIds.length} Selected` : 'All Rows'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 8. MODAL: SELECT ONE OR MORE EMPLOYEES FOR CTC REPORT */}
      {/* ========================================================================= */}
      {isMultiSelectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-4xl max-h-[90vh] flex flex-col shadow-2xl animate-in fade-in zoom-in-95">
            {/* Modal Header */}
            <div className="flex justify-between items-start border-b border-slate-800 p-5">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <CheckSquare className="w-5 h-5 text-cyan-400" />
                  Select One or More Employees for CTC Report
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Choose specific employees to generate a focused CTC Report, compare costs, and export to Excel, PDF, or Print.
                </p>
              </div>
              <button
                onClick={() => setIsMultiSelectModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg text-lg font-bold"
              >
                &times;
              </button>
            </div>

            {/* Filter and Quick Action Controls */}
            <div className="p-4 bg-slate-950 border-b border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                {/* Search */}
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search by Employee Name, Emp No, Designation..."
                    value={multiSelectSearch}
                    onChange={e => setMultiSelectSearch(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
                  />
                </div>

                {/* Department filter */}
                <select
                  value={multiSelectDeptFilter}
                  onChange={e => setMultiSelectDeptFilter(e.target.value)}
                  className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
                >
                  <option value="All">All Departments</option>
                  {departments.map((d: any) => {
                    const id = typeof d === 'object' && d !== null ? (d.id || d.name) : String(d);
                    const name = typeof d === 'object' && d !== null ? (d.name || d.code || d.id) : String(d);
                    return <option key={id} value={name}>{name}</option>;
                  })}
                </select>

                {/* Category filter */}
                <select
                  value={multiSelectCategoryFilter}
                  onChange={e => setMultiSelectCategoryFilter(e.target.value)}
                  className="bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-cyan-500"
                >
                  <option value="All">All Categories</option>
                  <option value="Staff">Staff</option>
                  <option value="Skilled">Skilled</option>
                  <option value="Semi-Skilled">Semi-Skilled</option>
                  <option value="Unskilled">Unskilled</option>
                </select>
              </div>

              {/* Quick Preset Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <button
                    onClick={() => {
                      const allVisible = modalFilteredEmployees.map(r => r.id);
                      setSelectedRowIds(prev => Array.from(new Set([...prev, ...allVisible])));
                    }}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded border border-slate-700 font-medium"
                  >
                    Select All Filtered ({modalFilteredEmployees.length})
                  </button>

                  <button
                    onClick={() => {
                      const visibleIds = modalFilteredEmployees.map(r => r.id);
                      setSelectedRowIds(prev => prev.filter(id => !visibleIds.includes(id)));
                    }}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-slate-200 rounded border border-slate-700 font-medium"
                  >
                    Deselect Filtered
                  </button>

                  <button
                    onClick={() => {
                      const staffIds = rows.filter(r => r.category === 'Staff').map(r => r.id);
                      setSelectedRowIds(staffIds);
                    }}
                    className="px-2.5 py-1 bg-cyan-950/60 hover:bg-cyan-900/60 text-cyan-300 rounded border border-cyan-800 font-medium"
                  >
                    Select All Staff
                  </button>

                  <button
                    onClick={() => {
                      const skilledIds = rows.filter(r => r.category === 'Skilled' || r.category === 'Semi-Skilled').map(r => r.id);
                      setSelectedRowIds(skilledIds);
                    }}
                    className="px-2.5 py-1 bg-indigo-950/60 hover:bg-indigo-900/60 text-indigo-300 rounded border border-indigo-800 font-medium"
                  >
                    Select Site Trades
                  </button>

                  <button
                    onClick={() => {
                      const visibleIds = modalFilteredEmployees.map(r => r.id);
                      setSelectedRowIds(prev => {
                        const set = new Set(prev);
                        visibleIds.forEach(id => {
                          if (set.has(id)) set.delete(id);
                          else set.add(id);
                        });
                        return Array.from(set);
                      });
                    }}
                    className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded border border-slate-700 font-medium"
                  >
                    Invert
                  </button>
                </div>

                <div className="text-xs font-bold text-cyan-400">
                  {selectedRowIds.length} of {rows.length} Selected
                </div>
              </div>
            </div>

            {/* Scrollable List of Employees */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2 max-h-[50vh]">
              {modalFilteredEmployees.length === 0 ? (
                <div className="text-center py-10 text-slate-500 text-xs">
                  No employees found matching the filters.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                  {modalFilteredEmployees.map(r => {
                    const isChecked = selectedRowIds.includes(r.id);
                    return (
                      <div
                        key={r.id}
                        onClick={() => toggleRowSelection(r.id)}
                        className={`p-3 rounded-xl border transition cursor-pointer flex items-center justify-between ${
                          isChecked
                            ? 'bg-cyan-950/30 border-cyan-500/60 text-white shadow-sm'
                            : 'bg-slate-950/60 hover:bg-slate-800/40 border-slate-800 text-slate-300'
                        }`}
                      >
                        <div className="flex items-center space-x-3 min-w-0">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {}} // handled by parent onClick
                            className="w-4 h-4 rounded border-slate-700 bg-slate-900 text-cyan-600 focus:ring-cyan-500 cursor-pointer"
                          />
                          <div className="min-w-0">
                            <div className="font-bold flex items-center gap-1.5 truncate">
                              <span className="text-slate-100">{r.name}</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-cyan-400 font-mono">
                                {r.empNo || 'N/A'}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {r.designation} &bull; <span className="text-slate-500">{r.department}</span>
                            </div>
                          </div>
                        </div>

                        <div className="text-right flex-shrink-0 ml-2">
                          <div className="font-extrabold text-emerald-400">
                            {formatQAR(r.monthlyCtcPerHead)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Basic: {formatQAR(r.basicSalary)}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-800 flex justify-between items-center bg-slate-950/80 rounded-b-2xl">
              <div className="text-xs text-slate-400">
                Combined Monthly CTC for Selected:{' '}
                <strong className="text-emerald-400 font-bold">{formatQAR(selectedCombinedMonthlyCTC)}</strong>
              </div>

              <div className="flex items-center space-x-3">
                <button
                  onClick={() => setIsMultiSelectModalOpen(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-lg transition"
                >
                  Cancel
                </button>
                <button
                  onClick={() => {
                    if (selectedRowIds.length === 0) {
                      setEmployeeSelectionMode('all');
                      setOnlyShowSelected(false);
                      triggerToast('Showing all workforce positions.');
                    } else if (selectedRowIds.length === 1) {
                      setEmployeeSelectionMode('single');
                      setSelectedSingleEmpId(selectedRowIds[0]);
                      triggerToast('Filtering report to 1 selected employee.');
                    } else {
                      setEmployeeSelectionMode('multiple');
                      setOnlyShowSelected(true);
                      triggerToast(`Filtering report to ${selectedRowIds.length} selected employees.`);
                    }
                    setIsMultiSelectModalOpen(false);
                  }}
                  className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold rounded-lg shadow-lg shadow-cyan-600/20 transition flex items-center space-x-1.5"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    Apply Selection ({selectedRowIds.length === 0 ? 'All' : `${selectedRowIds.length} Employees`})
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* RESET TO QATAR DEFAULT MATRIX CONFIRMATION MODAL */}
      {showResetConfirmModal && (
        <div
          className="fixed inset-0 z-[80] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowResetConfirmModal(false)}
        >
          <div
            className="bg-slate-900 border border-amber-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center space-x-3 text-amber-400">
              <RotateCcw className="w-6 h-6 shrink-0" />
              <h3 className="text-base font-bold text-white">Reset CTC Matrix to Qatar Defaults?</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              This will reset the CTC Matrix to the standard Qatar Enterprise Operations &amp; Technical Trade Matrix. Any custom inline row edits will be replaced.
            </p>
            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowResetConfirmModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 rounded-xl"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmResetToQatarDefault}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl shadow"
              >
                Reset Matrix
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
