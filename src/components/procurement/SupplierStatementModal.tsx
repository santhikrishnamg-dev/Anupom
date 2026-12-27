import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Printer, X } from 'lucide-react';
import type { Vendor } from '../../types';
import type { AccApBill, AccApPayment, AccVendorProfile } from '../../services/accounting/accountingTypes';
import {
  buildSupplierStatementOfAccount,
  buildSupplierStatementPrintHtml,
  supplierStatementToCsv,
} from '../../utils/supplierStatementEngine';
import { formatQAR, getQatarTodayISO } from '../../utils/qatarDateMoney';
import { downloadBlobFile } from '../../utils/printIframe';

interface SupplierStatementModalProps {
  vendor: Vendor;
  profile?: AccVendorProfile;
  bills: AccApBill[];
  payments: AccApPayment[];
  companyName: string;
  onClose: () => void;
}

export const SupplierStatementModal: React.FC<SupplierStatementModalProps> = ({
  vendor,
  profile,
  bills,
  payments,
  companyName,
  onClose,
}) => {
  const todayISO = useMemo(() => getQatarTodayISO(), []);
  const yearStartISO = useMemo(() => `${todayISO.slice(0, 4)}-01-01`, [todayISO]);

  const [fromDate, setFromDate] = useState(vendor.openingBalanceDate && vendor.openingBalanceDate < yearStartISO ? vendor.openingBalanceDate : yearStartISO);
  const [toDate, setToDate] = useState(todayISO);

  const statement = useMemo(
    () =>
      buildSupplierStatementOfAccount({
        vendor,
        profile,
        bills,
        payments,
        fromDate,
        toDate,
      }),
    [vendor, profile, bills, payments, fromDate, toDate]
  );

  const handleExportCsv = () => {
    const csv = supplierStatementToCsv(statement);
    downloadBlobFile(
      new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
      `Supplier_Statement_${vendor.code || vendor.id}_${toDate}.csv`
    );
  };

  const handlePrint = () => {
    const html = buildSupplierStatementPrintHtml(statement, companyName);
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      iframe.contentWindow?.focus();
      setTimeout(() => {
        iframe.contentWindow?.print();
        setTimeout(() => iframe.remove(), 1000);
      }, 250);
    } else {
      iframe.remove();
    }
  };

  const ageing = statement.ageing;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-950/70">
          <div>
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-cyan-400" />
              <h3 className="text-base font-bold text-white">
                Supplier Statement &amp; Ageing — {vendor.name}
              </h3>
              <span className="px-2 py-0.5 text-[10px] font-mono bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded">
                {vendor.code}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              CR: {vendor.crNumber || '—'} · Terms: {vendor.paymentTerms || '30 Days Net'} · IBAN: {vendor.iban || profile?.iban || '—'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleExportCsv}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 text-xs font-semibold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              CSV
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              Print A4
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
              aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {/* Date Filters */}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-3 text-xs">
              <div>
                <label className="block text-[10px] uppercase text-slate-400 mb-1">From Date</label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={e => setFromDate(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase text-slate-400 mb-1">As Of / To Date</label>
                <input
                  type="date"
                  value={toDate}
                  onChange={e => setToDate(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono"
                />
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase text-slate-400">Net Payable (QAR)</div>
              <div className="text-lg font-black font-mono text-amber-300">
                {formatQAR(ageing.netPayableQAR)}
              </div>
            </div>
          </div>

          {/* Ageing Buckets */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
              <div className="text-[10px] uppercase text-slate-400">Opening Bal</div>
              <div className="font-mono font-bold text-slate-200 mt-1">{formatQAR(ageing.openingBalanceQAR)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
              <div className="text-[10px] uppercase text-emerald-400">Current</div>
              <div className="font-mono font-bold text-emerald-300 mt-1">{formatQAR(ageing.current)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
              <div className="text-[10px] uppercase text-sky-400">1–30 Days</div>
              <div className="font-mono font-bold text-sky-300 mt-1">{formatQAR(ageing.d1_30)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
              <div className="text-[10px] uppercase text-amber-400">31–60 Days</div>
              <div className="font-mono font-bold text-amber-300 mt-1">{formatQAR(ageing.d31_60)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800">
              <div className="text-[10px] uppercase text-orange-400">61–90 Days</div>
              <div className="font-mono font-bold text-orange-300 mt-1">{formatQAR(ageing.d61_90)}</div>
            </div>
            <div className="p-3 rounded-xl bg-slate-950/70 border border-rose-900/60">
              <div className="text-[10px] uppercase text-rose-400">90+ Days</div>
              <div className="font-mono font-bold text-rose-300 mt-1">{formatQAR(ageing.d90Plus)}</div>
            </div>
          </div>

          {/* Statement Table */}
          <div className="border border-slate-800 rounded-xl overflow-x-auto bg-slate-950/50">
            <table className="w-full min-w-[720px] text-left text-xs text-slate-300">
              <thead className="bg-slate-950 text-[10px] uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="p-3">Date</th>
                  <th className="p-3">Doc No</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Reference</th>
                  <th className="p-3">Description</th>
                  <th className="p-3 text-right">Debit (QAR)</th>
                  <th className="p-3 text-right">Credit (QAR)</th>
                  <th className="p-3 text-right">Balance (QAR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                <tr className="bg-slate-900/40 font-semibold">
                  <td className="p-3 font-mono">{fromDate}</td>
                  <td className="p-3 font-mono text-slate-400">OPEN</td>
                  <td className="p-3">Opening Balance</td>
                  <td className="p-3">—</td>
                  <td className="p-3 text-slate-400">Balance brought forward</td>
                  <td className="p-3 text-right font-mono">—</td>
                  <td className="p-3 text-right font-mono">—</td>
                  <td className="p-3 text-right font-mono text-white">{statement.openingBalanceQAR.toFixed(2)}</td>
                </tr>
                {statement.entries.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-slate-500">
                      No AP bills or payments recorded in this date range.
                    </td>
                  </tr>
                ) : (
                  statement.entries.map(e => (
                    <tr key={e.id} className="hover:bg-slate-800/30">
                      <td className="p-3 font-mono whitespace-nowrap">{e.date}</td>
                      <td className="p-3 font-mono text-cyan-300 whitespace-nowrap">{e.docNo}</td>
                      <td className="p-3 whitespace-nowrap">{e.type}</td>
                      <td className="p-3 font-mono text-slate-400">{e.reference}</td>
                      <td className="p-3 max-w-[260px] break-words">{e.description}</td>
                      <td className="p-3 text-right font-mono text-emerald-300">
                        {e.debitQAR ? e.debitQAR.toFixed(2) : '—'}
                      </td>
                      <td className="p-3 text-right font-mono text-amber-300">
                        {e.creditQAR ? e.creditQAR.toFixed(2) : '—'}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-white">
                        {e.runningBalanceQAR.toFixed(2)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot className="bg-slate-950 border-t-2 border-slate-700 font-bold text-white">
                <tr>
                  <td colSpan={5} className="p-3">Closing Balance Payable (QAR)</td>
                  <td className="p-3 text-right font-mono text-emerald-300">{statement.totalDebitQAR.toFixed(2)}</td>
                  <td className="p-3 text-right font-mono text-amber-300">{statement.totalCreditQAR.toFixed(2)}</td>
                  <td className="p-3 text-right font-mono text-cyan-300">{statement.closingBalanceQAR.toFixed(2)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          {ageing.unallocatedAdvancesQAR > 0 && (
            <div className="text-xs text-cyan-300 bg-cyan-500/10 border border-cyan-500/30 rounded-lg px-3 py-2">
              Unallocated Supplier Advances: <strong>{formatQAR(ageing.unallocatedAdvancesQAR)}</strong> (deducted in Net Payable above).
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
