import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Landmark,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { ApprovalWorkflowConfig, PurchaseOrder, Vendor } from '../../types';
import {
  addDaysISO,
  formatQAR,
  getQatarTodayISO,
  roundQAR,
} from '../../utils/qatarDateMoney';
import {
  AccAccount,
  AccActor,
  AccApBill,
  AccApBillKind,
  AccApPayment,
  AccApPaymentKind,
  AccApPaymentMethod,
  AccCostCentreRef,
  AccFiscalYear,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  AccVendorProfile,
  ApBillLineInput,
  applyUnallocatedSupplierAdvanceToBill,
  checkSupplierIban,
  createAndPostApBill,
  formatDDMMYYYY,
  getEffectiveApprovalThresholds,
  getEffectiveFxRate,
  getEffectiveFxRatesTable,
  getEffectiveWhtCategories,
  getEffectiveWhtRate,
  normalizeSupplierInvoiceKey,
  normalizeToIsoDate,
  saveVendorProfile,
  submitOrPostApPayment,
} from '../../services/accounting';

// ============================================================================
// 1. SUPPLIER ACCOUNTING OVERLAY MODAL (keyed by existing read-only Vendor.id)
// ============================================================================

interface VendorProfileModalProps {
  vendor: Vendor;
  existing?: AccVendorProfile | null;
  accounts: AccAccount[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  actor: AccActor;
  onClose: () => void;
  onSaved: (message: string) => Promise<void>;
}

export const VendorProfileModal: React.FC<VendorProfileModalProps> = ({
  vendor,
  existing,
  accounts,
  settings,
  rateSettings,
  actor,
  onClose,
  onSaved,
}) => {
  const effectiveWhtCategories = useMemo(
    () => getEffectiveWhtCategories(rateSettings, settings),
    [rateSettings, settings]
  );
  const defaultPayableId =
    existing?.payableAccountId || settings.defaultMappings.apControlAccountId || 'acc_2111';
  const defaultExpId =
    existing?.defaultExpenseAccountId || settings.defaultMappings.defaultExpenseAccountId || 'acc_6119';

  const parsedTerms = useMemo(() => {
    if (existing?.paymentTermsDays !== undefined) return existing.paymentTermsDays;
    const match = String(vendor.paymentTerms || '').match(/(\d+)/);
    return match ? Number(match[1]) : 30;
  }, [existing, vendor.paymentTerms]);

  const [payableAccountId, setPayableAccountId] = useState(defaultPayableId);
  const [defaultExpenseAccountId, setDefaultExpenseAccountId] = useState(defaultExpId);
  const [paymentTermsDays, setPaymentTermsDays] = useState<number>(parsedTerms);
  const [bankName, setBankName] = useState(existing?.bankName || '');
  const [bankBranch, setBankBranch] = useState(existing?.bankBranch || '');
  const [accountTitle, setAccountTitle] = useState(existing?.accountTitle || vendor.name || '');
  const [accountNumber, setAccountNumber] = useState(existing?.accountNumber || '');
  const [iban, setIban] = useState(existing?.iban || '');
  const [swiftCode, setSwiftCode] = useState(existing?.swiftCode || '');
  const [isNonResident, setIsNonResident] = useState<boolean>(Boolean(existing?.isNonResident));
  const [whtCategoryCode, setWhtCategoryCode] = useState<string>(
    existing?.whtCategoryCode || effectiveWhtCategories.find(c => c.active && c.code !== 'EXEMPT')?.code || 'NR_SERVICES'
  );
  const [notes, setNotes] = useState(existing?.notes || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const postingAccounts = useMemo(
    () =>
      accounts
        .filter(a => a.level === 'Posting' && a.active)
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [accounts]
  );

  const liabilityAccounts = useMemo(
    () => postingAccounts.filter(a => a.type === 'Liability'),
    [postingAccounts]
  );

  const expenseAndAssetAccounts = useMemo(
    () =>
      postingAccounts.filter(
        a =>
          a.type === 'OperatingExpense' ||
          a.type === 'COGS' ||
          a.type === 'FinanceOther' ||
          a.type === 'Asset'
      ),
    [postingAccounts]
  );

  const ibanCheck = useMemo(() => checkSupplierIban(iban, isNonResident), [iban, isNonResident]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ibanCheck.valid) {
      setError(ibanCheck.message || 'Please enter a valid IBAN.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveVendorProfile({
        vendor,
        existing,
        payableAccountId,
        paymentTermsDays,
        bankName,
        bankBranch,
        accountTitle,
        accountNumber,
        iban,
        swiftCode,
        isNonResident,
        whtCategoryCode,
        defaultExpenseAccountId,
        notes,
        actor,
      });
      await onSaved(`Saved accounting overlay for supplier ${vendor.code} — ${vendor.name}.`);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save supplier accounting profile.');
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
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Landmark className="w-4 h-4 text-cyan-400" />
              <span>Supplier Accounting Profile</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Overlay stored in <span className="font-mono text-cyan-300">acc_vendor_profiles</span> — read-only Vendor master ({vendor.code} • {vendor.name}) is never modified.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] p-3 rounded-xl bg-slate-950/70 border border-slate-800">
          <div>
            <div className="text-slate-400">Code</div>
            <div className="font-mono text-white font-bold">{vendor.code || '—'}</div>
          </div>
          <div>
            <div className="text-slate-400">Category</div>
            <div className="text-slate-200">{vendor.category || '—'}</div>
          </div>
          <div>
            <div className="text-slate-400">CR Number</div>
            <div className="font-mono text-slate-200">{vendor.crNumber || '—'}</div>
          </div>
          <div>
            <div className="text-slate-400">Tax ID</div>
            <div className="font-mono text-slate-200">{vendor.taxId || '—'}</div>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Payable Control GL Account *</label>
            <select
              value={payableAccountId}
              onChange={e => setPayableAccountId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {(liabilityAccounts.length > 0 ? liabilityAccounts : postingAccounts).map(a => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.nameEn}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Default Expense / Asset GL Account</label>
            <select
              value={defaultExpenseAccountId}
              onChange={e => setDefaultExpenseAccountId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {expenseAndAssetAccounts.map(a => (
                <option key={a.id} value={a.id}>
                  {a.code} — {a.nameEn}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Payment Terms (Days)</label>
            <input
              type="number"
              min={0}
              max={365}
              value={paymentTermsDays}
              onChange={e => setPaymentTermsDays(Number(e.target.value || 0))}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
          <div className="flex flex-col justify-end">
            <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isNonResident}
                onChange={e => setIsNonResident(e.target.checked)}
                className="rounded border-slate-600"
              />
              <span className="text-slate-200 font-semibold">Non-Resident Supplier (WHT Applicable)</span>
            </label>
          </div>
        </div>

        {isNonResident && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs space-y-2">
            <label className="block text-amber-200 font-bold">Default Qatar Withholding Tax (WHT) Category</label>
            <select
              value={whtCategoryCode}
              onChange={e => setWhtCategoryCode(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {effectiveWhtCategories
                .filter(c => c.active)
                .map(c => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.label} ({c.ratePct}%)
                  </option>
                ))}
            </select>
          </div>
        )}

        <div className="border-t border-slate-800 pt-3 space-y-3 text-xs">
          <div className="font-bold text-slate-200">Supplier Bank &amp; Remittance Details</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-300 mb-1">Bank Name</label>
              <input
                type="text"
                value={bankName}
                onChange={e => setBankName(e.target.value)}
                placeholder="e.g., Qatar National Bank (QNB)"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Branch</label>
              <input
                type="text"
                value={bankBranch}
                onChange={e => setBankBranch(e.target.value)}
                placeholder="e.g., West Bay Corporate"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Beneficiary Account Title</label>
              <input
                type="text"
                value={accountTitle}
                onChange={e => setAccountTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Account Number</label>
              <input
                type="text"
                value={accountNumber}
                onChange={e => setAccountNumber(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
              />
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="text-slate-300">IBAN (Mod-97 Validated)</label>
                {iban.trim().length > 0 && (
                  <span
                    className={`text-[11px] font-bold inline-flex items-center gap-1 ${
                      ibanCheck.valid ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {ibanCheck.valid ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" /> Valid IBAN
                      </>
                    ) : (
                      <>
                        <AlertTriangle className="w-3 h-3" /> Invalid IBAN
                      </>
                    )}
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
              {!ibanCheck.valid && ibanCheck.message && (
                <p className="text-[11px] text-rose-300 mt-1">{ibanCheck.message}</p>
              )}
            </div>
            <div>
              <label className="block text-slate-300 mb-1">SWIFT / BIC Code</label>
              <input
                type="text"
                value={swiftCode}
                onChange={e => setSwiftCode(e.target.value)}
                placeholder="e.g., QNBAQAQA"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono uppercase"
              />
            </div>
            <div>
              <label className="block text-slate-300 mb-1">Internal Notes</label>
              <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !ibanCheck.valid}
            className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Saving...' : 'Save Accounting Profile'}
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// 2. PURCHASE BILL / DEBIT NOTE FORM MODAL (Manual or Create from LPO)
// ============================================================================

interface ApBillFormModalProps {
  initialKind: AccApBillKind;
  initialPoId?: string;
  vendors: Vendor[];
  profiles: AccVendorProfile[];
  purchaseOrders: PurchaseOrder[];
  existingBills: AccApBill[];
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  costCentres: AccCostCentreRef[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  actor: AccActor;
  onClose: () => void;
  onPosted: (message: string) => Promise<void>;
}

export const ApBillFormModal: React.FC<ApBillFormModalProps> = ({
  initialKind,
  initialPoId,
  vendors,
  profiles,
  purchaseOrders,
  existingBills,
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
  const openPeriods = useMemo(
    () =>
      periods
        .filter(p => p.status === 'Open' && fiscalYears.some(f => f.id === p.fiscalYearId && f.status === 'Open'))
        .sort((a, b) => b.startDate.localeCompare(a.startDate)),
    [periods, fiscalYears]
  );

  const profileMap = useMemo(() => new Map(profiles.map(p => [p.vendorId, p])), [profiles]);
  const todayISO = getQatarTodayISO();
  const initialPeriod = openPeriods.find(p => todayISO >= p.startDate && todayISO <= p.endDate) || openPeriods[0];

  const eligiblePos = useMemo(
    () => purchaseOrders.filter(po => po.status !== 'Cancelled' && po.status !== 'Rejected'),
    [purchaseOrders]
  );

  const defaultExpAccId = settings.defaultMappings.defaultExpenseAccountId || 'acc_6119';

  const [kind, setKind] = useState<AccApBillKind>(initialKind);
  const [selectedPoId, setSelectedPoId] = useState<string>(initialKind === 'Bill' ? initialPoId || '' : '');
  const initialPo = useMemo(
    () => (initialPoId ? eligiblePos.find(p => p.id === initialPoId) : undefined),
    [initialPoId, eligiblePos]
  );

  const matchVendorForPo = (po?: PurchaseOrder): string => {
    if (!po) return vendors[0]?.id || '';
    if (po.vendorId && vendors.some(v => v.id === po.vendorId)) return po.vendorId;
    const byName = vendors.find(v => v.name.trim().toLowerCase() === (po.vendorName || '').trim().toLowerCase());
    return byName?.id || vendors[0]?.id || '';
  };

  const [vendorId, setVendorId] = useState<string>(() => matchVendorForPo(initialPo));
  const [linkedDebitForBillId, setLinkedDebitForBillId] = useState<string>('');
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState('');
  const [periodId, setPeriodId] = useState<string>(initialPeriod?.id || '');
  const [billDate, setBillDate] = useState<string>(() => {
    if (!initialPeriod) return todayISO;
    if (todayISO >= initialPeriod.startDate && todayISO <= initialPeriod.endDate) return todayISO;
    return initialPeriod.startDate;
  });
  const [dueDate, setDueDate] = useState<string>(() =>
    addDaysISO(
      initialPeriod
        ? todayISO >= initialPeriod.startDate && todayISO <= initialPeriod.endDate
          ? todayISO
          : initialPeriod.startDate
        : todayISO,
      profileMap.get(matchVendorForPo(initialPo))?.paymentTermsDays || 30
    )
  );
  const [currency, setCurrency] = useState('QAR');
  const [exchangeRate, setExchangeRate] = useState(1);
  const [advanceDeductionQAR, setAdvanceDeductionQAR] = useState(0);
  const [retentionAmountQAR, setRetentionAmountQAR] = useState(0);
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<ApBillLineInput[]>(() => {
    if (initialPo && initialPo.items?.length) {
      const vp = profileMap.get(matchVendorForPo(initialPo));
      return initialPo.items.map(it => ({
        description: it.description,
        expenseAccountId: vp?.defaultExpenseAccountId || defaultExpAccId,
        costCentre: initialPo.costCenter || initialPo.project || '',
        project: initialPo.project || '',
        poQty: Number(it.quantity || 0),
        poUnitPrice: Number(it.unitPrice || 0),
        quantity: Number(it.quantity || 1),
        unitPriceForeign: Number(it.unitPrice || 0),
      }));
    }
    return [
      {
        description: '',
        expenseAccountId: profileMap.get(vendors[0]?.id || '')?.defaultExpenseAccountId || defaultExpAccId,
        costCentre: '',
        project: '',
        quantity: 1,
        unitPriceForeign: 0,
      },
    ];
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const postingExpenseAssetAccounts = useMemo(
    () =>
      accounts
        .filter(
          a =>
            a.level === 'Posting' &&
            a.active &&
            (a.type === 'OperatingExpense' ||
              a.type === 'COGS' ||
              a.type === 'FinanceOther' ||
              a.type === 'Asset' ||
              a.type === 'Liability')
        )
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [accounts]
  );

  const selectedVendor = useMemo(() => vendors.find(v => v.id === vendorId) || null, [vendors, vendorId]);
  const selectedProfile = useMemo(() => (vendorId ? profileMap.get(vendorId) || null : null), [profileMap, vendorId]);
  const selectedPo = useMemo(
    () => (kind === 'Bill' && selectedPoId ? eligiblePos.find(p => p.id === selectedPoId) || null : null),
    [kind, selectedPoId, eligiblePos]
  );
  const selectedPeriod = useMemo(() => periods.find(p => p.id === periodId) || null, [periods, periodId]);
  const selectedFy = useMemo(
    () => (selectedPeriod ? fiscalYears.find(f => f.id === selectedPeriod.fiscalYearId) || null : null),
    [selectedPeriod, fiscalYears]
  );

  const vendorOpenBills = useMemo(
    () =>
      existingBills.filter(
        b => b.vendorId === vendorId && b.kind === 'Bill' && b.status !== 'Reversed' && b.balancePayableQAR > 0.005
      ),
    [existingBills, vendorId]
  );

  const duplicateBill = useMemo(() => {
    if (!vendorId || !supplierInvoiceNo.trim()) return null;
    const key = normalizeSupplierInvoiceKey(vendorId, supplierInvoiceNo);
    return existingBills.find(b => b.supplierInvoiceNoKey === key && b.kind === kind && b.status !== 'Reversed') || null;
  }, [vendorId, supplierInvoiceNo, kind, existingBills]);

  const handleSelectPo = (poId: string) => {
    setSelectedPoId(poId);
    const po = eligiblePos.find(p => p.id === poId);
    if (!po) return;
    const vId = matchVendorForPo(po);
    setVendorId(vId);
    const vp = profileMap.get(vId);
    const terms = vp?.paymentTermsDays ?? 30;
    setDueDate(addDaysISO(billDate, terms));
    const mappedExp = vp?.defaultExpenseAccountId || defaultExpAccId;
    if (po.items && po.items.length > 0) {
      setLines(
        po.items.map(it => ({
          description: it.description,
          expenseAccountId: mappedExp,
          costCentre: po.costCenter || po.project || '',
          project: po.project || '',
          poQty: Number(it.quantity || 0),
          poUnitPrice: Number(it.unitPrice || 0),
          quantity: Number(it.quantity || 1),
          unitPriceForeign: Number(it.unitPrice || 0),
        }))
      );
    }
    setNotes(prev => prev || `Created from LPO ${po.poNumber} (${formatDDMMYYYY(normalizeToIsoDate(po.date))})`);
  };

  const effectiveFxTable = useMemo(
    () => getEffectiveFxRatesTable(rateSettings, settings, billDate),
    [rateSettings, settings, billDate]
  );

  const handleCurrencyChange = (ccy: string) => {
    setCurrency(ccy);
    setExchangeRate(
      ccy === 'QAR'
        ? 1
        : getEffectiveFxRate(rateSettings, settings, ccy, billDate).rateToQAR
    );
  };

  const grossForeign = useMemo(
    () => roundQAR(lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.unitPriceForeign || 0), 0)),
    [lines]
  );
  const grossQAR = useMemo(() => roundQAR(grossForeign * (currency === 'QAR' ? 1 : Number(exchangeRate || 0))), [grossForeign, currency, exchangeRate]);
  const netPayableQAR = useMemo(
    () => roundQAR(grossQAR - (kind === 'Bill' ? Number(advanceDeductionQAR || 0) : 0) - Number(retentionAmountQAR || 0)),
    [grossQAR, advanceDeductionQAR, retentionAmountQAR, kind]
  );

  const poPriorBilled = useMemo(() => {
    if (!selectedPo) return 0;
    return roundQAR(
      existingBills
        .filter(b => b.poId === selectedPo.id && b.kind === 'Bill' && b.status !== 'Reversed')
        .reduce((s, b) => s + b.grossAmountQAR, 0)
    );
  }, [selectedPo, existingBills]);

  const poTotalQAR = selectedPo ? roundQAR(Number(selectedPo.totalAmount || 0)) : 0;
  const poVarianceQAR = selectedPo ? roundQAR(poPriorBilled + grossQAR - poTotalQAR) : 0;

  const updateLine = (index: number, patch: Partial<ApBillLineInput>) => {
    setLines(prev => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVendor) {
      setError('Select a supplier.');
      return;
    }
    if (!selectedPeriod || !selectedFy) {
      setError('No Open accounting period available.');
      return;
    }
    if (duplicateBill) {
      setError(`Duplicate supplier invoice number already posted as ${duplicateBill.docNo}.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const linkedBill =
        kind === 'DebitNote' && linkedDebitForBillId
          ? vendorOpenBills.find(b => b.id === linkedDebitForBillId) || null
          : null;
      const created = await createAndPostApBill({
        kind,
        vendor: selectedVendor,
        vendorProfile: selectedProfile,
        purchaseOrder: selectedPo,
        linkedDebitForBill: linkedBill,
        supplierInvoiceNo,
        fiscalYear: selectedFy,
        period: selectedPeriod,
        billDate,
        dueDate,
        currency,
        exchangeRate: currency === 'QAR' ? 1 : exchangeRate,
        advanceDeductionQAR: kind === 'Bill' ? advanceDeductionQAR : 0,
        retentionAmountQAR,
        notes,
        lines,
        existingBills,
        accounts,
        settings,
        actor,
      });
      await onPosted(
        `Posted ${kind === 'Bill' ? 'Purchase Bill' : 'Supplier Debit Note'} ${created.docNo} (${created.vendorName}) — Net Payable ${formatQAR(created.netPayableQAR)}.`
      );
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to post AP document.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-700 rounded-2xl max-w-5xl w-full p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <FileText className="w-4 h-4 text-cyan-400" />
              <span>{kind === 'Bill' ? 'Post Purchase Bill' : 'Post Supplier Debit Note'}</span>
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Enter manually or populate directly from an existing read-only Purchase Order (LPO) with variance tracking.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {(['Bill', 'DebitNote'] as AccApBillKind[]).map(k => (
            <button
              key={k}
              type="button"
              onClick={() => {
                setKind(k);
                if (k === 'DebitNote') setSelectedPoId('');
              }}
              className={`px-3 py-1.5 rounded-xl font-bold border cursor-pointer ${
                kind === k
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/40'
                  : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
              }`}
            >
              {k === 'Bill' ? 'Purchase Bill (AP)' : 'Supplier Debit Note (CN)'}
            </button>
          ))}
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {duplicateBill && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/45 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>
              Duplicate supplier invoice detected! <strong>{supplierInvoiceNo}</strong> is already posted for this supplier under voucher{' '}
              <span className="font-mono font-bold">{duplicateBill.docNo}</span> ({formatDDMMYYYY(duplicateBill.billDate)}).
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {kind === 'Bill' && (
            <div className="sm:col-span-2">
              <label className="block text-slate-300 font-semibold mb-1">Create from Read-Only LPO (Optional)</label>
              <select
                value={selectedPoId}
                onChange={e => handleSelectPo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                <option value="">— Manual Purchase Bill (No LPO) —</option>
                {eligiblePos.map(po => (
                  <option key={po.id} value={po.id}>
                    {po.poNumber} • {po.vendorName} • {formatQAR(po.totalAmount || 0)} ({po.status})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="sm:col-span-2">
            <label className="block text-slate-300 font-semibold mb-1">Supplier (Read-Only Vendor Master) *</label>
            <select
              value={vendorId}
              onChange={e => {
                const nextId = e.target.value;
                setVendorId(nextId);
                setLinkedDebitForBillId('');
                const vp = profileMap.get(nextId);
                setDueDate(addDaysISO(billDate, vp?.paymentTermsDays ?? 30));
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              <option value="">Select supplier...</option>
              {vendors.map(v => (
                <option key={v.id} value={v.id}>
                  {v.code} — {v.name}
                  {profileMap.get(v.id)?.isNonResident ? ' [Non-Resident / WHT]' : ''}
                </option>
              ))}
            </select>
          </div>

          {kind === 'DebitNote' && (
            <div className="sm:col-span-2">
              <label className="block text-slate-300 font-semibold mb-1">Apply Against Open Bill (Optional)</label>
              <select
                value={linkedDebitForBillId}
                onChange={e => setLinkedDebitForBillId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                <option value="">— Unlinked Supplier Debit Note —</option>
                {vendorOpenBills.map(b => (
                  <option key={b.id} value={b.id}>
                    {b.docNo} (Inv: {b.supplierInvoiceNo}) • Open {formatQAR(b.balancePayableQAR)}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-slate-300 font-semibold mb-1">
              {kind === 'Bill' ? 'Supplier Invoice No. *' : 'Debit Note Ref No. *'}
            </label>
            <input
              type="text"
              required
              value={supplierInvoiceNo}
              onChange={e => setSupplierInvoiceNo(e.target.value)}
              placeholder="e.g., INV-2026-0412"
              className={`w-full px-3 py-2 rounded-xl bg-slate-950 border text-white font-mono ${
                duplicateBill ? 'border-rose-500' : 'border-slate-700'
              }`}
            />
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Open Accounting Period *</label>
            <select
              value={periodId}
              onChange={e => {
                const pid = e.target.value;
                setPeriodId(pid);
                const p = openPeriods.find(x => x.id === pid);
                if (p && (billDate < p.startDate || billDate > p.endDate)) {
                  setBillDate(p.startDate);
                  setDueDate(addDaysISO(p.startDate, selectedProfile?.paymentTermsDays ?? 30));
                }
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {openPeriods.length === 0 && <option value="">No Open Periods</option>}
              {openPeriods.map(p => (
                <option key={p.id} value={p.id}>
                  {p.label} ({p.status})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Bill Date *</label>
            <input
              type="date"
              required
              value={billDate}
              onChange={e => {
                setBillDate(e.target.value);
                setDueDate(addDaysISO(e.target.value, selectedProfile?.paymentTermsDays ?? 30));
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Due Date *</label>
            <input
              type="date"
              required
              value={dueDate}
              onChange={e => setDueDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Currency</label>
            <select
              value={currency}
              onChange={e => handleCurrencyChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
            >
              {Object.keys(effectiveFxTable).map(ccy => (
                <option key={ccy} value={ccy}>
                  {ccy}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">FX Rate (to QAR)</label>
            <input
              type="number"
              step="0.0001"
              min="0.0001"
              disabled={currency === 'QAR'}
              value={currency === 'QAR' ? 1 : exchangeRate}
              onChange={e => setExchangeRate(Number(e.target.value || 1))}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono disabled:opacity-60"
            />
          </div>

          {kind === 'Bill' && (
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Advance Recovery Deduction (QAR)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                value={advanceDeductionQAR}
                onChange={e => setAdvanceDeductionQAR(Number(e.target.value || 0))}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
              />
            </div>
          )}

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Retention Payable Holdback (QAR)</label>
            <input
              type="number"
              step="0.01"
              min={0}
              value={retentionAmountQAR}
              onChange={e => setRetentionAmountQAR(Number(e.target.value || 0))}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
            />
          </div>
        </div>

        {/* Live LPO vs Bill Variance Banner */}
        {selectedPo && (
          <div
            className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
              poVarianceQAR > 0.01
                ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
            }`}
          >
            <div>
              <strong className="font-mono">{selectedPo.poNumber}</strong> — PO Total:{' '}
              <strong className="font-mono">{formatQAR(poTotalQAR)}</strong> • Previously Billed:{' '}
              <strong className="font-mono">{formatQAR(poPriorBilled)}</strong> • This Bill:{' '}
              <strong className="font-mono">{formatQAR(grossQAR)}</strong>
            </div>
            <div className="font-mono font-black">
              Variance: {poVarianceQAR > 0 ? `+${formatQAR(poVarianceQAR)} OVER PO` : poVarianceQAR < -0.01 ? `${formatQAR(poVarianceQAR)} UNDER PO` : 'EXACT MATCH (QAR 0.00)'}
            </div>
          </div>
        )}

        {/* Line items */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-slate-200">Expense / Asset Line Items</span>
            <button
              type="button"
              onClick={() =>
                setLines(prev => [
                  ...prev,
                  {
                    description: '',
                    expenseAccountId: selectedProfile?.defaultExpenseAccountId || defaultExpAccId,
                    costCentre: selectedPo?.costCenter || '',
                    project: selectedPo?.project || '',
                    quantity: 1,
                    unitPriceForeign: 0,
                  },
                ])
              }
              className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/30 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" /> Add Line
            </button>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-950 border-b border-slate-800 text-slate-400 text-[11px] uppercase">
                  <th className="py-2 px-2">Description</th>
                  <th className="py-2 px-2">GL Account</th>
                  <th className="py-2 px-2">Cost Centre</th>
                  <th className="py-2 px-2 text-right w-20">Qty</th>
                  <th className="py-2 px-2 text-right w-28">Unit ({currency})</th>
                  <th className="py-2 px-2 text-right w-28">Total (QAR)</th>
                  <th className="py-2 px-2 w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {lines.map((line, idx) => {
                  const acc = accounts.find(a => a.id === line.expenseAccountId);
                  const lineTotalQAR = roundQAR(
                    Number(line.quantity || 0) * Number(line.unitPriceForeign || 0) * (currency === 'QAR' ? 1 : Number(exchangeRate || 0))
                  );
                  const poLineTotal =
                    line.poQty !== undefined && line.poUnitPrice !== undefined
                      ? roundQAR(line.poQty * line.poUnitPrice)
                      : null;
                  const lineDiff = poLineTotal !== null ? roundQAR(lineTotalQAR - poLineTotal) : null;
                  return (
                    <tr key={idx}>
                      <td className="p-2">
                        <input
                          type="text"
                          value={line.description}
                          onChange={e => updateLine(idx, { description: e.target.value })}
                          placeholder="Item or service description"
                          className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                        />
                        {poLineTotal !== null && (
                          <div className="text-[10px] text-slate-400 mt-0.5 font-mono">
                            PO: {line.poQty} × {line.poUnitPrice?.toFixed(2)} = {poLineTotal.toFixed(2)}
                            {lineDiff !== null && Math.abs(lineDiff) > 0.01 && (
                              <span className={lineDiff > 0 ? 'text-amber-300 ml-1.5' : 'text-cyan-300 ml-1.5'}>
                                ({lineDiff > 0 ? '+' : ''}{lineDiff.toFixed(2)})
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="p-2">
                        <select
                          value={line.expenseAccountId}
                          onChange={e => updateLine(idx, { expenseAccountId: e.target.value })}
                          className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white"
                        >
                          {postingExpenseAssetAccounts.map(a => (
                            <option key={a.id} value={a.id}>
                              {a.code} — {a.nameEn}
                              {a.costCentreRequired ? ' [CC Req]' : ''}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <select
                          value={line.costCentre || ''}
                          onChange={e => updateLine(idx, { costCentre: e.target.value })}
                          className={`w-full px-2 py-1.5 rounded-lg bg-slate-950 border text-white ${
                            acc?.costCentreRequired && !line.costCentre ? 'border-amber-500' : 'border-slate-700'
                          }`}
                        >
                          <option value="">{acc?.costCentreRequired ? 'Required *' : '— Optional —'}</option>
                          {costCentres.map(cc => (
                            <option key={cc.id} value={cc.name}>
                              {cc.code} — {cc.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={line.quantity}
                          onChange={e => updateLine(idx, { quantity: Number(e.target.value || 0) })}
                          className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-right font-mono"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={line.unitPriceForeign}
                          onChange={e => updateLine(idx, { unitPriceForeign: Number(e.target.value || 0) })}
                          className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-white text-right font-mono"
                        />
                      </td>
                      <td className="p-2 text-right font-mono text-white font-semibold">
                        {formatQAR(lineTotalQAR)}
                      </td>
                      <td className="p-2 text-center">
                        {lines.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setLines(prev => prev.filter((_, i) => i !== idx))}
                            className="text-slate-500 hover:text-rose-400 cursor-pointer"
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

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs items-end">
          <div>
            <label className="block text-slate-300 font-semibold mb-1">Narration / Notes</label>
            <input
              type="text"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Optional delivery note or approval remarks"
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>
          <div className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-1 font-mono">
            <div className="flex justify-between text-slate-300">
              <span>Gross Total ({currency})</span>
              <span>{currency} {grossForeign.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span>Gross Total (QAR)</span>
              <span>{formatQAR(grossQAR)}</span>
            </div>
            {kind === 'Bill' && advanceDeductionQAR > 0 && (
              <div className="flex justify-between text-cyan-300">
                <span>Less: Advance Recovery</span>
                <span>({formatQAR(advanceDeductionQAR)})</span>
              </div>
            )}
            {retentionAmountQAR > 0 && (
              <div className="flex justify-between text-amber-300">
                <span>Less: Retention Payable</span>
                <span>({formatQAR(retentionAmountQAR)})</span>
              </div>
            )}
            <div className="flex justify-between text-white font-black border-t border-slate-800 pt-1 text-sm">
              <span>Net Payable (AP Control)</span>
              <span>{formatQAR(netPayableQAR)}</span>
            </div>
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || Boolean(duplicateBill) || openPeriods.length === 0 || netPayableQAR < 0 || grossQAR <= 0}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Posting to GL...' : kind === 'Bill' ? 'Post Purchase Bill' : 'Post Debit Note'}
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// 3. SUPPLIER PAYMENT VOUCHER MODAL (WHT + Allocation + Approval Threshold)
// ============================================================================

interface ApPaymentFormModalProps {
  vendors: Vendor[];
  profiles: AccVendorProfile[];
  bills: AccApBill[];
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  workflowConfigs: ApprovalWorkflowConfig[];
  canPostImmediately: boolean;
  actor: AccActor;
  onClose: () => void;
  onCompleted: (message: string) => Promise<void>;
}

export const ApPaymentFormModal: React.FC<ApPaymentFormModalProps> = ({
  vendors,
  profiles,
  bills,
  accounts,
  fiscalYears,
  periods,
  settings,
  rateSettings,
  workflowConfigs,
  canPostImmediately,
  actor,
  onClose,
  onCompleted,
}) => {
  const openPeriods = useMemo(
    () =>
      periods
        .filter(p => p.status === 'Open' && fiscalYears.some(f => f.id === p.fiscalYearId && f.status === 'Open'))
        .sort((a, b) => b.startDate.localeCompare(a.startDate)),
    [periods, fiscalYears]
  );

  const profileMap = useMemo(() => new Map(profiles.map(p => [p.vendorId, p])), [profiles]);
  const todayISO = getQatarTodayISO();
  const initialPeriod = openPeriods.find(p => todayISO >= p.startDate && todayISO <= p.endDate) || openPeriods[0];
  const initialVendorId = vendors[0]?.id || '';
  const initialProfile = profileMap.get(initialVendorId);

  const findWhtRate = (code: string, asOf?: string) =>
    getEffectiveWhtRate(rateSettings, settings, code, asOf || todayISO).ratePct;

  const [vendorId, setVendorId] = useState(initialVendorId);
  const [paymentKind, setPaymentKind] = useState<AccApPaymentKind>('BillPayment');
  const [paymentMethod, setPaymentMethod] = useState<AccApPaymentMethod>('Transfer');
  const [periodId, setPeriodId] = useState(initialPeriod?.id || '');
  const [paymentDate, setPaymentDate] = useState(() => {
    if (!initialPeriod) return todayISO;
    return todayISO >= initialPeriod.startDate && todayISO <= initialPeriod.endDate ? todayISO : initialPeriod.startDate;
  });
  const [currency, setCurrency] = useState('QAR');
  const [exchangeRate, setExchangeRate] = useState(1);
  const [grossAmountForeign, setGrossAmountForeign] = useState(0);
  const [bankAccountId, setBankAccountId] = useState(
    settings.defaultMappings.defaultBankAccountId || settings.defaultMappings.cashOnHandAccountId || 'acc_1113'
  );
  const [applyWht, setApplyWht] = useState(Boolean(initialProfile?.isNonResident));
  const [whtCategoryCode, setWhtCategoryCode] = useState(initialProfile?.whtCategoryCode || 'NR_SERVICES');
  const [whtRatePct, setWhtRatePct] = useState(() =>
    initialProfile?.isNonResident ? findWhtRate(initialProfile.whtCategoryCode) : 5
  );
  const [referenceNo, setReferenceNo] = useState('');
  const [chequeNo, setChequeNo] = useState('');
  const [chequeDate, setChequeDate] = useState('');
  const [notes, setNotes] = useState('');
  const [allocMap, setAllocMap] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedVendor = useMemo(() => vendors.find(v => v.id === vendorId) || null, [vendors, vendorId]);
  const selectedProfile = useMemo(() => (vendorId ? profileMap.get(vendorId) || null : null), [profileMap, vendorId]);
  const selectedPeriod = useMemo(() => periods.find(p => p.id === periodId) || null, [periods, periodId]);
  const selectedFy = useMemo(
    () => (selectedPeriod ? fiscalYears.find(f => f.id === selectedPeriod.fiscalYearId) || null : null),
    [selectedPeriod, fiscalYears]
  );

  const bankPostingAccounts = useMemo(
    () =>
      accounts
        .filter(a => a.level === 'Posting' && a.active && (a.type === 'Asset' || a.code.startsWith('111')))
        .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true })),
    [accounts]
  );

  const pdcPayableAcc = useMemo(
    () => accounts.find(a => a.id === (settings.defaultMappings.pdcPayableAccountId || 'acc_2112')),
    [accounts, settings]
  );

  const allocatableBills = useMemo(() => {
    return bills
      .filter(b => {
        if (b.vendorId !== vendorId || b.kind !== 'Bill' || b.status === 'Reversed') return false;
        return paymentKind === 'RetentionRelease'
          ? (b.retentionBalanceQAR || 0) > 0.005
          : (b.balancePayableQAR || 0) > 0.005;
      })
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  }, [bills, vendorId, paymentKind]);

  const grossQAR = useMemo(
    () => roundQAR(Number(grossAmountForeign || 0) * (currency === 'QAR' ? 1 : Number(exchangeRate || 0))),
    [grossAmountForeign, currency, exchangeRate]
  );
  const whtAmountQAR = useMemo(
    () => (applyWht ? roundQAR(grossQAR * (Math.max(0, Number(whtRatePct || 0)) / 100)) : 0),
    [applyWht, grossQAR, whtRatePct]
  );
  const netDisbursedQAR = useMemo(() => roundQAR(grossQAR - whtAmountQAR), [grossQAR, whtAmountQAR]);

  const totalAllocated = useMemo(
    () =>
      paymentKind === 'AdvancePayment'
        ? 0
        : roundQAR(Object.values(allocMap).reduce((s, v) => s + Math.max(0, Number(v || 0)), 0)),
    [allocMap, paymentKind]
  );
  const unallocatedQAR = useMemo(() => Math.max(0, roundQAR(grossQAR - totalAllocated)), [grossQAR, totalAllocated]);

  const effectiveWhtCategories = useMemo(
    () => getEffectiveWhtCategories(rateSettings, settings, paymentDate),
    [rateSettings, settings, paymentDate]
  );
  const effectiveFxTable = useMemo(
    () => getEffectiveFxRatesTable(rateSettings, settings, paymentDate),
    [rateSettings, settings, paymentDate]
  );
  const threshold = Number(
    getEffectiveApprovalThresholds(rateSettings, settings, paymentDate).value
      .supplierPaymentApprovalAboveQAR ?? 5000
  );
  const routesToApproval = !canPostImmediately || grossQAR > threshold;

  const handleVendorChange = (nextId: string) => {
    setVendorId(nextId);
    setAllocMap({});
    const vp = profileMap.get(nextId);
    if (vp?.isNonResident) {
      setApplyWht(true);
      const code = vp.whtCategoryCode || 'NR_SERVICES';
      setWhtCategoryCode(code);
      setWhtRatePct(findWhtRate(code, paymentDate));
    } else {
      setApplyWht(false);
    }
  };

  const handleAutoFifo = () => {
    let rem = grossQAR;
    const next: Record<string, number> = {};
    for (const b of allocatableBills) {
      if (rem <= 0.005) break;
      const cap = paymentKind === 'RetentionRelease' ? b.retentionBalanceQAR : b.balancePayableQAR;
      const take = roundQAR(Math.min(rem, cap));
      if (take > 0) {
        next[b.id] = take;
        rem = roundQAR(rem - take);
      }
    }
    setAllocMap(next);
  };

  const handleFillAmountFromAllocs = () => {
    const rate = currency === 'QAR' ? 1 : Number(exchangeRate || 1);
    setGrossAmountForeign(roundQAR(totalAllocated / (rate || 1)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVendor || !selectedPeriod || !selectedFy) {
      setError('Select a supplier and Open accounting period.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const appliedTo: 'Payable' | 'Retention' = paymentKind === 'RetentionRelease' ? 'Retention' : 'Payable';
      const allocations = Object.entries(allocMap)
        .filter(([, amt]) => Number(amt) > 0.005)
        .map(([billId, amountQAR]) => ({ billId, amountQAR: roundQAR(Number(amountQAR)), appliedTo }));

      const res = await submitOrPostApPayment({
        vendor: selectedVendor,
        vendorProfile: selectedProfile,
        paymentKind,
        paymentMethod,
        fiscalYear: selectedFy,
        period: selectedPeriod,
        paymentDate,
        currency,
        exchangeRate: currency === 'QAR' ? 1 : exchangeRate,
        grossAmountForeign,
        applyWht,
        whtCategoryCode,
        whtRatePct: applyWht ? whtRatePct : 0,
        bankAccountId,
        referenceNo,
        chequeNo,
        chequeDate,
        notes,
        allocations,
        bills,
        accounts,
        settings,
        rateSettings,
        workflowConfigs,
        canPostImmediately,
        actor,
      });
      await onCompleted(
        res.status === 'Pending Approval'
          ? `Payment voucher ${res.docNo} (${formatQAR(res.grossAmountQAR)}) submitted for Maker != Checker approval.`
          : `Posted supplier payment ${res.docNo} to ${res.vendorName} — Net disbursed ${formatQAR(res.netDisbursedQAR)}.`
      );
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to save supplier payment.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full p-5 space-y-4 shadow-2xl max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-black text-white">New Supplier Payment Voucher</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Supports bill settlements, advances, retention releases, PDC payable posting, and optional Qatar WHT.
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Approval threshold banner */}
        <div
          className={`p-3 rounded-xl border text-xs flex items-center gap-2 ${
            routesToApproval
              ? 'bg-amber-500/10 border-amber-500/35 text-amber-200'
              : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
          }`}
        >
          <ShieldCheck className="w-4 h-4 shrink-0" />
          <span>
            {routesToApproval
              ? `Will route to Pending Approval (Maker != Checker workflow "supplierPayment"). Threshold: ${formatQAR(threshold)}.`
              : `Within direct-posting threshold (${formatQAR(threshold)}) — will post immediately to the General Ledger.`}
          </span>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="sm:col-span-2">
            <label className="block text-slate-300 font-semibold mb-1">Supplier *</label>
            <select
              value={vendorId}
              onChange={e => handleVendorChange(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {vendors.map(v => (
                <option key={v.id} value={v.id}>
                  {v.code} — {v.name}
                  {profileMap.get(v.id)?.isNonResident ? ' [Non-Resident]' : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Payment Type</label>
            <select
              value={paymentKind}
              onChange={e => {
                setPaymentKind(e.target.value as AccApPaymentKind);
                setAllocMap({});
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              <option value="BillPayment">Bill Settlement</option>
              <option value="AdvancePayment">Supplier Advance</option>
              <option value="RetentionRelease">Retention Release</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Payment Method</label>
            <select
              value={paymentMethod}
              onChange={e => setPaymentMethod(e.target.value as AccApPaymentMethod)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              <option value="Transfer">Bank Transfer</option>
              <option value="Bank">Bank Debit</option>
              <option value="Cheque">Cheque</option>
              <option value="PDC">Post-Dated Cheque (PDC)</option>
            </select>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Open Period *</label>
            <select
              value={periodId}
              onChange={e => {
                const pid = e.target.value;
                setPeriodId(pid);
                const p = openPeriods.find(x => x.id === pid);
                if (p && (paymentDate < p.startDate || paymentDate > p.endDate)) setPaymentDate(p.startDate);
              }}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            >
              {openPeriods.map(p => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Payment Date *</label>
            <input
              type="date"
              required
              value={paymentDate}
              onChange={e => setPaymentDate(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Currency &amp; Rate</label>
            <div className="flex gap-1.5">
              <select
                value={currency}
                onChange={e => {
                  const c = e.target.value;
                  setCurrency(c);
                  setExchangeRate(
                    c === 'QAR'
                      ? 1
                      : getEffectiveFxRate(rateSettings, settings, c, paymentDate).rateToQAR
                  );
                }}
                className="w-24 px-2 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
              >
                {Object.keys(effectiveFxTable).map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <input
                type="number"
                step="0.0001"
                min="0.0001"
                disabled={currency === 'QAR'}
                value={currency === 'QAR' ? 1 : exchangeRate}
                onChange={e => setExchangeRate(Number(e.target.value || 1))}
                className="flex-1 min-w-0 px-2 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono disabled:opacity-60"
              />
            </div>
          </div>

          <div>
            <label className="block text-slate-300 font-semibold mb-1">Gross Amount ({currency}) *</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              required
              value={grossAmountForeign || ''}
              onChange={e => setGrossAmountForeign(Number(e.target.value || 0))}
              className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-slate-300 font-semibold mb-1">
              {paymentMethod === 'PDC' ? 'PDC Payable GL Account (Locked)' : 'Bank / Disbursement GL Account *'}
            </label>
            {paymentMethod === 'PDC' ? (
              <div className="px-3 py-2 rounded-xl bg-slate-950/70 border border-cyan-500/40 text-cyan-200 font-mono">
                {pdcPayableAcc ? `${pdcPayableAcc.code} — ${pdcPayableAcc.nameEn}` : '2112 — PDC Payable'}
              </div>
            ) : (
              <select
                value={bankAccountId}
                onChange={e => setBankAccountId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                {bankPostingAccounts.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.code} — {a.nameEn}
                  </option>
                ))}
              </select>
            )}
          </div>

          {(paymentMethod === 'Cheque' || paymentMethod === 'PDC') ? (
            <>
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
                <label className="block text-slate-300 font-semibold mb-1">
                  {paymentMethod === 'PDC' ? 'Maturity Date *' : 'Cheque Date'}
                </label>
                <input
                  type="date"
                  required={paymentMethod === 'PDC'}
                  value={chequeDate}
                  onChange={e => setChequeDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
            </>
          ) : (
            <div className="sm:col-span-2">
              <label className="block text-slate-300 font-semibold mb-1">Transfer / Bank Reference No.</label>
              <input
                type="text"
                value={referenceNo}
                onChange={e => setReferenceNo(e.target.value)}
                placeholder="e.g., TT-2026-88412"
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono"
              />
            </div>
          )}
        </div>

        {/* Withholding Tax Panel */}
        <div className="p-3.5 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2.5 text-xs">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={applyWht}
              onChange={e => setApplyWht(e.target.checked)}
              className="rounded border-slate-600"
            />
            <span className="font-bold text-white">Deduct Qatar Withholding Tax (WHT) on this payment</span>
            {selectedProfile?.isNonResident && (
              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/35 text-[10px] font-bold">
                Non-Resident Supplier
              </span>
            )}
          </label>
          {applyWht && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1">WHT Category</label>
                <select
                  value={whtCategoryCode}
                  onChange={e => {
                    const code = e.target.value;
                    setWhtCategoryCode(code);
                    setWhtRatePct(findWhtRate(code, paymentDate));
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white"
                >
                  {effectiveWhtCategories
                    .filter(c => c.active)
                    .map(c => (
                      <option key={c.code} value={c.code}>
                        {c.code} — {c.label} ({c.ratePct}%)
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">WHT Rate (%)</label>
                <input
                  type="number"
                  step="0.1"
                  min={0}
                  max={50}
                  value={whtRatePct}
                  onChange={e => setWhtRatePct(Number(e.target.value || 0))}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono"
                />
              </div>
            </div>
          )}
          <div className="grid grid-cols-3 gap-2 pt-1 font-mono text-[11px]">
            <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
              <div className="text-slate-400">Gross Settled</div>
              <div className="text-white font-bold">{formatQAR(grossQAR)}</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
              <div className="text-slate-400">WHT Withheld ({applyWht ? `${whtRatePct}%` : '0%'})</div>
              <div className="text-amber-300 font-bold">{formatQAR(whtAmountQAR)}</div>
            </div>
            <div className="p-2 rounded-lg bg-slate-900 border border-slate-800">
              <div className="text-slate-400">Net Disbursed</div>
              <div className="text-emerald-300 font-bold">{formatQAR(netDisbursedQAR)}</div>
            </div>
          </div>
        </div>

        {/* Bill / Retention Allocation Table */}
        {paymentKind !== 'AdvancePayment' && (
          <div className="space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-200">
                Allocate to Open {paymentKind === 'RetentionRelease' ? 'Retentions Payable' : 'Supplier Bills'} ({allocatableBills.length})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAutoFifo}
                  disabled={grossQAR <= 0 || allocatableBills.length === 0}
                  className="px-2.5 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/30 font-semibold cursor-pointer disabled:opacity-50"
                >
                  Auto-Allocate FIFO
                </button>
                <button
                  type="button"
                  onClick={handleFillAmountFromAllocs}
                  disabled={totalAllocated <= 0}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold cursor-pointer disabled:opacity-50"
                >
                  Set Gross = Allocated ({formatQAR(totalAllocated)})
                </button>
              </div>
            </div>

            {allocatableBills.length === 0 ? (
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800 text-slate-400">
                No open {paymentKind === 'RetentionRelease' ? 'retentions' : 'bills'} for this supplier. Any unallocated amount will post to Advances to Suppliers.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-800 max-h-48 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-950 border-b border-slate-800 text-slate-400 text-[11px] uppercase sticky top-0">
                      <th className="py-2 px-3">Voucher</th>
                      <th className="py-2 px-3">Supplier Inv</th>
                      <th className="py-2 px-3">Due Date</th>
                      <th className="py-2 px-3 text-right">Open Balance</th>
                      <th className="py-2 px-3 text-right w-36">Allocate (QAR)</th>
                      <th className="py-2 px-2 w-14" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {allocatableBills.map(b => {
                      const cap = paymentKind === 'RetentionRelease' ? b.retentionBalanceQAR : b.balancePayableQAR;
                      const val = allocMap[b.id] ?? 0;
                      return (
                        <tr key={b.id}>
                          <td className="py-1.5 px-3 font-mono text-cyan-300">{b.docNo}</td>
                          <td className="py-1.5 px-3 font-mono text-slate-200">{b.supplierInvoiceNo}</td>
                          <td className="py-1.5 px-3 text-slate-300">{formatDDMMYYYY(b.dueDate)}</td>
                          <td className="py-1.5 px-3 text-right font-mono text-white">{formatQAR(cap)}</td>
                          <td className="py-1.5 px-3">
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              max={cap}
                              value={val || ''}
                              onChange={e =>
                                setAllocMap(prev => ({ ...prev, [b.id]: Math.min(cap, Math.max(0, Number(e.target.value || 0))) }))
                              }
                              className="w-full px-2 py-1 rounded-lg bg-slate-950 border border-slate-700 text-white text-right font-mono"
                            />
                          </td>
                          <td className="py-1.5 px-2 text-right">
                            <button
                              type="button"
                              onClick={() => setAllocMap(prev => ({ ...prev, [b.id]: cap }))}
                              className="text-[11px] text-cyan-300 hover:underline cursor-pointer"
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

            <div className="flex justify-between text-[11px] font-mono text-slate-300 px-1">
              <span>Allocated: <strong className="text-emerald-300">{formatQAR(totalAllocated)}</strong></span>
              <span>Unallocated (to Supplier Advance): <strong className="text-amber-300">{formatQAR(unallocatedQAR)}</strong></span>
            </div>
          </div>
        )}

        <div className="text-xs">
          <label className="block text-slate-300 font-semibold mb-1">Payment Remarks / Narration</label>
          <input
            type="text"
            value={notes}
            onChange={e => setNotes(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
          />
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || grossQAR <= 0 || totalAllocated > grossQAR + 0.005 || openPeriods.length === 0}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Processing...' : routesToApproval ? 'Submit for Checker Approval' : 'Post Payment to GL'}
          </button>
        </div>
      </form>
    </div>
  );
};

// ============================================================================
// 4. APPLY UNALLOCATED SUPPLIER ADVANCE TO OPEN BILL MODAL
// ============================================================================

interface ApplySupplierAdvanceModalProps {
  payment: AccApPayment;
  bills: AccApBill[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  settings: AccSettings;
  actor: AccActor;
  onClose: () => void;
  onApplied: (message: string) => Promise<void>;
}

export const ApplySupplierAdvanceModal: React.FC<ApplySupplierAdvanceModalProps> = ({
  payment,
  bills,
  fiscalYears,
  periods,
  settings,
  actor,
  onClose,
  onApplied,
}) => {
  const openBills = useMemo(
    () =>
      bills.filter(
        b => b.vendorId === payment.vendorId && b.kind === 'Bill' && b.status !== 'Reversed' && b.balancePayableQAR > 0.005
      ),
    [bills, payment.vendorId]
  );
  const openPeriods = useMemo(
    () => periods.filter(p => p.status === 'Open' && fiscalYears.some(f => f.id === p.fiscalYearId && f.status === 'Open')),
    [periods, fiscalYears]
  );
  const todayISO = getQatarTodayISO();
  const initialPeriod = openPeriods.find(p => todayISO >= p.startDate && todayISO <= p.endDate) || openPeriods[0];

  const [billId, setBillId] = useState(openBills[0]?.id || '');
  const [periodId, setPeriodId] = useState(initialPeriod?.id || '');
  const [applyDate, setApplyDate] = useState(initialPeriod ? (todayISO >= initialPeriod.startDate && todayISO <= initialPeriod.endDate ? todayISO : initialPeriod.startDate) : todayISO);
  const selectedBill = openBills.find(b => b.id === billId) || null;
  const maxAmt = selectedBill ? roundQAR(Math.min(payment.unallocatedAmountQAR, selectedBill.balancePayableQAR)) : 0;
  const [amountQAR, setAmountQAR] = useState<number>(maxAmt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const period = openPeriods.find(p => p.id === periodId);
    const fy = period ? fiscalYears.find(f => f.id === period.fiscalYearId) : null;
    if (!selectedBill || !period || !fy) {
      setError('Select an open supplier bill and Open period.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await applyUnallocatedSupplierAdvanceToBill({
        payment,
        bill: selectedBill,
        amountQAR,
        applyDate,
        fiscalYear: fy,
        period,
        settings,
        actor,
      });
      await onApplied(`Applied ${formatQAR(amountQAR)} advance from ${payment.docNo} to ${selectedBill.docNo} (${res.journalDocNo}).`);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Failed to apply supplier advance.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between border-b border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-black text-white">Apply Supplier Advance</h3>
            <p className="text-xs text-slate-400">
              {payment.docNo} • {payment.vendorName} • Available: <strong className="text-emerald-300 font-mono">{formatQAR(payment.unallocatedAmountQAR)}</strong>
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/35 text-xs text-rose-200">{error}</div>
        )}

        {openBills.length === 0 ? (
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-400">
            No open supplier bills are available for {payment.vendorName}.
          </div>
        ) : (
          <div className="space-y-3 text-xs">
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Target Open Bill *</label>
              <select
                value={billId}
                onChange={e => {
                  const id = e.target.value;
                  setBillId(id);
                  const b = openBills.find(x => x.id === id);
                  if (b) setAmountQAR(roundQAR(Math.min(payment.unallocatedAmountQAR, b.balancePayableQAR)));
                }}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
              >
                {openBills.map(b => (
                  <option key={b.id} value={b.id}>
                    {b.docNo} (Inv: {b.supplierInvoiceNo}) • Open {formatQAR(b.balancePayableQAR)}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Open Period *</label>
                <select
                  value={periodId}
                  onChange={e => setPeriodId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                >
                  {openPeriods.map(p => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-300 font-semibold mb-1">Posting Date *</label>
                <input
                  type="date"
                  required
                  value={applyDate}
                  onChange={e => setApplyDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white"
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-300 font-semibold mb-1">Amount to Apply (QAR) — Max {formatQAR(maxAmt)}</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                max={maxAmt}
                required
                value={amountQAR}
                onChange={e => setAmountQAR(Number(e.target.value || 0))}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono font-bold"
              />
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || openBills.length === 0 || amountQAR <= 0 || amountQAR > maxAmt + 0.005}
            className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Applying...' : 'Apply Advance (Post JV)'}
          </button>
        </div>
      </form>
    </div>
  );
};
