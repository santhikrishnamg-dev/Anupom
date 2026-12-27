import React, { useState, useEffect, useRef } from 'react';
import { useHR } from '../context/HRContext';
import { SystemRestorePoint, CompanyProfile, canViewSalary } from '../types';
import { CloudSyncModal } from './CloudSyncModal';
import { CompanyBrandingModal } from './CompanyBrandingModal';
import { CompanyLogo } from './CompanyLogo';
import { isVehicleAsset } from '../utils/assetDepreciation';
import {
  DEFAULT_COMPANY_NAME_AR,
  DEFAULT_COMPANY_NAME_EN,
  translateCompanyNameToArabic,
} from '../utils/companyBrandSync';
import { 
  Database, 
  Search, 
  Plus, 
  Edit, 
  Trash2, 
  Download, 
  Upload, 
  RefreshCw, 
  FileText, 
  Check, 
  AlertTriangle, 
  Code, 
  X, 
  Table, 
  Users, 
  FileSpreadsheet, 
  ShoppingBag, 
  Building2, 
  HardDrive, 
  CalendarRange, 
  Fingerprint, 
  Calculator, 
  Layers, 
  Briefcase, 
  MapPin, 
  Save,
  Package,
  ClipboardList,
  UserX,
  ShieldAlert,
  CheckCircle2,
  ShieldCheck,
  History,
  Sparkles,
  Clock,
  FileDown,
  RotateCcw,
  Globe,
  Phone,
  Mail,
  Calendar,
  UserPlus,
  GitPullRequest,
  Image as ImageIcon,
  Truck,
  Wrench,
  Fuel,
  Receipt,
  Cog
} from 'lucide-react';

interface DeleteConfirmationModalData {
  isOpen: boolean;
  type: 'single' | 'bulk' | 'clear-all' | 'reset-factory';
  entity: string;
  entityLabel: string;
  itemIds: string[];
  itemDisplayNames: string[];
  warningMessage?: string;
}

