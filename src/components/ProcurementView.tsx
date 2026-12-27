import React, { useEffect, useMemo, useState } from 'react';
import {
  ShoppingBag,
  Plus,
  Search,
  Filter,
  FileText,
  CheckCircle,
  Clock,
  XCircle,
  Printer,
  Trash2,
  Building2,
  MapPin,
  Mail,
  Edit3,
  Award,
  FileCheck,
  Sparkles,
  Upload,
  RotateCcw,
  Send,
  ShieldCheck,
  Eye,
  Star,
  Download,
  ArrowRight,
  ClipboardList,
  Layers,
  ZoomIn,
  ZoomOut,
  CheckCircle2,
  Link2,
  PanelLeftClose,
  PanelLeftOpen
} from 'lucide-react';
import { useHR } from '../context/HRContext';
import {
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseRequest,
  PurchaseRequestItem,
  Vendor
} from '../types';
import {
  OFFICIAL_SEAL_IMG_URL,
  OFFICIAL_GM_SIGNATURE_URL,
  OFFICIAL_HR_SIGNATURE_URL
} from './OfficialLetterHead';
import { AddProjectDepartmentModal } from './AddProjectDepartmentModal';
import { authorizeWorkflowStageAction, DEFAULT_TENANT_ID } from '../utils/workflowApproverUtils';
import {
  DEFAULT_COMPANY_NAME_EN,
  DEFAULT_COMPANY_NAME_AR,
  translateCompanyNameToArabic,
  getCompanyShortName,
} from '../utils/companyBrandSync';
import {
  DEFAULT_PO_TERMS,
  DEFAULT_PR_JUSTIFICATION,
  generatePurchaseRequestPrintHTML,
  generateOfficialPOPdfHtml,
  openProcurementPrintWindow,
  downloadPurchaseRequestPdf,
  downloadPurchaseOrderPdf
} from '../utils/procurementDocumentUtils';
import {
  PurchaseRequestDocumentSheet,
  PurchaseOrderDocumentSheet
} from './procurement/ProcurementDocumentSheets';
import { getQatarDateTimeParts, getQatarTodayISO, formatQAR } from '../utils/qatarDateMoney';
import { SupplierStatementModal } from './procurement/SupplierStatementModal';
import {
  subscribeApBillsLive,
  subscribeApPaymentsLive,
  subscribeVendorProfilesLive,
} from '../services/projectFinanceService';
import type { AccApBill, AccApPayment, AccVendorProfile } from '../services/accounting/accountingTypes';
import { computeSupplierAgeingBuckets } from '../utils/supplierStatementEngine';
import type { VendorDocument, VendorStatus } from '../types';

export interface ProcurementViewProps {
  initialTab?: 'overview' | 'prs' | 'pos' | 'vendors';
}

function formatTodayDisplay(): string {
  return getQatarTodayISO();
}

function formatSlashDate(): string {
  const { dd, mm, yyyy } = getQatarDateTimeParts();
  return `${dd}/${mm}/${yyyy}`;
}

