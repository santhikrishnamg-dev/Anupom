import React, { useState, useMemo, useEffect, Suspense, lazy } from 'react';
import { 
  Package, 
  HardDrive, 
  ClipboardList, 
  Plus, 
  Search, 
  Filter, 
  RotateCcw, 
  Trash2, 
  CheckCircle2, 
  Clock, 
  AlertTriangle,
  Laptop, 
  Truck, 
  Wrench, 
  ShieldCheck, 
  Smartphone, 
  MapPin, 
  UserCheck, 
  Printer, 
  Download, 
  DollarSign, 
  FileText, 
  Building2, 
  ArrowUpRight, 
  Layers, 
  Eye, 
  X,
  Sparkles,
  QrCode,
  Tag,
  BarChart3,
  BookOpen,
  FileBarChart2
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import { InventoryItem, ItemIssuanceRecord, CompanyAsset, AssetRegisterSection } from '../types';
import { CompanyLogo } from './CompanyLogo';
import { isVehicleAsset } from '../utils/assetDepreciation';
import { getQatarTodayISO, isEmployeeRecordActive } from '../utils/qatarDateMoney';
import type { AssetDashboardDrillDown } from './assets/AssetDashboardTab';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

const AssetDashboardTab = lazy(() =>
  import('./assets/AssetDashboardTab').then(m => ({ default: m.AssetDashboardTab }))
);
const AssetCompanyRegisterTab = lazy(() =>
  import('./assets/AssetCompanyRegisterTab').then(m => ({ default: m.AssetCompanyRegisterTab }))
);
const AssetProtocolWorkflowsTab = lazy(() =>
  import('./assets/AssetProtocolWorkflowsTab').then(m => ({ default: m.AssetProtocolWorkflowsTab }))
);
const AssetReportsTab = lazy(() =>
  import('./assets/AssetReportsTab').then(m => ({ default: m.AssetReportsTab }))
);
const AssetDetailDrawer = lazy(() =>
  import('./assets/AssetDetailDrawer').then(m => ({ default: m.AssetDetailDrawer }))
);

export type AssetsAndInventoryTab =
  | 'dashboard'
  | 'assets'
  | 'vehicles'
  | 'inventory'
  | 'issuances'
  | 'protocol'
  | 'reports';

interface AssetManagementViewProps {
  initialTab?: AssetsAndInventoryTab;
  onSelectTab?: (tab: AssetsAndInventoryTab) => void;
}

export const AssetManagementView: React.FC<AssetManagementViewProps> = ({
  initialTab = 'dashboard',
  onSelectTab
}) => {
  const { 
    inventoryItems, 
    itemIssuances, 
    assets, 
    employees, 
    company,
    assetTransfers = [],
    assetDisposals = [],
    currentUser,
    currentRole,
    canUserEditModule,
    addInventoryItem, 
    updateInventoryItem, 
    deleteInventoryItem, 
    restockInventoryItem, 
    issueItemToEmployee, 
    returnIssuedItem, 
    addAsset, 
    updateAsset, 
    deleteAsset 
  } = useHR();

  const canEditAssets =
    currentRole === 'Super Admin' || canUserEditModule('assets', currentUser, currentRole);

  const resolveTopTab = (t: AssetsAndInventoryTab): 'dashboard' | 'assets' | 'inventory' | 'protocol' | 'reports' => {
    if (t === 'assets' || t === 'vehicles') return 'assets';
    if (t === 'inventory' || t === 'issuances') return 'inventory';
    if (t === 'protocol') return 'protocol';
    if (t === 'reports') return 'reports';
    return 'dashboard';
  };

  const [activeTab, setActiveTab] = useState<'dashboard' | 'assets' | 'inventory' | 'protocol' | 'reports'>(() => resolveTopTab(initialTab));
  const [stockSubView, setStockSubView] = useState<'stock' | 'issuances'>(() => (initialTab === 'issuances' ? 'issuances' : 'stock'));
  const [assetsSubSection, setAssetsSubSection] = useState<AssetRegisterSection | 'all'>(() => (initialTab === 'vehicles' ? 'vehicles' : 'office'));
  const [drillDownFilter, setDrillDownFilter] = useState<AssetDashboardDrillDown | null>(null);
  const [inspectingAsset, setInspectingAsset] = useState<CompanyAsset | null>(null);

  useEffect(() => {
    setActiveTab(resolveTopTab(initialTab));
    if (initialTab === 'vehicles') {
      setAssetsSubSection('vehicles');
    } else if (initialTab === 'assets') {
      setAssetsSubSection(prev => (prev === 'vehicles' ? 'office' : prev));
    }
    if (initialTab === 'issuances') {
      setStockSubView('issuances');
    } else if (initialTab === 'inventory') {
      setStockSubView('stock');
    }
  }, [initialTab]);

  const handleSelectTab = (tab: 'dashboard' | 'assets' | 'inventory' | 'protocol' | 'reports') => {
    setActiveTab(tab);
    if (tab === 'assets') {
      onSelectTab?.(assetsSubSection === 'vehicles' ? 'vehicles' : 'assets');
    } else {
      onSelectTab?.(tab);
    }
  };

  // Search & Filters
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [locationFilter, setLocationFilter] = useState<string>('All');
  const [stockStatusFilter, setStockStatusFilter] = useState<string>('All');

  // Modals
  const [showAddInventoryModal, setShowAddInventoryModal] = useState(false);
  const [showRestockModal, setShowRestockModal] = useState(false);
  const [showAddAssetModal, setShowAddAssetModal] = useState(false);
  const [showQuickIssueModal, setShowQuickIssueModal] = useState(false);
  const [showReturnModal, setShowReturnModal] = useState(false);
  const [viewingVoucher, setViewingVoucher] = useState<ItemIssuanceRecord | null>(null);
  const [deletingInventoryItem, setDeletingInventoryItem] = useState<InventoryItem | null>(null);

  // Selected entities for actions
  const [selectedInventoryItem, setSelectedInventoryItem] = useState<InventoryItem | null>(null);
  const [selectedIssuance, setSelectedIssuance] = useState<ItemIssuanceRecord | null>(null);

  // Validation error states
  const [invError, setInvError] = useState<string | null>(null);
  const [restockError, setRestockError] = useState<string | null>(null);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [issueError, setIssueError] = useState<string | null>(null);

  // Quick Issue Form State
  const activeEmployees = useMemo(() => {
    const active = employees.filter(e => isEmployeeRecordActive(e));
    return active.length > 0 ? active : employees;
  }, [employees]);

  const [issueEmployeeId, setIssueEmployeeId] = useState(() => activeEmployees[0]?.id || employees[0]?.id || '');
  const [issueSourceType, setIssueSourceType] = useState<'inventory' | 'asset'>('inventory');
  const [issueInventoryItemId, setIssueInventoryItemId] = useState('');
  const [issueAssetId, setIssueAssetId] = useState('');
  const [issueQuantity, setIssueQuantity] = useState<number>(1);
  const [issueType, setIssueType] = useState<string>('Non-Returnable PPE');
  const [isManualIssueType, setIsManualIssueType] = useState(false);
  const [customIssueTypeInput, setCustomIssueTypeInput] = useState('');
  const [customIssueTypeList, setCustomIssueTypeList] = useState<string[]>([
    'Non-Returnable PPE',
    'Returnable Custody',
    'Consumable Issued',
    'Site Tools & Equipment Custody',
    'Uniform & Protective Wear',
    'IT & Office Asset Handover',
    'Vehicle & Heavy Fleet Custody',
    'Office Supplies & Stationery'
  ]);
  const [issueDate, setIssueDate] = useState(() => getQatarTodayISO());
  const [expectedReturnDate, setExpectedReturnDate] = useState('');
  const [issueStorageLocation, setIssueStorageLocation] = useState('Central Warehouse - Industrial Area St 38');
  const [issueProject, setIssueProject] = useState('Lusail Commercial Tower');
  const [issueNotes, setIssueNotes] = useState('Issued for site safety compliance and operational duty');

  // Add Inventory Item Form State
  const [itemCode, setItemCode] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemCategory, setItemCategory] = useState<InventoryItem['category']>('PPE & Safety Gear');
  const [itemUnit, setItemUnit] = useState('Pairs');
  const [itemTotalPurchased, setItemTotalPurchased] = useState<number>(100);
  const [itemUnitPrice, setItemUnitPrice] = useState<number>(45);
  const [itemMinReorder, setItemMinReorder] = useState<number>(20);
  const [itemLocation, setItemLocation] = useState('Central Warehouse - Industrial Area St 38');
  const [itemSpecification, setItemSpecification] = useState('');
  const [itemSupplier, setItemSupplier] = useState('Qatar Safety Supplies WLL');

  // Restock Form State
  const [restockQty, setRestockQty] = useState<number>(50);
  const [restockUnitPrice, setRestockUnitPrice] = useState<number>(45);
  const [restockSupplier, setRestockSupplier] = useState('');
  const [restockNotes, setRestockNotes] = useState('');

  // Add Fixed Asset Form State
  const [assetCode, setAssetCode] = useState('');
  const [assetName, setAssetName] = useState('');
  const [assetCategory, setAssetCategory] = useState<CompanyAsset['category']>('Tools & Machinery');
  const [assetSerial, setAssetSerial] = useState('');
  const [assetPurchaseDate, setAssetPurchaseDate] = useState(() => getQatarTodayISO());
  const [assetValue, setAssetValue] = useState<number>(2500);
  const [assetCondition, setAssetCondition] = useState<CompanyAsset['condition']>('Good');
  const [assetLocation, setAssetLocation] = useState('Central Warehouse - Industrial Area St 38');
  const [assetNotes, setAssetNotes] = useState('');

  // Return Form State
  const [returnCondition, setReturnCondition] = useState<'Good' | 'Fair' | 'Damaged' | 'Scrapped'>('Good');
  const [returnNotes, setReturnNotes] = useState('');

  // Close open modals on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deletingInventoryItem) setDeletingInventoryItem(null);
      else if (viewingVoucher) setViewingVoucher(null);
      else if (showReturnModal) setShowReturnModal(false);
      else if (showQuickIssueModal) setShowQuickIssueModal(false);
      else if (showAddAssetModal) setShowAddAssetModal(false);
      else if (showRestockModal) setShowRestockModal(false);
      else if (showAddInventoryModal) setShowAddInventoryModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    deletingInventoryItem,
    viewingVoucher,
    showReturnModal,
    showQuickIssueModal,
    showAddAssetModal,
    showRestockModal,
    showAddInventoryModal
  ]);

  // Pre-fill default selection when opening issue modal
  const openQuickIssueForItem = (item?: InventoryItem) => {
    setIssueError(null);
    setIssueDate(getQatarTodayISO());
    if (!issueEmployeeId && activeEmployees.length > 0) {
      setIssueEmployeeId(activeEmployees[0].id);
    }
    if (item) {
      setIssueSourceType('inventory');
      setIssueInventoryItemId(item.id);
      setIssueStorageLocation(item.storageLocation || 'Central Warehouse - Industrial Area St 38');
      if (item.category === 'PPE & Safety Gear') {
        setIssueType('Non-Returnable PPE');
      } else if (item.category === 'Site Tools & Equipment') {
        setIssueType('Returnable Custody');
      } else {
        setIssueType('Consumable Issued');
      }
    } else {
      if (inventoryItems.length > 0) {
        setIssueInventoryItemId(inventoryItems[0].id);
        setIssueStorageLocation(inventoryItems[0].storageLocation);
      }
    }
    setShowQuickIssueModal(true);
  };

  const openQuickIssueForAsset = (asset: CompanyAsset) => {
    setIssueSourceType('asset');
    setIssueAssetId(asset.id);
    setIssueType('Returnable Custody');
    setIssueStorageLocation(asset.storageLocation || 'Central Warehouse - Industrial Area St 38');
    setShowQuickIssueModal(true);
  };

  // Submission Handlers
  const handleCreateInventoryItem = (e: React.FormEvent) => {
    e.preventDefault();
    setInvError(null);
    const codeUpper = itemCode.trim().toUpperCase();
    if (!codeUpper || !itemName.trim()) {
      setInvError('Item Code and Item Name are required.');
      return;
    }
    if (inventoryItems.some(it => it.itemCode.trim().toUpperCase() === codeUpper)) {
      setInvError(`Item code "${codeUpper}" already exists in Central Stock.`);
      return;
    }
    if (itemTotalPurchased < 0 || itemUnitPrice < 0 || itemMinReorder < 0) {
      setInvError('Purchased quantity, unit price, and minimum reorder level cannot be negative.');
      return;
    }

    addInventoryItem({
      itemCode: codeUpper,
      name: itemName.trim(),
      category: itemCategory,
      unit: itemUnit.trim() || 'Pcs',
      totalPurchased: Number(itemTotalPurchased) || 0,
      issuedQuantity: 0,
      unitPriceQAR: Number(itemUnitPrice) || 0,
      minReorderLevel: Number(itemMinReorder) || 10,
      storageLocation: itemLocation,
      supplier: itemSupplier.trim() || undefined,
      specification: itemSpecification.trim() || undefined
    });

    setItemCode('');
    setItemName('');
    setItemSpecification('');
    setInvError(null);
    setShowAddInventoryModal(false);
  };

  const handleRestockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setRestockError(null);
    if (!selectedInventoryItem) return;
    if (!Number.isFinite(restockQty) || restockQty <= 0) {
      setRestockError('Restock quantity must be greater than zero.');
      return;
    }
    if (restockUnitPrice < 0) {
      setRestockError('Unit price cannot be negative.');
      return;
    }

    restockInventoryItem(
      selectedInventoryItem.id, 
      restockQty, 
      restockUnitPrice > 0 ? restockUnitPrice : undefined, 
      (restockSupplier ? `Supplier: ${restockSupplier}. ` : '') + (restockNotes || '')
    );

    setShowRestockModal(false);
    setSelectedInventoryItem(null);
    setRestockError(null);
    setRestockQty(50);
  };

  const handleCreateAsset = (e: React.FormEvent) => {
    e.preventDefault();
    setAssetError(null);
    const codeUpper = assetCode.trim().toUpperCase();
    if (!codeUpper || !assetName.trim()) {
      setAssetError('Asset Code and Asset Name are required.');
      return;
    }
    if (assets.some(a => a.assetCode.trim().toUpperCase() === codeUpper)) {
      setAssetError(`Asset code "${codeUpper}" already exists in Fixed Asset Register.`);
      return;
    }
    if (assetValue < 0) {
      setAssetError('Asset value cannot be negative.');
      return;
    }

    addAsset({
      assetCode: codeUpper,
      name: assetName.trim(),
      category: assetCategory,
      serialNumber: assetSerial.trim(),
      purchaseDate: assetPurchaseDate || undefined,
      valueQAR: Number(assetValue) || 0,
      status: 'Available',
      condition: assetCondition,
      storageLocation: assetLocation,
      notes: assetNotes.trim() || undefined
    });

    setAssetCode('');
    setAssetName('');
    setAssetSerial('');
    setAssetValue(0);
    setAssetNotes('');
    setAssetError(null);
    setShowAddAssetModal(false);
  };

  const handleQuickIssueSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setIssueError(null);
    if (!issueEmployeeId) {
      setIssueError('Please select a recipient employee.');
      return;
    }

    const emp = employees.find(e => e.id === issueEmployeeId);
    if (!emp) {
      setIssueError('Selected employee record was not found.');
      return;
    }

    if (expectedReturnDate && issueDate && expectedReturnDate < issueDate) {
      setIssueError('Expected return date cannot be earlier than the issue date.');
      return;
    }

    const effectiveIssueType = (isManualIssueType && customIssueTypeInput.trim()) 
      ? customIssueTypeInput.trim() 
      : issueType;

    if (isManualIssueType && customIssueTypeInput.trim()) {
      if (!customIssueTypeList.includes(customIssueTypeInput.trim())) {
        setCustomIssueTypeList(prev => [...prev, customIssueTypeInput.trim()]);
      }
    }

    if (issueSourceType === 'inventory') {
      const inv = inventoryItems.find(i => i.id === issueInventoryItemId);
      if (!inv) {
        setIssueError('Please select an inventory item to issue.');
        return;
      }
      if (!Number.isFinite(issueQuantity) || issueQuantity <= 0) {
        setIssueError('Issue quantity must be at least 1.');
        return;
      }
      if (inv.balanceStock < issueQuantity) {
        setIssueError(`Insufficient stock! Current balance for ${inv.name} is ${inv.balanceStock} ${inv.unit}.`);
        return;
      }

      issueItemToEmployee({
        employeeId: emp.id,
        inventoryItemId: inv.id,
        quantity: issueQuantity,
        issueType: effectiveIssueType,
        issueDate,
        expectedReturnDate: expectedReturnDate || undefined,
        storageLocation: issueStorageLocation || inv.storageLocation,
        project: issueProject,
        notes: issueNotes
      });
    } else {
      const asset = assets.find(a => a.id === issueAssetId);
      if (!asset) {
        setIssueError('Please select an available asset to issue.');
        return;
      }

      issueItemToEmployee({
        employeeId: emp.id,
        assetId: asset.id,
        quantity: 1,
        issueType: effectiveIssueType || 'Returnable Custody',
        issueDate,
        expectedReturnDate: expectedReturnDate || undefined,
        storageLocation: issueStorageLocation || asset.storageLocation,
        project: issueProject,
        notes: issueNotes
      });
    }

    setShowQuickIssueModal(false);
    setIssueError(null);
    setIssueQuantity(1);
    setIssueNotes('Issued for site safety compliance and operational duty');
  };

  const handleReturnSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedIssuance) return;

    returnIssuedItem(selectedIssuance.id, returnCondition, returnNotes);
    setShowReturnModal(false);
    setSelectedIssuance(null);
    setReturnNotes('');
  };

  // Metrics Calculations (segregating non-vehicle Company Assets and Vehicles)
  const companyAssets = useMemo(() => assets.filter(a => !isVehicleAsset(a)), [assets]);
  const vehiclesList = useMemo(() => assets.filter(isVehicleAsset), [assets]);
  const totalStockItemsCount = inventoryItems.length;
  const totalInventoryValuation = inventoryItems.reduce((s, i) => s + (i.balanceStock * i.unitPriceQAR), 0);
  const lowStockCount = inventoryItems.filter(i => i.balanceStock > 0 && i.balanceStock <= i.minReorderLevel).length;
  const outOfStockCount = inventoryItems.filter(i => i.balanceStock <= 0).length;
  const totalFixedAssetValue = companyAssets.reduce((s, a) => s + (a.valueQAR || 0), 0);
  const activeCustodyCount = itemIssuances.filter(i => i.status === 'Issued / In Use').length;

  // Filtered Inventory
  const filteredInventory = useMemo(() => {
    return inventoryItems.filter(item => {
      const matchesSearch = 
        item.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.itemCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (item.storageLocation && item.storageLocation.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (item.specification && item.specification.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchesCategory = categoryFilter === 'All' || item.category === categoryFilter;
      const matchesLocation = locationFilter === 'All' || item.storageLocation === locationFilter;
      
      let matchesStock = true;
      if (stockStatusFilter === 'Low Stock') matchesStock = item.balanceStock > 0 && item.balanceStock <= item.minReorderLevel;
      if (stockStatusFilter === 'Out of Stock') matchesStock = item.balanceStock <= 0;
      if (stockStatusFilter === 'In Stock') matchesStock = item.balanceStock > item.minReorderLevel;

      return matchesSearch && matchesCategory && matchesLocation && matchesStock;
    });
  }, [inventoryItems, searchTerm, categoryFilter, locationFilter, stockStatusFilter]);

  // Filtered Assets
  const filteredAssets = useMemo(() => {
    return assets.filter(a => {
      const matchesSearch = 
        a.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        a.assetCode.toLowerCase().includes(searchTerm.toLowerCase()) ||
        a.serialNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (a.assignedEmployeeName && a.assignedEmployeeName.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (a.storageLocation && a.storageLocation.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchesCategory = categoryFilter === 'All' || a.category === categoryFilter;
      const matchesLocation = locationFilter === 'All' || a.storageLocation === locationFilter;

      return matchesSearch && matchesCategory && matchesLocation;
    });
  }, [assets, searchTerm, categoryFilter, locationFilter]);

  // Filtered Issuances
  const filteredIssuances = useMemo(() => {
    return itemIssuances.filter(rec => {
      const matchesSearch = 
        rec.employeeName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        rec.empNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
        rec.itemName.toLowerCase().includes(searchTerm.toLowerCase()) ||
        rec.voucherNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (rec.project && rec.project.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (rec.storageLocation && rec.storageLocation.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchesCategory = categoryFilter === 'All' || rec.category === categoryFilter;
      return matchesSearch && matchesCategory;
    });
  }, [itemIssuances, searchTerm, categoryFilter]);

  // Unique Locations
  const allLocations = useMemo(() => {
    const set = new Set<string>();
    inventoryItems.forEach(i => i.storageLocation && set.add(i.storageLocation));
    assets.forEach(a => a.storageLocation && set.add(a.storageLocation));
    return Array.from(set);
  }, [inventoryItems, assets]);

  const pendingProtocolCount = useMemo(
    () =>
      assetTransfers.filter(t => t.status !== 'Approved' && t.status !== 'Rejected').length +
      assetDisposals.filter(d => d.status !== 'Approved' && d.status !== 'Rejected').length,
    [assetTransfers, assetDisposals]
  );

  return (
    <div className="space-y-6">
      
      {/* Top Banner */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-amber-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <Package className="w-4 h-4" />
            <span>{company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} Assets, Warehouse &amp; Lifecycle Governance</span>
          </div>
          <h1 className="text-xl font-bold text-white tracking-tight">Assets and Inventory</h1>
          <p className="text-xs text-slate-400 mt-1">
            Asset dashboard, company assets &amp; equipment register (Vehicles, Office, IT, Tools), consumables &amp; PPE stock, written protocol workflows, and reports.
          </p>
        </div>

        <div className="flex items-center space-x-2 flex-wrap gap-2">
          <button
            onClick={() => openQuickIssueForItem()}
            className="px-4 py-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-xl transition flex items-center space-x-2 shadow-lg shadow-amber-500/10 cursor-pointer"
          >
            <UserCheck className="w-4 h-4" />
            <span>Issue Stock / PPE</span>
          </button>

          {activeTab === 'inventory' && (
            <button
              onClick={() => setShowAddInventoryModal(true)}
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs rounded-xl transition flex items-center space-x-2 shadow cursor-pointer"
            >
              <Plus className="w-4 h-4 text-amber-400" />
              <span>Add Stock Item</span>
            </button>
          )}
        </div>
      </div>

      {/* Top-Level Module Navigation Tabs */}
      <div className="bg-slate-900/80 p-1.5 rounded-2xl border border-slate-800/90 backdrop-blur-xl flex flex-wrap items-center gap-1.5 shadow-lg">
        <button
          type="button"
          onClick={() => handleSelectTab('dashboard')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2 shrink-0 whitespace-nowrap cursor-pointer ${
            activeTab === 'dashboard'
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <BarChart3 className={`w-4 h-4 transition-colors ${activeTab === 'dashboard' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Asset Dashboard</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectTab('assets')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2 shrink-0 whitespace-nowrap cursor-pointer ${
            activeTab === 'assets'
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <HardDrive className={`w-4 h-4 transition-colors ${activeTab === 'assets' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Company Assets &amp; Equipment</span>
          <span className="text-[10px] font-mono tabular-nums text-slate-400">({assets.length})</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectTab('inventory')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2 shrink-0 whitespace-nowrap cursor-pointer ${
            activeTab === 'inventory'
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <Package className={`w-4 h-4 transition-colors ${activeTab === 'inventory' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Stock &amp; Inventory</span>
          <span className="text-[10px] font-mono tabular-nums text-slate-400">({inventoryItems.length})</span>
        </button>

        <button
          type="button"
          onClick={() => handleSelectTab('protocol')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2 shrink-0 whitespace-nowrap cursor-pointer ${
            activeTab === 'protocol'
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <BookOpen className={`w-4 h-4 transition-colors ${activeTab === 'protocol' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Asset Protocol &amp; Workflows</span>
          {pendingProtocolCount > 0 && (
            <span className="text-[10px] font-mono tabular-nums text-amber-300 font-bold">({pendingProtocolCount})</span>
          )}
        </button>

        <button
          type="button"
          onClick={() => handleSelectTab('reports')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2 shrink-0 whitespace-nowrap cursor-pointer ${
            activeTab === 'reports'
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <FileBarChart2 className={`w-4 h-4 transition-colors ${activeTab === 'reports' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Reports</span>
        </button>
      </div>

      {/* TAB 1: ASSET DASHBOARD */}
      {activeTab === 'dashboard' && (
        <Suspense
          fallback={
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
              Loading Asset Dashboard...
            </div>
          }
        >
          <AssetDashboardTab
            onInspectAsset={asset => setInspectingAsset(asset)}
            onDrillDown={target => {
              setDrillDownFilter(target);
              if (target.section === 'All') setAssetsSubSection('all');
              else if (target.section) setAssetsSubSection(target.section);
              setActiveTab('assets');
              onSelectTab?.(target.section === 'vehicles' ? 'vehicles' : 'assets');
            }}
          />
        </Suspense>
      )}

      {/* TAB 2: COMPANY ASSETS & EQUIPMENT (Vehicles | Office Assets | IT Equipment | Tools & Other | All) */}
      {activeTab === 'assets' && (
        <Suspense
          fallback={
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
              Loading Company Assets &amp; Equipment Register...
            </div>
          }
        >
          <AssetCompanyRegisterTab
            canEdit={canEditAssets}
            initialSubSection={assetsSubSection}
            drillDownFilter={drillDownFilter}
            onClearDrillDown={() => setDrillDownFilter(null)}
            onInspectAsset={asset => setInspectingAsset(asset)}
          />
        </Suspense>
      )}

      {/* TAB 4: ASSET PROTOCOL & WORKFLOWS */}
      {activeTab === 'protocol' && (
        <Suspense
          fallback={
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
              Loading Asset Protocol &amp; Workflows...
            </div>
          }
        >
          <AssetProtocolWorkflowsTab
            canEdit={canEditAssets}
            onInspectAsset={asset => setInspectingAsset(asset)}
          />
        </Suspense>
      )}

      {/* TAB 5: ASSET & INVENTORY REPORTS */}
      {activeTab === 'reports' && (
        <Suspense
          fallback={
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
              Loading Asset Reports...
            </div>
          }
        >
          <AssetReportsTab />
        </Suspense>
      )}

      {/* TAB 3: STOCK & INVENTORY (KPI Cards + Stock Register / Issuance Vouchers Sub-Tabs) */}
      {activeTab === 'inventory' && (
      <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Consumables &amp; PPE Value</span>
            <Package className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-amber-400 mt-1 font-mono tabular-nums">
            QAR {totalInventoryValuation.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <span className="text-[10px] text-slate-400 mt-1 block">
            {totalStockItemsCount} items · {lowStockCount > 0 ? `${lowStockCount} Low stock alerts` : 'Stock healthy'}
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Company Assets &amp; Equipment</span>
            <HardDrive className="w-4 h-4 text-sky-400" />
          </div>
          <p className="text-2xl font-bold text-sky-400 mt-1 font-mono tabular-nums">
            QAR {totalFixedAssetValue.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
          <span className="text-[10px] text-slate-400 mt-1 block">
            {companyAssets.length} equipment units ({companyAssets.filter(a => a.status === 'Issued').length} deployed on-site)
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Active Custody &amp; PPE</span>
            <ClipboardList className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-400 mt-1 font-mono tabular-nums">
            {activeCustodyCount} Custodies
          </p>
          <span className="text-[10px] text-slate-400 mt-1 block">
            Active employee possession vouchers
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-medium">Stock Health Status</span>
            <AlertTriangle className={`w-4 h-4 ${lowStockCount + outOfStockCount > 0 ? 'text-rose-400' : 'text-emerald-400'}`} />
          </div>
          <p className="text-2xl font-bold text-white mt-1 font-mono tabular-nums">
            {outOfStockCount > 0 ? `${outOfStockCount} Out of Stock` : lowStockCount > 0 ? `${lowStockCount} Reorder Due` : '100% Stocked'}
          </p>
          <span className="text-[10px] text-slate-400 mt-1 block">
            Central Warehouse &amp; site stockyards
          </span>
        </div>
      </div>

      {/* Stock Sub-View Switcher (Consumables & PPE Stock | Issuance Vouchers) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-2 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setStockSubView('stock')}
          className={`px-3 py-2 rounded-xl text-xs transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            stockSubView === 'stock'
              ? 'bg-cyan-500/20 border border-cyan-400/50 text-white font-bold'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/70 border border-transparent font-medium'
          }`}
        >
          <Package className="w-3.5 h-3.5 text-cyan-300" />
          <span>Consumables &amp; PPE Stock ({inventoryItems.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setStockSubView('issuances')}
          className={`px-3 py-2 rounded-xl text-xs transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
            stockSubView === 'issuances'
              ? 'bg-cyan-500/20 border border-cyan-400/50 text-white font-bold'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/70 border border-transparent font-medium'
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5 text-cyan-300" />
          <span>Issuance Vouchers ({itemIssuances.length})</span>
        </button>
      </div>

      {/* Filter Bar (for Consumables Stock and Issuance Vouchers) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex items-center space-x-3 flex-1">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            placeholder={
              stockSubView === 'stock'
                ? "Search stock item by name, code, specification, storage yard..."
                : "Search issuance records by voucher #, employee name, item name, project..."
            }
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none"
          />
        </div>

        <div className="flex items-center space-x-2 flex-wrap">
          {/* Category Filter */}
          <select
            value={categoryFilter}
            onChange={e => setCategoryFilter(e.target.value)}
            className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none font-medium"
          >
            <option value="All">All Categories</option>
            <option value="Safety & PPE">Safety & PPE</option>
            <option value="Consumables & Hardware">Consumables & Hardware</option>
            <option value="Tools & Machinery">Tools & Machinery</option>
            <option value="Site Equipment & Materials">Site Equipment & Materials</option>
            <option value="IT & Office Supplies">IT & Office Supplies</option>
            <option value="IT Equipment">IT Equipment</option>
            <option value="Vehicles">Vehicles</option>
            <option value="Mobile & Connectivity">Mobile & Connectivity</option>
          </select>

          {/* Location Filter */}
          {allLocations.length > 0 && (
            <select
              value={locationFilter}
              onChange={e => setLocationFilter(e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none font-medium"
            >
              <option value="All">All Locations & Yards</option>
              {allLocations.map(loc => (
                <option key={loc} value={loc}>{loc}</option>
              ))}
            </select>
          )}

          {/* Stock Status filter for inventory tab */}
          {stockSubView === 'stock' && (
            <select
              value={stockStatusFilter}
              onChange={e => setStockStatusFilter(e.target.value)}
              className="bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none font-medium"
            >
              <option value="All">All Stock Levels</option>
              <option value="In Stock">In Stock (Healthy)</option>
              <option value="Low Stock">Low Stock Alert</option>
              <option value="Out of Stock">Out of Stock</option>
            </select>
          )}
        </div>
      </div>
      </>
      )}

      {/* TAB 3A: CONSUMABLES & PPE STOCK REGISTER */}
      {activeTab === 'inventory' && stockSubView === 'stock' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                <tr>
                  <th className="py-3 px-4">Item Code</th>
                  <th className="py-3 px-4">Item Name & Category</th>
                  <th className="py-3 px-4">Storage Location / Yard</th>
                  <th className="py-3 px-4 text-center">Purchased</th>
                  <th className="py-3 px-4 text-center">Issued</th>
                  <th className="py-3 px-4 text-center">Balance Stock</th>
                  <th className="py-3 px-4 text-right">Unit Price</th>
                  <th className="py-3 px-4 text-right">Total Valuation</th>
                  <th className="py-3 px-4 text-center">Stock Status</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80 font-sans">
                {filteredInventory.map(item => {
                  const isLow = item.balanceStock > 0 && item.balanceStock <= item.minReorderLevel;
                  const isOut = item.balanceStock <= 0;
                  const totalVal = item.balanceStock * item.unitPriceQAR;

                  return (
                    <tr key={item.id} className="hover:bg-slate-800/50 transition">
                      <td className="py-3 px-4 font-mono font-bold text-amber-400">{item.itemCode}</td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-100">{item.name}</div>
                        <div className="text-[10px] text-slate-400 flex items-center space-x-1.5 mt-0.5">
                          <span className="bg-slate-800 px-1.5 py-0.5 rounded border border-slate-700 text-slate-300 font-semibold">{item.category}</span>
                          {item.specification && <span className="truncate max-w-[180px]">• {item.specification}</span>}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center space-x-1 text-slate-300">
                          <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate max-w-[160px]">{item.storageLocation}</span>
                        </div>
                        {item.supplier && (
                          <div className="text-[10px] text-slate-500 mt-0.5">Supplier: {item.supplier}</div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-slate-300 font-semibold">
                        {item.totalPurchased} {item.unit}
                      </td>
                      <td className="py-3 px-4 text-center font-mono text-amber-300 font-semibold">
                        {item.issuedQuantity} {item.unit}
                      </td>
                      <td className="py-3 px-4 text-center font-mono">
                        <span className={`px-2.5 py-1 rounded-lg font-bold text-xs ${
                          isOut ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40' :
                          isLow ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' :
                          'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                        }`}>
                          {item.balanceStock} {item.unit}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-slate-300">
                        QAR {item.unitPriceQAR.toFixed(2)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-emerald-400">
                        QAR {totalVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-4 text-center">
                        {isOut ? (
                          <span className="inline-flex items-center space-x-1 bg-rose-500/10 text-rose-400 border border-rose-500/20 px-2 py-0.5 rounded text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3" />
                            <span>Out of Stock</span>
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center space-x-1 bg-amber-500/10 text-amber-400 border border-amber-500/20 px-2 py-0.5 rounded text-[10px] font-bold">
                            <AlertTriangle className="w-3 h-3" />
                            <span>Low Stock (Min {item.minReorderLevel})</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center space-x-1 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2 py-0.5 rounded text-[10px] font-bold">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>In Stock</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center space-x-1.5">
                          <button
                            onClick={() => openQuickIssueForItem(item)}
                            disabled={item.balanceStock <= 0}
                            className="bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 px-2 py-1 rounded-lg text-[11px] font-bold transition flex items-center space-x-1 disabled:opacity-30 disabled:cursor-not-allowed"
                            title="Quick Issue to employee"
                          >
                            <UserCheck className="w-3 h-3" />
                            <span>Issue</span>
                          </button>

                          <button
                            onClick={() => {
                              setSelectedInventoryItem(item);
                              setRestockUnitPrice(item.unitPriceQAR);
                              setRestockSupplier(item.supplier || '');
                              setRestockError(null);
                              setShowRestockModal(true);
                            }}
                            className="bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 px-2 py-1 rounded-lg text-[11px] font-medium transition"
                            title="Record purchase / Restock inventory"
                          >
                            <span>+ Restock</span>
                          </button>

                          <button
                            onClick={() => setDeletingInventoryItem(item)}
                            className="p-1 text-slate-500 hover:text-rose-400 transition"
                            title="Delete item"
                            aria-label={`Delete ${item.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3B: ITEM & PPE ISSUANCE VOUCHERS */}
      {activeTab === 'inventory' && stockSubView === 'issuances' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                <tr>
                  <th className="py-3 px-4">Voucher No</th>
                  <th className="py-3 px-4">Employee</th>
                  <th className="py-3 px-4">Item / PPE Deployed</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4 text-center">Qty</th>
                  <th className="py-3 px-4">Storage Origin</th>
                  <th className="py-3 px-4">Issue Date</th>
                  <th className="py-3 px-4">Project Assigned</th>
                  <th className="py-3 px-4 text-center">Status</th>
                  <th className="py-3 px-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {filteredIssuances.map(rec => (
                  <tr key={rec.id} className="hover:bg-slate-800/50 transition">
                    <td className="py-3 px-4 font-mono font-bold text-amber-400">{rec.voucherNo}</td>
                    <td className="py-3 px-4 font-bold text-slate-100">
                      <div>{rec.employeeName}</div>
                      <div className="text-[10px] text-slate-400 font-mono">{rec.empNo}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-200">{rec.itemName}</div>
                      <div className="text-[10px] text-slate-400">{rec.category}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                        rec.issueType === 'Non-Returnable PPE' ? 'bg-purple-500/10 text-purple-300 border-purple-500/20' :
                        rec.issueType === 'Returnable Custody' ? 'bg-sky-500/10 text-sky-300 border-sky-500/20' :
                        'bg-slate-800 text-slate-300 border-slate-700'
                      }`}>
                        {rec.issueType}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center font-mono font-bold text-slate-200">
                      {rec.quantity} {rec.unit || 'Units'}
                    </td>
                    <td className="py-3 px-4 text-slate-300">{rec.storageLocation}</td>
                    <td className="py-3 px-4 font-mono text-slate-300">{rec.issueDate}</td>
                    <td className="py-3 px-4 text-slate-300 font-medium">{rec.project || 'All Sites'}</td>
                    <td className="py-3 px-4 text-center">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        rec.status === 'Issued / In Use' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' :
                        rec.status === 'Returned' ? 'bg-blue-500/20 text-blue-300 border border-blue-500/30' :
                        'bg-slate-800 text-slate-400 border border-slate-700'
                      }`}>
                        {rec.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center space-x-1.5">
                        <button
                          onClick={() => setViewingVoucher(rec)}
                          className="bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-700 px-2 py-1 rounded-lg text-[11px] font-bold transition flex items-center space-x-1"
                          title="Print Material Gate Pass Voucher"
                        >
                          <Printer className="w-3 h-3" />
                          <span>Voucher</span>
                        </button>

                        {rec.status === 'Issued / In Use' && (
                          <button
                            onClick={() => {
                              setSelectedIssuance(rec);
                              setShowReturnModal(true);
                            }}
                            className="bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 px-2 py-1 rounded-lg text-[11px] font-bold transition flex items-center space-x-1"
                            title="Return custody or mark consumed"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Return</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL 1: QUICK ISSUE TO EMPLOYEE */}
      {showQuickIssueModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleQuickIssueSubmit} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setShowQuickIssueModal(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white bg-slate-800 rounded-xl"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-amber-400 text-xs font-semibold uppercase tracking-wider">
                <UserCheck className="w-4 h-4" />
                <span>Material / PPE Custody Issue Engine</span>
              </div>
              <h2 className="text-base font-bold text-white mt-1">Issue Item</h2>
              <p className="text-xs text-slate-400">
                Deploy PPE safety gear, consumables, or capital tools directly to an employee with digital custody tracking.
              </p>
            </div>

            <div className="space-y-3 text-xs">
              {issueError && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-medium">
                  {issueError}
                </div>
              )}
              <div>
                <label className="block text-slate-300 mb-1 font-semibold">Select Employee</label>
                <select
                  value={issueEmployeeId}
                  onChange={e => setIssueEmployeeId(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-bold focus:outline-none"
                >
                  {activeEmployees.map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name} ({emp.empNo}) — {emp.designation} ({emp.project})
                    </option>
                  ))}
                </select>
              </div>

              {/* Source Type Selector */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setIssueSourceType('inventory')}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    issueSourceType === 'inventory' 
                      ? 'bg-amber-500/10 border-amber-500/50 text-amber-300 font-bold' 
                      : 'bg-slate-800/80 border-slate-700 text-slate-400'
                  }`}
                >
                  <div className="font-semibold text-xs">From Consumables / PPE Stock</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">Deducts quantity from Central Stock</div>
                </button>

                <button
                  type="button"
                  onClick={() => setIssueSourceType('asset')}
                  className={`p-2.5 rounded-xl border text-left transition ${
                    issueSourceType === 'asset' 
                      ? 'bg-sky-500/10 border-sky-500/50 text-sky-300 font-bold' 
                      : 'bg-slate-800/80 border-slate-700 text-slate-400'
                  }`}
                >
                  <div className="font-semibold text-xs">From Fixed Asset Register</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">Heavy Machinery, IT, Tools, Vehicles</div>
                </button>
              </div>

              {/* Select Item based on source */}
              {issueSourceType === 'inventory' ? (
                <div>
                  <label className="block text-slate-300 mb-1 font-semibold">Select Inventory / PPE Item</label>
                  <select
                    value={issueInventoryItemId}
                    onChange={e => {
                      setIssueInventoryItemId(e.target.value);
                      const inv = inventoryItems.find(i => i.id === e.target.value);
                      if (inv) {
                        setIssueStorageLocation(inv.storageLocation);
                        if (inv.category === 'PPE & Safety Gear') setIssueType('Non-Returnable PPE');
                        else if (inv.category === 'Site Tools & Equipment') setIssueType('Returnable Custody');
                        else setIssueType('Consumable Issued');
                      }
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none font-medium"
                  >
                    {inventoryItems.map(item => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.itemCode}) — Stock: {item.balanceStock} {item.unit} @ {item.storageLocation}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div>
                  <label className="block text-slate-300 mb-1 font-semibold">Select Available Asset</label>
                  <select
                    value={issueAssetId}
                    onChange={e => {
                      setIssueAssetId(e.target.value);
                      const a = assets.find(ast => ast.id === e.target.value);
                      if (a) setIssueStorageLocation(a.storageLocation || 'Central Yard');
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none font-medium"
                  >
                    {assets.filter(a => a.status === 'Available').map(ast => (
                      <option key={ast.id} value={ast.id}>
                        {ast.name} ({ast.assetCode}) — {ast.category} [S/N: {ast.serialNumber || 'N/A'}]
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Issue Type & Quantity with Manual Option */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-slate-300 font-medium">Issue Type</label>
                  <button
                    type="button"
                    onClick={() => setIsManualIssueType(!isManualIssueType)}
                    className="text-[11px] text-amber-400 hover:text-amber-300 font-semibold underline underline-offset-2 flex items-center space-x-1"
                  >
                    <span>{isManualIssueType ? '← Choose from standard types' : '+ Manually Add / Type Custom Issue Type'}</span>
                  </button>
                </div>

                {isManualIssueType ? (
                  <div className="p-2.5 bg-amber-500/10 border border-amber-500/30 rounded-xl space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-amber-300 font-semibold">
                      <span>Enter Custom Issue Type:</span>
                      <span className="text-[10px] text-slate-400">Manual Entry</span>
                    </div>
                    <input
                      type="text"
                      value={customIssueTypeInput}
                      onChange={e => setCustomIssueTypeInput(e.target.value)}
                      placeholder="e.g. Temporary Project Loan, Camp Facilities, Testing Kit Custody..."
                      className="w-full bg-slate-800 border border-amber-500/40 rounded-lg px-3 py-1.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-400 font-medium"
                      autoFocus
                    />
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <select
                        value={issueType}
                        onChange={e => {
                          if (e.target.value === '__CUSTOM__') {
                            setIsManualIssueType(true);
                          } else {
                            setIssueType(e.target.value);
                          }
                        }}
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                      >
                        {customIssueTypeList.map(t => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                        <option value="__CUSTOM__">➕ Manually Add Custom Issue Type...</option>
                      </select>
                    </div>

                    <div>
                      <input
                        type="number"
                        min="1"
                        value={issueQuantity}
                        disabled={issueSourceType === 'asset'}
                        onChange={e => setIssueQuantity(parseInt(e.target.value) || 1)}
                        placeholder="Quantity"
                        className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-amber-400 font-mono font-bold focus:outline-none disabled:opacity-50"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Issue Date</label>
                  <input
                    type="date"
                    value={issueDate}
                    onChange={e => setIssueDate(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Storage Origin Yard</label>
                  <input
                    type="text"
                    value={issueStorageLocation}
                    onChange={e => setIssueStorageLocation(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-medium">Assigned Project / Site</label>
                <input
                  type="text"
                  value={issueProject}
                  onChange={e => setIssueProject(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-medium">Remarks / Work Order Reference</label>
                <input
                  type="text"
                  value={issueNotes}
                  onChange={e => setIssueNotes(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                />
              </div>
            </div>

            <div className="border-t border-slate-800 pt-4 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setShowQuickIssueModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl font-bold text-xs shadow flex items-center space-x-1"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Issue & Generate Voucher</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 2: ADD NEW INVENTORY STOCK ITEM */}
      {showAddInventoryModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateInventoryItem} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setShowAddInventoryModal(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white bg-slate-800 rounded-xl"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white flex items-center space-x-2">
                <Package className="w-5 h-5 text-amber-400" />
                <span>Add New Consumables / PPE Stock Item</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Register master stock item with initial purchase balance and storage location.
              </p>
            </div>

            <div className="space-y-3 text-xs">
              {invError && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-medium">
                  {invError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Item Code</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. PPE-HLM-001"
                    value={itemCode}
                    onChange={e => setItemCode(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-amber-300 font-mono font-bold focus:outline-none uppercase"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Category</label>
                  <select
                    value={itemCategory}
                    onChange={e => setItemCategory(e.target.value as any)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-semibold focus:outline-none"
                  >
                    <option value="Safety & PPE">Safety & PPE</option>
                    <option value="Consumables & Hardware">Consumables & Hardware</option>
                    <option value="Tools & Machinery">Tools & Machinery</option>
                    <option value="Site Equipment & Materials">Site Equipment & Materials</option>
                    <option value="IT & Office Supplies">IT & Office Supplies</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-medium">Item Name / Description</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Safety Helmet White EN397 standard"
                  value={itemName}
                  onChange={e => setItemName(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-bold focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Initial Purchase Qty</label>
                  <input
                    type="number"
                    min="1"
                    value={itemTotalPurchased}
                    onChange={e => setItemTotalPurchased(parseInt(e.target.value) || 0)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Unit of Measure</label>
                  <input
                    type="text"
                    value={itemUnit}
                    onChange={e => setItemUnit(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Unit Price (QAR)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    value={itemUnitPrice}
                    onChange={e => setItemUnitPrice(parseFloat(e.target.value) || 0)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-emerald-400 font-mono font-bold focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Min Reorder Level</label>
                  <input
                    type="number"
                    min="1"
                    value={itemMinReorder}
                    onChange={e => setItemMinReorder(parseInt(e.target.value) || 10)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Storage Yard / Location</label>
                  <input
                    type="text"
                    value={itemLocation}
                    onChange={e => setItemLocation(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-medium">Supplier / Vendor</label>
                <input
                  type="text"
                  placeholder="e.g. Qatar Safety Supplies WLL"
                  value={itemSupplier}
                  onChange={e => setItemSupplier(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-medium">Technical Specification</label>
                <input
                  type="text"
                  placeholder="e.g. High-impact ABS shell with chin strap"
                  value={itemSpecification}
                  onChange={e => setItemSpecification(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                />
              </div>
            </div>

            <div className="border-t border-slate-800 pt-4 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setShowAddInventoryModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl font-bold text-xs shadow flex items-center space-x-1"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Save Stock Item</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 3: RESTOCK / PURCHASE QUANTITY */}
      {showRestockModal && selectedInventoryItem && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleRestockSubmit} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setShowRestockModal(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white bg-slate-800 rounded-xl"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white flex items-center space-x-2">
                <Package className="w-5 h-5 text-sky-400" />
                <span>Restock / Purchase Stock — {selectedInventoryItem.name}</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1 font-mono">
                Item: {selectedInventoryItem.itemCode} • Current Balance: {selectedInventoryItem.balanceStock} {selectedInventoryItem.unit}
              </p>
            </div>

            <div className="space-y-3 text-xs">
              {restockError && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-medium">
                  {restockError}
                </div>
              )}
              <div>
                <label className="block text-slate-300 mb-1 font-medium">Purchased Quantity to Add ({selectedInventoryItem.unit})</label>
                <input
                  type="number"
                  min="1"
                  value={restockQty}
                  onChange={e => setRestockQty(parseInt(e.target.value) || 0)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-sky-400 font-bold font-mono text-sm focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-medium">Unit Price (QAR)</label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  value={restockUnitPrice}
                  onChange={e => setRestockUnitPrice(parseFloat(e.target.value) || 0)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-medium">Supplier / PO Reference</label>
                <input
                  type="text"
                  value={restockSupplier}
                  onChange={e => setRestockSupplier(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                />
              </div>

              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 text-[11px] text-slate-300 font-mono">
                New Balance Stock: <strong className="text-emerald-400">{selectedInventoryItem.balanceStock + restockQty} {selectedInventoryItem.unit}</strong>
              </div>
            </div>

            <div className="border-t border-slate-800 pt-4 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setShowRestockModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 rounded-xl font-bold text-xs shadow flex items-center space-x-1"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirm Purchase & Add Stock</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 4: ADD FIXED ASSET */}
      {showAddAssetModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateAsset} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setShowAddAssetModal(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white bg-slate-800 rounded-xl"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white flex items-center space-x-2">
                <HardDrive className="w-5 h-5 text-amber-400" />
                <span>Register Company Fixed Asset</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                Add heavy equipment, vehicles, IT computers, survey instruments or mobile SIMs.
              </p>
            </div>

            <div className="space-y-3 text-xs">
              {assetError && (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-medium">
                  {assetError}
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Asset Code</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. AST-TLS-004"
                    value={assetCode}
                    onChange={e => setAssetCode(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-amber-300 font-mono font-bold focus:outline-none uppercase"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Category</label>
                  <select
                    value={assetCategory}
                    onChange={e => setAssetCategory(e.target.value as any)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-semibold focus:outline-none"
                  >
                    <option value="Tools & Machinery">Tools & Machinery</option>
                    <option value="IT Equipment">IT Equipment</option>
                    <option value="Vehicles">Vehicles</option>
                    <option value="Safety & PPE">Safety & PPE Gear</option>
                    <option value="Mobile & Connectivity">Mobile & Connectivity</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-medium">Asset Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Bosch Heavy Duty Rotary Hammer 800W"
                  value={assetName}
                  onChange={e => setAssetName(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-bold focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Serial / Registration No</label>
                  <input
                    type="text"
                    value={assetSerial}
                    onChange={e => setAssetSerial(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Asset Value (QAR)</label>
                  <input
                    type="number"
                    min="0"
                    value={assetValue}
                    onChange={e => setAssetValue(parseFloat(e.target.value) || 0)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-emerald-400 font-mono font-bold focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Storage Location</label>
                  <input
                    type="text"
                    value={assetLocation}
                    onChange={e => setAssetLocation(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none font-mono"
                  />
                </div>

                <div>
                  <label className="block text-slate-300 mb-1 font-medium">Condition</label>
                  <select
                    value={assetCondition}
                    onChange={e => setAssetCondition(e.target.value as any)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                  >
                    <option value="Excellent">Excellent (Brand New)</option>
                    <option value="Good">Good (Operational)</option>
                    <option value="Fair">Fair (Needs Servicing)</option>
                    <option value="Damaged">Damaged</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="border-t border-slate-800 pt-4 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setShowAddAssetModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-xl font-bold text-xs shadow flex items-center space-x-1"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Save Asset</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 5: RETURN CUSTODY / INSPECTION MODAL */}
      {showReturnModal && selectedIssuance && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleReturnSubmit} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setShowReturnModal(false)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white bg-slate-800 rounded-xl"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white flex items-center space-x-2">
                <RotateCcw className="w-5 h-5 text-sky-400" />
                <span>Return Custody — {selectedIssuance.itemName}</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1 font-mono">
                Employee: {selectedIssuance.employeeName} ({selectedIssuance.empNo}) • Voucher: {selectedIssuance.voucherNo}
              </p>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 mb-1 font-medium">Return Condition / Inspection</label>
                <select
                  value={returnCondition}
                  onChange={e => setReturnCondition(e.target.value as any)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-semibold focus:outline-none"
                >
                  <option value="Good">Good (Restock to Active Yard)</option>
                  <option value="Fair">Fair (Minor wear, usable)</option>
                  <option value="Damaged">Damaged (Needs Repair)</option>
                  <option value="Scrapped">Scrapped / Consumed</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-medium">Inspection Notes / Remarks</label>
                <input
                  type="text"
                  placeholder="e.g., Returned in clean condition, full accessories intact"
                  value={returnNotes}
                  onChange={e => setReturnNotes(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none"
                />
              </div>
            </div>

            <div className="border-t border-slate-800 pt-4 flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setShowReturnModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl font-bold text-xs"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 rounded-xl font-bold text-xs shadow flex items-center space-x-1"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Confirm Return to Yard</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL 6: PRINTABLE MATERIAL ISSUE SLIP & GATE PASS */}
      {viewingVoucher && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl relative my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h2 className="text-base font-bold text-white flex items-center space-x-2">
                <Printer className="w-5 h-5 text-amber-400" />
                <span>Material Issue Voucher & Gate Pass</span>
              </h2>
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => window.print()}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3 py-1.5 rounded-xl text-xs flex items-center space-x-1"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Slip</span>
                </button>
                <button
                  onClick={() => setViewingVoucher(null)}
                  className="p-1.5 text-slate-400 hover:text-white bg-slate-800 rounded-xl"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Printable Paper Content */}
            <div className="bg-white text-slate-900 p-6 rounded-xl space-y-4 font-sans text-xs border border-slate-200">
              <div className="flex items-start justify-between border-b border-slate-300 pb-3">
                <div className="flex items-center space-x-3">
                  <CompanyLogo className="h-10 w-auto" alt={company.name} />
                  <div>
                    <h3 className="font-bold text-sm text-slate-900">{company.name}</h3>
                    <p className="text-[10px] text-slate-600">{company.nameArabic} • CR No: {company.crNumber}</p>
                    <p className="text-[10px] text-slate-500">Central Stores & Materials Logistics Division</p>
                  </div>
                </div>
                <div className="text-right font-mono">
                  <span className="bg-slate-900 text-amber-400 px-2 py-0.5 rounded font-bold text-[10px]">
                    MATERIAL ISSUE VOUCHER
                  </span>
                  <div className="text-xs font-bold mt-1 text-slate-900">{viewingVoucher.voucherNo}</div>
                  <div className="text-[10px] text-slate-500">Date: {viewingVoucher.issueDate}</div>
                </div>
              </div>

              {/* Grid info */}
              <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200 text-[11px]">
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Issued To Employee</span>
                  <strong className="text-slate-900">{viewingVoucher.employeeName}</strong> ({viewingVoucher.empNo})
                </div>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Project / Worksite</span>
                  <strong className="text-slate-900">{viewingVoucher.project || 'Lusail Tower'}</strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Origin Storage Yard</span>
                  <span className="text-slate-700">{viewingVoucher.storageLocation}</span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[9px] uppercase font-bold">Issue Category</span>
                  <span className="text-slate-700">{viewingVoucher.issueType}</span>
                </div>
              </div>

              {/* Items Table */}
              <div className="overflow-x-auto">
                <table className="w-full min-w-[460px] border-collapse border border-slate-200 text-left text-xs">
                  <thead>
                    <tr className="bg-slate-100">
                      <th className="border border-slate-200 p-2">Item / Equipment Description</th>
                      <th className="border border-slate-200 p-2">Category</th>
                      <th className="border border-slate-200 p-2 text-center">Qty Issued</th>
                      <th className="border border-slate-200 p-2">Expected Return</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-slate-200 p-2 font-bold">{viewingVoucher.itemName}</td>
                      <td className="border border-slate-200 p-2">{viewingVoucher.category}</td>
                      <td className="border border-slate-200 p-2 text-center font-mono font-bold">
                        {viewingVoucher.quantity} {viewingVoucher.unit || 'Units'}
                      </td>
                      <td className="border border-slate-200 p-2 font-mono">
                        {viewingVoucher.expectedReturnDate || 'Permanent Site Issue'}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Remarks */}
              <div className="text-[11px] text-slate-600 italic">
                Notes: {viewingVoucher.notes || 'Issued for site operations under employee custody responsibility.'}
              </div>

              {/* Signatures */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-slate-300 text-center text-[10px]">
                <div>
                  <div className="h-10 border-b border-dashed border-slate-400 mb-1"></div>
                  <span className="font-bold text-slate-800">Storekeeper / Logistics Officer</span>
                  <p className="text-slate-500">Authorized Dispatch</p>
                </div>
                <div>
                  <div className="h-10 border-b border-dashed border-slate-400 mb-1"></div>
                  <span className="font-bold text-slate-800">Recipient Employee Signature</span>
                  <p className="text-slate-500">Received in Good Order</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 7: IN-APP INVENTORY ITEM DELETE CONFIRMATION */}
      {deletingInventoryItem && (
        <div
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setDeletingInventoryItem(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center space-x-3 text-rose-400">
              <div className="p-2.5 bg-rose-500/10 border border-rose-500/20 rounded-xl">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Delete Inventory Item</h3>
                <p className="text-xs text-slate-400">Confirm permanent removal from Central Stock</p>
              </div>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs space-y-1 text-slate-300">
              <div className="font-bold text-white">{deletingInventoryItem.name}</div>
              <div className="font-mono text-amber-300">
                Code: {deletingInventoryItem.itemCode} • Current Balance: {deletingInventoryItem.balanceStock} {deletingInventoryItem.unit}
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingInventoryItem(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteInventoryItem(deletingInventoryItem.id);
                  setDeletingInventoryItem(null);
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Confirm Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ASSET DETAIL DRAWER (Universal inspection across Dashboard, Register & Vehicles) */}
      {inspectingAsset && (
        <Suspense fallback={null}>
          <AssetDetailDrawer
            asset={inspectingAsset}
            canEdit={canEditAssets}
            onClose={() => setInspectingAsset(null)}
          />
        </Suspense>
      )}

    </div>
  );
};
