import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { LiquidCard } from '../../design-system/LiquidCard';
import { ApprovalWorkflowConfig, Employee } from '../../types';
import { formatQAR, sanitizeCsvCell } from '../../utils/qatarDateMoney';
import { downloadBlobFile } from '../../utils/printIframe';
import {
  AccAccount,
  AccActor,
  AccCostCentreRef,
  AccFiscalYear,
  AccJournalStatus,
  AccJournalType,
  AccJournalVoucher,
  AccPeriod,
  AccRateSettings,
  AccRecurringTemplate,
  AccSettings,
  formatDDMMYYYY,
  generateVoucherFromRecurringTemplate,
  toggleRecurringTemplateActive,
} from '../../services/accounting';
import { JournalDetailModal } from './JournalDetailModal';
import { JournalEntryModal } from './JournalEntryModal';

interface JournalVouchersViewProps {
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  journals: AccJournalVoucher[];
  recurringTemplates: AccRecurringTemplate[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  costCentres: AccCostCentreRef[];
  workflowConfigs: ApprovalWorkflowConfig[];
  currentUser?: Employee | null;
  currentRole: string;
  actor: AccActor;
  canCreateDraft: boolean;
  canPostOrReverse: boolean;
  onRefresh: () => Promise<void>;
}

const STATUS_BADGE: Record<AccJournalStatus, string> = {
  Draft: 'bg-slate-700/60 text-slate-200 border-slate-600',
  'Pending Approval': 'bg-amber-500/20 text-amber-200 border-amber-500/40',
  Posted: 'bg-emerald-500/20 text-emerald-200 border-emerald-500/40',
  Reversed: 'bg-purple-500/20 text-purple-200 border-purple-500/40',
  Rejected: 'bg-rose-500/20 text-rose-200 border-rose-500/40',
};

export const JournalVouchersView: React.FC<JournalVouchersViewProps> = ({
  accounts,
  fiscalYears,
  periods,
  journals,
  recurringTemplates,
  settings,
  rateSettings,
  costCentres,
  workflowConfigs,
  currentUser,
  currentRole,
  actor,
  canCreateDraft,
  canPostOrReverse,
  onRefresh,
}) => {
  const [subTab, setSubTab] = useState<'register' | 'recurring'>('register');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AccJournalStatus>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | AccJournalType>('ALL');
  const [fyFilter, setFyFilter] = useState<string>('ALL');
  const [periodFilter, setPeriodFilter] = useState<string>('ALL');

  const [showEntryModal, setShowEntryModal] = useState(false);
  const [entryInitialType, setEntryInitialType] = useState<AccJournalType>('Manual');
  const [editingDraft, setEditingDraft] = useState<AccJournalVoucher | null>(null);
  const [selectedJournal, setSelectedJournal] = useState<AccJournalVoucher | null>(null);

  const [recurringPeriodId, setRecurringPeriodId] = useState<string>(
    () => periods.find(p => p.status === 'Open')?.id || ''
  );
  const [generatingId, setGeneratingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const openPeriods = useMemo(
    () => periods.filter(p => p.status === 'Open').sort((a, b) => a.startDate.localeCompare(b.startDate)),
    [periods]
  );

  const filteredJournals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return journals.filter(j => {
      if (statusFilter !== 'ALL' && j.status !== statusFilter) return false;
      if (typeFilter !== 'ALL' && j.journalType !== typeFilter) return false;
      if (fyFilter !== 'ALL' && j.fiscalYearId !== fyFilter) return false;
      if (periodFilter !== 'ALL' && j.periodId !== periodFilter) return false;
      if (!q) return true;
      return (
        j.docNo.toLowerCase().includes(q) ||
        j.narration.toLowerCase().includes(q) ||
        (j.referenceNo || '').toLowerCase().includes(q) ||
        j.makerName.toLowerCase().includes(q) ||
        j.lines.some(l => l.accountCode.toLowerCase().includes(q) || l.accountNameEn.toLowerCase().includes(q))
      );
    });
  }, [journals, search, statusFilter, typeFilter, fyFilter, periodFilter]);

  const kpis = useMemo(() => {
    const pending = journals.filter(j => j.status === 'Pending Approval').length;
    const posted = journals.filter(j => j.status === 'Posted');
    const postedVolume = posted.reduce((s, j) => s + j.totalDebitQAR, 0);
    const activeTemplates = recurringTemplates.filter(t => t.active).length;
    return {
      totalCount: journals.length,
      pendingCount: pending,
      postedCount: posted.length,
      postedVolume,
      activeTemplates,
    };
  }, [journals, recurringTemplates]);

