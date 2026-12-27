import React, { useEffect, useRef, useState } from 'react';
import { PettyCashMonthlyStatement, PettyCashTransaction } from '../types';
import { useHR } from '../context/HRContext';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';
import { CompanyLogo } from './CompanyLogo';
import { downloadPettyCashPDF, openPettyCashPrintWindow } from '../utils/pettyCashPdfGenerator';
import {
  Building2,
  CreditCard,
  Download,
  Maximize2,
  Minimize2,
  Printer,
  Wallet,
  X,
} from 'lucide-react';

interface PettyCashStatementPreviewModalProps {
  statement: PettyCashMonthlyStatement;
  transactions?: PettyCashTransaction[];
  onClose: () => void;
}

const PAPER_WIDTH_PX = 794; // Standard A4 width at 96 DPI

export const PettyCashStatementPreviewModal: React.FC<PettyCashStatementPreviewModalProps> = ({
  statement,
  transactions,
  onClose,
}) => {
  const { company } = useHR();
  const compDisplayName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);

  const [fitMode, setFitMode] = useState<'fit' | 'actual'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 860 ? 'fit' : 'actual'
  );
  const [scale, setScale] = useState<number>(1);
  const [sheetHeight, setSheetHeight] = useState<number>(1123);

  const rows = transactions ?? statement.transactions ?? [];

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  useEffect(() => {
    const updateMetrics = () => {
      const vpWidth = viewportRef.current?.clientWidth || (typeof window !== 'undefined' ? window.innerWidth - 24 : PAPER_WIDTH_PX);
      const measuredHeight = sheetRef.current?.scrollHeight || 1123;
      setSheetHeight(measuredHeight);

      if (fitMode === 'fit') {
        const available = Math.max(260, vpWidth - 20);
        setScale(Math.min(1, available / PAPER_WIDTH_PX));
      } else {
        setScale(1);
      }
    };

    updateMetrics();
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateMetrics);
      if (viewportRef.current) observer.observe(viewportRef.current);
      if (sheetRef.current) observer.observe(sheetRef.current);
    }
    window.addEventListener('resize', updateMetrics);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateMetrics);
    };
  }, [fitMode, rows.length, statement.id]);

  const formatAmount = (val?: number | null) => {
    if (val === undefined || val === null || val === 0) return '';
    return Number.isInteger(Number(val) * 100) ? Number(val).toFixed(2) : String(val);
  };

  const renderParticulars = (textRaw: unknown, isOpening: boolean) => {
    const text = typeof textRaw === 'string' ? textRaw : textRaw ? String(textRaw) : '';
    const qidMatch = text.match(/-(\d{11})$/);
    if (qidMatch) {
      const qid = qidMatch[1];
      const prefix = text.slice(0, -12);
      return (
        <span className={isOpening ? 'font-bold text-slate-900' : 'text-slate-900'}>
          <span className="break-words">{prefix}</span>
          <span className="inline-flex items-center space-x-1 px-1.5 py-0.5 bg-amber-100 text-amber-900 border border-amber-400 rounded font-mono font-bold text-[10px] ml-1.5 align-middle">
            <CreditCard className="w-2.5 h-2.5 text-amber-700" />
            <span>QID: {qid}</span>
          </span>
        </span>
      );
    }
    return <span className={`break-words ${isOpening ? 'font-bold text-slate-900' : 'text-slate-900'}`}>{text}</span>;
  };

  const scaledWidth = Math.round(PAPER_WIDTH_PX * scale);
  const scaledHeight = Math.round(sheetHeight * scale);

  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col bg-slate-950/90 backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Official Petty Cash Statement Preview"
    >
      {/* Top Action Bar */}
      <div
        className="shrink-0 bg-slate-900/95 border-b border-slate-800 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-lg safe-area-top"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-white truncate">
              Official Statement Preview — {statement.periodLabel}
            </h3>
            <p className="text-[11px] text-slate-400 truncate">
              {statement.department || 'Human Resources'} • Doc Ref: PC-{statement.month}-{statement.year}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {/* Fit Page vs 100% Size Toggle */}
          <div className="inline-flex rounded-xl bg-slate-950 border border-slate-700 p-0.5">
            <button
              type="button"
              data-compact="true"
              onClick={() => setFitMode('fit')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                fitMode === 'fit'
                  ? 'bg-cyan-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
              title="Fit full A4 statement to screen width"
            >
              <Minimize2 className="w-3 h-3 shrink-0" />
              <span>Fit Page</span>
            </button>
            <button
              type="button"
              data-compact="true"
              onClick={() => setFitMode('actual')}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition cursor-pointer ${
                fitMode === 'actual'
                  ? 'bg-cyan-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:text-white'
              }`}
              title="View full 100% size with scroll"
            >
              <Maximize2 className="w-3 h-3 shrink-0" />
              <span>100%</span>
            </button>
          </div>

          <button
            type="button"
            data-compact="true"
            onClick={() => downloadPettyCashPDF(statement, company)}
            className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 text-[11px] sm:text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>PDF</span>
          </button>

          <button
            type="button"
            data-compact="true"
            onClick={() => openPettyCashPrintWindow(statement, company)}
            className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-[11px] sm:text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 shrink-0" />
            <span>Print</span>
          </button>

          <button
            type="button"
            data-compact="true"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 cursor-pointer"
            aria-label="Close statement preview"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Preview Viewport */}
      <div
        ref={viewportRef}
        className="flex-1 overflow-auto p-2.5 sm:p-6 flex justify-center items-start"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="relative shrink-0 mx-auto transition-all duration-150"
          style={{
            width: `${fitMode === 'fit' ? scaledWidth : PAPER_WIDTH_PX}px`,
            height: `${fitMode === 'fit' ? scaledHeight : sheetHeight}px`,
          }}
        >
          {/* Fixed 794px A4 Official Statement Paper Sheet */}
          <div
            ref={sheetRef}
            className="proc-paper-sheet bg-white text-slate-900 border border-slate-300 rounded-md p-7 shadow-2xl font-sans"
            style={{
              width: `${PAPER_WIDTH_PX}px`,
              transform: fitMode === 'fit' ? `scale(${scale})` : 'none',
              transformOrigin: 'top left',
            }}
          >
            {/* Header Row */}
            <div className="flex items-center justify-between gap-4 pb-3 border-b-2 border-slate-800">
              <div className="w-[100px] flex justify-start items-center shrink-0">
                <div className="p-1 rounded-xl bg-white border border-slate-300 flex items-center justify-center">
                  <CompanyLogo size={68} className="w-16 h-16" alt={`${compDisplayName} Logo`} shape="rounded" />
                </div>
              </div>
              <div className="flex-1 text-center">
                <h1 className="text-xl font-black text-slate-900 uppercase tracking-wider">
                  PETTY CASH STATEMENT
                </h1>
                <h2 className="text-sm font-extrabold text-sky-800 uppercase tracking-tight mt-0.5">
                  {compDisplayName.toUpperCase()}
                </h2>
                <p className="text-[11px] text-slate-600 font-medium mt-0.5">
                  CR NUMBER: {company?.crNumber || ''}, {company?.address || ''}
                </p>
                <div className="flex justify-center items-center flex-wrap gap-2 text-[11px] font-semibold mt-2">
                  <span className="border border-sky-300 bg-sky-50 text-sky-900 font-bold px-2.5 py-0.5 rounded inline-flex items-center gap-1">
                    <Building2 className="w-3 h-3 shrink-0" />
                    <span>Dept: {statement.department || 'Human Resources'}</span>
                  </span>
                  <span className="border border-slate-300 bg-slate-100 text-slate-900 px-2.5 py-0.5 rounded">
                    Month Period: <strong>{statement.periodLabel}</strong>
                  </span>
                  <span className="border border-slate-300 bg-slate-100 text-slate-900 px-2.5 py-0.5 rounded font-bold">
                    Status: {statement.status.toUpperCase()}
                  </span>
                  <span className="border border-slate-300 bg-slate-100 text-slate-800 font-mono px-2.5 py-0.5 rounded">
                    Doc Ref: PC-{statement.month}-{statement.year}
                  </span>
                </div>
              </div>
            </div>

            {/* Opening / Totals / Prominent Balance Summary Box */}
            <div className="flex items-center justify-between gap-4 py-3">
              <div className="text-xs text-slate-800 space-y-1">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>
                    Opening Balance: <strong className="font-mono text-slate-950">QAR {statement.openingBalance.toFixed(2)}</strong>
                  </span>
                  <span className="text-slate-400">•</span>
                  <span className="text-emerald-800">
                    Total Receipts: <strong className="font-mono">QAR {statement.totalReceipts.toFixed(2)}</strong>
                  </span>
                  <span className="text-slate-400">•</span>
                  <span className="text-rose-800">
                    Total Payments: <strong className="font-mono">QAR {statement.totalPayments.toFixed(2)}</strong>
                  </span>
                </p>
                <p className="text-[11px] text-slate-600 font-medium">
                  State of Qatar Labour &amp; Commercial Standard • Official Petty Cash Expense Register • Currency: QAR
                </p>
              </div>

              <div
                className={`border-2 px-4 py-2.5 rounded-lg text-center min-w-[195px] shrink-0 ${
                  statement.closingBalance < 0
                    ? 'border-rose-700 bg-rose-50 text-rose-900'
                    : 'border-slate-800 bg-slate-50 text-slate-950'
                }`}
              >
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-sky-900">
                  Petty Cash Balance
                </p>
                <p className={`text-xl font-black font-mono mt-0.5 ${statement.closingBalance < 0 ? 'text-rose-700' : 'text-slate-950'}`}>
                  QAR {statement.closingBalance.toFixed(2)}
                </p>
                <p className="text-[9px] font-semibold text-slate-600">(AS PER ENTRY)</p>
              </div>
            </div>

            {/* Fixed-Width Paper Statement Ledger Table (Zero Overlap Guaranteed) */}
            <table className="w-full border-collapse border border-slate-800 text-xs table-fixed">
              <thead>
                <tr className="font-bold border-b border-slate-800">
                  <th className="border border-slate-800 px-2 py-2.5 text-center w-[84px]">Date</th>
                  <th className="border border-slate-800 px-2 py-2.5 text-center w-[112px]">HOA</th>
                  <th className="border border-slate-800 px-2.5 py-2.5 text-left w-[258px]">Particulars</th>
                  <th className="border border-slate-800 px-2 py-2.5 text-right w-[88px]">Receipt</th>
                  <th className="border border-slate-800 px-2 py-2.5 text-right w-[88px]">Payment</th>
                  <th className="border border-slate-800 px-2 py-2.5 text-right w-[108px]">
                    <div className="flex flex-col items-end leading-tight">
                      <span className="font-bold">Balance</span>
                      <span className="text-[9px] font-normal">(As Per Entry)</span>
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="border border-slate-800 p-6 text-center text-slate-500 italic">
                      No transactions recorded for this statement period.
                    </td>
                  </tr>
                ) : (
                  rows.map((tx, idx) => {
                    const isOpening = (tx.hoa === 'Opening' || /opening balance/i.test(tx.particulars)) && idx === 0;
                    return (
                      <tr key={tx.id || idx} className="border-b border-slate-800">
                        <td className="border border-slate-800 px-2 py-2 text-center font-mono whitespace-nowrap align-top">
                          {tx.date || '-'}
                        </td>
                        <td className="border border-slate-800 px-2 py-2 text-center font-semibold align-top break-words whitespace-normal">
                          {typeof tx.hoa === 'string' ? tx.hoa || '-' : tx.hoa ? String(tx.hoa) : '-'}
                        </td>
                        <td className="border border-slate-800 px-2.5 py-2 align-top whitespace-normal">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 leading-relaxed break-words">
                              {renderParticulars(tx.particulars, isOpening)}
                            </div>
                            {tx.voucherNo && (
                              <span className="text-[10px] font-mono bg-slate-100 text-slate-800 px-1.5 py-0.5 rounded border border-slate-300 shrink-0 whitespace-nowrap">
                                {typeof tx.voucherNo === 'string' ? tx.voucherNo : String(tx.voucherNo)}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="border border-slate-800 px-2 py-2 text-right font-mono font-bold text-emerald-800 whitespace-nowrap align-top">
                          {formatAmount(tx.receiptAmount)}
                        </td>
                        <td className="border border-slate-800 px-2 py-2 text-right font-mono font-bold text-rose-800 whitespace-nowrap align-top">
                          {formatAmount(tx.paymentAmount)}
                        </td>
                        <td className="border border-slate-800 px-2 py-2 text-right font-mono font-bold whitespace-nowrap align-top">
                          <span className="text-[10px] font-normal text-slate-500 mr-1">QAR</span>
                          {tx.balance !== undefined ? formatAmount(tx.balance) || '0.00' : '-'}
                        </td>
                      </tr>
                    );
                  })
                )}

                {Array.from({ length: Math.max(0, 8 - rows.length) }).map((_, index) => (
                  <tr key={`preview-blank-${index}`} className="border-b border-slate-800 h-7 text-transparent select-none">
                    <td className="border border-slate-800">&nbsp;</td>
                    <td className="border border-slate-800">&nbsp;</td>
                    <td className="border border-slate-800">&nbsp;</td>
                    <td className="border border-slate-800">&nbsp;</td>
                    <td className="border border-slate-800">&nbsp;</td>
                    <td className="border border-slate-800">&nbsp;</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold border-t-2 border-slate-800 bg-slate-100">
                  <td colSpan={3} className="border border-slate-800 px-3 py-2.5 text-right uppercase tracking-wider text-xs">
                    Totals (QAR):
                  </td>
                  <td className="border border-slate-800 px-2 py-2.5 text-right font-mono font-bold text-emerald-800 whitespace-nowrap">
                    {statement.totalReceipts.toFixed(2)}
                  </td>
                  <td className="border border-slate-800 px-2 py-2.5 text-right font-mono font-bold text-rose-800 whitespace-nowrap">
                    {statement.totalPayments.toFixed(2)}
                  </td>
                  <td className="border border-slate-800 px-2 py-2.5 text-right font-mono font-black whitespace-nowrap">
                    {statement.closingBalance.toFixed(2)}
                  </td>
                </tr>
              </tfoot>
            </table>

            {/* Official 3-Column Signatures */}
            <div className="mt-10 pt-5 border-t border-slate-300 grid grid-cols-3 gap-6">
              <div>
                <p className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                  Prepared By (Custodian)
                </p>
                <div className="h-10 flex items-end">
                  <div className="w-40 border-b border-slate-700" />
                </div>
                <p className="text-xs font-bold text-slate-900 mt-1.5">
                  {statement.preparedBy || 'Authorized Signatory'}
                </p>
                <p className="text-[10px] text-slate-600 font-semibold">
                  {statement.preparedByDesignation || 'HR Manager'} • {statement.department || 'Human Resources'}
                </p>
              </div>

              <div>
                <p className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                  Reviewed / Approved By (GM)
                </p>
                <div className="h-10 flex items-end">
                  <div className="w-40 border-b border-slate-700" />
                </div>
                <p className="text-xs font-bold text-slate-900 mt-1.5">
                  {statement.gmApprovedBy || statement.approvedBy || 'General Manager'}
                </p>
                <p className="text-[10px] text-slate-600 font-medium">
                  {statement.approverDesignation || 'GM Operations'}
                  {statement.gmApprovedAt ? ` • Approved ${new Date(statement.gmApprovedAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Qatar' })}` : ''}
                </p>
              </div>

              <div>
                <p className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                  Verified &amp; Reconciled By (Finance)
                </p>
                <div className="h-10 flex items-end">
                  <div className="w-40 border-b border-slate-700" />
                </div>
                <p className="text-xs font-bold text-slate-900 mt-1.5">
                  {statement.financeApprovedBy || (statement.status === 'Closed' ? 'Accounts & Finance' : 'Pending Verification')}
                </p>
                <p className="text-[10px] text-slate-600 font-medium">
                  Finance &amp; Accounts Division
                  {statement.financeApprovedAt ? ` • Audited ${new Date(statement.financeApprovedAt).toLocaleDateString('en-GB', { timeZone: 'Asia/Qatar' })}` : ''}
                </p>
              </div>
            </div>

            {/* Paper Document Footer */}
            <div className="mt-6 pt-3 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-500">
              <span>{compDisplayName} • Doha, Qatar</span>
              <span>Doc Ref: ATC-HR-PC-{statement.year}-{String(statement.month).padStart(2, '0')}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
