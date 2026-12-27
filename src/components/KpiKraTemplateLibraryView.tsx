import React, { useState, useMemo } from 'react';
import { 
  KpiKraTemplate, 
  Employee, 
  AppraisalCycle, 
  StrategicPillar, 
  KRAGroup, 
  KPIItem 
} from '../types';
import { 
  BookOpen, 
  Search, 
  UserCheck, 
  Wrench, 
  Layers, 
  CheckCircle2, 
  ChevronDown, 
  ChevronUp, 
  Sparkles, 
  Plus, 
  FileText, 
  Printer, 
  ShieldCheck, 
  Target, 
  Clock, 
  Check, 
  X, 
  Filter,
  BarChart2,
  Building2
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { getCompanyShortName } from '../utils/companyBrandSync';

interface KpiKraTemplateLibraryViewProps {
  templates: KpiKraTemplate[];
  employees: Employee[];
  onAssignTemplate: (templateId: string, employeeId: string, cycle: AppraisalCycle) => void;
  onLoadInBuilder: (template: KpiKraTemplate) => void;
  onAddNewTemplate: (template: Omit<KpiKraTemplate, 'id'>) => void;
}

export const KpiKraTemplateLibraryView: React.FC<KpiKraTemplateLibraryViewProps> = ({
  templates,
  employees,
  onAssignTemplate,
  onLoadInBuilder,
  onAddNewTemplate
}) => {
  const { company } = useHR();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState<string>('All');
  const [selectedPillar, setSelectedPillar] = useState<string>('All');
  const [expandedTemplateIds, setExpandedTemplateIds] = useState<Record<string, boolean>>({});
  
  // Assignment Modal
  const [assignModalTemplate, setAssignModalTemplate] = useState<KpiKraTemplate | null>(null);
  const [targetEmployeeId, setTargetEmployeeId] = useState('');
  const [targetCycle, setTargetCycle] = useState<AppraisalCycle>('Annual 2026');
  const [employeeSearch, setEmployeeSearch] = useState('');

  // Standard Scorecard Preview Modal
  const [previewTemplate, setPreviewTemplate] = useState<KpiKraTemplate | null>(null);

  // New Template Modal
  const [showNewTemplateModal, setShowNewTemplateModal] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDepartment, setNewDepartment] = useState('Operations Division');
  const [newDesignation, setNewDesignation] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newPillar, setNewPillar] = useState<StrategicPillar>('Operational Excellence & Site Safety');

  // Extract unique departments from templates and company
  const departments = useMemo(() => {
    const set = new Set<string>();
    templates.forEach(t => {
      if (t.department) set.add(t.department);
    });
    return ['All', ...Array.from(set)];
  }, [templates]);

  const toggleExpand = (id: string) => {
    setExpandedTemplateIds(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  // Filter templates
  const filteredTemplates = useMemo(() => {
    return templates.filter(t => {
      const matchesDept = selectedDepartment === 'All' || t.department === selectedDepartment;
      const matchesPillar = selectedPillar === 'All' || t.strategicPillar === selectedPillar || t.kras.some(k => k.strategicPillar === selectedPillar);
      
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch = !q || (
        t.title.toLowerCase().includes(q) ||
        t.targetDesignation.toLowerCase().includes(q) ||
        t.department.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.kras.some(k => 
          k.title.toLowerCase().includes(q) || 
          k.kpis.some(kp => kp.title.toLowerCase().includes(q))
        )
      );

      return matchesDept && matchesPillar && matchesSearch;
    });
  }, [templates, selectedDepartment, selectedPillar, searchQuery]);

  // Filtered employees for assignment modal
  const filteredEmployees = useMemo(() => {
    if (!employeeSearch.trim()) return employees;
    const q = employeeSearch.toLowerCase();
    return employees.filter(e => 
      e.name.toLowerCase().includes(q) || 
      e.empNo.toLowerCase().includes(q) || 
      e.designation.toLowerCase().includes(q) ||
      e.department.toLowerCase().includes(q) ||
      e.qid.includes(q)
    );
  }, [employees, employeeSearch]);

  const totalKpisCount = useMemo(() => {
    return templates.reduce((sum, t) => sum + t.kras.reduce((kSum, k) => kSum + k.kpis.length, 0), 0);
  }, [templates]);

  const totalKrasCount = useMemo(() => {
    return templates.reduce((sum, t) => sum + t.kras.length, 0);
  }, [templates]);

  const handleCreateTemplateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newDesignation.trim()) return;

    onAddNewTemplate({
      title: newTitle.trim(),
      department: newDepartment,
      targetDesignation: newDesignation.trim(),
      description: newDescription.trim() || `Standard operational goal matrix for ${newDesignation}`,
      strategicPillar: newPillar,
      kras: [
        {
          title: 'Core Operational Performance & Milestone Delivery',
          description: 'Key deliverables and day to day operational excellence in assigned duties.',
          weightagePercent: 50,
          strategicPillar: newPillar,
          kpis: [
            {
              title: 'Primary Role Milestone Adherence',
              description: 'Deliver core duties and milestone deliverables per target SLA.',
              targetValue: 95,
              unit: '%',
              weightagePercent: 50,
              measurementFrequency: 'Monthly',
              smartSpecificObjective: `Deliver 95%+ of core deliverables for ${newDesignation}`,
              smartMeasurableSource: 'Operational DPR & Manager Audit Log',
              smartAchievableFeasibility: 'Standard Target',
              smartStrategicPillar: newPillar,
              smartDeadline: '2026-12-31'
            },
            {
              title: 'Work Quality & Zero Non-Conformance Rate',
              description: 'Maintain strict adherence to quality and project specifications.',
              targetValue: 98,
              unit: '%',
              weightagePercent: 50,
              measurementFrequency: 'Monthly',
              smartSpecificObjective: 'Achieve 98%+ quality pass rate with zero non-conformances',
              smartMeasurableSource: 'QA/QC Inspection Checklists',
              smartAchievableFeasibility: 'Standard Target',
              smartStrategicPillar: newPillar,
              smartDeadline: '2026-12-31'
            }
          ]
        },
        {
          title: 'Safety, HSE & Regulatory Compliance',
          description: 'Strict adherence to Qatar statutory regulations, zero accidents, and workplace safety.',
          weightagePercent: 50,
          strategicPillar: 'Operational Excellence & Site Safety',
          kpis: [
            {
              title: 'Mandatory PPE & Safety Protocol Compliance',
              description: '100% compliance with corporate and site safety guidelines.',
              targetValue: 100,
              unit: '%',
              weightagePercent: 100,
              measurementFrequency: 'Monthly',
              smartSpecificObjective: 'Maintain 100% daily PPE compliance and zero safety violations',
              smartMeasurableSource: 'Monthly HSE Audit & Walkthrough Registers',
              smartAchievableFeasibility: 'Standard Target',
              smartStrategicPillar: 'Operational Excellence & Site Safety',
              smartDeadline: '2026-12-31'
            }
          ]
        }
      ]
    });

    setShowNewTemplateModal(false);
    setNewTitle('');
    setNewDesignation('');
    setNewDescription('');
  };

  return (
    <div className="space-y-5">
      {/* HEADER & SUMMARY BENCHMARKS */}
      <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center space-x-2.5">
              <div className="p-2 bg-amber-500/10 text-amber-400 rounded-xl border border-amber-500/20">
                <BookOpen className="w-5 h-5" />
              </div>
              <h2 className="text-base font-bold text-white tracking-tight">
                Departmental KPI & KRA Template Library
              </h2>
            </div>
            <p className="text-xs text-slate-400 max-w-2xl leading-relaxed">
              Standardized goal frameworks for Qatar construction, engineering, finance, administration, and executive positions with pre-audited 5-dimensional SMART formulations.
            </p>
          </div>

          <div className="flex items-center space-x-2.5 shrink-0">
            <button
              onClick={() => setShowNewTemplateModal(true)}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs rounded-xl transition flex items-center space-x-1.5"
            >
              <Plus className="w-4 h-4 text-amber-400" />
              <span>Create Template</span>
            </button>
          </div>
        </div>

        {/* METRICS ROW */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-800/80">
          <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/60 flex items-center space-x-3">
            <div className="p-2 bg-amber-500/10 text-amber-400 rounded-lg">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <div className="text-base font-bold text-white font-mono">{templates.length}</div>
              <div className="text-[11px] text-slate-400 font-medium">Standard Role Templates</div>
            </div>
          </div>

          <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/60 flex items-center space-x-3">
            <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-lg">
              <Building2 className="w-4 h-4" />
            </div>
            <div>
              <div className="text-base font-bold text-white font-mono">{departments.length - 1}</div>
              <div className="text-[11px] text-slate-400 font-medium">Departments Covered</div>
            </div>
          </div>

          <div className="bg-slate-950/60 p-3 rounded-xl border border-slate-800/60 flex items-center space-x-3">
            <div className="p-2 bg-sky-500/10 text-sky-400 rounded-lg">
              <Target className="w-4 h-4" />
            </div>
            <div>
              <div className="text-base font-bold text-white font-mono">{totalKpisCount}</div>
              <div className="text-[11px] text-slate-400 font-medium">Standard Role KPIs</div>
            </div>
          </div>
        </div>
      </div>

      {/* FILTER CONTROLS & DEPARTMENT TABS */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        {/* Search & Secondary Filter */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search templates by role, title, department, or specific KPI keyword..."
              className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500 transition"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center space-x-2 shrink-0">
            <span className="text-[11px] text-slate-400 flex items-center gap-1 font-medium">
              <Filter className="w-3.5 h-3.5 text-slate-500" />
              Strategic Pillar:
            </span>
            <select
              value={selectedPillar}
              onChange={e => setSelectedPillar(e.target.value)}
              className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
            >
              <option value="All">All Strategic Pillars</option>
              <option value="Operational Excellence & Site Safety">Operational Excellence & Site Safety</option>
              <option value="Financial Sustainability & Profitability">Financial Sustainability & Profitability</option>
              <option value="Customer Satisfaction & Client Trust">Customer Satisfaction & Client Trust</option>
              <option value="Corporate Governance & Risk Compliance">Corporate Governance & Risk Compliance</option>
              <option value="Human Capital Development & Talent">Human Capital Development & Talent</option>
              <option value="Strategic Expansion & Market Leadership">Strategic Expansion & Market Leadership</option>
            </select>
          </div>
        </div>

        {/* Department Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-thin scrollbar-thumb-slate-800 scrollbar-track-transparent w-full min-w-0 flex-nowrap">
          {departments.map(dept => (
            <button
              key={dept}
              onClick={() => setSelectedDepartment(dept)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer flex items-center ${
                selectedDepartment === dept
                  ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/10 font-bold'
                  : 'bg-slate-950 text-slate-400 hover:text-slate-200 hover:bg-slate-800 border border-slate-800/80'
              }`}
            >
              <span className="shrink-0">{dept === 'All' ? 'All Departments' : dept}</span>
              <span className={`ml-1.5 text-[10px] px-2 py-0.5 rounded-full shrink-0 font-mono ${
                selectedDepartment === dept ? 'bg-slate-950/20 text-slate-950 font-bold' : 'bg-slate-800 text-slate-400'
              }`}>
                {dept === 'All' ? templates.length : templates.filter(t => t.department === dept).length}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* TEMPLATE CARDS GRID */}
      {filteredTemplates.length === 0 ? (
        <div className="bg-slate-900/60 border border-slate-800 rounded-2xl p-12 text-center space-y-3">
          <BookOpen className="w-8 h-8 text-slate-600 mx-auto" />
          <h3 className="text-sm font-bold text-slate-300">No Goal Templates Found</h3>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            No role templates match "{searchQuery}" in {selectedDepartment}. Try adjusting your search query or department filter.
          </p>
          <button
            onClick={() => {
              setSearchQuery('');
              setSelectedDepartment('All');
              setSelectedPillar('All');
            }}
            className="px-3.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-amber-400 rounded-xl transition"
          >
            Clear All Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredTemplates.map(tpl => {
            const isExpanded = Boolean(expandedTemplateIds[tpl.id]);
            const totalTemplateKpis = tpl.kras.reduce((sum, k) => sum + k.kpis.length, 0);
            const totalWeight = tpl.kras.reduce((sum, k) => sum + k.weightagePercent, 0);

            return (
              <div 
                key={tpl.id}
                className="bg-slate-900 border border-slate-800 hover:border-slate-700/80 rounded-2xl p-5 space-y-4 flex flex-col justify-between transition-colors shadow-sm"
              >
                <div className="space-y-3.5">
                  {/* Top Bar */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center space-x-2">
                      <span className="text-[11px] font-mono font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-lg border border-amber-500/20">
                        {tpl.id}
                      </span>
                      <span className="text-xs font-semibold text-slate-300 bg-slate-800 px-2.5 py-0.5 rounded-full">
                        {tpl.department}
                      </span>
                    </div>

                    <div className="flex items-center space-x-1.5">
                      <span className="text-[10px] font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3" />
                        Standard Template
                      </span>
                    </div>
                  </div>

                  {/* Title & Target Role */}
                  <div>
                    <h3 className="text-base font-bold text-white leading-snug">
                      {tpl.title}
                    </h3>
                    <div className="text-xs font-semibold text-amber-400/90 flex items-center gap-1.5 mt-0.5">
                      <Target className="w-3.5 h-3.5 text-amber-500" />
                      <span>Target Role: {tpl.targetDesignation}</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                      {tpl.description}
                    </p>
                  </div>

                  {/* KRA / KPI Preview Accordion */}
                  <div className="space-y-2 pt-2 border-t border-slate-800">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                      <span>Standard KRAs ({tpl.kras.length}) & Key Indicators:</span>
                      <button
                        onClick={() => toggleExpand(tpl.id)}
                        className="text-[11px] text-amber-400 hover:text-amber-300 flex items-center gap-1 font-semibold transition"
                      >
                        <span>{isExpanded ? 'Collapse Details' : 'View Full Indicators'}</span>
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>

                    {/* KRA Cards */}
                    <div className="space-y-2">
                      {tpl.kras.map((kra, kIdx) => (
                        <div 
                          key={kIdx} 
                          className="bg-slate-950/70 p-3 rounded-xl border border-slate-800/80 text-xs space-y-2"
                        >
                          <div className="flex items-center justify-between">
                            <div className="font-bold text-slate-200 flex items-center gap-2">
                              <span className="w-5 h-5 rounded-full bg-slate-800 text-slate-400 font-mono text-[10px] flex items-center justify-center">
                                {kIdx + 1}
                              </span>
                              <span>{kra.title}</span>
                            </div>
                            <span className="text-amber-400 font-mono text-[11px] font-semibold bg-amber-500/10 px-2 py-0.5 rounded">
                              Weight: {kra.weightagePercent}%
                            </span>
                          </div>
                          
                          <p className="text-[11px] text-slate-400 leading-normal pl-7">
                            {kra.description}
                          </p>

                          {/* Render KPIs */}
                          {isExpanded ? (
                            <div className="space-y-2 pt-2 border-t border-slate-800/60 pl-7">
                              {kra.kpis.map((kpi, kpIdx) => (
                                <div 
                                  key={kpIdx} 
                                  className="bg-slate-900 p-2.5 rounded-lg border border-slate-800 text-xs space-y-1.5"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <span className="font-semibold text-slate-200 text-xs">
                                      {kpi.title}
                                    </span>
                                    <span className="text-[10px] font-mono text-emerald-400 font-bold bg-emerald-500/10 px-1.5 py-0.5 rounded shrink-0">
                                      Target: {kpi.targetValue} {kpi.unit} ({kpi.weightagePercent}%)
                                    </span>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] text-slate-400">
                                    <span className="bg-slate-950 px-2 py-0.5 rounded border border-slate-800 text-slate-300">
                                      Cadence: {kpi.measurementFrequency || 'Monthly'}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div className="flex flex-wrap gap-1 pl-7 pt-1">
                              {kra.kpis.map((kpi, kpIdx) => (
                                <span 
                                  key={kpIdx} 
                                  className="text-[10px] bg-slate-900 border border-slate-800/80 text-slate-300 px-2 py-0.5 rounded"
                                >
                                  • {kpi.title} ({kpi.targetValue} {kpi.unit})
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Footer Controls */}
                <div className="pt-3.5 border-t border-slate-800 flex items-center justify-between gap-3">
                  <div className="flex items-center space-x-2 text-[11px] text-slate-400">
                    <span>{tpl.kras.length} KRAs • {totalTemplateKpis} KPIs</span>
                    <span>•</span>
                    <span className="text-emerald-400 font-mono font-bold">{totalWeight}% Weight</span>
                  </div>

                  <div className="flex items-center space-x-2 shrink-0">
                    <button
                      onClick={() => setPreviewTemplate(tpl)}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl transition flex items-center space-x-1"
                      title="View Official Role Matrix Sheet"
                    >
                      <FileText className="w-3.5 h-3.5 text-slate-400" />
                      <span>Role Sheet</span>
                    </button>

                    <button
                      onClick={() => onLoadInBuilder(tpl)}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-400 border border-amber-500/20 text-xs font-semibold rounded-xl transition flex items-center space-x-1"
                      title="Customize Weights and Targets in Matrix Builder"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      <span>Customize</span>
                    </button>

                    <button
                      onClick={() => {
                        setAssignModalTemplate(tpl);
                        setTargetEmployeeId('');
                        setEmployeeSearch('');
                      }}
                      className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl transition shadow-md shadow-amber-500/10 flex items-center space-x-1.5"
                    >
                      <UserCheck className="w-3.5 h-3.5" />
                      <span>Assign to Staff</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ASSIGN TEMPLATE TO EMPLOYEE MODAL (STRICTLY FROM DIRECTORY) */}
      {assignModalTemplate && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center space-x-2">
                <div className="p-1.5 bg-amber-500/10 text-amber-400 rounded-lg">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Assign Role Template to Employee
                  </h3>
                  <p className="text-xs text-slate-400">
                    Directory Employee Verification & Appraisal Initialization
                  </p>
                </div>
              </div>

              <button 
                onClick={() => setAssignModalTemplate(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Template Quick Summary */}
            <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-amber-400 font-bold text-sm">{assignModalTemplate.title}</span>
                <span className="text-slate-400 font-mono text-[10px] bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                  {assignModalTemplate.id}
                </span>
              </div>
              <p className="text-slate-400">{assignModalTemplate.description}</p>
              <div className="text-slate-500 font-mono text-[11px] pt-1 border-t border-slate-800/60 flex items-center justify-between">
                <span>Target Designation: {assignModalTemplate.targetDesignation}</span>
                <span className="text-amber-400">{assignModalTemplate.kras.length} KRAs • {assignModalTemplate.kras.reduce((s, k) => s + k.kpis.length, 0)} SMART KPIs</span>
              </div>
            </div>

            {/* Form Fields */}
            <div className="space-y-3.5">
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                  Select Employee from Active Directory ({employees.length} Directory Records) *
                </label>
                
                {/* Search in dropdown */}
                <div className="relative mb-2">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={employeeSearch}
                    onChange={e => setEmployeeSearch(e.target.value)}
                    placeholder="Quick search employee by name, ID (#), designation, or QID..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <select
                  value={targetEmployeeId}
                  onChange={e => setTargetEmployeeId(e.target.value)}
                  size={5}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2 text-xs text-slate-200 focus:outline-none focus:border-amber-500 scrollbar-thin"
                >
                  {filteredEmployees.map(emp => (
                    <option key={emp.id} value={emp.id} className="p-1.5 hover:bg-amber-500/10 cursor-pointer rounded">
                      {emp.name} (#{emp.empNo}) — {emp.designation} [{emp.department}] (QID: {emp.qid})
                    </option>
                  ))}
                </select>

                {targetEmployeeId && (
                  <div className="mt-2 p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-xs flex items-center justify-between text-emerald-300">
                    {(() => {
                      const emp = employees.find(e => e.id === targetEmployeeId);
                      if (!emp) return null;
                      return (
                        <>
                          <div>
                            <strong>Selected:</strong> {emp.name} (#{emp.empNo})
                            <div className="text-[11px] text-emerald-400/80">{emp.designation} • {emp.department} • Project: {emp.project}</div>
                          </div>
                          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        </>
                      );
                    })()}
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">
                  Appraisal Evaluation Cycle *
                </label>
                <select
                  value={targetCycle}
                  onChange={e => setTargetCycle(e.target.value as AppraisalCycle)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                >
                  <option value="Annual 2026">Annual 2026</option>
                  <option value="H1 2026 (Mid-Year)">H1 2026 (Mid-Year)</option>
                  <option value="H2 2026">H2 2026</option>
                  <option value="Q1 2026">Q1 2026</option>
                  <option value="Q2 2026">Q2 2026</option>
                  <option value="Q3 2026">Q3 2026</option>
                  <option value="Q4 2026">Q4 2026</option>
                  <option value="Probation Review">Probation Review</option>
                </select>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="flex items-center justify-end space-x-2 pt-4 border-t border-slate-800">
              <button
                onClick={() => setAssignModalTemplate(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 rounded-xl transition"
              >
                Cancel
              </button>

              <button
                disabled={!targetEmployeeId}
                onClick={() => {
                  if (!targetEmployeeId) return;
                  onAssignTemplate(assignModalTemplate.id, targetEmployeeId, targetCycle);
                  setAssignModalTemplate(null);
                }}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold text-xs rounded-xl transition shadow-lg shadow-amber-500/20 flex items-center space-x-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Initialize & Open Scorecard</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OFFICIAL ROLE SPECIFICATION PREVIEW MODAL */}
      {previewTemplate && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl animate-in fade-in zoom-in duration-150">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="p-2 bg-amber-500/10 text-amber-400 rounded-xl">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Standard Job Scorecard Specification
                  </h3>
                  <p className="text-xs text-slate-400">
                    {getCompanyShortName(company?.name)} HR Department Goal Formulation &amp; Audit Standard
                  </p>
                </div>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  onClick={() => window.print()}
                  className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold rounded-xl transition flex items-center space-x-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print Sheet</span>
                </button>
                <button
                  onClick={() => setPreviewTemplate(null)}
                  className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-6 scrollbar-thin text-xs text-slate-200">
              <div className="bg-slate-950 p-4 rounded-xl border border-slate-800 grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div>
                  <div className="text-[10px] text-slate-500 uppercase font-semibold">Template ID</div>
                  <div className="font-mono font-bold text-amber-400 mt-0.5">{previewTemplate.id}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 uppercase font-semibold">Department</div>
                  <div className="font-bold text-white mt-0.5">{previewTemplate.department}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 uppercase font-semibold">Target Designation</div>
                  <div className="font-bold text-white mt-0.5">{previewTemplate.targetDesignation}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 uppercase font-semibold">SMART Compliance</div>
                  <div className="font-bold text-emerald-400 mt-0.5">100% Certified</div>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-sm text-white mb-1">Role Matrix Overview</h4>
                <p className="text-slate-400 leading-relaxed">{previewTemplate.description}</p>
              </div>

              <div className="space-y-4">
                <h4 className="font-bold text-sm text-white flex items-center justify-between">
                  <span>Structured Key Result Areas & Measurable KPIs</span>
                  <span className="text-amber-400 font-mono text-xs">Total Weightage: 100%</span>
                </h4>

                {previewTemplate.kras.map((kra, kIdx) => (
                  <div key={kIdx} className="bg-slate-950 p-4 rounded-xl border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b border-slate-800/80">
                      <div className="font-bold text-slate-100 text-sm">
                        KRA {kIdx + 1}: {kra.title}
                      </div>
                      <span className="bg-amber-500/10 text-amber-400 px-2.5 py-0.5 rounded font-mono font-bold text-xs">
                        Weight: {kra.weightagePercent}%
                      </span>
                    </div>

                    <p className="text-slate-400 text-xs">{kra.description}</p>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-900/80 text-slate-400 border-b border-slate-800">
                            <th className="p-2 font-semibold">KPI / Metric Objective</th>
                            <th className="p-2 font-semibold">Target</th>
                            <th className="p-2 font-semibold">Cadence</th>
                            <th className="p-2 font-semibold">Weight</th>
                            <th className="p-2 font-semibold">Audit Proof Source</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {kra.kpis.map((kpi, kpIdx) => (
                            <tr key={kpIdx} className="hover:bg-slate-900/40">
                              <td className="p-2 font-medium text-slate-200">
                                <div>{kpi.title}</div>
                                {kpi.smartSpecificObjective && (
                                  <div className="text-[10px] text-slate-400 mt-0.5">{kpi.smartSpecificObjective}</div>
                                )}
                              </td>
                              <td className="p-2 font-mono text-emerald-400 font-semibold whitespace-nowrap">
                                {kpi.targetValue} {kpi.unit}
                              </td>
                              <td className="p-2 text-slate-400 whitespace-nowrap">
                                {kpi.measurementFrequency || 'Monthly'}
                              </td>
                              <td className="p-2 font-mono text-amber-400 font-semibold whitespace-nowrap">
                                {kpi.weightagePercent}%
                              </td>
                              <td className="p-2 text-slate-400 text-[11px]">
                                {kpi.smartMeasurableSource || 'Approved System DPR'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-800 flex items-center justify-end space-x-2 bg-slate-950/40 rounded-b-2xl">
              <button
                onClick={() => setPreviewTemplate(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 rounded-xl transition"
              >
                Close
              </button>
              <button
                onClick={() => {
                  const t = previewTemplate;
                  setPreviewTemplate(null);
                  setAssignModalTemplate(t);
                }}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl transition flex items-center space-x-1"
              >
                <UserCheck className="w-4 h-4" />
                <span>Assign to Staff</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CREATE NEW DEPARTMENT TEMPLATE MODAL */}
      {showNewTemplateModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Plus className="w-5 h-5 text-amber-400" />
                Register New Role Goal Template
              </h3>
              <button 
                onClick={() => setShowNewTemplateModal(false)}
                className="text-slate-400 hover:text-white p-1"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateTemplateSubmit} className="space-y-3.5">
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">
                  Template Title *
                </label>
                <input
                  type="text"
                  required
                  value={newTitle}
                  onChange={e => setNewTitle(e.target.value)}
                  placeholder="e.g. Scaffolding Inspection & Rigging Operations"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Department *
                  </label>
                  <select
                    value={newDepartment}
                    onChange={e => setNewDepartment(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                  >
                    <option value="Operations Division">Operations Division</option>
                    <option value="Lusail Site Operations">Lusail Site Operations</option>
                    <option value="West Bay Site Operations">West Bay Site Operations</option>
                    <option value="Finance & Payroll">Finance & Payroll</option>
                    <option value="HR & General Admin">HR & General Admin</option>
                    <option value="Executive Management">Executive Management</option>
                    <option value="Quality & Safety">Quality & Safety</option>
                    <option value="Procurement & Logistics">Procurement & Logistics</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-300 block mb-1">
                    Target Role Designation *
                  </label>
                  <input
                    type="text"
                    required
                    value={newDesignation}
                    onChange={e => setNewDesignation(e.target.value)}
                    placeholder="e.g. SCAFFOLDING SUPERVISOR"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">
                  Primary Strategic Corporate Pillar *
                </label>
                <select
                  value={newPillar}
                  onChange={e => setNewPillar(e.target.value as StrategicPillar)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                >
                  <option value="Operational Excellence & Site Safety">Operational Excellence & Site Safety</option>
                  <option value="Financial Sustainability & Profitability">Financial Sustainability & Profitability</option>
                  <option value="Customer Satisfaction & Client Trust">Customer Satisfaction & Client Trust</option>
                  <option value="Corporate Governance & Risk Compliance">Corporate Governance & Risk Compliance</option>
                  <option value="Human Capital Development & Talent">Human Capital Development & Talent</option>
                  <option value="Strategic Expansion & Market Leadership">Strategic Expansion & Market Leadership</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1">
                  Template Role Description
                </label>
                <textarea
                  rows={3}
                  value={newDescription}
                  onChange={e => setNewDescription(e.target.value)}
                  placeholder="Outline key accountabilities, core deliverables, and performance scope..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-2.5 text-xs text-slate-200 focus:outline-none focus:border-amber-500"
                />
              </div>

              <div className="flex items-center justify-end space-x-2 pt-4 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowNewTemplateModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 rounded-xl transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl transition shadow-lg shadow-amber-500/20 flex items-center space-x-1"
                >
                  <Plus className="w-4 h-4" />
                  <span>Save Template to Library</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