export const BackendDataCenterView: React.FC = () => {
  const {
    currentRole,
    currentUser,
    employees,
    addEmployee,
    updateEmployee,
    deleteEmployee,
    documents,
    addDocument,
    updateDocument,
    deleteDocument,
    attendanceRecords,
    addAttendanceRecord,
    updateAttendanceRecord,
    deleteAttendanceRecord,
    leaveRequests,
    addLeaveRequest,
    updateLeaveRequest,
    deleteLeaveRequest,
    loans,
    addLoan,
    updateLoan,
    deleteLoan,
    purchaseOrders,
    addPurchaseOrder,
    updatePurchaseOrder,
    deletePurchaseOrder,
    vendors,
    addVendor,
    updateVendor,
    deleteVendor,
    assets,
    addAsset,
    updateAsset,
    deleteAsset,
    inventoryItems,
    addInventoryItem,
    updateInventoryItem,
    deleteInventoryItem,
    itemIssuances,
    deleteItemIssuance,
    finalSettlements,
    deleteFinalSettlement,
    departments,
    addDepartment,
    updateDepartment,
    deleteDepartment,
    projects,
    addProject,
    updateProject,
    deleteProject,
    workLocations,
    addWorkLocation,
    updateWorkLocation,
    deleteWorkLocation,
    jobPostings,
    addJobPosting,
    updateJobPosting,
    deleteJobPosting,
    jobApplicants,
    addJobApplicant,
    updateJobApplicant,
    deleteJobApplicant,
    restorePoints,
    createRestorePoint,
    restoreFromPoint,
    ensureRestorePointData,
    deleteRestorePoint,
    downloadRestorePointJSON,
    downloadCurrentDBBackupJSON,
    exportFullDatabaseJSON,
    importFullDatabaseJSON,
    resetToDefaults,
    company,
    updateCompanyProfile,
    pettyCashStatements,
    visaRequisitions,
    separationRequests,
    recruitmentCandidates,
    appraisalRequests,
    addAppraisalRequest,
    updateAppraisalRequest,
    deleteAppraisalRequest,
    clearAllAppraisalRequests,
    pushToFirebase,
    fleetServiceRules = [],
    updateFleetServiceRule,
    deleteFleetServiceRule,
    fleetServiceRecords = [],
    updateFleetServiceRecord,
    deleteFleetServiceRecord,
    fleetMaintenanceRecords = [],
    updateFleetMaintenanceRecord,
    deleteFleetMaintenanceRecord,
    fleetPartReplacements = [],
    updateFleetPartReplacement,
    deleteFleetPartReplacement,
    fleetAccidentCases = [],
    updateFleetAccidentCase,
    deleteFleetAccidentCase,
    fleetFines = [],
    updateFleetFine,
    deleteFleetFine,
    fleetFuelEntries = [],
    updateFleetFuelEntry,
    deleteFleetFuelEntry,
    assetTransfers = [],
    deleteAssetTransfer,
    assetDisposals = [],
    deleteAssetDisposal,
    assetAudits = [],
    deleteAssetAudit
  } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);

  type EntityKey = 
    | 'restorePoints'
    | 'companyProfile'
    | 'employees' 
    | 'documents' 
    | 'appraisalRequests'
    | 'pettyCash'
    | 'visaRequisitions'
    | 'vehicles'
    | 'fleetServiceRules'
    | 'fleetServiceRecords'
    | 'fleetMaintenanceRecords'
    | 'fleetPartReplacements'
    | 'fleetAccidentCases'
    | 'fleetFines'
    | 'fleetFuelEntries'
    | 'separation'
    | 'jobPostings' 
    | 'jobApplicants' 
    | 'attendance' 
    | 'leaves' 
    | 'loans' 
    | 'purchaseOrders' 
    | 'vendors' 
    | 'assets' 
    | 'inventory' 
    | 'itemIssuances' 
    | 'assetTransfers'
    | 'assetDisposals'
    | 'assetAudits'
    | 'finalSettlements'
    | 'departments' 
    | 'projects' 
    | 'workLocations';

  const [activeEntity, setActiveEntity] = useState<EntityKey>('restorePoints');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showCloudSyncModal, setShowCloudSyncModal] = useState(false);
  const [showCompanyBrandingModal, setShowCompanyBrandingModal] = useState(false);
  
  // Backend Company Profile & Logo State
  const [backendCompanyName, setBackendCompanyName] = useState(company?.name || DEFAULT_COMPANY_NAME_EN);
  const [backendCompanyNameArabic, setBackendCompanyNameArabic] = useState(company?.nameArabic || DEFAULT_COMPANY_NAME_AR);
  const [backendArabicEdited, setBackendArabicEdited] = useState(false);
  const [backendCrNumber, setBackendCrNumber] = useState(company?.crNumber || '');
  const [backendTaxNumber, setBackendTaxNumber] = useState(company?.taxNumber || '');
  const [backendAddress, setBackendAddress] = useState(company?.address || '');
  const [backendCity, setBackendCity] = useState(company?.city || 'Doha');
  const [backendCountry, setBackendCountry] = useState(company?.country || 'Qatar');
  const [backendPhone, setBackendPhone] = useState(company?.phone || '');
  const [backendEmail, setBackendEmail] = useState(company?.email || '');
  const [backendWebsite, setBackendWebsite] = useState(company?.website || '');
  const [backendPobox, setBackendPobox] = useState(company?.pobox || '');
  const [backendLogoPreview, setBackendLogoPreview] = useState(company?.logo || company?.logoUrl || '');
  const [backendLogoShape, setBackendLogoShape] = useState<'rounded' | 'circle' | 'square'>('rounded');
  const [backendCostCenters, setBackendCostCenters] = useState<string[]>(company?.costCenters || ['ATC-PROJ-01', 'ATC-PROJ-02', 'HQ-ADMIN-00', 'WH-LOGISTICS-03']);
  const [newBackendCostCenter, setNewBackendCostCenter] = useState('');
  const [isSavingCompanyBackend, setIsSavingCompanyBackend] = useState(false);
  const [isCompanyFormDirty, setIsCompanyFormDirty] = useState(false);
  const isCompanyFormDirtyRef = useRef(false);
  isCompanyFormDirtyRef.current = isCompanyFormDirty;
  const backendLogoFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (company && !isCompanyFormDirtyRef.current) {
      setBackendCompanyName(company.name || DEFAULT_COMPANY_NAME_EN);
      setBackendCompanyNameArabic(company.nameArabic || DEFAULT_COMPANY_NAME_AR);
      setBackendArabicEdited(false);
      setBackendCrNumber(company.crNumber || '');
      setBackendTaxNumber(company.taxNumber || '');
      setBackendAddress(company.address || '');
      setBackendCity(company.city || 'Doha');
      setBackendCountry(company.country || 'Qatar');
      setBackendPhone(company.phone || '');
      setBackendEmail(company.email || '');
      setBackendWebsite(company.website || '');
      setBackendPobox(company.pobox || '');
      setBackendLogoPreview(company.logo || company.logoUrl || '');
      setBackendCostCenters(company.costCenters || ['ATC-PROJ-01', 'ATC-PROJ-02', 'HQ-ADMIN-00', 'WH-LOGISTICS-03']);
    }
  }, [company]);

  const handleBackendLogoFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please upload an image file (PNG, JPG, SVG, WebP).', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast('Logo file size exceeds 5MB limit.', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      if (base64) {
        setIsCompanyFormDirty(true);
        setBackendLogoPreview(base64);
        showToast(`Logo "${file.name}" loaded. Click "Save Company Name & Logo" below to apply.`, 'success');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleBackendResetLogo = () => {
    setIsCompanyFormDirty(true);
    setBackendLogoPreview('');
    showToast('Reset to official corporate crest. Click "Save Company Name & Logo" below to apply.', 'info');
  };

  const handleBackendAddCostCenter = () => {
    if (!newBackendCostCenter.trim()) return;
    const code = newBackendCostCenter.trim().toUpperCase();
    if (!backendCostCenters.includes(code)) {
      setIsCompanyFormDirty(true);
      setBackendCostCenters(prev => [...prev, code]);
    }
    setNewBackendCostCenter('');
  };

  const handleBackendRemoveCostCenter = (code: string) => {
    setIsCompanyFormDirty(true);
    setBackendCostCenters(prev => prev.filter(c => c !== code));
  };

  const handleBackendSaveCompanyProfile = async () => {
    if (!backendCompanyName.trim()) {
      showToast('Company name cannot be blank.', 'error');
      return;
    }
    setIsSavingCompanyBackend(true);
    try {
      const trimmedName = backendCompanyName.trim();
      const resolvedArabic =
        !backendArabicEdited && trimmedName !== (company?.name || '').trim()
          ? translateCompanyNameToArabic(trimmedName)
          : backendCompanyNameArabic.trim() || translateCompanyNameToArabic(trimmedName);

      const isExternalUrl = Boolean(company?.logoUrl) && backendLogoPreview === company?.logoUrl;
      const updatedProfile: CompanyProfile = {
        name: trimmedName,
        nameArabic: resolvedArabic,
        crNumber: backendCrNumber.trim(),
        taxNumber: backendTaxNumber.trim(),
        address: backendAddress.trim(),
        city: backendCity.trim(),
        country: backendCountry.trim(),
        phone: backendPhone.trim(),
        email: backendEmail.trim(),
        website: backendWebsite.trim(),
        pobox: backendPobox.trim(),
        costCenters: backendCostCenters,
        logo: isExternalUrl ? '' : (backendLogoPreview || ''),
        logoUrl: isExternalUrl ? company?.logoUrl : ''
      };
      const res = await updateCompanyProfile(updatedProfile);
      setIsCompanyFormDirty(false);
      setBackendArabicEdited(false);

      if (res.savedToCloud) {
        showToast('Company Name & Logo updated and synced to Cloud Database!', 'success');
      } else {
        showToast(
          `Saved locally across open modules, but Cloud Database sync failed: ${res.error || 'Check permissions or connection.'}`,
          'error'
        );
      }
    } catch (err: any) {
      showToast(`Failed saving company profile: ${err?.message || 'Error'}`, 'error');
    } finally {
      setIsSavingCompanyBackend(false);
    }
  };
  
  // Toast Notification
  const [toast, setToast] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
    setToast({ type, message });
    setTimeout(() => {
      setToast(null);
    }, 4000);
  };

  // Warning & Confirmation Delete Modal State
  const [deleteModal, setDeleteModal] = useState<DeleteConfirmationModalData>({
    isOpen: false,
    type: 'single',
    entity: 'employees',
    entityLabel: 'Employees Directory',
    itemIds: [],
    itemDisplayNames: []
  });

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [newRecordData, setNewRecordData] = useState<any>({});
  const [editingRecord, setEditingRecord] = useState<any | null>(null);
  const [rawJsonEditingRecord, setRawJsonEditingRecord] = useState<any | null>(null);
  const [rawJsonText, setRawJsonText] = useState('');
  const [jsonSyntaxError, setJsonSyntaxError] = useState<string | null>(null);
  
  // Bulk CSV Import Modal
  const [showImportModal, setShowImportModal] = useState(false);
  const [importText, setImportText] = useState('');
  const [importPreviewRows, setImportPreviewRows] = useState<any[]>([]);

  // Raw Database Backup Modal
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [restoreJsonText, setRestoreJsonText] = useState('');

  // System Restore Point Modals
  const [showCreateRestoreModal, setShowCreateRestoreModal] = useState(false);
  const [newRestoreName, setNewRestoreName] = useState('');
  const [newRestoreNotes, setNewRestoreNotes] = useState('');
  const [newRestoreTag, setNewRestoreTag] = useState<SystemRestorePoint['tag']>('manual_backup');
  const [showRestorePointConfirmModal, setShowRestorePointConfirmModal] = useState(false);
  const [targetRestorePoint, setTargetRestorePoint] = useState<SystemRestorePoint | null>(null);
  const jsonFileInputRef = useRef<HTMLInputElement | null>(null);

  // -------------------------------------------------------------
  // Data Entity Configs
  // -------------------------------------------------------------
  const entityConfigs: { id: EntityKey; label: string; icon: any; count: number; color: string }[] = [
    { id: 'restorePoints', label: 'Restore Points', icon: ShieldCheck, count: restorePoints?.length || 0, color: 'text-emerald-400' },
    { id: 'companyProfile', label: 'Company Name & Logo', icon: Building2, count: 1, color: 'text-purple-400' },
    { id: 'employees', label: 'Employees Directory', icon: Users, count: employees.length, color: 'text-amber-400' },
    { id: 'appraisalRequests', label: 'Appraisal Requests', icon: GitPullRequest, count: appraisalRequests?.length || 0, color: 'text-amber-400' },
    { id: 'pettyCash', label: 'Petty Cash Statements', icon: Calculator, count: pettyCashStatements?.length || 0, color: 'text-purple-400' },
    { id: 'visaRequisitions', label: 'Visa Renewal Requisitions', icon: FileText, count: visaRequisitions?.length || 0, color: 'text-cyan-400' },
    { id: 'vehicles', label: '1. Vehicles & Fleet Register', icon: Truck, count: assets.filter(isVehicleAsset).length, color: 'text-amber-300' },
    { id: 'fleetServiceRules', label: 'Fleet: Service Rules', icon: Clock, count: fleetServiceRules.length, color: 'text-teal-400' },
    { id: 'fleetServiceRecords', label: 'Fleet: Service Jobs', icon: Wrench, count: fleetServiceRecords.length, color: 'text-cyan-400' },
    { id: 'fleetMaintenanceRecords', label: 'Fleet: Maintenance Logs', icon: Wrench, count: fleetMaintenanceRecords.length, color: 'text-emerald-400' },
    { id: 'fleetPartReplacements', label: 'Fleet: Parts & Tyres', icon: Cog, count: fleetPartReplacements.length, color: 'text-amber-400' },
    { id: 'fleetAccidentCases', label: 'Fleet: Accident Cases', icon: ShieldAlert, count: fleetAccidentCases.length, color: 'text-rose-400' },
    { id: 'fleetFines', label: 'Fleet: Traffic Fines', icon: Receipt, count: fleetFines.length, color: 'text-orange-400' },
    { id: 'fleetFuelEntries', label: 'Fleet: Fuel Logs', icon: Fuel, count: fleetFuelEntries.length, color: 'text-sky-400' },
    { id: 'separation', label: 'Separation & DCF', icon: UserX, count: separationRequests?.length || 0, color: 'text-rose-400' },
    { id: 'documents', label: 'Document Vault', icon: FileText, count: documents.length, color: 'text-sky-400' },
    { id: 'jobPostings', label: 'Indeed & Web Job Openings', icon: Briefcase, count: jobPostings.length, color: 'text-emerald-400' },
    { id: 'jobApplicants', label: 'ATS Job Candidates', icon: Users, count: jobApplicants.length, color: 'text-blue-400' },
    { id: 'attendance', label: 'Attendance Logs', icon: Fingerprint, count: attendanceRecords.length, color: 'text-purple-400' },
    { id: 'leaves', label: 'Leave Requests', icon: CalendarRange, count: leaveRequests.length, color: 'text-emerald-400' },
    { id: 'loans', label: 'Loans & Advances', icon: Calculator, count: loans.length, color: 'text-indigo-400' },
    { id: 'purchaseOrders', label: 'Purchase Orders', icon: ShoppingBag, count: purchaseOrders.length, color: 'text-amber-400' },
    { id: 'vendors', label: 'Vendors Directory', icon: Building2, count: vendors.length, color: 'text-blue-400' },
    { id: 'assets', label: '2. Company Assets & Equipment', icon: HardDrive, count: assets.filter(a => !isVehicleAsset(a)).length, color: 'text-rose-400' },
    { id: 'inventory', label: 'Assets & Inventory — Stock & PPE', icon: Package, count: inventoryItems?.length || 0, color: 'text-amber-300' },
    { id: 'itemIssuances', label: 'Custody & Issuances', icon: ClipboardList, count: itemIssuances?.length || 0, color: 'text-indigo-300' },
    { id: 'assetTransfers', label: 'Asset Custody Transfers', icon: ClipboardList, count: assetTransfers.length, color: 'text-cyan-300' },
    { id: 'assetDisposals', label: 'Asset Disposals & Write-Offs', icon: FileText, count: assetDisposals.length, color: 'text-rose-300' },
    { id: 'assetAudits', label: 'Asset Verification Audits', icon: ShieldCheck, count: assetAudits.length, color: 'text-emerald-300' },
    { id: 'finalSettlements', label: 'EOSB Final Settlements', icon: UserX, count: finalSettlements?.length || 0, color: 'text-rose-300' },
    { id: 'departments', label: 'Departments & Cost Centers', icon: Layers, count: departments.length, color: 'text-teal-400' },
    { id: 'projects', label: 'Projects & Sites', icon: Briefcase, count: projects.length, color: 'text-cyan-400' },
    { id: 'workLocations', label: 'Work Locations', icon: MapPin, count: workLocations?.length || 0, color: 'text-emerald-300' },
  ];

  // Helper to get active records
  const getActiveRecords = (): any[] => {
    switch (activeEntity) {
      case 'restorePoints': return restorePoints || [];
      case 'companyProfile': return company ? [company] : [];
      case 'employees': return employees;
      case 'appraisalRequests': return appraisalRequests || [];
      case 'pettyCash': return pettyCashStatements || [];
      case 'visaRequisitions': return visaRequisitions || [];
      case 'vehicles': return assets.filter(isVehicleAsset);
      case 'fleetServiceRules': return fleetServiceRules;
      case 'fleetServiceRecords': return fleetServiceRecords;
      case 'fleetMaintenanceRecords': return fleetMaintenanceRecords;
      case 'fleetPartReplacements': return fleetPartReplacements;
      case 'fleetAccidentCases': return fleetAccidentCases;
      case 'fleetFines': return fleetFines;
      case 'fleetFuelEntries': return fleetFuelEntries;
      case 'separation': return separationRequests || [];
      case 'documents': return documents;
      case 'jobPostings': return jobPostings;
      case 'jobApplicants': return jobApplicants;
      case 'attendance': return attendanceRecords;
      case 'leaves': return leaveRequests;
      case 'loans': return loans;
      case 'purchaseOrders': return purchaseOrders;
      case 'vendors': return vendors;
      case 'assets': return assets.filter(a => !isVehicleAsset(a));
      case 'inventory': return inventoryItems || [];
      case 'itemIssuances': return itemIssuances || [];
      case 'assetTransfers': return assetTransfers || [];
      case 'assetDisposals': return assetDisposals || [];
      case 'assetAudits': return assetAudits || [];
      case 'finalSettlements': return finalSettlements || [];
      case 'departments': return departments;
      case 'projects': return projects;
      case 'workLocations': return workLocations || [];
      default: return [];
    }
  };

  const activeRecords = getActiveRecords();
  const currentEntityConfig = entityConfigs.find(c => c.id === activeEntity) || entityConfigs[0];

  // Filtered records based on search
  const filteredRecords = activeRecords.filter(rec => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return Object.values(rec).some(val => 
      val !== null && val !== undefined && String(val).toLowerCase().includes(q)
    );
  });

  // Handle Multi-Select Checkboxes
  const toggleSelectAll = () => {
    if (selectedIds.length === filteredRecords.length && filteredRecords.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredRecords.map(r => r.id));
    }
  };

  const toggleSelectRow = (id: string) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  // Helper to format record display name for delete warnings
  const getRecordDisplayName = (rec: any): string => {
    if (!rec) return 'Record';
    if (rec.requestNo) return `Appraisal ${rec.requestNo} - ${rec.employeeName || 'Staff'} [${rec.currentStage || 'Stage'}]`;
    if (rec.name && rec.empNo) return `${rec.name} (Emp #${rec.empNo})`;
    if (rec.name) return rec.name;
    if (rec.candidateName) return `${rec.candidateName} (ATS Applicant)`;
    if (rec.title && rec.jobCode) return `${rec.title} (${rec.jobCode})`;
    if (rec.title) return rec.title;
    if (rec.employeeName && rec.docType) return `${rec.docType} - ${rec.employeeName} (${rec.docNumber || 'No Doc#'})`;
    if (rec.employeeName && rec.leaveType) return `${rec.leaveType} for ${rec.employeeName} (${rec.days} days)`;
    if (rec.employeeName && rec.type) return `${rec.type} for ${rec.employeeName} (QAR ${rec.principalAmount || 0})`;
    if (rec.employeeName && rec.date) return `Attendance: ${rec.employeeName} on ${rec.date} [${rec.status}]`;
    if (rec.poNumber) return `PO ${rec.poNumber} (${rec.vendorName || 'Vendor'})`;
    if (rec.assetCode) return `Asset ${rec.assetCode} - ${rec.name || 'Equipment'}`;
    if (rec.itemCode) return `Item ${rec.itemCode} - ${rec.name || 'Stock'}`;
    if (rec.voucherNumber) return `Voucher ${rec.voucherNumber} (${rec.employeeName || 'Recipient'})`;
    if (rec.code) return `${rec.code} - ${rec.name || 'Item'}`;
    if (rec.locationName) return `${rec.locationName} (${rec.city || 'Qatar'})`;
    if (rec.id) return `Record #${rec.id}`;
    return 'Selected Record';
  };

  // -------------------------------------------------------------
  // DELETION TRIGGERS WITH IN-APP WARNING MODAL
  // -------------------------------------------------------------

  // Trigger Single Delete Warning Modal
  const requestSingleDelete = (rec: any) => {
    const displayName = getRecordDisplayName(rec);
    setDeleteModal({
      isOpen: true,
      type: 'single',
      entity: activeEntity,
      entityLabel: currentEntityConfig.label,
      itemIds: [rec.id],
      itemDisplayNames: [displayName],
      warningMessage: `You are about to permanently delete 1 record from ${currentEntityConfig.label}. This action is permanent and cannot be undone.`
    });
  };

  // Trigger Bulk Delete Warning Modal
  const requestBulkDelete = () => {
    if (selectedIds.length === 0) return;
    const selectedRecords = activeRecords.filter(r => selectedIds.includes(r.id));
    const displayNames = selectedRecords.slice(0, 5).map(r => getRecordDisplayName(r));
    if (selectedRecords.length > 5) {
      displayNames.push(`...and ${selectedRecords.length - 5} more record(s)`);
    }

    setDeleteModal({
      isOpen: true,
      type: 'bulk',
      entity: activeEntity,
      entityLabel: currentEntityConfig.label,
      itemIds: selectedIds,
      itemDisplayNames: displayNames,
      warningMessage: `CRITICAL: You are about to permanently delete ${selectedIds.length} selected record(s) from ${currentEntityConfig.label}. This batch deletion cannot be recovered.`
    });
  };

  // Trigger Clear All In Entity Warning Modal
  const requestClearAllEntity = () => {
    if (activeRecords.length === 0) {
      showToast(`No records found in ${currentEntityConfig.label} to delete.`, 'info');
      return;
    }

    setDeleteModal({
      isOpen: true,
      type: 'clear-all',
      entity: activeEntity,
      entityLabel: currentEntityConfig.label,
      itemIds: activeRecords.map(r => r.id),
      itemDisplayNames: [`ALL ${activeRecords.length} records in ${currentEntityConfig.label}`],
      warningMessage: `HIGH RISK WARNING: You are about to wipe and delete ALL ${activeRecords.length} record(s) from ${currentEntityConfig.label}. This table will become completely empty.`
    });
  };

  // Trigger Full Factory Reset Warning Modal
  const requestFactoryReset = () => {
    setDeleteModal({
      isOpen: true,
      type: 'reset-factory',
      entity: 'all',
      entityLabel: 'Complete HRMIS Database',
      itemIds: ['all'],
      itemDisplayNames: ['All Local Storage State, Custom Changes, and Database Records'],
      warningMessage: `MAXIMUM WARNING: This will erase all modified records, imported datasets, and local adjustments across all modules and revert the entire system to initial factory seed defaults.`
    });
  };

  // Execute Deletion After User Explicitly Confirms Warning
  const executeConfirmedDeletion = () => {
    const { type, entity, itemIds } = deleteModal;

    if (type === 'reset-factory') {
      resetToDefaults();
      setDeleteModal(prev => ({ ...prev, isOpen: false }));
      setSelectedIds([]);
      showToast('Database successfully reset to statutory factory default records.', 'success');
      return;
    }

    let deletedCount = 0;
    itemIds.forEach(id => {
      switch (entity) {
        case 'employees': deleteEmployee(id); deletedCount++; break;
        case 'documents': deleteDocument(id); deletedCount++; break;
        case 'attendance': deleteAttendanceRecord(id); deletedCount++; break;
        case 'leaves': deleteLeaveRequest(id); deletedCount++; break;
        case 'loans': deleteLoan(id); deletedCount++; break;
        case 'purchaseOrders': deletePurchaseOrder(id); deletedCount++; break;
        case 'vendors': deleteVendor(id); deletedCount++; break;
        case 'assets': deleteAsset(id); deletedCount++; break;
        case 'inventory': deleteInventoryItem(id); deletedCount++; break;
        case 'itemIssuances': deleteItemIssuance(id); deletedCount++; break;
        case 'finalSettlements': deleteFinalSettlement(id); deletedCount++; break;
        case 'departments': deleteDepartment(id); deletedCount++; break;
        case 'projects': deleteProject(id); deletedCount++; break;
        case 'workLocations': deleteWorkLocation(id); deletedCount++; break;
        case 'jobPostings': deleteJobPosting(id); deletedCount++; break;
        case 'jobApplicants': deleteJobApplicant(id); deletedCount++; break;
        case 'appraisalRequests': deleteAppraisalRequest(id); deletedCount++; break;
        case 'vehicles': deleteAsset(id); deletedCount++; break;
        case 'fleetServiceRules': deleteFleetServiceRule(id); deletedCount++; break;
        case 'fleetServiceRecords': deleteFleetServiceRecord(id); deletedCount++; break;
        case 'fleetMaintenanceRecords': deleteFleetMaintenanceRecord(id); deletedCount++; break;
        case 'fleetPartReplacements': deleteFleetPartReplacement(id); deletedCount++; break;
        case 'fleetAccidentCases': deleteFleetAccidentCase(id); deletedCount++; break;
        case 'fleetFines': deleteFleetFine(id); deletedCount++; break;
        case 'fleetFuelEntries': deleteFleetFuelEntry(id); deletedCount++; break;
        case 'assetTransfers': deleteAssetTransfer(id); deletedCount++; break;
        case 'assetDisposals': deleteAssetDisposal(id); deletedCount++; break;
        case 'assetAudits': deleteAssetAudit(id); deletedCount++; break;
      }
    });

    // Deselect removed items
    setSelectedIds(prev => prev.filter(id => !itemIds.includes(id)));
    setDeleteModal(prev => ({ ...prev, isOpen: false }));
    showToast(`Successfully deleted ${deletedCount} record(s) from ${deleteModal.entityLabel}.`, 'success');
  };

  // Raw JSON Modal open
  const openRawJsonEditor = (rec: any) => {
    setRawJsonEditingRecord(rec);
    setRawJsonText(JSON.stringify(rec, null, 2));
    setJsonSyntaxError(null);
  };

  const handleSaveRawJson = () => {
    try {
      const parsed = JSON.parse(rawJsonText);
      if (!parsed.id) {
        setJsonSyntaxError("Record MUST contain an 'id' property.");
        return;
      }

      switch (activeEntity) {
        case 'employees': updateEmployee(parsed.id, parsed); break;
        case 'appraisalRequests': updateAppraisalRequest(parsed.id, parsed); break;
        case 'documents': updateDocument(parsed.id, parsed); break;
        case 'attendance': updateAttendanceRecord(parsed.id, parsed); break;
        case 'leaves': updateLeaveRequest(parsed.id, parsed); break;
        case 'loans': updateLoan(parsed.id, parsed); break;
        case 'purchaseOrders': updatePurchaseOrder(parsed.id, parsed); break;
        case 'vendors': updateVendor(parsed.id, parsed); break;
        case 'assets': updateAsset(parsed.id, parsed); break;
        case 'vehicles': updateAsset(parsed.id, parsed); break;
        case 'fleetServiceRules': updateFleetServiceRule(parsed.id, parsed); break;
        case 'fleetServiceRecords': updateFleetServiceRecord(parsed.id, parsed); break;
        case 'fleetMaintenanceRecords': updateFleetMaintenanceRecord(parsed.id, parsed); break;
        case 'fleetPartReplacements': updateFleetPartReplacement(parsed.id, parsed); break;
        case 'fleetAccidentCases': updateFleetAccidentCase(parsed.id, parsed); break;
        case 'fleetFines': updateFleetFine(parsed.id, parsed); break;
        case 'fleetFuelEntries': updateFleetFuelEntry(parsed.id, parsed); break;
        case 'inventory': updateInventoryItem(parsed.id, parsed); break;
        case 'departments': updateDepartment(parsed.id, parsed.name, parsed.code); break;
        case 'projects': updateProject(parsed.id, parsed); break;
        case 'workLocations': updateWorkLocation(parsed.id, parsed); break;
        case 'jobPostings': updateJobPosting(parsed.id, parsed); break;
        case 'jobApplicants': updateJobApplicant(parsed.id, parsed); break;
      }

      setRawJsonEditingRecord(null);
      showToast('Record updated via backend JSON inspection successfully.', 'success');
    } catch (err: any) {
      setJsonSyntaxError(`JSON Syntax Error: ${err.message}`);
    }
  };

  const handleOpenAddModal = () => {
    let initial: any = {};
    if (activeEntity === 'employees') {
      let maxEmp = 1000;
      employees.forEach(e => {
        const n = parseInt(e.empNo, 10);
        if (!isNaN(n) && n > maxEmp) maxEmp = n;
      });
      initial = {
        empNo: String(maxEmp + 1),
        name: '',
        qid: '',
        designation: 'Senior Engineer',
        department: departments[0]?.name || 'Engineering',
        basicSalary: 8000,
        housingAllowance: 2000,
        foodAllowance: 500,
        transportAllowance: 500,
        doj: '2026-08-01',
        nationality: 'Qatari',
        passportNo: '',
        phone: '',
        email: '',
        status: 'Active'
      };
    } else if (activeEntity === 'documents') {
      initial = {
        employeeId: employees[0]?.id || '',
        employeeName: employees[0]?.name || '',
        docType: 'Qatar ID',
        docNumber: '',
        issueDate: '2025-01-01',
        expiryDate: '2027-01-01',
        notes: ''
      };
    } else if (activeEntity === 'attendance') {
      initial = {
        employeeId: employees[0]?.id || '',
        employeeName: employees[0]?.name || '',
        empNo: employees[0]?.empNo || '',
        department: employees[0]?.department || '',
        date: new Date().toISOString().split('T')[0],
        checkIn: '08:00',
        checkOut: '17:00',
        status: 'Present',
        source: 'manual',
        notes: ''
      };
    } else if (activeEntity === 'leaves') {
      initial = {
        employeeId: employees[0]?.id || '',
        employeeName: employees[0]?.name || '',
        leaveType: 'Annual Leave',
        startDate: '2026-09-01',
        endDate: '2026-09-05',
        days: 5,
        reason: 'Vacation',
        status: 'Approved'
      };
    } else if (activeEntity === 'loans') {
      initial = {
        employeeId: employees[0]?.id || '',
        employeeName: employees[0]?.name || '',
        type: 'Personal Loan',
        principalAmount: 10000,
        monthlyInstallment: 1000,
        status: 'Active'
      };
    } else if (activeEntity === 'purchaseOrders') {
      const now = new Date();
      const mm = String(now.getMonth() + 1).padStart(2, '0');
      const yy = String(now.getFullYear()).slice(-2);
      let maxSeq = 1173;
      purchaseOrders.forEach(po => {
        if (po.poSeq && po.poSeq > maxSeq) maxSeq = po.poSeq;
      });
      const nextSeq = maxSeq + 1;
      initial = {
        poNumber: `ATC-QR-${mm}${yy}-${nextSeq}`,
        poSeq: nextSeq,
        vendorName: vendors[0]?.name || 'Supplier LLC',
        project: projects[0]?.name || 'Lusail Marina Infrastructure Phase 2',
        totalAmount: 15000,
        status: 'Approved',
        notes: ''
      };
    } else if (activeEntity === 'vendors') {
      initial = {
        name: '',
        category: 'General Supplier',
        contactPerson: '',
        phone: '',
        email: '',
        crNumber: '',
        address: 'Doha, Qatar',
        paymentTerms: '30 Days'
      };
    } else if (activeEntity === 'assets') {
      initial = {
        assetCode: `AST-${Date.now().toString().slice(-4)}`,
        name: '',
        category: 'IT Equipment',
        serialNumber: '',
        condition: 'Good',
        status: 'In Use'
      };
    } else if (activeEntity === 'inventory') {
      initial = {
        itemCode: `INV-${Date.now().toString().slice(-4)}`,
        name: '',
        category: 'PPE / Safety Gear',
        unit: 'Pcs',
        totalPurchased: 50,
        issuedQuantity: 0,
        unitPriceQAR: 45,
        minReorderLevel: 10
      };
    } else if (activeEntity === 'departments') {
      initial = {
        code: `DEP-${Date.now().toString().slice(-4)}`,
        name: '',
        headOfDepartment: ''
      };
    } else if (activeEntity === 'projects') {
      initial = {
        code: `PRJ-${Date.now().toString().slice(-4)}`,
        name: '',
        client: '',
        location: 'Doha',
        status: 'In Progress'
      };
    } else if (activeEntity === 'workLocations') {
      initial = {
        locationName: '',
        type: 'Site',
        zone: 'Zone 57',
        street: 'Street 24',
        building: 'Building 12',
        city: 'Doha'
      };
    } else if (activeEntity === 'jobPostings') {
      initial = {
        title: '',
        department: departments[0]?.name || 'Engineering',
        location: 'Doha, Qatar',
        employmentType: 'Full-time',
        experienceRequired: '3-5 Years',
        openPositions: 2,
        status: 'Active'
      };
    } else if (activeEntity === 'jobApplicants') {
      initial = {
        candidateName: '',
        email: '',
        phone: '+974 ',
        appliedRole: 'Site Engineer',
        currentDesignation: 'Civil Engineer',
        nationality: 'Resident',
        stage: 'New Applied'
      };
    } else if (activeEntity === 'appraisalRequests') {
      const targetEmp = employees[0];
      const count = (appraisalRequests || []).length + 1;
      initial = {
        requestNo: `ATC-PAR-2026-${String(count).padStart(3, '0')}`,
        employeeId: targetEmp?.id || 'emp-01',
        employeeName: targetEmp?.name || 'Staff Member',
        empNo: targetEmp?.empNo || '1004',
        qid: targetEmp?.qid || '28500000000',
        designation: targetEmp?.designation || 'Project Engineer',
        department: targetEmp?.department || 'Operations Division',
        project: targetEmp?.project || 'Lusail Marina Infrastructure Phase 2',
        joiningDate: targetEmp?.doj || '2024-01-01',
        currentBasicSalary: targetEmp?.basicSalary || 4500,
        currentGrossSalary: targetEmp?.grossSalary || 6500,
        appraisalType: 'Salary Increment',
        cycle: 'Annual 2026',
        proposedSalaryIncrementQAR: 500,
        proposedBonusQAR: 0,
        proposedNewGrossSalary: (targetEmp?.grossSalary || 6500) + 500,
        proposedNewDesignation: targetEmp?.designation || 'Senior Site Supervisor',
        justification: 'Consistent high quality execution and site performance',
        effectiveDate: new Date().toISOString().split('T')[0],
        currentStage: 'Site Incharge',
        status: 'Draft',
        siteInchargeStep: {
          inchargeName: 'Site In-Charge',
          date: new Date().toISOString().split('T')[0],
          qualityRating: 5,
          safetyRating: 5,
          attendanceRating: 5,
          equipmentRating: 5,
          conductRating: 5,
          overallSiteScore: 100,
          overallGrade: 'Grade A (Outstanding >90%)',
          comments: 'Exemplary work quality'
        }
      };
    }
    setNewRecordData(initial);
    setShowAddModal(true);
  };

  const handleSaveNewRecord = () => {
    switch (activeEntity) {
      case 'employees': addEmployee(newRecordData); break;
      case 'appraisalRequests': addAppraisalRequest(newRecordData); break;
      case 'documents': addDocument(newRecordData); break;
      case 'attendance': addAttendanceRecord(newRecordData); break;
      case 'leaves': addLeaveRequest(newRecordData); break;
      case 'loans': addLoan(newRecordData); break;
      case 'purchaseOrders': addPurchaseOrder(newRecordData); break;
      case 'vendors': addVendor(newRecordData); break;
      case 'assets': addAsset(newRecordData); break;
      case 'inventory': addInventoryItem(newRecordData); break;
      case 'departments': addDepartment({ name: newRecordData.name, code: newRecordData.code }); break;
      case 'projects': addProject(newRecordData); break;
      case 'workLocations': addWorkLocation(newRecordData); break;
      case 'jobPostings': addJobPosting(newRecordData); break;
      case 'jobApplicants': addJobApplicant(newRecordData); break;
    }
    setShowAddModal(false);
    showToast(`New ${currentEntityConfig.label} record created successfully.`, 'success');
  };

  // CSV Export
  const handleExportCSV = () => {
    if (activeRecords.length === 0) {
      showToast('No records available to export.', 'info');
      return;
    }

    const headers = Object.keys(activeRecords[0]).filter(k => typeof activeRecords[0][k] !== 'object');
    const rows = filteredRecords.map(rec => 
      headers.map(h => `"${String(rec[h] ?? '').replace(/"/g, '""')}"`).join(',')
    );

    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `ATC_HRMIS_${activeEntity}_${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast(`Exported ${filteredRecords.length} records to CSV.`, 'success');
  };

  // CSV Sample Download
  const handleDownloadSampleCSV = () => {
    let sampleData = "";
    if (activeEntity === 'employees') {
      sampleData = "empNo,name,qid,designation,department,basicSalary,housingAllowance,transportAllowance,doj,nationality,passportNo,status,phone,email\n" +
                 "1010,Ahmed Al-Mansoori,28812345678,Site Engineer,Operations Division,8500,2500,1000,2024-03-01,Qatari,QTR-998822,Active,+974 5500 1122,ahmed.m@anupomtrading.local\n" +
                 "1011,Rahul Sharma,29198765432,Safety Officer,Civil Projects,6000,2000,800,2023-11-15,Indian,IND-443311,Active,+974 6611 2233,rahul.s@anupomtrading.local";
    } else if (activeEntity === 'documents') {
      sampleData = "employeeName,docType,docNumber,issueDate,expiryDate,notes\n" +
                 "Ahmed Al-Mansoori,QID,28812345678,2023-01-01,2027-01-01,Verified QID Card\n" +
                 "Rahul Sharma,Passport,IND-443311,2021-05-10,2031-05-09,Indian Passport";
    } else if (activeEntity === 'vendors') {
      sampleData = "name,category,contactPerson,phone,email,crNumber,taxId,paymentTerms,address\n" +
                 "Qatar Building Supplies WLL,Building Materials,Jassim Al-Sulaiti,+974 4455 9900,sales@qbs.qa,98765,334411,90 Days,Industrial Area Street 24 Doha";
    } else if (activeEntity === 'appraisalRequests') {
      sampleData = "requestNo,employeeName,empNo,designation,department,project,appraisalType,proposedSalaryIncrementQAR,proposedBonusQAR,currentStage,status,effectiveDate\n" +
                 "ATC-PAR-2026-006,Imran Siddiqui,1003,Operations Manager,Operations Division,Lusail Marina Infrastructure Phase 2,Salary Increment,500,0,Site Incharge,Draft,2026-10-01\n" +
                 "ATC-PAR-2026-007,Arjun Menon,1004,Project Engineer,Operations Division,West Bay Commercial Complex,Promotion,800,1000,Project Manager,Pending PM Review,2026-11-01";
    } else {
      sampleData = "name,code,description,status\n" +
                 "Sample Record 1,SMP-01,Description details,Active";
    }

    const blob = new Blob([sampleData], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `ATC_Sample_CSV_${activeEntity}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Restore Points Handlers
  const handleOpenCreateRestorePoint = () => {
    const now = new Date();
    const dateFormatted = now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) + ' ' + now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setNewRestoreName(`HRMIS Backup Snapshot (${dateFormatted})`);
    setNewRestoreNotes(`Complete database restore point created from active workspace.`);
    setNewRestoreTag('manual_backup');
    setShowCreateRestoreModal(true);
  };

  const handleSaveCreateRestorePoint = () => {
    if (!newRestoreName.trim()) {
      showToast("Please enter a valid restore point name.", 'error');
      return;
    }
    const created = createRestorePoint(newRestoreName.trim(), newRestoreNotes.trim(), newRestoreTag);
    setShowCreateRestoreModal(false);
    showToast(`Restore point "${created.name}" created and saved successfully!`, 'success');
  };

  const handleOpenRestoreConfirm = (pt: SystemRestorePoint) => {
    setTargetRestorePoint(pt);
    setShowRestorePointConfirmModal(true);
  };

  const handleConfirmRestoreFromPoint = async () => {
    if (!targetRestorePoint) return;
    // Snapshot data is stored in the cloud – load it first if it is not in memory yet
    const snapshot = await ensureRestorePointData(targetRestorePoint.id);
    const ok = snapshot ? restoreFromPoint(targetRestorePoint.id, snapshot) : false;
    if (ok) {
      setShowRestorePointConfirmModal(false);
      setTargetRestorePoint(null);
      showToast(`Database restored to snapshot: "${targetRestorePoint.name}"!`, 'success');
    } else {
      showToast("Failed to restore from snapshot. Check integrity.", 'error');
    }
  };

  const handleDeleteRestorePoint = (pt: SystemRestorePoint) => {
    if (pt.tag === 'golden_baseline') {
      showToast("The Golden Baseline cannot be deleted as it serves as the master factory image.", 'error');
      return;
    }
    deleteRestorePoint(pt.id);
    showToast(`Restore point "${pt.name}" deleted.`, 'info');
  };

  const handleFileUploadForRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const text = event.target?.result as string;
        setRestoreJsonText(text);
        showToast(`Loaded backup file "${file.name}" (${(file.size / 1024).toFixed(1)} KB). Ready to restore.`, 'info');
      } catch (err) {
        showToast("Failed reading backup file.", 'error');
      }
    };
    reader.readAsText(file);
  };

  // Full Database JSON Backup Export
  const handleExportFullDBBackup = () => {
    downloadCurrentDBBackupJSON();
    showToast('Complete DB JSON exported! Includes Finance (Petty cash till date), Vehicles, Compliance, Assets and Inventory & Employees.', 'success');
  };

  // Full Database Restore from JSON Text
  const handleRestoreFullDB = () => {
    try {
      if (!restoreJsonText.trim()) {
        showToast("Please paste valid backup JSON text into the area.", 'error');
        return;
      }
      const parsed = JSON.parse(restoreJsonText);
      const ok = importFullDatabaseJSON(parsed);
      if (ok) {
        setShowRestoreModal(false);
        setRestoreJsonText('');
        showToast("Database restored successfully from JSON backup file!", 'success');
      } else {
        showToast("Failed to restore. Please ensure JSON contains valid HRMIS structure.", 'error');
      }
    } catch (e: any) {
      showToast(`Invalid JSON format: ${e.message}`, 'error');
    }
  };

  // Parse CSV text for Bulk Ingestion
  const handleParseCSVInput = (csvText: string) => {
    const lines = csvText.trim().split('\n').map(l => l.trim()).filter(l => l.length > 0);
    if (lines.length < 2) {
      setImportPreviewRows([]);
      return;
    }

    const headers = lines[0].split(',').map(h => h.replace(/^"(.*)"$/, '$1').trim());
    const parsedRows: any[] = [];

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map(c => c.replace(/^"(.*)"$/, '$1').trim());
      const rowObj: any = {};
      headers.forEach((h, idx) => {
        let val: any = cols[idx] ?? '';
        if (val !== '' && !isNaN(Number(val))) val = Number(val);
        rowObj[h] = val;
      });
      parsedRows.push(rowObj);
    }

    setImportPreviewRows(parsedRows);
  };

  // Ingest Bulk CSV Data
  const handleExecuteBulkIngest = () => {
    if (importPreviewRows.length === 0) return;

    let successCount = 0;
    importPreviewRows.forEach(row => {
      switch (activeEntity) {
        case 'employees':
          addEmployee({
            empNo: String(row.empNo || Math.floor(1050 + Math.random()*500)),
            name: row.name || 'New Staff',
            qid: String(row.qid || '28500000000'),
            designation: row.designation || 'Staff',
            department: row.department || 'Operations',
            project: row.project || row.department || 'Operations Division',
            basicSalary: Number(row.basicSalary || 4000),
            foodAllowance: Number(row.foodAllowance || 300),
            housingAllowance: Number(row.housingAllowance || 1500),
            transportAllowance: Number(row.transportAllowance || 500),
            otAllowance: 0,
            otherAllowance: 0,
            grossSalary: Number(row.grossSalary || (Number(row.basicSalary||4000) + 2300)),
            doj: row.doj || '2025-01-01',
            nationality: row.nationality || 'Indian',
            passportNo: row.passportNo || 'P1234567',
            passportExpiry: row.passportExpiry || '2028-12-31',
            qidExpiry: row.qidExpiry || '2027-12-31',
            visaType: row.visaType || 'Work Visa',
            visaExpiry: row.visaExpiry || '2027-12-31',
            workPermitExpiry: row.workPermitExpiry || '2027-12-31',
            sponsor: row.sponsor || company?.name?.trim() || DEFAULT_COMPANY_NAME_EN,
            maritalStatus: 'Married',
            dependents: 0,
            contractType: 'unlimited',
            probationEndDate: '2025-07-01',
            workLocation: row.workLocation || 'Doha',
            bankName: row.bankName || 'QNB',
            iban: row.iban || 'QA12QNBA00000000123456',
            email: row.email || 'staff@anupomtrading.local',
            phone: row.phone || '+974 5500 0000',
            status: row.status || 'Active',
            role: row.role || 'Employee'
          });
          break;
        case 'documents':
          addDocument({
            employeeId: row.employeeId || employees[0]?.id || 'emp-01',
            employeeName: row.employeeName || employees[0]?.name || 'Employee',
            docType: row.docType || 'QID',
            docNumber: String(row.docNumber || '28500000000'),
            issueDate: row.issueDate || '2024-01-01',
            expiryDate: row.expiryDate || '2027-01-01',
            verificationStatus: 'Verified',
            notes: row.notes || 'CSV Ingested'
          });
          break;
        case 'vendors':
          addVendor({
            name: row.name || 'New Supplier WLL',
            category: row.category || 'Building Materials',
            contactPerson: row.contactPerson || 'Sales Admin',
            email: row.email || 'sales@vendor.qa',
            phone: row.phone || '+974 4400 0000',
            crNumber: String(row.crNumber || '12345'),
            taxId: String(row.taxId || '54321'),
            address: row.address || 'Industrial Area, Doha',
            paymentTerms: row.paymentTerms || '90 Days'
          });
          break;
        default:
          break;
      }
      successCount++;
    });

    setShowImportModal(false);
    setImportText('');
    setImportPreviewRows([]);
    showToast(`Successfully ingested ${successCount} record(s) into ${currentEntityConfig.label}!`, 'success');
  };

  return (
    <div className="space-y-6">
      
      {/* Toast Notification Banner */}
      {toast && (
        <div className={`fixed top-4 right-4 z-[999] flex items-center space-x-2 px-4 py-3 rounded-xl border shadow-xl transition-all duration-300 ${
          toast.type === 'success' 
            ? 'bg-emerald-950/90 border-emerald-500/50 text-emerald-200'
            : toast.type === 'error'
            ? 'bg-red-950/90 border-red-500/50 text-red-200'
            : 'bg-sky-950/90 border-sky-500/50 text-sky-200'
        }`}>
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          ) : toast.type === 'error' ? (
            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0" />
          ) : (
            <Check className="w-5 h-5 text-sky-400 shrink-0" />
          )}
          <span className="text-xs font-semibold">{toast.message}</span>
        </div>
      )}

      {/* Top Banner Header */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center space-x-4">
          <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-2xl text-amber-400">
            <Database className="w-8 h-8" />
          </div>
          <div>
            <div className="flex items-center space-x-2 text-amber-400 text-xs font-semibold uppercase tracking-wider mb-1">
              <Table className="w-4 h-4" />
              <span>HRMIS Master Database & Backend Data Studio</span>
            </div>
            <h1 className="text-xl font-bold text-white tracking-tight">
              Backend Data Studio, CRUD Operations & Record Deletion
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Direct administrative database studio to add, edit, inspect JSON, delete single or bulk records with confirmation warnings, and manage raw persistent storage.
            </p>
          </div>
        </div>

        {/* Database Level Backup & Restore Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowCloudSyncModal(true)}
            className="px-3.5 py-2 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white border border-cyan-400/40 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-lg shadow-cyan-950/40 cursor-pointer"
            title="Link and synchronize current system records to Cloud Database for all logins"
          >
            <Database className="w-4 h-4 text-cyan-200" />
            <span>Cloud Database Sync</span>
          </button>

          <button
            onClick={() => setShowCompanyBrandingModal(true)}
            className="px-3.5 py-2 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white border border-purple-400/40 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-lg shadow-purple-950/40 cursor-pointer"
            title="Manage company legal name, Arabic title, CR number, and upload company logo"
          >
            <Building2 className="w-4 h-4 text-purple-200" />
            <span>Company & Logo Studio</span>
          </button>

          <button
            onClick={handleOpenCreateRestorePoint}
            className="px-3.5 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white border border-emerald-400/40 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-lg shadow-emerald-950/40 cursor-pointer"
            title="Create a full system snapshot with notes and metadata including Finance, Vehicles, Compliance, and Inventory"
          >
            <ShieldCheck className="w-4 h-4 text-emerald-200" />
            <span>Create Restore Point</span>
          </button>

          <button
            onClick={handleExportFullDBBackup}
            className="px-3.5 py-2 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white border border-amber-400/40 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow-lg shadow-amber-950/40 cursor-pointer"
            title="Download complete HRMIS database dump as JSON file with all modules"
          >
            <Download className="w-4 h-4 text-amber-200" />
            <span>Download Backup JSON</span>
          </button>

          <button
            onClick={() => setShowRestoreModal(true)}
            className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
            title="Restore database state from uploaded JSON file"
          >
            <Upload className="w-3.5 h-3.5 text-sky-400" />
            <span>Restore DB JSON</span>
          </button>

          <button
            onClick={requestFactoryReset}
            className="px-3 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl text-xs font-bold transition flex items-center space-x-1.5"
            title="Reset database to fresh seed defaults"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Reset Factory Data</span>
          </button>
        </div>
      </div>

      {/* Entity Selector Tabs (Home Menu Style) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-8 lg:grid-cols-9 gap-2">
        {entityConfigs.map(cfg => {
          const Icon = cfg.icon;
          const isActive = activeEntity === cfg.id;
          return (
            <button
              key={cfg.id}
              onClick={() => {
                setActiveEntity(cfg.id);
                setSelectedIds([]);
              }}
              className={`p-3 rounded-2xl border text-left transition-all duration-200 flex flex-col justify-between space-y-2 backdrop-blur-xl ${
                isActive
                  ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)] ring-1 ring-cyan-400/30'
                  : 'bg-slate-900/80 border-slate-800/90 text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon className={`w-4 h-4 transition-colors ${isActive ? 'text-cyan-300' : 'text-slate-500'}`} />
                <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded font-bold transition-colors ${
                  isActive ? 'bg-cyan-400 text-slate-950' : 'bg-slate-950 text-slate-400'
                }`}>
                  {cfg.count}
                </span>
              </div>
              <span className={`text-[11px] font-semibold truncate leading-tight ${isActive ? 'text-white' : 'text-slate-300'}`}>{cfg.label}</span>
            </button>
          );
        })}
      </div>

      {/* ------------------------------------------------------------- */}
      {/* RESTORE POINTS DEDICATED VIEW */}
      {/* ------------------------------------------------------------- */}
      {activeEntity === 'restorePoints' ? (
        <div className="space-y-6">
          {/* Header Banner */}
          <div className="bg-gradient-to-r from-emerald-950/50 via-slate-900 to-slate-900 border border-emerald-500/30 rounded-2xl p-6 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="flex items-start space-x-4">
                <div className="p-3 bg-emerald-500/20 border border-emerald-500/40 rounded-2xl text-emerald-400">
                  <ShieldCheck className="w-8 h-8" />
                </div>
                <div>
                  <div className="flex items-center space-x-2 text-emerald-400 text-xs font-bold uppercase tracking-wider mb-1">
                    <Database className="w-4 h-4" />
                    <span>Active System Recovery Engine</span>
                  </div>
                  <h2 className="text-lg font-bold text-white tracking-tight">
                    System Restore Points & Database Backup Snapshots
                  </h2>
                  <p className="text-xs text-slate-400 mt-1 max-w-2xl leading-relaxed">
                    Create point-in-time snapshots of all HRMIS entities (Employees, Documents, Attendance logs, Leaves, Loans, Assets and Inventory, POs, Departments & Projects). Restore immediately or download offline JSON backups.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  onClick={handleOpenCreateRestorePoint}
                  className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center space-x-2 shadow-lg shadow-emerald-950/50"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Restore Point Now</span>
                </button>
                <button
                  onClick={handleExportFullDBBackup}
                  className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold rounded-xl text-xs transition flex items-center space-x-2"
                >
                  <Download className="w-4 h-4 text-amber-400" />
                  <span>Download Backup JSON</span>
                </button>
              </div>
            </div>
          </div>

          {/* Restore Points Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {restorePoints && restorePoints.length > 0 ? (
              restorePoints.map((pt) => {
                const formattedDate = new Date(pt.timestamp).toLocaleDateString('en-GB', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit'
                });

                const tagStyles = {
                  golden_baseline: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
                  manual_backup: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
                  pre_update: 'bg-blue-500/20 text-blue-300 border-blue-500/40',
                  auto_snapshot: 'bg-purple-500/20 text-purple-300 border-purple-500/40',
                }[pt.tag] || 'bg-slate-800 text-slate-300 border-slate-700';

                const tagLabels = {
                  golden_baseline: 'Golden Baseline',
                  manual_backup: 'Manual Backup',
                  pre_update: 'Pre-Update Snapshot',
                  auto_snapshot: 'Auto Snapshot',
                }[pt.tag] || 'Snapshot';

                return (
                  <div
                    key={pt.id}
                    className="bg-slate-900 border border-slate-800 hover:border-slate-700 rounded-2xl p-5 flex flex-col justify-between space-y-4 shadow-sm transition hover:shadow-md"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border uppercase tracking-wider ${tagStyles}`}>
                          {tagLabels}
                        </span>
                        <div className="flex items-center space-x-1 text-slate-400 text-[11px] font-mono">
                          <Clock className="w-3.5 h-3.5 text-slate-500" />
                          <span>{formattedDate}</span>
                        </div>
                      </div>

                      <h3 className="text-sm font-bold text-white tracking-tight leading-snug">
                        {pt.name}
                      </h3>

                      {pt.notes && (
                        <p className="text-xs text-slate-400 mt-1.5 leading-relaxed line-clamp-2">
                          {pt.notes}
                        </p>
                      )}

                      {/* Record counts pills */}
                      <div className="mt-4 pt-3 border-t border-slate-800/80">
                        <div className="text-[10px] uppercase font-bold text-slate-500 mb-2">Captured Dataset Structure:</div>
                        <div className="flex flex-wrap gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-slate-800 text-[10px] font-medium">
                            <strong className="text-amber-400">{pt.recordCounts.employees}</strong> Employees
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-slate-800 text-[10px] font-medium">
                            <strong className="text-purple-400">{pt.recordCounts.attendanceRecords}</strong> Attendance
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-slate-800 text-[10px] font-medium">
                            <strong className="text-sky-400">{pt.recordCounts.documents}</strong> Docs
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-slate-800 text-[10px] font-medium">
                            <strong className="text-emerald-400">{pt.recordCounts.leaveRequests}</strong> Leaves
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-slate-800 text-[10px] font-medium">
                            <strong className="text-indigo-400">{pt.recordCounts.loans}</strong> Loans
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-slate-800 text-[10px] font-medium">
                            <strong className="text-rose-400">{pt.recordCounts.assets}</strong> Assets
                          </span>
                          {(pt.recordCounts.pettyCashStatements !== undefined || pt.recordCounts.loans !== undefined) && (
                            <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-purple-500/30 text-[10px] font-medium">
                              <strong className="text-purple-400">{pt.recordCounts.pettyCashStatements || 0}</strong> Petty Cash
                            </span>
                          )}
                          {pt.recordCounts.visaRequisitions !== undefined && (
                            <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-cyan-500/30 text-[10px] font-medium">
                              <strong className="text-cyan-400">{pt.recordCounts.visaRequisitions}</strong> Visa Reqs
                            </span>
                          )}
                          {pt.recordCounts.vehicles !== undefined && (
                            <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-amber-500/30 text-[10px] font-medium">
                              <strong className="text-amber-300">{pt.recordCounts.vehicles}</strong> Vehicles
                            </span>
                          )}
                          {(pt.recordCounts.fleetServiceRecords !== undefined || pt.recordCounts.fleetFuelEntries !== undefined) && (
                            <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-teal-500/30 text-[10px] font-medium">
                              <strong className="text-teal-300">
                                {(pt.recordCounts.fleetServiceRules || 0) +
                                  (pt.recordCounts.fleetServiceRecords || 0) +
                                  (pt.recordCounts.fleetMaintenanceRecords || 0) +
                                  (pt.recordCounts.fleetPartReplacements || 0) +
                                  (pt.recordCounts.fleetAccidentCases || 0) +
                                  (pt.recordCounts.fleetFines || 0) +
                                  (pt.recordCounts.fleetFuelEntries || 0)}
                              </strong>{' '}
                              Fleet Logs
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-slate-800 text-[10px] font-medium">
                            <strong className="text-emerald-300">{pt.recordCounts.inventoryItems}</strong> Stock Items
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-slate-800 text-[10px] font-medium">
                            <strong className="text-blue-300">{pt.recordCounts.purchaseOrders}</strong> LPOs
                          </span>
                          <span className="px-2 py-0.5 rounded bg-slate-950 text-slate-300 border border-emerald-500/30 text-[10px] font-medium">
                            <strong className="text-emerald-400">100%</strong> WPS / Compliance
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
                      <button
                        onClick={() => handleOpenRestoreConfirm(pt)}
                        className="flex-1 py-2 px-3 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Restore Snapshot</span>
                      </button>

                      <button
                        onClick={async () => { const snapshot = await ensureRestorePointData(pt.id); if (snapshot) downloadRestorePointJSON(pt.id, snapshot); else showToast('Snapshot data could not be loaded from the cloud.', 'error'); }}
                        className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-xl transition"
                        title="Download JSON file for this restore point"
                      >
                        <Download className="w-4 h-4 text-amber-400" />
                      </button>

                      {pt.tag !== 'golden_baseline' && (
                        <button
                          onClick={() => handleDeleteRestorePoint(pt)}
                          className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl transition"
                          title="Delete restore point"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="col-span-full py-12 text-center text-slate-500 bg-slate-900 border border-slate-800 rounded-2xl">
                <ShieldCheck className="w-12 h-12 mx-auto mb-3 text-slate-600" />
                <p className="text-sm font-semibold text-slate-400">No Restore Points Created Yet</p>
                <p className="text-xs text-slate-500 mt-1">Click "Create Restore Point Now" above to create your first backup point.</p>
              </div>
            )}
          </div>
        </div>
      ) : activeEntity === 'companyProfile' ? (
        <div className="space-y-6 animate-in fade-in duration-200">
          {/* Header Banner */}
          <div className="bg-gradient-to-r from-purple-950/60 via-slate-900 to-slate-900 border border-purple-500/30 rounded-2xl p-6 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="flex items-start space-x-4">
                <div className="p-3 bg-purple-500/20 border border-purple-500/40 rounded-2xl text-purple-400">
                  <Building2 className="w-8 h-8" />
                </div>
                <div>
                  <div className="flex items-center space-x-2 text-purple-400 text-xs font-bold uppercase tracking-wider mb-1">
                    <Sparkles className="w-4 h-4" />
                    <span>Backend Enterprise Configuration</span>
                  </div>
                  <h2 className="text-lg font-bold text-white tracking-tight">
                    Company Name, Legal Profile & Logo Studio
                  </h2>
                  <p className="text-xs text-slate-400 mt-1 max-w-2xl leading-relaxed">
                    Modify official legal company names (English and Arabic), Commercial Registration (CR), Tax ID, and upload custom high-resolution corporate logos. Changes persist to Cloud Firestore, local storage, and server backup across all logins.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowCompanyBrandingModal(true)}
                  className="px-4 py-2.5 bg-purple-600 hover:bg-purple-500 text-white font-bold rounded-xl text-xs transition flex items-center space-x-2 shadow-lg shadow-purple-950/50 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Open Full Branding Modal</span>
                </button>
              </div>
            </div>
          </div>

          {/* Grid Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left Column: Live Brand & Logo Card (5 cols) */}
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-slate-900 border border-purple-500/30 rounded-2xl p-6 shadow-sm flex flex-col items-center text-center">
                <div className="text-xs font-bold uppercase tracking-wider text-purple-400 mb-4 flex items-center space-x-1.5">
                  <ImageIcon className="w-4 h-4" />
                  <span>Corporate Logo Preview</span>
                </div>

                {/* Logo Display */}
                <div className="p-4 bg-slate-950 rounded-2xl border border-slate-800 shadow-inner my-2 flex items-center justify-center min-h-[140px] w-full max-w-[220px]">
                  <CompanyLogo
                    size={120}
                    shape={backendLogoShape}
                    src={backendLogoPreview || undefined}
                    alt={backendCompanyName}
                  />
                </div>

                <h3 className="text-sm font-bold text-white mt-3 leading-snug">
                  {backendCompanyName || DEFAULT_COMPANY_NAME_EN}
                </h3>
                <p className="text-xs text-purple-300 font-arabic mt-1" dir="rtl">
                  {backendCompanyNameArabic || DEFAULT_COMPANY_NAME_AR}
                </p>

                <div className="w-full mt-4 pt-4 border-t border-slate-800/80 text-left text-xs space-y-2">
                  <div className="flex justify-between text-slate-400">
                    <span>CR Number:</span>
                    <span className="font-mono font-bold text-white">{backendCrNumber}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Tax Card ID:</span>
                    <span className="font-mono font-bold text-white">{backendTaxNumber}</span>
                  </div>
                  <div className="flex justify-between text-slate-400">
                    <span>Headquarters:</span>
                    <span className="text-slate-300 truncate max-w-[200px]">{backendCity}, {backendCountry}</span>
                  </div>
                </div>

                {/* Logo Upload & Controls */}
                <div className="w-full mt-6 pt-4 border-t border-slate-800/80 space-y-3">
                  <input
                    type="file"
                    ref={backendLogoFileInputRef}
                    onChange={handleBackendLogoFileUpload}
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                  />
                  
                  <button
                    type="button"
                    onClick={() => backendLogoFileInputRef.current?.click()}
                    className="w-full py-2.5 px-4 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white rounded-xl text-xs font-bold transition flex items-center justify-center space-x-2 shadow-lg shadow-purple-950/30 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Upload & Change Logo</span>
                  </button>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleBackendResetLogo}
                      className="flex-1 py-2 px-3 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-xl text-xs font-medium transition flex items-center justify-center space-x-1.5"
                      title="Reset to default official corporate crest"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-slate-400" />
                      <span>Reset to Crest</span>
                    </button>

                    <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl p-0.5">
                      {(['rounded', 'circle', 'square'] as const).map(shape => (
                        <button
                          key={shape}
                          type="button"
                          onClick={() => setBackendLogoShape(shape)}
                          className={`px-2 py-1 text-[10px] font-bold uppercase rounded-lg transition ${
                            backendLogoShape === shape
                              ? 'bg-purple-600 text-white shadow'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {shape}
                        </button>
                      ))}
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 text-center">
                    Accepts PNG, JPG, WebP, SVG (Max 5MB). Automatically scales to voucher headers.
                  </p>
                </div>
              </div>
            </div>

            {/* Right Column: Company Legal Profile Form (7 cols) */}
            <div className="lg:col-span-7">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <h3 className="text-sm font-bold text-white flex items-center space-x-2">
                    <FileText className="w-4 h-4 text-purple-400" />
                    <span>Company Name & Legal Identity</span>
                  </h3>
                  <span className="text-[11px] text-slate-400">Master Record</span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  {/* Company Name English */}
                  <div className="md:col-span-2">
                    <label className="block text-slate-300 font-semibold mb-1">
                      Company Name (English) <span className="text-rose-400">*</span>
                    </label>
                    <input
                      type="text"
                      value={backendCompanyName}
                      onChange={e => {
                        const nextName = e.target.value;
                        setIsCompanyFormDirty(true);
                        setBackendCompanyName(nextName);
                        if (!backendArabicEdited) {
                          setBackendCompanyNameArabic(translateCompanyNameToArabic(nextName));
                        }
                      }}
                      placeholder="Official Legal English Title"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-slate-200 focus:outline-none focus:border-purple-500/50 font-medium"
                    />
                  </div>

                  {/* Company Name Arabic */}
                  <div className="md:col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-slate-300 font-semibold">
                        Company Name (Arabic) <span className="text-slate-500 text-[11px]">(الاسم التجاري باللغة العربية)</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setIsCompanyFormDirty(true);
                          setBackendArabicEdited(false);
                          setBackendCompanyNameArabic(translateCompanyNameToArabic(backendCompanyName || DEFAULT_COMPANY_NAME_EN));
                        }}
                        className="text-[10px] text-cyan-400 hover:text-cyan-300 font-semibold cursor-pointer"
                      >
                        Auto-sync Arabic
                      </button>
                    </div>
                    <input
                      type="text"
                      dir="rtl"
                      value={backendCompanyNameArabic}
                      onChange={e => {
                        setIsCompanyFormDirty(true);
                        setBackendArabicEdited(true);
                        setBackendCompanyNameArabic(e.target.value);
                      }}
                      placeholder={DEFAULT_COMPANY_NAME_AR}
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-slate-200 focus:outline-none focus:border-purple-500/50 font-arabic text-sm text-right"
                    />
                  </div>

                  {/* CR Number */}
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">
                      Commercial Registration (CR #)
                    </label>
                    <input
                      type="text"
                      value={backendCrNumber}
                      onChange={e => { setIsCompanyFormDirty(true); setBackendCrNumber(e.target.value); }}
                      placeholder=""
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-purple-500/50 font-mono"
                    />
                  </div>

                  {/* Tax Number */}
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">
                      Tax Identification Number
                    </label>
                    <input
                      type="text"
                      value={backendTaxNumber}
                      onChange={e => { setIsCompanyFormDirty(true); setBackendTaxNumber(e.target.value); }}
                      placeholder=""
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-purple-500/50 font-mono"
                    />
                  </div>

                  {/* Address */}
                  <div className="md:col-span-2">
                    <label className="block text-slate-300 font-semibold mb-1">
                      Head Office Street Address
                    </label>
                    <input
                      type="text"
                      value={backendAddress}
                      onChange={e => { setIsCompanyFormDirty(true); setBackendAddress(e.target.value); }}
                      placeholder=""
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-purple-500/50"
                    />
                  </div>

                  {/* City & Country */}
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">City</label>
                    <input
                      type="text"
                      value={backendCity}
                      onChange={e => { setIsCompanyFormDirty(true); setBackendCity(e.target.value); }}
                      placeholder="Doha"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-purple-500/50"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">Country</label>
                    <input
                      type="text"
                      value={backendCountry}
                      onChange={e => { setIsCompanyFormDirty(true); setBackendCountry(e.target.value); }}
                      placeholder="Qatar"
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-purple-500/50"
                    />
                  </div>

                  {/* Phone & Email */}
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">Official Telephone</label>
                    <input
                      type="text"
                      value={backendPhone}
                      onChange={e => { setIsCompanyFormDirty(true); setBackendPhone(e.target.value); }}
                      placeholder=""
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-purple-500/50 font-mono"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">Official HR / Admin Email</label>
                    <input
                      type="text"
                      value={backendEmail}
                      onChange={e => { setIsCompanyFormDirty(true); setBackendEmail(e.target.value); }}
                      placeholder=""
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-purple-500/50"
                    />
                  </div>

                  {/* Website & P.O. Box */}
                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">Company Website</label>
                    <input
                      type="text"
                      value={backendWebsite}
                      onChange={e => { setIsCompanyFormDirty(true); setBackendWebsite(e.target.value); }}
                      placeholder=""
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-purple-500/50"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-300 font-semibold mb-1">P.O. Box</label>
                    <input
                      type="text"
                      value={backendPobox}
                      onChange={e => { setIsCompanyFormDirty(true); setBackendPobox(e.target.value); }}
                      placeholder=""
                      className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-purple-500/50"
                    />
                  </div>

                  {/* Cost Centers */}
                  <div className="md:col-span-2">
                    <label className="block text-slate-300 font-semibold mb-1">Cost Centers / Project Codes</label>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {backendCostCenters.map(cc => (
                        <span
                          key={cc}
                          className="inline-flex items-center space-x-1 px-2.5 py-1 bg-purple-500/15 border border-purple-500/30 text-purple-300 rounded-lg text-xs font-mono font-bold"
                        >
                          <span>{cc}</span>
                          <button
                            type="button"
                            onClick={() => handleBackendRemoveCostCenter(cc)}
                            className="text-purple-400 hover:text-rose-400 ml-1"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newBackendCostCenter}
                        onChange={e => setNewBackendCostCenter(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); handleBackendAddCostCenter(); }}}
                        placeholder="e.g. ATC-PROJ-03, QTR-RAIL-01"
                        className="flex-1 bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-purple-500/50 uppercase font-mono"
                      />
                      <button
                        type="button"
                        onClick={handleBackendAddCostCenter}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-xl text-xs font-bold transition flex items-center space-x-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Code</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Save Action */}
                <div className="pt-4 border-t border-slate-800 flex items-center justify-end space-x-3">
                  <button
                    type="button"
                    onClick={handleBackendSaveCompanyProfile}
                    disabled={isSavingCompanyBackend}
                    className="px-5 py-2.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-bold rounded-xl text-xs transition flex items-center space-x-2 shadow-lg shadow-purple-950/40 cursor-pointer disabled:opacity-50"
                  >
                    {isSavingCompanyBackend ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin text-purple-200" />
                        <span>Saving & Syncing to Cloud...</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-4 h-4 text-purple-200" />
                        <span>Save Company Name & Logo (Sync to Cloud)</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Control Panel Toolbar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-4">
            
            {/* Search Bar */}
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                placeholder={`Search ${currentEntityConfig.label}...`}
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-9 pr-4 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
              />
            </div>

            {/* Selected Record Counter & Bulk Actions */}
            {selectedIds.length > 0 && (
              <div className="flex items-center space-x-2 bg-amber-500/10 border border-amber-500/20 px-3 py-1.5 rounded-xl text-xs text-amber-300">
                <span className="font-bold">{selectedIds.length} Selected</span>
                <button
                  onClick={requestBulkDelete}
                  className="ml-2 px-2.5 py-1 bg-red-500/20 hover:bg-red-500/30 text-red-300 border border-red-500/40 rounded-lg text-[11px] font-bold transition flex items-center space-x-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Delete Selected</span>
                </button>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
              <button
                onClick={handleOpenAddModal}
                className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center space-x-1.5 shadow"
              >
                <Plus className="w-4 h-4" />
                <span>Add Record</span>
              </button>

              <button
                onClick={() => setShowImportModal(true)}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-bold rounded-xl text-xs transition flex items-center space-x-1.5"
              >
                <Upload className="w-4 h-4 text-emerald-400" />
                <span>Bulk CSV Import</span>
              </button>

              <button
                onClick={handleDownloadSampleCSV}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-medium rounded-xl text-xs transition flex items-center space-x-1.5"
                title="Download CSV header template for bulk entry"
              >
                <FileSpreadsheet className="w-4 h-4 text-sky-400" />
                <span>Sample CSV</span>
              </button>

              <button
                onClick={handleExportCSV}
                className="px-3.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 font-medium rounded-xl text-xs transition flex items-center space-x-1.5"
              >
                <Download className="w-4 h-4 text-amber-400" />
                <span>Export CSV</span>
              </button>

              {activeRecords.length > 0 && (
                <button
                  onClick={requestClearAllEntity}
                  className="px-3 py-2 bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl text-xs font-semibold transition flex items-center space-x-1"
                  title={`Purge all records in ${currentEntityConfig.label}`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Purge Table ({activeRecords.length})</span>
                </button>
              )}
            </div>
          </div>

          {/* Main Raw Data Table Grid */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px] font-bold tracking-wider border-b border-slate-800">
                  <tr>
                    <th className="py-3 px-3 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.length > 0 && selectedIds.length === filteredRecords.length}
                        onChange={toggleSelectAll}
                        className="rounded bg-slate-900 border-slate-700 text-amber-500 focus:ring-0"
                      />
                    </th>
                    <th className="py-3 px-3">ID / Reference</th>
                    
                    {/* Dynamic Columns Based on Entity */}
                    {activeEntity === 'employees' && (
                      <>
                        <th className="py-3 px-3">Emp No</th>
                        <th className="py-3 px-3">Employee Name</th>
                        <th className="py-3 px-3">QID Number</th>
                        <th className="py-3 px-3">Designation</th>
                        <th className="py-3 px-3">Department</th>
                        <th className="py-3 px-3 text-right">Basic Salary</th>
                        <th className="py-3 px-3">Status</th>
                      </>
                    )}

                    {activeEntity === 'appraisalRequests' && (
                      <>
                        <th className="py-3 px-3">Request #</th>
                        <th className="py-3 px-3">Employee Name</th>
                        <th className="py-3 px-3">Designation & Dept</th>
                        <th className="py-3 px-3">Project Site</th>
                        <th className="py-3 px-3">Type & Cycle</th>
                        <th className="py-3 px-3 text-right">Proposed +QAR</th>
                        <th className="py-3 px-3">Current Stage</th>
                        <th className="py-3 px-3">Status</th>
                      </>
                    )}

                {activeEntity === 'documents' && (
                  <>
                    <th className="py-3 px-3">Employee Name</th>
                    <th className="py-3 px-3">Doc Type</th>
                    <th className="py-3 px-3">Doc Number</th>
                    <th className="py-3 px-3">Issue Date</th>
                    <th className="py-3 px-3">Expiry Date</th>
                    <th className="py-3 px-3">Verification</th>
                  </>
                )}

                {activeEntity === 'jobPostings' && (
                  <>
                    <th className="py-3 px-3">Job Code</th>
                    <th className="py-3 px-3">Job Title</th>
                    <th className="py-3 px-3">Department</th>
                    <th className="py-3 px-3">Location</th>
                    <th className="py-3 px-3">Positions</th>
                    <th className="py-3 px-3">Indeed Status</th>
                    <th className="py-3 px-3">Status</th>
                  </>
                )}

                {activeEntity === 'jobApplicants' && (
                  <>
                    <th className="py-3 px-3">Candidate Name</th>
                    <th className="py-3 px-3">Applied Role</th>
                    <th className="py-3 px-3">Email & Phone</th>
                    <th className="py-3 px-3">Nationality</th>
                    <th className="py-3 px-3">Stage</th>
                    <th className="py-3 px-3">Rating</th>
                  </>
                )}

                {activeEntity === 'attendance' && (
                  <>
                    <th className="py-3 px-3">Employee</th>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3">Check In</th>
                    <th className="py-3 px-3">Check Out</th>
                    <th className="py-3 px-3">Source / Method</th>
                    <th className="py-3 px-3">Status</th>
                  </>
                )}

                {activeEntity === 'leaves' && (
                  <>
                    <th className="py-3 px-3">Employee</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Start Date</th>
                    <th className="py-3 px-3">End Date</th>
                    <th className="py-3 px-3">Days</th>
                    <th className="py-3 px-3">Status</th>
                  </>
                )}

                {activeEntity === 'loans' && (
                  <>
                    <th className="py-3 px-3">Employee</th>
                    <th className="py-3 px-3">Loan Type</th>
                    <th className="py-3 px-3 text-right">Principal</th>
                    <th className="py-3 px-3 text-right">Repaid</th>
                    <th className="py-3 px-3 text-right">Balance</th>
                    <th className="py-3 px-3">Status</th>
                  </>
                )}

                {activeEntity === 'purchaseOrders' && (
                  <>
                    <th className="py-3 px-3">PO Number</th>
                    <th className="py-3 px-3">Vendor</th>
                    <th className="py-3 px-3">Project</th>
                    <th className="py-3 px-3 text-right">Total (QAR)</th>
                    <th className="py-3 px-3">Status</th>
                  </>
                )}

                {activeEntity === 'vendors' && (
                  <>
                    <th className="py-3 px-3">Code</th>
                    <th className="py-3 px-3">Vendor Name</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">CR Number</th>
                    <th className="py-3 px-3">Phone</th>
                    <th className="py-3 px-3">Terms</th>
                  </>
                )}

                {(activeEntity === 'assets' || activeEntity === 'vehicles') && (
                  <>
                    <th className="py-3 px-3">Asset Tag</th>
                    <th className="py-3 px-3">Asset Name</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3">Assigned To</th>
                    <th className="py-3 px-3">Condition</th>
                    <th className="py-3 px-3">Status</th>
                  </>
                )}

                {activeEntity.startsWith('fleet') && (
                  <>
                    <th className="py-3 px-3">Vehicle ID / Ref</th>
                    <th className="py-3 px-3">Summary / Description</th>
                    <th className="py-3 px-3">Date / Driver</th>
                    <th className="py-3 px-3 text-right">Amount / Metric</th>
                    <th className="py-3 px-3">Status</th>
                  </>
                )}

                {activeEntity === 'inventory' && (
                  <>
                    <th className="py-3 px-3">Item Code</th>
                    <th className="py-3 px-3">Item Name</th>
                    <th className="py-3 px-3">Category</th>
                    <th className="py-3 px-3 text-right">Purchased</th>
                    <th className="py-3 px-3 text-right">Issued</th>
                    <th className="py-3 px-3 text-right">Stock Balance</th>
                    <th className="py-3 px-3">Status</th>
                  </>
                )}

                {activeEntity === 'itemIssuances' && (
                  <>
                    <th className="py-3 px-3">Voucher #</th>
                    <th className="py-3 px-3">Item / Tool</th>
                    <th className="py-3 px-3">Employee Recipient</th>
                    <th className="py-3 px-3">Issue Date</th>
                    <th className="py-3 px-3">Quantity</th>
                    <th className="py-3 px-3">Status</th>
                  </>
                )}

                {activeEntity === 'finalSettlements' && (
                  <>
                    <th className="py-3 px-3">Employee Name</th>
                    <th className="py-3 px-3">QID</th>
                    <th className="py-3 px-3">Created On</th>
                    <th className="py-3 px-3 text-right">Gratuity</th>
                    <th className="py-3 px-3 text-right">Net Payable</th>
                  </>
                )}

                {activeEntity === 'departments' && (
                  <>
                    <th className="py-3 px-3">Cost Code</th>
                    <th className="py-3 px-3">Department Name</th>
                    <th className="py-3 px-3">Head of Department</th>
                    <th className="py-3 px-3 text-right">Staff Count</th>
                  </>
                )}

                {activeEntity === 'projects' && (
                  <>
                    <th className="py-3 px-3">Code</th>
                    <th className="py-3 px-3">Project Name</th>
                    <th className="py-3 px-3">Client</th>
                    <th className="py-3 px-3">Location</th>
                    <th className="py-3 px-3">Status</th>
                  </>
                )}

                {activeEntity === 'workLocations' && (
                  <>
                    <th className="py-3 px-3">Location Name</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Zone & Street</th>
                    <th className="py-3 px-3">City</th>
                  </>
                )}

                <th className="py-3 px-3 text-right">Studio Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 font-sans">
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={12} className="py-12 text-center text-slate-500">
                    <p className="text-sm font-semibold">No records found in {currentEntityConfig.label}.</p>
                    <p className="text-xs mt-1">Use "Add Record" or "Bulk CSV Import" to insert dataset entries.</p>
                  </td>
                </tr>
              ) : (
                filteredRecords.map((rec: any) => (
                  <tr key={rec.id} className="hover:bg-slate-800/50 transition">
                    <td className="py-2.5 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(rec.id)}
                        onChange={() => toggleSelectRow(rec.id)}
                        className="rounded bg-slate-900 border-slate-700 text-amber-500 focus:ring-0"
                      />
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-slate-400 select-all">{rec.id}</td>

                    {/* EMPLOYEES */}
                    {activeEntity === 'employees' && (
                      <>
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-400">{rec.empNo}</td>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.name}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-300">{rec.qid}</td>
                        <td className="py-2.5 px-3 text-slate-300">{rec.designation}</td>
                        <td className="py-2.5 px-3 text-slate-400">{rec.department}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-400">
                          {canViewFinancial ? `QAR ${rec.basicSalary?.toLocaleString()}` : 'Confidential'}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            rec.status === 'Active' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-slate-800 text-slate-400'
                          }`}>
                            {rec.status}
                          </span>
                        </td>
                      </>
                    )}

                    {/* APPRAISAL REQUESTS */}
                    {activeEntity === 'appraisalRequests' && (
                      <>
                        <td className="py-2.5 px-3">
                          <span className="font-mono font-bold text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20 text-[11px]">
                            {rec.requestNo}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-white">{rec.employeeName}</div>
                          <div className="text-[10px] font-mono text-slate-400">Emp #{rec.empNo} • QID {rec.qid}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="text-slate-300 font-medium">{rec.designation}</div>
                          <div className="text-[10px] text-slate-400">{rec.department}</div>
                        </td>
                        <td className="py-2.5 px-3 text-slate-300 font-medium">
                          {rec.project || 'General'}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="text-slate-200 font-medium">{rec.appraisalType}</div>
                          <div className="text-[10px] text-slate-400 font-mono">{rec.cycle || 'Annual 2026'}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {canViewFinancial ? (
                            <>
                              <div className="font-mono font-bold text-emerald-400">+{rec.proposedSalaryIncrementQAR?.toLocaleString()} QAR</div>
                              {rec.proposedBonusQAR > 0 && (
                                <div className="text-[10px] text-amber-400 font-mono">(+{rec.proposedBonusQAR} Bonus)</div>
                              )}
                            </>
                          ) : (
                            <span className="font-mono text-slate-500">Confidential</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                            {rec.currentStage}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            rec.status?.includes('Approved') || rec.status?.includes('Released')
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                              : rec.status?.includes('Returned') || rec.status?.includes('Rejected')
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                          }`}>
                            {rec.status}
                          </span>
                        </td>
                      </>
                    )}

                    {/* DOCUMENTS */}
                    {activeEntity === 'documents' && (
                      <>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.employeeName}</td>
                        <td className="py-2.5 px-3 font-bold text-amber-400">{rec.docType}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-300">{rec.docNumber}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-400">{rec.issueDate}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-300 font-bold">{rec.expiryDate}</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            {rec.verificationStatus || 'Verified'}
                          </span>
                        </td>
                      </>
                    )}

                    {/* JOB POSTINGS */}
                    {activeEntity === 'jobPostings' && (
                      <>
                        <td className="py-2.5 px-3 font-mono font-bold text-emerald-400">{rec.jobCode}</td>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.title}</td>
                        <td className="py-2.5 px-3 text-slate-300">{rec.department}</td>
                        <td className="py-2.5 px-3 text-slate-400">{rec.location}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-400">{rec.openPositions}</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                            {rec.indeedSyncStatus || 'Synced'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            rec.status === 'Active' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-slate-800 text-slate-400'
                          }`}>
                            {rec.status}
                          </span>
                        </td>
                      </>
                    )}

                    {/* JOB APPLICANTS */}
                    {activeEntity === 'jobApplicants' && (
                      <>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.candidateName}</td>
                        <td className="py-2.5 px-3 font-bold text-blue-400">{rec.appliedRole}</td>
                        <td className="py-2.5 px-3 text-slate-300">{rec.email} • {rec.phone}</td>
                        <td className="py-2.5 px-3 text-slate-400">{rec.nationality || 'Resident'}</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            {rec.stage}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-amber-400">{rec.rating} ★</td>
                      </>
                    )}

                    {/* ATTENDANCE */}
                    {activeEntity === 'attendance' && (
                      <>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.employeeName}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-300">{rec.date}</td>
                        <td className="py-2.5 px-3 font-mono text-emerald-400 font-bold">{rec.checkIn}</td>
                        <td className="py-2.5 px-3 font-mono text-amber-400">{rec.checkOut || '--:--'}</td>
                        <td className="py-2.5 px-3 text-slate-400">{rec.source} • {rec.biometricVerificationMethod || 'Fingerprint'}</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            {rec.status}
                          </span>
                        </td>
                      </>
                    )}

                    {/* LEAVES */}
                    {activeEntity === 'leaves' && (
                      <>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.employeeName}</td>
                        <td className="py-2.5 px-3 font-bold text-amber-400">{rec.leaveType}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-300">{rec.startDate}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-300">{rec.endDate}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-sky-400">{rec.days} Days</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            {rec.status}
                          </span>
                        </td>
                      </>
                    )}

                    {/* LOANS */}
                    {activeEntity === 'loans' && (
                      <>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.employeeName}</td>
                        <td className="py-2.5 px-3 text-amber-400 font-medium">{rec.type}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-200">{canViewFinancial ? `QAR ${rec.principalAmount?.toLocaleString()}` : 'Confidential'}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-400">{canViewFinancial ? `QAR ${rec.totalRepaid?.toLocaleString()}` : 'Confidential'}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-red-400">{canViewFinancial ? `QAR ${rec.remainingBalance?.toLocaleString()}` : 'Confidential'}</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            {rec.status}
                          </span>
                        </td>
                      </>
                    )}

                    {/* POs */}
                    {activeEntity === 'purchaseOrders' && (
                      <>
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-400">{rec.poNumber}</td>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.vendorName}</td>
                        <td className="py-2.5 px-3 text-slate-400">{rec.project}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-400">QAR {rec.totalAmount?.toLocaleString()}</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-sky-500/20 text-sky-300 border border-sky-500/30">
                            {rec.status}
                          </span>
                        </td>
                      </>
                    )}

                    {/* VENDORS */}
                    {activeEntity === 'vendors' && (
                      <>
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-400">{rec.code}</td>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.name}</td>
                        <td className="py-2.5 px-3 text-slate-300">{rec.category}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-400">{rec.crNumber || 'N/A'}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-300">{rec.phone}</td>
                        <td className="py-2.5 px-3 text-amber-300 font-medium">{rec.paymentTerms || '90 Days'}</td>
                      </>
                    )}

                    {/* ASSETS & VEHICLES */}
                    {(activeEntity === 'assets' || activeEntity === 'vehicles') && (
                      <>
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-400">{rec.assetCode}</td>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.plateNumber ? `${rec.name} (${rec.plateNumber})` : rec.name}</td>
                        <td className="py-2.5 px-3 text-slate-300">{rec.category}</td>
                        <td className="py-2.5 px-3 text-sky-300 font-medium">{rec.assignedEmployeeName || 'Unassigned'}</td>
                        <td className="py-2.5 px-3 text-slate-400">{rec.condition}</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                            {rec.status}
                          </span>
                        </td>
                      </>
                    )}

                    {/* FLEET COLLECTIONS */}
                    {activeEntity.startsWith('fleet') && (
                      <>
                        <td className="py-2.5 px-3 font-mono font-bold text-teal-300">
                          {rec.caseNumber || rec.serviceNo || rec.fineNumber || rec.partNumber || rec.vehicleId}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-white max-w-[260px] truncate">
                          {rec.ruleName || rec.workDescription || rec.description || rec.partName || rec.violation || rec.station || 'Fleet Record'}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300 text-[11px]">
                          {rec.scheduledDate || rec.date || rec.replacementDate || rec.accidentDate || rec.fineDate || rec.fuelDate || rec.lastServiceDate || '—'}
                          {rec.driverName ? ` • ${rec.driverName}` : ''}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-amber-300">
                          {rec.totalCostQAR !== undefined
                            ? `QAR ${Number(rec.totalCostQAR).toFixed(2)}`
                            : rec.amountQAR !== undefined
                              ? `QAR ${Number(rec.amountQAR).toFixed(2)}`
                              : rec.costQAR !== undefined
                                ? `QAR ${Number(rec.costQAR).toFixed(2)}`
                                : rec.odometerKm !== undefined
                                  ? `${rec.odometerKm} km`
                                  : '—'}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-teal-500/15 text-teal-300 border border-teal-500/30">
                            {rec.status || (typeof rec.paid === 'boolean' ? (rec.paid ? 'Paid' : 'Unpaid') : rec.category || 'Active')}
                          </span>
                        </td>
                      </>
                    )}

                    {/* INVENTORY */}
                    {activeEntity === 'inventory' && (
                      <>
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-400">{rec.itemCode}</td>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.name}</td>
                        <td className="py-2.5 px-3 text-slate-300">{rec.category}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-slate-300">{rec.totalPurchased} {rec.unit}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-amber-400">{rec.issuedQuantity} {rec.unit}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-400">{rec.balanceStock} {rec.unit}</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            {rec.status}
                          </span>
                        </td>
                      </>
                    )}

                    {/* ITEM ISSUANCES */}
                    {activeEntity === 'itemIssuances' && (
                      <>
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-400">{rec.voucherNumber}</td>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.itemName} ({rec.itemCode})</td>
                        <td className="py-2.5 px-3 text-sky-300">{rec.employeeName} ({rec.empNo})</td>
                        <td className="py-2.5 px-3 font-mono text-slate-300">{rec.issueDate}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-emerald-400">{rec.quantity} {rec.unit}</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                            {rec.status}
                          </span>
                        </td>
                      </>
                    )}

                    {/* FINAL SETTLEMENTS */}
                    {activeEntity === 'finalSettlements' && (
                      <>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.employeeName} ({rec.empNo})</td>
                        <td className="py-2.5 px-3 font-mono text-slate-300">{rec.qid}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-400">{rec.createdOn}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-amber-400">{canViewFinancial ? `QAR ${rec.gratuityPayable?.toLocaleString()}` : 'Confidential'}</td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-400">{canViewFinancial ? `QAR ${rec.netPayable?.toLocaleString()}` : 'Confidential'}</td>
                      </>
                    )}

                    {/* DEPARTMENTS */}
                    {activeEntity === 'departments' && (
                      <>
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-400">{rec.code}</td>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.name}</td>
                        <td className="py-2.5 px-3 text-slate-400">{rec.headOfDepartment || 'N/A'}</td>
                        <td className="py-2.5 px-3 text-right font-bold text-emerald-400">{rec.employeeCount || 0}</td>
                      </>
                    )}

                    {/* PROJECTS */}
                    {activeEntity === 'projects' && (
                      <>
                        <td className="py-2.5 px-3 font-mono font-bold text-amber-400">{rec.code}</td>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.name}</td>
                        <td className="py-2.5 px-3 text-slate-400">{rec.client}</td>
                        <td className="py-2.5 px-3 text-slate-400">{rec.location}</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                            {rec.status}
                          </span>
                        </td>
                      </>
                    )}

                    {/* WORK LOCATIONS */}
                    {activeEntity === 'workLocations' && (
                      <>
                        <td className="py-2.5 px-3 font-semibold text-white">{rec.locationName}</td>
                        <td className="py-2.5 px-3 font-medium text-amber-400">{rec.type}</td>
                        <td className="py-2.5 px-3 text-slate-300">{rec.zone}, {rec.street}</td>
                        <td className="py-2.5 px-3 text-slate-400">{rec.city || 'Doha'}</td>
                      </>
                    )}

                    {/* Action Controls */}
                    <td className="py-2.5 px-3 text-right">
                      <div className="flex items-center justify-end space-x-1">
                        <button
                          onClick={() => setEditingRecord(rec)}
                          className="p-1 hover:bg-amber-500/20 text-amber-400 rounded transition"
                          title="Form Edit Record"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => openRawJsonEditor(rec)}
                          className="p-1 hover:bg-sky-500/20 text-sky-400 rounded transition"
                          title="Inspect / Edit Raw JSON"
                        >
                          <Code className="w-3.5 h-3.5" />
                        </button>

                        <button
                          onClick={() => requestSingleDelete(rec)}
                          className="p-1 hover:bg-red-500/20 text-red-400 rounded transition"
                          title="Delete Record (Opens Warning Confirmation)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      </>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* EXPLICIT WARNING & CONFIRMATION DELETION MODAL */}
      {/* ---------------------------------------------------------------------- */}
      {deleteModal.isOpen && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-[9999] flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-red-500/50 rounded-2xl w-full max-w-lg p-6 space-y-5 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            
            {/* Warning Header */}
            <div className="flex items-start space-x-4 border-b border-slate-800 pb-4">
              <div className="p-3 bg-red-500/20 border border-red-500/40 rounded-2xl text-red-400 shrink-0">
                <AlertTriangle className="w-8 h-8 animate-pulse" />
              </div>
              <div className="flex-1">
                <div className="flex items-center space-x-1.5 text-red-400 text-xs font-bold uppercase tracking-wider mb-0.5">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Permanent Deletion Warning</span>
                </div>
                <h3 className="text-lg font-bold text-white tracking-tight">
                  {deleteModal.type === 'single' && 'Confirm Record Deletion'}
                  {deleteModal.type === 'bulk' && `Delete ${deleteModal.itemIds.length} Selected Records`}
                  {deleteModal.type === 'clear-all' && `Wipe Table: ${deleteModal.entityLabel}`}
                  {deleteModal.type === 'reset-factory' && 'Confirm Complete Factory Reset'}
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Target Module: <span className="text-amber-400 font-semibold">{deleteModal.entityLabel}</span>
                </p>
              </div>
              <button
                onClick={() => setDeleteModal(prev => ({ ...prev, isOpen: false }))}
                className="p-1 text-slate-400 hover:text-white rounded-lg transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Warning Body & Item Checklist */}
            <div className="space-y-3">
              <div className="p-3.5 bg-red-500/10 border border-red-500/30 rounded-xl text-red-300 text-xs leading-relaxed">
                {deleteModal.warningMessage}
              </div>

              {/* Items to be removed */}
              <div className="bg-slate-950 p-3 rounded-xl border border-slate-800 space-y-1.5">
                <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  Target Record(s) to be permanently purged:
                </div>
                <ul className="max-h-36 overflow-y-auto space-y-1 text-xs text-slate-200 divide-y divide-slate-800/60">
                  {deleteModal.itemDisplayNames.map((name, i) => (
                    <li key={i} className="pt-1 flex items-center space-x-2 font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-red-400 shrink-0" />
                      <span className="truncate">{name}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <p className="text-[11px] text-slate-400">
                Please verify before proceeding. Are you absolutely certain you want to remove this data?
              </p>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-end space-x-3 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setDeleteModal(prev => ({ ...prev, isOpen: false }))}
                className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold rounded-xl text-xs transition"
              >
                Cancel & Keep Data
              </button>

              <button
                type="button"
                onClick={executeConfirmedDeletion}
                className="px-5 py-2.5 bg-red-600 hover:bg-red-500 text-white font-bold rounded-xl text-xs transition flex items-center space-x-2 shadow-lg shadow-red-950/50"
              >
                <Trash2 className="w-4 h-4" />
                <span>Yes, Permanently Delete</span>
              </button>
            </div>

          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL 1: FORM EDIT RECORD */}
      {/* ---------------------------------------------------------------------- */}
      {editingRecord && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl max-h-[85vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-amber-400">
                <Edit className="w-5 h-5" />
                <h3 className="font-bold text-white text-sm">
                  Edit {currentEntityConfig.label} Record [{editingRecord.id}]
                </h3>
              </div>
              <button onClick={() => setEditingRecord(null)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {Object.keys(editingRecord).map(key => {
                if (key === 'id') return null;
                const val = editingRecord[key];
                // Don't render text fields for nested objects or arrays to prevent [object Object] overwrites
                if (typeof val === 'object' && val !== null) return null;
                const isNum = typeof val === 'number';
                
                return (
                  <div key={key} className={key === 'name' || key === 'description' || key === 'notes' || key === 'title' || key === 'justification' ? 'sm:col-span-2' : ''}>
                    <label className="block text-slate-400 mb-1 font-medium capitalize">
                      {key.replace(/([A-Z])/g, ' $1')}
                    </label>
                    <input
                      type={isNum ? 'number' : 'text'}
                      value={val ?? ''}
                      onChange={e => {
                        const newVal = isNum ? parseFloat(e.target.value) || 0 : e.target.value;
                        setEditingRecord({ ...editingRecord, [key]: newVal });
                      }}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white font-medium focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-xs transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  switch (activeEntity) {
                    case 'employees': updateEmployee(editingRecord.id, editingRecord); break;
                    case 'appraisalRequests': updateAppraisalRequest(editingRecord.id, editingRecord); break;
                    case 'documents': updateDocument(editingRecord.id, editingRecord); break;
                    case 'attendance': updateAttendanceRecord(editingRecord.id, editingRecord); break;
                    case 'leaves': updateLeaveRequest(editingRecord.id, editingRecord); break;
                    case 'loans': updateLoan(editingRecord.id, editingRecord); break;
                    case 'purchaseOrders': updatePurchaseOrder(editingRecord.id, editingRecord); break;
                    case 'vendors': updateVendor(editingRecord.id, editingRecord); break;
                    case 'assets': updateAsset(editingRecord.id, editingRecord); break;
                    case 'vehicles': updateAsset(editingRecord.id, editingRecord); break;
                    case 'fleetServiceRules': updateFleetServiceRule(editingRecord.id, editingRecord); break;
                    case 'fleetServiceRecords': updateFleetServiceRecord(editingRecord.id, editingRecord); break;
                    case 'fleetMaintenanceRecords': updateFleetMaintenanceRecord(editingRecord.id, editingRecord); break;
                    case 'fleetPartReplacements': updateFleetPartReplacement(editingRecord.id, editingRecord); break;
                    case 'fleetAccidentCases': updateFleetAccidentCase(editingRecord.id, editingRecord); break;
                    case 'fleetFines': updateFleetFine(editingRecord.id, editingRecord); break;
                    case 'fleetFuelEntries': updateFleetFuelEntry(editingRecord.id, editingRecord); break;
                    case 'inventory': updateInventoryItem(editingRecord.id, editingRecord); break;
                    case 'departments': updateDepartment(editingRecord.id, editingRecord.name, editingRecord.code); break;
                    case 'projects': updateProject(editingRecord.id, editingRecord); break;
                    case 'workLocations': updateWorkLocation(editingRecord.id, editingRecord); break;
                    case 'jobPostings': updateJobPosting(editingRecord.id, editingRecord); break;
                    case 'jobApplicants': updateJobApplicant(editingRecord.id, editingRecord); break;
                  }
                  setEditingRecord(null);
                  showToast('Record updated successfully.', 'success');
                }}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center space-x-1.5 shadow"
              >
                <Save className="w-4 h-4" />
                <span>Save Changes</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL 2: RAW JSON EDITOR */}
      {/* ---------------------------------------------------------------------- */}
      {rawJsonEditingRecord && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-sky-400">
                <Code className="w-5 h-5" />
                <h3 className="font-bold text-white text-sm">
                  Backend Raw JSON Editor [{rawJsonEditingRecord.id}]
                </h3>
              </div>
              <button onClick={() => setRawJsonEditingRecord(null)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {jsonSyntaxError && (
              <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs font-mono">
                {jsonSyntaxError}
              </div>
            )}

            <div>
              <textarea
                value={rawJsonText}
                onChange={e => setRawJsonText(e.target.value)}
                rows={14}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs font-mono text-emerald-400 focus:outline-none focus:ring-2 focus:ring-sky-500/50 leading-relaxed"
              />
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setRawJsonEditingRecord(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-xs transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveRawJson}
                className="px-4 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center space-x-1.5 shadow"
              >
                <Save className="w-4 h-4" />
                <span>Update JSON Record</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL 3: BULK CSV IMPORT */}
      {/* ---------------------------------------------------------------------- */}
      {showImportModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl p-6 space-y-4 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-emerald-400">
                <Upload className="w-5 h-5" />
                <h3 className="font-bold text-white text-sm">
                  Bulk CSV Ingestion for {currentEntityConfig.label.toUpperCase()}
                </h3>
              </div>
              <button onClick={() => setShowImportModal(false)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Paste raw CSV data (with header row) into the box below to parse and bulk ingest rows directly into backend state.
            </p>

            <div>
              <textarea
                placeholder={`Paste CSV content here...\ne.g. empNo,name,qid,designation,department,basicSalary`}
                value={importText}
                onChange={e => {
                  setImportText(e.target.value);
                  handleParseCSVInput(e.target.value);
                }}
                rows={6}
                className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs font-mono text-slate-200 focus:outline-none"
              />
            </div>

            {importPreviewRows.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-emerald-400">
                    Parsed {importPreviewRows.length} Row(s) Ready for Ingestion:
                  </span>
                </div>
                <div className="max-h-40 overflow-y-auto bg-slate-950 p-2 rounded-xl border border-slate-800 text-[11px] font-mono text-slate-300">
                  {importPreviewRows.map((r, idx) => (
                    <div key={idx} className="truncate border-b border-slate-800/60 py-1">
                      Row {idx + 1}: {JSON.stringify(r)}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 bg-slate-800 text-slate-300 font-bold rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importPreviewRows.length === 0}
                onClick={handleExecuteBulkIngest}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold rounded-xl text-xs flex items-center space-x-1.5 shadow"
              >
                <Check className="w-4 h-4" />
                <span>Ingest {importPreviewRows.length} Records</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL 0: ADD NEW RECORD FORM */}
      {/* ---------------------------------------------------------------------- */}
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl p-6 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-amber-400">
                <Plus className="w-5 h-5" />
                <h3 className="font-bold text-white text-sm">
                  Add New {currentEntityConfig.label} Record
                </h3>
              </div>
              <button onClick={() => setShowAddModal(false)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {Object.keys(newRecordData).map(key => {
                if (key === 'id') return null;
                const value = newRecordData[key];
                if (typeof value === 'object' && value !== null) return null;
                const isNumber = typeof value === 'number';

                return (
                  <div key={key} className="space-y-1">
                    <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block">
                      {key.replace(/([A-Z])/g, ' $1').trim()}
                    </label>
                    <input
                      type={isNumber ? 'number' : key.toLowerCase().includes('date') ? 'date' : 'text'}
                      value={value ?? ''}
                      onChange={e => {
                        const val = isNumber ? parseFloat(e.target.value) || 0 : e.target.value;
                        setNewRecordData({ ...newRecordData, [key]: val });
                      }}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-medium focus:outline-none focus:border-amber-500"
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-xs transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveNewRecord}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center space-x-1.5 shadow"
              >
                <Plus className="w-4 h-4" />
                <span>Create Record</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL 4: RESTORE DB JSON */}
      {/* ---------------------------------------------------------------------- */}
      {showRestoreModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-sky-400">
                <Upload className="w-5 h-5" />
                <h3 className="font-bold text-white text-sm">
                  Restore Complete Database from JSON Backup
                </h3>
              </div>
              <button onClick={() => setShowRestoreModal(false)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-400">
              Upload a JSON backup file or paste the JSON text below to overwrite local state and restore complete HRMIS database.
            </p>

            {/* File Upload Selector */}
            <div className="flex items-center space-x-3 bg-slate-950 p-3 rounded-xl border border-slate-800">
              <input
                type="file"
                ref={jsonFileInputRef}
                accept=".json,application/json"
                onChange={handleFileUploadForRestore}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => jsonFileInputRef.current?.click()}
                className="px-3.5 py-2 bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/40 rounded-xl text-xs font-bold transition flex items-center space-x-1.5"
              >
                <Upload className="w-4 h-4" />
                <span>Select JSON Backup File</span>
              </button>
              <span className="text-[11px] text-slate-400 truncate">
                {restoreJsonText ? '✓ JSON payload loaded in editor below' : 'or paste JSON string directly below'}
              </span>
            </div>

            <textarea
              placeholder="Paste complete HRMIS JSON database export file content here..."
              value={restoreJsonText}
              onChange={e => setRestoreJsonText(e.target.value)}
              rows={8}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-xs font-mono text-sky-300 focus:outline-none"
            />

            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowRestoreModal(false)}
                className="px-4 py-2 bg-slate-800 text-slate-300 font-bold rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleRestoreFullDB}
                className="px-4 py-2 bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold rounded-xl text-xs flex items-center space-x-1.5 shadow"
              >
                <Check className="w-4 h-4" />
                <span>Restore Database</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL 5: CREATE NEW SYSTEM RESTORE POINT */}
      {/* ---------------------------------------------------------------------- */}
      {showCreateRestoreModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-emerald-500/40 rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2 text-emerald-400">
                <ShieldCheck className="w-5 h-5" />
                <h3 className="font-bold text-white text-sm">
                  Create System Restore Point
                </h3>
              </div>
              <button onClick={() => setShowCreateRestoreModal(false)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed">
              Creates a comprehensive, zero-loss restore point capturing <strong>all system modules</strong>: Finance (Petty Cash till date, Visa Requisitions, Loans, Settlements), Vehicles & Fleet, Statutory Compliance (WPS, Min Wage Law, Document Audits), Assets and Inventory, Procurement LPOs, Attendance & Biometrics, Projects, and Company Legal Profile.
            </p>

            {/* Live Captured Modules Preview */}
            <div className="bg-slate-950/80 border border-emerald-500/30 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold text-emerald-400">
                <span className="flex items-center space-x-1.5 uppercase tracking-wider">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  <span>All 12 Modules Included In This Backup & Restore</span>
                </span>
                <span className="text-[10px] font-mono bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/40">
                  Zero-Loss Snapshot
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                <div className="bg-slate-900 border border-slate-800 rounded-lg p-2 flex items-center justify-between">
                  <span className="text-slate-400 flex items-center space-x-1">
                    <Calculator className="w-3.5 h-3.5 text-purple-400" />
                    <span>Petty Cash:</span>
                  </span>
                  <span className="font-bold text-purple-300 font-mono">{pettyCashStatements?.length || 0} Stmts (till date)</span>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-lg p-2 flex items-center justify-between">
                  <span className="text-slate-400 flex items-center space-x-1">
                    <Truck className="w-3.5 h-3.5 text-amber-400" />
                    <span>Vehicles &amp; Fleet Logs:</span>
                  </span>
                  <span className="font-bold text-amber-300 font-mono">
                    {assets.filter(isVehicleAsset).length} Veh /{' '}
                    {fleetServiceRules.length +
                      fleetServiceRecords.length +
                      fleetMaintenanceRecords.length +
                      fleetPartReplacements.length +
                      fleetAccidentCases.length +
                      fleetFines.length +
                      fleetFuelEntries.length}{' '}
                    Logs
                  </span>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-lg p-2 flex items-center justify-between">
                  <span className="text-slate-400 flex items-center space-x-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Compliance:</span>
                  </span>
                  <span className="font-bold text-emerald-400 font-mono">100% WPS & Law 14</span>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-lg p-2 flex items-center justify-between">
                  <span className="text-slate-400 flex items-center space-x-1">
                    <Package className="w-3.5 h-3.5 text-sky-400" />
                    <span>Assets &amp; Inventory:</span>
                  </span>
                  <span className="font-bold text-sky-300 font-mono">{inventoryItems?.length || 0} Items</span>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-lg p-2 flex items-center justify-between">
                  <span className="text-slate-400 flex items-center space-x-1">
                    <Users className="w-3.5 h-3.5 text-amber-400" />
                    <span>Workforce:</span>
                  </span>
                  <span className="font-bold text-amber-300 font-mono">{employees?.length || 0} Profiles</span>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-lg p-2 flex items-center justify-between">
                  <span className="text-slate-400 flex items-center space-x-1">
                    <FileText className="w-3.5 h-3.5 text-cyan-400" />
                    <span>Procurement & LPOs:</span>
                  </span>
                  <span className="font-bold text-cyan-300 font-mono">{purchaseOrders?.length || 0} POs / {vendors?.length || 0} Vendors</span>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-lg p-2 flex items-center justify-between">
                  <span className="text-slate-400 flex items-center space-x-1">
                    <Briefcase className="w-3.5 h-3.5 text-blue-400" />
                    <span>Operations & Projects:</span>
                  </span>
                  <span className="font-bold text-blue-300 font-mono">{projects?.length || 0} Projects</span>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-lg p-2 flex items-center justify-between">
                  <span className="text-slate-400 flex items-center space-x-1">
                    <Clock className="w-3.5 h-3.5 text-yellow-400" />
                    <span>Attendance:</span>
                  </span>
                  <span className="font-bold text-yellow-300 font-mono">{attendanceRecords?.length || 0} Records</span>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-lg p-2 flex items-center justify-between">
                  <span className="text-slate-400 flex items-center space-x-1">
                    <Calendar className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Leaves & Loans:</span>
                  </span>
                  <span className="font-bold text-emerald-300 font-mono">{leaveRequests?.length || 0} Lvs / {loans?.length || 0} Loans</span>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-lg p-2 flex items-center justify-between">
                  <span className="text-slate-400 flex items-center space-x-1">
                    <UserPlus className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Recruitment & ATS:</span>
                  </span>
                  <span className="font-bold text-indigo-300 font-mono">{recruitmentCandidates?.length || 0} Candidates</span>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-lg p-2 flex items-center justify-between">
                  <span className="text-slate-400 flex items-center space-x-1">
                    <Layers className="w-3.5 h-3.5 text-pink-400" />
                    <span>Fixed Assets:</span>
                  </span>
                  <span className="font-bold text-pink-300 font-mono">{assets?.length || 0} Assets</span>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-lg p-2 flex items-center justify-between">
                  <span className="text-slate-400 flex items-center space-x-1">
                    <Building2 className="w-3.5 h-3.5 text-purple-400" />
                    <span>Company & Logo:</span>
                  </span>
                  <span className="font-bold text-purple-300 truncate max-w-[90px]">{company?.name ? 'Configured' : 'Official'}</span>
                </div>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Restore Point Name</label>
                <input
                  type="text"
                  value={newRestoreName}
                  onChange={e => setNewRestoreName(e.target.value)}
                  placeholder="e.g. Master Backup Snapshot (02 Sep 2026)"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500/50"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Category / Tag</label>
                <select
                  value={newRestoreTag}
                  onChange={e => setNewRestoreTag(e.target.value as any)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500/50"
                >
                  <option value="manual_backup">Manual Backup</option>
                  <option value="pre_update">Pre-Update Snapshot</option>
                  <option value="golden_baseline">Golden Baseline</option>
                  <option value="auto_snapshot">Auto Snapshot</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">Snapshot Notes / Change Summary</label>
                <textarea
                  value={newRestoreNotes}
                  onChange={e => setNewRestoreNotes(e.target.value)}
                  placeholder="Enter details about what changes occurred or why this backup is being captured..."
                  rows={3}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl p-3 text-slate-200 focus:outline-none focus:border-emerald-500/50"
                />
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowCreateRestoreModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-xs transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveCreateRestorePoint}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl text-xs transition flex items-center space-x-1.5 shadow-lg shadow-emerald-950/40"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Save Restore Point</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ---------------------------------------------------------------------- */}
      {/* MODAL 6: CONFIRM RESTORE FROM SNAPSHOT */}
      {/* ---------------------------------------------------------------------- */}
      {showRestorePointConfirmModal && targetRestorePoint && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-amber-500/40 rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl">
            <div className="flex items-start space-x-3 border-b border-slate-800 pb-3">
              <div className="p-2.5 bg-amber-500/20 text-amber-400 rounded-xl border border-amber-500/30 shrink-0">
                <RefreshCw className="w-6 h-6" />
              </div>
              <div className="flex-1">
                <div className="text-[10px] font-bold text-amber-400 uppercase tracking-wider">System Rollback Confirmation</div>
                <h3 className="font-bold text-white text-base">
                  Restore Database to "{targetRestorePoint.name}"?
                </h3>
              </div>
              <button onClick={() => setShowRestorePointConfirmModal(false)} className="p-1 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-300">
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-200 leading-relaxed">
                ⚠️ <strong>Notice:</strong> Restoring this snapshot will replace active records in your workspace with the snapshot's state. Any changes made since this snapshot was created will be reverted.
              </div>

              <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800 space-y-2">
                <div className="text-[11px] font-bold text-slate-400 uppercase">Snapshot Details:</div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div><span className="text-slate-500">Captured On:</span> <span className="text-slate-200 font-mono">{new Date(targetRestorePoint.timestamp).toLocaleString()}</span></div>
                  <div><span className="text-slate-500">Tag:</span> <span className="text-emerald-400 font-semibold uppercase">{targetRestorePoint.tag}</span></div>
                  <div><span className="text-slate-500">Employees:</span> <span className="text-amber-400 font-bold">{targetRestorePoint.recordCounts.employees}</span></div>
                  <div><span className="text-slate-500">Attendance:</span> <span className="text-purple-400 font-bold">{targetRestorePoint.recordCounts.attendanceRecords}</span></div>
                </div>
                {targetRestorePoint.notes && (
                  <div className="text-slate-400 pt-1 border-t border-slate-900 italic">
                    "{targetRestorePoint.notes}"
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-3 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowRestorePointConfirmModal(false)}
                className="px-4 py-2 bg-slate-800 text-slate-300 font-bold rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmRestoreFromPoint}
                className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-xl text-xs flex items-center space-x-1.5 shadow-lg shadow-emerald-950/40"
              >
                <Check className="w-4 h-4" />
                <span>Yes, Restore Snapshot Now</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* UNIVERSAL CLOUD DATABASE SYNCHRONIZATION MODAL */}
      <CloudSyncModal
        isOpen={showCloudSyncModal}
        onClose={() => setShowCloudSyncModal(false)}
      />

      {/* COMPANY BRANDING & LOGO STUDIO MODAL */}
      <CompanyBrandingModal
        isOpen={showCompanyBrandingModal}
        onClose={() => setShowCompanyBrandingModal(false)}
        onSuccess={(msg) => showToast(msg, 'success')}
      />

    </div>
  );
};
