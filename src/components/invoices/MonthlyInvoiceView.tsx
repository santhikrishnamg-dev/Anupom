import React, { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Plus,
  CheckCircle2,
  AlertCircle,
  Lock,
  Printer,
  FileSpreadsheet,
  Send,
  XCircle,
  CreditCard,
  BarChart3,
  Receipt,
  Trash2,
  X,
  RefreshCw,
  DollarSign,
  Download,
  Archive,
  AlertTriangle,
  Clock,
  Search,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import type {
  ClientRecord,
  ClientSiteRecord,
  DesignationRateRecord,
  EmployeeAssignmentRecord,
  EmployeeRateHistoryRecord,
  MonthlyInvoiceCreditNoteRecord,
  MonthlyInvoiceManualAdjustment,
  MonthlyInvoiceRecord,
  OtherChargeRateRecord,
  TimesheetRecord,
} from '../../types/operationsTypes';
import { canRoleViewBillingRates, roundMoney2 } from '../../utils/clientRegisterUtils';
import {
  buildAttachedTimesheetGroups,
  buildMonthlyInvoiceDrafts,
  computeInvoiceDashboardMetrics,
  computeInvoiceTrackerSummary,
  findDuplicateIssuedInvoice,
  findOrphanTimesheets,
  findStaleOpenEmployeeAssignments,
  generateNextCreditNoteNumber,
  isEmployeeActiveForDirectory,
  isEmployeeEligibleForInvoicing,
  recalculateInvoiceTotals,
} from '../../utils/monthlyInvoiceEngine';
import { subscribeInvoiceTrackerEntries } from '../../services/projectFinanceService';
import type { InvoiceTrackerEntryRecord } from '../../types/projectFinanceTypes';
import { resolveInvoiceTrackerStage } from '../../utils/managementDashboardEngine';
import { getQatarTodayISO } from '../../utils/qatarDateMoney';
import {
  commitEmployeeAssignmentsBatch,
  deleteTimesheetRecordsBatch,
  loadMonthlyInvoiceCreditNotes,
  loadTimesheetSettings,
  lockOtherChargesForInvoice,
  lockTimesheetLinesForInvoice,
  releaseOtherChargesForInvoice,
  releaseTimesheetLinesForInvoice,
  saveMonthlyInvoiceCreditNoteRecord,
  saveMonthlyInvoiceRecord,
  saveTimesheetRecordsBatch,
} from '../../services/manpowerOperationsService';
import {
  filterSyncedRecords,
  subscribeClientCatalog,
  subscribeMonthlyInvoicesByPeriod,
  subscribeOpsSyncState,
  subscribeOtherCharges,
  subscribeTimesheetsByPeriod,
  type OpsSyncState,
} from '../../services/operationsLiveSync';
import {
  batchApproveTimesheetsForInvoicing,
  isTimesheetEligibleForQuickApprove,
} from '../../utils/timesheetApprovalUtils';
import { detectDraftInvoiceHourChanges } from '../../utils/liveDraftRecalc';
import { ClientApprovalModal, type ClientApprovalModalPayload } from '../timesheets/ClientApprovalModal';
import {
  postMonthlyInvoiceCreditNoteToAr,
  postMonthlyInvoiceToAr,
  reverseMonthlyInvoiceInAr,
} from '../../services/monthlyInvoiceArBridge';
import {
  printBatchMonthlyInvoicesPDF,
  printMonthlyInvoicePDF,
} from '../../utils/monthlyInvoicePrintUtils';
import {
  exportBatchMonthlyInvoicesExcel,
  exportMonthlyInvoiceExcel,
} from '../../utils/monthlyInvoiceExcelUtils';
import {
  downloadBatchMonthlyInvoicesPdf,
  downloadMonthlyInvoicePdf,
} from '../../utils/monthlyInvoicePdfExporter';
import {
  isOtherChargeAlreadyBilled,
  verifyAnnexureReconciliation,
} from '../../utils/invoiceItemBuilder';
import { getMonthStartEnd } from '../../utils/hourlyPayrollEngine';
import { buildLiveAttendanceTimesheets } from '../../utils/attendanceRealtimeBridge';
import { DEFAULT_TIMESHEET_SETTINGS } from '../../utils/timesheetEngine';

type InvoiceTab = 'generate' | 'register' | 'credit-notes' | 'dashboard';

const STATUS_STYLES: Record<string, string> = {
  Draft: 'bg-slate-700/60 text-slate-200 border-slate-600',
  Approved: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  Issued: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  'Partially Paid': 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  Paid: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  Cancelled: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

function fmt(n: number | undefined): string {
  return (Number(n) || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export const MonthlyInvoiceView: React.FC = () => {
  const {
    currentUser,
    currentRole,
    canViewSalary,
    company,
    employees = [],
    attendanceRecords = [],
    holidays = [],
    leaveRequests = [],
  } = useHR();
  const hasSalaryPerm = canViewSalary(currentRole, currentUser);
  const canSeeFinance = canRoleViewBillingRates(currentRole, hasSalaryPerm);
  const actorName = currentUser?.name || currentRole || 'User';
  const actor = useMemo(
    () => ({
      userId: currentUser?.id || actorName,
      empNo: currentUser?.empNo || 'SYSTEM',
      userName: actorName,
      role: currentRole || 'Accounts',
    }),
    [currentUser?.id, currentUser?.empNo, actorName, currentRole]
  );

  const [activeTab, setActiveTab] = useState<InvoiceTab>('generate');
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Operational data
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [sites, setSites] = useState<ClientSiteRecord[]>([]);
  const [rates, setRates] = useState<DesignationRateRecord[]>([]);
  const [otherCharges, setOtherCharges] = useState<OtherChargeRateRecord[]>([]);
  const [assignments, setAssignments] = useState<EmployeeAssignmentRecord[]>([]);
  const [timesheets, setTimesheets] = useState<TimesheetRecord[]>([]);
  const [rateHistory, setRateHistory] = useState<EmployeeRateHistoryRecord[]>([]);
  const [invoices, setInvoices] = useState<MonthlyInvoiceRecord[]>([]);
  const [creditNotes, setCreditNotes] = useState<MonthlyInvoiceCreditNoteRecord[]>([]);

  // Generator controls
  const todayIso = new Date().toISOString().slice(0, 10);
  const defaultPeriod = getMonthStartEnd(todayIso.slice(0, 7));
  const [periodMonth, setPeriodMonth] = useState(todayIso.slice(0, 7));
  const [periodStart, setPeriodStart] = useState(defaultPeriod.start);
  const [periodEnd, setPeriodEnd] = useState(defaultPeriod.end);
  const [filterClientId, setFilterClientId] = useState('');
  const [filterSiteId, setFilterSiteId] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(todayIso);
  const [invoiceSourceMode, setInvoiceSourceMode] = useState<'live_attendance' | 'approved_only'>('live_attendance');

  const [previewDrafts, setPreviewDrafts] = useState<MonthlyInvoiceRecord[]>([]);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
  const [tsSettings, setTsSettings] = useState(DEFAULT_TIMESHEET_SETTINGS);

  // Manual adjustment form
  const [adjType, setAdjType] = useState<'Addition' | 'Deduction'>('Addition');
  const [adjDesc, setAdjDesc] = useState('');
  const [adjReason, setAdjReason] = useState('');
  const [adjAmount, setAdjAmount] = useState('');

  // Action modals
  const [paymentModalInv, setPaymentModalInv] = useState<MonthlyInvoiceRecord | null>(null);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [cancelModalInv, setCancelModalInv] = useState<MonthlyInvoiceRecord | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cnModalInv, setCnModalInv] = useState<MonthlyInvoiceRecord | null>(null);
  const [cnAmount, setCnAmount] = useState('');
  const [cnReason, setCnReason] = useState('');

  // Register & Tracker Dashboard filters
  const [regStatusFilter, setRegStatusFilter] = useState('All');
  const [dashPeriodKey, setDashPeriodKey] = useState('');
  const [trackerEntries, setTrackerEntries] = useState<InvoiceTrackerEntryRecord[]>([]);
  const [trackerClientFilter, setTrackerClientFilter] = useState('');
  const [trackerAlertFilter, setTrackerAlertFilter] = useState<'all' | 'overdue' | 'due_soon' | 'open' | 'paid' | 'draft' | 'cancelled'>('all');
  const [trackerSearch, setTrackerSearch] = useState('');
  const [showAttachedTimesheets, setShowAttachedTimesheets] = useState(true);

  // Live sync & pagination state (Task 2)
  const [syncState, setSyncState] = useState<OpsSyncState>({ status: 'synced' });
  const [tsHasMore, setTsHasMore] = useState(false);
  const [invHasMore, setInvHasMore] = useState(false);
  const tsLoadMoreRef = React.useRef<() => void>(() => {});
  const invLoadMoreRef = React.useRef<() => void>(() => {});
  const [showBulkApproveModal, setShowBulkApproveModal] = useState(false);

  // Batch selection & export progress
  const [selectedRegisterIds, setSelectedRegisterIds] = useState<string[]>([]);
  const [exportProgress, setExportProgress] = useState<{
    done: number;
    total: number;
    label: string;
  } | null>(null);

  const flash = (kind: 'success' | 'error', text: string) => {
    setBanner({ kind, text });
    setTimeout(() => setBanner(null), 6000);
  };

  useEffect(() => subscribeOpsSyncState(setSyncState), []);

  const reloadAll = async () => {
    try {
      const cnList = await loadMonthlyInvoiceCreditNotes();
      setCreditNotes(cnList);
    } catch {
      // ignore non-blocking credit note refresh error
    }
  };

  useEffect(() => {
    const unsubCatalog = subscribeClientCatalog({
      onClients: setClients,
      onSites: setSites,
      onRates: setRates,
      onAssignments: setAssignments,
      onRateHistory: setRateHistory,
      onError: err => flash('error', err.message),
    });
    const unsubOtherCharges = subscribeOtherCharges({
      onData: setOtherCharges,
      onError: err => flash('error', err.message),
    });
    const unsubTracker = subscribeInvoiceTrackerEntries(
      setTrackerEntries,
      err => {
        // Non-blocking: tracker entries enrich the Invoice Tracker view
        console.warn('[MonthlyInvoiceView] Tracker sync skipped:', err?.message || err);
      }
    );
    loadTimesheetSettings()
      .then(setTsSettings)
      .catch(() => {});
    reloadAll();
    return () => {
      unsubCatalog();
      unsubOtherCharges();
      unsubTracker();
    };
  }, []);

  useEffect(() => {
    const subTs = subscribeTimesheetsByPeriod({
      periodKey: periodMonth,
      pageSize: 200,
      onData: (rows, meta) => {
        setTimesheets(rows);
        setTsHasMore(meta.hasMore);
      },
      onError: err => flash('error', err.message),
    });
    tsLoadMoreRef.current = subTs.loadMore;

    const subInv = subscribeMonthlyInvoicesByPeriod({
      periodKey: activeTab === 'register' || activeTab === 'dashboard' ? undefined : periodMonth,
      clientId: filterClientId || undefined,
      pageSize: 100,
      onData: (rows, meta) => {
        setInvoices(rows);
        setInvHasMore(meta.hasMore);
      },
      onError: err => flash('error', err.message),
    });
    invLoadMoreRef.current = subInv.loadMore;

    return () => {
      subTs.unsubscribe();
      subInv.unsubscribe();
    };
  }, [periodMonth, filterClientId, activeTab]);

  const filteredSiteOptions = useMemo(
    () => (filterClientId ? sites.filter(s => s.clientId === filterClientId) : sites),
    [sites, filterClientId]
  );

  const activeInvoice = useMemo(() => {
    if (!selectedInvoiceId) return null;
    return (
      previewDrafts.find(i => i.id === selectedInvoiceId) ||
      invoices.find(i => i.id === selectedInvoiceId) ||
      null
    );
  }, [selectedInvoiceId, previewDrafts, invoices]);

  const isPreviewOnly = activeInvoice
    ? !invoices.some(i => i.id === activeInvoice.id)
    : false;

  const isEditable = activeInvoice ? activeInvoice.status === 'Draft' : false;
  const showNightOtColumn = activeInvoice
    ? activeInvoice.lines.some(l => (l.nightOtHours || 0) > 0)
    : false;

  const handleMonthChange = (ym: string) => {
    setPeriodMonth(ym);
    if (/^\d{4}-\d{2}$/.test(ym)) {
      const range = getMonthStartEnd(ym);
      setPeriodStart(range.start);
      setPeriodEnd(range.end);
    }
  };

  const syncedTimesheets = useMemo(() => filterSyncedRecords(timesheets), [timesheets]);
  const liveDirectoryEmployees = useMemo(
    () => (employees || []).filter(e => e && (e as any)._deleted !== true),
    [employees]
  );

  // Real-time bridge: auto-picks up Attendance & Clock edits (with Friday Off OT rules) for anytime invoice preparation
  const liveMergedTimesheets = useMemo(
    () =>
      buildLiveAttendanceTimesheets({
        employees: liveDirectoryEmployees,
        attendanceRecords,
        existingTimesheets: syncedTimesheets,
        periodStart,
        periodEnd,
        assignments,
        holidays,
        settings: tsSettings,
        leaveRequests,
        fillDefaultPresentHours: true,
      }),
    [liveDirectoryEmployees, attendanceRecords, syncedTimesheets, periodStart, periodEnd, assignments, holidays, tsSettings, leaveRequests]
  );

  const invoiceInputTimesheets =
    invoiceSourceMode === 'live_attendance' ? liveMergedTimesheets.timesheets : syncedTimesheets;

  // Live recalculated drafts (one consolidated invoice per client+project+month)
  const liveFreshDrafts = useMemo(() => {
    return buildMonthlyInvoiceDrafts({
      periodStart,
      periodEnd,
      clientId: filterClientId || undefined,
      siteId: filterSiteId || undefined,
      invoiceDate,
      timesheets: invoiceInputTimesheets,
      clients,
      sites,
      designationRates: rates,
      otherCharges,
      groupByClientAndSite: true,
      sourceMode: invoiceSourceMode,
      employees: liveDirectoryEmployees,
      employeeAssignments: assignments,
      employeeRateHistory: rateHistory,
      existingInvoices: invoices,
      actorName,
      actorRole: currentRole || 'Accounts',
    });
  }, [
    periodStart,
    periodEnd,
    filterClientId,
    filterSiteId,
    invoiceDate,
    invoiceInputTimesheets,
    invoiceSourceMode,
    clients,
    sites,
    rates,
    otherCharges,
    liveDirectoryEmployees,
    assignments,
    rateHistory,
    invoices,
    actorName,
    currentRole,
  ]);

  const activeRecon = useMemo(
    () => (activeInvoice ? verifyAnnexureReconciliation(activeInvoice) : null),
    [activeInvoice]
  );

  // Detect saved Draft invoices whose approved hours changed live (NEVER touches Issued/Paid/Cancelled!)
  const draftHourDiffs = useMemo(
    () =>
      detectDraftInvoiceHourChanges(
        invoices,
        liveFreshDrafts.drafts,
        actorName,
        currentRole || 'Accounts'
      ),
    [invoices, liveFreshDrafts.drafts, actorName, currentRole]
  );

  // Auto-refresh (or clear) unsaved preview drafts when live data/filters change
  useEffect(() => {
    if (previewDrafts.length === 0) return;
    setPreviewDrafts(liveFreshDrafts.drafts);
    if (liveFreshDrafts.drafts.length === 0) {
      if (selectedInvoiceId && !invoices.some(i => i.id === selectedInvoiceId)) {
        setSelectedInvoiceId(null);
      }
    } else if (
      selectedInvoiceId &&
      !invoices.some(i => i.id === selectedInvoiceId) &&
      !liveFreshDrafts.drafts.some(d => d.id === selectedInvoiceId)
    ) {
      setSelectedInvoiceId(liveFreshDrafts.drafts[0].id);
    }
  }, [liveFreshDrafts.drafts]);

  const handleRefreshChangedDrafts = async () => {
    if (busy || draftHourDiffs.length === 0) return;
    setBusy(true);
    try {
      for (const diff of draftHourDiffs) {
        await saveMonthlyInvoiceRecord(diff.updatedDraft);
      }
      flash('success', `Refreshed ${draftHourDiffs.length} draft invoice(s) from live approved hours.`);
    } catch (err: any) {
      flash('error', err?.message || 'Not synced — could not refresh draft invoices.');
    } finally {
      setBusy(false);
    }
  };

  const duplicateIssuedForSelection = useMemo(
    () =>
      filterClientId
        ? findDuplicateIssuedInvoice({
            clientId: filterClientId,
            siteId: filterSiteId || undefined,
            periodKey: periodMonth,
            existingInvoices: invoices,
          })
        : null,
    [filterClientId, filterSiteId, periodMonth, invoices]
  );

  const staleOpenAssignments = useMemo(
    () => findStaleOpenEmployeeAssignments(assignments, liveDirectoryEmployees),
    [assignments, liveDirectoryEmployees]
  );

  const orphanTimesheets = useMemo(
    () => findOrphanTimesheets(syncedTimesheets, liveDirectoryEmployees),
    [syncedTimesheets, liveDirectoryEmployees]
  );

  const directoryCountForClient = useMemo(
    () =>
      filterClientId
        ? liveDirectoryEmployees.filter(
            e => isEmployeeActiveForDirectory(e) && e.clientId === filterClientId
          ).length
        : 0,
    [liveDirectoryEmployees, filterClientId]
  );

  const canDeleteOrphanSheets =
    currentRole === 'Super Admin' ||
    currentRole === 'General Manager' ||
    currentRole === 'Admin';

  const handleCleanupOrphanTimesheets = async () => {
    if (busy || orphanTimesheets.length === 0) return;
    setBusy(true);
    try {
      const ids = orphanTimesheets.map(t => t.id);
      const count = await deleteTimesheetRecordsBatch(ids);
      const idSet = new Set(ids);
      setTimesheets(prev => prev.filter(t => !idSet.has(t.id)));
      flash(
        'success',
        `Permanently deleted ${count} orphan timesheet(s) for deleted employees.`
      );
    } catch (err: any) {
      flash('error', err?.message || 'Not synced — could not delete orphan timesheets.');
    } finally {
      setBusy(false);
    }
  };

  const handleCleanupStaleAssignments = async () => {
    if (busy || staleOpenAssignments.length === 0) return;
    setBusy(true);
    try {
      const closedUpdates = staleOpenAssignments.map(item => ({
        id: item.assignment.id,
        toDate: item.closeToDate,
      }));
      const nextList = await commitEmployeeAssignmentsBatch(closedUpdates, []);
      setAssignments(nextList);
      flash(
        'success',
        `Closed ${closedUpdates.length} stale open assignment(s) so all modules match Employee Directory.`
      );
    } catch (err: any) {
      flash('error', err?.message || 'Not synced — could not clean stale assignments.');
    } finally {
      setBusy(false);
    }
  };

  const liveSelectionSummary = useMemo(() => {
    const empSet = new Set<string>();
    let totalHours = 0;
    for (const d of liveFreshDrafts.drafts) {
      for (const ln of d.lines || []) {
        empSet.add(ln.employeeId);
        totalHours += ln.totalHours || 0;
      }
    }
    return {
      draftCount: liveFreshDrafts.drafts.length,
      employeeCount: empSet.size,
      totalHours: Math.round(totalHours * 100) / 100,
      exceptionCount: liveFreshDrafts.exceptions.length,
    };
  }, [liveFreshDrafts]);

  const handleGenerate = () => {
    if (duplicateIssuedForSelection) {
      setPreviewDrafts([]);
      setSelectedInvoiceId(null);
      flash(
        'error',
        `Duplicate invoice blocked: ${duplicateIssuedForSelection.invoiceNo} is already ${duplicateIssuedForSelection.status} for ${duplicateIssuedForSelection.clientName} (${periodMonth}).`
      );
      return;
    }
    const { drafts, exceptions } = liveFreshDrafts;
    setPreviewDrafts(drafts);
    if (drafts.length > 0) {
      setSelectedInvoiceId(drafts[0].id);
      flash(
        exceptions.length > 0 ? 'error' : 'success',
        exceptions.length > 0
          ? `Generated ${drafts.length} draft(s) with ${exceptions.length} missing-rate exception(s). Add approved designation rates in Client Register before issuing.`
          : `Generated ${drafts.length} draft invoice(s) from live Attendance & Clock hours — ready to review & issue.`
      );
    } else {
      setSelectedInvoiceId(null);
      flash(
        'error',
        exceptions.length > 0
          ? `Found working hours, but ${exceptions.length} missing approved designation rate(s) blocked invoice creation.`
          : invoiceSourceMode === 'live_attendance'
            ? 'No uninvoiced worked hours found in Attendance & Clock or Timesheets for the selected period, client, and site.'
            : 'No synced, client-approved uninvoiced timesheet lines found for the selected period, client, and site.'
      );
    }
  };

  const canQuickApproveSheets =
    currentRole === 'Super Admin' ||
    currentRole === 'General Manager' ||
    currentRole === 'HR Admin' ||
    currentRole === 'Finance/Payroll Officer';

  const pendingTimesheetsCount = useMemo(() => {
    const empById = new Map(liveDirectoryEmployees.map(e => [e.id, e]));
    const empByNo = new Map(
      liveDirectoryEmployees
        .filter(e => e.empNo)
        .map(e => [String(e.empNo).trim().toLowerCase(), e])
    );
    return syncedTimesheets.filter(ts => {
      if (ts.periodEnd < periodStart || ts.periodStart > periodEnd) return false;
      const emp =
        empById.get(ts.employeeId) ||
        (ts.empNo ? empByNo.get(String(ts.empNo).trim().toLowerCase()) : undefined);
      if (!emp || !isEmployeeEligibleForInvoicing(emp, periodStart, periodEnd)) return false;
      if (!isTimesheetEligibleForQuickApprove(ts, filterClientId || undefined)) return false;
      if (
        filterClientId &&
        ts.primaryClientId !== filterClientId &&
        !(ts.lines || []).some(l => l.clientId === filterClientId && l.attendanceFlag === 'Work' && l.totalHours > 0)
      ) {
        return false;
      }
      if (
        filterSiteId &&
        ts.primarySiteId !== filterSiteId &&
        !(ts.lines || []).some(l => l.siteId === filterSiteId && l.attendanceFlag === 'Work' && l.totalHours > 0)
      ) {
        return false;
      }
      return true;
    }).length;
  }, [syncedTimesheets, liveDirectoryEmployees, periodStart, periodEnd, filterClientId, filterSiteId]);

  const handleConfirmBulkClientApproval = async (payload: ClientApprovalModalPayload) => {
    if (!filterClientId) {
      throw new Error('Select a specific Client / Contractor first.');
    }
    const clientObj = clients.find(c => c.id === filterClientId);
    const res = batchApproveTimesheetsForInvoicing({
      timesheets: syncedTimesheets,
      periodStart,
      periodEnd,
      clientId: filterClientId,
      clientName: clientObj?.name,
      siteId: filterSiteId || undefined,
      signatoryName: payload.signatoryName,
      approvalDate: payload.approvalDate,
      signedCopyAttachment: payload.signedCopyAttachment,
      actorName,
      actorRole: currentRole || 'Accounts',
    });
    if (res.error) throw new Error(res.error);
    if (res.approved.length === 0) {
      throw new Error('No "Sent to Client" timesheets found for this client/site.');
    }
    await saveTimesheetRecordsBatch(res.approved);
    setShowBulkApproveModal(false);
    flash(
      'success',
      `Approved ${res.approved.length} timesheet(s) for ${clientObj?.name || 'client'}. Live draft invoice updated!`
    );
  };

  const mutateActiveDraft = (updater: (inv: MonthlyInvoiceRecord) => MonthlyInvoiceRecord) => {
    if (!activeInvoice) return;
    const next = updater(activeInvoice);
    if (isPreviewOnly) {
      setPreviewDrafts(prev => prev.map(i => (i.id === next.id ? next : i)));
    } else {
      setInvoices(prev => prev.map(i => (i.id === next.id ? next : i)));
    }
  };

  const handleAddManualAdjustment = () => {
    if (!activeInvoice || !isEditable) return;
    const amt = roundMoney2(Number(adjAmount) || 0);
    if (!adjDesc.trim() || amt <= 0) {
      flash('error', 'Enter an adjustment description and positive amount.');
      return;
    }
    const entry: MonthlyInvoiceManualAdjustment = {
      id: `adj_${Date.now().toString(36)}`,
      type: adjType,
      description: adjDesc.trim(),
      reason: adjReason.trim() || undefined,
      amountQAR: amt,
    };
    mutateActiveDraft(inv => {
      const manualAdjustments = [...inv.manualAdjustments, entry];
      const totals = recalculateInvoiceTotals({
        lines: inv.lines,
        otherChargeLines: inv.otherChargeLines,
        manualAdjustments,
        retentionPercent: inv.retentionPercent,
        retentionDeductionQAR: inv.retentionDeductionQAR,
        advanceDeductionQAR: inv.advanceDeductionQAR,
        amountPaidQAR: inv.amountPaidQAR,
        creditedAmountQAR: inv.creditedAmountQAR,
      });
      return { ...inv, manualAdjustments, ...totals, updatedAt: new Date().toISOString() };
    });
    setAdjDesc('');
    setAdjReason('');
    setAdjAmount('');
  };

  const handleRemoveManualAdjustment = (adjId: string) => {
    if (!activeInvoice || !isEditable) return;
    mutateActiveDraft(inv => {
      const manualAdjustments = inv.manualAdjustments.filter(a => a.id !== adjId);
      const totals = recalculateInvoiceTotals({
        lines: inv.lines,
        otherChargeLines: inv.otherChargeLines,
        manualAdjustments,
        retentionPercent: inv.retentionPercent,
        retentionDeductionQAR: inv.retentionDeductionQAR,
        advanceDeductionQAR: inv.advanceDeductionQAR,
        amountPaidQAR: inv.amountPaidQAR,
        creditedAmountQAR: inv.creditedAmountQAR,
      });
      return { ...inv, manualAdjustments, ...totals, updatedAt: new Date().toISOString() };
    });
  };

  const handleSaveDraft = async (inv: MonthlyInvoiceRecord) => {
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const toSave: MonthlyInvoiceRecord = {
        ...inv,
        updatedAt: now,
        updatedBy: actorName,
      };
      const updated = await saveMonthlyInvoiceRecord(toSave);
      setInvoices(updated);
      setPreviewDrafts(prev => prev.filter(p => p.id !== inv.id));
      setSelectedInvoiceId(toSave.id);
      flash('success', `Saved draft invoice ${toSave.invoiceNo}.`);
    } catch (err: any) {
      flash('error', err?.message || 'Failed saving draft invoice.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveInvoice = async (inv: MonthlyInvoiceRecord) => {
    if (inv.exceptions.length > 0) {
      flash('error', 'Resolve missing billing rate exceptions before approving.');
      return;
    }
    setBusy(true);
    try {
      const now = new Date().toISOString();
      const next: MonthlyInvoiceRecord = {
        ...inv,
        status: 'Approved',
        auditLog: [
          ...inv.auditLog,
          {
            id: `aud_${Date.now().toString(36)}`,
            timestamp: now,
            actorName,
            actorRole: currentRole || 'Accounts',
            action: 'APPROVED',
            summary: `Approved invoice ${inv.invoiceNo} for issue.`,
          },
        ],
        updatedAt: now,
        updatedBy: actorName,
      };
      const updated = await saveMonthlyInvoiceRecord(next);
      setInvoices(updated);
      setPreviewDrafts(prev => prev.filter(p => p.id !== inv.id));
      setSelectedInvoiceId(next.id);
      flash('success', `Approved invoice ${next.invoiceNo}.`);
    } catch (err: any) {
      flash('error', err?.message || 'Failed approving invoice.');
    } finally {
      setBusy(false);
    }
  };

  const handleIssueInvoice = async (inv: MonthlyInvoiceRecord) => {
    if (inv.exceptions.length > 0) {
      flash('error', `Cannot issue ${inv.invoiceNo}: ${inv.exceptions.length} missing billing rate exception(s).`);
      return;
    }
    if (inv.lines.length === 0) {
      flash('error', 'Cannot issue an invoice with zero billable lines.');
      return;
    }
    const client = clients.find(c => c.id === inv.clientId);
    if (!client) {
      flash('error', 'Client record not found in register.');
      return;
    }

    // Strict duplicate-invoice check: never allow issuing a second invoice for the same Client + Period (+ Site)
    const dupInv = findDuplicateIssuedInvoice({
      clientId: inv.clientId,
      siteId: inv.siteFilterId,
      periodKey: inv.periodKey,
      existingInvoices: invoices,
      excludeInvoiceId: inv.id,
    });
    if (dupInv) {
      flash(
        'error',
        `Duplicate invoice blocked: ${dupInv.invoiceNo} is already ${dupInv.status} for ${inv.clientName} (${inv.periodKey}).`
      );
      return;
    }

    // Double-invoicing check against latest loaded timesheets before posting to AR
    const tsById = new Map(timesheets.map(t => [t.id, t]));
    for (const invLine of inv.lines || []) {
      for (const ref of invLine.sourceRefs || []) {
        const ts = tsById.get(ref.timesheetId);
        const tsLine = ts?.lines?.find(l => l.id === ref.lineId);
        if (tsLine?.invoicedInvoiceId && tsLine.invoicedInvoiceId !== inv.id) {
          flash(
            'error',
            `Cannot issue ${inv.invoiceNo}: ${ref.date} (${invLine.employeeName}) is already billed on ${tsLine.invoicedInvoiceNo || tsLine.invoicedInvoiceId}. Regenerate the draft.`
          );
          return;
        }
      }
    }

    // Double-billing guard for Other Charges
    for (const ocLine of inv.otherChargeLines || []) {
      const oc = otherCharges.find(x => x.id === ocLine.otherChargeId);
      if (oc) {
        const dup = isOtherChargeAlreadyBilled(oc, inv.periodKey, invoices, inv.id);
        if (dup.billed) {
          flash(
            'error',
            `Cannot issue ${inv.invoiceNo}: Other Charge "${ocLine.description}" is already billed on ${dup.invoiceNo} for ${inv.periodKey}.`
          );
          return;
        }
      }
    }

    setBusy(true);
    try {
      // 1. Post to Accounts Receivable
      let arMeta: {
        arInvoiceId?: string;
        arInvoiceDocNo?: string;
        arJournalId?: string;
        accCustomerId?: string;
      } = {};
      try {
        const { arInvoice, customer } = await postMonthlyInvoiceToAr({
          invoice: inv,
          client,
          actor,
        });
        arMeta = {
          arInvoiceId: arInvoice.id,
          arInvoiceDocNo: arInvoice.docNo,
          arJournalId: arInvoice.journalId,
          accCustomerId: customer.id,
        };
      } catch (arErr: any) {
        flash('error', `AR posting failed: ${arErr?.message || 'Check Accounting setup & open period.'}`);
        setBusy(false);
        return;
      }

      // 2. Persist any live-attendance timesheet docs that aren't saved yet, then lock all included lines
      const refTsIds = new Set<string>();
      for (const l of inv.lines || []) {
        for (const r of l.sourceRefs || []) {
          if (r.timesheetId) refTsIds.add(r.timesheetId);
        }
      }
      const savedTsIds = new Set(timesheets.map(t => t.id));
      const unsavedLiveSheets = liveMergedTimesheets.timesheets.filter(
        ts => refTsIds.has(ts.id) && !savedTsIds.has(ts.id)
      );
      if (unsavedLiveSheets.length > 0) {
        await saveTimesheetRecordsBatch(unsavedLiveSheets);
      }
      await lockTimesheetLinesForInvoice(inv);
      await lockOtherChargesForInvoice(inv);

      // 3. Persist issued invoice
      const now = new Date().toISOString();
      const issued: MonthlyInvoiceRecord = {
        ...inv,
        ...arMeta,
        status: 'Issued',
        auditLog: [
          ...inv.auditLog,
          {
            id: `aud_${Date.now().toString(36)}`,
            timestamp: now,
            actorName,
            actorRole: currentRole || 'Accounts',
            action: 'ISSUED',
            summary: `Issued ${inv.invoiceNo} — locked ${inv.lines.length} line(s) and posted AR ${arMeta.arInvoiceDocNo || ''}.`,
          },
        ],
        updatedAt: now,
        updatedBy: actorName,
      };
      const updated = await saveMonthlyInvoiceRecord(issued);
      setInvoices(updated);
      setPreviewDrafts(prev => prev.filter(p => p.id !== inv.id));
      await reloadAll();
      flash('success', `Issued ${issued.invoiceNo} (AR ${issued.arInvoiceDocNo || ''}) & locked timesheet lines.`);
    } catch (err: any) {
      flash('error', err?.message || 'Failed issuing invoice.');
    } finally {
      setBusy(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalInv) return;
    const pay = roundMoney2(Number(paymentAmount) || 0);
    if (pay <= 0) {
      flash('error', 'Enter a positive payment amount.');
      return;
    }
    setBusy(true);
    try {
      const nextPaid = roundMoney2(paymentModalInv.amountPaidQAR + pay);
      const totals = recalculateInvoiceTotals({
        lines: paymentModalInv.lines,
        otherChargeLines: paymentModalInv.otherChargeLines,
        manualAdjustments: paymentModalInv.manualAdjustments,
        retentionPercent: paymentModalInv.retentionPercent,
        retentionDeductionQAR: paymentModalInv.retentionDeductionQAR,
        advanceDeductionQAR: paymentModalInv.advanceDeductionQAR,
        amountPaidQAR: nextPaid,
        creditedAmountQAR: paymentModalInv.creditedAmountQAR,
      });
      const now = new Date().toISOString();
      const status = totals.balanceDueQAR <= 0.01 ? 'Paid' : 'Partially Paid';
      const updatedInv: MonthlyInvoiceRecord = {
        ...paymentModalInv,
        amountPaidQAR: nextPaid,
        balanceDueQAR: totals.balanceDueQAR,
        status,
        auditLog: [
          ...paymentModalInv.auditLog,
          {
            id: `aud_${Date.now().toString(36)}`,
            timestamp: now,
            actorName,
            actorRole: currentRole || 'Accounts',
            action: 'PAYMENT_RECORDED',
            summary: `Recorded payment of QAR ${fmt(pay)}. Balance due: QAR ${fmt(totals.balanceDueQAR)}.`,
          },
        ],
        updatedAt: now,
        updatedBy: actorName,
      };
      const updated = await saveMonthlyInvoiceRecord(updatedInv);
      setInvoices(updated);
      setPaymentModalInv(null);
      setPaymentAmount('');
      flash('success', `Recorded QAR ${fmt(pay)} payment on ${updatedInv.invoiceNo} (${status}).`);
    } catch (err: any) {
      flash('error', err?.message || 'Not synced — payment was not saved.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelModalInv || !cancelReason.trim()) {
      flash('error', 'Cancellation reason is required.');
      return;
    }
    setBusy(true);
    try {
      // 1. Reverse AR journal if posted
      if (cancelModalInv.arJournalId) {
        await reverseMonthlyInvoiceInAr({
          invoice: cancelModalInv,
          reason: cancelReason.trim(),
          actor,
        });
      }
      // 2. Release timesheet lines & other charges so they can be re-billed
      await releaseTimesheetLinesForInvoice(cancelModalInv);
      await releaseOtherChargesForInvoice(cancelModalInv);

      const now = new Date().toISOString();
      const cancelled: MonthlyInvoiceRecord = {
        ...cancelModalInv,
        status: 'Cancelled',
        auditLog: [
          ...cancelModalInv.auditLog,
          {
            id: `aud_${Date.now().toString(36)}`,
            timestamp: now,
            actorName,
            actorRole: currentRole || 'Accounts',
            action: 'CANCELLED',
            summary: `Cancelled ${cancelModalInv.invoiceNo}: ${cancelReason.trim()}. AR reversed & timesheets released.`,
          },
        ],
        updatedAt: now,
        updatedBy: actorName,
      };
      const updated = await saveMonthlyInvoiceRecord(cancelled);
      setInvoices(updated);
      setCancelModalInv(null);
      setCancelReason('');
      await reloadAll();
      flash('success', `Cancelled ${cancelled.invoiceNo}, reversed AR journal, and released timesheet lines.`);
    } catch (err: any) {
      flash('error', err?.message || 'Failed cancelling invoice.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCreditNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cnModalInv) return;
    const amt = roundMoney2(Number(cnAmount) || 0);
    if (amt <= 0 || amt > cnModalInv.balanceDueQAR + 0.01) {
      flash('error', `Credit amount must be between QAR 0.01 and ${fmt(cnModalInv.balanceDueQAR)}.`);
      return;
    }
    if (!cnReason.trim()) {
      flash('error', 'Credit note reason is required.');
      return;
    }
    const client = clients.find(c => c.id === cnModalInv.clientId);
    if (!client) {
      flash('error', 'Client record not found.');
      return;
    }

    setBusy(true);
    try {
      const creditNoteNo = generateNextCreditNoteNumber(creditNotes, cnModalInv.periodKey);
      const draftCn: MonthlyInvoiceCreditNoteRecord = {
        id: `mcn_${creditNoteNo.replace(/[^a-zA-Z0-9_-]/g, '_')}`,
        creditNoteNo,
        invoiceId: cnModalInv.id,
        invoiceNo: cnModalInv.invoiceNo,
        clientId: cnModalInv.clientId,
        clientName: cnModalInv.clientName,
        creditDate: new Date().toISOString().slice(0, 10),
        amountQAR: amt,
        reason: cnReason.trim(),
        createdAt: new Date().toISOString(),
        createdBy: actorName,
      };

      const { arCreditNote } = await postMonthlyInvoiceCreditNoteToAr({
        creditNote: draftCn,
        invoice: cnModalInv,
        client,
        actor,
      });

      const savedCn: MonthlyInvoiceCreditNoteRecord = {
        ...draftCn,
        arCreditNoteId: arCreditNote.id,
        arCreditNoteDocNo: arCreditNote.docNo,
        arJournalId: arCreditNote.journalId,
      };
      const nextCns = await saveMonthlyInvoiceCreditNoteRecord(savedCn);
      setCreditNotes(nextCns);

      const nextCredited = roundMoney2(cnModalInv.creditedAmountQAR + amt);
      const totals = recalculateInvoiceTotals({
        lines: cnModalInv.lines,
        manualAdjustments: cnModalInv.manualAdjustments,
        retentionPercent: cnModalInv.retentionPercent,
        retentionDeductionQAR: cnModalInv.retentionDeductionQAR,
        advanceDeductionQAR: cnModalInv.advanceDeductionQAR,
        amountPaidQAR: cnModalInv.amountPaidQAR,
        creditedAmountQAR: nextCredited,
      });
      const updatedInv: MonthlyInvoiceRecord = {
        ...cnModalInv,
        creditedAmountQAR: nextCredited,
        balanceDueQAR: totals.balanceDueQAR,
        status: totals.balanceDueQAR <= 0.01 ? 'Paid' : cnModalInv.status,
        auditLog: [
          ...cnModalInv.auditLog,
          {
            id: `aud_${Date.now().toString(36)}`,
            timestamp: new Date().toISOString(),
            actorName,
            actorRole: currentRole || 'Accounts',
            action: 'CREDIT_NOTE_ISSUED',
            summary: `Issued Credit Note ${creditNoteNo} for QAR ${fmt(amt)}: ${cnReason.trim()}`,
          },
        ],
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      };
      const nextInvs = await saveMonthlyInvoiceRecord(updatedInv);
      setInvoices(nextInvs);
      setCnModalInv(null);
      setCnAmount('');
      setCnReason('');
      flash('success', `Issued Credit Note ${creditNoteNo} (AR ${arCreditNote.docNo}).`);
    } catch (err: any) {
      flash('error', err?.message || 'Failed issuing credit note.');
    } finally {
      setBusy(false);
    }
  };

  const handlePrintSingle = async (inv: MonthlyInvoiceRecord) => {
    const ok = printMonthlyInvoicePDF(inv, company, {
      onError: async (err: any) => {
        flash('error', `Browser print blocked (${err?.message || 'error'}). Downloading PDF instead...`);
        try {
          const name = await downloadMonthlyInvoicePdf(inv, company);
          flash('success', `Downloaded ${name} as fallback.`);
        } catch (pdfErr: any) {
          flash('error', pdfErr?.message || 'Print and PDF fallback both failed.');
        }
      },
    });
    if (!ok) {
      flash('error', 'Print preview could not open. Use Download PDF to print directly.');
    } else {
      flash('success', `Opening print dialog for ${inv.invoiceNo}...`);
    }
  };

  const handlePrintBatch = async (chosen: MonthlyInvoiceRecord[]) => {
    if (!chosen.length) {
      flash('error', 'Select at least one invoice to print.');
      return;
    }
    const ok = printBatchMonthlyInvoicesPDF(chosen, company, {
      onError: (err: any) => {
        flash('error', `Batch print blocked (${err?.message || 'error'}). Use Download PDFs instead.`);
      },
    });
    if (!ok) {
      flash('error', 'Batch print could not open. Try downloading PDFs instead.');
    } else {
      flash('success', `Opening print dialog for ${chosen.length} invoice(s)...`);
    }
  };

  const dashboardMetrics = useMemo(
    () =>
      computeInvoiceDashboardMetrics({
        invoices,
        timesheets: syncedTimesheets,
        employees: liveDirectoryEmployees,
        periodKey: dashPeriodKey || undefined,
      }),
    [invoices, syncedTimesheets, liveDirectoryEmployees, dashPeriodKey]
  );

  const trackerMap = useMemo(() => {
    const map = new Map<string, InvoiceTrackerEntryRecord>();
    for (const t of trackerEntries) {
      if (t.invoiceId) map.set(t.invoiceId, t);
    }
    return map;
  }, [trackerEntries]);

  const trackerSummary = useMemo(
    () =>
      computeInvoiceTrackerSummary({
        invoices,
        todayISO: getQatarTodayISO(),
        periodKey: dashPeriodKey || undefined,
        clientId: trackerClientFilter || undefined,
        dueSoonDays: 7,
      }),
    [invoices, dashPeriodKey, trackerClientFilter]
  );

  const filteredTrackerItems = useMemo(() => {
    const q = trackerSearch.trim().toLowerCase();
    return trackerSummary.items.filter(item => {
      if (trackerAlertFilter === 'overdue' && !item.isOverdue) return false;
      if (trackerAlertFilter === 'due_soon' && !item.isDueSoon) return false;
      if (trackerAlertFilter === 'open' && (item.alertState === 'paid' || item.alertState === 'cancelled' || item.alertState === 'draft')) return false;
      if (trackerAlertFilter === 'paid' && item.alertState !== 'paid') return false;
      if (trackerAlertFilter === 'draft' && item.alertState !== 'draft') return false;
      if (trackerAlertFilter === 'cancelled' && item.alertState !== 'cancelled') return false;
      if (q) {
        const hay = `${item.invoice.invoiceNo} ${item.invoice.clientName} ${item.invoice.projectName || ''} ${item.invoice.siteFilterName || ''} ${item.invoice.periodLabel || ''} ${item.invoice.status}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [trackerSummary.items, trackerAlertFilter, trackerSearch]);

  const registerInvoices = useMemo(
    () =>
      invoices
        .filter(i => regStatusFilter === 'All' || i.status === regStatusFilter)
        .sort((a, b) => b.invoiceNo.localeCompare(a.invoiceNo)),
    [invoices, regStatusFilter]
  );

  if (!canSeeFinance) {
    return (
      <div className="p-10 text-center bg-slate-900/70 border border-slate-800 rounded-2xl space-y-3">
        <Lock className="w-8 h-8 mx-auto text-amber-400" />
        <h2 className="text-lg font-bold text-white">Restricted Financial Module</h2>
        <p className="text-xs text-slate-400 max-w-md mx-auto">
          Monthly client invoicing, billing rates, and margin dashboards are restricted to roles with finance or salary permissions.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <Receipt className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-white">Monthly Invoice</h1>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                  syncState.status === 'unsynced'
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                    : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                }`}
              >
                {syncState.status === 'unsynced' ? 'Not synced' : 'Live synced'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Select period &amp; client to prepare invoices directly from Attendance &amp; Clock hours (QAR, no VAT). Issued invoices cannot be duplicated.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {tsHasMore && (
            <button
              type="button"
              onClick={() => tsLoadMoreRef.current()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold cursor-pointer"
            >
              Load More Timesheets
            </button>
          )}
          {invHasMore && (
            <button
              type="button"
              onClick={() => invLoadMoreRef.current()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold cursor-pointer"
            >
              Load More Invoices
            </button>
          )}
          <button
            type="button"
            onClick={reloadAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-xs font-medium border ${
            banner.kind === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
          }`}
        >
          {banner.kind === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-800 pb-2 overflow-x-auto">
        {(
          [
            { id: 'generate', label: 'Generate & Preview', icon: Plus },
            { id: 'register', label: `Invoices Register (${invoices.length})`, icon: FileText },
            { id: 'credit-notes', label: `Credit Notes (${creditNotes.length})`, icon: CreditCard },
            { id: 'dashboard', label: 'Tracker & Dashboard', icon: BarChart3 },
          ] as const
        ).map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                activeTab === t.id
                  ? 'bg-amber-500 text-slate-950'
                  : 'bg-slate-900/70 text-slate-300 hover:bg-slate-800 border border-slate-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: GENERATE & PREVIEW */}
      {activeTab === 'generate' && (
        <div className="space-y-4">
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end text-xs">
            <label className="space-y-1">
              <span className="text-slate-400">Month</span>
              <input
                type="month"
                value={periodMonth}
                onChange={e => handleMonthChange(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">From Date</span>
              <input
                type="date"
                value={periodStart}
                onChange={e => setPeriodStart(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">To Date</span>
              <input
                type="date"
                value={periodEnd}
                onChange={e => setPeriodEnd(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Client / Contractor</span>
              <select
                value={filterClientId}
                onChange={e => {
                  setFilterClientId(e.target.value);
                  setFilterSiteId('');
                }}
                className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
              >
                <option value="">All Clients</option>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Site</span>
              <select
                value={filterSiteId}
                onChange={e => setFilterSiteId(e.target.value)}
                className="w-full px-2.5 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
              >
                <option value="">All Sites</option>
                {filteredSiteOptions.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.code} — {s.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-slate-400">Invoice Date</span>
              <div className="flex gap-1.5">
                <input
                  type="date"
                  value={invoiceDate}
                  onChange={e => setInvoiceDate(e.target.value)}
                  className="flex-1 min-w-0 px-2 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
                />
                <button
                  type="button"
                  onClick={handleGenerate}
                  className="px-3 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold whitespace-nowrap cursor-pointer"
                >
                  Build
                </button>
              </div>
            </div>
          </div>

          {/* Live Source Mode Toggle: Prepare anytime from Attendance & Clock vs Approved Only */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900/60 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-slate-400 font-medium">Data Source:</span>
              <button
                type="button"
                onClick={() => setInvoiceSourceMode('live_attendance')}
                className={`px-2.5 py-1 rounded-lg font-semibold border transition cursor-pointer ${
                  invoiceSourceMode === 'live_attendance'
                    ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                Live Attendance &amp; Timesheets (Prepare Anytime)
              </button>
              <button
                type="button"
                onClick={() => setInvoiceSourceMode('approved_only')}
                className={`px-2.5 py-1 rounded-lg font-semibold border transition cursor-pointer ${
                  invoiceSourceMode === 'approved_only'
                    ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-200'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                Client-Approved Timesheets Only
              </button>
            </div>
            <span className="text-[11px] text-slate-400">
              {invoiceSourceMode === 'live_attendance'
                ? `Auto-linked to Attendance & Clock (${liveMergedTimesheets.timesheets.length} sheet(s) live)`
                : 'Strict billing gate: only client-approved lines included'}
            </span>
          </div>

          {duplicateIssuedForSelection ? (
            <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 flex items-center gap-2.5 text-xs text-rose-200">
              <Lock className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                Duplicate invoice blocked: <strong>{duplicateIssuedForSelection.invoiceNo}</strong> is already{' '}
                <strong>{duplicateIssuedForSelection.status}</strong> for{' '}
                <strong>{duplicateIssuedForSelection.clientName}</strong> ({periodMonth}). Open it in{' '}
                <strong>Invoices Register</strong>.
              </span>
            </div>
          ) : liveSelectionSummary.employeeCount > 0 ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-200">
              <span>
                Ready to prepare: <strong>{liveSelectionSummary.draftCount}</strong> invoice draft(s) •{' '}
                <strong>{liveSelectionSummary.employeeCount}</strong> registered employee(s)
                {filterClientId ? ` (${directoryCountForClient} in Employee Directory for ${clients.find(c => c.id === filterClientId)?.name || 'selected client'})` : ''} •{' '}
                <strong>{liveSelectionSummary.totalHours.toFixed(2)}h</strong> from{' '}
                {invoiceSourceMode === 'live_attendance' ? 'Attendance & Clock' : 'approved timesheets'}.
              </span>
              {liveSelectionSummary.exceptionCount > 0 && (
                <span className="text-amber-300 font-semibold">
                  {liveSelectionSummary.exceptionCount} missing rate(s) need attention before issuing
                </span>
              )}
            </div>
          ) : null}

          {orphanTimesheets.length > 0 && (
            <div className="rounded-xl border border-rose-500/35 bg-rose-950/20 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-200">
              <span>
                <strong>{orphanTimesheets.length}</strong> old timesheet(s) belong to deleted employees (permanently excluded from invoicing).
              </span>
              {canDeleteOrphanSheets && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleCleanupOrphanTimesheets}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white font-bold cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete Orphan Sheets
                </button>
              )}
            </div>
          )}

          {staleOpenAssignments.length > 0 && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
              <span>
                <strong>{staleOpenAssignments.length}</strong> outdated open assignment(s) disagree with Employee Directory (automatically ignored during invoicing).
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={handleCleanupStaleAssignments}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-bold cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Sync Assignments
              </button>
            </div>
          )}

          {draftHourDiffs.length > 0 && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-amber-200">
                <strong>{draftHourDiffs.length} saved Draft invoice(s)</strong> changed because live {invoiceSourceMode === 'live_attendance' ? 'Attendance & Timesheet' : 'approved'} hours updated (issued/paid invoices remain untouched).
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleRefreshChangedDrafts}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-bold cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh Drafts
              </button>
            </div>
          )}

          {pendingTimesheetsCount > 0 && filterClientId && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-emerald-200">
                <strong>{pendingTimesheetsCount}</strong> timesheet(s) in <strong>Sent to Client</strong> status for this client.
                <span className="text-emerald-300/80 ml-1">Upload the signed batch copy to approve &amp; invoice immediately.</span>
              </div>
              {canQuickApproveSheets && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowBulkApproveModal(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white font-bold cursor-pointer whitespace-nowrap"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Bulk Approve Client ({pendingTimesheetsCount})
                </button>
              )}
            </div>
          )}

          <ClientApprovalModal
            isOpen={showBulkApproveModal}
            mode="bulk"
            clientId={filterClientId}
            clientName={clients.find(c => c.id === filterClientId)?.name || 'Selected Client'}
            siteName={filterSiteId ? sites.find(s => s.id === filterSiteId)?.name : undefined}
            employeeCount={pendingTimesheetsCount}
            actorName={actorName}
            onClose={() => setShowBulkApproveModal(false)}
            onConfirm={handleConfirmBulkClientApproval}
          />

          {previewDrafts.length > 0 && (
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs text-slate-400">Generated drafts:</span>
              {previewDrafts.map(d => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setSelectedInvoiceId(d.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    selectedInvoiceId === d.id
                      ? 'bg-amber-500/20 border-amber-500 text-amber-300'
                      : 'bg-slate-900 border-slate-800 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {d.invoiceNo} — {d.clientName}
                  {(d.projectName || d.siteFilterName) ? ` / ${d.projectName || d.siteFilterName}` : ''}
                  {d.exceptions.length > 0 ? ` (${d.exceptions.length} exc)` : ''}
                </button>
              ))}
            </div>
          )}

          {activeInvoice ? (
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-5">
              {/* Invoice Header Bar */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-lg font-bold text-white font-mono">{activeInvoice.invoiceNo}</h2>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${
                        STATUS_STYLES[activeInvoice.status] || STATUS_STYLES.Draft
                      }`}
                    >
                      {activeInvoice.status}
                    </span>
                    {isPreviewOnly && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-violet-500/20 text-violet-300 border border-violet-500/30">
                        Unsaved Preview
                      </span>
                    )}
                    {activeRecon && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                          activeRecon.isReconciled
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                        }`}
                        title={`Manpower items: QAR ${fmt(activeRecon.manpowerItemTotalQAR)} vs Annexure: QAR ${fmt(activeRecon.annexureLineTotalQAR)}`}
                      >
                        {activeRecon.isReconciled ? 'Annexure Reconciled' : `Diff: QAR ${fmt(activeRecon.diffQAR)}`}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-1">
                    {activeInvoice.clientName}
                    {activeInvoice.projectName || activeInvoice.siteFilterName ? ` • ${activeInvoice.projectName || activeInvoice.siteFilterName}` : ''}
                    {activeInvoice.projectCode ? ` (${activeInvoice.projectCode})` : ''}
                    {' • '}{activeInvoice.periodLabel} • Date: {activeInvoice.invoiceDate} • Due: {activeInvoice.dueDate} ({activeInvoice.paymentTermsDays}d)
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handlePrintSingle(activeInvoice)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-amber-400" />
                    Print
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      try {
                        const name = await downloadMonthlyInvoicePdf(activeInvoice, company);
                        flash('success', `Downloaded ${name}.`);
                      } catch (err: any) {
                        flash('error', err?.message || 'PDF generation failed.');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/30 text-sky-200 text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => exportMonthlyInvoiceExcel(activeInvoice, company)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 text-xs font-semibold cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    Excel (Formulas)
                  </button>
                  {isEditable && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSaveDraft(activeInvoice)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      Save Draft
                    </button>
                  )}
                  {!isPreviewOnly && activeInvoice.status === 'Draft' && (
                    <button
                      type="button"
                      disabled={busy || activeInvoice.exceptions.length > 0}
                      onClick={() => handleApproveInvoice(activeInvoice)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve
                    </button>
                  )}
                  {(activeInvoice.status === 'Approved' || (!isPreviewOnly && activeInvoice.status === 'Draft')) && (
                    <button
                      type="button"
                      disabled={busy || activeInvoice.exceptions.length > 0}
                      onClick={() => handleIssueInvoice(activeInvoice)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Issue &amp; Post to AR
                    </button>
                  )}
                </div>
              </div>

              {/* Missing Rate Exceptions Block (grouped cleanly by employee + designation + site) */}
              {activeInvoice.exceptions.length > 0 && (() => {
                const grouped = new Map<string, {
                  empNo: string;
                  employeeName: string;
                  billingDesignation: string;
                  siteName: string;
                  firstDate: string;
                  lastDate: string;
                  count: number;
                  sampleMessage: string;
                }>();
                for (const ex of activeInvoice.exceptions) {
                  const key = `${ex.employeeId}|${ex.billingDesignation}|${ex.siteName}|${ex.message.replace(/\b\d{4}-\d{2}-\d{2}\b/g, 'DATE')}`;
                  const prev = grouped.get(key);
                  if (prev) {
                    prev.count += 1;
                    if (ex.date < prev.firstDate) prev.firstDate = ex.date;
                    if (ex.date > prev.lastDate) prev.lastDate = ex.date;
                  } else {
                    grouped.set(key, {
                      empNo: ex.empNo,
                      employeeName: ex.employeeName,
                      billingDesignation: ex.billingDesignation,
                      siteName: ex.siteName,
                      firstDate: ex.date,
                      lastDate: ex.date,
                      count: 1,
                      sampleMessage: ex.message,
                    });
                  }
                }
                const groupedList = Array.from(grouped.values());
                return (
                  <div className="p-3.5 rounded-xl bg-rose-950/30 border border-rose-500/40 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-rose-300">
                      <span className="inline-flex items-center gap-2">
                        <AlertCircle className="w-4 h-4" />
                        Missing Approved Billing Rates ({groupedList.length} item{groupedList.length === 1 ? '' : 's'}, {activeInvoice.exceptions.length} day{activeInvoice.exceptions.length === 1 ? '' : 's'}) — Issuing Blocked
                      </span>
                      <span className="text-[11px] font-normal text-rose-200/80">
                        Add or extend effective dates in Client Register &rarr; Approved Designation Rates.
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-[11px] text-rose-200">
                      {groupedList.slice(0, 12).map((g, i) => (
                        <div key={i} className="bg-slate-950/60 px-2.5 py-1.5 rounded border border-rose-500/20">
                          <strong>{g.empNo} {g.employeeName}:</strong>{' '}
                          {g.count > 1
                            ? `${g.sampleMessage.replace(/\bon \d{4}-\d{2}-\d{2}\.?/i, `(${g.firstDate} to ${g.lastDate}, ${g.count} days).`)}`
                            : g.sampleMessage}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Editable PO / Retention / Advance row */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-400">Client PO / Reference</span>
                  <input
                    disabled={!isEditable}
                    value={activeInvoice.clientPoRef || ''}
                    onChange={e => mutateActiveDraft(inv => ({ ...inv, clientPoRef: e.target.value }))}
                    placeholder="LPO / Ref No"
                    className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-white disabled:opacity-60"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Retention % (optional)</span>
                  <input
                    disabled={!isEditable}
                    type="number"
                    step="0.01"
                    min={0}
                    max={100}
                    value={activeInvoice.retentionPercent ?? 0}
                    onChange={e => {
                      const pct = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                      mutateActiveDraft(inv => {
                        const totals = recalculateInvoiceTotals({
                          lines: inv.lines,
                          otherChargeLines: inv.otherChargeLines,
                          manualAdjustments: inv.manualAdjustments,
                          retentionPercent: pct,
                          advanceDeductionQAR: inv.advanceDeductionQAR,
                          amountPaidQAR: inv.amountPaidQAR,
                          creditedAmountQAR: inv.creditedAmountQAR,
                        });
                        return { ...inv, retentionPercent: pct, ...totals };
                      });
                    }}
                    className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-white font-mono disabled:opacity-60"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Advance Deduction (QAR)</span>
                  <input
                    disabled={!isEditable}
                    type="number"
                    step="0.01"
                    min={0}
                    value={activeInvoice.advanceDeductionQAR ?? 0}
                    onChange={e => {
                      const adv = Math.max(0, Number(e.target.value) || 0);
                      mutateActiveDraft(inv => {
                        const totals = recalculateInvoiceTotals({
                          lines: inv.lines,
                          otherChargeLines: inv.otherChargeLines,
                          manualAdjustments: inv.manualAdjustments,
                          retentionPercent: inv.retentionPercent,
                          retentionDeductionQAR: inv.retentionDeductionQAR,
                          advanceDeductionQAR: adv,
                          amountPaidQAR: inv.amountPaidQAR,
                          creditedAmountQAR: inv.creditedAmountQAR,
                        });
                        return { ...inv, advanceDeductionQAR: adv, ...totals };
                      });
                    }}
                    className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-white font-mono disabled:opacity-60"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-400">Invoice Notes</span>
                  <input
                    disabled={!isEditable}
                    value={activeInvoice.notes || ''}
                    onChange={e => mutateActiveDraft(inv => ({ ...inv, notes: e.target.value }))}
                    placeholder="Optional invoice notes"
                    className="w-full px-2.5 py-1.5 bg-slate-950 border border-slate-800 rounded text-white disabled:opacity-60"
                  />
                </label>
              </div>

              {/* Employee-wise Billing Table */}
              <div className="overflow-x-auto border border-slate-800 rounded-xl">
                <table className="w-full text-[11px] text-left">
                  <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2 px-2 text-center">S.No</th>
                      <th className="py-2 px-2">Emp ID</th>
                      <th className="py-2 px-2">Name</th>
                      <th className="py-2 px-2">QID</th>
                      <th className="py-2 px-2">Designation / Site</th>
                      <th className="py-2 px-2 text-right">Normal (h/r/QAR)</th>
                      <th className="py-2 px-2 text-right">Norm OT (h/r/QAR)</th>
                      {showNightOtColumn && <th className="py-2 px-2 text-right">Night OT (h/r/QAR)</th>}
                      <th className="py-2 px-2 text-right">Fri OT (h/r/QAR)</th>
                      <th className="py-2 px-2 text-right">Hol OT (h/r/QAR)</th>
                      <th className="py-2 px-2 text-right">Line Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono">
                    {activeInvoice.lines.map((l, idx) => (
                      <tr key={l.id} className="hover:bg-slate-800/30">
                        <td className="py-2 px-2 text-center text-slate-400">{idx + 1}</td>
                        <td className="py-2 px-2 text-amber-400">{l.empNo}</td>
                        <td className="py-2 px-2 text-white font-sans font-medium">{l.employeeName}</td>
                        <td className="py-2 px-2 text-slate-300">{l.qid || '—'}</td>
                        <td className="py-2 px-2 font-sans">
                          <div className="text-slate-100">
                            {l.billingDesignation}
                            {l.fatOption && (
                              <span className="ml-1.5 px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[9px] font-semibold">
                                {l.fatOption}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {l.siteName} • {l.rateRevisionLabel}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right">
                          <div className="text-white">{fmt(l.normalAmountQAR)}</div>
                          <div className="text-[9px] text-slate-400">
                            {l.normalHours.toFixed(2)}h × {l.normalRateQAR.toFixed(2)}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right">
                          <div className="text-white">{fmt(l.normalOtAmountQAR)}</div>
                          <div className="text-[9px] text-slate-400">
                            {l.normalOtHours.toFixed(2)}h × {l.normalOtRateQAR.toFixed(2)}
                          </div>
                        </td>
                        {showNightOtColumn && (
                          <td className="py-2 px-2 text-right">
                            <div className="text-white">{fmt(l.nightOtAmountQAR)}</div>
                            <div className="text-[9px] text-slate-400">
                              {l.nightOtHours.toFixed(2)}h × {l.nightOtRateQAR.toFixed(2)}
                            </div>
                          </td>
                        )}
                        <td className="py-2 px-2 text-right">
                          <div className="text-white">{fmt(l.fridayOtAmountQAR)}</div>
                          <div className="text-[9px] text-slate-400">
                            {l.fridayOtHours.toFixed(2)}h × {l.fridayOtRateQAR.toFixed(2)}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right">
                          <div className="text-white">{fmt(l.holidayOtAmountQAR)}</div>
                          <div className="text-[9px] text-slate-400">
                            {l.holidayOtHours.toFixed(2)}h × {l.holidayOtRateQAR.toFixed(2)}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right font-bold text-emerald-300">
                          {fmt(l.lineTotalQAR)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Site & Designation Subtotals */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="font-bold text-amber-300 uppercase text-[10px] tracking-wider">
                    Subtotals by Site
                  </div>
                  {activeInvoice.siteSubtotals.map(s => (
                    <div key={s.siteId} className="flex justify-between font-mono text-[11px]">
                      <span className="font-sans text-slate-200">{s.siteName} ({s.totalHours.toFixed(2)}h)</span>
                      <span className="text-white font-semibold">QAR {fmt(s.amountQAR)}</span>
                    </div>
                  ))}
                </div>
                <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3 space-y-2">
                  <div className="font-bold text-cyan-300 uppercase text-[10px] tracking-wider">
                    Subtotals by Billing Designation
                  </div>
                  {activeInvoice.designationSubtotals.map(d => (
                    <div key={d.billingDesignation} className="flex justify-between font-mono text-[11px]">
                      <span className="font-sans text-slate-200">
                        {d.billingDesignation} ({d.employeeCount} emp, {d.totalHours.toFixed(2)}h)
                      </span>
                      <span className="text-white font-semibold">QAR {fmt(d.amountQAR)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Attached Client/Project-Filtered Employee Timesheets */}
              {(() => {
                const attachedGroups = buildAttachedTimesheetGroups(activeInvoice);
                if (!attachedGroups.length) return null;
                const showNightAtt = attachedGroups.some(g => g.nightOtHours > 0);
                const totalAttHours = attachedGroups.reduce((s, g) => s + g.totalHours, 0);
                return (
                  <div className="bg-slate-950/60 border border-cyan-500/25 rounded-xl overflow-hidden text-xs">
                    <button
                      type="button"
                      onClick={() => setShowAttachedTimesheets(v => !v)}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 bg-slate-900/70 hover:bg-slate-900 transition cursor-pointer text-left"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {showAttachedTimesheets ? (
                          <ChevronDown className="w-4 h-4 text-cyan-400 shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-cyan-400 shrink-0" />
                        )}
                        <span className="font-bold text-cyan-300 uppercase text-[10px] tracking-wider">
                          Attached Employee Timesheets — {attachedGroups.length} employee(s) • {totalAttHours.toFixed(2)} hrs
                        </span>
                        <span className="text-[10px] text-slate-400 truncate">
                          (Strictly {activeInvoice.clientName}{activeInvoice.projectName || activeInvoice.siteFilterName ? ` / ${activeInvoice.projectName || activeInvoice.siteFilterName}` : ''} only — included in Print, PDF &amp; Excel)
                        </span>
                      </div>
                      <span className="text-[10px] text-cyan-300 font-semibold shrink-0">
                        {showAttachedTimesheets ? 'Hide' : 'Show'}
                      </span>
                    </button>
                    {showAttachedTimesheets && (
                      <div className="p-3 space-y-3 max-h-[420px] overflow-y-auto">
                        {attachedGroups.map(g => (
                          <div key={g.employeeId || g.empNo} className="border border-slate-800 rounded-lg overflow-hidden bg-slate-950/80">
                            <div className="px-3 py-1.5 bg-slate-900/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                              <div className="text-[11px]">
                                <span className="font-mono text-amber-400 font-bold mr-1.5">{g.empNo}</span>
                                <span className="text-white font-semibold">{g.employeeName}</span>
                                <span className="text-slate-400 ml-2">{g.billingDesignation}</span>
                                {g.qid && <span className="text-slate-500 font-mono ml-2">QID: {g.qid}</span>}
                              </div>
                              <div className="text-[10px] font-mono text-cyan-300 font-semibold">
                                {g.workedDays} day(s) • Total {g.totalHours.toFixed(2)} hrs
                              </div>
                            </div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-[10.5px] text-left">
                                <thead className="text-slate-400 border-b border-slate-800/80">
                                  <tr>
                                    <th className="py-1.5 px-2.5">Date</th>
                                    <th className="py-1.5 px-2">Day</th>
                                    <th className="py-1.5 px-2">Project / Site</th>
                                    <th className="py-1.5 px-2 text-right">Normal</th>
                                    <th className="py-1.5 px-2 text-right">Norm OT</th>
                                    {showNightAtt && <th className="py-1.5 px-2 text-right">Night OT</th>}
                                    <th className="py-1.5 px-2 text-right">Fri OT</th>
                                    <th className="py-1.5 px-2 text-right">Hol OT</th>
                                    <th className="py-1.5 px-2.5 text-right">Total Hrs</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-800/50 font-mono">
                                  {g.entries.map((e, i) => (
                                    <tr key={`${e.date}-${e.siteId}-${i}`} className="hover:bg-slate-900/50">
                                      <td className="py-1 px-2.5 text-slate-200 whitespace-nowrap">{e.date}</td>
                                      <td className="py-1 px-2 text-slate-400 font-sans">{e.dayLabel}</td>
                                      <td className="py-1 px-2 text-slate-300 font-sans">{e.siteName}</td>
                                      <td className="py-1 px-2 text-right text-slate-200">{e.normalHours.toFixed(2)}</td>
                                      <td className="py-1 px-2 text-right text-slate-300">{e.normalOtHours.toFixed(2)}</td>
                                      {showNightAtt && <td className="py-1 px-2 text-right text-slate-300">{e.nightOtHours.toFixed(2)}</td>}
                                      <td className="py-1 px-2 text-right text-slate-300">{e.fridayOtHours.toFixed(2)}</td>
                                      <td className="py-1 px-2 text-right text-slate-300">{e.holidayOtHours.toFixed(2)}</td>
                                      <td className="py-1 px-2.5 text-right text-emerald-300 font-bold">{e.totalHours.toFixed(2)}</td>
                                    </tr>
                                  ))}
                                </tbody>
                                <tfoot className="bg-slate-900/60 border-t border-slate-800 font-mono font-bold text-white">
                                  <tr>
                                    <td colSpan={3} className="py-1 px-2.5 text-right font-sans text-slate-300">Subtotal ({g.workedDays}d)</td>
                                    <td className="py-1 px-2 text-right">{g.normalHours.toFixed(2)}</td>
                                    <td className="py-1 px-2 text-right">{g.normalOtHours.toFixed(2)}</td>
                                    {showNightAtt && <td className="py-1 px-2 text-right">{g.nightOtHours.toFixed(2)}</td>}
                                    <td className="py-1 px-2 text-right">{g.fridayOtHours.toFixed(2)}</td>
                                    <td className="py-1 px-2 text-right">{g.holidayOtHours.toFixed(2)}</td>
                                    <td className="py-1 px-2.5 text-right text-emerald-300">{g.totalHours.toFixed(2)}</td>
                                  </tr>
                                </tfoot>
                              </table>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Other Charges (Equipment / Tool Rentals & Recharges) */}
              {(activeInvoice.otherChargeLines || []).length > 0 && (
                <div className="bg-slate-950/60 border border-amber-500/25 rounded-xl p-3.5 space-y-2 text-xs">
                  <div className="font-bold text-amber-300 uppercase text-[10px] tracking-wider">
                    Equipment / Tool Rentals &amp; Recharges ({activeInvoice.otherChargeLines!.length})
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px] text-left">
                      <thead className="text-slate-400 border-b border-slate-800">
                        <tr>
                          <th className="py-1.5 pr-2">Description</th>
                          <th className="py-1.5 pr-2 text-center">Unit</th>
                          <th className="py-1.5 pr-2 text-right">Qty</th>
                          <th className="py-1.5 pr-2 text-right">Unit Rate</th>
                          <th className="py-1.5 text-right">Amount (QAR)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 font-mono">
                        {activeInvoice.otherChargeLines!.map(oc => (
                          <tr key={oc.id}>
                            <td className="py-1.5 pr-2 font-sans text-slate-100">{oc.description}</td>
                            <td className="py-1.5 pr-2 text-center font-sans text-slate-300">{oc.unit}</td>
                            <td className="py-1.5 pr-2 text-right text-white">{oc.quantity}</td>
                            <td className="py-1.5 pr-2 text-right text-slate-200">{fmt(oc.unitRateQAR)}</td>
                            <td className="py-1.5 text-right font-bold text-emerald-300">{fmt(oc.amountQAR)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Manual Adjustments + Totals Summary (NO VAT) */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-3 text-xs">
                  <div className="font-bold text-slate-200">Manual Adjustment Lines</div>
                  {activeInvoice.manualAdjustments.length > 0 && (
                    <div className="space-y-1.5">
                      {activeInvoice.manualAdjustments.map(a => (
                        <div key={a.id} className="flex items-center justify-between bg-slate-900 px-3 py-1.5 rounded border border-slate-800">
                          <div>
                            <span className={`font-semibold mr-2 ${a.type === 'Deduction' ? 'text-rose-300' : 'text-emerald-300'}`}>
                              {a.type}
                            </span>
                            <span className="text-white">{a.description}</span>
                            {a.reason && <span className="text-slate-400 ml-2">({a.reason})</span>}
                          </div>
                          <div className="flex items-center gap-2 font-mono">
                            <span className={a.type === 'Deduction' ? 'text-rose-300' : 'text-emerald-300'}>
                              {a.type === 'Deduction' ? '-' : '+'}QAR {fmt(a.amountQAR)}
                            </span>
                            {isEditable && (
                              <button
                                type="button"
                                onClick={() => handleRemoveManualAdjustment(a.id)}
                                className="text-slate-400 hover:text-rose-300 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {isEditable && (
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                      <select
                        value={adjType}
                        onChange={e => setAdjType(e.target.value as 'Addition' | 'Deduction')}
                        className="px-2 py-1.5 bg-slate-900 border border-slate-700 rounded text-white"
                      >
                        <option value="Addition">Addition (+)</option>
                        <option value="Deduction">Deduction (-)</option>
                      </select>
                      <input
                        placeholder="Description"
                        value={adjDesc}
                        onChange={e => setAdjDesc(e.target.value)}
                        className="px-2 py-1.5 bg-slate-900 border border-slate-700 rounded text-white"
                      />
                      <input
                        placeholder="Reason"
                        value={adjReason}
                        onChange={e => setAdjReason(e.target.value)}
                        className="px-2 py-1.5 bg-slate-900 border border-slate-700 rounded text-white"
                      />
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        placeholder="Amount QAR"
                        value={adjAmount}
                        onChange={e => setAdjAmount(e.target.value)}
                        className="px-2 py-1.5 bg-slate-900 border border-slate-700 rounded text-white font-mono"
                      />
                      <button
                        type="button"
                        onClick={handleAddManualAdjustment}
                        className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold cursor-pointer"
                      >
                        Add Line
                      </button>
                    </div>
                  )}
                </div>

                <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2 text-xs font-mono">
                  <div className="flex justify-between text-slate-300">
                    <span className="font-sans">Subtotal (Timesheets)</span>
                    <span>QAR {fmt(activeInvoice.subtotalLinesQAR)}</span>
                  </div>
                  {(Number(activeInvoice.subtotalOtherChargesQAR) || 0) > 0 && (
                    <div className="flex justify-between text-slate-300">
                      <span className="font-sans">Equipment &amp; Other Charges</span>
                      <span>QAR {fmt(activeInvoice.subtotalOtherChargesQAR)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-slate-300">
                    <span className="font-sans">Manual Adjustments</span>
                    <span>QAR {fmt(activeInvoice.adjustmentsNetQAR)}</span>
                  </div>
                  <div className="flex justify-between text-white font-bold border-t border-slate-800 pt-2">
                    <span className="font-sans">Gross Total (No VAT)</span>
                    <span>QAR {fmt(activeInvoice.grossTotalQAR)}</span>
                  </div>
                  {activeInvoice.retentionDeductionQAR > 0 && (
                    <div className="flex justify-between text-rose-300">
                      <span className="font-sans">Less: Retention</span>
                      <span>-QAR {fmt(activeInvoice.retentionDeductionQAR)}</span>
                    </div>
                  )}
                  {activeInvoice.advanceDeductionQAR > 0 && (
                    <div className="flex justify-between text-rose-300">
                      <span className="font-sans">Less: Advance</span>
                      <span>-QAR {fmt(activeInvoice.advanceDeductionQAR)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-amber-300 font-bold text-sm border-t border-slate-800 pt-2">
                    <span className="font-sans">Net Receivable</span>
                    <span>QAR {fmt(activeInvoice.netReceivableQAR)}</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-10 text-center border border-dashed border-slate-800 rounded-2xl text-xs text-slate-400">
              Select a period and click <strong>Build</strong> to generate invoice drafts from approved, uninvoiced timesheet lines.
            </div>
          )}
        </div>
      )}

      {/* TAB 2: INVOICES REGISTER */}
      {activeTab === 'register' && (
        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <h2 className="text-sm font-bold text-white">Monthly Invoices Register</h2>
            <select
              value={regStatusFilter}
              onChange={e => setRegStatusFilter(e.target.value)}
              className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white"
            >
              <option value="All">All Statuses</option>
              {['Draft', 'Approved', 'Issued', 'Partially Paid', 'Paid', 'Cancelled'].map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          {exportProgress && (
            <div className="rounded-xl border border-sky-500/40 bg-sky-950/30 px-4 py-2.5 text-xs space-y-1.5">
              <div className="flex items-center justify-between text-sky-200">
                <span>{exportProgress.label}</span>
                <span className="font-mono font-bold">
                  {exportProgress.done}/{exportProgress.total}
                </span>
              </div>
              <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-sky-400 transition-all"
                  style={{
                    width: `${exportProgress.total > 0 ? Math.round((exportProgress.done / exportProgress.total) * 100) : 0}%`,
                  }}
                />
              </div>
            </div>
          )}

          {selectedRegisterIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/80 border border-amber-500/30 rounded-xl px-3.5 py-2.5 text-xs">
              <span className="text-amber-200 font-semibold">
                {selectedRegisterIds.length} invoice(s) selected
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    const chosen = registerInvoices.filter(i => selectedRegisterIds.includes(i.id));
                    handlePrintBatch(chosen);
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-amber-400" />
                  Print Batch
                </button>
                <button
                  type="button"
                  disabled={Boolean(exportProgress)}
                  onClick={async () => {
                    const chosen = registerInvoices.filter(i => selectedRegisterIds.includes(i.id));
                    try {
                      const file = await downloadBatchMonthlyInvoicesPdf(chosen, company, {
                        mode: 'combined',
                        onProgress: (done, total, label) => setExportProgress({ done, total, label }),
                      });
                      flash('success', `Downloaded combined PDF: ${file}`);
                    } catch (err: any) {
                      flash('error', err?.message || 'Batch PDF failed.');
                    } finally {
                      setExportProgress(null);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-sky-600/20 hover:bg-sky-600/30 border border-sky-500/30 text-sky-200 font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  Combined PDF
                </button>
                <button
                  type="button"
                  disabled={Boolean(exportProgress)}
                  onClick={async () => {
                    const chosen = registerInvoices.filter(i => selectedRegisterIds.includes(i.id));
                    try {
                      const file = await downloadBatchMonthlyInvoicesPdf(chosen, company, {
                        mode: 'zip',
                        onProgress: (done, total, label) => setExportProgress({ done, total, label }),
                      });
                      flash('success', `Downloaded ZIP archive: ${file}`);
                    } catch (err: any) {
                      flash('error', err?.message || 'ZIP export failed.');
                    } finally {
                      setExportProgress(null);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/30 text-violet-200 font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Archive className="w-3.5 h-3.5" />
                  ZIP PDFs
                </button>
                <button
                  type="button"
                  disabled={Boolean(exportProgress)}
                  onClick={async () => {
                    const chosen = registerInvoices.filter(i => selectedRegisterIds.includes(i.id));
                    try {
                      const file = await exportBatchMonthlyInvoicesExcel(
                        chosen,
                        company,
                        (done, total, label) => setExportProgress({ done, total, label })
                      );
                      flash('success', `Downloaded batch Excel: ${file}`);
                    } catch (err: any) {
                      flash('error', err?.message || 'Batch Excel failed.');
                    } finally {
                      setExportProgress(null);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/30 text-emerald-200 font-semibold cursor-pointer disabled:opacity-50"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Batch Excel
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedRegisterIds([])}
                  className="px-2 py-1 text-slate-400 hover:text-white cursor-pointer"
                >
                  Clear
                </button>
              </div>
            </div>
          )}

          {registerInvoices.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
              No saved monthly invoices yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2 pr-2 w-7">
                      <input
                        type="checkbox"
                        checked={registerInvoices.length > 0 && registerInvoices.every(i => selectedRegisterIds.includes(i.id))}
                        onChange={e =>
                          setSelectedRegisterIds(e.target.checked ? registerInvoices.map(i => i.id) : [])
                        }
                        aria-label="Select all invoices"
                      />
                    </th>
                    <th className="py-2 pr-2">Invoice No</th>
                    <th className="py-2 pr-2">Client / Project</th>
                    <th className="py-2 pr-2">Period</th>
                    <th className="py-2 pr-2">Due Date</th>
                    <th className="py-2 pr-2 text-right">Net Receivable</th>
                    <th className="py-2 pr-2 text-right">Balance Due</th>
                    <th className="py-2 pr-2">Status</th>
                    <th className="py-2 pr-2">AR Ref</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {registerInvoices.map(inv => (
                    <tr key={inv.id} className="hover:bg-slate-800/30">
                      <td className="py-2.5 pr-2">
                        <input
                          type="checkbox"
                          checked={selectedRegisterIds.includes(inv.id)}
                          onChange={e =>
                            setSelectedRegisterIds(prev =>
                              e.target.checked ? [...prev, inv.id] : prev.filter(id => id !== inv.id)
                            )
                          }
                          aria-label={`Select invoice ${inv.invoiceNo}`}
                        />
                      </td>
                      <td className="py-2.5 pr-2 font-mono text-amber-400 font-semibold">{inv.invoiceNo}</td>
                      <td className="py-2.5 pr-2 text-white">
                        <div>{inv.clientName}</div>
                        {(inv.projectName || inv.siteFilterName) && (
                          <div className="text-[10px] text-slate-400">
                            {inv.projectName || inv.siteFilterName}
                            {inv.projectCode ? ` (${inv.projectCode})` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-2 text-slate-300">{inv.periodLabel}</td>
                      <td className="py-2.5 pr-2 text-slate-300">{inv.dueDate}</td>
                      <td className="py-2.5 pr-2 text-right font-mono text-white">{fmt(inv.netReceivableQAR)}</td>
                      <td className="py-2.5 pr-2 text-right font-mono text-emerald-300">{fmt(inv.balanceDueQAR)}</td>
                      <td className="py-2.5 pr-2">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded border uppercase ${STATUS_STYLES[inv.status] || STATUS_STYLES.Draft}`}>
                          {inv.status}
                        </span>
                      </td>
                      <td className="py-2.5 pr-2 font-mono text-[11px] text-slate-400">{inv.arInvoiceDocNo || '—'}</td>
                      <td className="py-2.5 text-right whitespace-nowrap space-x-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedInvoiceId(inv.id);
                            setActiveTab('generate');
                          }}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] cursor-pointer"
                        >
                          Open
                        </button>
                        <button
                          type="button"
                          onClick={() => handlePrintSingle(inv)}
                          className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 cursor-pointer"
                          title="Print"
                        >
                          <Printer className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const name = await downloadMonthlyInvoicePdf(inv, company);
                              flash('success', `Downloaded ${name}.`);
                            } catch (err: any) {
                              flash('error', err?.message || 'PDF download failed.');
                            }
                          }}
                          className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
                          title="Download PDF"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => exportMonthlyInvoiceExcel(inv, company)}
                          className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 cursor-pointer"
                          title="Export Excel (Formulas)"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                        </button>
                        {(inv.status === 'Issued' || inv.status === 'Partially Paid') && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setPaymentModalInv(inv);
                                setPaymentAmount(String(inv.balanceDueQAR));
                              }}
                              className="p-1.5 rounded bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 cursor-pointer"
                              title="Record Payment"
                            >
                              <DollarSign className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCnModalInv(inv);
                                setCnAmount('');
                                setCnReason('');
                              }}
                              className="p-1.5 rounded bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 cursor-pointer"
                              title="Issue Credit Note"
                            >
                              <CreditCard className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        {inv.status !== 'Cancelled' && inv.status !== 'Paid' && (
                          <button
                            type="button"
                            onClick={() => {
                              setCancelModalInv(inv);
                              setCancelReason('');
                            }}
                            className="p-1.5 rounded bg-rose-600/20 hover:bg-rose-600/30 text-rose-300 cursor-pointer"
                            title="Cancel Invoice"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CREDIT NOTES */}
      {activeTab === 'credit-notes' && (
        <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-white">Issued Credit Notes</h2>
          {creditNotes.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
              No credit notes issued yet. Open an Issued invoice in the Register to issue a correction credit note.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2 pr-2">Credit Note No</th>
                    <th className="py-2 pr-2">Linked Invoice</th>
                    <th className="py-2 pr-2">Client</th>
                    <th className="py-2 pr-2">Date</th>
                    <th className="py-2 pr-2">Reason</th>
                    <th className="py-2 pr-2 text-right">Amount (QAR)</th>
                    <th className="py-2">AR Ref</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {creditNotes.map(cn => (
                    <tr key={cn.id}>
                      <td className="py-2.5 pr-2 font-mono text-indigo-300 font-semibold">{cn.creditNoteNo}</td>
                      <td className="py-2.5 pr-2 font-mono text-amber-400">{cn.invoiceNo}</td>
                      <td className="py-2.5 pr-2 text-white">{cn.clientName}</td>
                      <td className="py-2.5 pr-2 text-slate-300">{cn.creditDate}</td>
                      <td className="py-2.5 pr-2 text-slate-300">{cn.reason}</td>
                      <td className="py-2.5 pr-2 text-right font-mono text-rose-300">{fmt(cn.amountQAR)}</td>
                      <td className="py-2 font-mono text-slate-400">{cn.arCreditNoteDocNo || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: INVOICE TRACKER & STATUS DASHBOARD (finance roles only) */}
      {activeTab === 'dashboard' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-amber-400" />
                Invoice Tracker &amp; Status Dashboard
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Live tracking of invoice issue dates, values, due dates, overdue alerts, ageing buckets &amp; collection status (Asia/Qatar: {trackerSummary.todayISO}).
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="month"
                value={dashPeriodKey}
                onChange={e => setDashPeriodKey(e.target.value)}
                className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white"
                title="Filter by month (leave blank for all periods)"
              />
              {dashPeriodKey && (
                <button
                  type="button"
                  onClick={() => setDashPeriodKey('')}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer"
                >
                  All Periods
                </button>
              )}
              <select
                value={trackerClientFilter}
                onChange={e => setTrackerClientFilter(e.target.value)}
                className="px-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white"
              >
                <option value="">All Clients</option>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.code ? `${c.code} — ${c.name}` : c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Overdue Alert Banner */}
          {trackerSummary.overdueCount > 0 && (
            <div className="p-4 rounded-2xl bg-rose-500/15 border border-rose-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-500/25 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-rose-300" />
                </div>
                <div>
                  <div className="text-sm font-bold text-rose-200">
                    Overdue Alert: {trackerSummary.overdueCount} invoice(s) past due date — QAR {fmt(trackerSummary.overdueAmountQAR)}
                  </div>
                  <div className="text-xs text-rose-200/80 mt-0.5">
                    Oldest overdue invoice is <strong>{trackerSummary.maxDaysOverdue} days</strong> past due. Follow up with clients or review in Legal Recovery / Management Dashboard.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTrackerAlertFilter(trackerAlertFilter === 'overdue' ? 'all' : 'overdue')}
                className="px-3.5 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white text-xs font-bold shrink-0 cursor-pointer"
              >
                {trackerAlertFilter === 'overdue' ? 'Show All Invoices' : 'View Overdue Only'}
              </button>
            </div>
          )}

          {/* Primary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800">
              <div className="text-[11px] text-slate-400">Total Invoiced (Issued+)</div>
              <div className="text-base font-bold font-mono text-white mt-1">QAR {fmt(trackerSummary.totalValueQAR)}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">{trackerSummary.totalCount - trackerSummary.draftCount - trackerSummary.cancelledCount} active inv.</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-900/70 border border-emerald-500/20">
              <div className="text-[11px] text-slate-400">Total Collected (Paid)</div>
              <div className="text-base font-bold font-mono text-emerald-300 mt-1">QAR {fmt(trackerSummary.totalPaidQAR)}</div>
              <div className="text-[10px] text-emerald-400/80 mt-0.5">{trackerSummary.paidCount} paid in full</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-900/70 border border-amber-500/20">
              <div className="text-[11px] text-slate-400">Balance Due / Open</div>
              <div className="text-base font-bold font-mono text-amber-300 mt-1">QAR {fmt(trackerSummary.totalBalanceDueQAR)}</div>
              <div className="text-[10px] text-slate-500 mt-0.5">Pending collection</div>
            </div>
            <div className={`p-3.5 rounded-xl border ${trackerSummary.overdueCount > 0 ? 'bg-rose-500/10 border-rose-500/40' : 'bg-slate-900/70 border-slate-800'}`}>
              <div className="text-[11px] text-rose-300 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3" /> Overdue Alert
              </div>
              <div className="text-base font-bold font-mono text-rose-300 mt-1">QAR {fmt(trackerSummary.overdueAmountQAR)}</div>
              <div className="text-[10px] text-rose-300/80 mt-0.5">{trackerSummary.overdueCount} invoice(s) overdue</div>
            </div>
            <div className={`p-3.5 rounded-xl border ${trackerSummary.dueSoonCount > 0 ? 'bg-orange-500/10 border-orange-500/30' : 'bg-slate-900/70 border-slate-800'}`}>
              <div className="text-[11px] text-orange-300 flex items-center gap-1">
                <Clock className="w-3 h-3" /> Due Soon (≤7d)
              </div>
              <div className="text-base font-bold font-mono text-orange-300 mt-1">QAR {fmt(trackerSummary.dueSoonAmountQAR)}</div>
              <div className="text-[10px] text-orange-300/80 mt-0.5">{trackerSummary.dueSoonCount} due within 7 days</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800">
              <div className="text-[11px] text-slate-400">Uninvoiced Approved Hrs</div>
              <div className="text-base font-bold font-mono text-cyan-300 mt-1">{dashboardMetrics.uninvoicedApprovedHours.toFixed(2)} hrs</div>
              <div className="text-[10px] text-slate-500 mt-0.5">{trackerSummary.draftCount} draft(s): QAR {fmt(trackerSummary.draftAmountQAR)}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800">
              <div className="text-[11px] text-slate-400">Gross Margin</div>
              <div className="text-base font-bold font-mono text-emerald-300 mt-1">QAR {fmt(dashboardMetrics.totalMarginQAR)}</div>
              <div className="text-[10px] text-emerald-400/80 mt-0.5">{dashboardMetrics.marginPercent.toFixed(1)}% vs hourly cost</div>
            </div>
          </div>

          {/* Ageing Buckets Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {[
              { label: 'Current (Not Due)', data: trackerSummary.ageing.current, cls: 'text-emerald-300 border-emerald-500/20' },
              { label: '1–30 Days Overdue', data: trackerSummary.ageing.d1_30, cls: 'text-amber-300 border-amber-500/25' },
              { label: '31–60 Days Overdue', data: trackerSummary.ageing.d31_60, cls: 'text-orange-300 border-orange-500/25' },
              { label: '61–90 Days Overdue', data: trackerSummary.ageing.d61_90, cls: 'text-rose-300 border-rose-500/30' },
              { label: '90+ Days Overdue', data: trackerSummary.ageing.d90Plus, cls: 'text-red-300 border-red-500/40 bg-red-500/5' },
            ].map(b => (
              <div key={b.label} className={`p-3 rounded-xl bg-slate-900/60 border ${b.cls}`}>
                <div className="text-[10px] text-slate-400 uppercase tracking-wide">{b.label}</div>
                <div className="text-sm font-bold font-mono mt-1">QAR {fmt(b.data.amountQAR)}</div>
                <div className="text-[10px] text-slate-500">{b.data.count} invoice(s)</div>
              </div>
            ))}
          </div>

          {/* Detailed Invoice Tracker Table */}
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { id: 'all', label: `All (${trackerSummary.totalCount})` },
                    { id: 'overdue', label: `Overdue (${trackerSummary.overdueCount})` },
                    { id: 'due_soon', label: `Due Soon (${trackerSummary.dueSoonCount})` },
                    { id: 'open', label: 'Open' },
                    { id: 'paid', label: `Paid (${trackerSummary.paidCount})` },
                    { id: 'draft', label: `Draft (${trackerSummary.draftCount})` },
                    { id: 'cancelled', label: `Cancelled (${trackerSummary.cancelledCount})` },
                  ] as const
                ).map(f => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setTrackerAlertFilter(f.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                      trackerAlertFilter === f.id
                        ? f.id === 'overdue'
                          ? 'bg-rose-500/25 text-rose-200 border border-rose-500/40'
                          : 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                        : 'bg-slate-950 text-slate-400 border border-slate-800 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="relative w-full md:w-64">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={trackerSearch}
                  onChange={e => setTrackerSearch(e.target.value)}
                  placeholder="Search invoice no, client, site..."
                  className="w-full pl-8 pr-3 py-1.5 bg-slate-950 border border-slate-800 rounded-lg text-xs text-white placeholder-slate-500"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[11px] text-slate-400 uppercase border-b border-slate-800">
                  <tr>
                    <th className="py-2 pr-2">Invoice No</th>
                    <th className="py-2 pr-2">Client / Site</th>
                    <th className="py-2 pr-2">Period</th>
                    <th className="py-2 pr-2">Issue Date</th>
                    <th className="py-2 pr-2 text-right">Value (QAR)</th>
                    <th className="py-2 pr-2 text-right">Paid</th>
                    <th className="py-2 pr-2 text-right">Balance Due</th>
                    <th className="py-2 pr-2">Due Date</th>
                    <th className="py-2 pr-2">Due / Overdue Alert</th>
                    <th className="py-2 pr-2">Stage / Status</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredTrackerItems.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-8 text-center text-slate-400">
                        No invoices match the selected tracker filters.
                      </td>
                    </tr>
                  ) : (
                    filteredTrackerItems.map(item => {
                      const inv = item.invoice;
                      const tr = trackerMap.get(inv.id);
                      const stage = resolveInvoiceTrackerStage(inv, tr);
                      return (
                        <tr key={inv.id} className={item.isOverdue ? 'bg-rose-500/5 hover:bg-rose-500/10' : 'hover:bg-slate-800/30'}>
                          <td className="py-2.5 pr-2 font-mono font-bold text-white whitespace-nowrap">{inv.invoiceNo}</td>
                          <td className="py-2.5 pr-2">
                            <div className="text-slate-100 font-semibold">{inv.clientName}</div>
                            {(inv.projectName || inv.siteFilterName) && (
                              <div className="text-[10px] text-slate-400">{inv.projectName || inv.siteFilterName}</div>
                            )}
                          </td>
                          <td className="py-2.5 pr-2 text-slate-300 whitespace-nowrap">{inv.periodKey}</td>
                          <td className="py-2.5 pr-2 font-mono text-slate-300 whitespace-nowrap">{item.issueDate || '—'}</td>
                          <td className="py-2.5 pr-2 font-mono text-right text-white whitespace-nowrap">{fmt(item.valueQAR)}</td>
                          <td className="py-2.5 pr-2 font-mono text-right text-emerald-300 whitespace-nowrap">{fmt(item.paidQAR)}</td>
                          <td className="py-2.5 pr-2 font-mono text-right font-bold text-amber-300 whitespace-nowrap">{fmt(item.balanceDueQAR)}</td>
                          <td className="py-2.5 pr-2 font-mono text-slate-300 whitespace-nowrap">{item.dueDate || '—'}</td>
                          <td className="py-2.5 pr-2 whitespace-nowrap">
                            {item.alertState === 'overdue' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/20 text-rose-200 border border-rose-500/40">
                                <AlertTriangle className="w-3 h-3" /> {item.daysOverdue}d Overdue
                              </span>
                            ) : item.alertState === 'due_soon' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-500/20 text-orange-200 border border-orange-500/40">
                                <Clock className="w-3 h-3" /> {item.daysUntilDue === 0 ? 'Due Today' : `Due in ${item.daysUntilDue}d`}
                              </span>
                            ) : item.alertState === 'paid' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                <CheckCircle2 className="w-3 h-3" /> Settled
                              </span>
                            ) : item.alertState === 'draft' ? (
                              <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-700/60 text-slate-300">
                                Draft (Not Issued)
                              </span>
                            ) : item.alertState === 'cancelled' ? (
                              <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-800 text-slate-500">
                                Cancelled
                              </span>
                            ) : (
                              <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                                {item.daysUntilDue !== null ? `${item.daysUntilDue}d remaining` : 'On Track'}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-2 whitespace-nowrap">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold border ${STATUS_STYLES[inv.status] || 'bg-slate-800 text-slate-300 border-slate-700'}`}>
                              {stage}
                            </span>
                            {tr?.submittedDate && (
                              <div className="text-[9px] text-slate-500 mt-0.5">Sub: {tr.submittedDate}</div>
                            )}
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap space-x-1">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedInvoiceId(inv.id);
                                setActiveTab('generate');
                              }}
                              className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-semibold cursor-pointer"
                            >
                              Open
                            </button>
                            <button
                              type="button"
                              onClick={() => handlePrintSingle(inv)}
                              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 cursor-pointer"
                              title="Print Invoice"
                            >
                              <Printer className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  const name = await downloadMonthlyInvoicePdf(inv, company);
                                  flash('success', `Downloaded ${name}.`);
                                } catch (err: any) {
                                  flash('error', err?.message || 'PDF download failed.');
                                }
                              }}
                              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 cursor-pointer"
                              title="Download PDF"
                            >
                              <Download className="w-3 h-3" />
                            </button>
                            {(inv.status === 'Issued' || inv.status === 'Partially Paid') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setPaymentModalInv(inv);
                                  setPaymentAmount(String(inv.balanceDueQAR));
                                }}
                                className="px-2 py-1 rounded bg-emerald-600/25 hover:bg-emerald-600/40 text-emerald-200 border border-emerald-500/30 text-[10px] font-bold cursor-pointer"
                                title="Record Payment"
                              >
                                Pay
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-2">
              <h3 className="text-xs font-bold text-amber-300 uppercase tracking-wider">Billing &amp; Margin by Client</h3>
              {dashboardMetrics.byClient.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">No issued invoices for selected filter.</p>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-1.5">Client</th>
                      <th className="py-1.5 text-right">Billed</th>
                      <th className="py-1.5 text-right">Wage Cost</th>
                      <th className="py-1.5 text-right">Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono">
                    {dashboardMetrics.byClient.map(c => (
                      <tr key={c.clientId}>
                        <td className="py-2 font-sans text-white">{c.clientName}</td>
                        <td className="py-2 text-right text-slate-200">{fmt(c.billedQAR)}</td>
                        <td className="py-2 text-right text-slate-400">{fmt(c.wageCostQAR)}</td>
                        <td className="py-2 text-right text-emerald-300">{fmt(c.marginQAR)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-4 space-y-2">
              <h3 className="text-xs font-bold text-cyan-300 uppercase tracking-wider">Billing by Site</h3>
              {dashboardMetrics.bySite.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">No issued site billing for selected filter.</p>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead className="text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-1.5">Site</th>
                      <th className="py-1.5">Client</th>
                      <th className="py-1.5 text-right">Hours</th>
                      <th className="py-1.5 text-right">Billed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70 font-mono">
                    {dashboardMetrics.bySite.map((s, i) => (
                      <tr key={i}>
                        <td className="py-2 font-sans text-white">{s.siteName}</td>
                        <td className="py-2 font-sans text-slate-400">{s.clientName}</td>
                        <td className="py-2 text-right text-slate-300">{s.hours.toFixed(2)}</td>
                        <td className="py-2 text-right text-amber-300">{fmt(s.billedQAR)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Payment Modal */}
      {paymentModalInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form onSubmit={handleRecordPayment} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <h3 className="text-sm font-bold text-white">Record Payment — {paymentModalInv.invoiceNo}</h3>
              <button type="button" onClick={() => setPaymentModalInv(null)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Payment Amount (QAR, Balance Due: {fmt(paymentModalInv.balanceDueQAR)})</span>
              <input
                required
                type="number"
                step="0.01"
                min="0.01"
                value={paymentAmount}
                onChange={e => setPaymentAmount(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPaymentModalInv(null)} className="px-3 py-1.5 rounded bg-slate-800 text-slate-300 text-xs">Cancel</button>
              <button type="submit" disabled={busy} className="px-4 py-1.5 rounded bg-emerald-600 text-white font-semibold text-xs">Save Payment</button>
            </div>
          </form>
        </div>
      )}

      {/* Cancel Invoice Modal */}
      {cancelModalInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form onSubmit={handleConfirmCancel} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <h3 className="text-sm font-bold text-rose-300">Cancel Invoice — {cancelModalInv.invoiceNo}</h3>
              <button type="button" onClick={() => setCancelModalInv(null)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <p className="text-xs text-slate-400">
              Cancelling reverses any posted AR journal and releases all included timesheet lines so they can be re-invoiced.
            </p>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Cancellation Reason *</span>
              <textarea
                required
                rows={3}
                value={cancelReason}
                onChange={e => setCancelReason(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCancelModalInv(null)} className="px-3 py-1.5 rounded bg-slate-800 text-slate-300 text-xs">Back</button>
              <button type="submit" disabled={busy} className="px-4 py-1.5 rounded bg-rose-600 text-white font-semibold text-xs">Confirm Cancel</button>
            </div>
          </form>
        </div>
      )}

      {/* Credit Note Modal */}
      {cnModalInv && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form onSubmit={handleCreateCreditNote} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-800 pb-2">
              <h3 className="text-sm font-bold text-indigo-300">Issue Credit Note — {cnModalInv.invoiceNo}</h3>
              <button type="button" onClick={() => setCnModalInv(null)} className="text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Credit Amount (QAR, Max: {fmt(cnModalInv.balanceDueQAR)})</span>
              <input
                required
                type="number"
                step="0.01"
                min="0.01"
                max={cnModalInv.balanceDueQAR}
                value={cnAmount}
                onChange={e => setCnAmount(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white font-mono"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Correction Reason *</span>
              <textarea
                required
                rows={3}
                value={cnReason}
                onChange={e => setCnReason(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCnModalInv(null)} className="px-3 py-1.5 rounded bg-slate-800 text-slate-300 text-xs">Cancel</button>
              <button type="submit" disabled={busy} className="px-4 py-1.5 rounded bg-indigo-600 text-white font-semibold text-xs">Issue Credit Note</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
