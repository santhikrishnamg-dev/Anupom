import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Check,
  Columns,
  Download,
  Filter,
  FolderOpen,
  Layers,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Save,
  Search,
  Trash2,
} from 'lucide-react';
import { CompanyDepartment, CompanyProfile } from '../../types';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import {
  applyCustomReportQuery,
  buildCustomDatasetRows,
  CUSTOM_REPORT_DATASETS,
  CustomFilterRule,
  CustomReportDatasetId,
  CustomReportDomain,
  CustomReportRow,
  deleteCustomReportTemplate,
  exportCustomReportToCsv,
  exportCustomReportToExcel,
  exportCustomReportToPdf,
  FilterOperator,
  formatCustomCell,
  loadSavedCustomReportTemplates,
  printCustomReport,
  saveCustomReportTemplate,
  SavedCustomReportTemplate,
} from '../../services/reports/customReportBuilderService';
import {
  LiveAccountingReportingSnapshot,
  LiveHRReportingSnapshot,
  REPORT_MONTH_NAMES,
} from '../../services/reports/misAndCustomReportService';
import { ExcelDownloadIcon, PdfDownloadIcon } from '../FileDownloadIcons';

interface CustomReportBuilderTabProps {
  company: CompanyProfile;
  departments: CompanyDepartment[];
  hrSnapshot: LiveHRReportingSnapshot;
  accSnapshot: LiveAccountingReportingSnapshot;
  canViewFinancial: boolean;
  canAccessAccounting: boolean;
  actorName: string;
  initialDatasetId?: CustomReportDatasetId;
  onRefreshSync: () => Promise<void>;
  isSyncing: boolean;
}

const DOMAIN_OPTIONS: Array<{ id: CustomReportDomain | 'All'; label: string }> = [
  { id: 'All', label: 'All Modules' },
  { id: 'HR', label: 'HR & Payroll' },
  { id: 'Accounting', label: 'Accounts & GL' },
  { id: 'Operations', label: 'Projects, Procurement & Fleet' },
];

const OPERATOR_LABELS: Record<FilterOperator, string> = {
  contains: 'Contains',
  equals: 'Equals',
  not_equals: 'Not Equal',
  gt: 'Greater Than (>)',
  gte: 'Greater or Equal (>=)',
  lt: 'Less Than (<)',
  lte: 'Less or Equal (<=)',
};

