import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Printer,
  Scale,
  Settings2,
  ShieldAlert,
  Upload,
  X,
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import type { ClientRecord, MonthlyInvoiceRecord } from '../../types/operationsTypes';
import {
  LEGAL_RECOVERY_STAGES,
  type LegalRecoveryCaseRecord,
  type LegalRecoveryCostItem,
  type LegalRecoveryDocument,
  type LegalRecoverySettings,
  type LegalRecoveryStage,
  type ProjectContractTermsRecord,
  type RecoveryLetterTemplateRecord,
} from '../../types/projectFinanceTypes';
import {
  saveLegalRecoveryCase,
  saveLegalRecoverySettings,
  saveProjectContractTerms,
  saveRecoveryLetterTemplate,
  subscribeLegalRecoveryCases,
  subscribeLegalRecoverySettings,
  subscribeMonthlyInvoicesAllLive,
  subscribeProjectContracts,
  subscribeRecoveryLetterTemplates,
} from '../../services/projectFinanceService';
import { subscribeClientCatalog } from '../../services/operationsLiveSync';
import {
  buildDefaultRecoveryTemplates,
  canApproveDoubtfulDebtProvision,
  DEFAULT_LEGAL_RECOVERY_SETTINGS,
  evaluateContractAlerts,
  MANDATORY_LEGAL_REVIEW_NOTICE,
  renderRecoveryLetter,
  suggestRecoveryStageForOverdueDays,
} from '../../utils/legalRecoveryEngine';
import { diffDaysISO, formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';

type SubTab = 'contracts' | 'pipeline' | 'templates' | 'settings';

export const LegalRecoveryView: React.FC = () => {
  const { projects, company, currentUser, currentRole } = useHR();
  const actorName = currentUser?.name || currentUser?.email || 'User';
  const todayISO = getQatarTodayISO();

  const [subTab, setSubTab] = useState<SubTab>('contracts');
  const [contracts, setContracts] = useState<ProjectContractTermsRecord[]>([]);
  const [cases, setCases] = useState<LegalRecoveryCaseRecord[]>([]);
  const [templates, setTemplates] = useState<RecoveryLetterTemplateRecord[]>(() => buildDefaultRecoveryTemplates());
  const [settings, setSettings] = useState<LegalRecoverySettings>(DEFAULT_LEGAL_RECOVERY_SETTINGS);
  const [invoices, setInvoices] = useState<MonthlyInvoiceRecord[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Contract modal
  const [contractModalOpen, setContractModalOpen] = useState(false);
  const [ctForm, setCtForm] = useState<ProjectContractTermsRecord | null>(null);

  // Case modal
  const [caseModalOpen, setCaseModalOpen] = useState(false);
  const [caseForm, setCaseForm] = useState<LegalRecoveryCaseRecord | null>(null);
  const [newCostLabel, setNewCostLabel] = useState('');
  const [newCostAmount, setNewCostAmount] = useState('');
  const [newDocName, setNewDocName] = useState('');
  const [newDocUrl, setNewDocUrl] = useState('');
  const [rejectReason, setRejectReason] = useState('');

  // Letter preview modal
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewSubject, setPreviewSubject] = useState<string>('');
  const [previewWarning, setPreviewWarning] = useState<string | null>(null);
  const [letterInvoiceId, setLetterInvoiceId] = useState<string>('');
  const [letterStage, setLetterStage] = useState<LegalRecoveryStage>('Reminder 1');
  const [letterInterest, setLetterInterest] = useState<string>('0');

  // Editable template draft
  const [activeTemplateId, setActiveTemplateId] = useState<string>('tpl-reminder-1');
  const [tplSubject, setTplSubject] = useState<string>('');
  const [tplBody, setTplBody] = useState<string>('');

  // Trigger settings draft
  const [settingsDraft, setSettingsDraft] = useState<LegalRecoverySettings>(DEFAULT_LEGAL_RECOVERY_SETTINGS);

  useEffect(() => {
    const onErr = (err: Error) => setSyncError(err.message);
    const u1 = subscribeProjectContracts(rows => { setContracts(rows); setSyncError(null); }, onErr);
    const u2 = subscribeLegalRecoveryCases(setCases, onErr);
    const u3 = subscribeRecoveryLetterTemplates(setTemplates, onErr);
    const u4 = subscribeLegalRecoverySettings(s => { setSettings(s); setSettingsDraft(s); }, onErr);
    const u5 = subscribeMonthlyInvoicesAllLive(setInvoices, onErr);
    const u6 = subscribeClientCatalog({ onClients: setClients, onError: onErr });
    return () => { u1(); u2(); u3(); u4(); u5(); u6(); };
  }, []);

  useEffect(() => {
    const t = templates.find(x => x.id === activeTemplateId) || templates[0];
    if (t) {
      setTplSubject(t.subject);
      setTplBody(t.body);
    }
  }, [activeTemplateId, templates]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const alerts = useMemo(
    () =>
      evaluateContractAlerts({
        contracts,
        todayISO,
        expiryAlertDays: settings.triggers.contractExpiryAlertDays,
      }),
    [contracts, todayISO, settings.triggers.contractExpiryAlertDays]
  );

  // Build list of open/overdue issued invoices paired with any existing recovery case
  const overdueRows = useMemo(() => {
    const caseMap = new Map(cases.map(c => [c.invoiceId, c]));
    return invoices
      .filter(inv => ['Issued', 'Partially Paid'].includes(inv.status) && Number(inv.balanceDueQAR || 0) > 0)
      .map(inv => {
        const overdueDays = Math.max(0, diffDaysISO(inv.dueDate, todayISO) ?? 0);
        const existingCase = caseMap.get(inv.id);
        const suggestedStage = suggestRecoveryStageForOverdueDays(overdueDays, settings);
        return { inv, overdueDays, existingCase, suggestedStage };
      })
      .sort((a, b) => b.overdueDays - a.overdueDays);
  }, [invoices, cases, todayISO, settings]);

  const openContractEditor = (existing?: ProjectContractTermsRecord) => {
    if (existing) {
      setCtForm({ ...existing });
    } else {
      const p = projects[0];
      const cl = clients[0];
      setCtForm({
        id: p ? `${p.id}` : `ct_${Date.now()}`,
        clientId: cl?.id || '',
        clientName: cl?.name || '',
        projectId: p?.id || '',
        projectName: p?.name || '',
        contractPoNumber: '',
        startDate: todayISO,
        expiryDate: '',
        paymentDays: 30,
        retentionPct: 0,
        noticePeriodDays: 14,
        disputeClause: 'Amicable negotiation followed by competent courts of Doha, State of Qatar',
        governingLaw: settings.defaultGoverningLaw || 'Laws of the State of Qatar',
        allowsInterestOrPenalty: false,
        interestRatePct: 0,
        penaltyClauseSummary: '',
        signedCopyName: '',
        signedCopyUrl: '',
        clientSignatoryName: '',
        notes: '',
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      });
    }
    setContractModalOpen(true);
  };

  const handleUploadSignedCopy = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !ctForm) return;
    if (file.size > 1_500_000) {
      showToast('error', 'Signed copy file must be smaller than 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCtForm(prev => (prev ? { ...prev, signedCopyName: file.name, signedCopyUrl: String(reader.result || '') } : prev));
    };
    reader.readAsDataURL(file);
  };

  const handleSaveContract = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ctForm) return;
    const cl = clients.find(c => c.id === ctForm.clientId);
    const pr = projects.find(p => p.id === ctForm.projectId);
    const id = ctForm.id || `${ctForm.projectId || 'proj'}`;
    const record: ProjectContractTermsRecord = {
      ...ctForm,
      id,
      clientName: cl?.name || ctForm.clientName,
      projectName: pr?.name || ctForm.projectName,
      paymentDays: Number(ctForm.paymentDays || 0),
      retentionPct: roundQAR(Number(ctForm.retentionPct || 0)),
      noticePeriodDays: Number(ctForm.noticePeriodDays || 14),
      interestRatePct: ctForm.allowsInterestOrPenalty ? roundQAR(Number(ctForm.interestRatePct || 0)) : 0,
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
    };
    setBusy(true);
    try {
      await saveProjectContractTerms(record);
      showToast('success', 'Contract terms saved to cloud.');
      setContractModalOpen(false);
    } catch (err: any) {
      showToast('error', err?.message || 'Not synced — failed saving contract.');
    } finally {
      setBusy(false);
    }
  };

  const openCaseEditor = (inv: MonthlyInvoiceRecord, existing?: LegalRecoveryCaseRecord, suggested?: LegalRecoveryStage | null) => {
    const now = new Date().toISOString();
    if (existing) {
      setCaseForm({
        ...existing,
        documents: [...(existing.documents || [])],
        legalCostItems: [...(existing.legalCostItems || [])],
        stageHistory: [...(existing.stageHistory || [])],
      });
    } else {
      const initialStage: LegalRecoveryStage = suggested || 'Reminder 1';
      setCaseForm({
        id: inv.id,
        invoiceId: inv.id,
        invoiceNo: inv.invoiceNo,
        clientId: inv.clientId,
        clientName: inv.clientName,
        projectName: inv.projectName || inv.siteFilterName,
        periodKey: inv.periodKey,
        invoiceDate: inv.invoiceDate,
        dueDate: inv.dueDate,
        invoiceAmountQAR: roundQAR(inv.grossTotalQAR || inv.netReceivableQAR),
        balanceDueQAR: roundQAR(inv.balanceDueQAR),
        stage: initialStage,
        taskOwner: actorName,
        nextActionDate: todayISO,
        isDisputed: false,
        disputeReason: '',
        documents: [],
        legalCostItems: [],
        legalCostsQAR: 0,
        stageHistory: [{ id: `hist_${Date.now()}`, fromStage: 'None', toStage: initialStage, changedAt: now, changedBy: actorName, note: 'Case opened' }],
        doubtfulDebtProvisionQAR: 0,
        provisionReason: '',
        provisionStatus: 'None',
        updatedAt: now,
        updatedBy: actorName,
      });
    }
    setNewCostLabel('');
    setNewCostAmount('');
    setNewDocName('');
    setNewDocUrl('');
    setRejectReason('');
    setCaseModalOpen(true);
  };

  const handleCaseDocUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) {
      showToast('error', 'Document must be smaller than 1.5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setNewDocName(file.name);
      setNewDocUrl(String(reader.result || ''));
    };
    reader.readAsDataURL(file);
  };

  const handleAddCaseDoc = () => {
    if (!caseForm || !newDocName.trim()) return;
    const docItem: LegalRecoveryDocument = {
      id: `doc_${Date.now()}`,
      name: newDocName.trim(),
      category: 'Other',
      url: newDocUrl || undefined,
      uploadedAt: new Date().toISOString(),
      uploadedBy: actorName,
    };
    setCaseForm({ ...caseForm, documents: [...caseForm.documents, docItem] });
    setNewDocName('');
    setNewDocUrl('');
  };

  const handleAddLegalCost = () => {
    if (!caseForm || !newCostLabel.trim()) return;
    const amt = roundQAR(Number(newCostAmount || 0));
    if (amt <= 0) return;
    const item: LegalRecoveryCostItem = {
      id: `lc_${Date.now()}`,
      date: todayISO,
      description: newCostLabel.trim(),
      vendorOrCourt: 'Legal / Court',
      amountQAR: amt,
      addedBy: actorName,
    };
    const nextItems = [...caseForm.legalCostItems, item];
    setCaseForm({
      ...caseForm,
      legalCostItems: nextItems,
      legalCostsQAR: roundQAR(nextItems.reduce((s, i) => s + i.amountQAR, 0)),
    });
    setNewCostLabel('');
    setNewCostAmount('');
  };

  const handleSaveCase = async (override?: Partial<LegalRecoveryCaseRecord>) => {
    if (!caseForm) return;
    const now = new Date().toISOString();
    const existing = cases.find(c => c.id === caseForm.id);
    const merged: LegalRecoveryCaseRecord = {
      ...caseForm,
      ...override,
      legalCostsQAR: roundQAR(caseForm.legalCostItems.reduce((s, i) => s + i.amountQAR, 0)),
      updatedAt: now,
      updatedBy: actorName,
    };
    if (existing && existing.stage !== merged.stage) {
      merged.stageHistory = [
        ...(merged.stageHistory || []),
        { id: `hist_${Date.now()}`, fromStage: existing.stage, toStage: merged.stage, changedAt: now, changedBy: actorName },
      ];
    }
    setBusy(true);
    try {
      await saveLegalRecoveryCase(merged);
      showToast('success', 'Recovery case saved to cloud.');
      setCaseModalOpen(false);
    } catch (err: any) {
      showToast('error', err?.message || 'Not synced — failed saving recovery case.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    const tpl = templates.find(t => t.id === activeTemplateId);
    if (!tpl) return;
    setBusy(true);
    try {
      await saveRecoveryLetterTemplate({
        ...tpl,
        subject: tplSubject,
        body: tplBody,
        legalReviewNotice: MANDATORY_LEGAL_REVIEW_NOTICE,
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      });
      showToast('success', 'Template saved to cloud.');
    } catch (err: any) {
      showToast('error', err?.message || 'Not synced — failed saving template.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateLetterPreview = () => {
    const inv = invoices.find(i => i.id === letterInvoiceId) || overdueRows[0]?.inv;
    const tpl = templates.find(t => t.stage === letterStage) || templates[0];
    if (!inv || !tpl) {
      showToast('error', 'Select an overdue invoice to preview a letter.');
      return;
    }
    const matchingContract = contracts.find(
      c =>
        c.clientId === inv.clientId &&
        (!inv.projectName || c.projectName.toLowerCase() === inv.projectName.toLowerCase())
    ) || contracts.find(c => c.clientId === inv.clientId);
    const clientOpen = invoices.filter(
      i => i.clientId === inv.clientId && ['Issued', 'Partially Paid'].includes(i.status) && Number(i.balanceDueQAR || 0) > 0
    );
    const reqInt = Number(letterInterest || 0);
    const rendered = renderRecoveryLetter({
      template: tpl,
      companyName: company?.name || 'Anupom Trading & Contracting Co.',
      invoice: inv,
      recoveryCase: cases.find(c => c.invoiceId === inv.id),
      contract: matchingContract,
      clientOpenInvoices: clientOpen,
      todayISO,
      requestedInterestAmountQAR: reqInt,
    });
    setPreviewSubject(rendered.subject);
    setPreviewHtml(rendered.html);
    setPreviewWarning(
      reqInt > 0 && !rendered.includesInterestOrPenalty
        ? 'Interest/penalty was omitted because the contract does not explicitly permit interest or late payment penalties.'
        : null
    );
  };

  const handlePrintPreview = () => {
    if (!previewHtml) return;
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    iframe.contentDocument?.open();
    iframe.contentDocument?.write(previewHtml);
    iframe.contentDocument?.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 1500);
    }, 250);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await saveLegalRecoverySettings({
        ...settingsDraft,
        id: 'default',
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      });
      showToast('success', 'Recovery trigger settings saved to cloud.');
    } catch (err: any) {
      showToast('error', err?.message || 'Not synced — failed saving settings.');
    } finally {
      setBusy(false);
    }
  };

  const provisionAuth = caseForm
    ? canApproveDoubtfulDebtProvision({
        role: currentRole,
        actorName,
        enteredBy: caseForm.provisionEnteredBy,
      })
    : { allowed: false };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Legal Recovery &amp; Contract Terms</h1>
          <p className="text-sm text-slate-600 mt-1">
            Manage project contract terms, overdue recovery stages, doubtful debt provisions, and draft letters.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {([
            ['contracts', 'Contracts & Alerts', ShieldAlert],
            ['pipeline', 'Recovery Pipeline', Scale],
            ['templates', 'Letter Templates', FileText],
            ['settings', 'Trigger Settings', Settings2],
          ] as Array<[SubTab, string, React.FC<{ className?: string }>]>).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setSubTab(id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-medium border ${
                subTab === id
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
      </div>

      {/* Banners */}
      {syncError && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" /> <span>{syncError}</span>
        </div>
      )}
      {notice && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm border ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* TAB 1: CONTRACTS & ALERTS */}
      {subTab === 'contracts' && (
        <div className="space-y-5">
          {alerts.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-amber-900 text-sm">
                <AlertTriangle className="w-4 h-4" /> Contract Compliance Alerts ({alerts.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {alerts.slice(0, 8).map((a, idx) => (
                  <div
                    key={`${a.contractId}_${a.type}_${idx}`}
                    className={`text-xs px-3 py-2 rounded-lg border ${
                      a.severity === 'high'
                        ? 'bg-rose-50 border-rose-200 text-rose-900'
                        : 'bg-white border-amber-200 text-amber-900'
                    }`}
                  >
                    <strong>{a.projectName}</strong> ({a.clientName}): {a.message}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              onClick={() => openContractEditor()}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
            >
              + Add / Update Contract Terms
            </button>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
            <table className="w-full text-sm">
              <thead className="bg-slate-900 text-white text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 text-left">Project / Client</th>
                  <th className="px-4 py-3 text-left">Contract / PO No</th>
                  <th className="px-4 py-3 text-left">Expiry</th>
                  <th className="px-4 py-3 text-center">Terms (Days / Ret %)</th>
                  <th className="px-4 py-3 text-center">Interest/Penalty</th>
                  <th className="px-4 py-3 text-center">Signed Copy</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {contracts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                      No contract terms recorded yet. Add contract terms for each active project.
                    </td>
                  </tr>
                ) : (
                  contracts.map(c => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{c.projectName}</div>
                        <div className="text-xs text-slate-500">{c.clientName} • Signatory: {c.clientSignatoryName || '—'}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs">{c.contractPoNumber || '—'}</td>
                      <td className="px-4 py-3 text-xs">{c.expiryDate || 'Not set'}</td>
                      <td className="px-4 py-3 text-center text-xs">
                        {c.paymentDays}d / {c.retentionPct.toFixed(2)}%
                      </td>
                      <td className="px-4 py-3 text-center text-xs">
                        {c.allowsInterestOrPenalty ? (
                          <span className="text-amber-800 font-semibold">Allowed ({c.interestRatePct || 0}%)</span>
                        ) : (
                          <span className="text-slate-500">Not Permitted</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center text-xs">
                        {c.signedCopyName ? (
                          <span className="text-emerald-700 font-medium">{c.signedCopyName}</span>
                        ) : (
                          <span className="text-rose-600 font-medium">Missing</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button onClick={() => openContractEditor(c)} className="text-xs font-medium text-indigo-600 hover:underline">
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: RECOVERY PIPELINE */}
      {subTab === 'pipeline' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-900 text-white text-xs uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 text-left">Invoice / Client</th>
                  <th className="px-4 py-3 text-left">Due Date</th>
                  <th className="px-4 py-3 text-right">Balance (QAR)</th>
                  <th className="px-4 py-3 text-left">Stage / Owner</th>
                  <th className="px-4 py-3 text-center">Disputed</th>
                  <th className="px-4 py-3 text-right">Doubtful Debt</th>
                  <th className="px-4 py-3 text-right">Legal Costs</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {overdueRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-10 text-center text-slate-500">
                      No open issued invoices requiring recovery follow-up.
                    </td>
                  </tr>
                ) : (
                  overdueRows.map(({ inv, overdueDays, existingCase, suggestedStage }) => (
                    <tr key={inv.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-semibold text-slate-900">{inv.invoiceNo}</div>
                        <div className="text-xs text-slate-600">{inv.clientName}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div>{inv.dueDate}</div>
                        <div className={overdueDays > 0 ? 'text-rose-600 font-semibold' : 'text-slate-500'}>
                          {overdueDays > 0 ? `${overdueDays}d overdue` : 'Not overdue'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatQAR(inv.balanceDueQAR)}</td>
                      <td className="px-4 py-3 text-xs">
                        <div className="font-semibold text-slate-900">
                          {existingCase?.stage || (suggestedStage ? `Suggested: ${suggestedStage}` : 'Current')}
                        </div>
                        <div className="text-slate-500">
                          Owner: {existingCase?.taskOwner || '—'} {existingCase?.nextActionDate ? `• Next: ${existingCase.nextActionDate}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center text-xs">
                        {existingCase?.isDisputed ? (
                          <span className="text-rose-700 font-semibold">Yes</span>
                        ) : (
                          <span className="text-slate-400">No</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-xs tabular-nums">
                        {existingCase && existingCase.doubtfulDebtProvisionQAR > 0 ? (
                          <div>
                            <div className="font-semibold">{formatQAR(existingCase.doubtfulDebtProvisionQAR)}</div>
                            <div className="text-slate-500">{existingCase.provisionStatus}</div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-4 py-3 text-right text-xs tabular-nums">
                        {formatQAR(existingCase?.legalCostsQAR || 0)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => openCaseEditor(inv, existingCase, suggestedStage)}
                          className="text-xs font-medium text-indigo-600 hover:underline"
                        >
                          Manage Case
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: LETTER TEMPLATES */}
      {subTab === 'templates' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-4">
            <div className="bg-amber-50 border-2 border-amber-400 rounded-xl p-4 text-sm text-amber-900 font-semibold">
              {MANDATORY_LEGAL_REVIEW_NOTICE} — Letters are NEVER sent automatically. Preview and print for manual dispatch only.
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
              <div className="text-xs font-semibold text-slate-600 uppercase">Stage Templates</div>
              {templates.map(t => (
                <button
                  key={t.id}
                  onClick={() => setActiveTemplateId(t.id)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm border ${
                    activeTemplateId === t.id
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-medium">{t.stage}</div>
                  <div className={`text-xs ${activeTemplateId === t.id ? 'text-slate-300' : 'text-slate-500'}`}>{t.title}</div>
                </button>
              ))}
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-600 uppercase">Generate Letter Preview</div>
              <select
                value={letterInvoiceId}
                onChange={e => setLetterInvoiceId(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
              >
                <option value="">Select open invoice...</option>
                {overdueRows.map(({ inv, overdueDays }) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceNo} — {inv.clientName} ({overdueDays}d)
                  </option>
                ))}
              </select>
              <select
                value={letterStage}
                onChange={e => setLetterStage(e.target.value as LegalRecoveryStage)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs"
              >
                {templates.map(t => (
                  <option key={t.id} value={t.stage}>{t.stage}</option>
                ))}
              </select>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">Optional Contractual Interest (only applied if contract allows)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={letterInterest}
                  onChange={e => setLetterInterest(e.target.value)}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-xs tabular-nums"
                />
              </div>
              <button
                onClick={handleGenerateLetterPreview}
                className="w-full px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700"
              >
                Preview Letter with Statement of Account
              </button>
            </div>
          </div>

          <form onSubmit={handleSaveTemplate} className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-slate-900">Edit Template</h2>
              <span className="text-xs font-semibold text-amber-800">{MANDATORY_LEGAL_REVIEW_NOTICE}</span>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
              <input
                type="text"
                required
                value={tplSubject}
                onChange={e => setTplSubject(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Body (placeholders: {'{{CLIENT_NAME}}'}, {'{{PROJECT_NAME}}'}, {'{{INVOICE_NO}}'}, {'{{BALANCE_DUE}}'}, {'{{STATEMENT_OF_ACCOUNT}}'}, {'{{INTEREST_CLAUSE}}'})
              </label>
              <textarea
                rows={14}
                required
                value={tplBody}
                onChange={e => setTplBody(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
            </div>
            <div className="flex justify-end">
              <button disabled={busy} type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50">
                Save Template to Cloud
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: TRIGGER SETTINGS */}
      {subTab === 'settings' && (
        <form onSubmit={handleSaveSettings} className="bg-white border border-slate-200 rounded-2xl p-6 max-w-2xl space-y-4">
          <h2 className="text-lg font-bold text-slate-900">Overdue Recovery Day Triggers</h2>
          <div className="grid grid-cols-2 gap-4 text-sm">
            {([
              ['reminder1Days', 'Reminder 1 (Days Overdue)'],
              ['reminder2Days', 'Reminder 2 (Days Overdue)'],
              ['finalDemandDays', 'Final Demand (Days Overdue)'],
              ['legalNoticeDays', 'Legal Notice (Days Overdue)'],
              ['caseFiledDays', 'Case Filed (Days Overdue)'],
              ['judgmentSettlementDays', 'Judgment / Settlement (Days Overdue)'],
              ['contractExpiryAlertDays', 'Contract Expiry Alert Window (Days)'],
            ] as Array<[keyof LegalRecoverySettings['triggers'], string]>).map(([key, label]) => (
              <div key={key}>
                <label className="block text-xs font-medium text-slate-700 mb-1">{label}</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={settingsDraft.triggers[key]}
                  onChange={e =>
                    setSettingsDraft(prev => ({
                      ...prev,
                      triggers: { ...prev.triggers, [key]: Number(e.target.value || 1) },
                    }))
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg tabular-nums"
                />
              </div>
            ))}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Default Governing Law</label>
            <input
              type="text"
              value={settingsDraft.defaultGoverningLaw}
              onChange={e => setSettingsDraft(prev => ({ ...prev, defaultGoverningLaw: e.target.value }))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm"
            />
          </div>
          <div className="flex justify-end">
            <button disabled={busy} type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50">
              Save Trigger Settings
            </button>
          </div>
        </form>
      )}

      {/* CONTRACT TERMS MODAL */}
      {contractModalOpen && ctForm && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveContract} className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <h2 className="text-lg font-bold text-slate-900">Project Contract Terms</h2>
              <button type="button" onClick={() => setContractModalOpen(false)} className="p-1 text-slate-500"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 overflow-y-auto space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Project</label>
                  <select required value={ctForm.projectId} onChange={e => setCtForm({ ...ctForm, projectId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                    <option value="">Select project...</option>
                    {projects.map(p => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Client</label>
                  <select required value={ctForm.clientId} onChange={e => setCtForm({ ...ctForm, clientId: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                    <option value="">Select client...</option>
                    {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Contract / PO No</label>
                  <input type="text" required value={ctForm.contractPoNumber} onChange={e => setCtForm({ ...ctForm, contractPoNumber: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Start Date</label>
                  <input type="date" value={ctForm.startDate || ''} onChange={e => setCtForm({ ...ctForm, startDate: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Expiry Date</label>
                  <input type="date" value={ctForm.expiryDate || ''} onChange={e => setCtForm({ ...ctForm, expiryDate: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Payment Days</label>
                  <input type="number" min={0} value={ctForm.paymentDays} onChange={e => setCtForm({ ...ctForm, paymentDays: Number(e.target.value || 0) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Retention %</label>
                  <input type="number" step="0.01" min={0} max={100} value={ctForm.retentionPct} onChange={e => setCtForm({ ...ctForm, retentionPct: Number(e.target.value || 0) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Notice Period (Days)</label>
                  <input type="number" min={0} value={ctForm.noticePeriodDays} onChange={e => setCtForm({ ...ctForm, noticePeriodDays: Number(e.target.value || 0) })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Client Signatory</label>
                  <input type="text" value={ctForm.clientSignatoryName || ''} onChange={e => setCtForm({ ...ctForm, clientSignatoryName: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Governing Law</label>
                  <input type="text" value={ctForm.governingLaw} onChange={e => setCtForm({ ...ctForm, governingLaw: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Dispute Resolution Clause</label>
                <textarea rows={2} value={ctForm.disputeClause} onChange={e => setCtForm({ ...ctForm, disputeClause: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                <label className="inline-flex items-center gap-2 font-medium text-slate-800">
                  <input
                    type="checkbox"
                    checked={ctForm.allowsInterestOrPenalty}
                    onChange={e => setCtForm({ ...ctForm, allowsInterestOrPenalty: e.target.checked })}
                  />
                  Contract explicitly allows late-payment interest or penalties
                </label>
                {ctForm.allowsInterestOrPenalty && (
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      placeholder="Rate %"
                      value={ctForm.interestRatePct || 0}
                      onChange={e => setCtForm({ ...ctForm, interestRatePct: Number(e.target.value || 0) })}
                      className="px-3 py-1.5 border border-slate-300 rounded-lg"
                    />
                    <input
                      type="text"
                      placeholder="Clause summary"
                      value={ctForm.penaltyClauseSummary || ''}
                      onChange={e => setCtForm({ ...ctForm, penaltyClauseSummary: e.target.value })}
                      className="px-3 py-1.5 border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Signed Contract Copy (max 1.5 MB)</label>
                <label className="inline-flex items-center gap-2 px-3 py-2 border border-dashed border-slate-300 rounded-lg cursor-pointer text-xs">
                  <Upload className="w-4 h-4" />
                  <span>{ctForm.signedCopyName || 'Upload signed copy'}</span>
                  <input type="file" accept="application/pdf,image/*" onChange={handleUploadSignedCopy} className="hidden" />
                </label>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setContractModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">Cancel</button>
              <button disabled={busy} type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50">
                Save Contract to Cloud
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RECOVERY CASE MODAL */}
      {caseModalOpen && caseForm && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-lg font-bold text-slate-900">Recovery Case — {caseForm.invoiceNo}</h2>
                <p className="text-xs text-slate-600">{caseForm.clientName} • Balance Due: {formatQAR(caseForm.balanceDueQAR)}</p>
              </div>
              <button onClick={() => setCaseModalOpen(false)} className="p-1 text-slate-500"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 overflow-y-auto space-y-5 text-sm flex-1">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Stage</label>
                  <select value={caseForm.stage} onChange={e => setCaseForm({ ...caseForm, stage: e.target.value as LegalRecoveryStage })} className="w-full px-3 py-2 border border-slate-300 rounded-lg">
                    {LEGAL_RECOVERY_STAGES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Task Owner</label>
                  <input type="text" value={caseForm.taskOwner} onChange={e => setCaseForm({ ...caseForm, taskOwner: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Next Action Date</label>
                  <input type="date" value={caseForm.nextActionDate || ''} onChange={e => setCaseForm({ ...caseForm, nextActionDate: e.target.value })} className="w-full px-3 py-2 border border-slate-300 rounded-lg" />
                </div>
              </div>

              <div className="bg-rose-50/50 border border-rose-200 rounded-lg p-3 space-y-2">
                <label className="inline-flex items-center gap-2 font-medium text-rose-900">
                  <input type="checkbox" checked={caseForm.isDisputed} onChange={e => setCaseForm({ ...caseForm, isDisputed: e.target.checked })} />
                  Mark invoice as Disputed
                </label>
                {caseForm.isDisputed && (
                  <input
                    type="text"
                    placeholder="Dispute reason..."
                    value={caseForm.disputeReason || ''}
                    onChange={e => setCaseForm({ ...caseForm, disputeReason: e.target.value })}
                    className="w-full px-3 py-1.5 border border-rose-300 rounded-lg text-xs"
                  />
                )}
              </div>

              {/* Doubtful Debt Provision */}
              <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50">
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-slate-900">Provision for Doubtful Debts</div>
                  <span className="text-xs font-medium text-slate-600">Status: {caseForm.provisionStatus}</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Provision Amount (QAR)</label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={caseForm.doubtfulDebtProvisionQAR}
                      onChange={e =>
                        setCaseForm({
                          ...caseForm,
                          doubtfulDebtProvisionQAR: Number(e.target.value || 0),
                          provisionStatus: 'Pending Approval',
                          provisionEnteredBy: actorName,
                          provisionEnteredAt: new Date().toISOString(),
                        })
                      }
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-600 mb-1">Reason</label>
                    <input
                      type="text"
                      value={caseForm.provisionReason || ''}
                      onChange={e => setCaseForm({ ...caseForm, provisionReason: e.target.value })}
                      className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                {caseForm.doubtfulDebtProvisionQAR > 0 && caseForm.provisionStatus === 'Pending Approval' && (
                  <div className="space-y-2 pt-1">
                    {!provisionAuth.allowed ? (
                      <div className="text-xs text-amber-800">{provisionAuth.reason}</div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleSaveCase({
                              provisionStatus: 'Approved',
                              provisionApprovedBy: actorName,
                              provisionApprovedAt: new Date().toISOString(),
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium"
                        >
                          Approve Provision (Finance)
                        </button>
                        <input
                          type="text"
                          placeholder="Rejection reason..."
                          value={rejectReason}
                          onChange={e => setRejectReason(e.target.value)}
                          className="px-2 py-1 border border-slate-300 rounded-lg text-xs"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handleSaveCase({
                              provisionStatus: 'Rejected',
                              provisionRejectionReason: rejectReason || 'Rejected by Finance',
                            })
                          }
                          className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-medium"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Legal Costs */}
              <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                <div className="flex justify-between font-semibold text-slate-900 text-xs uppercase">
                  <span>Legal Costs</span>
                  <span>Total: {formatQAR(caseForm.legalCostsQAR)}</span>
                </div>
                <div className="flex gap-2">
                  <input type="text" placeholder="Court fee / lawyer fee..." value={newCostLabel} onChange={e => setNewCostLabel(e.target.value)} className="flex-1 px-2 py-1.5 border border-slate-300 rounded-lg text-xs" />
                  <input type="number" step="0.01" placeholder="QAR" value={newCostAmount} onChange={e => setNewCostAmount(e.target.value)} className="w-28 px-2 py-1.5 border border-slate-300 rounded-lg text-xs tabular-nums" />
                  <button type="button" onClick={handleAddLegalCost} className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs">Add</button>
                </div>
                {caseForm.legalCostItems.map(item => (
                  <div key={item.id} className="flex justify-between text-xs text-slate-700 border-t border-slate-100 pt-1">
                    <span>{item.date} — {item.description}</span>
                    <span className="tabular-nums font-medium">{formatQAR(item.amountQAR)}</span>
                  </div>
                ))}
              </div>

              {/* Documents */}
              <div className="border border-slate-200 rounded-lg p-4 space-y-2">
                <div className="font-semibold text-slate-900 text-xs uppercase">Case Documents</div>
                <div className="flex flex-wrap gap-2 items-center">
                  <label className="inline-flex items-center gap-1 px-2 py-1.5 border border-dashed border-slate-300 rounded-lg cursor-pointer text-xs">
                    <Upload className="w-3.5 h-3.5" /> {newDocName || 'Choose file'}
                    <input type="file" accept="application/pdf,image/*" onChange={handleCaseDocUpload} className="hidden" />
                  </label>
                  <button type="button" onClick={handleAddCaseDoc} disabled={!newDocName} className="px-3 py-1.5 rounded-lg bg-slate-800 text-white text-xs disabled:opacity-50">
                    Attach
                  </button>
                </div>
                {caseForm.documents.map(d => (
                  <div key={d.id} className="text-xs text-indigo-700">• {d.name} ({d.uploadedBy})</div>
                ))}
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2">
              <button onClick={() => setCaseModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">Cancel</button>
              <button disabled={busy} onClick={() => handleSaveCase()} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50">
                Save Case to Cloud
              </button>
            </div>
          </div>
        </div>
      )}

      {/* LETTER PREVIEW MODAL */}
      {previewHtml && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl h-[90vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h2 className="text-base font-bold text-slate-900">{previewSubject}</h2>
                <p className="text-xs text-amber-800 font-semibold">{MANDATORY_LEGAL_REVIEW_NOTICE}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handlePrintPreview}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium"
                >
                  <Printer className="w-4 h-4" /> Print / Save PDF
                </button>
                <button onClick={() => setPreviewHtml(null)} className="p-1 text-slate-500"><X className="w-5 h-5" /></button>
              </div>
            </div>
            {previewWarning && (
              <div className="mx-6 mt-3 px-3 py-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs">
                {previewWarning}
              </div>
            )}
            <iframe
              title="Recovery Letter Preview"
              sandbox=""
              srcDoc={previewHtml}
              className="flex-1 w-full border-0 mt-2 rounded-b-2xl bg-slate-100"
            />
          </div>
        </div>
      )}
    </div>
  );
};
