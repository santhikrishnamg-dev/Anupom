import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownLeft,
  ArrowRightLeft,
  Ban,
  Building2,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  FileMinus2,
  FilePlus2,
  Link2,
  Plus,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { ApprovalWorkflowConfig, ProjectRevenueRecord } from '../../types';
import { addDaysISO, formatQAR, getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import {
  AccAccount,
  AccActor,
  AccArInvoice,
  AccArInvoiceKind,
  AccArPaymentMethod,
  AccArReceipt,
  AccArReceiptKind,
  AccCostCentreRef,
  AccCustomer,
  AccFiscalYear,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  ArInvoiceLineInput,
  applyUnallocatedAdvanceToInvoice,
  bouncePdcReceipt,
  clearPdcReceipt,
  createAndPostArInvoice,
  createAndPostArReceipt,
  findMatchingPeriod,
  formatDDMMYYYY,
  getEffectiveApprovalThresholds,
  getEffectiveFxRate,
  getEffectiveFxRatesTable,
  importAndLinkProjectInvoice,
  normalizeToIsoDate,
  requestBadDebtWriteOff,
  saveArCustomer,
} from '../../services/accounting';

const INPUT_CLS =
  'w-full px-3 py-2 rounded-xl bg-slate-950/90 border border-slate-700/80 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-cyan-400';
const LABEL_CLS = 'block text-[11px] font-semibold text-slate-300 mb-1';

function getDefaultOpenPeriod(
  periods: AccPeriod[],
  fiscalYears: AccFiscalYear[],
  allowSoftClose: boolean = false
): { fiscalYear: AccFiscalYear | null; period: AccPeriod | null } {
  const openFyIds = new Set(fiscalYears.filter(y => y.status === 'Open').map(y => y.id));
  const eligible = periods.filter(
    p =>
      openFyIds.has(p.fiscalYearId) &&
      (p.status === 'Open' || (allowSoftClose && p.status === 'Soft-close'))
  );
  if (eligible.length === 0) return { fiscalYear: null, period: null };
  const today = getQatarTodayISO();
  const matched =
    eligible.find(p => today >= p.startDate && today <= p.endDate) || eligible[eligible.length - 1];
  const fy = fiscalYears.find(y => y.id === matched.fiscalYearId) || null;
  return { fiscalYear: fy, period: matched };
}

function clampDateToPeriod(isoDate: string, period: AccPeriod | null): string {
  if (!period) return isoDate;
  if (isoDate < period.startDate) return period.startDate;
  if (isoDate > period.endDate) return period.endDate;
  return isoDate;
}

// ============================================================================
// 1. CUSTOMER CREATE / EDIT MODAL
// ============================================================================

interface CustomerFormModalProps {
  customer?: AccCustomer | null;
  existingCustomers: AccCustomer[];
  accounts: AccAccount[];
  settings: AccSettings;
  actor: AccActor;
  onClose: () => void;
  onSaved: (customer: AccCustomer) => Promise<void>;
}

export const CustomerFormModal: React.FC<CustomerFormModalProps> = ({
  customer,
  existingCustomers,
  accounts,
  settings,
  actor,
  onClose,
  onSaved,
}) => {
  const receivableAccounts = useMemo(
    () =>
      accounts.filter(
        a =>
          a.level === 'Posting' &&
          a.active &&
          a.type === 'Asset' &&
          (a.statementLine === 'BS-TradeAndOtherReceivables' ||
            a.id === settings.defaultMappings.arControlAccountId ||
            a.code.startsWith('112'))
      ),
    [accounts, settings.defaultMappings.arControlAccountId]
  );

  const defaultArId =
    customer?.receivableAccountId ||
    settings.defaultMappings.arControlAccountId ||
    receivableAccounts[0]?.id ||
    'acc_1122';

  const [code, setCode] = useState(customer?.code || '');
  const [nameEn, setNameEn] = useState(customer?.nameEn || '');
  const [nameAr, setNameAr] = useState(customer?.nameAr || '');
  const [crNumber, setCrNumber] = useState(customer?.crNumber || '');
  const [taxId, setTaxId] = useState(customer?.taxId || '');
  const [contactPerson, setContactPerson] = useState(customer?.contactPerson || '');
  const [email, setEmail] = useState(customer?.email || '');
  const [phone, setPhone] = useState(customer?.phone || '');
  const [address, setAddress] = useState(customer?.address || '');
  const [paymentTermsDays, setPaymentTermsDays] = useState(String(customer?.paymentTermsDays ?? 30));
  const [creditLimitQAR, setCreditLimitQAR] = useState(String(customer?.creditLimitQAR ?? 0));
  const [receivableAccountId, setReceivableAccountId] = useState(defaultArId);
  const [notes, setNotes] = useState(customer?.notes || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const saved = await saveArCustomer({
        existingId: customer?.id,
        code: code.trim() || undefined,
        nameEn,
        nameAr,
        crNumber,
        taxId,
        contactPerson,
        email,
        phone,
        address,
        paymentTermsDays: Number(paymentTermsDays || 0),
        creditLimitQAR: Number(creditLimitQAR || 0),
        receivableAccountId,
        notes,
        existingCustomers,
        actor,
      });
      await onSaved(saved);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save customer record.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/35 flex items-center justify-center text-cyan-300">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {customer ? `Edit Customer — ${customer.code}` : 'New Customer Master'}
              </h3>
              <p className="text-[11px] text-slate-400">
                Stored in acc_customers with dedicated AR receivable GL account and credit limit
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={LABEL_CLS}>Customer Code (optional)</label>
              <input
                type="text"
                value={code}
                onChange={e => setCode(e.target.value)}
                placeholder="Auto e.g. CUST-001"
                className={`${INPUT_CLS} font-mono uppercase`}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={LABEL_CLS}>Customer Name (English) *</label>
              <input
                type="text"
                required
                value={nameEn}
                onChange={e => setNameEn(e.target.value)}
                placeholder="Legal customer entity name"
                className={INPUT_CLS}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-1">
              <label className={LABEL_CLS}>Name (Arabic)</label>
              <input
                type="text"
                dir="rtl"
                value={nameAr}
                onChange={e => setNameAr(e.target.value)}
                placeholder="اسم العميل بالعربية"
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>CR Number</label>
              <input
                type="text"
                value={crNumber}
                onChange={e => setCrNumber(e.target.value)}
                placeholder="Commercial Registration"
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Tax Card / TIN</label>
              <input
                type="text"
                value={taxId}
                onChange={e => setTaxId(e.target.value)}
                placeholder="GTA Tax ID"
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={LABEL_CLS}>Contact Person</label>
              <input
                type="text"
                value={contactPerson}
                onChange={e => setContactPerson(e.target.value)}
                placeholder="AP / Finance contact"
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Email</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="accounts@customer.com"
                className={INPUT_CLS}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Phone</label>
              <input
                type="text"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                placeholder="+974 xxxx xxxx"
                className={INPUT_CLS}
              />
            </div>
          </div>

          <div>
            <label className={LABEL_CLS}>Billing Address</label>
            <input
              type="text"
              value={address}
              onChange={e => setAddress(e.target.value)}
              placeholder="P.O. Box, Street, Zone, Doha, Qatar"
              className={INPUT_CLS}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={LABEL_CLS}>Payment Terms (Days)</label>
              <input
                type="number"
                min={0}
                max={365}
                value={paymentTermsDays}
                onChange={e => setPaymentTermsDays(e.target.value)}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Credit Limit (QAR)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={creditLimitQAR}
                onChange={e => setCreditLimitQAR(e.target.value)}
                className={`${INPUT_CLS} font-mono`}
              />
              <p className="text-[10px] text-slate-500 mt-0.5">0 = no credit-limit cap warning</p>
            </div>
            <div>
              <label className={LABEL_CLS}>Receivable GL Account *</label>
              <select
                required
                value={receivableAccountId}
                onChange={e => setReceivableAccountId(e.target.value)}
                className={INPUT_CLS}
              >
                {receivableAccounts.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.nameEn}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className={LABEL_CLS}>Internal Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Retention release terms, billing instructions, etc."
              className={INPUT_CLS}
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : customer ? 'Update Customer' : 'Create Customer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 2. IMPORT / LINK READ-ONLY PROJECT REVENUES MODAL
// ============================================================================

interface ProjectRevenueImportModalProps {
  projectRevenues: ProjectRevenueRecord[];
  customers: AccCustomer[];
  existingInvoices: AccArInvoice[];
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  costCentres: AccCostCentreRef[];
  settings: AccSettings;
  actor: AccActor;
  onClose: () => void;
  onCompleted: (message: string) => Promise<void>;
}

export const ProjectRevenueImportModal: React.FC<ProjectRevenueImportModalProps> = ({
  projectRevenues,
  customers,
  existingInvoices,
  accounts,
  fiscalYears,
  periods,
  costCentres,
  settings,
  actor,
  onClose,
  onCompleted,
}) => {
  const linkedIds = useMemo(
    () => new Set(existingInvoices.map(i => i.sourceProjectRevenueId).filter(Boolean) as string[]),
    [existingInvoices]
  );

  const unlinkedRecords = useMemo(
    () => projectRevenues.filter(pr => pr.id && !linkedIds.has(pr.id) && Number(pr.invoiceValue || 0) > 0),
    [projectRevenues, linkedIds]
  );

  const openFyIds = useMemo(
    () => new Set(fiscalYears.filter(y => y.status === 'Open').map(y => y.id)),
    [fiscalYears]
  );
  const openPeriods = useMemo(
    () => periods.filter(p => openFyIds.has(p.fiscalYearId) && p.status === 'Open'),
    [periods, openFyIds]
  );
  const defaultOpen = useMemo(() => getDefaultOpenPeriod(periods, fiscalYears, false), [periods, fiscalYears]);

  const revenueAccounts = useMemo(
    () =>
      accounts.filter(
        a => a.level === 'Posting' && a.active && (a.type === 'Revenue' || a.type === 'FinanceOther')
      ),
    [accounts]
  );
  const deductionAccounts = useMemo(
    () =>
      accounts.filter(
        a =>
          a.level === 'Posting' &&
          a.active &&
          (a.type === 'Revenue' || a.type === 'COGS' || a.type === 'OperatingExpense' || a.type === 'Asset')
      ),
    [accounts]
  );
  const bankCashAccounts = useMemo(
    () =>
      accounts.filter(
        a =>
          a.level === 'Posting' &&
          a.active &&
          a.type === 'Asset' &&
          (a.cashFlowClass === 'CashEquivalent' || a.statementLine === 'BS-CashAndBank')
      ),
    [accounts]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() => unlinkedRecords.slice(0, 10).map(r => r.id));
  const [customerOverrides, setCustomerOverrides] = useState<Record<string, string>>({});
  const [costCentreOverrides, setCostCentreOverrides] = useState<Record<string, string>>({});
  const [fallbackPeriodId, setFallbackPeriodId] = useState(defaultOpen.period?.id || '');
  const [revenueAccountId, setRevenueAccountId] = useState(
    settings.defaultMappings.defaultRevenueAccountId ||
      revenueAccounts.find(a => a.code === '4111')?.id ||
      revenueAccounts[0]?.id ||
      ''
  );
  const [deductionAccountId, setDeductionAccountId] = useState(
    settings.defaultMappings.salesDiscountsAccountId ||
      deductionAccounts.find(a => a.code === '4115')?.id ||
      deductionAccounts[0]?.id ||
      ''
  );
  const [advanceHandling, setAdvanceHandling] = useState<'offsetAdvanceLiability' | 'reduceRevenue'>(
    'offsetAdvanceLiability'
  );
  const [alsoRecordReceipt, setAlsoRecordReceipt] = useState(false);
  const [receiptBankAccountId, setReceiptBankAccountId] = useState(
    settings.defaultMappings.defaultBankAccountId || bankCashAccounts[0]?.id || ''
  );
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<string[]>([]);

  const findCustomerForCompany = (companyName: string): AccCustomer | undefined => {
    const key = (companyName || '').trim().toLowerCase();
    if (!key) return undefined;
    return customers.find(c => c.nameEn.trim().toLowerCase() === key);
  };

  const toggleAll = () => {
    if (selectedIds.length === unlinkedRecords.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(unlinkedRecords.map(r => r.id));
    }
  };

  const toggleRow = (id: string) => {
    setSelectedIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  };

  const selectedPreviewTotals = useMemo(() => {
    const sel = new Set(selectedIds);
    return unlinkedRecords
      .filter(r => sel.has(r.id))
      .reduce(
        (acc, r) => {
          const gross = roundQAR(Math.max(0, Number(r.invoiceValue || 0)));
          const adv = roundQAR(Math.max(0, Number(r.advance || 0)));
          const ret = roundQAR(Math.max(0, Number(r.retention || 0)));
          const gp = roundQAR(Math.max(0, Number(r.gpMedicalExp || 0)));
          const net = roundQAR(gross - adv - ret - gp);
          const rec = Math.min(Math.max(0, net), roundQAR(Math.max(0, Number(r.amountReceived || 0))));
          return {
            gross: roundQAR(acc.gross + gross),
            adv: roundQAR(acc.adv + adv),
            ret: roundQAR(acc.ret + ret),
            gp: roundQAR(acc.gp + gp),
            net: roundQAR(acc.net + net),
            rec: roundQAR(acc.rec + rec),
          };
        },
        { gross: 0, adv: 0, ret: 0, gp: 0, net: 0, rec: 0 }
      );
  }, [unlinkedRecords, selectedIds]);

  const handleImport = async () => {
    if (selectedIds.length === 0) {
      setError('Select at least one unlinked project invoice.');
      return;
    }
    const fallbackPeriod = openPeriods.find(p => p.id === fallbackPeriodId) || null;
    if (!fallbackPeriod) {
      setError('Create or open at least one Open accounting period before linking project invoices.');
      return;
    }
    if (!revenueAccountId) {
      setError('Select a Posting Revenue GL account.');
      return;
    }

    setRunning(true);
    setError(null);
    setRowErrors([]);

    const workingCustomers = [...customers];
    const workingInvoices = [...existingInvoices];
    let linkedCount = 0;
    let receiptCount = 0;
    const failures: string[] = [];
    const arControlId = settings.defaultMappings.arControlAccountId || 'acc_1122';

    try {
      for (const id of selectedIds) {
        const pr = unlinkedRecords.find(r => r.id === id);
        if (!pr) continue;
        try {
          const chosenCustId = customerOverrides[pr.id];
          let customer: AccCustomer | undefined;
          if (chosenCustId && chosenCustId !== '__AUTO__') {
            customer = workingCustomers.find(c => c.id === chosenCustId);
          } else {
            const label = (pr.company || 'Unnamed Project Client').trim();
            customer = workingCustomers.find(c => c.nameEn.trim().toLowerCase() === label.toLowerCase());
            if (!customer) {
              customer = await saveArCustomer({
                nameEn: label,
                paymentTermsDays: 30,
                creditLimitQAR: 0,
                receivableAccountId: arControlId,
                notes: 'Auto-created while linking read-only project_revenues invoice',
                existingCustomers: workingCustomers,
                actor,
              });
              workingCustomers.push(customer);
            }
          }
          if (!customer) throw new Error('Unable to resolve customer.');

          const invIso = normalizeToIsoDate(pr.invoiceDate, fallbackPeriod.startDate);
          const matched = findMatchingPeriod(invIso, openPeriods, fiscalYears);
          const targetPeriod = matched?.period || fallbackPeriod;
          const targetFy =
            matched?.fiscalYear || fiscalYears.find(y => y.id === targetPeriod.fiscalYearId);
          if (!targetFy) throw new Error('Target fiscal year not found.');
          const postingDate = clampDateToPeriod(invIso, targetPeriod);

          const costCentre = (
            costCentreOverrides[pr.id] ??
            pr.projectName ??
            costCentres[0]?.name ??
            'General'
          ).trim();

          const res = await importAndLinkProjectInvoice({
            projectRevenue: pr,
            customer,
            fiscalYear: targetFy,
            period: targetPeriod,
            postingDate,
            revenueAccountId,
            otherDeductionAccountId: deductionAccountId || undefined,
            costCentre,
            advanceHandling,
            alsoRecordHistoricalReceipt: alsoRecordReceipt,
            receiptDepositAccountId: receiptBankAccountId || undefined,
            existingInvoices: workingInvoices,
            accounts,
            settings,
            actor,
          });
          workingInvoices.push(res.invoice);
          linkedCount++;
          if (res.initialReceipt) receiptCount++;
        } catch (rowErr: any) {
          failures.push(`${pr.invoiceNo}: ${rowErr?.message || 'Failed to post'}`);
        }
      }

      if (linkedCount > 0) {
        const msg = `Linked & posted ${linkedCount} project invoice${linkedCount === 1 ? '' : 's'}${receiptCount > 0 ? ` and ${receiptCount} initial receipt${receiptCount === 1 ? '' : 's'}` : ''} to the General Ledger.${failures.length > 0 ? ` (${failures.length} skipped — review errors)` : ''}`;
        await onCompleted(msg);
      }

      if (failures.length > 0) {
        setRowErrors(failures);
        setSelectedIds(prev =>
          prev.filter(id => {
            const pr = unlinkedRecords.find(r => r.id === id);
            return pr && failures.some(f => f.startsWith(`${pr.invoiceNo}:`));
          })
        );
      } else {
        onClose();
      }
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-5xl rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-300">
              <Link2 className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white">Link Read-Only Project Invoices</h3>
                <span className="px-2 py-0.5 rounded-md bg-slate-800 border border-slate-700 text-[10px] font-semibold text-slate-300">
                  {linkedIds.size} already linked • {unlinkedRecords.length} available
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Reads project_revenues strictly read-only (never modifies source records). Idempotent GL lock prevents double posting.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {rowErrors.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 space-y-1">
              <div className="font-bold">Some invoices could not be linked:</div>
              <ul className="list-disc pl-5 space-y-0.5 text-[11px]">
                {rowErrors.map((e, idx) => (
                  <li key={idx}>{e}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Posting Configuration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 p-3.5 rounded-xl bg-slate-950/70 border border-slate-800">
            <div>
              <label className={LABEL_CLS}>Revenue Account (Cr) *</label>
              <select
                value={revenueAccountId}
                onChange={e => setRevenueAccountId(e.target.value)}
                className={INPUT_CLS}
              >
                {revenueAccounts.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.nameEn} {a.costCentreRequired ? '[CC]' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>GP / Medical Deduction (Dr)</label>
              <select
                value={deductionAccountId}
                onChange={e => setDeductionAccountId(e.target.value)}
                className={INPUT_CLS}
              >
                {deductionAccounts.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Advance Deduction Treatment</label>
              <select
                value={advanceHandling}
                onChange={e =>
                  setAdvanceHandling(e.target.value as 'offsetAdvanceLiability' | 'reduceRevenue')
                }
                className={INPUT_CLS}
              >
                <option value="offsetAdvanceLiability">Dr Advances from Customers (2114)</option>
                <option value="reduceRevenue">Reduce Credited Revenue</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Fallback Open Period *</label>
              <select
                value={fallbackPeriodId}
                onChange={e => setFallbackPeriodId(e.target.value)}
                className={INPUT_CLS}
              >
                {openPeriods.length === 0 && <option value="">No Open Periods</option>}
                {openPeriods.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.fiscalYearCode})
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-slate-500 mt-0.5">
                Auto-matches invoice date if that period is Open
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-950/60 border border-slate-800">
            <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={alsoRecordReceipt}
                onChange={e => setAlsoRecordReceipt(e.target.checked)}
                className="rounded border-slate-600 bg-slate-900 text-cyan-500"
              />
              <span>Also post initial Receipt Voucher (RV) for existing amountReceived</span>
            </label>
            {alsoRecordReceipt && (
              <div className="w-full sm:w-72">
                <select
                  value={receiptBankAccountId}
                  onChange={e => setReceiptBankAccountId(e.target.value)}
                  className={INPUT_CLS}
                >
                  {bankCashAccounts.map(a => (
                    <option key={a.id} value={a.id}>
                      Dr {a.code} — {a.nameEn}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {unlinkedRecords.length === 0 ? (
            <div className="py-10 text-center space-y-2 rounded-xl border border-slate-800 bg-slate-950/40">
              <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto" />
              <div className="text-sm font-semibold text-white">All project invoices are already linked</div>
              <p className="text-xs text-slate-400">
                No unlinked records with positive invoice value were found in project_revenues.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950 text-slate-400 text-[11px] uppercase border-b border-slate-800">
                  <tr>
                    <th className="p-2.5 w-8">
                      <input
                        type="checkbox"
                        checked={selectedIds.length === unlinkedRecords.length && unlinkedRecords.length > 0}
                        onChange={toggleAll}
                        className="rounded border-slate-600"
                      />
                    </th>
                    <th className="p-2.5">Invoice / Date</th>
                    <th className="p-2.5">Customer Mapping</th>
                    <th className="p-2.5">Cost Centre</th>
                    <th className="p-2.5 text-right">Gross</th>
                    <th className="p-2.5 text-right">Advance</th>
                    <th className="p-2.5 text-right">Retention</th>
                    <th className="p-2.5 text-right">GP/Med</th>
                    <th className="p-2.5 text-right">Net AR</th>
                    <th className="p-2.5 text-right">Rec&apos;d</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {unlinkedRecords.map(pr => {
                    const gross = roundQAR(Number(pr.invoiceValue || 0));
                    const adv = roundQAR(Number(pr.advance || 0));
                    const ret = roundQAR(Number(pr.retention || 0));
                    const gp = roundQAR(Number(pr.gpMedicalExp || 0));
                    const net = roundQAR(gross - adv - ret - gp);
                    const matchedCustomer = findCustomerForCompany(pr.company);
                    const selected = selectedIds.includes(pr.id);
                    const invIso = normalizeToIsoDate(pr.invoiceDate);
                    const invPeriod = findMatchingPeriod(invIso, openPeriods, fiscalYears)?.period;
                    const fallbackLabel = openPeriods.find(p => p.id === fallbackPeriodId)?.label || '—';

                    return (
                      <tr key={pr.id} className={selected ? 'bg-cyan-500/5' : 'hover:bg-slate-800/40'}>
                        <td className="p-2.5">
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => toggleRow(pr.id)}
                            className="rounded border-slate-600"
                          />
                        </td>
                        <td className="p-2.5 whitespace-nowrap">
                          <div className="font-mono font-semibold text-white">{pr.invoiceNo}</div>
                          <div className="text-[10px] text-slate-400">
                            {formatDDMMYYYY(invIso)} • {invPeriod ? invPeriod.label : `→ ${fallbackLabel}`}
                          </div>
                        </td>
                        <td className="p-2.5 min-w-[185px]">
                          <select
                            value={customerOverrides[pr.id] ?? (matchedCustomer?.id || '__AUTO__')}
                            onChange={e =>
                              setCustomerOverrides(prev => ({ ...prev, [pr.id]: e.target.value }))
                            }
                            className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-slate-200"
                          >
                            <option value="__AUTO__">
                              {matchedCustomer
                                ? `Match: ${matchedCustomer.nameEn}`
                                : `+ Auto-create "${pr.company || 'Client'}"`}
                            </option>
                            {customers.map(c => (
                              <option key={c.id} value={c.id}>
                                {c.code} — {c.nameEn}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-2.5 min-w-[140px]">
                          <input
                            type="text"
                            list="acc-ar-cost-centres-list"
                            value={costCentreOverrides[pr.id] ?? pr.projectName ?? ''}
                            onChange={e =>
                              setCostCentreOverrides(prev => ({ ...prev, [pr.id]: e.target.value }))
                            }
                            placeholder="Project / CC"
                            className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-[11px] text-slate-200"
                          />
                        </td>
                        <td className="p-2.5 text-right font-mono text-slate-200">{formatQAR(gross)}</td>
                        <td className="p-2.5 text-right font-mono text-amber-300">{adv > 0 ? formatQAR(adv) : '—'}</td>
                        <td className="p-2.5 text-right font-mono text-purple-300">{ret > 0 ? formatQAR(ret) : '—'}</td>
                        <td className="p-2.5 text-right font-mono text-rose-300">{gp > 0 ? formatQAR(gp) : '—'}</td>
                        <td className="p-2.5 text-right font-mono font-bold text-cyan-300">{formatQAR(net)}</td>
                        <td className="p-2.5 text-right font-mono text-emerald-300">
                          {Number(pr.amountReceived || 0) > 0 ? formatQAR(Number(pr.amountReceived)) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <datalist id="acc-ar-cost-centres-list">
                {costCentres.map(cc => (
                  <option key={cc.id} value={cc.name} />
                ))}
              </datalist>
            </div>
          )}

          {/* Double-Entry Totals Preview */}
          {selectedIds.length > 0 && (
            <div className="p-3.5 rounded-xl bg-slate-950/80 border border-cyan-500/25 grid grid-cols-2 sm:grid-cols-6 gap-2 text-[11px]">
              <div>
                <div className="text-slate-400">Dr Receivable</div>
                <div className="font-mono font-bold text-cyan-300">{formatQAR(selectedPreviewTotals.net)}</div>
              </div>
              <div>
                <div className="text-slate-400">Dr Retention</div>
                <div className="font-mono font-bold text-purple-300">{formatQAR(selectedPreviewTotals.ret)}</div>
              </div>
              <div>
                <div className="text-slate-400">
                  {advanceHandling === 'offsetAdvanceLiability' ? 'Dr Advances' : 'Adv. Offset Rev'}
                </div>
                <div className="font-mono font-bold text-amber-300">{formatQAR(selectedPreviewTotals.adv)}</div>
              </div>
              <div>
                <div className="text-slate-400">Dr GP/Med Ded.</div>
                <div className="font-mono font-bold text-rose-300">{formatQAR(selectedPreviewTotals.gp)}</div>
              </div>
              <div>
                <div className="text-slate-400">Cr Revenue</div>
                <div className="font-mono font-bold text-emerald-300">
                  {formatQAR(
                    advanceHandling === 'reduceRevenue'
                      ? roundQAR(selectedPreviewTotals.gross - selectedPreviewTotals.adv)
                      : selectedPreviewTotals.gross
                  )}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Initial RV</div>
                <div className="font-mono font-bold text-white">
                  {alsoRecordReceipt ? formatQAR(selectedPreviewTotals.rec) : 'Skipped'}
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={running}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleImport}
              disabled={running || selectedIds.length === 0 || openPeriods.length === 0}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {running
                ? 'Linking & Posting...'
                : `Link & Post Selected (${selectedIds.length})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 3. MANUAL SALES INVOICE / CREDIT NOTE MODAL
// ============================================================================

interface ArInvoiceFormModalProps {
  initialKind?: AccArInvoiceKind;
  customers: AccCustomer[];
  invoices: AccArInvoice[];
  customerOpenMap: Map<string, number>;
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  costCentres: AccCostCentreRef[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  actor: AccActor;
  onClose: () => void;
  onPosted: (invoice: AccArInvoice) => Promise<void>;
}

export const ArInvoiceFormModal: React.FC<ArInvoiceFormModalProps> = ({
  initialKind = 'Invoice',
  customers,
  invoices,
  customerOpenMap,
  accounts,
  fiscalYears,
  periods,
  costCentres,
  settings,
  rateSettings,
  actor,
  onClose,
  onPosted,
}) => {
  const activeCustomers = useMemo(() => customers.filter(c => c.active), [customers]);
  const openFyIds = useMemo(
    () => new Set(fiscalYears.filter(y => y.status === 'Open').map(y => y.id)),
    [fiscalYears]
  );
  const openPeriods = useMemo(
    () => periods.filter(p => openFyIds.has(p.fiscalYearId) && p.status === 'Open'),
    [periods, openFyIds]
  );
  const defaultOpen = useMemo(() => getDefaultOpenPeriod(periods, fiscalYears, false), [periods, fiscalYears]);

  const revenueAccounts = useMemo(
    () =>
      accounts.filter(
        a =>
          a.level === 'Posting' &&
          a.active &&
          (a.type === 'Revenue' || a.type === 'FinanceOther')
      ),
    [accounts]
  );
  const defaultRevId =
    initialKind === 'CreditNote'
      ? settings.defaultMappings.salesDiscountsAccountId ||
        settings.defaultMappings.defaultRevenueAccountId ||
        revenueAccounts[0]?.id ||
        ''
      : settings.defaultMappings.defaultRevenueAccountId || revenueAccounts[0]?.id || '';

  const [kind, setKind] = useState<AccArInvoiceKind>(initialKind);
  const [customerId, setCustomerId] = useState(activeCustomers[0]?.id || '');
  const [linkedInvoiceId, setLinkedInvoiceId] = useState('');
  const [periodId, setPeriodId] = useState(defaultOpen.period?.id || '');
  const [invoiceDate, setInvoiceDate] = useState(() =>
    clampDateToPeriod(getQatarTodayISO(), defaultOpen.period)
  );
  const [dueDate, setDueDate] = useState(() =>
    addDaysISO(
      clampDateToPeriod(getQatarTodayISO(), defaultOpen.period),
      activeCustomers[0]?.paymentTermsDays || 30
    )
  );
  const [currency, setCurrency] = useState('QAR');
  const [exchangeRate, setExchangeRate] = useState('1');
  const [advanceDeductionQAR, setAdvanceDeductionQAR] = useState('0');
  const [retentionAmountQAR, setRetentionAmountQAR] = useState('0');
  const [notes, setNotes] = useState('');
  const [ackCreditOverrun, setAckCreditOverrun] = useState(false);
  const [lines, setLines] = useState<ArInvoiceLineInput[]>([
    {
      description: '',
      revenueAccountId: defaultRevId,
      costCentre: costCentres[0]?.name || '',
      quantity: 1,
      unitPriceForeign: 0,
    },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedCustomer = activeCustomers.find(c => c.id === customerId) || null;
  const selectedPeriod = openPeriods.find(p => p.id === periodId) || null;
  const selectedFy = selectedPeriod
    ? fiscalYears.find(y => y.id === selectedPeriod.fiscalYearId) || null
    : null;

  const customerOpenInvoices = useMemo(
    () =>
      invoices.filter(
        i =>
          i.customerId === customerId &&
          i.kind === 'Invoice' &&
          i.status !== 'Reversed' &&
          i.balanceReceivableQAR > 0.005
      ),
    [invoices, customerId]
  );

  const fxNum = currency === 'QAR' ? 1 : Number(exchangeRate || 0);
  const grossForeign = roundQAR(
    lines.reduce((s, l) => s + roundQAR(Number(l.quantity || 0) * Number(l.unitPriceForeign || 0)), 0)
  );
  const grossQAR = roundQAR(grossForeign * (fxNum > 0 ? fxNum : 0));
  const advNum = kind === 'Invoice' ? roundQAR(Math.max(0, Number(advanceDeductionQAR || 0))) : 0;
  const retNum = roundQAR(Math.max(0, Number(retentionAmountQAR || 0)));
  const netReceivableQAR = roundQAR(grossQAR - advNum - retNum);

  const existingOpenAr = selectedCustomer ? customerOpenMap.get(selectedCustomer.id) || 0 : 0;
  const projectedAr = kind === 'Invoice' ? roundQAR(existingOpenAr + Math.max(0, netReceivableQAR)) : existingOpenAr;
  const exceedsCreditLimit =
    kind === 'Invoice' &&
    Boolean(selectedCustomer && selectedCustomer.creditLimitQAR > 0 && projectedAr > selectedCustomer.creditLimitQAR);

  const effectiveFxTable = useMemo(
    () => getEffectiveFxRatesTable(rateSettings, settings, invoiceDate),
    [rateSettings, settings, invoiceDate]
  );

  const currencies = useMemo(() => {
    const keys = Object.keys(effectiveFxTable);
    return keys.includes('QAR') ? keys : ['QAR', ...keys];
  }, [effectiveFxTable]);

  const handleCustomerChange = (nextId: string) => {
    setCustomerId(nextId);
    setLinkedInvoiceId('');
    setAckCreditOverrun(false);
    const c = activeCustomers.find(x => x.id === nextId);
    if (c) setDueDate(addDaysISO(invoiceDate, c.paymentTermsDays || 30));
  };

  const handlePeriodChange = (nextPid: string) => {
    setPeriodId(nextPid);
    const p = openPeriods.find(x => x.id === nextPid) || null;
    const clamped = clampDateToPeriod(invoiceDate, p);
    setInvoiceDate(clamped);
    setDueDate(addDaysISO(clamped, selectedCustomer?.paymentTermsDays || 30));
  };

  const handleCurrencyChange = (nextCur: string) => {
    setCurrency(nextCur);
    const rate =
      nextCur === 'QAR'
        ? 1
        : getEffectiveFxRate(rateSettings, settings, nextCur, invoiceDate).rateToQAR;
    setExchangeRate(String(rate));
  };

  const updateLine = (idx: number, patch: Partial<ArInvoiceLineInput>) => {
    setLines(prev => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer) {
      setError('Select an active customer first.');
      return;
    }
    if (!selectedPeriod || !selectedFy) {
      setError('Select an Open accounting period.');
      return;
    }
    if (exceedsCreditLimit && !ackCreditOverrun) {
      setError('Acknowledge the credit-limit overrun warning before posting this invoice.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const linkedInv =
        kind === 'CreditNote' && linkedInvoiceId
          ? customerOpenInvoices.find(i => i.id === linkedInvoiceId) || null
          : null;
      const created = await createAndPostArInvoice({
        kind,
        customer: selectedCustomer,
        fiscalYear: selectedFy,
        period: selectedPeriod,
        invoiceDate,
        dueDate,
        currency,
        exchangeRate: fxNum,
        advanceDeductionQAR: advNum,
        retentionAmountQAR: retNum,
        linkedCreditForInvoice: linkedInv,
        notes,
        lines,
        accounts,
        settings,
        actor,
      });
      await onPosted(created);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to post document.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl border flex items-center justify-center ${
                kind === 'Invoice'
                  ? 'bg-cyan-500/15 border-cyan-500/35 text-cyan-300'
                  : 'bg-purple-500/15 border-purple-500/35 text-purple-300'
              }`}
            >
              {kind === 'Invoice' ? <FilePlus2 className="w-4 h-4" /> : <FileMinus2 className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {kind === 'Invoice' ? 'New Sales Invoice (AR)' : 'New Customer Credit Note (CN)'}
              </h3>
              <p className="text-[11px] text-slate-400">
                Posts directly through the central posting engine with gapless numbering
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-xl bg-slate-950 border border-slate-800 p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setKind('Invoice')}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                  kind === 'Invoice' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Invoice
              </button>
              <button
                type="button"
                onClick={() => setKind('CreditNote')}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                  kind === 'CreditNote' ? 'bg-purple-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Credit Note
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {exceedsCreditLimit && selectedCustomer && (
            <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/45 text-xs text-amber-100 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">Credit Limit Warning — {selectedCustomer.nameEn}</div>
                  <div className="text-[11px] text-amber-200/90 mt-0.5">
                    Current open AR: <span className="font-mono font-semibold">{formatQAR(existingOpenAr)}</span> •
                    Projected after posting: <span className="font-mono font-semibold">{formatQAR(projectedAr)}</span> •
                    Credit limit: <span className="font-mono font-semibold">{formatQAR(selectedCustomer.creditLimitQAR)}</span>
                  </div>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-[11px] font-semibold cursor-pointer pl-6">
                <input
                  type="checkbox"
                  checked={ackCreditOverrun}
                  onChange={e => setAckCreditOverrun(e.target.checked)}
                  className="rounded border-amber-400"
                />
                <span>I confirm override acknowledgement to post above the configured credit limit</span>
              </label>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className={LABEL_CLS}>Customer *</label>
              <select
                required
                value={customerId}
                onChange={e => handleCustomerChange(e.target.value)}
                className={INPUT_CLS}
              >
                {activeCustomers.length === 0 && <option value="">Create an active customer first</option>}
                {activeCustomers.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.nameEn} (Terms: {c.paymentTermsDays}d
                    {c.creditLimitQAR > 0 ? ` • Limit: QAR ${formatQAR(c.creditLimitQAR)}` : ''})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Open Period *</label>
              <select
                required
                value={periodId}
                onChange={e => handlePeriodChange(e.target.value)}
                className={INPUT_CLS}
              >
                {openPeriods.length === 0 && <option value="">No Open Periods</option>}
                {openPeriods.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.label} ({p.fiscalYearCode})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {kind === 'CreditNote' && (
            <div>
              <label className={LABEL_CLS}>Apply Directly Against Open Invoice (optional)</label>
              <select
                value={linkedInvoiceId}
                onChange={e => setLinkedInvoiceId(e.target.value)}
                className={INPUT_CLS}
              >
                <option value="">Unlinked Credit Note (stays on customer account)</option>
                {customerOpenInvoices.map(i => (
                  <option key={i.id} value={i.id}>
                    {i.docNo} — Open QAR {formatQAR(i.balanceReceivableQAR)} (Due {formatDDMMYYYY(i.dueDate)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className={LABEL_CLS}>Document Date *</label>
              <input
                type="date"
                required
                min={selectedPeriod?.startDate}
                max={selectedPeriod?.endDate}
                value={invoiceDate}
                onChange={e => {
                  setInvoiceDate(e.target.value);
                  setDueDate(addDaysISO(e.target.value, selectedCustomer?.paymentTermsDays || 30));
                }}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Due Date *</label>
              <input
                type="date"
                required
                value={dueDate}
                onChange={e => setDueDate(e.target.value)}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Currency</label>
              <select
                value={currency}
                onChange={e => handleCurrencyChange(e.target.value)}
                className={INPUT_CLS}
              >
                {currencies.map(cur => (
                  <option key={cur} value={cur}>
                    {cur}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>FX Rate to QAR</label>
              <input
                type="number"
                step="0.0001"
                min="0.0001"
                disabled={currency === 'QAR'}
                value={exchangeRate}
                onChange={e => setExchangeRate(e.target.value)}
                className={`${INPUT_CLS} font-mono disabled:opacity-60`}
              />
            </div>
          </div>

          {/* Line Items */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-white">Line Items</span>
              <button
                type="button"
                onClick={() =>
                  setLines(prev => [
                    ...prev,
                    {
                      description: '',
                      revenueAccountId: defaultRevId,
                      costCentre: costCentres[0]?.name || '',
                      quantity: 1,
                      unitPriceForeign: 0,
                    },
                  ])
                }
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Line
              </button>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-800">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase border-b border-slate-800">
                  <tr>
                    <th className="p-2">Description *</th>
                    <th className="p-2">Revenue / Discount GL *</th>
                    <th className="p-2">Cost Centre</th>
                    <th className="p-2 w-20 text-right">Qty</th>
                    <th className="p-2 w-28 text-right">Unit ({currency})</th>
                    <th className="p-2 w-28 text-right">Amount (QAR)</th>
                    <th className="p-2 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {lines.map((line, idx) => {
                    const acc = revenueAccounts.find(a => a.id === line.revenueAccountId);
                    const lineQar = roundQAR(
                      roundQAR(Number(line.quantity || 0) * Number(line.unitPriceForeign || 0)) *
                        (fxNum > 0 ? fxNum : 0)
                    );
                    return (
                      <tr key={idx}>
                        <td className="p-1.5 min-w-[180px]">
                          <input
                            type="text"
                            required
                            value={line.description}
                            onChange={e => updateLine(idx, { description: e.target.value })}
                            placeholder="Service / deliverable description"
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                          />
                        </td>
                        <td className="p-1.5 min-w-[190px]">
                          <select
                            value={line.revenueAccountId}
                            onChange={e => updateLine(idx, { revenueAccountId: e.target.value })}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200"
                          >
                            {revenueAccounts.map(a => (
                              <option key={a.id} value={a.id}>
                                {a.code} — {a.nameEn} {a.costCentreRequired ? '[CC Req]' : ''}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-1.5 min-w-[135px]">
                          <select
                            required={Boolean(acc?.costCentreRequired)}
                            value={line.costCentre || ''}
                            onChange={e => updateLine(idx, { costCentre: e.target.value })}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-slate-200"
                          >
                            <option value="">{acc?.costCentreRequired ? 'Select CC *' : 'None'}</option>
                            {costCentres.map(cc => (
                              <option key={cc.id} value={cc.name}>
                                {cc.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            required
                            value={line.quantity}
                            onChange={e => updateLine(idx, { quantity: Number(e.target.value) })}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono text-right"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            min="0.01"
                            step="0.01"
                            required
                            value={line.unitPriceForeign}
                            onChange={e => updateLine(idx, { unitPriceForeign: Number(e.target.value) })}
                            className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono text-right"
                          />
                        </td>
                        <td className="p-1.5 text-right font-mono font-semibold text-cyan-300">
                          {formatQAR(lineQar)}
                        </td>
                        <td className="p-1.5 text-center">
                          {lines.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setLines(prev => prev.filter((_, i) => i !== idx))}
                              className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
              {kind === 'Invoice' && (
                <div>
                  <label className={LABEL_CLS}>Advance Recovery Deduction (QAR)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={advanceDeductionQAR}
                    onChange={e => setAdvanceDeductionQAR(e.target.value)}
                    className={`${INPUT_CLS} font-mono`}
                  />
                </div>
              )}
              <div>
                <label className={LABEL_CLS}>Retention Holdback (QAR)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={retentionAmountQAR}
                  onChange={e => setRetentionAmountQAR(e.target.value)}
                  className={`${INPUT_CLS} font-mono`}
                />
              </div>
              <div className="sm:col-span-2">
                <label className={LABEL_CLS}>Narration / Reference Notes</label>
                <input
                  type="text"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  placeholder="PO reference, milestone, or credit note reason"
                  className={INPUT_CLS}
                />
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-400">
                <span>Gross ({currency})</span>
                <span className="font-mono text-white">{formatQAR(grossForeign)}</span>
              </div>
              <div className="flex justify-between text-slate-400">
                <span>Gross (QAR)</span>
                <span className="font-mono text-white">{formatQAR(grossQAR)}</span>
              </div>
              {advNum > 0 && (
                <div className="flex justify-between text-amber-300">
                  <span>(-) Advance</span>
                  <span className="font-mono">{formatQAR(advNum)}</span>
                </div>
              )}
              {retNum > 0 && (
                <div className="flex justify-between text-purple-300">
                  <span>(-) Retention</span>
                  <span className="font-mono">{formatQAR(retNum)}</span>
                </div>
              )}
              <div className="pt-1.5 border-t border-slate-800 flex justify-between font-bold text-sm">
                <span className="text-slate-200">Net {kind === 'Invoice' ? 'Receivable' : 'Credit'}</span>
                <span className={`font-mono ${netReceivableQAR < 0 ? 'text-rose-400' : 'text-cyan-300'}`}>
                  QAR {formatQAR(netReceivableQAR)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || activeCustomers.length === 0 || openPeriods.length === 0}
              className={`px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-50 ${
                kind === 'Invoice' ? 'bg-cyan-600 hover:bg-cyan-500' : 'bg-purple-600 hover:bg-purple-500'
              }`}
            >
              {submitting ? 'Posting to GL...' : kind === 'Invoice' ? 'Post Sales Invoice' : 'Post Credit Note'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 4. CUSTOMER RECEIPT / ADVANCE / RETENTION RELEASE / PDC MODAL
// ============================================================================

interface ArReceiptFormModalProps {
  customers: AccCustomer[];
  invoices: AccArInvoice[];
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  actor: AccActor;
  onClose: () => void;
  onPosted: (receipt: AccArReceipt) => Promise<void>;
}

const PAYMENT_METHODS: AccArPaymentMethod[] = ['Transfer', 'Bank', 'Cheque', 'Cash', 'PDC'];

export const ArReceiptFormModal: React.FC<ArReceiptFormModalProps> = ({
  customers,
  invoices,
  accounts,
  fiscalYears,
  periods,
  settings,
  rateSettings,
  actor,
  onClose,
  onPosted,
}) => {
  const activeCustomers = useMemo(() => customers.filter(c => c.active), [customers]);
  const openFyIds = useMemo(
    () => new Set(fiscalYears.filter(y => y.status === 'Open').map(y => y.id)),
    [fiscalYears]
  );
  const openPeriods = useMemo(
    () => periods.filter(p => openFyIds.has(p.fiscalYearId) && p.status === 'Open'),
    [periods, openFyIds]
  );
  const defaultOpen = useMemo(() => getDefaultOpenPeriod(periods, fiscalYears, false), [periods, fiscalYears]);

  const cashBankAccounts = useMemo(
    () =>
      accounts.filter(
        a =>
          a.level === 'Posting' &&
          a.active &&
          a.type === 'Asset' &&
          (a.cashFlowClass === 'CashEquivalent' || a.statementLine === 'BS-CashAndBank')
      ),
    [accounts]
  );
  const pdcAccId = settings.defaultMappings.pdcReceivableAccountId || 'acc_1121';
  const pdcAcc = accounts.find(a => a.id === pdcAccId);

  const [customerId, setCustomerId] = useState(activeCustomers[0]?.id || '');
  const [receiptKind, setReceiptKind] = useState<AccArReceiptKind>('InvoiceReceipt');
  const [paymentMethod, setPaymentMethod] = useState<AccArPaymentMethod>('Transfer');
  const [periodId, setPeriodId] = useState(defaultOpen.period?.id || '');
  const [receiptDate, setReceiptDate] = useState(() =>
    clampDateToPeriod(getQatarTodayISO(), defaultOpen.period)
  );
  const [currency, setCurrency] = useState('QAR');
  const [exchangeRate, setExchangeRate] = useState('1');
  const [amountForeign, setAmountForeign] = useState('');
  const [depositAccountId, setDepositAccountId] = useState(
    settings.defaultMappings.defaultBankAccountId || cashBankAccounts[0]?.id || ''
  );
  const [referenceNo, setReferenceNo] = useState('');
  const [bankName, setBankName] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [chequeDate, setChequeDate] = useState('');
  const [notes, setNotes] = useState('');
  const [allocMap, setAllocMap] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedCustomer = activeCustomers.find(c => c.id === customerId) || null;
  const selectedPeriod = openPeriods.find(p => p.id === periodId) || null;
  const selectedFy = selectedPeriod
    ? fiscalYears.find(y => y.id === selectedPeriod.fiscalYearId) || null
    : null;

  const eligibleInvoices = useMemo(() => {
    if (receiptKind === 'AdvanceReceipt') return [];
    return invoices.filter(i => {
      if (i.customerId !== customerId || i.kind !== 'Invoice' || i.status === 'Reversed') return false;
      return receiptKind === 'RetentionRelease'
        ? (i.retentionBalanceQAR || 0) > 0.005
        : (i.balanceReceivableQAR || 0) > 0.005;
    });
  }, [invoices, customerId, receiptKind]);

  const fxNum = currency === 'QAR' ? 1 : Number(exchangeRate || 0);
  const totalQAR = roundQAR(Math.max(0, Number(amountForeign || 0)) * (fxNum > 0 ? fxNum : 0));

  const allocatedTotalQAR = useMemo(() => {
    if (receiptKind === 'AdvanceReceipt') return 0;
    return roundQAR(
      eligibleInvoices.reduce((s, inv) => s + Math.max(0, Number(allocMap[inv.id] || 0)), 0)
    );
  }, [eligibleInvoices, allocMap, receiptKind]);

  const unallocatedQAR = roundQAR(totalQAR - allocatedTotalQAR);

  const effectiveFxTable = useMemo(
    () => getEffectiveFxRatesTable(rateSettings, settings, receiptDate),
    [rateSettings, settings, receiptDate]
  );

  const currencies = useMemo(() => {
    const keys = Object.keys(effectiveFxTable);
    return keys.includes('QAR') ? keys : ['QAR', ...keys];
  }, [effectiveFxTable]);

  const handleMethodChange = (next: AccArPaymentMethod) => {
    setPaymentMethod(next);
    if (next === 'Cash' && settings.defaultMappings.cashOnHandAccountId) {
      setDepositAccountId(settings.defaultMappings.cashOnHandAccountId);
    } else if (next !== 'PDC' && settings.defaultMappings.defaultBankAccountId) {
      setDepositAccountId(settings.defaultMappings.defaultBankAccountId);
    }
  };

  const handleFillInvoice = (inv: AccArInvoice) => {
    const cap = receiptKind === 'RetentionRelease' ? inv.retentionBalanceQAR : inv.balanceReceivableQAR;
    const otherAlloc = roundQAR(allocatedTotalQAR - Math.max(0, Number(allocMap[inv.id] || 0)));
    const remaining = totalQAR > 0 ? Math.max(0, roundQAR(totalQAR - otherAlloc)) : cap;
    const fill = roundQAR(Math.min(cap, remaining > 0 ? remaining : cap));
    setAllocMap(prev => ({ ...prev, [inv.id]: String(fill) }));
    if (totalQAR <= 0 && currency === 'QAR') {
      setAmountForeign(String(roundQAR(otherAlloc + fill)));
    }
  };

  const handleAutoFifoAllocate = () => {
    let rem = totalQAR;
    const next: Record<string, string> = {};
    const ordered = [...eligibleInvoices].sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    for (const inv of ordered) {
      if (rem <= 0.005) break;
      const cap = receiptKind === 'RetentionRelease' ? inv.retentionBalanceQAR : inv.balanceReceivableQAR;
      const take = roundQAR(Math.min(cap, rem));
      if (take > 0) {
        next[inv.id] = String(take);
        rem = roundQAR(rem - take);
      }
    }
    setAllocMap(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCustomer || !selectedPeriod || !selectedFy) {
      setError('Select an active customer and an Open accounting period.');
      return;
    }
    if (allocatedTotalQAR > roundQAR(totalQAR + 0.005)) {
      setError('Allocated total cannot exceed receipt amount.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const appliedTo = receiptKind === 'RetentionRelease' ? 'Retention' : 'Receivable';
      const allocations = eligibleInvoices
        .map(inv => ({
          invoiceId: inv.id,
          amountQAR: roundQAR(Math.max(0, Number(allocMap[inv.id] || 0))),
          appliedTo: appliedTo as 'Receivable' | 'Retention',
        }))
        .filter(a => a.amountQAR > 0);

      const created = await createAndPostArReceipt({
        customer: selectedCustomer,
        receiptKind,
        paymentMethod,
        fiscalYear: selectedFy,
        period: selectedPeriod,
        receiptDate,
        currency,
        exchangeRate: fxNum,
        amountForeign: Number(amountForeign || 0),
        depositAccountId: paymentMethod === 'PDC' ? pdcAccId : depositAccountId,
        referenceNo,
        bankName,
        chequeNo,
        chequeDate,
        notes,
        allocations,
        invoices,
        accounts,
        settings,
        actor,
      });
      await onPosted(created);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to post receipt voucher.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-4xl rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-300">
              <ArrowDownLeft className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">Record Customer Receipt (RV)</h3>
              <p className="text-[11px] text-slate-400">
                Invoice collection, partial payment, advance deposit, retention release, or Post-Dated Cheque (PDC)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={LABEL_CLS}>Customer *</label>
              <select
                required
                value={customerId}
                onChange={e => {
                  setCustomerId(e.target.value);
                  setAllocMap({});
                }}
                className={INPUT_CLS}
              >
                {activeCustomers.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.nameEn}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Receipt Type</label>
              <select
                value={receiptKind}
                onChange={e => {
                  setReceiptKind(e.target.value as AccArReceiptKind);
                  setAllocMap({});
                }}
                className={INPUT_CLS}
              >
                <option value="InvoiceReceipt">Invoice Collection</option>
                <option value="AdvanceReceipt">Customer Advance / Deposit</option>
                <option value="RetentionRelease">Retention Release</option>
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Payment Method</label>
              <select
                value={paymentMethod}
                onChange={e => handleMethodChange(e.target.value as AccArPaymentMethod)}
                className={INPUT_CLS}
              >
                {PAYMENT_METHODS.map(m => (
                  <option key={m} value={m}>
                    {m === 'PDC' ? 'PDC (Post-Dated Cheque — Held)' : m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div>
              <label className={LABEL_CLS}>Open Period *</label>
              <select
                required
                value={periodId}
                onChange={e => {
                  setPeriodId(e.target.value);
                  const p = openPeriods.find(x => x.id === e.target.value) || null;
                  setReceiptDate(clampDateToPeriod(receiptDate, p));
                }}
                className={INPUT_CLS}
              >
                {openPeriods.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Receipt Date *</label>
              <input
                type="date"
                required
                min={selectedPeriod?.startDate}
                max={selectedPeriod?.endDate}
                value={receiptDate}
                onChange={e => setReceiptDate(e.target.value)}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Currency</label>
              <select
                value={currency}
                onChange={e => {
                  const nextCur = e.target.value;
                  setCurrency(nextCur);
                  setExchangeRate(
                    String(
                      nextCur === 'QAR'
                        ? 1
                        : getEffectiveFxRate(rateSettings, settings, nextCur, receiptDate).rateToQAR
                    )
                  );
                }}
                className={INPUT_CLS}
              >
                {currencies.map(cur => (
                  <option key={cur} value={cur}>
                    {cur}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>FX Rate</label>
              <input
                type="number"
                step="0.0001"
                min="0.0001"
                disabled={currency === 'QAR'}
                value={exchangeRate}
                onChange={e => setExchangeRate(e.target.value)}
                className={`${INPUT_CLS} font-mono disabled:opacity-60`}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Amount ({currency}) *</label>
              <input
                type="number"
                required
                min="0.01"
                step="0.01"
                value={amountForeign}
                onChange={e => setAmountForeign(e.target.value)}
                placeholder="0.00"
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>
                {paymentMethod === 'PDC' ? 'PDC Receivable GL Account (Locked)' : 'Deposit Into Cash / Bank GL *'}
              </label>
              {paymentMethod === 'PDC' ? (
                <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 font-mono">
                  {pdcAcc ? `${pdcAcc.code} — ${pdcAcc.nameEn}` : pdcAccId} (Held until Cleared)
                </div>
              ) : (
                <select
                  required
                  value={depositAccountId}
                  onChange={e => setDepositAccountId(e.target.value)}
                  className={INPUT_CLS}
                >
                  {cashBankAccounts.map(a => (
                    <option key={a.id} value={a.id}>
                      {a.code} — {a.nameEn}
                    </option>
                  ))}
                </select>
              )}
            </div>
            <div>
              <label className={LABEL_CLS}>Reference / Transfer Slip #</label>
              <input
                type="text"
                value={referenceNo}
                onChange={e => setReferenceNo(e.target.value)}
                placeholder="TT ref, bank advice, receipt ref"
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
          </div>

          {(paymentMethod === 'Cheque' || paymentMethod === 'PDC' || paymentMethod === 'Bank' || paymentMethod === 'Transfer') && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className={LABEL_CLS}>Drawee / Remitting Bank</label>
                <input
                  type="text"
                  value={bankName}
                  onChange={e => setBankName(e.target.value)}
                  placeholder="Customer bank name"
                  className={INPUT_CLS}
                />
              </div>
              {(paymentMethod === 'Cheque' || paymentMethod === 'PDC') && (
                <>
                  <div>
                    <label className={LABEL_CLS}>Cheque Number *</label>
                    <input
                      type="text"
                      required
                      value={chequeNo}
                      onChange={e => setChequeNo(e.target.value)}
                      placeholder="Cheque #"
                      className={`${INPUT_CLS} font-mono`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>
                      {paymentMethod === 'PDC' ? 'Maturity / PDC Date *' : 'Cheque Date'}
                    </label>
                    <input
                      type="date"
                      required={paymentMethod === 'PDC'}
                      value={chequeDate}
                      onChange={e => setChequeDate(e.target.value)}
                      className={`${INPUT_CLS} font-mono`}
                    />
                  </div>
                </>
              )}
            </div>
          )}

          {/* Allocations */}
          {receiptKind !== 'AdvanceReceipt' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white">
                  Allocate to Open {receiptKind === 'RetentionRelease' ? 'Retentions' : 'Invoices'}
                </span>
                {eligibleInvoices.length > 0 && totalQAR > 0 && (
                  <button
                    type="button"
                    onClick={handleAutoFifoAllocate}
                    className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/35 text-cyan-200 text-[11px] font-semibold cursor-pointer"
                  >
                    Auto-Allocate Oldest (FIFO)
                  </button>
                )}
              </div>

              {eligibleInvoices.length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-[11px] text-slate-400">
                  No open {receiptKind === 'RetentionRelease' ? 'retention balances' : 'invoices'} for this customer. Any amount posted will be recorded under Advances from Customers (unallocated).
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-800 max-h-52 overflow-y-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase border-b border-slate-800 sticky top-0">
                      <tr>
                        <th className="p-2">Invoice #</th>
                        <th className="p-2">Project / Ref</th>
                        <th className="p-2">Due Date</th>
                        <th className="p-2 text-right">
                          Open {receiptKind === 'RetentionRelease' ? 'Retention' : 'Balance'} (QAR)
                        </th>
                        <th className="p-2 w-36 text-right">Allocate (QAR)</th>
                        <th className="p-2 w-16"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {eligibleInvoices.map(inv => {
                        const cap =
                          receiptKind === 'RetentionRelease'
                            ? inv.retentionBalanceQAR
                            : inv.balanceReceivableQAR;
                        return (
                          <tr key={inv.id} className="hover:bg-slate-800/30">
                            <td className="p-2 font-mono font-semibold text-white">{inv.docNo}</td>
                            <td className="p-2 text-slate-300">
                              {inv.sourceProjectInvoiceNo || inv.projectName || '—'}
                            </td>
                            <td className="p-2 font-mono text-slate-400">{formatDDMMYYYY(inv.dueDate)}</td>
                            <td className="p-2 text-right font-mono text-cyan-300">{formatQAR(cap)}</td>
                            <td className="p-2">
                              <input
                                type="number"
                                min="0"
                                max={cap}
                                step="0.01"
                                value={allocMap[inv.id] || ''}
                                onChange={e =>
                                  setAllocMap(prev => ({ ...prev, [inv.id]: e.target.value }))
                                }
                                placeholder="0.00"
                                className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono text-right"
                              />
                            </td>
                            <td className="p-2 text-right">
                              <button
                                type="button"
                                onClick={() => handleFillInvoice(inv)}
                                className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-cyan-300 cursor-pointer"
                              >
                                Fill
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <div className="sm:col-span-2">
              <label className={LABEL_CLS}>Notes</label>
              <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Optional narration shown on voucher & customer statement"
                className={INPUT_CLS}
              />
            </div>
            <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 text-[11px] space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-400">Receipt (QAR)</span>
                <span className="font-mono font-bold text-white">{formatQAR(totalQAR)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Allocated</span>
                <span className="font-mono text-emerald-300">{formatQAR(allocatedTotalQAR)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-800 pt-1">
                <span className="text-slate-400">Unallocated (Adv)</span>
                <span
                  className={`font-mono font-bold ${
                    unallocatedQAR < 0 ? 'text-rose-400' : 'text-amber-300'
                  }`}
                >
                  {formatQAR(unallocatedQAR)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || activeCustomers.length === 0 || openPeriods.length === 0 || unallocatedQAR < -0.005}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Posting RV...' : paymentMethod === 'PDC' ? 'Record Held PDC' : 'Post Receipt Voucher'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 5. APPLY UNALLOCATED ADVANCE TO OPEN INVOICE MODAL
// ============================================================================

interface ApplyAdvanceModalProps {
  receipt: AccArReceipt;
  invoices: AccArInvoice[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  settings: AccSettings;
  actor: AccActor;
  onClose: () => void;
  onApplied: (journalDocNo: string) => Promise<void>;
}

export const ApplyAdvanceModal: React.FC<ApplyAdvanceModalProps> = ({
  receipt,
  invoices,
  fiscalYears,
  periods,
  settings,
  actor,
  onClose,
  onApplied,
}) => {
  const openFyIds = new Set(fiscalYears.filter(y => y.status === 'Open').map(y => y.id));
  const openPeriods = periods.filter(p => openFyIds.has(p.fiscalYearId) && p.status === 'Open');
  const defaultOpen = getDefaultOpenPeriod(periods, fiscalYears, false);

  const openInvoices = invoices.filter(
    i =>
      i.customerId === receipt.customerId &&
      i.kind === 'Invoice' &&
      i.status !== 'Reversed' &&
      i.balanceReceivableQAR > 0.005
  );

  const [invoiceId, setInvoiceId] = useState(openInvoices[0]?.id || '');
  const [periodId, setPeriodId] = useState(defaultOpen.period?.id || '');
  const [applyDate, setApplyDate] = useState(() =>
    clampDateToPeriod(getQatarTodayISO(), defaultOpen.period)
  );
  const firstCap = openInvoices[0]
    ? roundQAR(Math.min(receipt.unallocatedAmountQAR, openInvoices[0].balanceReceivableQAR))
    : 0;
  const [amountQAR, setAmountQAR] = useState(firstCap > 0 ? String(firstCap) : '');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedInvoice = openInvoices.find(i => i.id === invoiceId) || null;
  const selectedPeriod = openPeriods.find(p => p.id === periodId) || null;
  const maxApply = selectedInvoice
    ? roundQAR(Math.min(receipt.unallocatedAmountQAR, selectedInvoice.balanceReceivableQAR))
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice || !selectedPeriod) {
      setError('Select an open invoice and Open period.');
      return;
    }
    const fy = fiscalYears.find(y => y.id === selectedPeriod.fiscalYearId);
    if (!fy) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await applyUnallocatedAdvanceToInvoice({
        receipt,
        invoice: selectedInvoice,
        amountQAR: Number(amountQAR || 0),
        applyDate,
        fiscalYear: fy,
        period: selectedPeriod,
        settings,
        actor,
      });
      await onApplied(res.journalDocNo);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to apply advance.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="w-4 h-4 text-amber-400" />
            <h3 className="text-sm font-bold text-white">Apply Advance — {receipt.docNo}</h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs flex justify-between">
            <span className="text-slate-400">Available Unallocated Advance</span>
            <span className="font-mono font-bold text-amber-300">
              QAR {formatQAR(receipt.unallocatedAmountQAR)}
            </span>
          </div>

          <div>
            <label className={LABEL_CLS}>Target Open Invoice *</label>
            <select
              required
              value={invoiceId}
              onChange={e => {
                setInvoiceId(e.target.value);
                const inv = openInvoices.find(x => x.id === e.target.value);
                if (inv) {
                  setAmountQAR(String(roundQAR(Math.min(receipt.unallocatedAmountQAR, inv.balanceReceivableQAR))));
                }
              }}
              className={INPUT_CLS}
            >
              {openInvoices.length === 0 && <option value="">No open invoices for {receipt.customerNameEn}</option>}
              {openInvoices.map(i => (
                <option key={i.id} value={i.id}>
                  {i.docNo} — Open QAR {formatQAR(i.balanceReceivableQAR)} (Due {formatDDMMYYYY(i.dueDate)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>Open Period *</label>
              <select
                required
                value={periodId}
                onChange={e => {
                  setPeriodId(e.target.value);
                  const p = openPeriods.find(x => x.id === e.target.value) || null;
                  setApplyDate(clampDateToPeriod(applyDate, p));
                }}
                className={INPUT_CLS}
              >
                {openPeriods.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Posting Date *</label>
              <input
                type="date"
                required
                min={selectedPeriod?.startDate}
                max={selectedPeriod?.endDate}
                value={applyDate}
                onChange={e => setApplyDate(e.target.value)}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
          </div>

          <div>
            <label className={LABEL_CLS}>Amount to Apply (QAR) — Max {formatQAR(maxApply)}</label>
            <input
              type="number"
              required
              min="0.01"
              max={maxApply}
              step="0.01"
              value={amountQAR}
              onChange={e => setAmountQAR(e.target.value)}
              className={`${INPUT_CLS} font-mono`}
            />
            <p className="text-[10px] text-slate-500 mt-1">
              Posts JV: Dr Advances from Customers / Cr Customer Receivable
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || openInvoices.length === 0 || openPeriods.length === 0}
              className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Applying...' : 'Apply Advance'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 6. PDC CLEAR / BOUNCE MODAL
// ============================================================================

interface PdcActionModalProps {
  receipt: AccArReceipt;
  mode: 'clear' | 'bounce';
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  settings: AccSettings;
  actor: AccActor;
  onClose: () => void;
  onCompleted: (message: string) => Promise<void>;
}

export const PdcActionModal: React.FC<PdcActionModalProps> = ({
  receipt,
  mode,
  accounts,
  fiscalYears,
  periods,
  settings,
  actor,
  onClose,
  onCompleted,
}) => {
  const openFyIds = new Set(fiscalYears.filter(y => y.status === 'Open').map(y => y.id));
  const openPeriods = periods.filter(p => openFyIds.has(p.fiscalYearId) && p.status === 'Open');
  const defaultOpen = getDefaultOpenPeriod(periods, fiscalYears, false);
  const bankAccounts = accounts.filter(
    a =>
      a.level === 'Posting' &&
      a.active &&
      a.type === 'Asset' &&
      (a.cashFlowClass === 'CashEquivalent' || a.statementLine === 'BS-CashAndBank')
  );

  const [periodId, setPeriodId] = useState(defaultOpen.period?.id || '');
  const [actionDate, setActionDate] = useState(() =>
    clampDateToPeriod(receipt.chequeDate || getQatarTodayISO(), defaultOpen.period)
  );
  const [bankAccountId, setBankAccountId] = useState(
    settings.defaultMappings.defaultBankAccountId || bankAccounts[0]?.id || ''
  );
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedPeriod = openPeriods.find(p => p.id === periodId) || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPeriod) {
      setError('Select an Open accounting period.');
      return;
    }
    const fy = fiscalYears.find(y => y.id === selectedPeriod.fiscalYearId);
    if (!fy) return;

    setSubmitting(true);
    setError(null);
    try {
      if (mode === 'clear') {
        const res = await clearPdcReceipt({
          receipt,
          bankAccountId,
          clearDate: actionDate,
          fiscalYear: fy,
          period: selectedPeriod,
          actor,
        });
        await onCompleted(`Cleared PDC ${receipt.docNo} (Chq #${receipt.chequeNo}) via ${res.journalDocNo}.`);
      } else {
        const res = await bouncePdcReceipt({
          receipt,
          bounceDate: actionDate,
          periodId: selectedPeriod.id,
          reason,
          actor,
        });
        await onCompleted(
          `Marked PDC ${receipt.docNo} bounced, posted reversal ${res.reversalDocNo}, and restored invoice balances.`
        );
      }
      onClose();
    } catch (err: any) {
      setError(err?.message || `Failed to ${mode} PDC.`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-2">
            {mode === 'clear' ? (
              <CreditCard className="w-4 h-4 text-emerald-400" />
            ) : (
              <Ban className="w-4 h-4 text-rose-400" />
            )}
            <h3 className="text-sm font-bold text-white">
              {mode === 'clear' ? 'Clear Held PDC to Bank' : 'Mark PDC Bounced & Reverse'}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-slate-400">Receipt / Cheque #</span>
              <span className="font-mono text-white">
                {receipt.docNo} / #{receipt.chequeNo || 'N/A'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Customer</span>
              <span className="text-slate-200">{receipt.customerNameEn}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Amount</span>
              <span className="font-mono font-bold text-cyan-300">QAR {formatQAR(receipt.amountQAR)}</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL_CLS}>Open Period *</label>
              <select
                required
                value={periodId}
                onChange={e => {
                  setPeriodId(e.target.value);
                  const p = openPeriods.find(x => x.id === e.target.value) || null;
                  setActionDate(clampDateToPeriod(actionDate, p));
                }}
                className={INPUT_CLS}
              >
                {openPeriods.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>{mode === 'clear' ? 'Clearing Date *' : 'Bounce Date *'}</label>
              <input
                type="date"
                required
                min={selectedPeriod?.startDate}
                max={selectedPeriod?.endDate}
                value={actionDate}
                onChange={e => setActionDate(e.target.value)}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
          </div>

          {mode === 'clear' ? (
            <div>
              <label className={LABEL_CLS}>Deposit Bank GL Account (Dr) *</label>
              <select
                required
                value={bankAccountId}
                onChange={e => setBankAccountId(e.target.value)}
                className={INPUT_CLS}
              >
                {bankAccounts.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.nameEn}
                  </option>
                ))}
              </select>
              <p className="text-[10px] text-slate-500 mt-1">
                Posts RV: Dr Selected Bank / Cr {receipt.depositAccountLabel}
              </p>
            </div>
          ) : (
            <div>
              <label className={LABEL_CLS}>Dishonour / Bounce Reason *</label>
              <textarea
                rows={2}
                required
                minLength={3}
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder="e.g., Insufficient funds, signature mismatch"
                className={INPUT_CLS}
              />
              <p className="text-[10px] text-amber-300/90 mt-1">
                Reverses journal {receipt.journalDocNo} and restores all allocated invoice balances.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || openPeriods.length === 0}
              className={`px-3.5 py-2 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-50 ${
                mode === 'clear' ? 'bg-emerald-600 hover:bg-emerald-500' : 'bg-rose-600 hover:bg-rose-500'
              }`}
            >
              {submitting ? 'Processing...' : mode === 'clear' ? 'Confirm PDC Cleared' : 'Confirm PDC Bounced'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// ============================================================================
// 7. BAD-DEBT WRITE-OFF REQUEST MODAL (MAKER != CHECKER)
// ============================================================================

interface BadDebtWriteOffModalProps {
  invoices: AccArInvoice[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  workflowConfigs: ApprovalWorkflowConfig[];
  actor: AccActor;
  onClose: () => void;
  onSubmitted: (docNo: string) => Promise<void>;
}

export const BadDebtWriteOffModal: React.FC<BadDebtWriteOffModalProps> = ({
  invoices,
  fiscalYears,
  periods,
  settings,
  rateSettings,
  workflowConfigs,
  actor,
  onClose,
  onSubmitted,
}) => {
  const openFyIds = new Set(fiscalYears.filter(y => y.status === 'Open').map(y => y.id));
  const eligiblePeriods = periods.filter(
    p => openFyIds.has(p.fiscalYearId) && (p.status === 'Open' || p.status === 'Soft-close')
  );
  const defaultPeriod = getDefaultOpenPeriod(periods, fiscalYears, true);

  const openInvoices = invoices.filter(
    i => i.kind === 'Invoice' && i.status !== 'Reversed' && i.balanceReceivableQAR > 0.005
  );

  const [invoiceId, setInvoiceId] = useState(openInvoices[0]?.id || '');
  const [periodId, setPeriodId] = useState(defaultPeriod.period?.id || '');
  const [writeOffDate, setWriteOffDate] = useState(() =>
    clampDateToPeriod(getQatarTodayISO(), defaultPeriod.period)
  );
  const [amountQAR, setAmountQAR] = useState(
    openInvoices[0] ? String(openInvoices[0].balanceReceivableQAR) : ''
  );
  const [useEclAllowance, setUseEclAllowance] = useState(true);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedInvoice = openInvoices.find(i => i.id === invoiceId) || null;
  const selectedPeriod = eligiblePeriods.find(p => p.id === periodId) || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice || !selectedPeriod) {
      setError('Select an open invoice and an Open or Soft-close period.');
      return;
    }
    const fy = fiscalYears.find(y => y.id === selectedPeriod.fiscalYearId);
    if (!fy) return;

    setSubmitting(true);
    setError(null);
    try {
      const created = await requestBadDebtWriteOff({
        invoice: selectedInvoice,
        amountQAR: Number(amountQAR || 0),
        writeOffDate,
        fiscalYear: fy,
        period: selectedPeriod,
        useEclAllowance,
        reason,
        settings,
        workflowConfigs,
        actor,
      });
      await onSubmitted(created.docNo);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to submit bad-debt write-off request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-slate-700/80 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-2">
            <FileCheck2 className="w-4 h-4 text-rose-400" />
            <div>
              <h3 className="text-sm font-bold text-white">Request Bad-Debt Write-Off</h3>
              <p className="text-[11px] text-slate-400">
                Requires independent Checker / GM approval (Maker ≠ Checker) before GL posting
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
              {error}
            </div>
          )}

          <div>
            <label className={LABEL_CLS}>Open Invoice *</label>
            <select
              required
              value={invoiceId}
              onChange={e => {
                setInvoiceId(e.target.value);
                const inv = openInvoices.find(x => x.id === e.target.value);
                if (inv) setAmountQAR(String(inv.balanceReceivableQAR));
              }}
              className={INPUT_CLS}
            >
              {openInvoices.length === 0 && <option value="">No open invoices available</option>}
              {openInvoices.map(i => (
                <option key={i.id} value={i.id}>
                  {i.docNo} — {i.customerNameEn} (Open QAR {formatQAR(i.balanceReceivableQAR)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={LABEL_CLS}>Period *</label>
              <select
                required
                value={periodId}
                onChange={e => {
                  setPeriodId(e.target.value);
                  const p = eligiblePeriods.find(x => x.id === e.target.value) || null;
                  setWriteOffDate(clampDateToPeriod(writeOffDate, p));
                }}
                className={INPUT_CLS}
              >
                {eligiblePeriods.map(p => (
                  <option key={p.id} value={p.id}>
                    {p.label} {p.status === 'Soft-close' ? '(Soft)' : ''}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={LABEL_CLS}>Date *</label>
              <input
                type="date"
                required
                min={selectedPeriod?.startDate}
                max={selectedPeriod?.endDate}
                value={writeOffDate}
                onChange={e => setWriteOffDate(e.target.value)}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
            <div>
              <label className={LABEL_CLS}>Amount (QAR) *</label>
              <input
                type="number"
                required
                min="0.01"
                max={selectedInvoice?.balanceReceivableQAR || undefined}
                step="0.01"
                value={amountQAR}
                onChange={e => setAmountQAR(e.target.value)}
                className={`${INPUT_CLS} font-mono`}
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-950/70 border border-slate-800 cursor-pointer text-xs">
            <input
              type="checkbox"
              checked={useEclAllowance}
              onChange={e => setUseEclAllowance(e.target.checked)}
              className="mt-0.5 rounded border-slate-600"
            />
            <div>
              <div className="font-semibold text-white">Debit IFRS 9 ECL Allowance (Recommended)</div>
              <div className="text-[11px] text-slate-400">
                {useEclAllowance
                  ? 'Posts Dr Allowance for ECL / Cr Customer Receivable'
                  : 'Unchecked: Direct write-off Dr Bad Debt Expense / Cr Customer Receivable'}
              </div>
            </div>
          </label>

          <div>
            <label className={LABEL_CLS}>Justification / Recovery History *</label>
            <textarea
              rows={3}
              required
              minLength={5}
              value={reason}
              onChange={e => setReason(e.target.value)}
              placeholder="Document collection attempts, settlement agreement, or legal determination"
              className={INPUT_CLS}
            />
          </div>

          <div className="p-2.5 rounded-xl bg-slate-950/60 border border-slate-800 text-[11px] text-slate-400 flex items-center gap-2">
            <Building2 className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span>
              Amounts above QAR{' '}
              {formatQAR(
                getEffectiveApprovalThresholds(rateSettings, settings, writeOffDate).value
                  .gmApprovalAboveQAR || 50000
              )}{' '}
              route to GM / Super Admin approval.
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || openInvoices.length === 0 || eligiblePeriods.length === 0}
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit for Approval'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