export const ProcurementView: React.FC<ProcurementViewProps> = ({ initialTab }) => {
  const {
    purchaseOrders,
    generateNextPONumber,
    addPurchaseOrder,
    updatePurchaseOrder,
    updatePurchaseOrderStatus,
    submitPurchaseOrderForApproval,
    approvePurchaseOrder,
    rejectPurchaseOrder,
    deletePurchaseOrder,
    resetPurchaseOrders,
    purchaseRequests = [],
    generateNextPRNumber,
    addPurchaseRequest,
    updatePurchaseRequest,
    submitPurchaseRequestForReview,
    submitPurchaseRequestForApproval,
    approvePurchaseRequest,
    rejectPurchaseRequest,
    deletePurchaseRequest,
    markPurchaseRequestPOIssued,
    vendors,
    addVendor,
    updateVendor,
    deleteVendor,
    departments,
    projects,
    workLocations,
    employees = [],
    currentUser,
    currentRole,
    approvalWorkflowConfigs,
    company,
    getModuleStageApprover
  } = useHR();

  const poSignatoryApprover = getModuleStageApprover('purchaseOrder', 'authorizedSignatory');
  const configuredSignatoryName = poSignatoryApprover?.name || 'General Manager';
  const configuredSignatoryRole = poSignatoryApprover?.designation || 'General Manager';
  const configuredSignatorySignature = poSignatoryApprover?.signatureUrl || OFFICIAL_GM_SIGNATURE_URL;

  const canUserApprovePO = (po: PurchaseOrder) =>
    authorizeWorkflowStageAction({
      moduleKey: 'purchaseOrder',
      stageKey: 'authorizedSignatory',
      currentUser,
      currentRole,
      configs: approvalWorkflowConfigs,
      assignedApprovers: (po as any).assignedApprovers,
      project: po.project,
      department: po.department,
      tenantId: (company?.tenantId || DEFAULT_TENANT_ID).toLowerCase(),
      fallbackRoles: ['General Manager', 'Super Admin', 'Admin']
    });

  const canApprovePR = useMemo(() => {
    return ['Super Admin', 'Admin', 'General Manager', 'HR Admin', 'Finance/Payroll Officer', 'Project Manager', 'Department Manager', 'HOD'].includes(currentRole);
  }, [currentRole]);

  // Sub-tabs: Overview & Lifecycle, PRs, POs, Vendors
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'prs' | 'pos' | 'vendors'>(initialTab || 'prs');

  useEffect(() => {
    if (initialTab) {
      setActiveSubTab(initialTab);
    }
  }, [initialTab]);

  // Filters & Search
  const [searchTerm, setSearchTerm] = useState('');
  const [prStatusFilter, setPrStatusFilter] = useState<string>('All');
  const [poStatusFilter, setPoStatusFilter] = useState<string>('All');
  const [vendorCategoryFilter, setVendorCategoryFilter] = useState<string>('All');

  // Split-Pane Live Editable Modals
  const [prEditorState, setPrEditorState] = useState<{
    mode: 'create' | 'edit';
    pr: PurchaseRequest;
  } | null>(null);

  const [poEditorState, setPoEditorState] = useState<{
    mode: 'create' | 'edit';
    po: PurchaseOrder;
    linkedPrId?: string;
  } | null>(null);

  const [docZoom, setDocZoom] = useState<number>(0.85);
  const [showSideForm, setShowSideForm] = useState<boolean>(true);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState<boolean>(false);

  // Official Preview Modal (View / Print / PDF)
  const [previewDoc, setPreviewDoc] = useState<{
    type: 'pr' | 'po';
    id: string;
  } | null>(null);

  // Reject / Approval Decision Modals
  const [poDecisionModal, setPoDecisionModal] = useState<{
    po: PurchaseOrder;
    action: 'approve' | 'reject';
  } | null>(null);
  const [prRejectModal, setPrRejectModal] = useState<PurchaseRequest | null>(null);
  const [decisionComment, setDecisionComment] = useState('');

  // Vendor Modals State
  const [showVendorModal, setShowVendorModal] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [selectedVendorDetail, setSelectedVendorDetail] = useState<Vendor | null>(null);
  const [statementVendor, setStatementVendor] = useState<Vendor | null>(null);

  // Live AP linkage for Supplier Register
  const [apBills, setApBills] = useState<AccApBill[]>([]);
  const [apPayments, setApPayments] = useState<AccApPayment[]>([]);
  const [vendorProfiles, setVendorProfiles] = useState<AccVendorProfile[]>([]);

  useEffect(() => {
    const u1 = subscribeApBillsLive(setApBills);
    const u2 = subscribeApPaymentsLive(setApPayments);
    const u3 = subscribeVendorProfilesLive(setVendorProfiles);
    return () => { u1(); u2(); u3(); };
  }, []);

  const vendorAgeingMap = useMemo(() => {
    const res = computeSupplierAgeingBuckets({
      vendors,
      profiles: vendorProfiles,
      bills: apBills,
      payments: apPayments,
      asOfDate: getQatarTodayISO(),
    });
    return new Map(res.rows.map(r => [r.vendor.id, r]));
  }, [vendors, vendorProfiles, apBills, apPayments]);

  const vendorProfileMap = useMemo(
    () => new Map(vendorProfiles.map(p => [p.vendorId, p])),
    [vendorProfiles]
  );

  // Vendor Form State
  const [vName, setVName] = useState('');
  const [vCategory, setVCategory] = useState<string>('Building Materials');
  const [isCustomVendorCategory, setIsCustomVendorCategory] = useState(false);
  const [customVendorCategoryInput, setCustomVendorCategoryInput] = useState('');
  const [customVendorCategories, setCustomVendorCategories] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('anupom_custom_vendor_categories_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed.filter((c): c is string => typeof c === 'string' && c.trim() !== '');
      }
    } catch {}
    return [];
  });

  useEffect(() => {
    const handleMirrorHydrated = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (Array.isArray(detail?.keys) && !detail.keys.includes('anupom_custom_vendor_categories_v1')) return;
      try {
        const saved = localStorage.getItem('anupom_custom_vendor_categories_v1');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setCustomVendorCategories(parsed.filter((c): c is string => typeof c === 'string' && c.trim() !== ''));
          }
        }
      } catch {}
    };
    window.addEventListener('anupom:mirror-hydrated', handleMirrorHydrated);
    return () => window.removeEventListener('anupom:mirror-hydrated', handleMirrorHydrated);
  }, []);
  const [vContactPerson, setVContactPerson] = useState('');
  const [vEmail, setVEmail] = useState('');
  const [vPhone, setVPhone] = useState('');
  const [vCR, setVCR] = useState('');
  const [vTaxId, setVTaxId] = useState('');
  const [vAddress, setVAddress] = useState('');
  const [vPaymentTerms, setVPaymentTerms] = useState('30 Days Net');
  const [vBankName, setVBankName] = useState('');
  const [vIban, setVIban] = useState('');
  const [vSwift, setVSwift] = useState('');
  const [vAccountNo, setVAccountNo] = useState('');
  const [vStatus, setVStatus] = useState<VendorStatus>('Active');
  const [vOpeningBal, setVOpeningBal] = useState<string>('0');
  const [vOpeningDate, setVOpeningDate] = useState<string>('');
  const [vDocuments, setVDocuments] = useState<VendorDocument[]>([]);
  const [vDocName, setVDocName] = useState('');
  const [vDocType, setVDocType] = useState<VendorDocument['type']>('CR Copy');
  const [vDocExpiry, setVDocExpiry] = useState('');
  const [vRating, setVRating] = useState<number>(5);
  const [vNotes, setVNotes] = useState('');

  const availableVendorCategories = useMemo(() => {
    const defaults = [
      'Building Materials',
      'Safety & PPE',
      'Equipment & Vehicles',
      'IT & Telecom',
      'Manpower & Services',
      'General Trading'
    ];
    const merged = new Set<string>(defaults);
    customVendorCategories.forEach(c => {
      const t = c.trim();
      if (t) merged.add(t);
    });
    vendors.forEach(v => {
      const t = (v.category || '').trim();
      if (t) merged.add(t);
    });
    return Array.from(merged);
  }, [customVendorCategories, vendors]);

  const registerCustomVendorCategory = (rawCat: string): string => {
    const trimmed = rawCat.trim();
    if (!trimmed) return vCategory;
    setCustomVendorCategories(prev => {
      if (prev.some(c => c.toLowerCase() === trimmed.toLowerCase())) return prev;
      const next = [...prev, trimmed];
      try {
        localStorage.setItem('anupom_custom_vendor_categories_v1', JSON.stringify(next));
      } catch {}
      return next;
    });
    setVCategory(trimmed);
    setCustomVendorCategoryInput('');
    setIsCustomVendorCategory(false);
    return trimmed;
  };

  // Quick Project Creation Modal
  const [showQuickProjModal, setShowQuickProjModal] = useState(false);

  // AI Document Extraction & Form Validation State
  const [isExtractingPO, setIsExtractingPO] = useState(false);
  const [poExtractMessage, setPoExtractMessage] = useState<string | null>(null);
  const [prError, setPrError] = useState<string | null>(null);
  const [vendorError, setVendorError] = useState<string | null>(null);
  const [showResetPOConfirm, setShowResetPOConfirm] = useState(false);

  // Close open Procurement modals with Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showResetPOConfirm) setShowResetPOConfirm(false);
      else if (poDecisionModal) setPoDecisionModal(null);
      else if (prRejectModal) setPrRejectModal(null);
      else if (showQuickProjModal) setShowQuickProjModal(false);
      else if (showVendorModal) setShowVendorModal(false);
      else if (selectedVendorDetail) setSelectedVendorDetail(null);
      else if (previewDoc) setPreviewDoc(null);
      else if (prEditorState) setPrEditorState(null);
      else if (poEditorState) setPoEditorState(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showResetPOConfirm,
    poDecisionModal,
    prRejectModal,
    showQuickProjModal,
    showVendorModal,
    selectedVendorDetail,
    previewDoc,
    prEditorState,
    poEditorState
  ]);

  const nextPRInfo = generateNextPRNumber();
  const nextPOInfo = generateNextPONumber();

  // Live preview record lookup
  const previewPR = useMemo(
    () => (previewDoc?.type === 'pr' ? purchaseRequests.find(r => r.id === previewDoc.id) || null : null),
    [previewDoc, purchaseRequests]
  );
  const previewPO = useMemo(
    () => (previewDoc?.type === 'po' ? purchaseOrders.find(o => o.id === previewDoc.id) || null : null),
    [previewDoc, purchaseOrders]
  );

  /* ==========================================================================
   * PR DRAFT BUILDER & ACTIONS
   * ========================================================================*/
  const createBlankPR = (): PurchaseRequest => {
    const gen = generateNextPRNumber();
    const today = formatTodayDisplay();
    const defaultProj = projects[0]?.name || 'BAP-2026-882 - Warehouse B Structural Works';
    const defaultDept = currentUser?.department || departments[0]?.name || 'Site Civil Engineering';
    const defaultItem: PurchaseRequestItem = {
      id: `pri-${Date.now()}-1`,
      slno: 1,
      itemCode: 'MAT-CIV-001',
      description: '',
      unit: 'Pcs',
      quantity: 1,
      estRate: 0,
      estTotal: 0
    };
    return {
      id: `pr-draft-${Date.now()}`,
      prNumber: gen.prNumber,
      prSeq: gen.prSeq,
      requestDate: today,
      requesterName: currentUser?.name || 'Eng. Ahmed Al-Mansoor',
      requesterDesignation: currentUser?.designation || 'Site Engineer',
      department: defaultDept,
      projectName: defaultProj,
      projectCode: 'PRJ-QA-2026-01',
      costCenter: 'CC-CIVIL-014',
      priorityStatus: 'Standard Routine',
      targetDate: today,
      siteWarehouse: (typeof workLocations[0] === 'string' ? workLocations[0] : workLocations[0]?.name) || 'Main Warehouse Yard - Industrial Area',
      flowCategory: 'Materials & Consumables Purchases',
      subCategory: 'Civil & Structural',
      titleSubject: 'Material Requisition for Site Operations',
      items: [defaultItem],
      totalEstimatedAmount: 0,
      status: 'Draft',
      approvalStatusLabel: 'Draft',
      justificationScope: DEFAULT_PR_JUSTIFICATION,
      preparedByName: currentUser?.name || 'Site Engineer / Admin Officer',
      preparedByDate: today,
      reviewedByName: 'Project Manager / Site In-Charge',
      approvedByName: 'General Manager',
      approvedByRole: 'Management / Finance Director',
      showSignatures: true,
      showSeal: true
    };
  };

  const handleOpenNewPR = () => {
    setDocZoom(0.82);
    setPrError(null);
    setPrEditorState({ mode: 'create', pr: createBlankPR() });
  };

  const handleOpenEditPR = (pr: PurchaseRequest) => {
    setDocZoom(0.82);
    setPrError(null);
    setPrEditorState({
      mode: 'edit',
      pr: {
        ...pr,
        items: (pr.items || []).map(it => ({ ...it }))
      }
    });
  };

  const handleLoadSamplePR = () => {
    if (!prEditorState) return;
    const sampleItems: PurchaseRequestItem[] = [
      { id: `pri-${Date.now()}-1`, slno: 1, itemCode: 'MAT-CIV-001', description: 'Portland Cement (50kg Bags - QNCC)', unit: 'Bags', quantity: 250, estRate: 14.5, estTotal: 3625 },
      { id: `pri-${Date.now()}-2`, slno: 2, itemCode: 'MAT-CIV-002', description: 'Deformed Steel Rebar 16mm x 12m (BS4449)', unit: 'Tons', quantity: 5, estRate: 2650, estTotal: 13250 },
      { id: `pri-${Date.now()}-3`, slno: 3, itemCode: 'MAT-CIV-003', description: 'Washed Building Sand (Bulk Tipper Load)', unit: 'm³', quantity: 40, estRate: 55, estTotal: 2200 },
      { id: `pri-${Date.now()}-4`, slno: 4, itemCode: 'MAT-CIV-004', description: 'Curing Compound (Sika Antisol - 200L Drum)', unit: 'Drums', quantity: 2, estRate: 920, estTotal: 1840 },
      { id: `pri-${Date.now()}-5`, slno: 5, itemCode: 'SUB-CIV-001', description: 'Concrete Pump Mobilization & Pouring Support', unit: 'Shift', quantity: 2, estRate: 1800, estTotal: 3600 }
    ];
    setPrEditorState({
      ...prEditorState,
      pr: {
        ...prEditorState.pr,
        requesterName: 'Arjun Menon',
        requesterDesignation: 'Site Engineer',
        department: 'Operations Division',
        projectName: 'Lusail Marina Infrastructure Phase 2',
        projectCode: 'PRJ-QA-2026-01',
        costCenter: 'CC-QA-2026-01',
        priorityStatus: 'Standard Routine',
        siteWarehouse: 'Lusail Marina',
        flowCategory: 'Materials & Consumables Purchases',
        subCategory: 'Safety PPE & Site Consumables',
        titleSubject: 'Material Requisition for Lusail Site Operations',
        items: sampleItems,
        totalEstimatedAmount: 24515,
        justificationScope: DEFAULT_PR_JUSTIFICATION
      }
    });
  };

  const handleSavePR = (submitAction?: 'Draft' | 'Pending Review' | 'Pending Approval' | 'Approved for PO Issuance') => {
    if (!prEditorState) return;
    setPrError(null);
    const draft = prEditorState.pr;
    if (!draft.requesterName?.trim()) {
      setPrError('Requester Name is required before saving the Purchase Requisition.');
      return;
    }
    if (draft.requestDate && draft.targetDate && draft.targetDate < draft.requestDate) {
      setPrError('Required / Target Delivery Date cannot be earlier than Request Date.');
      return;
    }
    const invalidRow = (draft.items || []).find(it => (Number(it.quantity) || 0) < 0 || (Number(it.estRate) || 0) < 0);
    if (invalidRow) {
      setPrError('Line item quantities and estimated unit rates cannot be negative.');
      return;
    }

    const cleanedItems = (draft.items || [])
      .filter(it => it.description.trim() !== '' || it.quantity > 0)
      .map((it, idx) => {
        const qty = Math.max(0, Number(it.quantity) || 0);
        const rate = Math.max(0, Number(it.estRate) || 0);
        return {
          ...it,
          id: it.id || `pri-${Date.now()}-${idx}`,
          slno: idx + 1,
          itemCode: it.itemCode || `ITEM-${String(idx + 1).padStart(3, '0')}`,
          quantity: qty,
          estRate: rate,
          estTotal: Number((qty * rate).toFixed(2))
        };
      });

    if (cleanedItems.length === 0) {
      cleanedItems.push({
        id: `pri-${Date.now()}-1`,
        slno: 1,
        itemCode: 'ITEM-001',
        description: 'Material Requisition Item',
        unit: 'Pcs',
        quantity: 1,
        estRate: 0,
        estTotal: 0
      });
    }

    const totalEst = cleanedItems.reduce((s, it) => s + it.estTotal, 0);
    const nextStatus = submitAction || draft.status || 'Draft';

    if (prEditorState.mode === 'create') {
      const created = addPurchaseRequest({
        ...draft,
        items: cleanedItems,
        totalEstimatedAmount: totalEst,
        status: nextStatus,
        approvalStatusLabel:
          nextStatus === 'Approved for PO Issuance'
            ? 'Approved for PO Issuance'
            : nextStatus === 'Pending Approval'
              ? 'Pending Management Approval'
              : nextStatus
      });
      setPrEditorState(null);
      setPrError(null);
      setPreviewDoc({ type: 'pr', id: created.id });
    } else {
      updatePurchaseRequest(draft.id, {
        ...draft,
        items: cleanedItems,
        totalEstimatedAmount: totalEst,
        status: nextStatus,
        approvalStatusLabel:
          nextStatus === 'Approved for PO Issuance'
            ? 'Approved for PO Issuance'
            : nextStatus === 'Pending Approval'
              ? 'Pending Management Approval'
              : nextStatus
      });
      setPrEditorState(null);
      setPrError(null);
      setPreviewDoc({ type: 'pr', id: draft.id });
    }
  };

  /* ==========================================================================
   * PO DRAFT BUILDER, PR -> PO CONVERSION & ACTIONS
   * ========================================================================*/
  const createBlankPO = (options?: { vendorId?: string; fromPR?: PurchaseRequest }): PurchaseOrder => {
    const gen = generateNextPONumber();
    const slashDate = formatSlashDate();
    const isoDate = formatTodayDisplay();
    const fromPR = options?.fromPR;

    const chosenVendor =
      (options?.vendorId ? vendors.find(v => v.id === options.vendorId) : undefined) ||
      vendors.find(v => v.id === 'ven-qatar-building') ||
      vendors[0];

    const mappedItems: PurchaseOrderItem[] = fromPR?.items?.length
      ? fromPR.items.map((it, idx) => ({
          id: `poi-${Date.now()}-${idx}`,
          slno: idx + 1,
          itemCode: it.itemCode || `ITEM-${String(idx + 1).padStart(3, '0')}`,
          costCode: it.itemCode || 'QAR',
          description: it.description,
          unit: it.unit || 'PCS',
          quantity: Number(it.quantity) || 1,
          unitPrice: Number(it.estRate) || 0,
          totalPrice: Number(((Number(it.quantity) || 1) * (Number(it.estRate) || 0)).toFixed(2))
        }))
      : [
          {
            id: `poi-${Date.now()}-1`,
            slno: 1,
            itemCode: 'MAT-001',
            costCode: 'MAT-001',
            description: '',
            unit: 'PCS',
            quantity: 1,
            unitPrice: 0,
            totalPrice: 0
          }
        ];

    const sub = mappedItems.reduce((s, it) => s + it.totalPrice, 0);

    return {
      id: `po-draft-${Date.now()}`,
      poNumber: gen.poNumber,
      poSeq: gen.poSeq,
      date: slashDate,
      vendorId: chosenVendor?.id,
      vendorName: chosenVendor?.name || '',
      vendorCR: chosenVendor?.crNumber || '',
      vendorTaxCard: chosenVendor?.taxId || '',
      vendorContactPerson: chosenVendor?.contactPerson || '',
      vendorPhone: chosenVendor?.phone || '',
      vendorAddress: chosenVendor?.address || 'Doha - Qatar',
      contractorName: company?.name?.trim() || DEFAULT_COMPANY_NAME_EN,
      contractorArabicName: company?.nameArabic?.trim() || (company?.name?.trim() ? translateCompanyNameToArabic(company.name.trim()) : DEFAULT_COMPANY_NAME_AR),
      contractorAddress: company?.address?.trim() || ', ',
      contractorTaxCard: company?.taxNumber || '',
      contractorWeb: company?.website || '',
      issuingContact: configuredSignatoryName.toUpperCase(),
      issuingPhone: company?.phone || '',
      issuingEmail: company?.email || '',
      department: fromPR?.department || departments[0]?.name || 'Procurement & Supply Chain',
      project: fromPR?.projectName || projects[0]?.name || 'BAP-2026-882 - Warehouse B Structural Works',
      deliveryLocation: fromPR?.siteWarehouse || 'Industrial Area - Doha, Gate 42',
      deliverySite: fromPR?.siteWarehouse || 'Industrial Area - Doha, Gate 42',
      deliveryDate: fromPR?.targetDate || isoDate,
      siteContact: fromPR?.requesterName || currentUser?.name || 'Eng. Ahmed Al-Mansoor',
      dispatchDepot: 'Main Warehouse Depot',
      paymentTerms: chosenVendor?.paymentTerms || '30 Days Net',
      creditPeriodText: chosenVendor?.paymentTerms || '30 Days Net upon GRN & Tax Invoice',
      quotationRef: '',
      prReferenceId: fromPR?.id,
      prReferenceNumber: fromPR?.prNumber,
      costCenter: fromPR?.costCenter || 'CC-CIVIL-014',
      categoryScope: fromPR ? `${fromPR.flowCategory}${fromPR.subCategory ? ` / ${fromPR.subCategory}` : ''}` : 'Civil / Building Materials',
      mobilizationDate: 'As per schedule',
      scopeOfWork: 'Supply of Material',
      terminationClause: 'On Mutual Consent from Both Parties',
      termsClause1: DEFAULT_PO_TERMS.clause1,
      termsClause2: DEFAULT_PO_TERMS.clause2,
      termsClause3: DEFAULT_PO_TERMS.clause3,
      termsClause4: DEFAULT_PO_TERMS.clause4,
      remarks: fromPR
        ? `Issued against approved Purchase Requisition ${fromPR.prNumber}. Deliveries accepted Sunday–Thursday (08:00–16:00).`
        : 'Deliveries accepted Sunday–Thursday (08:00–16:00). Reference this PO number on all Delivery Notes & Invoices.',
      items: mappedItems,
      subtotal: sub,
      taxAmount: 0,
      totalAmount: sub,
      status: 'Pending GM Approval',
      requestedBy: fromPR?.requesterName || currentUser?.name || 'Procurement Department',
      preparedByName: currentUser?.name || 'Authorized Signatory',
      preparedByTitle: 'Procurement Officer',
      preparedByDate: isoDate,
      preparedBySignatureUrl: OFFICIAL_HR_SIGNATURE_URL,
      verifiedByName: 'Finance / Project Controller',
      verifiedByTitle: 'Budget & Cost Verification',
      verifiedByDate: isoDate,
      authorizedSignatoryName: configuredSignatoryName,
      authorizedSignatoryRole: configuredSignatoryRole,
      authorizedSignatoryDate: isoDate,
      signatureUrl: configuredSignatorySignature,
      sealUrl: OFFICIAL_SEAL_IMG_URL,
      vendorAcceptanceName: chosenVendor?.contactPerson || 'Authorized Representative',
      showSeal: true,
      showPreparedSignature: true,
      showApprovedSignature: false
    };
  };

  const handleOpenNewPO = (preselectedVendorId?: string, fromPR?: PurchaseRequest) => {
    setDocZoom(0.82);
    setPoExtractMessage(null);
    const blank = createBlankPO({ vendorId: preselectedVendorId, fromPR });
    setPoEditorState({
      mode: 'create',
      po: blank,
      linkedPrId: fromPR?.id
    });
  };

  const handleOpenEditPO = (po: PurchaseOrder) => {
    setDocZoom(0.82);
    setPoExtractMessage(null);
    setPoEditorState({
      mode: 'edit',
      po: {
        ...po,
        items: (po.items || []).map(it => ({ ...it }))
      },
      linkedPrId: po.prReferenceId
    });
  };

  const handleApplyPRToPOEditor = (prId: string) => {
    if (!poEditorState) return;
    if (!prId) {
      setPoEditorState({
        ...poEditorState,
        linkedPrId: undefined,
        po: { ...poEditorState.po, prReferenceId: undefined, prReferenceNumber: undefined }
      });
      return;
    }
    const foundPR = purchaseRequests.find(p => p.id === prId);
    if (!foundPR) return;
    const mappedItems: PurchaseOrderItem[] = (foundPR.items || []).map((it, idx) => ({
      id: `poi-${Date.now()}-${idx}`,
      slno: idx + 1,
      itemCode: it.itemCode || `ITEM-${String(idx + 1).padStart(3, '0')}`,
      costCode: it.itemCode || 'QAR',
      description: it.description,
      unit: it.unit || 'PCS',
      quantity: Number(it.quantity) || 1,
      unitPrice: Number(it.estRate) || 0,
      totalPrice: Number(((Number(it.quantity) || 1) * (Number(it.estRate) || 0)).toFixed(2))
    }));
    const sub = mappedItems.reduce((s, it) => s + it.totalPrice, 0);
    setPoEditorState({
      ...poEditorState,
      linkedPrId: foundPR.id,
      po: {
        ...poEditorState.po,
        prReferenceId: foundPR.id,
        prReferenceNumber: foundPR.prNumber,
        project: foundPR.projectName,
        department: foundPR.department,
        costCenter: foundPR.costCenter,
        categoryScope: `${foundPR.flowCategory}${foundPR.subCategory ? ` / ${foundPR.subCategory}` : ''}`,
        deliverySite: foundPR.siteWarehouse || poEditorState.po.deliverySite,
        deliveryLocation: foundPR.siteWarehouse || poEditorState.po.deliveryLocation,
        deliveryDate: foundPR.targetDate || poEditorState.po.deliveryDate,
        siteContact: foundPR.requesterName || poEditorState.po.siteContact,
        items: mappedItems.length > 0 ? mappedItems : poEditorState.po.items,
        subtotal: sub,
        totalAmount: sub + (Number(poEditorState.po.taxAmount) || 0)
      }
    });
  };

  const handleVendorChangeInPOEditor = (vId: string) => {
    if (!poEditorState) return;
    if (!vId || vId === 'custom') {
      setPoEditorState({
        ...poEditorState,
        po: { ...poEditorState.po, vendorId: undefined }
      });
      return;
    }
    const found = vendors.find(v => v.id === vId);
    if (!found) return;
    setPoEditorState({
      ...poEditorState,
      po: {
        ...poEditorState.po,
        vendorId: found.id,
        vendorName: found.name,
        vendorCR: found.crNumber || '',
        vendorTaxCard: found.taxId || '',
        vendorContactPerson: found.contactPerson || '',
        vendorPhone: found.phone || '',
        vendorAddress: found.address || 'Doha - Qatar',
        paymentTerms: found.paymentTerms || poEditorState.po.paymentTerms,
        creditPeriodText: found.paymentTerms ? `${found.paymentTerms} upon GRN & Tax Invoice` : poEditorState.po.creditPeriodText,
        vendorAcceptanceName: found.contactPerson || 'Authorized Representative'
      }
    });
  };

  const handleLoadSamplePO = () => {
    if (!poEditorState) return;
    const sampleItems: PurchaseOrderItem[] = [
      { id: `poi-${Date.now()}-1`, slno: 1, itemCode: 'MAT-CIV-001', costCode: 'MAT-CIV-001', description: 'Portland Cement (50kg Bags - QNCC)', unit: 'Bags', quantity: 250, unitPrice: 14.5, totalPrice: 3625 },
      { id: `poi-${Date.now()}-2`, slno: 2, itemCode: 'MAT-CIV-002', costCode: 'MAT-CIV-002', description: 'Deformed Steel Rebar 16mm x 12m (BS4449)', unit: 'Tons', quantity: 5, unitPrice: 2650, totalPrice: 13250 },
      { id: `poi-${Date.now()}-3`, slno: 3, itemCode: 'MAT-CIV-003', costCode: 'MAT-CIV-003', description: 'Washed Building Sand (Bulk Tipper Load)', unit: 'm³', quantity: 40, unitPrice: 55, totalPrice: 2200 },
      { id: `poi-${Date.now()}-4`, slno: 4, itemCode: 'MAT-CIV-004', costCode: 'MAT-CIV-004', description: 'Curing Compound (Sika Antisol - 200L Drum)', unit: 'Drums', quantity: 2, unitPrice: 920, totalPrice: 1840 },
      { id: `poi-${Date.now()}-5`, slno: 5, itemCode: 'SUB-CIV-001', costCode: 'SUB-CIV-001', description: 'Concrete Pump Mobilization & Pouring Support', unit: 'Shift', quantity: 2, unitPrice: 1800, totalPrice: 3600 }
    ];
    setPoEditorState({
      ...poEditorState,
      po: {
        ...poEditorState.po,
        vendorName: 'Qatar Building Materials Co. WLL',
        vendorCR: '44981',
        vendorTaxCard: '2000148892',
        vendorContactPerson: 'Tariq Al-Sayed',
        vendorPhone: '+974 4460 1122',
        vendorAddress: 'Doha Industrial Area, Street 18, Gate 14',
        issuingContact: 'General Manager',
        issuingPhone: '',
        issuingEmail: '',
        deliverySite: 'Industrial Area - Doha, Logistics Yard 12',
        deliveryLocation: 'Industrial Area - Doha, Logistics Yard 12',
        deliveryDate: '2026-11-30',
        siteContact: 'Eng. Ahmed Al-Mansoor',
        dispatchDepot: 'Main Warehouse Depot',
        paymentTerms: '30 Days Net',
        creditPeriodText: '30 Days Net upon GRN & Tax Invoice',
        quotationRef: 'QTN-QBMC-2026-991',
        prReferenceNumber: 'PR-QA-2026-103',
        costCenter: 'CC-CIVIL-014',
        categoryScope: 'Civil / Building Materials',
        project: 'BAP-2026-882 - Warehouse B Structural Works',
        items: sampleItems,
        subtotal: 24515,
        taxAmount: 0,
        totalAmount: 24515,
        remarks:
          'Reference ATC-QR-1126-1186 on all Delivery Notes & Invoices. Deliveries accepted Sunday-Thursday (08:00-16:00).'
      }
    });
  };

  const handleAutoExtractPO = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !poEditorState) return;
    setIsExtractingPO(true);
    setPoExtractMessage(null);

    const reader = new FileReader();
    reader.onloadend = async () => {
      const dataUrl = reader.result as string;
      try {
        const response = await fetch('/api/extract-document', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            fileDataUrl: dataUrl,
            fileName: file.name,
            docCategory: 'purchase_order'
          })
        });
        const result = await response.json();
        if (result.success && result.data) {
          const d = result.data;
          const nextItems: PurchaseOrderItem[] =
            d.items && Array.isArray(d.items) && d.items.length > 0
              ? d.items.map((it: any, idx: number) => {
                  const q = Number(it.quantity) || 1;
                  const p = Number(it.unitPrice) || 0;
                  return {
                    id: `poi-${Date.now()}-${idx}`,
                    slno: idx + 1,
                    itemCode: `ITEM-${String(idx + 1).padStart(3, '0')}`,
                    costCode: 'QAR',
                    description: it.description || 'Extracted Item',
                    unit: it.unit || 'PCS',
                    quantity: q,
                    unitPrice: p,
                    totalPrice: Number((q * p).toFixed(2))
                  };
                })
              : poEditorState.po.items;
          const sub = nextItems.reduce((s, it) => s + it.totalPrice, 0);
          setPoEditorState(prev =>
            prev
              ? {
                  ...prev,
                  po: {
                    ...prev.po,
                    vendorName: d.vendorName || prev.po.vendorName,
                    vendorCR: d.vendorCR || prev.po.vendorCR,
                    vendorPhone: d.vendorPhone || prev.po.vendorPhone,
                    vendorAddress: d.vendorAddress || prev.po.vendorAddress,
                    date: d.date || prev.po.date,
                    paymentTerms: d.paymentTerms || prev.po.paymentTerms,
                    deliverySite: d.deliveryLocation || prev.po.deliverySite,
                    deliveryLocation: d.deliveryLocation || prev.po.deliveryLocation,
                    items: nextItems,
                    subtotal: sub,
                    totalAmount: sub + (Number(prev.po.taxAmount) || 0)
                  }
                }
              : null
          );
          setPoExtractMessage(`Auto-filled PO details & ${d.items?.length || 0} line items from ${file.name}`);
        } else {
          setPoExtractMessage(result?.error || result?.message || 'Could not parse document automatically. Please edit directly on the sheet.');
        }
      } catch (err) {
        console.error('PO auto extraction failed:', err);
        setPoExtractMessage('Document parsing finished with manual fallback.');
      } finally {
        setIsExtractingPO(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSavePO = (overrideStatus?: PurchaseOrder['status']) => {
    if (!poEditorState) return;
    const draft = poEditorState.po;
    if (!draft.vendorName.trim()) {
      setPoExtractMessage('Please enter or select a Vendor Name before saving.');
      return;
    }
    const invalidItem = (draft.items || []).find(it => (Number(it.quantity) || 0) < 0 || (Number(it.unitPrice) || 0) < 0);
    if (invalidItem || (Number(draft.taxAmount) || 0) < 0) {
      setPoExtractMessage('Quantities, unit prices, and tax amounts cannot be negative.');
      return;
    }

    const cleanedItems: PurchaseOrderItem[] = (draft.items || [])
      .filter(it => it.description.trim() !== '' || it.quantity > 0)
      .map((it, idx) => {
        const qty = Math.max(0, Number(it.quantity) || 0);
        const unitP = Math.max(0, Number(it.unitPrice) || 0);
        return {
          ...it,
          id: it.id || `poi-${Date.now()}-${idx}`,
          slno: idx + 1,
          itemCode: it.itemCode || it.costCode || `ITEM-${String(idx + 1).padStart(3, '0')}`,
          costCode: it.costCode || it.itemCode || 'QAR',
          quantity: qty,
          unitPrice: unitP,
          totalPrice: Number((qty * unitP).toFixed(2))
        };
      });

    if (cleanedItems.length === 0) {
      cleanedItems.push({
        id: `poi-${Date.now()}-1`,
        slno: 1,
        itemCode: 'ITEM-001',
        costCode: 'ITEM-001',
        description: 'Material Supply',
        unit: 'PCS',
        quantity: 1,
        unitPrice: 0,
        totalPrice: 0
      });
    }

    const sub = cleanedItems.reduce((s, it) => s + it.totalPrice, 0);
    const total = Number((sub + Math.max(0, Number(draft.taxAmount) || 0)).toFixed(2));
    const finalStatus = overrideStatus || draft.status || 'Pending GM Approval';
    const isApproved = finalStatus === 'Approved';

    const payload: PurchaseOrder = {
      ...draft,
      items: cleanedItems,
      subtotal: sub,
      totalAmount: total,
      status: finalStatus,
      deliveryLocation: draft.deliverySite || draft.deliveryLocation || 'Doha, Qatar',
      approvedBy: isApproved ? draft.authorizedSignatoryName || configuredSignatoryName : draft.approvedBy,
      approvedDate: isApproved ? draft.approvedDate || formatTodayDisplay() : draft.approvedDate,
      showApprovedSignature: isApproved ? true : draft.showApprovedSignature
    };

    if (poEditorState.mode === 'create') {
      const { id: _unusedId, ...createPayload } = payload;
      const createdPO = addPurchaseOrder(createPayload);
      const linkedPrId = poEditorState.linkedPrId || payload.prReferenceId;
      if (linkedPrId) {
        markPurchaseRequestPOIssued(linkedPrId, createdPO.id, createdPO.poNumber);
      }
      setPoEditorState(null);
      setPreviewDoc({ type: 'po', id: createdPO.id });
    } else {
      updatePurchaseOrder(payload.id, payload);
      const linkedPrId = poEditorState.linkedPrId || payload.prReferenceId;
      if (linkedPrId) {
        markPurchaseRequestPOIssued(linkedPrId, payload.id, payload.poNumber);
      }
      setPoEditorState(null);
      setPreviewDoc({ type: 'po', id: payload.id });
    }
  };

  /* ==========================================================================
   * QUICK WORKFLOW ACTIONS
   * ========================================================================*/
  const handleQuickApprovePO = (po: PurchaseOrder, comment?: string) => {
    const approverName = po.authorizedSignatoryName || configuredSignatoryName;
    approvePurchaseOrder(po.id, comment || 'Approved for procurement and execution.', approverName);
    updatePurchaseOrder(po.id, { showApprovedSignature: true, showSeal: true });
  };

  const handleQuickRejectPO = (po: PurchaseOrder, reason?: string) => {
    rejectPurchaseOrder(po.id, reason || 'Returned for review / pricing clarification.');
  };

  /* ==========================================================================
   * PRINT & PDF ACTIONS
   * ========================================================================*/
  const handlePrintPR = (pr: PurchaseRequest) => {
    openProcurementPrintWindow(generatePurchaseRequestPrintHTML(pr, company));
  };

  const handlePrintPO = (po: PurchaseOrder) => {
    openProcurementPrintWindow(generateOfficialPOPdfHtml(po, company));
  };

  const handleDownloadPRPdf = async (pr: PurchaseRequest) => {
    setIsDownloadingPdf(true);
    try {
      await downloadPurchaseRequestPdf(pr, company);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleDownloadPOPdf = async (po: PurchaseOrder) => {
    setIsDownloadingPdf(true);
    try {
      await downloadPurchaseOrderPdf(po, company);
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  /* ==========================================================================
   * VENDOR MODAL HANDLERS
   * ========================================================================*/
  const handleOpenVendorModal = (vendor?: Vendor) => {
    setIsCustomVendorCategory(false);
    setCustomVendorCategoryInput('');
    setVendorError(null);
    if (vendor) {
      setEditingVendor(vendor);
      setVName(vendor.name);
      setVCategory(vendor.category || 'Building Materials');
      setVContactPerson(vendor.contactPerson || '');
      setVEmail(vendor.email || '');
      setVPhone(vendor.phone || '');
      setVCR(vendor.crNumber || '');
      setVTaxId(vendor.taxId || '');
      setVAddress(vendor.address || '');
      setVPaymentTerms(vendor.paymentTerms || '30 Days Net');
      const prof = vendorProfileMap.get(vendor.id);
      setVBankName(vendor.bankName || prof?.bankName || '');
      setVIban(vendor.iban || prof?.iban || '');
      setVSwift(vendor.swiftCode || prof?.swiftCode || '');
      setVAccountNo(vendor.accountNumber || prof?.accountNumber || '');
      setVStatus(vendor.status || 'Active');
      setVOpeningBal(String(vendor.openingBalanceQAR ?? 0));
      setVOpeningDate(vendor.openingBalanceDate || '');
      setVDocuments(vendor.documents || []);
      setVDocName('');
      setVDocExpiry('');
      setVRating(vendor.rating || 5);
      setVNotes(vendor.notes || '');
    } else {
      setEditingVendor(null);
      setVName('');
      setVCategory('Building Materials');
      setVContactPerson('');
      setVEmail('');
      setVPhone('');
      setVCR('');
      setVTaxId('');
      setVAddress('');
      setVPaymentTerms('30 Days Net');
      setVBankName('');
      setVIban('');
      setVSwift('');
      setVAccountNo('');
      setVStatus('Active');
      setVOpeningBal('0');
      setVOpeningDate(getQatarTodayISO());
      setVDocuments([]);
      setVDocName('');
      setVDocExpiry('');
      setVRating(5);
      setVNotes('');
    }
    setShowVendorModal(true);
  };

  const handleSaveVendor = (e: React.FormEvent) => {
    e.preventDefault();
    setVendorError(null);
    const cleanName = vName.trim();
    if (!cleanName) {
      setVendorError('Vendor / Company Name is required.');
      return;
    }
    const duplicate = vendors.find(
      v => v.id !== editingVendor?.id && v.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate) {
      setVendorError(`A vendor named "${cleanName}" already exists in the Vendor Directory.`);
      return;
    }
    if (vEmail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(vEmail.trim())) {
      setVendorError('Please enter a valid email address.');
      return;
    }
    if (isCustomVendorCategory && !customVendorCategoryInput.trim()) {
      setVendorError('Please enter a custom category name or switch back to an existing category.');
      return;
    }
    const effectiveCategory =
      isCustomVendorCategory && customVendorCategoryInput.trim()
        ? registerCustomVendorCategory(customVendorCategoryInput)
        : vCategory.trim() || 'Building Materials';
    const vendorPayload = {
      name: cleanName,
      category: effectiveCategory,
      contactPerson: vContactPerson.trim() || undefined,
      email: vEmail.trim() || undefined,
      phone: vPhone.trim() || undefined,
      crNumber: vCR.trim() || undefined,
      taxId: vTaxId.trim() || undefined,
      address: vAddress.trim() || undefined,
      paymentTerms: vPaymentTerms.trim() || undefined,
      bankName: vBankName.trim() || undefined,
      iban: vIban.trim() || undefined,
      swiftCode: vSwift.trim() || undefined,
      accountNumber: vAccountNo.trim() || undefined,
      status: vStatus,
      openingBalanceQAR: Number(vOpeningBal) || 0,
      openingBalanceDate: vOpeningDate || undefined,
      documents: vDocuments,
      rating: vRating,
      notes: vNotes.trim() || undefined
    };
    if (editingVendor) {
      updateVendor(editingVendor.id, vendorPayload);
    } else {
      addVendor(vendorPayload);
    }
    setVendorError(null);
    setShowVendorModal(false);
  };

  const getVendorPOs = (vendor: Vendor) =>
    purchaseOrders.filter(
      po => po.vendorId === vendor.id || po.vendorName.toLowerCase().trim() === vendor.name.toLowerCase().trim()
    );

  /* ==========================================================================
   * FILTERED LISTS & METRICS
   * ========================================================================*/
  const filteredPRs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return purchaseRequests.filter(pr => {
      const matchesSearch =
        !q ||
        pr.prNumber.toLowerCase().includes(q) ||
        pr.requesterName.toLowerCase().includes(q) ||
        pr.projectName.toLowerCase().includes(q) ||
        pr.projectCode.toLowerCase().includes(q) ||
        pr.titleSubject.toLowerCase().includes(q) ||
        pr.department.toLowerCase().includes(q) ||
        (pr.linkedPoNumber && pr.linkedPoNumber.toLowerCase().includes(q)) ||
        pr.items.some(i => i.description.toLowerCase().includes(q));
      const matchesStatus = prStatusFilter === 'All' || pr.status === prStatusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [purchaseRequests, searchTerm, prStatusFilter]);

  const filteredPOs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return purchaseOrders.filter(po => {
      const matchesSearch =
        !q ||
        po.poNumber.toLowerCase().includes(q) ||
        po.vendorName.toLowerCase().includes(q) ||
        po.project.toLowerCase().includes(q) ||
        po.department.toLowerCase().includes(q) ||
        (po.prReferenceNumber && po.prReferenceNumber.toLowerCase().includes(q));
      const matchesStatus = poStatusFilter === 'All' || po.status === poStatusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [purchaseOrders, searchTerm, poStatusFilter]);

  const filteredVendors = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return vendors.filter(v => {
      const matchesSearch =
        !q ||
        v.name.toLowerCase().includes(q) ||
        v.code.toLowerCase().includes(q) ||
        (v.contactPerson && v.contactPerson.toLowerCase().includes(q)) ||
        (v.crNumber && v.crNumber.toLowerCase().includes(q)) ||
        (v.email && v.email.toLowerCase().includes(q));
      const matchesCat = vendorCategoryFilter === 'All' || v.category === vendorCategoryFilter;
      return matchesSearch && matchesCat;
    });
  }, [vendors, searchTerm, vendorCategoryFilter]);

  const totalSpentQAR = useMemo(
    () =>
      purchaseOrders
        .filter(p => p.status === 'Approved' || p.status === 'Delivered' || p.status === 'Issued')
        .reduce((sum, p) => sum + (Number(p.totalAmount) || 0), 0),
    [purchaseOrders]
  );

  const approvedPRsAwaitingPO = useMemo(
    () => purchaseRequests.filter(pr => pr.status === 'Approved for PO Issuance'),
    [purchaseRequests]
  );
  const prsNeedingAction = useMemo(
    () => purchaseRequests.filter(pr => pr.status === 'Draft' || pr.status === 'Pending Review' || pr.status === 'Pending Approval'),
    [purchaseRequests]
  );
  const posPendingGM = useMemo(
    () => purchaseOrders.filter(p => p.status === 'Pending GM Approval' || p.status === 'Draft'),
    [purchaseOrders]
  );

  /* ==========================================================================
   * BADGE HELPERS
   * ========================================================================*/
  const renderPRStatusBadge = (status: PurchaseRequest['status']) => {
    switch (status) {
      case 'Draft':
        return <span className="px-2.5 py-0.5 text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700 rounded-full">Draft</span>;
      case 'Pending Review':
        return <span className="px-2.5 py-0.5 text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30 rounded-full">Pending Review</span>;
      case 'Pending Approval':
        return <span className="px-2.5 py-0.5 text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded-full">Pending Approval</span>;
      case 'Approved for PO Issuance':
        return <span className="px-2.5 py-0.5 text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 rounded-full">Approved (Ready for PO)</span>;
      case 'PO Issued':
        return <span className="px-2.5 py-0.5 text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 rounded-full">PO Issued</span>;
      case 'Rejected':
        return <span className="px-2.5 py-0.5 text-[10px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/40 rounded-full">Rejected</span>;
    }
  };

  const renderPOStatusBadge = (po: PurchaseOrder) => {
    switch (po.status) {
      case 'Pending GM Approval':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded-full">
            <Clock className="w-3 h-3" />
            <span>Pending GM Approval</span>
          </span>
        );
      case 'Approved':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 rounded-full">
            <CheckCircle className="w-3 h-3 text-emerald-400" />
            <span>Approved (GM Signed)</span>
          </span>
        );
      case 'Rejected':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-semibold bg-rose-500/20 text-rose-300 border border-rose-500/40 rounded-full">
            <XCircle className="w-3 h-3 text-rose-400" />
            <span>Rejected</span>
          </span>
        );
      case 'Delivered':
        return <span className="px-2.5 py-0.5 text-[10px] font-semibold bg-blue-500/15 text-blue-300 border border-blue-500/30 rounded-full">Delivered</span>;
      case 'Issued':
        return <span className="px-2.5 py-0.5 text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30 rounded-full">Issued</span>;
      case 'Cancelled':
        return <span className="px-2.5 py-0.5 text-[10px] font-semibold bg-red-500/15 text-red-400 border border-red-500/30 rounded-full">Cancelled</span>;
      default:
        return <span className="px-2.5 py-0.5 text-[10px] font-semibold bg-slate-800 text-slate-300 border border-slate-700 rounded-full">Draft</span>;
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-6">
      {/* HEADER */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30">
              <ShoppingBag className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white tracking-tight">Procurement Management (PR &amp; PO)</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                End-to-End Purchase Requisitions (PR-QA), Official Purchase Orders (ATC-QR LPO), Live Editable Previews &amp; Vendor Control
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleOpenNewPR}
            className="px-3.5 py-2 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs rounded-lg transition flex items-center gap-1.5 shadow-lg shadow-cyan-500/15"
          >
            <Plus className="w-4 h-4" />
            <span>New Purchase Request ({nextPRInfo.prNumber})</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenNewPO()}
            className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg transition flex items-center gap-1.5 shadow-lg shadow-amber-500/15"
          >
            <Plus className="w-4 h-4" />
            <span>Prepare New PO ({nextPOInfo.poNumber})</span>
          </button>
          {activeSubTab === 'vendors' && (
            <button
              type="button"
              onClick={() => handleOpenVendorModal()}
              className="px-3.5 py-2 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg transition flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Register Vendor</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-TAB MODULE SWITCHER */}
      <div className="bg-slate-900/80 p-1.5 rounded-2xl border border-slate-800/90 backdrop-blur-xl flex flex-wrap items-center gap-1.5 shadow-lg">
        <button
          type="button"
          onClick={() => setActiveSubTab('overview')}
          className={`px-3.5 py-2 text-xs rounded-xl transition-all duration-200 flex items-center gap-2 ${
            activeSubTab === 'overview'
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.18)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <Layers className={`w-4 h-4 ${activeSubTab === 'overview' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Overview &amp; Flow</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('prs')}
          className={`px-3.5 py-2 text-xs rounded-xl transition-all duration-200 flex items-center gap-2 ${
            activeSubTab === 'prs'
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.18)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <ClipboardList className={`w-4 h-4 ${activeSubTab === 'prs' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Purchase Requisitions (PR)</span>
          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-800 text-cyan-300 border border-slate-700">
            {purchaseRequests.length}
          </span>
          {approvedPRsAwaitingPO.length > 0 && (
            <span className="px-2 py-0.5 text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold rounded-full">
              {approvedPRsAwaitingPO.length} Ready for PO
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('pos')}
          className={`px-3.5 py-2 text-xs rounded-xl transition-all duration-200 flex items-center gap-2 ${
            activeSubTab === 'pos'
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.18)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <FileText className={`w-4 h-4 ${activeSubTab === 'pos' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Purchase Orders (LPO)</span>
          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-800 text-amber-300 border border-slate-700">
            {purchaseOrders.length}
          </span>
          {posPendingGM.length > 0 && (
            <span className="px-2 py-0.5 text-[10px] bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold rounded-full">
              {posPendingGM.length} Pending
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('vendors')}
          className={`px-3.5 py-2 text-xs rounded-xl transition-all duration-200 flex items-center gap-2 ${
            activeSubTab === 'vendors'
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.18)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <Building2 className={`w-4 h-4 ${activeSubTab === 'vendors' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Vendor Directory</span>
          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-slate-800 text-cyan-300 border border-slate-700">
            {vendors.length}
          </span>
        </button>
      </div>

      {/* KPI STRIP */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Requisition Sequence (PR)</p>
          <p className="text-lg font-bold text-cyan-400 font-mono">{nextPRInfo.prNumber}</p>
          <p className="text-[11px] text-slate-500">
            {approvedPRsAwaitingPO.length} Approved Awaiting PO &bull; {prsNeedingAction.length} In Review
          </p>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Official LPO Sequence (PO)</p>
          <p className="text-lg font-bold text-amber-400 font-mono">{nextPOInfo.poNumber}</p>
          <p className="text-[11px] text-slate-500">
            {posPendingGM.length} Pending GM Signature &bull; {purchaseOrders.length} Total LPOs
          </p>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Committed PO Value</p>
          <p className="text-lg font-bold text-emerald-400 font-mono">
            QAR {totalSpentQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[11px] text-slate-500">Approved, Issued &amp; Delivered Purchase Orders</p>
        </div>

        <div className="p-4 bg-slate-900 border border-slate-800 rounded-xl space-y-1.5">
          <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">Registered Suppliers</p>
          <p className="text-lg font-bold text-slate-100 font-mono">{vendors.length} Active Vendors</p>
          <p className="text-[11px] text-slate-500">Pre-vetted Qatar material &amp; subcontract suppliers</p>
        </div>
      </div>

      {/* ====================================================================
       * TAB 1: OVERVIEW & PROCUREMENT LIFECYCLE
       * ================================================================== */}
      {activeSubTab === 'overview' && (
        <div className="space-y-6">
          {/* Lifecycle Pipeline Banner */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-white uppercase tracking-wider">{getCompanyShortName(company?.name)} Procurement Control Pipeline</h2>
                <p className="text-xs text-slate-400">Standardized workflow from site material requisition to GM-stamped Purchase Order issuance.</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveSubTab('prs')}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold transition"
                >
                  Open PR Queue
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSubTab('pos')}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold transition"
                >
                  Open PO Queue
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
              {[
                { step: '01', title: 'PR Raised', desc: 'Site / Dept Draft', count: purchaseRequests.filter(p => p.status === 'Draft').length, color: 'border-slate-700 text-slate-200' },
                { step: '02', title: 'PM Review', desc: 'Technical Verification', count: purchaseRequests.filter(p => p.status === 'Pending Review').length, color: 'border-sky-500/40 text-sky-300' },
                { step: '03', title: 'Mgmt Approval', desc: 'Budget Clearance', count: purchaseRequests.filter(p => p.status === 'Pending Approval').length, color: 'border-amber-500/40 text-amber-300' },
                { step: '04', title: 'Convert to PO', desc: '1-Click PR → LPO', count: approvedPRsAwaitingPO.length, color: 'border-emerald-500/40 text-emerald-300' },
                { step: '05', title: 'GM Sign & Seal', desc: 'Official TC Stamp', count: purchaseOrders.filter(p => p.status === 'Pending GM Approval').length, color: 'border-amber-400/50 text-amber-300' },
                { step: '06', title: 'Issued / Delivered', desc: 'Supplier Fulfilment', count: purchaseOrders.filter(p => p.status === 'Approved' || p.status === 'Issued' || p.status === 'Delivered').length, color: 'border-cyan-500/40 text-cyan-300' }
              ].map(stage => (
                <div key={stage.step} className={`p-3 rounded-xl bg-slate-950/80 border ${stage.color} flex flex-col justify-between`}>
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-mono text-slate-500 font-bold">STEP {stage.step}</span>
                    <span className="text-sm font-mono font-black">{stage.count}</span>
                  </div>
                  <div className="mt-2">
                    <div className="font-bold text-white text-xs">{stage.title}</div>
                    <div className="text-[10px] text-slate-400">{stage.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Action Queues */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Queue 1: Approved PRs Ready to Convert */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-white">Approved PRs Ready for PO Issuance</h3>
                  <p className="text-[11px] text-slate-400">Convert approved requisitions into pre-filled Purchase Orders with 1 click.</p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  {approvedPRsAwaitingPO.length} Ready
                </span>
              </div>

              {approvedPRsAwaitingPO.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">
                  No approved PRs waiting for PO conversion. Approve a pending PR or raise a new PR.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {approvedPRsAwaitingPO.map(pr => (
                    <div key={pr.id} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-cyan-400 text-xs">{pr.prNumber}</span>
                          <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">{pr.priorityStatus}</span>
                        </div>
                        <p className="text-xs font-semibold text-white truncate">{pr.projectName}</p>
                        <p className="text-[11px] text-slate-400">
                          {pr.requesterName} &bull; {pr.items.length} items &bull;{' '}
                          <span className="text-emerald-400 font-mono font-bold">
                            QAR {pr.totalEstimatedAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                          </span>
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPreviewDoc({ type: 'pr', id: pr.id })}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold"
                        >
                          View PR
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenNewPO(undefined, pr)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1"
                        >
                          <span>Issue PO</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Queue 2: Pending Approvals (PRs & POs) */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-white">Pending Review &amp; GM Signatures</h3>
                  <p className="text-[11px] text-slate-400">PRs awaiting management clearance and POs awaiting GM authorization.</p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  {prsNeedingAction.length + posPendingGM.length} Pending
                </span>
              </div>

              {prsNeedingAction.length === 0 && posPendingGM.length === 0 ? (
                <div className="text-center py-8 text-xs text-slate-500">All requisitions and purchase orders are processed.</div>
              ) : (
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {prsNeedingAction.map(pr => (
                    <div key={pr.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300">PR</span>
                          <span className="font-mono font-bold text-white text-xs">{pr.prNumber}</span>
                          {renderPRStatusBadge(pr.status)}
                        </div>
                        <p className="text-[11px] text-slate-400 truncate mt-1">{pr.projectName} &bull; QAR {pr.totalEstimatedAmount.toFixed(2)}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewDoc({ type: 'pr', id: pr.id })}
                        className="px-3 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500 text-cyan-300 hover:text-slate-950 text-xs font-bold shrink-0 transition"
                      >
                        Review PR
                      </button>
                    </div>
                  ))}
                  {posPendingGM.map(po => (
                    <div key={po.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300">PO</span>
                          <span className="font-mono font-bold text-white text-xs">{po.poNumber}</span>
                          {renderPOStatusBadge(po)}
                        </div>
                        <p className="text-[11px] text-slate-400 truncate mt-1">
                          {po.vendorName} &bull; QAR {po.totalAmount.toFixed(2)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPreviewDoc({ type: 'po', id: po.id })}
                        className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500 text-amber-300 hover:text-slate-950 text-xs font-bold shrink-0 transition"
                      >
                        Inspect PO
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SEARCH & FILTER BAR FOR PRS / POS / VENDORS */}
      {activeSubTab !== 'overview' && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-slate-900 p-3.5 border border-slate-800 rounded-xl">
          <div className="relative w-full sm:w-96">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-500" />
            <input
              type="text"
              placeholder={
                activeSubTab === 'prs'
                  ? 'Search PR #, Requester, Project, Material...'
                  : activeSubTab === 'pos'
                    ? 'Search PO #, PR Ref #, Supplier, Project...'
                    : 'Search Vendor name, code, contact person, CR...'
              }
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-cyan-500/50"
            />
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <Filter className="w-4 h-4 text-slate-400" />
            {activeSubTab === 'prs' && (
              <select
                value={prStatusFilter}
                onChange={e => setPrStatusFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 text-xs text-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-cyan-500/50"
              >
                <option value="All">All PR Statuses</option>
                <option value="Draft">Draft</option>
                <option value="Pending Review">Pending Review</option>
                <option value="Pending Approval">Pending Approval</option>
                <option value="Approved for PO Issuance">Approved for PO Issuance</option>
                <option value="PO Issued">PO Issued</option>
                <option value="Rejected">Rejected</option>
              </select>
            )}
            {activeSubTab === 'pos' && (
              <>
                <select
                  value={poStatusFilter}
                  onChange={e => setPoStatusFilter(e.target.value)}
                  className="bg-slate-950 border border-slate-800 text-xs text-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-amber-500/50"
                >
                  <option value="All">All PO Statuses</option>
                  <option value="Pending GM Approval">Pending GM Approval</option>
                  <option value="Approved">Approved</option>
                  <option value="Draft">Draft</option>
                  <option value="Issued">Issued</option>
                  <option value="Delivered">Delivered</option>
                  <option value="Rejected">Rejected</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
                <button
                  type="button"
                  onClick={() => setShowResetPOConfirm(true)}
                  className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs rounded-lg border border-slate-700 flex items-center gap-1"
                  title="Reset Purchase Orders to standard samples"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden md:inline">Reset POs</span>
                </button>
              </>
            )}
            {activeSubTab === 'vendors' && (
              <select
                value={vendorCategoryFilter}
                onChange={e => setVendorCategoryFilter(e.target.value)}
                className="bg-slate-950 border border-slate-800 text-xs text-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:border-cyan-500/50"
              >
                <option value="All">All Categories</option>
                {availableVendorCategories.map(cat => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>
      )}

      {/* ====================================================================
       * TAB 2: PURCHASE REQUISITIONS (PR)
       * ================================================================== */}
      {activeSubTab === 'prs' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950 border-b border-slate-800 text-[11px] text-slate-400 uppercase tracking-wider">
                <tr>
                  <th className="p-3.5">PR Number</th>
                  <th className="p-3.5">Req. Date</th>
                  <th className="p-3.5">Requester &amp; Dept</th>
                  <th className="p-3.5">Project / Cost Center</th>
                  <th className="p-3.5 text-right">Est. Total (QAR)</th>
                  <th className="p-3.5">Status &amp; Linked PO</th>
                  <th className="p-3.5 text-center">Workflow &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredPRs.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-10 text-slate-500 text-xs">
                      No Purchase Requisitions match your filter. Click &ldquo;New Purchase Request&rdquo; to create one with live editable preview.
                    </td>
                  </tr>
                ) : (
                  filteredPRs.map(pr => {
                    const linkedPOObj = pr.linkedPoId
                      ? purchaseOrders.find(o => o.id === pr.linkedPoId)
                      : pr.linkedPoNumber
                        ? purchaseOrders.find(o => o.poNumber === pr.linkedPoNumber)
                        : undefined;

                    return (
                      <tr key={pr.id} className="hover:bg-slate-800/35 transition">
                        <td className="p-3.5 font-mono font-bold text-cyan-400 whitespace-nowrap">
                          <div>{pr.prNumber}</div>
                          <div className="text-[10px] font-sans text-slate-400 font-normal">
                            {pr.priorityStatus} &bull; {pr.items.length} items
                          </div>
                        </td>
                        <td className="p-3.5 text-slate-300 whitespace-nowrap">
                          <div>{pr.requestDate}</div>
                          {pr.targetDate && <div className="text-[10px] text-slate-500">Target: {pr.targetDate}</div>}
                        </td>
                        <td className="p-3.5">
                          <div className="font-semibold text-white">{pr.requesterName}</div>
                          <div className="text-[10px] text-slate-400">{pr.department}</div>
                        </td>
                        <td className="p-3.5">
                          <div className="font-medium text-slate-100 max-w-[230px] truncate" title={pr.projectName}>
                            {pr.projectName}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">{pr.projectCode || pr.costCenter || '—'}</div>
                        </td>
                        <td className="p-3.5 text-right font-mono font-bold text-emerald-400 whitespace-nowrap">
                          {(Number(pr.totalEstimatedAmount) || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="p-3.5 space-y-1">
                          <div>{renderPRStatusBadge(pr.status)}</div>
                          {pr.linkedPoNumber && (
                            <button
                              type="button"
                              onClick={() => linkedPOObj && setPreviewDoc({ type: 'po', id: linkedPOObj.id })}
                              className="inline-flex items-center gap-1 text-[10px] font-mono text-amber-300 hover:text-amber-200 underline"
                            >
                              <Link2 className="w-3 h-3" />
                              <span>{pr.linkedPoNumber}</span>
                            </button>
                          )}
                        </td>
                        <td className="p-3.5">
                          <div className="flex items-center justify-center flex-wrap gap-1.5">
                            {pr.status === 'Draft' && (
                              <button
                                type="button"
                                onClick={() => submitPurchaseRequestForReview(pr.id)}
                                className="px-2.5 py-1 bg-sky-500/15 hover:bg-sky-500 text-sky-300 hover:text-slate-950 font-bold rounded-lg text-[11px] flex items-center gap-1 transition"
                              >
                                <Send className="w-3 h-3" />
                                <span>Submit</span>
                              </button>
                            )}
                            {pr.status === 'Pending Review' && (
                              <button
                                type="button"
                                onClick={() => submitPurchaseRequestForApproval(pr.id)}
                                className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-slate-950 font-bold rounded-lg text-[11px] flex items-center gap-1 transition"
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Forward Approval</span>
                              </button>
                            )}
                            {(pr.status === 'Pending Approval' || pr.status === 'Pending Review') && canApprovePR && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => approvePurchaseRequest(pr.id)}
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-[11px] flex items-center gap-1 transition"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  <span>Approve PR</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPrRejectModal(pr);
                                    setDecisionComment('');
                                  }}
                                  className="px-2 py-1 bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white rounded-lg text-[11px] transition"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            {pr.status === 'Approved for PO Issuance' && (
                              <button
                                type="button"
                                onClick={() => handleOpenNewPO(undefined, pr)}
                                className="px-2.5 py-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-[11px] flex items-center gap-1 shadow-sm transition"
                              >
                                <ArrowRight className="w-3.5 h-3.5" />
                                <span>Issue PO from PR</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setPreviewDoc({ type: 'pr', id: pr.id })}
                              className="px-2.5 py-1 bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500 hover:text-slate-950 font-bold rounded-lg text-[11px] flex items-center gap-1 transition"
                              title="Preview, Print & Download PR PDF"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Preview / PDF</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEditPR(pr)}
                              className="px-2 py-1 bg-blue-500/15 text-blue-300 hover:bg-blue-600 hover:text-white font-semibold rounded-lg text-[11px] flex items-center gap-1 transition"
                              title="Edit PR in Live Document Sheet"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => deletePurchaseRequest(pr.id)}
                              className="p-1.5 hover:bg-red-500/10 text-slate-500 hover:text-red-400 rounded-md transition"
                              title="Delete PR"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
      )}

      {/* ====================================================================
       * TAB 3: PURCHASE ORDERS (LPO)
       * ================================================================== */}
      {activeSubTab === 'pos' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950 border-b border-slate-800 text-[11px] text-slate-400 uppercase tracking-wider">
                <tr>
                  <th className="p-3.5">PO Number</th>
                  <th className="p-3.5">PR Ref</th>
                  <th className="p-3.5">Order Date</th>
                  <th className="p-3.5">Supplier Name</th>
                  <th className="p-3.5">Project / Site</th>
                  <th className="p-3.5 text-right">Total (QAR)</th>
                  <th className="p-3.5">Status &amp; Approvals</th>
                  <th className="p-3.5 text-center">Workflow &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredPOs.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-10 text-slate-500 text-xs">
                      No Purchase Orders found. Click &ldquo;Prepare New PO&rdquo; or convert an approved Purchase Request.
                    </td>
                  </tr>
                ) : (
                  filteredPOs.map(po => {
                    const linkedPR = po.prReferenceId
                      ? purchaseRequests.find(r => r.id === po.prReferenceId)
                      : po.prReferenceNumber
                        ? purchaseRequests.find(r => r.prNumber === po.prReferenceNumber)
                        : undefined;

                    return (
                      <tr key={po.id} className="hover:bg-slate-800/35 transition">
                        <td className="p-3.5 font-mono font-bold text-amber-400 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span>{po.poNumber}</span>
                            {po.status === 'Approved' && <Award className="w-3.5 h-3.5 text-emerald-400" />}
                          </div>
                        </td>
                        <td className="p-3.5 font-mono text-[11px]">
                          {po.prReferenceNumber ? (
                            <button
                              type="button"
                              onClick={() => linkedPR && setPreviewDoc({ type: 'pr', id: linkedPR.id })}
                              className="text-cyan-300 hover:text-cyan-200 underline"
                            >
                              {po.prReferenceNumber}
                            </button>
                          ) : (
                            <span className="text-slate-500">Direct PO</span>
                          )}
                        </td>
                        <td className="p-3.5 text-slate-300 whitespace-nowrap">{po.date}</td>
                        <td className="p-3.5">
                          <div className="font-semibold text-white">{po.vendorName}</div>
                          {po.vendorCR && <div className="text-[10px] font-mono text-slate-500">CR: {po.vendorCR}</div>}
                        </td>
                        <td className="p-3.5">
                          <div className="font-medium text-slate-100 max-w-[220px] truncate" title={po.project}>
                            {po.project}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate max-w-[220px]">
                            {po.deliverySite || po.deliveryLocation}
                          </div>
                        </td>
                        <td className="p-3.5 text-right font-mono font-bold text-emerald-400 whitespace-nowrap">
                          {Number(po.totalAmount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </td>
                        <td className="p-3.5">
                          {renderPOStatusBadge(po)}
                          {po.approvedBy && (
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              By: <span className="text-slate-200">{po.approvedBy}</span>
                            </div>
                          )}
                        </td>
                        <td className="p-3.5">
                          <div className="flex items-center justify-center flex-wrap gap-1.5">
                            {po.status === 'Pending GM Approval' && canUserApprovePO(po) && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleQuickApprovePO(po)}
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-[11px] flex items-center gap-1 transition"
                                >
                                  <ShieldCheck className="w-3.5 h-3.5" />
                                  <span>Approve (GM)</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPoDecisionModal({ po, action: 'reject' });
                                    setDecisionComment('');
                                  }}
                                  className="px-2 py-1 bg-rose-500/15 hover:bg-rose-600 text-rose-300 hover:text-white rounded-lg text-[11px] transition"
                                >
                                  Reject
                                </button>
                              </>
                            )}

                            {(po.status === 'Draft' || po.status === 'Issued') && (
                              <button
                                type="button"
                                onClick={() => submitPurchaseOrderForApproval(po.id)}
                                className="px-2.5 py-1 bg-amber-500/20 hover:bg-amber-500 text-amber-300 hover:text-slate-950 font-bold rounded-lg text-[11px] flex items-center gap-1 transition"
                              >
                                <Send className="w-3 h-3" />
                                <span>Send to GM</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setPreviewDoc({ type: 'po', id: po.id })}
                              className="px-2.5 py-1 bg-amber-500/15 text-amber-300 hover:bg-amber-500 hover:text-slate-950 font-bold rounded-lg text-[11px] flex items-center gap-1 transition"
                              title="View Official Purchase Order, Print & Download PDF"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>View / PDF</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleOpenEditPO(po)}
                              className="px-2 py-1 bg-blue-500/15 text-blue-300 hover:bg-blue-600 hover:text-white font-semibold rounded-lg text-[11px] flex items-center gap-1 transition"
                              title="Edit PO in Live Document Sheet"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>

                            <select
                              value={po.status || 'Draft'}
                              onChange={e => updatePurchaseOrderStatus(po.id, e.target.value as PurchaseOrder['status'])}
                              className="bg-slate-950 text-[10px] border border-slate-800 text-slate-300 rounded px-1.5 py-1 focus:outline-none"
                            >
                              <option value="Pending GM Approval">Pending GM</option>
                              <option value="Approved">Approved</option>
                              <option value="Draft">Draft</option>
                              <option value="Issued">Issued</option>
                              <option value="Delivered">Delivered</option>
                              <option value="Rejected">Rejected</option>
                              <option value="Cancelled">Cancelled</option>
                            </select>

                            <button
                              type="button"
                              onClick={() => deletePurchaseOrder(po.id)}
                              className="p-1.5 hover:bg-red-500/10 text-slate-500 hover:text-red-400 rounded-md transition"
                              title="Delete PO"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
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
      )}

      {/* ====================================================================
       * TAB 4: VENDOR DIRECTORY
       * ================================================================== */}
      {activeSubTab === 'vendors' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredVendors.length === 0 ? (
            <div className="col-span-full bg-slate-900 border border-slate-800 rounded-xl p-8 text-center text-slate-500">
              No vendors found matching your filter criteria. Click &ldquo;Register Vendor&rdquo; to add one.
            </div>
          ) : (
            filteredVendors.map(v => {
              const vendorPOs = getVendorPOs(v);
              const vendorSpend = vendorPOs
                .filter(p => p.status === 'Approved' || p.status === 'Delivered' || p.status === 'Issued')
                .reduce((s, p) => s + p.totalAmount, 0);

              return (
                <div
                  key={v.id}
                  className="bg-slate-900 border border-slate-800 rounded-xl p-5 hover:border-slate-700 transition space-y-4 shadow-sm flex flex-col justify-between"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between">
                      <div>
                        <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                          <span className="px-2 py-0.5 text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded">
                            {v.code}
                          </span>
                          <span className="px-2 py-0.5 text-[10px] bg-slate-800 text-slate-300 rounded border border-slate-700">
                            {v.category}
                          </span>
                          <span className={`px-2 py-0.5 text-[10px] font-semibold rounded border ${
                            (v.status || 'Active') === 'Active'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : (v.status === 'Blacklisted' ? 'bg-rose-500/15 text-rose-300 border-rose-500/30' : 'bg-amber-500/15 text-amber-300 border-amber-500/30')
                          }`}>
                            {v.status || 'Active'}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-white mt-1.5">{v.name}</h3>
                      </div>
                      <div className="flex items-center space-x-1 text-amber-400">
                        <Star className="w-3.5 h-3.5 fill-amber-400" />
                        <span className="text-xs font-bold font-mono">{v.rating || 5}.0</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs text-slate-300 bg-slate-950/60 p-3 rounded-lg border border-slate-800/80">
                      <div>
                        <span className="text-[10px] text-slate-500 uppercase block">Contact Person</span>
                        <span className="font-medium text-slate-200">{v.contactPerson || '—'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 uppercase block">CR Number</span>
                        <span className="font-mono text-amber-400 font-semibold">{v.crNumber || '—'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 uppercase block">Phone</span>
                        <span className="font-mono text-slate-300">{v.phone || '—'}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 uppercase block">Payment Terms</span>
                        <span className="text-emerald-400 font-medium">{v.paymentTerms || '30 Days Net'}</span>
                      </div>
                      {(v.iban || vendorProfileMap.get(v.id)?.iban) && (
                        <div className="col-span-2">
                          <span className="text-[10px] text-slate-500 uppercase block">Bank / IBAN</span>
                          <span className="font-mono text-[11px] text-cyan-300">
                            {(v.bankName || vendorProfileMap.get(v.id)?.bankName || '') ? `${v.bankName || vendorProfileMap.get(v.id)?.bankName} · ` : ''}
                            {v.iban || vendorProfileMap.get(v.id)?.iban}
                          </span>
                        </div>
                      )}
                    </div>

                    {v.email && (
                      <div className="text-xs text-slate-400 flex items-center space-x-1.5 truncate">
                        <Mail className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span className="truncate font-mono text-[11px]">{v.email}</span>
                      </div>
                    )}

                    {v.address && (
                      <div className="text-xs text-slate-400 flex items-center space-x-1.5 truncate">
                        <MapPin className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span className="truncate text-[11px]">{v.address}</span>
                      </div>
                    )}

                    <div className="pt-2 border-t border-slate-800/80 grid grid-cols-3 gap-2 text-xs">
                      <div>
                        <span className="text-slate-500 text-[10px] block uppercase">POs / Spend</span>
                        <span className="font-bold text-white font-mono">{vendorPOs.length} · {formatQAR(vendorSpend)}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 text-[10px] block uppercase">AP Open Payable</span>
                        <span className="font-bold text-amber-300 font-mono">
                          {formatQAR(vendorAgeingMap.get(v.id)?.netPayableQAR || 0)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-slate-500 text-[10px] block uppercase">Docs / 90+</span>
                        <span className="font-mono text-slate-200">
                          {(v.documents || []).length} doc ·{' '}
                          <span className={(vendorAgeingMap.get(v.id)?.d90Plus || 0) > 0 ? 'text-rose-400 font-bold' : 'text-emerald-400'}>
                            {formatQAR(vendorAgeingMap.get(v.id)?.d90Plus || 0)}
                          </span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800/60">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setStatementVendor(v)}
                        className="px-3 py-1.5 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-xs font-semibold rounded-lg transition flex items-center space-x-1"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Statement &amp; Ageing</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedVendorDetail(v)}
                        className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold rounded-lg transition flex items-center space-x-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>POs</span>
                      </button>
                    </div>

                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={() => handleOpenNewPO(v.id)}
                        className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold rounded-lg transition flex items-center space-x-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Create PO</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleOpenVendorModal(v)}
                        className="p-1.5 text-slate-400 hover:text-white rounded hover:bg-slate-800 transition"
                        title="Edit Vendor"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteVendor(v.id)}
                        className="p-1.5 text-slate-500 hover:text-red-400 rounded hover:bg-slate-800 transition"
                        title="Delete Vendor"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* ====================================================================
       * SPLIT-PANE LIVE EDITABLE PR CREATOR / EDITOR MODAL
       * ================================================================== */}
      {prEditorState && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-md z-50 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-[1560px] w-full h-[94vh] flex flex-col overflow-hidden shadow-2xl">
            {/* Modal Header Toolbar */}
            <div className="px-4 sm:px-6 py-3 border-b border-slate-800 bg-slate-950/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-cyan-500/15 border border-cyan-500/30">
                  <ClipboardList className="w-4 h-4 text-cyan-400" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm sm:text-base font-bold text-white">
                      {prEditorState.mode === 'create' ? 'Create Purchase Requisition' : 'Edit Purchase Requisition'} —{' '}
                      <span className="font-mono text-cyan-400">{prEditorState.pr.prNumber}</span>
                    </h3>
                    <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      Live Editable A4 Document
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Edit fields in the left panel or click directly inside any field or line item on the official PR sheet on the right.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleLoadSamplePR}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Load Sample (PR-103)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintPR(prEditorState.pr)}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print PR</span>
                </button>
                <button
                  type="button"
                  disabled={isDownloadingPdf}
                  onClick={() => handleDownloadPRPdf(prEditorState.pr)}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isDownloadingPdf ? 'Generating...' : 'PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSavePR()}
                  className="px-3.5 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold rounded-lg text-xs shadow"
                >
                  Save PR
                </button>
                {prEditorState.pr.status === 'Draft' && (
                  <button
                    type="button"
                    onClick={() => handleSavePR('Pending Approval')}
                    className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-xs"
                  >
                    Save &amp; Submit for Approval
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setPrEditorState(null)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 text-sm"
                >
                  ✕
                </button>
              </div>
            </div>
            {prError && (
              <div className="mx-4 mt-3 px-3.5 py-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-medium shrink-0">
                {prError}
              </div>
            )}

            {/* Split Content */}
            <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
              {/* Left Form Controls */}
              {showSideForm && (
              <div className="w-full lg:w-[390px] xl:w-[420px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 overflow-y-auto p-4 space-y-4 text-xs bg-slate-900">
                <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800 space-y-3">
                  <h4 className="font-bold text-cyan-400 uppercase text-[11px]">Requisition Reference &amp; Workflow</h4>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-slate-400 mb-1">PR Number</label>
                      <input
                        type="text"
                        value={prEditorState.pr.prNumber}
                        onChange={e =>
                          setPrEditorState({ ...prEditorState, pr: { ...prEditorState.pr, prNumber: e.target.value } })
                        }
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-cyan-300 font-mono font-bold focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Request Date</label>
                      <input
                        type="text"
                        value={prEditorState.pr.requestDate}
                        onChange={e =>
                          setPrEditorState({ ...prEditorState, pr: { ...prEditorState.pr, requestDate: e.target.value } })
                        }
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white font-mono focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Priority Status</label>
                      <select
                        value={prEditorState.pr.priorityStatus}
                        onChange={e =>
                          setPrEditorState({
                            ...prEditorState,
                            pr: { ...prEditorState.pr, priorityStatus: e.target.value }
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white focus:outline-none"
                      >
                        <option value="Standard Routine">Standard Routine</option>
                        <option value="Urgent">Urgent</option>
                        <option value="Critical / Emergency">Critical / Emergency</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Target Delivery Date</label>
                      <input
                        type="text"
                        value={prEditorState.pr.targetDate || ''}
                        onChange={e =>
                          setPrEditorState({ ...prEditorState, pr: { ...prEditorState.pr, targetDate: e.target.value } })
                        }
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white font-mono focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Approval Status</label>
                    <select
                      value={prEditorState.pr.status}
                      onChange={e => {
                        const st = e.target.value as PurchaseRequest['status'];
                        setPrEditorState({
                          ...prEditorState,
                          pr: { ...prEditorState.pr, status: st, approvalStatusLabel: st }
                        });
                      }}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white focus:outline-none"
                    >
                      <option value="Draft">Draft</option>
                      <option value="Pending Review">Pending Review</option>
                      <option value="Pending Approval">Pending Approval</option>
                      <option value="Approved for PO Issuance">Approved for PO Issuance</option>
                      <option value="PO Issued">PO Issued</option>
                    </select>
                  </div>
                </div>

                <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800 space-y-3">
                  <h4 className="font-bold text-cyan-400 uppercase text-[11px]">Requester &amp; Project Details</h4>
                  <div>
                    <label className="block text-slate-400 mb-1">Requester Name (Pick Staff or Type)</label>
                    <input
                      type="text"
                      list="pr-staff-options"
                      value={prEditorState.pr.requesterName}
                      onChange={e =>
                        setPrEditorState({ ...prEditorState, pr: { ...prEditorState.pr, requesterName: e.target.value } })
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white focus:outline-none"
                    />
                    <datalist id="pr-staff-options">
                      {employees.map(emp => (
                        <option key={emp.id} value={emp.name} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Department</label>
                    <input
                      type="text"
                      list="pr-dept-options"
                      value={prEditorState.pr.department}
                      onChange={e =>
                        setPrEditorState({ ...prEditorState, pr: { ...prEditorState.pr, department: e.target.value } })
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white focus:outline-none"
                    />
                    <datalist id="pr-dept-options">
                      {departments.map(d => (
                        <option key={d.id} value={d.name} />
                      ))}
                    </datalist>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-slate-400">Project Reference</label>
                      <button
                        type="button"
                        onClick={() => setShowQuickProjModal(true)}
                        className="text-[10px] text-cyan-400 hover:text-cyan-300 font-bold"
                      >
                        + Add Project
                      </button>
                    </div>
                    <input
                      type="text"
                      list="pr-project-options"
                      value={prEditorState.pr.projectName}
                      onChange={e =>
                        setPrEditorState({ ...prEditorState, pr: { ...prEditorState.pr, projectName: e.target.value } })
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white focus:outline-none"
                    />
                    <datalist id="pr-project-options">
                      {projects.map(p => (
                        <option key={p.id} value={p.name} />
                      ))}
                    </datalist>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-slate-400 mb-1">Project Code</label>
                      <input
                        type="text"
                        value={prEditorState.pr.projectCode || ''}
                        onChange={e =>
                          setPrEditorState({ ...prEditorState, pr: { ...prEditorState.pr, projectCode: e.target.value } })
                        }
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white font-mono focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Flow / Category</label>
                      <input
                        type="text"
                        value={prEditorState.pr.flowCategory}
                        onChange={e =>
                          setPrEditorState({
                            ...prEditorState,
                            pr: { ...prEditorState.pr, flowCategory: e.target.value }
                          })
                        }
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Warehouse / Site Location</label>
                    <input
                      type="text"
                      value={prEditorState.pr.siteWarehouse || ''}
                      onChange={e =>
                        setPrEditorState({
                          ...prEditorState,
                          pr: { ...prEditorState.pr, siteWarehouse: e.target.value }
                        })
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Requisition Title / Subject</label>
                    <input
                      type="text"
                      value={prEditorState.pr.titleSubject || ''}
                      onChange={e =>
                        setPrEditorState({ ...prEditorState, pr: { ...prEditorState.pr, titleSubject: e.target.value } })
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1">Sub-Category</label>
                    <input
                      type="text"
                      value={prEditorState.pr.subCategory || ''}
                      onChange={e =>
                        setPrEditorState({ ...prEditorState, pr: { ...prEditorState.pr, subCategory: e.target.value } })
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-bold text-cyan-400 uppercase text-[11px]">Justification &amp; Sign-Off</h4>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={prEditorState.pr.showSignatures !== false}
                          onChange={e =>
                            setPrEditorState({
                              ...prEditorState,
                              pr: { ...prEditorState.pr, showSignatures: e.target.checked }
                            })
                          }
                          className="rounded bg-slate-800 border-slate-700 text-cyan-500"
                        />
                        <span className="text-[11px]">Signatures</span>
                      </label>
                      <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={prEditorState.pr.showSeal !== false}
                          onChange={e =>
                            setPrEditorState({
                              ...prEditorState,
                              pr: { ...prEditorState.pr, showSeal: e.target.checked }
                            })
                          }
                          className="rounded bg-slate-800 border-slate-700 text-cyan-500"
                        />
                        <span className="text-[11px]">Seal</span>
                      </label>
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    value={prEditorState.pr.justificationScope || ''}
                    onChange={e =>
                      setPrEditorState({ ...prEditorState, pr: { ...prEditorState.pr, justificationScope: e.target.value } })
                    }
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white focus:outline-none"
                  />
                  <div className="flex items-center justify-between pt-1 text-emerald-400 font-mono font-bold">
                    <span>Estimated Total:</span>
                    <span>
                      QAR{' '}
                      {(prEditorState.pr.items || [])
                        .reduce((s, it) => s + (Number(it.estTotal) || Number(it.quantity) * Number(it.estRate) || 0), 0)
                        .toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              </div>
              )}

              {/* Right Live Editable Official PR Document Preview */}
              <div className="flex-1 overflow-auto bg-slate-950 p-4 sm:p-6 flex flex-col items-center">
                <div className="w-full max-w-[210mm] flex flex-wrap items-center justify-between gap-2 mb-3 text-xs text-slate-300">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowSideForm(v => !v)}
                      className="px-2 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-[11px] font-semibold text-slate-200 flex items-center gap-1"
                      title={showSideForm ? 'Focus full actual PR sheet' : 'Show side quick-entry form'}
                    >
                      {showSideForm ? <PanelLeftClose className="w-3.5 h-3.5 text-cyan-400" /> : <PanelLeftOpen className="w-3.5 h-3.5 text-cyan-400" />}
                      <span>{showSideForm ? 'Full Sheet' : 'Side Form'}</span>
                    </button>
                    <label className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prEditorState.pr.showSignatures !== false}
                        onChange={e =>
                          setPrEditorState({
                            ...prEditorState,
                            pr: { ...prEditorState.pr, showSignatures: e.target.checked }
                          })
                        }
                        className="rounded bg-slate-800 border-slate-700 text-cyan-500"
                      />
                      <span>Signatures</span>
                    </label>
                    <label className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prEditorState.pr.showSeal !== false}
                        onChange={e =>
                          setPrEditorState({
                            ...prEditorState,
                            pr: { ...prEditorState.pr, showSeal: e.target.checked }
                          })
                        }
                        className="rounded bg-slate-800 border-slate-700 text-cyan-500"
                      />
                      <span>Official Seal</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setPrEditorState({
                          ...prEditorState,
                          pr: {
                            ...prEditorState.pr,
                            prepSigX: undefined,
                            prepSigY: undefined,
                            prepSigW: undefined,
                            prepSigH: undefined,
                            apprSigX: undefined,
                            apprSigY: undefined,
                            apprSigW: undefined,
                            apprSigH: undefined,
                            sealX: undefined,
                            sealY: undefined,
                            sealW: undefined,
                            sealH: undefined
                          }
                        })
                      }
                      className="px-2 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-[11px] text-slate-300 flex items-center gap-1"
                      title="Reset signature & seal positions to default"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Stamps</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1">
                    <button
                      type="button"
                      onClick={() => setDocZoom(z => Math.max(0.6, Number((z - 0.1).toFixed(2))))}
                      className="p-0.5 hover:text-white"
                      title="Zoom Out"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono text-[11px] w-11 text-center">{Math.round(docZoom * 100)}%</span>
                    <button
                      type="button"
                      onClick={() => setDocZoom(z => Math.min(1.15, Number((z + 0.1).toFixed(2))))}
                      className="p-0.5 hover:text-white"
                      title="Zoom In"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="w-full max-w-[210mm] text-[10.5px] text-cyan-300/90 mb-2">
                  Click any field or line item to edit directly on the PR sheet · Click any signature or seal at the bottom to drag &amp; resize behind text.
                </div>

                <div
                  style={{
                    transform: `scale(${docZoom})`,
                    transformOrigin: 'top center',
                    marginBottom: `${(docZoom - 1) * 296}mm`
                  }}
                >
                  <PurchaseRequestDocumentSheet
                    pr={prEditorState.pr}
                    company={company}
                    editable={true}
                    projects={projects}
                    employees={employees}
                    departments={departments}
                    onChange={updated =>
                      setPrEditorState(prev => (prev ? { ...prev, pr: updated } : null))
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
       * SPLIT-PANE LIVE EDITABLE PO CREATOR / EDITOR MODAL
       * ================================================================== */}
      {poEditorState && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-md z-50 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-[1560px] w-full h-[94vh] flex flex-col overflow-hidden shadow-2xl">
            {/* Modal Header Toolbar */}
            <div className="px-4 sm:px-6 py-3 border-b border-slate-800 bg-slate-950/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-amber-500/15 border border-amber-500/30">
                  <FileText className="w-4 h-4 text-amber-400" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm sm:text-base font-bold text-white">
                      {poEditorState.mode === 'create' ? 'Prepare Official Purchase Order' : 'Edit Purchase Order'} —{' '}
                      <span className="font-mono text-amber-400">{poEditorState.po.poNumber}</span>
                    </h3>
                    <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      Live Editable A4 Document
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Link an approved PR, select a supplier, or click directly inside any field/line item on the official PO preview sheet.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleLoadSamplePO}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Load Sample (PO-1186)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handlePrintPO(poEditorState.po)}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print PO</span>
                </button>
                <button
                  type="button"
                  disabled={isDownloadingPdf}
                  onClick={() => handleDownloadPOPdf(poEditorState.po)}
                  className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 rounded-lg text-xs font-semibold flex items-center gap-1 disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isDownloadingPdf ? 'Generating...' : 'PDF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSavePO()}
                  className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs shadow"
                >
                  Save Purchase Order
                </button>
                <button
                  type="button"
                  onClick={() => setPoEditorState(null)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 text-sm"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Split Content */}
            <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
              {/* Left Form Controls */}
              {showSideForm && (
              <div className="w-full lg:w-[390px] xl:w-[420px] shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800 overflow-y-auto p-4 space-y-4 text-xs bg-slate-900">
                {/* AI OCR Upload */}
                <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <FileCheck className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="font-bold text-amber-300 text-[11px]">Auto-Fill from Quotation / Invoice</span>
                    </div>
                    <label className="cursor-pointer bg-amber-500 hover:bg-amber-400 text-slate-950 px-2.5 py-1 rounded-lg font-bold text-[11px] flex items-center gap-1 shrink-0">
                      <Upload className="w-3 h-3" />
                      <span>{isExtractingPO ? 'Reading...' : 'Upload PDF/Img'}</span>
                      <input type="file" accept="image/*,.pdf" onChange={handleAutoExtractPO} className="hidden" />
                    </label>
                  </div>
                  {poExtractMessage && (
                    <p className="text-[10.5px] font-mono text-emerald-300 bg-slate-950/60 p-1.5 rounded">{poExtractMessage}</p>
                  )}
                </div>

                {/* Link Approved PR */}
                <div className="bg-slate-950/70 p-3.5 rounded-xl border border-cyan-500/25 space-y-2">
                  <label className="block text-cyan-300 font-bold uppercase text-[11px]">
                    1. Link Purchase Requisition (PR → PO)
                  </label>
                  <select
                    value={poEditorState.linkedPrId || poEditorState.po.prReferenceId || ''}
                    onChange={e => handleApplyPRToPOEditor(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white focus:outline-none"
                  >
                    <option value="">-- Direct PO (No Linked PR) --</option>
                    {purchaseRequests.map(pr => (
                      <option key={pr.id} value={pr.id}>
                        {pr.prNumber} ({pr.status}) — {pr.projectName}
                      </option>
                    ))}
                  </select>
                </div>

                {/* PO Ref & Workflow */}
                <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
                  <h4 className="font-bold text-amber-400 uppercase text-[11px]">2. PO Reference &amp; Routing</h4>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-slate-400 mb-1">PO Reference</label>
                      <input
                        type="text"
                        value={poEditorState.po.poNumber}
                        onChange={e =>
                          setPoEditorState({ ...poEditorState, po: { ...poEditorState.po, poNumber: e.target.value } })
                        }
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-amber-300 font-mono font-bold focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Order Date</label>
                      <input
                        type="text"
                        value={poEditorState.po.date}
                        onChange={e =>
                          setPoEditorState({ ...poEditorState, po: { ...poEditorState.po, date: e.target.value } })
                        }
                        className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white font-mono focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Workflow Status</label>
                    <select
                      value={poEditorState.po.status}
                      onChange={e => {
                        const nextStatus = e.target.value as PurchaseOrder['status'];
                        setPoEditorState({
                          ...poEditorState,
                          po: {
                            ...poEditorState.po,
                            status: nextStatus,
                            showApprovedSignature: nextStatus === 'Approved' ? true : poEditorState.po.showApprovedSignature
                          }
                        });
                      }}
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white focus:outline-none"
                    >
                      <option value="Pending GM Approval">Send to GM for Approval</option>
                      <option value="Approved">Approved (Attach GM Sign &amp; Seal)</option>
                      <option value="Draft">Save as Draft</option>
                      <option value="Issued">Issued to Supplier</option>
                      <option value="Delivered">Delivered</option>
                    </select>
                  </div>
                </div>

                {/* Vendor Picker */}
                <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-amber-400 uppercase text-[11px]">3. Supplier / Vendor</h4>
                    <button
                      type="button"
                      onClick={() => handleOpenVendorModal()}
                      className="text-[10px] text-amber-300 hover:underline"
                    >
                      + New Vendor
                    </button>
                  </div>
                  <select
                    value={poEditorState.po.vendorId || ''}
                    onChange={e => handleVendorChangeInPOEditor(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white focus:outline-none"
                  >
                    <option value="">-- Select Registered Vendor --</option>
                    {vendors.map(v => (
                      <option key={v.id} value={v.id}>
                        {v.name} (CR: {v.crNumber || 'N/A'})
                      </option>
                    ))}
                    <option value="custom">+ Custom / One-Time Vendor</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Supplier Company Name *"
                    value={poEditorState.po.vendorName}
                    onChange={e =>
                      setPoEditorState({ ...poEditorState, po: { ...poEditorState.po, vendorName: e.target.value } })
                    }
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white font-semibold focus:outline-none"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="C.R. No."
                      value={poEditorState.po.vendorCR || ''}
                      onChange={e =>
                        setPoEditorState({ ...poEditorState, po: { ...poEditorState.po, vendorCR: e.target.value } })
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white font-mono focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Tax Card"
                      value={poEditorState.po.vendorTaxCard || ''}
                      onChange={e =>
                        setPoEditorState({ ...poEditorState, po: { ...poEditorState.po, vendorTaxCard: e.target.value } })
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white font-mono focus:outline-none"
                    />
                  </div>
                </div>

                {/* Delivery, Commercial & Project */}
                <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-amber-400 uppercase text-[11px]">4. Delivery &amp; Project Controls</h4>
                    <button
                      type="button"
                      onClick={() => setShowQuickProjModal(true)}
                      className="text-[10px] text-amber-300 hover:underline"
                    >
                      + Add Project
                    </button>
                  </div>
                  <input
                    type="text"
                    list="po-project-list"
                    placeholder="Project Code & Name"
                    value={poEditorState.po.project}
                    onChange={e =>
                      setPoEditorState({ ...poEditorState, po: { ...poEditorState.po, project: e.target.value } })
                    }
                    className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white focus:outline-none"
                  />
                  <datalist id="po-project-list">
                    {projects.map(p => (
                      <option key={p.id} value={p.name} />
                    ))}
                  </datalist>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Delivery Site"
                      value={poEditorState.po.deliverySite || poEditorState.po.deliveryLocation || ''}
                      onChange={e =>
                        setPoEditorState({
                          ...poEditorState,
                          po: { ...poEditorState.po, deliverySite: e.target.value, deliveryLocation: e.target.value }
                        })
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Delivery Date"
                      value={poEditorState.po.deliveryDate || ''}
                      onChange={e =>
                        setPoEditorState({ ...poEditorState, po: { ...poEditorState.po, deliveryDate: e.target.value } })
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white font-mono focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Quotation Ref"
                      value={poEditorState.po.quotationRef || ''}
                      onChange={e =>
                        setPoEditorState({ ...poEditorState, po: { ...poEditorState.po, quotationRef: e.target.value } })
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white font-mono focus:outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Cost Center"
                      value={poEditorState.po.costCenter || ''}
                      onChange={e =>
                        setPoEditorState({ ...poEditorState, po: { ...poEditorState.po, costCenter: e.target.value } })
                      }
                      className="w-full bg-slate-900 border border-slate-800 rounded-lg p-2 text-white font-mono focus:outline-none"
                    />
                  </div>
                </div>

                {/* Signatures & Seal */}
                <div className="bg-slate-950/70 p-3.5 rounded-xl border border-slate-800 space-y-2.5">
                  <h4 className="font-bold text-amber-400 uppercase text-[11px]">5. Stamps &amp; Signatories</h4>
                  <div className="space-y-1.5 text-slate-200">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={poEditorState.po.showPreparedSignature !== false}
                        onChange={e =>
                          setPoEditorState({
                            ...poEditorState,
                            po: { ...poEditorState.po, showPreparedSignature: e.target.checked }
                          })
                        }
                        className="rounded bg-slate-800 border-slate-700 text-amber-500"
                      />
                      <span>Include Prepared By Signature</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={
                          poEditorState.po.showApprovedSignature ??
                          (poEditorState.po.status === 'Approved' || poEditorState.po.status === 'Issued')
                        }
                        onChange={e =>
                          setPoEditorState({
                            ...poEditorState,
                            po: { ...poEditorState.po, showApprovedSignature: e.target.checked }
                          })
                        }
                        className="rounded bg-slate-800 border-slate-700 text-amber-500"
                      />
                      <span>Include GM Approval Signature</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={poEditorState.po.showSeal !== false}
                        onChange={e =>
                          setPoEditorState({
                            ...poEditorState,
                            po: { ...poEditorState.po, showSeal: e.target.checked }
                          })
                        }
                        className="rounded bg-slate-800 border-slate-700 text-amber-500"
                      />
                      <span>Include Official {getCompanyShortName(company?.name)} Round Seal</span>
                    </label>
                  </div>
                  <div className="pt-1 border-t border-slate-800 flex items-center justify-between font-mono font-bold text-emerald-400">
                    <span>PO Grand Total:</span>
                    <span>
                      QAR{' '}
                      {(poEditorState.po.items || [])
                        .reduce((s, it) => s + (Number(it.totalPrice) || Number(it.quantity) * Number(it.unitPrice) || 0), 0)
                        .toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              </div>
              )}

              {/* Right Live Editable Official PO Document Preview */}
              <div className="flex-1 overflow-auto bg-slate-950 p-4 sm:p-6 flex flex-col items-center">
                <div className="w-full max-w-[210mm] flex flex-wrap items-center justify-between gap-2 mb-2 text-xs text-slate-300">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowSideForm(v => !v)}
                      className="px-2 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-[11px] font-semibold text-slate-200 flex items-center gap-1"
                      title={showSideForm ? 'Focus full actual PO sheet' : 'Show side quick-entry form'}
                    >
                      {showSideForm ? <PanelLeftClose className="w-3.5 h-3.5 text-amber-400" /> : <PanelLeftOpen className="w-3.5 h-3.5 text-amber-400" />}
                      <span>{showSideForm ? 'Full Sheet' : 'Side Form'}</span>
                    </button>
                    <label className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={poEditorState.po.showPreparedSignature !== false}
                        onChange={e =>
                          setPoEditorState({
                            ...poEditorState,
                            po: { ...poEditorState.po, showPreparedSignature: e.target.checked }
                          })
                        }
                        className="rounded bg-slate-800 border-slate-700 text-amber-500"
                      />
                      <span>Prep Sign</span>
                    </label>
                    <label className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={
                          poEditorState.po.showApprovedSignature ??
                          (poEditorState.po.status === 'Approved' || poEditorState.po.status === 'Issued')
                        }
                        onChange={e =>
                          setPoEditorState({
                            ...poEditorState,
                            po: { ...poEditorState.po, showApprovedSignature: e.target.checked }
                          })
                        }
                        className="rounded bg-slate-800 border-slate-700 text-amber-500"
                      />
                      <span>GM Sign</span>
                    </label>
                    <label className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[11px] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={poEditorState.po.showSeal !== false}
                        onChange={e =>
                          setPoEditorState({
                            ...poEditorState,
                            po: { ...poEditorState.po, showSeal: e.target.checked }
                          })
                        }
                        className="rounded bg-slate-800 border-slate-700 text-amber-500"
                      />
                      <span>Seal</span>
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setPoEditorState({
                          ...poEditorState,
                          po: {
                            ...poEditorState.po,
                            prepSigX: undefined,
                            prepSigY: undefined,
                            prepSigW: undefined,
                            prepSigH: undefined,
                            apprSigX: undefined,
                            apprSigY: undefined,
                            apprSigW: undefined,
                            apprSigH: undefined,
                            sealX: undefined,
                            sealY: undefined,
                            sealW: undefined,
                            sealH: undefined
                          }
                        })
                      }
                      className="px-2 py-1 bg-slate-900 hover:bg-slate-800 border border-slate-800 rounded-lg text-[11px] text-slate-300 flex items-center gap-1"
                      title="Reset signature & seal positions to default"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset Stamps</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1">
                    <button
                      type="button"
                      onClick={() => setDocZoom(z => Math.max(0.6, Number((z - 0.1).toFixed(2))))}
                      className="p-0.5 hover:text-white"
                      title="Zoom Out"
                    >
                      <ZoomOut className="w-3.5 h-3.5" />
                    </button>
                    <span className="font-mono text-[11px] w-11 text-center">{Math.round(docZoom * 100)}%</span>
                    <button
                      type="button"
                      onClick={() => setDocZoom(z => Math.min(1.15, Number((z + 0.1).toFixed(2))))}
                      className="p-0.5 hover:text-white"
                      title="Zoom In"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="w-full max-w-[210mm] text-[10.5px] text-amber-300/90 mb-2">
                  Click inside any dashed field or table row to edit directly on the official Purchase Order · Click any signature or seal at the bottom to drag &amp; resize behind text.
                </div>

                <div
                  style={{
                    transform: `scale(${docZoom})`,
                    transformOrigin: 'top center',
                    marginBottom: `${(docZoom - 1) * 296}mm`
                  }}
                >
                  <PurchaseOrderDocumentSheet
                    po={poEditorState.po}
                    company={company}
                    editable={true}
                    vendors={vendors}
                    projects={projects}
                    onChange={updated =>
                      setPoEditorState(prev => (prev ? { ...prev, po: updated } : null))
                    }
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
       * OFFICIAL DOCUMENT PREVIEW MODAL (VIEW / APPROVE / PRINT / PDF)
       * ================================================================== */}
      {previewDoc && (previewPR || previewPO) && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-md z-50 flex items-center justify-center p-2 sm:p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-[1100px] w-full max-h-[95vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 border-b border-slate-800 bg-slate-950/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div>
                <h3 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                  <Printer className={`w-4 h-4 ${previewPR ? 'text-cyan-400' : 'text-amber-400'}`} />
                  <span>
                    {previewPR
                      ? `Official Purchase Requisition — ${previewPR.prNumber}`
                      : `Official Purchase Order — ${previewPO?.poNumber}`}
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400">Single-page A4 corporate document preview matching print &amp; PDF output.</p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {previewPR && (
                  <>
                    {(previewPR.status === 'Pending Approval' || previewPR.status === 'Pending Review') && canApprovePR && (
                      <button
                        type="button"
                        onClick={() => approvePurchaseRequest(previewPR.id)}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg flex items-center gap-1"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Approve PR</span>
                      </button>
                    )}
                    {previewPR.status === 'Approved for PO Issuance' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewDoc(null);
                          handleOpenNewPO(undefined, previewPR);
                        }}
                        className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1"
                      >
                        <ArrowRight className="w-3.5 h-3.5" />
                        <span>Issue PO from PR</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewDoc(null);
                        handleOpenEditPR(previewPR);
                      }}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs rounded-lg flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit Live</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePrintPR(previewPR)}
                      className="px-3 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print PR</span>
                    </button>
                    <button
                      type="button"
                      disabled={isDownloadingPdf}
                      onClick={() => handleDownloadPRPdf(previewPR)}
                      className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1 disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isDownloadingPdf ? 'Generating...' : 'Download PDF'}</span>
                    </button>
                  </>
                )}

                {previewPO && (
                  <>
                    {previewPO.status === 'Pending GM Approval' && canUserApprovePO(previewPO) && (
                      <button
                        type="button"
                        onClick={() => handleQuickApprovePO(previewPO)}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-lg flex items-center gap-1"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Approve &amp; Sign (GM)</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewDoc(null);
                        handleOpenEditPO(previewPO);
                      }}
                      className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-xs rounded-lg flex items-center gap-1"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit Live</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePrintPO(previewPO)}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print PO</span>
                    </button>
                    <button
                      type="button"
                      disabled={isDownloadingPdf}
                      onClick={() => handleDownloadPOPdf(previewPO)}
                      className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs rounded-lg flex items-center gap-1 disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isDownloadingPdf ? 'Generating...' : 'Download PDF'}</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 text-sm"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto bg-slate-950 p-4 sm:p-6 flex flex-col items-center">
              <div className="w-full max-w-[210mm] flex flex-wrap items-center justify-between gap-2 mb-3 text-xs text-slate-300">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] text-slate-300">
                    Click any signature or seal below to drag &amp; resize behind text (saved automatically).
                  </span>
                  {previewPR && (
                    <>
                      <label className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={previewPR.showSignatures !== false}
                          onChange={e => updatePurchaseRequest(previewPR.id, { showSignatures: e.target.checked })}
                          className="rounded bg-slate-800 border-slate-700 text-cyan-500"
                        />
                        <span>Signatures</span>
                      </label>
                      <label className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={previewPR.showSeal !== false}
                          onChange={e => updatePurchaseRequest(previewPR.id, { showSeal: e.target.checked })}
                          className="rounded bg-slate-800 border-slate-700 text-cyan-500"
                        />
                        <span>Seal</span>
                      </label>
                    </>
                  )}
                  {previewPO && (
                    <>
                      <label className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={previewPO.showPreparedSignature !== false}
                          onChange={e => updatePurchaseOrder(previewPO.id, { showPreparedSignature: e.target.checked })}
                          className="rounded bg-slate-800 border-slate-700 text-amber-500"
                        />
                        <span>Prep Sign</span>
                      </label>
                      <label className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={
                            previewPO.showApprovedSignature ??
                            (previewPO.status === 'Approved' || previewPO.status === 'Issued' || previewPO.status === 'Delivered')
                          }
                          onChange={e => updatePurchaseOrder(previewPO.id, { showApprovedSignature: e.target.checked })}
                          className="rounded bg-slate-800 border-slate-700 text-amber-500"
                        />
                        <span>GM Sign</span>
                      </label>
                      <label className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1 text-[11px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={previewPO.showSeal !== false}
                          onChange={e => updatePurchaseOrder(previewPO.id, { showSeal: e.target.checked })}
                          className="rounded bg-slate-800 border-slate-700 text-amber-500"
                        />
                        <span>Seal</span>
                      </label>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-lg px-2 py-1">
                  <button
                    type="button"
                    onClick={() => setDocZoom(z => Math.max(0.6, Number((z - 0.1).toFixed(2))))}
                    className="p-0.5 hover:text-white"
                    title="Zoom Out"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono text-[11px] w-11 text-center">{Math.round(docZoom * 100)}%</span>
                  <button
                    type="button"
                    onClick={() => setDocZoom(z => Math.min(1.15, Number((z + 0.1).toFixed(2))))}
                    className="p-0.5 hover:text-white"
                    title="Zoom In"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div
                style={{
                  transform: `scale(${docZoom})`,
                  transformOrigin: 'top center',
                  marginBottom: `${(docZoom - 1) * 296}mm`
                }}
              >
                {previewPR && (
                  <PurchaseRequestDocumentSheet
                    pr={previewPR}
                    company={company}
                    editable={false}
                    onChange={updated => updatePurchaseRequest(updated.id, updated)}
                  />
                )}
                {previewPO && (
                  <PurchaseOrderDocumentSheet
                    po={previewPO}
                    company={company}
                    editable={false}
                    onChange={updated => updatePurchaseOrder(updated.id, updated)}
                  />
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
       * ADD / EDIT VENDOR MODAL
       * ================================================================== */}
      {showVendorModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">
                {editingVendor ? `Edit Vendor — ${editingVendor.name}` : 'Register New Supplier / Vendor'}
              </h3>
              <button type="button" onClick={() => setShowVendorModal(false)} className="text-slate-400 hover:text-white">
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveVendor} className="space-y-3 text-xs">
              {vendorError && (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs font-medium">
                  {vendorError}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Vendor Name *</label>
                  <input
                    type="text"
                    required
                    value={vName}
                    onChange={e => setVName(e.target.value)}
                    placeholder="e.g. Qatar Building Materials Co. WLL"
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-slate-400 font-medium">Category</label>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCustomVendorCategory(prev => !prev);
                        setCustomVendorCategoryInput('');
                      }}
                      className="text-[11px] font-semibold text-amber-400 hover:text-amber-300 cursor-pointer"
                    >
                      {isCustomVendorCategory ? 'Choose Existing' : '+ Add Custom'}
                    </button>
                  </div>
                  {isCustomVendorCategory ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        autoFocus
                        value={customVendorCategoryInput}
                        onChange={e => setCustomVendorCategoryInput(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' && customVendorCategoryInput.trim()) {
                            e.preventDefault();
                            registerCustomVendorCategory(customVendorCategoryInput);
                          }
                        }}
                        placeholder="Enter custom category (e.g. MEP & HVAC)"
                        className="flex-1 bg-slate-950 border border-amber-500/60 rounded-lg p-2.5 text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={!customVendorCategoryInput.trim()}
                        onClick={() => registerCustomVendorCategory(customVendorCategoryInput)}
                        className="px-3 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold rounded-lg text-[11px] shrink-0 cursor-pointer"
                      >
                        Add
                      </button>
                    </div>
                  ) : (
                    <select
                      value={vCategory}
                      onChange={e => {
                        if (e.target.value === '__ADD_CUSTOM__') {
                          setIsCustomVendorCategory(true);
                          setCustomVendorCategoryInput('');
                        } else {
                          setVCategory(e.target.value);
                        }
                      }}
                      className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                    >
                      {availableVendorCategories.map(cat => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                      <option value="__ADD_CUSTOM__">+ Add Custom Category...</option>
                    </select>
                  )}
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Contact Person</label>
                  <input
                    type="text"
                    value={vContactPerson}
                    onChange={e => setVContactPerson(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Phone</label>
                  <input
                    type="text"
                    value={vPhone}
                    onChange={e => setVPhone(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Email</label>
                  <input
                    type="email"
                    value={vEmail}
                    onChange={e => setVEmail(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">CR Number</label>
                  <input
                    type="text"
                    value={vCR}
                    onChange={e => setVCR(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Tax Card ID</label>
                  <input
                    type="text"
                    value={vTaxId}
                    onChange={e => setVTaxId(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Payment Terms</label>
                  <input
                    type="text"
                    value={vPaymentTerms}
                    onChange={e => setVPaymentTerms(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Vendor Rating</label>
                  <select
                    value={vRating}
                    onChange={e => setVRating(parseInt(e.target.value, 10))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-mono focus:outline-none"
                  >
                    <option value={5}>5 Stars - Premium Partner</option>
                    <option value={4}>4 Stars - Approved Supplier</option>
                    <option value={3}>3 Stars - Standard Vendor</option>
                    <option value={2}>2 Stars - Conditional Use</option>
                    <option value={1}>1 Star - Under Review</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Address / Location</label>
                  <input
                    type="text"
                    value={vAddress}
                    onChange={e => setVAddress(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Supplier Status</label>
                  <select
                    value={vStatus}
                    onChange={e => setVStatus(e.target.value as VendorStatus)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                  >
                    <option value="Active">Active</option>
                    <option value="On Hold">On Hold</option>
                    <option value="Inactive">Inactive</option>
                    <option value="Blacklisted">Blacklisted</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Bank Name</label>
                  <input
                    type="text"
                    value={vBankName}
                    onChange={e => setVBankName(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">IBAN</label>
                  <input
                    type="text"
                    value={vIban}
                    onChange={e => setVIban(e.target.value)}
                    placeholder="QA..."
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Account No.</label>
                  <input
                    type="text"
                    value={vAccountNo}
                    onChange={e => setVAccountNo(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">SWIFT Code</label>
                  <input
                    type="text"
                    value={vSwift}
                    onChange={e => setVSwift(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Opening Balance (QAR)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={vOpeningBal}
                    onChange={e => setVOpeningBal(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-mono focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Opening Balance Date</label>
                  <input
                    type="date"
                    value={vOpeningDate}
                    onChange={e => setVOpeningDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white font-mono focus:outline-none"
                  />
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
                <div className="text-[11px] font-bold uppercase text-amber-300">Supplier Documents ({vDocuments.length})</div>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <select
                    value={vDocType}
                    onChange={e => setVDocType(e.target.value as VendorDocument['type'])}
                    className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white"
                  >
                    <option value="CR Copy">CR Copy</option>
                    <option value="Tax Card">Tax Card</option>
                    <option value="Bank Letter">Bank Letter</option>
                    <option value="Trade License">Trade License</option>
                    <option value="Contract">Contract</option>
                    <option value="ISO / HSE">ISO / HSE</option>
                    <option value="Other">Other</option>
                  </select>
                  <input
                    type="text"
                    value={vDocName}
                    onChange={e => setVDocName(e.target.value)}
                    placeholder="Document ref / filename"
                    className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white"
                  />
                  <input
                    type="date"
                    value={vDocExpiry}
                    onChange={e => setVDocExpiry(e.target.value)}
                    className="bg-slate-900 border border-slate-700 rounded-lg px-2 py-1.5 text-white font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!vDocName.trim()) return;
                      setVDocuments(prev => [
                        ...prev,
                        {
                          id: `vdoc_${Date.now()}`,
                          name: vDocName.trim(),
                          type: vDocType,
                          expiryDate: vDocExpiry || undefined,
                          uploadedAt: new Date().toISOString(),
                          uploadedBy: currentUser?.name || 'User',
                        },
                      ]);
                      setVDocName('');
                      setVDocExpiry('');
                    }}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold"
                  >
                    + Add Doc
                  </button>
                </div>
                {vDocuments.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {vDocuments.map(d => (
                      <div key={d.id} className="flex items-center justify-between text-[11px] bg-slate-900 px-2.5 py-1.5 rounded border border-slate-800">
                        <span><strong className="text-slate-200">{d.type}:</strong> {d.name} {d.expiryDate ? <span className="text-amber-300 font-mono">(Exp {d.expiryDate})</span> : ''}</span>
                        <button
                          type="button"
                          onClick={() => setVDocuments(prev => prev.filter(x => x.id !== d.id))}
                          className="text-rose-400 hover:text-rose-300"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Notes &amp; Specialty</label>
                <textarea
                  rows={2}
                  value={vNotes}
                  onChange={e => setVNotes(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowVendorModal(false)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-lg"
                >
                  Cancel
                </button>
                <button type="submit" className="px-4 py-2 bg-amber-500 text-slate-950 font-bold rounded-lg">
                  Save Supplier
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* VENDOR DETAIL & PO HISTORY MODAL */}
      {selectedVendorDetail && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-800 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 text-xs font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded">
                    {selectedVendorDetail.code}
                  </span>
                  <h3 className="text-lg font-bold text-white">{selectedVendorDetail.name}</h3>
                </div>
                <p className="text-xs text-slate-400 mt-1">Vendor Master Profile &amp; Linked Purchase Orders History</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedVendorDetail(null)}
                className="text-slate-400 hover:text-white text-sm"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 bg-slate-950 p-4 rounded-xl border border-slate-800 text-xs">
              <div>
                <span className="text-[10px] text-slate-500 uppercase block font-bold">Category</span>
                <span className="text-amber-400 font-semibold">{selectedVendorDetail.category}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 uppercase block font-bold">CR Number</span>
                <span className="text-white font-mono font-bold">{selectedVendorDetail.crNumber || 'N/A'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 uppercase block font-bold">Tax Card ID</span>
                <span className="text-slate-300 font-mono">{selectedVendorDetail.taxId || 'N/A'}</span>
              </div>
              <div>
                <span className="text-[10px] text-slate-500 uppercase block font-bold">Contact</span>
                <span className="text-slate-200 font-medium">{selectedVendorDetail.contactPerson || 'N/A'}</span>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-white">
                  Linked Purchase Orders ({getVendorPOs(selectedVendorDetail).length})
                </h4>
                <button
                  type="button"
                  onClick={() => {
                    const v = selectedVendorDetail;
                    setSelectedVendorDetail(null);
                    handleOpenNewPO(v.id);
                  }}
                  className="px-3 py-1 bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold rounded-lg flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Generate New PO</span>
                </button>
              </div>

              <div className="border border-slate-800 rounded-xl overflow-x-auto bg-slate-950/50">
                <table className="w-full min-w-[540px] text-left text-xs text-slate-300">
                  <thead className="bg-slate-950 text-[10px] text-slate-400 uppercase">
                    <tr>
                      <th className="p-3">PO Number</th>
                      <th className="p-3">Date</th>
                      <th className="p-3">Project</th>
                      <th className="p-3 text-right">Total QAR</th>
                      <th className="p-3">Status</th>
                      <th className="p-3 text-center">View</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {getVendorPOs(selectedVendorDetail).length === 0 ? (
                      <tr>
                        <td colSpan={6} className="text-center py-6 text-slate-500">
                          No purchase orders recorded for this vendor yet.
                        </td>
                      </tr>
                    ) : (
                      getVendorPOs(selectedVendorDetail).map(po => (
                        <tr key={po.id} className="hover:bg-slate-800/40">
                          <td className="p-3 font-mono font-bold text-amber-400">{po.poNumber}</td>
                          <td className="p-3 text-slate-400">{po.date}</td>
                          <td className="p-3 text-slate-200">{po.project}</td>
                          <td className="p-3 text-right font-mono font-bold text-emerald-400">{po.totalAmount.toFixed(2)}</td>
                          <td className="p-3">{renderPOStatusBadge(po)}</td>
                          <td className="p-3 text-center">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedVendorDetail(null);
                                setPreviewDoc({ type: 'po', id: po.id });
                              }}
                              className="p-1 text-amber-400 hover:text-amber-300 hover:bg-slate-800 rounded"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PO REJECT MODAL */}
      {poDecisionModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">Reject Purchase Order — {poDecisionModal.po.poNumber}</h3>
              <button type="button" onClick={() => setPoDecisionModal(null)} className="text-slate-400 hover:text-white">
                ✕
              </button>
            </div>
            <textarea
              rows={3}
              value={decisionComment}
              onChange={e => setDecisionComment(e.target.value)}
              placeholder="Enter reason for returning or rejecting this Purchase Order..."
              className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-xs text-white focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPoDecisionModal(null)}
                className="px-4 py-2 bg-slate-800 text-slate-300 rounded-lg text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!decisionComment.trim()}
                onClick={() => {
                  handleQuickRejectPO(poDecisionModal.po, decisionComment);
                  setPoDecisionModal(null);
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-bold rounded-lg text-xs"
              >
                Confirm Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PR REJECT MODAL */}
      {prRejectModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">Reject Purchase Request — {prRejectModal.prNumber}</h3>
              <button type="button" onClick={() => setPrRejectModal(null)} className="text-slate-400 hover:text-white">
                ✕
              </button>
            </div>
            <textarea
              rows={3}
              value={decisionComment}
              onChange={e => setDecisionComment(e.target.value)}
              placeholder="Enter reason or requested modification..."
              className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-xs text-white focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPrRejectModal(null)}
                className="px-4 py-2 bg-slate-800 text-slate-300 rounded-lg text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!decisionComment.trim()}
                onClick={() => {
                  rejectPurchaseRequest(prRejectModal.id, decisionComment);
                  setPrRejectModal(null);
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-bold rounded-lg text-xs"
              >
                Reject PR
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RESET PO CONFIRMATION MODAL */}
      {showResetPOConfirm && (
        <div
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={() => setShowResetPOConfirm(false)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 text-amber-400">
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20">
                <RotateCcw className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-white">Reset Purchase Orders</h3>
                <p className="text-xs text-slate-400">Restore default corporate LPO dataset</p>
              </div>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Reset Purchase Orders to the default corporate sample dataset? Custom unsaved draft changes will be replaced.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowResetPOConfirm(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  resetPurchaseOrders();
                  setShowResetPOConfirm(false);
                }}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg text-xs font-bold"
              >
                Confirm Reset
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QUICK ADD PROJECT MODAL */}
      <AddProjectDepartmentModal
        isOpen={showQuickProjModal}
        onClose={() => setShowQuickProjModal(false)}
        defaultTab="project"
        onCreated={(_, name) => {
          if (prEditorState) {
            setPrEditorState({ ...prEditorState, pr: { ...prEditorState.pr, projectName: name } });
          }
          if (poEditorState) {
            setPoEditorState({ ...poEditorState, po: { ...poEditorState.po, project: name } });
          }
        }}
      />
      {/* SUPPLIER STATEMENT & AGEING MODAL */}
      {statementVendor && (
        <SupplierStatementModal
          vendor={statementVendor}
          profile={vendorProfileMap.get(statementVendor.id)}
          bills={apBills}
          payments={apPayments}
          companyName={company?.name || 'Anupom Trading'}
          onClose={() => setStatementVendor(null)}
        />
      )}
    </div>
  );
};
