import React, { useMemo, useState } from 'react';
import { BookOpen, Download, ExternalLink, Filter } from 'lucide-react';
import { LiquidCard } from '../../design-system/LiquidCard';
import { ApprovalWorkflowConfig, Employee } from '../../types';
import { formatQAR, sanitizeCsvCell } from '../../utils/qatarDateMoney';
import { downloadBlobFile } from '../../utils/printIframe';
import {
  AccAccount,
  AccActor,
  AccBalance,
  AccCostCentreRef,
  AccFiscalYear,
  AccJournalVoucher,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  computeAccountLedger,
  formatDDMMYYYY,
} from '../../services/accounting';
import { JournalDetailModal } from './JournalDetailModal';

interface AccountLedgerViewProps {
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
  canEditDraft: boolean;
  canPostOrReverse: boolean;
  onRefresh: () => Promise<void>;
  onBanner?: (msg: string) => void;
}

export const AccountLedgerView: React.FC<AccountLedgerViewProps> = ({
  accounts,
  fiscalYears,
  periods,
  balances,
  journals,
  settings,
  costCentres,
  workflowConfigs,
  currentUser,
  currentRole,
  actor,
  canEditDraft,
  canPostOrReverse,
  onRefresh,
  onBanner,
}) => {
  const postingAccounts = useMemo(
    () =>
      accounts
        .filter(a => a.level === 'Posting')
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [accounts]
  );

  const [selectedAccountId, setSelectedAccountId] = useState<string>(
    () =>
      postingAccounts.find(a => a.hasTransactions || a.openingDebit > 0 || a.openingCredit > 0)?.id ||
      postingAccounts[0]?.id ||
      ''
  );
  const [selectedFyId, setSelectedFyId] = useState<string>(() => fiscalYears[0]?.id || '');
  const [selectedPeriodId, setSelectedPeriodId] = useState<string>('ALL');
  const [startDate, setStartDate] = useState<string>(() => fiscalYears[0]?.startDate || '');
  const [endDate, setEndDate] = useState<string>(() => fiscalYears[0]?.endDate || '');
  const [costCentreFilter, setCostCentreFilter] = useState<string>('');
  const [drillJournal, setDrillJournal] = useState<AccJournalVoucher | null>(null);

  const selectedFy = useMemo(
    () => fiscalYears.find(y => y.id === selectedFyId) || null,
    [fiscalYears, selectedFyId]
  );

  const fyPeriods = useMemo(
    () =>
      periods
        .filter(p => !selectedFyId || p.fiscalYearId === selectedFyId)
        .sort((a, b) => a.periodNumber - b.periodNumber),
    [periods, selectedFyId]
  );

  const selectedAccount = useMemo(
    () => postingAccounts.find(a => a.id === selectedAccountId) || postingAccounts[0] || null,
    [postingAccounts, selectedAccountId]
  );

  const ledger = useMemo(() => {
    if (!selectedAccount) return null;
    return computeAccountLedger({
      account: selectedAccount,
      fiscalYear: selectedFy,
      fiscalYears,
      periods,
      balances,
      journals,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      costCentreFilter: costCentreFilter || undefined,
    });
  }, [selectedAccount, selectedFy, fiscalYears, periods, balances, journals, startDate, endDate, costCentreFilter]);

  const handleFyChange = (fyId: string) => {
    setSelectedFyId(fyId);
    setSelectedPeriodId('ALL');
    const fy = fiscalYears.find(y => y.id === fyId);
    if (fy) {
      setStartDate(fy.startDate);
      setEndDate(fy.endDate);
    }
  };

  const handlePeriodChange = (pid: string) => {
    setSelectedPeriodId(pid);
    if (pid === 'ALL') {
      if (selectedFy) {
        setStartDate(selectedFy.startDate);
        setEndDate(selectedFy.endDate);
      }
    } else {
      const p = periods.find(x => x.id === pid);
      if (p) {
        setStartDate(p.startDate);
        setEndDate(p.endDate);
      }
    }
  };

  const handleExportCsv = () => {
    if (!ledger) return;
    const headers = [
      'Account Code',
      'Account Name',
      'Date',
      'Voucher #',
      'Type',
      'Period',
      'Narration',
      'Cost Centre',
      'Debit (QAR)',
      'Credit (QAR)',
      'Running Balance (QAR)',
    ];
    const rows: string[][] = [
      [
        ledger.account.code,
        ledger.account.nameEn,
        formatDDMMYYYY(startDate || selectedFy?.startDate || ''),
        'OPENING',
        'Opening',
        '',
        'Brought Forward Opening Balance',
        costCentreFilter || 'All',
        ledger.openingDebit.toFixed(2),
        ledger.openingCredit.toFixed(2),
        ledger.openingBalance.toFixed(2),
      ],
      ...ledger.rows.map(r => [
        ledger.account.code,
        ledger.account.nameEn,
        formatDDMMYYYY(r.journalDate),
        r.docNo,
        r.journalType,
        r.periodLabel,
        r.lineDescription ? `${r.narration} — ${r.lineDescription}` : r.narration,
        r.costCentre || '',
        r.debitQAR.toFixed(2),
        r.creditQAR.toFixed(2),
        r.runningBalance.toFixed(2),
      ]),
    ];
    const csv = [headers, ...rows]
      .map(r => r.map(c => sanitizeCsvCell(String(c ?? ''))).join(','))
      .join('\n');
    downloadBlobFile(
      new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }),
      `account-ledger-${ledger.account.code}-${new Date().toISOString().slice(0, 10)}.csv`
    );
  };

  return (
    <div className="space-y-4">
      <LiquidCard variant="glass" padding="md">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-cyan-400" />
            <div>
              <h3 className="text-sm font-bold text-white">General Ledger Account Inquiry</h3>
              <p className="text-xs text-slate-400">
                Opening balance, chronological posted movements, running balance, and click-through voucher drill-down.
              </p>
            </div>
          </div>
          {ledger && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Ledger CSV</span>
            </button>
          )}
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
          <div className="lg:col-span-2">
            <label className="block text-slate-400 mb-1">GL Posting Account</label>
            <select
              value={selectedAccount?.id || ''}
              onChange={e => setSelectedAccountId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {postingAccounts.map(acc => (
                <option key={acc.id} value={acc.id}>
                  {acc.code} — {acc.nameEn} ({acc.normalBalance})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Fiscal Year</label>
            <select
              value={selectedFyId}
              onChange={e => handleFyChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {fiscalYears.length === 0 && <option value="">No Fiscal Years</option>}
              {fiscalYears.map(fy => (
                <option key={fy.id} value={fy.id}>
                  {fy.code} ({fy.status})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">Period</label>
            <select
              value={selectedPeriodId}
              onChange={e => handlePeriodChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              <option value="ALL">Full Fiscal Year</option>
              {fyPeriods.map(p => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-400 mb-1">From Date</label>
            <input
              type="date"
              value={startDate}
              onChange={e => setStartDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>

          <div>
            <label className="block text-slate-400 mb-1">To Date</label>
            <input
              type="date"
              value={endDate}
              onChange={e => setEndDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
          <Filter className="w-3.5 h-3.5 text-slate-400" />
          <span className="text-slate-400">Cost Centre:</span>
          <select
            value={costCentreFilter}
            onChange={e => setCostCentreFilter(e.target.value)}
            className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-white"
          >
            <option value="">All Cost Centres / Projects</option>
            {costCentres.map(cc => (
              <option key={cc.id} value={cc.name}>
                [{cc.source}] {cc.name}
              </option>
            ))}
          </select>
        </div>
      </LiquidCard>

      {ledger && (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <LiquidCard variant="surface" padding="sm">
              <div className="text-xs text-slate-400">
                Opening Balance ({ledger.normalBalance} Normal)
              </div>
              <div className="text-lg font-black font-mono text-white mt-1">
                {formatQAR(ledger.openingBalance)}
              </div>
              <div className="text-[11px] text-slate-400">As of {formatDDMMYYYY(startDate)}</div>
            </LiquidCard>
            <LiquidCard variant="surface" padding="sm">
              <div className="text-xs text-slate-400">Period Total Debits</div>
              <div className="text-lg font-black font-mono text-emerald-300 mt-1">
                {formatQAR(ledger.periodDebit)}
              </div>
              <div className="text-[11px] text-slate-400">{ledger.rows.length} posted line(s)</div>
            </LiquidCard>
            <LiquidCard variant="surface" padding="sm">
              <div className="text-xs text-slate-400">Period Total Credits</div>
              <div className="text-lg font-black font-mono text-amber-300 mt-1">
                {formatQAR(ledger.periodCredit)}
              </div>
              <div className="text-[11px] text-slate-400">Selected window activity</div>
            </LiquidCard>
            <LiquidCard variant="surface" padding="sm">
              <div className="text-xs text-slate-400">Closing Balance</div>
              <div className="text-lg font-black font-mono text-cyan-300 mt-1">
                {formatQAR(ledger.closingBalance)}
              </div>
              <div className="text-[11px] text-slate-400">As of {formatDDMMYYYY(endDate)}</div>
            </LiquidCard>
          </div>

          {/* Ledger Table */}
          <LiquidCard variant="glass" padding="md">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 uppercase text-[11px]">
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Voucher #</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Narration / Line Detail</th>
                    <th className="py-2.5 px-3">Cost Centre</th>
                    <th className="py-2.5 px-3 text-right">Debit (QAR)</th>
                    <th className="py-2.5 px-3 text-right">Credit (QAR)</th>
                    <th className="py-2.5 px-3 text-right">Running Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {/* Opening Row */}
                  <tr className="bg-slate-900/70 font-semibold">
                    <td className="py-2.5 px-3 font-mono text-slate-300">{formatDDMMYYYY(startDate)}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-400">OPENING</td>
                    <td className="py-2.5 px-3 text-slate-400">B/F</td>
                    <td className="py-2.5 px-3 text-slate-200">
                      Opening Balance Brought Forward ({ledger.account.code} {ledger.account.nameEn})
                    </td>
                    <td className="py-2.5 px-3 text-slate-400">{costCentreFilter || 'All'}</td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-300">
                      {ledger.openingDebit > 0 ? formatQAR(ledger.openingDebit) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-slate-300">
                      {ledger.openingCredit > 0 ? formatQAR(ledger.openingCredit) : '—'}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-cyan-300">
                      {formatQAR(ledger.openingBalance)}
                    </td>
                  </tr>

                  {ledger.rows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        No posted journal movements for {ledger.account.code} in the selected filter range.
                      </td>
                    </tr>
                  ) : (
                    ledger.rows.map(row => (
                      <tr key={row.id} className="hover:bg-slate-800/35">
                        <td className="py-2.5 px-3 font-mono text-slate-300 whitespace-nowrap">
                          {formatDDMMYYYY(row.journalDate)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              const found = journals.find(j => j.id === row.journalId);
                              if (found) setDrillJournal(found);
                            }}
                            className="font-mono font-bold text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1 cursor-pointer hover:underline"
                          >
                            <span>{row.docNo}</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">
                          {row.journalType}
                          {row.status === 'Reversed' ? ' (Rev)' : ''}
                        </td>
                        <td className="py-2.5 px-3 text-slate-200 max-w-md">
                          <div>{row.narration}</div>
                          {row.lineDescription && (
                            <div className="text-[11px] text-slate-400">{row.lineDescription}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300">{row.costCentre || '—'}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-emerald-300 whitespace-nowrap">
                          {row.debitQAR > 0 ? formatQAR(row.debitQAR) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-amber-300 whitespace-nowrap">
                          {row.creditQAR > 0 ? formatQAR(row.creditQAR) : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-white whitespace-nowrap">
                          {formatQAR(row.runningBalance)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-950 border-t border-slate-700 font-bold">
                    <td colSpan={5} className="py-2.5 px-3 text-right text-slate-200">
                      Closing Balance &amp; Period Movements
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-emerald-300">
                      {formatQAR(ledger.periodDebit)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-amber-300">
                      {formatQAR(ledger.periodCredit)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-cyan-300">
                      {formatQAR(ledger.closingBalance)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </LiquidCard>
        </>
      )}

      {drillJournal && (
        <JournalDetailModal
          journal={drillJournal}
          periods={periods}
          settings={settings}
          workflowConfigs={workflowConfigs}
          currentUser={currentUser}
          currentRole={currentRole}
          actor={actor}
          canEdit={canEditDraft}
          canPostOrReverse={canPostOrReverse}
          onClose={() => setDrillJournal(null)}
          onEditDraft={() => setDrillJournal(null)}
          onSelectLinkedJournalId={linkedId => {
            const found = journals.find(j => j.id === linkedId);
            if (found) setDrillJournal(found);
          }}
          onActionCompleted={async msg => {
            await onRefresh();
            if (onBanner) onBanner(msg);
          }}
        />
      )}
    </div>
  );
};
