import React, { useState, useMemo, useEffect } from 'react';
import { LeaveSalarySettlement } from '../types';
import { useHR } from '../context/HRContext';
import { 
  X, 
  Printer, 
  Download, 
  CheckCircle2, 
  Calendar, 
  History, 
  FileText, 
  Clock, 
  DollarSign, 
  ChevronRight, 
  ExternalLink, 
  ShieldCheck, 
  AlertCircle, 
  Building2, 
  User, 
  CreditCard, 
  Layers,
  Lock
} from 'lucide-react';
import { downloadVoucherPdf, exportEmployeeSettlementHistoryPdf } from '../utils/leaveSalaryPdfGenerator';
import { CompanyLogo, COMPANY_LOGO_URL } from './CompanyLogo';
import { numberToQARWords } from '../utils/payslipGenerator';
import { PdfDownloadIcon } from './FileDownloadIcons';
import { getEmployeeCategory } from '../utils/categoryUtils';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

interface Props {
  settlement?: LeaveSalarySettlement | null;
  initialSettlement?: LeaveSalarySettlement | null;
  onClose: () => void;
  isOpen?: boolean;
  initialTab?: 'voucher' | 'history';
  preselectedEmployeeId?: string;
  preselectedLeaveRequestId?: string;
  defaultToBackdated?: boolean;
}

