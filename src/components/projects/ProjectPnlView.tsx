import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Clock, FileSpreadsheet, TrendingDown, TrendingUp, X } from 'lucide-react';
import { useHR } from '../../context/HRContext';
import type {
  DesignationRateRecord,
  MonthlyInvoiceCreditNoteRecord,
  MonthlyInvoiceRecord,
  TimesheetRecord,
} from '../../types/operationsTypes';
import type { ProjectCostRecord } from '../../types/projectFinanceTypes';
import {
  subscribeMonthlyCreditNotesLive,
  subscribeMonthlyInvoicesAllLive,
  subscribeProjectCosts,
} from '../../services/projectFinanceService';
import { fetchAllPages, subscribeClientCatalog, subscribeTimesheetsByPeriod } from '../../services/operationsLiveSync';
import { computeProjectPnlReport, type ProjectPnlRow } from '../../utils/projectPnlEngine';
import { formatQAR, getQatarYearMonth } from '../../utils/qatarDateMoney';

type DrillKind = 'revenue' | 'credits' | 'direct' | 'overhead' | 'unbilled';

export const ProjectPnlView: React.FC = () => {
  const { projects } = useHR();

  const [mode, setMode] = useState<'monthly' | 'to-date'>('monthly');
  const [month, setMonth] = useState<string>(getQatarYearMonth());
  const [projectFilter, setProjectFilter] = useState<string>('ALL');

  const [invoices, setInvoices] = useState<MonthlyInvoiceRecord[]>([]);
  const [creditNotes, setCreditNotes] = useState<MonthlyInvoiceCreditNoteRecord[]>([]);
  const [costs, setCosts] = useState<ProjectCostRecord[]>([]);
  const [timesheets, setTimesheets] = useState<TimesheetRecord[]>([]);
  const [rates, setRates] = useState<DesignationRateRecord[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);

  const [drill, setDrill] = useState<{ row: ProjectPnlRow; kind: DrillKind } | null>(null);

  useEffect(() => {
    const onErr = (err: Error) => setSyncError(err.message);
    const u1 = subscribeProjectCosts(rows => {
      setCosts(rows);
      setSyncError(null);
    }, onErr);
    const u2 = subscribeMonthlyInvoicesAllLive(setInvoices, onErr);
    const u3 = subscribeMonthlyCreditNotesLive(setCreditNotes, onErr);
    const u4 = subscribeClientCatalog({ onRates: setRates, onError: onErr });
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (mode === 'monthly') {
      const handle = subscribeTimesheetsByPeriod({
        periodKey: month,
        pageSize: 200,
        onData: rows => {
          if (active) setTimesheets(rows);
        },
        onError: err => setSyncError(err.message),
      });
      return () => {
        active = false;
        handle.unsubscribe();
      };
    }
    fetchAllPages<TimesheetRecord>('timesheets', [], 200)
      .then(rows => {
        if (active) setTimesheets(rows);
      })
      .catch(err => {
        if (active) setSyncError(err?.message || 'Not synced — failed loading historical timesheets.');
      });
    return () => {
      active = false;
    };
  }, [mode, month]);

  const report = useMemo(
    () =>
      computeProjectPnlReport({
        projects,
        invoices,
        creditNotes,
        projectCosts: costs,
        timesheets,
        designationRates: rates,
        mode,
        month,
      }),
    [projects, invoices, creditNotes, costs, timesheets, rates, mode, month]
  );

  const visibleRows = useMemo(
    () => report.rows.filter(r => projectFilter === 'ALL' || r.projectId === projectFilter),
    [report.rows, projectFilter]
  );

  const totals = report.totals;

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white border border-slate-200 rounded-2xl p-6 shadow-sm">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Project Profit &amp; Loss</h1>
          <p className="text-sm text-slate-600 mt-1">
            Revenue (issued invoices less credit notes), direct costs, allocated overhead, profit &amp; margin %. Click any figure to drill down to source records.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex border border-slate-300 rounded-xl overflow-hidden text-sm">
            <button
              onClick={() => setMode('monthly')}
              className={`px-3 py-2 font-medium ${mode === 'monthly' ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'}`}
            >
              Monthly
            </button>
            <button
              onClick={() => setMode('to-date')}
              className={`px-3 py-2 font-medium ${mode === 'to-date' ? 'bg-slate-900 text-white' : 'bg-white text-slate-700'}`}
            >
              To Date
            </button>
          </div>
          <input
            type="month"
            value={month}
            onChange={e => setMonth(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-xl text-sm"
          />
          <select
            value={projectFilter}
            onChange={e => setProjectFilter(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-xl text-sm"
          >
            <option value="ALL">All Projects</option>
            {report.rows.map(r => (
              <option key={r.projectId} value={r.projectId}>
                {r.projectCode !== '—' ? `${r.projectCode} — ` : ''}{r.projectName}
              </option>
            ))}
          </select>
        </div>
      </div>

      {syncError && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{syncError}</span>
        </div>
      )}

      {/* KPI Strip + Separate Unbilled Memo Card */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Net Revenue</div>
          <div className="text-lg font-bold text-slate-900 mt-1 tabular-nums">{formatQAR(totals.revenueQAR)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">CN: -{formatQAR(totals.creditNotesQAR)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Direct Costs</div>
          <div className="text-lg font-bold text-blue-700 mt-1 tabular-nums">{formatQAR(totals.directCostsQAR)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Allocated Overhead</div>
          <div className="text-lg font-bold text-violet-700 mt-1 tabular-nums">{formatQAR(totals.allocatedOverheadQAR)}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Net Profit</div>
          <div className={`text-lg font-bold mt-1 tabular-nums flex items-center gap-1 ${totals.netProfitQAR >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            {totals.netProfitQAR >= 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
            {formatQAR(totals.netProfitQAR)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs font-medium text-slate-500 uppercase">Net Margin %</div>
          <div className={`text-lg font-bold mt-1 tabular-nums ${totals.marginPct >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
            {totals.marginPct.toFixed(2)}%
          </div>
        </div>
        <div className="bg-amber-50 border-2 border-dashed border-amber-300 rounded-xl p-4">
          <div className="text-[11px] font-semibold text-amber-900 uppercase flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> Unbilled Approved Hrs
          </div>
          <div className="text-lg font-bold text-amber-900 mt-1 tabular-nums">
            {totals.unbilledApprovedHours.toFixed(2)} hrs
          </div>
          <div className="text-[11px] text-amber-800 font-medium">
            Est. {formatQAR(totals.unbilledEstimatedValueQAR)} • Not included in Revenue
          </div>
        </div>
      </div>

      {/* Main P&L Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-900 text-white text-xs uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3 text-left">Project</th>
                <th className="px-4 py-3 text-right">Issued Invoices</th>
                <th className="px-4 py-3 text-right">Credit Notes</th>
                <th className="px-4 py-3 text-right">Net Revenue</th>
                <th className="px-4 py-3 text-right">Direct Costs</th>
                <th className="px-4 py-3 text-right">Overhead</th>
                <th className="px-4 py-3 text-right">Net Profit</th>
                <th className="px-4 py-3 text-right">Margin %</th>
                <th className="px-4 py-3 text-right bg-amber-900/40">Unbilled Hrs (Memo)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-12 text-center text-slate-500">
                    No project activity found for {mode === 'monthly' ? month : `up to ${month}`}.
                  </td>
                </tr>
              ) : (
                visibleRows.map(row => (
                  <tr key={row.projectId} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{row.projectName}</div>
                      <div className="text-xs text-slate-500">{row.projectCode} • {row.periodLabel}</div>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <button
                        onClick={() => setDrill({ row, kind: 'revenue' })}
                        className="text-indigo-700 hover:underline font-medium"
                      >
                        {formatQAR(row.grossInvoicedQAR)}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <button
                        onClick={() => setDrill({ row, kind: 'credits' })}
                        className="text-rose-700 hover:underline font-medium"
                      >
                        {row.creditNotesQAR > 0 ? `-${formatQAR(row.creditNotesQAR)}` : formatQAR(0)}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-slate-900 tabular-nums">
                      {formatQAR(row.revenueQAR)}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <button
                        onClick={() => setDrill({ row, kind: 'direct' })}
                        className="text-blue-700 hover:underline font-medium"
                      >
                        {formatQAR(row.directCostsQAR)}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <button
                        onClick={() => setDrill({ row, kind: 'overhead' })}
                        className="text-violet-700 hover:underline font-medium"
                      >
                        {formatQAR(row.allocatedOverheadQAR)}
                      </button>
                    </td>
                    <td className={`px-4 py-3 text-right font-bold tabular-nums ${row.netProfitQAR >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {formatQAR(row.netProfitQAR)}
                    </td>
                    <td className={`px-4 py-3 text-right font-semibold tabular-nums ${row.marginPct >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                      {row.marginPct.toFixed(2)}%
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums bg-amber-50/50">
                      <button
                        onClick={() => setDrill({ row, kind: 'unbilled' })}
                        className="text-amber-900 hover:underline font-medium"
                      >
                        {row.unbilledApprovedHours.toFixed(2)} hrs
                      </button>
                      <div className="text-[11px] text-amber-700">{formatQAR(row.unbilledEstimatedValueQAR)}</div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Drill-down Source Records Modal */}
      {drill && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-slate-700" />
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {drill.row.projectName} —{' '}
                    {drill.kind === 'revenue' && 'Issued Invoices'}
                    {drill.kind === 'credits' && 'Credit Notes'}
                    {drill.kind === 'direct' && 'Direct Cost Records'}
                    {drill.kind === 'overhead' && 'Allocated Overhead Records'}
                    {drill.kind === 'unbilled' && 'Unbilled Approved Hours (Not Revenue)'}
                  </h2>
                  <p className="text-xs text-slate-500">{drill.row.periodLabel}</p>
                </div>
              </div>
              <button onClick={() => setDrill(null)} className="p-1 text-slate-500 hover:text-slate-900">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1">
              {drill.kind === 'revenue' && (
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="px-3 py-2 text-left">Invoice No</th>
                      <th className="px-3 py-2 text-left">Date</th>
                      <th className="px-3 py-2 text-left">Client</th>
                      <th className="px-3 py-2 text-left">Status</th>
                      <th className="px-3 py-2 text-right">Amount (QAR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {drill.row.revenueInvoices.length === 0 ? (
                      <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-500">No issued invoices.</td></tr>
                    ) : (
                      drill.row.revenueInvoices.map(inv => (
                        <tr key={inv.id}>
                          <td className="px-3 py-2 font-mono">{inv.invoiceNo}</td>
                          <td className="px-3 py-2">{inv.invoiceDate}</td>
                          <td className="px-3 py-2">{inv.clientName}</td>
                          <td className="px-3 py-2">{inv.status}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatQAR(inv.grossTotalQAR || inv.netReceivableQAR)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}

              {drill.kind === 'credits' && (
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="px-3 py-2 text-left">Credit Note</th>
                      <th className="px-3 py-2 text-left">Date</th>
                      <th className="px-3 py-2 text-left">Reason</th>
                      <th className="px-3 py-2 text-right">Amount (QAR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {drill.row.creditNotes.length === 0 ? (
                      <tr><td colSpan={4} className="px-3 py-8 text-center text-slate-500">No credit notes.</td></tr>
                    ) : (
                      drill.row.creditNotes.map(cn => (
                        <tr key={cn.id}>
                          <td className="px-3 py-2 font-mono">{cn.creditNoteNo || cn.id}</td>
                          <td className="px-3 py-2">{cn.creditDate}</td>
                          <td className="px-3 py-2">{cn.reason}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-semibold text-rose-700">-{formatQAR(cn.amountQAR)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}

              {(drill.kind === 'direct' || drill.kind === 'overhead') && (
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 text-slate-700">
                    <tr>
                      <th className="px-3 py-2 text-left">Date</th>
                      <th className="px-3 py-2 text-left">Category</th>
                      <th className="px-3 py-2 text-left">Description</th>
                      <th className="px-3 py-2 text-left">Source / Ref</th>
                      <th className="px-3 py-2 text-right">Amount (QAR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(drill.kind === 'direct' ? drill.row.directCostRecords : drill.row.overheadCostRecords).length === 0 ? (
                      <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-500">No cost records.</td></tr>
                    ) : (
                      (drill.kind === 'direct' ? drill.row.directCostRecords : drill.row.overheadCostRecords).map(c => (
                        <tr key={c.id}>
                          <td className="px-3 py-2 whitespace-nowrap">{c.date}</td>
                          <td className="px-3 py-2">{c.categoryName}</td>
                          <td className="px-3 py-2 break-words">{c.description}</td>
                          <td className="px-3 py-2 font-mono">{c.sourceType} • {c.reference}</td>
                          <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatQAR(c.amountQAR)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}

              {drill.kind === 'unbilled' && (
                <div className="space-y-3">
                  <div className="bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2 text-xs font-medium">
                    Memo only: these client-approved timesheet hours have not been invoiced yet and are excluded from Net Revenue.
                  </div>
                  <table className="w-full text-xs">
                    <thead className="bg-slate-100 text-slate-700">
                      <tr>
                        <th className="px-3 py-2 text-left">Date</th>
                        <th className="px-3 py-2 text-left">Employee</th>
                        <th className="px-3 py-2 text-left">Designation</th>
                        <th className="px-3 py-2 text-left">Client / Site</th>
                        <th className="px-3 py-2 text-right">Hours</th>
                        <th className="px-3 py-2 text-right">Est. Rate</th>
                        <th className="px-3 py-2 text-right">Est. Value</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {drill.row.unbilledLines.length === 0 ? (
                        <tr><td colSpan={7} className="px-3 py-8 text-center text-slate-500">No unbilled approved hours.</td></tr>
                      ) : (
                        drill.row.unbilledLines.map(ln => (
                          <tr key={`${ln.timesheetId}_${ln.lineId}`}>
                            <td className="px-3 py-2">{ln.date}</td>
                            <td className="px-3 py-2">{ln.empNo} — {ln.employeeName}</td>
                            <td className="px-3 py-2">{ln.designation}</td>
                            <td className="px-3 py-2">{ln.clientName} {ln.siteName ? `/ ${ln.siteName}` : ''}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{ln.hours.toFixed(2)}</td>
                            <td className="px-3 py-2 text-right tabular-nums">{formatQAR(ln.estimatedRateQAR)}</td>
                            <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatQAR(ln.estimatedValueQAR)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
