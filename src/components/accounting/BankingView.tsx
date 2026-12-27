import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeftRight,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  FileCheck2,
  Landmark,
  Link2,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  ApprovalWorkflowConfig,
  Employee,
  PettyCashMonthlyStatement,
  VisaRenewalRequisition,
} from '../../types';
import { LiquidCard } from '../../design-system/LiquidCard';
import { downloadBlobFile } from '../../utils/printIframe';
import { formatQAR, getQatarTodayISO, roundQAR, sanitizeCsvCell } from '../../utils/qatarDateMoney';
import {
  AccAccount,
  AccActor,
  AccBalance,
  AccBankAccount,
  AccBankStatement,
  AccBankStatementLine,
  AccBankTransfer,
  AccCheque,
  AccChequeStatus,
  AccCostCentreRef,
  AccFiscalYear,
  AccJournalVoucher,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  AccSourcePosting,
  autoMatchStatementLines,
  computeGlBookBalance,
  extractGlBankCandidates,
  fetchBankAccounts,
  fetchBankStatementLines,
  fetchBankStatements,
  fetchBankTransfers,
  fetchCheques,
  fetchReadOnlyPettyCashStatements,
  fetchReadOnlyVisaRequisitions,
  fetchSourcePostings,
  formatDDMMYYYY,
  getChequeMaturityBuckets,
  getEffectiveVisaAmortisation,
  normalizeToIsoDate,
  postVisaAmortisationMonth,
  setStatementLineMatch,
} from '../../services/accounting';
import {
  BankAccountModal,
  BankTransferModal,
  ChequeFormModal,
  ChequeTransitionModal,
  ImportBankStatementModal,
  PostPettyCashModal,
  PostVisaRequisitionModal,
} from './BankingModals';
import { JournalDetailModal } from './JournalDetailModal';

interface BankingViewProps {
  pettyCashStatements: PettyCashMonthlyStatement[];
  visaRequisitions: VisaRenewalRequisition[];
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
  canEdit: boolean;
  canPost: boolean;
  onSelectSubModule?: (subTabId: string) => void;
  onSettingsUpdated: (next: AccSettings) => void;
  onRefreshLedger: () => Promise<void>;
}

type BankSubTab = 'accounts' | 'reconcile' | 'cheques' | 'transfers' | 'integrations';

const CHEQUE_BADGE: Record<AccChequeStatus, string> = {
  Issued: 'bg-cyan-500/15 text-cyan-200 border-cyan-500/35',
  Presented: 'bg-amber-500/15 text-amber-200 border-amber-500/35',
  Cleared: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35',
  Bounced: 'bg-rose-500/15 text-rose-200 border-rose-500/35',
  Cancelled: 'bg-slate-600/25 text-slate-300 border-slate-500/35',
};

const MATCH_BADGE: Record<AccBankStatementLine['matchStatus'], string> = {
  Unmatched: 'bg-amber-500/15 text-amber-200 border-amber-500/35',
  'Auto-Matched': 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35',
  'Manual-Matched': 'bg-cyan-500/15 text-cyan-200 border-cyan-500/35',
};

function buildCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const head = headers.map(h => sanitizeCsvCell(h)).join(',');
  const body = rows.map(r => r.map(c => sanitizeCsvCell(c ?? '')).join(','));
  return `\uFEFF${[head, ...body].join('\r\n')}`;
}

