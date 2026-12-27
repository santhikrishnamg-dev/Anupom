import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Download, FileSpreadsheet, Printer } from 'lucide-react';
import { useHR } from '../../context/HRContext';
import type { AccBudget } from '../../services/accounting/accountingTypes';
import type {
  DesignationRateRecord,
  MonthlyInvoiceCreditNoteRecord,
  MonthlyInvoiceRecord,
  TimesheetRecord,
} from '../../types/operationsTypes';
import type { ProjectCostCategoryRecord, ProjectCostRecord } from '../../types/projectFinanceTypes';
import {
  subscribeAccBudgetsLive,
  subscribeMonthlyCreditNotesLive,
  subscribeMonthlyInvoicesAllLive,
  subscribeProjectCostCategories,
  subscribeProjectCosts,
} from '../../services/projectFinanceService';
import { fetchAllPages, subscribeClientCatalog } from '../../services/operationsLiveSync';
import { buildDefaultProjectCostCategories } from '../../utils/projectCostEngine';
import { computeProjectPnlReport } from '../../utils/projectPnlEngine';
import {
  buildBudgetVsActualReport,
  buildMonthlyExpenseMatrix,
  buildProjectReportPrintHtml,
  downloadProjectReportsExcel,
  downloadProjectReportsPdf,
} from '../../utils/projectReportsEngine';
import { formatQAR, getQatarYearMonth } from '../../utils/qatarDateMoney';

type ReportTab = 'matrix' | 'pnl' | 'detail' | 'budget';

