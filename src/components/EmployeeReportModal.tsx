import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useHR } from '../context/HRContext';
import { Employee, EmployeeCategory } from '../types';
import { getEmployeeCategory, getCategoryStyle } from '../utils/categoryUtils';
import { exportEmployeeReportToExcel, openEmployeeReportPrintWindow } from '../utils/employeeReportExporter';
import { 
  FileSpreadsheet, 
  Printer, 
  X, 
  Filter, 
  Building2, 
  Briefcase, 
  Users, 
  DollarSign, 
  Globe, 
  Calendar, 
  CheckCircle2, 
  Layers, 
  Download, 
  ShieldCheck, 
  Search,
  ChevronDown,
  Check,
  RotateCcw,
  CheckSquare,
  Square,
  Activity,
  Loader2
} from 'lucide-react';
import { PdfDownloadIcon, ExcelDownloadIcon } from './FileDownloadIcons';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

export type ReportType = 'department-wise' | 'designation-wise' | 'master-roster' | 'nationality-wise' | 'category-wise';

interface MultiSelectOption {
  label: string;
  value: string;
  count?: number;
  sublabel?: string;
}

interface MultiSelectDropdownProps {
  label: string;
  placeholder: string;
  options: MultiSelectOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
  accentColor?: 'amber' | 'blue' | 'emerald' | 'purple' | 'slate';
  icon?: React.ReactNode;
}

