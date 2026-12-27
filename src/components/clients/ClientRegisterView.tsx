import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Plus,
  Search,
  Edit3,
  Trash2,
  MapPin,
  BadgeDollarSign,
  Link2,
  CheckCircle2,
  AlertCircle,
  Upload,
  Lock,
  History,
  X,
  FolderKanban,
  FileText,
  Wrench,
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import type { AccCustomer } from '../../services/accounting/accountingTypes';
import type {
  ClientAttachment,
  ClientRecord,
  ClientSiteRecord,
  ClientSiteStatus,
  ClientStatus,
  ClientType,
  DesignationRateRecord,
  FatOption,
  OtherChargeRateRecord,
  OtherChargeUnit,
} from '../../types/operationsTypes';
import {
  calculateDefaultDesignationOtRates,
  canRoleViewBillingRates,
  findMatchingAccCustomer,
  generateNextClientCode,
  planDesignationRateRevision,
  roundMoney2,
} from '../../utils/clientRegisterUtils';
import {
  commitDesignationRateRevision,
  commitDesignationRateRevisionsBatch,
  deleteClientRecord,
  deleteClientSiteRecord,
  deleteOtherChargeRecord,
  linkOrCreateAccCustomerForClient,
  loadAccCustomersSafe,
  loadClients,
  loadClientSites,
  loadDesignationRates,
  loadEmployeeAssignments,
  loadOtherCharges,
  saveClientRecord,
  saveClientSiteRecord,
  saveOtherChargeRecord,
  subscribeOperationsUpdates,
} from '../../services/manpowerOperationsService';
import type { EmployeeAssignmentRecord } from '../../types/operationsTypes';
import {
  collectAllKnownDesignations,
  collectClientAssignedDesignations,
  planBatchDesignationRates,
  type BatchRateDraftInput,
} from '../../utils/clientAssignedDesignations';
import { ClientAssignedDesignationsPanel } from './ClientAssignedDesignationsPanel';
import { getQatarTodayISO } from '../../utils/qatarDateMoney';

const MAX_ATTACHMENT_BYTES = 250 * 1024; // Keep well below Firestore 1MB doc limit

