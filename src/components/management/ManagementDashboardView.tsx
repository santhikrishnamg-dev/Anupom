import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileWarning,
  Scale,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import type {
  AccApBill,
  AccApPayment,
  AccArInvoice,
  AccArReceipt,
  AccCustomer,
  AccVendorProfile,
} from '../../services/accounting/accountingTypes';
import type {
  ClientRecord,
  DesignationRateRecord,
  MonthlyInvoiceCreditNoteRecord,
  MonthlyInvoiceRecord,
  TimesheetRecord,
} from '../../types/operationsTypes';
import type {
  InvoiceTrackerEntryRecord,
  LegalRecoveryCaseRecord,
  ProjectCostRecord,
} from '../../types/projectFinanceTypes';
import {
  saveInvoiceTrackerEntry,
  subscribeAccCustomersLive,
  subscribeApBillsLive,
  subscribeApPaymentsLive,
  subscribeArInvoicesLive,
  subscribeArReceiptsLive,
  subscribeInvoiceTrackerEntries,
  subscribeLegalRecoveryCases,
  subscribeMonthlyCreditNotesLive,
  subscribeMonthlyInvoicesAllLive,
  subscribeProjectCosts,
  subscribeVendorProfilesLive,
} from '../../services/projectFinanceService';
import { fetchAllPages, subscribeClientCatalog } from '../../services/operationsLiveSync';
import {
  computeManagementDashboardData,
  type InvoiceTrackerRow,
} from '../../utils/managementDashboardEngine';
import { formatQAR, getQatarTodayISO, getQatarYearMonth } from '../../utils/qatarDateMoney';

const STAGE_BADGE: Record<string, string> = {
  Draft: 'bg-slate-100 text-slate-700 border-slate-300',
  Approved: 'bg-sky-50 text-sky-700 border-sky-200',
  Issued: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  'Submitted to client': 'bg-blue-50 text-blue-700 border-blue-200',
  Acknowledged: 'bg-cyan-50 text-cyan-800 border-cyan-200',
  Disputed: 'bg-rose-50 text-rose-700 border-rose-200',
  'Partially Paid': 'bg-amber-50 text-amber-800 border-amber-200',
  Paid: 'bg-emerald-50 text-emerald-700 border-emerald-200',
};

