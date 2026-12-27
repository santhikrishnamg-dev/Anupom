import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ExternalLink,
  FileText,
  Lock,
  Paperclip,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { ApprovalWorkflowConfig, Employee } from '../../types';
import { formatQAR, getQatarTodayISO } from '../../utils/qatarDateMoney';
import {
  AccActor,
  AccJournalVoucher,
  AccPeriod,
  AccSettings,
  approveAndPostJournal,
  canUserApproveJournalVoucher,
  formatDDMMYYYY,
  rejectJournalVoucher,
  reversePostedJournalVoucher,
  submitJournalForApproval,
} from '../../services/accounting';

interface JournalDetailModalProps {
  journal: AccJournalVoucher;
  periods: AccPeriod[];
  settings: AccSettings;
  workflowConfigs: ApprovalWorkflowConfig[];
  currentUser?: Employee | null;
  currentRole: string;
  actor: AccActor;
  canEdit: boolean;
  canPostOrReverse: boolean;
  onClose: () => void;
  onEditDraft: (journal: AccJournalVoucher) => void;
  onSelectLinkedJournalId?: (journalId: string) => void;
  onActionCompleted: (message: string) => Promise<void>;
}

const STATUS_BADGE: Record<string, string> = {
  Draft: 'bg-slate-700/60 text-slate-200 border-slate-600',
  'Pending Approval': 'bg-amber-500/20 text-amber-200 border-amber-500/40',
  Posted: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40',
  Reversed: 'bg-purple-500/20 text-purple-200 border-purple-500/40',
  Rejected: 'bg-rose-500/20 text-rose-200 border-rose-500/40',
};

