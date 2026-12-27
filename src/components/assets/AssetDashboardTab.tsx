import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  DollarSign,
  Filter,
  Layers,
  MapPin,
  Package,
  ShieldAlert,
  TrendingDown,
  Truck,
  Monitor,
  Armchair,
  Wrench,
  ClipboardCheck
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
  ComposedChart,
  Line
} from 'recharts';
import { useHR } from '../../context/HRContext';
import { AssetRegisterSection, CompanyAsset } from '../../types';
import {
  ASSET_REGISTER_SECTIONS,
  classifyAssetSection,
  computeAssetDashboardStats,
  formatQAR,
  getFiscalYearBounds,
  getQatarTodayISO,
  getRecentAssetActivity
} from '../../utils/assetManagementUtils';
import { parseISODateParts } from '../../utils/qatarDateMoney';

export interface AssetDashboardDrillDown {
  section?: AssetRegisterSection | 'All';
  status?: string;
  alertType?: 'warranty' | 'vehicleDocs' | 'overdueReturns' | 'missingOwnership' | 'unverified' | 'fullyDepreciated';
  search?: string;
  assetId?: string;
}

interface AssetDashboardTabProps {
  onDrillDown: (target: AssetDashboardDrillDown) => void;
  onInspectAsset: (asset: CompanyAsset) => void;
}

const SECTION_COLORS: Record<AssetRegisterSection, string> = {
  vehicles: '#f59e0b',
  office: '#06b6d4',
  it: '#8b5cf6',
  tools: '#10b981'
};

const STATUS_COLORS: Record<string, string> = {
  Available: '#10b981',
  Issued: '#06b6d4',
  'Under Maintenance': '#f59e0b',
  Retired: '#64748b',
  Disposed: '#f43f5e'
};