export const BankingView: React.FC<BankingViewProps> = ({
  pettyCashStatements: hrPettyCash,
  visaRequisitions: hrVisaReqs,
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
  canEdit,
  canPost,
  onSelectSubModule,
  onSettingsUpdated,
  onRefreshLedger,
}) => {
  const todayISO = useMemo(() => getQatarTodayISO(), []);
  const [activeTab, setActiveTab] = useState<BankSubTab>('accounts');
  const [bankAccounts, setBankAccounts] = useState<AccBankAccount[]>([]);
  const [statements, setStatements] = useState<AccBankStatement[]>([]);
  const [statementLines, setStatementLines] = useState<AccBankStatementLine[]>([]);
  const [cheques, setCheques] = useState<AccCheque[]>([]);
  const [transfers, setTransfers] = useState<AccBankTransfer[]>([]);
  const [sourcePostings, setSourcePostings] = useState<AccSourcePosting[]>([]);
  const [pettyCashList, setPettyCashList] = useState<PettyCashMonthlyStatement[]>(hrPettyCash);
  const [visaReqList, setVisaReqList] = useState<VisaRenewalRequisition[]>(hrVisaReqs);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Reconciliation selection
  const [selectedBankId, setSelectedBankId] = useState<string>('');
  const [selectedStatementId, setSelectedStatementId] = useState<string>('');
  const [lineFilter, setLineFilter] = useState<'ALL' | 'Unmatched' | 'Matched'>('ALL');
  const [dateToleranceDays, setDateToleranceDays] = useState<number>(5);

  // Cheque filters
  const [chequeSearch, setChequeSearch] = useState('');
  const [chequeDirFilter, setChequeDirFilter] = useState<'ALL' | 'Received' | 'Issued'>('ALL');
  const [chequeStatusFilter, setChequeStatusFilter] = useState<string>('ALL');

  // Visa amortisation settings & target period
  const openPeriods = useMemo(
    () =>
      periods
        .filter(p => p.status !== 'Hard-close' && fiscalYears.some(f => f.id === p.fiscalYearId && f.status === 'Open'))
        .sort((a, b) => a.monthKey.localeCompare(b.monthKey)),
    [periods, fiscalYears]
  );
  const [amortPeriodId, setAmortPeriodId] = useState<string>('');
  const effectiveVisaRule = useMemo(
    () => getEffectiveVisaAmortisation(rateSettings, settings),
    [rateSettings, settings]
  );

  // Modals
  const [bankModalState, setBankModalState] = useState<{ open: boolean; existing?: AccBankAccount | null }>({ open: false });
  const [importForBank, setImportForBank] = useState<AccBankAccount | null>(null);
  const [showChequeModal, setShowChequeModal] = useState(false);
  const [chequeTransition, setChequeTransition] = useState<{ cheque: AccCheque; nextStatus: AccChequeStatus } | null>(null);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [postingPettyCash, setPostingPettyCash] = useState<PettyCashMonthlyStatement | null>(null);
  const [postingVisaReq, setPostingVisaReq] = useState<VisaRenewalRequisition | null>(null);
  const [inspectJournalId, setInspectJournalId] = useState<string | null>(null);

  useEffect(() => {
    if (!amortPeriodId && openPeriods.length > 0) {
      const currentMonthKey = todayISO.slice(0, 7);
      const match = openPeriods.find(p => p.monthKey === currentMonthKey) || openPeriods[openPeriods.length - 1];
      setAmortPeriodId(match.id);
    }
  }, [amortPeriodId, openPeriods, todayISO]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [bAccs, stmts, chqs, trfs, posts, pcList, vrList] = await Promise.all([
        fetchBankAccounts(),
        fetchBankStatements(),
        fetchCheques(),
        fetchBankTransfers(),
        fetchSourcePostings(),
        fetchReadOnlyPettyCashStatements(hrPettyCash),
        fetchReadOnlyVisaRequisitions(hrVisaReqs),
      ]);
      setBankAccounts(bAccs);
      setStatements(stmts);
      setCheques(chqs);
      setTransfers(trfs);
      setSourcePostings(posts);
      setPettyCashList(pcList);
      setVisaReqList(vrList);
      setSelectedBankId(prev => (prev && bAccs.some(a => a.id === prev) ? prev : bAccs[0]?.id || ''));
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to load banking and GL integration data.' });
    } finally {
      setLoading(false);
    }
  }, [hrPettyCash, hrVisaReqs]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const bankStatementsForSelected = useMemo(
    () => statements.filter(s => !selectedBankId || s.bankAccountId === selectedBankId),
    [statements, selectedBankId]
  );

  useEffect(() => {
    if (!bankStatementsForSelected.some(s => s.id === selectedStatementId)) {
      setSelectedStatementId(bankStatementsForSelected[0]?.id || '');
    }
  }, [bankStatementsForSelected, selectedStatementId]);

  const loadLines = useCallback(async (stmtId: string) => {
    if (!stmtId) {
      setStatementLines([]);
      return;
    }
    try {
      const lines = await fetchBankStatementLines(stmtId);
      setStatementLines(lines.sort((a, b) => a.lineNo - b.lineNo));
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to load statement lines.' });
    }
  }, []);

  useEffect(() => {
    void loadLines(selectedStatementId);
  }, [selectedStatementId, loadLines]);

  const handleSuccess = async (msg: string, refreshLedger = true) => {
    setBanner({ type: 'success', text: msg });
    await loadData();
    if (selectedStatementId) await loadLines(selectedStatementId);
    if (refreshLedger) await onRefreshLedger();
  };

  const journalMap = useMemo(() => new Map(journals.map(j => [j.id, j])), [journals]);

  const bankBookBalances = useMemo(() => {
    const map = new Map<string, number>();
    bankAccounts.forEach(acc => {
      map.set(acc.id, computeGlBookBalance({ glAccountId: acc.glAccountId, accounts, balances, journals }));
    });
    return map;
  }, [bankAccounts, accounts, balances, journals]);

  const maturity = useMemo(() => getChequeMaturityBuckets(cheques, todayISO), [cheques, todayISO]);

  // Source postings maps
  const pettyCashPostingMap = useMemo(() => {
    const map = new Map<string, AccSourcePosting>();
    sourcePostings.filter(p => p.sourceType === 'PETTY_CASH_STMT').forEach(p => map.set(p.sourceId, p));
    return map;
  }, [sourcePostings]);

  const visaReqPostingMap = useMemo(() => {
    const map = new Map<string, AccSourcePosting>();
    sourcePostings.filter(p => p.sourceType === 'VISA_REQ').forEach(p => map.set(p.sourceId, p));
    return map;
  }, [sourcePostings]);

  const visaAmortPostings = useMemo(
    () => sourcePostings.filter(p => p.sourceType === 'VISA_AMORT'),
    [sourcePostings]
  );

  const eligiblePettyCash = useMemo(
    () => pettyCashList.filter(s => s.status === 'Approved' || s.status === 'Closed'),
    [pettyCashList]
  );

  const eligibleVisaReqs = useMemo(
    () =>
      visaReqList.filter(
        r => r.status === 'Approved by GM' || r.status === 'Disbursed by Accounts' || r.status === 'Completed'
      ),
    [visaReqList]
  );

  const activePrepaidVisas = useMemo(() => {
    return sourcePostings
      .filter(p => p.sourceType === 'VISA_REQ' && p.mode === 'Prepaid' && (p.amortisationMonths || 0) > 0)
      .map(parent => {
        const done = visaAmortPostings.filter(a => a.parentSourceId === parent.sourceId);
        const amortised = roundQAR(done.reduce((s, a) => s + a.amountQAR, 0));
        const remaining = Math.max(0, roundQAR(parent.amountQAR - amortised));
        return { parent, done, amortised, remaining };
      });
  }, [sourcePostings, visaAmortPostings]);

  const kpis = useMemo(() => {
    const seenGl = new Set<string>();
    let totalCashBank = 0;
    bankAccounts
      .filter(b => b.active)
      .forEach(b => {
        if (seenGl.has(b.glAccountId)) return;
        seenGl.add(b.glAccountId);
        totalCashBank = roundQAR(totalCashBank + (bankBookBalances.get(b.id) || 0));
      });
    const openRec = cheques.filter(c => c.direction === 'Received' && (c.status === 'Issued' || c.status === 'Presented'));
    const openIss = cheques.filter(c => c.direction === 'Issued' && (c.status === 'Issued' || c.status === 'Presented'));
    const unpostedPc = eligiblePettyCash.filter(s => !pettyCashPostingMap.has(s.id));
    const unpostedVisas = eligibleVisaReqs.filter(r => !visaReqPostingMap.has(r.id));
    const prepaidRemaining = roundQAR(activePrepaidVisas.reduce((s, v) => s + v.remaining, 0));
    return {
      totalCashBank,
      openRecCount: openRec.length,
      openIssCount: openIss.length,
      openRecAmt: roundQAR(openRec.reduce((s, c) => s + c.amountQAR, 0)),
      openIssAmt: roundQAR(openIss.reduce((s, c) => s + c.amountQAR, 0)),
      alertCount: maturity.overdue.length + maturity.due7.length,
      unpostedPcCount: unpostedPc.length,
      unpostedVisaCount: unpostedVisas.length,
      prepaidActiveCount: activePrepaidVisas.filter(v => v.remaining > 0.01).length,
      prepaidRemaining,
    };
  }, [
    bankAccounts,
    bankBookBalances,
    cheques,
    maturity,
    eligiblePettyCash,
    pettyCashPostingMap,
    eligibleVisaReqs,
    visaReqPostingMap,
    activePrepaidVisas,
  ]);

  // Reconciliation math
  const selectedBank = useMemo(() => bankAccounts.find(b => b.id === selectedBankId) || null, [bankAccounts, selectedBankId]);
  const selectedStatement = useMemo(
    () => statements.find(s => s.id === selectedStatementId) || null,
    [statements, selectedStatementId]
  );

  const glCandidates = useMemo(() => {
    if (!selectedStatement) return [];
    return extractGlBankCandidates(selectedStatement.glAccountId, journals);
  }, [selectedStatement, journals]);

  const reconSummary = useMemo(() => {
    if (!selectedStatement) return null;
    const bookBalance = computeGlBookBalance({
      glAccountId: selectedStatement.glAccountId,
      accounts,
      balances,
      journals,
      asOfDate: selectedStatement.toDate,
    });
    const unmatchedLines = statementLines.filter(l => l.matchStatus === 'Unmatched');
    const unmatchedBankDeposits = roundQAR(unmatchedLines.reduce((s, l) => s + (l.creditQAR || 0), 0));
    const unmatchedBankWithdrawals = roundQAR(unmatchedLines.reduce((s, l) => s + (l.debitQAR || 0), 0));

    const matchedKeys = new Set(
      statementLines
        .filter(l => l.matchStatus !== 'Unmatched' && l.matchedJournalId)
        .map(l => `${l.matchedJournalId}__${l.matchedJournalLineNo || 1}`)
    );
    const unpresentedBookLines = glCandidates.filter(
      c => c.journalDate <= selectedStatement.toDate && c.journalDate >= selectedStatement.fromDate && !matchedKeys.has(c.key)
    );
    const unpresentedDeposits = roundQAR(
      unpresentedBookLines.filter(c => c.signedAmountQAR > 0).reduce((s, c) => s + c.signedAmountQAR, 0)
    );
    const unpresentedPayments = roundQAR(
      unpresentedBookLines.filter(c => c.signedAmountQAR < 0).reduce((s, c) => s + Math.abs(c.signedAmountQAR), 0)
    );

    const adjustedBank = roundQAR(selectedStatement.closingBalanceQAR + unpresentedDeposits - unpresentedPayments);
    const adjustedBook = roundQAR(bookBalance + unmatchedBankDeposits - unmatchedBankWithdrawals);
    const difference = roundQAR(adjustedBank - adjustedBook);

    return {
      bankClosing: selectedStatement.closingBalanceQAR,
      bookBalance,
      unmatchedCount: unmatchedLines.length,
      matchedCount: statementLines.length - unmatchedLines.length,
      unmatchedBankDeposits,
      unmatchedBankWithdrawals,
      unpresentedCount: unpresentedBookLines.length,
      unpresentedDeposits,
      unpresentedPayments,
      adjustedBank,
      adjustedBook,
      difference,
      matchedKeys,
    };
  }, [selectedStatement, statementLines, accounts, balances, journals, glCandidates]);

  const visibleStatementLines = useMemo(() => {
    if (lineFilter === 'Unmatched') return statementLines.filter(l => l.matchStatus === 'Unmatched');
    if (lineFilter === 'Matched') return statementLines.filter(l => l.matchStatus !== 'Unmatched');
    return statementLines;
  }, [statementLines, lineFilter]);

  const filteredCheques = useMemo(() => {
    const q = chequeSearch.trim().toLowerCase();
    return cheques.filter(c => {
      if (chequeDirFilter !== 'ALL' && c.direction !== chequeDirFilter) return false;
      if (chequeStatusFilter !== 'ALL' && c.status !== chequeStatusFilter) return false;
      if (!q) return true;
      return (
        c.chequeNo.toLowerCase().includes(q) ||
        c.partyName.toLowerCase().includes(q) ||
        c.bankName.toLowerCase().includes(q) ||
        (c.referenceNo || '').toLowerCase().includes(q)
      );
    });
  }, [cheques, chequeSearch, chequeDirFilter, chequeStatusFilter]);

  // Actions
  const handleAutoMatch = async () => {
    if (!selectedStatement) return;
    setBusyKey('automatch');
    setBanner(null);
    try {
      const count = await autoMatchStatementLines({
        statement: selectedStatement,
        lines: statementLines,
        journals,
        dateToleranceDays,
        actor,
      });
      await loadLines(selectedStatement.id);
      await loadData();
      setBanner({
        type: 'success',
        text: count > 0 ? `Auto-matched ${count} bank statement line(s) within ±${dateToleranceDays} days.` : 'No additional exact-amount GL matches were found.',
      });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Auto-match failed.' });
    } finally {
      setBusyKey(null);
    }
  };

  const handleManualMatchChange = async (line: AccBankStatementLine, candidateKey: string) => {
    if (!selectedStatement) return;
    setBusyKey(`line_${line.id}`);
    setBanner(null);
    try {
      const candidate = candidateKey ? glCandidates.find(c => c.key === candidateKey) || null : null;
      await setStatementLineMatch({
        statement: selectedStatement,
        allLines: statementLines,
        line,
        candidate,
        actor,
      });
      await loadLines(selectedStatement.id);
      setStatements(prev =>
        prev.map(s =>
          s.id === selectedStatement.id
            ? {
                ...s,
                matchedCount: statementLines.filter(l => (l.id === line.id ? Boolean(candidate) : l.matchStatus !== 'Unmatched')).length,
              }
            : s
        )
      );
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Could not update line match.' });
    } finally {
      setBusyKey(null);
    }
  };

  const exportReconciliationCsv = () => {
    if (!selectedStatement || !reconSummary) return;
    const rows: Array<Array<string | number>> = [
      ['SUMMARY', 'Bank Statement Closing Balance', '', '', '', '', reconSummary.bankClosing.toFixed(2)],
      ['SUMMARY', 'Add: Unpresented Book Deposits', '', '', '', '', reconSummary.unpresentedDeposits.toFixed(2)],
      ['SUMMARY', 'Less: Unpresented Book Payments', '', '', '', '', (-reconSummary.unpresentedPayments).toFixed(2)],
      ['SUMMARY', 'Adjusted Bank Balance', '', '', '', '', reconSummary.adjustedBank.toFixed(2)],
      ['SUMMARY', 'GL Book Balance as of Statement End', '', '', '', '', reconSummary.bookBalance.toFixed(2)],
      ['SUMMARY', 'Add: Unmatched Bank Deposits', '', '', '', '', reconSummary.unmatchedBankDeposits.toFixed(2)],
      ['SUMMARY', 'Less: Unmatched Bank Withdrawals', '', '', '', '', (-reconSummary.unmatchedBankWithdrawals).toFixed(2)],
      ['SUMMARY', 'Adjusted Book Balance', '', '', '', '', reconSummary.adjustedBook.toFixed(2)],
      ['SUMMARY', 'Reconciliation Difference', '', '', '', '', reconSummary.difference.toFixed(2)],
      ['', '', '', '', '', '', ''],
      ...statementLines.map(l => [
        formatDDMMYYYY(l.txDate),
        l.description,
        l.reference || '',
        l.debitQAR ? l.debitQAR.toFixed(2) : '',
        l.creditQAR ? l.creditQAR.toFixed(2) : '',
        l.matchStatus,
        l.matchedJournalDocNo || '',
      ]),
    ];
    const csv = buildCsv(
      ['Date / Section', 'Description', 'Reference', 'Withdrawal (Dr)', 'Deposit (Cr)', 'Match Status', 'Amount / Matched JV'],
      rows
    );
    downloadBlobFile(
      new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      `Bank_Reconciliation_${selectedStatement.toDate}.csv`
    );
  };

  const handlePostVisaAmort = async (parentPosting: AccSourcePosting) => {
    const period = openPeriods.find(p => p.id === amortPeriodId);
    const fy = period ? fiscalYears.find(f => f.id === period.fiscalYearId) : undefined;
    if (!period || !fy) {
      setBanner({ type: 'error', text: 'Select an open accounting period for monthly amortisation.' });
      return;
    }
    setBusyKey(`amort_${parentPosting.id}`);
    setBanner(null);
    try {
      const res = await postVisaAmortisationMonth({
        parentPosting,
        existingAmorts: visaAmortPostings,
        fiscalYear: fy,
        period,
        settings,
        actor,
      });
      await handleSuccess(
        `Posted ${period.label} visa amortisation (${formatQAR(res.amountQAR)}) — ${res.journalDocNo}.`,
        true
      );
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to post visa amortisation.' });
    } finally {
      setBusyKey(null);
    }
  };

  const inspectedJournal = inspectJournalId ? journalMap.get(inspectJournalId) || null : null;

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white tracking-tight">Banking, Cheques & GL Integrations</h2>
          <p className="text-xs text-slate-400">
            Bank & cash masters with IBAN check, CSV statement reconciliation, PDC maturity register, transfers, and idempotent Petty Cash / Visa GL posting.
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
          {canEdit && (
            <button
              type="button"
              onClick={() => setBankModalState({ open: true, existing: null })}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-white/15 bg-white/5 text-white hover:bg-white/10"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Bank / Cash
            </button>
          )}
          {canPost && (
            <>
              <button
                type="button"
                disabled={bankAccounts.length === 0}
                onClick={() => setShowChequeModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400 disabled:opacity-40"
              >
                <CreditCard className="w-3.5 h-3.5" />
                Register Cheque / PDC
              </button>
              <button
                type="button"
                disabled={bankAccounts.length < 2}
                onClick={() => setShowTransferModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                Inter-Bank Transfer
              </button>
            </>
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
          <div className="text-[11px] uppercase tracking-wider text-slate-400">GL Cash & Bank</div>
          <div className="mt-1 text-lg font-bold text-white tabular-nums">{formatQAR(kpis.totalCashBank)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">{bankAccounts.filter(b => b.active).length} active accounts</div>
        </LiquidCard>
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Open Cheques (R / I)</div>
          <div className="mt-1 text-lg font-bold text-cyan-300 tabular-nums">
            {kpis.openRecCount} / {kpis.openIssCount}
          </div>
          <div className="text-[10px] text-slate-400 mt-0.5 tabular-nums truncate">
            R: {kpis.openRecAmt.toFixed(0)} • I: {kpis.openIssAmt.toFixed(0)}
          </div>
        </LiquidCard>
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Maturity Alerts</div>
          <div className="mt-1 text-lg font-bold text-rose-300 tabular-nums">{kpis.alertCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {maturity.overdue.length} overdue • {maturity.due7.length} ≤7d
          </div>
        </LiquidCard>
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Unposted Petty Cash</div>
          <div className="mt-1 text-lg font-bold text-amber-300 tabular-nums">{kpis.unpostedPcCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">of {eligiblePettyCash.length} approved/closed</div>
        </LiquidCard>
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Unposted Visas</div>
          <div className="mt-1 text-lg font-bold text-purple-300 tabular-nums">{kpis.unpostedVisaCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">of {eligibleVisaReqs.length} approved/disbursed</div>
        </LiquidCard>
        <LiquidCard className="p-4">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">Prepaid Visas Bal</div>
          <div className="mt-1 text-lg font-bold text-emerald-300 tabular-nums">{formatQAR(kpis.prepaidRemaining)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">{kpis.prepaidActiveCount} active schedules</div>
        </LiquidCard>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-2">
        {(
          [
            { id: 'accounts', label: `Bank & Cash Accounts (${bankAccounts.length})`, icon: Landmark },
            { id: 'reconcile', label: `Bank Reconciliation (${statements.length})`, icon: FileCheck2 },
            { id: 'cheques', label: `Cheques & PDC (${cheques.length})`, icon: CreditCard },
            { id: 'transfers', label: `Inter-Bank Transfers (${transfers.length})`, icon: ArrowLeftRight },
            {
              id: 'integrations',
              label: `Petty Cash & Visa GL${kpis.unpostedPcCount + kpis.unpostedVisaCount ? ` • ${kpis.unpostedPcCount + kpis.unpostedVisaCount}` : ''}`,
              icon: Receipt,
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

      {/* TAB 1: BANK & CASH ACCOUNTS */}
      {activeTab === 'accounts' && (
        bankAccounts.length === 0 ? (
          <LiquidCard className="p-10 text-center space-y-3">
            <Wallet className="w-8 h-8 text-cyan-300 mx-auto" />
            <div className="text-sm font-semibold text-white">No bank or cash accounts configured yet</div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Link your corporate bank, WPS, petty cash, and cash-on-hand accounts to posting GL accounts to track live book balances, reconcile CSV bank statements, and manage PDCs.
            </p>
            {canEdit && (
              <button
                type="button"
                onClick={() => setBankModalState({ open: true, existing: null })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400"
              >
                <Plus className="w-3.5 h-3.5" />
                Add First Bank / Cash Account
              </button>
            )}
          </LiquidCard>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {bankAccounts.map(acc => {
              const bookBal = bankBookBalances.get(acc.id) || 0;
              return (
                <LiquidCard key={acc.id} className="p-4 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-cyan-300">{acc.code}</span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-semibold border border-white/15 bg-white/5 text-slate-200">
                            {acc.accountType}
                          </span>
                          {!acc.active && (
                            <span className="px-2 py-0.5 rounded-md text-[10px] border border-rose-500/35 bg-rose-500/15 text-rose-200">
                              Inactive
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-white mt-1">{acc.accountName}</h3>
                        <p className="text-xs text-slate-400">{acc.bankName}{acc.branch ? ` • ${acc.branch}` : ''}</p>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => setBankModalState({ open: true, existing: acc })}
                          className="p-1.5 rounded-lg border border-white/10 text-slate-300 hover:text-white hover:bg-white/10"
                          title="Edit bank account"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="rounded-xl bg-slate-900/60 border border-white/10 p-3">
                      <div className="text-[10px] uppercase tracking-wider text-slate-400">GL Book Balance ({acc.currency})</div>
                      <div className="text-lg font-bold text-emerald-300 tabular-nums mt-0.5">{formatQAR(bookBal)}</div>
                      <div className="text-[10px] font-mono text-slate-400 mt-1">
                        GL: {acc.glAccountCode} — {acc.glAccountNameEn}
                      </div>
                    </div>
                    {acc.iban && (
                      <div className="text-[11px] font-mono text-slate-300 break-all">
                        IBAN: {acc.iban}
                      </div>
                    )}
                    {acc.accountNumber && (
                      <div className="text-[11px] text-slate-400">Acct #: {acc.accountNumber}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedBankId(acc.id);
                        setActiveTab('reconcile');
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-cyan-500/15 text-cyan-200 border border-cyan-500/35 hover:bg-cyan-500/25"
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      Reconcile
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBankId(acc.id);
                          setImportForBank(acc);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Import CSV
                      </button>
                    )}
                  </div>
                </LiquidCard>
              );
            })}
          </div>
        )
      )}

      {/* TAB 2: BANK RECONCILIATION */}
      {activeTab === 'reconcile' && (
        <div className="space-y-4">
          <LiquidCard className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={selectedBankId}
                onChange={e => setSelectedBankId(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-white"
              >
                <option value="">All bank accounts...</option>
                {bankAccounts.map(b => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.accountName}
                  </option>
                ))}
              </select>
              <select
                value={selectedStatementId}
                onChange={e => setSelectedStatementId(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-white min-w-[220px]"
              >
                <option value="">Select imported statement...</option>
                {bankStatementsForSelected.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.statementLabel} ({formatDDMMYYYY(s.fromDate)} – {formatDDMMYYYY(s.toDate)})
                  </option>
                ))}
              </select>
              {canEdit && selectedBank && (
                <button
                  type="button"
                  onClick={() => setImportForBank(selectedBank)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import CSV
                </button>
              )}
            </div>
            {selectedStatement && (
              <div className="flex flex-wrap items-center gap-2">
                {canEdit && (
                  <>
                    <label className="text-[11px] text-slate-400">±Days</label>
                    <input
                      type="number"
                      min={0}
                      max={31}
                      value={dateToleranceDays}
                      onChange={e => setDateToleranceDays(Math.max(0, Math.min(31, Number(e.target.value || 5))))}
                      className="w-16 px-2 py-1.5 rounded-lg bg-slate-900/70 border border-white/10 text-xs text-white tabular-nums"
                    />
                    <button
                      type="button"
                      disabled={busyKey === 'automatch'}
                      onClick={() => void handleAutoMatch()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-500/35 hover:bg-emerald-500/30 disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      {busyKey === 'automatch' ? 'Matching...' : 'Auto-Match'}
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={exportReconciliationCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-white/10 bg-white/5 text-slate-200 hover:bg-white/10"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </button>
              </div>
            )}
          </LiquidCard>

          {selectedStatement && reconSummary ? (
            <>
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                <LiquidCard className="p-3.5">
                  <div className="text-[10px] uppercase text-slate-400">Bank Closing</div>
                  <div className="text-sm font-bold text-white tabular-nums mt-0.5">{formatQAR(reconSummary.bankClosing)}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">As of {formatDDMMYYYY(selectedStatement.toDate)}</div>
                </LiquidCard>
                <LiquidCard className="p-3.5">
                  <div className="text-[10px] uppercase text-slate-400">GL Book Balance</div>
                  <div className="text-sm font-bold text-cyan-200 tabular-nums mt-0.5">{formatQAR(reconSummary.bookBalance)}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{reconSummary.matchedCount}/{statementLines.length} matched</div>
                </LiquidCard>
                <LiquidCard className="p-3.5">
                  <div className="text-[10px] uppercase text-slate-400">Unmatched Bank Dep.</div>
                  <div className="text-sm font-bold text-emerald-300 tabular-nums mt-0.5">{formatQAR(reconSummary.unmatchedBankDeposits)}</div>
                </LiquidCard>
                <LiquidCard className="p-3.5">
                  <div className="text-[10px] uppercase text-slate-400">Unmatched Bank Wdr.</div>
                  <div className="text-sm font-bold text-amber-300 tabular-nums mt-0.5">{formatQAR(reconSummary.unmatchedBankWithdrawals)}</div>
                </LiquidCard>
                <LiquidCard className="p-3.5">
                  <div className="text-[10px] uppercase text-slate-400">Unpresented Book ({reconSummary.unpresentedCount})</div>
                  <div className="text-xs font-semibold text-slate-200 tabular-nums mt-1">
                    +{reconSummary.unpresentedDeposits.toFixed(0)} / -{reconSummary.unpresentedPayments.toFixed(0)}
                  </div>
                </LiquidCard>
                <LiquidCard className={`p-3.5 ${Math.abs(reconSummary.difference) < 0.01 ? 'border-emerald-500/40' : 'border-rose-500/40'}`}>
                  <div className="text-[10px] uppercase text-slate-400">Difference</div>
                  <div
                    className={`text-sm font-bold tabular-nums mt-0.5 ${
                      Math.abs(reconSummary.difference) < 0.01 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {formatQAR(reconSummary.difference)}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {Math.abs(reconSummary.difference) < 0.01 ? 'Reconciled' : 'Out of balance'}
                  </div>
                </LiquidCard>
              </div>

              <LiquidCard className="p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-white">
                    Statement Lines ({visibleStatementLines.length} of {statementLines.length})
                  </div>
                  <div className="flex items-center gap-1.5">
                    {(['ALL', 'Unmatched', 'Matched'] as const).map(f => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setLineFilter(f)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                          lineFilter === f
                            ? 'bg-cyan-500/20 text-cyan-100 border-cyan-400/40'
                            : 'bg-white/5 text-slate-300 border-white/10'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                        <th className="py-2 pr-3">Date</th>
                        <th className="py-2 pr-3">Description / Ref</th>
                        <th className="py-2 pr-3 text-right">Withdrawal</th>
                        <th className="py-2 pr-3 text-right">Deposit</th>
                        <th className="py-2 pr-3">Status</th>
                        <th className="py-2">Matched GL Entry</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {visibleStatementLines.map(line => {
                        const currentKey = line.matchedJournalId
                          ? `${line.matchedJournalId}__${line.matchedJournalLineNo || 1}`
                          : '';
                        const options = glCandidates.filter(
                          c => c.key === currentKey || !reconSummary.matchedKeys.has(c.key)
                        );
                        return (
                          <tr key={line.id} className="hover:bg-white/[0.03]">
                            <td className="py-2 pr-3 whitespace-nowrap text-slate-300">{formatDDMMYYYY(line.txDate)}</td>
                            <td className="py-2 pr-3">
                              <div className="text-slate-200 max-w-xs truncate">{line.description}</div>
                              {line.reference && <div className="text-[10px] font-mono text-slate-400">{line.reference}</div>}
                            </td>
                            <td className="py-2 pr-3 text-right tabular-nums text-rose-200 whitespace-nowrap">
                              {line.debitQAR ? line.debitQAR.toFixed(2) : '—'}
                            </td>
                            <td className="py-2 pr-3 text-right tabular-nums text-emerald-200 whitespace-nowrap">
                              {line.creditQAR ? line.creditQAR.toFixed(2) : '—'}
                            </td>
                            <td className="py-2 pr-3 whitespace-nowrap">
                              <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${MATCH_BADGE[line.matchStatus]}`}>
                                {line.matchStatus}
                              </span>
                            </td>
                            <td className="py-2 min-w-[260px]">
                              {canEdit ? (
                                <select
                                  disabled={busyKey === `line_${line.id}`}
                                  value={currentKey}
                                  onChange={e => void handleManualMatchChange(line, e.target.value)}
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900/80 border border-white/10 text-[11px] text-slate-100"
                                >
                                  <option value="">— Unmatched —</option>
                                  {options.slice(0, 80).map(c => (
                                    <option key={c.key} value={c.key}>
                                      {c.docNo} | {formatDDMMYYYY(c.journalDate)} | {c.signedAmountQAR >= 0 ? '+' : ''}
                                      {c.signedAmountQAR.toFixed(2)} | {c.narration.slice(0, 28)}
                                    </option>
                                  ))}
                                </select>
                              ) : line.matchedJournalId ? (
                                <button
                                  type="button"
                                  onClick={() => setInspectJournalId(line.matchedJournalId!)}
                                  className="inline-flex items-center gap-1 font-mono text-[11px] text-cyan-300"
                                >
                                  {line.matchedJournalDocNo}
                                  <ExternalLink className="w-3 h-3" />
                                </button>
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
              </LiquidCard>
            </>
          ) : (
            <LiquidCard className="p-8 text-center text-xs text-slate-400">
              Select a bank account and import a CSV bank statement to start matching against GL ledger entries.
            </LiquidCard>
          )}
        </div>
      )}

      {/* TAB 3: CHEQUES & PDC */}
      {activeTab === 'cheques' && (
        <div className="space-y-4">
          {(maturity.overdue.length > 0 || maturity.due7.length > 0 || maturity.due30.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <LiquidCard className="p-3.5 border-rose-500/35 flex items-center justify-between">
                <div className="flex items-center gap-2 text-rose-200 text-xs font-semibold">
                  <AlertTriangle className="w-4 h-4" />
                  Overdue Maturity
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-sm font-bold text-rose-300">{maturity.overdue.length}</div>
                  <div className="text-[10px] text-slate-400">
                    {formatQAR(roundQAR(maturity.overdue.reduce((s, c) => s + c.amountQAR, 0)))}
                  </div>
                </div>
              </LiquidCard>
              <LiquidCard className="p-3.5 border-amber-500/35 flex items-center justify-between">
                <div className="flex items-center gap-2 text-amber-200 text-xs font-semibold">
                  <CalendarClock className="w-4 h-4" />
                  Maturing ≤ 7 Days
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-sm font-bold text-amber-300">{maturity.due7.length}</div>
                  <div className="text-[10px] text-slate-400">
                    {formatQAR(roundQAR(maturity.due7.reduce((s, c) => s + c.amountQAR, 0)))}
                  </div>
                </div>
              </LiquidCard>
              <LiquidCard className="p-3.5 border-cyan-500/30 flex items-center justify-between">
                <div className="flex items-center gap-2 text-cyan-200 text-xs font-semibold">
                  <CalendarClock className="w-4 h-4" />
                  Maturing 8 – 30 Days
                </div>
                <div className="text-right tabular-nums">
                  <div className="text-sm font-bold text-cyan-300">{maturity.due30.length}</div>
                  <div className="text-[10px] text-slate-400">
                    {formatQAR(roundQAR(maturity.due30.reduce((s, c) => s + c.amountQAR, 0)))}
                  </div>
                </div>
              </LiquidCard>
            </div>
          )}

          <LiquidCard className="p-4 space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={chequeSearch}
                  onChange={e => setChequeSearch(e.target.value)}
                  placeholder="Search cheque #, party, bank..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-white"
                />
              </div>
              <select
                value={chequeDirFilter}
                onChange={e => setChequeDirFilter(e.target.value as 'ALL' | 'Received' | 'Issued')}
                className="px-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-slate-200"
              >
                <option value="ALL">All Directions</option>
                <option value="Received">Received (PDC In)</option>
                <option value="Issued">Issued (PDC Out)</option>
              </select>
              <select
                value={chequeStatusFilter}
                onChange={e => setChequeStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-slate-200"
              >
                <option value="ALL">All Statuses</option>
                <option value="Issued">Issued / Held</option>
                <option value="Presented">Presented</option>
                <option value="Cleared">Cleared</option>
                <option value="Bounced">Bounced</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Cheque #</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Maturity / Issue</th>
                    <th className="py-2 pr-3">Party / Bank</th>
                    <th className="py-2 pr-3 text-right">Amount</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Journals</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {filteredCheques.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        No cheques or PDC records found.
                      </td>
                    </tr>
                  ) : (
                    filteredCheques.map(c => {
                      const open = c.status === 'Issued' || c.status === 'Presented';
                      const isOverdue = open && c.chequeDate < todayISO;
                      return (
                        <tr key={c.id} className="hover:bg-white/[0.03]">
                          <td className="py-2.5 pr-3 font-mono font-semibold text-white whitespace-nowrap">{c.chequeNo}</td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                                c.direction === 'Received'
                                  ? 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35'
                                  : 'bg-purple-500/15 text-purple-200 border-purple-500/35'
                              }`}
                            >
                              {c.direction}{c.isPdc ? ' PDC' : ''}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            <div className={isOverdue ? 'text-rose-300 font-semibold' : 'text-slate-200'}>
                              {formatDDMMYYYY(c.chequeDate)}
                            </div>
                            <div className="text-[10px] text-slate-400">Entry {formatDDMMYYYY(c.issueDate)}</div>
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="text-slate-200">{c.partyName}</div>
                            <div className="text-[10px] text-slate-400">{c.bankName}</div>
                          </td>
                          <td className="py-2.5 pr-3 text-right tabular-nums font-semibold text-white whitespace-nowrap">
                            {formatQAR(c.amountQAR)}
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${CHEQUE_BADGE[c.status]}`}>
                              {c.status}
                            </span>
                            {c.statusReason && <div className="text-[10px] text-rose-300 max-w-[140px] truncate">{c.statusReason}</div>}
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap">
                            <div className="flex flex-col gap-0.5 text-[10px] font-mono">
                              {c.creationJournalId && (
                                <button type="button" onClick={() => setInspectJournalId(c.creationJournalId!)} className="text-left text-cyan-300 hover:underline">
                                  Init: {c.creationJournalDocNo}
                                </button>
                              )}
                              {c.clearJournalId && (
                                <button type="button" onClick={() => setInspectJournalId(c.clearJournalId!)} className="text-left text-emerald-300 hover:underline">
                                  Clr: {c.clearJournalDocNo}
                                </button>
                              )}
                              {c.reversalJournalId && (
                                <button type="button" onClick={() => setInspectJournalId(c.reversalJournalId!)} className="text-left text-rose-300 hover:underline">
                                  Rev: {c.reversalJournalDocNo}
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            {canPost && open && (
                              <div className="inline-flex items-center gap-1">
                                {c.status === 'Issued' && (
                                  <button
                                    type="button"
                                    onClick={() => setChequeTransition({ cheque: c, nextStatus: 'Presented' })}
                                    className="px-2 py-1 rounded-lg text-[10px] font-semibold border border-amber-500/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                                  >
                                    Present
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setChequeTransition({ cheque: c, nextStatus: 'Cleared' })}
                                  className="px-2 py-1 rounded-lg text-[10px] font-semibold border border-emerald-500/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                                >
                                  Clear
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setChequeTransition({ cheque: c, nextStatus: 'Bounced' })}
                                  className="px-2 py-1 rounded-lg text-[10px] font-semibold border border-rose-500/35 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                                >
                                  Bounce
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setChequeTransition({ cheque: c, nextStatus: 'Cancelled' })}
                                  className="px-2 py-1 rounded-lg text-[10px] font-semibold border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10"
                                >
                                  Cancel
                                </button>
                              </div>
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
        </div>
      )}

      {/* TAB 4: INTER-BANK TRANSFERS */}
      {activeTab === 'transfers' && (
        <LiquidCard className="p-4">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                  <th className="py-2 pr-3">Voucher</th>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">From Account</th>
                  <th className="py-2 pr-3">To Account</th>
                  <th className="py-2 pr-3 text-right">Amount</th>
                  <th className="py-2 pr-3 text-right">Bank Charges</th>
                  <th className="py-2 pr-3">Ref</th>
                  <th className="py-2 text-right">Journal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 tabular-nums">
                {transfers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      No inter-bank transfers posted yet.
                    </td>
                  </tr>
                ) : (
                  transfers.map(t => (
                    <tr key={t.id} className="hover:bg-white/[0.03]">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-white whitespace-nowrap">{t.docNo}</td>
                      <td className="py-2.5 pr-3 text-slate-300 whitespace-nowrap">{formatDDMMYYYY(t.transferDate)}</td>
                      <td className="py-2.5 pr-3 text-slate-200">{t.fromBankLabel}</td>
                      <td className="py-2.5 pr-3 text-slate-200">{t.toBankLabel}</td>
                      <td className="py-2.5 pr-3 text-right font-semibold text-emerald-200 whitespace-nowrap">{formatQAR(t.amountQAR)}</td>
                      <td className="py-2.5 pr-3 text-right text-amber-200 whitespace-nowrap">
                        {t.bankChargesQAR ? formatQAR(t.bankChargesQAR) : '—'}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-slate-400">{t.referenceNo || '—'}</td>
                      <td className="py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setInspectJournalId(t.journalId)}
                          className="inline-flex items-center gap-1 font-mono text-[11px] text-cyan-300 hover:underline"
                        >
                          {t.journalDocNo}
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </LiquidCard>
      )}

      {/* TAB 5: PETTY CASH & VISA GL INTEGRATIONS */}
      {activeTab === 'integrations' && (
        <div className="space-y-5">
          {/* Petty Cash Statements */}
          <LiquidCard className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-cyan-300" />
                  Petty Cash Statements → GL (Read-Only Feed)
                </h3>
                <p className="text-[11px] text-slate-400">
                  Approved & Closed monthly petty cash statements from FinanceView can be posted once to GL grouped by Head of Account.
                </p>
              </div>
              <span className="text-[11px] text-slate-400">{eligiblePettyCash.length} eligible</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Period</th>
                    <th className="py-2 pr-3">Department</th>
                    <th className="py-2 pr-3 text-right">Receipts</th>
                    <th className="py-2 pr-3 text-right">Payments</th>
                    <th className="py-2 pr-3">HR Status</th>
                    <th className="py-2 text-right">GL Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 tabular-nums">
                  {eligiblePettyCash.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">
                        No Approved or Closed petty cash statements available.
                      </td>
                    </tr>
                  ) : (
                    eligiblePettyCash.map(stmt => {
                      const posted = pettyCashPostingMap.get(stmt.id);
                      return (
                        <tr key={stmt.id}>
                          <td className="py-2.5 pr-3 font-semibold text-white">{stmt.periodLabel}</td>
                          <td className="py-2.5 pr-3 text-slate-300">{stmt.department}</td>
                          <td className="py-2.5 pr-3 text-right text-emerald-200">{formatQAR(stmt.totalReceipts || 0)}</td>
                          <td className="py-2.5 pr-3 text-right text-amber-200">{formatQAR(stmt.totalPayments || 0)}</td>
                          <td className="py-2.5 pr-3">
                            <span className="px-2 py-0.5 rounded text-[10px] border border-white/15 bg-white/5 text-slate-200">
                              {stmt.status}
                            </span>
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            {posted ? (
                              <button
                                type="button"
                                onClick={() => setInspectJournalId(posted.journalId)}
                                className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-300 hover:underline"
                              >
                                Posted ({posted.journalDocNo})
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            ) : canPost ? (
                              <button
                                type="button"
                                onClick={() => setPostingPettyCash(stmt)}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-cyan-500/20 text-cyan-200 border border-cyan-500/35 hover:bg-cyan-500/30"
                              >
                                Post statement to GL
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-500">Not posted</span>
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

          {/* Visa Requisitions Policy + Queue */}
          <LiquidCard className="p-4 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <h3 className="text-sm font-bold text-white">Visa Requisitions → GL (Prepaid Amortisation or Direct Expense)</h3>
                <p className="text-[11px] text-slate-400">
                  Approved, Disbursed, or Completed visa requisitions from the existing module posted idempotently.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-1 rounded-lg bg-slate-900/70 border border-white/10 text-[11px] text-slate-200">
                  Policy default:{' '}
                  <strong className="text-cyan-300">
                    {effectiveVisaRule.value.enabled
                      ? `Prepaid & Amortise (${effectiveVisaRule.value.defaultMonths} months)`
                      : 'Direct Expense'}
                  </strong>
                </span>
                {onSelectSubModule && (
                  <button
                    type="button"
                    onClick={() => onSelectSubModule('acc-rules')}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-200 cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Configure in Rules &amp; Rates
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Requisition #</th>
                    <th className="py-2 pr-3">Date / Period</th>
                    <th className="py-2 pr-3">Employees</th>
                    <th className="py-2 pr-3 text-right">Amount</th>
                    <th className="py-2 pr-3">HR Status</th>
                    <th className="py-2 text-right">GL Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 tabular-nums">
                  {eligibleVisaReqs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-400">
                        No GM-Approved, Disbursed, or Completed visa requisitions available.
                      </td>
                    </tr>
                  ) : (
                    eligibleVisaReqs.map(req => {
                      const posted = visaReqPostingMap.get(req.id);
                      return (
                        <tr key={req.id}>
                          <td className="py-2.5 pr-3 font-mono font-semibold text-white">{req.reqNumber}</td>
                          <td className="py-2.5 pr-3 text-slate-300">
                            {formatDDMMYYYY(normalizeToIsoDate(req.date))} • {req.periodLabel}
                          </td>
                          <td className="py-2.5 pr-3 text-slate-300">{req.totalEmployees} staff</td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-white">{formatQAR(req.totalAmount || 0)}</td>
                          <td className="py-2.5 pr-3">
                            <span className="px-2 py-0.5 rounded text-[10px] border border-white/15 bg-white/5 text-slate-200">
                              {req.status}
                            </span>
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            {posted ? (
                              <button
                                type="button"
                                onClick={() => setInspectJournalId(posted.journalId)}
                                className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-300 hover:underline"
                              >
                                {posted.mode === 'Prepaid' ? `Prepaid ${posted.amortisationMonths}m` : 'Direct'} ({posted.journalDocNo})
                                <ExternalLink className="w-3 h-3" />
                              </button>
                            ) : canPost ? (
                              <button
                                type="button"
                                onClick={() => setPostingVisaReq(req)}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-purple-500/20 text-purple-100 border border-purple-500/35 hover:bg-purple-500/30"
                              >
                                Post to GL
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-500">Not posted</span>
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

          {/* Prepaid Visa Monthly Amortisation Runner */}
          {activePrepaidVisas.length > 0 && (
            <LiquidCard className="p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white">Prepaid Visa Monthly Amortisation Schedule</h3>
                  <p className="text-[11px] text-slate-400">
                    Releases one monthly tranche from Prepaid Visa GL to Visa Expense GL (idempotent per period).
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <label className="text-[11px] text-slate-400">Target Period</label>
                  <select
                    value={amortPeriodId}
                    onChange={e => setAmortPeriodId(e.target.value)}
                    className="px-3 py-1.5 rounded-xl bg-slate-900/70 border border-white/10 text-xs text-white"
                  >
                    {openPeriods.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.label} ({p.monthKey})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-slate-400">
                      <th className="py-2 pr-3">Visa Requisition</th>
                      <th className="py-2 pr-3 text-right">Original</th>
                      <th className="py-2 pr-3 text-center">Posted Months</th>
                      <th className="py-2 pr-3 text-right">Amortised</th>
                      <th className="py-2 pr-3 text-right">Remaining</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 tabular-nums">
                    {activePrepaidVisas.map(({ parent, done, amortised, remaining }) => {
                      const targetPeriod = openPeriods.find(p => p.id === amortPeriodId);
                      const alreadyForMonth = targetPeriod ? done.some(d => d.monthKey === targetPeriod.monthKey) : false;
                      return (
                        <tr key={parent.id}>
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold text-white">{parent.sourceLabel}</div>
                            <div className="text-[10px] font-mono text-slate-400">{parent.journalDocNo}</div>
                          </td>
                          <td className="py-2.5 pr-3 text-right text-slate-200">{formatQAR(parent.amountQAR)}</td>
                          <td className="py-2.5 pr-3 text-center text-cyan-200">
                            {done.length} / {parent.amortisationMonths}
                          </td>
                          <td className="py-2.5 pr-3 text-right text-emerald-200">{formatQAR(amortised)}</td>
                          <td className="py-2.5 pr-3 text-right font-semibold text-white">{formatQAR(remaining)}</td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            {remaining <= 0.01 ? (
                              <span className="px-2 py-0.5 rounded text-[10px] border border-emerald-500/35 bg-emerald-500/15 text-emerald-200">
                                Fully Amortised
                              </span>
                            ) : alreadyForMonth ? (
                              <span className="px-2 py-0.5 rounded text-[10px] border border-cyan-500/35 bg-cyan-500/15 text-cyan-200">
                                Posted for {targetPeriod?.monthKey}
                              </span>
                            ) : canPost ? (
                              <button
                                type="button"
                                disabled={!targetPeriod || busyKey === `amort_${parent.id}`}
                                onClick={() => void handlePostVisaAmort(parent)}
                                className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/20 text-emerald-200 border border-emerald-500/35 hover:bg-emerald-500/30 disabled:opacity-40"
                              >
                                {busyKey === `amort_${parent.id}` ? 'Posting...' : 'Post Monthly Amortisation'}
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-500">Active</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </LiquidCard>
          )}
        </div>
      )}

      {/* Modals */}
      {bankModalState.open && (
        <BankAccountModal
          existing={bankModalState.existing || null}
          existingAccounts={bankAccounts}
          coaAccounts={accounts}
          settings={settings}
          rateSettings={rateSettings}
          actor={actor}
          onClose={() => setBankModalState({ open: false })}
          onSaved={async msg => {
            setBankModalState({ open: false });
            await handleSuccess(msg, false);
          }}
        />
      )}

      {importForBank && (
        <ImportBankStatementModal
          bankAccount={importForBank}
          actor={actor}
          onClose={() => setImportForBank(null)}
          onImported={async (statementId, msg) => {
            setImportForBank(null);
            setSelectedBankId(importForBank.id);
            setSelectedStatementId(statementId);
            setActiveTab('reconcile');
            await handleSuccess(msg, false);
            await loadLines(statementId);
          }}
        />
      )}

      {showChequeModal && (
        <ChequeFormModal
          bankAccounts={bankAccounts}
          coaAccounts={accounts}
          fiscalYears={fiscalYears}
          periods={periods}
          settings={settings}
          actor={actor}
          onClose={() => setShowChequeModal(false)}
          onCreated={async msg => {
            setShowChequeModal(false);
            await handleSuccess(msg, true);
          }}
        />
      )}

      {chequeTransition && (
        <ChequeTransitionModal
          cheque={chequeTransition.cheque}
          nextStatus={chequeTransition.nextStatus}
          fiscalYears={fiscalYears}
          periods={periods}
          actor={actor}
          onClose={() => setChequeTransition(null)}
          onCompleted={async msg => {
            setChequeTransition(null);
            await handleSuccess(msg, true);
          }}
        />
      )}

      {showTransferModal && (
        <BankTransferModal
          bankAccounts={bankAccounts}
          fiscalYears={fiscalYears}
          periods={periods}
          settings={settings}
          actor={actor}
          onClose={() => setShowTransferModal(false)}
          onPosted={async msg => {
            setShowTransferModal(false);
            await handleSuccess(msg, true);
          }}
        />
      )}

      {postingPettyCash && (
        <PostPettyCashModal
          statement={postingPettyCash}
          coaAccounts={accounts}
          fiscalYears={fiscalYears}
          periods={periods}
          costCentres={costCentres}
          settings={settings}
          actor={actor}
          onClose={() => setPostingPettyCash(null)}
          onSettingsUpdated={onSettingsUpdated}
          onPosted={async msg => {
            setPostingPettyCash(null);
            await handleSuccess(msg, true);
          }}
        />
      )}

      {postingVisaReq && (
        <PostVisaRequisitionModal
          requisition={postingVisaReq}
          coaAccounts={accounts}
          fiscalYears={fiscalYears}
          periods={periods}
          settings={settings}
          rateSettings={rateSettings}
          actor={actor}
          onClose={() => setPostingVisaReq(null)}
          onPosted={async msg => {
            setPostingVisaReq(null);
            await handleSuccess(msg, true);
          }}
        />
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
            await handleSuccess(msg, true);
          }}
        />
      )}
    </div>
  );
};