const MultiSelectDropdown: React.FC<MultiSelectDropdownProps> = ({
  label,
  placeholder,
  options,
  selected,
  onChange,
  accentColor = 'amber',
  icon
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close on click outside or Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside, true);
    document.addEventListener('touchstart', handleClickOutside, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
      document.removeEventListener('touchstart', handleClickOutside, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const filteredOptions = useMemo(() => {
    if (!searchTerm.trim()) return options;
    const term = searchTerm.toLowerCase();
    return options.filter(
      opt => opt.label.toLowerCase().includes(term) || (opt.sublabel && opt.sublabel.toLowerCase().includes(term))
    );
  }, [options, searchTerm]);

  const handleToggleOption = (val: string) => {
    if (selected.includes(val)) {
      onChange(selected.filter(s => s !== val));
    } else {
      onChange([...selected, val]);
    }
  };

  const handleSelectAll = () => {
    onChange(options.map(o => o.value));
  };

  const handleClearAll = () => {
    onChange([]);
  };

  const isAllSelected = options.length > 0 && selected.length === options.length;
  const isNoneSelected = selected.length === 0;

  const getDisplayText = () => {
    if (isNoneSelected || isAllSelected) {
      return `All ${placeholder}`;
    }
    if (selected.length === 1) {
      const opt = options.find(o => o.value === selected[0]);
      return opt ? opt.label : selected[0];
    }
    return `${placeholder} (${selected.length})`;
  };

  const accentClasses = {
    amber: 'border-amber-500/50 text-amber-300 bg-amber-500/10',
    blue: 'border-blue-500/50 text-blue-300 bg-blue-500/10',
    emerald: 'border-emerald-500/50 text-emerald-300 bg-emerald-500/10',
    purple: 'border-purple-500/50 text-purple-300 bg-purple-500/10',
    slate: 'border-slate-600 text-slate-200 bg-slate-800/40'
  }[accentColor];

  return (
    <div className="relative" ref={dropdownRef}>
      <div className="flex items-center justify-between mb-1">
        <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center space-x-1">
          {icon && <span className="text-slate-400">{icon}</span>}
          <span>{label}</span>
        </label>
        {!isNoneSelected && !isAllSelected && (
          <span className="text-[10px] font-mono font-bold text-amber-400 bg-amber-500/20 px-1.5 py-0.2 rounded border border-amber-500/30">
            {selected.length} selected
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full flex items-center justify-between bg-slate-950 border rounded-xl px-3 py-2 text-xs font-medium transition text-left ${
          !isNoneSelected && !isAllSelected
            ? accentClasses
            : 'border-slate-700/80 text-slate-200 hover:border-slate-600'
        }`}
      >
        <span className="truncate pr-2">{getDisplayText()}</span>
        <div className="flex items-center space-x-1 shrink-0">
          {!isNoneSelected && !isAllSelected && (
            <span
              onClick={(e) => {
                e.stopPropagation();
                handleClearAll();
              }}
              className="p-0.5 rounded hover:bg-slate-800 text-slate-400 hover:text-white"
              title="Clear selection"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform duration-150 ${isOpen ? 'rotate-180 text-amber-400' : ''}`} />
        </div>
      </button>

      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-40 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden animate-in fade-in duration-100 min-w-[240px]">
          {/* Quick Search & Actions */}
          <div className="p-2 bg-slate-950/80 border-b border-slate-800 space-y-2">
            {options.length > 5 && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
                <input
                  type="text"
                  placeholder={`Search ${placeholder.toLowerCase()}...`}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg pl-8 pr-2.5 py-1 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-amber-400"
                  autoFocus
                />
              </div>
            )}
            
            <div className="flex items-center justify-between text-[10.5px]">
              <button
                type="button"
                onClick={handleSelectAll}
                className="text-amber-400 hover:text-amber-300 font-bold px-1.5 py-0.5 rounded hover:bg-amber-500/10 transition"
              >
                Select All ({options.length})
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                className="text-slate-400 hover:text-slate-200 font-medium px-1.5 py-0.5 rounded hover:bg-slate-800 transition"
              >
                Clear Selection
              </button>
            </div>
          </div>

          {/* Options List */}
          <div className="max-h-56 overflow-y-auto p-1.5 divide-y divide-slate-800/40">
            {filteredOptions.length === 0 ? (
              <div className="p-3 text-center text-xs text-slate-400">
                No matching options
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = selected.includes(opt.value);
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleToggleOption(opt.value)}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs transition text-left ${
                      isSelected
                        ? 'bg-amber-500/15 text-white font-semibold'
                        : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center space-x-2.5 truncate pr-2">
                      <div
                        className={`w-4 h-4 rounded flex items-center justify-center border transition ${
                          isSelected
                            ? 'bg-amber-500 border-amber-500 text-slate-950'
                            : 'border-slate-600 bg-slate-950'
                        }`}
                      >
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                      <div className="truncate">
                        <span className="truncate block">{opt.label}</span>
                        {opt.sublabel && (
                          <span className="text-[10px] text-slate-400 block font-normal">{opt.sublabel}</span>
                        )}
                      </div>
                    </div>

                    {opt.count !== undefined && (
                      <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-950 text-slate-400 border border-slate-800 shrink-0">
                        {opt.count}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface EmployeeReportModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialReportType?: ReportType;
}

export const EmployeeReportModal: React.FC<EmployeeReportModalProps> = ({
  isOpen,
  onClose,
  initialReportType = 'department-wise'
}) => {
  const { employees, departments, projects, employeeCategories, company, documents, currentRole, currentUser, canViewSalary } = useHR();
  const isSalaryAllowed = canViewSalary(currentRole, currentUser);

  const [reportType, setReportType] = useState<ReportType>(initialReportType);
  const [isExportingExcel, setIsExportingExcel] = useState<boolean>(false);
  
  // MULTI-SELECT FILTER STATES
  const [selectedDepts, setSelectedDepts] = useState<string[]>([]);
  const [selectedDesignations, setSelectedDesignations] = useState<string[]>([]);
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [selectedStatuses, setSelectedStatuses] = useState<string[]>([]);
  const [reportSearchQuery, setReportSearchQuery] = useState<string>('');
  
  const [includeSalaries, setIncludeSalaries] = useState<boolean>(() => canViewSalary(currentRole, currentUser));
  const effectiveIncludeSalaries = includeSalaries && isSalaryAllowed;
  const [includeExpiries, setIncludeExpiries] = useState<boolean>(true);

  // Distinct designations list with count
  const uniqueDesignations = useMemo(() => {
    const map = new Map<string, number>();
    employees.forEach(e => {
      if (e.designation) {
        map.set(e.designation, (map.get(e.designation) || 0) + 1);
      }
    });
    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, count]) => ({
        label: name,
        value: name,
        count
      }));
  }, [employees]);

  // Distinct Categories list with count
  const uniqueCategories = useMemo(() => {
    const map = new Map<string, number>();
    // Pre-populate with standard categories
    employeeCategories.forEach(cat => map.set(cat, 0));
    employees.forEach(e => {
      const cat = getEmployeeCategory(e);
      map.set(cat, (map.get(cat) || 0) + 1);
    });
    return Array.from(map.entries())
      .filter(([_, count]) => count > 0 || employeeCategories.includes(_ as any))
      .map(([cat, count]) => ({
        label: cat,
        value: cat,
        count
      }));
  }, [employeeCategories, employees]);

  // Distinct Statuses list with count
  const uniqueStatuses = useMemo(() => {
    const defaultStatuses = ['Active', 'Probation', 'On Leave', 'Resigned', 'Terminated'];
    const map = new Map<string, number>();
    defaultStatuses.forEach(s => map.set(s, 0));
    employees.forEach(e => {
      const st = e.status || 'Active';
      map.set(st, (map.get(st) || 0) + 1);
    });
    return Array.from(map.entries()).map(([status, count]) => ({
      label: status,
      value: status,
      count
    }));
  }, [employees]);

  // Distinct Departments & Projects list with count
  const allDeptOptions = useMemo(() => {
    const map = new Map<string, { count: number; sublabel: string }>();
    
    departments.forEach(d => {
      map.set(d.name, { count: 0, sublabel: 'Department' });
    });
    projects.forEach(p => {
      map.set(p.name, { count: 0, sublabel: `Project (${p.code})` });
    });

    employees.forEach(e => {
      if (e.department && map.has(e.department)) {
        map.get(e.department)!.count += 1;
      }
      if (e.project && map.has(e.project)) {
        map.get(e.project)!.count += 1;
      }
    });

    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, meta]) => ({
        label: name,
        value: name,
        count: meta.count,
        sublabel: meta.sublabel
      }));
  }, [departments, projects, employees]);

  // Filtered employees list based on multiple selections
  const filteredReportEmployees = useMemo(() => {
    const q = reportSearchQuery.trim().toLowerCase();

    return employees.filter(emp => {
      // Dept/Project multi-filter
      if (selectedDepts.length > 0) {
        const matchesDept = selectedDepts.some(d => d === emp.department || d === emp.project);
        if (!matchesDept) return false;
      }

      // Designation multi-filter
      if (selectedDesignations.length > 0) {
        if (!selectedDesignations.includes(emp.designation)) return false;
      }

      // Category multi-filter
      if (selectedCategories.length > 0) {
        const cat = getEmployeeCategory(emp);
        if (!selectedCategories.includes(cat)) return false;
      }

      // Status multi-filter
      if (selectedStatuses.length > 0) {
        if (!selectedStatuses.includes(emp.status)) return false;
      }

      // Search query
      if (q) {
        const matches = 
          emp.name.toLowerCase().includes(q) ||
          emp.empNo.toLowerCase().includes(q) ||
          emp.qid.includes(q) ||
          emp.designation.toLowerCase().includes(q) ||
          (emp.department || '').toLowerCase().includes(q) ||
          (emp.project || '').toLowerCase().includes(q) ||
          emp.nationality.toLowerCase().includes(q);
        if (!matches) return false;
      }

      return true;
    });
  }, [employees, selectedDepts, selectedDesignations, selectedCategories, selectedStatuses, reportSearchQuery]);

  // Aggregates & Statistics (Clean, essential figures only)
  const totalCount = filteredReportEmployees.length;
  const activeCount = filteredReportEmployees.filter(e => e.status === 'Active').length;
  const totalBasic = filteredReportEmployees.reduce((sum, e) => sum + (e.basicSalary || 0), 0);
  const totalGross = filteredReportEmployees.reduce((sum, e) => sum + (e.grossSalary || 0), 0);
  const averageGross = totalCount > 0 ? Math.round(totalGross / totalCount) : 0;

  // Check if any filters are active
  const hasActiveFilters = 
    selectedDepts.length > 0 || 
    selectedDesignations.length > 0 || 
    selectedCategories.length > 0 || 
    selectedStatuses.length > 0 || 
    reportSearchQuery.trim().length > 0;

  const handleResetAllFilters = () => {
    setSelectedDepts([]);
    setSelectedDesignations([]);
    setSelectedCategories([]);
    setSelectedStatuses([]);
    setReportSearchQuery('');
  };

  // Grouping logic for Department-wise
  const departmentGroups = useMemo(() => {
    const map = new Map<string, Employee[]>();

    filteredReportEmployees.forEach(emp => {
      const key = emp.department || emp.project || 'Unassigned Operations';
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(emp);
    });

    return Array.from(map.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([deptName, list]) => ({
        groupName: deptName,
        employees: list,
        count: list.length,
        totalBasic: list.reduce((s, e) => s + (e.basicSalary || 0), 0),
        totalGross: list.reduce((s, e) => s + (e.grossSalary || 0), 0)
      }));
  }, [filteredReportEmployees]);

  // Grouping logic for Designation-wise
  const designationGroups = useMemo(() => {
    const map = new Map<string, Employee[]>();

    filteredReportEmployees.forEach(emp => {
      const key = emp.designation || 'General Staff';
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(emp);
    });

    return Array.from(map.entries())
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .map(([desigName, list]) => ({
        groupName: desigName,
        employees: list,
        count: list.length,
        avgGross: Math.round(list.reduce((s, e) => s + (e.grossSalary || 0), 0) / list.length),
        totalGross: list.reduce((s, e) => s + (e.grossSalary || 0), 0)
      }));
  }, [filteredReportEmployees]);

  // Grouping logic for Nationality-wise
  const nationalityGroups = useMemo(() => {
    const map = new Map<string, Employee[]>();

    filteredReportEmployees.forEach(emp => {
      const key = emp.nationality || 'Other';
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(emp);
    });

    return Array.from(map.entries())
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .map(([nat, list]) => ({
        groupName: nat,
        employees: list,
        count: list.length,
        totalGross: list.reduce((s, e) => s + (e.grossSalary || 0), 0)
      }));
  }, [filteredReportEmployees]);

  // Grouping logic for Category-wise
  const categoryGroups = useMemo(() => {
    const map = new Map<string, Employee[]>();

    filteredReportEmployees.forEach(emp => {
      const key = getEmployeeCategory(emp);
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key)!.push(emp);
    });

    return Array.from(map.entries())
      .sort((a, b) => b[1].length - a[1].length)
      .map(([cat, list]) => ({
        groupName: cat,
        employees: list,
        count: list.length,
        totalGross: list.reduce((s, e) => s + (e.grossSalary || 0), 0)
      }));
  }, [filteredReportEmployees]);

  // Format date helper
  const todayFormatted = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });

  const getReportTitle = () => {
    switch (reportType) {
      case 'department-wise':
        return 'Department & Project Wise Workforce Report';
      case 'designation-wise':
        return 'Designation & Job Title Analysis Report';
      case 'master-roster':
        return 'Master Employee Workforce Register';
      case 'nationality-wise':
        return 'Workforce Nationality & Demographics Report';
      case 'category-wise':
        return 'Staff Category & Classification Report';
    }
  };

  const currentReportGroups = useMemo(() => {
    switch (reportType) {
      case 'department-wise':
        return departmentGroups.map(g => ({
          groupName: g.groupName,
          count: g.employees.length,
          employees: g.employees,
          totalBasic: g.employees.reduce((s, e) => s + (e.basicSalary || 0), 0),
          totalGross: g.totalGross
        }));
      case 'designation-wise':
        return designationGroups.map(g => ({
          groupName: g.groupName,
          count: g.employees.length,
          employees: g.employees,
          totalBasic: g.employees.reduce((s, e) => s + (e.basicSalary || 0), 0),
          totalGross: g.totalGross
        }));
      case 'nationality-wise':
        return nationalityGroups.map(g => ({
          groupName: g.groupName,
          count: g.employees.length,
          employees: g.employees,
          totalBasic: g.employees.reduce((s, e) => s + (e.basicSalary || 0), 0),
          totalGross: g.totalGross
        }));
      case 'category-wise':
        return categoryGroups.map(g => ({
          groupName: g.groupName,
          count: g.employees.length,
          employees: g.employees,
          totalBasic: g.employees.reduce((s, e) => s + (e.basicSalary || 0), 0),
          totalGross: g.totalGross
        }));
      default:
        return undefined;
    }
  }, [reportType, departmentGroups, designationGroups, nationalityGroups, categoryGroups]);

  // EXPORT TO EXCEL HANDLER (matches Payroll report format & style exactly)
  const handleExportExcel = async () => {
    try {
      setIsExportingExcel(true);
      await exportEmployeeReportToExcel({
        reportType,
        employees: filteredReportEmployees,
        company,
        includeSalaries: effectiveIncludeSalaries,
        includeExpiries,
        filterSummary: getReportTitle(),
        documents,
        groups: currentReportGroups
      });
    } catch (err) {
      console.error('Failed to export employee report to Excel:', err);
    } finally {
      setIsExportingExcel(false);
    }
  };

  // PRINT / PDF REPORT GENERATOR HANDLER (matches Payroll report format & style exactly)
  const handlePrintReport = () => {
    openEmployeeReportPrintWindow({
      reportType,
      employees: filteredReportEmployees,
      company,
      includeSalaries: effectiveIncludeSalaries,
      includeExpiries,
      filterSummary: getReportTitle(),
      documents,
      groups: currentReportGroups
    });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-6xl max-h-[94vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        
        {/* MODAL TOP HEADER */}
        <div className="p-4 sm:p-5 bg-slate-950 border-b border-slate-800 flex flex-col sm:row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-amber-500/20 text-amber-300 rounded-xl border border-amber-500/30">
              <FileSpreadsheet className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">Qatar Workforce Reporting Hub</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700 font-mono">
                  {totalCount} Staff Records
                </span>
                {activeCount !== totalCount && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-950/80 text-emerald-300 border border-emerald-800 font-mono">
                    {activeCount} Active
                  </span>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                {getReportTitle()}
              </h2>
            </div>
          </div>

          <div className="flex items-center space-x-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExportingExcel}
              className="group px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold rounded-xl text-xs transition flex items-center space-x-2 shadow-md shadow-emerald-600/20"
              title="Download official corporate Excel spreadsheet matching payroll format"
            >
              {isExportingExcel ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Generating Excel...</span>
                </>
              ) : (
                <>
                  <ExcelDownloadIcon size={18} />
                  <span>Export to Excel (.xlsx)</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handlePrintReport}
              className="group px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 font-bold rounded-xl text-xs transition flex items-center space-x-2 shadow-md"
              title="Print official letterhead format with GM & Accounts approval or save as PDF"
            >
              <PdfDownloadIcon size={18} />
              <span>Print / PDF Report</span>
            </button>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition ml-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* REPORT TYPE SELECTOR SUB-BAR */}
        <div className="px-4 py-2.5 bg-slate-950/80 border-b border-slate-800/80 flex items-center gap-2 overflow-x-auto text-xs scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent w-full min-w-0 flex-nowrap">
          <span className="text-[11px] font-semibold text-slate-400 shrink-0 mr-1">Report Mode:</span>
          
          <button
            onClick={() => setReportType('department-wise')}
            className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
              reportType === 'department-wise'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <Building2 className="w-3.5 h-3.5 shrink-0" />
            <span className="shrink-0">Department Wise</span>
          </button>

          <button
            onClick={() => setReportType('designation-wise')}
            className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
              reportType === 'designation-wise'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5 shrink-0" />
            <span className="shrink-0">Designation Wise</span>
          </button>

          <button
            onClick={() => setReportType('master-roster')}
            className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
              reportType === 'master-roster'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span className="shrink-0">Master Workforce Register</span>
          </button>

          <button
            onClick={() => setReportType('nationality-wise')}
            className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
              reportType === 'nationality-wise'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <Globe className="w-3.5 h-3.5 shrink-0" />
            <span className="shrink-0">Nationality & Demographics</span>
          </button>

          <button
            onClick={() => setReportType('category-wise')}
            className={`px-3 py-1.5 rounded-lg font-bold transition flex items-center gap-1.5 shrink-0 cursor-pointer ${
              reportType === 'category-wise'
                ? 'bg-amber-500 text-slate-950 shadow'
                : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span className="shrink-0">Staff Category Wise</span>
          </button>
        </div>

        {/* CUSTOMIZER & MULTI-SELECT FILTER CONTROLS BAR */}
        <div className="p-3 sm:p-4 bg-slate-900 border-b border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          
          {/* Search inside Report */}
          <div className="relative">
            <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center space-x-1 mb-1">
              <Search className="w-3 h-3 text-slate-400" />
              <span>Keyword Search</span>
            </label>
            <div className="relative">
              <input
                type="text"
                placeholder="Search name, QID, emp no..."
                value={reportSearchQuery}
                onChange={e => setReportSearchQuery(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700/80 rounded-xl pl-8 pr-3 py-2 text-white placeholder-slate-400 focus:outline-none focus:border-amber-400 text-xs"
              />
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              {reportSearchQuery && (
                <button
                  type="button"
                  onClick={() => setReportSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Department Multi-Select */}
          <MultiSelectDropdown
            label="Department / Project"
            placeholder="Departments"
            options={allDeptOptions}
            selected={selectedDepts}
            onChange={setSelectedDepts}
            accentColor="blue"
            icon={<Building2 className="w-3 h-3" />}
          />

          {/* Designation Multi-Select */}
          <MultiSelectDropdown
            label="Designation / Role"
            placeholder="Designations"
            options={uniqueDesignations}
            selected={selectedDesignations}
            onChange={setSelectedDesignations}
            accentColor="purple"
            icon={<Briefcase className="w-3 h-3" />}
          />

          {/* Category Multi-Select */}
          <MultiSelectDropdown
            label="Staff Category"
            placeholder="Categories"
            options={uniqueCategories}
            selected={selectedCategories}
            onChange={setSelectedCategories}
            accentColor="amber"
            icon={<Layers className="w-3 h-3" />}
          />

          {/* Status Multi-Select */}
          <MultiSelectDropdown
            label="Employment Status"
            placeholder="Statuses"
            options={uniqueStatuses}
            selected={selectedStatuses}
            onChange={setSelectedStatuses}
            accentColor="emerald"
            icon={<Activity className="w-3 h-3" />}
          />

        </div>

        {/* ACTIVE FILTER PILLS & TOGGLE OPTIONS */}
        <div className="px-4 py-2 bg-slate-950/60 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          
          <div className="flex flex-wrap items-center gap-3 text-slate-300">
            {/* Quick Reset Button if filters active */}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetAllFilters}
                className="px-2.5 py-1 rounded-lg bg-red-500/15 text-red-300 border border-red-500/30 hover:bg-red-500/25 transition text-[11px] font-bold flex items-center space-x-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset All Filters</span>
              </button>
            )}

            <label className={`flex items-center space-x-1.5 font-medium ${isSalaryAllowed ? 'cursor-pointer hover:text-white' : 'opacity-50 cursor-not-allowed text-slate-500'}`}>
              <input
                type="checkbox"
                checked={effectiveIncludeSalaries}
                disabled={!isSalaryAllowed}
                onChange={e => setIncludeSalaries(e.target.checked)}
                className="rounded bg-slate-900 border-slate-700 text-amber-500 focus:ring-amber-500"
              />
              <span>
                Include Salary Figures (Basic & Gross)
                {!isSalaryAllowed && ' (🔒 Confidential)'}
              </span>
            </label>

            <label className="flex items-center space-x-1.5 cursor-pointer font-medium hover:text-white">
              <input
                type="checkbox"
                checked={includeExpiries}
                onChange={e => setIncludeExpiries(e.target.checked)}
                className="rounded bg-slate-900 border-slate-700 text-amber-500 focus:ring-amber-500"
              />
              <span>Include QID & Passport Expiry</span>
            </label>
          </div>

          <div className="text-[11px] text-amber-400 font-mono font-bold">
            Showing {totalCount} matching employee{totalCount === 1 ? '' : 's'}
          </div>
        </div>

        {/* LIVE PREVIEW CANVAS */}
        <div className="flex-1 p-4 sm:p-6 overflow-y-auto bg-slate-950/40 space-y-4">
          
          {/* CLEAN EXECUTIVE KPI SUMMARY BAR (ONLY RELEVANT METRICS) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div className="p-3.5 bg-slate-900/90 border border-slate-800 rounded-xl">
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Total Filtered Workforce</span>
              <div className="text-xl font-black text-amber-400 mt-1 font-mono">{totalCount} Staff Members</div>
            </div>

            <div className="p-3.5 bg-slate-900/90 border border-slate-800 rounded-xl">
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Workforce Status Breakdown</span>
              <div className="text-xl font-black text-emerald-400 mt-1 font-mono">
                {activeCount} Active
                {totalCount - activeCount > 0 && (
                  <span className="text-xs text-slate-400 font-normal ml-2">
                    ({totalCount - activeCount} other)
                  </span>
                )}
              </div>
            </div>

            <div className="p-3.5 bg-slate-900/90 border border-slate-800 rounded-xl">
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">Total Monthly Payroll (Gross)</span>
              <div className="text-xl font-black text-emerald-400 mt-1 font-mono">
                {effectiveIncludeSalaries ? `QAR ${totalGross.toLocaleString('en-US', { minimumFractionDigits: 2 })}` : 'Restricted / Hidden'}
              </div>
            </div>
          </div>

          {/* TABLE PREVIEWS */}
          {totalCount === 0 ? (
            <div className="p-12 text-center bg-slate-900 border border-slate-800 rounded-2xl text-slate-400 space-y-2">
              <Filter className="w-8 h-8 text-slate-500 mx-auto" />
              <p className="font-semibold text-white text-sm">No employees match the selected criteria.</p>
              <p className="text-xs text-slate-500">Please adjust your Department, Category, Designation, or Status filters.</p>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetAllFilters}
                  className="mt-2 px-4 py-2 bg-amber-500 text-slate-950 font-bold rounded-xl text-xs"
                >
                  Reset All Filters
                </button>
              )}
            </div>
          ) : reportType === 'department-wise' ? (
            <div className="space-y-4">
              {departmentGroups.map((group, idx) => (
                <div key={group.groupName} className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
                  <div className="p-3 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center space-x-2">
                      <span className="px-2 py-0.5 bg-amber-500/20 text-amber-300 font-bold text-[10px] rounded border border-amber-500/40 font-mono">
                        #{idx + 1}
                      </span>
                      <h4 className="font-bold text-white text-xs uppercase tracking-wide">
                        {group.groupName}
                      </h4>
                      <span className="text-xs text-slate-400 font-mono">({group.count} staff)</span>
                    </div>

                    {effectiveIncludeSalaries && (
                      <div className="flex items-center space-x-3 text-xs font-mono">
                        <span className="text-slate-400">Total Basic: <strong className="text-slate-200">QAR {group.totalBasic.toLocaleString()}</strong></span>
                        <span className="text-slate-400">Total Gross: <strong className="text-emerald-400">QAR {group.totalGross.toLocaleString()}</strong></span>
                      </div>
                    )}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-slate-300">
                      <thead className="bg-slate-950/60 text-slate-400 text-[10px] uppercase font-bold tracking-wider">
                        <tr>
                          <th className="py-2.5 px-3 w-10 text-center">SL</th>
                          <th className="py-2.5 px-3">Emp No</th>
                          <th className="py-2.5 px-3">Employee Name</th>
                          <th className="py-2.5 px-3">QID Number</th>
                          <th className="py-2.5 px-3">Designation</th>
                          <th className="py-2.5 px-3">Nationality</th>
                          <th className="py-2.5 px-3">Join Date</th>
                          <th className="py-2.5 px-3">Category</th>
                          <th className="py-2.5 px-3">Status</th>
                          {effectiveIncludeSalaries && (
                            <>
                              <th className="py-2.5 px-3 text-right">Basic (QAR)</th>
                              <th className="py-2.5 px-3 text-right">Gross (QAR)</th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800 font-mono text-[11px]">
                        {group.employees.map((emp, eIdx) => {
                          const cat = getEmployeeCategory(emp);
                          const catStyle = getCategoryStyle(cat);
                          return (
                            <tr key={emp.id} className="hover:bg-slate-800/40 transition">
                              <td className="py-2 px-3 text-center text-slate-500 font-sans">{eIdx + 1}</td>
                              <td className="py-2 px-3 font-bold text-amber-400">{emp.empNo}</td>
                              <td className="py-2 px-3 font-bold text-white font-sans">{emp.name}</td>
                              <td className="py-2 px-3 text-slate-300">{emp.qid}</td>
                              <td className="py-2 px-3 uppercase text-slate-200 font-sans font-semibold">{emp.designation}</td>
                              <td className="py-2 px-3 font-sans text-slate-300">{emp.nationality}</td>
                              <td className="py-2 px-3 font-sans text-slate-400">{emp.doj}</td>
                              <td className="py-2 px-3 font-sans">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${catStyle.bg} ${catStyle.text}`}>
                                  {cat}
                                </span>
                              </td>
                              <td className="py-2 px-3 font-sans">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${emp.status === 'Active' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
                                  {emp.status}
                                </span>
                              </td>
                              {effectiveIncludeSalaries && (
                                <>
                                  <td className="py-2 px-3 text-right text-slate-300">{emp.basicSalary.toFixed(2)}</td>
                                  <td className="py-2 px-3 text-right font-bold text-emerald-400">{emp.grossSalary.toFixed(2)}</td>
                                </>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          ) : reportType === 'designation-wise' ? (
            <div className="space-y-4">
              {designationGroups.map((group, idx) => (
                <div key={group.groupName} className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
                  <div className="p-3 bg-slate-950 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center space-x-2">
                      <span className="px-2 py-0.5 bg-blue-500/20 text-blue-300 font-bold text-[10px] rounded border border-blue-500/40 font-mono">
                        #{idx + 1}
                      </span>
                      <h4 className="font-bold text-white text-xs uppercase tracking-wide">
                        {group.groupName}
                      </h4>
                      <span className="text-xs text-slate-400 font-mono">({group.count} staff)</span>
                    </div>

                    {effectiveIncludeSalaries && (
                      <div className="flex items-center space-x-3 text-xs font-mono">
                        <span className="text-slate-400">Avg Gross: <strong className="text-slate-200">QAR {group.avgGross.toLocaleString()}</strong></span>
                        <span className="text-slate-400">Subtotal: <strong className="text-emerald-400">QAR {group.totalGross.toLocaleString()}</strong></span>
                      </div>
                    )}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-slate-300">
                      <thead className="bg-slate-950/60 text-slate-400 text-[10px] uppercase font-bold tracking-wider">
                        <tr>
                          <th className="py-2.5 px-3 w-10 text-center">SL</th>
                          <th className="py-2.5 px-3">Emp No</th>
                          <th className="py-2.5 px-3">Employee Name</th>
                          <th className="py-2.5 px-3">QID Number</th>
                          <th className="py-2.5 px-3">Department / Project</th>
                          <th className="py-2.5 px-3">Nationality</th>
                          <th className="py-2.5 px-3">Join Date</th>
                          <th className="py-2.5 px-3">Status</th>
                          {effectiveIncludeSalaries && (
                            <>
                              <th className="py-2.5 px-3 text-right">Basic (QAR)</th>
                              <th className="py-2.5 px-3 text-right">Gross (QAR)</th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800 font-mono text-[11px]">
                        {group.employees.map((emp, eIdx) => (
                          <tr key={emp.id} className="hover:bg-slate-800/40 transition">
                            <td className="py-2 px-3 text-center text-slate-500 font-sans">{eIdx + 1}</td>
                            <td className="py-2 px-3 font-bold text-amber-400">{emp.empNo}</td>
                            <td className="py-2 px-3 font-bold text-white font-sans">{emp.name}</td>
                            <td className="py-2 px-3 text-slate-300">{emp.qid}</td>
                            <td className="py-2 px-3 font-sans text-slate-200">{emp.department || emp.project || 'Site Operations'}</td>
                            <td className="py-2 px-3 font-sans text-slate-300">{emp.nationality}</td>
                            <td className="py-2 px-3 font-sans text-slate-400">{emp.doj}</td>
                            <td className="py-2 px-3 font-sans">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${emp.status === 'Active' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
                                {emp.status}
                              </span>
                            </td>
                            {effectiveIncludeSalaries && (
                              <>
                                <td className="py-2 px-3 text-right text-slate-300">{emp.basicSalary.toFixed(2)}</td>
                                <td className="py-2 px-3 text-right font-bold text-emerald-400">{emp.grossSalary.toFixed(2)}</td>
                              </>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase font-bold tracking-wider">
                    <tr>
                      <th className="py-3 px-3 w-10 text-center">SL</th>
                      <th className="py-3 px-3">Emp No</th>
                      <th className="py-3 px-3">Employee Name</th>
                      <th className="py-3 px-3">QID Number</th>
                      <th className="py-3 px-3">Designation</th>
                      <th className="py-3 px-3">Department</th>
                      <th className="py-3 px-3">Nationality</th>
                      <th className="py-3 px-3">Category</th>
                      <th className="py-3 px-3">Join Date</th>
                      <th className="py-3 px-3">Status</th>
                      {effectiveIncludeSalaries && (
                        <>
                          <th className="py-3 px-3 text-right">Basic (QAR)</th>
                          <th className="py-3 px-3 text-right">Gross (QAR)</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 font-mono text-[11px]">
                    {filteredReportEmployees.map((emp, idx) => {
                      const cat = getEmployeeCategory(emp);
                      const catStyle = getCategoryStyle(cat);
                      return (
                        <tr key={emp.id} className="hover:bg-slate-800/40 transition">
                          <td className="py-2 px-3 text-center text-slate-500 font-sans">{idx + 1}</td>
                          <td className="py-2 px-3 font-bold text-amber-400">{emp.empNo}</td>
                          <td className="py-2 px-3 font-bold text-white font-sans">{emp.name}</td>
                          <td className="py-2 px-3 text-slate-300">{emp.qid}</td>
                          <td className="py-2 px-3 font-sans uppercase font-semibold text-slate-200">{emp.designation}</td>
                          <td className="py-2 px-3 font-sans text-slate-300">{emp.department || emp.project || 'General'}</td>
                          <td className="py-2 px-3 font-sans text-slate-300">{emp.nationality}</td>
                          <td className="py-2 px-3 font-sans">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${catStyle.bg} ${catStyle.text}`}>
                              {cat}
                            </span>
                          </td>
                          <td className="py-2 px-3 font-sans text-slate-400">{emp.doj}</td>
                          <td className="py-2 px-3 font-sans">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${emp.status === 'Active' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>
                              {emp.status}
                            </span>
                          </td>
                          {effectiveIncludeSalaries && (
                            <>
                              <td className="py-2 px-3 text-right text-slate-300">{emp.basicSalary.toFixed(2)}</td>
                              <td className="py-2 px-3 text-right font-bold text-emerald-400">{emp.grossSalary.toFixed(2)}</td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                  {effectiveIncludeSalaries && (
                    <tfoot>
                      <tr className="bg-slate-950 border-t-2 border-slate-700 font-bold font-mono text-xs">
                        <td colSpan={10} className="py-3 px-3 text-right uppercase font-sans text-slate-300">
                          OVERALL GRAND TOTAL:
                        </td>
                        <td className="py-3 px-3 text-right text-slate-100">{totalBasic.toFixed(2)}</td>
                        <td className="py-3 px-3 text-right text-emerald-400 text-sm font-black">{totalGross.toFixed(2)}</td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          )}

        </div>

        {/* MODAL FOOTER */}
        <div className="p-4 bg-slate-950 border-t border-slate-800 flex items-center justify-between text-xs">
          <div className="text-slate-400 flex items-center space-x-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>{company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} Corporate Compliance &amp; Executive Reporting System</span>
          </div>

          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={handleExportExcel}
              disabled={isExportingExcel}
              className="group px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold rounded-xl text-xs transition flex items-center space-x-2 shadow"
            >
              {isExportingExcel ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Exporting...</span>
                </>
              ) : (
                <>
                  <ExcelDownloadIcon size={18} />
                  <span>Download Excel (.xlsx)</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handlePrintReport}
              className="group px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 font-bold rounded-xl text-xs transition flex items-center space-x-2 shadow"
            >
              <PdfDownloadIcon size={18} />
              <span>Print Official PDF</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