export const AssetDashboardTab: React.FC<AssetDashboardTabProps> = ({
  onDrillDown,
  onInspectAsset
}) => {
  const {
    assets,
    company,
    departments,
    projects,
    workLocations,
    assetTransfers,
    assetDisposals,
    itemIssuances,
    assetSettings
  } = useHR();

  const currentYear = useMemo(() => parseISODateParts(getQatarTodayISO())?.year || 2026, []);
  const fyStartMonth = company?.fiscalYearStartMonth || 1;

  const availableYears = useMemo(() => {
    const yrs = new Set<number>([currentYear, currentYear - 1, currentYear - 2, currentYear + 1]);
    assets.forEach(a => {
      const y = a.purchaseDate ? parseInt(a.purchaseDate.slice(0, 4), 10) : NaN;
      if (!isNaN(y) && y >= 2015 && y <= 2035) yrs.add(y);
    });
    return Array.from(yrs).sort((a, b) => b - a);
  }, [assets, currentYear]);

  const [fiscalYear, setFiscalYear] = useState<number>(currentYear);
  const [sectionFilter, setSectionFilter] = useState<AssetRegisterSection | 'All'>('All');
  const [locationFilter, setLocationFilter] = useState<string>('All');
  const [deptProjFilter, setDeptProjFilter] = useState<string>('All');
  const [statusFilter, setStatusFilter] = useState<string>('All');

  const locationOptions = useMemo(() => {
    const set = new Set<string>(assetSettings.savedLocations || []);
    (workLocations || []).forEach(w => { if (w.name) set.add(w.name); });
    assets.forEach(a => { if (a.storageLocation) set.add(a.storageLocation); });
    return Array.from(set).filter(Boolean).sort();
  }, [assetSettings.savedLocations, workLocations, assets]);

  const deptProjOptions = useMemo(() => {
    const set = new Set<string>();
    (departments || []).forEach(d => { if (d.name) set.add(d.name); });
    (projects || []).forEach(p => { if (p.name) set.add(p.name); });
    assets.forEach(a => {
      if (a.department) set.add(a.department);
      if (a.project) set.add(a.project);
    });
    return Array.from(set).filter(Boolean).sort();
  }, [departments, projects, assets]);

  const fyBounds = useMemo(() => getFiscalYearBounds(fiscalYear, fyStartMonth), [fiscalYear, fyStartMonth]);

  const stats = useMemo(
    () =>
      computeAssetDashboardStats({
        assets,
        fiscalYear,
        fiscalYearStartMonth: fyStartMonth,
        auditCycleDays: assetSettings.auditCycleDays || 180,
        filters: {
          section: sectionFilter,
          location: locationFilter,
          departmentOrProject: deptProjFilter,
          status: statusFilter
        }
      }),
    [assets, fiscalYear, fyStartMonth, assetSettings.auditCycleDays, sectionFilter, locationFilter, deptProjFilter, statusFilter]
  );

  const recentActivity = useMemo(
    () => getRecentAssetActivity({ assets, transfers: assetTransfers, disposals: assetDisposals, issuances: itemIssuances }),
    [assets, assetTransfers, assetDisposals, itemIssuances]
  );

  const getSectionIcon = (sec: AssetRegisterSection) => {
    switch (sec) {
      case 'vehicles': return Truck;
      case 'office': return Armchair;
      case 'it': return Monitor;
      default: return Wrench;
    }
  };

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-400 uppercase tracking-wider">
            <Filter className="w-4 h-4" />
            <span>Asset Dashboard Filters</span>
            <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px] border border-slate-700">
              {fyBounds.label}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              value={fiscalYear}
              onChange={e => setFiscalYear(Number(e.target.value))}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-100 font-medium focus:outline-none focus:ring-1 focus:ring-amber-500"
              aria-label="Fiscal Year"
            >
              {availableYears.map(y => (
                <option key={y} value={y}>
                  {getFiscalYearBounds(y, fyStartMonth).label}
                </option>
              ))}
            </select>
            <select
              value={sectionFilter}
              onChange={e => setSectionFilter(e.target.value as AssetRegisterSection | 'All')}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-500"
              aria-label="Asset Category"
            >
              <option value="All">All Asset Categories</option>
              {ASSET_REGISTER_SECTIONS.map(s => (
                <option key={s.id} value={s.id}>{s.label}</option>
              ))}
            </select>
            <select
              value={locationFilter}
              onChange={e => setLocationFilter(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-500"
              aria-label="Location Filter"
            >
              <option value="All">All Locations</option>
              {locationOptions.map(loc => (
                <option key={loc} value={loc}>{loc}</option>
              ))}
            </select>
            <select
              value={deptProjFilter}
              onChange={e => setDeptProjFilter(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-500"
              aria-label="Department or Project Filter"
            >
              <option value="All">All Depts / Projects</option>
              {deptProjOptions.map(dp => (
                <option key={dp} value={dp}>{dp}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
              className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-slate-100 focus:outline-none focus:ring-1 focus:ring-amber-500"
              aria-label="Status Filter"
            >
              <option value="All">All Statuses</option>
              <option value="Available">Available</option>
              <option value="Issued">Issued</option>
              <option value="Under Maintenance">Under Maintenance</option>
              <option value="Retired">Retired</option>
              <option value="Disposed">Disposed</option>
            </select>
            {(sectionFilter !== 'All' || locationFilter !== 'All' || deptProjFilter !== 'All' || statusFilter !== 'All') && (
              <button
                type="button"
                onClick={() => {
                  setSectionFilter('All');
                  setLocationFilter('All');
                  setDeptProjFilter('All');
                  setStatusFilter('All');
                }}
                className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 4 Clickable KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onDrillDown({ section: sectionFilter, status: 'All' })}
          className="text-left bg-slate-900/90 hover:bg-slate-900 border border-slate-800 hover:border-cyan-500/50 rounded-2xl p-5 transition group cursor-pointer shadow-lg"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Active Assets</span>
            <span className="p-2 rounded-xl bg-cyan-500/15 text-cyan-400 group-hover:scale-105 transition">
              <Package className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-white font-mono tabular-nums">
            {stats.activeAssetsCount}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              Retired: <strong className="text-slate-300">{stats.retiredCount}</strong> • Disposed:{' '}
              <strong className="text-rose-300">{stats.disposedCount}</strong>
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-cyan-400 opacity-75 group-hover:opacity-100" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onDrillDown({ section: sectionFilter, status: 'All' })}
          className="text-left bg-slate-900/90 hover:bg-slate-900 border border-slate-800 hover:border-amber-500/50 rounded-2xl p-5 transition group cursor-pointer shadow-lg"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Purchase Value</span>
            <span className="p-2 rounded-xl bg-amber-500/15 text-amber-400 group-hover:scale-105 transition">
              <DollarSign className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-amber-300 font-mono tabular-nums">
            {formatQAR(stats.totalPurchaseValueQAR, 2)}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
            <span>Gross Acquisition Cost (Active)</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-amber-400 opacity-75 group-hover:opacity-100" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onDrillDown({ section: sectionFilter, status: 'All' })}
          className="text-left bg-slate-900/90 hover:bg-slate-900 border border-slate-800 hover:border-emerald-500/50 rounded-2xl p-5 transition group cursor-pointer shadow-lg"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Total Current Value (NBV)</span>
            <span className="p-2 rounded-xl bg-emerald-500/15 text-emerald-400 group-hover:scale-105 transition">
              <TrendingDown className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-emerald-300 font-mono tabular-nums">
            {formatQAR(stats.totalCurrentBookValueQAR, 2)}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
            <span>Acc. Depr: {formatQAR(stats.totalDepreciationQAR, 2)}</span>
            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-400 opacity-75 group-hover:opacity-100" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => onDrillDown({ section: sectionFilter, status: 'All' })}
          className="text-left bg-slate-900/90 hover:bg-slate-900 border border-slate-800 hover:border-purple-500/50 rounded-2xl p-5 transition group cursor-pointer shadow-lg"
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Purchases in {fiscalYear}</span>
            <span className="p-2 rounded-xl bg-purple-500/15 text-purple-400 group-hover:scale-105 transition">
              <Calendar className="w-4 h-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-purple-300 font-mono tabular-nums">
            {formatQAR(stats.fyPurchasesValueQAR, 2)}
          </div>
          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              <strong className="text-white">{stats.fyPurchasesCount}</strong> assets acquired ({fyBounds.startISO} to {fyBounds.endISO})
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-purple-400 opacity-75 group-hover:opacity-100" />
          </div>
        </button>
      </div>

      {/* Category Quick Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {stats.byCategory.map(cat => {
          const Icon = getSectionIcon(cat.section);
          return (
            <button
              key={cat.section}
              type="button"
              onClick={() => onDrillDown({ section: cat.section })}
              className="flex items-center justify-between gap-3 p-3.5 bg-slate-900/70 hover:bg-slate-900 border border-slate-800 hover:border-slate-600 rounded-xl text-left transition cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className="p-2 rounded-lg shrink-0"
                  style={{ backgroundColor: `${SECTION_COLORS[cat.section]}22`, color: SECTION_COLORS[cat.section] }}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">{cat.name}</div>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                    NBV {formatQAR(cat.currentValue, 0)}
                  </div>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-200 text-xs font-bold font-mono shrink-0">
                {cat.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Charts Row 1: Category Donut + Purchase vs Current Value Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-400" />
                <span>Assets by Category (Count & Book Value)</span>
              </h3>
              <p className="text-[11px] text-slate-400">Active company assets across the 4 structural registers</p>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={stats.byCategory}
                    dataKey="count"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={3}
                  >
                    {stats.byCategory.map(entry => (
                      <Cell key={entry.section} fill={SECTION_COLORS[entry.section]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 10, fontSize: 12 }}
                    formatter={(val: any, _name: any, item: any) => [
                      `${val} units (${formatQAR(item?.payload?.currentValue || 0, 2)})`,
                      item?.payload?.name
                    ]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2.5">
              {stats.byCategory.map(c => (
                <div key={c.section} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: SECTION_COLORS[c.section] }} />
                    <span className="text-slate-200 font-semibold truncate">{c.name}</span>
                  </div>
                  <div className="text-right font-mono tabular-nums shrink-0">
                    <div className="text-white font-bold">{c.count} pcs</div>
                    <div className="text-[10px] text-emerald-400">{formatQAR(c.currentValue, 0)}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-cyan-400" />
              <span>Purchase Value vs. Current Value by Category</span>
            </h3>
            <p className="text-[11px] text-slate-400">Acquisition cost compared against live depreciated NBV (QAR)</p>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.byCategory} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <YAxis tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 10, fontSize: 12 }}
                  formatter={(v: any) => formatQAR(Number(v) || 0, 2)}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="purchaseValue" name="Purchase Value (QAR)" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                <Bar dataKey="currentValue" name="Current Book Value (QAR)" fill="#10b981" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2: Monthly Purchases + Status Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-purple-400" />
                <span>Monthly Asset Purchases — {fyBounds.label}</span>
              </h3>
              <p className="text-[11px] text-slate-400">Monthly expenditure (QAR) and unit count acquired</p>
            </div>
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={stats.monthlyPurchases} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="label" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <YAxis yAxisId="left" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                <YAxis yAxisId="right" orientation="right" tick={{ fill: '#94a3b8', fontSize: 10 }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', borderRadius: 10, fontSize: 12 }}
                  formatter={(v: any, name: any) =>
                    String(name).includes('Value') ? formatQAR(Number(v) || 0, 2) : `${v} units`
                  }
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar yAxisId="left" dataKey="valueQAR" name="Purchase Value (QAR)" fill="#8b5cf6" radius={[5, 5, 0, 0]} />
                <Line yAxisId="right" type="monotone" dataKey="count" name="Units Acquired" stroke="#38bdf8" strokeWidth={2} dot={{ r: 3 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <h3 className="text-sm font-bold text-white mb-1 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>Assets by Status</span>
          </h3>
          <p className="text-[11px] text-slate-400 mb-4">Click a status to view matching records</p>
          <div className="space-y-2.5">
            {['Available', 'Issued', 'Under Maintenance', 'Retired', 'Disposed'].map(st => {
              const bucket = stats.byStatus.find(b => b.status === st) || { status: st, count: 0, value: 0 };
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => onDrillDown({ status: st, section: sectionFilter })}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 text-xs transition cursor-pointer"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: STATUS_COLORS[st] || '#94a3b8' }}
                    />
                    <span className="font-semibold text-slate-200">{st}</span>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <span className="font-bold text-white mr-2">{bucket.count}</span>
                    <span className="text-[10px] text-slate-400">{formatQAR(bucket.value, 0)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Location & Project/Department Top-8 Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
            <MapPin className="w-4 h-4 text-amber-400" />
            <span>Assets by Location (Top 8)</span>
          </h3>
          <div className="space-y-2">
            {stats.byLocationTop8.length === 0 ? (
              <div className="text-xs text-slate-500 py-6 text-center">No active assets matching current filters.</div>
            ) : (
              stats.byLocationTop8.map(loc => (
                <div key={loc.name} className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <span className="text-slate-200 font-medium truncate pr-3">{loc.name}</span>
                  <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                    <span className="text-cyan-300 font-bold">{loc.count}</span>
                    <span className="text-slate-400 text-[11px]">{formatQAR(loc.valueQAR, 0)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
            <Building2 className="w-4 h-4 text-cyan-400" />
            <span>Assets by Project / Department (Top 8)</span>
          </h3>
          <div className="space-y-2">
            {stats.byProjectDeptTop8.length === 0 ? (
              <div className="text-xs text-slate-500 py-6 text-center">No active project/department allocations yet.</div>
            ) : (
              stats.byProjectDeptTop8.map(pd => (
                <div key={pd.name} className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-950/60 border border-slate-800/80">
                  <span className="text-slate-200 font-medium truncate pr-3">{pd.name}</span>
                  <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                    <span className="text-amber-300 font-bold">{pd.count}</span>
                    <span className="text-slate-400 text-[11px]">{formatQAR(pd.valueQAR, 0)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Alerts & Recent Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-rose-400" />
              <span>Asset Governance & Expiry Alerts</span>
            </h3>
            <span className="px-2.5 py-0.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-bold font-mono">
              {stats.totalAlertCount} Flags
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onDrillDown({ alertType: 'warranty' })}
              className="p-3 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 text-left transition cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-amber-300">Warranty Expiring (60d)</span>
                <span className="font-mono font-bold text-white">{stats.alerts.warrantyExpiring60.length}</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">Equipment nearing vendor warranty expiry</p>
            </button>

            <button
              type="button"
              onClick={() => onDrillDown({ alertType: 'vehicleDocs', section: 'vehicles' })}
              className="p-3 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 text-left transition cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-rose-300">Vehicle Docs Expiring</span>
                <span className="font-mono font-bold text-white">{stats.alerts.vehicleDocsExpiring.length}</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">Istimara, Insurance, Fahes, Road Permits</p>
            </button>

            <button
              type="button"
              onClick={() => onDrillDown({ alertType: 'overdueReturns' })}
              className="p-3 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 text-left transition cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-orange-300">Overdue Expected Returns</span>
                <span className="font-mono font-bold text-white">{stats.alerts.overdueReturns.length}</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">Issued custody items past expected return</p>
            </button>

            <button
              type="button"
              onClick={() => onDrillDown({ alertType: 'missingOwnership' })}
              className="p-3 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 text-left transition cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-cyan-300">Missing Location / Custodian</span>
                <span className="font-mono font-bold text-white">{stats.alerts.missingCustodianOrLocation.length}</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">Active assets missing site/custodian data</p>
            </button>

            <button
              type="button"
              onClick={() => onDrillDown({ alertType: 'unverified' })}
              className="p-3 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 text-left transition cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-purple-300">Not Verified in Audit Cycle</span>
                <span className="font-mono font-bold text-white">{stats.alerts.unverifiedAuditAssets.length}</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">Cycle threshold: {assetSettings.auditCycleDays || 180} days</p>
            </button>

            <button
              type="button"
              onClick={() => onDrillDown({ alertType: 'fullyDepreciated' })}
              className="p-3 rounded-xl bg-slate-950/70 hover:bg-slate-800/80 border border-slate-800 text-left transition cursor-pointer"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-300">Fully Depreciated Assets</span>
                <span className="font-mono font-bold text-white">{stats.alerts.fullyDepreciatedAssets.length}</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-1">Net Book Value reached salvage floor</p>
            </button>
          </div>

          {/* Priority Alert Items */}
          {(stats.alerts.overdueReturns.length > 0 || stats.alerts.vehicleDocsExpiring.length > 0 || stats.alerts.warrantyExpiring60.length > 0) && (
            <div className="pt-2 border-t border-slate-800 space-y-1.5 max-h-48 overflow-y-auto">
              {stats.alerts.overdueReturns.slice(0, 3).map(o => (
                <div
                  key={`od-${o.asset.id}`}
                  onClick={() => onInspectAsset(o.asset)}
                  className="flex items-center justify-between text-xs p-2 rounded-lg bg-rose-950/30 border border-rose-500/20 hover:border-rose-500/40 cursor-pointer"
                >
                  <span className="text-rose-200 truncate">
                    <AlertTriangle className="w-3.5 h-3.5 inline mr-1.5 text-rose-400" />
                    <strong>{o.asset.assetCode}</strong> {o.asset.name} — Return overdue {o.daysOverdue}d
                  </span>
                  <span className="text-[10px] font-mono text-rose-300 shrink-0 ml-2">{o.expectedReturnDate}</span>
                </div>
              ))}
              {stats.alerts.vehicleDocsExpiring.slice(0, 3).map((d, idx) => (
                <div
                  key={`vd-${d.asset.id}-${idx}`}
                  onClick={() => onInspectAsset(d.asset)}
                  className="flex items-center justify-between text-xs p-2 rounded-lg bg-amber-950/30 border border-amber-500/20 hover:border-amber-500/40 cursor-pointer"
                >
                  <span className="text-amber-200 truncate">
                    <Clock className="w-3.5 h-3.5 inline mr-1.5 text-amber-400" />
                    <strong>{d.asset.plateNumber || d.asset.assetCode}</strong> — {d.docType} ({d.daysRemaining < 0 ? 'Expired' : `${d.daysRemaining}d left`})
                  </span>
                  <span className="text-[10px] font-mono text-amber-300 shrink-0 ml-2">{d.expiryDate}</span>
                </div>
              ))}
              {stats.alerts.warrantyExpiring60.slice(0, 2).map(w => (
                <div
                  key={`wr-${w.asset.id}`}
                  onClick={() => onInspectAsset(w.asset)}
                  className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-950 border border-slate-800 hover:border-slate-700 cursor-pointer"
                >
                  <span className="text-slate-200 truncate">
                    <ClipboardCheck className="w-3.5 h-3.5 inline mr-1.5 text-cyan-400" />
                    <strong>{w.asset.assetCode}</strong> Warranty expires {w.expiryDate} ({w.daysRemaining}d)
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Activity Feed */}
        <div className="lg:col-span-5 bg-slate-900/80 border border-slate-800 rounded-2xl p-5 shadow-lg">
          <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
            <Clock className="w-4 h-4 text-cyan-400" />
            <span>Recent Asset Activity Feed</span>
          </h3>
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {recentActivity.length === 0 ? (
              <div className="text-xs text-slate-500 py-8 text-center">No recent custody, transfer, or disposal events.</div>
            ) : (
              recentActivity.map(ev => (
                <div key={ev.id} className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800/80 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-amber-300 font-mono">{ev.assetCode}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 text-[10px] font-semibold">
                      {ev.type}
                    </span>
                  </div>
                  <div className="text-slate-200 font-medium mt-0.5 truncate">{ev.assetName}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{ev.summary}</div>
                  <div className="text-[10px] text-slate-500 mt-1 flex justify-between">
                    <span>By: {ev.actor}</span>
                    <span className="font-mono">{String(ev.date || '').slice(0, 10)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