export const ManagementDashboardView: React.FC = () => {
  const { projects, vendors, currentUser } = useHR();
  const actorName = currentUser?.name || currentUser?.email || 'User';
  const todayISO = getQatarTodayISO();
  const currentMonth = getQatarYearMonth();

  const [fromMonth, setFromMonth] = useState<string>(`${currentMonth.slice(0, 4)}-01`);
  const [toMonth, setToMonth] = useState<string>(currentMonth);
  const [clientFilterId, setClientFilterId] = useState<string>('ALL');
  const [projectFilterId, setProjectFilterId] = useState<string>('ALL');

  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [rates, setRates] = useState<DesignationRateRecord[]>([]);
  const [invoices, setInvoices] = useState<MonthlyInvoiceRecord[]>([]);
  const [creditNotes, setCreditNotes] = useState<MonthlyInvoiceCreditNoteRecord[]>([]);
  const [trackerEntries, setTrackerEntries] = useState<InvoiceTrackerEntryRecord[]>([]);
  const [costs, setCosts] = useState<ProjectCostRecord[]>([]);
  const [timesheets, setTimesheets] = useState<TimesheetRecord[]>([]);
  const [legalCases, setLegalCases] = useState<LegalRecoveryCaseRecord[]>([]);

  // Exact Accounts sub-ledgers
  const [accCustomers, setAccCustomers] = useState<AccCustomer[]>([]);
  const [arInvoices, setArInvoices] = useState<AccArInvoice[]>([]);
  const [arReceipts, setArReceipts] = useState<AccArReceipt[]>([]);
  const [vendorProfiles, setVendorProfiles] = useState<AccVendorProfile[]>([]);
  const [apBills, setApBills] = useState<AccApBill[]>([]);
  const [apPayments, setApPayments] = useState<AccApPayment[]>([]);

  const [syncError, setSyncError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Tracker edit modal
  const [editingRow, setEditingRow] = useState<InvoiceTrackerRow | null>(null);
  const [tSubmitted, setTSubmitted] = useState(false);
  const [tSubmittedDate, setTSubmittedDate] = useState('');
  const [tReceivedBy, setTReceivedBy] = useState('');
  const [tAck, setTAck] = useState(false);
  const [tAckDate, setTAckDate] = useState('');
  const [tAckBy, setTAckBy] = useState('');
  const [tDisputed, setTDisputed] = useState(false);
  const [tDisputeReason, setTDisputeReason] = useState('');
  const [tFollowUp, setTFollowUp] = useState('');

  useEffect(() => {
    const onErr = (err: Error) => setSyncError(err.message);
    const unsubs = [
      subscribeClientCatalog({ onClients: setClients, onRates: setRates, onError: onErr }),
      subscribeMonthlyInvoicesAllLive(rows => { setInvoices(rows); setSyncError(null); }, onErr),
      subscribeMonthlyCreditNotesLive(setCreditNotes, onErr),
      subscribeInvoiceTrackerEntries(setTrackerEntries, onErr),
      subscribeProjectCosts(setCosts, onErr),
      subscribeLegalRecoveryCases(setLegalCases, onErr),
      subscribeAccCustomersLive(setAccCustomers, onErr),
      subscribeArInvoicesLive(setArInvoices, onErr),
      subscribeArReceiptsLive(setArReceipts, onErr),
      subscribeVendorProfilesLive(setVendorProfiles, onErr),
      subscribeApBillsLive(setApBills, onErr),
      subscribeApPaymentsLive(setApPayments, onErr),
    ];
    let active = true;
    fetchAllPages<TimesheetRecord>('timesheets', [], 200)
      .then(rows => { if (active) setTimesheets(rows); })
      .catch(err => { if (active) setSyncError(err?.message || 'Not synced — failed loading timesheets.'); });

    return () => {
      active = false;
      unsubs.forEach(u => u());
    };
  }, []);

  const data = useMemo(
    () =>
      computeManagementDashboardData({
        fromMonth,
        toMonth,
        clientFilterId,
        projectFilterId,
        todayISO,
        projects,
        invoices,
        creditNotes,
        trackerEntries,
        projectCosts: costs,
        timesheets,
        designationRates: rates,
        legalCases,
        accCustomers,
        arInvoices,
        arReceipts,
        vendors,
        vendorProfiles,
        apBills,
        apPayments,
      }),
    [
      fromMonth, toMonth, clientFilterId, projectFilterId, todayISO,
      projects, invoices, creditNotes, trackerEntries, costs, timesheets, rates, legalCases,
      accCustomers, arInvoices, arReceipts, vendors, vendorProfiles, apBills, apPayments,
    ]
  );

  const openTrackerEdit = (row: InvoiceTrackerRow) => {
    setEditingRow(row);
    setTSubmitted(Boolean(row.tracker?.submittedToClient));
    setTSubmittedDate(row.tracker?.submittedDate || todayISO);
    setTReceivedBy(row.tracker?.receivedBy || '');
    setTAck(Boolean(row.tracker?.acknowledged));
    setTAckDate(row.tracker?.acknowledgedDate || todayISO);
    setTAckBy(row.tracker?.acknowledgedBy || '');
    setTDisputed(Boolean(row.tracker?.isDisputed));
    setTDisputeReason(row.tracker?.disputeReason || '');
    setTFollowUp(row.tracker?.followUpNotes || '');
  };

  const handleSaveTracker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;
    const inv = editingRow.invoice;
    const entry: InvoiceTrackerEntryRecord = {
      id: inv.id,
      invoiceId: inv.id,
      invoiceNo: inv.invoiceNo,
      clientId: inv.clientId,
      clientName: inv.clientName,
      projectName: inv.projectName || inv.siteFilterName,
      periodKey: inv.periodKey,
      submittedToClient: tSubmitted,
      submittedDate: tSubmitted ? tSubmittedDate : undefined,
      receivedBy: tSubmitted ? tReceivedBy.trim() : undefined,
      acknowledged: tAck,
      acknowledgedDate: tAck ? tAckDate : undefined,
      acknowledgedBy: tAck ? tAckBy.trim() : undefined,
      isDisputed: tDisputed,
      disputeReason: tDisputed ? tDisputeReason.trim() : undefined,
      followUpNotes: tFollowUp.trim() || undefined,
      updatedAt: new Date().toISOString(),
      updatedBy: actorName,
    };
    setBusy(true);
    try {
      await saveInvoiceTrackerEntry(entry);
      setNotice({ type: 'success', text: `Tracker updated for ${inv.invoiceNo}.` });
      setTimeout(() => setNotice(null), 4000);
      setEditingRow(null);
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Not synced — tracker save failed.' });
    } finally {
      setBusy(false);
    }
  };

  const { kpis } = data;

  return (
    <div className="space-y-6 pb-12">
      {/* Header & Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Management Dashboard</h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Executive financial overview (QAR, Asia/Qatar). Receivables &amp; Payables reconcile directly with Accounts sub-ledgers.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 items-center text-sm">
            <input type="month" value={fromMonth} onChange={e => setFromMonth(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-xl" />
            <span className="text-slate-400">to</span>
            <input type="month" value={toMonth} onChange={e => setToMonth(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-xl" />
            <select value={clientFilterId} onChange={e => setClientFilterId(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-xl">
              <option value="ALL">All Clients</option>
              {clients.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <select value={projectFilterId} onChange={e => setProjectFilterId(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-xl">
              <option value="ALL">All Projects</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
            </select>
          </div>
        </div>
      </div>

      {syncError && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" /> <span>{syncError}</span>
        </div>
      )}
      {notice && (
        <div className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm border ${notice.type === 'success' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'}`}>
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Revenue (Issued − CN)</div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">{formatQAR(kpis.revenueQAR)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Total Project Cost</div>
          <div className="text-xl font-bold text-blue-700 mt-1 tabular-nums">{formatQAR(kpis.costQAR)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Net Profit</div>
          <div className={`text-xl font-bold mt-1 tabular-nums flex items-center gap-1 ${kpis.profitQAR >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            {kpis.profitQAR >= 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
            {formatQAR(kpis.profitQAR)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Profit Margin %</div>
          <div className={`text-xl font-bold mt-1 tabular-nums ${kpis.marginPct >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            {kpis.marginPct.toFixed(2)}%
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Receivables (Accounts AR)</div>
          <div className="text-xl font-bold text-indigo-700 mt-1 tabular-nums">{formatQAR(kpis.receivablesQAR)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Overdue Receivables</div>
          <div className="text-xl font-bold text-rose-700 mt-1 tabular-nums">{formatQAR(kpis.overdueReceivablesQAR)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Payables (Accounts AP)</div>
          <div className="text-xl font-bold text-slate-900 mt-1 tabular-nums">{formatQAR(kpis.payablesQAR)}</div>
          <div className="text-[11px] text-rose-600 mt-0.5">Overdue: {formatQAR(kpis.overduePayablesQAR)}</div>
        </div>
        <div className="bg-amber-50 border-2 border-dashed border-amber-300 rounded-xl p-4">
          <div className="text-xs font-semibold text-amber-900 uppercase flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> Unbilled Approved Hrs
          </div>
          <div className="text-xl font-bold text-amber-900 mt-1 tabular-nums">{kpis.unbilledApprovedHours.toFixed(2)} hrs</div>
          <div className="text-[11px] text-amber-800">Est. {formatQAR(kpis.unbilledEstimatedValueQAR)} • Not in Revenue</div>
        </div>
      </div>

      {/* Invoice Submission & Follow-Up Tracker */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="font-bold text-slate-900">Invoice Tracker ({data.invoiceTrackerRows.length})</h2>
            <p className="text-xs text-slate-500">Draft → Approved → Issued → Submitted to client → Acknowledged → Disputed → Partially Paid → Paid</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-900 text-white uppercase">
              <tr>
                <th className="px-3 py-2.5 text-left">Invoice / Client</th>
                <th className="px-3 py-2.5 text-left">Stage</th>
                <th className="px-3 py-2.5 text-left">Submitted / Received By</th>
                <th className="px-3 py-2.5 text-right">Days Out</th>
                <th className="px-3 py-2.5 text-right">Balance (QAR)</th>
                <th className="px-3 py-2.5 text-left">Follow-Up Notes</th>
                <th className="px-3 py-2.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.invoiceTrackerRows.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">No invoices match the selected filters.</td></tr>
              ) : (
                data.invoiceTrackerRows.map(row => (
                  <tr key={row.invoice.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5">
                      <div className="font-mono font-semibold text-slate-900">{row.invoice.invoiceNo}</div>
                      <div className="text-slate-600">{row.invoice.clientName}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={`inline-flex px-2 py-0.5 rounded-full font-medium border ${STAGE_BADGE[row.stage] || ''}`}>
                        {row.stage}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {row.submittedDate ? `${row.submittedDate} (${row.receivedBy || '—'})` : 'Not submitted'}
                    </td>
                    <td className={`px-3 py-2.5 text-right tabular-nums font-semibold ${row.isOverdue ? 'text-rose-700' : 'text-slate-700'}`}>
                      {row.daysOutstanding}d
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums font-semibold">{formatQAR(row.invoice.balanceDueQAR)}</td>
                    <td className="px-3 py-2.5 max-w-xs break-words text-slate-600">{row.disputeReason ? `Dispute: ${row.disputeReason}` : row.followUpNotes || '—'}</td>
                    <td className="px-3 py-2.5 text-right">
                      <button onClick={() => openTrackerEdit(row)} className="text-indigo-600 font-medium hover:underline">Update</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* AR & AP Ageing Reconciled with Accounts */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Receivables Ageing */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="font-bold text-slate-900 text-sm">Receivables Ageing by Client (Accounts AR)</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th className="px-3 py-2 text-left">Client</th>
                  <th className="px-3 py-2 text-right">0–30</th>
                  <th className="px-3 py-2 text-right">31–60</th>
                  <th className="px-3 py-2 text-right">61–90</th>
                  <th className="px-3 py-2 text-right">90+</th>
                  <th className="px-3 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.arAgeingRows.length === 0 ? (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500">No open AR balances.</td></tr>
                ) : (
                  data.arAgeingRows.map(r => (
                    <tr key={r.customerId}>
                      <td className="px-3 py-2 font-medium text-slate-900">{r.customerName}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatQAR(r.d0_30)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatQAR(r.d31_60)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatQAR(r.d61_90)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-rose-700 font-semibold">{formatQAR(r.d90Plus)}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-bold">{formatQAR(r.totalReceivable)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot className="bg-slate-50 font-bold border-t border-slate-200">
                <tr>
                  <td className="px-3 py-2">TOTAL AR</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatQAR(data.arTotals.d0_30)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatQAR(data.arTotals.d31_60)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatQAR(data.arTotals.d61_90)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-rose-700">{formatQAR(data.arTotals.d90Plus)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatQAR(data.arTotals.totalReceivable)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Payables Ageing */}
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="font-bold text-slate-900 text-sm">Payables Ageing by Supplier (Accounts AP)</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th className="px-3 py-2 text-left">Supplier / Earliest Due</th>
                  <th className="px-3 py-2 text-right">Current</th>
                  <th className="px-3 py-2 text-right">1–30</th>
                  <th className="px-3 py-2 text-right">31–60</th>
                  <th className="px-3 py-2 text-right">61–90</th>
                  <th className="px-3 py-2 text-right">90+</th>
                  <th className="px-3 py-2 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.apAgeingRows.length === 0 ? (
                  <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-500">No open AP balances.</td></tr>
                ) : (
                  data.apAgeingRows.map(r => (
                    <tr key={r.vendorId}>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900">{r.vendorName}</div>
                        <div className="text-[10px] text-slate-500">Due: {r.earliestDueDate || '—'}</div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatQAR(r.current)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatQAR(r.d1_30)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatQAR(r.d31_60)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{formatQAR(r.d61_90)}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-rose-700 font-semibold">{formatQAR(r.d90Plus)}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-bold">{formatQAR(r.totalPayable)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot className="bg-slate-50 font-bold border-t border-slate-200">
                <tr>
                  <td className="px-3 py-2">TOTAL AP</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatQAR(data.apTotals.current)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatQAR(data.apTotals.d1_30)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatQAR(data.apTotals.d31_60)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatQAR(data.apTotals.d61_90)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-rose-700">{formatQAR(data.apTotals.d90Plus)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{formatQAR(data.apTotals.totalPayable)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>

      {/* Profit Ranking & Loss-Making Projects */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="font-bold text-slate-900 text-sm">Project Profit Ranking</h2>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="px-3 py-2 text-left">Project</th>
                <th className="px-3 py-2 text-right">Revenue</th>
                <th className="px-3 py-2 text-right">Cost</th>
                <th className="px-3 py-2 text-right">Profit</th>
                <th className="px-3 py-2 text-right">Margin %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.projectProfitRanking.length === 0 ? (
                <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-500">No project activity in range.</td></tr>
              ) : (
                data.projectProfitRanking.map(p => (
                  <tr key={p.projectId}>
                    <td className="px-3 py-2 font-medium text-slate-900">{p.projectName}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatQAR(p.revenueQAR)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatQAR(p.totalCostsQAR)}</td>
                    <td className={`px-3 py-2 text-right tabular-nums font-bold ${p.netProfitQAR >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{formatQAR(p.netProfitQAR)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{p.marginPct.toFixed(2)}%</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-rose-200 rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 border-b border-rose-200 bg-rose-50/50 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            <h2 className="font-bold text-rose-900 text-sm">Loss-Making Projects ({data.lossMakingProjects.length})</h2>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-rose-50 text-rose-900">
              <tr>
                <th className="px-3 py-2 text-left">Project</th>
                <th className="px-3 py-2 text-right">Revenue</th>
                <th className="px-3 py-2 text-right">Cost</th>
                <th className="px-3 py-2 text-right">Loss (QAR)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rose-100">
              {data.lossMakingProjects.length === 0 ? (
                <tr><td colSpan={4} className="px-3 py-6 text-center text-emerald-700">No loss-making projects in selected range.</td></tr>
              ) : (
                data.lossMakingProjects.map(p => (
                  <tr key={p.projectId}>
                    <td className="px-3 py-2 font-medium text-slate-900">{p.projectName}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatQAR(p.revenueQAR)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatQAR(p.totalCostsQAR)}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-bold text-rose-700">{formatQAR(p.netProfitQAR)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Legal Cases & Timesheets Awaiting Client Approval */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
            <Scale className="w-4 h-4 text-slate-700" />
            <h2 className="font-bold text-slate-900 text-sm">Active Legal Recovery Cases ({data.activeLegalCases.length})</h2>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-100 text-slate-700">
              <tr>
                <th className="px-3 py-2 text-left">Invoice / Client</th>
                <th className="px-3 py-2 text-left">Stage</th>
                <th className="px-3 py-2 text-left">Owner / Next Action</th>
                <th className="px-3 py-2 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.activeLegalCases.length === 0 ? (
                <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-500">No active legal recovery cases.</td></tr>
              ) : (
                data.activeLegalCases.map(({ caseRecord, overdueDays }) => (
                  <tr key={caseRecord.id}>
                    <td className="px-3 py-2">
                      <div className="font-mono font-semibold">{caseRecord.invoiceNo}</div>
                      <div className="text-slate-600">{caseRecord.clientName} ({overdueDays}d)</div>
                    </td>
                    <td className="px-3 py-2 font-medium">{caseRecord.stage}</td>
                    <td className="px-3 py-2 text-slate-600">{caseRecord.taskOwner} • {caseRecord.nextActionDate || 'No date'}</td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatQAR(caseRecord.balanceDueQAR)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
            <FileWarning className="w-4 h-4 text-amber-600" />
            <h2 className="font-bold text-slate-900 text-sm">Timesheets Awaiting Client Approval ({data.timesheetsAwaitingApproval.length})</h2>
          </div>
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-slate-700 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-left">Employee / Period</th>
                  <th className="px-3 py-2 text-left">Client / Site</th>
                  <th className="px-3 py-2 text-left">Status</th>
                  <th className="px-3 py-2 text-right">Hours</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.timesheetsAwaitingApproval.length === 0 ? (
                  <tr><td colSpan={4} className="px-3 py-6 text-center text-emerald-700">All worked timesheet lines are approved.</td></tr>
                ) : (
                  data.timesheetsAwaitingApproval.map(row => (
                    <tr key={`${row.timesheetId}_${row.clientId}`}>
                      <td className="px-3 py-2">
                        <div className="font-medium">{row.empNo} — {row.employeeName}</div>
                        <div className="text-slate-500">{row.periodKey}</div>
                      </td>
                      <td className="px-3 py-2">{row.clientName} / {row.siteName}</td>
                      <td className="px-3 py-2 text-amber-800">{row.status}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold">{row.hours.toFixed(2)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Invoice Tracker Update Modal */}
      {editingRow && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveTracker} className="bg-white rounded-2xl shadow-2xl w-full max-w-lg">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div>
                <h2 className="font-bold text-slate-900">Update Invoice Tracker</h2>
                <p className="text-xs text-slate-500">{editingRow.invoice.invoiceNo} — {editingRow.invoice.clientName}</p>
              </div>
              <button type="button" onClick={() => setEditingRow(null)} className="p-1 text-slate-500"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <div className="space-y-2 border border-slate-200 rounded-lg p-3">
                <label className="inline-flex items-center gap-2 font-medium">
                  <input type="checkbox" checked={tSubmitted} onChange={e => setTSubmitted(e.target.checked)} />
                  Submitted to Client
                </label>
                {tSubmitted && (
                  <div className="grid grid-cols-2 gap-2">
                    <input type="date" value={tSubmittedDate} onChange={e => setTSubmittedDate(e.target.value)} className="px-2 py-1.5 border border-slate-300 rounded-lg text-xs" />
                    <input type="text" placeholder="Received by..." value={tReceivedBy} onChange={e => setTReceivedBy(e.target.value)} className="px-2 py-1.5 border border-slate-300 rounded-lg text-xs" />
                  </div>
                )}
              </div>
              <div className="space-y-2 border border-slate-200 rounded-lg p-3">
                <label className="inline-flex items-center gap-2 font-medium">
                  <input type="checkbox" checked={tAck} onChange={e => setTAck(e.target.checked)} />
                  Acknowledged by Client
                </label>
                {tAck && (
                  <div className="grid grid-cols-2 gap-2">
                    <input type="date" value={tAckDate} onChange={e => setTAckDate(e.target.value)} className="px-2 py-1.5 border border-slate-300 rounded-lg text-xs" />
                    <input type="text" placeholder="Acknowledged by..." value={tAckBy} onChange={e => setTAckBy(e.target.value)} className="px-2 py-1.5 border border-slate-300 rounded-lg text-xs" />
                  </div>
                )}
              </div>
              <div className="space-y-2 border border-rose-200 bg-rose-50/40 rounded-lg p-3">
                <label className="inline-flex items-center gap-2 font-medium text-rose-900">
                  <input type="checkbox" checked={tDisputed} onChange={e => setTDisputed(e.target.checked)} />
                  Disputed
                </label>
                {tDisputed && (
                  <input type="text" placeholder="Dispute reason..." value={tDisputeReason} onChange={e => setTDisputeReason(e.target.value)} className="w-full px-2 py-1.5 border border-rose-300 rounded-lg text-xs" />
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Follow-Up Notes</label>
                <textarea rows={3} value={tFollowUp} onChange={e => setTFollowUp(e.target.value)} className="w-full px-3 py-2 border border-slate-300 rounded-lg text-xs" />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex justify-end gap-2">
              <button type="button" onClick={() => setEditingRow(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">Cancel</button>
              <button disabled={busy} type="submit" className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium disabled:opacity-50">
                Save to Cloud
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
