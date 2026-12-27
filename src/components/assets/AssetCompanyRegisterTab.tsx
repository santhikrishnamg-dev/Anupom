import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Armchair,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit3,
  Eye,
  Filter,
  HardDrive,
  Laptop,
  MapPin,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
  Truck,
  Upload,
  UserCheck,
  Wrench,
  X
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import { AssetRegisterSection, CompanyAsset } from '../../types';
import {
  calculateAssetDepreciation,
  DEFAULT_ASSET_DEPRECIATION_PCT,
  evaluateVehicleDocument,
  isVehicleAsset
} from '../../utils/assetDepreciation';
import {
  ASSET_REGISTER_SECTIONS,
  buildAssetHandoverVoucherHtml,
  buildAssetTagStickerHtml,
  buildCompanyLetterheadHtml,
  classifyAssetSection,
  exportRowsToCsv,
  findDuplicateSerial,
  formatQAR,
  generateNextAssetTag,
  getAssetCurrentUser,
  getAssetCustodian,
  getAssetPurchaseValueQAR,
  getQatarTodayISO,
  parseAssetsCsvImport,
  printHtmlSafely
} from '../../utils/assetManagementUtils';
import { diffDaysISO, escapeHtml } from '../../utils/qatarDateMoney';
import { buildAssetQRPayload, generateQRCodeDataURL } from '../../utils/qrCodeGenerator';
import { EmployeeSearchPicker } from '../EmployeeSearchPicker';
import { QRCodeModal } from '../QRCodeModal';
import type { AssetDashboardDrillDown } from './AssetDashboardTab';

const EmbeddedVehiclesRegister = lazy(() =>
  import('../VehiclesAndAssetsView').then(m => ({ default: m.VehiclesAndAssetsView }))
);

interface AssetCompanyRegisterTabProps {
  canEdit: boolean;
  initialSubSection?: AssetRegisterSection | 'all';
  drillDownFilter?: AssetDashboardDrillDown | null;
  onClearDrillDown?: () => void;
  onInspectAsset: (asset: CompanyAsset) => void;
}

const SECTION_ICON: Record<AssetRegisterSection | 'all', React.ElementType> = {
  vehicles: Truck,
  office: Armchair,
  it: Laptop,
  tools: Wrench,
  all: HardDrive
};

const SECTION_CATEGORIES: Record<Exclude<AssetRegisterSection, 'vehicles'>, CompanyAsset['category'][]> = {
  office: ['Office Assets', 'Office Furniture', 'Office Equipment', 'Appliances', 'Fixtures', 'Other'],
  it: ['IT Equipment', 'Mobile & Connectivity'],
  tools: ['Tools & Machinery', 'Safety & PPE', 'Tools & Other Equipment', 'Other']
};

const STATUS_BADGE: Record<CompanyAsset['status'], string> = {
  Available: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Issued: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  'Under Maintenance': 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Retired: 'bg-slate-700/60 text-slate-300 border-slate-600',
  Disposed: 'bg-rose-500/15 text-rose-300 border-rose-500/30'
};

