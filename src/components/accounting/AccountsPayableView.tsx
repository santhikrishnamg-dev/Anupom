import React, { useCallback, useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  ArrowUpRight,
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  FileMinus2,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Landmark,
  RefreshCw,
  Search,
  ShieldCheck,
  ShoppingCart,
  X,
  XCircle,
} from 'lucide-react';
import { ApprovalWorkflowConfig, CompanyProfile, Employee, PurchaseOrder, Vendor } from '../../types';
import { LiquidCard } from '../../design-system/LiquidCard';
import { downloadBlobFile } from '../../utils/printIframe';
import { formatQAR, getQatarTodayISO, roundQAR, sanitizeCsvCell } from '../../utils/qatarDateMoney';
import {
  AccAccount,
  AccActor,
  AccApBill,
  AccApBillKind,
  AccApPayment,
  AccCostCentreRef,
  AccFiscalYear,
  AccJournalVoucher,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  AccVendorProfile,
  approveAndPostApPayment,
  canUserApproveApPayment,
  computeApAgeing,
  computeSupplierStatement,
  fetchApBills,
  fetchApPayments,
  fetchReadOnlyPurchaseOrders,
  fetchReadOnlyVendors,
  fetchVendorProfiles,
  formatDDMMYYYY,
  getEffectiveApprovalThresholds,
  getEffectiveWhtCategories,
  normalizeToIsoDate,
  rejectApPayment,
} from '../../services/accounting';
import {
  ApBillFormModal,
  ApPaymentFormModal,
  ApplySupplierAdvanceModal,
  VendorProfileModal,
} from './ApModals';
import { JournalDetailModal } from './JournalDetailModal';