export const ClientRegisterView: React.FC = () => {
  const {
    currentUser,
    currentRole,
    canViewSalary,
    designations = [],
    projects = [],
    employees = [],
  } = useHR();

  const hasSalaryPerm = canViewSalary(currentRole, currentUser);
  const canSeeRates = canRoleViewBillingRates(currentRole, hasSalaryPerm);
  const actorName = currentUser?.name || currentRole || 'User';

  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [sites, setSites] = useState<ClientSiteRecord[]>([]);
  const [rates, setRates] = useState<DesignationRateRecord[]>([]);
  const [otherCharges, setOtherCharges] = useState<OtherChargeRateRecord[]>([]);
  const [assignments, setAssignments] = useState<EmployeeAssignmentRecord[]>([]);
  const [arCustomers, setArCustomers] = useState<AccCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingBatchRates, setSavingBatchRates] = useState(false);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'All' | ClientType>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | ClientStatus>('All');
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'sites' | 'rates' | 'other_charges'>('sites');
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Client Modal
  const [showClientModal, setShowClientModal] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [clientForm, setClientForm] = useState({
    code: '',
    name: '',
    type: 'Client' as ClientType,
    crNumber: '',
    contactPerson: '',
    phone: '',
    email: '',
    billingAddress: '',
    paymentTermsDays: 30,
    status: 'Active' as ClientStatus,
    notes: '',
  });

  // Site Modal
  const [showSiteModal, setShowSiteModal] = useState(false);
  const [editingSite, setEditingSite] = useState<ClientSiteRecord | null>(null);
  const [siteForm, setSiteForm] = useState({
    projectId: '',
    code: '',
    name: '',
    location: '',
    job: '',
    contractPoRef: '',
    startDate: '',
    endDate: '',
    status: 'Active' as ClientSiteStatus,
  });

  // Rate Modal
  const [showRateModal, setShowRateModal] = useState(false);
  const [rateError, setRateError] = useState<string | null>(null);
  const [rateForm, setRateForm] = useState({
    siteId: '',
    designation: '',
    fatOption: '' as '' | FatOption,
    normalRateQAR: 0,
    normalOtRateQAR: 0,
    nightOtRateQAR: '' as string | number,
    fridayOtRateQAR: 0,
    holidayOtRateQAR: 0,
    effectiveFrom: getQatarTodayISO().slice(0, 7) + '-01',
    effectiveTo: '',
    approvalRef: '',
    notes: '',
    attachment: undefined as ClientAttachment | undefined,
  });
  const [customOtOverride, setCustomOtOverride] = useState(false);

  // Other Charge Modal
  const [showOtherChargeModal, setShowOtherChargeModal] = useState(false);
  const [editingOtherCharge, setEditingOtherCharge] = useState<OtherChargeRateRecord | null>(null);
  const [otherChargeError, setOtherChargeError] = useState<string | null>(null);
  const [otherChargeForm, setOtherChargeForm] = useState({
    siteId: '',
    description: '',
    unit: 'Month' as OtherChargeUnit,
    quantity: 1,
    unitRateQAR: 0,
    billingPeriodKey: new Date().toISOString().slice(0, 7),
    poRef: '',
    notes: '',
  });

  const reloadAll = async () => {
    setLoading(true);
    try {
      const [cList, sList, rList, ocList, aList, custList] = await Promise.all([
        loadClients(),
        loadClientSites(),
        loadDesignationRates(),
        loadOtherCharges(),
        loadEmployeeAssignments(),
        loadAccCustomersSafe(),
      ]);
      setClients(cList);
      setSites(sList);
      setRates(rList);
      setOtherCharges(ocList);
      setAssignments(aList);
      setArCustomers(custList);
      if (cList.length > 0 && !selectedClientId) {
        setSelectedClientId(cList[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    reloadAll();
    return subscribeOperationsUpdates(() => {
      reloadAll();
    });
  }, []);

  const flash = (kind: 'success' | 'error', text: string) => {
    setBanner({ kind, text });
    setTimeout(() => setBanner(null), 5000);
  };

  const filteredClients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter(c => {
      if (typeFilter !== 'All' && c.type !== typeFilter) return false;
      if (statusFilter !== 'All' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        (c.crNumber || '').toLowerCase().includes(q) ||
        (c.contactPerson || '').toLowerCase().includes(q)
      );
    });
  }, [clients, search, typeFilter, statusFilter]);

  const selectedClient = useMemo(
    () => clients.find(c => c.id === selectedClientId) || null,
    [clients, selectedClientId]
  );

  const clientSites = useMemo(
    () => sites.filter(s => s.clientId === selectedClientId),
    [sites, selectedClientId]
  );

  const clientRates = useMemo(
    () =>
      rates
        .filter(r => r.clientId === selectedClientId)
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom)),
    [rates, selectedClientId]
  );

  const clientOtherCharges = useMemo(
    () =>
      otherCharges
        .filter(oc => oc.clientId === selectedClientId)
        .sort((a, b) => b.billingPeriodKey.localeCompare(a.billingPeriodKey)),
    [otherCharges, selectedClientId]
  );

  const assignedDesignationsByClient = useMemo(() => {
    const map = new Map<string, ReturnType<typeof collectClientAssignedDesignations>>();
    for (const c of clients) {
      map.set(
        c.id,
        collectClientAssignedDesignations({
          client: c,
          employees,
          assignments,
          rates,
          sites: sites.filter(s => s.clientId === c.id),
        })
      );
    }
    return map;
  }, [clients, employees, assignments, rates, sites]);

  const assignedDesignations = useMemo(
    () => (selectedClient ? assignedDesignationsByClient.get(selectedClient.id) || [] : []),
    [selectedClient, assignedDesignationsByClient]
  );

  const missingAssignedRateCount = useMemo(
    () => assignedDesignations.filter(d => d.status !== 'Approved').length,
    [assignedDesignations]
  );

  const designationOptions = useMemo(
    () =>
      collectAllKnownDesignations({
        masterDesignations: designations,
        employees,
        assignments,
        assignedDesignations,
      }),
    [designations, employees, assignments, assignedDesignations]
  );

  const openAddClient = () => {
    setEditingClient(null);
    setClientForm({
      code: generateNextClientCode(clients),
      name: '',
      type: 'Client',
      crNumber: '',
      contactPerson: '',
      phone: '',
      email: '',
      billingAddress: '',
      paymentTermsDays: 30,
      status: 'Active',
      notes: '',
    });
    setShowClientModal(true);
  };

  const openEditClient = (c: ClientRecord) => {
    setEditingClient(c);
    setClientForm({
      code: c.code,
      name: c.name,
      type: c.type,
      crNumber: c.crNumber || '',
      contactPerson: c.contactPerson || '',
      phone: c.phone || '',
      email: c.email || '',
      billingAddress: c.billingAddress || '',
      paymentTermsDays: c.paymentTermsDays ?? 30,
      status: c.status,
      notes: c.notes || '',
    });
    setShowClientModal(true);
  };

  const handleSaveClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientForm.name.trim()) {
      flash('error', 'Client / Contractor name is required.');
      return;
    }
    const now = new Date().toISOString();
    const record: ClientRecord = {
      id: editingClient?.id || `cli-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code: editingClient?.code || clientForm.code || generateNextClientCode(clients),
      name: clientForm.name.trim(),
      type: clientForm.type,
      crNumber: clientForm.crNumber.trim() || undefined,
      contactPerson: clientForm.contactPerson.trim() || undefined,
      phone: clientForm.phone.trim() || undefined,
      email: clientForm.email.trim() || undefined,
      billingAddress: clientForm.billingAddress.trim() || undefined,
      paymentTermsDays: Math.max(0, Math.min(365, Math.trunc(Number(clientForm.paymentTermsDays || 0)))),
      status: clientForm.status,
      accCustomerId: editingClient?.accCustomerId,
      accCustomerCode: editingClient?.accCustomerCode,
      notes: clientForm.notes.trim() || undefined,
      createdAt: editingClient?.createdAt || now,
      createdBy: editingClient?.createdBy || actorName,
      updatedAt: now,
      updatedBy: actorName,
    };

    // Deduplicate/link with existing AccCustomer automatically when match exists
    if (!record.accCustomerId && arCustomers.length > 0) {
      const matched = findMatchingAccCustomer(record, arCustomers);
      if (matched) {
        record.accCustomerId = matched.id;
        record.accCustomerCode = matched.code;
      }
    }

    const updated = await saveClientRecord(record);
    setClients(updated);
    setSelectedClientId(record.id);
    setShowClientModal(false);
    flash('success', `${editingClient ? 'Updated' : 'Registered'} ${record.code} — ${record.name}.`);
  };

  const handleDeleteClient = async (c: ClientRecord) => {
    const linkedSites = sites.filter(s => s.clientId === c.id).length;
    if (linkedSites > 0) {
      flash('error', `Remove ${linkedSites} linked site(s) before deleting ${c.name}.`);
      return;
    }
    const updated = await deleteClientRecord(c.id);
    setClients(updated);
    if (selectedClientId === c.id) {
      setSelectedClientId(updated[0]?.id || null);
    }
    flash('success', `Removed ${c.name}.`);
  };

  const handleLinkArCustomer = async (client: ClientRecord) => {
    try {
      const { customer, created } = await linkOrCreateAccCustomerForClient(client, arCustomers, actorName);
      const updatedClient: ClientRecord = {
        ...client,
        accCustomerId: customer.id,
        accCustomerCode: customer.code,
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      };
      const nextClients = await saveClientRecord(updatedClient);
      setClients(nextClients);
      if (created) setArCustomers(prev => [customer, ...prev]);
      flash(
        'success',
        created
          ? `Created & linked AR Customer ${customer.code} (${customer.nameEn}).`
          : `Linked to existing AR Customer ${customer.code} (${customer.nameEn}) — no duplicate created.`
      );
    } catch (err: any) {
      flash('error', err?.message || 'Failed linking AR Customer.');
    }
  };

  const openAddSite = () => {
    if (!selectedClient) return;
    setEditingSite(null);
    setSiteForm({
      projectId: '',
      code: `${selectedClient.code}-S${String(clientSites.length + 1).padStart(2, '0')}`,
      name: '',
      location: '',
      job: '',
      contractPoRef: '',
      startDate: '',
      endDate: '',
      status: 'Active',
    });
    setShowSiteModal(true);
  };

  const openEditSite = (s: ClientSiteRecord) => {
    setEditingSite(s);
    setSiteForm({
      projectId: s.projectId || '',
      code: s.code,
      name: s.name,
      location: s.location || '',
      job: s.job || '',
      contractPoRef: s.contractPoRef || '',
      startDate: s.startDate || '',
      endDate: s.endDate || '',
      status: s.status,
    });
    setShowSiteModal(true);
  };

  const handleSelectProjectLink = (projectId: string) => {
    const proj = projects.find(p => p.id === projectId);
    setSiteForm(prev => ({
      ...prev,
      projectId,
      name: proj && !prev.name ? proj.name : prev.name,
      code: proj && !prev.code ? proj.code : prev.code,
      location: proj?.location && !prev.location ? proj.location : prev.location,
      startDate: proj?.startDate && !prev.startDate ? proj.startDate : prev.startDate,
      endDate: proj?.endDate && !prev.endDate ? proj.endDate : prev.endDate,
    }));
  };

  const handleSaveSite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    if (!siteForm.name.trim()) {
      flash('error', 'Site / Project name is required.');
      return;
    }
    const proj = projects.find(p => p.id === siteForm.projectId);
    const now = new Date().toISOString();
    const record: ClientSiteRecord = {
      id: editingSite?.id || `site-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      clientId: selectedClient.id,
      projectId: proj?.id || undefined,
      projectCode: proj?.code || undefined,
      code: siteForm.code.trim() || `${selectedClient.code}-S01`,
      name: siteForm.name.trim(),
      location: siteForm.location.trim() || undefined,
      job: siteForm.job.trim() || undefined,
      contractPoRef: siteForm.contractPoRef.trim() || undefined,
      startDate: siteForm.startDate || undefined,
      endDate: siteForm.endDate || undefined,
      status: siteForm.status,
      createdAt: editingSite?.createdAt || now,
      updatedAt: now,
    };
    const updated = await saveClientSiteRecord(record);
    setSites(updated);
    setShowSiteModal(false);
    flash('success', `${editingSite ? 'Updated' : 'Added'} site "${record.name}".`);
  };

  const handleDeleteSite = async (s: ClientSiteRecord) => {
    const updated = await deleteClientSiteRecord(s.id);
    setSites(updated);
    flash('success', `Deleted site "${s.name}".`);
  };

  const openNewRateModal = (
    base?: DesignationRateRecord | null,
    prefill?: { designation?: string; siteId?: string }
  ) => {
    setRateError(null);
    setCustomOtOverride(false);
    const normal = base ? base.normalRateQAR : 0;
    const defaults = calculateDefaultDesignationOtRates(normal);
    setRateForm({
      siteId: prefill?.siteId ?? base?.siteId ?? '',
      designation: prefill?.designation || base?.designation || designationOptions[0] || '',
      fatOption: base?.fatOption || '',
      normalRateQAR: defaults.normalRateQAR,
      normalOtRateQAR: base ? base.normalOtRateQAR : defaults.normalOtRateQAR,
      nightOtRateQAR: base?.nightOtRateQAR ?? '',
      fridayOtRateQAR: base ? base.fridayOtRateQAR : defaults.fridayOtRateQAR,
      holidayOtRateQAR: base ? base.holidayOtRateQAR : defaults.holidayOtRateQAR,
      effectiveFrom: getQatarTodayISO().slice(0, 7) + '-01',
      effectiveTo: '',
      approvalRef: '',
      notes: base ? `Revision of rate effective ${base.effectiveFrom}` : '',
      attachment: undefined,
    });
    setShowRateModal(true);
  };

  const openAddOtherCharge = () => {
    setEditingOtherCharge(null);
    setOtherChargeError(null);
    setOtherChargeForm({
      siteId: '',
      description: '',
      unit: 'Month',
      quantity: 1,
      unitRateQAR: 0,
      billingPeriodKey: new Date().toISOString().slice(0, 7),
      poRef: '',
      notes: '',
    });
    setShowOtherChargeModal(true);
  };

  const openEditOtherCharge = (oc: OtherChargeRateRecord) => {
    if (oc.billedInvoiceId) {
      flash('error', `Locked: already billed on ${oc.billedInvoiceNo || oc.billedInvoiceId}.`);
      return;
    }
    setEditingOtherCharge(oc);
    setOtherChargeError(null);
    setOtherChargeForm({
      siteId: oc.siteId || '',
      description: oc.description,
      unit: oc.unit,
      quantity: oc.quantity,
      unitRateQAR: oc.unitRateQAR,
      billingPeriodKey: oc.billingPeriodKey,
      poRef: oc.poRef || '',
      notes: oc.notes || '',
    });
    setShowOtherChargeModal(true);
  };

  const handleSaveOtherCharge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    setOtherChargeError(null);
    const desc = otherChargeForm.description.trim();
    const qty = roundMoney2(Number(otherChargeForm.quantity) || 0);
    const rate = roundMoney2(Number(otherChargeForm.unitRateQAR) || 0);
    const periodKey = otherChargeForm.billingPeriodKey.trim();
    if (!desc) {
      setOtherChargeError('Enter a description (equipment, tool rental, or recharge).');
      return;
    }
    if (qty <= 0 || rate <= 0) {
      setOtherChargeError('Quantity and Unit Rate must both be greater than 0.');
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(periodKey)) {
      setOtherChargeError('Billing period must be in YYYY-MM format.');
      return;
    }
    const site = clientSites.find(s => s.id === otherChargeForm.siteId);
    const now = new Date().toISOString();
    const record: OtherChargeRateRecord = {
      id: editingOtherCharge?.id || `oc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      clientId: selectedClient.id,
      siteId: site?.id || undefined,
      siteName: site?.name || undefined,
      description: desc,
      unit: otherChargeForm.unit,
      quantity: qty,
      unitRateQAR: rate,
      billingPeriodKey: periodKey,
      poRef: otherChargeForm.poRef.trim() || undefined,
      notes: otherChargeForm.notes.trim() || undefined,
      billedInvoiceId: editingOtherCharge?.billedInvoiceId,
      billedInvoiceNo: editingOtherCharge?.billedInvoiceNo,
      billedPeriodKey: editingOtherCharge?.billedPeriodKey,
      createdAt: editingOtherCharge?.createdAt || now,
      createdBy: editingOtherCharge?.createdBy || actorName,
      updatedAt: now,
      updatedBy: actorName,
    };
    try {
      const updated = await saveOtherChargeRecord(record);
      setOtherCharges(updated);
      setShowOtherChargeModal(false);
      flash('success', `${editingOtherCharge ? 'Updated' : 'Added'} other charge "${desc}".`);
    } catch (err: any) {
      setOtherChargeError(err?.message || 'Not synced — could not save other charge.');
    }
  };

  const handleDeleteOtherCharge = async (oc: OtherChargeRateRecord) => {
    if (oc.billedInvoiceId) {
      flash('error', `Cannot delete: already billed on ${oc.billedInvoiceNo || oc.billedInvoiceId}.`);
      return;
    }
    try {
      const updated = await deleteOtherChargeRecord(oc.id);
      setOtherCharges(updated);
      flash('success', `Deleted other charge "${oc.description}".`);
    } catch (err: any) {
      flash('error', err?.message || 'Not synced — could not delete other charge.');
    }
  };

  const handleBatchSaveAssignedRates = async (
    items: BatchRateDraftInput[],
    effectiveFrom: string,
    approvalRef: string
  ) => {
    if (!selectedClient || items.length === 0) return;
    setSavingBatchRates(true);
    try {
      const plan = planBatchDesignationRates({
        clientId: selectedClient.id,
        items,
        existingRates: rates,
        effectiveFrom,
        approvalRef,
        actorName,
      });
      if (plan.newRecords.length === 0) {
        flash('error', plan.errors[0] || 'Enter a positive Normal Rate before saving.');
        return;
      }
      const updated = await commitDesignationRateRevisionsBatch(
        plan.newRecords,
        plan.closePredecessors
      );
      setRates(updated);
      const errNote = plan.errors.length > 0 ? ` (${plan.errors.length} skipped: ${plan.errors[0]})` : '';
      flash(
        'success',
        `Saved ${plan.newRecords.length} approved designation rate(s) for ${selectedClient.name}.${errNote}`
      );
    } finally {
      setSavingBatchRates(false);
    }
  };

  const handleNormalRateChange = (val: string) => {
    const normal = Math.max(0, Number(val || 0));
    if (customOtOverride) {
      setRateForm(prev => ({ ...prev, normalRateQAR: normal }));
    } else {
      const defaults = calculateDefaultDesignationOtRates(normal);
      setRateForm(prev => ({
        ...prev,
        normalRateQAR: normal,
        normalOtRateQAR: defaults.normalOtRateQAR,
        fridayOtRateQAR: defaults.fridayOtRateQAR,
        holidayOtRateQAR: defaults.holidayOtRateQAR,
      }));
    }
  };

  const handleRateAttachmentUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setRateError(`Attachment exceeds ${Math.round(MAX_ATTACHMENT_BYTES / 1024)} KB limit.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setRateForm(prev => ({
        ...prev,
        attachment: {
          name: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          dataUrl: String(reader.result || ''),
          uploadedAt: new Date().toISOString(),
          uploadedBy: actorName,
        },
      }));
      setRateError(null);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    setRateError(null);
    const site = clientSites.find(s => s.id === rateForm.siteId);

    const plan = planDesignationRateRevision(
      {
        clientId: selectedClient.id,
        siteId: rateForm.siteId || undefined,
        siteName: site?.name || undefined,
        designation: rateForm.designation,
        fatOption: rateForm.fatOption || undefined,
        normalRateQAR: roundMoney2(rateForm.normalRateQAR),
        normalOtRateQAR: roundMoney2(rateForm.normalOtRateQAR),
        nightOtRateQAR:
          rateForm.nightOtRateQAR !== '' && Number(rateForm.nightOtRateQAR) > 0
            ? roundMoney2(Number(rateForm.nightOtRateQAR))
            : undefined,
        fridayOtRateQAR: roundMoney2(rateForm.fridayOtRateQAR),
        holidayOtRateQAR: roundMoney2(rateForm.holidayOtRateQAR),
        effectiveFrom: rateForm.effectiveFrom,
        effectiveTo: rateForm.effectiveTo || undefined,
        approvalRef: rateForm.approvalRef.trim() || undefined,
        attachment: rateForm.attachment,
        notes: rateForm.notes.trim() || undefined,
      },
      rates,
      actorName
    );

    if (!plan.ok || !plan.newRecord) {
      setRateError(plan.error || 'Could not save rate revision.');
      return;
    }

    const updated = await commitDesignationRateRevision(plan.newRecord, plan.closePredecessor);
    setRates(updated);
    setShowRateModal(false);
    flash(
      'success',
      plan.closePredecessor
        ? `Added new rate row for ${plan.newRecord.designation}; prior rate closed at ${plan.closePredecessor.effectiveTo}.`
        : `Saved approved rate for ${plan.newRecord.designation}.`
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-white">Client / Contractor Register</h1>
            <p className="text-xs text-slate-400">
              Manage manpower clients, linked projects/sites, approved designation rates (QAR), and AR customer links.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openAddClient}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Add Client / Contractor
        </button>
      </div>

      {banner && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm border ${
            banner.kind === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {banner.kind === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-wrap items-center gap-3 bg-slate-900/50 border border-slate-800 rounded-xl p-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search by code, name, CR number, or contact..."
            className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
          />
        </div>
        <select
          aria-label="Filter by type"
          value={typeFilter}
          onChange={e => setTypeFilter(e.target.value as any)}
          className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200"
        >
          <option value="All">All Types</option>
          <option value="Client">Client</option>
          <option value="Contractor">Contractor</option>
        </select>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={e => setStatusFilter(e.target.value as any)}
          className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-sm text-slate-200"
        >
          <option value="All">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
          <option value="Suspended">Suspended</option>
        </select>
      </div>

      {/* Main Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Client List */}
        <div className="lg:col-span-5 bg-slate-900/70 border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Registered Entities ({filteredClients.length})
            </span>
          </div>
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-400">Loading register...</div>
          ) : filteredClients.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400 space-y-2">
              <Building2 className="w-8 h-8 mx-auto text-slate-600" />
              <p>No clients or contractors registered yet.</p>
              <button
                type="button"
                onClick={openAddClient}
                className="text-amber-400 hover:text-amber-300 text-xs font-semibold underline cursor-pointer"
              >
                Register your first client
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80 max-h-[600px] overflow-y-auto">
              {filteredClients.map(c => {
                const isSelected = c.id === selectedClientId;
                const siteCount = sites.filter(s => s.clientId === c.id).length;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedClientId(c.id)}
                    className={`w-full text-left p-4 transition cursor-pointer ${
                      isSelected ? 'bg-amber-500/10 border-l-4 border-amber-500' : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-bold text-amber-400">{c.code}</span>
                          <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                            {c.type}
                          </span>
                          <span
                            className={`text-[11px] px-1.5 py-0.5 rounded ${
                              c.status === 'Active'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : c.status === 'Suspended'
                                ? 'bg-rose-500/15 text-rose-300'
                                : 'bg-slate-700/50 text-slate-400'
                            }`}
                          >
                            {c.status}
                          </span>
                        </div>
                        <div className="font-semibold text-white mt-1">{c.name}</div>
                        <div className="text-xs text-slate-400 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                          {c.crNumber && <span>CR: {c.crNumber}</span>}
                          <span>Terms: {c.paymentTermsDays}d</span>
                          <span>{siteCount} site(s)</span>
                          {(() => {
                            const desigs = assignedDesignationsByClient.get(c.id) || [];
                            if (desigs.length === 0) return null;
                            const missing = desigs.filter(d => d.status !== 'Approved').length;
                            return (
                              <span className={missing > 0 ? 'text-amber-300' : 'text-emerald-300'}>
                                {desigs.length} desig.{missing > 0 ? ` (${missing} missing rate)` : ''}
                              </span>
                            );
                          })()}
                        </div>
                      </div>
                      {c.accCustomerCode && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 shrink-0">
                          AR: {c.accCustomerCode}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Selected Client Details */}
        <div className="lg:col-span-7 bg-slate-900/70 border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
          {!selectedClient ? (
            <div className="p-12 text-center text-sm text-slate-400">
              Select a client or contractor to manage its projects/sites and approved designation rates.
            </div>
          ) : (
            <>
              <div className="p-5 border-b border-slate-800 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-amber-400">{selectedClient.code}</span>
                      <span className="text-xs text-slate-400">{selectedClient.type}</span>
                    </div>
                    <h2 className="text-lg font-bold text-white mt-0.5">{selectedClient.name}</h2>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleLinkArCustomer(selectedClient)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/20 text-xs font-semibold cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      {selectedClient.accCustomerCode ? `Linked: ${selectedClient.accCustomerCode}` : 'Link AR Customer'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditClient(selectedClient)}
                      aria-label={`Edit ${selectedClient.name}`}
                      className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteClient(selectedClient)}
                      aria-label={`Delete ${selectedClient.name}`}
                      className="p-2 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-slate-950/70 border border-slate-800/80 rounded-xl p-3">
                  <div>
                    <span className="text-slate-500 block">CR Number</span>
                    <span className="text-slate-200 font-medium">{selectedClient.crNumber || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Contact Person</span>
                    <span className="text-slate-200 font-medium">{selectedClient.contactPerson || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Payment Terms</span>
                    <span className="text-slate-200 font-medium">{selectedClient.paymentTermsDays} days</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Phone</span>
                    <span className="text-slate-200 font-medium">{selectedClient.phone || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Email</span>
                    <span className="text-slate-200 font-medium break-all">{selectedClient.email || '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Billing Address</span>
                    <span className="text-slate-200 font-medium">{selectedClient.billingAddress || '—'}</span>
                  </div>
                </div>

                {/* Sub Tabs */}
                <div className="flex items-center gap-2 border-b border-slate-800 -mb-5 pb-3">
                  <button
                    type="button"
                    onClick={() => setDetailTab('sites')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      detailTab === 'sites'
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    Projects / Sites ({clientSites.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTab('rates')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      detailTab === 'rates'
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <BadgeDollarSign className="w-3.5 h-3.5" />
                    Approved Designation Rates ({clientRates.length})
                    {missingAssignedRateCount > 0 && (
                      <span
                        className={`ml-1 px-1.5 py-0.2 rounded text-[10px] font-bold ${
                          detailTab === 'rates'
                            ? 'bg-slate-950/20 text-slate-950'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {missingAssignedRateCount} missing
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTab('other_charges')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      detailTab === 'other_charges'
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    Other Charges ({clientOtherCharges.length})
                  </button>
                </div>
              </div>

              <div className="p-5 flex-1">
                {detailTab === 'sites' ? (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-white">Assigned Projects & Sites</h3>
                      <button
                        type="button"
                        onClick={openAddSite}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Site
                      </button>
                    </div>
                    {clientSites.length === 0 ? (
                      <div className="text-center py-8 text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
                        No sites added for {selectedClient.name}. Link existing CompanyProject records or add a new site.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="text-slate-400 border-b border-slate-800">
                            <tr>
                              <th className="py-2 pr-3">Code</th>
                              <th className="py-2 pr-3">Site / Project Name</th>
                              <th className="py-2 pr-3">Location</th>
                              <th className="py-2 pr-3">Period</th>
                              <th className="py-2 pr-3">Status</th>
                              <th className="py-2 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/70">
                            {clientSites.map(s => (
                              <tr key={s.id} className="hover:bg-slate-800/30">
                                <td className="py-2.5 pr-3 font-mono text-amber-400">{s.code}</td>
                                <td className="py-2.5 pr-3">
                                  <div className="text-white font-medium">{s.name}</div>
                                  {(s.job || s.contractPoRef) && (
                                    <div className="text-[10px] text-amber-300/90 mt-0.5 flex flex-wrap gap-x-2">
                                      {s.job && <span>Job: {s.job}</span>}
                                      {s.contractPoRef && <span>PO/Ref: {s.contractPoRef}</span>}
                                    </div>
                                  )}
                                  {s.projectCode && (
                                    <div className="text-[10px] text-cyan-400 inline-flex items-center gap-1 mt-0.5">
                                      <FolderKanban className="w-3 h-3" /> Linked Project: {s.projectCode}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 pr-3 text-slate-300">{s.location || '—'}</td>
                                <td className="py-2.5 pr-3 text-slate-300">
                                  {s.startDate || '—'} → {s.endDate || 'Open'}
                                </td>
                                <td className="py-2.5 pr-3">
                                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-200">{s.status}</span>
                                </td>
                                <td className="py-2.5 text-right space-x-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditSite(s)}
                                    aria-label={`Edit site ${s.name}`}
                                    className="p-1.5 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteSite(s)}
                                    aria-label={`Delete site ${s.name}`}
                                    className="p-1.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                ) : detailTab === 'other_charges' ? (
                  !canSeeRates ? (
                    <div className="p-8 text-center border border-dashed border-slate-700 rounded-xl space-y-2">
                      <Lock className="w-7 h-7 mx-auto text-amber-400" />
                      <div className="text-sm font-semibold text-white">Restricted Charges</div>
                      <p className="text-xs text-slate-400">
                        Equipment/tool rental charges and recharges are visible only to roles with salary or finance permissions.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div>
                          <h3 className="text-sm font-semibold text-white">Equipment / Tool Rentals &amp; Recharges</h3>
                          <p className="text-[11px] text-slate-400">
                            Decimal quantities allowed (e.g. 1.9 months). Items billed on an issued invoice are locked to prevent double billing for the same period.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={openAddOtherCharge}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Add Other Charge
                        </button>
                      </div>
                      {clientOtherCharges.length === 0 ? (
                        <div className="text-center py-8 text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
                          No other charges added for {selectedClient.name} yet.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs text-left">
                            <thead className="text-slate-400 border-b border-slate-800">
                              <tr>
                                <th className="py-2 pr-2">Description</th>
                                <th className="py-2 pr-2">Site / Project</th>
                                <th className="py-2 pr-2">Period</th>
                                <th className="py-2 pr-2 text-center">Unit</th>
                                <th className="py-2 pr-2 text-right">Qty</th>
                                <th className="py-2 pr-2 text-right">Unit Rate</th>
                                <th className="py-2 pr-2 text-right">Amount (QAR)</th>
                                <th className="py-2 pr-2">Billing Status</th>
                                <th className="py-2 text-right">Actions</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-800/70">
                              {clientOtherCharges.map(oc => {
                                const amt = roundMoney2(oc.quantity * oc.unitRateQAR);
                                const isBilled = Boolean(oc.billedInvoiceId);
                                return (
                                  <tr key={oc.id} className="hover:bg-slate-800/30">
                                    <td className="py-2.5 pr-2 font-medium text-white max-w-xs">
                                      <div>{oc.description}</div>
                                      {oc.poRef && <div className="text-[10px] text-slate-400 font-mono">PO: {oc.poRef}</div>}
                                    </td>
                                    <td className="py-2.5 pr-2 text-slate-300">{oc.siteName || 'All Sites'}</td>
                                    <td className="py-2.5 pr-2 font-mono text-amber-300">{oc.billingPeriodKey}</td>
                                    <td className="py-2.5 pr-2 text-center text-slate-300">{oc.unit}</td>
                                    <td className="py-2.5 pr-2 text-right font-mono text-white">{oc.quantity}</td>
                                    <td className="py-2.5 pr-2 text-right font-mono text-slate-200">{oc.unitRateQAR.toFixed(2)}</td>
                                    <td className="py-2.5 pr-2 text-right font-mono font-bold text-emerald-300">{amt.toFixed(2)}</td>
                                    <td className="py-2.5 pr-2">
                                      {isBilled ? (
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-semibold">
                                          <Lock className="w-3 h-3" /> Billed on {oc.billedInvoiceNo || oc.billedInvoiceId}
                                        </span>
                                      ) : (
                                        <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px]">Ready to bill</span>
                                      )}
                                    </td>
                                    <td className="py-2.5 text-right space-x-1 whitespace-nowrap">
                                      <button
                                        type="button"
                                        disabled={isBilled}
                                        onClick={() => openEditOtherCharge(oc)}
                                        className="p-1.5 rounded hover:bg-slate-800 text-slate-300 disabled:opacity-30 cursor-pointer"
                                        title={isBilled ? 'Locked by issued invoice' : 'Edit charge'}
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isBilled}
                                        onClick={() => handleDeleteOtherCharge(oc)}
                                        className="p-1.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 disabled:opacity-30 cursor-pointer"
                                        title={isBilled ? 'Locked by issued invoice' : 'Delete charge'}
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )
                ) : !canSeeRates ? (
                  <div className="p-8 text-center border border-dashed border-slate-700 rounded-xl space-y-2">
                    <Lock className="w-7 h-7 mx-auto text-amber-400" />
                    <div className="text-sm font-semibold text-white">Restricted Financial Rates</div>
                    <p className="text-xs text-slate-400">
                      Approved client billing rates are visible only to roles with salary or finance permissions.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-semibold text-white">Approved Designation Rates (QAR/hr)</h3>
                        <p className="text-[11px] text-slate-400">
                          Every rate change creates a new dated row. History is never overwritten.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openNewRateModal()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-semibold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Approved Rate
                      </button>
                    </div>
                    <ClientAssignedDesignationsPanel
                      clientName={selectedClient.name}
                      assignedDesignations={assignedDesignations}
                      canSeeRates={canSeeRates}
                      saving={savingBatchRates}
                      onBatchSaveRates={handleBatchSaveAssignedRates}
                      onOpenRateModal={({ designation, siteId, reviseBase }) =>
                        openNewRateModal(reviseBase || null, { designation, siteId })
                      }
                    />
                    {clientRates.length === 0 ? (
                      <div className="text-center py-6 text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
                        No approved billing rate rows saved yet. Enter rates above or click <strong>Add Approved Rate</strong>.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="text-slate-400 border-b border-slate-800">
                            <tr>
                              <th className="py-2 pr-2">Designation</th>
                              <th className="py-2 pr-2">FAT</th>
                              <th className="py-2 pr-2">Site</th>
                              <th className="py-2 pr-2 text-right">Normal</th>
                              <th className="py-2 pr-2 text-right">Norm OT</th>
                              <th className="py-2 pr-2 text-right">Night OT</th>
                              <th className="py-2 pr-2 text-right">Fri OT</th>
                              <th className="py-2 pr-2 text-right">Hol OT</th>
                              <th className="py-2 pr-2">Effective</th>
                              <th className="py-2 pr-2">Ref / File</th>
                              <th className="py-2 text-right">Revise</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/70">
                            {clientRates.map(r => (
                              <tr key={r.id} className="hover:bg-slate-800/30">
                                <td className="py-2.5 pr-2 font-medium text-white">{r.designation}</td>
                                <td className="py-2.5 pr-2">
                                  {r.fatOption ? (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 whitespace-nowrap">
                                      {r.fatOption}
                                    </span>
                                  ) : (
                                    <span className="text-slate-500 text-[10px]">Any</span>
                                  )}
                                </td>
                                <td className="py-2.5 pr-2 text-slate-300">{r.siteName || 'All Sites'}</td>
                                <td className="py-2.5 pr-2 text-right font-mono text-emerald-300">{r.normalRateQAR.toFixed(2)}</td>
                                <td className="py-2.5 pr-2 text-right font-mono text-slate-200">{r.normalOtRateQAR.toFixed(2)}</td>
                                <td className="py-2.5 pr-2 text-right font-mono text-slate-400">
                                  {r.nightOtRateQAR ? r.nightOtRateQAR.toFixed(2) : '= Norm OT'}
                                </td>
                                <td className="py-2.5 pr-2 text-right font-mono text-slate-200">{r.fridayOtRateQAR.toFixed(2)}</td>
                                <td className="py-2.5 pr-2 text-right font-mono text-slate-200">{r.holidayOtRateQAR.toFixed(2)}</td>
                                <td className="py-2.5 pr-2 text-slate-300 whitespace-nowrap">
                                  {r.effectiveFrom} → {r.effectiveTo || 'Open'}
                                </td>
                                <td className="py-2.5 pr-2 text-slate-300">
                                  <div className="flex flex-col gap-0.5">
                                    <span>{r.approvalRef || '—'}</span>
                                    {r.attachment?.dataUrl && (
                                      <a
                                        href={r.attachment.dataUrl}
                                        download={r.attachment.name}
                                        className="text-[10px] text-cyan-400 hover:underline inline-flex items-center gap-1"
                                      >
                                        <FileText className="w-3 h-3" /> {r.attachment.name}
                                      </a>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2.5 text-right">
                                  <button
                                    type="button"
                                    onClick={() => openNewRateModal(r)}
                                    title="Create new dated rate revision"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 text-[11px] cursor-pointer"
                                  >
                                    <History className="w-3 h-3" /> New Row
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Add/Edit Client Modal */}
      {showClientModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form onSubmit={handleSaveClient} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">
                {editingClient ? `Edit ${editingClient.code}` : 'Register Client / Contractor'}
              </h3>
              <button type="button" onClick={() => setShowClientModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Client Code (Auto)</span>
                <input
                  readOnly
                  value={clientForm.code}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg font-mono text-amber-400"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Type *</span>
                <select
                  value={clientForm.type}
                  onChange={e => setClientForm(p => ({ ...p, type: e.target.value as ClientType }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                >
                  <option value="Client">Client</option>
                  <option value="Contractor">Contractor</option>
                </select>
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-xs text-slate-400">Company / Entity Name *</span>
                <input
                  required
                  value={clientForm.name}
                  onChange={e => setClientForm(p => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">CR Number</span>
                <input
                  value={clientForm.crNumber}
                  onChange={e => setClientForm(p => ({ ...p, crNumber: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Contact Person</span>
                <input
                  value={clientForm.contactPerson}
                  onChange={e => setClientForm(p => ({ ...p, contactPerson: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Phone</span>
                <input
                  value={clientForm.phone}
                  onChange={e => setClientForm(p => ({ ...p, phone: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Email</span>
                <input
                  type="email"
                  value={clientForm.email}
                  onChange={e => setClientForm(p => ({ ...p, email: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Payment Terms (Days)</span>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={clientForm.paymentTermsDays}
                  onChange={e => setClientForm(p => ({ ...p, paymentTermsDays: Number(e.target.value) }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Status</span>
                <select
                  value={clientForm.status}
                  onChange={e => setClientForm(p => ({ ...p, status: e.target.value as ClientStatus }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                >
                  <option value="Active">Active</option>
                  <option value="Inactive">Inactive</option>
                  <option value="Suspended">Suspended</option>
                </select>
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-xs text-slate-400">Billing Address</span>
                <textarea
                  rows={2}
                  value={clientForm.billingAddress}
                  onChange={e => setClientForm(p => ({ ...p, billingAddress: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowClientModal(false)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
              >
                Save Entity
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add/Edit Site Modal */}
      {showSiteModal && selectedClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form onSubmit={handleSaveSite} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-lg font-bold text-white">
                {editingSite ? 'Edit Project / Site' : `Add Site for ${selectedClient.name}`}
              </h3>
              <button type="button" onClick={() => setShowSiteModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <label className="space-y-1 sm:col-span-2">
                <span className="text-xs text-slate-400">Link Existing CompanyProject (optional)</span>
                <select
                  value={siteForm.projectId}
                  onChange={e => handleSelectProjectLink(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                >
                  <option value="">— No Linked CompanyProject —</option>
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.code} — {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Site Code *</span>
                <input
                  required
                  value={siteForm.code}
                  onChange={e => setSiteForm(p => ({ ...p, code: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Status</span>
                <select
                  value={siteForm.status}
                  onChange={e => setSiteForm(p => ({ ...p, status: e.target.value as ClientSiteStatus }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                >
                  <option value="Active">Active</option>
                  <option value="Upcoming">Upcoming</option>
                  <option value="On Hold">On Hold</option>
                  <option value="Completed">Completed</option>
                </select>
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-xs text-slate-400">Site / Project Name *</span>
                <input
                  required
                  value={siteForm.name}
                  onChange={e => setSiteForm(p => ({ ...p, name: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-xs text-slate-400">Location</span>
                <input
                  value={siteForm.location}
                  onChange={e => setSiteForm(p => ({ ...p, location: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Job / Scope Description</span>
                <input
                  value={siteForm.job}
                  onChange={e => setSiteForm(p => ({ ...p, job: e.target.value }))}
                  placeholder="Shown on consolidated timesheet"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Contract / PO Reference</span>
                <input
                  value={siteForm.contractPoRef}
                  onChange={e => setSiteForm(p => ({ ...p, contractPoRef: e.target.value }))}
                  placeholder="PO / Contract No."
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Start Date</span>
                <input
                  type="date"
                  value={siteForm.startDate}
                  onChange={e => setSiteForm(p => ({ ...p, startDate: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">End Date</span>
                <input
                  type="date"
                  value={siteForm.endDate}
                  onChange={e => setSiteForm(p => ({ ...p, endDate: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowSiteModal(false)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
              >
                Save Site
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Revise Approved Designation Rate Modal */}
      {showRateModal && selectedClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form onSubmit={handleSaveRate} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-white">Approved Designation Billing Rate</h3>
                <p className="text-xs text-slate-400">
                  Creates a new dated row for {selectedClient.name}. Overlapping ranges are blocked.
                </p>
              </div>
              <button type="button" onClick={() => setShowRateModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {rateError && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{rateError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Designation (Master) *</span>
                {designationOptions.length > 0 ? (
                  <select
                    required
                    value={rateForm.designation}
                    onChange={e => setRateForm(p => ({ ...p, designation: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                  >
                    <option value="">Select designation...</option>
                    {designationOptions.map(d => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    required
                    placeholder="Enter designation (none in master yet)"
                    value={rateForm.designation}
                    onChange={e => setRateForm(p => ({ ...p, designation: e.target.value }))}
                    className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                  />
                )}
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Site (blank = All Sites)</span>
                <select
                  value={rateForm.siteId}
                  onChange={e => setRateForm(p => ({ ...p, siteId: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                >
                  <option value="">All Sites</option>
                  {clientSites.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.code} — {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">FAT Option (Food, Accomm., Transport)</span>
                <select
                  value={rateForm.fatOption}
                  onChange={e => setRateForm(p => ({ ...p, fatOption: e.target.value as '' | FatOption }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                >
                  <option value="">Any / Unspecified</option>
                  <option value="With FAT">With FAT</option>
                  <option value="Without FAT">Without FAT</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Normal Hourly Rate (QAR) *</span>
                <input
                  required
                  type="number"
                  step="0.01"
                  min={0}
                  value={rateForm.normalRateQAR}
                  onChange={e => handleNormalRateChange(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-emerald-300 font-mono"
                />
              </label>
              <label className="flex items-end gap-2 pb-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={customOtOverride}
                  onChange={e => setCustomOtOverride(e.target.checked)}
                />
                Override default OT rates (1.25× / 1.50× / 1.50×)
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Normal OT Rate (default ×1.25)</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={rateForm.normalOtRateQAR}
                  onChange={e => {
                    setCustomOtOverride(true);
                    setRateForm(p => ({ ...p, normalOtRateQAR: Number(e.target.value) }));
                  }}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Friday OT Rate (default ×1.50)</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={rateForm.fridayOtRateQAR}
                  onChange={e => {
                    setCustomOtOverride(true);
                    setRateForm(p => ({ ...p, fridayOtRateQAR: Number(e.target.value) }));
                  }}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Holiday OT Rate (default ×1.50)</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={rateForm.holidayOtRateQAR}
                  onChange={e => {
                    setCustomOtOverride(true);
                    setRateForm(p => ({ ...p, holidayOtRateQAR: Number(e.target.value) }));
                  }}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Night OT Rate (blank = Normal OT rate)</span>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  placeholder={`Default: ${Number(rateForm.normalOtRateQAR || 0).toFixed(2)}`}
                  value={rateForm.nightOtRateQAR}
                  onChange={e => setRateForm(p => ({ ...p, nightOtRateQAR: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Approval Reference</span>
                <input
                  value={rateForm.approvalRef}
                  onChange={e => setRateForm(p => ({ ...p, approvalRef: e.target.value }))}
                  placeholder="PO / LPO / Agreement ref"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Effective From *</span>
                <input
                  required
                  type="date"
                  value={rateForm.effectiveFrom}
                  onChange={e => setRateForm(p => ({ ...p, effectiveFrom: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Effective To (blank = open-ended)</span>
                <input
                  type="date"
                  value={rateForm.effectiveTo}
                  onChange={e => setRateForm(p => ({ ...p, effectiveTo: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1 sm:col-span-2">
                <span className="text-xs text-slate-400">Approval Attachment (PDF / Image, max 250 KB)</span>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-white cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    {rateForm.attachment ? 'Replace File' : 'Upload File'}
                    <input type="file" accept=".pdf,.png,.jpg,.jpeg" className="hidden" onChange={handleRateAttachmentUpload} />
                  </label>
                  <span className="text-xs text-slate-400">
                    {rateForm.attachment ? rateForm.attachment.name : 'No file attached'}
                  </span>
                </div>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowRateModal(false)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
              >
                Save Rate Row
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Other Charge Modal */}
      {showOtherChargeModal && selectedClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form onSubmit={handleSaveOtherCharge} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-lg font-bold text-white">
                  {editingOtherCharge ? 'Edit Other Charge' : 'Add Equipment / Tool Rental or Recharge'}
                </h3>
                <p className="text-xs text-slate-400">
                  For {selectedClient.name}. Included automatically in the Monthly Invoice for the selected billing period.
                </p>
              </div>
              <button type="button" onClick={() => setShowOtherChargeModal(false)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            {otherChargeError && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{otherChargeError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <label className="space-y-1 sm:col-span-2">
                <span className="text-xs text-slate-400">Description *</span>
                <input
                  required
                  value={otherChargeForm.description}
                  onChange={e => setOtherChargeForm(p => ({ ...p, description: e.target.value }))}
                  placeholder="e.g. Rental Charge for Equipment / Machine / Tool"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Project / Site (blank = All Sites)</span>
                <select
                  value={otherChargeForm.siteId}
                  onChange={e => setOtherChargeForm(p => ({ ...p, siteId: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                >
                  <option value="">All Sites</option>
                  {clientSites.map(s => (
                    <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
                  ))}
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Billing Period (YYYY-MM) *</span>
                <input
                  required
                  type="month"
                  value={otherChargeForm.billingPeriodKey}
                  onChange={e => setOtherChargeForm(p => ({ ...p, billingPeriodKey: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Unit *</span>
                <select
                  value={otherChargeForm.unit}
                  onChange={e => setOtherChargeForm(p => ({ ...p, unit: e.target.value as OtherChargeUnit }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                >
                  <option value="Month">Month</option>
                  <option value="Day">Day</option>
                  <option value="HR">HR</option>
                  <option value="Lump Sum">Lump Sum</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Quantity (decimals allowed, e.g. 1.9) *</span>
                <input
                  required
                  type="number"
                  step="0.01"
                  min={0.01}
                  value={otherChargeForm.quantity}
                  onChange={e => setOtherChargeForm(p => ({ ...p, quantity: Number(e.target.value) }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">Unit Rate (QAR) *</span>
                <input
                  required
                  type="number"
                  step="0.01"
                  min={0.01}
                  value={otherChargeForm.unitRateQAR}
                  onChange={e => setOtherChargeForm(p => ({ ...p, unitRateQAR: Number(e.target.value) }))}
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-emerald-300 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs text-slate-400">PO Reference</span>
                <input
                  value={otherChargeForm.poRef}
                  onChange={e => setOtherChargeForm(p => ({ ...p, poRef: e.target.value }))}
                  placeholder="Optional PO / LPO ref"
                  className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
              </label>
              <div className="sm:col-span-2 flex items-center justify-between bg-slate-950/70 border border-slate-800 rounded-lg px-3 py-2 text-xs">
                <span className="text-slate-400">Calculated Line Amount</span>
                <span className="font-mono font-bold text-emerald-300">
                  QAR {roundMoney2((Number(otherChargeForm.quantity) || 0) * (Number(otherChargeForm.unitRateQAR) || 0)).toFixed(2)}
                </span>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowOtherChargeModal(false)}
                className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm cursor-pointer"
              >
                Save Other Charge
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