export const AssetCompanyRegisterTab: React.FC<AssetCompanyRegisterTabProps> = ({
  canEdit,
  initialSubSection = 'office',
  drillDownFilter,
  onClearDrillDown,
  onInspectAsset
}) => {
  const {
    assets,
    employees,
    departments,
    projects,
    workLocations,
    company,
    assetSettings,
    addAsset,
    updateAsset,
    deleteAsset,
    issueAssetToEmployee,
    returnAsset,
    updateAssetSettings
  } = useHR();

  const [subSection, setSubSection] = useState<AssetRegisterSection | 'all'>(initialSubSection);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('All');
  const [locationFilter, setLocationFilter] = useState<string>('All');
  const [deptProjFilter, setDeptProjFilter] = useState<string>('All');
  const [alertFilter, setAlertFilter] = useState<AssetDashboardDrillDown['alertType'] | null>(null);

  // Sync incoming drillDown / initialSubSection
  useEffect(() => {
    setSubSection(initialSubSection);
  }, [initialSubSection]);

  useEffect(() => {
    if (!drillDownFilter) return;
    if (drillDownFilter.section === 'All') setSubSection('all');
    else if (drillDownFilter.section) setSubSection(drillDownFilter.section);
    setStatusFilter(drillDownFilter.status || 'All');
    setAlertFilter(drillDownFilter.alertType || null);
    if (drillDownFilter.search !== undefined) setSearchTerm(drillDownFilter.search);
  }, [drillDownFilter]);

  // Add / Edit Asset Modal State
  const [showAssetModal, setShowAssetModal] = useState(false);
  const [editingAsset, setEditingAsset] = useState<CompanyAsset | null>(null);
  const [formSection, setFormSection] = useState<Exclude<AssetRegisterSection, 'vehicles'>>('office');
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formCategory, setFormCategory] = useState<CompanyAsset['category']>('Office Assets');
  const [formSubCategory, setFormSubCategory] = useState('');
  const [formMake, setFormMake] = useState('');
  const [formModel, setFormModel] = useState('');
  const [formSerial, setFormSerial] = useState('');
  const [formPurchaseDate, setFormPurchaseDate] = useState(() => getQatarTodayISO());
  const [formSupplier, setFormSupplier] = useState('');
  const [formInvoiceNo, setFormInvoiceNo] = useState('');
  const [formPoNumber, setFormPoNumber] = useState('');
  const [formValueQAR, setFormValueQAR] = useState<number>(0);
  const [formDepPct, setFormDepPct] = useState<number>(DEFAULT_ASSET_DEPRECIATION_PCT);
  const [formSalvageQAR, setFormSalvageQAR] = useState<number>(0);
  const [formWarrantyStart, setFormWarrantyStart] = useState('');
  const [formWarrantyEnd, setFormWarrantyEnd] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formCustomLoc, setFormCustomLoc] = useState('');
  const [formDepartment, setFormDepartment] = useState('');
  const [formProject, setFormProject] = useState('');
  const [formCostCenter, setFormCostCenter] = useState('');
  const [formCondition, setFormCondition] = useState<CompanyAsset['condition']>('New');
  const [formStatus, setFormStatus] = useState<CompanyAsset['status']>('Available');
  const [formCustodianId, setFormCustodianId] = useState('');
  const [formCurrentUserId, setFormCurrentUserId] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Quick Issue Modal State
  const [issuingAsset, setIssuingAsset] = useState<CompanyAsset | null>(null);
  const [issueCustodianId, setIssueCustodianId] = useState('');
  const [issueCurrentUserId, setIssueCurrentUserId] = useState('');
  const [issueLocation, setIssueLocation] = useState('');
  const [issueDept, setIssueDept] = useState('');
  const [issueProj, setIssueProj] = useState('');
  const [issueExpectedReturn, setIssueExpectedReturn] = useState('');
  const [issueAccessories, setIssueAccessories] = useState('');
  const [issueCondition, setIssueCondition] = useState<CompanyAsset['condition']>('Good');
  const [issueNotes, setIssueNotes] = useState('');
  const [issueError, setIssueError] = useState<string | null>(null);

  // Return Modal State
  const [returningAsset, setReturningAsset] = useState<CompanyAsset | null>(null);
  const [returnCond, setReturnCond] = useState<CompanyAsset['condition']>('Good');
  const [returnNotes, setReturnNotes] = useState('');

  // Delete Confirm Modal
  const [deletingAsset, setDeletingAsset] = useState<CompanyAsset | null>(null);

  // QR Modal
  const [qrAsset, setQrAsset] = useState<CompanyAsset | null>(null);

  // Bulk CSV Import Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importSection, setImportSection] = useState<Exclude<AssetRegisterSection, 'vehicles'>>('it');
  const [importPreview, setImportPreview] = useState<{
    rows: Array<Omit<CompanyAsset, 'id'>>;
    errors: string[];
  } | null>(null);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const csvFileRef = useRef<HTMLInputElement>(null);

  // Multi-selection for bulk QR sticker print
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const locationOptions = useMemo(() => {
    const s = new Set<string>(assetSettings.savedLocations || []);
    (workLocations || []).forEach(w => { if (w.name) s.add(w.name); });
    assets.forEach(a => { if (a.storageLocation) s.add(a.storageLocation); });
    return Array.from(s).filter(Boolean).sort();
  }, [assetSettings.savedLocations, workLocations, assets]);

  const deptProjOptions = useMemo(() => {
    const s = new Set<string>();
    (departments || []).forEach(d => { if (d.name) s.add(d.name); });
    (projects || []).forEach(p => { if (p.name) s.add(p.name); });
    assets.forEach(a => {
      if (a.department) s.add(a.department);
      if (a.project) s.add(a.project);
    });
    return Array.from(s).filter(Boolean).sort();
  }, [departments, projects, assets]);

  // Section counts & valuations (Total Purchase Value & Current NBV excluding Disposed/Retired or all)
  const sectionSummaries = useMemo(() => {
    const map: Record<AssetRegisterSection | 'all', { count: number; purchaseQAR: number; currentQAR: number }> = {
      vehicles: { count: 0, purchaseQAR: 0, currentQAR: 0 },
      office: { count: 0, purchaseQAR: 0, currentQAR: 0 },
      it: { count: 0, purchaseQAR: 0, currentQAR: 0 },
      tools: { count: 0, purchaseQAR: 0, currentQAR: 0 },
      all: { count: 0, purchaseQAR: 0, currentQAR: 0 }
    };
    const today = getQatarTodayISO();
    assets.forEach(a => {
      const sec = classifyAssetSection(a);
      const pv = getAssetPurchaseValueQAR(a);
      const nbv = calculateAssetDepreciation(a).currentValue;
      map[sec].count += 1;
      map[sec].purchaseQAR += pv;
      map[sec].currentQAR += nbv;
      map.all.count += 1;
      map.all.purchaseQAR += pv;
      map.all.currentQAR += nbv;
    });
    return map;
  }, [assets]);

  const today = useMemo(() => getQatarTodayISO(), []);

  // Filtered list for Office / IT / Tools / All
  const filteredAssets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return assets.filter(a => {
      const sec = classifyAssetSection(a);
      if (subSection !== 'all' && sec !== subSection) return false;
      if (statusFilter !== 'All' && a.status !== statusFilter) return false;
      if (locationFilter !== 'All' && (a.storageLocation || '') !== locationFilter) return false;
      if (deptProjFilter !== 'All' && a.department !== deptProjFilter && a.project !== deptProjFilter) return false;

      if (alertFilter) {
        if (alertFilter === 'warranty') {
          if (!a.warrantyEndDate) return false;
          const d = diffDaysISO(today, a.warrantyEndDate);
          if (d === null || d < 0 || d > 60) return false;
        } else if (alertFilter === 'vehicleDocs') {
          if (!isVehicleAsset(a)) return false;
          const hasExp = (a.documentReminders || []).some(doc => {
            const ev = evaluateVehicleDocument(doc);
            return ev.status === 'expired' || ev.status === 'due-soon';
          });
          if (!hasExp) return false;
        } else if (alertFilter === 'overdueReturns') {
          if (a.status !== 'Issued' || !a.expectedReturnDate || a.expectedReturnDate >= today) return false;
        } else if (alertFilter === 'missingOwnership') {
          if (a.status === 'Retired' || a.status === 'Disposed') return false;
          const cust = getAssetCustodian(a);
          if (cust.name && a.storageLocation) return false;
        } else if (alertFilter === 'unverified') {
          if (a.status === 'Retired' || a.status === 'Disposed') return false;
          if (a.lastVerifiedDate) {
            const age = diffDaysISO(a.lastVerifiedDate, today);
            if (age !== null && age <= (assetSettings.auditCycleDays || 180)) return false;
          }
        } else if (alertFilter === 'fullyDepreciated') {
          if (a.status === 'Retired' || a.status === 'Disposed') return false;
          const pv = getAssetPurchaseValueQAR(a);
          const dep = calculateAssetDepreciation(a);
          if (pv <= 0 || dep.currentValue > (a.salvageValueQAR ?? 0) + 1) return false;
        }
      }

      if (!q) return true;
      const cust = getAssetCustodian(a);
      const usr = getAssetCurrentUser(a);
      return (
        (a.assetCode || '').toLowerCase().includes(q) ||
        (a.name || '').toLowerCase().includes(q) ||
        (a.serialNumber || '').toLowerCase().includes(q) ||
        (a.make || '').toLowerCase().includes(q) ||
        (a.model || '').toLowerCase().includes(q) ||
        (a.plateNumber || '').toLowerCase().includes(q) ||
        (a.subCategory || '').toLowerCase().includes(q) ||
        (a.storageLocation || '').toLowerCase().includes(q) ||
        (cust.name || '').toLowerCase().includes(q) ||
        (usr.name || '').toLowerCase().includes(q) ||
        (a.poNumber || '').toLowerCase().includes(q)
      );
    });
  }, [assets, subSection, statusFilter, locationFilter, deptProjFilter, alertFilter, searchTerm, today, assetSettings.auditCycleDays]);

  const openAddModal = (sec?: Exclude<AssetRegisterSection, 'vehicles'>) => {
    const targetSec: Exclude<AssetRegisterSection, 'vehicles'> =
      sec || (subSection === 'office' || subSection === 'it' || subSection === 'tools' ? subSection : 'office');
    setEditingAsset(null);
    setFormSection(targetSec);
    setFormCode(generateNextAssetTag(targetSec, assets, undefined, assetSettings.tagPrefixes));
    setFormName('');
    setFormCategory(SECTION_CATEGORIES[targetSec][0]);
    setFormSubCategory(assetSettings.subCategoriesBySection[targetSec]?.[0] || '');
    setFormMake('');
    setFormModel('');
    setFormSerial('');
    setFormPurchaseDate(getQatarTodayISO());
    setFormSupplier('');
    setFormInvoiceNo('');
    setFormPoNumber('');
    setFormValueQAR(0);
    setFormDepPct(targetSec === 'it' ? 25 : targetSec === 'office' ? 15 : DEFAULT_ASSET_DEPRECIATION_PCT);
    setFormSalvageQAR(0);
    setFormWarrantyStart('');
    setFormWarrantyEnd('');
    setFormLocation(locationOptions[0] || 'Central Warehouse — Industrial Area St 38');
    setFormCustomLoc('');
    setFormDepartment('');
    setFormProject('');
    setFormCostCenter('');
    setFormCondition('New');
    setFormStatus('Available');
    setFormCustodianId('');
    setFormCurrentUserId('');
    setFormNotes('');
    setFormError(null);
    setShowAssetModal(true);
  };

  const openEditModal = (a: CompanyAsset) => {
    const sec = classifyAssetSection(a);
    const nonVehSec: Exclude<AssetRegisterSection, 'vehicles'> = sec === 'vehicles' ? 'tools' : sec;
    setEditingAsset(a);
    setFormSection(nonVehSec);
    setFormCode(a.assetCode);
    setFormName(a.name);
    setFormCategory(a.category);
    setFormSubCategory(a.subCategory || '');
    setFormMake(a.make || '');
    setFormModel(a.model || '');
    setFormSerial(a.serialNumber || '');
    setFormPurchaseDate(a.purchaseDate || getQatarTodayISO());
    setFormSupplier(a.supplier || '');
    setFormInvoiceNo(a.invoiceNo || '');
    setFormPoNumber(a.poNumber || '');
    setFormValueQAR(getAssetPurchaseValueQAR(a));
    setFormDepPct(a.annualDepreciationPct ?? DEFAULT_ASSET_DEPRECIATION_PCT);
    setFormSalvageQAR(a.salvageValueQAR ?? 0);
    setFormWarrantyStart(a.warrantyStartDate || '');
    setFormWarrantyEnd(a.warrantyEndDate || '');
    setFormLocation(a.storageLocation || '');
    setFormCustomLoc('');
    setFormDepartment(a.department || '');
    setFormProject(a.project || '');
    setFormCostCenter(a.costCenter || '');
    setFormCondition(a.condition || 'Good');
    setFormStatus(a.status);
    setFormCustodianId(a.custodianId || a.assignedEmployeeId || '');
    setFormCurrentUserId(a.currentUserId || '');
    setFormNotes(a.notes || '');
    setFormError(null);
    setShowAssetModal(true);
  };

  const duplicateSerialMatch = useMemo(() => {
    return findDuplicateSerial(formSerial, assets, editingAsset?.id);
  }, [formSerial, assets, editingAsset]);

  const handleSaveAsset = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const code = formCode.trim().toUpperCase();
    if (!code || !formName.trim()) {
      setFormError('Asset Tag / Code and Asset Name are required.');
      return;
    }
    if (assets.some(a => a.id !== editingAsset?.id && a.assetCode.trim().toUpperCase() === code)) {
      setFormError(`Asset Tag "${code}" already exists in the Master Asset Register.`);
      return;
    }
    if (formValueQAR < 0 || formDepPct < 0 || formDepPct > 100) {
      setFormError('Purchase value must be >= 0 and depreciation % must be between 0 and 100.');
      return;
    }
    const effectiveLocation = (formLocation === '__CUSTOM__' ? formCustomLoc : formLocation).trim();
    if (!effectiveLocation) {
      setFormError('Physical Location (Site / Office / Warehouse) is required by the Asset Protocol.');
      return;
    }
    const custEmp = employees.find(emp => emp.id === formCustodianId);
    const usrEmp = employees.find(emp => emp.id === formCurrentUserId);
    if (formStatus === 'Issued' && !custEmp) {
      setFormError('An Issued asset must have an Accountable Custodian selected.');
      return;
    }

    // Persist new custom location into assetSettings if added
    if (formLocation === '__CUSTOM__' && effectiveLocation && !assetSettings.savedLocations.includes(effectiveLocation)) {
      updateAssetSettings({
        savedLocations: [...assetSettings.savedLocations, effectiveLocation]
      });
    }

    const payload: Omit<CompanyAsset, 'id'> = {
      assetCode: code,
      name: formName.trim(),
      category: formCategory,
      subCategory: formSubCategory.trim() || undefined,
      make: formMake.trim() || undefined,
      model: formModel.trim() || undefined,
      serialNumber: formSerial.trim() || 'N/A',
      purchaseDate: formPurchaseDate || undefined,
      supplier: formSupplier.trim() || undefined,
      invoiceNo: formInvoiceNo.trim() || undefined,
      poNumber: formPoNumber.trim() || undefined,
      valueQAR: Number(formValueQAR) || 0,
      annualDepreciationPct: Number(formDepPct) || 0,
      salvageValueQAR: Number(formSalvageQAR) || 0,
      warrantyStartDate: formWarrantyStart || undefined,
      warrantyEndDate: formWarrantyEnd || undefined,
      storageLocation: effectiveLocation,
      department: formDepartment.trim() || undefined,
      project: formProject.trim() || undefined,
      costCenter: formCostCenter.trim() || undefined,
      condition: formCondition,
      status: formStatus,
      assignedEmployeeId: custEmp?.id,
      assignedEmployeeName: custEmp?.name,
      assignedEmpNo: custEmp?.empNo,
      custodianId: custEmp?.id,
      custodianName: custEmp?.name,
      custodianEmpNo: custEmp?.empNo,
      currentUserId: usrEmp?.id || custEmp?.id,
      currentUserName: usrEmp?.name || custEmp?.name,
      currentUserEmpNo: usrEmp?.empNo || custEmp?.empNo,
      ownershipSince: custEmp ? (editingAsset?.ownershipSince || getQatarTodayISO()) : editingAsset?.ownershipSince,
      notes: formNotes.trim() || undefined
    };

    if (editingAsset) {
      updateAsset(editingAsset.id, payload);
    } else {
      addAsset(payload);
    }
    setShowAssetModal(false);
  };

  const openQuickIssue = (a: CompanyAsset) => {
    setIssuingAsset(a);
    setIssueCustodianId(a.custodianId || a.assignedEmployeeId || '');
    setIssueCurrentUserId(a.currentUserId || '');
    setIssueLocation(a.storageLocation || locationOptions[0] || '');
    setIssueDept(a.department || '');
    setIssueProj(a.project || '');
    setIssueExpectedReturn('');
    setIssueAccessories('');
    setIssueCondition(a.condition || 'Good');
    setIssueNotes('');
    setIssueError(null);
  };

  const handleConfirmQuickIssue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!issuingAsset) return;
    if (!issueCustodianId) {
      setIssueError('Accountable Custodian is mandatory before issuing an asset.');
      return;
    }
    if (!issueLocation.trim()) {
      setIssueError('Physical Location is mandatory before issuing an asset.');
      return;
    }
    const usrEmp = employees.find(emp => emp.id === issueCurrentUserId);
    issueAssetToEmployee(
      issuingAsset.id,
      issueCustodianId,
      issueExpectedReturn || undefined,
      issueNotes.trim() || undefined,
      {
        storageLocation: issueLocation.trim(),
        department: issueDept.trim() || undefined,
        project: issueProj.trim() || undefined,
        accessoriesIncluded: issueAccessories.trim() || undefined,
        conditionOnIssue: issueCondition,
        currentUserId: usrEmp?.id,
        currentUserName: usrEmp?.name,
        currentUserEmpNo: usrEmp?.empNo
      }
    );
    setIssuingAsset(null);
  };

  const handleConfirmReturn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!returningAsset) return;
    returnAsset(returningAsset.id, returnCond, returnNotes.trim() || undefined);
    setReturningAsset(null);
  };

  const handlePrintSelectedStickers = async () => {
    const targets = selectedIds.size > 0
      ? filteredAssets.filter(a => selectedIds.has(a.id))
      : filteredAssets.slice(0, 24);
    if (targets.length === 0) return;

    const stickers: string[] = [];
    for (const a of targets) {
      const payload = buildAssetQRPayload(a, company.name);
      const qrDataUrl = await generateQRCodeDataURL(payload, 180);
      stickers.push(buildAssetTagStickerHtml({ asset: a, company, qrDataUrl }));
    }
    const html = `<!doctype html><html><head><meta charset="utf-8"/><title>QR Asset Tags</title>
      <style>
        body{font-family:Arial,sans-serif;padding:16px;display:grid;grid-template-columns:repeat(2,1fr);gap:14px;}
        @media print{@page{size:A4;margin:10mm;}body{padding:0;}}
      </style>
    </head><body>${stickers.join('')}</body></html>`;
    printHtmlSafely(html);
  };

  const handlePrintHandover = (a: CompanyAsset) => {
    const cust = getAssetCustodian(a);
    const usr = getAssetCurrentUser(a);
    printHtmlSafely(
      buildAssetHandoverVoucherHtml({
        company,
        asset: a,
        voucherType: a.status === 'Issued' ? 'ISSUE / HANDOVER VOUCHER' : 'ASSET RETURN RECEIPT',
        voucherNo: a.lastIssuanceId || `HOV-${a.assetCode}`,
        actionDate: a.issueDate || a.ownershipSince || today,
        custodianName: cust.name || 'Store / Pool',
        custodianEmpNo: cust.empNo,
        currentUserName: usr.name,
        currentUserEmpNo: usr.empNo,
        location: a.storageLocation || 'Central Store',
        project: a.project,
        department: a.department,
        condition: a.condition,
        expectedReturnDate: a.expectedReturnDate,
        issuedBy: 'Store & Asset Officer',
        notes: a.notes
      })
    );
  };

  const handleExportCsv = () => {
    const headers = [
      'Asset Tag', 'Section', 'Name', 'Category', 'Sub-Category', 'Make', 'Model', 'Serial/Chassis',
      'Status', 'Condition', 'Location', 'Department', 'Project', 'Accountable Custodian', 'Custodian EmpNo',
      'Current User', 'Purchase Date', 'Supplier', 'PO Number', 'Purchase Value (QAR)', 'Dep %', 'Current Value (QAR)', 'Warranty End', 'Last Verified'
    ];
    const rows = filteredAssets.map(a => {
      const dep = calculateAssetDepreciation(a);
      const cust = getAssetCustodian(a);
      const usr = getAssetCurrentUser(a);
      return [
        a.assetCode,
        classifyAssetSection(a).toUpperCase(),
        a.name,
        a.category,
        a.subCategory || '',
        a.make || '',
        a.model || '',
        a.serialNumber || a.chassisNumber || '',
        a.status,
        a.condition,
        a.storageLocation || '',
        a.department || '',
        a.project || '',
        cust.name || 'Unassigned',
        cust.empNo || '',
        usr.name || '',
        a.purchaseDate || '',
        a.supplier || '',
        a.poNumber || '',
        getAssetPurchaseValueQAR(a).toFixed(2),
        a.annualDepreciationPct ?? DEFAULT_ASSET_DEPRECIATION_PCT,
        dep.currentValue.toFixed(2),
        a.warrantyEndDate || '',
        a.lastVerifiedDate || ''
      ];
    });
    exportRowsToCsv(`ATC_Assets_${subSection}_${today}.csv`, headers, rows);
  };

  const handlePrintRegister = () => {
    const rowsHtml = filteredAssets
      .map(a => {
        const dep = calculateAssetDepreciation(a);
        const cust = getAssetCustodian(a);
        return `<tr>
          <td class="mono">${escapeHtml(a.assetCode)}</td>
          <td><strong>${escapeHtml(a.name)}</strong><br/><span style="color:#64748b;font-size:10px">${escapeHtml(a.category)}${a.subCategory ? ' · ' + escapeHtml(a.subCategory) : ''}</span></td>
          <td class="mono">${escapeHtml(a.serialNumber || a.chassisNumber || '—')}</td>
          <td>${escapeHtml(a.storageLocation || '—')}</td>
          <td>${escapeHtml(cust.name || 'Store / Unassigned')}</td>
          <td>${escapeHtml(a.status)}</td>
          <td class="num">${formatQAR(getAssetPurchaseValueQAR(a))}</td>
          <td class="num">${formatQAR(dep.currentValue)}</td>
        </tr>`;
      })
      .join('');
    const totalPur = filteredAssets.reduce((s, a) => s + getAssetPurchaseValueQAR(a), 0);
    const totalNbv = filteredAssets.reduce((s, a) => s + calculateAssetDepreciation(a).currentValue, 0);

    const bodyHtml = `
      <div class="kpi-row">
        <div class="kpi"><div class="kpi-label">Listed Assets</div><div class="kpi-val">${filteredAssets.length}</div></div>
        <div class="kpi"><div class="kpi-label">Purchase Value</div><div class="kpi-val">${formatQAR(totalPur)}</div></div>
        <div class="kpi"><div class="kpi-label">Net Book Value</div><div class="kpi-val">${formatQAR(totalNbv)}</div></div>
        <div class="kpi"><div class="kpi-label">Accumulated Dep.</div><div class="kpi-val">${formatQAR(Math.max(0, totalPur - totalNbv))}</div></div>
      </div>
      <table>
        <thead><tr><th>Tag</th><th>Asset</th><th>Serial / Chassis</th><th>Location</th><th>Custodian</th><th>Status</th><th class="num">Purchase (QAR)</th><th class="num">NBV (QAR)</th></tr></thead>
        <tbody>${rowsHtml || '<tr><td colspan="8">No matching assets.</td></tr>'}</tbody>
      </table>
    `;
    printHtmlSafely(
      buildCompanyLetterheadHtml({
        company,
        title: `Company Assets & Equipment Register (${subSection.toUpperCase()})`,
        subtitle: `Filter: Status=${statusFilter} | Location=${locationFilter}`,
        bodyHtml
      })
    );
  };

  const handleCsvFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = parseAssetsCsvImport(text, assets, importSection, assetSettings.tagPrefixes);
    setImportPreview({ rows: res.valid, errors: res.errors });
    setImportNotice(null);
    if (csvFileRef.current) csvFileRef.current.value = '';
  };

  const handleConfirmCsvImport = () => {
    if (!importPreview || importPreview.rows.length === 0) return;
    importPreview.rows.forEach(r => addAsset(r));
    setImportNotice(`Imported ${importPreview.rows.length} assets into ${importSection.toUpperCase()} register.`);
    setImportPreview(null);
    setTimeout(() => setShowImportModal(false), 900);
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredAssets.length && filteredAssets.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredAssets.map(a => a.id)));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div className="space-y-4">
      {/* Sub-Section Segmented Strip (Vehicles | Office Assets | IT Equipment | Tools & Other | All Assets) */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-2 flex flex-wrap items-center gap-1.5">
        {([
          ...ASSET_REGISTER_SECTIONS.map(s => ({ id: s.id as AssetRegisterSection | 'all', label: s.label })),
          { id: 'all' as const, label: 'All Assets' }
        ]).map(tab => {
          const Icon = SECTION_ICON[tab.id];
          const active = subSection === tab.id;
          const summary = sectionSummaries[tab.id];
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSubSection(tab.id);
                setAlertFilter(null);
                setSelectedIds(new Set());
              }}
              className={`px-3 py-2 rounded-xl text-xs transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-cyan-500/20 border border-cyan-400/50 text-white font-bold'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/70 border border-transparent font-medium'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-cyan-300' : 'text-slate-400'}`} />
              <span>{tab.label}</span>
              <span className="text-[10px] font-mono tabular-nums text-slate-400">
                {summary.count} · {formatQAR(summary.currentQAR)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Sub-Section 1: VEHICLES (Reuses full embedded VehiclesAndAssetsView with plate, chassis, Istimara/Insurance/Fahes, odometer, depreciation) */}
      {subSection === 'vehicles' ? (
        <Suspense
          fallback={
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 text-center text-xs text-slate-400">
              Loading Vehicles Asset Register...
            </div>
          }
        >
          <EmbeddedVehiclesRegister
            activeSection="vehicles"
            embeddedInInventory
            onInspectAsset={onInspectAsset}
          />
        </Suspense>
      ) : (
        <>
          {/* Filter & Action Toolbar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                    placeholder="Search tag, name, make/model, serial, custodian, user, location, PO..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <select
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none"
                >
                  <option value="All">All Statuses</option>
                  <option value="Available">Available</option>
                  <option value="Issued">Issued</option>
                  <option value="Under Maintenance">Under Maintenance</option>
                  <option value="Retired">Retired</option>
                  <option value="Disposed">Disposed</option>
                </select>

                <select
                  value={locationFilter}
                  onChange={e => setLocationFilter(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none max-w-[200px]"
                >
                  <option value="All">All Locations</option>
                  {locationOptions.map(loc => (
                    <option key={loc} value={loc}>{loc}</option>
                  ))}
                </select>

                <select
                  value={deptProjFilter}
                  onChange={e => setDeptProjFilter(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none max-w-[200px]"
                >
                  <option value="All">All Depts / Projects</option>
                  {deptProjOptions.map(dp => (
                    <option key={dp} value={dp}>{dp}</option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handlePrintSelectedStickers}
                  disabled={filteredAssets.length === 0}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <QrCode className="w-3.5 h-3.5 text-cyan-300" />
                  <span>{selectedIds.size > 0 ? `Print QR Tags (${selectedIds.size})` : 'Print QR Sheet'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  disabled={filteredAssets.length === 0}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintRegister}
                  disabled={filteredAssets.length === 0}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-400" />
                  <span>Print</span>
                </button>
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setImportSection(
                          subSection === 'office' || subSection === 'it' || subSection === 'tools'
                            ? subSection
                            : 'it'
                        );
                        setImportPreview(null);
                        setImportNotice(null);
                        setShowImportModal(true);
                      }}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5 text-purple-300" />
                      <span>Bulk Import</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openAddModal()}
                      className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      <span>
                        Register {subSection === 'office' ? 'Office Asset' : subSection === 'it' ? 'IT Asset' : subSection === 'tools' ? 'Tool / Equipment' : 'Asset'}
                      </span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {(alertFilter || statusFilter !== 'All' || locationFilter !== 'All' || deptProjFilter !== 'All' || searchTerm) && (
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 text-[11px] text-slate-300">
                <div className="flex items-center gap-2">
                  <Filter className="w-3.5 h-3.5 text-cyan-400" />
                  <span>
                    Showing <strong className="text-white tabular-nums">{filteredAssets.length}</strong> assets
                    {alertFilter ? ` · Alert Filter: ${alertFilter}` : ''}
                    {statusFilter !== 'All' ? ` · Status: ${statusFilter}` : ''}
                    {locationFilter !== 'All' ? ` · Location: ${locationFilter}` : ''}
                    {deptProjFilter !== 'All' ? ` · Dept/Project: ${deptProjFilter}` : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setStatusFilter('All');
                    setLocationFilter('All');
                    setDeptProjFilter('All');
                    setAlertFilter(null);
                    onClearDrillDown?.();
                  }}
                  className="text-cyan-300 hover:text-cyan-200 font-semibold cursor-pointer"
                >
                  Clear Filters
                </button>
              </div>
            )}
          </div>

          {/* Assets Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase tracking-wider font-bold">
                  <tr>
                    <th className="py-3 px-3 w-8">
                      <input
                        type="checkbox"
                        checked={filteredAssets.length > 0 && selectedIds.size === filteredAssets.length}
                        onChange={toggleSelectAll}
                        aria-label="Select all assets"
                        className="accent-cyan-400"
                      />
                    </th>
                    <th className="py-3 px-3">Asset Tag &amp; Item</th>
                    <th className="py-3 px-3">Category / Specs</th>
                    <th className="py-3 px-3">Location &amp; Dept</th>
                    <th className="py-3 px-3">Custodian / User</th>
                    <th className="py-3 px-3 text-right">Purchase (QAR)</th>
                    <th className="py-3 px-3 text-right">Current NBV (QAR)</th>
                    <th className="py-3 px-3 text-center">Status</th>
                    <th className="py-3 px-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredAssets.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 px-4 text-center text-slate-400">
                        <div className="font-semibold text-slate-300 mb-1">No assets match the current filter</div>
                        <p className="text-[11px] text-slate-500 mb-3">
                          Register a new asset or adjust search/location filters above.
                        </p>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openAddModal()}
                            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Register First Asset</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredAssets.map(a => {
                      const dep = calculateAssetDepreciation(a);
                      const pv = getAssetPurchaseValueQAR(a);
                      const cust = getAssetCustodian(a);
                      const usr = getAssetCurrentUser(a);
                      const warrantyDays = a.warrantyEndDate ? diffDaysISO(today, a.warrantyEndDate) : null;
                      const missingOwn = a.status !== 'Retired' && a.status !== 'Disposed' && (!cust.name || !a.storageLocation);

                      return (
                        <tr key={a.id} className="hover:bg-slate-800/40 transition">
                          <td className="py-3 px-3">
                            <input
                              type="checkbox"
                              checked={selectedIds.has(a.id)}
                              onChange={() => toggleSelectOne(a.id)}
                              aria-label={`Select ${a.assetCode}`}
                              className="accent-cyan-400"
                            />
                          </td>
                          <td className="py-3 px-3">
                            <button
                              type="button"
                              onClick={() => onInspectAsset(a)}
                              className="text-left group cursor-pointer"
                            >
                              <div className="font-mono font-bold text-cyan-300 group-hover:underline">
                                {a.assetCode}
                              </div>
                              <div className="font-semibold text-white">{a.name}</div>
                              <div className="text-[10px] text-slate-400 font-mono">
                                S/N: {a.serialNumber || a.chassisNumber || '—'}
                              </div>
                            </button>
                          </td>
                          <td className="py-3 px-3">
                            <div className="text-slate-200 font-medium">{a.category}</div>
                            <div className="text-[10px] text-slate-400">
                              {[a.subCategory, a.make, a.model].filter(Boolean).join(' · ') || 'Standard'}
                            </div>
                            {warrantyDays !== null && warrantyDays >= 0 && warrantyDays <= 60 && (
                              <div className="text-[10px] text-amber-300 font-semibold mt-0.5">
                                Warranty ends in {warrantyDays}d
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3">
                            <div className="text-slate-200 flex items-center gap-1">
                              <MapPin className="w-3 h-3 text-slate-500 shrink-0" />
                              <span className="truncate max-w-[170px]">{a.storageLocation || 'Missing Location'}</span>
                            </div>
                            <div className="text-[10px] text-slate-400">
                              {[a.department, a.project].filter(Boolean).join(' / ') || 'General'}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            {cust.name ? (
                              <div>
                                <div className="text-slate-100 font-semibold">{cust.name}</div>
                                <div className="text-[10px] text-slate-400 font-mono">
                                  {cust.empNo || ''}
                                  {usr.name && usr.name !== cust.name ? ` · User: ${usr.name}` : ''}
                                </div>
                              </div>
                            ) : (
                              <span className={`text-[11px] ${missingOwn ? 'text-amber-300 font-semibold' : 'text-slate-500'}`}>
                                {missingOwn ? 'No Custodian Assigned' : 'Store Custody'}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-200">
                            {pv > 0 ? formatQAR(pv) : '—'}
                          </td>
                          <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-emerald-400">
                            {pv > 0 ? formatQAR(dep.currentValue) : '—'}
                            {pv > 0 && (
                              <div className="text-[10px] font-normal text-slate-400">
                                {dep.annualDepreciationPct}%/yr
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <span className={`inline-block px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${STATUS_BADGE[a.status]}`}>
                              {a.status}
                            </span>
                            <div className="text-[10px] text-slate-500 mt-0.5">{a.condition}</div>
                          </td>
                          <td className="py-3 px-3 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => onInspectAsset(a)}
                                className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                                title="Inspect details, depreciation, custody & audit trail"
                              >
                                <Eye className="w-3 h-3" />
                                <span>Inspect</span>
                              </button>
                              {canEdit && a.status === 'Available' && (
                                <button
                                  type="button"
                                  onClick={() => openQuickIssue(a)}
                                  className="px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-[11px] font-bold cursor-pointer"
                                  title="Issue asset to custodian"
                                >
                                  Issue
                                </button>
                              )}
                              {canEdit && a.status === 'Issued' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReturningAsset(a);
                                    setReturnCond('Good');
                                    setReturnNotes('');
                                  }}
                                  className="px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 text-[11px] font-bold cursor-pointer"
                                  title="Return asset to store"
                                >
                                  Return
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setQrAsset(a)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                                title="QR Tag"
                              >
                                <QrCode className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handlePrintHandover(a)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                                title="Print Handover Voucher"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                              {canEdit && !isVehicleAsset(a) && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => openEditModal(a)}
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 cursor-pointer"
                                    title="Edit asset"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeletingAsset(a)}
                                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-950/60 text-slate-400 hover:text-rose-400 border border-slate-700 cursor-pointer"
                                    title="Delete asset"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </>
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
        </>
      )}

      {/* ADD / EDIT NON-VEHICLE ASSET MODAL */}
      {showAssetModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSaveAsset} className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full p-6 space-y-4 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-white">
                  {editingAsset ? `Edit Asset · ${editingAsset.assetCode}` : 'Register Company Asset'}
                </h2>
                <p className="text-xs text-slate-400">
                  Every asset requires physical location, category, purchase valuation, and serial/tag verification.
                </p>
              </div>
              <button type="button" onClick={() => setShowAssetModal(false)} className="p-2 bg-slate-800 hover:bg-slate-700 rounded-xl text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-medium">
                {formError}
              </div>
            )}

            {duplicateSerialMatch && (
              <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  Duplicate serial number warning: matches existing asset <strong>{duplicateSerialMatch.assetCode}</strong> ({duplicateSerialMatch.name}).
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Asset Group</label>
                <select
                  value={formSection}
                  onChange={e => {
                    const nextSec = e.target.value as Exclude<AssetRegisterSection, 'vehicles'>;
                    setFormSection(nextSec);
                    setFormCategory(SECTION_CATEGORIES[nextSec][0]);
                    if (!editingAsset) {
                      setFormCode(generateNextAssetTag(nextSec, assets, undefined, assetSettings.tagPrefixes));
                    }
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                >
                  <option value="office">Office Assets</option>
                  <option value="it">IT Equipment</option>
                  <option value="tools">Tools &amp; Other Equipment</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Asset Tag / Code *</label>
                <input
                  type="text"
                  value={formCode}
                  onChange={e => setFormCode(e.target.value)}
                  required
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-cyan-300 font-mono font-bold uppercase"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Category *</label>
                <select
                  value={formCategory}
                  onChange={e => setFormCategory(e.target.value as CompanyAsset['category'])}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                >
                  {SECTION_CATEGORIES[formSection].map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-slate-400 mb-1 font-semibold">Asset Name / Description *</label>
                <input
                  type="text"
                  value={formName}
                  onChange={e => setFormName(e.target.value)}
                  placeholder="e.g. Dell Latitude 5540 Core i7 / Executive L-Desk / Hilti Rotary Hammer"
                  required
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Sub-Category</label>
                <input
                  type="text"
                  list="asset-subcat-list"
                  value={formSubCategory}
                  onChange={e => setFormSubCategory(e.target.value)}
                  placeholder="e.g. Laptop, Desk, AC"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                />
                <datalist id="asset-subcat-list">
                  {(assetSettings.subCategoriesBySection[formSection] || []).map(sc => (
                    <option key={sc} value={sc} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Make / Brand</label>
                <input type="text" value={formMake} onChange={e => setFormMake(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Model</label>
                <input type="text" value={formModel} onChange={e => setFormModel(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Serial Number</label>
                <input type="text" value={formSerial} onChange={e => setFormSerial(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono" />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Purchase Date</label>
                <input type="date" value={formPurchaseDate} onChange={e => setFormPurchaseDate(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Purchase Value (QAR)</label>
                <input type="number" min="0" step="0.01" value={formValueQAR} onChange={e => setFormValueQAR(parseFloat(e.target.value) || 0)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-emerald-300 font-mono font-bold" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Dep % / Yr</label>
                  <input type="number" min="0" max="100" step="0.5" value={formDepPct} onChange={e => setFormDepPct(parseFloat(e.target.value) || 0)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono" />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Salvage (QAR)</label>
                  <input type="number" min="0" step="1" value={formSalvageQAR} onChange={e => setFormSalvageQAR(parseFloat(e.target.value) || 0)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono" />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Supplier / Vendor</label>
                <input type="text" value={formSupplier} onChange={e => setFormSupplier(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Invoice Number</label>
                <input type="text" value={formInvoiceNo} onChange={e => setFormInvoiceNo(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono" />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">PO / LPO Number</label>
                <input type="text" value={formPoNumber} onChange={e => setFormPoNumber(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono" />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Warranty Start</label>
                <input type="date" value={formWarrantyStart} onChange={e => setFormWarrantyStart(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Warranty End</label>
                <input type="date" value={formWarrantyEnd} onChange={e => setFormWarrantyEnd(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Condition</label>
                <select value={formCondition} onChange={e => setFormCondition(e.target.value as CompanyAsset['condition'])} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                  <option value="New">New</option>
                  <option value="Good">Good</option>
                  <option value="Fair">Fair</option>
                  <option value="Damaged">Damaged</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Physical Location *</label>
                <select value={formLocation} onChange={e => setFormLocation(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                  {locationOptions.map(l => <option key={l} value={l}>{l}</option>)}
                  <option value="__CUSTOM__">+ Add New Physical Location...</option>
                </select>
                {formLocation === '__CUSTOM__' && (
                  <input
                    type="text"
                    value={formCustomLoc}
                    onChange={e => setFormCustomLoc(e.target.value)}
                    placeholder="Enter building / floor / site location..."
                    className="mt-1.5 w-full bg-slate-950 border border-cyan-500/40 rounded-xl px-3 py-2 text-white"
                  />
                )}
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Department</label>
                <input type="text" list="asset-depts-list" value={formDepartment} onChange={e => setFormDepartment(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                <datalist id="asset-depts-list">
                  {departments.map(d => <option key={d.id} value={d.name} />)}
                </datalist>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Project / Cost Center</label>
                <input type="text" list="asset-proj-list" value={formProject} onChange={e => setFormProject(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                <datalist id="asset-proj-list">
                  {projects.map(p => <option key={p.id} value={p.name} />)}
                </datalist>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Status</label>
                <select value={formStatus} onChange={e => setFormStatus(e.target.value as CompanyAsset['status'])} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                  <option value="Available">Available (In Store)</option>
                  <option value="Issued">Issued (Requires Custodian)</option>
                  <option value="Under Maintenance">Under Maintenance</option>
                  <option value="Retired">Retired</option>
                  <option value="Disposed">Disposed</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <EmployeeSearchPicker
                  employees={employees}
                  selectedEmployeeId={formCustodianId}
                  onSelectEmployee={emp => setFormCustodianId(emp.id)}
                  label={`Accountable Custodian ${formStatus === 'Issued' ? '*' : '(Optional)'}`}
                  required={formStatus === 'Issued'}
                  placeholder="Search custodian by name, emp no, or QID..."
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-slate-400 mb-1 font-semibold">Notes / Specifications</label>
                <input type="text" value={formNotes} onChange={e => setFormNotes(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button type="button" onClick={() => setShowAssetModal(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">Cancel</button>
              <button type="submit" className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold">
                {editingAsset ? 'Save Changes' : 'Register Asset'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* QUICK ISSUE ASSET MODAL */}
      {issuingAsset && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleConfirmQuickIssue} className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">Issue Asset · {issuingAsset.assetCode}</h3>
                <p className="text-xs text-slate-400">{issuingAsset.name}</p>
              </div>
              <button type="button" onClick={() => setIssuingAsset(null)} className="p-1.5 rounded-lg bg-slate-800 text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            {issueError && <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs">{issueError}</div>}
            <div className="space-y-3 text-xs">
              <EmployeeSearchPicker
                employees={employees}
                selectedEmployeeId={issueCustodianId}
                onSelectEmployee={emp => setIssueCustodianId(emp.id)}
                label="Accountable Custodian *"
                required
              />
              <EmployeeSearchPicker
                employees={employees}
                selectedEmployeeId={issueCurrentUserId}
                onSelectEmployee={emp => setIssueCurrentUserId(emp.id)}
                label="Day-to-Day Current User (if different)"
                required={false}
              />
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Physical Location *</label>
                <input list="issue-locs" value={issueLocation} onChange={e => setIssueLocation(e.target.value)} required className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                <datalist id="issue-locs">{locationOptions.map(l => <option key={l} value={l} />)}</datalist>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Department</label>
                  <input value={issueDept} onChange={e => setIssueDept(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Project</label>
                  <input value={issueProj} onChange={e => setIssueProj(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Condition on Issue</label>
                  <select value={issueCondition} onChange={e => setIssueCondition(e.target.value as CompanyAsset['condition'])} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                    <option value="New">New</option>
                    <option value="Good">Good</option>
                    <option value="Fair">Fair</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Expected Return Date</label>
                  <input type="date" value={issueExpectedReturn} onChange={e => setIssueExpectedReturn(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                </div>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Accessories Included (Charger, Bag, Keys...)</label>
                <input value={issueAccessories} onChange={e => setIssueAccessories(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Handover Notes</label>
                <input value={issueNotes} onChange={e => setIssueNotes(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button type="button" onClick={() => setIssuingAsset(null)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold">Confirm Issue</button>
            </div>
          </form>
        </div>
      )}

      {/* RETURN MODAL */}
      {returningAsset && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleConfirmReturn} className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-white">Return Asset to Store · {returningAsset.assetCode}</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Return Condition</label>
                <select value={returnCond} onChange={e => setReturnCond(e.target.value as CompanyAsset['condition'])} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                  <option value="Good">Good</option>
                  <option value="Fair">Fair</option>
                  <option value="Damaged">Damaged</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Inspection Remarks</label>
                <input value={returnNotes} onChange={e => setReturnNotes(e.target.value)} placeholder="All accessories verified" className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button type="button" onClick={() => setReturningAsset(null)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-sky-500 text-slate-950 text-xs font-bold">Confirm Return</button>
            </div>
          </form>
        </div>
      )}

      {/* DELETE CONFIRMATION */}
      {deletingAsset && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-white">Delete Asset · {deletingAsset.assetCode}</h3>
            <p className="text-xs text-slate-300">
              Are you sure you want to delete <strong>{deletingAsset.name}</strong>? For retired/sold/lost items, consider logging an official Asset Disposal instead so audit history is retained.
            </p>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button type="button" onClick={() => setDeletingAsset(null)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  deleteAsset(deletingAsset.id);
                  setDeletingAsset(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                Delete Asset
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BULK CSV IMPORT MODAL */}
      {showImportModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">Bulk Import Assets from CSV</h3>
                <p className="text-xs text-slate-400">
                  Columns supported: Name, Asset Code, Category, Sub-Category, Make, Model, Serial Number, Purchase Date, Supplier, PO Number, Value QAR, Depreciation %, Location, Department, Project, Condition
                </p>
              </div>
              <button type="button" onClick={() => setShowImportModal(false)} className="p-1.5 rounded-lg bg-slate-800 text-slate-400"><X className="w-4 h-4" /></button>
            </div>

            {importNotice && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
                {importNotice}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Default Asset Group</label>
                <select value={importSection} onChange={e => setImportSection(e.target.value as Exclude<AssetRegisterSection, 'vehicles'>)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                  <option value="office">Office Assets</option>
                  <option value="it">IT Equipment</option>
                  <option value="tools">Tools &amp; Other Equipment</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Upload CSV File</label>
                <input ref={csvFileRef} type="file" accept=".csv,text/csv" onChange={handleCsvFileSelected} className="w-full text-xs text-slate-300 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-cyan-500/20 file:text-cyan-300" />
              </div>
            </div>

            {importPreview && (
              <div className="space-y-2 text-xs">
                <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                  <div className="text-emerald-300 font-semibold">{importPreview.rows.length} valid asset rows ready to import</div>
                  {importPreview.errors.length > 0 && (
                    <div className="mt-1.5 text-amber-300 space-y-0.5 max-h-24 overflow-y-auto">
                      {importPreview.errors.map((err, i) => <div key={i}>• {err}</div>)}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button type="button" onClick={() => setShowImportModal(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">Close</button>
              <button
                type="button"
                disabled={!importPreview || importPreview.rows.length === 0}
                onClick={handleConfirmCsvImport}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold disabled:opacity-40"
              >
                Import {importPreview?.rows.length || 0} Assets
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QR MODAL */}
      {qrAsset && (
        <QRCodeModal
          isOpen={Boolean(qrAsset)}
          onClose={() => setQrAsset(null)}
          payload={buildAssetQRPayload(qrAsset, company.name)}
          title={`QR Asset Tag — ${qrAsset.assetCode}`}
          subtitle={qrAsset.name}
        />
      )}
    </div>
  );
};
