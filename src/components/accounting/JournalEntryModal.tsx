import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Link2,
  Paperclip,
  Plus,
  RefreshCw,
  Save,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ApprovalWorkflowConfig } from '../../types';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import {
  AccAccount,
  AccActor,
  AccAttachment,
  AccCostCentreRef,
  AccFiscalYear,
  AccJournalType,
  AccJournalVoucher,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  formatDDMMYYYY,
  getEffectiveFxRate,
  getEffectiveFxRatesTable,
  saveJournalDraft,
  saveRecurringTemplate,
  submitJournalForApproval,
  uploadJournalAttachment,
} from '../../services/accounting';

interface JournalEntryModalProps {
  existingJournal?: AccJournalVoucher | null;
  initialJournalType?: AccJournalType;
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  costCentres: AccCostCentreRef[];
  workflowConfigs: ApprovalWorkflowConfig[];
  actor: AccActor;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}

interface EditableLine {
  key: string;
  accountId: string;
  description: string;
  costCentre: string;
  debitForeign: string;
  creditForeign: string;
}

function makeEmptyLine(idx: number): EditableLine {
  return {
    key: `line_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
    accountId: '',
    description: '',
    costCentre: '',
    debitForeign: '',
    creditForeign: '',
  };
}

export const JournalEntryModal: React.FC<JournalEntryModalProps> = ({
  existingJournal,
  initialJournalType = 'Manual',
  accounts,
  fiscalYears,
  periods,
  settings,
  rateSettings,
  costCentres,
  workflowConfigs,
  actor,
  onClose,
  onSaved,
}) => {
  const openYears = useMemo(
    () => fiscalYears.filter(y => y.status === 'Open').sort((a, b) => b.startDate.localeCompare(a.startDate)),
    [fiscalYears]
  );

  const todayISO = getQatarTodayISO();
  const initialPeriod = useMemo(() => {
    if (existingJournal) {
      return periods.find(p => p.id === existingJournal.periodId) || null;
    }
    return (
      periods.find(p => p.status === 'Open' && todayISO >= p.startDate && todayISO <= p.endDate) ||
      periods.find(p => p.status === 'Open') ||
      periods[0] ||
      null
    );
  }, [existingJournal, periods, todayISO]);

  const [journalType, setJournalType] = useState<AccJournalType>(
    existingJournal?.journalType || initialJournalType
  );
  const [fiscalYearId, setFiscalYearId] = useState<string>(
    existingJournal?.fiscalYearId || initialPeriod?.fiscalYearId || openYears[0]?.id || ''
  );
  const [periodId, setPeriodId] = useState<string>(
    existingJournal?.periodId || initialPeriod?.id || ''
  );
  const [journalDate, setJournalDate] = useState<string>(
    existingJournal?.journalDate ||
      (initialPeriod
        ? todayISO >= initialPeriod.startDate && todayISO <= initialPeriod.endDate
          ? todayISO
          : initialPeriod.startDate
        : todayISO)
  );
  const [currency, setCurrency] = useState<string>(existingJournal?.currency || 'QAR');
  const [exchangeRate, setExchangeRate] = useState<number>(existingJournal?.exchangeRate || 1);
  const [narration, setNarration] = useState<string>(existingJournal?.narration || '');
  const [referenceNo, setReferenceNo] = useState<string>(existingJournal?.referenceNo || '');
  const [autoReverseNextPeriod, setAutoReverseNextPeriod] = useState<boolean>(
    Boolean(existingJournal?.autoReverseNextPeriod || initialJournalType === 'Reversing')
  );

  // Recurring template option
  const [saveAsRecurringTemplate, setSaveAsRecurringTemplate] = useState<boolean>(false);
  const [templateName, setTemplateName] = useState<string>('');
  const [templateDayOfMonth, setTemplateDayOfMonth] = useState<number>(1);
  const [templateStartMonth, setTemplateStartMonth] = useState<string>(todayISO.slice(0, 7));
  const [templateAutoSubmit, setTemplateAutoSubmit] = useState<boolean>(true);

  const [lines, setLines] = useState<EditableLine[]>(() => {
    if (existingJournal?.lines && existingJournal.lines.length > 0) {
      return existingJournal.lines.map((l, idx) => ({
        key: `line_init_${idx}`,
        accountId: l.accountId,
        description: l.description || '',
        costCentre: l.costCentre || '',
        debitForeign: l.debitForeign > 0 ? String(l.debitForeign) : '',
        creditForeign: l.creditForeign > 0 ? String(l.creditForeign) : '',
      }));
    }
    return [makeEmptyLine(1), makeEmptyLine(2)];
  });

  const [attachments, setAttachments] = useState<AccAttachment[]>(existingJournal?.attachments || []);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [uploadingFile, setUploadingFile] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activePostingAccounts = useMemo(
    () =>
      accounts
        .filter(a => {
          if (a.level !== 'Posting' || !a.active) return false;
          if (journalType === 'Manual' && !a.allowManualPosting) return false;
          return true;
        })
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [accounts, journalType]
  );

  const accountById = useMemo(
    () => new Map(accounts.map(a => [a.id, a])),
    [accounts]
  );

  const fyPeriods = useMemo(
    () =>
      periods
        .filter(p => p.fiscalYearId === fiscalYearId && p.status !== 'Hard-close')
        .sort((a, b) => a.periodNumber - b.periodNumber),
    [periods, fiscalYearId]
  );

  const selectedFy = fiscalYears.find(y => y.id === fiscalYearId) || null;
  const selectedPeriod = periods.find(p => p.id === periodId) || null;

  const effectiveFxTable = useMemo(
    () => getEffectiveFxRatesTable(rateSettings, settings, journalDate),
    [rateSettings, settings, journalDate]
  );

  const currencyOptions = useMemo(() => {
    const keys = Object.keys(effectiveFxTable);
    if (!keys.includes('QAR')) keys.unshift('QAR');
    return keys;
  }, [effectiveFxTable]);

  const handleCurrencyChange = (nextCurrency: string) => {
    setCurrency(nextCurrency);
    if (nextCurrency === 'QAR') {
      setExchangeRate(1);
    } else {
      const tableRate = getEffectiveFxRate(rateSettings, settings, nextCurrency, journalDate).rateToQAR;
      setExchangeRate(tableRate > 0 ? tableRate : nextCurrency === 'USD' ? 3.64 : 1);
    }
  };

  const totals = useMemo(() => {
    const rate = currency === 'QAR' ? 1 : Number(exchangeRate || 0);
    let debitFx = 0;
    let creditFx = 0;
    let debitQAR = 0;
    let creditQAR = 0;

    lines.forEach(l => {
      const df = roundQAR(Number(l.debitForeign || 0));
      const cf = roundQAR(Number(l.creditForeign || 0));
      debitFx = roundQAR(debitFx + df);
      creditFx = roundQAR(creditFx + cf);
      debitQAR = roundQAR(debitQAR + roundQAR(df * rate));
      creditQAR = roundQAR(creditQAR + roundQAR(cf * rate));
    });

    const diffFx = roundQAR(debitFx - creditFx);
    const diffQAR = roundQAR(debitQAR - creditQAR);
    const isBalanced = Math.abs(diffFx) < 0.005 && debitFx > 0 && rate > 0;
    return { debitFx, creditFx, debitQAR, creditQAR, diffFx, diffQAR, isBalanced };
  }, [lines, currency, exchangeRate]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingFile(true);
    setErrorMsg(null);
    try {
      const att = await uploadJournalAttachment(file, existingJournal?.id || `new_${Date.now()}`, actor);
      setAttachments(prev => [...prev, att]);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Storage upload failed. You can attach an external document link instead.');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleAddLinkAttachment = () => {
    const cleanUrl = linkUrl.trim();
    if (!cleanUrl) return;
    if (!/^https?:\/\//i.test(cleanUrl)) {
      setErrorMsg('Attachment link must start with https:// or http://');
      return;
    }
    setErrorMsg(null);
    setAttachments(prev => [
      ...prev,
      {
        id: `link_${Date.now()}`,
        name: linkTitle.trim() || cleanUrl.replace(/^https?:\/\//i, '').slice(0, 48),
        url: cleanUrl,
        uploadedAt: new Date().toISOString(),
        uploadedBy: actor.userName,
      },
    ]);
    setLinkTitle('');
    setLinkUrl('');
  };

  const handleSave = async (submitAfterSave: boolean) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      if (!selectedFy || !selectedPeriod) {
        throw new Error('Select an Open Fiscal Year and Accounting Period.');
      }

      const lineInputs = lines
        .map(l => {
          const matchedCc = costCentres.find(cc => cc.name === l.costCentre);
          return {
            accountId: l.accountId,
            debitForeign: Number(l.debitForeign || 0),
            creditForeign: Number(l.creditForeign || 0),
            costCentre: l.costCentre || undefined,
            project: matchedCc?.source === 'Project' ? matchedCc.name : undefined,
            department: matchedCc?.source === 'Department' ? matchedCc.name : undefined,
            description: l.description || undefined,
          };
        })
        .filter(l => l.debitForeign > 0 || l.creditForeign > 0 || l.accountId);

      if (journalType === 'Recurring' && saveAsRecurringTemplate && !existingJournal) {
        const tpl = await saveRecurringTemplate({
          templateName: templateName || narration,
          description: narration,
          currency,
          exchangeRate,
          dayOfMonth: templateDayOfMonth,
          startMonthKey: templateStartMonth,
          lines: lineInputs,
          accounts,
          autoSubmitForApproval: templateAutoSubmit,
          actor,
        });
        await onSaved(`Saved monthly recurring template "${tpl.templateName}".`);
        onClose();
        return;
      }

      const saved = await saveJournalDraft({
        existingId: existingJournal?.id,
        journalType,
        fiscalYear: selectedFy,
        period: selectedPeriod,
        journalDate,
        currency,
        exchangeRate,
        narration,
        referenceNo,
        lines: lineInputs,
        accounts,
        attachments,
        autoReverseNextPeriod: journalType === 'Reversing' ? autoReverseNextPeriod : false,
        actor,
      });

      if (submitAfterSave) {
        await submitJournalForApproval({
          journalId: saved.id,
          workflowConfigs,
          settings,
          actor,
        });
        await onSaved(`Saved and submitted ${saved.docNo} for Checker approval.`);
      } else {
        await onSaved(`Saved draft voucher ${saved.docNo}.`);
      }
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save journal voucher.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-6xl w-full p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-black text-white">
              {existingJournal ? `Edit Journal Draft (${existingJournal.docNo})` : 'New Journal Voucher'}
            </h3>
            <p className="text-xs text-slate-400">
              Double-entry voucher in {currency} (Base Currency: QAR). Posted entries require a distinct Checker.
            </p>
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

        {/* Header Fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Voucher Type</label>
            <select
              value={journalType}
              onChange={e => {
                const nextType = e.target.value as AccJournalType;
                setJournalType(nextType);
                if (nextType === 'Reversing') setAutoReverseNextPeriod(true);
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              <option value="Manual">Manual JV</option>
              <option value="Adjusting">Adjusting (Month-End)</option>
              <option value="Reversing">Reversing (Accrual / Prepayment)</option>
              <option value="Recurring">Recurring</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Fiscal Year</label>
            <select
              value={fiscalYearId}
              onChange={e => {
                const fyId = e.target.value;
                setFiscalYearId(fyId);
                const firstOpen = periods.find(p => p.fiscalYearId === fyId && p.status !== 'Hard-close');
                if (firstOpen) {
                  setPeriodId(firstOpen.id);
                  setJournalDate(firstOpen.startDate);
                }
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {openYears.map(fy => (
                <option key={fy.id} value={fy.id}>
                  {fy.code}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Accounting Period</label>
            <select
              value={periodId}
              onChange={e => {
                const pid = e.target.value;
                setPeriodId(pid);
                const p = periods.find(x => x.id === pid);
                if (p && (journalDate < p.startDate || journalDate > p.endDate)) {
                  setJournalDate(p.startDate);
                }
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {fyPeriods.map(p => (
                <option key={p.id} value={p.id}>
                  {p.label} ({p.status})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">
              Date ({formatDDMMYYYY(journalDate)})
            </label>
            <input
              type="date"
              value={journalDate}
              min={selectedPeriod?.startDate}
              max={selectedPeriod?.endDate}
              onChange={e => setJournalDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Reference No.</label>
            <input
              type="text"
              value={referenceNo}
              onChange={e => setReferenceNo(e.target.value)}
              placeholder="Optional doc / memo ref"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
        </div>

        {/* Currency, FX Rate, Narration */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
          <div className="sm:col-span-2">
            <label className="block text-slate-300 font-semibold mb-1">Currency</label>
            <select
              value={currency}
              onChange={e => handleCurrencyChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
            >
              {currencyOptions.map(c => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-slate-300 font-semibold mb-1">Rate to QAR</label>
            <input
              type="number"
              step="0.0001"
              min="0.0001"
              disabled={currency === 'QAR'}
              value={exchangeRate}
              onChange={e => setExchangeRate(Number(e.target.value || 1))}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono disabled:opacity-60"
            />
          </div>

          <div className="sm:col-span-8">
            <label className="block text-slate-300 font-semibold mb-1">Narration / Voucher Description *</label>
            <input
              type="text"
              value={narration}
              onChange={e => setNarration(e.target.value)}
              placeholder="Describe the accounting purpose, supporting accrual, or adjustment..."
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
        </div>

        {/* Reversing / Recurring Options */}
        {journalType === 'Reversing' && (
          <div className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/30 text-xs flex items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-purple-200 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={autoReverseNextPeriod}
                onChange={e => setAutoReverseNextPeriod(e.target.checked)}
                className="rounded border-purple-400"
              />
              <span>Auto-post reversal entry on the 1st day of the next Open accounting period upon Checker approval</span>
            </label>
          </div>
        )}

        {journalType === 'Recurring' && !existingJournal && (
          <div className="p-3.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs space-y-3">
            <label className="inline-flex items-center gap-2 text-cyan-200 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={saveAsRecurringTemplate}
                onChange={e => setSaveAsRecurringTemplate(e.target.checked)}
                className="rounded border-cyan-400"
              />
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Save as Monthly Recurring Template (instead of a single one-off voucher)</span>
            </label>

            {saveAsRecurringTemplate && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-1">
                <div className="sm:col-span-2">
                  <label className="block text-slate-300 mb-1">Template Name *</label>
                  <input
                    type="text"
                    value={templateName}
                    onChange={e => setTemplateName(e.target.value)}
                    placeholder="e.g., Monthly Office Rent Accrual"
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Day of Month (1–28)</label>
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={templateDayOfMonth}
                    onChange={e => setTemplateDayOfMonth(Number(e.target.value || 1))}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 mb-1">Start Month (YYYY-MM)</label>
                  <input
                    type="month"
                    value={templateStartMonth}
                    onChange={e => setTemplateStartMonth(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Lines Grid */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-200">Journal Lines</span>
            <button
              type="button"
              onClick={() => setLines(prev => [...prev, makeEmptyLine(prev.length + 1)])}
              className="px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Line</span>
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-950 border-b border-slate-800 text-slate-400 uppercase text-[11px]">
                  <th className="py-2 px-2.5 w-8">#</th>
                  <th className="py-2 px-2.5 min-w-[230px]">GL Account</th>
                  <th className="py-2 px-2.5 min-w-[160px]">Line Narration</th>
                  <th className="py-2 px-2.5 min-w-[160px]">Cost Centre / Project</th>
                  <th className="py-2 px-2.5 w-32 text-right">Debit ({currency})</th>
                  <th className="py-2 px-2.5 w-32 text-right">Credit ({currency})</th>
                  {currency !== 'QAR' && <th className="py-2 px-2.5 w-28 text-right">QAR Eqv</th>}
                  <th className="py-2 px-2.5 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {lines.map((line, idx) => {
                  const acc = accountById.get(line.accountId);
                  const needsCc = Boolean(acc?.costCentreRequired && !line.costCentre.trim());
                  const fxVal = Number(line.debitForeign || 0) || Number(line.creditForeign || 0);
                  const qarVal = roundQAR(fxVal * (currency === 'QAR' ? 1 : exchangeRate));
                  return (
                    <tr key={line.key} className="hover:bg-slate-800/30">
                      <td className="py-2 px-2.5 font-mono text-slate-400">{idx + 1}</td>
                      <td className="py-2 px-2.5">
                        <select
                          value={line.accountId}
                          onChange={e =>
                            setLines(prev =>
                              prev.map(x => (x.key === line.key ? { ...x, accountId: e.target.value } : x))
                            )
                          }
                          className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs"
                        >
                          <option value="">-- Select Account --</option>
                          {activePostingAccounts.map(a => (
                            <option key={a.id} value={a.id}>
                              {a.code} — {a.nameEn}{a.costCentreRequired ? ' [CC Req]' : ''}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="text"
                          value={line.description}
                          onChange={e =>
                            setLines(prev =>
                              prev.map(x => (x.key === line.key ? { ...x, description: e.target.value } : x))
                            )
                          }
                          placeholder="Line detail..."
                          className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-xs"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <select
                          value={line.costCentre}
                          onChange={e =>
                            setLines(prev =>
                              prev.map(x => (x.key === line.key ? { ...x, costCentre: e.target.value } : x))
                            )
                          }
                          className={`w-full px-2 py-1.5 rounded-lg bg-slate-950 border text-xs ${
                            needsCc ? 'border-amber-500 text-amber-200' : 'border-slate-700 text-white'
                          }`}
                        >
                          <option value="">{acc?.costCentreRequired ? '* Required' : '-- None --'}</option>
                          {costCentres.map(cc => (
                            <option key={cc.id} value={cc.name}>
                              [{cc.source === 'Project' ? 'PRJ' : cc.source === 'Department' ? 'DEPT' : 'CC'}] {cc.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={line.debitForeign}
                          onChange={e =>
                            setLines(prev =>
                              prev.map(x =>
                                x.key === line.key
                                  ? { ...x, debitForeign: e.target.value, creditForeign: e.target.value ? '' : x.creditForeign }
                                  : x
                              )
                            )
                          }
                          placeholder="0.00"
                          className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-emerald-300 text-right font-mono"
                        />
                      </td>
                      <td className="py-2 px-2.5">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={line.creditForeign}
                          onChange={e =>
                            setLines(prev =>
                              prev.map(x =>
                                x.key === line.key
                                  ? { ...x, creditForeign: e.target.value, debitForeign: e.target.value ? '' : x.debitForeign }
                                  : x
                              )
                            )
                          }
                          placeholder="0.00"
                          className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-amber-300 text-right font-mono"
                        />
                      </td>
                      {currency !== 'QAR' && (
                        <td className="py-2 px-2.5 text-right font-mono text-slate-300">
                          {fxVal > 0 ? formatQAR(qarVal) : '—'}
                        </td>
                      )}
                      <td className="py-2 px-2.5 text-center">
                        <button
                          type="button"
                          disabled={lines.length <= 2}
                          onClick={() => setLines(prev => prev.filter(x => x.key !== line.key))}
                          className="text-slate-500 hover:text-rose-400 disabled:opacity-30 cursor-pointer"
                          title="Remove line"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Live Totals Bar */}
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4 font-mono">
              <span className="text-slate-400">
                Debit ({currency}): <strong className="text-emerald-300">{totals.debitFx.toFixed(2)}</strong>
              </span>
              <span className="text-slate-400">
                Credit ({currency}): <strong className="text-amber-300">{totals.creditFx.toFixed(2)}</strong>
              </span>
              {currency !== 'QAR' && (
                <span className="text-slate-300">
                  QAR Total: <strong className="text-cyan-300">{formatQAR(totals.debitQAR)}</strong>
                </span>
              )}
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                totals.isBalanced
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                  : 'bg-rose-500/15 text-rose-300 border-rose-500/35'
              }`}
            >
              {totals.isBalanced
                ? `Balanced (${formatQAR(totals.debitQAR)})`
                : `Difference: ${totals.diffFx.toFixed(2)} ${currency}`}
            </span>
          </div>
        </div>

        {/* Attachments (Firebase Storage + External URL Link) */}
        {!saveAsRecurringTemplate && (
          <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-200 flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5 text-cyan-400" />
                <span>Attachments (PDF/Image Upload or Document Link)</span>
              </span>
              <label className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingFile ? 'Uploading...' : 'Upload PDF / Image'}</span>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  disabled={uploadingFile}
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <input
                type="text"
                value={linkTitle}
                onChange={e => setLinkTitle(e.target.value)}
                placeholder="Attachment label (e.g., Signed Memo)"
                className="sm:col-span-4 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
              />
              <input
                type="url"
                value={linkUrl}
                onChange={e => setLinkUrl(e.target.value)}
                placeholder="https://drive.google.com/... external document URL"
                className="sm:col-span-6 px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
              />
              <button
                type="button"
                onClick={handleAddLinkAttachment}
                className="sm:col-span-2 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>Add Link</span>
              </button>
            </div>

            {attachments.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {attachments.map(att => (
                  <div
                    key={att.id}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 inline-flex items-center gap-2"
                  >
                    <a href={att.url} target="_blank" rel="noopener noreferrer" className="text-cyan-300 hover:underline">
                      {att.name}
                    </a>
                    <button
                      type="button"
                      onClick={() => setAttachments(prev => prev.filter(x => x.id !== att.id))}
                      className="text-slate-400 hover:text-rose-400 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-800 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>

          {saveAsRecurringTemplate && journalType === 'Recurring' ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave(false)}
              className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving Template...' : 'Save Recurring Template'}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(false)}
                className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save as Draft'}</span>
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave(true)}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-500 hover:to-teal-500 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-lg cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{saving ? 'Submitting...' : 'Save & Submit for Approval'}</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
