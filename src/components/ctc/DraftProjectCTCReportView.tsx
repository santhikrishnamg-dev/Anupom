import React, { useState, useMemo, useEffect } from 'react';
import { 
  Plus, 
  Trash2, 
  Copy, 
  Edit3, 
  Download, 
  Printer, 
  RefreshCw, 
  Search, 
  Filter, 
  Building2, 
  Briefcase, 
  DollarSign, 
  Clock, 
  Users, 
  Plane, 
  ShieldCheck, 
  FileText, 
  CheckCircle2, 
  AlertCircle, 
  ChevronRight, 
  Sparkles, 
  Layers, 
  RotateCcw,
  Sliders,
  X,
  HelpCircle,
  TrendingUp,
  PieChart as PieChartIcon,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { ExcelDownloadIcon } from '../FileDownloadIcons';
import { useHR } from '../../context/HRContext';
import { 
  MasterOverheadMatrix,
  DEFAULT_MASTER_OVERHEAD_MATRIX,
  calculateMasterOverheads,
  formatQAR
} from '../../utils/ctcCalculator';
import { 
  DraftCTCType, 
  DraftPositionRow, 
  DraftProjectSummary,
  calculateDraftPositionRow, 
  getDefaultLocalDraftPositions, 
  getDefaultInternationalDraftPositions, 
  calculateDraftProjectSummary,
  exportDraftCtcToCSV,
  exportDraftCTCToExcel
} from '../../utils/draftCtcCalculator';

interface DraftProjectCTCReportViewProps {
  type: DraftCTCType; // 'local' | 'international'
}

export const DraftProjectCTCReportView: React.FC<DraftProjectCTCReportViewProps> = ({ type }) => {
  const { company } = useHR();
  const isIntl = type === 'international';
  const storageKey = isIntl ? 'anupom_draft_ctc_intl_v2' : 'anupom_draft_ctc_local_v2';

  const projectNameKey = `anupom_draft_project_name_${type}_v2`;
  const matrixKey = `anupom_draft_matrix_${type}_v2`;
  const userEditedDraftRef = React.useRef(false);

  // Project Info (persisted to cloud mirror)
  const [projectName, setProjectName] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(projectNameKey);
      if (saved && saved.trim()) return saved;
    } catch (_) {}
    return isIntl ? 'North Field Expansion Package (International)' : 'Lusail Commercial Hub (Local Sourcing)';
  });

  // Master Overhead Matrix State for Draft Project
  const [projectMatrix, setProjectMatrix] = useState<MasterOverheadMatrix>(() => {
    try {
      const saved = localStorage.getItem(matrixKey);
      if (saved) return { ...DEFAULT_MASTER_OVERHEAD_MATRIX, ...JSON.parse(saved) };
    } catch (e) {
      console.warn(e);
    }
    return DEFAULT_MASTER_OVERHEAD_MATRIX;
  });
  const [showMatrixBar, setShowMatrixBar] = useState(true);

  const projectOverheadsCalc = useMemo(() => {
    return calculateMasterOverheads(projectMatrix);
  }, [projectMatrix]);

  const handleProjectMatrixChange = (field: keyof MasterOverheadMatrix, val: number) => {
    const updated = {
      ...projectMatrix,
      [field]: Math.max(0, val)
    };
    setProjectMatrix(updated);
    try {
      localStorage.setItem(matrixKey, JSON.stringify(updated));
    } catch (e) {
      console.warn(e);
    }
  };

  const handleApplyMatrixToPositions = () => {
    const calc = projectOverheadsCalc;
    userEditedDraftRef.current = true;
    setPositions(prev => prev.map(p => {
      const isStaff = p.category === 'Staff';
      return calculateDraftPositionRow({
        ...p,
        campAccommodationMonthly: (p.housingAllowance > 0 || isStaff) ? 0 : calc.campAccMonthly,
        campFoodCateringMonthly: (p.foodAllowance > 0 || isStaff) ? 0 : calc.messMonthly,
        siteTransportationMonthly: (p.transportAllowance > 0 || isStaff) ? 0 : calc.transportationMonthly,
        ppeSafetyGearMonthly: isStaff ? Math.round(calc.ppeMonthly * 0.5 * 100) / 100 : calc.ppeMonthly,
        qidGovtFeesMonthly: calc.qidMonthly,
        workmensCompInsuranceMonthly: calc.insuranceMonthly,
        supportStaffCostMonthly: calc.supportStaffMonthly,
        trainingCostMonthly: calc.trainingMonthly,
        otherOverheadsMonthly: calc.otherOverheadsMonthly
      }, type);
    }));
    triggerToast(`Applied Master Overhead Matrix (${calc.totalMonthlyOverheadsPerHead} QAR/mo) across all project positions.`);
  };

  // Position Rows
  const [positions, setPositions] = useState<DraftPositionRow[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map(r => calculateDraftPositionRow(r, type));
        }
      }
    } catch (e) {
      console.error('Failed reading saved draft positions', e);
    }
    return isIntl ? getDefaultInternationalDraftPositions() : getDefaultLocalDraftPositions();
  });

  // Save only after explicit user edits so fresh browsers don't overwrite cloud data
  useEffect(() => {
    if (!userEditedDraftRef.current) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(positions));
    } catch (e) {
      console.error('Failed saving draft positions', e);
    }
  }, [positions, storageKey]);

  // Live hydration from Cloud Firestore mirror
  useEffect(() => {
    const handleMirrorHydrated = (ev: Event) => {
      const keys: string[] | undefined = (ev as CustomEvent)?.detail?.keys;
      if (!keys || keys.includes(projectNameKey)) {
        try {
          const savedName = localStorage.getItem(projectNameKey);
          if (savedName && savedName.trim()) setProjectName(savedName);
        } catch (_) {}
      }
      if (!keys || keys.includes(matrixKey)) {
        try {
          const savedMatrix = localStorage.getItem(matrixKey);
          if (savedMatrix) setProjectMatrix({ ...DEFAULT_MASTER_OVERHEAD_MATRIX, ...JSON.parse(savedMatrix) });
        } catch (_) {}
      }
      if (!keys || keys.includes(storageKey)) {
        try {
          const savedPos = localStorage.getItem(storageKey);
          if (savedPos) {
            const parsed = JSON.parse(savedPos);
            if (Array.isArray(parsed) && parsed.length > 0) {
              userEditedDraftRef.current = false;
              setPositions(parsed.map(r => calculateDraftPositionRow(r, type)));
            }
          }
        } catch (_) {}
      }
    };
    window.addEventListener('anupom:mirror-hydrated', handleMirrorHydrated);
    return () => window.removeEventListener('anupom:mirror-hydrated', handleMirrorHydrated);
  }, [projectNameKey, matrixKey, storageKey, type]);

  // Filters & UI State
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [deptFilter, setDeptFilter] = useState('All');
  const [editingPosition, setEditingPosition] = useState<DraftPositionRow | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  // Form State for Add / Edit Position
  const [formState, setFormState] = useState<Partial<DraftPositionRow>>({
    positionTitle: '',
    department: 'Site Operations',
    category: 'Skilled',
    headCount: 1,
    basicSalary: 1500,
    workingDays: 26,
    standardDailyHours: 8,
    overtimeHoursPerDay: 2,
    overtimeMultiplier: 1.25,
    foodAllowance: 0,
    housingAllowance: 0,
    transportAllowance: 0,
    otherAllowance: 0,
    annualAirTicketCost: 1200,
    airTicketTenureMonths: isIntl ? 12 : 24,
    campAccommodationMonthly: 575,
    campFoodCateringMonthly: 480,
    siteTransportationMonthly: 500,
    ppeSafetyGearMonthly: 33.33,
    qidGovtFeesMonthly: 101.67,
    workmensCompInsuranceMonthly: 3.75,
    otherOverheadsMonthly: 50,
    // Intl modules
    qvcCostAnnual: 360,
    qvcAmortizationMonths: 12,
    visaCostAnnual: 360,
    visaAmortizationMonths: 12,
    joiningTicketCost: 750,
    joiningTicketAmortizationMonths: 12,
    // Local modules
    visaTransferCost: 2200,
    visaTransferAmortizationMonths: 12,
    eContractCost: 60,
    eContractAmortizationMonths: 12,
    otherLocalCost: 0,
    otherLocalAmortizationMonths: 12,
    notes: ''
  });

  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Filtered Positions
  const filteredPositions = useMemo(() => {
    return positions.filter(pos => {
      const matchSearch = pos.positionTitle.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          pos.department.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (pos.notes && pos.notes.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchCat = categoryFilter === 'All' || pos.category === categoryFilter;
      const matchDept = deptFilter === 'All' || pos.department === deptFilter;
      return matchSearch && matchCat && matchDept;
    });
  }, [positions, searchQuery, categoryFilter, deptFilter]);

  // Project Summary KPIs
  const summary: DraftProjectSummary = useMemo(() => {
    return calculateDraftProjectSummary(positions, type);
  }, [positions, type]);

  // Quick Preset Helper
  const applyPositionPreset = (preset: 'engineer' | 'welder' | 'fitter' | 'scaffolder' | 'helper' | 'safety') => {
    if (preset === 'engineer') {
      setFormState(prev => ({
        ...prev,
        positionTitle: isIntl ? 'Site Project Engineer (Overseas)' : 'Site Project Engineer (Local NOC)',
        department: 'Engineering',
        category: 'Staff',
        basicSalary: 5000,
        housingAllowance: 2000,
        transportAllowance: 800,
        foodAllowance: 500,
        overtimeHoursPerDay: 0,
        campAccommodationMonthly: 0,
        campFoodCateringMonthly: 0,
        siteTransportationMonthly: 0,
        annualAirTicketCost: isIntl ? 2000 : 1500,
        notes: isIntl ? 'BSc Civil / Mechanical, QVC approved' : 'Local UPDA registered engineer with transferable NOC'
      }));
    } else if (preset === 'safety') {
      setFormState(prev => ({
        ...prev,
        positionTitle: isIntl ? 'HSE Safety Officer (Overseas)' : 'HSE Safety Officer (Local)',
        department: 'HSE & Safety',
        category: 'Staff',
        basicSalary: 3800,
        housingAllowance: 1500,
        transportAllowance: 500,
        foodAllowance: 400,
        overtimeHoursPerDay: 0,
        campAccommodationMonthly: 0,
        campFoodCateringMonthly: 0,
        siteTransportationMonthly: 0,
        annualAirTicketCost: 1500,
        notes: 'NEBOSH IGC certified safety professional'
      }));
    } else if (preset === 'welder') {
      setFormState(prev => ({
        ...prev,
        positionTitle: isIntl ? '6G TIG & ARC Welder (International Hire)' : '6G TIG & ARC Welder (Local Transfer)',
        department: 'Mechanical & Piping',
        category: 'Skilled',
        basicSalary: 1800,
        housingAllowance: 0,
        transportAllowance: 0,
        foodAllowance: 0,
        overtimeHoursPerDay: 2,
        campAccommodationMonthly: 575,
        campFoodCateringMonthly: 480,
        siteTransportationMonthly: 500,
        annualAirTicketCost: 1200,
        notes: isIntl ? 'Tested at overseas trade test facility' : 'Qatar ID holder with transferable NOC'
      }));
    } else if (preset === 'fitter') {
      setFormState(prev => ({
        ...prev,
        positionTitle: isIntl ? 'Piping & Structural Fitter (Overseas)' : 'Piping & Structural Fitter (Local)',
        department: 'Mechanical & Piping',
        category: 'Skilled',
        basicSalary: 1500,
        housingAllowance: 0,
        transportAllowance: 0,
        foodAllowance: 0,
        overtimeHoursPerDay: 2,
        campAccommodationMonthly: 575,
        campFoodCateringMonthly: 480,
        siteTransportationMonthly: 500,
        annualAirTicketCost: 1200,
        notes: 'Iso-drawing blueprint reading skilled'
      }));
    } else if (preset === 'scaffolder') {
      setFormState(prev => ({
        ...prev,
        positionTitle: isIntl ? 'Certified Scaffolder (Overseas Direct)' : 'Certified Scaffolder (Local Hire)',
        department: 'Scaffolding & Access',
        category: 'Semi-Skilled',
        basicSalary: 1300,
        housingAllowance: 0,
        transportAllowance: 0,
        foodAllowance: 0,
        overtimeHoursPerDay: 2,
        campAccommodationMonthly: 575,
        campFoodCateringMonthly: 480,
        siteTransportationMonthly: 500,
        annualAirTicketCost: 1200,
        notes: 'Work at height trained'
      }));
    } else if (preset === 'helper') {
      setFormState(prev => ({
        ...prev,
        positionTitle: isIntl ? 'Site Construction Helper (Overseas Direct)' : 'Site Construction Helper (Local Transfer)',
        department: 'Civil Operations',
        category: 'Unskilled',
        basicSalary: 1000,
        housingAllowance: 0,
        transportAllowance: 0,
        foodAllowance: 0,
        overtimeHoursPerDay: 2,
        campAccommodationMonthly: 575,
        campFoodCateringMonthly: 480,
        siteTransportationMonthly: 500,
        annualAirTicketCost: 1200,
        notes: 'General construction support worker'
      }));
    }
  };

  // Open Add Modal
  const handleOpenAddModal = () => {
    setEditingPosition(null);
    setFormState({
      positionTitle: '',
      department: 'Site Operations',
      category: 'Skilled',
      headCount: 1,
      basicSalary: 1500,
      workingDays: 26,
      standardDailyHours: 8,
      overtimeHoursPerDay: 2,
      overtimeMultiplier: 1.25,
      foodAllowance: 0,
      housingAllowance: 0,
      transportAllowance: 0,
      otherAllowance: 0,
      annualAirTicketCost: 1200,
      airTicketTenureMonths: isIntl ? 12 : 24,
      campAccommodationMonthly: projectOverheadsCalc.campAccMonthly || 575,
      campFoodCateringMonthly: projectOverheadsCalc.messMonthly || 480,
      siteTransportationMonthly: projectOverheadsCalc.transportationMonthly || 500,
      ppeSafetyGearMonthly: projectOverheadsCalc.ppeMonthly || 33.33,
      qidGovtFeesMonthly: projectOverheadsCalc.qidMonthly || 101.67,
      workmensCompInsuranceMonthly: projectOverheadsCalc.insuranceMonthly || 3.75,
      supportStaffCostMonthly: projectOverheadsCalc.supportStaffMonthly || 100,
      trainingCostMonthly: projectOverheadsCalc.trainingMonthly || 50,
      otherOverheadsMonthly: projectOverheadsCalc.otherOverheadsMonthly || 50,
      qvcCostAnnual: 360,
      qvcAmortizationMonths: 12,
      visaCostAnnual: 360,
      visaAmortizationMonths: 12,
      joiningTicketCost: 750,
      joiningTicketAmortizationMonths: 12,
      visaTransferCost: 2200,
      visaTransferAmortizationMonths: 12,
      eContractCost: 60,
      eContractAmortizationMonths: 12,
      otherLocalCost: 0,
      otherLocalAmortizationMonths: 12,
      notes: ''
    });
    setShowAddModal(true);
  };

  // Open Edit Modal
  const handleOpenEditModal = (pos: DraftPositionRow) => {
    setEditingPosition(pos);
    setFormState({ ...pos });
    setShowAddModal(true);
  };

  // Save Position (Create or Update)
  const handleSavePosition = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formState.positionTitle?.trim()) {
      triggerToast('Position title is required.');
      return;
    }

    const calculated = calculateDraftPositionRow({
      ...formState,
      projectName
    }, type);

    if (editingPosition) {
      userEditedDraftRef.current = true;
      setPositions(prev => prev.map(p => p.id === editingPosition.id ? calculated : p));
      triggerToast(`Updated position: ${calculated.positionTitle}`);
    } else {
      userEditedDraftRef.current = true;
      setPositions(prev => [calculated, ...prev]);
      triggerToast(`Added custom position: ${calculated.positionTitle}`);
    }

    setShowAddModal(false);
  };

  // Duplicate Position
  const handleDuplicatePosition = (pos: DraftPositionRow) => {
    const dup = calculateDraftPositionRow({
      ...pos,
      id: `pos-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      positionTitle: `${pos.positionTitle} (Copy)`
    }, type);
    userEditedDraftRef.current = true;
    setPositions(prev => [dup, ...prev]);
    triggerToast(`Duplicated ${pos.positionTitle}`);
  };

  // Delete Position
  const handleDeletePosition = (id: string) => {
    if (positions.length <= 1) {
      triggerToast('At least one position must remain in the project draft report.');
      return;
    }
    userEditedDraftRef.current = true;
    setPositions(prev => prev.filter(p => p.id !== id));
    triggerToast('Position removed from project estimate.');
  };

  // Reset to Defaults (in-app confirm modal)
  const handleResetToDefaults = () => {
    setShowResetConfirm(true);
  };

  const confirmResetToDefaults = () => {
    const defs = isIntl ? getDefaultInternationalDraftPositions() : getDefaultLocalDraftPositions();
    userEditedDraftRef.current = true;
    setPositions(defs);
    setShowResetConfirm(false);
    triggerToast('Reset to Qatar standard project template.');
  };

  // Print tender breakdown sheet
  const handlePrint = () => {
    window.print();
  };

  // Download Excel (.xlsx) matching MASTER CTC format
  const handleDownloadExcel = async () => {
    try {
      setIsExportingExcel(true);
      await exportDraftCTCToExcel(positions, summary, projectName, type, company?.name || 'Enterprise HRMIS');
      triggerToast(`Draft CTC Report (${isIntl ? 'International' : 'Local'}) Excel (.xlsx) downloaded successfully!`);
    } catch (err) {
      console.error('Failed to export Draft CTC to Excel:', err);
      triggerToast('Failed to generate Excel report. Please try again.');
    } finally {
      setIsExportingExcel(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="p-3.5 bg-emerald-950/90 border border-emerald-500/50 rounded-xl flex items-center justify-between text-xs text-emerald-200 shadow-xl shadow-emerald-950/40 animate-fade-in">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-semibold">{toastMessage}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="text-emerald-400 hover:text-emerald-200 text-xs">
            Dismiss
          </button>
        </div>
      )}

      {/* Top Banner: Project Scope & Tender Header */}
      <div className="p-6 bg-slate-900 border border-slate-800 rounded-2xl relative overflow-hidden shadow-xl">
        <div className={`absolute -right-16 -top-16 w-64 h-64 rounded-full blur-3xl pointer-events-none ${
          isIntl ? 'bg-indigo-500/10' : 'bg-emerald-500/10'
        }`} />

        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6 relative z-10">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`px-3 py-1 rounded-full text-xs font-mono font-bold flex items-center gap-1.5 border ${
                isIntl 
                  ? 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' 
                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
              }`}>
                {isIntl ? <Plane className="w-3.5 h-3.5" /> : <Building2 className="w-3.5 h-3.5" />}
                {isIntl ? 'DRAFT CTC REPORT INTERNATIONAL' : 'DRAFT CTC REPORT LOCAL'}
              </span>
              <span className="px-3 py-1 bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded-full text-xs font-mono font-bold flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" /> INDEPENDENT PROJECT ESTIMATION
              </span>
              <span className="px-3 py-1 bg-slate-800 text-slate-300 border border-slate-700 rounded-full text-xs font-mono">
                HOURLY SELLING RATE ENGINE
              </span>
            </div>

            <h1 className="text-2xl font-bold text-white tracking-tight flex items-center gap-2.5">
              <span>{isIntl ? 'Draft CTC Report (International Hiring)' : 'Draft CTC Report (Local Transfers)'}</span>
            </h1>

            <p className="text-xs text-slate-400 max-w-3xl leading-relaxed">
              {isIntl ? (
                <>
                  Independent position-wise Cost to Company (CTC) modeling for direct overseas recruitment. Automatically incorporates international hiring modules: <strong className="text-indigo-300">QVC Center (360/12 = QAR 30/mo)</strong>, <strong className="text-indigo-300">Visa Cost (360/12 = QAR 30/mo)</strong>, and <strong className="text-indigo-300">Joining Ticket (750/12 = QAR 62.50/mo)</strong> along with standard Qatar statutory benefits, site overheads, and live hourly billing rates.
                </>
              ) : (
                <>
                  Independent position-wise Cost to Company (CTC) modeling for local Qatar transfers and in-country hires. Automatically incorporates local transfer modules: <strong className="text-emerald-300">Visa Transfer Cost (2200/12 = QAR 183.33/mo)</strong>, <strong className="text-emerald-300">E-Contract (60/12 = QAR 5.00/mo)</strong>, and <strong className="text-emerald-300">Other Cost (0/12 = QAR 0.00/mo)</strong> along with standard Qatar statutory benefits, site overheads, and live hourly billing rates.
                </>
              )}
            </p>
          </div>

          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={handleOpenAddModal}
              className={`px-4 py-2.5 text-slate-950 font-bold text-xs rounded-xl shadow-lg flex items-center gap-2 transition ${
                isIntl 
                  ? 'bg-gradient-to-r from-indigo-400 to-indigo-500 hover:from-indigo-300 hover:to-indigo-400 shadow-indigo-950/40' 
                  : 'bg-gradient-to-r from-emerald-400 to-emerald-500 hover:from-emerald-300 hover:to-emerald-400 shadow-emerald-950/40'
              }`}
            >
              <Plus className="w-4 h-4 text-slate-950" />
              <span>Add Custom Position</span>
            </button>

            {/* DOWNLOAD EXCEL (.XLSX) BUTTON */}
            <button
              onClick={handleDownloadExcel}
              disabled={isExportingExcel}
              className="group px-3.5 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-lg shadow-emerald-950/40 transition border border-emerald-400/30 disabled:opacity-50"
              title="Download formatted Excel Workbook (.xlsx) matching Master CTC format with formulas and color formatting"
            >
              <ExcelDownloadIcon size={18} className={isExportingExcel ? 'animate-bounce' : ''} />
              <span>{isExportingExcel ? 'Generating Excel...' : 'Download Excel (.xlsx)'}</span>
            </button>

            <button
              onClick={() => exportDraftCtcToCSV(positions, type, projectName)}
              className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition"
              title="Download Tender CSV Export"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              <span>Export CSV</span>
            </button>

            <button
              onClick={handlePrint}
              className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold rounded-xl flex items-center gap-1.5 transition"
              title="Print Tender Sheet"
            >
              <Printer className="w-3.5 h-3.5 text-amber-400" />
              <span>Print Sheet</span>
            </button>

            <button
              onClick={handleResetToDefaults}
              className="px-3 py-2.5 bg-slate-800/80 hover:bg-slate-700/80 text-slate-400 hover:text-slate-200 border border-slate-700/80 text-xs rounded-xl transition"
              title="Reset to Template Defaults"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Project Name & Scope Bar */}
        <div className="mt-5 pt-5 border-t border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center space-x-2">
            <span className="font-bold text-slate-400 uppercase tracking-wider text-[11px]">Tender / Project:</span>
            <input
              type="text"
              value={projectName}
              onChange={e => {
                const val = e.target.value;
                setProjectName(val);
                try {
                  localStorage.setItem(projectNameKey, val);
                } catch (_) {}
              }}
              className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-white font-bold min-w-[280px] focus:outline-none focus:border-amber-500"
              placeholder="Enter Project Name / Tender Code..."
            />
          </div>

          <div className="flex items-center space-x-3 text-[11px] text-slate-400">
            <span>Isolation Mode: <strong className="text-slate-200">Independent from Employee Directory</strong></span>
            <span>•</span>
            <span>Amortization Basis: <strong className="text-amber-400 font-mono">12 Months (Prorated Hourly)</strong></span>
          </div>
        </div>
      </div>

      {/* MASTER OVERHEAD MATRIX FOR DRAFT PROJECT (Statutory, Camp, Catering, Transport, Support Staff & Training) */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
          <div className="flex items-center space-x-2.5">
            <Sliders className="w-4 h-4 text-cyan-400" />
            <div>
              <h3 className="text-xs font-bold text-slate-200 uppercase tracking-wide">
                Project Master Overhead Matrix (Qatar Statutory, Camp, Transport, Support Staff & Training)
              </h3>
              <p className="text-[11px] text-slate-400">
                Matrix parameters applied across all project positions. Changes recalculate project costs in real time.
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handleApplyMatrixToPositions}
              className="px-3 py-1.5 bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-300 border border-cyan-500/30 text-xs font-bold rounded-lg flex items-center space-x-1.5 transition"
              title="Apply matrix formula values to all positions in this project"
            >
              <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
              <span>Apply Matrix to All Positions</span>
            </button>
            <button
              onClick={() => setShowMatrixBar(!showMatrixBar)}
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium rounded-lg flex items-center space-x-1 transition"
            >
              {showMatrixBar ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              <span>{showMatrixBar ? 'Hide Matrix' : 'Show Matrix'}</span>
            </button>
          </div>
        </div>

        {showMatrixBar && (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-10 gap-2 pt-3">
              {/* 1. Air Ticket */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 shadow-sm">
                <div className="text-[10px] font-bold text-slate-400 mb-1 flex justify-between">
                  <span>Air Ticket</span>
                  <span className="text-[9px] text-slate-500">QAR &divide; Mo</span>
                </div>
                <div className="flex items-center space-x-1 text-xs">
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={projectMatrix.airTicketCost ?? 0}
                    onChange={e => handleProjectMatrixChange('airTicketCost', parseFloat(e.target.value) || 0)}
                    className="w-14 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-cyan-400"
                    title="Air ticket cost (QAR)"
                  />
                  <span className="text-slate-500 font-bold">&divide;</span>
                  <input
                    type="number"
                    min="1"
                    max="36"
                    value={projectMatrix.airTicketTenureMonths ?? 0}
                    onChange={e => handleProjectMatrixChange('airTicketTenureMonths', parseInt(e.target.value) || 12)}
                    className="w-10 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-cyan-400"
                    title="Tenure in months"
                  />
                </div>
                <div className="mt-1.5 pt-1 border-t border-slate-800 flex justify-between items-center text-[10px]">
                  <span className="text-slate-500">Monthly:</span>
                  <span className="font-bold text-cyan-300">{formatQAR(projectOverheadsCalc.airTicketMonthly)}</span>
                </div>
              </div>

              {/* 2. Qatar ID */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 shadow-sm">
                <div className="text-[10px] font-bold text-slate-400 mb-1 flex justify-between">
                  <span>Qatar ID (QID)</span>
                  <span className="text-[9px] text-slate-500">QAR &divide; Mo</span>
                </div>
                <div className="flex items-center space-x-1 text-xs">
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={projectMatrix.qidAnnualFee ?? 0}
                    onChange={e => handleProjectMatrixChange('qidAnnualFee', parseFloat(e.target.value) || 0)}
                    className="w-14 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-cyan-400"
                  />
                  <span className="text-slate-500 font-bold">&divide;</span>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={projectMatrix.qidMonths ?? 0}
                    onChange={e => handleProjectMatrixChange('qidMonths', parseInt(e.target.value) || 12)}
                    className="w-10 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div className="mt-1.5 pt-1 border-t border-slate-800 flex justify-between items-center text-[10px]">
                  <span className="text-slate-500">Monthly:</span>
                  <span className="font-bold text-cyan-300">{formatQAR(projectOverheadsCalc.qidMonthly)}</span>
                </div>
              </div>

              {/* 3. Insurance */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 shadow-sm">
                <div className="text-[10px] font-bold text-slate-400 mb-1 flex justify-between">
                  <span>Insurance</span>
                  <span className="text-[9px] text-slate-500">QAR &divide; Mo</span>
                </div>
                <div className="flex items-center space-x-1 text-xs">
                  <input
                    type="number"
                    min="0"
                    step="5"
                    value={projectMatrix.insuranceAnnualFee ?? 0}
                    onChange={e => handleProjectMatrixChange('insuranceAnnualFee', parseFloat(e.target.value) || 0)}
                    className="w-14 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-cyan-400"
                  />
                  <span className="text-slate-500 font-bold">&divide;</span>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={projectMatrix.insuranceMonths ?? 0}
                    onChange={e => handleProjectMatrixChange('insuranceMonths', parseInt(e.target.value) || 12)}
                    className="w-10 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div className="mt-1.5 pt-1 border-t border-slate-800 flex justify-between items-center text-[10px]">
                  <span className="text-slate-500">Monthly:</span>
                  <span className="font-bold text-cyan-300">{formatQAR(projectOverheadsCalc.insuranceMonthly)}</span>
                </div>
              </div>

              {/* 4. PPE */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 shadow-sm">
                <div className="text-[10px] font-bold text-slate-400 mb-1 flex justify-between">
                  <span>PPE & Safety</span>
                  <span className="text-[9px] text-slate-500">QAR &divide; Mo</span>
                </div>
                <div className="flex items-center space-x-1 text-xs">
                  <input
                    type="number"
                    min="0"
                    step="25"
                    value={projectMatrix.ppeCost ?? 0}
                    onChange={e => handleProjectMatrixChange('ppeCost', parseFloat(e.target.value) || 0)}
                    className="w-14 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-cyan-400"
                  />
                  <span className="text-slate-500 font-bold">&divide;</span>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={projectMatrix.ppeMonths ?? 0}
                    onChange={e => handleProjectMatrixChange('ppeMonths', parseInt(e.target.value) || 6)}
                    className="w-10 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div className="mt-1.5 pt-1 border-t border-slate-800 flex justify-between items-center text-[10px]">
                  <span className="text-slate-500">Monthly:</span>
                  <span className="font-bold text-cyan-300">{formatQAR(projectOverheadsCalc.ppeMonthly)}</span>
                </div>
              </div>

              {/* 5. Camp Rent */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 shadow-sm">
                <div className="text-[10px] font-bold text-slate-400 mb-1 flex justify-between">
                  <span>Camp Rent</span>
                  <span className="text-[9px] text-slate-500">Rent &divide; Heads</span>
                </div>
                <div className="flex items-center space-x-1 text-xs">
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={projectMatrix.campRoomRent ?? 0}
                    onChange={e => handleProjectMatrixChange('campRoomRent', parseFloat(e.target.value) || 0)}
                    className="w-14 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-cyan-400"
                  />
                  <span className="text-slate-500 font-bold">&divide;</span>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={projectMatrix.campOccupantsPerRoom ?? 0}
                    onChange={e => handleProjectMatrixChange('campOccupantsPerRoom', parseInt(e.target.value) || 4)}
                    className="w-10 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div className="mt-1.5 pt-1 border-t border-slate-800 flex justify-between items-center text-[10px]">
                  <span className="text-slate-500">Monthly:</span>
                  <span className="font-bold text-cyan-300">{formatQAR(projectOverheadsCalc.campAccMonthly)}</span>
                </div>
              </div>

              {/* 6. Mess Catering */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 shadow-sm">
                <div className="text-[10px] font-bold text-slate-400 mb-1 flex justify-between">
                  <span>Mess Food</span>
                  <span className="text-[9px] text-slate-500">Rate &times; Days</span>
                </div>
                <div className="flex items-center space-x-1 text-xs">
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={projectMatrix.messDailyRate ?? 0}
                    onChange={e => handleProjectMatrixChange('messDailyRate', parseFloat(e.target.value) || 0)}
                    className="w-14 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-cyan-400"
                  />
                  <span className="text-slate-500 font-bold">&times;</span>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={projectMatrix.messDaysPerMonth ?? 0}
                    onChange={e => handleProjectMatrixChange('messDaysPerMonth', parseInt(e.target.value) || 30)}
                    className="w-10 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div className="mt-1.5 pt-1 border-t border-slate-800 flex justify-between items-center text-[10px]">
                  <span className="text-slate-500">Monthly:</span>
                  <span className="font-bold text-cyan-300">{formatQAR(projectOverheadsCalc.messMonthly)}</span>
                </div>
              </div>

              {/* 7. Site Transport */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 shadow-sm">
                <div className="text-[10px] font-bold text-slate-400 mb-1 flex justify-between">
                  <span>Site Transp</span>
                  <span className="text-[9px] text-slate-500">Cost &divide; Heads</span>
                </div>
                <div className="flex items-center space-x-1 text-xs">
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={projectMatrix.transportationCost ?? 0}
                    onChange={e => handleProjectMatrixChange('transportationCost', parseFloat(e.target.value) || 0)}
                    className="w-14 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-cyan-400"
                  />
                  <span className="text-slate-500 font-bold">&divide;</span>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    value={projectMatrix.transportationHeads ?? 0}
                    onChange={e => handleProjectMatrixChange('transportationHeads', parseInt(e.target.value) || 5)}
                    className="w-10 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div className="mt-1.5 pt-1 border-t border-slate-800 flex justify-between items-center text-[10px]">
                  <span className="text-slate-500">Monthly:</span>
                  <span className="font-bold text-cyan-300">{formatQAR(projectOverheadsCalc.transportationMonthly)}</span>
                </div>
              </div>

              {/* 8. Support Staff (MATRIX REQUIREMENT) */}
              <div className="bg-slate-950/80 border border-slate-800 hover:border-blue-500/50 rounded-xl p-2.5 shadow-sm transition">
                <div className="text-[10px] font-bold text-blue-400 mb-1 flex justify-between">
                  <span>Support Staff</span>
                  <span className="text-[9px] text-slate-500">Cost &divide; Heads</span>
                </div>
                <div className="flex items-center space-x-1 text-xs">
                  <input
                    type="number"
                    min="0"
                    step="25"
                    value={projectMatrix.supportStaffCost ?? 100}
                    onChange={e => handleProjectMatrixChange('supportStaffCost', parseFloat(e.target.value) || 0)}
                    className="w-14 bg-slate-900 border border-slate-700 hover:border-blue-500 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-blue-400"
                    title="Support staff cost allocation (default 100 QAR)"
                  />
                  <span className="text-slate-500 font-bold">&divide;</span>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={projectMatrix.supportStaffHeads || 1}
                    onChange={e => handleProjectMatrixChange('supportStaffHeads', parseInt(e.target.value) || 1)}
                    className="w-10 bg-slate-900 border border-slate-700 hover:border-blue-500 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-blue-400"
                    title="Heads sharing support staff"
                  />
                </div>
                <div className="mt-1.5 pt-1 border-t border-slate-800 flex justify-between items-center text-[10px]">
                  <span className="text-slate-500">Monthly:</span>
                  <span className="font-bold text-blue-300">{formatQAR(projectOverheadsCalc.supportStaffMonthly)}</span>
                </div>
              </div>

              {/* 9. Training Cost (MATRIX REQUIREMENT) */}
              <div className="bg-slate-950/80 border border-slate-800 hover:border-amber-500/50 rounded-xl p-2.5 shadow-sm transition">
                <div className="text-[10px] font-bold text-amber-400 mb-1 flex justify-between">
                  <span>Training Cost</span>
                  <span className="text-[9px] text-slate-500">Cost &divide; Mo</span>
                </div>
                <div className="flex items-center space-x-1 text-xs">
                  <input
                    type="number"
                    min="0"
                    step="50"
                    value={projectMatrix.trainingCost ?? 600}
                    onChange={e => handleProjectMatrixChange('trainingCost', parseFloat(e.target.value) || 0)}
                    className="w-14 bg-slate-900 border border-slate-700 hover:border-amber-500 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-amber-400"
                    title="Annual HSE, technical & safety training cost (default 600 QAR)"
                  />
                  <span className="text-slate-500 font-bold">&divide;</span>
                  <input
                    type="number"
                    min="1"
                    max="24"
                    value={projectMatrix.trainingMonths || 12}
                    onChange={e => handleProjectMatrixChange('trainingMonths', parseInt(e.target.value) || 12)}
                    className="w-10 bg-slate-900 border border-slate-700 hover:border-amber-500 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-amber-400"
                    title="Amortization months (default 12)"
                  />
                </div>
                <div className="mt-1.5 pt-1 border-t border-slate-800 flex justify-between items-center text-[10px]">
                  <span className="text-slate-500">Monthly:</span>
                  <span className="font-bold text-amber-300">{formatQAR(projectOverheadsCalc.trainingMonthly)}</span>
                </div>
              </div>

              {/* 10. Other Overheads */}
              <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-2.5 shadow-sm">
                <div className="text-[10px] font-bold text-slate-400 mb-1 flex justify-between">
                  <span>Other Overheads</span>
                  <span className="text-[9px] text-slate-500">Fixed/Mo</span>
                </div>
                <div className="flex items-center space-x-1 text-xs">
                  <input
                    type="number"
                    min="0"
                    step="5"
                    value={projectMatrix.otherOverheadsMonthly ?? 50}
                    onChange={e => handleProjectMatrixChange('otherOverheadsMonthly', parseFloat(e.target.value) || 0)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center font-bold text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div className="mt-1.5 pt-1 border-t border-slate-800 flex justify-between items-center text-[10px]">
                  <span className="text-slate-500">Monthly:</span>
                  <span className="font-bold text-cyan-300">{formatQAR(projectOverheadsCalc.otherOverheadsMonthly)}</span>
                </div>
              </div>
            </div>

            {/* Live Formula Rule Summary */}
            <div className="mt-3 pt-2.5 border-t border-slate-800 flex flex-wrap items-center justify-between text-[11px] text-slate-400 gap-2">
              <div className="flex items-center space-x-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                <span>
                  <strong>Matrix Overhead Formula:</strong> Air Ticket ({formatQAR(projectOverheadsCalc.airTicketMonthly)}) + QID ({formatQAR(projectOverheadsCalc.qidMonthly)}) + Insurance ({formatQAR(projectOverheadsCalc.insuranceMonthly)}) + PPE ({formatQAR(projectOverheadsCalc.ppeMonthly)}) + Camp ({formatQAR(projectOverheadsCalc.campAccMonthly)}) + Mess ({formatQAR(projectOverheadsCalc.messMonthly)}) + Site Transp ({formatQAR(projectOverheadsCalc.transportationMonthly)}) + Support Staff ({formatQAR(projectOverheadsCalc.supportStaffMonthly)}) + Training ({formatQAR(projectOverheadsCalc.trainingMonthly)}) + Other ({formatQAR(projectOverheadsCalc.otherOverheadsMonthly)}) = <strong className="text-emerald-300">{formatQAR(projectOverheadsCalc.totalMonthlyOverheadsPerHead)}/mo</strong>
                </span>
              </div>
            </div>
          </>
        )}
      </div>

      {/* 5 KEY KPI STAT CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span className="uppercase font-semibold text-[10px]">Headcount & Trades</span>
            <Users className="w-4 h-4 text-cyan-400" />
          </div>
          <p className="text-xl font-bold font-mono text-white">{summary.totalHeadCount} <span className="text-xs font-normal text-slate-400 font-sans">Heads</span></p>
          <p className="text-[11px] text-cyan-400">{summary.totalPositions} Distinct Project Positions</p>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span className="uppercase font-semibold text-[10px]">Total Monthly CTC</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-xl font-bold font-mono text-white">QAR {summary.totalMonthlyCtc.toLocaleString()}</p>
          <p className="text-[11px] text-emerald-400">All Positions & Headcount / Month</p>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span className="uppercase font-semibold text-[10px]">Total Annual CTC</span>
            <TrendingUp className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-xl font-bold font-mono text-white">QAR {summary.totalAnnualCtc.toLocaleString()}</p>
          <p className="text-[11px] text-amber-400">Annual Project Budget (12 Mo)</p>
        </div>

        {/* Highlighted Hourly Rate Card */}
        <div className={`p-4 rounded-xl border space-y-1 ${
          isIntl ? 'bg-indigo-950/20 border-indigo-500/40' : 'bg-emerald-950/20 border-emerald-500/40'
        }`}>
          <div className="flex items-center justify-between text-xs">
            <span className={`uppercase font-bold text-[10px] ${isIntl ? 'text-indigo-300' : 'text-emerald-300'}`}>
              Average Hourly Rate
            </span>
            <Clock className={`w-4 h-4 ${isIntl ? 'text-indigo-400' : 'text-emerald-400'}`} />
          </div>
          <p className={`text-xl font-black font-mono ${isIntl ? 'text-indigo-300' : 'text-emerald-300'}`}>
            QAR {summary.averageHourlyRate.toFixed(2)} <span className="text-xs font-normal font-sans">/ hr</span>
          </p>
          <p className="text-[11px] text-slate-400">Weighted Project CTC Selling Rate</p>
        </div>

        {/* Specific Hiring Module Total Card */}
        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span className="uppercase font-semibold text-[10px]">
              {isIntl ? 'Intl Mobilization Cost' : 'Local Transfer Cost'}
            </span>
            <ShieldCheck className="w-4 h-4 text-purple-400" />
          </div>
          <p className="text-xl font-bold font-mono text-purple-300">
            QAR {summary.totalHiringMonthly.toLocaleString()} <span className="text-xs font-normal text-slate-400 font-sans">/ mo</span>
          </p>
          <p className="text-[11px] text-purple-400">
            {isIntl ? 'QVC, Visa & Air Ticket' : 'Visa Transfer & E-Contract'}
          </p>
        </div>
      </div>

      {/* FILTER & SEARCH BAR */}
      <div className="bg-slate-900/90 border border-slate-800 p-4 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[280px]">
          {/* Search */}
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
            <input
              type="text"
              placeholder="Search positions by title, department, notes..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 w-full focus:outline-none focus:border-amber-500"
            />
          </div>

          {/* Category Filter */}
          <select
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500 font-medium"
          >
            <option value="All">All Categories ({positions.length})</option>
            <option value="Staff">Staff</option>
            <option value="Skilled">Skilled</option>
            <option value="Semi-Skilled">Semi-Skilled</option>
            <option value="Unskilled">Unskilled</option>
          </select>

          {/* Department Filter */}
          <select
            value={deptFilter}
            onChange={e => setDeptFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500 font-medium"
          >
            <option value="All">All Departments</option>
            {Array.from(new Set(positions.map(p => {
              if (typeof p.department === 'object' && p.department !== null) {
                return (p.department as any).name || 'Site Operations';
              }
              return String(p.department || '');
            }))).filter(Boolean).map(dept => (
              <option key={String(dept)} value={String(dept)}>{String(dept)}</option>
            ))}
          </select>
        </div>

        <div className="text-xs text-slate-400 font-mono">
          Showing <strong className="text-white">{filteredPositions.length}</strong> of {positions.length} positions
        </div>
      </div>

      {/* MAIN POSITION-WISE CTC TABLE */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-2xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              {/* Module Header Grouping Row */}
              <tr className="bg-slate-950/90 text-slate-400 font-mono text-[10px] uppercase tracking-wider border-b border-slate-800">
                <th colSpan={4} className="p-3 border-r border-slate-800 text-center bg-slate-950">
                  Position & Workforce Parameters
                </th>
                <th colSpan={4} className="p-3 border-r border-slate-800 text-center bg-blue-950/20 text-blue-300">
                  Direct Compensation (Monthly)
                </th>
                <th colSpan={3} className="p-3 border-r border-slate-800 text-center bg-amber-950/20 text-amber-300">
                  Statutory Benefits (Monthly)
                </th>
                <th colSpan={6} className="p-3 border-r border-slate-800 text-center bg-purple-950/20 text-purple-300">
                  Site & Camp Overheads
                </th>

                {/* THE NEW SPECIFIC MODULE GROUP */}
                {isIntl ? (
                  <th colSpan={4} className="p-3 border-r border-slate-800 text-center bg-indigo-950/40 text-indigo-300 font-bold">
                    ★ International Hiring Modules (QVC + Visa + Air Ticket)
                  </th>
                ) : (
                  <th colSpan={4} className="p-3 border-r border-slate-800 text-center bg-emerald-950/40 text-emerald-300 font-bold">
                    ★ Local Transfer Modules (Visa Transfer + E-Contract + Other)
                  </th>
                )}

                <th colSpan={2} className="p-3 border-r border-slate-800 text-center bg-cyan-950/30 text-cyan-300 font-bold">
                  Total CTC / Position
                </th>
                <th colSpan={2} className="p-3 border-r border-slate-800 text-center bg-amber-950/40 text-amber-300 font-bold">
                  ★ Hourly Selling Rates
                </th>
                <th className="p-3 text-center bg-slate-950">Actions</th>
              </tr>

              {/* Column Titles Row */}
              <tr className="bg-slate-950 text-slate-300 font-mono text-[11px] border-b border-slate-800 whitespace-nowrap">
                <th className="p-3 sticky left-0 bg-slate-950 z-20 border-r border-slate-800">Position Title</th>
                <th className="p-3">Department</th>
                <th className="p-3">Category</th>
                <th className="p-3 border-r border-slate-800 text-center font-bold text-cyan-400">Head Count</th>

                {/* Direct Comp */}
                <th className="p-3 text-right">Basic Wage</th>
                <th className="p-3 text-center">OT (Hrs)</th>
                <th className="p-3 text-right">OT Amount</th>
                <th className="p-3 text-right border-r border-slate-800 font-bold text-blue-300">Gross Salary</th>

                {/* Statutory */}
                <th className="p-3 text-right">Leave Salary</th>
                <th className="p-3 text-right">Gratuity</th>
                <th className="p-3 text-right border-r border-slate-800 text-amber-300">Air Ticket</th>

                {/* Overheads */}
                <th className="p-3 text-right">Camp Acc.</th>
                <th className="p-3 text-right">Food/Mess</th>
                <th className="p-3 text-right">Transport</th>
                <th className="p-3 text-right text-purple-300" title="PPE, Safety & Govt QID Amortization">PPE & QID</th>
                <th className="p-3 text-right text-blue-300 font-semibold" title="Support Staff Cost Allocation per Head Monthly (Matrix)">Support Staff</th>
                <th className="p-3 text-right border-r border-slate-800 text-amber-300 font-semibold" title="Technical & HSE Training Cost per Head Monthly (Matrix)">Training Cost</th>

                {/* Specific Hiring Columns */}
                {isIntl ? (
                  <>
                    <th className="p-3 text-right text-indigo-300 font-bold" title="Qatar Visa Center (360/12)">QVC (360/12)</th>
                    <th className="p-3 text-right text-indigo-300 font-bold" title="Work Visa Cost (360/12)">Visa (360/12)</th>
                    <th className="p-3 text-right text-indigo-300 font-bold" title="Joining Ticket (750/12)">Ticket (750/12)</th>
                    <th className="p-3 text-right border-r border-slate-800 font-bold text-indigo-400 bg-indigo-950/20">Total Intl/Mo</th>
                  </>
                ) : (
                  <>
                    <th className="p-3 text-right text-emerald-300 font-bold" title="Visa Transfer Cost (2200/12)">Visa Transfer (2200/12)</th>
                    <th className="p-3 text-right text-emerald-300 font-bold" title="E-Contract Fee (60/12)">E-Contract (60/12)</th>
                    <th className="p-3 text-right text-emerald-300 font-bold" title="Other Cost (0/12)">Other Cost (0/12)</th>
                    <th className="p-3 text-right border-r border-slate-800 font-bold text-emerald-400 bg-emerald-950/20">Total Local/Mo</th>
                  </>
                )}

                {/* Totals */}
                <th className="p-3 text-right font-bold text-cyan-300">Monthly CTC/Head</th>
                <th className="p-3 text-right border-r border-slate-800 font-bold text-white bg-slate-950">Total Position/Mo</th>

                {/* Hourly Rates */}
                <th className="p-3 text-right font-bold text-amber-300">Basic / Hr</th>
                <th className="p-3 text-right border-r border-slate-800 font-black text-amber-400 bg-amber-950/20">
                  CTC / Hour
                </th>

                <th className="p-3 text-center">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-800 font-mono text-slate-300">
              {filteredPositions.map((pos) => {
                const isStaff = pos.category === 'Staff';

                return (
                  <tr key={pos.id} className="hover:bg-slate-800/40 transition">
                    {/* Position Title (Sticky left) */}
                    <td className="p-3 sticky left-0 bg-slate-900 border-r border-slate-800 z-10 font-sans">
                      <div className="font-bold text-white hover:text-cyan-400 cursor-pointer" onClick={() => handleOpenEditModal(pos)}>
                        {pos.positionTitle}
                      </div>
                      {pos.notes && (
                        <div className="text-[10px] text-slate-400 truncate max-w-[200px]" title={pos.notes}>
                          {pos.notes}
                        </div>
                      )}
                    </td>

                    {/* Department */}
                    <td className="p-3 font-sans text-slate-400 whitespace-nowrap">
                      {pos.department}
                    </td>

                    {/* Category Badge */}
                    <td className="p-3 whitespace-nowrap">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                        pos.category === 'Staff'
                          ? 'bg-blue-500/20 text-blue-300 border-blue-500/30'
                          : pos.category === 'Skilled'
                          ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
                          : pos.category === 'Semi-Skilled'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}>
                        {pos.category}
                      </span>
                    </td>

                    {/* Head Count */}
                    <td className="p-3 text-center border-r border-slate-800 font-bold text-cyan-300">
                      {pos.headCount}
                    </td>

                    {/* Basic Wage */}
                    <td className="p-3 text-right">
                      {pos.basicSalary.toLocaleString()}
                    </td>

                    {/* Overtime (Hours / Day) */}
                    <td className="p-3 text-center text-slate-400">
                      {isStaff ? '—' : `${pos.overtimeHoursPerDay}h`}
                    </td>

                    {/* Overtime Amount */}
                    <td className="p-3 text-right text-slate-300">
                      {isStaff ? '0' : Math.round(pos.overtimeAmount).toLocaleString()}
                    </td>

                    {/* Gross Salary */}
                    <td className="p-3 text-right border-r border-slate-800 font-bold text-blue-300">
                      {Math.round(pos.grossMonthlySalary).toLocaleString()}
                    </td>

                    {/* Leave Salary */}
                    <td className="p-3 text-right text-slate-400">
                      {Math.round(pos.leaveSalaryMonthly)}
                    </td>

                    {/* Gratuity */}
                    <td className="p-3 text-right text-slate-400">
                      {Math.round(pos.gratuityMonthly)}
                    </td>

                    {/* Air Ticket */}
                    <td className="p-3 text-right border-r border-slate-800 text-amber-300/90">
                      {Math.round(pos.airTicketMonthly)}
                    </td>

                    {/* Camp Acc */}
                    <td className="p-3 text-right text-slate-400">
                      {Math.round(pos.campAccommodationMonthly)}
                    </td>

                    {/* Food Mess */}
                    <td className="p-3 text-right text-slate-400">
                      {Math.round(pos.campFoodCateringMonthly)}
                    </td>

                    {/* Site Transport */}
                    <td className="p-3 text-right text-slate-400">
                      {Math.round(pos.siteTransportationMonthly)}
                    </td>

                    {/* PPE & QID */}
                    <td className="p-3 text-right text-purple-300">
                      {Math.round(pos.ppeSafetyGearMonthly + pos.qidGovtFeesMonthly + pos.workmensCompInsuranceMonthly)}
                    </td>

                    {/* Support Staff Cost */}
                    <td className="p-3 text-right font-medium text-blue-300">
                      {Math.round(pos.supportStaffCostMonthly)}
                    </td>

                    {/* Training Cost */}
                    <td className="p-3 text-right border-r border-slate-800 font-medium text-amber-300">
                      {Math.round(pos.trainingCostMonthly)}
                    </td>

                    {/* ADDITIONAL SPECIFIC MODULES (THE CORE REQUIREMENT) */}
                    {isIntl ? (
                      <>
                        <td className="p-3 text-right text-indigo-300 font-bold">
                          {pos.qvcMonthly.toFixed(2)}
                        </td>
                        <td className="p-3 text-right text-indigo-300 font-bold">
                          {pos.visaCostMonthly.toFixed(2)}
                        </td>
                        <td className="p-3 text-right text-indigo-300 font-bold">
                          {pos.joiningTicketMonthly.toFixed(2)}
                        </td>
                        <td className="p-3 text-right border-r border-slate-800 font-black text-indigo-300 bg-indigo-950/20">
                          {pos.totalHiringMonthly.toFixed(2)}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="p-3 text-right text-emerald-300 font-bold">
                          {pos.visaTransferMonthly.toFixed(2)}
                        </td>
                        <td className="p-3 text-right text-emerald-300 font-bold">
                          {pos.eContractMonthly.toFixed(2)}
                        </td>
                        <td className="p-3 text-right text-emerald-300 font-bold">
                          {pos.otherLocalMonthly.toFixed(2)}
                        </td>
                        <td className="p-3 text-right border-r border-slate-800 font-black text-emerald-300 bg-emerald-950/20">
                          {pos.totalHiringMonthly.toFixed(2)}
                        </td>
                      </>
                    )}

                    {/* Monthly CTC / Head */}
                    <td className="p-3 text-right font-bold text-cyan-300">
                      {Math.round(pos.monthlyCtcPerHead).toLocaleString()}
                    </td>

                    {/* Total Monthly CTC Position */}
                    <td className="p-3 text-right border-r border-slate-800 font-bold text-white bg-slate-950/50">
                      {Math.round(pos.totalMonthlyCtcPosition).toLocaleString()}
                    </td>

                    {/* Basic Hourly Rate */}
                    <td className="p-3 text-right text-slate-400 font-medium">
                      QAR {pos.basicHourlyRate.toFixed(2)}
                    </td>

                    {/* CTC Hourly Selling Rate */}
                    <td className="p-3 text-right border-r border-slate-800 font-black text-amber-400 bg-amber-950/20">
                      QAR {pos.hourlyCtcRate.toFixed(2)}
                    </td>

                    {/* Row Actions */}
                    <td className="p-3 text-center whitespace-nowrap space-x-1.5 font-sans">
                      <button
                        onClick={() => handleOpenEditModal(pos)}
                        className="p-1 hover:bg-slate-800 text-slate-400 hover:text-amber-400 rounded"
                        title="Edit Position Parameters"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDuplicatePosition(pos)}
                        className="p-1 hover:bg-slate-800 text-slate-400 hover:text-cyan-400 rounded"
                        title="Duplicate Position"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeletePosition(pos.id)}
                        className="p-1 hover:bg-slate-800 text-slate-400 hover:text-rose-400 rounded"
                        title="Delete Position"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredPositions.length === 0 && (
                <tr>
                  <td colSpan={26} className="p-8 text-center text-slate-500 font-sans">
                    No positions match your search/filter criteria.
                  </td>
                </tr>
              )}
            </tbody>

            {/* Table Footer Totals */}
            <tfoot className="bg-slate-950 font-mono font-bold text-white border-t-2 border-slate-700">
              <tr>
                <td className="p-3 sticky left-0 bg-slate-950 border-r border-slate-800 font-sans" colSpan={3}>
                  PROJECT TOTALS ({summary.totalPositions} Positions)
                </td>
                <td className="p-3 text-center border-r border-slate-800 text-cyan-400">
                  {summary.totalHeadCount}
                </td>

                <td className="p-3 text-right text-slate-300">
                  {Math.round(summary.totalBasicMonthly).toLocaleString()}
                </td>
                <td className="p-3 text-center text-slate-500">—</td>
                <td className="p-3 text-right text-slate-400">—</td>
                <td className="p-3 text-right border-r border-slate-800 text-blue-300">
                  {Math.round(summary.totalGrossMonthly).toLocaleString()}
                </td>

                <td className="p-3 text-right text-slate-400">—</td>
                <td className="p-3 text-right text-slate-400">—</td>
                <td className="p-3 text-right border-r border-slate-800 text-amber-300">
                  {Math.round(summary.totalStatutoryMonthly).toLocaleString()}
                </td>

                <td className="p-3 text-right text-slate-400" colSpan={5}>Site Overheads:</td>
                <td className="p-3 text-right border-r border-slate-800 text-purple-300">
                  {Math.round(summary.totalIndirectMonthly).toLocaleString()}
                </td>

                {/* Additional hiring module total */}
                <td className="p-3 text-right border-r border-slate-800 font-black" colSpan={4}>
                  <span className={isIntl ? 'text-indigo-300' : 'text-emerald-300'}>
                    QAR {Math.round(summary.totalHiringMonthly).toLocaleString()} / mo
                  </span>
                </td>

                {/* Average Monthly CTC / Head */}
                <td className="p-3 text-right text-cyan-300 font-bold">
                  Avg: {summary.averageCtcPerHead.toLocaleString()}
                </td>

                {/* Total Monthly Project CTC */}
                <td className="p-3 text-right border-r border-slate-800 text-lg font-black text-emerald-400 bg-slate-950">
                  QAR {Math.round(summary.totalMonthlyCtc).toLocaleString()}
                </td>

                {/* Basic / Hr */}
                <td className="p-3 text-right text-slate-400 font-normal">
                  —
                </td>

                {/* Project Average Hourly Rate */}
                <td className="p-3 text-right border-r border-slate-800 text-lg font-black text-amber-400 bg-amber-950/30">
                  QAR {summary.averageHourlyRate.toFixed(2)}/h
                </td>

                <td className="p-3 text-center text-slate-500">—</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* MODAL: ADD / EDIT CUSTOM POSITION */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <div className={`p-2 rounded-xl ${isIntl ? 'bg-indigo-500/20 text-indigo-400' : 'bg-emerald-500/20 text-emerald-400'}`}>
                  {isIntl ? <Plane className="w-5 h-5" /> : <Building2 className="w-5 h-5" />}
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    {editingPosition ? 'Edit Custom Project Position' : 'Add Custom Position (Independent Costing)'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {isIntl ? 'International Recruitment Mobilization' : 'Qatar Local Transfer with Transferable NOC'}
                  </p>
                </div>
              </div>

              <button
                onClick={() => setShowAddModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Quick Preset Buttons */}
            <div className="px-6 py-3 bg-slate-950/70 border-b border-slate-800 flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[11px] font-bold text-slate-400 uppercase flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5 text-amber-400" /> Trade Presets:
              </span>
              <button
                type="button"
                onClick={() => applyPositionPreset('engineer')}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg"
              >
                Site Engineer
              </button>
              <button
                type="button"
                onClick={() => applyPositionPreset('safety')}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg"
              >
                Safety Officer
              </button>
              <button
                type="button"
                onClick={() => applyPositionPreset('welder')}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg"
              >
                6G Welder
              </button>
              <button
                type="button"
                onClick={() => applyPositionPreset('fitter')}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg"
              >
                Pipe Fitter
              </button>
              <button
                type="button"
                onClick={() => applyPositionPreset('scaffolder')}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg"
              >
                Scaffolder
              </button>
              <button
                type="button"
                onClick={() => applyPositionPreset('helper')}
                className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg"
              >
                General Helper
              </button>
            </div>

            {/* Form Body */}
            <form onSubmit={handleSavePosition} className="p-6 space-y-5 overflow-y-auto flex-1 text-xs">
              {/* Section 1: Basic Position Data */}
              <div>
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-cyan-400" /> 1. Position & Workforce Parameters
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-slate-400 mb-1">Position Title *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Senior Piping QA/QC Inspector"
                      value={formState.positionTitle || ''}
                      onChange={e => setFormState({ ...formState, positionTitle: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-bold focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Department</label>
                    <input
                      type="text"
                      value={formState.department || ''}
                      onChange={e => setFormState({ ...formState, department: e.target.value })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Trade Category</label>
                    <select
                      value={formState.category || 'Skilled'}
                      onChange={e => setFormState({ ...formState, category: e.target.value as any })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                    >
                      <option value="Staff">Staff</option>
                      <option value="Skilled">Skilled</option>
                      <option value="Semi-Skilled">Semi-Skilled</option>
                      <option value="Unskilled">Unskilled</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Head Count</label>
                    <input
                      type="number"
                      min={1}
                      value={formState.headCount || 1}
                      onChange={e => setFormState({ ...formState, headCount: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono font-bold focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Working Days / Mo</label>
                    <input
                      type="number"
                      value={formState.workingDays || 26}
                      onChange={e => setFormState({ ...formState, workingDays: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Daily Normal Hours</label>
                    <input
                      type="number"
                      value={formState.standardDailyHours || 8}
                      onChange={e => setFormState({ ...formState, standardDailyHours: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Overtime Hours / Day</label>
                    <input
                      type="number"
                      value={formState.overtimeHoursPerDay !== undefined ? formState.overtimeHoursPerDay : 2}
                      onChange={e => setFormState({ ...formState, overtimeHoursPerDay: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2: Compensation & Direct Cash Allowances */}
              <div>
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <DollarSign className="w-3.5 h-3.5 text-emerald-400" /> 2. Direct Wage & Allowances (QAR / Mo)
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
                  <div>
                    <label className="block text-slate-400 mb-1">Basic Salary *</label>
                    <input
                      type="number"
                      required
                      value={formState.basicSalary || 1500}
                      onChange={e => setFormState({ ...formState, basicSalary: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono font-bold focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Food Allowance</label>
                    <input
                      type="number"
                      value={formState.foodAllowance || 0}
                      onChange={e => setFormState({ ...formState, foodAllowance: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Housing Allowance</label>
                    <input
                      type="number"
                      value={formState.housingAllowance || 0}
                      onChange={e => setFormState({ ...formState, housingAllowance: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Transport Allowance</label>
                    <input
                      type="number"
                      value={formState.transportAllowance || 0}
                      onChange={e => setFormState({ ...formState, transportAllowance: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Other Allowance</label>
                    <input
                      type="number"
                      value={formState.otherAllowance || 0}
                      onChange={e => setFormState({ ...formState, otherAllowance: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* Section 3: THE SPECIFIC NEW HIRING MODULES (CORE REQUIREMENT) */}
              <div className={`p-4 rounded-xl border ${
                isIntl ? 'bg-indigo-950/20 border-indigo-500/40' : 'bg-emerald-950/20 border-emerald-500/40'
              }`}>
                <h4 className="text-xs font-bold text-white uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <ShieldCheck className={`w-4 h-4 ${isIntl ? 'text-indigo-400' : 'text-emerald-400'}`} />
                  {isIntl ? '3. International Hiring Modules (Cost Prorated over 12 Months)' : '3. Local Transfer Modules (Cost Prorated over 12 Months)'}
                </h4>

                {isIntl ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-slate-300 font-bold mb-1">
                        QVC Cost: 360 / 12
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          value={formState.qvcCostAnnual !== undefined ? formState.qvcCostAnnual : 360}
                          onChange={e => setFormState({ ...formState, qvcCostAnnual: Number(e.target.value) })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono font-bold"
                        />
                        <span className="text-[11px] text-indigo-300 font-mono whitespace-nowrap">
                          = QAR {((formState.qvcCostAnnual || 360) / (formState.qvcAmortizationMonths || 12)).toFixed(2)}/mo
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400">Qatar Visa Center medical & biometrics</span>
                    </div>

                    <div>
                      <label className="block text-slate-300 font-bold mb-1">
                        Visa Cost: 360 / 12
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          value={formState.visaCostAnnual !== undefined ? formState.visaCostAnnual : 360}
                          onChange={e => setFormState({ ...formState, visaCostAnnual: Number(e.target.value) })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono font-bold"
                        />
                        <span className="text-[11px] text-indigo-300 font-mono whitespace-nowrap">
                          = QAR {((formState.visaCostAnnual || 360) / (formState.visaAmortizationMonths || 12)).toFixed(2)}/mo
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400">Overseas work visa issuance fee</span>
                    </div>

                    <div>
                      <label className="block text-slate-300 font-bold mb-1">
                        Joining Ticket: 750 / 12
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          value={formState.joiningTicketCost !== undefined ? formState.joiningTicketCost : 750}
                          onChange={e => setFormState({ ...formState, joiningTicketCost: Number(e.target.value) })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono font-bold"
                        />
                        <span className="text-[11px] text-indigo-300 font-mono whitespace-nowrap">
                          = QAR {((formState.joiningTicketCost || 750) / (formState.joiningTicketAmortizationMonths || 12)).toFixed(2)}/mo
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400">One-way mobilization flight ticket</span>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-slate-300 font-bold mb-1">
                        Visa Transfer Cost: 2200 / 12
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          value={formState.visaTransferCost !== undefined ? formState.visaTransferCost : 2200}
                          onChange={e => setFormState({ ...formState, visaTransferCost: Number(e.target.value) })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono font-bold"
                        />
                        <span className="text-[11px] text-emerald-300 font-mono whitespace-nowrap">
                          = QAR {((formState.visaTransferCost || 2200) / (formState.visaTransferAmortizationMonths || 12)).toFixed(2)}/mo
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400">Ministry of Interior QID transfer fee</span>
                    </div>

                    <div>
                      <label className="block text-slate-300 font-bold mb-1">
                        E-Contract Fee: 60 / 12
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          value={formState.eContractCost !== undefined ? formState.eContractCost : 60}
                          onChange={e => setFormState({ ...formState, eContractCost: Number(e.target.value) })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono font-bold"
                        />
                        <span className="text-[11px] text-emerald-300 font-mono whitespace-nowrap">
                          = QAR {((formState.eContractCost || 60) / (formState.eContractAmortizationMonths || 12)).toFixed(2)}/mo
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400">Ministry of Labour electronic contract</span>
                    </div>

                    <div>
                      <label className="block text-slate-300 font-bold mb-1">
                        Other Cost: 0 / 12
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          value={formState.otherLocalCost !== undefined ? formState.otherLocalCost : 0}
                          onChange={e => setFormState({ ...formState, otherLocalCost: Number(e.target.value) })}
                          className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono font-bold"
                        />
                        <span className="text-[11px] text-emerald-300 font-mono whitespace-nowrap">
                          = QAR {((formState.otherLocalCost || 0) / (formState.otherLocalAmortizationMonths || 12)).toFixed(2)}/mo
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400">Additional local onboarding costs</span>
                    </div>
                  </div>
                )}
              </div>

              {/* Section 4: Camp, Site & Indirect Overheads */}
              <div>
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-purple-400" /> 4. Camp Accommodation & Site Welfare Overheads (QAR / Mo)
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                  <div>
                    <label className="block text-slate-400 mb-1">Camp Housing</label>
                    <input
                      type="number"
                      value={formState.campAccommodationMonthly !== undefined ? formState.campAccommodationMonthly : 575}
                      onChange={e => setFormState({ ...formState, campAccommodationMonthly: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Food / Catering</label>
                    <input
                      type="number"
                      value={formState.campFoodCateringMonthly !== undefined ? formState.campFoodCateringMonthly : 480}
                      onChange={e => setFormState({ ...formState, campFoodCateringMonthly: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Site Transport</label>
                    <input
                      type="number"
                      value={formState.siteTransportationMonthly !== undefined ? formState.siteTransportationMonthly : 500}
                      onChange={e => setFormState({ ...formState, siteTransportationMonthly: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Support Staff</label>
                    <input
                      type="number"
                      step="25"
                      value={formState.supportStaffCostMonthly !== undefined ? formState.supportStaffCostMonthly : 100}
                      onChange={e => setFormState({ ...formState, supportStaffCostMonthly: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-blue-400 font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Training Cost</label>
                    <input
                      type="number"
                      step="25"
                      value={formState.trainingCostMonthly !== undefined ? formState.trainingCostMonthly : 50}
                      onChange={e => setFormState({ ...formState, trainingCostMonthly: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-400 font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Annual Air Ticket</label>
                    <input
                      type="number"
                      value={formState.annualAirTicketCost !== undefined ? formState.annualAirTicketCost : 1200}
                      onChange={e => setFormState({ ...formState, annualAirTicketCost: Number(e.target.value) })}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white font-mono focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>
              </div>

              {/* Section 5: Notes */}
              <div>
                <label className="block text-slate-400 mb-1">Notes / Tender Proposal Remarks</label>
                <input
                  type="text"
                  placeholder="e.g. Rate valid for 12 months, client reimburses PPE on site..."
                  value={formState.notes || ''}
                  onChange={e => setFormState({ ...formState, notes: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-amber-500"
                />
              </div>

              {/* Modal Footer */}
              <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-6 py-2 text-slate-950 font-bold rounded-xl shadow-lg transition ${
                    isIntl ? 'bg-indigo-400 hover:bg-indigo-300' : 'bg-emerald-400 hover:bg-emerald-300'
                  }`}
                >
                  {editingPosition ? 'Save Position Changes' : 'Add Position to Project Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showResetConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <h3 className="text-sm font-bold text-white">Reset Draft CTC Template?</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Reset this <strong className="text-white">{isIntl ? 'International' : 'Local'}</strong> Draft CTC Report to standard Qatar project templates? Any unsaved edits will be replaced.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowResetConfirm(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmResetToDefaults}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-xl text-xs font-bold shadow"
              >
                Reset Template
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