  const handleExportCsv = () => {
    const headers = [
      'Doc No',
      'Type',
      'Status',
      'Date',
      'Period',
      'Fiscal Year',
      'Currency',
      'Rate',
      'Debit QAR',
      'Credit QAR',
      'Narration',
      'Maker',
      'Checker',
    ];
    const rows = filteredJournals.map(j => [
      j.docNo,
      j.journalType,
      j.status,
      formatDDMMYYYY(j.journalDate),
      j.periodLabel,
      j.fiscalYearCode,
      j.currency,
      j.exchangeRate.toFixed(4),
      j.totalDebitQAR.toFixed(2),
      j.totalCreditQAR.toFixed(2),
      j.narration,
      j.makerName,
      j.checkerName || '',
    ]);
    const csv = [headers, ...rows]
      .map(r => r.map(c => sanitizeCsvCell(String(c ?? ''))).join(','))
      .join('\n');
    downloadBlobFile(
      new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }),
      `journal-register-${new Date().toISOString().slice(0, 10)}.csv`
    );
  };

  const handleGenerateFromTemplate = async (tpl: AccRecurringTemplate) => {
    const targetPeriod = periods.find(p => p.id === recurringPeriodId) || openPeriods[0];
    if (!targetPeriod) {
      setBanner({ type: 'error', text: 'No Open accounting period available for recurring generation.' });
      return;
    }
    const targetFy = fiscalYears.find(y => y.id === targetPeriod.fiscalYearId);
    if (!targetFy) {
      setBanner({ type: 'error', text: 'Fiscal year for the selected period was not found.' });
      return;
    }

    setGeneratingId(tpl.id);
    setBanner(null);
    try {
      const created = await generateVoucherFromRecurringTemplate({
        template: tpl,
        period: targetPeriod,
        fiscalYear: targetFy,
        accounts,
        existingJournals: journals,
        workflowConfigs,
        settings,
        actor,
      });
      await onRefresh();
      setBanner({
        type: 'success',
        text: `Generated ${created.status} voucher ${created.docNo} from "${tpl.templateName}" for ${targetPeriod.label}.`,
      });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Failed to generate recurring voucher.' });
    } finally {
      setGeneratingId(null);
    }
  };

  const handleToggleTemplate = async (tpl: AccRecurringTemplate) => {
    try {
      await toggleRecurringTemplateActive(tpl, !tpl.active, actor);
      await onRefresh();
      setBanner({
        type: 'success',
        text: `Template "${tpl.templateName}" ${!tpl.active ? 'activated' : 'paused'}.`,
      });
    } catch (err: any) {
      setBanner({ type: 'error', text: err?.message || 'Could not update template.' });
    }
  };

  return (
    <div className="space-y-4">
      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs flex items-center justify-between gap-3 ${
            banner.type === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : 'bg-rose-500/10 border-rose-500/35 text-rose-200'
          }`}
        >
          <span>{banner.text}</span>
          <button type="button" onClick={() => setBanner(null)} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <LiquidCard variant="surface" padding="sm">
          <div className="text-xs text-slate-400">Journal Vouchers</div>
          <div className="text-xl font-black text-white mt-1">{kpis.totalCount}</div>
          <div className="text-[11px] text-cyan-300 mt-0.5">{kpis.postedCount} posted to ledger</div>
        </LiquidCard>
        <LiquidCard variant="surface" padding="sm">
          <div className="text-xs text-slate-400">Awaiting Checker Approval</div>
          <div className="text-xl font-black text-amber-300 mt-1">{kpis.pendingCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Maker != Checker enforced</div>
        </LiquidCard>
        <LiquidCard variant="surface" padding="sm">
          <div className="text-xs text-slate-400">Active Posted Volume</div>
          <div className="text-xl font-black text-emerald-300 font-mono mt-1">{formatQAR(kpis.postedVolume)}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Balanced QAR debits</div>
        </LiquidCard>
        <LiquidCard variant="surface" padding="sm">
          <div className="text-xs text-slate-400">Recurring Templates</div>
          <div className="text-xl font-black text-white mt-1">{recurringTemplates.length}</div>
          <div className="text-[11px] text-emerald-300 mt-0.5">{kpis.activeTemplates} active monthly schedules</div>
        </LiquidCard>
      </div>

      {/* Controls Bar */}
      <LiquidCard variant="glass" padding="md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSubTab('register')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border cursor-pointer ${
                subTab === 'register'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/60 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Journal Register ({filteredJournals.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('recurring')}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border cursor-pointer ${
                subTab === 'recurring'
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/60 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Recurring Templates ({recurringTemplates.length})</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {subTab === 'register' && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            )}
            {canCreateDraft && (
              <button
                type="button"
                onClick={() => {
                  setEditingDraft(null);
                  setEntryInitialType(subTab === 'recurring' ? 'Recurring' : 'Manual');
                  setShowEntryModal(true);
                }}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-500 hover:to-teal-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{subTab === 'recurring' ? 'New JV / Template' : 'New Journal Voucher'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Register Filters */}
        {subTab === 'register' && (
          <div className="space-y-4 mt-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
              <div className="relative lg:col-span-2">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search JV#, narration, account code, maker..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>

              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value as any)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                <option value="ALL">All Statuses</option>
                <option value="Draft">Draft</option>
                <option value="Pending Approval">Pending Approval</option>
                <option value="Posted">Posted</option>
                <option value="Reversed">Reversed</option>
                <option value="Rejected">Rejected</option>
              </select>

              <select
                value={typeFilter}
                onChange={e => setTypeFilter(e.target.value as any)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                <option value="ALL">All Types</option>
                <option value="Manual">Manual</option>
                <option value="Recurring">Recurring</option>
                <option value="Reversing">Reversing</option>
                <option value="Adjusting">Adjusting</option>
                <option value="Closing">Closing</option>
              </select>

              <select
                value={periodFilter}
                onChange={e => setPeriodFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                <option value="ALL">All Periods</option>
                {periods
                  .filter(p => fyFilter === 'ALL' || p.fiscalYearId === fyFilter)
                  .map(p => (
                    <option key={p.id} value={p.id}>
                      {p.label} ({p.fiscalYearCode})
                    </option>
                  ))}
              </select>
            </div>

            {fiscalYears.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-400 mr-1">Fiscal Year:</span>
                <button
                  type="button"
                  onClick={() => {
                    setFyFilter('ALL');
                    setPeriodFilter('ALL');
                  }}
                  className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                    fyFilter === 'ALL'
                      ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                      : 'bg-slate-900 text-slate-400 border-slate-800'
                  }`}
                >
                  All FYs
                </button>
                {fiscalYears.map(fy => (
                  <button
                    key={fy.id}
                    type="button"
                    onClick={() => {
                      setFyFilter(fy.id);
                      setPeriodFilter('ALL');
                    }}
                    className={`px-2.5 py-1 rounded-lg border cursor-pointer ${
                      fyFilter === fy.id
                        ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                        : 'bg-slate-900 text-slate-400 border-slate-800'
                    }`}
                  >
                    {fy.code} ({fy.status})
                  </button>
                ))}
              </div>
            )}

            {/* Journal Register Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 uppercase text-[11px]">
                    <th className="py-2.5 px-3">Voucher #</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Period</th>
                    <th className="py-2.5 px-3">Type</th>
                    <th className="py-2.5 px-3">Narration</th>
                    <th className="py-2.5 px-3">Currency</th>
                    <th className="py-2.5 px-3 text-right">Amount (QAR)</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Maker / Checker</th>
                    <th className="py-2.5 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {filteredJournals.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-slate-400">
                        No journal vouchers match the selected filters. Click &ldquo;New Journal Voucher&rdquo; to create one.
                      </td>
                    </tr>
                  ) : (
                    filteredJournals.map(jv => (
                      <tr
                        key={jv.id}
                        onClick={() => setSelectedJournal(jv)}
                        className="hover:bg-slate-800/40 cursor-pointer transition"
                      >
                        <td className="py-2.5 px-3 font-mono font-bold text-cyan-300 whitespace-nowrap">
                          {jv.docNo}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-300 whitespace-nowrap">
                          {formatDDMMYYYY(jv.journalDate)}
                        </td>
                        <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">{jv.periodLabel}</td>
                        <td className="py-2.5 px-3 text-slate-200 whitespace-nowrap">{jv.journalType}</td>
                        <td className="py-2.5 px-3 text-white max-w-xs truncate">{jv.narration}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-300 whitespace-nowrap">
                          {jv.currency}
                          {jv.currency !== 'QAR' ? ` (${jv.exchangeRate})` : ''}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-emerald-300 whitespace-nowrap">
                          {formatQAR(jv.totalDebitQAR)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${STATUS_BADGE[jv.status]}`}>
                            {jv.status}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-300">
                          <div>M: {jv.makerName}</div>
                          {jv.checkerName && <div className="text-emerald-300">C: {jv.checkerName}</div>}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={e => {
                              e.stopPropagation();
                              setSelectedJournal(jv);
                            }}
                            className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold cursor-pointer"
                          >
                            Inspect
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

        {/* Recurring Templates Tab */}
        {subTab === 'recurring' && (
          <div className="space-y-4 mt-4">
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-slate-300">
                Select target Open Period for generating monthly recurring journal drafts:
              </div>
              <select
                value={recurringPeriodId}
                onChange={e => setRecurringPeriodId(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-white"
              >
                {openPeriods.length === 0 ? (
                  <option value="">No Open periods available</option>
                ) : (
                  openPeriods.map(p => (
                    <option key={p.id} value={p.id}>
                      {p.label} ({p.fiscalYearCode})
                    </option>
                  ))
                )}
              </select>
            </div>

            {recurringTemplates.length === 0 ? (
              <div className="p-8 text-center rounded-xl bg-slate-900/50 border border-slate-800 text-xs text-slate-400">
                No monthly recurring templates yet. Click &ldquo;New JV / Template&rdquo;, choose &ldquo;Recurring&rdquo;, and check &ldquo;Save as Monthly Recurring Template&rdquo;.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 uppercase text-[11px]">
                      <th className="py-2.5 px-3">Template Name</th>
                      <th className="py-2.5 px-3">Currency</th>
                      <th className="py-2.5 px-3 text-right">Amount (QAR)</th>
                      <th className="py-2.5 px-3">Day</th>
                      <th className="py-2.5 px-3">Next Due</th>
                      <th className="py-2.5 px-3">Last Generated</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {recurringTemplates.map(tpl => (
                      <tr key={tpl.id} className="hover:bg-slate-800/30">
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-white">{tpl.templateName}</div>
                          <div className="text-[11px] text-slate-400">{tpl.lines.length} lines — {tpl.description}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-300">{tpl.currency}</td>
                        <td className="py-2.5 px-3 text-right font-mono text-emerald-300">
                          {formatQAR(tpl.totalDebitQAR)}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-300">Day {tpl.dayOfMonth}</td>
                        <td className="py-2.5 px-3 font-mono text-cyan-300">{tpl.nextRunMonthKey}</td>
                        <td className="py-2.5 px-3 font-mono text-slate-400">{tpl.lastGeneratedMonthKey || '—'}</td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${
                              tpl.active
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                : 'bg-slate-800 text-slate-400 border-slate-700'
                            }`}
                          >
                            {tpl.active ? 'Active' : 'Paused'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap space-x-1.5">
                          {canCreateDraft && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleToggleTemplate(tpl)}
                                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                              >
                                {tpl.active ? <PauseCircle className="w-3 h-3" /> : <PlayCircle className="w-3 h-3" />}
                                <span>{tpl.active ? 'Pause' : 'Resume'}</span>
                              </button>
                              <button
                                type="button"
                                disabled={!tpl.active || generatingId === tpl.id || openPeriods.length === 0}
                                onClick={() => handleGenerateFromTemplate(tpl)}
                                className="px-3 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>{generatingId === tpl.id ? 'Generating...' : 'Generate JV'}</span>
                              </button>
                            </>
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
      </LiquidCard>

      {showEntryModal && (
        <JournalEntryModal
          existingJournal={editingDraft}
          initialJournalType={entryInitialType}
          accounts={accounts}
          fiscalYears={fiscalYears}
          periods={periods}
          settings={settings}
          rateSettings={rateSettings}
          costCentres={costCentres}
          workflowConfigs={workflowConfigs}
          actor={actor}
          onClose={() => {
            setShowEntryModal(false);
            setEditingDraft(null);
          }}
          onSaved={async msg => {
            await onRefresh();
            setBanner({ type: 'success', text: msg });
          }}
        />
      )}

      {selectedJournal && (
        <JournalDetailModal
          journal={selectedJournal}
          periods={periods}
          settings={settings}
          workflowConfigs={workflowConfigs}
          currentUser={currentUser}
          currentRole={currentRole}
          actor={actor}
          canEdit={canCreateDraft}
          canPostOrReverse={canPostOrReverse}
          onClose={() => setSelectedJournal(null)}
          onEditDraft={jv => {
            setEditingDraft(jv);
            setEntryInitialType(jv.journalType);
            setShowEntryModal(true);
          }}
          onSelectLinkedJournalId={linkedId => {
            const found = journals.find(j => j.id === linkedId);
            if (found) setSelectedJournal(found);
          }}
          onActionCompleted={async msg => {
            await onRefresh();
            setBanner({ type: 'success', text: msg });
          }}
        />
      )}
    </div>
  );
};
