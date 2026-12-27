import React, { useState, useMemo, useRef, useEffect, lazy, Suspense } from 'react';
import {
  Truck,
  HardDrive,
  Plus,
  Search,
  RotateCcw,
  Trash2,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Laptop,
  Wrench,
  ShieldCheck,
  Smartphone,
  MapPin,
  UserCheck,
  TrendingDown,
  FileWarning,
  FileCheck2,
  CalendarClock,
  SlidersHorizontal,
  Edit3,
  RefreshCw,
  X,
  Building2,
  Percent,
  Check,
  History,
  User,
  ArrowRightLeft,
  Calendar,
  ChevronDown,
  Gauge,
  Cog,
  Fuel,
  BarChart3,
  Sparkles,
  ShieldAlert
} from 'lucide-react';
import { useHR } from '../context/HRContext';

const FleetDashboardTab = lazy(() =>
  import('./fleet/FleetDashboardTab').then(m => ({ default: m.FleetDashboardTab }))
);
const FleetServiceTab = lazy(() =>
  import('./fleet/FleetServiceTab').then(m => ({ default: m.FleetServiceTab }))
);
const FleetMaintenanceTab = lazy(() =>
  import('./fleet/FleetMaintenanceTab').then(m => ({ default: m.FleetMaintenanceTab }))
);
const FleetPartsTab = lazy(() =>
  import('./fleet/FleetPartsTab').then(m => ({ default: m.FleetPartsTab }))
);
const FleetAccidentsFinesTab = lazy(() =>
  import('./fleet/FleetAccidentsFinesTab').then(m => ({ default: m.FleetAccidentsFinesTab }))
);
const FleetFuelLogTab = lazy(() =>
  import('./fleet/FleetFuelLogTab').then(m => ({ default: m.FleetFuelLogTab }))
);
const FleetInsuranceDocsTab = lazy(() =>
  import('./fleet/FleetInsuranceDocsTab').then(m => ({ default: m.FleetInsuranceDocsTab }))
);
const FleetCostsReportsTab = lazy(() =>
  import('./fleet/FleetCostsReportsTab').then(m => ({ default: m.FleetCostsReportsTab }))
);

type FleetSubTabKey =
  | 'dashboard'
  | 'register'
  | 'service'
  | 'maintenance'
  | 'parts'
  | 'accidents'
  | 'fuel'
  | 'documents'
  | 'costs';
import { AssetCustodyHistoryEntry, AssetDocumentReminder, CompanyAsset } from '../types';
import {
  DEFAULT_ASSET_DEPRECIATION_PCT,
  DEFAULT_VEHICLE_DEPRECIATION_PCT,
  addOneYearToDateStr,
  calculateAssetDepreciation,
  evaluateVehicleDocument,
  getAssetDocumentSummary,
  isVehicleAsset
} from '../utils/assetDepreciation';
import { buildCustodyRecipientOptions, getAssetCustodyHistory } from '../utils/assetCustodyUtils';
import { getQatarTodayISO, parseISODateParts } from '../utils/qatarDateMoney';

interface VehiclesAndAssetsViewProps {
  activeSection: 'vehicles' | 'assets';
  onSelectSection?: (section: 'vehicles' | 'assets') => void;
  embeddedInInventory?: boolean;
  onInspectAsset?: (asset: CompanyAsset) => void;
}

const NON_VEHICLE_CATEGORIES: CompanyAsset['category'][] = [
  'Tools & Machinery',
  'IT Equipment',
  'Safety & PPE',
  'Mobile & Connectivity',
  'Office Furniture',
  'Other'
];

const DOC_TYPES: AssetDocumentReminder['docType'][] = [
  'Istimara (Registration)',
  'Comprehensive Insurance',
  'Fahes Technical Inspection',
  'Site / Industrial Gate Pass',
  'Road Permit',
  'Other'
];

const STORAGE_YARDS = [
  'Birkat Al Awamer Fleet Yard',
  'Birkat Al Awamer Logistics Yard',
  'Central Warehouse - Industrial Area St 38',
  'Al Khor Camp Fleet Parking',
  'Mesaieed Site Depot',
  'Lusail Site Store',
  'West Bay HQ Executive Parking',
  'West Bay HQ IT Store'
];

const SAVED_LOCATIONS_LS_KEY = 'anupom_saved_asset_locations';

interface SavedLocationFieldProps {
  label: string;
  value: string;
  onChange: (val: string) => void;
  savedLocations: string[];
  onSaveLocation: (loc: string) => void;
  onDeleteLocation: (loc: string) => void;
  placeholder?: string;
}