interface AccountsPayableViewProps {
  company: CompanyProfile;
  vendors: Vendor[];
  purchaseOrders: PurchaseOrder[];
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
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

type ApSubTab = 'bills' | 'payments' | 'suppliers' | 'ageing' | 'wht';

const BILL_STATUS_BADGE: Record<string, string> = {
  Posted: 'bg-cyan-500/15 text-cyan-200 border-cyan-500/35',
  'Partially Paid': 'bg-amber-500/15 text-amber-200 border-amber-500/35',
  Paid: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35',
  Reversed: 'bg-purple-500/15 text-purple-200 border-purple-500/35',
};

const PAY_STATUS_BADGE: Record<string, string> = {
  'Pending Approval': 'bg-amber-500/15 text-amber-200 border-amber-500/35',
  Posted: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35',
  Rejected: 'bg-rose-500/15 text-rose-200 border-rose-500/35',
  Reversed: 'bg-purple-500/15 text-purple-200 border-purple-500/35',
};

function buildCsvContent(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const head = headers.map(h => sanitizeCsvCell(h)).join(',');
  const body = rows.map(r => r.map(c => sanitizeCsvCell(c ?? '')).join(','));
  return `\uFEFF${[head, ...body].join('\r\n')}`;
}

export const AccountsPayableView: React.FC<AccountsPayableViewProps> = ({
  company,
  vendors: hrVendors,
  purchaseOrders: hrPurchaseOrders,
  accounts,
  fiscalYears,
  periods,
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
  const todayISO = useMemo(() => getQatarTodayISO(), []);
  const yearStartISO = useMemo(() => `${todayISO.slice(0, 4)}-01-01`, [todayISO]);

  const [activeTab, setActiveTab] = useState<ApSubTab>('bills');
  const [vendors, setVendors] = useState<Vendor[]>(hrVendors);
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrder[]>(hrPurchaseOrders);
  const [profiles, setProfiles] = useState<AccVendorProfile[]>([]);
  const [bills, setBills] = useState<AccApBill[]>([]);
  const [payments, setPayments] = useState<AccApPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Filters
  const [billSearch, setBillSearch] = useState('');
  const [billStatusFilter, setBillStatusFilter] = useState<string>('ALL');
  const [billKindFilter, setBillKindFilter] = useState<string>('ALL');
  const [paySearch, setPaySearch] = useState('');
  const [payStatusFilter, setPayStatusFilter] = useState<string>('ALL');
  const [supplierSearch, setSupplierSearch] = useState('');

  // Ageing & Statement state
  const [asOfDate, setAsOfDate] = useState(todayISO);
  const [selectedVendorId, setSelectedVendorId] = useState<string>('');
  const [stmtFromDate, setStmtFromDate] = useState(yearStartISO);
  const [stmtToDate, setStmtToDate] = useState(todayISO);

  // Effective WHT & Approval threshold rules (governed in Rules & Rates)
  const effectiveWhtCategories = useMemo(
    () => getEffectiveWhtCategories(rateSettings, settings, todayISO),
    [rateSettings, settings, todayISO]
  );
  const whtReviewMeta = useMemo(() => {
    const entries = Object.values(rateSettings?.rules || {}).filter(r => r.ruleType === 'WHT_CATEGORY');
    const reviewedEntries = entries.filter(r => Boolean(r.reviewedOn));
    const allReviewed = entries.length > 0 && reviewedEntries.length === entries.length;
    const latest = reviewedEntries.sort((a, b) => String(b.reviewedOn || '').localeCompare(String(a.reviewedOn || '')))[0];
    return {
      reviewedOn: allReviewed ? latest?.reviewedOn : undefined,
      reviewedBy: allReviewed ? latest?.reviewedBy : undefined,
    };
  }, [rateSettings]);
  const effectiveApprovalRule = useMemo(
    () => getEffectiveApprovalThresholds(rateSettings, settings, todayISO),
    [rateSettings, settings, todayISO]
  );

  // Modals
  const [editingProfileVendor, setEditingProfileVendor] = useState<Vendor | null>(null);
  const [billModalState, setBillModalState] = useState<{ kind: AccApBillKind; poId?: string } | null>(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [applyingAdvancePayment, setApplyingAdvancePayment] = useState<AccApPayment | null>(null);
  const [rejectingPayment, setRejectingPayment] = useState<AccApPayment | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [inspectJournalId, setInspectJournalId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [vList, poList, pList, bList, payList] = await Promise.all([
        fetchReadOnlyVendors(hrVendors),
        fetchReadOnlyPurchaseOrders(hrPurchaseOrders),
        fetchVendorProfiles(),
        fetchApBills(),
        fetchApPayments(),
      ]);
      setVendors(vList);
      setPurchaseOrders(poList);
      setProfiles(pList);
      setBills(bList);
      setPayments(payList);
      setSelectedVendorId(prev => prev || vList[0]?.id || '');
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to load Accounts Payable records.' });
    } finally {
      setLoading(false);
    }
  }, [hrVendors, hrPurchaseOrders]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCompleted = async (message: string, refreshLedger = true) => {
    setBanner({ type: 'success', text: message });
    await loadData();
    if (refreshLedger) {
      await onRefreshLedger();
    }
  };

  const profileMap = useMemo(() => new Map(profiles.map(p => [p.vendorId, p])), [profiles]);
  const accountMap = useMemo(() => new Map(accounts.map(a => [a.id, a])), [accounts]);
  const journalMap = useMemo(() => new Map(journals.map(j => [j.id, j])), [journals]);

  const billedPoTotals = useMemo(() => {
    const map = new Map<string, number>();
    bills
      .filter(b => b.kind === 'Bill' && b.status !== 'Reversed' && b.poId)
      .forEach(b => {
        const key = b.poId as string;
        map.set(key, roundQAR((map.get(key) || 0) + (b.grossAmountQAR || 0)));
      });
    return map;
  }, [bills]);

  const unbilledApprovedPos = useMemo(() => {
    const eligibleStatuses = new Set(['Approved', 'Issued', 'Delivered']);
    return purchaseOrders.filter(po => {
      if (!eligibleStatuses.has(po.status)) return false;
      const billed = billedPoTotals.get(po.id) || 0;
      return roundQAR((po.totalAmount || 0) - billed) > 0.01;
    });
  }, [purchaseOrders, billedPoTotals]);

  const kpis = useMemo(() => {
    const activeBills = bills.filter(b => b.status !== 'Reversed');
    const openAp = roundQAR(activeBills.reduce((s, b) => s + (b.balancePayableQAR || 0), 0));
    const retentionPayable = roundQAR(activeBills.reduce((s, b) => s + (b.retentionBalanceQAR || 0), 0));
    const postedPayments = payments.filter(p => p.status === 'Posted');
    const supplierAdvances = roundQAR(postedPayments.reduce((s, p) => s + (p.unallocatedAmountQAR || 0), 0));
    const pendingPayments = payments.filter(p => p.status === 'Pending Approval');
    const pendingTotal = roundQAR(pendingPayments.reduce((s, p) => s + (p.grossAmountQAR || 0), 0));
    const whtWithheld = roundQAR(postedPayments.reduce((s, p) => s + (p.whtAmountQAR || 0), 0));
    const unbilledPoValue = roundQAR(
      unbilledApprovedPos.reduce((s, po) => s + Math.max(0, (po.totalAmount || 0) - (billedPoTotals.get(po.id) || 0)), 0)
    );
    return {
      openAp,
      retentionPayable,
      supplierAdvances,
      pendingCount: pendingPayments.length,
      pendingTotal,
      whtWithheld,
      unbilledPoCount: unbilledApprovedPos.length,
      unbilledPoValue,
    };
  }, [bills, payments, unbilledApprovedPos, billedPoTotals]);

  const filteredBills = useMemo(() => {
    const q = billSearch.trim().toLowerCase();
    return bills.filter(b => {
      if (billStatusFilter !== 'ALL' && b.status !== billStatusFilter) return false;
      if (billKindFilter !== 'ALL' && b.kind !== billKindFilter) return false;
      if (!q) return true;
      return (
        b.docNo.toLowerCase().includes(q) ||
        b.vendorName.toLowerCase().includes(q) ||
        b.supplierInvoiceNo.toLowerCase().includes(q) ||
        (b.poNumber || '').toLowerCase().includes(q)
      );
    });
  }, [bills, billSearch, billStatusFilter, billKindFilter]);

  const filteredPayments = useMemo(() => {
    const q = paySearch.trim().toLowerCase();
    return payments.filter(p => {
      if (payStatusFilter !== 'ALL' && p.status !== payStatusFilter) return false;
      if (!q) return true;
      return (
        p.docNo.toLowerCase().includes(q) ||
        p.vendorName.toLowerCase().includes(q) ||
        (p.chequeNo || '').toLowerCase().includes(q) ||
        (p.referenceNo || '').toLowerCase().includes(q)
      );
    });
  }, [payments, paySearch, payStatusFilter]);

  const filteredVendors = useMemo(() => {
    const q = supplierSearch.trim().toLowerCase();
    return vendors.filter(v => {
      if (!q) return true;
      const prof = profileMap.get(v.id);
      return (
        (v.name || '').toLowerCase().includes(q) ||
        (v.code || '').toLowerCase().includes(q) ||
        (v.category || '').toLowerCase().includes(q) ||
        (v.crNumber || '').toLowerCase().includes(q) ||
        (prof?.iban || '').toLowerCase().includes(q)
      );
    });
  }, [vendors, supplierSearch, profileMap]);

  const ageing = useMemo(
    () => computeApAgeing({ vendors, profiles, bills, payments, asOfDate }),
    [vendors, profiles, bills, payments, asOfDate]
  );

  const selectedVendor = useMemo(
    () => vendors.find(v => v.id === selectedVendorId) || null,
    [vendors, selectedVendorId]
  );

  const statement = useMemo(() => {
    if (!selectedVendor) return null;
    return computeSupplierStatement({
      vendor: selectedVendor,
      bills,
      payments,
      fromDate: stmtFromDate,
      toDate: stmtToDate,
    });
  }, [selectedVendor, bills, payments, stmtFromDate, stmtToDate]);

  const whtPayments = useMemo(
    () => payments.filter(p => p.status === 'Posted' && (p.whtAmountQAR || 0) > 0),
    [payments]
  );

  // Actions
  const handleApprovePayment = async (payment: AccApPayment) => {
    setBusyActionId(payment.id);
    setBanner(null);
    try {
      const res = await approveAndPostApPayment({
        payment,
        vendorProfile: profileMap.get(payment.vendorId) || null,
        currentUser,
        currentRole,
        workflowConfigs,
        settings,
        actor,
      });
      await handleCompleted(`Approved & posted supplier payment ${res.journalDocNo}.`, true);
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Could not approve supplier payment.' });
    } finally {
      setBusyActionId(null);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingPayment) return;
    setBusyActionId(rejectingPayment.id);
    setBanner(null);
    try {
      await rejectApPayment({ payment: rejectingPayment, reason: rejectReason, actor });
      const docNo = rejectingPayment.docNo;
      setRejectingPayment(null);
      setRejectReason('');
      await handleCompleted(`Rejected supplier payment ${docNo}.`, false);
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Could not reject supplier payment.' });
    } finally {
      setBusyActionId(null);
    }
  };

  // Exports
  const exportBillsCsv = () => {
    const csv = buildCsvContent(
      [
        'Voucher No',
        'Kind',
        'Bill Date',
        'Due Date',
        'Supplier Code',
        'Supplier Name',
        'Supplier Invoice No',
        'LPO No',
        'PO Variance (QAR)',
        'Gross (QAR)',
        'Advance Deducted (QAR)',
        'Retention (QAR)',
        'Net Payable (QAR)',
        'Open Payable (QAR)',
        'Open Retention (QAR)',
        'Status',
        'Journal Ref',
      ],
      filteredBills.map(b => [
        b.docNo,
        b.kind,
        formatDDMMYYYY(b.billDate),
        formatDDMMYYYY(b.dueDate),
        b.vendorCode,
        b.vendorName,
        b.supplierInvoiceNo,
        b.poNumber || '',
        b.poVarianceQAR != null ? b.poVarianceQAR.toFixed(2) : '',
        b.grossAmountQAR.toFixed(2),
        b.advanceDeductionQAR.toFixed(2),
        b.retentionAmountQAR.toFixed(2),
        b.netPayableQAR.toFixed(2),
        b.balancePayableQAR.toFixed(2),
        b.retentionBalanceQAR.toFixed(2),
        b.status,
        b.journalDocNo,
      ])
    );
    downloadBlobFile(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `AP_Bills_${todayISO}.csv`);
  };

  const exportAgeingCsv = () => {
    const rows = ageing.rows
      .filter(r => r.totalPayable > 0.005 || r.retentionBalance > 0.005 || r.unallocatedAdvances > 0.005)
      .map(r => [
        r.vendor.code,
        r.vendor.name,
        r.profile?.isNonResident ? 'Non-Resident' : 'Resident',
        r.openBillCount,
        r.current.toFixed(2),
        r.d1_30.toFixed(2),
        r.d31_60.toFixed(2),
        r.d61_90.toFixed(2),
        r.d91_120.toFixed(2),
        r.over120.toFixed(2),
        r.totalPayable.toFixed(2),
        r.retentionBalance.toFixed(2),
        r.unallocatedAdvances.toFixed(2),
        r.netPayable.toFixed(2),
      ]);
    rows.push([
      'TOTAL',
      '',
      '',
      '',
      ageing.totals.current.toFixed(2),
      ageing.totals.d1_30.toFixed(2),
      ageing.totals.d31_60.toFixed(2),
      ageing.totals.d61_90.toFixed(2),
      ageing.totals.d91_120.toFixed(2),
      ageing.totals.over120.toFixed(2),
      ageing.totals.totalPayable.toFixed(2),
      ageing.totals.retentionBalance.toFixed(2),
      ageing.totals.unallocatedAdvances.toFixed(2),
      ageing.totals.netPayable.toFixed(2),
    ]);
    const csv = buildCsvContent(
      [
        'Supplier Code',
        'Supplier Name',
        'Residency',
        'Open Bills',
        'Current',
        '1-30 Days',
        '31-60 Days',
        '61-90 Days',
        '91-120 Days',
        '120+ Days',
        'Total Payable',
        'Retention Held',
        'Unallocated Advances',
        'Net Payable',
      ],
      rows
    );
    downloadBlobFile(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `AP_Ageing_${asOfDate}.csv`);
  };

  const exportStatementCsv = () => {
    if (!selectedVendor || !statement) return;
    const rows: Array<Array<string | number>> = [
      [formatDDMMYYYY(stmtFromDate), '', 'Opening Balance', '', '', '', '', statement.openingBalanceQAR.toFixed(2)],
      ...statement.entries.map(e => [
        formatDDMMYYYY(e.date),
        e.docNo,
        e.type,
        e.reference,
        e.description,
        e.debitQAR ? e.debitQAR.toFixed(2) : '',
        e.creditQAR ? e.creditQAR.toFixed(2) : '',
        e.runningBalanceQAR.toFixed(2),
      ]),
      [
        formatDDMMYYYY(stmtToDate),
        '',
        'Closing Balance',
        '',
        '',
        statement.totalDebitQAR.toFixed(2),
        statement.totalCreditQAR.toFixed(2),
        statement.closingBalanceQAR.toFixed(2),
      ],
    ];
    const csv = buildCsvContent(
      ['Date', 'Doc No', 'Type', 'Reference', 'Description', 'Debit (QAR)', 'Credit (QAR)', 'Balance (QAR)'],
      rows
    );
    downloadBlobFile(
      new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      `Supplier_Statement_${selectedVendor.code || selectedVendor.id}_${stmtToDate}.csv`
    );
  };

  const exportStatementPdf = () => {
    if (!selectedVendor || !statement) return;
    const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pageW = pdf.internal.pageSize.getWidth();
    const prof = profileMap.get(selectedVendor.id);

    // Dynamic company header from CompanyProfile
    pdf.setFillColor(15, 23, 42);
    pdf.rect(0, 0, pageW, 34, 'F');
    pdf.setTextColor(255, 255, 255);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(14);
    pdf.text(company.name || 'Company Name', 14, 13);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    const metaLine = [
      company.crNumber ? `CR: ${company.crNumber}` : '',
      company.taxNumber ? `Tax Card: ${company.taxNumber}` : '',
      company.phone ? `Tel: ${company.phone}` : '',
      company.email || '',
    ]
      .filter(Boolean)
      .join('  |  ');
    if (metaLine) pdf.text(metaLine, 14, 19.5);
    const addrLine = [company.address, company.city, company.country].filter(Boolean).join(', ');
    if (addrLine) pdf.text(addrLine, 14, 24.5);
    if (company.iban) pdf.text(`Company IBAN: ${company.iban}`, 14, 29.5);

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(12);
    pdf.text('STATEMENT OF ACCOUNT', pageW - 14, 14, { align: 'right' });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.text('Accounts Payable — Supplier', pageW - 14, 19.5, { align: 'right' });
    pdf.text(`${formatDDMMYYYY(stmtFromDate)} to ${formatDDMMYYYY(stmtToDate)}`, pageW - 14, 25, { align: 'right' });

    // Supplier block
    pdf.setTextColor(15, 23, 42);
    let y = 43;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.text(`${selectedVendor.code ? `${selectedVendor.code} — ` : ''}${selectedVendor.name}`, 14, y);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(71, 85, 105);
    const vMeta = [
      selectedVendor.crNumber ? `CR: ${selectedVendor.crNumber}` : '',
      selectedVendor.taxId ? `Tax ID: ${selectedVendor.taxId}` : '',
      prof?.iban ? `IBAN: ${prof.iban}` : '',
    ]
      .filter(Boolean)
      .join('  |  ');
    if (vMeta) {
      y += 5;
      pdf.text(vMeta, 14, y);
    }
    if (selectedVendor.address) {
      y += 4.5;
      pdf.text(selectedVendor.address, 14, y);
    }

    // Summary boxes
    y += 7;
    const boxW = (pageW - 28 - 9) / 4;
    const summaryItems = [
      { label: 'Opening Balance', val: formatQAR(statement.openingBalanceQAR) },
      { label: 'Total Bills (Cr)', val: formatQAR(statement.totalCreditQAR) },
      { label: 'Payments / DN (Dr)', val: formatQAR(statement.totalDebitQAR) },
      { label: 'Closing Payable', val: formatQAR(statement.closingBalanceQAR) },
    ];
    summaryItems.forEach((item, idx) => {
      const bx = 14 + idx * (boxW + 3);
      pdf.setFillColor(241, 245, 249);
      pdf.roundedRect(bx, y, boxW, 13, 1.5, 1.5, 'F');
      pdf.setTextColor(100, 116, 139);
      pdf.setFontSize(7.2);
      pdf.text(item.label, bx + 2.5, y + 4.8);
      pdf.setTextColor(15, 23, 42);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(8.8);
      pdf.text(item.val, bx + 2.5, y + 10.2);
      pdf.setFont('helvetica', 'normal');
    });

    y += 19;
    const drawTableHeader = (yy: number) => {
      pdf.setFillColor(30, 41, 59);
      pdf.rect(14, yy, pageW - 28, 7, 'F');
      pdf.setTextColor(255, 255, 255);
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(7.4);
      pdf.text('Date', 16, yy + 4.7);
      pdf.text('Doc No', 35, yy + 4.7);
      pdf.text('Type / Ref', 61, yy + 4.7);
      pdf.text('Description', 93, yy + 4.7);
      pdf.text('Debit', 148, yy + 4.7, { align: 'right' });
      pdf.text('Credit', 171, yy + 4.7, { align: 'right' });
      pdf.text('Balance', pageW - 15.5, yy + 4.7, { align: 'right' });
      pdf.setFont('helvetica', 'normal');
      pdf.setTextColor(15, 23, 42);
    };

    drawTableHeader(y);
    y += 7;

    const allRows = [
      {
        date: formatDDMMYYYY(stmtFromDate),
        docNo: '—',
        typeRef: 'Opening',
        desc: 'Brought forward balance',
        debit: '',
        credit: '',
        bal: statement.openingBalanceQAR.toFixed(2),
      },
      ...statement.entries.map(e => ({
        date: formatDDMMYYYY(e.date),
        docNo: e.docNo.slice(0, 16),
        typeRef: `${e.type} (${e.reference})`.slice(0, 22),
        desc: e.description.slice(0, 32),
        debit: e.debitQAR ? e.debitQAR.toFixed(2) : '',
        credit: e.creditQAR ? e.creditQAR.toFixed(2) : '',
        bal: e.runningBalanceQAR.toFixed(2),
      })),
    ];

    pdf.setFontSize(7.2);
    allRows.forEach((row, i) => {
      if (y > 272) {
        pdf.addPage();
        y = 16;
        drawTableHeader(y);
        y += 7;
      }
      if (i % 2 === 1) {
        pdf.setFillColor(248, 250, 252);
        pdf.rect(14, y, pageW - 28, 6, 'F');
      }
      pdf.text(row.date, 16, y + 4.1);
      pdf.text(row.docNo, 35, y + 4.1);
      pdf.text(row.typeRef, 61, y + 4.1);
      pdf.text(row.desc, 93, y + 4.1);
      if (row.debit) pdf.text(row.debit, 148, y + 4.1, { align: 'right' });
      if (row.credit) pdf.text(row.credit, 171, y + 4.1, { align: 'right' });
      pdf.text(row.bal, pageW - 15.5, y + 4.1, { align: 'right' });
      y += 6;
    });

    pdf.setDrawColor(15, 23, 42);
    pdf.line(14, y + 1, pageW - 14, y + 1);
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.text('Closing Balance Payable (QAR)', 93, y + 6);
    pdf.text(statement.totalDebitQAR.toFixed(2), 148, y + 6, { align: 'right' });
    pdf.text(statement.totalCreditQAR.toFixed(2), 171, y + 6, { align: 'right' });
    pdf.text(statement.closingBalanceQAR.toFixed(2), pageW - 15.5, y + 6, { align: 'right' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(100, 116, 139);
    pdf.text(
      `Generated on ${formatDDMMYYYY(todayISO)} • Currency: QAR • ${company.name || ''}`,
      14,
      288
    );

    pdf.save(`Supplier_Statement_${selectedVendor.code || selectedVendor.id}_${stmtToDate}.pdf`);
  };

  const exportWhtRegisterCsv = () => {
    const csv = buildCsvContent(
      [
        'Payment Date',
        'Voucher No',
        'Supplier Code',
        'Supplier Name',
        'Non-Resident',
        'WHT Category',
        'Gross Amount (QAR)',
        'WHT Rate (%)',
        'WHT Withheld (QAR)',
        'Net Disbursed (QAR)',
        'Journal Ref',
      ],
      whtPayments.map(p => {
        const prof = profileMap.get(p.vendorId);
        return [
          formatDDMMYYYY(p.paymentDate),
          p.docNo,
          p.vendorCode,
          p.vendorName,
          prof?.isNonResident ? 'Yes' : 'No',
          p.whtCategoryCode || '',
          p.grossAmountQAR.toFixed(2),
          p.whtRatePct.toFixed(2),
          p.whtAmountQAR.toFixed(2),
          p.netDisbursedQAR.toFixed(2),
          p.journalDocNo || '',
        ];
      })
    );
    downloadBlobFile(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `Qatar_WHT_Register_${todayISO}.csv`);
  };

  const inspectedJournal = inspectJournalId ? journalMap.get(inspectJournalId) || null : null;

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">Accounts Payable (AP)</h2>
          <p className="text-xs text-slate-400">
            Supplier accounting overlays on read-only Vendor & LPO masters, bills with duplicate detection, approval-gated payments, WHT, and ageing statements.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {canPost && (
            <>
              <button
                type="button"
                onClick={() => setBillModalState({ kind: 'DebitNote' })}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-purple-500/35 bg-purple-500/15 text-purple-100 hover:bg-purple-500/25"
              >
                <FileMinus2 className="w-3.5 h-3.5" />
                Debit Note
              </button>
              <button
                type="button"
                onClick={() => setBillModalState({ kind: 'Bill' })}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                New Purchase Bill
              </button>
            </>
          )}
          {canDataEntry && (
            <button
              type="button"
              onClick={() => setShowPaymentModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              Supplier Payment
            </button>
          )}
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            <span>{banner.text}</span>
          </div>
          <button type="button" onClick={() => setBanner(null)} className="opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Open AP Payable</div>
          <div className="mt-1 text-lg font-bold text-white tabular-nums">{formatQAR(kpis.openAp)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">{bills.filter(b => b.balancePayableQAR > 0.01 && b.status !== 'Reversed').length} open bills</div>
        </LiquidCard>
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Retention Payable</div>
          <div className="mt-1 text-lg font-bold text-amber-300 tabular-nums">{formatQAR(kpis.retentionPayable)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Held pending release</div>
        </LiquidCard>
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Supplier Advances</div>
          <div className="mt-1 text-lg font-bold text-cyan-300 tabular-nums">{formatQAR(kpis.supplierAdvances)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Unallocated credits</div>
        </LiquidCard>
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Pending Approvals</div>
          <div className="mt-1 text-lg font-bold text-rose-300 tabular-nums">{kpis.pendingCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">{formatQAR(kpis.pendingTotal)}</div>
        </LiquidCard>
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">WHT Withheld</div>
          <div className="mt-1 text-lg font-bold text-purple-300 tabular-nums">{formatQAR(kpis.whtWithheld)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">{whtPayments.length} posted payments</div>
        </LiquidCard>
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Unbilled LPOs</div>
          <div className="mt-1 text-lg font-bold text-emerald-300 tabular-nums">{kpis.unbilledPoCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">{formatQAR(kpis.unbilledPoValue)}</div>
        </LiquidCard>
      </div>

      {/* Unbilled Approved LPOs Quick-Convert Strip */}
      {unbilledApprovedPos.length > 0 && canPost && (
        <LiquidCard className="p-4 border-cyan-500/25">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-cyan-200">
              <ShoppingCart className="w-4 h-4" />
              <span>Approved / Delivered LPOs Ready to Bill ({unbilledApprovedPos.length}) — Read-only Procurement Feed</span>
            </div>
            <span className="text-[11px] text-slate-400">Showing top {Math.min(6, unbilledApprovedPos.length)}</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {unbilledApprovedPos.slice(0, 6).map(po => {
              const billed = billedPoTotals.get(po.id) || 0;
              const remaining = roundQAR((po.totalAmount || 0) - billed);
              return (
                <div
                  key={po.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-slate-900/60 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-white truncate">{po.poNumber}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded border border-cyan-500/30 bg-cyan-500/10 text-cyan-200">
                        {po.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300 truncate mt-0.5">{po.vendorName}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                      {formatDDMMYYYY(normalizeToIsoDate(po.date))} • Rem: {formatQAR(remaining)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBillModalState({ kind: 'Bill', poId: po.id })}
                    className="shrink-0 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-cyan-500/20 text-cyan-200 border border-cyan-500/35 hover:bg-cyan-500/30"
                  >
                    Create Bill
                  </button>
                </div>
              );
            })}
          </div>
        </LiquidCard>
      )}

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-2">
        {(
          [
            { id: 'bills', label: `Bills & Debit Notes (${bills.length})`, icon: FileText },
            {
              id: 'payments',
              label: `Payments & Approvals (${payments.length})${kpis.pendingCount ? ` • ${kpis.pendingCount} Pending` : ''}`,
              icon: ShieldCheck,
            },
            { id: 'suppliers', label: `Suppliers Overlay (${vendors.length})`, icon: Building2 },
            { id: 'ageing', label: 'Ageing & Statements', icon: FileSpreadsheet },
            { id: 'wht', label: 'WHT Categories & Register', icon: Landmark },
          ] as const
        ).map(tab => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition ${
                active
                  ? 'bg-cyan-500/20 text-cyan-100 border-cyan-400/50'
                  : 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: BILLS & DEBIT NOTES */}
      {activeTab === 'bills' && (
        <LiquidCard className="p-4 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={billSearch}
                  onChange={e => setBillSearch(e.target.value)}
                  placeholder="Search voucher, supplier, invoice #, LPO..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>
              <select
                value={billKindFilter}
                onChange={e => setBillKindFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-slate-200"
              >
                <option value="ALL">All Types</option>
                <option value="Bill">Purchase Bills</option>
                <option value="DebitNote">Debit Notes</option>
              </select>
              <select
                value={billStatusFilter}
                onChange={e => setBillStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-slate-200"
              >
                <option value="ALL">All Statuses</option>
                <option value="Posted">Posted</option>
                <option value="Partially Paid">Partially Paid</option>
                <option value="Paid">Paid</option>
                <option value="Reversed">Reversed</option>
              </select>
            </div>
            <button
              type="button"
              onClick={exportBillsCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-3">Voucher</th>
                  <th className="py-2.5 pr-3">Date / Due</th>
                  <th className="py-2.5 pr-3">Supplier</th>
                  <th className="py-2.5 pr-3">Supplier Inv #</th>
                  <th className="py-2.5 pr-3">LPO / Variance</th>
                  <th className="py-2.5 pr-3 text-right">Net Payable</th>
                  <th className="py-2.5 pr-3 text-right">Open Bal</th>
                  <th className="py-2.5 pr-3">Status</th>
                  <th className="py-2.5 text-right">Journal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredBills.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-400">
                      {loading ? 'Loading purchase bills...' : 'No purchase bills or debit notes match your filters.'}
                    </td>
                  </tr>
                ) : (
                  filteredBills.map(b => {
                    const variance = b.poVarianceQAR ?? 0;
                    const overdue = b.kind === 'Bill' && b.balancePayableQAR > 0.01 && b.status !== 'Reversed' && b.dueDate < todayISO;
                    return (
                      <tr key={b.id} className="hover:bg-white/[0.03]">
                        <td className="py-2.5 pr-3 font-mono font-semibold text-white whitespace-nowrap">
                          {b.docNo}
                          <div className="text-[10px] font-sans font-normal text-slate-400">
                            {b.kind === 'DebitNote' ? 'Debit Note' : b.source === 'PurchaseOrder' ? 'From LPO' : 'Manual Bill'}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap text-slate-300">
                          <div>{formatDDMMYYYY(b.billDate)}</div>
                          <div className={`text-[10px] ${overdue ? 'text-rose-300 font-semibold' : 'text-slate-400'}`}>
                            Due {formatDDMMYYYY(b.dueDate)}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-200 max-w-[200px] truncate">{b.vendorName}</td>
                        <td className="py-2.5 pr-3 font-mono text-slate-300 whitespace-nowrap">{b.supplierInvoiceNo}</td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          {b.poNumber ? (
                            <div>
                              <span className="text-slate-200 font-mono text-[11px]">{b.poNumber}</span>
                              {Math.abs(variance) > 0.01 ? (
                                <span
                                  className={`ml-1.5 px-1.5 py-0.5 rounded text-[10px] border ${
                                    variance > 0
                                      ? 'bg-rose-500/15 text-rose-200 border-rose-500/35'
                                      : 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35'
                                  }`}
                                >
                                  {variance > 0 ? '+' : ''}
                                  {variance.toFixed(0)}
                                </span>
                              ) : (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded text-[10px] border bg-emerald-500/10 text-emerald-300 border-emerald-500/25">
                                  Matched
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-white font-medium whitespace-nowrap">
                          {formatQAR(b.netPayableQAR)}
                          {b.retentionAmountQAR > 0 && (
                            <div className="text-[10px] text-amber-300">Ret: {formatQAR(b.retentionAmountQAR)}</div>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums font-semibold whitespace-nowrap text-cyan-200">
                          {formatQAR(b.balancePayableQAR)}
                          {b.retentionBalanceQAR > 0 && (
                            <div className="text-[10px] font-normal text-amber-300">Ret Bal: {formatQAR(b.retentionBalanceQAR)}</div>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${BILL_STATUS_BADGE[b.status] || 'border-white/15 text-slate-300'}`}>
                            {b.status}
                          </span>
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setInspectJournalId(b.journalId)}
                            className="inline-flex items-center gap-1 text-[11px] font-mono text-cyan-300 hover:text-cyan-200"
                          >
                            {b.journalDocNo}
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </LiquidCard>
      )}

      {/* TAB 2: PAYMENTS & APPROVALS */}
      {activeTab === 'payments' && (
        <LiquidCard className="p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={paySearch}
                  onChange={e => setPaySearch(e.target.value)}
                  placeholder="Search PV #, supplier, cheque, ref..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-white placeholder:text-slate-500"
                />
              </div>
              <select
                value={payStatusFilter}
                onChange={e => setPayStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-slate-200"
              >
                <option value="ALL">All Statuses</option>
                <option value="Pending Approval">Pending Approval</option>
                <option value="Posted">Posted</option>
                <option value="Rejected">Rejected</option>
                <option value="Reversed">Reversed</option>
              </select>
            </div>
            <div className="text-[11px] text-slate-400">
              Maker ≠ Checker approval required above{' '}
              <span className="text-white font-semibold">
                {formatQAR(effectiveApprovalRule.value.supplierPaymentApprovalAboveQAR ?? 5000)}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-3">Voucher</th>
                  <th className="py-2.5 pr-3">Date</th>
                  <th className="py-2.5 pr-3">Supplier</th>
                  <th className="py-2.5 pr-3">Method / Ref</th>
                  <th className="py-2.5 pr-3 text-right">Gross</th>
                  <th className="py-2.5 pr-3 text-right">WHT</th>
                  <th className="py-2.5 pr-3 text-right">Net Paid</th>
                  <th className="py-2.5 pr-3">Status / Maker</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-10 text-center text-slate-400">
                      No supplier payments match your filters.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map(p => {
                    const perm =
                      p.status === 'Pending Approval'
                        ? canUserApproveApPayment({ payment: p, currentUser, currentRole, workflowConfigs, settings })
                        : { allowed: false };
                    const canApplyAdv = canPost && p.status === 'Posted' && (p.unallocatedAmountQAR || 0) > 0.01;
                    return (
                      <tr key={p.id} className="hover:bg-white/[0.03]">
                        <td className="py-2.5 pr-3 font-mono font-semibold text-white whitespace-nowrap">
                          {p.docNo}
                          <div className="text-[10px] font-sans font-normal text-slate-400">{p.paymentKind}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">{formatDDMMYYYY(p.paymentDate)}</td>
                        <td className="py-2.5 pr-3 text-slate-200 max-w-[180px] truncate">{p.vendorName}</td>
                        <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">
                          <div>{p.paymentMethod}</div>
                          <div className="text-[10px] text-slate-400 font-mono">
                            {p.chequeNo ? `CHQ ${p.chequeNo}` : p.referenceNo || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-white whitespace-nowrap">
                          {formatQAR(p.grossAmountQAR)}
                          {p.unallocatedAmountQAR > 0.01 && p.status === 'Posted' && (
                            <div className="text-[10px] text-cyan-300">Unalloc: {formatQAR(p.unallocatedAmountQAR)}</div>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums text-purple-200 whitespace-nowrap">
                          {p.whtAmountQAR > 0 ? `${formatQAR(p.whtAmountQAR)} (${p.whtRatePct}%)` : '—'}
                        </td>
                        <td className="py-2.5 pr-3 text-right tabular-nums font-semibold text-emerald-200 whitespace-nowrap">
                          {formatQAR(p.netDisbursedQAR)}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${PAY_STATUS_BADGE[p.status] || 'border-white/15 text-slate-300'}`}>
                            {p.status}
                          </span>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            By {p.makerName}
                            {p.checkerName ? ` • Appr: ${p.checkerName}` : ''}
                          </div>
                          {p.status === 'Rejected' && p.rejectedReason && (
                            <div className="text-[10px] text-rose-300 max-w-[180px] truncate" title={p.rejectedReason}>
                              {p.rejectedReason}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {p.status === 'Pending Approval' && (
                              <>
                                <button
                                  type="button"
                                  disabled={!perm.allowed || busyActionId === p.id}
                                  title={perm.allowed ? 'Approve & post payment to GL' : perm.reason}
                                  onClick={() => void handleApprovePayment(p)}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-500/35 hover:bg-emerald-500/30 disabled:opacity-40"
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  disabled={!perm.allowed || busyActionId === p.id}
                                  title={perm.allowed ? 'Reject payment request' : perm.reason}
                                  onClick={() => {
                                    setRejectingPayment(p);
                                    setRejectReason('');
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-rose-500/15 text-rose-200 border border-rose-500/35 hover:bg-rose-500/25 disabled:opacity-40"
                                >
                                  <XCircle className="w-3 h-3" />
                                  Reject
                                </button>
                              </>
                            )}
                            {canApplyAdv && (
                              <button
                                type="button"
                                onClick={() => setApplyingAdvancePayment(p)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-cyan-500/15 text-cyan-200 border border-cyan-500/35 hover:bg-cyan-500/25"
                              >
                                <ArrowRightLeft className="w-3 h-3" />
                                Apply Advance
                              </button>
                            )}
                            {p.journalId && (
                              <button
                                type="button"
                                onClick={() => setInspectJournalId(p.journalId!)}
                                className="inline-flex items-center gap-1 text-[11px] font-mono text-cyan-300 hover:text-cyan-200 ml-1"
                              >
                                {p.journalDocNo}
                                <ExternalLink className="w-3 h-3" />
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
        </LiquidCard>
      )}

      {/* TAB 3: SUPPLIERS ACCOUNTING OVERLAY */}
      {activeTab === 'suppliers' && (
        <LiquidCard className="p-4 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={supplierSearch}
                onChange={e => setSupplierSearch(e.target.value)}
                placeholder="Search read-only vendors by name, code, IBAN..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-white placeholder:text-slate-500"
              />
            </div>
            <div className="text-[11px] text-slate-400">
              {profiles.length} of {vendors.length} suppliers configured with accounting overlay (Vendor master stays read-only).
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2.5 pr-3">Code / Name</th>
                  <th className="py-2.5 pr-3">Category / CR</th>
                  <th className="py-2.5 pr-3">Payable GL</th>
                  <th className="py-2.5 pr-3">Terms</th>
                  <th className="py-2.5 pr-3">Bank / IBAN</th>
                  <th className="py-2.5 pr-3">Residency / WHT</th>
                  <th className="py-2.5 text-right">Overlay</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {filteredVendors.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400">
                      No vendors found. Add suppliers in Procurement & Vendors first.
                    </td>
                  </tr>
                ) : (
                  filteredVendors.map(v => {
                    const prof = profileMap.get(v.id);
                    const gl = accountMap.get(prof?.payableAccountId || settings.defaultMappings.apControlAccountId || 'acc_2111');
                    return (
                      <tr key={v.id} className="hover:bg-white/[0.03]">
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-white">{v.name}</div>
                          <div className="text-[10px] font-mono text-slate-400">{v.code}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-300">
                          <div>{v.category}</div>
                          <div className="text-[10px] text-slate-400">{v.crNumber ? `CR: ${v.crNumber}` : 'No CR'}</div>
                        </td>
                        <td className="py-2.5 pr-3 text-slate-300 font-mono text-[11px]">
                          {gl ? `${gl.code} — ${gl.nameEn}` : 'Default AP'}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">
                          {prof ? `${prof.paymentTermsDays} days` : v.paymentTerms || '30 days'}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-300">
                          {prof?.iban ? (
                            <div>
                              <div className="text-[11px]">{prof.bankName || 'Bank'}</div>
                              <div className="text-[10px] font-mono text-emerald-300">{prof.iban}</div>
                            </div>
                          ) : (
                            <span className="text-slate-500 text-[11px]">Not set</span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 whitespace-nowrap">
                          {prof?.isNonResident ? (
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold border bg-purple-500/15 text-purple-200 border-purple-500/35">
                              Non-Resident • {prof.whtCategoryCode}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-md text-[10px] border border-white/10 bg-white/5 text-slate-300">
                              Qatar Resident
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          {canDataEntry ? (
                            <button
                              type="button"
                              onClick={() => setEditingProfileVendor(v)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-white/15 bg-white/5 text-slate-100 hover:bg-white/10"
                            >
                              <Edit3 className="w-3 h-3" />
                              {prof ? 'Edit' : 'Configure'}
                            </button>
                          ) : (
                            <span className="text-[11px] text-slate-500">{prof ? 'Configured' : 'Default'}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </LiquidCard>
      )}

      {/* TAB 4: AGEING & SUPPLIER STATEMENTS */}
      {activeTab === 'ageing' && (
        <div className="space-y-5">
          <LiquidCard className="p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">AP Ageing Schedule (QAR)</h3>
                <p className="text-[11px] text-slate-400">Open supplier bill balances bucketed by days past due date.</p>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-[11px] text-slate-400">As of</label>
                <input
                  type="date"
                  value={asOfDate}
                  onChange={e => setAsOfDate(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={exportAgeingCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Supplier</th>
                    <th className="py-2 pr-2 text-right">Current</th>
                    <th className="py-2 pr-2 text-right">1–30</th>
                    <th className="py-2 pr-2 text-right">31–60</th>
                    <th className="py-2 pr-2 text-right">61–90</th>
                    <th className="py-2 pr-2 text-right">91–120</th>
                    <th className="py-2 pr-2 text-right">120+</th>
                    <th className="py-2 pr-2 text-right">Total AP</th>
                    <th className="py-2 pr-2 text-right">Retention</th>
                    <th className="py-2 pr-2 text-right">Advances</th>
                    <th className="py-2 text-right">Net Payable</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 tabular-nums">
                  {ageing.rows.filter(r => r.totalPayable > 0.005 || r.retentionBalance > 0.005 || r.unallocatedAdvances > 0.005).length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-8 text-center text-slate-400">
                        No open supplier payables as of {formatDDMMYYYY(asOfDate)}.
                      </td>
                    </tr>
                  ) : (
                    ageing.rows
                      .filter(r => r.totalPayable > 0.005 || r.retentionBalance > 0.005 || r.unallocatedAdvances > 0.005)
                      .map(r => (
                        <tr key={r.vendor.id} className="hover:bg-white/[0.03]">
                          <td className="py-2 pr-3">
                            <button
                              type="button"
                              onClick={() => setSelectedVendorId(r.vendor.id)}
                              className="text-left text-cyan-200 hover:underline font-medium"
                            >
                              {r.vendor.name}
                            </button>
                            <div className="text-[10px] text-slate-400 font-mono">{r.vendor.code}</div>
                          </td>
                          <td className="py-2 pr-2 text-right text-slate-200">{r.current ? r.current.toFixed(2) : '—'}</td>
                          <td className="py-2 pr-2 text-right text-slate-200">{r.d1_30 ? r.d1_30.toFixed(2) : '—'}</td>
                          <td className="py-2 pr-2 text-right text-amber-200">{r.d31_60 ? r.d31_60.toFixed(2) : '—'}</td>
                          <td className="py-2 pr-2 text-right text-amber-300">{r.d61_90 ? r.d61_90.toFixed(2) : '—'}</td>
                          <td className="py-2 pr-2 text-right text-rose-300">{r.d91_120 ? r.d91_120.toFixed(2) : '—'}</td>
                          <td className="py-2 pr-2 text-right text-rose-400 font-semibold">{r.over120 ? r.over120.toFixed(2) : '—'}</td>
                          <td className="py-2 pr-2 text-right text-white font-semibold">{r.totalPayable.toFixed(2)}</td>
                          <td className="py-2 pr-2 text-right text-amber-200">{r.retentionBalance ? r.retentionBalance.toFixed(2) : '—'}</td>
                          <td className="py-2 pr-2 text-right text-cyan-300">{r.unallocatedAdvances ? r.unallocatedAdvances.toFixed(2) : '—'}</td>
                          <td className="py-2 text-right text-emerald-200 font-bold">{r.netPayable.toFixed(2)}</td>
                        </tr>
                      ))
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t border-white/15 font-bold text-white tabular-nums">
                    <td className="py-2.5 pr-3">Total (QAR)</td>
                    <td className="py-2.5 pr-2 text-right">{ageing.totals.current.toFixed(2)}</td>
                    <td className="py-2.5 pr-2 text-right">{ageing.totals.d1_30.toFixed(2)}</td>
                    <td className="py-2.5 pr-2 text-right">{ageing.totals.d31_60.toFixed(2)}</td>
                    <td className="py-2.5 pr-2 text-right">{ageing.totals.d61_90.toFixed(2)}</td>
                    <td className="py-2.5 pr-2 text-right">{ageing.totals.d91_120.toFixed(2)}</td>
                    <td className="py-2.5 pr-2 text-right">{ageing.totals.over120.toFixed(2)}</td>
                    <td className="py-2.5 pr-2 text-right">{ageing.totals.totalPayable.toFixed(2)}</td>
                    <td className="py-2.5 pr-2 text-right">{ageing.totals.retentionBalance.toFixed(2)}</td>
                    <td className="py-2.5 pr-2 text-right">{ageing.totals.unallocatedAdvances.toFixed(2)}</td>
                    <td className="py-2.5 text-right text-emerald-300">{ageing.totals.netPayable.toFixed(2)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </LiquidCard>

          <LiquidCard className="p-4 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">Supplier Statement of Account</h3>
                <p className="text-[11px] text-slate-400">PDF statement renders company header, CR, tax card, and IBAN directly from Company Profile.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedVendorId}
                  onChange={e => setSelectedVendorId(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-white max-w-[240px]"
                >
                  <option value="">Select supplier...</option>
                  {vendors.map(v => (
                    <option key={v.id} value={v.id}>
                      {v.code} — {v.name}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  value={stmtFromDate}
                  onChange={e => setStmtFromDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-white"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  value={stmtToDate}
                  onChange={e => setStmtToDate(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-white"
                />
                <button
                  type="button"
                  disabled={!statement}
                  onClick={exportStatementCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10 disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  CSV
                </button>
                <button
                  type="button"
                  disabled={!statement}
                  onClick={exportStatementPdf}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
                >
                  <FileText className="w-3.5 h-3.5" />
                  Download PDF
                </button>
              </div>
            </div>

            {statement && selectedVendor ? (
              <div className="space-y-3">
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-xs">
                  <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3">
                    <div className="text-[10px] text-slate-400 uppercase">Opening Payable</div>
                    <div className="font-bold text-white tabular-nums mt-0.5">{formatQAR(statement.openingBalanceQAR)}</div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3">
                    <div className="text-[10px] text-slate-400 uppercase">Bills Billed (Cr)</div>
                    <div className="font-bold text-amber-200 tabular-nums mt-0.5">{formatQAR(statement.totalCreditQAR)}</div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3">
                    <div className="text-[10px] text-slate-400 uppercase">Payments / DN (Dr)</div>
                    <div className="font-bold text-emerald-200 tabular-nums mt-0.5">{formatQAR(statement.totalDebitQAR)}</div>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3">
                    <div className="text-[10px] text-slate-400 uppercase">Closing Balance</div>
                    <div className="font-bold text-cyan-200 tabular-nums mt-0.5">{formatQAR(statement.closingBalanceQAR)}</div>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 pr-3">Doc No</th>
                        <th className="py-2 pr-3">Type</th>
                        <th className="py-2 pr-3">Ref</th>
                        <th className="py-2 pr-3">Description</th>
                        <th className="py-2 pr-3 text-right">Debit</th>
                        <th className="py-2 pr-3 text-right">Credit</th>
                        <th className="py-2 text-right">Balance</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5 tabular-nums">
                      {statement.entries.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-6 text-center text-slate-400">
                            No transactions for {selectedVendor.name} in the selected date window.
                          </td>
                        </tr>
                      ) : (
                        statement.entries.map(e => (
                          <tr key={`${e.id}_${e.docNo}`}>
                            <td className="py-2 pr-3 whitespace-nowrap text-slate-300">{formatDDMMYYYY(e.date)}</td>
                            <td className="py-2 pr-3 font-mono text-white whitespace-nowrap">{e.docNo}</td>
                            <td className="py-2 pr-3 text-slate-300 whitespace-nowrap">{e.type}</td>
                            <td className="py-2 pr-3 font-mono text-slate-400 whitespace-nowrap">{e.reference}</td>
                            <td className="py-2 pr-3 text-slate-300">{e.description}</td>
                            <td className="py-2 pr-3 text-right text-emerald-200">{e.debitQAR ? e.debitQAR.toFixed(2) : '—'}</td>
                            <td className="py-2 pr-3 text-right text-amber-200">{e.creditQAR ? e.creditQAR.toFixed(2) : '—'}</td>
                            <td className="py-2 text-right font-semibold text-white">{e.runningBalanceQAR.toFixed(2)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="py-6 text-center text-xs text-slate-400">Select a supplier above to preview their statement.</div>
            )}
          </LiquidCard>
        </div>
      )}

      {/* TAB 5: WHT CATEGORIES & REGISTER */}
      {activeTab === 'wht' && (
        <div className="space-y-5">
          <LiquidCard className="p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-white">Withholding Tax (WHT) Categories &amp; Payment Threshold</h3>
                  {whtReviewMeta.reviewedOn ? (
                    <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-semibold">
                      Reviewed by {whtReviewMeta.reviewedBy || 'Authorised Officer'} on {formatDDMMYYYY(whtReviewMeta.reviewedOn)}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-bold">
                      Unverified default
                    </span>
                  )}
                  {effectiveWhtCategories[0] && (
                    <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-slate-300 text-[10px] font-mono">
                      Effective {formatDDMMYYYY(effectiveWhtCategories[0].effectiveFrom)} • {effectiveWhtCategories[0].versionId}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Statutory WHT categories and payment approval thresholds are governed in Accounting → Rules &amp; Rates (read-only here).
                </p>
              </div>
              {onSelectSubModule && (
                <button
                  type="button"
                  onClick={() => onSelectSubModule('acc-rules')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-cyan-500/35 bg-slate-800 hover:bg-slate-700 text-cyan-200 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Edit WHT &amp; Thresholds in Rules &amp; Rates</span>
                </button>
              )}
            </div>

            <div className="max-w-sm p-3 rounded-xl bg-slate-900/70 border border-white/10">
              <div className="text-[11px] font-semibold text-slate-400">
                Supplier Payment Approval Threshold (QAR)
              </div>
              <div className="text-base font-black font-mono text-white mt-0.5">
                {formatQAR(effectiveApprovalRule.value.supplierPaymentApprovalAboveQAR ?? 5000)}
              </div>
              <p className="text-[10px] text-slate-400 mt-1">
                Payments above this amount route to Pending Approval (Maker ≠ Checker).
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Code</th>
                    <th className="py-2 pr-3">Description</th>
                    <th className="py-2 pr-3 text-right">Rate (%)</th>
                    <th className="py-2 pr-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {effectiveWhtCategories.map(cat => (
                    <tr key={cat.code}>
                      <td className="py-2 pr-3 font-mono text-cyan-200">{cat.code}</td>
                      <td className="py-2 pr-3 text-slate-200">{cat.label}</td>
                      <td className="py-2 pr-3 text-right font-mono font-bold text-white tabular-nums">
                        {Number(cat.ratePct).toFixed(2)}%
                      </td>
                      <td className="py-2 pr-3">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                            cat.active
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                              : 'bg-slate-800 text-slate-400 border-slate-700'
                          }`}
                        >
                          {cat.active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </LiquidCard>

          <LiquidCard className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">Withholding Tax Register ({whtPayments.length})</h3>
                <p className="text-[11px] text-slate-400">Posted supplier payments carrying WHT deductions for Dhareeba monthly filing.</p>
              </div>
              <button
                type="button"
                onClick={exportWhtRegisterCsv}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
              >
                <Download className="w-3.5 h-3.5" />
                Export Register CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Voucher</th>
                    <th className="py-2 pr-3">Supplier</th>
                    <th className="py-2 pr-3">Category</th>
                    <th className="py-2 pr-3 text-right">Gross (QAR)</th>
                    <th className="py-2 pr-3 text-right">Rate</th>
                    <th className="py-2 pr-3 text-right">WHT (QAR)</th>
                    <th className="py-2 text-right">Net Paid</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 tabular-nums">
                  {whtPayments.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        No withholding tax deductions recorded yet.
                      </td>
                    </tr>
                  ) : (
                    whtPayments.map(p => (
                      <tr key={p.id}>
                        <td className="py-2 pr-3 text-slate-300 whitespace-nowrap">{formatDDMMYYYY(p.paymentDate)}</td>
                        <td className="py-2 pr-3 font-mono text-white whitespace-nowrap">{p.docNo}</td>
                        <td className="py-2 pr-3 text-slate-200">{p.vendorName}</td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-purple-200">{p.whtCategoryCode || '—'}</td>
                        <td className="py-2 pr-3 text-right text-slate-200">{p.grossAmountQAR.toFixed(2)}</td>
                        <td className="py-2 pr-3 text-right text-slate-300">{p.whtRatePct.toFixed(2)}%</td>
                        <td className="py-2 pr-3 text-right font-semibold text-purple-300">{p.whtAmountQAR.toFixed(2)}</td>
                        <td className="py-2 text-right text-emerald-200">{p.netDisbursedQAR.toFixed(2)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </LiquidCard>
        </div>
      )}

      {/* Modals */}
      {editingProfileVendor && (
        <VendorProfileModal
          vendor={editingProfileVendor}
          existing={profileMap.get(editingProfileVendor.id) || null}
          accounts={accounts}
          settings={settings}
          rateSettings={rateSettings}
          actor={actor}
          onClose={() => setEditingProfileVendor(null)}
          onSaved={async msg => {
            setEditingProfileVendor(null);
            await handleCompleted(msg, false);
          }}
        />
      )}

      {billModalState && (
        <ApBillFormModal
          initialKind={billModalState.kind}
          initialPoId={billModalState.poId}
          vendors={vendors}
          profiles={profiles}
          purchaseOrders={purchaseOrders}
          existingBills={bills}
          accounts={accounts}
          fiscalYears={fiscalYears}
          periods={periods}
          costCentres={costCentres}
          settings={settings}
          rateSettings={rateSettings}
          actor={actor}
          onClose={() => setBillModalState(null)}
          onPosted={async msg => {
            setBillModalState(null);
            await handleCompleted(msg, true);
          }}
        />
      )}

      {showPaymentModal && (
        <ApPaymentFormModal
          vendors={vendors}
          profiles={profiles}
          bills={bills}
          accounts={accounts}
          fiscalYears={fiscalYears}
          periods={periods}
          settings={settings}
          rateSettings={rateSettings}
          workflowConfigs={workflowConfigs}
          canPostImmediately={canPost}
          actor={actor}
          onClose={() => setShowPaymentModal(false)}
          onCompleted={async msg => {
            setShowPaymentModal(false);
            await handleCompleted(msg, true);
          }}
        />
      )}

      {applyingAdvancePayment && (
        <ApplySupplierAdvanceModal
          payment={applyingAdvancePayment}
          bills={bills}
          fiscalYears={fiscalYears}
          periods={periods}
          settings={settings}
          actor={actor}
          onClose={() => setApplyingAdvancePayment(null)}
          onApplied={async msg => {
            setApplyingAdvancePayment(null);
            await handleCompleted(msg, true);
          }}
        />
      )}

      {rejectingPayment && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={e => void handleConfirmReject(e)}
            className="w-full max-w-md rounded-2xl border border-rose-500/35 bg-slate-900 p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-rose-200">
                <AlertTriangle className="w-5 h-5" />
                <h3 className="text-sm font-bold">Reject Supplier Payment</h3>
              </div>
              <button type="button" onClick={() => setRejectingPayment(null)} className="text-slate-400 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300">
              Provide a rejection reason for <span className="font-mono font-semibold text-white">{rejectingPayment.docNo}</span> ({rejectingPayment.vendorName} — {formatQAR(rejectingPayment.grossAmountQAR)}).
            </p>
            <textarea
              required
              minLength={3}
              rows={3}
              value={rejectReason}
              onChange={e => setRejectReason(e.target.value)}
              placeholder="Explain why this payment request is rejected..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-xs text-white focus:outline-none focus:border-rose-400"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectingPayment(null)}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold border border-white/10 text-slate-300 hover:bg-white/5"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyActionId === rejectingPayment.id}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-500 text-white hover:bg-rose-400 disabled:opacity-50"
              >
                {busyActionId === rejectingPayment.id ? 'Rejecting...' : 'Confirm Reject'}
              </button>
            </div>
          </form>
        </div>
      )}

      {inspectedJournal && (
        <JournalDetailModal
          journal={inspectedJournal}
          periods={periods}
          settings={settings}
          workflowConfigs={workflowConfigs}
          currentUser={currentUser}
          currentRole={currentRole}
          actor={actor}
          canEdit={false}
          canPostOrReverse={canPost}
          onClose={() => setInspectJournalId(null)}
          onEditDraft={() => setInspectJournalId(null)}
          onSelectLinkedJournalId={id => setInspectJournalId(id)}
          onActionCompleted={async msg => {
            setInspectJournalId(null);
            await handleCompleted(msg, true);
          }}
        />
      )}
    </div>
  );
};