export const JournalDetailModal: React.FC<JournalDetailModalProps> = ({
  journal,
  periods,
  settings,
  workflowConfigs,
  currentUser,
  currentRole,
  actor,
  canEdit,
  canPostOrReverse,
  onClose,
  onEditDraft,
  onSelectLinkedJournalId,
  onActionCompleted,
}) => {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  const [showReverseBox, setShowReverseBox] = useState(false);
  const [reversalPeriodId, setReversalPeriodId] = useState(journal.periodId);
  const [reversalDate, setReversalDate] = useState(getQatarTodayISO());
  const [reversalReason, setReversalReason] = useState('');

  const approvalPerm = useMemo(
    () =>
      canUserApproveJournalVoucher({
        journal,
        currentUser,
        currentRole,
        workflowConfigs,
        settings,
      }),
    [journal, currentUser, currentRole, workflowConfigs, settings]
  );

  const openOrSoftPeriods = useMemo(
    () =>
      periods
        .filter(p => p.status !== 'Hard-close')
        .sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [periods]
  );

  const handleSubmit = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await submitJournalForApproval({
        journalId: journal.id,
        workflowConfigs,
        settings,
        actor,
      });
      await onActionCompleted(`Submitted ${journal.docNo} for Checker approval.`);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to submit voucher.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveAndPost = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await approveAndPostJournal({
        journal,
        currentUser,
        currentRole,
        workflowConfigs,
        settings,
        periods,
        actor,
      });
      const msg = res.autoReversalJournal
        ? `Posted ${res.journal.docNo} to ledger and auto-posted next-period reversal ${res.autoReversalJournal.docNo}.`
        : `Posted ${res.journal.docNo} to General Ledger and updated period balances.`;
      await onActionCompleted(msg);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to post journal voucher.');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await rejectJournalVoucher({
        journalId: journal.id,
        reason: rejectReason,
        actor,
      });
      await onActionCompleted(`Returned ${journal.docNo} to Maker as Rejected.`);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to reject journal voucher.');
    } finally {
      setBusy(false);
    }
  };

  const handleReverse = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const selectedPeriod = periods.find(p => p.id === reversalPeriodId);
      let effDate = reversalDate;
      if (selectedPeriod && (effDate < selectedPeriod.startDate || effDate > selectedPeriod.endDate)) {
        effDate = selectedPeriod.startDate;
      }
      const res = await reversePostedJournalVoucher({
        journalId: journal.id,
        reversalDate: effDate,
        reversalPeriodId,
        reason: reversalReason,
        actor,
      });
      await onActionCompleted(
        `Reversed ${journal.docNo}; created counter-entry ${res.reversalJournal.docNo}.`
      );
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to reverse journal voucher.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <FileText className="w-4 h-4 text-cyan-400" />
              <h3 className="text-base font-black text-white font-mono">{journal.docNo}</h3>
              <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${STATUS_BADGE[journal.status] || STATUS_BADGE.Draft}`}>
                {journal.status}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 border border-cyan-500/30 text-[11px] font-semibold text-cyan-200">
                {journal.journalType}
              </span>
              {journal.autoReverseNextPeriod && (
                <span className="px-2 py-0.5 rounded-md bg-purple-500/15 border border-purple-500/30 text-[11px] font-semibold text-purple-200">
                  Auto-Reverse Next Period
                </span>
              )}
              {(journal.status === 'Posted' || journal.status === 'Reversed') && (
                <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[11px] text-slate-300 inline-flex items-center gap-1">
                  <Lock className="w-3 h-3 text-emerald-400" /> Immutable
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300 mt-1">{journal.narration}</p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Reversal Links */}
        {(journal.reversesDocNo || journal.reversedByDocNo) && (
          <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/30 text-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-purple-200">
              <ArrowLeftRight className="w-4 h-4" />
              {journal.reversesDocNo && (
                <span>
                  Counter-entry reversing{' '}
                  <strong className="font-mono">{journal.reversesDocNo}</strong>
                </span>
              )}
              {journal.reversedByDocNo && (
                <span>
                  Reversed by <strong className="font-mono">{journal.reversedByDocNo}</strong>
                  {journal.reversalReason ? ` — "${journal.reversalReason}"` : ''}
                </span>
              )}
            </div>
            {onSelectLinkedJournalId && (journal.reversesJournalId || journal.reversedByJournalId) && (
              <button
                type="button"
                onClick={() =>
                  onSelectLinkedJournalId((journal.reversedByJournalId || journal.reversesJournalId)!)
                }
                className="px-2.5 py-1 rounded-lg bg-purple-600/40 hover:bg-purple-600/60 text-white text-[11px] font-semibold cursor-pointer"
              >
                View Linked Voucher
              </button>
            )}
          </div>
        )}

        {/* Rejected Banner */}
        {journal.status === 'Rejected' && journal.rejectedReason && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">
            <strong>Returned by {journal.rejectedBy}:</strong> {journal.rejectedReason}
          </div>
        )}

        {/* Metadata Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="text-slate-400 text-[11px]">Journal Date &amp; Period</div>
            <div className="text-white font-semibold mt-0.5">{formatDDMMYYYY(journal.journalDate)}</div>
            <div className="text-cyan-300 text-[11px]">{journal.periodLabel} ({journal.fiscalYearCode})</div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="text-slate-400 text-[11px]">Currency &amp; FX Rate</div>
            <div className="text-white font-mono font-semibold mt-0.5">
              {journal.currency} @ {journal.exchangeRate.toFixed(4)}
            </div>
            <div className="text-slate-400 text-[11px]">Ref: {journal.referenceNo || '—'}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="text-slate-400 text-[11px]">Maker (Prepared By)</div>
            <div className="text-white font-semibold mt-0.5">{journal.makerName}</div>
            <div className="text-slate-400 text-[11px]">{journal.makerRole}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800">
            <div className="text-slate-400 text-[11px]">Checker / Posted By</div>
            <div className="text-white font-semibold mt-0.5">{journal.checkerName || journal.postedBy || 'Pending'}</div>
            <div className="text-slate-400 text-[11px]">
              {journal.postedAt ? formatDDMMYYYY(journal.postedAt) : 'Not posted'}
            </div>
          </div>
        </div>

        {/* Journal Lines */}
        <div className="overflow-x-auto rounded-xl border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-950 border-b border-slate-800 text-slate-400 uppercase text-[11px]">
                <th className="py-2 px-3">#</th>
                <th className="py-2 px-3">GL Account</th>
                <th className="py-2 px-3">Line Narration</th>
                <th className="py-2 px-3">Cost Centre</th>
                {journal.currency !== 'QAR' && (
                  <>
                    <th className="py-2 px-3 text-right">Dr ({journal.currency})</th>
                    <th className="py-2 px-3 text-right">Cr ({journal.currency})</th>
                  </>
                )}
                <th className="py-2 px-3 text-right">Debit (QAR)</th>
                <th className="py-2 px-3 text-right">Credit (QAR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {journal.lines.map(line => (
                <tr key={line.lineNo} className="hover:bg-slate-800/30">
                  <td className="py-2 px-3 font-mono text-slate-400">{line.lineNo}</td>
                  <td className="py-2 px-3">
                    <span className="font-mono text-cyan-300 mr-1.5">{line.accountCode}</span>
                    <span className="text-white font-medium">{line.accountNameEn}</span>
                  </td>
                  <td className="py-2 px-3 text-slate-300">{line.description || '—'}</td>
                  <td className="py-2 px-3 text-slate-300">{line.costCentre || '—'}</td>
                  {journal.currency !== 'QAR' && (
                    <>
                      <td className="py-2 px-3 text-right font-mono text-slate-300">
                        {line.debitForeign > 0 ? line.debitForeign.toFixed(2) : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-slate-300">
                        {line.creditForeign > 0 ? line.creditForeign.toFixed(2) : '—'}
                      </td>
                    </>
                  )}
                  <td className="py-2 px-3 text-right font-mono text-emerald-300">
                    {line.debitQAR > 0 ? formatQAR(line.debitQAR) : '—'}
                  </td>
                  <td className="py-2 px-3 text-right font-mono text-amber-300">
                    {line.creditQAR > 0 ? formatQAR(line.creditQAR) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-950/90 border-t border-slate-700 font-bold">
                <td colSpan={journal.currency !== 'QAR' ? 6 : 4} className="py-2.5 px-3 text-right text-slate-300">
                  Total (QAR)
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-emerald-300">
                  {formatQAR(journal.totalDebitQAR)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-amber-300">
                  {formatQAR(journal.totalCreditQAR)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Attachments */}
        {journal.attachments && journal.attachments.length > 0 && (
          <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2">
            <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
              <Paperclip className="w-3.5 h-3.5 text-cyan-400" />
              <span>Supporting Attachments ({journal.attachments.length})</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {journal.attachments.map(att => (
                <a
                  key={att.id}
                  href={att.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 hover:border-cyan-500/50 text-xs text-cyan-300 inline-flex items-center gap-1.5"
                >
                  <span>{att.name}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              ))}
            </div>
          </div>
        )}

        {/* Inline Reject Box */}
        {showRejectBox && (
          <div className="p-3.5 rounded-xl bg-rose-950/30 border border-rose-500/40 space-y-2 text-xs">
            <label className="block font-bold text-rose-200">Rejection / Return Reason (Required)</label>
            <textarea
              rows={2}
              value={rejectReason}
              onChange={e => setRejectReason(e.target.value)}
              placeholder="Explain what the Maker should correct before resubmitting..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowRejectBox(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleReject}
                className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Rejecting...' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        )}

        {/* Inline Reverse Box */}
        {showReverseBox && (
          <div className="p-3.5 rounded-xl bg-purple-950/30 border border-purple-500/40 space-y-3 text-xs">
            <div className="font-bold text-purple-200">
              Reverse Immutable Posted Voucher ({journal.docNo})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-300 mb-1">Reversal Period</label>
                <select
                  value={reversalPeriodId}
                  onChange={e => {
                    const pid = e.target.value;
                    setReversalPeriodId(pid);
                    const p = openOrSoftPeriods.find(x => x.id === pid);
                    if (p && (reversalDate < p.startDate || reversalDate > p.endDate)) {
                      setReversalDate(p.startDate);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                >
                  {openOrSoftPeriods.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.label} ({p.status})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-300 mb-1">Reversal Date</label>
                <input
                  type="date"
                  value={reversalDate}
                  onChange={e => setReversalDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Reason for Reversal (Required)</label>
              <input
                type="text"
                value={reversalReason}
                onChange={e => setReversalReason(e.target.value)}
                placeholder="e.g., Duplicate accrual or incorrect cost centre allocation"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReverseBox(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleReverse}
                className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Reversing...' : 'Confirm & Post Reversal'}
              </button>
            </div>
          </div>
        )}

        {/* Maker != Checker notice for pending */}
        {journal.status === 'Pending Approval' && !approvalPerm.allowed && approvalPerm.reason && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-amber-300 shrink-0" />
            <span>{approvalPerm.reason}</span>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-3">
          <div className="text-[11px] text-slate-400">
            Idempotency Key: <span className="font-mono text-slate-300">{journal.idempotencyKey}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(journal.status === 'Draft' || journal.status === 'Rejected') && canEdit && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    onClose();
                    onEditDraft(journal);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Edit Draft
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSubmit}
                  className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{busy ? 'Submitting...' : 'Submit for Approval'}</span>
                </button>
              </>
            )}

            {journal.status === 'Pending Approval' && approvalPerm.allowed && canPostOrReverse && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowRejectBox(v => !v)}
                  className="px-3.5 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/35 text-rose-200 border border-rose-500/40 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Reject</span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleApproveAndPost}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{busy ? 'Posting...' : 'Approve & Post to Ledger'}</span>
                </button>
              </>
            )}

            {journal.status === 'Posted' && !journal.reversedByJournalId && canPostOrReverse && (
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowReverseBox(v => !v)}
                className="px-4 py-2 rounded-xl bg-purple-600/80 hover:bg-purple-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reverse Voucher</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
