import React, { useCallback, useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowRightLeft,
  Ban,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  FileCheck2,
  FileMinus2,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Link2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  X,
  XCircle,
} from 'lucide-react';
import { ApprovalWorkflowConfig, CompanyProfile, Employee, ProjectRevenueRecord } from '../../types';
import { LiquidCard } from '../../design-system/LiquidCard';
import { downloadBlobFile } from '../../utils/printIframe';
import { formatQAR, getQatarTodayISO, roundQAR, sanitizeCsvCell } from '../../utils/qatarDateMoney';
import {
  AccAccount,
  AccActor,
  AccArEclRun,
  AccArInvoice,
  AccArInvoiceKind,
  AccArPaymentMethod,
  AccArReceipt,
  AccArWriteOff,
  AccBalance,
  AccCostCentreRef,
  AccCustomer,
  AccEclMatrixSettings,
  AccFiscalYear,
  AccJournalVoucher,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  approveAndPostBadDebtWriteOff,
  canUserApproveWriteOff,
  computeArAgeing,
  computeCustomerStatement,
  computeEclAllowancePreview,
  fetchArCustomers,
  fetchArEclRuns,
  fetchArInvoices,
  fetchArReceipts,
  fetchArWriteOffs,
  fetchReadOnlyProjectRevenues,
  formatDDMMYYYY,
  getEffectiveEclMatrix,
  postEclProvisionRun,
  rejectBadDebtWriteOff,
  toggleArCustomerActive,
} from '../../services/accounting';
import {
  ApplyAdvanceModal,
  ArInvoiceFormModal,
  ArReceiptFormModal,
  BadDebtWriteOffModal,
  CustomerFormModal,
  PdcActionModal,
  ProjectRevenueImportModal,
} from './ArModals';
import { JournalDetailModal } from './JournalDetailModal';

interface AccountsReceivableViewProps {
  company: CompanyProfile;
  projectRevenues: ProjectRevenueRecord[];
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  costCentres: AccCostCentreRef[];
  workflowConfigs: ApprovalWorkflowConfig[];
  currentUser?: Employee | null;
  currentRole: string;
  actor: AccActor;
  canDataEntry: boolean;
  canPost: boolean;
  onSettingsUpdated?: (next: AccSettings) => void;
  onSelectSubModule?: (subModuleId: string) => void;
  onRefreshLedger: () => Promise<void>;
}

type ArSubTab = 'invoices' | 'receipts' | 'customers' | 'ageing' | 'ecl';

const INV_STATUS_BADGE: Record<string, string> = {
  Posted: 'bg-cyan-500/15 text-cyan-200 border-cyan-500/35',
  'Partially Paid': 'bg-amber-500/15 text-amber-200 border-amber-500/35',
  Paid: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35',
  'Written Off': 'bg-rose-500/15 text-rose-200 border-rose-500/35',
  Reversed: 'bg-purple-500/15 text-purple-200 border-purple-500/35',
};

const PDC_BADGE: Record<string, string> = {
  Held: 'bg-amber-500/15 text-amber-200 border-amber-500/35',
  Cleared: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35',
  Bounced: 'bg-rose-500/15 text-rose-200 border-rose-500/35',
};

function utilWidthClass(pct: number): string {
  if (pct <= 0) return 'w-0';
  if (pct <= 10) return 'w-1/12';
  if (pct <= 20) return 'w-2/12';
  if (pct <= 30) return 'w-3/12';
  if (pct <= 40) return 'w-4/12';
  if (pct <= 50) return 'w-6/12';
  if (pct <= 65) return 'w-8/12';
  if (pct <= 80) return 'w-9/12';
  if (pct <= 95) return 'w-11/12';
  return 'w-full';
}