export const LeaveSalaryVoucherModal: React.FC<Props> = ({ 
  settlement: propSettlement, 
  initialSettlement,
  onClose,
  isOpen = true,
  initialTab = 'voucher',
  preselectedEmployeeId,
  preselectedLeaveRequestId,
  defaultToBackdated
}) => {
  const settlement = propSettlement || initialSettlement || null;
  const { company, leaveSalarySettlements, employees, getModuleStageApprover, canViewSalary, currentRole, currentUser } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);
  if (!isOpen) return null;
  const [selectedSettlement, setSelectedSettlement] = useState<LeaveSalarySettlement | null>(settlement);
  const [activeTab, setActiveTab] = useState<'voucher' | 'history'>(initialTab);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingHistoryPdf, setIsExportingHistoryPdf] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [printFeedback, setPrintFeedback] = useState<{ type: 'info' | 'success' | 'warning'; message: string } | null>(null);

  // Sync selected settlement when prop changes
  useEffect(() => {
    setSelectedSettlement(settlement);
    setActiveTab(initialTab);
  }, [settlement, initialTab]);

  const activeVoucher = selectedSettlement || settlement;

  const configuredGmApprover = getModuleStageApprover?.('leaveSalarySettlement', 'gmApproval');
  const configuredGmName = configuredGmApprover?.name || 'General Manager';
  const configuredPrepApprover = getModuleStageApprover?.('leaveSalarySettlement', 'payrollPreparation');
  const configuredPrepName = configuredPrepApprover?.name || 'Payroll Officer';

  // Retrieve employee info and all settlements (Previous History + Current) for this employee
  const employee = useMemo(() => {
    if (!activeVoucher) return undefined;
    return employees.find(e => e.id === activeVoucher.employeeId || e.empNo === activeVoucher.empNo);
  }, [employees, activeVoucher]);

  const employeeSettlements = useMemo(() => {
    if (!activeVoucher) return [];
    return leaveSalarySettlements
      .filter(s => s.employeeId === activeVoucher.employeeId || s.empNo === activeVoucher.empNo)
      .sort((a, b) => new Date(b.settlementDate).getTime() - new Date(a.settlementDate).getTime());
  }, [leaveSalarySettlements, activeVoucher]);

  // Previous Leave Settled History (all prior settlements excluding this active one)
  const previousSettlements = useMemo(() => {
    if (!activeVoucher) return [];
    return employeeSettlements.filter(s => s.id !== activeVoucher.id);
  }, [employeeSettlements, activeVoucher]);

  // Category matching Employee Directory standard
  const employeeCategory = useMemo(() => {
    if (!employee) {
      return (activeVoucher as any)?.category || getEmployeeCategory({
        designation: activeVoucher?.designation,
        department: activeVoucher?.department,
        basicSalary: activeVoucher?.monthlySalaryAmount
      });
    }
    return employee.category || getEmployeeCategory(employee);
  }, [employee, activeVoucher]);

  // Location matching Employee Directory standard (workLocation)
  const employeeLocation = useMemo(() => {
    return employee?.workLocation || employee?.project || employee?.department || activeVoucher?.department || 'DOHA';
  }, [employee, activeVoucher]);

  // Clean Approved By name (dynamically resolved from settlement or workflow settings)
  const approvedByName = useMemo(() => {
    const raw = activeVoucher?.approvedBy || configuredGmName;
    return raw.replace(/\s*\([^)]*\)/g, '').trim() || configuredGmName;
  }, [activeVoucher?.approvedBy, configuredGmName]);

  // Prepared By name (dynamically resolved from settlement or workflow settings)
  const preparedByName = useMemo(() => {
    const raw = activeVoucher?.preparedBy;
    if (!raw) {
      return configuredPrepName;
    }
    return raw;
  }, [activeVoucher?.preparedBy, configuredPrepName]);

  const previousHistoricalCount = useMemo(() => {
    return employeeSettlements.filter(s => s.isHistoricalBackdated).length;
  }, [employeeSettlements]);

  const currentCount = useMemo(() => {
    return employeeSettlements.length - previousHistoricalCount;
  }, [employeeSettlements, previousHistoricalCount]);

  if (!activeVoucher) return null;

  if (!canViewFinancial) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
        <div className="bg-slate-900 border border-amber-500/30 w-full max-w-md rounded-2xl p-6 text-center space-y-4 shadow-2xl">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-100">Confidential Financial Information</h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Leave salary vouchers and disbursement statements are strictly restricted to HR / HR Manager, General Manager, Super Admin, and Management.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-bold transition"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  const handlePrint = async () => {
    if (!activeVoucher) return;
    if (activeTab !== 'voucher') {
      setActiveTab('voucher');
    }
    setIsPrinting(true);
    setPrintFeedback({ type: 'info', message: 'Preparing voucher print report...' });

    // Allow DOM to settle
    await new Promise(r => setTimeout(r, 150));

    let printSuccess = false;

    // Method 1: Try printing via dedicated styled hidden iframe containing only the voucher
    try {
      const voucherElem = document.getElementById('leave-settlement-voucher-printable');
      if (voucherElem) {
        const iframe = document.createElement('iframe');
        iframe.style.position = 'fixed';
        iframe.style.right = '0';
        iframe.style.bottom = '0';
        iframe.style.width = '0';
        iframe.style.height = '0';
        iframe.style.border = '0';
        document.body.appendChild(iframe);

        const iframeDoc = iframe.contentWindow?.document || iframe.contentDocument;
        if (iframeDoc) {
          iframeDoc.open();
          iframeDoc.write(`
            <!DOCTYPE html>
            <html>
            <head>
              <title>Leave Settlement Voucher - ${activeVoucher.voucherNumber}</title>
              <style>
                @page { size: A4 portrait; margin: 8mm; }
                * { box-sizing: border-box; }
                body {
                  font-family: Arial, "Helvetica Neue", Helvetica, sans-serif;
                  background: #ffffff;
                  color: #0f172a;
                  margin: 0;
                  padding: 8px;
                  font-size: 11px;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
                table { border-collapse: collapse; width: 100%; }
                th, td { border: 1px solid #cbd5e1; }
              </style>
              ${Array.from(document.querySelectorAll('style, link[rel="stylesheet"]')).map(el => el.outerHTML).join('\n')}
            </head>
            <body style="background: #ffffff; padding: 12px;">
              ${voucherElem.outerHTML}
            </body>
            </html>
          `);
          iframeDoc.close();

          await new Promise(r => setTimeout(r, 400));
          try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
            printSuccess = true;
            setPrintFeedback({ type: 'success', message: 'Print dialog opened successfully!' });
          } catch (iframePrintErr) {
            console.warn('Iframe print blocked by sandbox allow-modals restriction:', iframePrintErr);
          } finally {
            setTimeout(() => {
              if (document.body.contains(iframe)) document.body.removeChild(iframe);
            }, 4000);
          }
        }
      }
    } catch (err) {
      console.warn('Iframe print preparation error:', err);
    }

    // Method 2: Direct window.print() if iframe print was blocked
    if (!printSuccess) {
      try {
        window.print();
        printSuccess = true;
        setPrintFeedback({ type: 'success', message: 'Print dialog opened!' });
      } catch (windowPrintErr) {
        console.warn('Direct window.print() blocked by environment:', windowPrintErr);
      }
    }

    // Method 3: If browser sandbox or popup blocker prevented modal print dialog,
    // automatically generate and download the high-resolution vector PDF so the user gets their file!
    if (!printSuccess) {
      setPrintFeedback({
        type: 'info',
        message: 'Browser sandbox blocked popup print dialog. Generating and downloading printable PDF voucher...'
      });
      try {
        await downloadVoucherPdf('leave-settlement-voucher-printable', activeVoucher, company, employee, previousSettlements);
        setPrintFeedback({
          type: 'success',
          message: 'Printable PDF Voucher downloaded! You can open and print it directly.'
        });
      } catch (pdfErr) {
        console.error('PDF fallback generation failed:', pdfErr);
        setPrintFeedback({
          type: 'warning',
          message: 'Please use the Download PDF button above to save and print your voucher.'
        });
      }
    }

    setIsPrinting(false);
    setTimeout(() => {
      setPrintFeedback(null);
    }, 6000);
  };

  const handleDownloadPdf = async () => {
    if (!activeVoucher) return;
    setIsExportingPdf(true);
    try {
      await downloadVoucherPdf('leave-settlement-voucher-printable', activeVoucher, company, employee, previousSettlements);
    } catch (err) {
      console.error('Error downloading voucher PDF:', err);
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleDownloadHistoryPdf = () => {
    if (!activeVoucher) return;
    setIsExportingHistoryPdf(true);
    try {
      exportEmployeeSettlementHistoryPdf(employee, employeeSettlements, company);
    } catch (err) {
      console.error('Error exporting settlement history PDF:', err);
    } finally {
      setIsExportingHistoryPdf(false);
    }
  };

  return (
    <div className="leave-voucher-modal-overlay fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto print:p-0 print:bg-white print:static print:overflow-visible">
      
      {/* PRINT-SPECIFIC CSS INJECTION */}
      <style id="leave-voucher-modal-print-style">{`
        @media print {
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            color: #0f172a !important;
            height: auto !important;
            min-height: 100% !important;
            overflow: visible !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          
          /* Hide everything on the page */
          body * {
            visibility: hidden !important;
          }

          /* Make ONLY the voucher printable element and its children visible */
          #leave-settlement-voucher-printable,
          #leave-settlement-voucher-printable * {
            visibility: visible !important;
          }

          #leave-settlement-voucher-printable {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 6mm 8mm !important;
            border: 1px solid #334155 !important;
            box-shadow: none !important;
            background: #ffffff !important;
            color: #0f172a !important;
            overflow: visible !important;
            box-sizing: border-box !important;
            page-break-inside: avoid !important;
          }

          .print-hide, .no-print {
            display: none !important;
            visibility: hidden !important;
          }
        }
      `}</style>

      <div className="bg-slate-900 border border-slate-700/80 w-full max-w-4xl rounded-2xl shadow-2xl overflow-hidden my-4 max-h-[94vh] flex flex-col print:border-none print:shadow-none print:max-w-none print:max-h-none print:my-0 print:rounded-none">
        
        {/* TOP TOOLBAR - EXACT CORPORATE BLUE THEMED AS IN PAYROLL REPORT */}
        <div className="bg-gradient-to-r from-blue-950 via-slate-900 to-blue-900/80 px-5 sm:px-6 py-4 border-b border-blue-800/60 flex flex-wrap items-center justify-between gap-3 shrink-0 print-hide">
          
          {/* Left Title & Status Badges with Company Logo */}
          <div className="flex items-center space-x-3.5">
            <div className="w-10 h-10 rounded-full overflow-hidden bg-white border border-blue-400/40 p-0.5 shrink-0 flex items-center justify-center shadow-md">
              <img
                src={company?.logo || COMPANY_LOGO_URL}
                alt={`${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} Logo`}
                className="w-full h-full object-contain"
                crossOrigin="anonymous"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                }}
              />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-white tracking-wide">
                  Leave Settlement Voucher
                </h3>
                {activeVoucher.isHistoricalBackdated ? (
                  <span className="bg-amber-950/60 text-amber-300 border border-amber-500/40 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1 font-mono">
                    <History className="w-3 h-3" />
                    <span>PREVIOUS HISTORY RECORD</span>
                  </span>
                ) : (
                  <span className="bg-blue-500/20 text-blue-300 border border-blue-500/30 text-[10px] font-bold px-2.5 py-0.5 rounded-full flex items-center gap-1 font-mono">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>CURRENT SETTLEMENT</span>
                  </span>
                )}
                <span className="text-xs font-mono font-bold text-blue-200 bg-blue-950 px-2 py-0.5 rounded border border-blue-700/60">
                  {activeVoucher.voucherNumber}
                </span>
              </div>
              <p className="text-xs text-blue-200/70 mt-0.5">
                Beneficiary: <strong className="text-white">{activeVoucher.employeeName}</strong> (#{activeVoucher.empNo}) • Settled on {activeVoucher.settlementDate}
              </p>
            </div>
          </div>

          {/* Right Action Buttons */}
          <div className="flex items-center space-x-2">
            
            {/* Download PDF Button */}
            <button
              onClick={handleDownloadPdf}
              disabled={isExportingPdf || isPrinting}
              className="group px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow-lg shadow-rose-600/20 disabled:opacity-50"
              title="Download official voucher as A4 PDF document"
            >
              <PdfDownloadIcon size={18} className={isExportingPdf ? 'animate-bounce' : ''} />
              <span>{isExportingPdf ? 'Generating PDF...' : 'Download PDF'}</span>
            </button>

            {/* Print / Save to PDF Button */}
            <button
              onClick={handlePrint}
              disabled={isPrinting || isExportingPdf}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow disabled:opacity-50"
              title="Print official voucher or save as PDF"
            >
              <Printer className={`w-4 h-4 text-blue-400 ${isPrinting ? 'animate-spin' : ''}`} />
              <span>{isPrinting ? 'Preparing Print...' : 'Print Report'}</span>
            </button>

            {/* Close Button */}
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition ml-1"
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* PRINT / ACTION NOTIFICATION BANNER */}
        {printFeedback && (
          <div className={`px-6 py-2.5 text-xs font-semibold flex items-center justify-between border-b transition-all ${
            printFeedback.type === 'success' ? 'bg-emerald-950/90 border-emerald-800/80 text-emerald-300' :
            printFeedback.type === 'warning' ? 'bg-amber-950/90 border-amber-800/80 text-amber-300' :
            'bg-blue-950/90 border-blue-800/80 text-blue-200'
          }`}>
            <div className="flex items-center space-x-2">
              <CheckCircle2 className={`w-4 h-4 shrink-0 ${
                printFeedback.type === 'success' ? 'text-emerald-400' :
                printFeedback.type === 'warning' ? 'text-amber-400' :
                'text-blue-400'
              }`} />
              <span>{printFeedback.message}</span>
            </div>
            <button 
              onClick={() => setPrintFeedback(null)} 
              className="text-slate-400 hover:text-white ml-3 p-1 rounded hover:bg-slate-800/50"
              title="Dismiss"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* SUMMARY METRIC STRIP - MATCHING PAYROLL REPORT */}
        <div className="bg-blue-950/40 border-b border-blue-900/50 px-6 py-2.5 flex items-center justify-between flex-wrap gap-3 text-xs shrink-0 print-hide">
          <div className="flex items-center space-x-4 flex-wrap gap-2 text-slate-300">
            <div className="flex items-center space-x-1.5">
              <User className="w-4 h-4 text-amber-400" />
              <span>Employee: <strong className="text-white">{activeVoucher.employeeName}</strong></span>
            </div>
            <div className="flex items-center space-x-1.5">
              <Calendar className="w-4 h-4 text-blue-400" />
              <span>Accrued: <strong className="text-white">{activeVoucher.totalAccruedDays} d</strong></span>
            </div>
            <div className="flex items-center space-x-1.5">
              <Clock className="w-4 h-4 text-cyan-400" />
              <span>Settled: <strong className="text-white">{activeVoucher.settledDays} d</strong></span>
            </div>
            <div className="flex items-center space-x-1.5 bg-emerald-950/60 border border-emerald-500/30 px-2.5 py-1 rounded-lg">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>Net Payout: <strong className="text-emerald-300 font-mono text-xs">QAR {activeVoucher.netPayableQAR.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></span>
            </div>
          </div>

          <div className="flex items-center space-x-2 text-[11px] text-slate-400">
            <span className="bg-blue-900/60 border border-blue-700/60 px-2 py-0.5 rounded text-blue-200 font-semibold font-mono">
              Art. 79 Statutory
            </span>
            <span className="text-slate-400">• WPS SIF Compliant</span>
          </div>
        </div>

        {/* TABS & VOUCHER SELECTOR BAR - HIDDEN DURING PRINT */}
        <div className="bg-slate-950/70 border-b border-slate-800 px-6 py-2 flex flex-wrap items-center justify-between gap-2 print-hide">
          
          {/* Main Tabs */}
          <div className="flex items-center space-x-1 bg-slate-900 p-1 rounded-xl border border-slate-800 text-xs">
            <button
              onClick={() => setActiveTab('voucher')}
              className={`px-3 py-1 rounded-lg font-bold transition flex items-center space-x-1.5 ${
                activeTab === 'voucher'
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Voucher Document (A4)</span>
            </button>

            <button
              onClick={() => setActiveTab('history')}
              className={`px-3 py-1 rounded-lg font-bold transition flex items-center space-x-1.5 ${
                activeTab === 'history'
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Settlement History ({employeeSettlements.length})</span>
            </button>
          </div>

          {/* Quick Voucher Switcher for this Employee (Previous vs Current) */}
          {employeeSettlements.length > 1 && (
            <div className="flex items-center space-x-2 text-xs">
              <span className="text-slate-400 text-[11px] hidden sm:inline">Switch Record:</span>
              <select
                value={activeVoucher?.id || ''}
                onChange={(e) => {
                  const found = employeeSettlements.find(s => s.id === e.target.value);
                  if (found) setSelectedSettlement(found);
                }}
                className="bg-slate-900 border border-slate-700 text-slate-200 rounded-lg px-2.5 py-1 text-xs focus:ring-1 focus:ring-blue-500 outline-none font-mono"
              >
                {employeeSettlements.map(st => (
                  <option key={st.id} value={st.id}>
                    {st.isHistoricalBackdated ? '[PREV HISTORY]' : '[CURRENT]'} {st.settlementDate} • {st.voucherNumber} ({st.settledDays}d - QAR {st.netPayableQAR.toFixed(0)})
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* MODAL BODY CONTAINER */}
        <div className="overflow-y-auto flex-1 p-4 sm:p-6 bg-slate-950/40 print:p-0 print:bg-white print:overflow-visible">
          
          {/* ============================================================ */}
          {/* TAB 1: FORMAL VOUCHER DOCUMENT (PRINTABLE CONTAINER)        */}
          {/* ============================================================ */}
          {activeTab === 'voucher' && (
            <div className="max-w-3xl mx-auto">
              
              {/* Previous History Banner Notification in Web View */}
              {activeVoucher.isHistoricalBackdated ? (
                <div className="mb-4 bg-amber-950/40 border border-amber-500/40 rounded-xl p-3 flex items-start space-x-3 text-amber-200 print-hide">
                  <History className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="text-xs">
                    <span className="font-bold text-amber-300">Viewing Historical Settlement Record: </span>
                    This voucher documents an earlier date settlement finalized on <strong className="underline">{activeVoucher.settlementDate}</strong>.
                    It is archived in the Qatar Labour Law Article 79 audit ledger and deducted from the employee's leave balance.
                  </div>
                </div>
              ) : (
                <div className="mb-4 bg-blue-950/30 border border-blue-500/30 rounded-xl p-3 flex items-start space-x-3 text-blue-200 print-hide">
                  <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                  <div className="text-xs">
                    <span className="font-bold text-blue-300">Active Current Settlement: </span>
                    Statutory Leave Salary computed on <strong className="text-amber-300">Basic Wages</strong> (Basic Salary ÷ 30 days × Leave Days) per Article 79 regulations.
                  </div>
                </div>
              )}

              {/* DOCUMENT CONTAINER - PAYSLIP FORMAT STYLE */}
              <div 
                id="leave-settlement-voucher-printable"
                className="bg-white text-black p-5 sm:p-7 rounded-lg border-2 border-black font-sans space-y-2.5 shadow-lg print:p-0 print:border-2 print:border-black print:shadow-none max-w-3xl mx-auto"
              >
                {/* Header (Leave Settlement Voucher as Main Heading in Bold) */}
                <div className="flex items-center justify-between pb-1">
                  <div className="w-[18%] flex justify-start items-center">
                    <img
                      src={COMPANY_LOGO_URL}
                      alt={company?.name || 'Company Logo'}
                      className="h-16 w-16 sm:h-18 sm:w-18 object-contain shrink-0"
                      style={{ 
                        height: '66px', 
                        width: '66px', 
                        objectFit: 'contain'
                      }}
                      crossOrigin="anonymous"
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                  </div>
                  <div className="w-[82%] text-center">
                    <h1 className="text-xl sm:text-2xl font-black text-black uppercase tracking-wide">
                      LEAVE SETTLEMENT VOUCHER
                    </h1>
                    <h2 className="text-sm sm:text-base font-bold text-sky-700 leading-tight uppercase tracking-tight mt-0.5">
                      {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}
                    </h2>
                    <p className="text-[10px] sm:text-[11px] text-black font-medium mt-0.5">
                      CR NUMBER: {company?.crNumber || ''}, {company?.address || ''}
                    </p>
                    <div className="flex justify-center items-center gap-3 text-[11px] text-black font-bold mt-1">
                      <span className="border border-black bg-slate-100 px-2.5 py-0.5 rounded">
                        Voucher Ref: {activeVoucher.voucherNumber}
                      </span>
                      <span className="border border-black bg-slate-100 px-2.5 py-0.5 rounded">
                        Date: {activeVoucher.settlementDate}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="border-t border-black my-1" />

                {/* Employee Information Table (2 Columns, Exact Payslip Format) */}
                <div className="grid grid-cols-2 gap-x-4 text-[11px] text-black leading-snug py-1">
                  <div className="space-y-1">
                    <div className="flex">
                      <span className="w-24 shrink-0 font-normal">Emp ID</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">{activeVoucher.empNo}</span>
                    </div>
                    <div className="flex">
                      <span className="w-24 shrink-0 font-normal">Location</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">{employeeLocation}</span>
                    </div>
                    <div className="flex">
                      <span className="w-24 shrink-0 font-normal">Designation</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">{activeVoucher.designation || employee?.designation || 'Staff'}</span>
                    </div>
                    <div className="flex">
                      <span className="w-24 shrink-0 font-normal">Bank Name</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">
                        {activeVoucher.bankName || employee?.bankName || 'QNB'}
                        {activeVoucher.iban ? ` - ${activeVoucher.iban}` : (employee?.iban ? ` - ${employee.iban}` : '')}
                      </span>
                    </div>
                    <div className="flex">
                      <span className="w-24 shrink-0 font-normal">Basic Salary</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">{activeVoucher.monthlySalaryAmount.toFixed(2)} ({activeVoucher.salaryBasis})</span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex">
                      <span className="w-32 shrink-0 font-normal">Employee Name</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold uppercase truncate">{activeVoucher.employeeName}</span>
                    </div>
                    <div className="flex">
                      <span className="w-32 shrink-0 font-normal">Employee Category</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">{employeeCategory}</span>
                    </div>
                    <div className="flex">
                      <span className="w-32 shrink-0 font-normal">Passport No./QID</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">{activeVoucher.qid || employee?.qid || (employee as any)?.passportNo || 'N/A'}</span>
                    </div>
                    <div className="flex">
                      <span className="w-32 shrink-0 font-normal">Date of Join</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">{activeVoucher.doj || employee?.doj || 'N/A'}</span>
                    </div>
                    <div className="flex">
                      <span className="w-32 shrink-0 font-normal">Daily Rate</span>
                      <span className="w-3 font-bold">:</span>
                      <span className="font-bold">QAR {activeVoucher.dailyRate.toFixed(2)} / day</span>
                    </div>
                  </div>
                </div>

                {/* Matrix Bar Table (Leave Days & Service Matrix) */}
                <div className="border border-black overflow-hidden mt-1">
                  <table className="w-full text-center text-[10px] border-collapse">
                    <thead>
                      <tr className="border-b border-black font-bold bg-white text-black">
                        <th className="border-r border-black p-1 font-bold">Total Accrued</th>
                        <th className="border-r border-black p-1 font-bold">Balance Before</th>
                        <th className="border-r border-black p-1 font-bold">Days Settled</th>
                        <th className="border-r border-black p-1 font-bold">Balance Remaining</th>
                        <th className="border-r border-black p-1 font-bold">Daily Wage (QAR)</th>
                        <th className="p-1 font-bold">Approved Vacation Period</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="font-semibold text-black">
                        <td className="border-r border-black p-1">{activeVoucher.totalAccruedDays} d</td>
                        <td className="border-r border-black p-1">{activeVoucher.balanceBeforeSettlement} d</td>
                        <td className="border-r border-black p-1 font-bold">{activeVoucher.settledDays} d</td>
                        <td className="border-r border-black p-1">{activeVoucher.balanceAfterSettlement} d</td>
                        <td className="border-r border-black p-1 font-mono">{activeVoucher.dailyRate.toFixed(2)}</td>
                        <td className="p-1 font-mono">
                          {activeVoucher.leaveStartDate && activeVoucher.leaveEndDate
                            ? `${activeVoucher.leaveStartDate} to ${activeVoucher.leaveEndDate}`
                            : 'Annual Leave Payout'}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Previous Leave Settled History Table */}
                <div className="mt-2 text-left">
                  <div className="flex items-center justify-between text-[11px] font-bold text-black mb-1">
                    <div className="flex items-center space-x-1.5">
                      <span className="uppercase tracking-wide">Previous Leave Settled History</span>
                      <span className="text-[10px] font-normal text-slate-600">
                        ({previousSettlements.length > 0 
                          ? `${previousSettlements.length} prior settlement${previousSettlements.length > 1 ? 's' : ''} on record` 
                          : 'No prior settlements'})
                      </span>
                    </div>
                    {previousSettlements.length > 0 && (
                      <span className="text-[9.5px] font-bold text-slate-800">
                        Total Prior Settled: {previousSettlements.reduce((sum, s) => sum + s.settledDays, 0)} days • QAR {previousSettlements.reduce((sum, s) => sum + s.netPayableQAR, 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </span>
                    )}
                  </div>
                  <div className="border border-black overflow-hidden">
                    {previousSettlements.length > 0 ? (
                      <table className="w-full text-[10px] border-collapse text-left">
                        <thead>
                          <tr className="border-b border-black font-bold bg-slate-100 text-black">
                            <th className="border-r border-black p-1 text-center w-[15%] font-bold">Voucher #</th>
                            <th className="border-r border-black p-1 text-center w-[13%] font-bold">Settled Date</th>
                            <th className="border-r border-black p-1 text-center w-[22%] font-bold">Leave Period</th>
                            <th className="border-r border-black p-1 text-center w-[10%] font-bold">Days</th>
                            <th className="border-r border-black p-1 text-right w-[13%] font-bold">Daily Rate</th>
                            <th className="border-r border-black p-1 text-right w-[14%] font-bold">Net Paid (QAR)</th>
                            <th className="p-1 text-center w-[13%] font-bold">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {previousSettlements.map((prev, idx) => (
                            <tr key={prev.id || idx} className="border-b last:border-b-0 border-black text-black">
                              <td className="border-r border-black p-1 text-center font-mono font-bold text-[9.5px]">
                                {prev.voucherNumber}
                              </td>
                              <td className="border-r border-black p-1 text-center font-mono">
                                {prev.settlementDate}
                              </td>
                              <td className="border-r border-black p-1 text-center truncate">
                                {prev.leaveStartDate && prev.leaveEndDate
                                  ? `${prev.leaveStartDate} to ${prev.leaveEndDate}`
                                  : 'Annual Leave Payout'}
                              </td>
                              <td className="border-r border-black p-1 text-center font-semibold">
                                {prev.settledDays} d
                              </td>
                              <td className="border-r border-black p-1 text-right font-mono">
                                {prev.dailyRate ? prev.dailyRate.toFixed(2) : '-'}
                              </td>
                              <td className="border-r border-black p-1 text-right font-bold font-mono">
                                {Math.round(prev.netPayableQAR).toFixed(2)}
                              </td>
                              <td className="p-1 text-center font-semibold text-[9px]">
                                {prev.status === 'Settled / Paid' ? '✓ Settled & Paid' : prev.status}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <div className="p-2 text-center text-[10px] text-slate-700 bg-slate-50 italic">
                        No previous leave settlement history recorded for this employee (Initial Vacation / First Article 79 Settlement Cycle).
                      </div>
                    )}
                  </div>
                </div>

                {/* Earnings & Deductions Breakdown Table */}
                {(() => {
                  const roundedLeaveSalary = Math.round(activeVoucher.leaveSalaryAmount);
                  const roundedNetPayable = Math.round(activeVoucher.netPayableQAR);
                  const roundedTicket = activeVoucher.ticketAllowanceQAR ? Math.round(activeVoucher.ticketAllowanceQAR) : 0;
                  const roundedOther = activeVoucher.otherAllowanceQAR ? Math.round(activeVoucher.otherAllowanceQAR) : 0;
                  const roundedDeduction = activeVoucher.deductionsQAR ? Math.round(activeVoucher.deductionsQAR) : 0;

                  const earnList: { label: string; amt: number }[] = [
                    {
                      label: `Annual Leave Salary (Art. 79) [${activeVoucher.settledDays}d @ ${activeVoucher.dailyRate.toFixed(2)}]`,
                      amt: roundedLeaveSalary
                    }
                  ];
                  if (roundedTicket > 0) {
                    earnList.push({ label: 'Air Flight Ticket Allowance', amt: roundedTicket });
                  }
                  if (roundedOther > 0) {
                    earnList.push({ label: 'Other Approved Allowances', amt: roundedOther });
                  }

                  const dedList: { label: string; amt: number }[] = [];
                  if (roundedDeduction > 0) {
                    dedList.push({ label: 'Loan / Salary Advance Recovery', amt: roundedDeduction });
                  }

                  const totalEarnings = earnList.reduce((sum, item) => sum + item.amt, 0);
                  const totalDeductions = dedList.reduce((sum, item) => sum + item.amt, 0);
                  const rowCount = Math.max(earnList.length, dedList.length, 4);

                  return (
                    <>
                      <div className="border border-black overflow-hidden mt-1">
                        <table className="w-full text-[11px] border-collapse">
                          <thead>
                            <tr className="border-b border-black font-bold bg-white text-black">
                              <th className="border-r border-black p-1.5 text-left w-[35%] font-bold">Earnings</th>
                              <th className="border-r border-black p-1.5 text-right w-[15%] font-bold">Amount</th>
                              <th className="border-r border-black p-1.5 text-left w-[35%] font-bold">Deductions</th>
                              <th className="p-1.5 text-right w-[15%] font-bold">Amount</th>
                            </tr>
                          </thead>
                          <tbody>
                            {Array.from({ length: rowCount }).map((_, i) => {
                              const e = earnList[i];
                              const d = dedList[i];
                              return (
                                <tr key={i} className="text-black">
                                  <td className="border-r border-black px-1.5 py-0.5">{e ? e.label : ''}</td>
                                  <td className="border-r border-black px-1.5 py-0.5 text-right font-medium">{e ? e.amt.toFixed(2) : ''}</td>
                                  <td className="border-r border-black px-1.5 py-0.5">{d ? d.label : ''}</td>
                                  <td className="px-1.5 py-0.5 text-right font-medium">{d ? d.amt.toFixed(2) : ''}</td>
                                </tr>
                              );
                            })}
                            <tr className="border-t border-black font-bold bg-white text-black">
                              <td className="border-r border-black p-1.5">Total Earnings :</td>
                              <td className="border-r border-black p-1.5 text-right">{totalEarnings.toFixed(2)}</td>
                              <td className="border-r border-black p-1.5">Total Deduction :</td>
                              <td className="p-1.5 text-right">{totalDeductions.toFixed(2)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {/* Net Pay Row */}
                      <div className="border border-black overflow-hidden mt-1">
                        <table className="w-full text-[11px] border-collapse">
                          <tbody>
                            <tr className="font-bold text-black">
                              <td className="p-1.5 text-center w-[50%]">Net Pay (Rounded) :</td>
                              <td className="p-1.5 text-right w-[50%] pr-3 text-sm">{roundedNetPayable.toFixed(2)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {/* Qatari Riyal Words */}
                      <div className="border border-black overflow-hidden mt-1">
                        <table className="w-full text-[10.5px] border-collapse">
                          <tbody>
                            <tr>
                              <td className="p-1.5 font-bold text-black w-24 shrink-0">Qatari Riyal :</td>
                              <td className="p-1.5 text-black font-medium">{numberToQARWords(roundedNetPayable)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {/* Payment Details */}
                      <div className="mt-2 text-left">
                        <div className="text-[11px] font-bold text-black mb-1">Payment Details :</div>
                        <div className="border border-black overflow-hidden">
                          <table className="w-full text-[10.5px] border-collapse">
                            <thead>
                              <tr className="border-b border-black font-bold bg-white text-black">
                                <th className="border-r border-black p-1 text-left w-[25%]">Mode of Payment</th>
                                <th className="border-r border-black p-1 text-center w-[50%]">Employee Bank</th>
                                <th className="p-1 text-right w-[25%]">Amount (QAR)</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr className="text-black">
                                <td className="border-r border-black p-1 font-medium">{activeVoucher.paymentMethod}</td>
                                <td className="border-r border-black p-1 text-center font-medium">
                                  {activeVoucher.bankName || 'QNB'}{activeVoucher.iban ? ` - ${activeVoucher.iban}` : ''}
                                </td>
                                <td className="p-1 text-right font-bold">{roundedNetPayable.toFixed(2)}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </>
                  );
                })()}

                {/* Remarks / Notes if present */}
                {activeVoucher.notes && (
                  <div className="border border-black p-1.5 text-[10px] text-black mt-1">
                    <span className="font-bold">Remarks: </span>
                    <span>{activeVoucher.notes}</span>
                  </div>
                )}

                {/* 4-COLUMN OFFICIAL AUTHORIZATION & BENEFICIARY RECEIPT */}
                <div className="mt-2.5">
                  <div className="border border-black overflow-hidden">
                    <div className="grid grid-cols-4 divide-x divide-black text-center text-[10px] text-black bg-white">
                      
                      {/* Column 1: Prepared By Payroll Officer */}
                      <div className="p-2 flex flex-col justify-between h-24">
                        <div>
                          <div className="font-bold uppercase text-[9.5px]">Prepared By</div>
                          <div className="text-[8.5px] text-black font-semibold mt-0.5">
                            {preparedByName}
                          </div>
                          <div className="text-[7.5px] text-slate-600">Payroll Department</div>
                        </div>
                        <div>
                          <div className="border-b border-dotted border-black mx-1 mb-1"></div>
                          <div className="text-[7.5px] text-slate-500 italic">Signature & Date</div>
                        </div>
                      </div>

                      {/* Column 2: Reviewed By HR Manager */}
                      <div className="p-2 flex flex-col justify-between h-24">
                        <div>
                          <div className="font-bold uppercase text-[9.5px]">Reviewed By</div>
                          <div className="text-[8.5px] text-black font-semibold mt-0.5">
                            {activeVoucher.reviewedBy || 'HR Manager'}
                          </div>
                          <div className="text-[7.5px] text-slate-600">Human Resources</div>
                        </div>
                        <div>
                          <div className="border-b border-dotted border-black mx-1 mb-1"></div>
                          <div className="text-[7.5px] text-slate-500 italic">Signature & Date</div>
                        </div>
                      </div>

                      {/* Column 3: Approved By GM */}
                      <div className="p-2 flex flex-col justify-between h-24">
                        <div>
                          <div className="font-bold uppercase text-[9.5px]">Approved By</div>
                          <div className="text-[8.5px] font-bold text-black mt-0.5">
                            {approvedByName}
                          </div>
                          <div className="text-[7.5px] text-slate-700 font-semibold">General Manager</div>
                        </div>
                        <div>
                          <div className="border-b border-dotted border-black mx-1 mb-1"></div>
                          <div className="text-[7.5px] text-slate-500 italic">Signature & Stamp</div>
                        </div>
                      </div>

                      {/* Column 4: Beneficiary Receipt */}
                      <div className="p-2 flex flex-col justify-between h-24">
                        <div>
                          <div className="font-bold uppercase text-[9.5px]">Beneficiary Receipt</div>
                          <div className="text-[8.5px] text-black font-semibold mt-0.5 truncate">
                            {activeVoucher.employeeName}
                          </div>
                          <div className="text-[7.5px] text-slate-600">Received & Acknowledged</div>
                        </div>
                        <div>
                          <div className="border-b border-dotted border-black mx-1 mb-1"></div>
                          <div className="text-[7.5px] text-slate-500 italic">Signature / Thumbprint</div>
                        </div>
                      </div>

                    </div>
                  </div>
                </div>

                {/* Statutory Disclaimer Footer */}
                <div className="text-[9px] font-bold text-center text-black pt-1.5">
                  **Qatar Labour Law (Law No. 14 of 2004, Art. 79) Statutory Leave Settlement Voucher • {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}**
                </div>

              </div>
            </div>
          )}

          {/* ============================================================ */}
          {/* TAB 2: EMPLOYEE SETTLEMENT HISTORY (PREVIOUS & CURRENT)     */}
          {/* ============================================================ */}
          {activeTab === 'history' && (
            <div className="max-w-3xl mx-auto space-y-4">
              
              {/* Summary Header Card */}
              <div className="bg-slate-900 border border-slate-800 p-4 rounded-2xl flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-100 flex items-center gap-2">
                    <History className="w-4 h-4 text-blue-400" />
                    <span>Leave Settlement History for {activeVoucher.employeeName}</span>
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Complete chronological ledger of all previous historical records and current payouts for EMP #{activeVoucher.empNo}.
                  </p>
                </div>

                <button
                  onClick={handleDownloadHistoryPdf}
                  disabled={isExportingHistoryPdf}
                  className="group px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition flex items-center space-x-2 shadow-lg shadow-rose-600/20 disabled:opacity-50"
                  title="Download complete employee settlement history as a PDF statement"
                >
                  <PdfDownloadIcon size={18} className={isExportingHistoryPdf ? 'animate-bounce' : ''} />
                  <span>{isExportingHistoryPdf ? 'Generating PDF...' : 'Download History Statement (PDF)'}</span>
                </button>
              </div>

              {/* Stat Tiles */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-slate-900 border border-slate-800 p-3 rounded-xl text-center">
                  <span className="text-[10px] text-slate-400 block uppercase font-medium">Total Settlements</span>
                  <span className="text-lg font-black text-white font-mono mt-0.5 block">
                    {employeeSettlements.length}
                  </span>
                  <span className="text-[9px] text-slate-500">
                    {previousHistoricalCount} History • {currentCount} Current
                  </span>
                </div>

                <div className="bg-slate-900 border border-slate-800 p-3 rounded-xl text-center">
                  <span className="text-[10px] text-slate-400 block uppercase font-medium">Total Settled Days</span>
                  <span className="text-lg font-black text-blue-300 font-mono mt-0.5 block">
                    {employeeSettlements.reduce((sum, s) => sum + (s.settledDays || 0), 0)} d
                  </span>
                  <span className="text-[9px] text-blue-400/70">Cumulative encashed</span>
                </div>

                <div className="bg-slate-900 border border-slate-800 p-3 rounded-xl text-center">
                  <span className="text-[10px] text-slate-400 block uppercase font-medium">Total Paid (QAR)</span>
                  <span className="text-lg font-black text-emerald-400 font-mono mt-0.5 block">
                    QAR {employeeSettlements.reduce((sum, s) => sum + (s.netPayableQAR || 0), 0).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}
                  </span>
                  <span className="text-[9px] text-emerald-400/70">Net disbursed</span>
                </div>

                <div className="bg-slate-900 border border-slate-800 p-3 rounded-xl text-center">
                  <span className="text-[10px] text-slate-400 block uppercase font-medium">Latest Balance</span>
                  <span className="text-lg font-black text-cyan-300 font-mono mt-0.5 block">
                    {employeeSettlements[0]?.balanceAfterSettlement ?? 0} d
                  </span>
                  <span className="text-[9px] text-cyan-400/70">Available leave days</span>
                </div>
              </div>

              {/* Settlement History List */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                <div className="p-3.5 bg-slate-950/60 border-b border-slate-800 flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-200">
                    Settlement Ledgers ({employeeSettlements.length} Vouchers)
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Click any voucher to view, print or export PDF
                  </span>
                </div>

                <div className="divide-y divide-slate-800/80">
                  {employeeSettlements.map((st) => {
                    const isSelected = activeVoucher.id === st.id;
                    return (
                      <div 
                        key={st.id}
                        className={`p-4 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          isSelected ? 'bg-blue-600/10 border-l-4 border-blue-500' : 'hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center space-x-2 flex-wrap">
                            <span className="font-mono font-bold text-blue-300 text-xs">
                              {st.voucherNumber}
                            </span>
                            {st.isHistoricalBackdated ? (
                              <span className="bg-amber-950/40 text-amber-300 border border-amber-500/30 text-[9px] font-bold px-1.5 py-0.2 rounded font-mono">
                                PREVIOUS HISTORY
                              </span>
                            ) : (
                              <span className="bg-blue-500/20 text-blue-300 border border-blue-500/30 text-[9px] font-bold px-1.5 py-0.2 rounded font-mono">
                                CURRENT
                              </span>
                            )}
                            <span className="text-slate-400 text-xs font-mono">
                              Date: <strong className="text-slate-200">{st.settlementDate}</strong>
                            </span>
                            {isSelected && (
                              <span className="bg-slate-800 text-blue-300 text-[9px] font-bold px-1.5 py-0.5 rounded border border-blue-500/30">
                                ACTIVE VIEW
                              </span>
                            )}
                          </div>

                          <div className="flex items-center space-x-4 text-xs text-slate-400 flex-wrap">
                            <span>
                              Settled: <strong className="text-blue-300 font-mono">{st.settledDays} days</strong>
                            </span>
                            <span>
                              Daily Rate: <strong className="text-slate-200 font-mono">QAR {st.dailyRate.toFixed(2)}</strong> ({st.salaryBasis.split(' ')[0]})
                            </span>
                            <span>
                              Remaining Balance: <strong className="text-emerald-400 font-mono">{st.balanceAfterSettlement} days</strong>
                            </span>
                          </div>

                          {st.paymentReference && (
                            <div className="text-[10px] text-slate-500 font-mono">
                              Transfer Ref: {st.paymentReference} • Bank: {st.bankName}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center space-x-3 shrink-0">
                          <div className="text-right">
                            <span className="text-sm font-black text-emerald-400 font-mono block">
                              QAR {st.netPayableQAR.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                            <span className="text-[10px] text-emerald-400 font-medium">
                              {st.status}
                            </span>
                          </div>

                          <div className="flex items-center space-x-1.5">
                            <button
                              onClick={() => {
                                setSelectedSettlement(st);
                                setActiveTab('voucher');
                              }}
                              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center space-x-1 ${
                                isSelected
                                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
                                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                              }`}
                            >
                              <Printer className="w-3 h-3" />
                              <span>View & Print</span>
                            </button>

                            <button
                              onClick={async () => {
                                try {
                                  await downloadVoucherPdf('leave-settlement-voucher-printable', st, company);
                                } catch (e) {
                                  console.error(e);
                                }
                              }}
                              className="group p-1.5 bg-slate-800 hover:bg-slate-700 text-rose-300 border border-slate-700 rounded-lg transition"
                              title="Directly download this voucher as PDF"
                            >
                              <PdfDownloadIcon size={16} />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>
          )}

        </div>

      </div>
    </div>
  );
};
