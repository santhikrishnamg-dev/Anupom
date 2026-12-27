import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  MapPin,
  Plus,
  Printer,
  Settings2,
  ShieldAlert,
  Trash2,
  Upload,
  X,
  XCircle
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import {
  AssetAuditLine,
  AssetAuditSession,
  AssetDisposalReason,
  AssetRegisterSection,
  AssetTransferRequest,
  CompanyAsset
} from '../../types';
import { calculateAssetDepreciation } from '../../utils/assetDepreciation';
import {
  buildAssetHandoverVoucherHtml,
  buildCompanyLetterheadHtml,
  buildSopPrintHtml,
  compressAssetImage,
  DEFAULT_ASSET_PROTOCOL_SETTINGS,
  formatQAR,
  getAssetCustodian,
  getAssetPurchaseValueQAR,
  getQatarTodayISO,
  printHtmlSafely
} from '../../utils/assetManagementUtils';
import { escapeHtml } from '../../utils/qatarDateMoney';
import { EmployeeSearchPicker } from '../EmployeeSearchPicker';
import { DEFAULT_COMPANY_NAME_EN } from '../../utils/companyBrandSync';

interface AssetProtocolWorkflowsTabProps {
  canEdit: boolean;
  onInspectAsset: (asset: CompanyAsset) => void;
}

type ProtocolSubTab = 'sop' | 'transfers' | 'audits' | 'disposals' | 'settings';