export const CustomReportBuilderTab: React.FC<CustomReportBuilderTabProps> = ({
  company,
  departments,
  hrSnapshot,
  accSnapshot,
  canViewFinancial,
  canAccessAccounting,
  actorName,
  initialDatasetId,
  onRefreshSync,
  isSyncing,
}) => {
  const todayISO = getQatarTodayISO();
  const defaultMonthKey = todayISO.slice(0, 7);

  const availableDatasets = useMemo(() => {
    return CUSTOM_REPORT_DATASETS.filter(ds => {
      if (ds.salaryRestricted && !canViewFinancial) return false;
      if (ds.domain === 'Accounting' && !canAccessAccounting && !canViewFinancial) return false;
      return true;
    });
  }, [canViewFinancial, canAccessAccounting]);

  const [domainFilter, setDomainFilter] = useState<CustomReportDomain | 'All'>('All');
  const [datasetId, setDatasetId] = useState<CustomReportDatasetId>(
    () => initialDatasetId || availableDatasets[0]?.id || 'hr_employees'
  );

  useEffect(() => {
    if (initialDatasetId && availableDatasets.some(d => d.id === initialDatasetId)) {
      setDatasetId(initialDatasetId);
      const target = availableDatasets.find(d => d.id === initialDatasetId);
      if (target) setDomainFilter(target.domain);
    }
  }, [initialDatasetId, availableDatasets]);

  const activeDataset = useMemo(
    () => availableDatasets.find(d => d.id === datasetId) || availableDatasets[0] || CUSTOM_REPORT_DATASETS[0],
    [availableDatasets, datasetId]
  );

  const visibleDatasetColumns = useMemo(
    () => activeDataset.columns.filter(c => !c.salaryRestricted || canViewFinancial),
    [activeDataset, canViewFinancial]
  );

  const [selectedColumnKeys, setSelectedColumnKeys] = useState<string[]>(() =>
    visibleDatasetColumns.filter(c => c.defaultSelected).map(c => c.key)
  );
  const [columnSearch, setColumnSearch] = useState('');
  const [showColumnDrawer, setShowColumnDrawer] = useState(true);

  const [monthKey, setMonthKey] = useState<string>(defaultMonthKey);
  const [departmentFilter, setDepartmentFilter] = useState<string>('All');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filters, setFilters] = useState<CustomFilterRule[]>([]);
  const [groupByKey, setGroupByKey] = useState<string>('');
  const [sortByKey, setSortByKey] = useState<string>('');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

  const [reportTitle, setReportTitle] = useState<string>(() => activeDataset.label);
  const [templates, setTemplates] = useState<SavedCustomReportTemplate[]>([]);
  const [templateNameInput, setTemplateNameInput] = useState('');
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    loadSavedCustomReportTemplates().then(setTemplates);
  }, []);

  // Reset columns & filters cleanly when switching dataset manually
  const handleSelectDataset = (nextId: CustomReportDatasetId) => {
    const nextDs = availableDatasets.find(d => d.id === nextId);
    if (!nextDs) return;
    setDatasetId(nextId);
    const cols = nextDs.columns.filter(c => !c.salaryRestricted || canViewFinancial);
    setSelectedColumnKeys(cols.filter(c => c.defaultSelected).map(c => c.key));
    setFilters([]);
    setGroupByKey('');
    setSortByKey('');
    setSearchQuery('');
    setReportTitle(nextDs.label);
  };

  // Sync columns if dataset changes externally via initialDatasetId
  useEffect(() => {
    const validKeys = new Set(visibleDatasetColumns.map(c => c.key));
    setSelectedColumnKeys(prev => {
      const kept = prev.filter(k => validKeys.has(k));
      if (kept.length > 0) return kept;
      return visibleDatasetColumns.filter(c => c.defaultSelected).map(c => c.key);
    });
    setReportTitle(activeDataset.label);
  }, [activeDataset.id, activeDataset.label, visibleDatasetColumns]);

  const rawRows = useMemo(
    () =>
      buildCustomDatasetRows({
        datasetId: activeDataset.id,
        hr: hrSnapshot,
        acc: accSnapshot,
        canViewFinancial,
        monthKey,
      }),
    [activeDataset.id, hrSnapshot, accSnapshot, canViewFinancial, monthKey]
  );

  const queryResult = useMemo(
    () =>
      applyCustomReportQuery({
        dataset: activeDataset,
        rawRows,
        selectedColumnKeys,
        filters,
        departmentFilter,
        fromDate,
        toDate,
        searchQuery,
        sortByKey,
        sortDirection,
      }),
    [
      activeDataset,
      rawRows,
      selectedColumnKeys,
      filters,
      departmentFilter,
      fromDate,
      toDate,
      searchQuery,
      sortByKey,
      sortDirection,
    ]
  );

  const groupedSections = useMemo(() => {
    if (!groupByKey) return null;
    const map = new Map<string, CustomReportRow[]>();
    queryResult.rows.forEach(r => {
      const gVal = String(r[groupByKey] ?? 'Unspecified') || 'Unspecified';
      if (!map.has(gVal)) map.set(gVal, []);
      map.get(gVal)!.push(r);
    });
    return Array.from(map.entries()).map(([groupLabel, groupRows]) => {
      const subtotals: Record<string, number> = {};
      queryResult.columns.forEach(col => {
        if (col.aggregatable) {
          subtotals[col.key] = roundQAR(
            groupRows.reduce((s, r) => s + (typeof r[col.key] === 'number' ? Number(r[col.key]) : 0), 0)
          );
        }
      });
      return { groupLabel, groupRows, subtotals };
    });
  }, [groupByKey, queryResult]);

  const subtitle = useMemo(() => {
    const parts = [`Dataset: ${activeDataset.label}`, `Month: ${monthKey}`];
    if (departmentFilter !== 'All') parts.push(`Dept: ${departmentFilter}`);
    if (fromDate || toDate) parts.push(`Date: ${fromDate || 'Start'} to ${toDate || 'End'}`);
    if (filters.length > 0) parts.push(`${filters.length} custom filter(s)`);
    return parts.join(' · ');
  }, [activeDataset.label, monthKey, departmentFilter, fromDate, toDate, filters.length]);

  const toggleColumn = (key: string) => {
    setSelectedColumnKeys(prev =>
      prev.includes(key)
        ? prev.length > 1
          ? prev.filter(k => k !== key)
          : prev
        : [...prev, key]
    );
  };

  const moveColumn = (key: string, dir: -1 | 1) => {
    setSelectedColumnKeys(prev => {
      const idx = prev.indexOf(key);
      if (idx < 0) return prev;
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const addFilterRule = () => {
    const firstCol = visibleDatasetColumns[0]?.key || '';
    setFilters(prev => [
      ...prev,
      { id: `flt_${Date.now()}_${prev.length}`, columnKey: firstCol, operator: 'contains', value: '' },
    ]);
  };

  const updateFilterRule = (id: string, patch: Partial<CustomFilterRule>) => {
    setFilters(prev => prev.map(r => (r.id === id ? { ...r, ...patch } : r)));
  };

  const removeFilterRule = (id: string) => {
    setFilters(prev => prev.filter(r => r.id !== id));
  };

  const handleSaveTemplate = async () => {
    const cleanName = templateNameInput.trim() || `${activeDataset.label} (${monthKey})`;
    const tpl: SavedCustomReportTemplate = {
      id: `tpl_${Date.now()}`,
      name: cleanName,
      datasetId: activeDataset.id,
      selectedColumnKeys,
      filters,
      groupByKey,
      sortByKey,
      sortDirection,
      monthKey,
      departmentFilter,
      fromDate,
      toDate,
      createdBy: actorName,
      updatedAt: new Date().toISOString(),
    };
    const next = await saveCustomReportTemplate(tpl);
    setTemplates(next);
    setTemplateNameInput('');
    setTemplateNotice(`Saved template "${cleanName}"`);
    setTimeout(() => setTemplateNotice(null), 3000);
  };

  const handleLoadTemplate = (tpl: SavedCustomReportTemplate) => {
    if (!availableDatasets.some(d => d.id === tpl.datasetId)) return;
    setDatasetId(tpl.datasetId);
    const ds = availableDatasets.find(d => d.id === tpl.datasetId);
    const allowedKeys = new Set(
      (ds?.columns || []).filter(c => !c.salaryRestricted || canViewFinancial).map(c => c.key)
    );
    const restoredCols = tpl.selectedColumnKeys.filter(k => allowedKeys.has(k));
    setSelectedColumnKeys(restoredCols.length > 0 ? restoredCols : Array.from(allowedKeys));
    setFilters(tpl.filters || []);
    setGroupByKey(tpl.groupByKey || '');
    setSortByKey(tpl.sortByKey || '');
    setSortDirection(tpl.sortDirection || 'asc');
    if (tpl.monthKey) setMonthKey(tpl.monthKey);
    setDepartmentFilter(tpl.departmentFilter || 'All');
    setFromDate(tpl.fromDate || '');
    setToDate(tpl.toDate || '');
    setReportTitle(tpl.name);
    setTemplateNotice(`Loaded "${tpl.name}"`);
    setTimeout(() => setTemplateNotice(null), 2500);
  };

  const handleDeleteTemplate = async (id: string) => {
    const next = await deleteCustomReportTemplate(id);
    setTemplates(next);
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      await exportCustomReportToExcel({
        title: reportTitle || activeDataset.label,
        subtitle,
        columns: queryResult.columns,
        rows: queryResult.rows,
        totals: queryResult.totals,
        company,
      });
    } finally {
      setExporting(false);
    }
  };

  const filteredDatasetChoices = availableDatasets.filter(
    d => domainFilter === 'All' || d.domain === domainFilter
  );

  const monthChoices = useMemo(() => {
    const y = Number(todayISO.slice(0, 4)) || 2026;
    const list: Array<{ value: string; label: string }> = [];
    for (const yr of [y + 1, y, y - 1]) {
      for (let m = 12; m >= 1; m--) {
        const mk = `${yr}-${String(m).padStart(2, '0')}`;
        list.push({ value: mk, label: `${REPORT_MONTH_NAMES[m - 1]} ${yr}` });
      }
    }
    return list;
  }, [todayISO]);

  const filteredColumnChoices = visibleDatasetColumns.filter(c =>
    c.label.toLowerCase().includes(columnSearch.trim().toLowerCase())
  );

  const aggSummaryList = queryResult.columns.filter(c => c.aggregatable && queryResult.totals[c.key] !== undefined);

  return (
    <div className="space-y-5">
      {/* Top Dataset & Domain Switcher */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white tracking-tight">
              Custom Report Builder — HR, Accounting &amp; Operations
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Select any live module dataset, choose columns, apply multi-condition filters, group totals, save templates and export.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onRefreshSync()}
              disabled={isSyncing}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-cyan-400 ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing Ledger...' : 'Refresh Live Data'}</span>
            </button>

            <button
              type="button"
              onClick={handleExportExcel}
              disabled={exporting || queryResult.rows.length === 0}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <ExcelDownloadIcon size={14} />
              <span>Excel (.xlsx)</span>
            </button>

            <button
              type="button"
              onClick={() =>
                exportCustomReportToPdf({
                  title: reportTitle || activeDataset.label,
                  subtitle,
                  columns: queryResult.columns,
                  rows: queryResult.rows,
                  totals: queryResult.totals,
                  company,
                })
              }
              disabled={queryResult.rows.length === 0}
              className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <PdfDownloadIcon size={14} />
              <span>PDF</span>
            </button>

            <button
              type="button"
              onClick={() =>
                exportCustomReportToCsv({
                  title: reportTitle || activeDataset.label,
                  columns: queryResult.columns,
                  rows: queryResult.rows,
                })
              }
              disabled={queryResult.rows.length === 0}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV</span>
            </button>

            <button
              type="button"
              onClick={() =>
                printCustomReport({
                  title: reportTitle || activeDataset.label,
                  subtitle,
                  columns: queryResult.columns,
                  rows: queryResult.rows,
                  totals: queryResult.totals,
                  company,
                })
              }
              disabled={queryResult.rows.length === 0}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>

        {/* Domain Filter & Dataset Selector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pt-2 border-t border-slate-800">
          <div className="lg:col-span-4">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Module Domain
            </label>
            <div className="flex flex-wrap gap-1.5">
              {DOMAIN_OPTIONS.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDomainFilter(opt.id)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    domainFilter === opt.id
                      ? 'bg-cyan-500 text-slate-950'
                      : 'bg-slate-950 text-slate-300 border border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Live Data Source
            </label>
            <select
              value={activeDataset.id}
              onChange={e => handleSelectDataset(e.target.value as CustomReportDatasetId)}
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-cyan-500"
            >
              {filteredDatasetChoices.map(ds => (
                <option key={ds.id} value={ds.id}>
                  [{ds.domain}] {ds.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">{activeDataset.description}</p>
          </div>

          <div className="lg:col-span-3">
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Report Header Title
            </label>
            <input
              type="text"
              value={reportTitle}
              onChange={e => setReportTitle(e.target.value)}
              placeholder="Custom report title..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        {/* Scope Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 pt-2 border-t border-slate-800 text-xs">
          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Period Month</label>
            <select
              value={monthKey}
              onChange={e => setMonthKey(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-amber-300 font-semibold"
            >
              {monthChoices.map(m => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Department Scope</label>
            <select
              value={departmentFilter}
              onChange={e => setDepartmentFilter(e.target.value)}
              disabled={!activeDataset.deptFieldKey}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200 disabled:opacity-40"
            >
              <option value="All">All Departments</option>
              {departments.map(d => (
                <option key={d.id} value={d.name}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">From Date</label>
            <input
              type="date"
              value={fromDate}
              onChange={e => setFromDate(e.target.value)}
              disabled={!activeDataset.dateFieldKey}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200 disabled:opacity-40"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">To Date</label>
            <input
              type="date"
              value={toDate}
              onChange={e => setToDate(e.target.value)}
              disabled={!activeDataset.dateFieldKey}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200 disabled:opacity-40"
            />
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Group Subtotals By</label>
            <select
              value={groupByKey}
              onChange={e => setGroupByKey(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-slate-200"
            >
              <option value="">No Grouping (Flat Table)</option>
              {queryResult.columns
                .filter(c => c.type !== 'currency')
                .map(c => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-slate-400 mb-1">Sort By</label>
            <div className="flex gap-1">
              <select
                value={sortByKey}
                onChange={e => setSortByKey(e.target.value)}
                className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1.5 text-slate-200"
              >
                <option value="">Default Order</option>
                {queryResult.columns.map(c => (
                  <option key={c.key} value={c.key}>
                    {c.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => setSortDirection(d => (d === 'asc' ? 'desc' : 'asc'))}
                className="px-2 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
                title="Toggle Sort Direction"
              >
                {sortDirection === 'asc' ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Saved Templates & Column/Filter Builder Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Columns + Filters + Saved Templates */}
        <div className="lg:col-span-4 space-y-4">
          {/* Column Selector */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowColumnDrawer(v => !v)}
                className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider cursor-pointer"
              >
                <Columns className="w-4 h-4 text-cyan-400" />
                <span>
                  Columns ({selectedColumnKeys.length}/{visibleDatasetColumns.length})
                </span>
              </button>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSelectedColumnKeys(visibleDatasetColumns.map(c => c.key))}
                  className="text-cyan-400 hover:text-cyan-300 font-semibold cursor-pointer"
                >
                  All
                </button>
                <span className="text-slate-600">·</span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedColumnKeys(visibleDatasetColumns.filter(c => c.defaultSelected).map(c => c.key))
                  }
                  className="text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
                >
                  Defaults
                </button>
              </div>
            </div>

            {showColumnDrawer && (
              <>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-500" />
                  <input
                    type="text"
                    value={columnSearch}
                    onChange={e => setColumnSearch(e.target.value)}
                    placeholder="Find column..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-slate-200 focus:outline-none"
                  />
                </div>
                <div className="max-h-52 overflow-y-auto space-y-1 pr-1">
                  {filteredColumnChoices.map(col => {
                    const checked = selectedColumnKeys.includes(col.key);
                    const idx = selectedColumnKeys.indexOf(col.key);
                    return (
                      <div
                        key={col.key}
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs border ${
                          checked
                            ? 'bg-slate-800/80 border-cyan-500/30 text-white'
                            : 'bg-slate-950/60 border-slate-800/70 text-slate-400'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleColumn(col.key)}
                          className="flex items-center gap-2 text-left flex-1 min-w-0 cursor-pointer"
                        >
                          <span
                            className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                              checked ? 'bg-cyan-500 text-slate-950' : 'border border-slate-600'
                            }`}
                          >
                            {checked && <Check className="w-3 h-3" />}
                          </span>
                          <span className="truncate">{col.label}</span>
                        </button>
                        {checked && (
                          <div className="flex items-center gap-0.5 shrink-0 ml-1">
                            <button
                              type="button"
                              onClick={() => moveColumn(col.key, -1)}
                              disabled={idx === 0}
                              className="p-0.5 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveColumn(col.key, 1)}
                              disabled={idx === selectedColumnKeys.length - 1}
                              className="p-0.5 text-slate-400 hover:text-white disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Multi-Condition Filter Rules */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
                <Filter className="w-4 h-4 text-amber-400" />
                <span>Custom Filter Rules ({filters.length})</span>
              </div>
              <button
                type="button"
                onClick={addFilterRule}
                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                <span>Add Rule</span>
              </button>
            </div>

            {filters.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                No field filters added. Click "Add Rule" to filter by amount thresholds, status, department or text.
              </p>
            ) : (
              <div className="space-y-2">
                {filters.map(rule => (
                  <div key={rule.id} className="bg-slate-950 border border-slate-800 rounded-xl p-2.5 space-y-2 text-xs">
                    <div className="flex items-center gap-1.5">
                      <select
                        value={rule.columnKey}
                        onChange={e => updateFilterRule(rule.id, { columnKey: e.target.value })}
                        className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-slate-200"
                      >
                        {visibleDatasetColumns.map(c => (
                          <option key={c.key} value={c.key}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => removeFilterRule(rule.id)}
                        className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                        title="Remove filter"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <select
                        value={rule.operator}
                        onChange={e => updateFilterRule(rule.id, { operator: e.target.value as FilterOperator })}
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-slate-300"
                      >
                        {(Object.keys(OPERATOR_LABELS) as FilterOperator[]).map(op => (
                          <option key={op} value={op}>
                            {OPERATOR_LABELS[op]}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={rule.value}
                        onChange={e => updateFilterRule(rule.id, { value: e.target.value })}
                        placeholder="Value..."
                        className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-slate-100"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Saved Custom Report Templates */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
              <Bookmark className="w-4 h-4 text-emerald-400" />
              <span>Saved Report Templates ({templates.length})</span>
            </div>

            <div className="flex gap-1.5">
              <input
                type="text"
                value={templateNameInput}
                onChange={e => setTemplateNameInput(e.target.value)}
                placeholder="Template name..."
                className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
              />
              <button
                type="button"
                onClick={handleSaveTemplate}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            </div>

            {templateNotice && (
              <div className="text-[11px] text-emerald-400 font-medium">{templateNotice}</div>
            )}

            <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
              {templates.length === 0 ? (
                <p className="text-[11px] text-slate-500">
                  Save frequent HR or Accounting report configurations for 1-click re-generation anytime.
                </p>
              ) : (
                templates.map(tpl => (
                  <div
                    key={tpl.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadTemplate(tpl)}
                      className="text-left flex-1 min-w-0 cursor-pointer group"
                    >
                      <div className="font-semibold text-slate-200 group-hover:text-cyan-300 truncate flex items-center gap-1.5">
                        <FolderOpen className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="truncate">{tpl.name}</span>
                      </div>
                      <div className="text-[10px] text-slate-500 truncate mt-0.5">
                        {tpl.selectedColumnKeys.length} cols · By {tpl.createdBy}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteTemplate(tpl.id)}
                      className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                      title="Delete template"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Right: Live Preview Table & Totals */}
        <div className="lg:col-span-8 space-y-4">
          {/* Quick Search & Aggregate Totals Strip */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Quick search across visible columns..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-1.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
              <div className="text-xs text-slate-400 font-mono shrink-0">
                Matching Rows: <strong className="text-white tabular-nums">{queryResult.rows.length}</strong>
                {rawRows.length !== queryResult.rows.length && (
                  <span className="text-slate-500"> / {rawRows.length}</span>
                )}
              </div>
            </div>

            {aggSummaryList.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 pt-2 border-t border-slate-800">
                {aggSummaryList.slice(0, 8).map(col => (
                  <div key={col.key} className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-2">
                    <div className="text-[10px] font-semibold uppercase text-slate-400 truncate">
                      Sum: {col.label}
                    </div>
                    <div className="text-sm font-bold text-cyan-300 font-mono tabular-nums mt-0.5">
                      {col.type === 'currency'
                        ? formatQAR(queryResult.totals[col.key] || 0)
                        : (queryResult.totals[col.key] || 0).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Live Data Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <div className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                <Layers className="w-4 h-4 text-cyan-400" />
                <span>{reportTitle || activeDataset.label}</span>
              </div>
              {!canViewFinancial && activeDataset.columns.some(c => c.salaryRestricted) && (
                <span className="text-[11px] text-amber-400 flex items-center gap-1">
                  <Lock className="w-3 h-3" />
                  <span>Salary fields hidden per role policy</span>
                </span>
              )}
            </div>

            {queryResult.rows.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-300">No matching live records found</p>
                <p className="text-xs text-slate-500">
                  Adjust your month, department filter or custom filter rules, or click Refresh Live Data.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto max-h-[600px]">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider sticky top-0 z-10">
                    <tr>
                      {queryResult.columns.map(col => (
                        <th
                          key={col.key}
                          onClick={() => {
                            if (sortByKey === col.key) {
                              setSortDirection(d => (d === 'asc' ? 'desc' : 'asc'));
                            } else {
                              setSortByKey(col.key);
                              setSortDirection('asc');
                            }
                          }}
                          className={`py-3 px-3 cursor-pointer hover:text-white whitespace-nowrap ${
                            col.type === 'currency' || col.type === 'number' ? 'text-right' : 'text-left'
                          }`}
                        >
                          <span>{col.label}</span>
                          {sortByKey === col.key && (
                            <span className="ml-1 text-cyan-400">{sortDirection === 'asc' ? '↑' : '↓'}</span>
                          )}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {groupedSections
                      ? groupedSections.map(sec => (
                          <React.Fragment key={sec.groupLabel}>
                            <tr className="bg-slate-800/60">
                              <td
                                colSpan={queryResult.columns.length}
                                className="py-2 px-3 text-xs font-bold text-cyan-300"
                              >
                                {sec.groupLabel} · {sec.groupRows.length} record(s)
                              </td>
                            </tr>
                            {sec.groupRows.map(row => (
                              <tr key={row.__rowId} className="hover:bg-slate-800/40">
                                {queryResult.columns.map(col => (
                                  <td
                                    key={col.key}
                                    className={`py-2.5 px-3 whitespace-nowrap ${
                                      col.type === 'currency' || col.type === 'number'
                                        ? 'text-right font-mono tabular-nums text-slate-200'
                                        : 'text-slate-200'
                                    }`}
                                  >
                                    {formatCustomCell(row[col.key], col.type)}
                                  </td>
                                ))}
                              </tr>
                            ))}
                            {Object.keys(sec.subtotals).length > 0 && (
                              <tr className="bg-slate-950/90 font-semibold border-t border-slate-700">
                                {queryResult.columns.map((col, idx) => (
                                  <td
                                    key={col.key}
                                    className={`py-2 px-3 whitespace-nowrap ${
                                      col.type === 'currency' || col.type === 'number'
                                        ? 'text-right font-mono tabular-nums text-amber-300'
                                        : 'text-slate-400'
                                    }`}
                                  >
                                    {idx === 0
                                      ? `Subtotal (${sec.groupLabel})`
                                      : col.aggregatable && sec.subtotals[col.key] !== undefined
                                        ? formatCustomCell(sec.subtotals[col.key], col.type)
                                        : ''}
                                  </td>
                                ))}
                              </tr>
                            )}
                          </React.Fragment>
                        ))
                      : queryResult.rows.slice(0, 500).map(row => (
                          <tr key={row.__rowId} className="hover:bg-slate-800/40">
                            {queryResult.columns.map(col => (
                              <td
                                key={col.key}
                                className={`py-2.5 px-3 whitespace-nowrap ${
                                  col.type === 'currency' || col.type === 'number'
                                    ? 'text-right font-mono tabular-nums text-slate-200'
                                    : 'text-slate-200'
                                }`}
                              >
                                {formatCustomCell(row[col.key], col.type)}
                              </td>
                            ))}
                          </tr>
                        ))}
                  </tbody>
                  {aggSummaryList.length > 0 && (
                    <tfoot className="bg-slate-950 border-t-2 border-slate-700 sticky bottom-0">
                      <tr className="font-bold text-white">
                        {queryResult.columns.map((col, idx) => (
                          <td
                            key={col.key}
                            className={`py-3 px-3 whitespace-nowrap ${
                              col.type === 'currency' || col.type === 'number'
                                ? 'text-right font-mono tabular-nums text-emerald-400'
                                : 'text-slate-200'
                            }`}
                          >
                            {idx === 0
                              ? `GRAND TOTAL (${queryResult.rows.length})`
                              : col.aggregatable && queryResult.totals[col.key] !== undefined
                                ? formatCustomCell(queryResult.totals[col.key], col.type)
                                : ''}
                          </td>
                        ))}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}

            {!groupedSections && queryResult.rows.length > 500 && (
              <div className="px-4 py-2 bg-slate-950 border-t border-slate-800 text-[11px] text-slate-400">
                Showing first 500 rows in live preview. Export to Excel, CSV, or PDF to download all {queryResult.rows.length} filtered rows.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
