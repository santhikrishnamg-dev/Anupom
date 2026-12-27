import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Lock,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { ApprovalWorkflowConfig, Employee } from '../../types';
import { formatQAR, roundQAR } from '../../utils/qatarDateMoney';
import {
  AccAccount,
  AccActor,
  AccBalance,
  AccFiscalYear,
  AccJournalVoucher,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  AccYearEndCloseRequest,
  canUserApproveYearEndClose,
  createFiscalYearWithPeriods,
  createYearEndCloseRequest,
  executeYearEndCloseRequest,
  fetchYearEndCloseRequests,
  formatDDMMYYYY,
  previewYearEndClose,
  rejectYearEndCloseRequest,
} from '../../services/accounting';

interface PeriodYearEndCloseModalProps {
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  accounts: AccAccount[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  employees?: Employee[];
  workflowConfigs: ApprovalWorkflowConfig[];
  currentUser?: Employee | null;
  currentRole?: string | null;
  actor: AccActor;
  onClose: () => void;
  onCompleted: (msg: string) => Promise<void>;
}

export const PeriodYearEndCloseModal: React.FC<PeriodYearEndCloseModalProps> = ({
  fiscalYears,
  periods,
  accounts,
  balances,
  journals,
  settings,
  rateSettings,
  workflowConfigs,
  currentUser,
  currentRole,
  actor,
  onClose,
  onCompleted,
}) => {
  const openYears = useMemo(
    () =>
      fiscalYears
        .filter(y => y.status === 'Open')
        .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [fiscalYears]
  );
  const closingYears = useMemo(
    () => fiscalYears.filter(y => y.status === 'Closing'),
    [fiscalYears]
  );

  const [closingFyId, setClosingFyId] = useState<string>(openYears[0]?.id || '');
  const candidateNextYears = useMemo(
    () => fiscalYears.filter(y => y.id !== closingFyId && y.status === 'Open'),
    [fiscalYears, closingFyId]
  );
  const [nextFyId, setNextFyId] = useState<string>(() => {
    const first = fiscalYears.find(
      y => y.id !== (openYears[0]?.id || '') && y.status === 'Open'
    );
    return first?.id || '';
  });

  const [requests, setRequests] = useState<AccYearEndCloseRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(true);
  const [rejectionReasons, setRejectionReasons] = useState<Record<string, string>>({});

  const loadRequests = useCallback(async () => {
    setLoadingRequests(true);
    try {
      const list = await fetchYearEndCloseRequests();
      setRequests(list);
    } catch {
      // Non-blocking; handled during action if offline
    } finally {
      setLoadingRequests(false);
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    if (!closingFyId && openYears.length > 0) {
      setClosingFyId(openYears[0].id);
    }
  }, [closingFyId, openYears]);

  useEffect(() => {
    if (!nextFyId || !candidateNextYears.some(y => y.id === nextFyId)) {
      setNextFyId(candidateNextYears[0]?.id || '');
    }
  }, [candidateNextYears, nextFyId]);

  const preview = useMemo(() => {
    if (!closingFyId) return null;
    try {
      return previewYearEndClose({
        fiscalYearId: closingFyId,
        fiscalYears,
        periods,
        accounts,
        balances,
        journals,
        settings,
        rateSettings,
      });
    } catch {
      return null;
    }
  }, [closingFyId, fiscalYears, periods, accounts, balances, journals, settings, rateSettings]);

  const [transferReserve, setTransferReserve] = useState<boolean>(true);
  const [reserveAmountInput, setReserveAmountInput] = useState<string>(() =>
    preview ? String(preview.suggestedLegalReserveTransferQAR) : '0'
  );
  const [requestNotes, setRequestNotes] = useState<string>('');
  const [creatingNextFy, setCreatingNextFy] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [processingReqId, setProcessingReqId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (preview) {
      setReserveAmountInput(String(preview.suggestedLegalReserveTransferQAR));
    }
  }, [preview?.fiscalYear.id, preview?.suggestedLegalReserveTransferQAR]);

  const pendingRequests = useMemo(
    () => requests.filter(r => r.status === 'Pending'),
    [requests]
  );

  const hasPendingForSelectedFy = useMemo(
    () => pendingRequests.some(r => r.fiscalYearId === closingFyId),
    [pendingRequests, closingFyId]
  );

  const handleQuickCreateNextFy = async () => {
    if (!preview) return;
    setCreatingNextFy(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const baseStartYear = Number(preview.fiscalYear.startDate.slice(0, 4)) + 1;
      const created = await createFiscalYearWithPeriods({
        startYear: baseStartYear,
        startMonth: preview.fiscalYear.startMonth,
        existingYears: fiscalYears,
        actor,
      });
      await onCompleted(`Created next Fiscal Year ${created.fiscalYear.code}.`);
      setNextFyId(created.fiscalYear.id);
      setSuccessMsg(`Created next Fiscal Year ${created.fiscalYear.code}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not create next Fiscal Year.');
    } finally {
      setCreatingNextFy(false);
    }
  };

  const handleSubmitRequest = async () => {
    if (!preview || !nextFyId) return;
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const created = await createYearEndCloseRequest({
        fiscalYearId: closingFyId,
        nextFiscalYearId: nextFyId,
        transferLegalReserve: transferReserve,
        legalReserveTransferAmountQAR: roundQAR(Number(reserveAmountInput || 0)),
        notes: requestNotes,
        rateSettings,
        actor,
      });
      setRequestNotes('');
      await loadRequests();
      await onCompleted(
        `Submitted Year-End Close request ${created.id} for ${created.fiscalYearCode}. Another authorized approver must sign off and execute it.`
      );
      setSuccessMsg(
        `Year-End Close request submitted for ${created.fiscalYearCode}. A different authorized Checker must log in to approve and execute.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to submit Year-End Close request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleApproveAndExecute = async (req: AccYearEndCloseRequest) => {
    setProcessingReqId(req.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await executeYearEndCloseRequest({
        requestId: req.id,
        currentUser,
        currentRole,
        workflowConfigs,
        actor,
      });
      await loadRequests();
      await onCompleted(
        `Closed ${res.closedFiscalYear.code}${
          res.closingJournal ? ` (Closing JV ${res.closingJournal.docNo})` : ''
        } and rolled forward ${res.rolledOverAccountCount} Balance Sheet accounts.`
      );
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to approve and execute Year-End Close.');
      await onCompleted('Refreshed Year-End Close status.');
    } finally {
      setProcessingReqId(null);
    }
  };

  const handleRejectRequest = async (req: AccYearEndCloseRequest) => {
    const reason = (rejectionReasons[req.id] || '').trim();
    if (reason.length < 3) {
      setErrorMsg('Enter a rejection reason (at least 3 characters) before rejecting.');
      return;
    }
    setProcessingReqId(req.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await rejectYearEndCloseRequest({
        requestId: req.id,
        reason,
        currentUser,
        currentRole,
        workflowConfigs,
        actor,
      });
      await loadRequests();
      await onCompleted(`Rejected Year-End Close request ${req.id}.`);
      setSuccessMsg(`Rejected Year-End Close request for ${req.fiscalYearCode}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to reject Year-End Close request.');
    } finally {
      setProcessingReqId(null);
    }
  };

  const effectiveReserve =
    transferReserve && preview && preview.netProfitQAR > 0
      ? roundQAR(Math.max(0, Number(reserveAmountInput || 0)))
      : 0;
  const retainedTransfer = preview
    ? roundQAR(preview.netProfitQAR - effectiveReserve)
    : 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Lock className="w-5 h-5 text-amber-400" />
            <div>
              <h3 className="text-base font-black text-white">
                Year-End Close &amp; Balance Rollover (2-Step Maker-Checker)
              </h3>
              <p className="text-xs text-slate-400">
                Maker submits a close request; a distinct authorized Checker logs in to verify fresh ledger balances, lock the FY, and commit the closing JV &amp; rollover.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {closingYears.length > 0 && (
          <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs text-amber-100 flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              Fiscal year(s) currently in <strong>Closing</strong> state:{' '}
              {closingYears.map(y => y.code).join(', ')}. Postings are blocked while closing completes.
            </span>
          </div>
        )}

        {/* SECTION 1: Pending Year-End Close Requests (Checker Execution Step) */}
        <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-amber-400" />
              <span>Pending Year-End Close Approvals ({pendingRequests.length})</span>
            </h4>
            {loadingRequests && (
              <span className="text-[11px] text-slate-400">Refreshing requests...</span>
            )}
          </div>

          {pendingRequests.length === 0 ? (
            <p className="text-xs text-slate-400">
              No pending Year-End Close requests awaiting Checker sign-off.
            </p>
          ) : (
            <div className="space-y-3">
              {pendingRequests.map(req => {
                const perm = canUserApproveYearEndClose({
                  request: req,
                  currentUser,
                  currentRole,
                  workflowConfigs,
                });
                let liveReqPreview: ReturnType<typeof previewYearEndClose> | null = null;
                try {
                  liveReqPreview = previewYearEndClose({
                    fiscalYearId: req.fiscalYearId,
                    fiscalYears,
                    periods,
                    accounts,
                    balances,
                    journals,
                    settings,
                    rateSettings,
                  });
                } catch {
                  liveReqPreview = null;
                }
                const isBusy = processingReqId === req.id;

                return (
                  <div
                    key={req.id}
                    className="p-3.5 rounded-xl bg-slate-900 border border-amber-500/30 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-white">
                          {req.fiscalYearCode} &rarr; {req.nextFiscalYearCode}
                        </span>
                        <span className="ml-2 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[10px] font-bold">
                          Pending Checker Execution
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-400 font-mono">
                        Submitted {formatDDMMYYYY(req.createdAt)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-slate-300">
                      <div>
                        Maker: <strong className="text-white">{req.makerName}</strong> ({req.makerRole})
                      </div>
                      <div>
                        Est. Net Profit:{' '}
                        <strong className="font-mono text-cyan-300">
                          {formatQAR(liveReqPreview?.netProfitQAR ?? req.previewNetProfitQAR)}
                        </strong>
                      </div>
                      <div>
                        Legal Reserve:{' '}
                        <strong className="font-mono text-emerald-300">
                          {req.transferLegalReserve
                            ? formatQAR(req.legalReserveTransferAmountQAR)
                            : 'QAR 0.00 (Skipped)'}
                        </strong>
                      </div>
                    </div>

                    {req.notes && (
                      <div className="text-[11px] text-slate-400 italic">
                        Maker note: &ldquo;{req.notes}&rdquo;
                      </div>
                    )}

                    {liveReqPreview && liveReqPreview.blockingReasons.length > 0 && (
                      <div className="p-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-200">
                        Pre-check blocker: {liveReqPreview.blockingReasons.join(' | ')}
                      </div>
                    )}

                    {!perm.allowed && (
                      <div className="p-2 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-amber-300 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        <span>{perm.reason}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <input
                        type="text"
                        disabled={!perm.allowed || isBusy}
                        value={rejectionReasons[req.id] || ''}
                        onChange={e =>
                          setRejectionReasons(prev => ({ ...prev, [req.id]: e.target.value }))
                        }
                        placeholder="Rejection reason (if rejecting)..."
                        className="flex-1 min-w-[180px] px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white disabled:opacity-50"
                      />
                      <button
                        type="button"
                        disabled={!perm.allowed || isBusy}
                        onClick={() => handleRejectRequest(req)}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        disabled={!perm.allowed || isBusy}
                        onClick={() => handleApproveAndExecute(req)}
                        className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-rose-600 hover:from-amber-500 hover:to-rose-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>
                          {isBusy ? 'Verifying & Closing...' : 'Approve & Execute Year-End Close'}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* SECTION 2: Submit New Year-End Close Request (Maker Step) */}
        {openYears.length === 0 ? (
          <div className="p-6 text-center rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300">
            No Open fiscal years available to submit for Year-End Close.
          </div>
        ) : (
          <div className="space-y-4 text-xs border-t border-slate-800 pt-4">
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">
              Submit New Year-End Close Request (Maker Step)
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Fiscal Year to Close
                </label>
                <select
                  value={closingFyId}
                  onChange={e => setClosingFyId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                >
                  {openYears.map(fy => (
                    <option key={fy.id} value={fy.id}>
                      {fy.code} ({fy.label})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-300 font-semibold mb-1">
                  Rollover Opening Target FY
                </label>
                <div className="flex gap-2">
                  <select
                    value={nextFyId}
                    onChange={e => setNextFyId(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  >
                    <option value="">-- Select Next Open FY --</option>
                    {candidateNextYears.map(fy => (
                      <option key={fy.id} value={fy.id}>
                        {fy.code} ({fy.label})
                      </option>
                    ))}
                  </select>
                  {candidateNextYears.length === 0 && (
                    <button
                      type="button"
                      disabled={creatingNextFy}
                      onClick={handleQuickCreateNextFy}
                      className="px-3 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      <span>{creatingNextFy ? '...' : 'Create Next FY'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {hasPendingForSelectedFy && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-200">
                A Pending Year-End Close request already exists for this Fiscal Year above. Approve or reject it before submitting another.
              </div>
            )}

            {preview && (
              <>
                {preview.blockingReasons.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/35 space-y-1">
                    <div className="font-bold text-rose-200 flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4" />
                      <span>Pre-Close Checks Blocked Submission</span>
                    </div>
                    <ul className="list-disc list-inside text-rose-200/90 space-y-0.5">
                      {preview.blockingReasons.map((r, i) => (
                        <li key={i}>{r}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {preview.openPeriodsCount > 0 && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200">
                    Note: {preview.openPeriodsCount} period(s) in {preview.fiscalYear.code} are still Open. Recommended practice is to Soft-close or Hard-close periods 1–11 and Soft-close period 12 before locking the fiscal year.
                  </div>
                )}

                {/* P&L Summary */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                    <div className="text-slate-400 text-[11px]">Total FY Revenue (Preview)</div>
                    <div className="text-sm font-black font-mono text-emerald-300 mt-1">
                      {formatQAR(preview.totalRevenueQAR)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                    <div className="text-slate-400 text-[11px]">Total COGS &amp; Expenses (Preview)</div>
                    <div className="text-sm font-black font-mono text-amber-300 mt-1">
                      {formatQAR(preview.totalExpenseAndCogsQAR)}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                    <div className="text-slate-400 text-[11px]">Net Profit / (Loss) (Preview)</div>
                    <div
                      className={`text-sm font-black font-mono mt-1 ${
                        preview.netProfitQAR >= 0 ? 'text-cyan-300' : 'text-rose-300'
                      }`}
                    >
                      {formatQAR(preview.netProfitQAR)}
                    </div>
                  </div>
                </div>

                {/* Statutory Legal Reserve Prompt */}
                <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-white flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 text-cyan-400" />
                      <span>Statutory / Legal Reserve Appropriation</span>
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      Rule: {preview.legalReservePct}% of Net Profit up to {preview.legalReserveCapPct}% of Capital
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-slate-300">
                    <div>
                      Paid-Up Share Capital:{' '}
                      <strong className="font-mono text-white">
                        {formatQAR(preview.shareCapitalQAR)}
                      </strong>
                    </div>
                    <div>
                      Current Legal Reserve:{' '}
                      <strong className="font-mono text-white">
                        {formatQAR(preview.currentLegalReserveQAR)}
                      </strong>
                    </div>
                    <div>
                      Remaining Cap Room:{' '}
                      <strong className="font-mono text-cyan-300">
                        {formatQAR(preview.remainingCapRoomQAR)}
                      </strong>
                    </div>
                  </div>

                  {preview.netProfitQAR > 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <label className="inline-flex items-center gap-2 text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={transferReserve}
                          onChange={e => setTransferReserve(e.target.checked)}
                          className="rounded border-slate-600"
                        />
                        <span>
                          Transfer to Statutory / Legal Reserve ({preview.legalReserveAccountId})
                        </span>
                      </label>
                      {transferReserve && (
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400">Amount (QAR):</span>
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            max={preview.netProfitQAR}
                            value={reserveAmountInput}
                            onChange={e => setReserveAmountInput(e.target.value)}
                            className="w-36 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono text-right"
                          />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-slate-400 text-[11px]">
                      Net Profit is zero or negative; no legal reserve transfer applies.
                    </div>
                  )}

                  <div className="pt-1 border-t border-slate-800 flex flex-wrap justify-between text-[11px] text-slate-300">
                    <span>
                      Est. Net Transfer to Retained Earnings ({preview.retainedEarningsAccountId}):
                    </span>
                    <strong className="font-mono text-emerald-300">
                      {formatQAR(retainedTransfer)}
                    </strong>
                  </div>
                  <div className="flex flex-wrap justify-between text-[11px] text-slate-400">
                    <span>Balance Sheet Accounts Rolling Forward:</span>
                    <strong className="font-mono text-white">
                      {preview.balanceSheetRollover.length} accounts (recomputed live on execution)
                    </strong>
                  </div>
                </div>

                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    Maker Notes for Executive Sign-Off (Optional)
                  </label>
                  <input
                    type="text"
                    value={requestNotes}
                    onChange={e => setRequestNotes(e.target.value)}
                    placeholder="e.g., Audit adjustments posted, depreciation run complete through P12..."
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
              </>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            Close
          </button>
          {openYears.length > 0 && (
            <button
              type="button"
              disabled={
                submitting ||
                !preview?.readyToExecute ||
                !nextFyId ||
                hasPendingForSelectedFy
              }
              onClick={handleSubmitRequest}
              className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {submitting ? 'Submitting Request...' : 'Submit Year-End Close Request'}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