export const AssetProtocolWorkflowsTab: React.FC<AssetProtocolWorkflowsTabProps> = ({
  canEdit,
  onInspectAsset
}) => {
  const {
    assets,
    employees,
    departments,
    projects,
    workLocations,
    company,
    assetTransfers,
    assetDisposals,
    assetAudits,
    assetAuditLines,
    assetSettings,
    submitAssetTransfer,
    approveAssetTransferStage,
    rejectAssetTransfer,
    submitAssetDisposal,
    approveAssetDisposalStage,
    rejectAssetDisposal,
    createAssetAudit,
    updateAssetAuditLine,
    completeAssetAudit,
    deleteAssetAudit,
    updateAssetSettings
  } = useHR();

  const [subTab, setSubTab] = useState<ProtocolSubTab>('sop');

  // SOP Editor state
  const [editingSop, setEditingSop] = useState(false);
  const [sopDraft, setSopDraft] = useState(assetSettings.sopSections);
  const [sopSavedMsg, setSopSavedMsg] = useState<string | null>(null);

  // Transfer Modal state
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferFilter, setTransferFilter] = useState<'All' | 'Pending' | 'Approved' | 'Rejected'>('All');
  const [trAssetId, setTrAssetId] = useState('');
  const [trType, setTrType] = useState<AssetTransferRequest['requestType']>('Transfer');
  const [trToLocation, setTrToLocation] = useState('');
  const [trToCustodianId, setTrToCustodianId] = useState('');
  const [trToUserId, setTrToUserId] = useState('');
  const [trToDept, setTrToDept] = useState('');
  const [trToProj, setTrToProj] = useState('');
  const [trReason, setTrReason] = useState('');
  const [trError, setTrError] = useState<string | null>(null);

  // Audit Session state
  const [showNewAuditModal, setShowNewAuditModal] = useState(false);
  const [activeAuditId, setActiveAuditId] = useState<string | null>(() => assetAudits[0]?.id || null);
  const [auditTitle, setAuditTitle] = useState('');
  const [auditCycle, setAuditCycle] = useState(() => `H2 ${new Date().getFullYear()}`);
  const [auditScopeType, setAuditScopeType] = useState<AssetAuditSession['scopeType']>('Full Register');
  const [auditScopeValue, setAuditScopeValue] = useState('All Active Assets');
  const [auditNotes, setAuditNotes] = useState('');
  const [auditLineSearch, setAuditLineSearch] = useState('');

  // Disposal Modal state
  const [showDisposalModal, setShowDisposalModal] = useState(false);
  const [dispAssetId, setDispAssetId] = useState('');
  const [dispReason, setDispReason] = useState<AssetDisposalReason>('Obsolete');
  const [dispDate, setDispDate] = useState(() => getQatarTodayISO());
  const [dispSaleValue, setDispSaleValue] = useState('0');
  const [dispBuyer, setDispBuyer] = useState('');
  const [dispNotes, setDispNotes] = useState('');
  const [dispAttachments, setDispAttachments] = useState<CompanyAsset['attachments']>([]);
  const [dispError, setDispError] = useState<string | null>(null);

  // Reject reason inline modal
  const [rejectTarget, setRejectTarget] = useState<{ kind: 'transfer' | 'disposal'; id: string; refNo: string } | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Settings Master Lists state
  const [newLocationInput, setNewLocationInput] = useState('');
  const [newSubCatSection, setNewSubCatSection] = useState<AssetRegisterSection>('office');
  const [newSubCatInput, setNewSubCatInput] = useState('');
  const [prefixesDraft, setPrefixesDraft] = useState(assetSettings.tagPrefixes);
  const [auditCycleDaysDraft, setAuditCycleDaysDraft] = useState(assetSettings.auditCycleDays);
  const [requireTransferApprDraft, setRequireTransferApprDraft] = useState(assetSettings.requireTransferApproval);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  const locationOptions = useMemo(() => {
    const s = new Set<string>(assetSettings.savedLocations || []);
    (workLocations || []).forEach(w => { if (w.name) s.add(w.name); });
    assets.forEach(a => { if (a.storageLocation) s.add(a.storageLocation); });
    return Array.from(s).filter(Boolean).sort();
  }, [assetSettings.savedLocations, workLocations, assets]);

  const filteredTransfers = useMemo(() => {
    return assetTransfers.filter(t => {
      if (transferFilter === 'Pending') return t.status !== 'Approved' && t.status !== 'Rejected' && t.status !== 'Cancelled';
      if (transferFilter === 'Approved') return t.status === 'Approved';
      if (transferFilter === 'Rejected') return t.status === 'Rejected';
      return true;
    });
  }, [assetTransfers, transferFilter]);

  const activeAudit = useMemo(
    () => assetAudits.find(a => a.id === activeAuditId) || assetAudits[0] || null,
    [assetAudits, activeAuditId]
  );

  const activeAuditLines = useMemo(() => {
    if (!activeAudit) return [];
    const q = auditLineSearch.trim().toLowerCase();
    return assetAuditLines
      .filter(l => l.auditId === activeAudit.id)
      .filter(l => !q || l.assetCode.toLowerCase().includes(q) || l.assetName.toLowerCase().includes(q) || (l.expectedLocation || '').toLowerCase().includes(q));
  }, [activeAudit, assetAuditLines, auditLineSearch]);

  const handleSaveSop = () => {
    updateAssetSettings({ sopSections: sopDraft });
    setEditingSop(false);
    setSopSavedMsg('SOP Protocol updated and synced.');
    setTimeout(() => setSopSavedMsg(null), 3500);
  };

  const handleSubmitTransfer = (e: React.FormEvent) => {
    e.preventDefault();
    setTrError(null);
    const cust = employees.find(emp => emp.id === trToCustodianId);
    const usr = employees.find(emp => emp.id === trToUserId);
    if (!trAssetId || !cust || !trToLocation.trim()) {
      setTrError('Select Asset, Target Location, and Target Accountable Custodian.');
      return;
    }
    const res = submitAssetTransfer({
      assetId: trAssetId,
      requestType: trType,
      toLocation: trToLocation.trim(),
      toCustodianId: cust.id,
      toCustodianName: cust.name,
      toCustodianEmpNo: cust.empNo,
      toCurrentUserId: usr?.id,
      toCurrentUserName: usr?.name,
      toCurrentUserEmpNo: usr?.empNo,
      toDepartment: trToDept.trim() || undefined,
      toProject: trToProj.trim() || undefined,
      reason: trReason.trim() || 'Operational reassignment'
    });
    if (!res.ok) {
      setTrError(res.message || 'Unable to submit transfer request.');
      return;
    }
    setShowTransferModal(false);
    setTrReason('');
  };

  const handleCreateAudit = (e: React.FormEvent) => {
    e.preventDefault();
    const title = auditTitle.trim() || `${auditScopeType} Verification (${auditCycle})`;
    const created = createAssetAudit({
      title,
      cycleName: auditCycle.trim() || 'Periodic Audit',
      scopeType: auditScopeType,
      scopeValue: auditScopeType === 'Full Register' ? 'All Active Assets' : auditScopeValue,
      notes: auditNotes.trim() || undefined
    });
    setActiveAuditId(created.id);
    setShowNewAuditModal(false);
    setAuditTitle('');
    setAuditNotes('');
  };

  const handleSubmitDisposal = (e: React.FormEvent) => {
    e.preventDefault();
    setDispError(null);
    if (!dispAssetId) {
      setDispError('Select an asset to dispose/write off.');
      return;
    }
    const res = submitAssetDisposal({
      assetId: dispAssetId,
      reason: dispReason,
      saleValueQAR: Number(dispSaleValue) || 0,
      disposalDate: dispDate,
      buyerOrRecipient: dispBuyer.trim() || undefined,
      notes: dispNotes.trim() || `Disposal requested (${dispReason})`,
      attachments: dispAttachments
    });
    if (!res.ok) {
      setDispError(res.message || 'Failed to submit disposal request.');
      return;
    }
    setShowDisposalModal(false);
    setDispNotes('');
    setDispBuyer('');
    setDispAttachments([]);
  };

  const handlePrintAuditSheet = (audit: AssetAuditSession, lines: AssetAuditLine[]) => {
    const rows = lines
      .map(
        l => `<tr>
          <td class="mono">${escapeHtml(l.assetCode)}</td>
          <td>${escapeHtml(l.assetName)}</td>
          <td>${escapeHtml(l.expectedLocation)}</td>
          <td>${escapeHtml(l.expectedCustodian || 'Store')}</td>
          <td>${escapeHtml(l.result)}</td>
          <td>${escapeHtml(l.actualLocation || '—')}</td>
          <td>${escapeHtml(l.notes || '')}</td>
        </tr>`
      )
      .join('');
    const checkedCount = audit.foundCount + audit.missingCount + audit.damagedCount + audit.wrongLocationCount;
    printHtmlSafely(
      buildCompanyLetterheadHtml({
        company,
        title: `Physical Asset Verification Sheet — ${audit.auditNumber}`,
        subtitle: `${audit.title} | Cycle: ${audit.cycleName} | Scope: ${audit.scopeType} (${audit.scopeValue})`,
        bodyHtml: `
          <div class="kpi-row">
            <div class="kpi"><div class="kpi-label">Total Checked</div><div class="kpi-val">${checkedCount} / ${audit.totalExpected}</div></div>
            <div class="kpi"><div class="kpi-label">Found</div><div class="kpi-val">${audit.foundCount}</div></div>
            <div class="kpi"><div class="kpi-label">Missing</div><div class="kpi-val">${audit.missingCount}</div></div>
            <div class="kpi"><div class="kpi-label">Damaged / Wrong Loc</div><div class="kpi-val">${audit.damagedCount + audit.wrongLocationCount}</div></div>
          </div>
          <table>
            <thead><tr><th>Tag</th><th>Asset</th><th>Expected Location</th><th>Expected Custodian</th><th>Result</th><th>Actual Location</th><th>Notes</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        `
      })
    );
  };

  const handlePrintDisposalVoucher = (dId: string) => {
    const d = assetDisposals.find(x => x.id === dId);
    if (!d) return;
    printHtmlSafely(
      buildCompanyLetterheadHtml({
        company,
        title: `Asset Disposal / Write-Off Authorization — ${d.disposalNumber}`,
        subtitle: `Status: ${d.status} | Date: ${d.disposalDate}`,
        bodyHtml: `
          <table>
            <tbody>
              <tr><th>Asset Tag</th><td class="mono">${escapeHtml(d.assetCode)}</td><th>Asset Name</th><td>${escapeHtml(d.assetName)}</td></tr>
              <tr><th>Category</th><td>${escapeHtml(d.assetCategory)}</td><th>Reason</th><td>${escapeHtml(d.reason)}</td></tr>
              <tr><th>Purchase Value</th><td class="num">${formatQAR(d.purchaseValueQAR)}</td><th>Current NBV</th><td class="num">${formatQAR(d.bookValueQAR)}</td></tr>
              <tr><th>Sale / Recovery Value</th><td class="num">${formatQAR(d.saleValueQAR)}</td><th>Buyer / Recipient</th><td>${escapeHtml(d.buyerOrRecipient || '—')}</td></tr>
              <tr><th>Requested By</th><td>${escapeHtml(d.requestedByName)}</td><th>Approved Stages</th><td>${d.stages.map(a => `${escapeHtml(a.stageLabel)}: ${escapeHtml(a.status)}${a.actedBy ? ' (' + escapeHtml(a.actedBy) + ')' : ''}`).join(' | ')}</td></tr>
              <tr><th>Notes</th><td colspan="3">${escapeHtml(d.notes)}</td></tr>
            </tbody>
          </table>
        `
      })
    );
  };

  const pendingTransferCount = assetTransfers.filter(t => t.status !== 'Approved' && t.status !== 'Rejected').length;
  const pendingDisposalCount = assetDisposals.filter(d => d.status !== 'Approved' && d.status !== 'Rejected').length;

  return (
    <div className="space-y-4">
      {/* Sub-Tabs */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-2 flex flex-wrap items-center gap-1.5">
        {[
          { id: 'sop' as const, label: 'Written Asset Protocol (SOP)', icon: BookOpen },
          { id: 'transfers' as const, label: `Custody Transfers (${pendingTransferCount} Pending)`, icon: ArrowLeftRight },
          { id: 'audits' as const, label: `Physical Audits (${assetAudits.length})`, icon: ClipboardCheck },
          { id: 'disposals' as const, label: `Disposals & Write-Off (${pendingDisposalCount} Pending)`, icon: ShieldAlert },
          { id: 'settings' as const, label: 'Locations, Categories & Tag Prefixes', icon: Settings2 }
        ].map(t => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-2 rounded-xl text-xs transition flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-cyan-500/20 border border-cyan-400/50 text-white font-bold'
                  : 'text-slate-300 hover:text-white hover:bg-slate-800/70 border border-transparent font-medium'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${active ? 'text-cyan-300' : 'text-slate-400'}`} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. WRITTEN ASSET MANAGEMENT PROTOCOL (SOP) */}
      {subTab === 'sop' && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
            <div>
              <h2 className="text-base font-bold text-white">{company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} — Written Asset Management Protocol (SOP)</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Standard operating procedure governing asset registration, QR tagging, custody accountability, transfers, audits, and disposals.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => printHtmlSafely(buildSopPrintHtml(company, assetSettings))}
                className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-amber-400" />
                <span>Print Official SOP (A4)</span>
              </button>
              {canEdit && !editingSop && (
                <button
                  type="button"
                  onClick={() => {
                    setSopDraft(assetSettings.sopSections);
                    setEditingSop(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  Edit Protocol Text
                </button>
              )}
            </div>
          </div>

          {sopSavedMsg && (
            <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-semibold">
              {sopSavedMsg}
            </div>
          )}

          {editingSop ? (
            <div className="space-y-4 text-xs">
              {([
                ['purpose', '1. Purpose & Objective'],
                ['scope', '2. Scope & Covered Asset Classes'],
                ['responsibilities', '3. Roles & Responsibilities'],
                ['lifecycleProcedure', '4. End-to-End Lifecycle Procedure (7 Stages)'],
                ['referenceForms', '5. Controlled Forms & Vouchers']
              ] as Array<[keyof typeof sopDraft, string]>).map(([field, label]) => (
                <div key={field}>
                  <label className="block text-slate-300 font-bold mb-1">{label}</label>
                  <textarea
                    rows={field === 'lifecycleProcedure' || field === 'responsibilities' ? 6 : 3}
                    value={sopDraft[field]}
                    onChange={e => setSopDraft(prev => ({ ...prev, [field]: e.target.value }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-slate-100 leading-relaxed"
                  />
                </div>
              ))}
              <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-slate-800">
                <button
                  type="button"
                  onClick={() => setSopDraft(DEFAULT_ASSET_PROTOCOL_SETTINGS.sopSections)}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Reset to Standard SOP
                </button>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setEditingSop(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold cursor-pointer">Cancel</button>
                  <button type="button" onClick={handleSaveSop} className="px-5 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold cursor-pointer">Save SOP Protocol</button>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5 text-xs text-slate-200 leading-relaxed">
              {([
                ['01. Purpose & Objective', assetSettings.sopSections.purpose],
                ['02. Scope & Covered Asset Classes', assetSettings.sopSections.scope],
                ['03. Roles & Responsibilities', assetSettings.sopSections.responsibilities],
                ['04. End-to-End Lifecycle Procedure', assetSettings.sopSections.lifecycleProcedure],
                ['05. Controlled Forms & Vouchers', assetSettings.sopSections.referenceForms]
              ] as Array<[string, string]>).map(([title, content]) => (
                <div key={title} className="border-b border-slate-800/80 pb-4 last:border-b-0">
                  <h3 className="text-sm font-bold text-cyan-300 mb-1.5">{title}</h3>
                  <div className="whitespace-pre-line text-slate-300">{content}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. CUSTODY TRANSFER REQUESTS & APPROVALS */}
      {subTab === 'transfers' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              {(['All', 'Pending', 'Approved', 'Rejected'] as const).map(f => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTransferFilter(f)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    transferFilter === f ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  const first = assets.find(a => a.status !== 'Disposed' && a.status !== 'Retired');
                  setTrAssetId(first?.id || '');
                  setTrToLocation(locationOptions[0] || '');
                  setTrToCustodianId('');
                  setTrToUserId('');
                  setTrToDept('');
                  setTrToProj('');
                  setTrReason('');
                  setTrError(null);
                  setShowTransferModal(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>New Transfer / Reassignment</span>
              </button>
            )}
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase tracking-wider font-bold">
                  <tr>
                    <th className="py-3 px-4">Transfer No</th>
                    <th className="py-3 px-4">Asset</th>
                    <th className="py-3 px-4">From (Location / Custodian)</th>
                    <th className="py-3 px-4">To (Location / Custodian)</th>
                    <th className="py-3 px-4">Approval Stages</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredTransfers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        No custody transfer requests recorded yet.
                      </td>
                    </tr>
                  ) : (
                    filteredTransfers.map(t => {
                      const linkedAsset = assets.find(a => a.id === t.assetId);
                      const isPending = t.status !== 'Approved' && t.status !== 'Rejected';
                      return (
                        <tr key={t.id} className="hover:bg-slate-800/40">
                          <td className="py-3 px-4 font-mono font-bold text-cyan-300">
                            {t.transferNumber}
                            <div className="text-[10px] text-slate-400 font-normal">{t.transferDate}</div>
                          </td>
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => linkedAsset && onInspectAsset(linkedAsset)}
                              className="text-left hover:underline cursor-pointer"
                            >
                              <div className="font-semibold text-white">{t.assetName}</div>
                              <div className="text-[10px] font-mono text-slate-400">{t.assetCode} · {t.requestType}</div>
                            </button>
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-slate-300">{t.fromLocation}</div>
                            <div className="text-[10px] text-slate-400">{t.fromCustodianName || 'Store Custody'}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-white font-semibold">{t.toLocation}</div>
                            <div className="text-[10px] text-cyan-300">
                              {t.toCustodianName} ({t.toCustodianEmpNo})
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="space-y-0.5 text-[10px]">
                              {t.stages.map(ap => (
                                <div key={ap.stageKey} className="flex items-center gap-1.5">
                                  <span className={ap.status === 'Approved' ? 'text-emerald-400' : ap.status === 'Rejected' ? 'text-rose-400' : 'text-amber-300'}>
                                    {ap.status === 'Approved' ? '✓' : ap.status === 'Rejected' ? '✕' : '•'}
                                  </span>
                                  <span>{ap.stageLabel}: {ap.status}</span>
                                </div>
                              ))}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span className={`text-[11px] font-bold ${t.status === 'Approved' ? 'text-emerald-400' : t.status === 'Rejected' ? 'text-rose-400' : 'text-amber-300'}`}>
                              {t.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              {canEdit && isPending && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => approveAssetTransferStage(t.id)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold cursor-pointer"
                                  >
                                    Approve Stage
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRejectTarget({ kind: 'transfer', id: t.id, refNo: t.transferNumber });
                                      setRejectReason('');
                                    }}
                                    className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[11px] font-bold cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                              {linkedAsset && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    printHtmlSafely(
                                      buildAssetHandoverVoucherHtml({
                                        company,
                                        asset: linkedAsset,
                                        voucherType: 'CUSTODY TRANSFER VOUCHER',
                                        voucherNo: t.transferNumber,
                                        actionDate: t.transferDate || getQatarTodayISO(),
                                        custodianName: t.toCustodianName,
                                        custodianEmpNo: t.toCustodianEmpNo,
                                        currentUserName: t.toCurrentUserName || t.toCustodianName,
                                        currentUserEmpNo: t.toCurrentUserEmpNo || t.toCustodianEmpNo,
                                        location: t.toLocation,
                                        project: t.toProject,
                                        department: t.toDepartment,
                                        condition: t.condition || linkedAsset.condition,
                                        accessories: t.accessoriesIncluded,
                                        expectedReturnDate: t.expectedReturnDate,
                                        issuedBy: t.requestedByName,
                                        notes: t.reason
                                      })
                                    )
                                  }
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                                  title="Print Handover Slip"
                                >
                                  <Printer className="w-3.5 h-3.5" />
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
        </div>
      )}

      {/* 3. PHYSICAL VERIFICATION & AUDITS */}
      {subTab === 'audits' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Audit Sessions */}
          <div className="lg:col-span-4 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">Verification Audit Cycles</h3>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => setShowNewAuditModal(true)}
                  className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New Audit</span>
                </button>
              )}
            </div>

            {assetAudits.length === 0 ? (
              <div className="text-xs text-slate-400 py-8 text-center">
                No audit cycles started yet. Click &ldquo;New Audit&rdquo; to verify physical assets against the register.
              </div>
            ) : (
              <div className="space-y-2">
                {assetAudits.map(au => {
                  const verifiedCount = au.foundCount + au.missingCount + au.damagedCount + au.wrongLocationCount;
                  const pct = au.totalExpected > 0 ? Math.round((verifiedCount / au.totalExpected) * 100) : 0;
                  const selected = activeAudit?.id === au.id;
                  return (
                    <div
                      key={au.id}
                      onClick={() => setActiveAuditId(au.id)}
                      className={`p-3 rounded-xl border transition cursor-pointer ${
                        selected ? 'bg-cyan-500/15 border-cyan-400/50' : 'bg-slate-950/60 border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-mono font-bold text-cyan-300">{au.auditNumber}</span>
                        <span className={`text-[10px] font-bold ${au.status === 'Completed' ? 'text-emerald-400' : 'text-amber-300'}`}>{au.status}</span>
                      </div>
                      <div className="text-xs font-bold text-white mt-0.5">{au.title}</div>
                      <div className="text-[11px] text-slate-400">{au.scopeType}: {au.scopeValue}</div>
                      <div className="mt-2 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-400" style={{ width: `${pct}%` }} />
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-400 mt-1 tabular-nums">
                        <span>{verifiedCount}/{au.totalExpected} checked ({pct}%)</span>
                        <span>Missing: {au.missingCount} · Damaged: {au.damagedCount}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Active Audit Checklist */}
          <div className="lg:col-span-8 bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-4">
            {!activeAudit ? (
              <div className="py-12 text-center text-xs text-slate-400">
                Select or start an audit session to inspect physical verification lines.
              </div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-3">
                  <div>
                    <div className="text-xs font-mono text-cyan-300">{activeAudit.auditNumber} · {activeAudit.cycleName}</div>
                    <h3 className="text-base font-bold text-white">{activeAudit.title}</h3>
                    <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                      Found: {activeAudit.foundCount} · Missing: {activeAudit.missingCount} · Damaged: {activeAudit.damagedCount} · Wrong Location: {activeAudit.wrongLocationCount}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handlePrintAuditSheet(activeAudit, activeAuditLines)}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-amber-400" />
                      <span>Print Audit Sheet</span>
                    </button>
                    {canEdit && activeAudit.status !== 'Completed' && (
                      <button
                        type="button"
                        onClick={() => completeAssetAudit(activeAudit.id)}
                        className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs cursor-pointer"
                      >
                        Complete &amp; Sync Verification Dates
                      </button>
                    )}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => deleteAssetAudit(activeAudit.id)}
                        className="p-1.5 rounded-xl bg-slate-800 hover:bg-rose-950/60 text-slate-400 hover:text-rose-400 border border-slate-700 cursor-pointer"
                        title="Delete audit session"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <input
                  type="text"
                  value={auditLineSearch}
                  onChange={e => setAuditLineSearch(e.target.value)}
                  placeholder="Filter audit checklist by asset tag, name, or expected location..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                />

                <div className="overflow-x-auto max-h-[520px]">
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase font-bold sticky top-0">
                      <tr>
                        <th className="py-2.5 px-3">Asset</th>
                        <th className="py-2.5 px-3">Expected Location &amp; Custodian</th>
                        <th className="py-2.5 px-3">Verification Result</th>
                        <th className="py-2.5 px-3">Actual Location / Notes</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {activeAuditLines.map(line => (
                        <tr key={line.id} className="hover:bg-slate-800/40">
                          <td className="py-2.5 px-3">
                            <div className="font-mono font-bold text-cyan-300">{line.assetCode}</div>
                            <div className="font-semibold text-white">{line.assetName}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div>{line.expectedLocation}</div>
                            <div className="text-[10px] text-slate-400">{line.expectedCustodian || 'Store'}</div>
                          </td>
                          <td className="py-2.5 px-3">
                            <select
                              disabled={!canEdit || activeAudit.status === 'Completed'}
                              value={line.result}
                              onChange={e =>
                                updateAssetAuditLine(line.id, {
                                  result: e.target.value as AssetAuditLine['result'],
                                  actualLocation: line.actualLocation,
                                  notes: line.notes
                                })
                              }
                              className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white"
                            >
                              <option value="Pending">Pending</option>
                              <option value="Found">Found</option>
                              <option value="Missing">Missing</option>
                              <option value="Damaged">Damaged</option>
                              <option value="Wrong Location">Wrong Location</option>
                            </select>
                          </td>
                          <td className="py-2.5 px-3">
                            <input
                              type="text"
                              disabled={!canEdit || activeAudit.status === 'Completed'}
                              defaultValue={line.notes || ''}
                              onBlur={e => {
                                if (e.target.value !== (line.notes || '')) {
                                  updateAssetAuditLine(line.id, {
                                    result: line.result,
                                    actualLocation: line.actualLocation,
                                    notes: e.target.value
                                  });
                                }
                              }}
                              placeholder="Remarks / actual room..."
                              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs text-slate-200"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 4. DISPOSALS & WRITE-OFFS */}
      {subTab === 'disposals' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-white">Asset Disposal &amp; Write-Off Authorization</h3>
              <p className="text-xs text-slate-400">Sold, Scrapped, Lost, Stolen, Donated or Obsolete write-offs require Accounts &amp; GM sign-off.</p>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  const first = assets.find(a => a.status !== 'Disposed');
                  setDispAssetId(first?.id || '');
                  setDispReason('Obsolete');
                  setDispDate(getQatarTodayISO());
                  setDispSaleValue('0');
                  setDispBuyer('');
                  setDispNotes('');
                  setDispAttachments([]);
                  setDispError(null);
                  setShowDisposalModal(true);
                }}
                className="px-3.5 py-2 rounded-xl bg-rose-500 hover:bg-rose-400 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Submit Disposal Request</span>
              </button>
            )}
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase tracking-wider font-bold">
                  <tr>
                    <th className="py-3 px-4">Disposal No</th>
                    <th className="py-3 px-4">Asset</th>
                    <th className="py-3 px-4">Reason</th>
                    <th className="py-3 px-4 text-right">NBV at Disposal</th>
                    <th className="py-3 px-4 text-right">Sale / Recovery</th>
                    <th className="py-3 px-4">Approval Stages</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {assetDisposals.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-slate-400">No disposal or write-off requests logged.</td>
                    </tr>
                  ) : (
                    assetDisposals.map(d => {
                      const isPending = d.status !== 'Approved' && d.status !== 'Rejected';
                      return (
                        <tr key={d.id} className="hover:bg-slate-800/40">
                          <td className="py-3 px-4 font-mono font-bold text-rose-300">
                            {d.disposalNumber}
                            <div className="text-[10px] text-slate-400 font-normal">{d.disposalDate}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-white">{d.assetName}</div>
                            <div className="text-[10px] font-mono text-slate-400">{d.assetCode}</div>
                          </td>
                          <td className="py-3 px-4">{d.reason}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">{formatQAR(d.bookValueQAR)}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-400">{formatQAR(d.saleValueQAR)}</td>
                          <td className="py-3 px-4">
                            <div className="space-y-0.5 text-[10px]">
                              {d.stages.map(ap => (
                                <div key={ap.stageKey} className="flex items-center gap-1.5">
                                  <span className={ap.status === 'Approved' ? 'text-emerald-400' : ap.status === 'Rejected' ? 'text-rose-400' : 'text-amber-300'}>
                                    {ap.status === 'Approved' ? '✓' : ap.status === 'Rejected' ? '✕' : '•'}
                                  </span>
                                  <span>{ap.stageLabel}: {ap.status}</span>
                                </div>
                              ))}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <span className={`text-[11px] font-bold ${d.status === 'Approved' ? 'text-emerald-400' : d.status === 'Rejected' ? 'text-rose-400' : 'text-amber-300'}`}>
                              {d.status}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              {canEdit && isPending && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => approveAssetDisposalStage(d.id)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-[11px] font-bold cursor-pointer"
                                  >
                                    Approve Stage
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRejectTarget({ kind: 'disposal', id: d.id, refNo: d.disposalNumber });
                                      setRejectReason('');
                                    }}
                                    className="px-2 py-1 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/30 text-[11px] font-bold cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => handlePrintDisposalVoucher(d.id)}
                                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 cursor-pointer"
                                title="Print Disposal Authorization"
                              >
                                <Printer className="w-3.5 h-3.5" />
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
        </div>
      )}

      {/* 5. MASTER ASSET LOCATIONS, SUB-CATEGORIES & TAG PREFIXES */}
      {subTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">Physical Asset Locations</h3>
            {canEdit && (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newLocationInput}
                  onChange={e => setNewLocationInput(e.target.value)}
                  placeholder="Add location (e.g. West Bay HQ — Floor 4)..."
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    const v = newLocationInput.trim();
                    if (!v || assetSettings.savedLocations.includes(v)) return;
                    updateAssetSettings({ savedLocations: [...assetSettings.savedLocations, v] });
                    setNewLocationInput('');
                  }}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold cursor-pointer"
                >
                  Add
                </button>
              </div>
            )}
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {assetSettings.savedLocations.map(loc => (
                <div key={loc} className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-950/60 border border-slate-800 text-xs text-slate-200">
                  <span>{loc}</span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() =>
                        updateAssetSettings({
                          savedLocations: assetSettings.savedLocations.filter(l => l !== loc)
                        })
                      }
                      className="text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-bold text-white">Asset Tag Prefixes, Audit Cycle &amp; Sub-Categories</h3>
            {settingsSavedMsg && (
              <div className="p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs">{settingsSavedMsg}</div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {(['vehicles', 'office', 'it', 'tools'] as AssetRegisterSection[]).map(sec => (
                <div key={sec}>
                  <label className="block text-slate-400 mb-1 uppercase text-[10px] font-bold">{sec} Prefix</label>
                  <input
                    disabled={!canEdit}
                    value={prefixesDraft[sec]}
                    onChange={e => setPrefixesDraft(p => ({ ...p, [sec]: e.target.value.toUpperCase() }))}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-2.5 py-1.5 text-cyan-300 font-mono font-bold"
                  />
                </div>
              ))}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Audit Verification Cycle (Days)</label>
                <input
                  type="number"
                  min={30}
                  max={730}
                  disabled={!canEdit}
                  value={auditCycleDaysDraft}
                  onChange={e => setAuditCycleDaysDraft(parseInt(e.target.value, 10) || 180)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white font-mono"
                />
              </div>
              <label className="flex items-center gap-2 pt-5 text-xs text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={requireTransferApprDraft}
                  onChange={e => setRequireTransferApprDraft(e.target.checked)}
                  className="accent-cyan-400"
                />
                <span>Require Multi-Stage Approval for Custody Transfers</span>
              </label>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  updateAssetSettings({
                    tagPrefixes: prefixesDraft,
                    auditCycleDays: auditCycleDaysDraft,
                    requireTransferApproval: requireTransferApprDraft
                  });
                  setSettingsSavedMsg('Tag prefixes & governance settings saved.');
                  setTimeout(() => setSettingsSavedMsg(null), 3000);
                }}
                className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold cursor-pointer"
              >
                Save Tag &amp; Audit Rules
              </button>
            )}

            <div className="pt-3 border-t border-slate-800 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-300">Sub-Categories ({newSubCatSection.toUpperCase()})</span>
                <select value={newSubCatSection} onChange={e => setNewSubCatSection(e.target.value as AssetRegisterSection)} className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-white">
                  <option value="office">Office</option>
                  <option value="it">IT</option>
                  <option value="tools">Tools</option>
                  <option value="vehicles">Vehicles</option>
                </select>
              </div>
              {canEdit && (
                <div className="flex gap-2">
                  <input
                    value={newSubCatInput}
                    onChange={e => setNewSubCatInput(e.target.value)}
                    placeholder="Add sub-category..."
                    className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-3 py-1.5 text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const v = newSubCatInput.trim();
                      if (!v) return;
                      const list = assetSettings.subCategoriesBySection[newSubCatSection] || [];
                      if (list.includes(v)) return;
                      updateAssetSettings({
                        subCategoriesBySection: {
                          ...assetSettings.subCategoriesBySection,
                          [newSubCatSection]: [...list, v]
                        }
                      });
                      setNewSubCatInput('');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 text-cyan-300 border border-slate-700 font-semibold cursor-pointer"
                  >
                    Add
                  </button>
                </div>
              )}
              <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-400">
                {(assetSettings.subCategoriesBySection[newSubCatSection] || []).map(sc => (
                  <span key={sc} className="inline-flex items-center gap-1 bg-slate-950 border border-slate-800 px-2 py-0.5 rounded-md">
                    {sc}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          updateAssetSettings({
                            subCategoriesBySection: {
                              ...assetSettings.subCategoriesBySection,
                              [newSubCatSection]: (assetSettings.subCategoriesBySection[newSubCatSection] || []).filter(x => x !== sc)
                            }
                          })
                        }
                        className="text-slate-500 hover:text-rose-400"
                      >
                        ×
                      </button>
                    )}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* NEW TRANSFER MODAL */}
      {showTransferModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSubmitTransfer} className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white">Submit Asset Custody Transfer Request</h3>
              <button type="button" onClick={() => setShowTransferModal(false)} className="p-1.5 rounded-lg bg-slate-800 text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            {trError && <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs">{trError}</div>}
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Select Asset *</label>
                <select value={trAssetId} onChange={e => setTrAssetId(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                  {assets.filter(a => a.status !== 'Disposed' && a.status !== 'Retired').map(a => (
                    <option key={a.id} value={a.id}>
                      {a.assetCode} — {a.name} ({getAssetCustodian(a).name || 'Store'})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Request Type</label>
                  <select value={trType} onChange={e => setTrType(e.target.value as AssetTransferRequest['requestType'])} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                    <option value="Transfer">Custody Transfer</option>
                    <option value="Location Change">Location Change</option>
                    <option value="Reassignment">User Reassignment</option>
                    <option value="Issue">Initial Issue</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Target Location *</label>
                  <select value={trToLocation} onChange={e => setTrToLocation(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                    {locationOptions.map(l => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
              </div>
              <EmployeeSearchPicker
                employees={employees}
                selectedEmployeeId={trToCustodianId}
                onSelectEmployee={emp => setTrToCustodianId(emp.id)}
                label="Receiving Accountable Custodian *"
                required
              />
              <EmployeeSearchPicker
                employees={employees}
                selectedEmployeeId={trToUserId}
                onSelectEmployee={emp => setTrToUserId(emp.id)}
                label="Receiving Day-to-Day User (Optional)"
                required={false}
              />
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Target Department</label>
                  <input value={trToDept} onChange={e => setTrToDept(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Target Project</label>
                  <input value={trToProj} onChange={e => setTrToProj(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                </div>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Reason / Work Order</label>
                <input value={trReason} onChange={e => setTrReason(e.target.value)} required placeholder="e.g. Site mobilization to Lusail" className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button type="button" onClick={() => setShowTransferModal(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold">Submit Transfer</button>
            </div>
          </form>
        </div>
      )}

      {/* NEW AUDIT SESSION MODAL */}
      {showNewAuditModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateAudit} className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-white">Start Physical Verification Audit</h3>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Audit Title</label>
                <input value={auditTitle} onChange={e => setAuditTitle(e.target.value)} placeholder="e.g. Q4 West Bay HQ Physical Audit" className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Audit Cycle</label>
                <input value={auditCycle} onChange={e => setAuditCycle(e.target.value)} required className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Scope Type</label>
                <select
                  value={auditScopeType}
                  onChange={e => {
                    const t = e.target.value as AssetAuditSession['scopeType'];
                    setAuditScopeType(t);
                    if (t === 'Location') setAuditScopeValue(locationOptions[0] || '');
                    else if (t === 'Category') setAuditScopeValue('it');
                    else if (t === 'Department') setAuditScopeValue(departments[0]?.name || '');
                    else setAuditScopeValue('All Active Assets');
                  }}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white"
                >
                  <option value="Full Register">All Active Assets</option>
                  <option value="Location">By Location</option>
                  <option value="Category">By Section / Category</option>
                  <option value="Department">By Department</option>
                </select>
              </div>
              {auditScopeType === 'Location' && (
                <select value={auditScopeValue} onChange={e => setAuditScopeValue(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                  {locationOptions.map(l => <option key={l} value={l}>{l}</option>)}
                </select>
              )}
              {auditScopeType === 'Category' && (
                <select value={auditScopeValue} onChange={e => setAuditScopeValue(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                  <option value="vehicles">Vehicles</option>
                  <option value="office">Office Assets</option>
                  <option value="it">IT Equipment</option>
                  <option value="tools">Tools &amp; Other Equipment</option>
                </select>
              )}
              {auditScopeType === 'Department' && (
                <select value={auditScopeValue} onChange={e => setAuditScopeValue(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                  {departments.map(d => <option key={d.id} value={d.name}>{d.name}</option>)}
                </select>
              )}
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Audit Notes</label>
                <input value={auditNotes} onChange={e => setAuditNotes(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button type="button" onClick={() => setShowNewAuditModal(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold">Create Checklist</button>
            </div>
          </form>
        </div>
      )}

      {/* NEW DISPOSAL MODAL */}
      {showDisposalModal && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSubmitDisposal} className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <h3 className="text-sm font-bold text-white">Submit Asset Disposal / Write-Off Request</h3>
            {dispError && <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs">{dispError}</div>}
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Select Asset *</label>
                <select value={dispAssetId} onChange={e => setDispAssetId(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
                  {assets.filter(a => a.status !== 'Disposed').map(a => (
                    <option key={a.id} value={a.id}>
                      {a.assetCode} — {a.name} (NBV: {formatQAR(calculateAssetDepreciation(a).currentValue)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Reason *</label>
                  <select value={dispReason} onChange={e => setDispReason(e.target.value as AssetDisposalReason)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white">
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
                  <input type="date" value={dispDate} onChange={e => setDispDate(e.target.value)} required className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Sale / Scrap Proceeds (QAR)</label>
                  <input type="number" min="0" step="0.01" value={dispSaleValue} onChange={e => setDispSaleValue(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-emerald-300 font-mono" />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-semibold">Buyer / Recipient</label>
                  <input value={dispBuyer} onChange={e => setDispBuyer(e.target.value)} className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
                </div>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Justification / Condition Report *</label>
                <textarea rows={2} value={dispNotes} onChange={e => setDispNotes(e.target.value)} required className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white" />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Attach Photo / Police or Survey Report</label>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={async e => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const item = await compressAssetImage(f, 'Protocol Officer');
                    setDispAttachments(prev => [
                      ...(prev || []),
                      {
                        ...item,
                        sizeBytes: item.sizeBytes ?? f.size,
                        uploadedAt: item.uploadedAt || new Date().toISOString()
                      }
                    ]);
                  }}
                  className="text-xs text-slate-300"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-800">
              <button type="button" onClick={() => setShowDisposalModal(false)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-rose-500 text-white text-xs font-bold">Submit Disposal</button>
            </div>
          </form>
        </div>
      )}

      {/* REJECT REASON MODAL */}
      {rejectTarget && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <form
            onSubmit={e => {
              e.preventDefault();
              if (rejectTarget.kind === 'transfer') rejectAssetTransfer(rejectTarget.id, rejectReason.trim() || 'Rejected');
              else rejectAssetDisposal(rejectTarget.id, rejectReason.trim() || 'Rejected');
              setRejectTarget(null);
            }}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <h3 className="text-sm font-bold text-white">Reject {rejectTarget.refNo}</h3>
            <input
              value={rejectReason}
              onChange={e => setRejectReason(e.target.value)}
              required
              placeholder="Enter rejection reason..."
              className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRejectTarget(null)} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold">Confirm Reject</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
