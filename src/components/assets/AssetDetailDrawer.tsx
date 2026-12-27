import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Calendar,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  History,
  MapPin,
  Package,
  Printer,
  QrCode,
  RotateCcw,
  Shield,
  Tag,
  Trash2,
  TrendingDown,
  Upload,
  User,
  UserCheck,
  Wrench,
  X
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import { AssetDisposalReason, CompanyAsset } from '../../types';
import { calculateAssetDepreciation, isVehicleAsset } from '../../utils/assetDepreciation';
import {
  buildAssetHandoverVoucherHtml,
  buildAssetTagStickerHtml,
  compressAssetImage,
  formatQAR,
  getAssetCurrentUser,
  getAssetCustodian,
  getAssetPurchaseValueQAR,
  getQatarTodayISO,
  printHtmlSafely
} from '../../utils/assetManagementUtils';
import { buildAssetQRPayload, generateQRCodeDataURL } from '../../utils/qrCodeGenerator';
import { QRCodeModal } from '../QRCodeModal';
import { EmployeeSearchPicker } from '../EmployeeSearchPicker';

interface AssetDetailDrawerProps {
  asset: CompanyAsset | null;
  canEdit: boolean;
  onClose: () => void;
}

export const AssetDetailDrawer: React.FC<AssetDetailDrawerProps> = ({
  asset: initialAsset,
  canEdit,
  onClose
}) => {
  const {
    assets,
    company,
    employees,
    departments,
    projects,
    workLocations,
    assetSettings,
    fleetMaintenanceRecords,
    fleetServiceRecords,
    updateAsset,
    issueAssetToEmployee,
    returnAsset,
    submitAssetTransfer,
    submitAssetDisposal,
    currentUser,
    currentRole
  } = useHR();

  // Always read live asset from context so updates reflect immediately
  const asset = useMemo(
    () => (initialAsset ? assets.find(a => a.id === initialAsset.id) || initialAsset : null),
    [initialAsset, assets]
  );

  const [innerTab, setInnerTab] = useState<'overview' | 'custody' | 'maintenance' | 'depreciation' | 'audit'>('overview');
  const [showQrModal, setShowQrModal] = useState(false);
  const [activeActionModal, setActiveActionModal] = useState<'none' | 'issue' | 'transfer' | 'return' | 'verify' | 'dispose'>('none');
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  // Action form states
  const [targetLocation, setTargetLocation] = useState(asset?.storageLocation || '');
  const [custodianId, setCustodianId] = useState('');
  const [currentUserId, setCurrentUserId] = useState('');
  const [targetDept, setTargetDept] = useState(asset?.department || '');
  const [targetProj, setTargetProj] = useState(asset?.project || '');
  const [targetCostCenter, setTargetCostCenter] = useState(asset?.costCenter || '');
  const [expectedReturnDate, setExpectedReturnDate] = useState('');
  const [accessories, setAccessories] = useState('');
  const [actionCondition, setActionCondition] = useState<CompanyAsset['condition']>(asset?.condition || 'Good');
  const [actionNotes, setActionNotes] = useState('');
  const [returnOdometer, setReturnOdometer] = useState(asset?.currentOdometerKm !== undefined ? String(asset.currentOdometerKm) : '');

  // Verification quick-record state
  const [verifyLocation, setVerifyLocation] = useState(asset?.storageLocation || '');
  const [verifyCondition, setVerifyCondition] = useState<CompanyAsset['condition']>(asset?.condition || 'Good');
  const [verifyNotes, setVerifyNotes] = useState('');

  // Disposal form state
  const [disposalReason, setDisposalReason] = useState<AssetDisposalReason>('Obsolete');
  const [disposalDate, setDisposalDate] = useState(getQatarTodayISO());
  const [saleValueQAR, setSaleValueQAR] = useState('0');
  const [buyerRecipient, setBuyerRecipient] = useState('');
  const [disposalNotes, setDisposalNotes] = useState('');

  const locationOptions = useMemo(() => {
    const s = new Set<string>(assetSettings.savedLocations || []);
    (workLocations || []).forEach(w => { if (w.name) s.add(w.name); });
    assets.forEach(a => { if (a.storageLocation) s.add(a.storageLocation); });
    return Array.from(s).filter(Boolean).sort();
  }, [assetSettings.savedLocations, workLocations, assets]);

  if (!asset) return null;

  const todayISO = getQatarTodayISO();
  const custodian = getAssetCustodian(asset);
  const curUser = getAssetCurrentUser(asset);
  const dep = calculateAssetDepreciation(asset);
  const purchaseVal = getAssetPurchaseValueQAR(asset);
  const isVeh = isVehicleAsset(asset);
  const qrPayload = buildAssetQRPayload(asset, company?.name);

  // Build Year-by-Year depreciation projection table
  const yearlySchedule = useMemo(() => {
    const rows: Array<{ year: number; openingNBV: number; depreciationQAR: number; closingNBV: number }> = [];
    const rate = Math.max(0, Math.min(100, Number(asset.annualDepreciationPct) || 0));
    const salvage = Math.max(0, Number(asset.salvageValueQAR) || 0);
    if (purchaseVal <= 0 || rate <= 0) return rows;

    let nbv = purchaseVal;
    const startYear = asset.purchaseDate ? parseInt(asset.purchaseDate.slice(0, 4), 10) : 2026;
    const annualAmt = (purchaseVal * rate) / 100;
    for (let i = 0; i < 10 && nbv > salvage; i++) {
      const depAmt = Math.min(annualAmt, Math.max(0, nbv - salvage));
      const closing = Math.max(salvage, nbv - depAmt);
      rows.push({
        year: startYear + i,
        openingNBV: Math.round(nbv * 100) / 100,
        depreciationQAR: Math.round(depAmt * 100) / 100,
        closingNBV: Math.round(closing * 100) / 100
      });
      nbv = closing;
    }
    return rows;
  }, [asset.annualDepreciationPct, asset.salvageValueQAR, asset.purchaseDate, purchaseVal]);

  const relatedVehicleMaintenance = useMemo(() => {
    if (!isVeh) return [];
    const maint = fleetMaintenanceRecords
      .filter(m => m.vehicleId === asset.id)
      .map(m => ({ id: m.id, date: m.date, type: m.maintenanceType, desc: m.description, cost: m.costQAR, vendor: m.vendor }));
    const serv = fleetServiceRecords
      .filter(s => s.vehicleId === asset.id)
      .map(s => ({ id: s.id, date: s.outDate || s.scheduledDate, type: `Service (${s.status})`, desc: s.workDescription, cost: s.totalCostQAR, vendor: s.workshopVendor }));
    return [...maint, ...serv].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
  }, [isVeh, fleetMaintenanceRecords, fleetServiceRecords, asset.id]);

  const openAction = (kind: typeof activeActionModal) => {
    setActionError(null);
    setActionNotice(null);
    setTargetLocation(asset.storageLocation || locationOptions[0] || '');
    setCustodianId(kind === 'issue' ? '' : (custodian.id || ''));
    setCurrentUserId(kind === 'issue' ? '' : (curUser.id || ''));
    setTargetDept(asset.department || '');
    setTargetProj(asset.project || '');
    setTargetCostCenter(asset.costCenter || '');
    setActionCondition(asset.condition || 'Good');
    setActionNotes('');
    setAccessories('');
    setExpectedReturnDate('');
    setVerifyLocation(asset.storageLocation || '');
    setVerifyCondition(asset.condition || 'Good');
    setVerifyNotes('');
    setSaleValueQAR('0');
    setDisposalDate(todayISO);
    setBuyerRecipient('');
    setDisposalNotes('');
    setActiveActionModal(kind);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setActionError(null);
    try {
      const compressed = await compressAssetImage(file, currentUser?.name || currentRole);
      updateAsset(asset.id, {
        photos: [compressed, ...(asset.photos || [])].slice(0, 6)
      });
      setActionNotice('Asset photo compressed and attached.');
    } catch (err: any) {
      setActionError(err?.message || 'Failed to upload asset photo.');
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleIssueSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetLocation.trim()) {
      setActionError('Physical Location is required before setting status to Issued.');
      return;
    }
    if (!custodianId.trim()) {
      setActionError('Accountable Custodian is mandatory before issuing an asset.');
      return;
    }
    const custEmp = employees.find(em => em.id === custodianId);
    const userEmp = currentUserId ? employees.find(em => em.id === currentUserId) : custEmp;

    issueAssetToEmployee(asset.id, custodianId, expectedReturnDate || undefined, actionNotes || undefined, {
      storageLocation: targetLocation.trim(),
      workLocation: targetLocation.trim(),
      department: targetDept || custEmp?.department,
      project: targetProj || custEmp?.project,
      costCenter: targetCostCenter || undefined,
      conditionOnIssue: actionCondition,
      accessoriesIncluded: accessories || undefined,
      currentUserId: userEmp?.id || custEmp?.id,
      currentUserName: userEmp?.name || custEmp?.name,
      currentUserEmpNo: userEmp?.empNo || custEmp?.empNo
    });
    setActiveActionModal('none');
    setActionNotice(`Asset issued to ${custEmp?.name || 'Custodian'} at ${targetLocation}.`);
  };

  const handleTransferSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetLocation.trim() || !custodianId.trim()) {
      setActionError('Target Location and New Custodian are mandatory.');
      return;
    }
    if (!actionNotes.trim()) {
      setActionError('Please enter a reason / justification for this transfer.');
      return;
    }
    const custEmp = employees.find(em => em.id === custodianId);
    if (!custEmp) {
      setActionError('Please select a valid Custodian employee.');
      return;
    }
    const userEmp = currentUserId ? employees.find(em => em.id === currentUserId) : custEmp;

    const res = submitAssetTransfer({
      assetId: asset.id,
      requestType: asset.status === 'Issued' ? 'Transfer' : 'Issue',
      toLocation: targetLocation.trim(),
      toCustodianId: custEmp.id,
      toCustodianName: custEmp.name,
      toCustodianEmpNo: custEmp.empNo,
      toCurrentUserId: userEmp?.id || custEmp.id,
      toCurrentUserName: userEmp?.name || custEmp.name,
      toCurrentUserEmpNo: userEmp?.empNo || custEmp.empNo,
      toDepartment: targetDept || custEmp.department,
      toProject: targetProj || custEmp.project,
      toCostCenter: targetCostCenter || asset.costCenter,
      transferDate: todayISO,
      expectedReturnDate: expectedReturnDate || undefined,
      condition: actionCondition,
      accessoriesIncluded: accessories || undefined,
      reason: actionNotes.trim()
    });
    if (!res.ok) {
      setActionError(res.message || 'Transfer submission failed.');
      return;
    }
    setActiveActionModal('none');
    setActionNotice(
      res.record?.status === 'Approved'
        ? `Transfer ${res.record.transferNumber} completed immediately.`
        : `Transfer ${res.record?.transferNumber} submitted (${res.record?.status}). Approve in Asset Protocol & Workflows.`
    );
  };

  const handleReturnSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    returnAsset(asset.id, actionCondition, actionNotes || 'Returned to Store / Pool', {
      odometerOnReturn: returnOdometer ? Number(returnOdometer) : undefined,
      returnDate: todayISO,
      returnedBy: currentUser?.name || currentRole
    });
    setActiveActionModal('none');
    setActionNotice('Asset returned to Available pool and custody history updated.');
  };

  const handleVerifySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const actorName = currentUser?.name || currentRole || 'Inspector';
    updateAsset(asset.id, {
      storageLocation: verifyLocation.trim() || asset.storageLocation,
      condition: verifyCondition,
      lastVerifiedDate: todayISO,
      lastVerifiedBy: actorName,
      lastVerificationResult: 'Found',
      auditTrail: [
        {
          id: `audt-${Date.now()}`,
          timestamp: new Date().toISOString(),
          actor: actorName,
          actorRole: currentRole,
          action: 'Verified',
          notes: `Spot physical verification passed at ${verifyLocation || asset.storageLocation || 'Site'}${verifyNotes ? ' — ' + verifyNotes : ''}`
        },
        ...(asset.auditTrail || [])
      ].slice(0, 100)
    });
    setActiveActionModal('none');
    setActionNotice(`Asset verified on ${todayISO}.`);
  };

  const handleDisposeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!disposalNotes.trim()) {
      setActionError('Please enter disposal justification / reference details.');
      return;
    }
    const res = submitAssetDisposal({
      assetId: asset.id,
      reason: disposalReason,
      saleValueQAR: Number(saleValueQAR) || 0,
      disposalDate,
      buyerOrRecipient: buyerRecipient.trim() || undefined,
      notes: disposalNotes.trim()
    });
    if (!res.ok) {
      setActionError(res.message || 'Disposal request failed.');
      return;
    }
    setActiveActionModal('none');
    setActionNotice(`Disposal request ${res.record?.disposalNumber} submitted for GM & Accounts approval.`);
  };

  const handlePrintHandover = () => {
    const html = buildAssetHandoverVoucherHtml({
      company,
      asset,
      voucherType: asset.status === 'Issued' ? 'ISSUE / HANDOVER VOUCHER' : 'ASSET RETURN RECEIPT',
      voucherNo: asset.lastIssuanceId || `HOV-${asset.assetCode}`,
      actionDate: asset.issueDate || asset.ownershipSince || todayISO,
      custodianName: custodian.name || 'Store / Pool',
      custodianEmpNo: custodian.empNo,
      currentUserName: curUser.name,
      currentUserEmpNo: curUser.empNo,
      location: asset.storageLocation || 'Central Store',
      project: asset.project,
      department: asset.department,
      condition: asset.condition,
      expectedReturnDate: asset.expectedReturnDate,
      issuedBy: currentUser?.name || 'Store & Asset Officer',
      notes: asset.notes
    });
    printHtmlSafely(html);
  };

  const handlePrintSticker = async () => {
    const qrDataUrl = await generateQRCodeDataURL(qrPayload, 220);
    const html = buildAssetTagStickerHtml({ company, asset, qrDataUrl });
    printHtmlSafely(html);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex justify-end">
      <div className="w-full max-w-4xl bg-slate-900 border-l border-slate-800 h-full flex flex-col shadow-2xl overflow-hidden">
        {/* Top Bar */}
        <div className="px-5 py-4 border-b border-slate-800 bg-slate-950/80 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 font-mono text-xs font-bold">
                {asset.assetCode}
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-slate-800 text-slate-300 text-[11px] font-semibold">
                {asset.category}{asset.subCategory ? ` • ${asset.subCategory}` : ''}
              </span>
              <span
                className={`px-2 py-0.5 rounded-lg text-[11px] font-bold border ${
                  asset.status === 'Available'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : asset.status === 'Issued'
                      ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                      : asset.status === 'Under Maintenance'
                        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                }`}
              >
                {asset.status}
              </span>
            </div>
            <h2 className="text-lg font-extrabold text-white truncate mt-1">{asset.name}</h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
            aria-label="Close drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sticky Location & Ownership Block (ALWAYS VISIBLE AT TOP) */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 border-b border-cyan-500/30 shrink-0">
          <div className="text-[10px] font-bold uppercase tracking-wider text-cyan-400 mb-2 flex items-center gap-1.5">
            <MapPin className="w-3.5 h-3.5" />
            <span>Location & Ownership Control Block</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-2.5 py-2">
              <div className="text-[10px] text-slate-400">Location (Site/Room/Yard)</div>
              <div className="font-bold text-white truncate mt-0.5" title={asset.storageLocation || 'Unassigned'}>
                {asset.storageLocation || 'Unassigned'}
              </div>
            </div>
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-2.5 py-2">
              <div className="text-[10px] text-slate-400">Accountable Custodian</div>
              <div className="font-bold text-amber-300 truncate mt-0.5" title={custodian.name || 'Store / Pool'}>
                {custodian.name ? `${custodian.name}` : 'Store / Unassigned'}
              </div>
            </div>
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-2.5 py-2">
              <div className="text-[10px] text-slate-400">Current User</div>
              <div className="font-bold text-cyan-300 truncate mt-0.5" title={curUser.name || 'Store Pool'}>
                {curUser.name || 'Same / Pool'}
              </div>
            </div>
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-2.5 py-2">
              <div className="text-[10px] text-slate-400">Dept / Project / CC</div>
              <div className="font-semibold text-slate-200 truncate mt-0.5">
                {[asset.department, asset.project, asset.costCenter].filter(Boolean).join(' • ') || 'General'}
              </div>
            </div>
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-2.5 py-2">
              <div className="text-[10px] text-slate-400">Assigned Since</div>
              <div className="font-mono text-slate-200 mt-0.5">
                {asset.ownershipSince || asset.issueDate || '—'}
              </div>
            </div>
            <div className="bg-slate-950/80 border border-slate-800 rounded-xl px-2.5 py-2">
              <div className="text-[10px] text-slate-400">Expected Return</div>
              <div className="font-mono text-slate-200 mt-0.5">
                {asset.expectedReturnDate || 'Ongoing'}
              </div>
            </div>
          </div>

          {/* Action Strip */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {canEdit && asset.status !== 'Disposed' && (
              <>
                {asset.status === 'Available' && (
                  <button
                    type="button"
                    onClick={() => openAction('issue')}
                    className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Issue Asset</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openAction('transfer')}
                  className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5" />
                  <span>Transfer Custody</span>
                </button>
                {asset.status === 'Issued' && (
                  <button
                    type="button"
                    onClick={() => openAction('return')}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Return to Store</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const nextStatus = asset.status === 'Under Maintenance' ? (custodian.id ? 'Issued' : 'Available') : 'Under Maintenance';
                    updateAsset(asset.id, { status: nextStatus });
                    setActionNotice(`Status updated to "${nextStatus}".`);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5 text-amber-400" />
                  <span>{asset.status === 'Under Maintenance' ? 'Complete Maintenance' : 'Send for Maintenance'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAction('verify')}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ClipboardCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Record Verification</span>
                </button>
                <button
                  type="button"
                  onClick={() => openAction('dispose')}
                  className="px-3 py-1.5 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 border border-rose-500/40 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Dispose / Write-Off</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handlePrintHandover}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-cyan-400" />
              <span>Print Handover Form</span>
            </button>
            <button
              type="button"
              onClick={handlePrintSticker}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Tag className="w-3.5 h-3.5 text-amber-400" />
              <span>Print Asset Tag</span>
            </button>
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5 text-purple-400" />
              <span>QR Tag</span>
            </button>
          </div>

          {actionNotice && (
            <div className="mt-2.5 p-2 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs flex items-center justify-between">
              <span>{actionNotice}</span>
              <button type="button" onClick={() => setActionNotice(null)} className="text-emerald-300 hover:text-white"><X className="w-3.5 h-3.5" /></button>
            </div>
          )}
        </div>

        {/* Inner Tabs */}
        <div className="px-5 py-2 border-b border-slate-800 bg-slate-900 flex items-center gap-1.5 overflow-x-auto shrink-0">
          {[
            { id: 'overview', label: 'Overview & Photos', icon: Package },
            { id: 'custody', label: `Custody & Transfers (${asset.custodyHistory?.length || 0})`, icon: User },
            { id: 'maintenance', label: 'Maintenance & Docs', icon: Wrench },
            { id: 'depreciation', label: 'Depreciation Schedule', icon: TrendingDown },
            { id: 'audit', label: `Audit Trail (${asset.auditTrail?.length || 0})`, icon: History }
          ].map(t => {
            const Icon = t.icon;
            const active = innerTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setInnerTab(t.id as any)}
                className={`px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition ${
                  active
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Inline Action Form Panel */}
          {activeActionModal !== 'none' && (
            <div className="bg-slate-950 border border-amber-500/40 rounded-2xl p-4 space-y-3 shadow-xl">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <h3 className="text-sm font-bold text-amber-300">
                  {activeActionModal === 'issue' && 'Issue Asset to Custodian & Location'}
                  {activeActionModal === 'transfer' && 'Submit Asset Custody Transfer'}
                  {activeActionModal === 'return' && 'Return Asset to Store / Pool'}
                  {activeActionModal === 'verify' && 'Record Physical Verification'}
                  {activeActionModal === 'dispose' && 'Submit Asset Disposal / Write-Off Request'}
                </h3>
                <button type="button" onClick={() => setActiveActionModal('none')} className="text-slate-400 hover:text-white cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              {actionError && (
                <div className="p-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 text-rose-200 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}

              {(activeActionModal === 'issue' || activeActionModal === 'transfer') && (
                <form onSubmit={activeActionModal === 'issue' ? handleIssueSubmit : handleTransferSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Physical Location *</label>
                    <input
                      list="tc-asset-locations-drawer"
                      value={targetLocation}
                      onChange={e => setTargetLocation(e.target.value)}
                      placeholder="Select or type location..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                      required
                    />
                    <datalist id="tc-asset-locations-drawer">
                      {locationOptions.map(l => <option key={l} value={l} />)}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Accountable Custodian *</label>
                    <EmployeeSearchPicker
                      employees={employees}
                      selectedEmployeeId={custodianId}
                      onSelectEmployee={(emp) => {
                        setCustodianId(emp.id);
                        if (!targetDept) setTargetDept(emp.department || '');
                        if (!targetProj) setTargetProj(emp.project || '');
                      }}
                      label=""
                      placeholder="Select Custodian..."
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Current User (optional if same)</label>
                    <EmployeeSearchPicker
                      employees={employees}
                      selectedEmployeeId={currentUserId}
                      onSelectEmployee={(emp) => setCurrentUserId(emp.id)}
                      label=""
                      required={false}
                      placeholder="Same as Custodian or pick user..."
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Condition</label>
                    <select
                      value={actionCondition}
                      onChange={e => setActionCondition(e.target.value as any)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    >
                      <option value="New">New</option>
                      <option value="Good">Good</option>
                      <option value="Fair">Fair</option>
                      <option value="Damaged">Damaged</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Department</label>
                    <select
                      value={targetDept}
                      onChange={e => setTargetDept(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    >
                      <option value="">Keep / Auto</option>
                      {departments.map(d => <option key={d.id} value={d.name}>{d.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Project</label>
                    <select
                      value={targetProj}
                      onChange={e => setTargetProj(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    >
                      <option value="">Keep / General</option>
                      {projects.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Expected Return Date (optional)</label>
                    <input
                      type="date"
                      value={expectedReturnDate}
                      onChange={e => setExpectedReturnDate(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Accessories Included</label>
                    <input
                      type="text"
                      value={accessories}
                      onChange={e => setAccessories(e.target.value)}
                      placeholder="Charger, bag, keys, case..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-slate-400 mb-1 font-semibold">
                      {activeActionModal === 'transfer' ? 'Transfer Reason / Justification *' : 'Handover Notes'}
                    </label>
                    <input
                      type="text"
                      value={actionNotes}
                      onChange={e => setActionNotes(e.target.value)}
                      placeholder={activeActionModal === 'transfer' ? 'Site mobilization / role handover...' : 'Optional issuance notes...'}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                      required={activeActionModal === 'transfer'}
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end gap-2">
                    <button type="button" onClick={() => setActiveActionModal('none')} className="px-3 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer">
                      Cancel
                    </button>
                    <button type="submit" className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold cursor-pointer">
                      {activeActionModal === 'issue' ? 'Confirm Issue' : 'Submit Transfer'}
                    </button>
                  </div>
                </form>
              )}

              {activeActionModal === 'return' && (
                <form onSubmit={handleReturnSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Return Condition</label>
                    <select
                      value={actionCondition}
                      onChange={e => setActionCondition(e.target.value as any)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    >
                      <option value="New">New</option>
                      <option value="Good">Good</option>
                      <option value="Fair">Fair</option>
                      <option value="Damaged">Damaged</option>
                    </select>
                  </div>
                  {isVeh && (
                    <div>
                      <label className="block text-slate-400 mb-1 font-semibold">Odometer on Return (km)</label>
                      <input
                        type="number"
                        min={0}
                        value={returnOdometer}
                        onChange={e => setReturnOdometer(e.target.value)}
                        className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                      />
                    </div>
                  )}
                  <div className="sm:col-span-2">
                    <label className="block text-slate-400 mb-1 font-semibold">Return Inspection Notes</label>
                    <input
                      type="text"
                      value={actionNotes}
                      onChange={e => setActionNotes(e.target.value)}
                      placeholder="Verified condition & accessories..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end gap-2">
                    <button type="button" onClick={() => setActiveActionModal('none')} className="px-3 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer">Cancel</button>
                    <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer">Confirm Return</button>
                  </div>
                </form>
              )}

              {activeActionModal === 'verify' && (
                <form onSubmit={handleVerifySubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Verified Location</label>
                    <input
                      list="tc-asset-locations-drawer"
                      value={verifyLocation}
                      onChange={e => setVerifyLocation(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Verified Condition</label>
                    <select
                      value={verifyCondition}
                      onChange={e => setVerifyCondition(e.target.value as any)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    >
                      <option value="New">New</option>
                      <option value="Good">Good</option>
                      <option value="Fair">Fair</option>
                      <option value="Damaged">Damaged</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-slate-400 mb-1 font-semibold">Verification Notes</label>
                    <input
                      type="text"
                      value={verifyNotes}
                      onChange={e => setVerifyNotes(e.target.value)}
                      placeholder="Physical tag checked & confirmed..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end gap-2">
                    <button type="button" onClick={() => setActiveActionModal('none')} className="px-3 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer">Cancel</button>
                    <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer">Save Verification</button>
                  </div>
                </form>
              )}

              {activeActionModal === 'dispose' && (
                <form onSubmit={handleDisposeSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Disposal Reason *</label>
                    <select
                      value={disposalReason}
                      onChange={e => setDisposalReason(e.target.value as AssetDisposalReason)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    >
                      <option value="Sold">Sold</option>
                      <option value="Scrapped">Scrapped</option>
                      <option value="Lost">Lost</option>
                      <option value="Stolen">Stolen</option>
                      <option value="Donated">Donated</option>
                      <option value="Obsolete">Obsolete</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Disposal Date *</label>
                    <input
                      type="date"
                      value={disposalDate}
                      max={todayISO}
                      onChange={e => setDisposalDate(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Sale / Scrap Value (QAR)</label>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={saleValueQAR}
                      onChange={e => setSaleValueQAR(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Buyer / Recipient (if Sold/Donated)</label>
                    <input
                      type="text"
                      value={buyerRecipient}
                      onChange={e => setBuyerRecipient(e.target.value)}
                      placeholder="Optional..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-slate-400 mb-1 font-semibold">Justification / Police or Scrap Ref *</label>
                    <input
                      type="text"
                      value={disposalNotes}
                      onChange={e => setDisposalNotes(e.target.value)}
                      placeholder="Explain reason, attach/cite survey or police report..."
                      className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white"
                      required
                    />
                  </div>
                  <div className="sm:col-span-2 flex justify-end gap-2">
                    <button type="button" onClick={() => setActiveActionModal('none')} className="px-3 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold cursor-pointer">Cancel</button>
                    <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer">Submit for GM & Accounts Approval</button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* TAB 1: OVERVIEW */}
          {innerTab === 'overview' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-2.5">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-amber-400">Specification & Identification</h4>
                  <div className="grid grid-cols-2 gap-2">
                    <div><span className="text-slate-400">Asset Tag:</span><div className="font-mono font-bold text-white">{asset.assetCode}</div></div>
                    <div><span className="text-slate-400">Serial Number:</span><div className="font-mono text-slate-200">{asset.serialNumber || 'N/A'}</div></div>
                    <div><span className="text-slate-400">Make / Brand:</span><div className="text-slate-200">{asset.make || '—'}</div></div>
                    <div><span className="text-slate-400">Model:</span><div className="text-slate-200">{asset.model || asset.makeModel || '—'}</div></div>
                    <div><span className="text-slate-400">Condition:</span><div className="text-emerald-300 font-semibold">{asset.condition}</div></div>
                    <div><span className="text-slate-400">Last Verified:</span><div className="font-mono text-slate-200">{asset.lastVerifiedDate || 'Never'}</div></div>
                    {isVeh && (
                      <>
                        <div><span className="text-slate-400">Plate Number:</span><div className="font-mono font-bold text-amber-300">{asset.plateNumber || '—'}</div></div>
                        <div><span className="text-slate-400">Odometer:</span><div className="font-mono text-cyan-300">{asset.currentOdometerKm?.toLocaleString() || '0'} km</div></div>
                      </>
                    )}
                  </div>
                </div>

                <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-2.5">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">Acquisition, Valuation & Warranty</h4>
                  <div className="grid grid-cols-2 gap-2">
                    <div><span className="text-slate-400">Purchase Date:</span><div className="font-mono text-slate-200">{asset.purchaseDate || '—'}</div></div>
                    <div><span className="text-slate-400">Supplier / Vendor:</span><div className="text-slate-200">{asset.supplier || '—'}</div></div>
                    <div><span className="text-slate-400">Invoice / PO No:</span><div className="font-mono text-slate-200">{[asset.invoiceNo, asset.poNumber].filter(Boolean).join(' / ') || '—'}</div></div>
                    <div><span className="text-slate-400">Purchase Value:</span><div className="font-mono font-bold text-amber-300">{formatQAR(purchaseVal, 2)}</div></div>
                    <div><span className="text-slate-400">Depreciation %/yr:</span><div className="font-mono text-slate-200">{asset.annualDepreciationPct ?? 0}%</div></div>
                    <div><span className="text-slate-400">Current Book Value:</span><div className="font-mono font-bold text-emerald-300">{formatQAR(dep.currentValue, 2)}</div></div>
                    <div><span className="text-slate-400">Warranty Start:</span><div className="font-mono text-slate-200">{asset.warrantyStartDate || '—'}</div></div>
                    <div><span className="text-slate-400">Warranty End:</span><div className="font-mono text-slate-200">{asset.warrantyEndDate || '—'}</div></div>
                  </div>
                </div>
              </div>

              {asset.disposalInfo && (
                <div className="bg-rose-950/40 border border-rose-500/40 rounded-2xl p-4 text-xs space-y-1">
                  <div className="font-bold text-rose-300 uppercase tracking-wider">Disposed Asset Record ({asset.disposalInfo.disposalNumber || asset.disposalInfo.reason})</div>
                  <div className="text-slate-200">
                    Reason: <strong>{asset.disposalInfo.reason}</strong> • Disposal Date: <span className="font-mono">{asset.disposalInfo.disposalDate}</span> • Sale Value: <span className="font-mono">{formatQAR(asset.disposalInfo.saleValueQAR || 0, 2)}</span> • Approved By: {asset.disposalInfo.approvedBy || 'GM / Accounts'}
                  </div>
                  {asset.disposalInfo.notes && <div className="text-slate-300">{asset.disposalInfo.notes}</div>}
                </div>
              )}

              {/* Photos Section */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5">
                    <Camera className="w-4 h-4" />
                    <span>Asset Photos ({asset.photos?.length || 0})</span>
                  </h4>
                  {canEdit && (
                    <label className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-semibold text-white flex items-center gap-1.5 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-cyan-400" />
                      <span>{uploadingPhoto ? 'Compressing...' : 'Upload Photo'}</span>
                      <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" disabled={uploadingPhoto} />
                    </label>
                  )}
                </div>
                {(asset.photos || []).length === 0 ? (
                  <div className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-800 rounded-xl">
                    No photos attached yet. Upload compressed photos for audit & handover verification.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {(asset.photos || []).map(p => (
                      <div key={p.id} className="relative group rounded-xl overflow-hidden border border-slate-800 bg-slate-900">
                        {(p.dataUrl || p.url) && (
                          <img src={p.dataUrl || p.url} alt={p.name} className="w-full h-32 object-cover" />
                        )}
                        <div className="p-2 text-[10px] text-slate-300 truncate">{p.name}</div>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => updateAsset(asset.id, { photos: (asset.photos || []).filter(x => x.id !== p.id) })}
                            className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-slate-950/80 text-rose-300 opacity-0 group-hover:opacity-100 transition cursor-pointer"
                            title="Remove photo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {asset.notes && (
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 text-xs text-slate-300">
                  <span className="text-slate-400 font-semibold block mb-1">Notes</span>
                  {asset.notes}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: CUSTODY & TRANSFER HISTORY */}
          {innerTab === 'custody' && (
            <div className="space-y-3">
              {(asset.custodyHistory || []).length === 0 ? (
                <div className="text-xs text-slate-500 py-8 text-center bg-slate-950/50 border border-slate-800 rounded-2xl">
                  No prior custody or transfer records logged for this asset.
                </div>
              ) : (
                (asset.custodyHistory || []).map(h => (
                  <div key={h.id} className="p-3.5 rounded-2xl bg-slate-950/70 border border-slate-800 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">{h.recipientName} (#{h.recipientEmpNo})</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${h.status === 'Issued' ? 'bg-cyan-500/20 text-cyan-300' : 'bg-emerald-500/20 text-emerald-300'}`}>
                        {h.status}
                      </span>
                    </div>
                    <div className="text-slate-400">
                      Voucher: <span className="font-mono text-slate-200">{h.voucherNumber || 'Direct'}</span> • Location: {h.workLocation || '—'} • Project: {h.project || '—'}
                    </div>
                    <div className="text-slate-400 font-mono">
                      Issued: {h.issueDate} {h.returnDate ? `• Returned: ${h.returnDate}` : h.expectedReturnDate ? `• Due: ${h.expectedReturnDate}` : ''}
                    </div>
                    {(h.issueNotes || h.returnNotes) && (
                      <div className="text-slate-300 pt-1">{h.returnNotes || h.issueNotes}</div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: MAINTENANCE & DOCUMENTS */}
          {innerTab === 'maintenance' && (
            <div className="space-y-4 text-xs">
              {isVeh && (asset.documentReminders || []).length > 0 && (
                <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-2">
                  <h4 className="font-bold text-amber-400 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5" />
                    <span>Vehicle Compliance Documents</span>
                  </h4>
                  {(asset.documentReminders || []).map(doc => (
                    <div key={doc.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                      <div>
                        <div className="font-bold text-white">{doc.docType}</div>
                        <div className="text-slate-400">Ref: {doc.docNumber || doc.policyNumber || '—'} {doc.provider ? `• ${doc.provider}` : ''}</div>
                      </div>
                      <div className="font-mono text-amber-300">Exp: {doc.expiryDate}</div>
                    </div>
                  ))}
                </div>
              )}

              <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-2">
                <h4 className="font-bold text-cyan-400 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Maintenance & Service History</span>
                </h4>
                {relatedVehicleMaintenance.length === 0 ? (
                  <div className="text-slate-500 py-4 text-center">No maintenance or repair records linked to this asset.</div>
                ) : (
                  relatedVehicleMaintenance.map(m => (
                    <div key={m.id} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-900 border border-slate-800">
                      <div>
                        <div className="font-bold text-white">{m.type}</div>
                        <div className="text-slate-400">{m.desc} {m.vendor ? `• ${m.vendor}` : ''}</div>
                      </div>
                      <div className="text-right font-mono">
                        <div className="text-emerald-300 font-bold">{formatQAR(m.cost, 2)}</div>
                        <div className="text-[10px] text-slate-400">{m.date}</div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* TAB 4: DEPRECIATION SCHEDULE */}
          {innerTab === 'depreciation' && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                  <div className="text-slate-400 text-[10px]">Purchase Cost</div>
                  <div className="font-mono font-bold text-amber-300 text-sm mt-0.5">{formatQAR(dep.purchaseValue, 2)}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                  <div className="text-slate-400 text-[10px]">Annual Rate</div>
                  <div className="font-mono font-bold text-white text-sm mt-0.5">{dep.annualDepreciationPct}% / yr</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                  <div className="text-slate-400 text-[10px]">Accumulated Depr.</div>
                  <div className="font-mono font-bold text-rose-300 text-sm mt-0.5">{formatQAR(dep.accumulatedDepreciation, 2)}</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                  <div className="text-slate-400 text-[10px]">Today&apos;s Book Value (NBV)</div>
                  <div className="font-mono font-bold text-emerald-300 text-sm mt-0.5">{formatQAR(dep.currentValue, 2)}</div>
                </div>
              </div>

              {yearlySchedule.length === 0 ? (
                <div className="p-6 text-center text-slate-500 bg-slate-950/60 border border-slate-800 rounded-2xl">
                  Set Purchase Value &gt; 0 and Annual Depreciation % &gt; 0 to generate year-by-year schedule.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-800 rounded-2xl">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950 text-slate-400 uppercase text-[10px]">
                      <tr>
                        <th className="px-3 py-2">Year</th>
                        <th className="px-3 py-2 text-right">Opening NBV</th>
                        <th className="px-3 py-2 text-right">Annual Depr.</th>
                        <th className="px-3 py-2 text-right">Closing NBV</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {yearlySchedule.map(r => (
                        <tr key={r.year} className="hover:bg-slate-800/40">
                          <td className="px-3 py-2 font-mono font-bold text-white">{r.year}</td>
                          <td className="px-3 py-2 text-right font-mono text-slate-300">{formatQAR(r.openingNBV, 2)}</td>
                          <td className="px-3 py-2 text-right font-mono text-rose-300">{formatQAR(r.depreciationQAR, 2)}</td>
                          <td className="px-3 py-2 text-right font-mono text-emerald-300 font-bold">{formatQAR(r.closingNBV, 2)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 5: AUDIT TRAIL */}
          {innerTab === 'audit' && (
            <div className="space-y-2.5 text-xs">
              {(asset.auditTrail || []).length === 0 ? (
                <div className="p-6 text-center text-slate-500 bg-slate-950/60 border border-slate-800 rounded-2xl">
                  No field edits or workflow audit events recorded yet.
                </div>
              ) : (
                (asset.auditTrail || []).map(entry => (
                  <div key={entry.id} className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-amber-300">{entry.action}</span>
                      <span className="font-mono text-[10px] text-slate-400">{entry.timestamp.replace('T', ' ').slice(0, 19)}</span>
                    </div>
                    <div className="text-slate-200 mt-1">
                      {entry.field ? (
                        <>
                          <span className="text-slate-400">{entry.field}:</span>{' '}
                          <span className="line-through text-rose-300/80">{entry.oldValue}</span>{' '}
                          → <span className="text-emerald-300 font-semibold">{entry.newValue}</span>
                        </>
                      ) : (
                        entry.notes
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500 mt-1">
                      By: {entry.actor}{entry.actorRole ? ` (${entry.actorRole})` : ''}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {showQrModal && (
        <QRCodeModal
          isOpen={showQrModal}
          onClose={() => setShowQrModal(false)}
          payload={qrPayload}
          title={`Asset Identification Tag — ${asset.assetCode}`}
          subtitle={`${asset.name} (${asset.category})`}
        />
      )}
    </div>
  );
};