const SavedLocationField: React.FC<SavedLocationFieldProps> = ({
  label,
  value,
  onChange,
  savedLocations,
  onSaveLocation,
  onDeleteLocation,
  placeholder = 'Type location manually or select saved...'
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside, true);
    document.addEventListener('touchstart', handleOutside, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside, true);
      document.removeEventListener('touchstart', handleOutside, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const trimmed = value.trim();
  const isAlreadySaved = Boolean(
    trimmed && savedLocations.some(loc => loc.toLowerCase() === trimmed.toLowerCase())
  );

  const orderedLocations = useMemo(() => {
    if (!trimmed) return savedLocations;
    const lower = trimmed.toLowerCase();
    const matches = savedLocations.filter(l => l.toLowerCase().includes(lower));
    const others = savedLocations.filter(l => !l.toLowerCase().includes(lower));
    return [...matches, ...others];
  }, [savedLocations, trimmed]);

  return (
    <div ref={containerRef} className="relative">
      <div className="flex items-center justify-between mb-1">
        <label className="block text-[11px] font-semibold text-slate-400">{label}</label>
        {trimmed && !isAlreadySaved && (
          <button
            type="button"
            onClick={() => onSaveLocation(trimmed)}
            className="text-[10px] font-bold text-teal-300 hover:text-teal-200 flex items-center gap-0.5 cursor-pointer"
            title="Save this location for future selection"
          >
            <Plus className="w-3 h-3" />
            <span>Save Location</span>
          </button>
        )}
      </div>

      <div className="relative flex items-center">
        <input
          type="text"
          value={value}
          onFocus={() => setOpen(true)}
          onChange={e => {
            onChange(e.target.value);
            if (!open) setOpen(true);
          }}
          placeholder={placeholder}
          className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-3 pr-14 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-teal-400"
        />
        <div className="absolute right-1.5 flex items-center gap-0.5">
          {value && (
            <button
              type="button"
              onClick={() => onChange('')}
              className="p-1 text-slate-500 hover:text-slate-200 rounded cursor-pointer"
              title="Clear location"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(prev => !prev)}
            className="p-1 text-slate-400 hover:text-teal-300 rounded flex items-center gap-0.5 cursor-pointer"
            title="Show saved locations"
          >
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${open ? 'rotate-180 text-teal-300' : ''}`} />
          </button>
        </div>
      </div>

      {open && (
        <div className="absolute left-0 right-0 mt-1 z-30 bg-slate-950 border border-slate-700 rounded-xl shadow-2xl overflow-hidden">
          <div className="px-3 py-1.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-[10px] text-slate-400">
            <span>Saved Locations ({savedLocations.length})</span>
            <span className="text-slate-500">Click to select • Trash to delete</span>
          </div>
          <div className="max-h-44 overflow-y-auto divide-y divide-slate-800/60">
            {trimmed && !isAlreadySaved && (
              <button
                type="button"
                onClick={() => {
                  onSaveLocation(trimmed);
                  setOpen(false);
                }}
                className="w-full px-3 py-2 text-left text-xs text-teal-300 hover:bg-teal-500/10 flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="truncate font-semibold">+ Save &ldquo;{trimmed}&rdquo; for future selection</span>
              </button>
            )}
            {orderedLocations.length === 0 ? (
              <div className="px-3 py-3 text-[11px] text-slate-500 text-center">
                No saved locations. Type a location above and submit or click Save.
              </div>
            ) : (
              orderedLocations.map(loc => {
                const isSelected = loc.toLowerCase() === trimmed.toLowerCase();
                return (
                  <div
                    key={loc}
                    className={`flex items-center justify-between gap-2 px-3 py-1.5 text-xs transition ${
                      isSelected ? 'bg-teal-500/15 text-teal-200' : 'text-slate-200 hover:bg-slate-900'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onChange(loc);
                        setOpen(false);
                      }}
                      className="flex-1 text-left truncate py-0.5 flex items-center gap-1.5 cursor-pointer"
                    >
                      <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                      <span className="truncate">{loc}</span>
                    </button>
                    <button
                      type="button"
                      onClick={e => {
                        e.stopPropagation();
                        onDeleteLocation(loc);
                      }}
                      className="p-1 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 rounded transition shrink-0 cursor-pointer"
                      title={`Delete saved location "${loc}"`}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const VehiclesAndAssetsView: React.FC<VehiclesAndAssetsViewProps> = ({
  activeSection,
  onSelectSection,
  embeddedInInventory = false,
  onInspectAsset
}) => {
  const {
    assets,
    employees,
    currentUser,
    currentRole,
    getUserSubModuleAccess,
    projects,
    departments = [],
    company,
    updateCompanyProfile,
    separationRequests,
    itemIssuances,
    addAsset,
    updateAsset,
    deleteAsset,
    issueItemToEmployee,
    returnIssuedItem,
    returnAsset,
    fleetServiceRules = [],
    fleetServiceRecords = [],
    fleetMaintenanceRecords = [],
    fleetPartReplacements = [],
    fleetAccidentCases = [],
    fleetFines = [],
    fleetFuelEntries = [],
    fleetAlertsSummary,
    seedSampleFleetData,
    clearSampleFleetData
  } = useHR();

  const savedLocations = useMemo<string[]>(() => {
    if (Array.isArray(company?.savedAssetLocations)) {
      return company.savedAssetLocations;
    }
    try {
      const raw = localStorage.getItem(SAVED_LOCATIONS_LS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (_) {}
    return STORAGE_YARDS;
  }, [company?.savedAssetLocations]);

  const saveLocationForFuture = (loc: string) => {
    const clean = loc.trim();
    if (!clean) return;
    if (savedLocations.some(existing => existing.toLowerCase() === clean.toLowerCase())) return;
    const next = [...savedLocations, clean];
    try {
      localStorage.setItem(SAVED_LOCATIONS_LS_KEY, JSON.stringify(next));
    } catch (_) {}
    updateCompanyProfile({ savedAssetLocations: next });
  };

  const deleteSavedLocation = (loc: string) => {
    const targetLower = loc.trim().toLowerCase();
    const next = savedLocations.filter(existing => existing.toLowerCase() !== targetLower);
    try {
      localStorage.setItem(SAVED_LOCATIONS_LS_KEY, JSON.stringify(next));
    } catch (_) {}
    updateCompanyProfile({ savedAssetLocations: next });
  };

  const todayDateStr = useMemo(() => getQatarTodayISO(), []);
  const qatarYear = useMemo(() => parseISODateParts(todayDateStr)?.year ?? 2026, [todayDateStr]);

  const recipientOptions = useMemo(
    () => buildCustodyRecipientOptions(employees, currentUser),
    [employees, currentUser]
  );

  // Open DCF Separation map by employeeId / empNo so fleet/asset managers see pending exit clearances
  const openSeparationByEmpKey = useMemo(() => {
    const map = new Map<string, { refNo: string; status: string }>();
    (separationRequests || []).forEach(req => {
      if (req.status === 'Completed/Closed' || req.status === 'Rejected') return;
      if (req.employeeId) map.set(req.employeeId.toLowerCase(), { refNo: req.refNo, status: req.status });
      if (req.empNo) map.set(`no:${req.empNo.toLowerCase()}`, { refNo: req.refNo, status: req.status });
    });
    return map;
  }, [separationRequests]);

  // Section-local filters
  const [fleetSubTab, setFleetSubTab] = useState<FleetSubTabKey>('dashboard');
  const [preselectedVehicleId, setPreselectedVehicleId] = useState<string>('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [docAlertFilter, setDocAlertFilter] = useState<'all' | 'alerts-only'>('all');
  const [assetCategoryFilter, setAssetCategoryFilter] = useState<string>('All');
  const [showAllReminders, setShowAllReminders] = useState(false);

  const isFleetAdmin = currentRole === 'Super Admin' || currentRole === 'Admin';
  const canViewSub = (subId: string) => isFleetAdmin || getUserSubModuleAccess(subId, 'vehicles') !== 'none';
  const canEditSub = (subId: string) => isFleetAdmin || getUserSubModuleAccess(subId, 'vehicles') === 'edit';

  const hasAnyFleetRecords =
    fleetServiceRules.length > 0 ||
    fleetServiceRecords.length > 0 ||
    fleetMaintenanceRecords.length > 0 ||
    fleetPartReplacements.length > 0 ||
    fleetAccidentCases.length > 0 ||
    fleetFines.length > 0 ||
    fleetFuelEntries.length > 0;

  const hasSampleFleetRecords = useMemo(() => {
    return (
      fleetServiceRules.some(r => r.isSample) ||
      fleetServiceRecords.some(r => r.isSample) ||
      fleetMaintenanceRecords.some(r => r.isSample) ||
      fleetPartReplacements.some(r => r.isSample) ||
      fleetAccidentCases.some(r => r.isSample) ||
      fleetFines.some(r => r.isSample) ||
      fleetFuelEntries.some(r => r.isSample)
    );
  }, [
    fleetServiceRules,
    fleetServiceRecords,
    fleetMaintenanceRecords,
    fleetPartReplacements,
    fleetAccidentCases,
    fleetFines,
    fleetFuelEntries
  ]);

  const navigateFleetSubTab = (tab: string, vehicleId?: string) => {
    const valid: FleetSubTabKey[] = [
      'dashboard',
      'register',
      'service',
      'maintenance',
      'parts',
      'accidents',
      'fuel',
      'documents',
      'costs'
    ];
    if (vehicleId !== undefined) setPreselectedVehicleId(vehicleId);
    if (valid.includes(tab as FleetSubTabKey)) {
      setFleetSubTab(tab as FleetSubTabKey);
    }
  };

  // Batch Depreciation setter
  const [batchDepRate, setBatchDepRate] = useState<string>(
    activeSection === 'vehicles' ? String(DEFAULT_VEHICLE_DEPRECIATION_PCT) : String(DEFAULT_ASSET_DEPRECIATION_PCT)
  );
  const [showBatchDepPanel, setShowBatchDepPanel] = useState(false);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);

  // Inline Depreciation quick editor
  const [inlineDepAssetId, setInlineDepAssetId] = useState<string | null>(null);
  const [inlineDepValue, setInlineDepValue] = useState<string>('');

  // Confirm delete state (2-step inline delete button without window.confirm/alert)
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  // Vehicle Add / Edit Modal
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [editingVehicleId, setEditingVehicleId] = useState<string | null>(null);
  const [vehCode, setVehCode] = useState('');
  const [vehPlate, setVehPlate] = useState('');
  const [vehName, setVehName] = useState('');
  const [vehMakeModel, setVehMakeModel] = useState('');
  const [vehModelYear, setVehModelYear] = useState<number>(qatarYear);
  const [vehChassis, setVehChassis] = useState('');
  const [vehFuelType, setVehFuelType] = useState<NonNullable<CompanyAsset['fuelType']>>('Petrol');
  const [vehOdometerKm, setVehOdometerKm] = useState<string>('');
  const [vehPurchaseDate, setVehPurchaseDate] = useState(todayDateStr);
  const [vehPurchaseValue, setVehPurchaseValue] = useState<number>(85000);
  const [vehDepPct, setVehDepPct] = useState<number>(DEFAULT_VEHICLE_DEPRECIATION_PCT);
  const [vehSalvageValue, setVehSalvageValue] = useState<number>(10000);
  const [vehLocation, setVehLocation] = useState('');
  const [vehProject, setVehProject] = useState('');
  const [vehDepartment, setVehDepartment] = useState('');
  const [vehDriverId, setVehDriverId] = useState('');
  const [vehDriverSearch, setVehDriverSearch] = useState('');
  const [vehPreservedDriver, setVehPreservedDriver] = useState<{
    id: string;
    name: string;
    empNo: string;
    role?: string;
    recipientType?: 'Employee' | 'User';
  } | null>(null);
  const [vehIssueDate, setVehIssueDate] = useState('');
  const [vehExpectedReturnDate, setVehExpectedReturnDate] = useState('');
  const [vehCondition, setVehCondition] = useState<CompanyAsset['condition']>('Good');
  const [vehStatus, setVehStatus] = useState<CompanyAsset['status']>('Available');
  const [vehNotes, setVehNotes] = useState('');
  const [vehInitialIstimaraExp, setVehInitialIstimaraExp] = useState('');
  const [vehInitialInsuranceExp, setVehInitialInsuranceExp] = useState('');
  const [vehModalError, setVehModalError] = useState<string | null>(null);

  // Company Asset Add / Edit Modal
  const [showAssetModal, setShowAssetModal] = useState(false);
  const [editingAssetId, setEditingAssetId] = useState<string | null>(null);
  const [astCode, setAstCode] = useState('');
  const [astName, setAstName] = useState('');
  const [astCategory, setAstCategory] = useState<CompanyAsset['category']>('Tools & Machinery');
  const [astSerial, setAstSerial] = useState('');
  const [astPurchaseDate, setAstPurchaseDate] = useState(todayDateStr);
  const [astPurchaseValue, setAstPurchaseValue] = useState<number>(3500);
  const [astDepPct, setAstDepPct] = useState<number>(DEFAULT_ASSET_DEPRECIATION_PCT);
  const [astSalvageValue, setAstSalvageValue] = useState<number>(0);
  const [astLocation, setAstLocation] = useState('');
  const [astProject, setAstProject] = useState('');
  const [astDepartment, setAstDepartment] = useState('');
  const [astCustodianId, setAstCustodianId] = useState('');
  const [astCustodianSearch, setAstCustodianSearch] = useState('');
  const [astPreservedCustodian, setAstPreservedCustodian] = useState<{
    id: string;
    name: string;
    empNo: string;
    role?: string;
    recipientType?: 'Employee' | 'User';
  } | null>(null);
  const [astIssueDate, setAstIssueDate] = useState('');
  const [astExpectedReturnDate, setAstExpectedReturnDate] = useState('');
  const [astCondition, setAstCondition] = useState<CompanyAsset['condition']>('Good');
  const [astStatus, setAstStatus] = useState<CompanyAsset['status']>('Available');
  const [astNotes, setAstNotes] = useState('');
  const [astModalError, setAstModalError] = useState<string | null>(null);

  // Document Renewal Reminder Modal (for vehicles)
  const [managingDocsVehicleId, setManagingDocsVehicleId] = useState<string | null>(null);
  const [newDocType, setNewDocType] = useState<AssetDocumentReminder['docType']>('Istimara (Registration)');
  const [newDocNumber, setNewDocNumber] = useState('');
  const [newDocIssueDate, setNewDocIssueDate] = useState(todayDateStr);
  const [newDocExpiryDate, setNewDocExpiryDate] = useState('');
  const [newDocReminderDays, setNewDocReminderDays] = useState<number>(30);
  const [newDocNotes, setNewDocNotes] = useState('');
  const [docModalError, setDocModalError] = useState<string | null>(null);

  // Custody Issue, Return & History Modals (Issue form strictly starts blank with no defaults)
  const [issuingAsset, setIssuingAsset] = useState<CompanyAsset | null>(null);
  const [issueRecipientSearch, setIssueRecipientSearch] = useState('');
  const [showRecipientList, setShowRecipientList] = useState(false);
  const recipientPickerRef = useRef<HTMLDivElement>(null);
  const [issueEmployeeId, setIssueEmployeeId] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [issueProject, setIssueProject] = useState('');
  const [issueLocation, setIssueLocation] = useState('');
  const [issueExpectedReturn, setIssueExpectedReturn] = useState('');
  const [issueOdometer, setIssueOdometer] = useState<string>('');
  const [issueAccessories, setIssueAccessories] = useState('');
  const [issueCondition, setIssueCondition] = useState<CompanyAsset['condition'] | ''>('');
  const [issueNotes, setIssueNotes] = useState('');
  const [issueModalError, setIssueModalError] = useState<string | null>(null);

  useEffect(() => {
    if (!showRecipientList) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (recipientPickerRef.current && !recipientPickerRef.current.contains(e.target as Node)) {
        setShowRecipientList(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowRecipientList(false);
      }
    };
    document.addEventListener('mousedown', handleOutside, true);
    document.addEventListener('touchstart', handleOutside, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside, true);
      document.removeEventListener('touchstart', handleOutside, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showRecipientList]);

  const [returningAsset, setReturningAsset] = useState<CompanyAsset | null>(null);
  const [returnDate, setReturnDate] = useState(todayDateStr);
  const [returnCondition, setReturnCondition] = useState<CompanyAsset['condition']>('Good');
  const [returnOdometer, setReturnOdometer] = useState<string>('');
  const [returnNotes, setReturnNotes] = useState('');
  const [returnModalError, setReturnModalError] = useState<string | null>(null);

  const [historyAssetId, setHistoryAssetId] = useState<string | null>(null);
  const [showSectionHistory, setShowSectionHistory] = useState(false);
  const [historyStatusFilter, setHistoryStatusFilter] = useState<'All' | 'Issued' | 'Returned'>('All');

  useEffect(() => {
    const hasOpenModal =
      showVehicleModal ||
      showAssetModal ||
      Boolean(managingDocsVehicleId) ||
      Boolean(issuingAsset) ||
      Boolean(returningAsset) ||
      Boolean(historyAssetId);
    if (!hasOpenModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (historyAssetId) {
        setHistoryAssetId(null);
      } else if (returningAsset) {
        setReturningAsset(null);
      } else if (issuingAsset) {
        setIssuingAsset(null);
      } else if (managingDocsVehicleId) {
        setManagingDocsVehicleId(null);
      } else if (showVehicleModal) {
        setShowVehicleModal(false);
      } else if (showAssetModal) {
        setShowAssetModal(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showVehicleModal, showAssetModal, managingDocsVehicleId, issuingAsset, returningAsset, historyAssetId]);

  const filteredRecipientOptions = useMemo(() => {
    const q = issueRecipientSearch.trim().toLowerCase();
    if (!q) return recipientOptions;
    return recipientOptions.filter(r => r.searchText.includes(q));
  }, [recipientOptions, issueRecipientSearch]);

  const selectedIssueRecipient = useMemo(
    () => recipientOptions.find(r => r.id === issueEmployeeId) || null,
    [recipientOptions, issueEmployeeId]
  );

  const historyAsset = useMemo(
    () => (historyAssetId ? assets.find(a => a.id === historyAssetId) || null : null),
    [historyAssetId, assets]
  );

  const historyAssetEntries = useMemo<AssetCustodyHistoryEntry[]>(
    () => (historyAsset ? getAssetCustodyHistory(historyAsset, itemIssuances) : []),
    [historyAsset, itemIssuances]
  );

  // Strictly separated datasets
  const vehicles = useMemo(() => assets.filter(isVehicleAsset), [assets]);
  const companyAssets = useMemo(() => assets.filter(a => !isVehicleAsset(a)), [assets]);

  // Vehicle Metrics & Depreciation Rollup
  const vehicleMetrics = useMemo(() => {
    let totalPurchase = 0;
    let totalCurrent = 0;
    let totalAccumDep = 0;
    let totalDailyDep = 0;
    let expiredDocs = 0;
    let dueSoonDocs = 0;
    let vehiclesWithAlerts = 0;

    vehicles.forEach(v => {
      const dep = calculateAssetDepreciation(v);
      totalPurchase += dep.purchaseValue;
      totalCurrent += dep.currentValue;
      totalAccumDep += dep.accumulatedDepreciation;
      totalDailyDep += dep.dailyDepreciation;

      const docSum = getAssetDocumentSummary(v);
      expiredDocs += docSum.expiredCount;
      dueSoonDocs += docSum.dueSoonCount;
      if (docSum.alertCount > 0) vehiclesWithAlerts += 1;
    });

    const issuedCount = vehicles.filter(v => v.status === 'Issued').length;
    const availableCount = vehicles.filter(v => v.status === 'Available').length;
    const maintenanceCount = vehicles.filter(v => v.status === 'Under Maintenance').length;

    return {
      count: vehicles.length,
      issuedCount,
      availableCount,
      maintenanceCount,
      totalPurchase,
      totalCurrent,
      totalAccumDep,
      totalDailyDep,
      expiredDocs,
      dueSoonDocs,
      totalDocAlerts: expiredDocs + dueSoonDocs,
      vehiclesWithAlerts
    };
  }, [vehicles]);

  // Flattened Vehicle Document Reminders Queue
  const allVehicleReminders = useMemo(() => {
    const rows: Array<{
      vehicle: CompanyAsset;
      evalDoc: ReturnType<typeof evaluateVehicleDocument>;
    }> = [];

    vehicles.forEach(v => {
      (v.documentReminders || []).forEach(doc => {
        rows.push({
          vehicle: v,
          evalDoc: evaluateVehicleDocument(doc)
        });
      });
    });

    return rows.sort((a, b) => (a.evalDoc.daysLeft ?? 99999) - (b.evalDoc.daysLeft ?? 99999));
  }, [vehicles]);

  const urgentVehicleReminders = useMemo(
    () => allVehicleReminders.filter(r => r.evalDoc.status === 'expired' || r.evalDoc.status === 'due-soon'),
    [allVehicleReminders]
  );

  // Company Assets Metrics & Depreciation Rollup
  const companyAssetMetrics = useMemo(() => {
    let totalPurchase = 0;
    let totalCurrent = 0;
    let totalAccumDep = 0;
    let totalDailyDep = 0;

    companyAssets.forEach(a => {
      const dep = calculateAssetDepreciation(a);
      totalPurchase += dep.purchaseValue;
      totalCurrent += dep.currentValue;
      totalAccumDep += dep.accumulatedDepreciation;
      totalDailyDep += dep.dailyDepreciation;
    });

    return {
      count: companyAssets.length,
      issuedCount: companyAssets.filter(a => a.status === 'Issued').length,
      availableCount: companyAssets.filter(a => a.status === 'Available').length,
      maintenanceCount: companyAssets.filter(a => a.status === 'Under Maintenance').length,
      totalPurchase,
      totalCurrent,
      totalAccumDep,
      totalDailyDep
    };
  }, [companyAssets]);

  // Filtered Lists
  const filteredVehicles = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return vehicles.filter(v => {
      const matchesSearch =
        !q ||
        v.name.toLowerCase().includes(q) ||
        v.assetCode.toLowerCase().includes(q) ||
        (v.plateNumber || '').toLowerCase().includes(q) ||
        (v.makeModel || '').toLowerCase().includes(q) ||
        (v.serialNumber || '').toLowerCase().includes(q) ||
        (v.assignedEmployeeName || '').toLowerCase().includes(q) ||
        (v.storageLocation || '').toLowerCase().includes(q);

      const matchesStatus = statusFilter === 'All' || v.status === statusFilter;
      const docSummary = getAssetDocumentSummary(v);
      const matchesDocFilter = docAlertFilter === 'all' || docSummary.alertCount > 0;

      return matchesSearch && matchesStatus && matchesDocFilter;
    });
  }, [vehicles, searchTerm, statusFilter, docAlertFilter]);

  const filteredCompanyAssets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return companyAssets.filter(a => {
      const matchesSearch =
        !q ||
        a.name.toLowerCase().includes(q) ||
        a.assetCode.toLowerCase().includes(q) ||
        (a.serialNumber || '').toLowerCase().includes(q) ||
        (a.assignedEmployeeName || '').toLowerCase().includes(q) ||
        (a.storageLocation || '').toLowerCase().includes(q);

      const matchesCategory = assetCategoryFilter === 'All' || a.category === assetCategoryFilter;
      const matchesStatus = statusFilter === 'All' || a.status === statusFilter;

      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [companyAssets, searchTerm, assetCategoryFilter, statusFilter]);

  const managingDocsVehicle = useMemo(
    () => vehicles.find(v => v.id === managingDocsVehicleId) || null,
    [vehicles, managingDocsVehicleId]
  );

  // Live depreciation previews inside modals
  const vehicleModalPreview = useMemo(
    () =>
      calculateAssetDepreciation({
        valueQAR: vehPurchaseValue,
        purchaseDate: vehPurchaseDate,
        annualDepreciationPct: vehDepPct,
        salvageValueQAR: vehSalvageValue,
        category: 'Vehicles',
        assetCode: vehCode || 'VEH-NEW',
        plateNumber: vehPlate
      }),
    [vehPurchaseValue, vehPurchaseDate, vehDepPct, vehSalvageValue, vehCode, vehPlate]
  );

  const assetModalPreview = useMemo(
    () =>
      calculateAssetDepreciation({
        valueQAR: astPurchaseValue,
        purchaseDate: astPurchaseDate,
        annualDepreciationPct: astDepPct,
        salvageValueQAR: astSalvageValue,
        category: astCategory,
        assetCode: astCode || 'AST-NEW'
      }),
    [astPurchaseValue, astPurchaseDate, astDepPct, astSalvageValue, astCategory, astCode]
  );

  // Section switch helper
  const handleSwitchSection = (sec: 'vehicles' | 'assets') => {
    onSelectSection?.(sec);
    setSearchTerm('');
    setStatusFilter('All');
    setDocAlertFilter('all');
    setAssetCategoryFilter('All');
    setPendingDeleteId(null);
    setInlineDepAssetId(null);
    setShowBatchDepPanel(false);
    setBatchDepRate(sec === 'vehicles' ? String(DEFAULT_VEHICLE_DEPRECIATION_PCT) : String(DEFAULT_ASSET_DEPRECIATION_PCT));
  };

  // Open Vehicle Add / Edit Modal
  const openAddVehicleModal = () => {
    setEditingVehicleId(null);
    setVehModalError(null);
    setVehCode(`VEH-${qatarYear}-${String(vehicles.length + 1).padStart(2, '0')}`);
    setVehPlate('');
    setVehName('');
    setVehMakeModel('');
    setVehModelYear(qatarYear);
    setVehChassis('');
    setVehFuelType('Petrol');
    setVehOdometerKm('');
    setVehPurchaseDate(todayDateStr);
    setVehPurchaseValue(85000);
    setVehDepPct(DEFAULT_VEHICLE_DEPRECIATION_PCT);
    setVehSalvageValue(10000);
    setVehLocation('');
    setVehProject('');
    setVehDepartment('');
    setVehDriverId('');
    setVehDriverSearch('');
    setVehPreservedDriver(null);
    setVehIssueDate('');
    setVehExpectedReturnDate('');
    setVehCondition('Good');
    setVehStatus('Available');
    setVehNotes('');
    setVehInitialIstimaraExp('');
    setVehInitialInsuranceExp('');
    setShowVehicleModal(true);
  };

  const openEditVehicleModal = (v: CompanyAsset) => {
    setEditingVehicleId(v.id);
    setVehModalError(null);
    setVehCode(v.assetCode);
    setVehPlate(v.plateNumber || '');
    setVehName(v.name);
    setVehMakeModel(v.makeModel || '');
    setVehModelYear(v.modelYear || qatarYear);
    setVehChassis(v.chassisNumber || v.serialNumber || '');
    setVehFuelType(v.fuelType || 'Petrol');
    setVehOdometerKm(v.currentOdometerKm !== undefined ? String(v.currentOdometerKm) : '');
    setVehPurchaseDate(v.purchaseDate || todayDateStr);
    setVehPurchaseValue(Number(v.valueQAR ?? v.value ?? 0));
    setVehDepPct(v.annualDepreciationPct ?? DEFAULT_VEHICLE_DEPRECIATION_PCT);
    setVehSalvageValue(Number(v.salvageValueQAR ?? 0));
    setVehLocation(v.storageLocation || '');
    setVehProject(v.project || '');
    setVehDepartment(v.department || '');
    setVehIssueDate(v.issueDate || '');
    setVehExpectedReturnDate(v.expectedReturnDate || '');
    setVehDriverSearch('');

    const rawEmpId = v.assignedEmployeeId || v.custodianId || '';
    const rawEmpNo = v.assignedEmpNo || v.custodianEmpNo || '';
    const rawEmpName = v.assignedEmployeeName || v.custodianName || '';
    const matchedRecipient = recipientOptions.find(
      r => (rawEmpId && r.id === rawEmpId) || (rawEmpNo && r.empNo === rawEmpNo)
    );
    if (matchedRecipient) {
      setVehDriverId(matchedRecipient.id);
      setVehPreservedDriver(null);
    } else if (rawEmpName || rawEmpId) {
      setVehDriverId('__PRESERVED__');
      setVehPreservedDriver({
        id: rawEmpId || rawEmpNo || rawEmpName,
        name: rawEmpName || rawEmpId,
        empNo: rawEmpNo || '',
        role: v.assignedUserRole,
        recipientType: v.assignedRecipientType
      });
    } else {
      setVehDriverId('');
      setVehPreservedDriver(null);
    }

    setVehCondition(v.condition || 'Good');
    setVehStatus(v.status || 'Available');
    setVehNotes(v.notes || '');
    setShowVehicleModal(true);
  };

  const handleSaveVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    setVehModalError(null);
    if (!vehName.trim()) {
      setVehModalError('Vehicle title / fleet name is required.');
      return;
    }

    if (vehIssueDate.trim() && vehExpectedReturnDate.trim() && vehExpectedReturnDate.trim() < vehIssueDate.trim()) {
      setVehModalError('Expected return date cannot be earlier than the issue date.');
      return;
    }

    const resolvedCode = (
      vehCode.trim() || `VEH-${qatarYear}-${String(vehicles.length + 1).padStart(2, '0')}`
    ).toUpperCase();
    const dupCode = assets.some(
      a => a.id !== editingVehicleId && (a.assetCode || '').trim().toUpperCase() === resolvedCode
    );
    if (dupCode) {
      setVehModalError(`Fleet / Asset code "${resolvedCode}" already exists.`);
      return;
    }

    const cleanOdometer =
      vehOdometerKm.trim() === ''
        ? undefined
        : Math.max(0, Math.round(Number(vehOdometerKm) || 0));

    const cleanLocation = vehLocation.trim();
    if (cleanLocation) {
      saveLocationForFuture(cleanLocation);
    }
    const cleanProject = vehProject.trim();
    const cleanDepartment = vehDepartment.trim();
    const cleanIssueDate = vehIssueDate.trim();
    const cleanExpectedReturn = vehExpectedReturnDate.trim();

    let driverPatch: Partial<CompanyAsset> = {};
    if (vehDriverId === '__PRESERVED__' && vehPreservedDriver) {
      driverPatch = {
        assignedEmployeeId: vehPreservedDriver.id,
        assignedEmployeeName: vehPreservedDriver.name,
        assignedEmpNo: vehPreservedDriver.empNo,
        assignedUserRole: vehPreservedDriver.role,
        assignedRecipientType: vehPreservedDriver.recipientType,
        custodianId: vehPreservedDriver.id,
        custodianName: vehPreservedDriver.name,
        custodianEmpNo: vehPreservedDriver.empNo
      };
    } else if (vehDriverId) {
      const rec = recipientOptions.find(r => r.id === vehDriverId);
      if (rec) {
        driverPatch = {
          assignedEmployeeId: rec.id,
          assignedEmployeeName: rec.name,
          assignedEmpNo: rec.empNo,
          assignedUserRole: rec.role,
          assignedRecipientType: rec.recipientType,
          custodianId: rec.id,
          custodianName: rec.name,
          custodianEmpNo: rec.empNo
        };
      }
    } else {
      driverPatch = {
        assignedEmployeeId: '',
        assignedEmployeeName: '',
        assignedEmpNo: '',
        assignedUserRole: '',
        assignedRecipientType: undefined,
        custodianId: '',
        custodianName: '',
        custodianEmpNo: ''
      };
    }

    const canEditFinancialFields = embeddedInInventory || isFleetAdmin;

    // Non-admin operational edit from Fleet Management (never exposes or overwrites purchase price/depreciation)
    if (!canEditFinancialFields && editingVehicleId) {
      updateAsset(editingVehicleId, {
        assetCode: resolvedCode,
        plateNumber: vehPlate.trim() || undefined,
        name: vehName.trim(),
        makeModel: vehMakeModel.trim() || undefined,
        modelYear: Number(vehModelYear) || undefined,
        serialNumber: vehChassis.trim() || vehPlate.trim() || 'N/A',
        chassisNumber: vehChassis.trim() || undefined,
        fuelType: vehFuelType,
        currentOdometerKm: cleanOdometer,
        storageLocation: cleanLocation || undefined,
        project: cleanProject || undefined,
        department: cleanDepartment || undefined,
        issueDate: cleanIssueDate || undefined,
        expectedReturnDate: cleanExpectedReturn || undefined,
        ...driverPatch,
        condition: vehCondition,
        status: vehStatus,
        notes: vehNotes.trim() || undefined
      });
      setShowVehicleModal(false);
      return;
    }

    // Admin & Inventory editing validates purchase valuation & depreciation schedule
    const rawPurchase = Number(vehPurchaseValue);
    const rawSalvage = Number(vehSalvageValue);
    const rawPct = Number(vehDepPct);
    if (!Number.isFinite(rawPurchase) || rawPurchase < 0) {
      setVehModalError('Purchase value cannot be negative.');
      return;
    }
    if (!Number.isFinite(rawSalvage) || rawSalvage < 0 || rawSalvage > rawPurchase) {
      setVehModalError('Salvage floor must be between QAR 0 and the purchase value.');
      return;
    }
    if (!Number.isFinite(rawPct) || rawPct < 0 || rawPct > 100) {
      setVehModalError('Yearly depreciation rate must be between 0% and 100%.');
      return;
    }

    const cleanPct = Math.max(0, Math.min(100, rawPct));
    const cleanPurchaseVal = Math.max(0, rawPurchase);
    const cleanSalvageVal = Math.max(0, Math.min(cleanPurchaseVal, rawSalvage));

    if (editingVehicleId) {
      updateAsset(editingVehicleId, {
        assetCode: resolvedCode,
        plateNumber: vehPlate.trim() || undefined,
        name: vehName.trim(),
        makeModel: vehMakeModel.trim() || undefined,
        modelYear: Number(vehModelYear) || undefined,
        serialNumber: vehChassis.trim() || vehPlate.trim() || 'N/A',
        chassisNumber: vehChassis.trim() || undefined,
        fuelType: vehFuelType,
        currentOdometerKm: cleanOdometer,
        purchaseDate: vehPurchaseDate,
        valueQAR: cleanPurchaseVal,
        annualDepreciationPct: cleanPct,
        salvageValueQAR: cleanSalvageVal,
        storageLocation: cleanLocation || undefined,
        project: cleanProject || undefined,
        department: cleanDepartment || undefined,
        issueDate: cleanIssueDate || undefined,
        expectedReturnDate: cleanExpectedReturn || undefined,
        ...driverPatch,
        condition: vehCondition,
        status: vehStatus,
        notes: vehNotes.trim() || undefined
      });
    } else if (embeddedInInventory || isFleetAdmin) {
      const initialDocs: AssetDocumentReminder[] = [];
      if (vehInitialIstimaraExp) {
        initialDocs.push({
          id: `doc-${Date.now()}-1`,
          docType: 'Istimara (Registration)',
          docNumber: vehPlate.trim() ? `IST-${vehPlate.replace(/\s+/g, '')}` : undefined,
          expiryDate: vehInitialIstimaraExp,
          reminderDaysBefore: 30
        });
      }
      if (vehInitialInsuranceExp) {
        initialDocs.push({
          id: `doc-${Date.now()}-2`,
          docType: 'Comprehensive Insurance',
          expiryDate: vehInitialInsuranceExp,
          reminderDaysBefore: 30
        });
      }

      addAsset({
        assetCode: resolvedCode,
        plateNumber: vehPlate.trim() || undefined,
        name: vehName.trim(),
        makeModel: vehMakeModel.trim() || undefined,
        modelYear: Number(vehModelYear) || undefined,
        category: 'Vehicles',
        serialNumber: vehChassis.trim() || vehPlate.trim() || 'N/A',
        chassisNumber: vehChassis.trim() || undefined,
        fuelType: vehFuelType,
        currentOdometerKm: cleanOdometer,
        purchaseDate: vehPurchaseDate,
        valueQAR: cleanPurchaseVal,
        annualDepreciationPct: cleanPct,
        salvageValueQAR: cleanSalvageVal,
        documentReminders: initialDocs,
        storageLocation: cleanLocation || undefined,
        project: cleanProject || undefined,
        department: cleanDepartment || undefined,
        issueDate: cleanIssueDate || undefined,
        expectedReturnDate: cleanExpectedReturn || undefined,
        ...driverPatch,
        condition: vehCondition,
        status: vehStatus,
        notes: vehNotes.trim() || undefined
      });
    }

    setShowVehicleModal(false);
  };

  // Open Company Asset Add / Edit Modal
  const openAddAssetModal = () => {
    setEditingAssetId(null);
    setAstModalError(null);
    setAstCode(`AST-${qatarYear}-${String(companyAssets.length + 1).padStart(2, '0')}`);
    setAstName('');
    setAstCategory('Tools & Machinery');
    setAstSerial('');
    setAstPurchaseDate(todayDateStr);
    setAstPurchaseValue(3500);
    setAstDepPct(DEFAULT_ASSET_DEPRECIATION_PCT);
    setAstSalvageValue(0);
    setAstLocation('');
    setAstProject('');
    setAstDepartment('');
    setAstCustodianId('');
    setAstCustodianSearch('');
    setAstPreservedCustodian(null);
    setAstIssueDate('');
    setAstExpectedReturnDate('');
    setAstCondition('Good');
    setAstStatus('Available');
    setAstNotes('');
    setShowAssetModal(true);
  };

  const openEditAssetModal = (a: CompanyAsset) => {
    setEditingAssetId(a.id);
    setAstModalError(null);
    setAstCode(a.assetCode);
    setAstName(a.name);
    setAstCategory(a.category === 'Vehicles' || a.category === 'Equipment & Vehicles' ? 'Tools & Machinery' : a.category);
    setAstSerial(a.serialNumber || '');
    setAstPurchaseDate(a.purchaseDate || todayDateStr);
    setAstPurchaseValue(Number(a.valueQAR ?? a.value ?? 0));
    setAstDepPct(a.annualDepreciationPct ?? DEFAULT_ASSET_DEPRECIATION_PCT);
    setAstSalvageValue(Number(a.salvageValueQAR ?? 0));
    setAstLocation(a.storageLocation || '');
    setAstProject(a.project || '');
    setAstDepartment(a.department || '');
    setAstIssueDate(a.issueDate || '');
    setAstExpectedReturnDate(a.expectedReturnDate || '');
    setAstCustodianSearch('');

    const rawEmpId = a.assignedEmployeeId || a.custodianId || '';
    const rawEmpNo = a.assignedEmpNo || a.custodianEmpNo || '';
    const rawEmpName = a.assignedEmployeeName || a.custodianName || '';
    const matchedRecipient = recipientOptions.find(
      r => (rawEmpId && r.id === rawEmpId) || (rawEmpNo && r.empNo === rawEmpNo)
    );
    if (matchedRecipient) {
      setAstCustodianId(matchedRecipient.id);
      setAstPreservedCustodian(null);
    } else if (rawEmpName || rawEmpId) {
      setAstCustodianId('__PRESERVED__');
      setAstPreservedCustodian({
        id: rawEmpId || rawEmpNo || rawEmpName,
        name: rawEmpName || rawEmpId,
        empNo: rawEmpNo || '',
        role: a.assignedUserRole,
        recipientType: a.assignedRecipientType
      });
    } else {
      setAstCustodianId('');
      setAstPreservedCustodian(null);
    }

    setAstCondition(a.condition || 'Good');
    setAstStatus(a.status || 'Available');
    setAstNotes(a.notes || '');
    setShowAssetModal(true);
  };

  const handleSaveCompanyAsset = (e: React.FormEvent) => {
    e.preventDefault();
    setAstModalError(null);
    if (!astName.trim()) {
      setAstModalError('Asset / equipment name is required.');
      return;
    }

    if (astIssueDate.trim() && astExpectedReturnDate.trim() && astExpectedReturnDate.trim() < astIssueDate.trim()) {
      setAstModalError('Expected return date cannot be earlier than the issue date.');
      return;
    }

    const resolvedCode = (
      astCode.trim() || `AST-${qatarYear}-${String(companyAssets.length + 1).padStart(2, '0')}`
    ).toUpperCase();
    const dupCode = assets.some(
      a => a.id !== editingAssetId && (a.assetCode || '').trim().toUpperCase() === resolvedCode
    );
    if (dupCode) {
      setAstModalError(`Asset code "${resolvedCode}" already exists.`);
      return;
    }

    const rawPurchase = Number(astPurchaseValue);
    const rawSalvage = Number(astSalvageValue);
    const rawPct = Number(astDepPct);
    if (!Number.isFinite(rawPurchase) || rawPurchase < 0) {
      setAstModalError('Purchase value cannot be negative.');
      return;
    }
    if (!Number.isFinite(rawSalvage) || rawSalvage < 0 || rawSalvage > rawPurchase) {
      setAstModalError('Salvage floor must be between QAR 0 and the purchase value.');
      return;
    }
    if (!Number.isFinite(rawPct) || rawPct < 0 || rawPct > 100) {
      setAstModalError('Yearly depreciation rate must be between 0% and 100%.');
      return;
    }

    const cleanPct = Math.max(0, Math.min(100, rawPct));
    const cleanPurchaseVal = Math.max(0, rawPurchase);
    const cleanSalvageVal = Math.max(0, Math.min(cleanPurchaseVal, rawSalvage));
    const cleanLocation = astLocation.trim();
    if (cleanLocation) {
      saveLocationForFuture(cleanLocation);
    }

    let custodianPatch: Partial<CompanyAsset> = {};
    if (astCustodianId === '__PRESERVED__' && astPreservedCustodian) {
      custodianPatch = {
        assignedEmployeeId: astPreservedCustodian.id,
        assignedEmployeeName: astPreservedCustodian.name,
        assignedEmpNo: astPreservedCustodian.empNo,
        assignedUserRole: astPreservedCustodian.role,
        assignedRecipientType: astPreservedCustodian.recipientType,
        custodianId: astPreservedCustodian.id,
        custodianName: astPreservedCustodian.name,
        custodianEmpNo: astPreservedCustodian.empNo
      };
    } else if (astCustodianId) {
      const rec = recipientOptions.find(r => r.id === astCustodianId);
      if (rec) {
        custodianPatch = {
          assignedEmployeeId: rec.id,
          assignedEmployeeName: rec.name,
          assignedEmpNo: rec.empNo,
          assignedUserRole: rec.role,
          assignedRecipientType: rec.recipientType,
          custodianId: rec.id,
          custodianName: rec.name,
          custodianEmpNo: rec.empNo
        };
      }
    } else {
      custodianPatch = {
        assignedEmployeeId: '',
        assignedEmployeeName: '',
        assignedEmpNo: '',
        assignedUserRole: '',
        assignedRecipientType: undefined,
        custodianId: '',
        custodianName: '',
        custodianEmpNo: ''
      };
    }

    const commonFields: Partial<CompanyAsset> = {
      assetCode: resolvedCode,
      name: astName.trim(),
      category: astCategory,
      serialNumber: astSerial.trim() || 'N/A',
      purchaseDate: astPurchaseDate,
      valueQAR: cleanPurchaseVal,
      annualDepreciationPct: cleanPct,
      salvageValueQAR: cleanSalvageVal,
      storageLocation: cleanLocation || undefined,
      project: astProject.trim() || undefined,
      department: astDepartment.trim() || undefined,
      issueDate: astIssueDate.trim() || undefined,
      expectedReturnDate: astExpectedReturnDate.trim() || undefined,
      ...custodianPatch,
      condition: astCondition,
      status: astStatus,
      notes: astNotes.trim() || undefined
    };

    if (editingAssetId) {
      updateAsset(editingAssetId, commonFields);
    } else {
      addAsset(commonFields as Omit<CompanyAsset, 'id'>);
    }

    setShowAssetModal(false);
  };

  // Batch Apply Yearly Depreciation %
  const handleApplyBatchDepreciation = () => {
    const rate = Number(batchDepRate);
    if (isNaN(rate) || rate < 0 || rate > 100) return;
    const targets = activeSection === 'vehicles' ? vehicles : companyAssets;
    targets.forEach(item => {
      updateAsset(item.id, { annualDepreciationPct: rate });
    });
    setShowBatchDepPanel(false);
    setBatchNotice(
      `Updated annual depreciation rate to ${rate}% across all ${targets.length} ${activeSection === 'vehicles' ? 'fleet vehicles' : 'company assets'}.`
    );
    setTimeout(() => setBatchNotice(null), 4000);
  };

  // Save inline depreciation %
  const handleSaveInlineDep = (assetId: string) => {
    const val = Number(inlineDepValue);
    if (!isNaN(val) && val >= 0 && val <= 100) {
      updateAsset(assetId, { annualDepreciationPct: val });
    }
    setInlineDepAssetId(null);
  };

  // Document Reminder Operations
  const handleAddVehicleDoc = (e: React.FormEvent) => {
    e.preventDefault();
    setDocModalError(null);
    if (!managingDocsVehicle || !newDocExpiryDate) {
      setDocModalError('Document expiry date is required.');
      return;
    }
    if (newDocIssueDate && newDocExpiryDate < newDocIssueDate) {
      setDocModalError('Expiry date cannot be earlier than the document issue date.');
      return;
    }

    const entry: AssetDocumentReminder = {
      id: `doc-${Date.now()}`,
      docType: newDocType,
      docNumber: newDocNumber.trim() || undefined,
      issueDate: newDocIssueDate || undefined,
      expiryDate: newDocExpiryDate,
      reminderDaysBefore: Math.max(1, Number(newDocReminderDays) || 30),
      notes: newDocNotes.trim() || undefined
    };

    const existing = managingDocsVehicle.documentReminders || [];
    updateAsset(managingDocsVehicle.id, {
      documentReminders: [...existing, entry]
    });

    setNewDocNumber('');
    setNewDocExpiryDate('');
    setNewDocNotes('');
  };

  const handleRenewVehicleDoc = (vehicle: CompanyAsset, docId: string) => {
    const existing = vehicle.documentReminders || [];
    const updated = existing.map(doc => {
      if (doc.id !== docId) return doc;
      return {
        ...doc,
        issueDate: todayDateStr,
        expiryDate: addOneYearToDateStr(doc.expiryDate),
        lastRenewedDate: todayDateStr
      };
    });
    updateAsset(vehicle.id, { documentReminders: updated });
  };

  const handleDeleteVehicleDoc = (vehicle: CompanyAsset, docId: string) => {
    const existing = vehicle.documentReminders || [];
    updateAsset(vehicle.id, {
      documentReminders: existing.filter(d => d.id !== docId)
    });
  };

  const handleUpdateDocReminderLead = (vehicle: CompanyAsset, docId: string, leadDays: number) => {
    const existing = vehicle.documentReminders || [];
    updateAsset(vehicle.id, {
      documentReminders: existing.map(d =>
        d.id === docId ? { ...d, reminderDaysBefore: Math.max(1, Math.min(180, leadDays || 30)) } : d
      )
    });
  };

  // Custody Issue / Return Handlers (Issue modal strictly blank with no pre-filled defaults)
  const openIssueModal = (asset: CompanyAsset) => {
    setIssuingAsset(asset);
    setIssueModalError(null);
    setIssueRecipientSearch('');
    setShowRecipientList(false);
    setIssueEmployeeId('');
    setIssueDate('');
    setIssueProject('');
    setIssueLocation('');
    setIssueExpectedReturn('');
    setIssueCondition('');
    setIssueOdometer('');
    setIssueAccessories('');
    setIssueNotes('');
  };

  const handleConfirmIssue = (e: React.FormEvent) => {
    e.preventDefault();
    setIssueModalError(null);
    if (!issuingAsset || !issueEmployeeId) {
      setIssueModalError('Please select a recipient employee or user.');
      return;
    }
    const parsedOdo = issueOdometer.trim() !== '' ? Number(issueOdometer) : undefined;
    if (parsedOdo !== undefined && (Number.isNaN(parsedOdo) || parsedOdo < 0)) {
      setIssueModalError('Odometer reading cannot be negative.');
      return;
    }
    if (issueDate.trim() && issueExpectedReturn.trim() && issueExpectedReturn.trim() < issueDate.trim()) {
      setIssueModalError('Expected return date cannot be earlier than the issue date.');
      return;
    }
    const rec = recipientOptions.find(r => r.id === issueEmployeeId);
    const cleanLoc = issueLocation.trim();
    if (cleanLoc) {
      saveLocationForFuture(cleanLoc);
    }
    issueItemToEmployee({
      employeeId: issueEmployeeId,
      assetId: issuingAsset.id,
      quantity: 1,
      issueType: isVehicleAsset(issuingAsset) ? 'Vehicle & Heavy Fleet Custody' : 'Returnable Custody',
      issueDate: issueDate.trim(),
      expectedReturnDate: issueExpectedReturn.trim() || undefined,
      workLocation: cleanLoc || undefined,
      storageLocation: cleanLoc || undefined,
      project: issueProject.trim() || undefined,
      notes: issueNotes.trim() || undefined,
      conditionOnIssue: issueCondition || undefined,
      odometerOnIssue: parsedOdo,
      accessoriesIncluded: issueAccessories.trim() || undefined,
      recipientType: rec?.recipientType,
      recipientName: rec?.name,
      recipientEmpNo: rec?.empNo,
      recipientRole: rec?.role,
      preserveEmptyFields: true
    });
    setIssuingAsset(null);
  };

  const openReturnModal = (asset: CompanyAsset) => {
    setReturningAsset(asset);
    setReturnModalError(null);
    setReturnDate(todayDateStr);
    setReturnCondition(asset.condition || 'Good');
    setReturnOdometer(asset.currentOdometerKm !== undefined ? String(asset.currentOdometerKm) : '');
    setReturnNotes('');
  };

  const handleConfirmReturn = (e: React.FormEvent) => {
    e.preventDefault();
    setReturnModalError(null);
    if (!returningAsset) return;
    const effectiveReturnDate = returnDate || todayDateStr;
    if (returningAsset.issueDate && effectiveReturnDate < returningAsset.issueDate) {
      setReturnModalError(`Return date (${effectiveReturnDate}) cannot be earlier than the issue date (${returningAsset.issueDate}).`);
      return;
    }
    const parsedOdo = returnOdometer.trim() !== '' ? Number(returnOdometer) : undefined;
    if (parsedOdo !== undefined && (Number.isNaN(parsedOdo) || parsedOdo < 0)) {
      setReturnModalError('Return odometer reading cannot be negative.');
      return;
    }
    if (
      parsedOdo !== undefined &&
      returningAsset.currentOdometerKm !== undefined &&
      parsedOdo < returningAsset.currentOdometerKm
    ) {
      setReturnModalError(
        `Return odometer (${parsedOdo.toLocaleString()} km) cannot be less than issue odometer (${returningAsset.currentOdometerKm.toLocaleString()} km).`
      );
      return;
    }
    const extra = {
      odometerOnReturn: parsedOdo,
      returnDate: effectiveReturnDate,
      returnedBy: currentUser?.name || 'Fleet / Asset Officer'
    };
    const activeIssuance = itemIssuances.find(
      i =>
        i.status === 'Issued / In Use' &&
        (i.assetId === returningAsset.id || (i.itemCode && i.itemCode === returningAsset.assetCode))
    );
    if (activeIssuance) {
      returnIssuedItem(activeIssuance.id, returnCondition as any, returnNotes, extra);
    } else {
      returnAsset(returningAsset.id, returnCondition, returnNotes, extra);
    }
    setReturningAsset(null);
  };

  const sectionCustodyHistory = useMemo(() => {
    const targetList = activeSection === 'vehicles' ? vehicles : companyAssets;
    const rows: Array<{ asset: CompanyAsset; entry: AssetCustodyHistoryEntry }> = [];
    targetList.forEach(asset => {
      getAssetCustodyHistory(asset, itemIssuances).forEach(entry => {
        if (historyStatusFilter !== 'All' && entry.status !== historyStatusFilter) return;
        if (searchTerm.trim()) {
          const q = searchTerm.trim().toLowerCase();
          const match =
            asset.assetCode.toLowerCase().includes(q) ||
            asset.name.toLowerCase().includes(q) ||
            (asset.plateNumber || '').toLowerCase().includes(q) ||
            entry.recipientName.toLowerCase().includes(q) ||
            entry.recipientEmpNo.toLowerCase().includes(q) ||
            (entry.voucherNumber || '').toLowerCase().includes(q);
          if (!match) return;
        }
        rows.push({ asset, entry });
      });
    });
    return rows.sort((a, b) => {
      if (a.entry.status !== b.entry.status) return a.entry.status === 'Issued' ? -1 : 1;
      const dA = a.entry.returnDate || a.entry.issueDate || '';
      const dB = b.entry.returnDate || b.entry.issueDate || '';
      return dB.localeCompare(dA);
    });
  }, [activeSection, vehicles, companyAssets, itemIssuances, historyStatusFilter, searchTerm]);

  const getCategoryIcon = (cat: CompanyAsset['category']) => {
    switch (cat) {
      case 'IT Equipment':
        return <Laptop className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
      case 'Mobile & Connectivity':
        return <Smartphone className="w-3.5 h-3.5 text-violet-400 shrink-0" />;
      case 'Tools & Machinery':
        return <Wrench className="w-3.5 h-3.5 text-amber-400 shrink-0" />;
      case 'Safety & PPE':
        return <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />;
      case 'Office Furniture':
        return <Building2 className="w-3.5 h-3.5 text-slate-300 shrink-0" />;
      default:
        return <HardDrive className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
    }
  };

  const fmtQAR = (val: number) =>
    `QAR ${val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="space-y-5 max-w-[1600px] mx-auto">
      {/* Module Header */}
      {embeddedInInventory && activeSection === 'assets' ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Company Assets &amp; Equipment Register</span>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Fixed machinery, IT hardware &amp; tools register with daily prorated depreciation, current book value, and employee custody tracking.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowBatchDepPanel(p => !p)}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Set Yearly Dep. %</span>
            </button>

            <button
              type="button"
              onClick={openAddAssetModal}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-lg shadow-amber-500/10"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Register Asset</span>
            </button>
          </div>
        </div>
      ) : embeddedInInventory && activeSection === 'vehicles' ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
              <Truck className="w-4 h-4 text-teal-400 shrink-0" />
              <span>Vehicles Asset Register &amp; Depreciation</span>
            </h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Register company vehicles with purchase cost, daily depreciation &amp; book value. Registered vehicle details (without price) are automatically added to Fleet Management.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowBatchDepPanel(p => !p)}
              className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>Set Yearly Dep. %</span>
            </button>

            <button
              type="button"
              onClick={openAddVehicleModal}
              className="px-4 py-2 bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-xs rounded-xl transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-lg shadow-teal-500/10"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Register Vehicle</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-teal-400 text-xs font-semibold uppercase tracking-wider mb-1">
              {activeSection === 'vehicles' ? <Truck className="w-4 h-4 shrink-0" /> : <HardDrive className="w-4 h-4 shrink-0" />}
              <span>{activeSection === 'vehicles' ? 'Vehicle Management Division' : 'Inventory • Fixed Equipment & Assets'}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              {activeSection === 'vehicles' ? 'Vehicle Management & Fleet Operations' : 'Company Assets & Equipment'}
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              {activeSection === 'vehicles'
                ? 'Operational fleet register, custody tracking, service scheduling, maintenance, fuel, fines, accidents & document renewals (vehicles and prices are registered under Inventory → Vehicles).'
                : 'Dedicated fixed equipment & IT hardware register with daily depreciation valuation and employee custody tracking.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {activeSection === 'vehicles' && !hasAnyFleetRecords && vehicles.length > 0 && canEditSub('veh-service') && (
              <button
                type="button"
                onClick={() => {
                  const res = seedSampleFleetData();
                  setBatchNotice(`Loaded ${res.added} sample fleet records across vehicles.`);
                }}
                className="px-3.5 py-2 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" />
                <span>Load Sample Fleet Data</span>
              </button>
            )}
            {activeSection === 'vehicles' && hasSampleFleetRecords && canEditSub('veh-service') && (
              <button
                type="button"
                onClick={() => {
                  const removed = clearSampleFleetData();
                  setBatchNotice(`Removed ${removed} sample fleet records.`);
                }}
                className="px-3 py-2 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Clear Sample Data</span>
              </button>
            )}
            {activeSection === 'assets' && (
              <>
                <button
                  type="button"
                  onClick={() => setShowBatchDepPanel(p => !p)}
                  className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>Set Yearly Dep. %</span>
                </button>
                <button
                  type="button"
                  onClick={openAddAssetModal}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer shadow-lg shadow-amber-500/10"
                >
                  <Plus className="w-4 h-4 shrink-0" />
                  <span>Register Asset</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Batch Yearly Depreciation Configurator (Inventory Assets / Inventory Vehicles only) */}
      {showBatchDepPanel && (activeSection === 'assets' || embeddedInInventory) && (
        <div className="bg-slate-900 border border-amber-500/30 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <Percent className="w-3.5 h-3.5 shrink-0" />
              <span>
                Management Depreciation Policy —{' '}
                {activeSection === 'vehicles' ? 'Vehicles & Fleet Register' : 'Company Assets & Equipment'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Daily depreciation is calculated continuously as <span className="font-mono text-slate-200">(Purchase Value × Yearly %) ÷ 365</span> per day since purchase date, reducing management book value day by day.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="flex items-center gap-1.5 bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5">
              <span className="text-[11px] text-slate-400 whitespace-nowrap">Yearly Rate:</span>
              <input
                type="number"
                min="0"
                max="100"
                step="0.5"
                value={batchDepRate}
                onChange={e => setBatchDepRate(e.target.value)}
                className="w-16 bg-transparent text-amber-300 font-mono font-bold text-xs outline-none text-right tabular-nums"
              />
              <span className="text-xs text-slate-400 font-bold">%</span>
            </div>

            <button
              type="button"
              onClick={handleApplyBatchDepreciation}
              className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              Apply to All {activeSection === 'vehicles' ? vehicles.length : companyAssets.length} Units
            </button>

            <button
              type="button"
              onClick={() => setShowBatchDepPanel(false)}
              className="p-2 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              aria-label="Close depreciation panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {batchNotice && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-4 py-2.5 text-xs text-emerald-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{batchNotice}</span>
          </div>
          <button type="button" onClick={() => setBatchNotice(null)} className="text-emerald-300/80 hover:text-white cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* ================================================================= */}
      {/* SECTION 1: VEHICLES (INVENTORY REGISTER vs FLEET MANAGEMENT)      */}
      {/* ================================================================= */}
      {activeSection === 'vehicles' && (
        <>
          {/* Fleet Management Suite Navigation Bar (shown in Vehicle Management, NOT in Inventory Vehicles tab) */}
          {!embeddedInInventory && (
            <>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-2 flex items-center gap-1.5 overflow-x-auto">
                {[
                  { id: 'dashboard' as FleetSubTabKey, label: 'Fleet Tracker', icon: Gauge, badge: fleetAlertsSummary.totalActionableAlerts, badgeTone: 'amber', visible: true },
                  { id: 'register' as FleetSubTabKey, label: 'Fleet Register & Custody', icon: Truck, badge: vehicles.length, badgeTone: 'slate', visible: canViewSub('veh-register') },
                  { id: 'service' as FleetSubTabKey, label: 'Service & Scheduling', icon: CalendarClock, badge: fleetAlertsSummary.overdueServices + fleetAlertsSummary.dueSoonServices, badgeTone: fleetAlertsSummary.overdueServices > 0 ? 'rose' : 'amber', visible: canViewSub('veh-service') },
                  { id: 'maintenance' as FleetSubTabKey, label: 'Maintenance Log', icon: Wrench, badge: fleetMaintenanceRecords.length, badgeTone: 'slate', visible: canViewSub('veh-maintenance') },
                  { id: 'parts' as FleetSubTabKey, label: 'Parts & Tyres', icon: Cog, badge: fleetAlertsSummary.warrantyExpiring + fleetAlertsSummary.tyreBatteryDue, badgeTone: 'amber', visible: canViewSub('veh-parts') },
                  { id: 'accidents' as FleetSubTabKey, label: 'Accidents & Fines', icon: ShieldAlert, badge: fleetAlertsSummary.openAccidentsCount + fleetAlertsSummary.unpaidFinesCount, badgeTone: 'rose', visible: canViewSub('veh-accidents') },
                  { id: 'fuel' as FleetSubTabKey, label: 'Fuel & Odometer', icon: Fuel, badge: fleetFuelEntries.length, badgeTone: 'slate', visible: canViewSub('veh-fuel') },
                  { id: 'documents' as FleetSubTabKey, label: 'Insurance & Permits', icon: FileCheck2, badge: fleetAlertsSummary.expiredDocs + fleetAlertsSummary.expiringDocs30, badgeTone: fleetAlertsSummary.expiredDocs > 0 ? 'rose' : 'amber', visible: canViewSub('veh-documents') },
                  { id: 'costs' as FleetSubTabKey, label: 'Costs & Reports', icon: BarChart3, badge: 0, badgeTone: 'slate', visible: canViewSub('veh-costs') }
                ]
                  .filter(t => t.visible)
                  .map(tab => {
                    const Icon = tab.icon;
                    const active = fleetSubTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setFleetSubTab(tab.id)}
                        className={`px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-teal-500 text-slate-950 shadow-md shadow-teal-500/20'
                            : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{tab.label}</span>
                        {tab.badge > 0 && (
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                              active
                                ? 'bg-slate-950/30 text-slate-950'
                                : tab.badgeTone === 'rose'
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                  : tab.badgeTone === 'amber'
                                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                    : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {tab.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>

              {preselectedVehicleId && fleetSubTab !== 'dashboard' && fleetSubTab !== 'register' && (
                <div className="bg-teal-500/10 border border-teal-500/30 rounded-xl px-3.5 py-2 text-xs text-teal-200 flex items-center justify-between gap-2">
                  <span>
                    Filtered to vehicle:{' '}
                    <strong className="font-mono text-white">
                      {(() => {
                        const v = vehicles.find(x => x.id === preselectedVehicleId);
                        return v ? `${v.assetCode} (${v.plateNumber || v.name})` : preselectedVehicleId;
                      })()}
                    </strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreselectedVehicleId('')}
                    className="text-teal-300 hover:text-white underline text-[11px] font-semibold cursor-pointer"
                  >
                    Show All Vehicles
                  </button>
                </div>
              )}

              <Suspense
                fallback={
                  <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
                    Loading fleet module...
                  </div>
                }
              >
                {fleetSubTab === 'dashboard' && (
                  <FleetDashboardTab onNavigateTab={navigateFleetSubTab} />
                )}
                {fleetSubTab === 'service' && canViewSub('veh-service') && (
                  <FleetServiceTab
                    canEdit={canEditSub('veh-service')}
                    isAdmin={isFleetAdmin}
                    preselectedVehicleId={preselectedVehicleId || undefined}
                  />
                )}
                {fleetSubTab === 'maintenance' && canViewSub('veh-maintenance') && (
                  <FleetMaintenanceTab
                    canEdit={canEditSub('veh-maintenance')}
                    isAdmin={isFleetAdmin}
                    preselectedVehicleId={preselectedVehicleId || undefined}
                  />
                )}
                {fleetSubTab === 'parts' && canViewSub('veh-parts') && (
                  <FleetPartsTab
                    canEdit={canEditSub('veh-parts')}
                    isAdmin={isFleetAdmin}
                    preselectedVehicleId={preselectedVehicleId || undefined}
                  />
                )}
                {fleetSubTab === 'accidents' && canViewSub('veh-accidents') && (
                  <FleetAccidentsFinesTab
                    canEdit={canEditSub('veh-accidents')}
                    isAdmin={isFleetAdmin}
                    preselectedVehicleId={preselectedVehicleId || undefined}
                  />
                )}
                {fleetSubTab === 'fuel' && canViewSub('veh-fuel') && (
                  <FleetFuelLogTab
                    canEdit={canEditSub('veh-fuel')}
                    isAdmin={isFleetAdmin}
                    preselectedVehicleId={preselectedVehicleId || undefined}
                  />
                )}
                {fleetSubTab === 'documents' && canViewSub('veh-documents') && (
                  <FleetInsuranceDocsTab
                    canEdit={canEditSub('veh-documents')}
                    isAdmin={isFleetAdmin}
                    preselectedVehicleId={preselectedVehicleId || undefined}
                  />
                )}
                {fleetSubTab === 'costs' && canViewSub('veh-costs') && (
                  <FleetCostsReportsTab
                    preselectedVehicleId={preselectedVehicleId || undefined}
                  />
                )}
              </Suspense>
            </>
          )}

          {(embeddedInInventory || (fleetSubTab === 'register' && canViewSub('veh-register'))) && (
            <>
          {/* 4 KPI Cards: Asset Valuation in Inventory vs Operational Status in Fleet Management */}
          {embeddedInInventory ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-medium">Registered Vehicles</span>
                <Truck className="w-4 h-4 text-teal-400 shrink-0" />
              </div>
              <p className="text-2xl font-bold text-white mt-1.5 font-mono tabular-nums">
                {vehicleMetrics.count} Vehicles
              </p>
              <span className="text-[11px] text-slate-400 mt-1 block">
                {vehicleMetrics.issuedCount} assigned • {vehicleMetrics.availableCount} yard standby
                {vehicleMetrics.maintenanceCount > 0 ? ` • ${vehicleMetrics.maintenanceCount} workshop` : ''}
              </span>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-medium">Original Purchase Value</span>
                <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <p className="text-2xl font-bold text-slate-100 mt-1.5 font-mono tabular-nums">
                {fmtQAR(vehicleMetrics.totalPurchase)}
              </p>
              <span className="text-[11px] text-slate-400 mt-1 block">
                Total fleet acquisition cost
              </span>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-medium">Current Value (After Dep.)</span>
                <TrendingDown className="w-4 h-4 text-emerald-400 shrink-0" />
              </div>
              <p className="text-2xl font-bold text-emerald-400 mt-1.5 font-mono tabular-nums">
                {fmtQAR(vehicleMetrics.totalCurrent)}
              </p>
              <span className="text-[11px] text-amber-300 mt-1 block font-mono tabular-nums">
                -{fmtQAR(vehicleMetrics.totalDailyDep)}/day • -{fmtQAR(vehicleMetrics.totalAccumDep)} accum.
              </span>
            </div>

            <button
              type="button"
              onClick={() => setDocAlertFilter(prev => (prev === 'alerts-only' ? 'all' : 'alerts-only'))}
              className={`text-left bg-slate-900 border p-4 rounded-2xl transition cursor-pointer ${
                docAlertFilter === 'alerts-only'
                  ? 'border-amber-500/60 bg-amber-500/5'
                  : 'border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-medium">Document Renewal Alerts</span>
                <FileWarning
                  className={`w-4 h-4 shrink-0 ${
                    vehicleMetrics.expiredDocs > 0
                      ? 'text-rose-400'
                      : vehicleMetrics.dueSoonDocs > 0
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                  }`}
                />
              </div>
              <p
                className={`text-2xl font-bold mt-1.5 font-mono tabular-nums ${
                  vehicleMetrics.expiredDocs > 0
                    ? 'text-rose-400'
                    : vehicleMetrics.dueSoonDocs > 0
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                }`}
              >
                {vehicleMetrics.totalDocAlerts} Alerts
              </p>
              <span className="text-[11px] text-slate-400 mt-1 block">
                {vehicleMetrics.expiredDocs} expired • {vehicleMetrics.dueSoonDocs} due soon
                {docAlertFilter === 'alerts-only' ? ' (Filtered)' : ' (Click to filter)'}
              </span>
            </button>
          </div>
          ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-medium">Fleet Units</span>
                <Truck className="w-4 h-4 text-teal-400 shrink-0" />
              </div>
              <p className="text-2xl font-bold text-white mt-1.5 font-mono tabular-nums">
                {vehicleMetrics.count} Vehicles
              </p>
              <span className="text-[11px] text-slate-400 mt-1 block">
                Auto-synced from Inventory Vehicles (no price)
              </span>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-medium">Driver Custody</span>
                <UserCheck className="w-4 h-4 text-sky-400 shrink-0" />
              </div>
              <p className="text-2xl font-bold text-sky-300 mt-1.5 font-mono tabular-nums">
                {vehicleMetrics.issuedCount} Assigned
              </p>
              <span className="text-[11px] text-slate-400 mt-1 block">
                {vehicleMetrics.availableCount} available in yard
              </span>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-medium">Workshop / Maintenance</span>
                <Wrench className="w-4 h-4 text-amber-400 shrink-0" />
              </div>
              <p className="text-2xl font-bold text-amber-300 mt-1.5 font-mono tabular-nums">
                {vehicleMetrics.maintenanceCount} In Service
              </p>
              <span className="text-[11px] text-slate-400 mt-1 block">
                {vehicleMetrics.count - vehicleMetrics.maintenanceCount} active / standby
              </span>
            </div>

            <button
              type="button"
              onClick={() => setDocAlertFilter(prev => (prev === 'alerts-only' ? 'all' : 'alerts-only'))}
              className={`text-left bg-slate-900 border p-4 rounded-2xl transition cursor-pointer ${
                docAlertFilter === 'alerts-only'
                  ? 'border-amber-500/60 bg-amber-500/5'
                  : 'border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-medium">Document Renewal Alerts</span>
                <FileWarning
                  className={`w-4 h-4 shrink-0 ${
                    vehicleMetrics.expiredDocs > 0
                      ? 'text-rose-400'
                      : vehicleMetrics.dueSoonDocs > 0
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                  }`}
                />
              </div>
              <p
                className={`text-2xl font-bold mt-1.5 font-mono tabular-nums ${
                  vehicleMetrics.expiredDocs > 0
                    ? 'text-rose-400'
                    : vehicleMetrics.dueSoonDocs > 0
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                }`}
              >
                {vehicleMetrics.totalDocAlerts} Alerts
              </p>
              <span className="text-[11px] text-slate-400 mt-1 block">
                {vehicleMetrics.expiredDocs} expired • {vehicleMetrics.dueSoonDocs} due soon
                {docAlertFilter === 'alerts-only' ? ' (Filtered)' : ' (Click to filter)'}
              </span>
            </button>
          </div>
          )}

          {/* Vehicle Document Renewal Reminders Bar */}
          {allVehicleReminders.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-950/60">
                <div className="flex items-center gap-2">
                  <CalendarClock
                    className={`w-4 h-4 shrink-0 ${
                      urgentVehicleReminders.length > 0 ? 'text-amber-400' : 'text-emerald-400'
                    }`}
                  />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200">
                    Vehicle Document Renewal Reminders (Istimara, Insurance, Fahes & Permits)
                  </h2>
                  {urgentVehicleReminders.length > 0 && (
                    <span className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] font-bold tabular-nums">
                      {urgentVehicleReminders.length} Action Required
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setShowAllReminders(s => !s)}
                  className="text-xs font-semibold text-teal-400 hover:text-teal-300 transition whitespace-nowrap cursor-pointer"
                >
                  {showAllReminders
                    ? `Show Urgent Alerts Only (${urgentVehicleReminders.length})`
                    : `View All Scheduled Documents (${allVehicleReminders.length})`}
                </button>
              </div>

              {(showAllReminders ? allVehicleReminders : urgentVehicleReminders).length === 0 ? (
                <div className="px-4 py-4 text-xs text-emerald-300 flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 shrink-0" />
                  <span>
                    All tracked fleet documents are currently compliant outside their renewal alert windows.
                  </span>
                </div>
              ) : (
                <div className="divide-y divide-slate-800/80 max-h-64 overflow-y-auto">
                  {(showAllReminders ? allVehicleReminders : urgentVehicleReminders).map(({ vehicle, evalDoc }) => {
                    const isExpired = evalDoc.status === 'expired';
                    const isDueSoon = evalDoc.status === 'due-soon';
                    return (
                      <div
                        key={`${vehicle.id}-${evalDoc.doc.id}`}
                        className="px-4 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-3 hover:bg-slate-800/30 transition"
                      >
                        <div className="flex items-start sm:items-center gap-3 min-w-0">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide shrink-0 tabular-nums ${
                              isExpired
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                : isDueSoon
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                  : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            }`}
                          >
                            {isExpired
                              ? `Expired ${Math.abs(evalDoc.daysLeft || 0)}d ago`
                              : isDueSoon
                                ? `Due in ${evalDoc.daysLeft}d`
                                : `Valid (${evalDoc.daysLeft}d)`}
                          </span>

                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-100 flex flex-wrap items-center gap-1.5">
                              <span className="font-mono text-teal-400">{vehicle.plateNumber || vehicle.assetCode}</span>
                              <span className="text-slate-500">•</span>
                              <span className="truncate">{vehicle.name}</span>
                              <span className="text-slate-500">•</span>
                              <span className="text-amber-300">{evalDoc.doc.docType}</span>
                            </div>
                            <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono tabular-nums">
                              {evalDoc.doc.docNumber && <span>No: {evalDoc.doc.docNumber}</span>}
                              <span>Expires: {evalDoc.doc.expiryDate}</span>
                              <span>Reminder Window: {evalDoc.leadDays}d prior</span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleRenewVehicleDoc(vehicle, evalDoc.doc.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            title="Renew document for +1 year from today/expiry"
                          >
                            <RefreshCw className="w-3 h-3 shrink-0" />
                            <span>Renew +1 Yr</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setManagingDocsVehicleId(vehicle.id)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold transition whitespace-nowrap cursor-pointer"
                          >
                            Manage Docs
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Filter Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                placeholder="Search fleet by plate QTR, fleet code VEH-, make/model, driver, or yard..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-500 outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-xl px-3 py-2 outline-none"
              >
                <option value="All">All Vehicle Statuses</option>
                <option value="Issued">Issued / Assigned</option>
                <option value="Available">Available in Yard</option>
                <option value="Under Maintenance">Under Maintenance</option>
                <option value="Retired">Retired</option>
              </select>

              <select
                value={docAlertFilter}
                onChange={e => setDocAlertFilter(e.target.value as 'all' | 'alerts-only')}
                className="bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-xl px-3 py-2 outline-none"
              >
                <option value="all">All Document Statuses</option>
                <option value="alerts-only">With Renewal Alerts Only</option>
              </select>

              <button
                type="button"
                onClick={() => setShowSectionHistory(s => !s)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer ${
                  showSectionHistory
                    ? 'bg-teal-500/20 text-teal-300 border-teal-500/40'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-teal-500/40 hover:text-teal-300'
                }`}
              >
                <History className="w-3.5 h-3.5 shrink-0" />
                <span>Custody History ({sectionCustodyHistory.length})</span>
              </button>
            </div>
          </div>

          {/* Vehicles & Fleet Table (with Price/Valuation in Inventory vs Operational Specs without Price in Fleet) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4 whitespace-nowrap">Fleet Code &amp; Plate</th>
                    <th className="py-3 px-4 whitespace-nowrap">
                      {embeddedInInventory ? 'Vehicle & Driver' : 'Vehicle Specifications & Chassis'}
                    </th>
                    {embeddedInInventory ? (
                      <>
                        <th className="py-3 px-4 whitespace-nowrap">Purchase Date &amp; Age</th>
                        <th className="py-3 px-4 text-right whitespace-nowrap">Purchase Value</th>
                        <th className="py-3 px-4 text-right whitespace-nowrap">Yearly Dep. % &amp; /Day</th>
                        <th className="py-3 px-4 text-right whitespace-nowrap">Current Book Value</th>
                      </>
                    ) : (
                      <>
                        <th className="py-3 px-4 whitespace-nowrap">Odometer &amp; Condition</th>
                        <th className="py-3 px-4 whitespace-nowrap">Driver / Yard Location</th>
                      </>
                    )}
                    <th className="py-3 px-4 whitespace-nowrap">Document Renewal Status</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredVehicles.length === 0 ? (
                    <tr>
                      <td colSpan={embeddedInInventory ? 8 : 6} className="py-10 text-center text-slate-400 text-xs">
                        {embeddedInInventory ? (
                          <>
                            No vehicles registered match your current filter. Click{' '}
                            <strong className="text-teal-300">Register Vehicle</strong> to add one.
                          </>
                        ) : (
                          <>
                            No fleet vehicles match your current filter. Register vehicles under{' '}
                            <strong className="text-teal-300">Inventory → Company Assets &amp; Equipment → Vehicles</strong>.
                          </>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredVehicles.map(vehicle => {
                      const dep = calculateAssetDepreciation(vehicle);
                      const docSum = getAssetDocumentSummary(vehicle);
                      const isInlineEditing = inlineDepAssetId === vehicle.id;

                      return (
                        <tr key={vehicle.id} className="hover:bg-slate-800/40 transition">
                          <td className="py-3 px-4 align-top">
                            <div className="font-mono font-bold text-teal-400">{vehicle.assetCode}</div>
                            <div className="text-[11px] font-mono text-slate-200 mt-0.5">
                              {vehicle.plateNumber || 'No Plate'}
                            </div>
                            <span
                              className={`inline-block mt-1.5 px-2 py-0.5 rounded text-[10px] font-bold ${
                                vehicle.status === 'Issued'
                                  ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                                  : vehicle.status === 'Available'
                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                    : vehicle.status === 'Under Maintenance'
                                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                      : 'bg-slate-800 text-slate-400 border border-slate-700'
                              }`}
                            >
                              {vehicle.status}
                            </span>
                          </td>

                          <td className="py-3 px-4 align-top">
                            <div className="font-bold text-slate-100">{vehicle.name}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2">
                              {vehicle.makeModel && <span>{vehicle.makeModel}</span>}
                              {vehicle.modelYear && <span>• {vehicle.modelYear}</span>}
                              {vehicle.fuelType && <span>• {vehicle.fuelType}</span>}
                            </div>
                            {!embeddedInInventory && (vehicle.chassisNumber || vehicle.serialNumber) && (
                              <div className="text-[10px] font-mono text-slate-500 mt-1">
                                VIN/Chassis: {vehicle.chassisNumber || vehicle.serialNumber}
                              </div>
                            )}
                            {embeddedInInventory && (
                              <div className="text-[11px] mt-1.5 space-y-1">
                                {vehicle.assignedEmployeeName ? (
                                  <>
                                    <div className="text-sky-300 font-semibold flex flex-wrap items-center gap-1">
                                      <span>
                                        {vehicle.assignedRecipientType === 'User' ? 'User' : 'Custodian'}:{' '}
                                        {vehicle.assignedEmployeeName} ({vehicle.assignedEmpNo})
                                      </span>
                                      {vehicle.assignedUserRole && vehicle.assignedUserRole !== 'Employee' && (
                                        <span className="px-1.5 py-0.2 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30 text-[9px] font-bold">
                                          {vehicle.assignedUserRole}
                                        </span>
                                      )}
                                    </div>
                                    {(vehicle.issueDate || vehicle.currentOdometerKm !== undefined) && (
                                      <div className="text-[10px] text-slate-400 font-mono">
                                        {vehicle.issueDate ? `Issued: ${vehicle.issueDate}` : 'Issued'}
                                        {vehicle.currentOdometerKm !== undefined ? ` • ${vehicle.currentOdometerKm.toLocaleString()} km` : ''}
                                      </div>
                                    )}
                                  </>
                                ) : (
                                  <span className="text-slate-400 flex items-center gap-1">
                                    <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                                    <span>{vehicle.storageLocation || '—'}</span>
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          {embeddedInInventory ? (
                            <>
                              <td className="py-3 px-4 align-top font-mono tabular-nums">
                                <div className="text-slate-200">{vehicle.purchaseDate || 'N/A'}</div>
                                <div className="text-[11px] text-slate-400 mt-0.5">
                                  {dep.daysOwned.toLocaleString()} days owned
                                </div>
                                {dep.salvageValue > 0 && (
                                  <div className="text-[10px] text-slate-500 mt-0.5">
                                    Salvage floor: QAR {dep.salvageValue.toLocaleString()}
                                  </div>
                                )}
                              </td>

                              <td className="py-3 px-4 align-top text-right font-mono font-semibold text-slate-200 tabular-nums whitespace-nowrap">
                                {fmtQAR(dep.purchaseValue)}
                              </td>

                              <td className="py-3 px-4 align-top text-right font-mono tabular-nums">
                                {isInlineEditing ? (
                                  <div className="flex items-center justify-end gap-1">
                                    <input
                                      type="number"
                                      min="0"
                                      max="100"
                                      step="0.5"
                                      autoFocus
                                      value={inlineDepValue}
                                      onChange={e => setInlineDepValue(e.target.value)}
                                      onKeyDown={e => {
                                        if (e.key === 'Enter') handleSaveInlineDep(vehicle.id);
                                        if (e.key === 'Escape') setInlineDepAssetId(null);
                                      }}
                                      className="w-16 bg-slate-950 border border-amber-500 rounded px-1.5 py-0.5 text-right text-xs text-amber-300 outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleSaveInlineDep(vehicle.id)}
                                      className="p-1 bg-emerald-500/20 text-emerald-300 rounded hover:bg-emerald-500/30 cursor-pointer"
                                      title="Save rate"
                                    >
                                      <Check className="w-3 h-3" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInlineDepAssetId(vehicle.id);
                                      setInlineDepValue(String(dep.annualDepreciationPct));
                                    }}
                                    className="inline-flex items-center gap-1 text-amber-300 font-bold hover:underline cursor-pointer"
                                    title="Click to adjust yearly depreciation %"
                                  >
                                    <span>{dep.annualDepreciationPct}% / yr</span>
                                    <Edit3 className="w-3 h-3 opacity-70" />
                                  </button>
                                )}
                                <div className="text-[11px] text-rose-300/90 mt-0.5 whitespace-nowrap">
                                  -QAR {dep.dailyDepreciation.toFixed(2)} / day
                                </div>
                              </td>

                              <td className="py-3 px-4 align-top text-right font-mono tabular-nums">
                                <div className="text-sm font-bold text-emerald-400 whitespace-nowrap">
                                  {fmtQAR(dep.currentValue)}
                                </div>
                                <div className="text-[10px] text-slate-400 mt-0.5 whitespace-nowrap">
                                  -QAR {dep.accumulatedDepreciation.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ({dep.depreciatedPct}%)
                                </div>
                              </td>
                            </>
                          ) : (
                            <>
                              <td className="py-3 px-4 align-top font-mono tabular-nums">
                                <div className="text-slate-100 font-semibold">
                                  {vehicle.currentOdometerKm !== undefined
                                    ? `${vehicle.currentOdometerKm.toLocaleString()} km`
                                    : 'Odometer N/R'}
                                </div>
                                <div className="mt-1">
                                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-sans font-semibold text-slate-300">
                                    Condition: {vehicle.condition}
                                  </span>
                                </div>
                                {vehicle.notes && (
                                  <div className="text-[10px] font-sans text-slate-400 mt-1 max-w-[200px] truncate">
                                    {vehicle.notes}
                                  </div>
                                )}
                              </td>

                              <td className="py-3 px-4 align-top">
                                <div className="text-[11px] space-y-1">
                                  {vehicle.assignedEmployeeName ? (
                                    <>
                                      <div className="text-sky-300 font-semibold flex flex-wrap items-center gap-1">
                                        <span>
                                          {vehicle.assignedRecipientType === 'User' ? 'User' : 'Custodian'}:{' '}
                                          {vehicle.assignedEmployeeName}
                                          {vehicle.assignedEmpNo ? ` (${vehicle.assignedEmpNo})` : ''}
                                        </span>
                                        {vehicle.assignedUserRole && vehicle.assignedUserRole !== 'Employee' && (
                                          <span className="px-1.5 py-0.2 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30 text-[9px] font-bold">
                                            {vehicle.assignedUserRole}
                                          </span>
                                        )}
                                      </div>
                                      {vehicle.issueDate && (
                                        <div className="text-[10px] text-slate-400 font-mono">
                                          Issued: {vehicle.issueDate}
                                        </div>
                                      )}
                                      {(() => {
                                        const dcf =
                                          (vehicle.assignedEmployeeId &&
                                            openSeparationByEmpKey.get(vehicle.assignedEmployeeId.toLowerCase())) ||
                                          (vehicle.assignedEmpNo &&
                                            openSeparationByEmpKey.get(`no:${vehicle.assignedEmpNo.toLowerCase()}`));
                                        return dcf ? (
                                          <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] font-bold">
                                            <AlertTriangle className="w-3 h-3 shrink-0" />
                                            <span>DCF Return Pending ({dcf.refNo})</span>
                                          </div>
                                        ) : null;
                                      })()}
                                      {vehicle.storageLocation && (
                                        <span className="text-slate-300 flex items-center gap-1">
                                          <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                                          <span>{vehicle.storageLocation}</span>
                                        </span>
                                      )}
                                    </>
                                  ) : (
                                    <span className="text-slate-300 flex items-center gap-1">
                                      <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                                      <span>{vehicle.storageLocation || 'Yard Standby'}</span>
                                    </span>
                                  )}
                                  {vehicle.project && (
                                    <div className="text-[10px] text-slate-400">Project: {vehicle.project}</div>
                                  )}
                                  {vehicle.department && (
                                    <div className="text-[10px] text-slate-400">Dept: {vehicle.department}</div>
                                  )}
                                </div>
                              </td>
                            </>
                          )}

                          <td className="py-3 px-4 align-top">
                            {docSum.totalDocs === 0 ? (
                              <button
                                type="button"
                                onClick={() => setManagingDocsVehicleId(vehicle.id)}
                                className="text-[11px] text-slate-400 hover:text-amber-300 border border-dashed border-slate-700 hover:border-amber-500/40 px-2.5 py-1 rounded-lg transition whitespace-nowrap cursor-pointer"
                              >
                                + Add Reminder Docs
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setManagingDocsVehicleId(vehicle.id)}
                                className="text-left group cursor-pointer"
                              >
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {docSum.expiredCount > 0 && (
                                    <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40 text-[10px] font-bold tabular-nums">
                                      {docSum.expiredCount} Expired
                                    </span>
                                  )}
                                  {docSum.dueSoonCount > 0 && (
                                    <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px] font-bold tabular-nums">
                                      {docSum.dueSoonCount} Due Soon
                                    </span>
                                  )}
                                  {docSum.alertCount === 0 && (
                                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold tabular-nums">
                                      All {docSum.totalDocs} Valid
                                    </span>
                                  )}
                                </div>
                                {docSum.nextExpiring && (
                                  <div className="text-[10px] text-slate-400 group-hover:text-slate-200 mt-1 font-mono tabular-nums">
                                    Next: {docSum.nextExpiring.doc.docType.split(' ')[0]} ({docSum.nextExpiring.doc.expiryDate})
                                  </div>
                                )}
                              </button>
                            )}
                          </td>

                          <td className="py-3 px-4 align-top text-center">
                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => setManagingDocsVehicleId(vehicle.id)}
                                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold transition whitespace-nowrap cursor-pointer"
                                title="Track Istimara, Insurance & Document Renewals"
                              >
                                Docs
                              </button>

                              {embeddedInInventory && onInspectAsset && (
                                <button
                                  type="button"
                                  onClick={() => onInspectAsset(vehicle)}
                                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-[11px] font-semibold transition whitespace-nowrap cursor-pointer"
                                  title="Open full Asset Detail Drawer, QR tag, audit trail & lifecycle protocol"
                                >
                                  Inspect
                                </button>
                              )}

                              {!embeddedInInventory && (
                                <button
                                  type="button"
                                  onClick={() => navigateFleetSubTab('service', vehicle.id)}
                                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-[11px] font-semibold transition whitespace-nowrap cursor-pointer"
                                  title="Open preventive service & maintenance for this vehicle"
                                >
                                  Service
                                </button>
                              )}

                              {(embeddedInInventory || canEditSub('veh-register')) && (
                                <button
                                  type="button"
                                  onClick={() => openEditVehicleModal(vehicle)}
                                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[11px] font-semibold transition whitespace-nowrap cursor-pointer"
                                  title={
                                    embeddedInInventory
                                      ? 'Edit vehicle details, driver/custody, purchase value & yearly depreciation %'
                                      : isFleetAdmin
                                        ? 'Edit all vehicle, driver/custody, yard location, project & valuation fields'
                                        : 'Edit vehicle operational, driver/custody & yard location fields'
                                  }
                                >
                                  Edit
                                </button>
                              )}

                              {(embeddedInInventory || canEditSub('veh-register')) && (vehicle.status === 'Available' ? (
                                <button
                                  type="button"
                                  onClick={() => openIssueModal(vehicle)}
                                  className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-[11px] font-bold transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                  title="Issue vehicle to any Employee or User"
                                >
                                  <UserCheck className="w-3 h-3 shrink-0" />
                                  <span>Issue</span>
                                </button>
                              ) : vehicle.status === 'Issued' ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openReturnModal(vehicle)}
                                    className="px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 text-[11px] font-bold transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                    title="Return vehicle to Fleet Yard & close custody"
                                  >
                                    <RotateCcw className="w-3 h-3 shrink-0" />
                                    <span>Return</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openIssueModal(vehicle)}
                                    className="px-2 py-1 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 border border-purple-500/30 text-[11px] font-semibold transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                    title="Transfer / Re-issue to another Employee or User"
                                  >
                                    <ArrowRightLeft className="w-3 h-3 shrink-0" />
                                    <span>Transfer</span>
                                  </button>
                                </>
                              ) : null)}

                              {(() => {
                                const histCount = getAssetCustodyHistory(vehicle, itemIssuances).length;
                                return (
                                  <button
                                    type="button"
                                    onClick={() => setHistoryAssetId(vehicle.id)}
                                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-teal-950/60 text-teal-300 border border-slate-700 hover:border-teal-500/40 text-[11px] font-semibold transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                    title="View complete issue & return history"
                                  >
                                    <History className="w-3 h-3 shrink-0" />
                                    <span>History{histCount > 0 ? ` (${histCount})` : ''}</span>
                                  </button>
                                );
                              })()}

                              {embeddedInInventory && isFleetAdmin && (pendingDeleteId === vehicle.id ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    deleteAsset(vehicle.id);
                                    setPendingDeleteId(null);
                                  }}
                                  className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold transition whitespace-nowrap cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteId(vehicle.id)}
                                  className="p-1.5 text-slate-500 hover:text-rose-400 rounded-lg transition cursor-pointer"
                                  title="Delete vehicle (Admin only)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              ))}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section-Wide Fleet Custody & Return History Drawer */}
          {showSectionHistory && (
            <div className="bg-slate-900 border border-teal-500/30 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-teal-400" />
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                    Fleet Vehicle Issue &amp; Return History Log
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={historyStatusFilter}
                    onChange={e => setHistoryStatusFilter(e.target.value as any)}
                    className="bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded-lg px-2.5 py-1 outline-none"
                  >
                    <option value="All">All Records</option>
                    <option value="Issued">Active Custody</option>
                    <option value="Returned">Returned</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowSectionHistory(false)}
                    className="text-slate-400 hover:text-white p-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto max-h-80">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-800 sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3">Vehicle / Plate</th>
                      <th className="py-2.5 px-3">Custodian (Emp / User)</th>
                      <th className="py-2.5 px-3">Project &amp; Voucher</th>
                      <th className="py-2.5 px-3">Issued</th>
                      <th className="py-2.5 px-3">Returned</th>
                      <th className="py-2.5 px-3">Odometer / Condition</th>
                      <th className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {sectionCustodyHistory.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-slate-400">
                          No custody issue/return history entries match your filter.
                        </td>
                      </tr>
                    ) : (
                      sectionCustodyHistory.map(({ asset, entry }) => (
                        <tr key={`${asset.id}-${entry.id}`} className="hover:bg-slate-800/30">
                          <td className="py-2.5 px-3">
                            <div className="font-mono font-bold text-teal-400">{asset.assetCode}</div>
                            <div className="text-[11px] text-slate-200">{asset.plateNumber || asset.name}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-100">{entry.recipientName}</div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              #{entry.recipientEmpNo} • {entry.recipientType}
                              {entry.recipientRoleOrDesignation ? ` (${entry.recipientRoleOrDesignation})` : ''}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="text-slate-200">{entry.project || entry.workLocation || '—'}</div>
                            {entry.project && entry.workLocation && (
                              <div className="text-[10px] text-slate-400">{entry.workLocation}</div>
                            )}
                            {entry.voucherNumber && (
                              <div className="text-[10px] font-mono text-slate-400">{entry.voucherNumber}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px]">
                            <div>{entry.issueDate || '—'}</div>
                            <div className="text-[10px] text-slate-500">By: {entry.issuedBy}</div>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px]">
                            {entry.returnDate ? (
                              <>
                                <div className="text-emerald-300">{entry.returnDate}</div>
                                <div className="text-[10px] text-slate-500">By: {entry.returnedBy || 'Store'}</div>
                              </>
                            ) : (
                              <span className="text-amber-300">Active In Custody</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-[11px]">
                            <div>
                              Cond: {entry.conditionOnIssue || '—'}
                              {entry.conditionOnReturn ? ` → ${entry.conditionOnReturn}` : ''}
                            </div>
                            {(entry.odometerOnIssue !== undefined || entry.odometerOnReturn !== undefined) && (
                              <div className="text-[10px] font-mono text-slate-400">
                                {entry.odometerOnIssue ?? '—'} → {entry.odometerOnReturn ?? '—'} km
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                entry.status === 'Issued'
                                  ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              }`}
                            >
                              {entry.status === 'Issued' ? 'Issued' : 'Returned'}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
            </>
          )}
        </>
      )}

      {/* ================================================================= */}
      {/* SECTION 2: COMPANY ASSETS & EQUIPMENT (NON-VEHICLE)               */}
      {/* ================================================================= */}
      {activeSection === 'assets' && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-medium">Company Equipment Units</span>
                <HardDrive className="w-4 h-4 text-sky-400 shrink-0" />
              </div>
              <p className="text-2xl font-bold text-white mt-1.5 font-mono tabular-nums">
                {companyAssetMetrics.count} Assets
              </p>
              <span className="text-[11px] text-slate-400 mt-1 block">
                {companyAssetMetrics.issuedCount} issued in custody • {companyAssetMetrics.availableCount} in store
              </span>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-medium">Original Purchase Value</span>
                <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
              </div>
              <p className="text-2xl font-bold text-slate-100 mt-1.5 font-mono tabular-nums">
                {fmtQAR(companyAssetMetrics.totalPurchase)}
              </p>
              <span className="text-[11px] text-slate-400 mt-1 block">
                IT hardware, machinery & equipment cost
              </span>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-medium">Current Value (After Dep.)</span>
                <TrendingDown className="w-4 h-4 text-emerald-400 shrink-0" />
              </div>
              <p className="text-2xl font-bold text-emerald-400 mt-1.5 font-mono tabular-nums">
                {fmtQAR(companyAssetMetrics.totalCurrent)}
              </p>
              <span className="text-[11px] text-amber-300 mt-1 block font-mono tabular-nums">
                -{fmtQAR(companyAssetMetrics.totalDailyDep)}/day • -{fmtQAR(companyAssetMetrics.totalAccumDep)} accum.
              </span>
            </div>

            <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400 font-medium">Condition & Workshop</span>
                <Wrench className="w-4 h-4 text-amber-400 shrink-0" />
              </div>
              <p className="text-2xl font-bold text-white mt-1.5 font-mono tabular-nums">
                {companyAssetMetrics.maintenanceCount === 0 ? 'All Operational' : `${companyAssetMetrics.maintenanceCount} Service`}
              </p>
              <span className="text-[11px] text-slate-400 mt-1 block">
                Separated from Fleet & Consumable Stock
              </span>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                placeholder="Search company assets by code, equipment name, serial number, custodian, or yard..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full bg-transparent text-xs text-slate-100 placeholder-slate-500 outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={assetCategoryFilter}
                onChange={e => setAssetCategoryFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-xl px-3 py-2 outline-none"
              >
                <option value="All">All Asset Categories</option>
                {NON_VEHICLE_CATEGORIES.map(c => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 text-slate-200 text-xs rounded-xl px-3 py-2 outline-none"
              >
                <option value="All">All Statuses</option>
                <option value="Issued">Issued in Custody</option>
                <option value="Available">Available in Store</option>
                <option value="Under Maintenance">Under Maintenance</option>
                <option value="Retired">Retired</option>
              </select>

              <button
                type="button"
                onClick={() => setShowSectionHistory(s => !s)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border transition flex items-center gap-1.5 cursor-pointer ${
                  showSectionHistory
                    ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                    : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-sky-500/40 hover:text-sky-300'
                }`}
              >
                <History className="w-3.5 h-3.5 shrink-0" />
                <span>Custody History ({sectionCustodyHistory.length})</span>
              </button>
            </div>
          </div>

          {/* Company Assets Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-4 whitespace-nowrap">Asset Code</th>
                    <th className="py-3 px-4 whitespace-nowrap">Equipment & Category</th>
                    <th className="py-3 px-4 whitespace-nowrap">Purchase Date & Age</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Purchase Value</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Yearly Dep. % & /Day</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Current Book Value</th>
                    <th className="py-3 px-4 whitespace-nowrap">Custodian & Location</th>
                    <th className="py-3 px-4 text-center whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredCompanyAssets.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400 text-xs">
                        No company equipment assets match your current filter. Click{' '}
                        <strong className="text-amber-300">Register Asset</strong> to add one.
                      </td>
                    </tr>
                  ) : (
                    filteredCompanyAssets.map(asset => {
                      const dep = calculateAssetDepreciation(asset);
                      const isInlineEditing = inlineDepAssetId === asset.id;

                      return (
                        <tr key={asset.id} className="hover:bg-slate-800/40 transition">
                          <td className="py-3 px-4 align-top">
                            <div className="font-mono font-bold text-sky-400">{asset.assetCode}</div>
                            <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                              SN: {asset.serialNumber || 'N/A'}
                            </div>
                            <span
                              className={`inline-block mt-1.5 px-2 py-0.5 rounded text-[10px] font-bold ${
                                asset.status === 'Issued'
                                  ? 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
                                  : asset.status === 'Available'
                                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                              }`}
                            >
                              {asset.status}
                            </span>
                          </td>

                          <td className="py-3 px-4 align-top">
                            <div className="font-bold text-slate-100">{asset.name}</div>
                            <div className="mt-1 inline-flex items-center gap-1.5 bg-slate-800 text-slate-300 px-2 py-0.5 rounded border border-slate-700 text-[10px] font-semibold">
                              {getCategoryIcon(asset.category)}
                              <span>{asset.category}</span>
                            </div>
                            {asset.notes && <div className="text-[11px] text-slate-400 mt-1">{asset.notes}</div>}
                          </td>

                          <td className="py-3 px-4 align-top font-mono tabular-nums">
                            <div className="text-slate-200">{asset.purchaseDate || 'N/A'}</div>
                            <div className="text-[11px] text-slate-400 mt-0.5">
                              {dep.daysOwned.toLocaleString()} days owned
                            </div>
                          </td>

                          <td className="py-3 px-4 align-top text-right font-mono font-semibold text-slate-200 tabular-nums whitespace-nowrap">
                            {fmtQAR(dep.purchaseValue)}
                          </td>

                          <td className="py-3 px-4 align-top text-right font-mono tabular-nums">
                            {isInlineEditing ? (
                              <div className="flex items-center justify-end gap-1">
                                <input
                                  type="number"
                                  min="0"
                                  max="100"
                                  step="0.5"
                                  autoFocus
                                  value={inlineDepValue}
                                  onChange={e => setInlineDepValue(e.target.value)}
                                  onKeyDown={e => {
                                    if (e.key === 'Enter') handleSaveInlineDep(asset.id);
                                    if (e.key === 'Escape') setInlineDepAssetId(null);
                                  }}
                                  className="w-16 bg-slate-950 border border-amber-500 rounded px-1.5 py-0.5 text-right text-xs text-amber-300 outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveInlineDep(asset.id)}
                                  className="p-1 bg-emerald-500/20 text-emerald-300 rounded hover:bg-emerald-500/30 cursor-pointer"
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setInlineDepAssetId(asset.id);
                                  setInlineDepValue(String(dep.annualDepreciationPct));
                                }}
                                className="inline-flex items-center gap-1 text-amber-300 font-bold hover:underline cursor-pointer"
                                title="Click to adjust yearly depreciation %"
                              >
                                <span>{dep.annualDepreciationPct}% / yr</span>
                                <Edit3 className="w-3 h-3 opacity-70" />
                              </button>
                            )}
                            <div className="text-[11px] text-rose-300/90 mt-0.5 whitespace-nowrap">
                              -QAR {dep.dailyDepreciation.toFixed(2)} / day
                            </div>
                          </td>

                          <td className="py-3 px-4 align-top text-right font-mono tabular-nums">
                            <div className="text-sm font-bold text-emerald-400 whitespace-nowrap">
                              {fmtQAR(dep.currentValue)}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5 whitespace-nowrap">
                              -QAR {dep.accumulatedDepreciation.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ({dep.depreciatedPct}%)
                            </div>
                          </td>

                          <td className="py-3 px-4 align-top">
                            {asset.assignedEmployeeName ? (
                              <div className="space-y-0.5">
                                <div className="font-semibold text-slate-100">
                                  {asset.assignedEmployeeName}{' '}
                                  {asset.assignedEmpNo && (
                                    <span className="text-[10px] font-mono text-slate-400">({asset.assignedEmpNo})</span>
                                  )}
                                </div>
                                {(asset.issueDate || (asset.assignedUserRole && asset.assignedUserRole !== 'Employee')) && (
                                  <div className="text-[10px] text-purple-300 font-mono">
                                    {asset.issueDate ? `Issued: ${asset.issueDate}` : ''}
                                    {asset.assignedUserRole && asset.assignedUserRole !== 'Employee'
                                      ? `${asset.issueDate ? ' • ' : ''}${asset.assignedUserRole}`
                                      : ''}
                                  </div>
                                )}
                                {(() => {
                                  const dcf =
                                    (asset.assignedEmployeeId &&
                                      openSeparationByEmpKey.get(asset.assignedEmployeeId.toLowerCase())) ||
                                    (asset.assignedEmpNo &&
                                      openSeparationByEmpKey.get(`no:${asset.assignedEmpNo.toLowerCase()}`));
                                  return dcf ? (
                                    <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[10px] font-bold">
                                      <AlertTriangle className="w-3 h-3 shrink-0" />
                                      <span>DCF Return Pending ({dcf.refNo})</span>
                                    </div>
                                  ) : null;
                                })()}
                              </div>
                            ) : (
                              <div className="text-slate-400 flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                                <span>{asset.storageLocation || '—'}</span>
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 align-top text-center">
                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                onClick={() => openEditAssetModal(asset)}
                                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-[11px] font-semibold transition whitespace-nowrap cursor-pointer"
                              >
                                Edit
                              </button>

                              {asset.status === 'Available' ? (
                                <button
                                  type="button"
                                  onClick={() => openIssueModal(asset)}
                                  className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-[11px] font-bold transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                >
                                  <UserCheck className="w-3 h-3 shrink-0" />
                                  <span>Issue</span>
                                </button>
                              ) : asset.status === 'Issued' ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openReturnModal(asset)}
                                    className="px-2 py-1 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 text-purple-300 border border-purple-500/30 text-[11px] font-bold transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3 shrink-0" />
                                    <span>Return</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openIssueModal(asset)}
                                    className="px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 text-[11px] font-semibold transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                    title="Transfer / Re-issue to another Employee or User"
                                  >
                                    <ArrowRightLeft className="w-3 h-3 shrink-0" />
                                    <span>Transfer</span>
                                  </button>
                                </>
                              ) : null}

                              {(() => {
                                const histCount = getAssetCustodyHistory(asset, itemIssuances).length;
                                return (
                                  <button
                                    type="button"
                                    onClick={() => setHistoryAssetId(asset.id)}
                                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-sky-950/60 text-sky-300 border border-slate-700 hover:border-sky-500/40 text-[11px] font-semibold transition flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                    title="View complete issue & return history"
                                  >
                                    <History className="w-3 h-3 shrink-0" />
                                    <span>History{histCount > 0 ? ` (${histCount})` : ''}</span>
                                  </button>
                                );
                              })()}

                              {pendingDeleteId === asset.id ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    deleteAsset(asset.id);
                                    setPendingDeleteId(null);
                                  }}
                                  className="px-2 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold transition whitespace-nowrap cursor-pointer"
                                >
                                  Confirm
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteId(asset.id)}
                                  className="p-1.5 text-slate-500 hover:text-rose-400 rounded-lg transition cursor-pointer"
                                  title="Delete asset"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section-Wide Company Asset Custody & Return History Drawer */}
          {showSectionHistory && (
            <div className="bg-slate-900 border border-sky-500/30 rounded-2xl overflow-hidden">
              <div className="px-4 py-3 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <History className="w-4 h-4 text-sky-400" />
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider">
                    Company Asset Issue &amp; Return History Log
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={historyStatusFilter}
                    onChange={e => setHistoryStatusFilter(e.target.value as any)}
                    className="bg-slate-900 border border-slate-700 text-slate-200 text-xs rounded-lg px-2.5 py-1 outline-none"
                  >
                    <option value="All">All Records</option>
                    <option value="Issued">Active Custody</option>
                    <option value="Returned">Returned</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setShowSectionHistory(false)}
                    className="text-slate-400 hover:text-white p-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="overflow-x-auto max-h-80">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold border-b border-slate-800 sticky top-0">
                    <tr>
                      <th className="py-2.5 px-3">Asset</th>
                      <th className="py-2.5 px-3">Custodian (Emp / User)</th>
                      <th className="py-2.5 px-3">Project &amp; Voucher</th>
                      <th className="py-2.5 px-3">Issued</th>
                      <th className="py-2.5 px-3">Returned</th>
                      <th className="py-2.5 px-3">Condition</th>
                      <th className="py-2.5 px-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {sectionCustodyHistory.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-slate-400">
                          No asset custody issue/return history entries match your filter.
                        </td>
                      </tr>
                    ) : (
                      sectionCustodyHistory.map(({ asset, entry }) => (
                        <tr key={`${asset.id}-${entry.id}`} className="hover:bg-slate-800/30">
                          <td className="py-2.5 px-3">
                            <div className="font-mono font-bold text-sky-400">{asset.assetCode}</div>
                            <div className="text-[11px] text-slate-200">{asset.name}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-semibold text-slate-100">{entry.recipientName}</div>
                            <div className="text-[10px] text-slate-400 font-mono">
                              #{entry.recipientEmpNo} • {entry.recipientType}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="text-slate-200">{entry.project || entry.workLocation || '—'}</div>
                            {entry.project && entry.workLocation && (
                              <div className="text-[10px] text-slate-400">{entry.workLocation}</div>
                            )}
                            {entry.voucherNumber && (
                              <div className="text-[10px] font-mono text-slate-400">{entry.voucherNumber}</div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-[11px]">{entry.issueDate || '—'}</td>
                          <td className="py-2.5 px-3 font-mono text-[11px]">
                            {entry.returnDate ? (
                              <span className="text-emerald-300">{entry.returnDate}</span>
                            ) : (
                              <span className="text-amber-300">Active In Custody</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-[11px]">
                            {entry.conditionOnIssue || '—'}
                            {entry.conditionOnReturn ? ` → ${entry.conditionOnReturn}` : ''}
                          </td>
                          <td className="py-2.5 px-3">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                entry.status === 'Issued'
                                  ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              }`}
                            >
                              {entry.status === 'Issued' ? 'Issued' : 'Returned'}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* ================================================================= */}
      {/* MODAL: ADD / EDIT VEHICLE (PRICE ONLY IN INVENTORY)               */}
      {/* ================================================================= */}
      {showVehicleModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[120] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/70">
              <div className="flex items-center gap-2.5">
                <Truck className="w-5 h-5 text-teal-400" />
                <h2 className="text-base font-bold text-white">
                  {editingVehicleId
                    ? embeddedInInventory
                      ? 'Edit Fleet Vehicle & Depreciation Policy'
                      : isFleetAdmin
                        ? 'Edit All Vehicle, Driver & Yard Fields'
                        : 'Edit Vehicle Operational & Custody Specs'
                    : 'Register Fleet Vehicle'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowVehicleModal(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveVehicle} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              {vehModalError && (
                <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{vehModalError}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Fleet Code</label>
                  <input
                    type="text"
                    required
                    value={vehCode}
                    onChange={e => setVehCode(e.target.value)}
                    placeholder={`VEH-${qatarYear}-02`}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-teal-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Qatar Plate No.</label>
                  <input
                    type="text"
                    required
                    value={vehPlate}
                    onChange={e => setVehPlate(e.target.value)}
                    placeholder="QTR 89123"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-teal-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Model Year</label>
                  <input
                    type="number"
                    min="2005"
                    max="2030"
                    value={vehModelYear}
                    onChange={e => setVehModelYear(Number(e.target.value) || qatarYear)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-teal-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Vehicle Title / Fleet Name</label>
                  <input
                    type="text"
                    required
                    value={vehName}
                    onChange={e => setVehName(e.target.value)}
                    placeholder="e.g., Toyota Hilux Double Cab Pickup"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Make / Model Specification</label>
                  <input
                    type="text"
                    value={vehMakeModel}
                    onChange={e => setVehMakeModel(e.target.value)}
                    placeholder="e.g., Toyota Hilux 2.7L 4x4"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Chassis / VIN No.</label>
                  <input
                    type="text"
                    value={vehChassis}
                    onChange={e => setVehChassis(e.target.value)}
                    placeholder="JTEKB71J..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-teal-400"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Fuel Type</label>
                    <select
                      value={vehFuelType}
                      onChange={e => setVehFuelType(e.target.value as any)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
                    >
                      <option value="Petrol">Petrol</option>
                      <option value="Diesel">Diesel</option>
                      <option value="Hybrid">Hybrid</option>
                      <option value="Electric">Electric</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Odometer (km)</label>
                    <input
                      type="number"
                      min="0"
                      value={vehOdometerKm}
                      onChange={e => setVehOdometerKm(e.target.value)}
                      placeholder="e.g. 24500"
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-teal-400"
                    />
                  </div>
                </div>
              </div>

              {/* Driver / Custody & Yard / Project Allocation */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <span>Driver / Custody &amp; Yard / Project Location</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-[11px] font-semibold text-slate-400">
                        Assigned Driver / Custodian
                      </label>
                      {vehDriverId && (
                        <button
                          type="button"
                          onClick={() => {
                            setVehDriverId('');
                            setVehPreservedDriver(null);
                            if (vehStatus === 'Issued') setVehStatus('Available');
                          }}
                          className="text-[10px] font-semibold text-rose-300 hover:text-rose-200 cursor-pointer"
                        >
                          Clear Driver / Custody
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={vehDriverSearch}
                      onChange={e => setVehDriverSearch(e.target.value)}
                      placeholder="Filter driver / employee by name, Emp #, or department..."
                      className="w-full bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-1.5 text-[11px] text-slate-200 placeholder-slate-500 outline-none focus:border-teal-400"
                    />
                    <select
                      value={vehDriverId}
                      onChange={e => {
                        const nextId = e.target.value;
                        setVehDriverId(nextId);
                        if (nextId !== '__PRESERVED__') setVehPreservedDriver(null);
                        if (nextId && vehStatus === 'Available') {
                          setVehStatus('Issued');
                        } else if (!nextId && vehStatus === 'Issued') {
                          setVehStatus('Available');
                        }
                      }}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-teal-400"
                    >
                      <option value="">-- Unassigned (In Fleet Yard) --</option>
                      {vehPreservedDriver && (
                        <option value="__PRESERVED__">
                          {vehPreservedDriver.name}
                          {vehPreservedDriver.empNo ? ` (#${vehPreservedDriver.empNo})` : ''} (Current)
                        </option>
                      )}
                      {recipientOptions
                        .filter(r => !vehDriverSearch.trim() || r.searchText.includes(vehDriverSearch.trim().toLowerCase()))
                        .map(rec => (
                          <option key={rec.id} value={rec.id}>
                            {rec.empNo} — {rec.name} ({rec.isSystemUser ? `User: ${rec.role}` : rec.designation} • {rec.department})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Custody Issue Date</label>
                    <input
                      type="date"
                      value={vehIssueDate}
                      onChange={e => setVehIssueDate(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-teal-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Expected Return Date</label>
                    <input
                      type="date"
                      value={vehExpectedReturnDate}
                      onChange={e => setVehExpectedReturnDate(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-teal-400"
                    />
                  </div>
                </div>

                <SavedLocationField
                  label="Fleet Yard / Location"
                  value={vehLocation}
                  onChange={setVehLocation}
                  savedLocations={savedLocations}
                  onSaveLocation={saveLocationForFuture}
                  onDeleteLocation={deleteSavedLocation}
                  placeholder="Type yard/location or select saved..."
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Project / Site Allocation</label>
                    <input
                      type="text"
                      list="fleet-edit-projects-list"
                      value={vehProject}
                      onChange={e => setVehProject(e.target.value)}
                      placeholder="e.g., HEAD OFFICE, Lusail Marina, Al Wakrah..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-teal-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Department</label>
                    <input
                      type="text"
                      list="fleet-edit-departments-list"
                      value={vehDepartment}
                      onChange={e => setVehDepartment(e.target.value)}
                      placeholder="e.g., Operations, Engineering, HR..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-teal-400"
                    />
                  </div>
                </div>
              </div>

              {/* Financial Valuation & Daily Depreciation Section (Inventory or Fleet Admin) */}
              {(embeddedInInventory || isFleetAdmin) && (
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <TrendingDown className="w-4 h-4" />
                  <span>Purchase Value & Daily Depreciation Schedule</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Purchase Date</label>
                    <input
                      type="date"
                      required
                      value={vehPurchaseDate}
                      onChange={e => setVehPurchaseDate(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-white font-mono outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Purchase Value (QAR)</label>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      required
                      value={vehPurchaseValue}
                      onChange={e => setVehPurchaseValue(Number(e.target.value) || 0)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-white font-mono outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-amber-300 mb-1">Yearly Dep. (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      required
                      value={vehDepPct}
                      onChange={e => setVehDepPct(Number(e.target.value) || 0)}
                      className="w-full bg-slate-900 border border-amber-500/50 rounded-xl px-2.5 py-2 text-xs text-amber-300 font-bold font-mono outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Salvage Floor (QAR)</label>
                    <input
                      type="number"
                      min="0"
                      step="500"
                      value={vehSalvageValue}
                      onChange={e => setVehSalvageValue(Number(e.target.value) || 0)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-white font-mono outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                {/* Live Preview Box */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800 text-[11px] font-mono tabular-nums">
                  <div>
                    <span className="text-slate-500 block text-[10px]">Days Elapsed</span>
                    <span className="text-slate-200 font-bold">{vehicleModalPreview.daysOwned.toLocaleString()} days</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">Daily Reduction</span>
                    <span className="text-rose-300 font-bold">-QAR {vehicleModalPreview.dailyDepreciation.toFixed(2)}/day</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">Accumulated Dep.</span>
                    <span className="text-amber-300 font-bold">-QAR {vehicleModalPreview.accumulatedDepreciation.toLocaleString()}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[10px]">Current Book Value</span>
                    <span className="text-emerald-400 font-bold">{fmtQAR(vehicleModalPreview.currentValue)}</span>
                  </div>
                </div>
              </div>
              )}

              {embeddedInInventory && !editingVehicleId && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-950/60 border border-slate-800 rounded-xl p-3.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                      Istimara Expiry Date (Optional Reminder)
                    </label>
                    <input
                      type="date"
                      value={vehInitialIstimaraExp}
                      onChange={e => setVehInitialIstimaraExp(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                      Insurance Expiry Date (Optional Reminder)
                    </label>
                    <input
                      type="date"
                      value={vehInitialInsuranceExp}
                      onChange={e => setVehInitialInsuranceExp(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Condition</label>
                  <select
                    value={vehCondition}
                    onChange={e => setVehCondition(e.target.value as any)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  >
                    <option value="New">New</option>
                    <option value="Good">Good</option>
                    <option value="Fair">Fair</option>
                    <option value="Damaged">Damaged</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Status</label>
                  <select
                    value={vehStatus}
                    onChange={e => setVehStatus(e.target.value as any)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  >
                    <option value="Available">Available</option>
                    <option value="Issued">Issued</option>
                    <option value="Under Maintenance">Under Maintenance</option>
                    <option value="Retired">Retired</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">Notes</label>
                <input
                  type="text"
                  value={vehNotes}
                  onChange={e => setVehNotes(e.target.value)}
                  placeholder="Project assignment or service remarks"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowVehicleModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  {editingVehicleId ? 'Save Changes' : 'Register Vehicle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: VEHICLE DOCUMENT RENEWAL REMINDER MANAGER                  */}
      {/* ================================================================= */}
      {managingDocsVehicle && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/70">
              <div>
                <div className="text-[11px] font-mono text-teal-400 font-bold">
                  {managingDocsVehicle.assetCode} • {managingDocsVehicle.plateNumber || 'No Plate'}
                </div>
                <h2 className="text-base font-bold text-white">
                  Document Renewal Reminders — {managingDocsVehicle.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setManagingDocsVehicleId(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              {/* Existing Tracked Documents */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Tracked Compliance Documents ({(managingDocsVehicle.documentReminders || []).length})
                </div>

                {(managingDocsVehicle.documentReminders || []).length === 0 ? (
                  <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl text-xs text-slate-400">
                    No compliance documents tracked yet for this vehicle. Add Istimara, Insurance, Fahes, or Permits below.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {(managingDocsVehicle.documentReminders || []).map(doc => {
                      const ev = evaluateVehicleDocument(doc);
                      const isExpired = ev.status === 'expired';
                      const isDueSoon = ev.status === 'due-soon';
                      return (
                        <div
                          key={doc.id}
                          className="p-3 bg-slate-950 border border-slate-800 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-bold text-white">{doc.docType}</span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold tabular-nums ${
                                  isExpired
                                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                                    : isDueSoon
                                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                      : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                }`}
                              >
                                {isExpired
                                  ? `Expired ${Math.abs(ev.daysLeft || 0)}d ago`
                                  : isDueSoon
                                    ? `Due in ${ev.daysLeft}d`
                                    : `Valid (${ev.daysLeft}d left)`}
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-400 font-mono flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
                              {doc.docNumber && <span>Doc #: {doc.docNumber}</span>}
                              <span>Expiry: {doc.expiryDate}</span>
                              <label className="inline-flex items-center gap-1 text-slate-300">
                                <span>Alert:</span>
                                <input
                                  type="number"
                                  min="1"
                                  max="180"
                                  value={doc.reminderDaysBefore}
                                  onChange={e =>
                                    handleUpdateDocReminderLead(
                                      managingDocsVehicle,
                                      doc.id,
                                      Number(e.target.value)
                                    )
                                  }
                                  className="w-12 bg-slate-900 border border-slate-700 rounded px-1 py-0.5 text-center text-[11px] text-amber-300"
                                />
                                <span>d prior</span>
                              </label>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleRenewVehicleDoc(managingDocsVehicle, doc.id)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Renew +1 Yr</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteVehicleDoc(managingDocsVehicle, doc.id)}
                              className="p-1.5 text-slate-500 hover:text-rose-400 rounded-lg cursor-pointer"
                              title="Remove document reminder"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Add New Document Reminder Form */}
              <form
                onSubmit={handleAddVehicleDoc}
                className="p-4 bg-slate-950 border border-slate-800 rounded-xl space-y-3"
              >
                <div className="text-xs font-bold text-amber-300">Add Vehicle Document Renewal Reminder</div>
                {docModalError && (
                  <div className="p-2.5 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span>{docModalError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Document Type</label>
                    <select
                      value={newDocType}
                      onChange={e => setNewDocType(e.target.value as any)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                    >
                      {DOC_TYPES.map(t => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Document / Policy No.</label>
                    <input
                      type="text"
                      value={newDocNumber}
                      onChange={e => setNewDocNumber(e.target.value)}
                      placeholder="IST- / QIC- / Permit No."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Issue Date</label>
                    <input
                      type="date"
                      value={newDocIssueDate}
                      onChange={e => setNewDocIssueDate(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Expiry Date *</label>
                    <input
                      type="date"
                      required
                      value={newDocExpiryDate}
                      onChange={e => setNewDocExpiryDate(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Remind Days Before</label>
                    <input
                      type="number"
                      min="1"
                      max="180"
                      value={newDocReminderDays}
                      onChange={e => setNewDocReminderDays(Number(e.target.value) || 30)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-amber-300 font-mono font-bold outline-none"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pt-1">
                  <input
                    type="text"
                    value={newDocNotes}
                    onChange={e => setNewDocNotes(e.target.value)}
                    placeholder="Optional renewal notes..."
                    className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    + Add Reminder
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: ADD / EDIT COMPANY ASSET                                   */}
      {/* ================================================================= */}
      {showAssetModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[120] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/70">
              <div className="flex items-center gap-2.5">
                <HardDrive className="w-5 h-5 text-sky-400" />
                <h2 className="text-base font-bold text-white">
                  {editingAssetId ? 'Edit Company Asset & Custody Fields' : 'Register Company Asset'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowAssetModal(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCompanyAsset} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              {astModalError && (
                <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{astModalError}</span>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Asset Code</label>
                  <input
                    type="text"
                    required
                    value={astCode}
                    onChange={e => setAstCode(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Category</label>
                  <select
                    value={astCategory}
                    onChange={e => setAstCategory(e.target.value as any)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  >
                    {NON_VEHICLE_CATEGORIES.map(c => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Asset / Equipment Name</label>
                  <input
                    type="text"
                    required
                    value={astName}
                    onChange={e => setAstName(e.target.value)}
                    placeholder="e.g., Hilti Rotary Hammer Drill"
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Serial Number</label>
                  <input
                    type="text"
                    value={astSerial}
                    onChange={e => setAstSerial(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                  />
                </div>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <TrendingDown className="w-4 h-4" />
                  <span>Purchase Value & Daily Depreciation</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Purchase Date</label>
                    <input
                      type="date"
                      required
                      value={astPurchaseDate}
                      onChange={e => setAstPurchaseDate(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-white font-mono outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Purchase (QAR)</label>
                    <input
                      type="number"
                      min="0"
                      required
                      value={astPurchaseValue}
                      onChange={e => setAstPurchaseValue(Number(e.target.value) || 0)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-white font-mono outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-amber-300 mb-1">Yearly Dep. %</label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      required
                      value={astDepPct}
                      onChange={e => setAstDepPct(Number(e.target.value) || 0)}
                      className="w-full bg-slate-900 border border-amber-500/50 rounded-xl px-2.5 py-2 text-xs text-amber-300 font-bold font-mono outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Salvage (QAR)</label>
                    <input
                      type="number"
                      min="0"
                      value={astSalvageValue}
                      onChange={e => setAstSalvageValue(Number(e.target.value) || 0)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-2.5 py-2 text-xs text-white font-mono outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 text-[11px] font-mono tabular-nums">
                  <span className="text-rose-300">Daily: -QAR {assetModalPreview.dailyDepreciation.toFixed(2)}/day</span>
                  <span className="text-emerald-400 font-bold">Current Book Value: {fmtQAR(assetModalPreview.currentValue)}</span>
                </div>
              </div>

              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="text-xs font-bold text-cyan-300 flex items-center gap-1.5">
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <span>Custodian, Project &amp; Location</span>
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-[11px] font-semibold text-slate-400">Assigned Custodian / User</label>
                    {astCustodianId && (
                      <button
                        type="button"
                        onClick={() => {
                          setAstCustodianId('');
                          setAstPreservedCustodian(null);
                          if (astStatus === 'Issued') setAstStatus('Available');
                        }}
                        className="text-[10px] font-semibold text-rose-300 hover:text-rose-200 cursor-pointer"
                      >
                        Clear Custodian
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={astCustodianSearch}
                    onChange={e => setAstCustodianSearch(e.target.value)}
                    placeholder="Filter employee / user..."
                    className="w-full bg-slate-900 border border-slate-700/80 rounded-lg px-3 py-1.5 text-[11px] text-slate-200 placeholder-slate-500 outline-none focus:border-sky-400"
                  />
                  <select
                    value={astCustodianId}
                    onChange={e => {
                      const nextId = e.target.value;
                      setAstCustodianId(nextId);
                      if (nextId !== '__PRESERVED__') setAstPreservedCustodian(null);
                      if (nextId && astStatus === 'Available') {
                        setAstStatus('Issued');
                      } else if (!nextId && astStatus === 'Issued') {
                        setAstStatus('Available');
                      }
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-sky-400"
                  >
                    <option value="">-- Unassigned (In Store) --</option>
                    {astPreservedCustodian && (
                      <option value="__PRESERVED__">
                        {astPreservedCustodian.name}
                        {astPreservedCustodian.empNo ? ` (#${astPreservedCustodian.empNo})` : ''} (Current)
                      </option>
                    )}
                    {recipientOptions
                      .filter(r => !astCustodianSearch.trim() || r.searchText.includes(astCustodianSearch.trim().toLowerCase()))
                      .map(rec => (
                        <option key={rec.id} value={rec.id}>
                          {rec.empNo} — {rec.name} ({rec.isSystemUser ? `User: ${rec.role}` : rec.designation} • {rec.department})
                        </option>
                      ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Issue Date</label>
                    <input
                      type="date"
                      value={astIssueDate}
                      onChange={e => setAstIssueDate(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Expected Return</label>
                    <input
                      type="date"
                      value={astExpectedReturnDate}
                      onChange={e => setAstExpectedReturnDate(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Project / Site</label>
                    <input
                      type="text"
                      list="fleet-edit-projects-list"
                      value={astProject}
                      onChange={e => setAstProject(e.target.value)}
                      placeholder="Optional project..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Department</label>
                    <input
                      type="text"
                      list="fleet-edit-departments-list"
                      value={astDepartment}
                      onChange={e => setAstDepartment(e.target.value)}
                      placeholder="Optional department..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <SavedLocationField
                  label="Location"
                  value={astLocation}
                  onChange={setAstLocation}
                  savedLocations={savedLocations}
                  onSaveLocation={saveLocationForFuture}
                  onDeleteLocation={deleteSavedLocation}
                  placeholder="Type store/location or select saved..."
                />
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Condition</label>
                  <select
                    value={astCondition}
                    onChange={e => setAstCondition(e.target.value as any)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  >
                    <option value="New">New</option>
                    <option value="Good">Good</option>
                    <option value="Fair">Fair</option>
                    <option value="Damaged">Damaged</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Status</label>
                  <select
                    value={astStatus}
                    onChange={e => setAstStatus(e.target.value as any)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  >
                    <option value="Available">Available</option>
                    <option value="Issued">Issued</option>
                    <option value="Under Maintenance">Under Maintenance</option>
                    <option value="Retired">Retired</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">Notes</label>
                <input
                  type="text"
                  value={astNotes}
                  onChange={e => setAstNotes(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAssetModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  {editingAssetId ? 'Save Changes' : 'Register Asset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: ISSUE TO ANY EMPLOYEE OR SYSTEM USER                       */}
      {/* ================================================================= */}
      {issuingAsset && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden my-auto">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/70">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-amber-400" />
                  <span>
                    {issuingAsset.status === 'Issued' ? 'Transfer / Re-Issue Custody' : 'Issue Custody'} — {issuingAsset.assetCode}
                  </span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Links automatically to Employee Directory &amp; Separation DCF clearance checks
                </p>
              </div>
              <button type="button" onClick={() => setIssuingAsset(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmIssue} className="p-6 space-y-4 max-h-[82vh] overflow-y-auto">
              {issueModalError && (
                <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{issueModalError}</span>
                </div>
              )}
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs flex items-center justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-100">{issuingAsset.name}</div>
                  {issuingAsset.plateNumber && (
                    <div className="text-teal-400 font-mono mt-0.5">Plate: {issuingAsset.plateNumber}</div>
                  )}
                </div>
                {issuingAsset.status === 'Issued' && issuingAsset.assignedEmployeeName && (
                  <span className="text-[10px] px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-semibold">
                    Current: {issuingAsset.assignedEmployeeName}
                  </span>
                )}
              </div>

              <div ref={recipientPickerRef} className="space-y-2 relative">
                <div className="flex items-center justify-between">
                  <label className="block text-[11px] font-semibold text-slate-300">
                    Issue to Any Employee or System User <span className="text-rose-400">*</span>
                  </label>
                  <span className="text-[10px] text-slate-400">{filteredRecipientOptions.length} matching</span>
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    placeholder="Search by name, Emp #, role, username, department, QID..."
                    value={issueRecipientSearch}
                    onFocus={() => setShowRecipientList(true)}
                    onChange={e => {
                      setIssueRecipientSearch(e.target.value);
                      setShowRecipientList(true);
                    }}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-8 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-amber-500"
                  />
                  {issueRecipientSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setIssueRecipientSearch('');
                        setShowRecipientList(true);
                      }}
                      className="absolute right-2.5 top-2 text-slate-500 hover:text-slate-200 cursor-pointer"
                      title="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {(showRecipientList || issueRecipientSearch.trim().length > 0) && (
                  <div className="bg-slate-950 border border-amber-500/40 rounded-xl shadow-2xl overflow-hidden">
                    <div className="px-3 py-1.5 bg-slate-900/90 border-b border-slate-800 flex items-center justify-between text-[10px] text-slate-400">
                      <span>
                        {issueRecipientSearch.trim()
                          ? `Matching Employees / Users (${filteredRecipientOptions.length})`
                          : `All Employees & Users (${filteredRecipientOptions.length})`}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowRecipientList(false)}
                        className="text-slate-400 hover:text-white cursor-pointer"
                      >
                        Close
                      </button>
                    </div>
                    <div className="max-h-48 overflow-y-auto divide-y divide-slate-800/70">
                      {filteredRecipientOptions.length === 0 ? (
                        <div className="px-3 py-4 text-center text-xs text-slate-400">
                          No matching employee or system user found.
                        </div>
                      ) : (
                        filteredRecipientOptions.map(rec => {
                          const isSelected = rec.id === issueEmployeeId;
                          return (
                            <button
                              key={rec.id}
                              type="button"
                              onClick={() => {
                                setIssueEmployeeId(rec.id);
                                setIssueRecipientSearch('');
                                setShowRecipientList(false);
                              }}
                              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                                isSelected
                                  ? 'bg-amber-500/15 text-amber-200'
                                  : 'hover:bg-slate-900 text-slate-200'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold truncate">{rec.name}</span>
                                  <span className="font-mono text-[10px] text-amber-300 shrink-0">#{rec.empNo}</span>
                                </div>
                                <div className="text-[10px] text-slate-400 truncate mt-0.5">
                                  {rec.isSystemUser ? `User: ${rec.role}` : rec.designation} • {rec.department}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {rec.status !== 'Active' && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                                      rec.status === 'Separated'
                                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                        : 'bg-slate-800 text-slate-300 border-slate-700'
                                    }`}
                                  >
                                    {rec.status}
                                  </span>
                                )}
                                {isSelected && <Check className="w-3.5 h-3.5 text-amber-400" />}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}

                <select
                  required
                  value={issueEmployeeId}
                  onChange={e => {
                    setIssueEmployeeId(e.target.value);
                    setShowRecipientList(false);
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none focus:border-amber-500"
                >
                  <option value="">-- Select Employee or System User --</option>
                  {filteredRecipientOptions.length === 0 ? (
                    <option value="" disabled>No matching employee or user found</option>
                  ) : (
                    filteredRecipientOptions.map(rec => (
                      <option key={rec.id} value={rec.id}>
                        {rec.empNo} — {rec.name} ({rec.isSystemUser ? `User: ${rec.role}` : rec.designation} • {rec.department})
                        {rec.status !== 'Active' ? ` [${rec.status}]` : ''}
                      </option>
                    ))
                  )}
                </select>

                {selectedIssueRecipient && (
                  <div className="px-3 py-2 bg-slate-950/70 border border-slate-800 rounded-xl text-[11px] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <User className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                      <span className="font-semibold text-slate-200">{selectedIssueRecipient.name}</span>
                      <span className="text-slate-400 font-mono">#{selectedIssueRecipient.empNo}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          selectedIssueRecipient.isSystemUser
                            ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                            : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}
                      >
                        {selectedIssueRecipient.isSystemUser ? `User • ${selectedIssueRecipient.role}` : selectedIssueRecipient.designation}
                      </span>
                      {selectedIssueRecipient.status === 'Separated' && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 text-rose-300 border border-rose-500/40">
                          Separated
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Issue Date</label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={e => setIssueDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Expected Return</label>
                  <input
                    type="date"
                    value={issueExpectedReturn}
                    onChange={e => setIssueExpectedReturn(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                  />
                </div>
              </div>

              <SavedLocationField
                label="Location"
                value={issueLocation}
                onChange={setIssueLocation}
                savedLocations={savedLocations}
                onSaveLocation={saveLocationForFuture}
                onDeleteLocation={deleteSavedLocation}
                placeholder="Type location manually or select saved..."
              />

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Project / Site</label>
                  <input
                    type="text"
                    list="veh-asset-projects-list"
                    value={issueProject}
                    onChange={e => setIssueProject(e.target.value)}
                    placeholder="Optional project / site..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
                  />
                  <datalist id="veh-asset-projects-list">
                    {(projects || []).map(p => (
                      <option key={p.id} value={p.name} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Condition on Issue</label>
                  <select
                    value={issueCondition}
                    onChange={e => setIssueCondition(e.target.value as CompanyAsset['condition'] | '')}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  >
                    <option value="">-- Select Condition --</option>
                    <option value="New">New</option>
                    <option value="Good">Good</option>
                    <option value="Fair">Fair</option>
                    <option value="Damaged">Damaged</option>
                  </select>
                </div>
              </div>

              {isVehicleAsset(issuingAsset) && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Odometer Reading (km)</label>
                    <input
                      type="number"
                      min="0"
                      placeholder="Optional..."
                      value={issueOdometer}
                      onChange={e => setIssueOdometer(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 font-mono outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-400 mb-1">Handover Accessories</label>
                    <input
                      type="text"
                      value={issueAccessories}
                      onChange={e => setIssueAccessories(e.target.value)}
                      placeholder="Optional accessories..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">Handover Notes</label>
                <input
                  type="text"
                  value={issueNotes}
                  onChange={e => setIssueNotes(e.target.value)}
                  placeholder="Optional handover notes..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setIssuingAsset(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!issueEmployeeId}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  {issuingAsset.status === 'Issued' ? 'Confirm Transfer & Issue' : 'Confirm Custody Issue'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: RETURN FROM CUSTODY                                        */}
      {/* ================================================================= */}
      {returningAsset && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-sky-400" />
                <span>Return to Yard / Store — {returningAsset.assetCode}</span>
              </h2>
              <button type="button" onClick={() => setReturningAsset(null)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmReturn} className="p-6 space-y-4">
              {returnModalError && (
                <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{returnModalError}</span>
                </div>
              )}
              <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl text-xs space-y-1">
                <div className="font-bold text-slate-100">
                  {returningAsset.name}
                  {returningAsset.plateNumber ? ` • Plate ${returningAsset.plateNumber}` : ''}
                </div>
                <div className="text-slate-400">
                  Custodian: <strong className="text-sky-300">{returningAsset.assignedEmployeeName || 'Assigned'}</strong>
                  {returningAsset.assignedEmpNo ? ` (#${returningAsset.assignedEmpNo})` : ''}
                </div>
                {returningAsset.issueDate && (
                  <div className="text-[11px] text-slate-400 font-mono">
                    Issued On: {returningAsset.issueDate}
                    {returningAsset.currentOdometerKm !== undefined
                      ? ` • Issue Odometer: ${returningAsset.currentOdometerKm.toLocaleString()} km`
                      : ''}
                  </div>
                )}
              </div>

              {(() => {
                const dcf =
                  (returningAsset.assignedEmployeeId &&
                    openSeparationByEmpKey.get(returningAsset.assignedEmployeeId.toLowerCase())) ||
                  (returningAsset.assignedEmpNo &&
                    openSeparationByEmpKey.get(`no:${returningAsset.assignedEmpNo.toLowerCase()}`));
                return dcf ? (
                  <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <span>
                      Custodian has an open Separation DCF (<strong>{dcf.refNo}</strong>). Confirming return will mark this item Available and clear it for DCF clearance.
                    </span>
                  </div>
                ) : null;
              })()}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Return Date</label>
                  <input
                    type="date"
                    required
                    value={returnDate}
                    onChange={e => setReturnDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Return Condition</label>
                  <select
                    value={returnCondition}
                    onChange={e => setReturnCondition(e.target.value as any)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                  >
                    <option value="New">New</option>
                    <option value="Good">Good</option>
                    <option value="Fair">Fair</option>
                    <option value="Damaged">Damaged</option>
                  </select>
                </div>
              </div>

              {isVehicleAsset(returningAsset) && (
                <div>
                  <label className="block text-[11px] font-semibold text-slate-400 mb-1">Return Odometer Reading (km)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="Current odometer km on return"
                    value={returnOdometer}
                    onChange={e => setReturnOdometer(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-semibold text-slate-400 mb-1">Inspection &amp; Handover Remarks</label>
                <input
                  type="text"
                  value={returnNotes}
                  onChange={e => setReturnNotes(e.target.value)}
                  placeholder="Condition, keys/Istimara/fuel card verified, damage notes..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setReturningAsset(null)}
                  className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  Confirm Return &amp; Record History
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* MODAL: PER-VEHICLE / PER-ASSET CUSTODY HISTORY                    */}
      {/* ================================================================= */}
      {historyAsset && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-4xl shadow-2xl overflow-hidden my-auto max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-950/80 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-xl bg-teal-500/15 border border-teal-500/30 text-teal-400">
                  <History className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-white flex flex-wrap items-center gap-2">
                    <span>Custody &amp; Return History — {historyAsset.assetCode}</span>
                    {historyAsset.plateNumber && (
                      <span className="font-mono text-xs px-2 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/30">
                        {historyAsset.plateNumber}
                      </span>
                    )}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {historyAsset.name} • Status:{' '}
                    <strong className={historyAsset.status === 'Issued' ? 'text-sky-300' : 'text-emerald-300'}>
                      {historyAsset.status}
                    </strong>
                    {historyAsset.assignedEmployeeName ? ` • Current Custodian: ${historyAsset.assignedEmployeeName} (#${historyAsset.assignedEmpNo})` : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {historyAsset.status === 'Available' ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = historyAsset;
                      setHistoryAssetId(null);
                      openIssueModal(target);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Issue Now</span>
                  </button>
                ) : historyAsset.status === 'Issued' ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = historyAsset;
                      setHistoryAssetId(null);
                      openReturnModal(target);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Process Return</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setHistoryAssetId(null)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-3">
              {historyAssetEntries.length === 0 ? (
                <div className="py-12 text-center border border-dashed border-slate-800 rounded-2xl text-slate-400 text-xs space-y-2">
                  <History className="w-8 h-8 text-slate-600 mx-auto" />
                  <div className="font-semibold text-slate-300">No issue or return history recorded yet.</div>
                  <p>Click &ldquo;Issue Now&rdquo; to assign custody to any employee or system user.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {historyAssetEntries.map((entry, idx) => (
                    <div
                      key={entry.id}
                      className={`p-4 rounded-xl border text-xs space-y-2 ${
                        entry.status === 'Issued'
                          ? 'bg-sky-950/20 border-sky-500/40'
                          : 'bg-slate-950/70 border-slate-800'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                            #{historyAssetEntries.length - idx}
                          </span>
                          <span className="font-bold text-slate-100 text-sm">{entry.recipientName}</span>
                          <span className="font-mono text-amber-300 text-[11px]">#{entry.recipientEmpNo}</span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                              entry.recipientType === 'User'
                                ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}
                          >
                            {entry.recipientType}
                            {entry.recipientRoleOrDesignation ? ` • ${entry.recipientRoleOrDesignation}` : ''}
                          </span>
                          {entry.voucherNumber && (
                            <span className="font-mono text-[10px] text-teal-400 bg-teal-950/60 px-2 py-0.5 rounded border border-teal-800/60">
                              {entry.voucherNumber}
                            </span>
                          )}
                        </div>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                            entry.status === 'Issued'
                              ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          }`}
                        >
                          {entry.status === 'Issued' ? 'Currently In Custody' : 'Returned & Cleared'}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
                        <div>
                          <span className="text-slate-500 block">Issue Date</span>
                          <span className="font-mono text-slate-200 flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-slate-500" />
                            <span>{entry.issueDate || '—'}</span>
                          </span>
                          <span className="text-[10px] text-slate-500">Issued by: {entry.issuedBy}</span>
                        </div>

                        <div>
                          <span className="text-slate-500 block">Return Date</span>
                          <span className={`font-mono ${entry.returnDate ? 'text-emerald-300 font-semibold' : 'text-amber-300'}`}>
                            {entry.returnDate || 'Pending Return'}
                          </span>
                          {entry.returnedBy && (
                            <span className="text-[10px] text-slate-500 block">Received by: {entry.returnedBy}</span>
                          )}
                        </div>

                        <div>
                          <span className="text-slate-500 block">Condition (Out → In)</span>
                          <span className="text-slate-200">
                            {entry.conditionOnIssue || '—'} → {entry.conditionOnReturn || 'Pending'}
                          </span>
                          {(entry.odometerOnIssue !== undefined || entry.odometerOnReturn !== undefined) && (
                            <span className="text-[10px] font-mono text-teal-300 block">
                              Odo: {entry.odometerOnIssue?.toLocaleString() ?? '—'} → {entry.odometerOnReturn?.toLocaleString() ?? '—'} km
                            </span>
                          )}
                        </div>

                        <div>
                          <span className="text-slate-500 block">Project / Location</span>
                          <span className="text-slate-200">
                            {entry.project && entry.workLocation
                              ? `${entry.project} • ${entry.workLocation}`
                              : entry.project || entry.workLocation || '—'}
                          </span>
                          {entry.expectedReturnDate && (
                            <span className="text-[10px] font-mono text-slate-400 block">
                              Exp. Return: {entry.expectedReturnDate}
                            </span>
                          )}
                        </div>
                      </div>

                      {(entry.accessoriesIncluded || entry.issueNotes || entry.returnNotes) && (
                        <div className="pt-2 border-t border-slate-800/60 text-[11px] text-slate-400 space-y-0.5">
                          {entry.accessoriesIncluded && (
                            <div>
                              <strong className="text-slate-300">Accessories:</strong> {entry.accessoriesIncluded}
                            </div>
                          )}
                          {entry.issueNotes && (
                            <div>
                              <strong className="text-slate-300">Issue Notes:</strong> {entry.issueNotes}
                            </div>
                          )}
                          {entry.returnNotes && (
                            <div className="text-emerald-300/90">
                              <strong>Return Inspection:</strong> {entry.returnNotes}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <datalist id="fleet-edit-projects-list">
        {(projects || []).map(p => (
          <option key={p.id} value={p.name} />
        ))}
      </datalist>
      <datalist id="fleet-edit-departments-list">
        {(departments || []).map(d => (
          <option key={d.id} value={d.name} />
        ))}
      </datalist>
    </div>
  );
};