export const ProjectReportsView: React.FC = () => {
  const { projects, company } = useHR();
  const currentMonth = getQatarYearMonth();

  const [activeTab, setActiveTab] = useState<ReportTab>('matrix');
  const [fromMonth, setFromMonth] = useState<string>(`${currentMonth.slice(0, 4)}-01`);
  const [toMonth, setToMonth] = useState<string>(currentMonth);
  const [projectId, setProjectId] = useState<string>('ALL');

  const [categories, setCategories] = useState<ProjectCostCategoryRecord[]>(() => buildDefaultProjectCostCategories());
  const [costs, setCosts] = useState<ProjectCostRecord[]>([]);
  const [invoices, setInvoices] = useState<MonthlyInvoiceRecord[]>([]);
  const [creditNotes, setCreditNotes] = useState<MonthlyInvoiceCreditNoteRecord[]>([]);
  const [timesheets, setTimesheets] = useState<TimesheetRecord[]>([]);
  const [rates, setRates] = useState<DesignationRateRecord[]>([]);
  const [budgets, setBudgets] = useState<AccBudget[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const onErr = (err: Error) => setSyncError(err.message);
    const unsubs = [
      subscribeProjectCostCategories(setCategories, onErr),
      subscribeProjectCosts(rows => { setCosts(rows); setSyncError(null); }, onErr),
      subscribeMonthlyInvoicesAllLive(setInvoices, onErr),
      subscribeMonthlyCreditNotesLive(setCreditNotes, onErr),
      subscribeAccBudgetsLive(setBudgets, onErr),
      subscribeClientCatalog({ onRates: setRates, onError: onErr }),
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

  const projectLabel = useMemo(() => {
    if (projectId === 'ALL') return 'All Projects';
    const p = projects.find(x => x.id === projectId);
    return p ? `${p.code} — ${p.name}` : projectId;
  }, [projectId, projects]);

  const matrix = useMemo(
    () =>
      buildMonthlyExpenseMatrix({
        costs,
        categories,
        fromMonth,
        toMonth,
        projectId,
        projectLabel,
      }),
    [costs, categories, fromMonth, toMonth, projectId, projectLabel]
  );

  const filteredDetails = useMemo(() => {
    const mSet = new Set(matrix.months);
    return costs.filter(c => mSet.has(c.month) && (projectId === 'ALL' || c.projectId === projectId));
  }, [costs, matrix.months, projectId]);

  const pnl = useMemo(
    () =>
      computeProjectPnlReport({
        projects: projectId === 'ALL' ? projects : projects.filter(p => p.id === projectId),
        invoices: invoices.filter(i => i.periodKey >= fromMonth && i.periodKey <= toMonth && i.status !== 'Cancelled'),
        creditNotes: creditNotes.filter(cn => cn.creditDate.slice(0, 7) >= fromMonth && cn.creditDate.slice(0, 7) <= toMonth),
        projectCosts: filteredDetails,
        timesheets: timesheets.filter(ts => ts.periodKey >= fromMonth && ts.periodKey <= toMonth),
        designationRates: rates,
        mode: 'to-date',
        month: toMonth,
      }),
    [projects, projectId, invoices, creditNotes, fromMonth, toMonth, filteredDetails, timesheets, rates]
  );

  const budgetRows = useMemo(
    () =>
      buildBudgetVsActualReport({
        projects,
        budgets,
        costs,
        fromMonth,
        toMonth,
        projectId,
      }),
    [projects, budgets, costs, fromMonth, toMonth, projectId]
  );

  const handlePrint = () => {
    const html = buildProjectReportPrintHtml({
      companyName: company?.name || 'Anupom Trading & Contracting Co.',
      matrix,
      pnl,
      budgetRows,
    });
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    iframe.contentDocument?.open();
    iframe.contentDocument?.write(html);
    iframe.contentDocument?.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 1500);
    }, 250);
  };

  const handleExportPdf = () => {
    downloadProjectReportsPdf({
      companyName: company?.name || 'Anupom Trading & Contracting Co.',
      matrix,
      pnl,
      budgetRows,
      fileName: `Project_Reports_${fromMonth}_to_${toMonth}`,
    });
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      await downloadProjectReportsExcel({
        companyName: company?.name || 'Anupom Trading & Contracting Co.',
        matrix,
        pnl,
        costDetails: filteredDetails,
        budgetRows,
        fileName: `Project_Reports_${fromMonth}_to_${toMonth}`,
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Project Dashboard &gt; Reports</h1>
            <p className="text-sm text-slate-600 mt-1">
              Monthly project-wise expense matrix (months as columns, categories as rows), P&amp;L, cost detail, and budget vs actual.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={handlePrint} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 text-sm font-medium hover:bg-slate-50">
              <Printer className="w-4 h-4" /> Print A4
            </button>
            <button onClick={handleExportPdf} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-sm font-medium hover:bg-rose-700">
              <Download className="w-4 h-4" /> Export PDF
            </button>
            <button onClick={handleExportExcel} disabled={exporting} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-50">
              <FileSpreadsheet className="w-4 h-4" /> {exporting ? 'Exporting...' : 'Export Excel'}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm pt-2 border-t border-slate-100">
          <input type="month" value={fromMonth} onChange={e => setFromMonth(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-xl" />
          <span className="text-slate-400">to</span>
          <input type="month" value={toMonth} onChange={e => setToMonth(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-xl" />
          <select value={projectId} onChange={e => setProjectId(e.target.value)} className="px-3 py-2 border border-slate-300 rounded-xl">
            <option value="ALL">All Projects</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.code} — {p.name}</option>)}
          </select>
          <div className="flex flex-wrap gap-1.5 ml-auto">
            {([
              ['matrix', 'Expense Matrix'],
              ['pnl', 'Project P&L'],
              ['detail', 'Cost Detail'],
              ['budget', 'Budget vs Actual'],
            ] as Array<[ReportTab, string]>).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setActiveTab(id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${activeTab === id ? 'bg-slate-900 text-white border-slate-900' : 'border-slate-300 text-slate-700 hover:bg-slate-50'}`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {syncError && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" /> <span>{syncError}</span>
        </div>
      )}

      {/* TAB 1: Monthly Expense Matrix */}
      {activeTab === 'matrix' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-900 text-white uppercase">
                <tr>
                  <th className="px-3 py-3 text-left sticky left-0 bg-slate-900">Category</th>
                  <th className="px-3 py-3 text-left">Type</th>
                  {matrix.months.map(m => (
                    <th key={m} className="px-3 py-3 text-right whitespace-nowrap">{m}</th>
                  ))}
                  <th className="px-3 py-3 text-right bg-slate-800">Total (QAR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {matrix.rows.map(r => (
                  <tr key={r.categoryId} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-medium text-slate-900 sticky left-0 bg-white">{r.categoryName}</td>
                    <td className="px-3 py-2.5 text-slate-500">{r.isOverhead ? 'Overhead' : 'Direct'}</td>
                    {matrix.months.map(m => (
                      <td key={m} className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                        {(r.monthAmounts[m] || 0).toFixed(2)}
                      </td>
                    ))}
                    <td className="px-3 py-2.5 text-right tabular-nums font-bold bg-slate-50">{r.rowTotal.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-slate-100 font-bold border-t-2 border-slate-300">
                <tr>
                  <td className="px-3 py-3 sticky left-0 bg-slate-100">GRAND TOTAL</td>
                  <td className="px-3 py-3"></td>
                  {matrix.months.map(m => (
                    <td key={m} className="px-3 py-3 text-right tabular-nums">
                      {(matrix.columnTotals[m] || 0).toFixed(2)}
                    </td>
                  ))}
                  <td className="px-3 py-3 text-right tabular-nums bg-slate-200">{matrix.grandTotal.toFixed(2)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: P&L */}
      {activeTab === 'pnl' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-900 text-white uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">Project</th>
                  <th className="px-4 py-3 text-right">Issued Invoices</th>
                  <th className="px-4 py-3 text-right">Credit Notes</th>
                  <th className="px-4 py-3 text-right">Net Revenue</th>
                  <th className="px-4 py-3 text-right">Direct Costs</th>
                  <th className="px-4 py-3 text-right">Overhead</th>
                  <th className="px-4 py-3 text-right">Net Profit</th>
                  <th className="px-4 py-3 text-right">Margin %</th>
                  <th className="px-4 py-3 text-right">Unbilled Hrs (Memo)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pnl.rows.map(r => (
                  <tr key={r.projectId} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-medium text-slate-900">{r.projectName}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatQAR(r.grossInvoicedQAR)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-rose-700">{r.creditNotesQAR > 0 ? `-${formatQAR(r.creditNotesQAR)}` : formatQAR(0)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-semibold">{formatQAR(r.revenueQAR)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatQAR(r.directCostsQAR)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatQAR(r.allocatedOverheadQAR)}</td>
                    <td className={`px-4 py-2.5 text-right tabular-nums font-bold ${r.netProfitQAR >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{formatQAR(r.netProfitQAR)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{r.marginPct.toFixed(2)}%</td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-amber-800">{r.unbilledApprovedHours.toFixed(2)} hrs</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: Cost Detail */}
      {activeTab === 'detail' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-900 text-white uppercase">
                <tr>
                  <th className="px-3 py-3 text-left">Date</th>
                  <th className="px-3 py-3 text-left">Project</th>
                  <th className="px-3 py-3 text-left">Category</th>
                  <th className="px-3 py-3 text-left">Description</th>
                  <th className="px-3 py-3 text-left">Supplier</th>
                  <th className="px-3 py-3 text-left">Source / Ref</th>
                  <th className="px-3 py-3 text-right">Amount (QAR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDetails.length === 0 ? (
                  <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500">No cost entries found in selected range.</td></tr>
                ) : (
                  filteredDetails.map(c => (
                    <tr key={c.id} className="hover:bg-slate-50">
                      <td className="px-3 py-2 whitespace-nowrap">{c.date}</td>
                      <td className="px-3 py-2">{c.projectName}</td>
                      <td className="px-3 py-2">{c.categoryName}</td>
                      <td className="px-3 py-2 max-w-xs break-words">{c.description}</td>
                      <td className="px-3 py-2">{c.supplierName || '—'}</td>
                      <td className="px-3 py-2 font-mono">{c.sourceType} • {c.reference}</td>
                      <td className="px-3 py-2 text-right tabular-nums font-semibold">{formatQAR(c.amountQAR)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: Budget vs Actual */}
      {activeTab === 'budget' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
          <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
            Compares approved budgets from Accounts (<code>acc_budgets</code>, prorated across selected months) against actual Project Cost Register totals.
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-900 text-white uppercase">
                <tr>
                  <th className="px-4 py-3 text-left">Project</th>
                  <th className="px-4 py-3 text-right">Budget (QAR)</th>
                  <th className="px-4 py-3 text-right">Actual (QAR)</th>
                  <th className="px-4 py-3 text-right">Variance (Budget − Actual)</th>
                  <th className="px-4 py-3 text-right">Utilization %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {budgetRows.map(b => (
                  <tr key={b.projectKey} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {b.projectName}
                      {!b.hasApprovedBudget && <span className="ml-2 text-[10px] text-slate-400">(No approved budget)</span>}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatQAR(b.budgetQAR)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{formatQAR(b.actualQAR)}</td>
                    <td className={`px-4 py-2.5 text-right tabular-nums font-bold ${b.varianceQAR >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>{formatQAR(b.varianceQAR)}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{b.hasApprovedBudget ? `${b.utilizationPct.toFixed(2)}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
