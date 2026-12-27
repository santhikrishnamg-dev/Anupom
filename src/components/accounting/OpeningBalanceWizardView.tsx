import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Lock,
  Scale,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { LiquidCard } from '../../design-system/LiquidCard';
import { ApproverRef, Employee } from '../../types';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import { createApproverRefFromEmployee } from '../../utils/workflowApproverUtils';
import { EmployeeSearchPicker } from '../EmployeeSearchPicker';
import {
  AccAccount,
  AccActor,
  AccCostCentreRef,
  AccFiscalYear,
  AccPeriod,
  AccSettings,
  formatDDMMYYYY,
  postOpeningBalances,
  PostOpeningBalancesResult,
} from '../../services/accounting';

interface OpeningBalanceWizardViewProps {
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  settings: AccSettings;
  costCentres: AccCostCentreRef[];
  employees: Employee[];
  actor: AccActor;
  canPost: boolean;
  onRefresh: () => Promise<void>;
  onBackToCoa: () => void;
}

interface LineDraft {
  debit: string;
  credit: string;
  costCentre: string;
}

export const OpeningBalanceWizardView: React.FC<OpeningBalanceWizardViewProps> = ({
  accounts,
  fiscalYears,
  periods,
  settings,
  costCentres,
  employees,
  actor,
  canPost,
  onRefresh,
  onBackToCoa,
}) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const openFiscalYears = useMemo(() => fiscalYears.filter(y => y.status === 'Open'), [fiscalYears]);
  const [selectedFyId, setSelectedFyId] = useState<string>(openFiscalYears[0]?.id || '');

  const openPeriodsForFy = useMemo(
    () =>
      periods
        .filter(p => p.fiscalYearId === selectedFyId && p.status === 'Open')
        .sort((a, b) => a.periodNumber - b.periodNumber),
    [periods, selectedFyId]
  );

  const [selectedPeriodId, setSelectedPeriodId] = useState<string>(openPeriodsForFy[0]?.id || '');
  const [asOfDate, setAsOfDate] = useState<string>(
    openPeriodsForFy[0]?.startDate || openFiscalYears[0]?.startDate || getQatarTodayISO()
  );
  const [checkerId, setCheckerId] = useState<string>(settings.approvers.openingBalanceChecker?.employeeId || '');
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [posting, setPosting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PostOpeningBalancesResult | null>(null);

  const activePostingAccounts = useMemo(
    () =>
      accounts
        .filter(a => a.level === 'Posting' && a.active)
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [accounts]
  );

  const [lineMap, setLineMap] = useState<Record<string, LineDraft>>(() => {
    const initial: Record<string, LineDraft> = {};
    accounts
      .filter(a => a.level === 'Posting')
      .forEach(a => {
        initial[a.id] = {
          debit: a.openingDebit > 0 ? String(roundQAR(a.openingDebit)) : '',
          credit: a.openingCredit > 0 ? String(roundQAR(a.openingCredit)) : '',
          costCentre: a.openingCostCentre || '',
        };
      });
    return initial;
  });

  React.useEffect(() => {
    if (!selectedFyId && openFiscalYears.length > 0) {
      setSelectedFyId(openFiscalYears[0].id);
    }
  }, [openFiscalYears, selectedFyId]);

  React.useEffect(() => {
    if (openPeriodsForFy.length > 0 && !openPeriodsForFy.some(p => p.id === selectedPeriodId)) {
      setSelectedPeriodId(openPeriodsForFy[0].id);
      setAsOfDate(openPeriodsForFy[0].startDate);
    }
  }, [openPeriodsForFy, selectedPeriodId]);

  const activeEmployees = useMemo(
    () =>
      employees.filter(e => {
        const s = (e.status || 'Active').toLowerCase();
        return s === 'active' || s === 'probation' || s === 'on leave' || e.is_active === true;
      }),
    [employees]
  );

  const selectedCheckerEmp = useMemo(
    () => activeEmployees.find(e => e.id === checkerId) || null,
    [activeEmployees, checkerId]
  );

  const isSameMakerAndChecker = Boolean(
    selectedCheckerEmp &&
      (selectedCheckerEmp.id === actor.userId ||
        (selectedCheckerEmp.empNo && actor.empNo && selectedCheckerEmp.empNo.trim() === actor.empNo.trim()))
  );

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activePostingAccounts.filter(acc => {
      const matchType = typeFilter === 'ALL' || acc.type === typeFilter;
      const matchSearch =
        !q ||
        acc.code.toLowerCase().includes(q) ||
        acc.nameEn.toLowerCase().includes(q) ||
        (acc.nameAr || '').toLowerCase().includes(q);
      return matchType && matchSearch;
    });
  }, [activePostingAccounts, search, typeFilter]);

  const totals = useMemo(() => {
    let debitSum = 0;
    let creditSum = 0;
    const nonZeroLines: Array<{
      account: AccAccount;
      debit: number;
      credit: number;
      costCentre: string;
    }> = [];

    activePostingAccounts.forEach(acc => {
      const draft = lineMap[acc.id];
      const d = roundQAR(Math.max(0, Number(draft?.debit || 0)));
      const c = roundQAR(Math.max(0, Number(draft?.credit || 0)));
      if (d > 0 || c > 0) {
        debitSum = roundQAR(debitSum + d);
        creditSum = roundQAR(creditSum + c);
        nonZeroLines.push({
          account: acc,
          debit: d,
          credit: c,
          costCentre: draft?.costCentre || '',
        });
      }
    });

    const diff = roundQAR(debitSum - creditSum);
    const missingCc = nonZeroLines.filter(l => l.account.costCentreRequired && !l.costCentre.trim());
    const isBalanced = Math.abs(diff) < 0.005 && debitSum > 0;
    return { debitSum, creditSum, diff, nonZeroLines, missingCc, isBalanced };
  }, [activePostingAccounts, lineMap]);

  const updateLine = (accountId: string, field: keyof LineDraft, value: string) => {
    setLineMap(prev => {
      const cur = prev[accountId] || { debit: '', credit: '', costCentre: '' };
      const next = { ...cur, [field]: value };
      if (field === 'debit' && Number(value) > 0) next.credit = '';
      if (field === 'credit' && Number(value) > 0) next.debit = '';
      return { ...prev, [accountId]: next };
    });
  };

  const handleClearAll = () => {
    setLineMap({});
    setErrorMsg(null);
  };

  const handlePostOpeningBalances = async () => {
    if (!canPost || !selectedCheckerEmp) return;
    setPosting(true);
    setErrorMsg(null);
    try {
      const checkerRef: ApproverRef = createApproverRefFromEmployee(selectedCheckerEmp);
      const res = await postOpeningBalances({
        fiscalYearId: selectedFyId,
        periodId: selectedPeriodId,
        asOfDate,
        lines: totals.nonZeroLines.map(l => ({
          accountId: l.account.id,
          debit: l.debit,
          credit: l.credit,
          costCentre: l.costCentre,
        })),
        checker: checkerRef,
        actor,
      });
      setReceipt(res);
      await onRefresh();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to post opening balances.');
    } finally {
      setPosting(false);
    }
  };

  if (receipt) {
    return (
      <LiquidCard variant="glass" padding="lg">
        <div className="max-w-xl mx-auto text-center space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-300">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-white">Opening Balances Posted Transactionally</h3>
          <p className="text-xs text-slate-300">
            Voucher <span className="font-mono text-cyan-300 font-bold">{receipt.docNo}</span> committed via atomic Firestore transaction for{' '}
            <strong className="text-white">{receipt.fiscalYear.code}</strong> ({receipt.updatedAccountCount} accounts).
          </p>
          <div className="grid grid-cols-2 gap-3 text-xs p-3 rounded-xl bg-slate-900/70 border border-slate-800">
            <div>
              <div className="text-slate-400">Total Debits</div>
              <div className="text-emerald-300 font-mono font-bold">{formatQAR(receipt.totalDebit)}</div>
            </div>
            <div>
              <div className="text-slate-400">Total Credits</div>
              <div className="text-amber-300 font-mono font-bold">{formatQAR(receipt.totalCredit)}</div>
            </div>
          </div>
          <div className="flex justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={onBackToCoa}
              className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer"
            >
              Return to Chart of Accounts
            </button>
          </div>
        </div>
      </LiquidCard>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToCoa}
            className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 hover:bg-slate-800 text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to COA</span>
          </button>
          <div>
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Scale className="w-4 h-4 text-amber-400" />
              <span>Opening Balance Migration Wizard</span>
            </h3>
            <p className="text-xs text-slate-400">
              Enter balanced Debit &amp; Credit opening trial balance figures per active Posting account in QAR.
            </p>
          </div>
        </div>

        {/* Stepper */}
        <div className="flex items-center gap-2 text-xs">
          {[1, 2, 3].map(s => (
            <button
              key={s}
              type="button"
              onClick={() => setStep(s as 1 | 2 | 3)}
              className={`px-3 py-1.5 rounded-xl font-bold border transition cursor-pointer ${
                step === s
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-900/60 text-slate-400 border-slate-800'
              }`}
            >
              Step {s}: {s === 1 ? 'Period & Checker' : s === 2 ? 'Enter Balances' : 'Verify & Post'}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* STEP 1 */}
      {step === 1 && (
        <LiquidCard variant="glass" padding="md">
          <div className="space-y-4 text-xs">
            <h4 className="text-sm font-bold text-white">1. Open Fiscal Year, Period &amp; Checker Designation</h4>
            {openFiscalYears.length === 0 || openPeriodsForFy.length === 0 ? (
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/35 text-amber-200">
                No Open fiscal year or Open period found. Open Accounting Settings &rarr; Company &amp; Fiscal Periods to create a fiscal year with Open periods before posting opening balances.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Open Fiscal Year *</label>
                  <select
                    value={selectedFyId}
                    onChange={e => setSelectedFyId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  >
                    {openFiscalYears.map(fy => (
                      <option key={fy.id} value={fy.id}>
                        {fy.code} ({formatDDMMYYYY(fy.startDate)} – {formatDDMMYYYY(fy.endDate)})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">Open Period *</label>
                  <select
                    value={selectedPeriodId}
                    onChange={e => setSelectedPeriodId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                  >
                    {openPeriodsForFy.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.label} ({formatDDMMYYYY(p.startDate)} – {formatDDMMYYYY(p.endDate)}) — Open
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-300 font-semibold mb-1">
                    Opening As-Of Date (Displayed: {formatDDMMYYYY(asOfDate)})
                  </label>
                  <input
                    type="date"
                    value={asOfDate}
                    onChange={e => setAsOfDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
                  />
                </div>
                <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                  <div className="text-slate-400 text-[11px]">Maker (Current User)</div>
                  <div className="text-white font-bold mt-0.5">
                    {actor.userName} {actor.empNo ? `(#${actor.empNo})` : ''} — {actor.role}
                  </div>
                </div>
                <div className="md:col-span-2">
                  <EmployeeSearchPicker
                    employees={activeEmployees}
                    selectedEmployeeId={checkerId}
                    onSelectEmployee={emp => setCheckerId(emp.id)}
                    label="Verified Checker (Employee Directory — Maker != Checker)"
                  />
                  {isSameMakerAndChecker && (
                    <p className="text-rose-300 text-[11px] mt-1 font-semibold">
                      Maker and Checker cannot be the same employee. Please select a different Checker.
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <button
                type="button"
                disabled={openPeriodsForFy.length === 0}
                onClick={() => setStep(2)}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <span>Next: Enter Opening Balances</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </LiquidCard>
      )}

      {/* STEP 2 */}
      {step === 2 && (
        <LiquidCard variant="glass" padding="md">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Search posting accounts..."
                  className="pl-8 pr-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white w-56"
                />
              </div>
              <select
                value={typeFilter}
                onChange={e => setTypeFilter(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white"
              >
                <option value="ALL">All Types</option>
                <option value="Asset">Asset</option>
                <option value="Liability">Liability</option>
                <option value="Equity">Equity</option>
                <option value="Revenue">Revenue</option>
                <option value="COGS">Cost of Sales</option>
                <option value="OperatingExpense">Operating Expense</option>
                <option value="FinanceOther">Finance &amp; Other</option>
              </select>
            </div>

            <button
              type="button"
              onClick={handleClearAll}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold cursor-pointer"
            >
              Clear All Lines
            </button>
          </div>

          <div className="overflow-x-auto max-h-[55vh] overflow-y-auto border border-slate-800 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-950 z-10 border-b border-slate-800 text-slate-400 uppercase text-[11px]">
                <tr>
                  <th className="py-2.5 px-3">Code</th>
                  <th className="py-2.5 px-3">Posting Account</th>
                  <th className="py-2.5 px-3">Normal</th>
                  <th className="py-2.5 px-3">Opening Debit (QAR)</th>
                  <th className="py-2.5 px-3">Opening Credit (QAR)</th>
                  <th className="py-2.5 px-3">Cost Centre</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {filteredAccounts.map(acc => {
                  const draft = lineMap[acc.id] || { debit: '', credit: '', costCentre: '' };
                  return (
                    <tr key={acc.id} className="hover:bg-slate-900/40">
                      <td className="py-2 px-3 font-mono text-cyan-300 font-bold">{acc.code}</td>
                      <td className="py-2 px-3">
                        <div className="text-white font-semibold">{acc.nameEn}</div>
                        {acc.nameAr && <div className="text-[11px] text-slate-400">{acc.nameAr}</div>}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-400">{acc.normalBalance}</td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          disabled={!canPost}
                          value={draft.debit}
                          onChange={e => updateLine(acc.id, 'debit', e.target.value)}
                          placeholder="0.00"
                          className="w-32 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-right font-mono text-emerald-300 disabled:opacity-60"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          disabled={!canPost}
                          value={draft.credit}
                          onChange={e => updateLine(acc.id, 'credit', e.target.value)}
                          placeholder="0.00"
                          className="w-32 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-right font-mono text-amber-300 disabled:opacity-60"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <select
                          disabled={!canPost}
                          value={draft.costCentre}
                          onChange={e => updateLine(acc.id, 'costCentre', e.target.value)}
                          className={`w-44 px-2 py-1.5 rounded-lg bg-slate-950 border text-xs text-slate-100 ${
                            acc.costCentreRequired && (Number(draft.debit) > 0 || Number(draft.credit) > 0) && !draft.costCentre
                              ? 'border-rose-500'
                              : 'border-slate-700'
                          }`}
                        >
                          <option value="">{acc.costCentreRequired ? 'Required...' : 'Optional'}</option>
                          {costCentres.map(cc => (
                            <option key={cc.id} value={cc.name}>
                              {cc.name} ({cc.source})
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Live Balance Footer */}
          <div className="mt-4 p-4 rounded-xl bg-slate-950/90 border border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <div className="text-slate-400 text-[11px]">Total Debits</div>
                <div className="text-base font-black text-emerald-300 font-mono">{formatQAR(totals.debitSum)}</div>
              </div>
              <div>
                <div className="text-slate-400 text-[11px]">Total Credits</div>
                <div className="text-base font-black text-amber-300 font-mono">{formatQAR(totals.creditSum)}</div>
              </div>
              <div>
                <div className="text-slate-400 text-[11px]">Out-of-Balance Difference</div>
                <div className={`text-base font-black font-mono ${totals.isBalanced ? 'text-emerald-300' : 'text-rose-400'}`}>
                  {formatQAR(totals.diff)}
                </div>
              </div>
              <div>
                <span
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                    totals.isBalanced
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                      : 'bg-rose-500/15 text-rose-300 border-rose-500/35'
                  }`}
                >
                  {totals.isBalanced ? 'Trial Balance Balanced' : 'Must Equal 0.00 Difference'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-3.5 py-2 rounded-xl bg-slate-800 text-slate-200 font-semibold cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                disabled={!totals.isBalanced || totals.missingCc.length > 0}
                onClick={() => setStep(3)}
                className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <span>Review &amp; Post</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </LiquidCard>
      )}

      {/* STEP 3 */}
      {step === 3 && (
        <LiquidCard variant="glass" padding="md">
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div>
                <h4 className="text-sm font-bold text-white">3. Final Verification &amp; Atomic Posting</h4>
                <p className="text-slate-400">
                  As-of {formatDDMMYYYY(asOfDate)} • {totals.nonZeroLines.length} active lines • Checker: {selectedCheckerEmp?.name || 'Not Selected'}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-bold flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Balanced {formatQAR(totals.debitSum)}</span>
              </span>
            </div>

            <div className="overflow-x-auto max-h-72 overflow-y-auto border border-slate-800 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="sticky top-0 bg-slate-950 border-b border-slate-800 text-slate-400 uppercase text-[11px]">
                  <tr>
                    <th className="py-2 px-3">Code</th>
                    <th className="py-2 px-3">Account</th>
                    <th className="py-2 px-3">Cost Centre</th>
                    <th className="py-2 px-3 text-right">Debit (QAR)</th>
                    <th className="py-2 px-3 text-right">Credit (QAR)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {totals.nonZeroLines.map(line => (
                    <tr key={line.account.id}>
                      <td className="py-2 px-3 font-mono text-cyan-300">{line.account.code}</td>
                      <td className="py-2 px-3 text-white">{line.account.nameEn}</td>
                      <td className="py-2 px-3 text-slate-300">{line.costCentre || '—'}</td>
                      <td className="py-2 px-3 text-right font-mono text-emerald-300">
                        {line.debit > 0 ? formatQAR(line.debit) : '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-amber-300">
                        {line.credit > 0 ? formatQAR(line.credit) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {(!canPost || !selectedCheckerEmp || isSameMakerAndChecker) && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 flex items-center gap-2">
                <Lock className="w-4 h-4 shrink-0" />
                <span>
                  {!canPost
                    ? 'Your role has read-only access for posting opening balances.'
                    : 'Return to Step 1 and designate a Checker who is different from the Maker before posting.'}
                </span>
              </div>
            )}

            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 font-semibold cursor-pointer"
              >
                Back to Edit Lines
              </button>
              <button
                type="button"
                disabled={
                  !canPost ||
                  posting ||
                  !totals.isBalanced ||
                  totals.missingCc.length > 0 ||
                  !selectedCheckerEmp ||
                  isSameMakerAndChecker
                }
                onClick={handlePostOpeningBalances}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold shadow-lg cursor-pointer disabled:opacity-50"
              >
                {posting ? 'Posting Transaction...' : 'Post Opening Balances Atomically'}
              </button>
            </div>
          </div>
        </LiquidCard>
      )}
    </div>
  );
};
