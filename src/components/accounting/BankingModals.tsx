import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  CreditCard,
  FileSpreadsheet,
  Landmark,
  Receipt,
  Upload,
  X,
} from 'lucide-react';
import { PettyCashMonthlyStatement, VisaRenewalRequisition } from '../../types';
import { formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import { validateIban } from '../../utils/sifGenerator';
import {
  AccAccount,
  AccActor,
  AccBankAccount,
  AccCheque,
  AccChequeDirection,
  AccChequeStatus,
  AccCostCentreRef,
  AccFiscalYear,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  createAndPostBankTransfer,
  createChequeRecord,
  CsvColumnMapping,
  getEffectiveFxRatesTable,
  getEffectiveVisaAmortisation,
  importBankStatementWithLines,
  parseCsvText,
  postPettyCashStatementToGl,
  postVisaRequisitionToGl,
  saveAccountingSettings,
  saveBankAccount,
  transitionChequeStatus,
} from '../../services/accounting';

const ISO_FOREIGN_IBAN_RE = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/;

// ============================================================================
// 1. BANK & CASH ACCOUNT MODAL
// ============================================================================

interface BankAccountModalProps {
  existing?: AccBankAccount | null;
  existingAccounts: AccBankAccount[];
  coaAccounts: AccAccount[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  actor: AccActor;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}

export const BankAccountModal: React.FC<BankAccountModalProps> = ({
  existing,
  existingAccounts,
  coaAccounts,
  settings,
  rateSettings,
  actor,
  onClose,
  onSaved,
}) => {
  const cashBankGl = useMemo(
    () =>
      coaAccounts
        .filter(a => a.level === 'Posting' && a.active && (a.type === 'Asset' || a.code.startsWith('111')))
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [coaAccounts]
  );

  const [accountType, setAccountType] = useState<'Bank' | 'Cash' | 'PettyCash' | 'WPS'>(
    existing?.accountType || 'Bank'
  );
  const [code, setCode] = useState(existing?.code || '');
  const [accountName, setAccountName] = useState(existing?.accountName || '');
  const [bankName, setBankName] = useState(existing?.bankName || '');
  const [branch, setBranch] = useState(existing?.branch || '');
  const [accountNumber, setAccountNumber] = useState(existing?.accountNumber || '');
  const [iban, setIban] = useState(existing?.iban || '');
  const [swiftCode, setSwiftCode] = useState(existing?.swiftCode || '');
  const [currency, setCurrency] = useState(existing?.currency || 'QAR');
  const [glAccountId, setGlAccountId] = useState(
    existing?.glAccountId || settings.defaultMappings.defaultBankAccountId || cashBankGl[0]?.id || ''
  );
  const [notes, setNotes] = useState(existing?.notes || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ibanCleaned = iban.replace(/\s+/g, '').toUpperCase();
  const ibanOk = useMemo(() => {
    if (!ibanCleaned) return true;
    if (validateIban(ibanCleaned)) return true;
    return currency !== 'QAR' && !ibanCleaned.startsWith('QA') && ISO_FOREIGN_IBAN_RE.test(ibanCleaned);
  }, [ibanCleaned, currency]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ibanOk) {
      setError('Invalid IBAN. Qatar IBANs must be 29 characters (QA...) passing Mod-97 verification.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await saveBankAccount({
        existing,
        code,
        accountName,
        bankName,
        branch,
        accountType,
        accountNumber,
        iban,
        swiftCode,
        currency,
        glAccountId,
        notes,
        existingAccounts,
        coaAccounts,
        actor,
      });
      await onSaved(`${existing ? 'Updated' : 'Created'} ${saved.accountType} account ${saved.code} — ${saved.accountName}.`);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save bank/cash account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-700 rounded-2xl max-w-xl w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between border-b border-slate-800 pb-3">
          <h3 className="text-base font-black text-white flex items-center gap-2">
            <Landmark className="w-4 h-4 text-cyan-400" />
            <span>{existing ? 'Edit Bank / Cash Account' : 'Add Bank or Cash Account'}</span>
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">{error}</div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Account Type *</label>
            <select
              value={accountType}
              onChange={e => setAccountType(e.target.value as 'Bank' | 'Cash' | 'PettyCash' | 'WPS')}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              <option value="Bank">Operating Bank</option>
              <option value="WPS">WPS Salary Bank</option>
              <option value="Cash">Cash on Hand</option>
              <option value="PettyCash">Petty Cash Imprest</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Short Code</label>
            <input
              type="text"
              value={code}
              onChange={e => setCode(e.target.value)}
              placeholder="Auto (e.g. BNK-001)"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono uppercase"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-slate-300 font-semibold mb-1">Account Name *</label>
            <input
              type="text"
              required
              value={accountName}
              onChange={e => setAccountName(e.target.value)}
              placeholder="e.g., Main Corporate Current Account (QAR)"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">
              Bank / Custodian Name {accountType === 'Bank' ? '*' : ''}
            </label>
            <input
              type="text"
              required={accountType === 'Bank'}
              value={bankName}
              onChange={e => setBankName(e.target.value)}
              placeholder="e.g., QNB / CBQ / HQ Vault"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Branch</label>
            <input
              type="text"
              value={branch}
              onChange={e => setBranch(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Currency *</label>
            <select
              value={currency}
              onChange={e => setCurrency(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
            >
              {Object.keys(getEffectiveFxRatesTable(rateSettings, settings)).map(c => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Account Number</label>
            <input
              type="text"
              value={accountNumber}
              onChange={e => setAccountNumber(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
            />
          </div>
          <div className="sm:col-span-2">
            <div className="flex items-center justify-between mb-1">
              <label className="text-slate-300 font-semibold">IBAN (Mod-97 Validated)</label>
              {ibanCleaned && (
                <span className={`text-[11px] font-bold inline-flex items-center gap-1 ${ibanOk ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {ibanOk ? <><CheckCircle2 className="w-3 h-3" /> Valid IBAN</> : <><AlertTriangle className="w-3 h-3" /> Invalid IBAN</>}
                </span>
              )}
            </div>
            <input
              type="text"
              value={iban}
              onChange={e => setIban(e.target.value)}
              placeholder="QA00XXXX000000000000000000000"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono uppercase"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">SWIFT / BIC</label>
            <input
              type="text"
              value={swiftCode}
              onChange={e => setSwiftCode(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono uppercase"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Linked Posting GL Account *</label>
            <select
              value={glAccountId}
              onChange={e => setGlAccountId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {cashBankGl.map(a => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.nameEn}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-slate-300 font-semibold mb-1">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !ibanOk}
            className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Saving...' : 'Save Account'}
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// 2. IMPORT BANK STATEMENT CSV MODAL
// ============================================================================

interface ImportBankStatementModalProps {
  bankAccount: AccBankAccount;
  actor: AccActor;
  onClose: () => void;
  onImported: (statementId: string, message: string) => Promise<void>;
}

export const ImportBankStatementModal: React.FC<ImportBankStatementModalProps> = ({
  bankAccount,
  actor,
  onClose,
  onImported,
}) => {
  const [statementLabel, setStatementLabel] = useState(`${bankAccount.code} Statement ${getQatarTodayISO().slice(0, 7)}`);
  const [openingBalanceQAR, setOpeningBalanceQAR] = useState(0);
  const [closingBalanceQAR, setClosingBalanceQAR] = useState(0);
  const [rawCsv, setRawCsv] = useState('');
  const [fileName, setFileName] = useState<string | undefined>(undefined);
  const [mapping, setMapping] = useState<CsvColumnMapping>({
    dateCol: 0,
    descriptionCol: 1,
    referenceCol: -1,
    amountMode: 'split',
    debitCol: 2,
    creditCol: 3,
    signedAmountCol: 2,
    balanceCol: -1,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo(() => parseCsvText(rawCsv), [rawCsv]);

  const autoDetectMapping = (headers: string[]) => {
    const low = headers.map(h => h.toLowerCase());
    const find = (...terms: string[]) => low.findIndex(h => terms.some(t => h.includes(t)));
    const dateCol = Math.max(0, find('date', 'value date', 'posting'));
    const descriptionCol = Math.max(0, find('desc', 'narr', 'detail', 'particular', 'memo'));
    const referenceCol = find('ref', 'cheque', 'chq', 'trx', 'id');
    const debitCol = find('debit', 'withdraw', 'dr', 'out');
    const creditCol = find('credit', 'deposit', 'cr', 'in');
    const signedAmountCol = find('amount', 'value');
    const balanceCol = find('balance', 'bal');
    setMapping({
      dateCol,
      descriptionCol: descriptionCol === dateCol && headers.length > 1 ? 1 : descriptionCol,
      referenceCol,
      amountMode: debitCol >= 0 && creditCol >= 0 ? 'split' : signedAmountCol >= 0 ? 'signed' : 'split',
      debitCol: debitCol >= 0 ? debitCol : Math.min(2, Math.max(0, headers.length - 1)),
      creditCol: creditCol >= 0 ? creditCol : Math.min(3, Math.max(0, headers.length - 1)),
      signedAmountCol: signedAmountCol >= 0 ? signedAmountCol : Math.min(2, Math.max(0, headers.length - 1)),
      balanceCol,
    });
  };

  const handleFile = async (file: File | null) => {
    if (!file) return;
    setFileName(file.name);
    const text = await file.text();
    setRawCsv(text);
    const res = parseCsvText(text);
    if (res.headers.length > 0) autoDetectMapping(res.headers);
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await importBankStatementWithLines({
        bankAccount,
        statementLabel,
        openingBalanceQAR,
        closingBalanceQAR,
        fileName,
        rows: parsed.rows,
        mapping,
        actor,
      });
      await onImported(res.statement.id, `Imported ${res.lines.length} statement lines into "${res.statement.statementLabel}".`);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to import CSV bank statement.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleImport}
        className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Upload className="w-4 h-4 text-cyan-400" />
              <span>Import Bank Statement CSV — {bankAccount.accountName}</span>
            </h3>
            <p className="text-xs text-slate-400">Upload or paste a bank CSV export and map columns below.</p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">{error}</div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Statement Label *</label>
            <input
              type="text"
              required
              value={statementLabel}
              onChange={e => setStatementLabel(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Opening Balance (QAR) *</label>
            <input
              type="number"
              step="0.01"
              value={openingBalanceQAR}
              onChange={e => setOpeningBalanceQAR(Number(e.target.value || 0))}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Closing Balance (QAR) *</label>
            <input
              type="number"
              step="0.01"
              value={closingBalanceQAR}
              onChange={e => setClosingBalanceQAR(Number(e.target.value || 0))}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
            />
          </div>
        </div>

        <div className="space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-slate-300 font-semibold">CSV File or Raw Text</label>
            <label className="px-3 py-1.5 rounded-xl bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/30 font-bold inline-flex items-center gap-1.5 cursor-pointer">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>{fileName ? fileName : 'Choose .csv File'}</span>
              <input
                type="file"
                accept=".csv,.txt"
                onChange={e => handleFile(e.target.files?.[0] || null)}
                className="hidden"
              />
            </label>
          </div>
          <textarea
            rows={4}
            value={rawCsv}
            onChange={e => {
              const txt = e.target.value;
              setRawCsv(txt);
              const res = parseCsvText(txt);
              if (res.headers.length > 0 && parsed.headers.length === 0) autoDetectMapping(res.headers);
            }}
            placeholder={'Date,Description,Reference,Debit,Credit,Balance\n2026-10-01,Customer wire transfer,RV-001,0,25000.00,125000.00'}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono text-[11px]"
          />
        </div>

        {parsed.headers.length > 0 && (
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-slate-950/70 border border-slate-800">
              <div>
                <label className="block text-slate-400 mb-1">Date Column</label>
                <select
                  value={mapping.dateCol}
                  onChange={e => setMapping(m => ({ ...m, dateCol: Number(e.target.value) }))}
                  className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                >
                  {parsed.headers.map((h, i) => <option key={i} value={i}>{i}: {h}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Description Column</label>
                <select
                  value={mapping.descriptionCol}
                  onChange={e => setMapping(m => ({ ...m, descriptionCol: Number(e.target.value) }))}
                  className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                >
                  {parsed.headers.map((h, i) => <option key={i} value={i}>{i}: {h}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Reference Column</label>
                <select
                  value={mapping.referenceCol}
                  onChange={e => setMapping(m => ({ ...m, referenceCol: Number(e.target.value) }))}
                  className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                >
                  <option value={-1}>— None —</option>
                  {parsed.headers.map((h, i) => <option key={i} value={i}>{i}: {h}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Amount Format</label>
                <select
                  value={mapping.amountMode}
                  onChange={e => setMapping(m => ({ ...m, amountMode: e.target.value as 'split' | 'signed' }))}
                  className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                >
                  <option value="split">Separate Debit / Credit</option>
                  <option value="signed">Single Signed Amount</option>
                </select>
              </div>
              {mapping.amountMode === 'split' ? (
                <>
                  <div>
                    <label className="block text-slate-400 mb-1">Debit / Withdrawal Col</label>
                    <select
                      value={mapping.debitCol}
                      onChange={e => setMapping(m => ({ ...m, debitCol: Number(e.target.value) }))}
                      className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    >
                      {parsed.headers.map((h, i) => <option key={i} value={i}>{i}: {h}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Credit / Deposit Col</label>
                    <select
                      value={mapping.creditCol}
                      onChange={e => setMapping(m => ({ ...m, creditCol: Number(e.target.value) }))}
                      className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                    >
                      {parsed.headers.map((h, i) => <option key={i} value={i}>{i}: {h}</option>)}
                    </select>
                  </div>
                </>
              ) : (
                <div className="sm:col-span-2">
                  <label className="block text-slate-400 mb-1">Signed Amount Col (+ deposit / − withdrawal)</label>
                  <select
                    value={mapping.signedAmountCol}
                    onChange={e => setMapping(m => ({ ...m, signedAmountCol: Number(e.target.value) }))}
                    className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                  >
                    {parsed.headers.map((h, i) => <option key={i} value={i}>{i}: {h}</option>)}
                  </select>
                </div>
              )}
              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1">Running Balance Col (Optional)</label>
                <select
                  value={mapping.balanceCol}
                  onChange={e => setMapping(m => ({ ...m, balanceCol: Number(e.target.value) }))}
                  className="w-full px-2 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                >
                  <option value={-1}>— None —</option>
                  {parsed.headers.map((h, i) => <option key={i} value={i}>{i}: {h}</option>)}
                </select>
              </div>
            </div>

            <div>
              <div className="text-[11px] text-slate-400 mb-1">
                Preview (first 5 of {parsed.rows.length} rows)
              </div>
              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full text-left text-[11px]">
                  <thead>
                    <tr className="bg-slate-950 border-b border-slate-800 text-slate-400">
                      {parsed.headers.map((h, i) => <th key={i} className="py-1.5 px-2">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {parsed.rows.slice(0, 5).map((r, ri) => (
                      <tr key={ri}>
                        {parsed.headers.map((_, ci) => (
                          <td key={ci} className="py-1 px-2 text-slate-300 font-mono truncate max-w-[180px]">
                            {r[ci] || ''}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || parsed.rows.length === 0}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Importing...' : `Import ${parsed.rows.length} Rows`}
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// 3. CHEQUE / PDC REGISTRATION & TRANSITION MODALS
// ============================================================================

interface ChequeFormModalProps {
  bankAccounts: AccBankAccount[];
  coaAccounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  settings: AccSettings;
  actor: AccActor;
  onClose: () => void;
  onCreated: (message: string) => Promise<void>;
}

export const ChequeFormModal: React.FC<ChequeFormModalProps> = ({
  bankAccounts,
  coaAccounts,
  fiscalYears,
  periods,
  settings,
  actor,
  onClose,
  onCreated,
}) => {
  const openPeriods = useMemo(
    () => periods.filter(p => p.status === 'Open' && fiscalYears.some(f => f.id === p.fiscalYearId && f.status === 'Open')),
    [periods, fiscalYears]
  );
  const postingAccounts = useMemo(
    () => coaAccounts.filter(a => a.level === 'Posting' && a.active).sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [coaAccounts]
  );
  const todayISO = getQatarTodayISO();
  const initialPeriod = openPeriods.find(p => todayISO >= p.startDate && todayISO <= p.endDate) || openPeriods[0];

  const [direction, setDirection] = useState<AccChequeDirection>('Issued');
  const [isPdc, setIsPdc] = useState(true);
  const [postPdcJournalNow, setPostPdcJournalNow] = useState(true);
  const [chequeNo, setChequeNo] = useState('');
  const [issueDate, setIssueDate] = useState(todayISO);
  const [chequeDate, setChequeDate] = useState(todayISO);
  const [partyType, setPartyType] = useState<'Customer' | 'Vendor' | 'Other'>('Vendor');
  const [partyName, setPartyName] = useState('');
  const [bankAccountId, setBankAccountId] = useState(bankAccounts[0]?.id || '');
  const [drawerBankName, setDrawerBankName] = useState(bankAccounts[0]?.bankName || '');
  const [counterpartAccountId, setCounterpartAccountId] = useState(
    settings.defaultMappings.apControlAccountId || 'acc_2111'
  );
  const [amountQAR, setAmountQAR] = useState(0);
  const [periodId, setPeriodId] = useState(initialPeriod?.id || '');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const bankAccount = bankAccounts.find(b => b.id === bankAccountId);
    const counterpartAccount = postingAccounts.find(a => a.id === counterpartAccountId);
    if (!bankAccount || !counterpartAccount) {
      setError('Select a bank account and counterpart GL account.');
      return;
    }
    const period = openPeriods.find(p => p.id === periodId) || null;
    const fy = period ? fiscalYears.find(f => f.id === period.fiscalYearId) || null : null;
    setBusy(true);
    setError(null);
    try {
      const created = await createChequeRecord({
        direction,
        isPdc,
        chequeNo,
        chequeDate,
        issueDate,
        partyName,
        partyType,
        bankName: drawerBankName || bankAccount.bankName,
        bankAccount,
        counterpartAccount,
        amountQAR,
        postPdcJournalNow,
        fiscalYear: fy,
        period,
        notes,
        settings,
        actor,
      });
      await onCreated(
        `Registered ${created.isPdc ? 'PDC' : 'Cheque'} ${created.direction} #${created.chequeNo} (${formatQAR(created.amountQAR)})${created.creationJournalDocNo ? ` — JV ${created.creationJournalDocNo}` : ''}.`
      );
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to register cheque.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-700 rounded-2xl max-w-2xl w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between border-b border-slate-800 pb-3">
          <h3 className="text-base font-black text-white flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-cyan-400" />
            <span>Register Cheque / Post-Dated Cheque (PDC)</span>
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">{error}</div>
        )}

        <div className="flex gap-2 text-xs">
          {(['Issued', 'Received'] as AccChequeDirection[]).map(dir => (
            <button
              key={dir}
              type="button"
              onClick={() => {
                setDirection(dir);
                setPartyType(dir === 'Issued' ? 'Vendor' : 'Customer');
                setCounterpartAccountId(
                  dir === 'Issued'
                    ? settings.defaultMappings.apControlAccountId || 'acc_2111'
                    : settings.defaultMappings.arControlAccountId || 'acc_1120'
                );
              }}
              className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer ${
                direction === dir
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-950 text-slate-400 border-slate-800'
              }`}
            >
              {dir} Cheque
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Cheque Number *</label>
            <input
              type="text"
              required
              value={chequeNo}
              onChange={e => setChequeNo(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Amount (QAR) *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={amountQAR || ''}
              onChange={e => setAmountQAR(Number(e.target.value || 0))}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Issue / Receipt Date *</label>
            <input
              type="date"
              required
              value={issueDate}
              onChange={e => setIssueDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Cheque / Maturity Date *</label>
            <input
              type="date"
              required
              value={chequeDate}
              onChange={e => setChequeDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Party Type</label>
            <select
              value={partyType}
              onChange={e => setPartyType(e.target.value as 'Customer' | 'Vendor' | 'Other')}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              <option value="Vendor">Vendor / Supplier</option>
              <option value="Customer">Customer / Client</option>
              <option value="Other">Other</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Payee / Drawer Name *</label>
            <input
              type="text"
              required
              value={partyName}
              onChange={e => setPartyName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Company Bank Account *</label>
            <select
              value={bankAccountId}
              onChange={e => {
                setBankAccountId(e.target.value);
                const b = bankAccounts.find(x => x.id === e.target.value);
                if (b && direction === 'Issued') setDrawerBankName(b.bankName);
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {bankAccounts.map(b => (
                <option key={b.id} value={b.id}>
                  {b.code} — {b.accountName} ({b.glAccountCode})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Drawer / Issuing Bank Name</label>
            <input
              type="text"
              value={drawerBankName}
              onChange={e => setDrawerBankName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-slate-300 font-semibold mb-1">Counterpart GL Account *</label>
            <select
              value={counterpartAccountId}
              onChange={e => setCounterpartAccountId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {postingAccounts.map(a => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.nameEn}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2 text-xs">
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={isPdc} onChange={e => setIsPdc(e.target.checked)} className="rounded border-slate-600" />
              <span className="text-slate-200 font-semibold">
                Post-Dated Cheque (route through {direction === 'Received' ? 'PDC Receivable' : 'PDC Payable'})
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={postPdcJournalNow} onChange={e => setPostPdcJournalNow(e.target.checked)} className="rounded border-slate-600" />
              <span className="text-cyan-200 font-semibold">Post GL Journal Automatically</span>
            </label>
          </div>
          {postPdcJournalNow && (
            <div>
              <label className="block text-slate-400 mb-1">Open Accounting Period</label>
              <select
                value={periodId}
                onChange={e => setPeriodId(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
              >
                {openPeriods.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </div>
          )}
        </div>

        <div className="text-xs">
          <label className="block text-slate-300 mb-1">Notes</label>
          <input
            type="text"
            value={notes}
            onChange={e => setNotes(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || bankAccounts.length === 0 || amountQAR <= 0}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Registering...' : 'Save Cheque'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface ChequeTransitionModalProps {
  cheque: AccCheque;
  nextStatus: AccChequeStatus;
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  actor: AccActor;
  onClose: () => void;
  onCompleted: (message: string) => Promise<void>;
}

export const ChequeTransitionModal: React.FC<ChequeTransitionModalProps> = ({
  cheque,
  nextStatus,
  fiscalYears,
  periods,
  actor,
  onClose,
  onCompleted,
}) => {
  const openPeriods = useMemo(
    () => periods.filter(p => p.status === 'Open' && fiscalYears.some(f => f.id === p.fiscalYearId && f.status === 'Open')),
    [periods, fiscalYears]
  );
  const needsPeriod =
    (nextStatus === 'Cleared' && cheque.isPdc && Boolean(cheque.pdcControlAccountId)) ||
    ((nextStatus === 'Bounced' || nextStatus === 'Cancelled') && Boolean(cheque.creationJournalId));
  const todayISO = getQatarTodayISO();
  const initialPeriod = openPeriods.find(p => todayISO >= p.startDate && todayISO <= p.endDate) || openPeriods[0];

  const [periodId, setPeriodId] = useState(initialPeriod?.id || '');
  const [actionDate, setActionDate] = useState(
    needsPeriod && initialPeriod
      ? todayISO >= initialPeriod.startDate && todayISO <= initialPeriod.endDate
        ? todayISO
        : initialPeriod.startDate
      : todayISO
  );
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const period = openPeriods.find(p => p.id === periodId) || null;
    const fy = period ? fiscalYears.find(f => f.id === period.fiscalYearId) || null : null;
    setBusy(true);
    setError(null);
    try {
      const res = await transitionChequeStatus({
        cheque,
        nextStatus,
        actionDate,
        fiscalYear: fy,
        period,
        reason,
        actor,
      });
      await onCompleted(
        `Cheque #${cheque.chequeNo} marked as ${nextStatus}${res.journalDocNo ? ` (GL ${res.journalDocNo})` : ''}.`
      );
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to update cheque status.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-black text-white">Mark Cheque #{cheque.chequeNo} as {nextStatus}</h3>
            <p className="text-xs text-slate-400">{cheque.direction} • {cheque.partyName} • {formatQAR(cheque.amountQAR)}</p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {needsPeriod && (
          <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-200">
            {nextStatus === 'Cleared'
              ? 'An automatic PDC clearing journal will move funds between PDC Control and the linked Bank GL account.'
              : `This will automatically reverse creation journal ${cheque.creationJournalDocNo}.`}
          </div>
        )}

        {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">{error}</div>}

        <div className="space-y-3 text-xs">
          {needsPeriod && (
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Open Accounting Period *</label>
              <select
                value={periodId}
                onChange={e => {
                  setPeriodId(e.target.value);
                  const p = openPeriods.find(x => x.id === e.target.value);
                  if (p && (actionDate < p.startDate || actionDate > p.endDate)) setActionDate(p.startDate);
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                {openPeriods.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </div>
          )}
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Effective Date *</label>
            <input
              type="date"
              required
              value={actionDate}
              onChange={e => setActionDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">
              Reason / Bank Advice {(nextStatus === 'Bounced' || nextStatus === 'Cancelled') ? '*' : '(Optional)'}
            </label>
            <input
              type="text"
              required={nextStatus === 'Bounced' || nextStatus === 'Cancelled'}
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="e.g., Insufficient funds / Cleared per bank statement"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer">
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Updating...' : `Confirm ${nextStatus}`}
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// 4. INTER-BANK TRANSFER MODAL
// ============================================================================

interface BankTransferModalProps {
  bankAccounts: AccBankAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  settings: AccSettings;
  actor: AccActor;
  onClose: () => void;
  onPosted: (message: string) => Promise<void>;
}

export const BankTransferModal: React.FC<BankTransferModalProps> = ({
  bankAccounts,
  fiscalYears,
  periods,
  settings,
  actor,
  onClose,
  onPosted,
}) => {
  const openPeriods = useMemo(
    () => periods.filter(p => p.status === 'Open' && fiscalYears.some(f => f.id === p.fiscalYearId && f.status === 'Open')),
    [periods, fiscalYears]
  );
  const todayISO = getQatarTodayISO();
  const initialPeriod = openPeriods.find(p => todayISO >= p.startDate && todayISO <= p.endDate) || openPeriods[0];

  const [fromId, setFromId] = useState(bankAccounts[0]?.id || '');
  const [toId, setToId] = useState(bankAccounts[1]?.id || bankAccounts[0]?.id || '');
  const [periodId, setPeriodId] = useState(initialPeriod?.id || '');
  const [transferDate, setTransferDate] = useState(initialPeriod ? (todayISO >= initialPeriod.startDate && todayISO <= initialPeriod.endDate ? todayISO : initialPeriod.startDate) : todayISO);
  const [amountQAR, setAmountQAR] = useState(0);
  const [bankChargesQAR, setBankChargesQAR] = useState(0);
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const fromBank = bankAccounts.find(b => b.id === fromId);
    const toBank = bankAccounts.find(b => b.id === toId);
    const period = openPeriods.find(p => p.id === periodId);
    const fy = period ? fiscalYears.find(f => f.id === period.fiscalYearId) : null;
    if (!fromBank || !toBank || !period || !fy) {
      setError('Select source account, destination account, and Open period.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const created = await createAndPostBankTransfer({
        fromBank,
        toBank,
        transferDate,
        fiscalYear: fy,
        period,
        amountQAR,
        bankChargesQAR,
        referenceNo,
        notes,
        settings,
        actor,
      });
      await onPosted(`Posted inter-bank transfer ${created.docNo}: ${formatQAR(created.amountQAR)} (${fromBank.code} → ${toBank.code}).`);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to post inter-bank transfer.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-800 pb-3">
          <h3 className="text-base font-black text-white flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4 text-cyan-400" />
            <span>Inter-Bank / Cash Transfer</span>
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">{error}</div>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="sm:col-span-2">
            <label className="block text-slate-300 font-semibold mb-1">From Account (Credit) *</label>
            <select value={fromId} onChange={e => setFromId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
              {bankAccounts.map(b => <option key={b.id} value={b.id}>{b.code} — {b.accountName} (GL {b.glAccountCode})</option>)}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="block text-slate-300 font-semibold mb-1">To Account (Debit) *</label>
            <select value={toId} onChange={e => setToId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
              {bankAccounts.map(b => <option key={b.id} value={b.id}>{b.code} — {b.accountName} (GL {b.glAccountCode})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Open Period *</label>
            <select
              value={periodId}
              onChange={e => {
                setPeriodId(e.target.value);
                const p = openPeriods.find(x => x.id === e.target.value);
                if (p && (transferDate < p.startDate || transferDate > p.endDate)) setTransferDate(p.startDate);
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {openPeriods.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Transfer Date *</label>
            <input type="date" required value={transferDate} onChange={e => setTransferDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Transfer Amount (QAR) *</label>
            <input type="number" step="0.01" min="0.01" required value={amountQAR || ''} onChange={e => setAmountQAR(Number(e.target.value || 0))} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Bank Charges Fee (QAR)</label>
            <input type="number" step="0.01" min={0} value={bankChargesQAR || ''} onChange={e => setBankChargesQAR(Number(e.target.value || 0))} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Reference No.</label>
            <input type="text" value={referenceNo} onChange={e => setReferenceNo(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Notes</label>
            <input type="text" value={notes} onChange={e => setNotes(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
          </div>
        </div>

        <div className="p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-[11px] font-mono text-slate-300 flex justify-between">
          <span>Total Credit from Source Account:</span>
          <strong className="text-white">{formatQAR(roundQAR(amountQAR + bankChargesQAR))}</strong>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy || amountQAR <= 0 || fromId === toId} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50">
            {busy ? 'Posting...' : 'Post Transfer'}
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// 5. POST READ-ONLY PETTY CASH STATEMENT TO GL MODAL
// ============================================================================

interface PostPettyCashModalProps {
  statement: PettyCashMonthlyStatement;
  coaAccounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  costCentres: AccCostCentreRef[];
  settings: AccSettings;
  actor: AccActor;
  onClose: () => void;
  onSettingsUpdated: (next: AccSettings) => void;
  onPosted: (message: string) => Promise<void>;
}

export const PostPettyCashModal: React.FC<PostPettyCashModalProps> = ({
  statement,
  coaAccounts,
  fiscalYears,
  periods,
  costCentres,
  settings,
  actor,
  onClose,
  onSettingsUpdated,
  onPosted,
}) => {
  const openPeriods = useMemo(
    () => periods.filter(p => p.status === 'Open' && fiscalYears.some(f => f.id === p.fiscalYearId && f.status === 'Open')),
    [periods, fiscalYears]
  );
  const expenseAccounts = useMemo(
    () =>
      coaAccounts
        .filter(
          a =>
            a.level === 'Posting' &&
            a.active &&
            (a.type === 'OperatingExpense' ||
              a.type === 'COGS' ||
              a.type === 'FinanceOther' ||
              a.type === 'Asset')
        )
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [coaAccounts]
  );
  const bankAccounts = useMemo(
    () => coaAccounts.filter(a => a.level === 'Posting' && a.active && a.type === 'Asset').sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [coaAccounts]
  );

  const summary = useMemo(() => {
    const byHoa = new Map<string, number>();
    let totalExpenses = 0;
    let totalReplenishments = 0;
    (statement.transactions || []).forEach(tx => {
      const hoa = (tx.hoa || 'General Petty Cash').trim();
      const isOpening = hoa.toLowerCase() === 'opening' || (tx.particulars || '').toLowerCase().includes('opening balance');
      if (isOpening) return;
      const pay = roundQAR(Math.max(0, Number(tx.paymentAmount || 0)));
      const rec = roundQAR(Math.max(0, Number(tx.receiptAmount || 0)));
      if (pay > 0) {
        byHoa.set(hoa, roundQAR((byHoa.get(hoa) || 0) + pay));
        totalExpenses = roundQAR(totalExpenses + pay);
      }
      if (rec > 0) totalReplenishments = roundQAR(totalReplenishments + rec);
    });
    return { hoas: Array.from(byHoa.entries()), totalExpenses, totalReplenishments };
  }, [statement]);

  const fallbackExpId = settings.defaultMappings.defaultExpenseAccountId || 'acc_6119';
  const [catMap, setCatMap] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    summary.hoas.forEach(([hoa]) => {
      init[hoa] = settings.pettyCashCategoryMappings?.[hoa] || fallbackExpId;
    });
    return init;
  });
  const [replenishmentSourceAccountId, setReplenishmentSourceAccountId] = useState(
    settings.defaultMappings.defaultBankAccountId || settings.defaultMappings.cashOnHandAccountId || 'acc_1113'
  );
  const targetMonthKey = `${statement.year}-${String(statement.month).padStart(2, '0')}`;
  const initialPeriod = openPeriods.find(p => p.monthKey === targetMonthKey) || openPeriods[0];
  const [periodId, setPeriodId] = useState(initialPeriod?.id || '');
  const [postingDate, setPostingDate] = useState(initialPeriod?.endDate || getQatarTodayISO());
  const [costCentre, setCostCentre] = useState(statement.department || '');
  const [saveDefaults, setSaveDefaults] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const period = openPeriods.find(p => p.id === periodId);
    const fy = period ? fiscalYears.find(f => f.id === period.fiscalYearId) : null;
    if (!period || !fy) {
      setError('Select an Open accounting period.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const posted = await postPettyCashStatementToGl({
        statement,
        categoryAccountMap: catMap,
        replenishmentSourceAccountId,
        postingDate,
        fiscalYear: fy,
        period,
        costCentre,
        settings,
        actor,
      });
      if (saveDefaults && Object.keys(catMap).length > 0) {
        const nextSettings: AccSettings = {
          ...settings,
          pettyCashCategoryMappings: { ...(settings.pettyCashCategoryMappings || {}), ...catMap },
        };
        const saved = await saveAccountingSettings(nextSettings, settings, actor);
        onSettingsUpdated(saved);
      }
      await onPosted(`Posted Petty Cash statement "${statement.department} — ${statement.periodLabel}" to GL (${posted.journalDocNo}).`);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to post petty cash statement.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Receipt className="w-4 h-4 text-cyan-400" />
              <span>Post Petty Cash Statement to GL</span>
            </h3>
            <p className="text-xs text-slate-400">
              {statement.department} • {statement.periodLabel} ({statement.status}) — Source record remains strictly read-only.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">{error}</div>}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Open Period *</label>
            <select
              value={periodId}
              onChange={e => {
                setPeriodId(e.target.value);
                const p = openPeriods.find(x => x.id === e.target.value);
                if (p) setPostingDate(p.endDate);
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {openPeriods.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Posting Date *</label>
            <input type="date" required value={postingDate} onChange={e => setPostingDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Cost Centre</label>
            <select value={costCentre} onChange={e => setCostCentre(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
              <option value={statement.department}>{statement.department}</option>
              {costCentres.map(cc => <option key={cc.id} value={cc.name}>{cc.code} — {cc.name}</option>)}
            </select>
          </div>
        </div>

        {summary.hoas.length > 0 && (
          <div className="space-y-2 text-xs">
            <div className="font-bold text-slate-200">Map Expense Heads of Account (HOA) → Posting GL Accounts</div>
            <div className="rounded-xl border border-slate-800 divide-y divide-slate-800/70">
              {summary.hoas.map(([hoa, amt]) => (
                <div key={hoa} className="p-2.5 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-white font-semibold">{hoa}</div>
                    <div className="text-[11px] font-mono text-emerald-300">Dr {formatQAR(amt)}</div>
                  </div>
                  <select
                    value={catMap[hoa] || fallbackExpId}
                    onChange={e => setCatMap(prev => ({ ...prev, [hoa]: e.target.value }))}
                    className="min-w-[260px] px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                  >
                    {expenseAccounts.map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
                  </select>
                </div>
              ))}
            </div>
            <label className="flex items-center gap-2 cursor-pointer text-slate-300">
              <input type="checkbox" checked={saveDefaults} onChange={e => setSaveDefaults(e.target.checked)} className="rounded border-slate-600" />
              <span>Save HOA → GL mappings as defaults in Accounting Settings</span>
            </label>
          </div>
        )}

        {summary.totalReplenishments > 0 && (
          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs space-y-2">
            <div className="font-bold text-cyan-200">
              Replenishments Found: {formatQAR(summary.totalReplenishments)} (Dr Petty Cash / Cr Funding Bank)
            </div>
            <select
              value={replenishmentSourceAccountId}
              onChange={e => setReplenishmentSourceAccountId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white"
            >
              {bankAccounts.map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
            </select>
          </div>
        )}

        <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs font-mono flex flex-wrap justify-between gap-2">
          <span className="text-slate-300">Expenses (Cr Petty Cash): <strong className="text-amber-300">{formatQAR(summary.totalExpenses)}</strong></span>
          <span className="text-slate-300">Replenishments (Dr Petty Cash): <strong className="text-emerald-300">{formatQAR(summary.totalReplenishments)}</strong></span>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy || (summary.totalExpenses <= 0 && summary.totalReplenishments <= 0)} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50">
            {busy ? 'Posting...' : 'Post Statement to GL'}
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// 6. POST READ-ONLY VISA REQUISITION TO GL MODAL
// ============================================================================

interface PostVisaRequisitionModalProps {
  requisition: VisaRenewalRequisition;
  coaAccounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  actor: AccActor;
  onClose: () => void;
  onPosted: (message: string) => Promise<void>;
}

export const PostVisaRequisitionModal: React.FC<PostVisaRequisitionModalProps> = ({
  requisition,
  coaAccounts,
  fiscalYears,
  periods,
  settings,
  rateSettings,
  actor,
  onClose,
  onPosted,
}) => {
  const openPeriods = useMemo(
    () => periods.filter(p => p.status === 'Open' && fiscalYears.some(f => f.id === p.fiscalYearId && f.status === 'Open')),
    [periods, fiscalYears]
  );
  const cashBankGl = useMemo(
    () => coaAccounts.filter(a => a.level === 'Posting' && a.active && a.type === 'Asset').sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [coaAccounts]
  );
  const targetMonthKey = `${requisition.year}-${String(requisition.month).padStart(2, '0')}`;
  const initialPeriod = openPeriods.find(p => p.monthKey === targetMonthKey) || openPeriods[0];
  const visaPolicy = useMemo(
    () => getEffectiveVisaAmortisation(rateSettings, settings, initialPeriod?.endDate),
    [rateSettings, settings, initialPeriod?.endDate]
  );

  const [mode, setMode] = useState<'Prepaid' | 'DirectExpense'>(
    visaPolicy.value.enabled ? 'Prepaid' : 'DirectExpense'
  );
  const [amortisationMonths, setAmortisationMonths] = useState(visaPolicy.value.defaultMonths || 12);
  const [creditAccountId, setCreditAccountId] = useState(
    settings.defaultMappings.defaultBankAccountId || settings.defaultMappings.pettyCashAccountId || 'acc_1113'
  );
  const [periodId, setPeriodId] = useState(initialPeriod?.id || '');
  const [postingDate, setPostingDate] = useState(initialPeriod?.endDate || getQatarTodayISO());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const monthlySlice = amortisationMonths > 0 ? roundQAR((requisition.totalAmount || 0) / amortisationMonths) : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const period = openPeriods.find(p => p.id === periodId);
    const fy = period ? fiscalYears.find(f => f.id === period.fiscalYearId) : null;
    if (!period || !fy) {
      setError('Select an Open accounting period.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const posted = await postVisaRequisitionToGl({
        requisition,
        mode,
        amortisationMonths,
        creditAccountId,
        postingDate,
        fiscalYear: fy,
        period,
        settings,
        rateSettings,
        actor,
      });
      await onPosted(`Posted Visa Requisition ${requisition.reqNumber} (${mode}) to GL (${posted.journalDocNo}).`);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to post visa requisition.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form onSubmit={handleSubmit} className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-black text-white">Post Visa Requisition to GL</h3>
            <p className="text-xs text-slate-400">
              {requisition.reqNumber} • {requisition.periodLabel} • {requisition.totalEmployees} staff • <strong className="text-white font-mono">{formatQAR(requisition.totalAmount || 0)}</strong>
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">{error}</div>}

        <div className="space-y-3 text-xs">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Accounting Treatment</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('Prepaid')}
                className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                  mode === 'Prepaid' ? 'bg-cyan-500/20 border-cyan-500/45 text-cyan-100' : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                <div className="font-bold">Prepaid &amp; Amortise</div>
                <div className="text-[10px] opacity-80">Dr Prepaid Visa (1132)</div>
              </button>
              <button
                type="button"
                onClick={() => setMode('DirectExpense')}
                className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                  mode === 'DirectExpense' ? 'bg-cyan-500/20 border-cyan-500/45 text-cyan-100' : 'bg-slate-950 border-slate-800 text-slate-400'
                }`}
              >
                <div className="font-bold">Direct Expense</div>
                <div className="text-[10px] opacity-80">Dr Visa Expense (6116)</div>
              </button>
            </div>
          </div>

          {mode === 'Prepaid' && (
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Amortisation Schedule (Months)</label>
              <input
                type="number"
                min={1}
                max={36}
                value={amortisationMonths}
                onChange={e => setAmortisationMonths(Math.max(1, Number(e.target.value || 12)))}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
              />
              <p className="text-[11px] text-cyan-300 mt-1 font-mono">Estimated monthly charge: {formatQAR(monthlySlice)} / month</p>
            </div>
          )}

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Credit Account (Bank / Cash / Petty Cash) *</label>
            <select value={creditAccountId} onChange={e => setCreditAccountId(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white">
              {cashBankGl.map(a => <option key={a.id} value={a.id}>{a.code} — {a.nameEn}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Open Period *</label>
              <select
                value={periodId}
                onChange={e => {
                  setPeriodId(e.target.value);
                  const p = openPeriods.find(x => x.id === e.target.value);
                  if (p) setPostingDate(p.endDate);
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                {openPeriods.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Posting Date *</label>
              <input type="date" required value={postingDate} onChange={e => setPostingDate(e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white" />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-slate-800 text-slate-200 text-xs font-semibold cursor-pointer">Cancel</button>
          <button type="submit" disabled={busy || openPeriods.length === 0} className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50">
            {busy ? 'Posting...' : 'Post to GL'}
          </button>
        </div>
      </form>
    </div>
  );
};