function downloadCsv(filename: string, headers: string[], rows: unknown[][]): void {
  const lines = [
    headers.map(h => sanitizeCsvCell(h, true)).join(','),
    ...rows.map(r => r.map(c => sanitizeCsvCell(c, false)).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  downloadBlobFile(blob, filename);
}

export const AccountsReceivableView: React.FC<AccountsReceivableViewProps> = ({
  company,
  projectRevenues: hrProjectRevenues,
  accounts,
  fiscalYears,
  periods,
  balances,
  journals,
  settings,
  rateSettings,
  costCentres,
  workflowConfigs,
  currentUser,
  currentRole,
  actor,
  canDataEntry,
  canPost,
  onSelectSubModule,
  onRefreshLedger,
}) => {
  const [activeTab, setActiveTab] = useState<ArSubTab>('invoices');
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [customers, setCustomers] = useState<AccCustomer[]>([]);
  const [invoices, setInvoices] = useState<AccArInvoice[]>([]);
  const [receipts, setReceipts] = useState<AccArReceipt[]>([]);
  const [writeOffs, setWriteOffs] = useState<AccArWriteOff[]>([]);
  const [eclRuns, setEclRuns] = useState<AccArEclRun[]>([]);
  const [liveProjectRevenues, setLiveProjectRevenues] = useState<ProjectRevenueRecord[]>([]);

  // Filters
  const [invSearch, setInvSearch] = useState('');
  const [invKindFilter, setInvKindFilter] = useState<'ALL' | AccArInvoiceKind>('ALL');
  const [invStatusFilter, setInvStatusFilter] = useState<string>('ALL');
  const [invCustomerFilter, setInvCustomerFilter] = useState<string>('ALL');

  const [rcptSearch, setRcptSearch] = useState('');
  const [rcptMethodFilter, setRcptMethodFilter] = useState<'ALL' | AccArPaymentMethod>('ALL');
  const [rcptPdcFilter, setRcptPdcFilter] = useState<'ALL' | 'Held' | 'Cleared' | 'Bounced'>('ALL');

  const [custSearch, setCustSearch] = useState('');

  // Ageing & Statements
  const todayISO = getQatarTodayISO();
  const [asOfDate, setAsOfDate] = useState(todayISO);
  const [stmtCustomerId, setStmtCustomerId] = useState('');
  const [stmtFromDate, setStmtFromDate] = useState(`${todayISO.slice(0, 4)}-01-01`);
  const [stmtToDate, setStmtToDate] = useState(todayISO);

  // ECL
  const [eclAsOfDate, setEclAsOfDate] = useState(todayISO);
  const [eclPeriodId, setEclPeriodId] = useState('');
  const [eclNotes, setEclNotes] = useState('');
  const [postingEcl, setPostingEcl] = useState(false);

  // Modals
  const [customerModalTarget, setCustomerModalTarget] = useState<'NEW' | AccCustomer | null>(null);
  const [showProjectImportModal, setShowProjectImportModal] = useState(false);
  const [invoiceModalKind, setInvoiceModalKind] = useState<AccArInvoiceKind | null>(null);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [applyAdvanceReceipt, setApplyAdvanceReceipt] = useState<AccArReceipt | null>(null);
  const [pdcModalState, setPdcModalState] = useState<{
    receipt: AccArReceipt;
    mode: 'clear' | 'bounce';
  } | null>(null);
  const [showWriteOffModal, setShowWriteOffModal] = useState(false);
  const [rejectWriteOffTarget, setRejectWriteOffTarget] = useState<AccArWriteOff | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [busyWriteOffId, setBusyWriteOffId] = useState<string | null>(null);
  const [inspectJournalId, setInspectJournalId] = useState<string | null>(null);

  const effectiveEclRule = useMemo(
    () => getEffectiveEclMatrix(rateSettings, settings, eclAsOfDate),
    [rateSettings, settings, eclAsOfDate]
  );
  const effectiveMatrix = effectiveEclRule.value;

  const openFyIds = useMemo(
    () => new Set(fiscalYears.filter(y => y.status === 'Open').map(y => y.id)),
    [fiscalYears]
  );
  const eclEligiblePeriods = useMemo(
    () =>
      periods.filter(
        p => openFyIds.has(p.fiscalYearId) && (p.status === 'Open' || p.status === 'Soft-close')
      ),
    [periods, openFyIds]
  );

  useEffect(() => {
    if (!eclPeriodId && eclEligiblePeriods.length > 0) {
      const match =
        eclEligiblePeriods.find(p => todayISO >= p.startDate && todayISO <= p.endDate) ||
        eclEligiblePeriods[eclEligiblePeriods.length - 1];
      setEclPeriodId(match.id);
    }
  }, [eclEligiblePeriods, eclPeriodId, todayISO]);

  const loadArData = useCallback(async () => {
    setLoading(true);
    try {
      const [custs, invs, rcpts, wos, runs, prs] = await Promise.all([
        fetchArCustomers(),
        fetchArInvoices(),
        fetchArReceipts(),
        fetchArWriteOffs(),
        fetchArEclRuns(),
        fetchReadOnlyProjectRevenues(hrProjectRevenues),
      ]);
      setCustomers(custs);
      setInvoices(invs);
      setReceipts(rcpts);
      setWriteOffs(wos);
      setEclRuns(runs);
      setLiveProjectRevenues(prs);
      setStmtCustomerId(prev => prev || custs[0]?.id || '');
    } catch (err: any) {
      setBanner({
        type: 'error',
        text: err?.message || 'Unable to load Accounts Receivable collections from Firestore.',
      });
    } finally {
      setLoading(false);
    }
  }, [hrProjectRevenues]);

  useEffect(() => {
    loadArData();
  }, [loadArData]);

  const refreshAllWithBanner = async (text: string, alsoRefreshLedger: boolean = true) => {
    setBanner({ type: 'success', text });
    if (alsoRefreshLedger) {
      await Promise.all([loadArData(), onRefreshLedger()]);
    } else {
      await loadArData();
    }
  };

  // Lookup maps
  const prById = useMemo(
    () => new Map(liveProjectRevenues.map(p => [p.id, p])),
    [liveProjectRevenues]
  );
  const unlinkedProjectCount = useMemo(() => {
    const linked = new Set(invoices.map(i => i.sourceProjectRevenueId).filter(Boolean));
    return liveProjectRevenues.filter(p => p.id && !linked.has(p.id) && Number(p.invoiceValue || 0) > 0).length;
  }, [liveProjectRevenues, invoices]);

  const accountById = useMemo(() => new Map(accounts.map(a => [a.id, a])), [accounts]);
  const journalById = useMemo(() => new Map(journals.map(j => [j.id, j])), [journals]);

  // Live Ageing & KPIs
  const liveAgeing = useMemo(
    () => computeArAgeing({ customers, invoices, receipts, asOfDate: todayISO }),
    [customers, invoices, receipts, todayISO]
  );
  const reportAgeing = useMemo(
    () => computeArAgeing({ customers, invoices, receipts, asOfDate }),
    [customers, invoices, receipts, asOfDate]
  );
  const ageingByCustomerId = useMemo(
    () => new Map(liveAgeing.rows.map(r => [r.customer.id, r])),
    [liveAgeing.rows]
  );
  const customerOpenMap = useMemo(
    () => new Map(liveAgeing.rows.map(r => [r.customer.id, r.totalReceivable])),
    [liveAgeing.rows]
  );

  const kpis = useMemo(() => {
    const heldPdcs = receipts.filter(r => r.pdcStatus === 'Held' && r.status === 'Posted');
    const heldPdcTotal = roundQAR(heldPdcs.reduce((s, r) => s + r.amountQAR, 0));
    const overLimitCount = liveAgeing.rows.filter(r => r.overCreditLimit).length;
    const pendingWriteOffs = writeOffs.filter(w => w.status === 'Pending Approval').length;
    return {
      openAr: liveAgeing.totals.totalReceivable,
      retention: liveAgeing.totals.retentionBalance,
      advances: liveAgeing.totals.unallocatedAdvances,
      heldPdcCount: heldPdcs.length,
      heldPdcTotal,
      overLimitCount,
      pendingWriteOffs,
    };
  }, [liveAgeing, receipts, writeOffs]);

  // Filtered Lists
  const filteredInvoices = useMemo(() => {
    const q = invSearch.trim().toLowerCase();
    return invoices.filter(inv => {
      if (invKindFilter !== 'ALL' && inv.kind !== invKindFilter) return false;
      if (invStatusFilter !== 'ALL' && inv.status !== invStatusFilter) return false;
      if (invCustomerFilter !== 'ALL' && inv.customerId !== invCustomerFilter) return false;
      if (!q) return true;
      return (
        inv.docNo.toLowerCase().includes(q) ||
        inv.customerNameEn.toLowerCase().includes(q) ||
        inv.customerCode.toLowerCase().includes(q) ||
        (inv.sourceProjectInvoiceNo || '').toLowerCase().includes(q) ||
        (inv.projectName || '').toLowerCase().includes(q)
      );
    });
  }, [invoices, invSearch, invKindFilter, invStatusFilter, invCustomerFilter]);

  const filteredReceipts = useMemo(() => {
    const q = rcptSearch.trim().toLowerCase();
    return receipts.filter(r => {
      if (rcptMethodFilter !== 'ALL' && r.paymentMethod !== rcptMethodFilter) return false;
      if (rcptPdcFilter !== 'ALL' && r.pdcStatus !== rcptPdcFilter) return false;
      if (!q) return true;
      return (
        r.docNo.toLowerCase().includes(q) ||
        r.customerNameEn.toLowerCase().includes(q) ||
        (r.chequeNo || '').toLowerCase().includes(q) ||
        (r.referenceNo || '').toLowerCase().includes(q)
      );
    });
  }, [receipts, rcptSearch, rcptMethodFilter, rcptPdcFilter]);

  const filteredCustomers = useMemo(() => {
    const q = custSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      c =>
        c.code.toLowerCase().includes(q) ||
        c.nameEn.toLowerCase().includes(q) ||
        (c.nameAr || '').toLowerCase().includes(q) ||
        (c.crNumber || '').toLowerCase().includes(q) ||
        (c.contactPerson || '').toLowerCase().includes(q)
    );
  }, [customers, custSearch]);

  // Statement
  const statementCustomer = useMemo(
    () => customers.find(c => c.id === stmtCustomerId) || null,
    [customers, stmtCustomerId]
  );
  const statement = useMemo(() => {
    if (!statementCustomer) return null;
    return computeCustomerStatement({
      customer: statementCustomer,
      invoices,
      receipts,
      writeOffs,
      fromDate: stmtFromDate,
      toDate: stmtToDate,
    });
  }, [statementCustomer, invoices, receipts, writeOffs, stmtFromDate, stmtToDate]);

  // ECL Preview
  const eclPeriod = eclEligiblePeriods.find(p => p.id === eclPeriodId) || null;
  const eclFy = eclPeriod ? fiscalYears.find(y => y.id === eclPeriod.fiscalYearId) || null : null;
  const eclPreview = useMemo(
    () =>
      computeEclAllowancePreview({
        customers,
        invoices,
        receipts,
        accounts,
        balances,
        journals,
        fiscalYear: eclFy,
        matrix: effectiveMatrix,
        settings,
        rateSettings,
        asOfDate: eclAsOfDate,
      }),
    [customers, invoices, receipts, accounts, balances, journals, eclFy, effectiveMatrix, settings, rateSettings, eclAsOfDate]
  );

  // Handlers
  const handleToggleCustomer = async (customer: AccCustomer) => {
    try {
      await toggleArCustomerActive(customer, !customer.active, actor);
      await refreshAllWithBanner(
        `${customer.code} — ${customer.nameEn} marked ${customer.active ? 'Inactive' : 'Active'}.`,
        false
      );
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to update customer status.' });
    }
  };

  const handlePostEclAdjustment = async () => {
    if (!eclPeriod || !eclFy) {
      setBanner({ type: 'error', text: 'Select an Open or Soft-close accounting period for the ECL run.' });
      return;
    }
    setPostingEcl(true);
    setBanner(null);
    try {
      const run = await postEclProvisionRun({
        asOfDate: eclAsOfDate,
        fiscalYear: eclFy,
        period: eclPeriod,
        matrix: effectiveMatrix,
        buckets: eclPreview.buckets,
        totalExposureQAR: eclPreview.totalExposureQAR,
        requiredEclQAR: eclPreview.requiredEclQAR,
        existingAllowanceQAR: eclPreview.existingAllowanceQAR,
        adjustmentQAR: eclPreview.adjustmentQAR,
        ruleVersionId: effectiveEclRule.versionId,
        notes: eclNotes,
        settings,
        rateSettings,
        actor,
      });
      setEclNotes('');
      await refreshAllWithBanner(
        `Posted IFRS 9 ECL adjusting entry ${run.journalDocNo} (Adjustment: QAR ${formatQAR(run.adjustmentQAR)}).`,
        true
      );
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to post IFRS 9 ECL adjustment.' });
    } finally {
      setPostingEcl(false);
    }
  };

  const handleApproveWriteOff = async (wo: AccArWriteOff) => {
    setBusyWriteOffId(wo.id);
    setBanner(null);
    try {
      const res = await approveAndPostBadDebtWriteOff({
        writeOff: wo,
        currentUser,
        currentRole,
        workflowConfigs,
        settings,
        actor,
      });
      await refreshAllWithBanner(
        `Approved and posted bad-debt write-off ${wo.docNo} via ${res.journalDocNo}.`,
        true
      );
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to approve write-off.' });
    } finally {
      setBusyWriteOffId(null);
    }
  };

  const handleConfirmRejectWriteOff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectWriteOffTarget) return;
    setBusyWriteOffId(rejectWriteOffTarget.id);
    setBanner(null);
    try {
      await rejectBadDebtWriteOff({
        writeOff: rejectWriteOffTarget,
        reason: rejectReason,
        actor,
      });
      const code = rejectWriteOffTarget.docNo;
      setRejectWriteOffTarget(null);
      setRejectReason('');
      await refreshAllWithBanner(`Rejected bad-debt write-off request ${code}.`, false);
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to reject write-off.' });
    } finally {
      setBusyWriteOffId(null);
    }
  };

  const handleExportInvoicesCsv = () => {
    downloadCsv(
      `ar_invoices_${todayISO}.csv`,
      [
        'Doc No',
        'Kind',
        'Source',
        'Project Inv #',
        'Customer Code',
        'Customer Name',
        'Invoice Date',
        'Due Date',
        'Currency',
        'Gross (QAR)',
        'Advance Ded. (QAR)',
        'Retention (QAR)',
        'GP/Med Ded. (QAR)',
        'Net Receivable (QAR)',
        'Received (QAR)',
        'Credited (QAR)',
        'Written Off (QAR)',
        'Open Balance (QAR)',
        'Retention Open (QAR)',
        'Status',
        'Journal #',
      ],
      filteredInvoices.map(i => [
        i.docNo,
        i.kind,
        i.source,
        i.sourceProjectInvoiceNo || '',
        i.customerCode,
        i.customerNameEn,
        formatDDMMYYYY(i.invoiceDate),
        formatDDMMYYYY(i.dueDate),
        i.currency,
        i.grossAmountQAR.toFixed(2),
        i.advanceDeductionQAR.toFixed(2),
        i.retentionAmountQAR.toFixed(2),
        i.otherDeductionQAR.toFixed(2),
        i.netReceivableQAR.toFixed(2),
        i.amountReceivedQAR.toFixed(2),
        i.creditedAmountQAR.toFixed(2),
        i.writtenOffAmountQAR.toFixed(2),
        i.balanceReceivableQAR.toFixed(2),
        i.retentionBalanceQAR.toFixed(2),
        i.status,
        i.journalDocNo,
      ])
    );
  };

  const handleExportAgeingCsv = () => {
    downloadCsv(
      `ar_ageing_${asOfDate}.csv`,
      [
        'Customer Code',
        'Customer Name',
        'Current',
        '1-30 Days',
        '31-60 Days',
        '61-90 Days',
        '91-120 Days',
        '120+ Days',
        'Total AR (QAR)',
        'Retention (QAR)',
        'Unallocated Advances (QAR)',
        'Net Exposure (QAR)',
        'Credit Limit (QAR)',
      ],
      [
        ...reportAgeing.rows.map(r => [
          r.customer.code,
          r.customer.nameEn,
          r.current.toFixed(2),
          r.d1_30.toFixed(2),
          r.d31_60.toFixed(2),
          r.d61_90.toFixed(2),
          r.d91_120.toFixed(2),
          r.over120.toFixed(2),
          r.totalReceivable.toFixed(2),
          r.retentionBalance.toFixed(2),
          r.unallocatedAdvances.toFixed(2),
          r.netExposure.toFixed(2),
          r.creditLimitQAR.toFixed(2),
        ]),
        [
          'TOTAL',
          '',
          reportAgeing.totals.current.toFixed(2),
          reportAgeing.totals.d1_30.toFixed(2),
          reportAgeing.totals.d31_60.toFixed(2),
          reportAgeing.totals.d61_90.toFixed(2),
          reportAgeing.totals.d91_120.toFixed(2),
          reportAgeing.totals.over120.toFixed(2),
          reportAgeing.totals.totalReceivable.toFixed(2),
          reportAgeing.totals.retentionBalance.toFixed(2),
          reportAgeing.totals.unallocatedAdvances.toFixed(2),
          reportAgeing.totals.netExposure.toFixed(2),
          '',
        ],
      ]
    );
  };

  const handleExportStatementCsv = () => {
    if (!statementCustomer || !statement) return;
    downloadCsv(
      `statement_${statementCustomer.code}_${stmtFromDate}_${stmtToDate}.csv`,
      ['Date', 'Document #', 'Type', 'Reference', 'Description', 'Debit (QAR)', 'Credit (QAR)', 'Balance (QAR)'],
      [
        [formatDDMMYYYY(stmtFromDate), '', 'Opening', '', 'Opening Balance Brought Forward', '', '', statement.openingBalanceQAR.toFixed(2)],
        ...statement.entries.map(e => [
          formatDDMMYYYY(e.date),
          e.docNo,
          e.type,
          e.reference,
          e.description,
          e.debitQAR > 0 ? e.debitQAR.toFixed(2) : '',
          e.creditQAR > 0 ? e.creditQAR.toFixed(2) : '',
          e.runningBalanceQAR.toFixed(2),
        ]),
        [
          formatDDMMYYYY(stmtToDate),
          '',
          'Closing',
          '',
          'Closing Balance Carried Forward',
          statement.totalDebitQAR.toFixed(2),
          statement.totalCreditQAR.toFixed(2),
          statement.closingBalanceQAR.toFixed(2),
        ],
      ]
    );
  };

  const handleExportStatementPdf = () => {
    if (!statementCustomer || !statement) return;
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const margin = 12;

    const drawHeader = () => {
      pdf.setFillColor(15, 23, 42);
      pdf.rect(0, 0, pageW, 30, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(13);
      pdf.text(company.name || 'Statement of Account', margin, 11);

      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(203, 213, 225);
      const regLine = [
        company.crNumber ? `CR: ${company.crNumber}` : '',
        company.taxNumber ? `Tax Card: ${company.taxNumber}` : '',
        company.phone ? `Tel: ${company.phone}` : '',
        company.email || '',
      ]
        .filter(Boolean)
        .join('  |  ');
      if (regLine) pdf.text(regLine, margin, 17);
      const addrLine = [company.address, company.city, company.country].filter(Boolean).join(', ');
      if (addrLine) pdf.text(addrLine, margin, 22);
      if (company.iban) pdf.text(`IBAN: ${company.iban}`, margin, 27);

      pdf.setTextColor(103, 232, 249);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(11);
      pdf.text('STATEMENT OF ACCOUNT', pageW - margin, 12, { align: 'right' });
      pdf.setFont('helvetica', 'normal');
      pdf.setFontSize(8);
      pdf.setTextColor(226, 232, 240);
      pdf.text(
        `Period: ${formatDDMMYYYY(stmtFromDate)} to ${formatDDMMYYYY(stmtToDate)}`,
        pageW - margin,
        18,
        { align: 'right' }
      );
      pdf.text(`Currency: QAR  |  Printed: ${formatDDMMYYYY(todayISO)}`, pageW - margin, 23, {
        align: 'right',
      });
    };

    const drawTableHead = (startY: number) => {
      pdf.setFillColor(241, 245, 249);
      pdf.rect(margin, startY, pageW - margin * 2, 7, 'F');
      pdf.setTextColor(15, 23, 42);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.5);
      pdf.text('Date', margin + 1.5, startY + 4.7);
      pdf.text('Doc #', margin + 21, startY + 4.7);
      pdf.text('Type', margin + 47, startY + 4.7);
      pdf.text('Reference / Description', margin + 71, startY + 4.7);
      pdf.text('Debit', pageW - margin - 46, startY + 4.7, { align: 'right' });
      pdf.text('Credit', pageW - margin - 23, startY + 4.7, { align: 'right' });
      pdf.text('Balance', pageW - margin - 1.5, startY + 4.7, { align: 'right' });
    };

    drawHeader();

    // Customer block
    let y = 37;
    pdf.setTextColor(15, 23, 42);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(9.5);
    pdf.text(`${statementCustomer.code} — ${statementCustomer.nameEn}`, margin, y);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    pdf.setTextColor(71, 85, 105);
    const custMeta = [
      statementCustomer.crNumber ? `CR: ${statementCustomer.crNumber}` : '',
      statementCustomer.taxId ? `TIN: ${statementCustomer.taxId}` : '',
      `Terms: ${statementCustomer.paymentTermsDays} days`,
      statementCustomer.creditLimitQAR > 0
        ? `Credit Limit: QAR ${formatQAR(statementCustomer.creditLimitQAR)}`
        : '',
    ]
      .filter(Boolean)
      .join('   |   ');
    pdf.text(custMeta, margin, y + 5);
    if (statementCustomer.address || statementCustomer.email) {
      pdf.text(
        [statementCustomer.contactPerson, statementCustomer.phone, statementCustomer.email, statementCustomer.address]
          .filter(Boolean)
          .join(' • '),
        margin,
        y + 9.5
      );
    }

    // Summary box
    const boxY = y + 13;
    const boxW = (pageW - margin * 2) / 4;
    const cards = [
      { label: 'Opening Balance', value: `QAR ${formatQAR(statement.openingBalanceQAR)}` },
      { label: 'Total Invoiced (Dr)', value: `QAR ${formatQAR(statement.totalDebitQAR)}` },
      { label: 'Total Settled (Cr)', value: `QAR ${formatQAR(statement.totalCreditQAR)}` },
      { label: 'Closing Balance', value: `QAR ${formatQAR(statement.closingBalanceQAR)}` },
    ];
    cards.forEach((c, idx) => {
      const x = margin + idx * boxW;
      pdf.setDrawColor(203, 213, 225);
      pdf.rect(x, boxY, boxW - 1.5, 13);
      pdf.setFontSize(7);
      pdf.setTextColor(100, 116, 139);
      pdf.setFont('helvetica', 'normal');
      pdf.text(c.label, x + 2.5, boxY + 4.5);
      pdf.setFontSize(9);
      pdf.setTextColor(15, 23, 42);
      pdf.setFont('helvetica', 'bold');
      pdf.text(c.value, x + 2.5, boxY + 10.2);
    });

    y = boxY + 18;
    drawTableHead(y);
    y += 7;

    const allRows = [
      {
        date: formatDDMMYYYY(stmtFromDate),
        docNo: '—',
        type: 'Opening',
        desc: 'Opening Balance Brought Forward',
        dr: '',
        cr: '',
        bal: formatQAR(statement.openingBalanceQAR),
        bold: true,
      },
      ...statement.entries.map(e => ({
        date: formatDDMMYYYY(e.date),
        docNo: e.docNo,
        type: e.type,
        desc: `${e.reference !== '—' ? `[${e.reference}] ` : ''}${e.description}`,
        dr: e.debitQAR > 0 ? formatQAR(e.debitQAR) : '—',
        cr: e.creditQAR > 0 ? formatQAR(e.creditQAR) : '—',
        bal: formatQAR(e.runningBalanceQAR),
        bold: false,
      })),
    ];

    allRows.forEach(row => {
      if (y > pageH - 22) {
        pdf.addPage();
        drawHeader();
        y = 36;
        drawTableHead(y);
        y += 7;
      }
      pdf.setDrawColor(226, 232, 240);
      pdf.line(margin, y + 6, pageW - margin, y + 6);
      pdf.setFont('helvetica', row.bold ? 'bold' : 'normal');
      pdf.setFontSize(7.3);
      pdf.setTextColor(15, 23, 42);
      pdf.text(row.date, margin + 1.5, y + 4.2);
      pdf.text(row.docNo.slice(0, 18), margin + 21, y + 4.2);
      pdf.text(row.type.slice(0, 15), margin + 47, y + 4.2);
      pdf.text(row.desc.slice(0, 42), margin + 71, y + 4.2);
      pdf.text(row.dr, pageW - margin - 46, y + 4.2, { align: 'right' });
      pdf.text(row.cr, pageW - margin - 23, y + 4.2, { align: 'right' });
      pdf.text(row.bal, pageW - margin - 1.5, y + 4.2, { align: 'right' });
      y += 6.2;
    });

    // Closing line
    pdf.setFillColor(241, 245, 249);
    pdf.rect(margin, y + 1, pageW - margin * 2, 7.5, 'F');
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(15, 23, 42);
    pdf.text('Closing Balance (QAR)', margin + 1.5, y + 6);
    pdf.text(formatQAR(statement.totalDebitQAR), pageW - margin - 46, y + 6, { align: 'right' });
    pdf.text(formatQAR(statement.totalCreditQAR), pageW - margin - 23, y + 6, { align: 'right' });
    pdf.text(formatQAR(statement.closingBalanceQAR), pageW - margin - 1.5, y + 6, { align: 'right' });

    const blob = pdf.output('blob');
    downloadBlobFile(blob, `statement_${statementCustomer.code}_${stmtToDate}.pdf`);
  };

  const inspectJournal = inspectJournalId ? journalById.get(inspectJournalId) || null : null;

  return (
    <div className="space-y-4">
      {/* Status Banner */}
      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            banner.type === 'success'
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/12 border-rose-500/35 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">Gross Open AR</div>
          <div className="text-lg font-black text-cyan-300 font-mono mt-1">
            {formatQAR(kpis.openAr)}
          </div>
          <div className="text-[10px] text-slate-500">QAR trade receivables</div>
        </LiquidCard>

        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">Retention Receivable</div>
          <div className="text-lg font-black text-purple-300 font-mono mt-1">
            {formatQAR(kpis.retention)}
          </div>
          <div className="text-[10px] text-slate-500">QAR contract holdbacks</div>
        </LiquidCard>

        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">Unallocated Advances</div>
          <div className="text-lg font-black text-amber-300 font-mono mt-1">
            {formatQAR(kpis.advances)}
          </div>
          <div className="text-[10px] text-slate-500">Available to apply</div>
        </LiquidCard>

        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">Held PDCs ({kpis.heldPdcCount})</div>
          <div className="text-lg font-black text-white font-mono mt-1">
            {formatQAR(kpis.heldPdcTotal)}
          </div>
          <div className="text-[10px] text-slate-500">Pending bank clearance</div>
        </LiquidCard>

        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">Over Credit Limit</div>
          <div
            className={`text-lg font-black font-mono mt-1 ${
              kpis.overLimitCount > 0 ? 'text-rose-400' : 'text-emerald-300'
            }`}
          >
            {kpis.overLimitCount}
          </div>
          <div className="text-[10px] text-slate-500">
            of {customers.filter(c => c.creditLimitQAR > 0).length} capped customers
          </div>
        </LiquidCard>

        <LiquidCard variant="surface" padding="sm">
          <div className="text-[11px] text-slate-400">Pending Write-Offs</div>
          <div
            className={`text-lg font-black font-mono mt-1 ${
              kpis.pendingWriteOffs > 0 ? 'text-amber-300' : 'text-slate-300'
            }`}
          >
            {kpis.pendingWriteOffs}
          </div>
          <div className="text-[10px] text-slate-500">Awaiting checker approval</div>
        </LiquidCard>
      </div>

      {/* Sub-tabs & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'invoices', label: `Invoices & CNs (${invoices.length})`, icon: FileText },
              { id: 'receipts', label: `Receipts & PDCs (${receipts.length})`, icon: CreditCard },
              { id: 'customers', label: `Customers (${customers.length})`, icon: Users },
              { id: 'ageing', label: 'Ageing & Statements', icon: FileSpreadsheet },
              {
                id: 'ecl',
                label: `IFRS 9 ECL & Write-Offs${kpis.pendingWriteOffs > 0 ? ` (${kpis.pendingWriteOffs})` : ''}`,
                icon: ShieldAlert,
              },
            ] as const
          ).map(tab => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border cursor-pointer ${
                  active
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/45'
                    : 'bg-slate-900/70 text-slate-400 border-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canPost && (
            <>
              <button
                type="button"
                onClick={() => setShowProjectImportModal(true)}
                className="px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Link Project Invoices ({unlinkedProjectCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setInvoiceModalKind('Invoice')}
                className="px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>New Invoice</span>
              </button>
              <button
                type="button"
                onClick={() => setInvoiceModalKind('CreditNote')}
                className="px-3 py-2 rounded-xl bg-purple-600/80 hover:bg-purple-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileMinus2 className="w-3.5 h-3.5" />
                <span>Credit Note</span>
              </button>
              <button
                type="button"
                onClick={() => setShowReceiptModal(true)}
                className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                <span>Record Receipt</span>
              </button>
            </>
          )}
          {canDataEntry && (
            <button
              type="button"
              onClick={() => setCustomerModalTarget('NEW')}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Customer</span>
            </button>
          )}
          <button
            type="button"
            onClick={loadArData}
            disabled={loading}
            className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 cursor-pointer disabled:opacity-50"
            title="Refresh AR data"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* TAB 1: INVOICES & CREDIT NOTES */}
      {activeTab === 'invoices' && (
        <LiquidCard variant="glass" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative min-w-[210px] flex-1 max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={invSearch}
                  onChange={e => setInvSearch(e.target.value)}
                  placeholder="Search doc #, customer, project..."
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500"
                />
              </div>
              <select
                value={invKindFilter}
                onChange={e => setInvKindFilter(e.target.value as 'ALL' | AccArInvoiceKind)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200"
              >
                <option value="ALL">All Types</option>
                <option value="Invoice">Invoices</option>
                <option value="CreditNote">Credit Notes</option>
              </select>
              <select
                value={invStatusFilter}
                onChange={e => setInvStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200"
              >
                <option value="ALL">All Statuses</option>
                <option value="Posted">Posted</option>
                <option value="Partially Paid">Partially Paid</option>
                <option value="Paid">Paid</option>
                <option value="Written Off">Written Off</option>
                <option value="Reversed">Reversed</option>
              </select>
              <select
                value={invCustomerFilter}
                onChange={e => setInvCustomerFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200 max-w-[200px]"
              >
                <option value="ALL">All Customers</option>
                {customers.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleExportInvoicesCsv}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" /> Export CSV
            </button>
          </div>

          {filteredInvoices.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              {loading
                ? 'Loading customer invoices...'
                : 'No AR invoices or credit notes match the active filters.'}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/90 text-[11px] text-slate-400 uppercase border-b border-slate-800">
                  <tr>
                    <th className="p-2.5">Doc # / Source</th>
                    <th className="p-2.5">Customer</th>
                    <th className="p-2.5">Date / Due</th>
                    <th className="p-2.5 text-right">Gross (QAR)</th>
                    <th className="p-2.5 text-right">Net AR (QAR)</th>
                    <th className="p-2.5 text-right">Collected</th>
                    <th className="p-2.5 text-right">Open Balance</th>
                    <th className="p-2.5 text-right">Ret. Open</th>
                    <th className="p-2.5">Status</th>
                    <th className="p-2.5">GL Journal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredInvoices.map(inv => {
                    const livePr = inv.sourceProjectRevenueId
                      ? prById.get(inv.sourceProjectRevenueId)
                      : undefined;
                    const livePrRec = Number(livePr?.amountReceived || 0);
                    const recDelta =
                      livePr && Math.abs(roundQAR(livePrRec - inv.amountReceivedQAR)) >= 0.01;
                    const overdue =
                      inv.kind === 'Invoice' &&
                      inv.balanceReceivableQAR > 0.005 &&
                      inv.dueDate < todayISO;

                    return (
                      <tr key={inv.id} className="hover:bg-slate-800/35">
                        <td className="p-2.5 whitespace-nowrap">
                          <div className="font-mono font-bold text-white flex items-center gap-1.5">
                            <span>{inv.docNo}</span>
                            {inv.kind === 'CreditNote' && (
                              <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-200 text-[9px] font-bold">
                                CN
                              </span>
                            )}
                          </div>
                          {inv.source === 'ProjectRevenue' ? (
                            <div className="text-[10px] text-emerald-300 flex items-center gap-1 mt-0.5">
                              <Link2 className="w-3 h-3" />
                              <span>PR: {inv.sourceProjectInvoiceNo}</span>
                              {recDelta && (
                                <span
                                  className="px-1 rounded bg-amber-500/20 text-amber-200"
                                  title={`Source project_revenues shows amountReceived QAR ${formatQAR(livePrRec)} vs AR QAR ${formatQAR(inv.amountReceivedQAR)}`}
                                >
                                  Src rec&apos;d: {formatQAR(livePrRec)}
                                </span>
                              )}
                            </div>
                          ) : inv.linkedCreditForDocNo ? (
                            <div className="text-[10px] text-purple-300 mt-0.5">
                              Ref: {inv.linkedCreditForDocNo}
                            </div>
                          ) : (
                            <div className="text-[10px] text-slate-500 mt-0.5">Manual</div>
                          )}
                        </td>
                        <td className="p-2.5">
                          <div className="font-semibold text-slate-100">{inv.customerNameEn}</div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {inv.customerCode}
                            {inv.projectName ? ` • ${inv.projectName}` : ''}
                          </div>
                        </td>
                        <td className="p-2.5 whitespace-nowrap font-mono text-[11px]">
                          <div className="text-slate-200">{formatDDMMYYYY(inv.invoiceDate)}</div>
                          <div className={overdue ? 'text-rose-400 font-bold' : 'text-slate-400'}>
                            Due {formatDDMMYYYY(inv.dueDate)}
                          </div>
                        </td>
                        <td className="p-2.5 text-right font-mono text-slate-300">
                          {formatQAR(inv.grossAmountQAR)}
                          {inv.currency !== 'QAR' && (
                            <div className="text-[10px] text-slate-500">
                              {inv.currency} {formatQAR(inv.grossAmountForeign)}
                            </div>
                          )}
                        </td>
                        <td className="p-2.5 text-right font-mono text-white font-semibold">
                          {inv.kind === 'CreditNote' ? `(${formatQAR(inv.netReceivableQAR)})` : formatQAR(inv.netReceivableQAR)}
                        </td>
                        <td className="p-2.5 text-right font-mono text-emerald-300">
                          {inv.amountReceivedQAR > 0 ? formatQAR(inv.amountReceivedQAR) : '—'}
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-cyan-300">
                          {formatQAR(inv.balanceReceivableQAR)}
                        </td>
                        <td className="p-2.5 text-right font-mono text-purple-300">
                          {inv.retentionBalanceQAR > 0 ? formatQAR(inv.retentionBalanceQAR) : '—'}
                        </td>
                        <td className="p-2.5 whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                              INV_STATUS_BADGE[inv.status] || 'bg-slate-800 text-slate-200 border-slate-700'
                            }`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="p-2.5 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setInspectJournalId(inv.journalId)}
                            className="text-cyan-300 hover:text-cyan-200 font-mono text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>{inv.journalDocNo}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </LiquidCard>
      )}

      {/* TAB 2: RECEIPTS & PDCS */}
      {activeTab === 'receipts' && (
        <LiquidCard variant="glass" padding="md">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <div className="relative min-w-[210px] flex-1 max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={rcptSearch}
                onChange={e => setRcptSearch(e.target.value)}
                placeholder="Search RV #, customer, cheque #..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500"
              />
            </div>
            <select
              value={rcptMethodFilter}
              onChange={e => setRcptMethodFilter(e.target.value as 'ALL' | AccArPaymentMethod)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200"
            >
              <option value="ALL">All Methods</option>
              <option value="Transfer">Transfer</option>
              <option value="Bank">Bank</option>
              <option value="Cheque">Cheque</option>
              <option value="Cash">Cash</option>
              <option value="PDC">PDC</option>
            </select>
            <select
              value={rcptPdcFilter}
              onChange={e =>
                setRcptPdcFilter(e.target.value as 'ALL' | 'Held' | 'Cleared' | 'Bounced')
              }
              className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200"
            >
              <option value="ALL">All PDC States</option>
              <option value="Held">PDC Held</option>
              <option value="Cleared">PDC Cleared</option>
              <option value="Bounced">PDC Bounced</option>
            </select>
          </div>

          {filteredReceipts.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              No customer receipts match the active filters.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/90 text-[11px] text-slate-400 uppercase border-b border-slate-800">
                  <tr>
                    <th className="p-2.5">RV # / Date</th>
                    <th className="p-2.5">Customer</th>
                    <th className="p-2.5">Type / Method</th>
                    <th className="p-2.5">Cheque / Deposit</th>
                    <th className="p-2.5 text-right">Amount (QAR)</th>
                    <th className="p-2.5 text-right">Allocated</th>
                    <th className="p-2.5 text-right">Unallocated</th>
                    <th className="p-2.5">PDC / Status</th>
                    <th className="p-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredReceipts.map(r => (
                    <tr key={r.id} className="hover:bg-slate-800/35">
                      <td className="p-2.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setInspectJournalId(r.journalId)}
                          className="font-mono font-bold text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <span>{r.docNo}</span>
                          <ExternalLink className="w-3 h-3" />
                        </button>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {formatDDMMYYYY(r.receiptDate)}
                        </div>
                      </td>
                      <td className="p-2.5">
                        <div className="font-semibold text-slate-100">{r.customerNameEn}</div>
                        <div className="text-[10px] text-slate-400">
                          {r.allocations.length > 0
                            ? `Allocs: ${r.allocations.map(a => a.invoiceDocNo).join(', ')}`
                            : 'No invoice allocation yet'}
                        </div>
                      </td>
                      <td className="p-2.5 whitespace-nowrap">
                        <div className="text-slate-200 font-semibold">{r.paymentMethod}</div>
                        <div className="text-[10px] text-slate-400">
                          {r.receiptKind === 'AdvanceReceipt'
                            ? 'Advance'
                            : r.receiptKind === 'RetentionRelease'
                              ? 'Retention Release'
                              : 'Invoice Receipt'}
                        </div>
                      </td>
                      <td className="p-2.5 text-[11px]">
                        <div className="text-slate-200 truncate max-w-[200px]">{r.depositAccountLabel}</div>
                        {r.chequeNo && (
                          <div className="text-[10px] text-slate-400 font-mono">
                            Chq #{r.chequeNo}
                            {r.chequeDate ? ` • Due ${formatDDMMYYYY(r.chequeDate)}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold text-white">
                        {formatQAR(r.amountQAR)}
                      </td>
                      <td className="p-2.5 text-right font-mono text-emerald-300">
                        {formatQAR(r.allocatedAmountQAR)}
                      </td>
                      <td className="p-2.5 text-right font-mono text-amber-300">
                        {r.unallocatedAmountQAR > 0.005 ? formatQAR(r.unallocatedAmountQAR) : '—'}
                      </td>
                      <td className="p-2.5 whitespace-nowrap">
                        {r.pdcStatus !== 'NotApplicable' ? (
                          <div className="space-y-0.5">
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                                PDC_BADGE[r.pdcStatus] || ''
                              }`}
                            >
                              PDC {r.pdcStatus}
                            </span>
                            {r.pdcClearJournalId && (
                              <div>
                                <button
                                  type="button"
                                  onClick={() => setInspectJournalId(r.pdcClearJournalId!)}
                                  className="text-[10px] font-mono text-emerald-300 hover:underline cursor-pointer"
                                >
                                  {r.pdcClearJournalDocNo}
                                </button>
                              </div>
                            )}
                            {r.pdcBounceJournalId && (
                              <div>
                                <button
                                  type="button"
                                  onClick={() => setInspectJournalId(r.pdcBounceJournalId!)}
                                  className="text-[10px] font-mono text-rose-300 hover:underline cursor-pointer"
                                >
                                  {r.pdcBounceJournalDocNo}
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                              r.status === 'Posted'
                                ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35'
                                : 'bg-purple-500/15 text-purple-200 border-purple-500/35'
                            }`}
                          >
                            {r.status}
                          </span>
                        )}
                      </td>
                      <td className="p-2.5 text-right whitespace-nowrap">
                        {canPost && (
                          <div className="inline-flex items-center gap-1">
                            {r.status === 'Posted' &&
                              r.pdcStatus !== 'Bounced' &&
                              r.unallocatedAmountQAR > 0.005 && (
                                <button
                                  type="button"
                                  onClick={() => setApplyAdvanceReceipt(r)}
                                  className="px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <ArrowRightLeft className="w-3 h-3" /> Apply
                                </button>
                              )}
                            {r.pdcStatus === 'Held' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setPdcModalState({ receipt: r, mode: 'clear' })}
                                  className="px-2 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-200 text-[10px] font-bold cursor-pointer"
                                >
                                  Clear
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPdcModalState({ receipt: r, mode: 'bounce' })}
                                  className="px-2 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer"
                                >
                                  <Ban className="w-3 h-3" /> Bounce
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </LiquidCard>
      )}

      {/* TAB 3: CUSTOMERS */}
      {activeTab === 'customers' && (
        <LiquidCard variant="glass" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="relative min-w-[220px] flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={custSearch}
                onChange={e => setCustSearch(e.target.value)}
                placeholder="Search customer code, name, CR..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white placeholder-slate-500"
              />
            </div>
            <div className="text-xs text-slate-400">
              {customers.filter(c => c.active).length} active / {customers.length} total
            </div>
          </div>

          {filteredCustomers.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400">
              No customers registered yet. Add a customer manually or auto-create them when linking project invoices.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/90 text-[11px] text-slate-400 uppercase border-b border-slate-800">
                  <tr>
                    <th className="p-2.5">Code / Name</th>
                    <th className="p-2.5">CR / TIN / Contact</th>
                    <th className="p-2.5">AR GL / Terms</th>
                    <th className="p-2.5 text-right">Open AR</th>
                    <th className="p-2.5 text-right">Retention</th>
                    <th className="p-2.5 text-right">Advances</th>
                    <th className="p-2.5 min-w-[165px]">Credit Limit</th>
                    <th className="p-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredCustomers.map(c => {
                    const ag = ageingByCustomerId.get(c.id);
                    const arAcc = accountById.get(c.receivableAccountId);
                    const pct = ag?.creditUtilizationPct || 0;
                    const over = ag?.overCreditLimit || false;
                    return (
                      <tr key={c.id} className={!c.active ? 'opacity-55' : 'hover:bg-slate-800/35'}>
                        <td className="p-2.5">
                          <div className="font-mono text-[10px] text-cyan-300 font-bold">{c.code}</div>
                          <div className="font-semibold text-white">{c.nameEn}</div>
                          {c.nameAr && <div className="text-[11px] text-slate-400">{c.nameAr}</div>}
                        </td>
                        <td className="p-2.5 text-[11px] text-slate-300">
                          <div className="font-mono text-[10px] text-slate-400">
                            CR: {c.crNumber || '—'} • TIN: {c.taxId || '—'}
                          </div>
                          <div>{c.contactPerson || '—'}</div>
                          {c.email && <div className="text-[10px] text-slate-400">{c.email}</div>}
                        </td>
                        <td className="p-2.5 text-[11px]">
                          <div className="font-mono text-slate-200">{arAcc?.code || '1122'}</div>
                          <div className="text-[10px] text-slate-400">Net {c.paymentTermsDays} days</div>
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-cyan-300">
                          {formatQAR(ag?.totalReceivable || 0)}
                        </td>
                        <td className="p-2.5 text-right font-mono text-purple-300">
                          {formatQAR(ag?.retentionBalance || 0)}
                        </td>
                        <td className="p-2.5 text-right font-mono text-amber-300">
                          {formatQAR(ag?.unallocatedAdvances || 0)}
                        </td>
                        <td className="p-2.5">
                          {c.creditLimitQAR > 0 ? (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10px] font-mono">
                                <span className="text-slate-300">{formatQAR(c.creditLimitQAR)}</span>
                                <span className={over ? 'text-rose-400 font-bold' : 'text-slate-400'}>
                                  {pct.toFixed(0)}%
                                </span>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    over
                                      ? 'bg-rose-500'
                                      : pct >= 80
                                        ? 'bg-amber-400'
                                        : 'bg-cyan-400'
                                  } ${utilWidthClass(pct)}`}
                                />
                              </div>
                              {over && (
                                <span className="inline-flex items-center gap-0.5 text-[9px] font-bold text-rose-300">
                                  <AlertTriangle className="w-2.5 h-2.5" /> Over Limit
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-500">No cap</span>
                          )}
                        </td>
                        <td className="p-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setStmtCustomerId(c.id);
                                setActiveTab('ageing');
                              }}
                              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[10px] font-semibold cursor-pointer"
                            >
                              Statement
                            </button>
                            {canDataEntry && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setCustomerModalTarget(c)}
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                                  title="Edit customer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleToggleCustomer(c)}
                                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                                  title={c.active ? 'Deactivate' : 'Activate'}
                                >
                                  {c.active ? (
                                    <UserX className="w-3.5 h-3.5 text-rose-400" />
                                  ) : (
                                    <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </LiquidCard>
      )}

      {/* TAB 4: AR AGEING & CUSTOMER STATEMENTS */}
      {activeTab === 'ageing' && (
        <div className="space-y-4">
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-white">Accounts Receivable Ageing Schedule</h3>
                <p className="text-[11px] text-slate-400">
                  Bucketed by overdue days past invoice due date as of {formatDDMMYYYY(asOfDate)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-xs text-slate-400">As of:</label>
                <input
                  type="date"
                  value={asOfDate}
                  onChange={e => setAsOfDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                />
                <button
                  type="button"
                  onClick={handleExportAgeingCsv}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-[10px] text-slate-400 uppercase border-b border-slate-800">
                  <tr>
                    <th className="p-2.5">Customer</th>
                    <th className="p-2.5 text-right">Current</th>
                    <th className="p-2.5 text-right">1–30</th>
                    <th className="p-2.5 text-right">31–60</th>
                    <th className="p-2.5 text-right">61–90</th>
                    <th className="p-2.5 text-right">91–120</th>
                    <th className="p-2.5 text-right">120+</th>
                    <th className="p-2.5 text-right">Total AR</th>
                    <th className="p-2.5 text-right">Retention</th>
                    <th className="p-2.5 text-right">Advances</th>
                    <th className="p-2.5 text-right">Limit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80 font-mono text-[11px]">
                  {reportAgeing.rows.map(r => (
                    <tr
                      key={r.customer.id}
                      onClick={() => setStmtCustomerId(r.customer.id)}
                      className={`cursor-pointer hover:bg-slate-800/40 ${
                        stmtCustomerId === r.customer.id ? 'bg-cyan-500/5' : ''
                      }`}
                    >
                      <td className="p-2.5 font-sans">
                        <div className="font-semibold text-white flex items-center gap-1.5">
                          <span>{r.customer.nameEn}</span>
                          {r.overCreditLimit && (
                            <AlertTriangle className="w-3 h-3 text-rose-400 shrink-0" />
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">{r.customer.code}</div>
                      </td>
                      <td className="p-2.5 text-right text-slate-200">{formatQAR(r.current)}</td>
                      <td className="p-2.5 text-right text-slate-200">{formatQAR(r.d1_30)}</td>
                      <td className="p-2.5 text-right text-amber-200">{formatQAR(r.d31_60)}</td>
                      <td className="p-2.5 text-right text-amber-300">{formatQAR(r.d61_90)}</td>
                      <td className="p-2.5 text-right text-orange-300">{formatQAR(r.d91_120)}</td>
                      <td className="p-2.5 text-right text-rose-300">{formatQAR(r.over120)}</td>
                      <td className="p-2.5 text-right font-bold text-cyan-300">
                        {formatQAR(r.totalReceivable)}
                      </td>
                      <td className="p-2.5 text-right text-purple-300">{formatQAR(r.retentionBalance)}</td>
                      <td className="p-2.5 text-right text-emerald-300">{formatQAR(r.unallocatedAdvances)}</td>
                      <td className="p-2.5 text-right text-slate-400">
                        {r.creditLimitQAR > 0 ? formatQAR(r.creditLimitQAR) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-950 font-mono text-[11px] font-bold border-t border-slate-700">
                  <tr>
                    <td className="p-2.5 font-sans text-white">TOTAL (QAR)</td>
                    <td className="p-2.5 text-right text-white">{formatQAR(reportAgeing.totals.current)}</td>
                    <td className="p-2.5 text-right text-white">{formatQAR(reportAgeing.totals.d1_30)}</td>
                    <td className="p-2.5 text-right text-amber-200">{formatQAR(reportAgeing.totals.d31_60)}</td>
                    <td className="p-2.5 text-right text-amber-300">{formatQAR(reportAgeing.totals.d61_90)}</td>
                    <td className="p-2.5 text-right text-orange-300">{formatQAR(reportAgeing.totals.d91_120)}</td>
                    <td className="p-2.5 text-right text-rose-300">{formatQAR(reportAgeing.totals.over120)}</td>
                    <td className="p-2.5 text-right text-cyan-300">{formatQAR(reportAgeing.totals.totalReceivable)}</td>
                    <td className="p-2.5 text-right text-purple-300">{formatQAR(reportAgeing.totals.retentionBalance)}</td>
                    <td className="p-2.5 text-right text-emerald-300">{formatQAR(reportAgeing.totals.unallocatedAdvances)}</td>
                    <td className="p-2.5 text-right text-slate-500">—</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </LiquidCard>

          {/* Customer Statement */}
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-sm font-bold text-white">Customer Statement of Account</h3>
                <p className="text-[11px] text-slate-400">
                  Chronological ledger with running QAR balance; PDF pulls header &amp; IBAN from Company Profile
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={stmtCustomerId}
                  onChange={e => setStmtCustomerId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white min-w-[210px]"
                >
                  {customers.length === 0 && <option value="">No customers</option>}
                  {customers.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.nameEn}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={stmtFromDate}
                  onChange={e => setStmtFromDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                />
                <span className="text-xs text-slate-500">to</span>
                <input
                  type="date"
                  value={stmtToDate}
                  onChange={e => setStmtToDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                />
                <button
                  type="button"
                  disabled={!statementCustomer || !statement}
                  onClick={handleExportStatementCsv}
                  className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" /> CSV
                </button>
                <button
                  type="button"
                  disabled={!statementCustomer || !statement}
                  onClick={handleExportStatementPdf}
                  className="px-3 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                >
                  <FileText className="w-3.5 h-3.5" /> PDF
                </button>
              </div>
            </div>

            {statementCustomer && statement ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                    <div className="text-slate-400">Opening Balance</div>
                    <div className="font-mono font-bold text-white text-sm mt-0.5">
                      QAR {formatQAR(statement.openingBalanceQAR)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                    <div className="text-slate-400">Period Debits</div>
                    <div className="font-mono font-bold text-cyan-300 text-sm mt-0.5">
                      QAR {formatQAR(statement.totalDebitQAR)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                    <div className="text-slate-400">Period Credits</div>
                    <div className="font-mono font-bold text-emerald-300 text-sm mt-0.5">
                      QAR {formatQAR(statement.totalCreditQAR)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-950/70 border border-cyan-500/30">
                    <div className="text-slate-400">Closing Balance</div>
                    <div className="font-mono font-black text-white text-sm mt-0.5">
                      QAR {formatQAR(statement.closingBalanceQAR)}
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-950 text-[10px] text-slate-400 uppercase border-b border-slate-800">
                      <tr>
                        <th className="p-2.5">Date</th>
                        <th className="p-2.5">Document #</th>
                        <th className="p-2.5">Type</th>
                        <th className="p-2.5">Reference</th>
                        <th className="p-2.5">Description</th>
                        <th className="p-2.5 text-right">Debit (QAR)</th>
                        <th className="p-2.5 text-right">Credit (QAR)</th>
                        <th className="p-2.5 text-right">Running Bal.</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80 text-[11px]">
                      <tr className="bg-slate-900/60 font-semibold">
                        <td className="p-2.5 font-mono text-slate-400">{formatDDMMYYYY(stmtFromDate)}</td>
                        <td className="p-2.5">—</td>
                        <td className="p-2.5 text-slate-300">Opening</td>
                        <td className="p-2.5">—</td>
                        <td className="p-2.5 text-slate-300">Balance Brought Forward</td>
                        <td className="p-2.5 text-right font-mono">—</td>
                        <td className="p-2.5 text-right font-mono">—</td>
                        <td className="p-2.5 text-right font-mono text-white">
                          {formatQAR(statement.openingBalanceQAR)}
                        </td>
                      </tr>
                      {statement.entries.map(entry => (
                        <tr key={entry.id} className="hover:bg-slate-800/35">
                          <td className="p-2.5 font-mono text-slate-300">{formatDDMMYYYY(entry.date)}</td>
                          <td className="p-2.5 font-mono font-semibold text-cyan-300">{entry.docNo}</td>
                          <td className="p-2.5 text-slate-200">{entry.type}</td>
                          <td className="p-2.5 font-mono text-slate-400">{entry.reference}</td>
                          <td className="p-2.5 text-slate-300">{entry.description}</td>
                          <td className="p-2.5 text-right font-mono text-white">
                            {entry.debitQAR > 0 ? formatQAR(entry.debitQAR) : '—'}
                          </td>
                          <td className="p-2.5 text-right font-mono text-emerald-300">
                            {entry.creditQAR > 0 ? formatQAR(entry.creditQAR) : '—'}
                          </td>
                          <td className="p-2.5 text-right font-mono font-semibold text-white">
                            {formatQAR(entry.runningBalanceQAR)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="py-8 text-center text-xs text-slate-400">
                Select a customer above to generate a statement of account.
              </div>
            )}
          </LiquidCard>
        </div>
      )}

      {/* TAB 5: IFRS 9 ECL PROVISION MATRIX & BAD-DEBT WRITE-OFFS */}
      {activeTab === 'ecl' && (
        <div className="space-y-4">
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-400" />
                    <span>IFRS 9 Simplified ECL Provision Matrix</span>
                  </h3>
                  {effectiveEclRule.reviewedOn ? (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-semibold">
                      Reviewed by {effectiveEclRule.reviewedBy || 'Authorised Officer'} on {formatDDMMYYYY(effectiveEclRule.reviewedOn)}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                      Unverified default
                    </span>
                  )}
                  <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-mono">
                    Effective {formatDDMMYYYY(effectiveEclRule.effectiveFrom)} • {effectiveEclRule.versionId}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Loss rates are centrally governed in Accounting → Rules &amp; Rates (read-only here) and stamped onto every posted ECL journal run.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={eclAsOfDate}
                  onChange={e => setEclAsOfDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                />
                <select
                  value={eclPeriodId}
                  onChange={e => setEclPeriodId(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-slate-200"
                >
                  {eclEligiblePeriods.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.label} {p.status === 'Soft-close' ? '(Soft)' : ''}
                    </option>
                  ))}
                </select>
                {onSelectSubModule && (
                  <button
                    type="button"
                    onClick={() => onSelectSubModule('acc-rules')}
                    className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-cyan-500/35 text-cyan-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Edit Matrix in Rules &amp; Rates</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-4 text-xs">
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                <div className="text-slate-400">Total AR Exposure</div>
                <div className="font-mono font-bold text-white text-base mt-0.5">
                  QAR {formatQAR(eclPreview.totalExposureQAR)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-amber-500/30">
                <div className="text-slate-400">Required IFRS 9 ECL</div>
                <div className="font-mono font-bold text-amber-300 text-base mt-0.5">
                  QAR {formatQAR(eclPreview.requiredEclQAR)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
                <div className="text-slate-400">Existing GL Allowance</div>
                <div className="font-mono font-bold text-slate-200 text-base mt-0.5">
                  QAR {formatQAR(eclPreview.existingAllowanceQAR)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-950/70 border border-cyan-500/30">
                <div className="text-slate-400">
                  Net Adjustment ({eclPreview.adjustmentQAR >= 0 ? 'Increase' : 'Release'})
                </div>
                <div
                  className={`font-mono font-black text-base mt-0.5 ${
                    eclPreview.adjustmentQAR > 0
                      ? 'text-rose-300'
                      : eclPreview.adjustmentQAR < 0
                        ? 'text-emerald-300'
                        : 'text-slate-400'
                  }`}
                >
                  {eclPreview.adjustmentQAR > 0 ? '+' : ''}QAR {formatQAR(eclPreview.adjustmentQAR)}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-800 mb-3">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-[10px] text-slate-400 uppercase border-b border-slate-800">
                  <tr>
                    <th className="p-2.5">Ageing Bucket</th>
                    <th className="p-2.5 text-right">Exposure (QAR)</th>
                    <th className="p-2.5 w-36 text-right">Loss Rate (%)</th>
                    <th className="p-2.5 text-right">Required ECL (QAR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {eclPreview.buckets.map(b => {
                    const fieldKey: keyof AccEclMatrixSettings =
                      b.bucket === 'current'
                        ? 'currentPct'
                        : b.bucket === 'd1_30'
                          ? 'days1to30Pct'
                          : b.bucket === 'd31_60'
                            ? 'days31to60Pct'
                            : b.bucket === 'd61_90'
                              ? 'days61to90Pct'
                              : b.bucket === 'd91_120'
                                ? 'days91to120Pct'
                                : 'over120Pct';
                    return (
                      <tr key={b.bucket}>
                        <td className="p-2.5 text-slate-200 font-medium">{b.label}</td>
                        <td className="p-2.5 text-right font-mono text-slate-200">
                          {formatQAR(b.exposureQAR)}
                        </td>
                        <td className="p-2.5 text-right font-mono text-slate-200">
                          {Number(effectiveMatrix[fieldKey]).toFixed(2)}%
                        </td>
                        <td className="p-2.5 text-right font-mono font-bold text-amber-300">
                          {formatQAR(b.requiredEclQAR)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {canPost && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  value={eclNotes}
                  onChange={e => setEclNotes(e.target.value)}
                  placeholder="Optional ECL run memo (e.g., Quarter-end IFRS 9 review)"
                  className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={postingEcl || !eclPeriod || Math.abs(eclPreview.adjustmentQAR) < 0.005}
                  onClick={handlePostEclAdjustment}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {postingEcl
                    ? 'Posting Adjusting JV...'
                    : eclPreview.adjustmentQAR >= 0
                      ? 'Post ECL Provision Increase'
                      : 'Post ECL Provision Release'}
                </button>
              </div>
            )}

            {eclRuns.length > 0 && (
              <div className="mt-4 pt-3 border-t border-slate-800">
                <div className="text-[11px] font-bold text-slate-300 mb-2">Posted ECL Provision Runs</div>
                <div className="overflow-x-auto rounded-xl border border-slate-800">
                  <table className="w-full text-left text-[11px]">
                    <thead className="bg-slate-950 text-[10px] text-slate-400 uppercase border-b border-slate-800">
                      <tr>
                        <th className="p-2">As Of</th>
                        <th className="p-2">Period</th>
                        <th className="p-2 text-right">Exposure</th>
                        <th className="p-2 text-right">Required ECL</th>
                        <th className="p-2 text-right">Adjustment</th>
                        <th className="p-2">Posted By</th>
                        <th className="p-2">Journal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70 font-mono">
                      {eclRuns.slice(0, 10).map(run => (
                        <tr key={run.id}>
                          <td className="p-2 text-slate-200">{formatDDMMYYYY(run.asOfDate)}</td>
                          <td className="p-2 font-sans text-slate-300">{run.periodLabel}</td>
                          <td className="p-2 text-right text-slate-300">{formatQAR(run.totalExposureQAR)}</td>
                          <td className="p-2 text-right text-amber-300">{formatQAR(run.requiredEclQAR)}</td>
                          <td className="p-2 text-right font-bold text-white">
                            {run.adjustmentQAR > 0 ? '+' : ''}
                            {formatQAR(run.adjustmentQAR)}
                          </td>
                          <td className="p-2 font-sans text-slate-400">{run.postedBy}</td>
                          <td className="p-2">
                            {run.journalId && (
                              <button
                                type="button"
                                onClick={() => setInspectJournalId(run.journalId!)}
                                className="text-cyan-300 hover:underline cursor-pointer"
                              >
                                {run.journalDocNo}
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </LiquidCard>

          {/* Bad-Debt Write-Offs */}
          <LiquidCard variant="glass" padding="md">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <FileCheck2 className="w-4 h-4 text-rose-400" />
                  <span>Bad-Debt Write-Off Register (Maker ≠ Checker)</span>
                </h3>
                <p className="text-[11px] text-slate-400">
                  Workflow module: arBadDebtWriteOff — requester cannot approve or reject their own write-off
                </p>
              </div>
              {canDataEntry && (
                <button
                  type="button"
                  onClick={() => setShowWriteOffModal(true)}
                  className="px-3.5 py-2 rounded-xl bg-rose-600/85 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  <span>Request Write-Off</span>
                </button>
              )}
            </div>

            {writeOffs.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No bad-debt write-off requests recorded.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950 text-[10px] text-slate-400 uppercase border-b border-slate-800">
                    <tr>
                      <th className="p-2.5">Req # / Date</th>
                      <th className="p-2.5">Invoice / Customer</th>
                      <th className="p-2.5">Method</th>
                      <th className="p-2.5 text-right">Amount (QAR)</th>
                      <th className="p-2.5">Maker / Reason</th>
                      <th className="p-2.5">Status</th>
                      <th className="p-2.5 text-right">Approval / JV</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-[11px]">
                    {writeOffs.map(wo => {
                      const perm = canUserApproveWriteOff({
                        writeOff: wo,
                        currentUser,
                        currentRole,
                        workflowConfigs,
                        settings,
                      });
                      const busy = busyWriteOffId === wo.id;
                      return (
                        <tr key={wo.id} className="hover:bg-slate-800/35">
                          <td className="p-2.5 font-mono whitespace-nowrap">
                            <div className="font-bold text-white">{wo.docNo}</div>
                            <div className="text-[10px] text-slate-400">{formatDDMMYYYY(wo.writeOffDate)}</div>
                          </td>
                          <td className="p-2.5">
                            <div className="font-mono text-cyan-300 font-semibold">{wo.invoiceDocNo}</div>
                            <div className="text-slate-200">{wo.customerNameEn}</div>
                          </td>
                          <td className="p-2.5 whitespace-nowrap text-slate-300">
                            {wo.useEclAllowance ? 'Via ECL Allowance' : 'Direct Expense'}
                          </td>
                          <td className="p-2.5 text-right font-mono font-bold text-rose-300">
                            {formatQAR(wo.amountQAR)}
                          </td>
                          <td className="p-2.5 max-w-xs">
                            <div className="text-slate-200">{wo.makerName}</div>
                            <div className="text-[10px] text-slate-400 truncate" title={wo.reason}>
                              {wo.reason}
                            </div>
                          </td>
                          <td className="p-2.5 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${
                                wo.status === 'Posted'
                                  ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35'
                                  : wo.status === 'Rejected'
                                    ? 'bg-rose-500/15 text-rose-200 border-rose-500/35'
                                    : 'bg-amber-500/15 text-amber-200 border-amber-500/35'
                              }`}
                            >
                              {wo.status}
                            </span>
                            {wo.checkerName && (
                              <div className="text-[10px] text-slate-400 mt-0.5">
                                By {wo.checkerName}
                              </div>
                            )}
                            {wo.rejectedReason && (
                              <div className="text-[10px] text-rose-300 mt-0.5">{wo.rejectedReason}</div>
                            )}
                          </td>
                          <td className="p-2.5 text-right whitespace-nowrap">
                            {wo.status === 'Posted' && wo.journalId ? (
                              <button
                                type="button"
                                onClick={() => setInspectJournalId(wo.journalId!)}
                                className="font-mono text-cyan-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                              >
                                <span>{wo.journalDocNo}</span>
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            ) : wo.status === 'Pending Approval' ? (
                              canPost && perm.allowed ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleApproveWriteOff(wo)}
                                    className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  >
                                    <ShieldCheck className="w-3 h-3" /> Approve &amp; Post
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      setRejectWriteOffTarget(wo);
                                      setRejectReason('');
                                    }}
                                    className="px-2 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer"
                                  >
                                    <XCircle className="w-3 h-3" /> Reject
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[10px] text-slate-500" title={perm.reason}>
                                  {perm.reason || 'Awaiting checker'}
                                </span>
                              )
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </LiquidCard>
        </div>
      )}

      {/* MODALS */}
      {customerModalTarget && (
        <CustomerFormModal
          customer={customerModalTarget === 'NEW' ? null : customerModalTarget}
          existingCustomers={customers}
          accounts={accounts}
          settings={settings}
          actor={actor}
          onClose={() => setCustomerModalTarget(null)}
          onSaved={async saved => {
            await refreshAllWithBanner(`Saved customer ${saved.code} — ${saved.nameEn}.`, false);
          }}
        />
      )}

      {showProjectImportModal && (
        <ProjectRevenueImportModal
          projectRevenues={liveProjectRevenues}
          customers={customers}
          existingInvoices={invoices}
          accounts={accounts}
          fiscalYears={fiscalYears}
          periods={periods}
          costCentres={costCentres}
          settings={settings}
          actor={actor}
          onClose={() => setShowProjectImportModal(false)}
          onCompleted={async msg => {
            await refreshAllWithBanner(msg, true);
          }}
        />
      )}

      {invoiceModalKind && (
        <ArInvoiceFormModal
          initialKind={invoiceModalKind}
          customers={customers}
          invoices={invoices}
          customerOpenMap={customerOpenMap}
          accounts={accounts}
          fiscalYears={fiscalYears}
          periods={periods}
          costCentres={costCentres}
          settings={settings}
          rateSettings={rateSettings}
          actor={actor}
          onClose={() => setInvoiceModalKind(null)}
          onPosted={async created => {
            await refreshAllWithBanner(
              `Posted ${created.kind === 'Invoice' ? 'Sales Invoice' : 'Credit Note'} ${created.docNo} (Net QAR ${formatQAR(created.netReceivableQAR)}).`,
              true
            );
          }}
        />
      )}

      {showReceiptModal && (
        <ArReceiptFormModal
          customers={customers}
          invoices={invoices}
          accounts={accounts}
          fiscalYears={fiscalYears}
          periods={periods}
          settings={settings}
          rateSettings={rateSettings}
          actor={actor}
          onClose={() => setShowReceiptModal(false)}
          onPosted={async created => {
            await refreshAllWithBanner(
              `Posted ${created.paymentMethod} receipt ${created.docNo} for QAR ${formatQAR(created.amountQAR)}.`,
              true
            );
          }}
        />
      )}

      {applyAdvanceReceipt && (
        <ApplyAdvanceModal
          receipt={applyAdvanceReceipt}
          invoices={invoices}
          fiscalYears={fiscalYears}
          periods={periods}
          settings={settings}
          actor={actor}
          onClose={() => setApplyAdvanceReceipt(null)}
          onApplied={async jvDocNo => {
            await refreshAllWithBanner(
              `Applied unallocated advance from ${applyAdvanceReceipt.docNo} via ${jvDocNo}.`,
              true
            );
          }}
        />
      )}

      {pdcModalState && (
        <PdcActionModal
          receipt={pdcModalState.receipt}
          mode={pdcModalState.mode}
          accounts={accounts}
          fiscalYears={fiscalYears}
          periods={periods}
          settings={settings}
          actor={actor}
          onClose={() => setPdcModalState(null)}
          onCompleted={async msg => {
            await refreshAllWithBanner(msg, true);
          }}
        />
      )}

      {showWriteOffModal && (
        <BadDebtWriteOffModal
          invoices={invoices}
          fiscalYears={fiscalYears}
          periods={periods}
          settings={settings}
          rateSettings={rateSettings}
          workflowConfigs={workflowConfigs}
          actor={actor}
          onClose={() => setShowWriteOffModal(false)}
          onSubmitted={async docNo => {
            await refreshAllWithBanner(
              `Submitted bad-debt write-off ${docNo} for independent Checker/GM approval.`,
              false
            );
          }}
        />
      )}

      {rejectWriteOffTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <form
            onSubmit={handleConfirmRejectWriteOff}
            className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Reject Write-Off — {rejectWriteOffTarget.docNo}
              </h3>
              <button
                type="button"
                onClick={() => setRejectWriteOffTarget(null)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400">
              {rejectWriteOffTarget.invoiceDocNo} • {rejectWriteOffTarget.customerNameEn} • QAR{' '}
              {formatQAR(rejectWriteOffTarget.amountQAR)}
            </p>
            <textarea
              rows={3}
              required
              minLength={3}
              value={rejectReason}
              onChange={e => setRejectReason(e.target.value)}
              placeholder="Enter reason for rejecting this write-off request"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
            />
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRejectWriteOffTarget(null)}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyWriteOffId === rejectWriteOffTarget.id}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Confirm Rejection
              </button>
            </div>
          </form>
        </div>
      )}

      {inspectJournal && (
        <JournalDetailModal
          journal={inspectJournal}
          periods={periods}
          settings={settings}
          workflowConfigs={workflowConfigs}
          currentUser={currentUser}
          currentRole={currentRole}
          actor={actor}
          canEdit={false}
          canPostOrReverse={false}
          onClose={() => setInspectJournalId(null)}
          onEditDraft={() => {}}
          onSelectLinkedJournalId={id => setInspectJournalId(id)}
          onActionCompleted={async msg => {
            await refreshAllWithBanner(msg, true);
          }}
        />
      )}
    </div>
  );
};
