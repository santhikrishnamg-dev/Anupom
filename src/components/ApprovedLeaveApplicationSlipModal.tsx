import React, { useState } from 'react';
import { 
  X, 
  Printer, 
  Download, 
  CheckCircle2, 
  AlertCircle, 
  Calendar, 
  User, 
  Briefcase, 
  ShieldCheck, 
  Clock, 
  Plane,
  FileText,
  ExternalLink
} from 'lucide-react';
import { LeaveRequest, CompanyProfile, Employee } from '../types';
import { CompanyLogo } from './CompanyLogo';
import { downloadApprovedLeaveSlipPdf } from '../utils/approvedLeaveSlipPdfGenerator';
import { resolveLeaveApproverNames } from '../utils/workflowApproverUtils';
import { useHR } from '../context/HRContext';
import { PdfDownloadIcon } from './FileDownloadIcons';
import { printHtmlViaIframe } from '../utils/printIframe';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

interface ApprovedLeaveApplicationSlipModalProps {
  request: LeaveRequest;
  company?: CompanyProfile;
  employee?: Employee | null;
  leaveBalanceInfo?: any;
  isOpen?: boolean;
  onClose: () => void;
}

export const ApprovedLeaveApplicationSlipModal: React.FC<ApprovedLeaveApplicationSlipModalProps> = ({
  request,
  company: propCompany,
  employee,
  leaveBalanceInfo,
  isOpen = true,
  onClose
}) => {
  const { employees, company: ctxCompany } = useHR();
  const company = propCompany || ctxCompany;
  if (!isOpen) return null;
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [printFeedback, setPrintFeedback] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const approverNames = resolveLeaveApproverNames(request, employees);

  const isRejected = request.status === 'Rejected';
  const isApproved = request.status === 'Approved' || (!isRejected && !request.status?.startsWith('Pending'));

  // Format date helper
  const formatDate = (dateStr?: string) => {
    if (!dateStr) return 'N/A';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  // Calculate day of resumption (day following end date)
  const calculateResumptionDate = (endDateStr?: string) => {
    if (!endDateStr) return 'N/A';
    try {
      const d = new Date(endDateStr);
      if (isNaN(d.getTime())) return 'N/A';
      d.setDate(d.getDate() + 1);
      return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return 'N/A';
    }
  };

  const isPaidLeave = !isRejected && (request.payType === 'Paid Leave' || (!request.payType && request.leaveType !== 'Unpaid'));
  const isLossOfPay = request.payType === 'Loss of Pay' || (!request.payType && request.leaveType === 'Unpaid');
  const isPartial = !isRejected && request.payType === 'Partial';

  const paidDaysCount = isRejected
    ? 0
    : (isPaidLeave 
        ? (request.paidDays !== undefined ? request.paidDays : request.days) 
        : (isPartial ? (request.paidDays || 0) : 0));
  
  const unpaidDaysCount = isRejected
    ? 0
    : (isLossOfPay 
        ? request.days 
        : (isPartial ? (request.unpaidDays || Math.max(0, request.days - (request.paidDays || 0))) : 0));

  // Leave balance computation
  const currentBalance = leaveBalanceInfo ? leaveBalanceInfo.leaveBalance : 0;
  const priorBalance = isRejected ? currentBalance : (currentBalance + paidDaysCount);
  const balanceAfterLeave = isRejected ? currentBalance : Math.max(0, priorBalance - paidDaysCount);

  // Reference number
  const referenceNumber = isRejected 
    ? `TC/LV-REJ/${request.id.slice(0, 8).toUpperCase()}`
    : `TC/LV-AUTH/${request.id.slice(0, 8).toUpperCase()}`;

  const approvalDate = request.generalManagerApproval?.actionDate || 
    request.hrManagerApproval?.actionDate || 
    request.appliedOn || 
    new Date().toISOString().split('T')[0];
  const issueDate = formatDate(approvalDate);
  const resumptionDate = calculateResumptionDate(request.endDate);

  // Generates standalone printable HTML markup
  const getPrintableHtml = () => {
    const printableElem = document.getElementById('approved-leave-slip-printable');
    if (!printableElem) return '';

    // Collect all stylesheets and style tags except the modal print override style tag
    const styleElements = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
      .filter(el => el.id !== 'approved-leave-modal-print-style')
      .map(el => el.outerHTML)
      .join('\n');

    return `
      <!DOCTYPE html>
      <html lang="en">
      <head>
        <meta charset="utf-8" />
        <title>${isRejected ? 'Disapproved Leave Slip' : 'Approved Leave Slip'} - ${referenceNumber} - ${request.employeeName}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <style>
          @page { size: A4 portrait; margin: 8mm; }
          * { box-sizing: border-box; }
          html, body {
            font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
            background: #ffffff !important;
            color: #0f172a !important;
            margin: 0;
            padding: 8px;
            font-size: 11px;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .no-print {
            display: flex;
            justify-content: space-between;
            align-items: center;
            background: #f8fafc;
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            padding: 10px 16px;
            margin-bottom: 12px;
            font-family: system-ui, sans-serif;
          }
          .print-btn {
            background: #2563eb;
            color: #ffffff;
            border: none;
            padding: 8px 18px;
            border-radius: 6px;
            font-weight: bold;
            font-size: 12px;
            cursor: pointer;
          }
          .print-btn:hover { background: #1d4ed8; }
          #approved-leave-slip-printable {
            margin: 0 auto;
            width: 100%;
            max-width: 210mm;
            background: #ffffff !important;
            color: #0f172a !important;
            border: 1px solid #cbd5e1;
          }
          @media print {
            .no-print { display: none !important; }
            body { padding: 0 !important; margin: 0 !important; background: #ffffff !important; }
            #approved-leave-slip-printable {
              border: 1px solid #94a3b8 !important;
              box-shadow: none !important;
              padding: 6mm 8mm !important;
              margin: 0 !important;
              max-width: 100% !important;
              width: 100% !important;
            }
          }
        </style>
        ${styleElements}
      </head>
      <body>
        <div class="no-print">
          <div>
            <strong style="font-size: 13px; color: #0f172a;">
              ${isRejected ? 'Official Leave Disapproval Notice' : 'Official Approved Leave Authorization Slip'} (${referenceNumber})
            </strong>
            <div style="font-size: 11px; color: #64748b;">
              Employee: ${request.employeeName} • ${isRejected ? 'Application Disapproved' : 'Sanctioned & Authorized'}
            </div>
          </div>
          <button class="print-btn" onclick="window.print()">Print Document (A4)</button>
        </div>
        <div>
          ${printableElem.outerHTML}
        </div>
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.print();
            }, 300);
          };
        </script>
      </body>
      </html>
    `;
  };

  // Print via hidden iframe (safe in sandboxed environments) with PDF download fallback
  const handleOpenPrintTab = () => {
    const fullHtml = getPrintableHtml();
    if (!fullHtml) return;

    try {
      printHtmlViaIframe(fullHtml, 'approved-leave-slip-tab-iframe');
      setPrintFeedback({ type: 'success', message: 'Print dialog triggered. Use Download PDF for a standalone printable file.' });
    } catch {
      setPrintFeedback({ type: 'info', message: 'Downloading printable A4 PDF...' });
      handleDownloadPdf();
    }
  };

  // Print Handler (Uses multi-layer strategy: hidden iframe printing, window.open, with automatic PDF download fallback)
  const handlePrint = () => {
    setIsPrinting(true);
    setPrintFeedback({ type: 'info', message: 'Initiating print dialog...' });

    const fullHtml = getPrintableHtml();

    // Strategy 1: Hidden iframe printing (Standard print method inside web apps)
    try {
      const existingIframe = document.getElementById('leave-slip-print-iframe');
      if (existingIframe) {
        existingIframe.remove();
      }

      const printIframe = document.createElement('iframe');
      printIframe.id = 'leave-slip-print-iframe';
      printIframe.style.position = 'fixed';
      printIframe.style.right = '0';
      printIframe.style.bottom = '0';
      printIframe.style.width = '0';
      printIframe.style.height = '0';
      printIframe.style.border = '0';
      printIframe.style.visibility = 'hidden';
      document.body.appendChild(printIframe);

      const iframeDoc = printIframe.contentDocument || printIframe.contentWindow?.document;
      if (iframeDoc && fullHtml) {
        iframeDoc.open();
        iframeDoc.write(fullHtml);
        iframeDoc.close();

        setTimeout(() => {
          try {
            printIframe.contentWindow?.focus();
            printIframe.contentWindow?.print();
            setIsPrinting(false);
            setPrintFeedback({ type: 'success', message: 'Print dialog opened successfully.' });
          } catch (iframePrintErr) {
            console.warn('Iframe print failed, attempting window print fallback:', iframePrintErr);
            attemptWindowPrint();
          }
        }, 350);
        return;
      }
    } catch (err) {
      console.warn('Hidden iframe print error:', err);
    }

    attemptWindowPrint();
  };

  const attemptWindowPrint = () => {
    // Strategy 2: Window print
    try {
      window.print();
      setIsPrinting(false);
      setPrintFeedback({ type: 'success', message: 'Print dialog initiated.' });
      return;
    } catch (winErr) {
      console.warn('In-page window.print blocked by iframe sandbox:', winErr);
    }

    // Strategy 3: Automatic fallback to downloading official A4 PDF
    setPrintFeedback({ type: 'info', message: 'Direct print restricted by sandbox. Downloading printable PDF...' });
    handleDownloadPdf();
    setIsPrinting(false);
  };

  // High-Resolution Native Vector PDF Download Handler
  const handleDownloadPdf = async () => {
    setIsExportingPdf(true);
    setPrintFeedback({ type: 'info', message: 'Generating official high-resolution PDF with watermark...' });

    try {
      await downloadApprovedLeaveSlipPdf(
        request, 
        company, 
        employee, 
        leaveBalanceInfo, 
        'approved-leave-slip-printable', 
        employees
      );
      setPrintFeedback({ 
        type: 'success', 
        message: `${isRejected ? 'Disapproved' : 'Approved'} Leave Slip PDF downloaded successfully!` 
      });
    } catch (err) {
      console.error('Vector PDF generation failed:', err);
      setPrintFeedback({ type: 'error', message: 'Could not generate PDF. Please try Print Slip instead.' });
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="approved-leave-modal-overlay fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-sm overflow-y-auto print:p-0 print:bg-white print:static print:overflow-visible">
      
      {/* PRINT-SPECIFIC CSS INJECTION */}
      <style id="approved-leave-modal-print-style">{`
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

          /* Hide everything else on the page during print */
          body * {
            visibility: hidden !important;
          }

          /* Make ONLY the printable slip and all its contents visible! */
          #approved-leave-slip-printable,
          #approved-leave-slip-printable * {
            visibility: visible !important;
          }

          /* Position the slip at top-left of printed page without clipping */
          #approved-leave-slip-printable {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 8mm 10mm !important;
            border: 1px solid #334155 !important;
            box-shadow: none !important;
            background: #ffffff !important;
            color: #0f172a !important;
            overflow: visible !important;
            box-sizing: border-box !important;
            page-break-inside: avoid !important;
          }

          .no-print, .print-hide {
            display: none !important;
            visibility: hidden !important;
          }
        }
      `}</style>

      <div className="bg-slate-900 border border-slate-700/80 w-full max-w-4xl rounded-2xl shadow-2xl overflow-hidden my-4 max-h-[94vh] flex flex-col print:border-none print:shadow-none print:max-w-none print:max-h-none print:my-0 print:rounded-none">
        
        {/* MODAL HEADER TOOLBAR */}
        <div className="bg-slate-950 px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0 print-hide">
          <div className="flex items-center space-x-3">
            <div className={`p-2 rounded-xl border ${
              isRejected 
                ? 'bg-rose-500/10 border-rose-500/30 text-rose-400' 
                : 'bg-slate-800 border-slate-700 text-slate-200'
            }`}>
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="text-sm sm:text-base font-bold text-white">
                  {isRejected ? 'Official Leave Application Disapproval Slip' : 'Official Approved Leave Authorization Slip'}
                </h3>
                {isRejected ? (
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded-full border font-bold bg-rose-500/10 text-rose-300 border-rose-500/30">
                    APPLICATION REJECTED
                  </span>
                ) : (
                  <span className="text-[10px] font-mono font-bold text-emerald-400">
                    APPROVED & SANCTIONED
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Ref: <span className="font-mono text-amber-400">{referenceNumber}</span> • Issued for: <strong className="text-slate-200">{request.employeeName}</strong> (#{request.empNo || 'N/A'})
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            {/* Direct Vector PDF Download */}
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={isExportingPdf || isPrinting}
              className="group px-3.5 py-1.5 bg-rose-600 hover:bg-rose-500 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow shadow-rose-600/20 disabled:opacity-50"
              title="Download official high-resolution vector PDF copy with watermark"
            >
              <PdfDownloadIcon size={16} className={isExportingPdf ? 'animate-bounce' : ''} />
              <span>{isExportingPdf ? 'Saving PDF...' : 'Download PDF'}</span>
            </button>

            {/* Direct Print Button */}
            <button
              type="button"
              onClick={handlePrint}
              disabled={isPrinting || isExportingPdf}
              className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow shadow-blue-600/20 disabled:opacity-50"
              title="Print official hard copy on standard A4 paper"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isPrinting ? 'Preparing...' : 'Print Slip'}</span>
            </button>

            {/* Open in New Tab to Print directly */}
            <button
              type="button"
              onClick={handleOpenPrintTab}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-xl text-xs font-semibold transition flex items-center space-x-1.5"
              title="Open clean printable view in a new window"
            >
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden sm:inline">New Tab</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-xl transition ml-1"
              title="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* FEEDBACK BANNER */}
        {printFeedback && (
          <div className={`px-4 py-2 text-xs flex items-center justify-between shrink-0 print-hide ${
            printFeedback.type === 'success' ? 'bg-emerald-500/20 text-emerald-300 border-b border-emerald-500/30' :
            printFeedback.type === 'error' ? 'bg-rose-500/20 text-rose-300 border-b border-rose-500/30' :
            'bg-blue-500/20 text-blue-300 border-b border-blue-500/30'
          }`}>
            <span className="flex items-center space-x-1.5">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>{printFeedback.message}</span>
            </span>
            <button onClick={() => setPrintFeedback(null)} className="text-slate-400 hover:text-white text-[11px]">✕</button>
          </div>
        )}

        {/* MODAL BODY / SCROLLABLE PREVIEW */}
        <div className="overflow-y-auto p-4 sm:p-6 bg-slate-950/60 flex justify-center print:p-0 print:bg-white print:overflow-visible">
          
          {/* THE OFFICIAL PRINTABLE A4 SLIP CONTAINER */}
          <div 
            id="approved-leave-slip-printable"
            className="w-full max-w-[210mm] bg-white text-slate-900 rounded-xl shadow-xl p-8 sm:p-10 border border-slate-300 relative text-[11.5px] leading-relaxed font-sans print:shadow-none print:border-none print:p-6 print:rounded-none overflow-hidden"
            style={{ minHeight: '280mm' }}
          >
            
            {/* OFFICIAL BACKGROUND WATERMARK ("Approved" in green or "Rejected" in red) */}
            <div 
              className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none overflow-hidden z-20"
              style={{ mixBlendMode: 'multiply' }}
              aria-hidden="true"
            >
              <div className="rotate-[-28deg] text-center select-none transform flex flex-col items-center justify-center pointer-events-none">
                <span 
                  className={`text-7xl sm:text-8xl md:text-9xl font-black uppercase tracking-widest select-none ${
                    isRejected ? 'text-red-600/20' : 'text-emerald-600/20'
                  }`}
                  style={{
                    letterSpacing: '0.15em',
                    lineHeight: 1
                  }}
                >
                  {isRejected ? 'REJECTED' : 'APPROVED'}
                </span>
                <span 
                  className={`text-xs sm:text-sm md:text-base font-extrabold tracking-[0.3em] uppercase mt-3 select-none ${
                    isRejected ? 'text-red-700/25' : 'text-emerald-700/25'
                  }`}
                >
                  {isRejected ? 'APPLICATION DISAPPROVED • DENIED' : 'SANCTIONED & AUTHORIZED • STATE OF QATAR'}
                </span>
              </div>
            </div>

            {/* 1. CORPORATE LETTERHEAD HEADER */}
            <div className="border-b-2 border-slate-900 pb-4 mb-5 relative z-10">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-3.5">
                  <div className="shrink-0 flex items-center justify-center">
                    <CompanyLogo size={56} shape="rounded" alt={company.name} />
                  </div>
                  <div>
                    <h1 className="text-base font-extrabold text-slate-900 tracking-tight uppercase">
                      {company.name || DEFAULT_COMPANY_NAME_EN.toUpperCase()}
                    </h1>
                    {company.nameArabic && (
                      <p className="text-xs font-bold text-slate-700 font-serif">
                        {company.nameArabic}
                      </p>
                    )}
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      Commercial Reg. (C.R.): <strong className="text-slate-800 font-mono">{company.crNumber || ''}</strong> • Doha, State of Qatar
                    </p>
                    <p className="text-[9.5px] text-slate-500">
                      Tel: {company.phone || ''} • Email: {company.email || ''} • Web: {company.website || ''}
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <div className="inline-block bg-slate-100 border border-slate-300 rounded-lg p-2.5 text-right">
                    <span className="text-[9px] uppercase tracking-wider text-slate-500 font-semibold block">Authorization Ref No.</span>
                    <span className="font-mono text-xs font-bold text-slate-900 block">{referenceNumber}</span>
                    <span className="text-[9.5px] text-slate-600 block mt-0.5">
                      Issue Date: <strong>{issueDate}</strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* DOCUMENT BANNER */}
              <div className="mt-4 pt-3 border-t border-slate-200 text-center">
                <h2 className={`text-sm font-black tracking-wider uppercase py-1 px-4 rounded border inline-block ${
                  isRejected 
                    ? 'text-rose-800 bg-rose-50 border-rose-300' 
                    : 'text-slate-900 bg-slate-100/90 border-slate-300'
                }`}>
                  {isRejected ? 'OFFICIAL LEAVE APPLICATION & NOTICE OF DISAPPROVAL' : 'OFFICIAL LEAVE APPLICATION & AUTHORIZATION SLIP'}
                </h2>
                <p className="text-xs font-bold text-slate-600 mt-0.5 font-serif">
                  {isRejected ? 'إشعار بعدم الموافقة على طلب الإجازة' : 'تصريح وإشعار إجازة معتمدة للموظف'}
                </p>
                <p className="text-[9.5px] text-slate-500 italic mt-0.5">
                  {isRejected 
                    ? 'Notice of Rejection Issued under Qatar Labour Law No. 14 of 2004 & Corporate HR Governance Regulations'
                    : 'Issued under Qatar Labour Law No. 14 of 2004 & Corporate HR Governance Regulations'}
                </p>
              </div>
            </div>

            {/* 2. EMPLOYEE DETAILS SECTION */}
            <div className="mb-4 relative z-10">
              <div className="bg-slate-800 text-white px-3 py-1 rounded-t text-[10.5px] font-bold uppercase tracking-wider flex items-center justify-between">
                <span className="flex items-center space-x-1.5">
                  <User className="w-3.5 h-3.5 text-amber-400" />
                  <span>Section 1: Employee Particulars / بيانات الموظف</span>
                </span>
                <span className="text-[9.5px] font-mono font-normal opacity-80">
                  Track: {request.applicantCategory || 'Worker'}
                </span>
              </div>

              <div className="border border-slate-300 border-t-0 rounded-b p-3 bg-slate-50/50">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px]">
                  <div>
                    <span className="text-slate-500 text-[10px] block">Employee Full Name:</span>
                    <strong className="text-slate-900 text-xs">{request.employeeName}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block">Employee ID / No:</span>
                    <strong className="text-slate-900 font-mono text-xs">{request.empNo || employee?.empNo || 'N/A'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block">QID / RP Number:</span>
                    <strong className="text-slate-900 font-mono text-xs">{employee?.qid || 'On File'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block">Passport Number:</span>
                    <strong className="text-slate-900 font-mono text-xs">{employee?.passportNo || 'On File'}</strong>
                  </div>

                  <div>
                    <span className="text-slate-500 text-[10px] block">Designation / Role:</span>
                    <span className="text-slate-800 font-medium">{request.designation || employee?.designation || 'Staff Specialist'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block">Department / Div:</span>
                    <span className="text-slate-800 font-medium">{request.department || employee?.department || 'Operations'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block">Project Site:</span>
                    <span className="text-slate-800 font-medium">{request.project || employee?.project || 'Head Office'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block">Date of Joining (DOJ):</span>
                    <span className="text-slate-800 font-mono font-medium">{formatDate(employee?.doj)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* 3. LEAVE SPECIFICATIONS & DATES */}
            <div className="mb-4 relative z-10">
              <div className="bg-slate-800 text-white px-3 py-1 rounded-t text-[10.5px] font-bold uppercase tracking-wider flex items-center justify-between">
                <span className="flex items-center space-x-1.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-400" />
                  <span>Section 2: {isRejected ? 'Requested Leave Schedule (Disapproved)' : 'Approved Leave Schedule & Entitlement'}</span>
                </span>
                <span className={isRejected ? 'text-rose-300 font-bold' : 'text-amber-300 font-bold'}>
                  {request.days} Total Calendar Days
                </span>
              </div>

              <div className="border border-slate-300 border-t-0 rounded-b p-3 bg-white space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-[11px] pb-3 border-b border-slate-200">
                  <div>
                    <span className="text-slate-500 text-[10px] block">Leave Category:</span>
                    <span className="inline-block bg-blue-50 text-blue-800 border border-blue-200 font-bold px-2 py-0.5 rounded mt-0.5 text-xs">
                      {request.leaveType} Leave
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block">Requested Start:</span>
                    <strong className="text-slate-900 font-mono text-xs">{formatDate(request.startDate)}</strong>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block">Requested End:</span>
                    <strong className="text-slate-900 font-mono text-xs">{formatDate(request.endDate)}</strong>
                  </div>
                  
                  {/* Resumption vs Attendance Box */}
                  {isRejected ? (
                    <div className="bg-rose-50 border border-rose-300 p-2 rounded">
                      <span className="text-rose-800 text-[9.5px] font-bold uppercase tracking-wider block">
                        Mandatory Duty Attendance:
                      </span>
                      <strong className="text-rose-950 font-mono text-xs block mt-0.5">
                        REGULAR SCHEDULE
                      </strong>
                    </div>
                  ) : (
                    <div className="bg-slate-50 border border-slate-300 p-2 rounded">
                      <span className="text-slate-700 text-[9.5px] font-bold uppercase tracking-wider block">
                        Mandatory Return to Duty:
                      </span>
                      <strong className="text-slate-900 font-mono text-xs block mt-0.5">
                        {resumptionDate}
                      </strong>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-[10.5px]">
                  <div>
                    <span className="text-slate-500 text-[10px] block">Reason / Purpose:</span>
                    <span className="text-slate-800 italic">{request.reason || 'Personal Leave Application'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block">Handover Person / Reliever:</span>
                    <span className="text-slate-800 font-medium">{request.handoverTo || 'Site Supervisor'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 text-[10px] block">Emergency Contact While on Leave:</span>
                    <span className="text-slate-800 font-mono font-medium">{request.contactNumberWhileOnLeave || 'On Record'}</span>
                  </div>
                </div>

                {/* Travel Details if applicable */}
                {isRejected ? (
                  <div className="bg-rose-50/70 border border-rose-200 p-2 rounded text-[10.5px] flex items-center justify-between text-rose-900">
                    <span>
                      Application Status: <strong>DISAPPROVED</strong> • No departure permission granted. Employee is expected on site as scheduled.
                    </span>
                  </div>
                ) : (
                  (request.travelDate || request.ticketRequired) && (
                    <div className="bg-amber-50/70 border border-amber-200 p-2 rounded text-[10.5px] flex items-center justify-between">
                      <div className="flex items-center space-x-2 text-amber-900">
                        <Plane className="w-3.5 h-3.5 text-amber-600" />
                        <span>
                          Travel Date: <strong>{formatDate(request.travelDate)}</strong> • Air Ticket: <strong>{request.ticketRequired ? 'Company Provided / Entitlement Disbursed' : 'Self-Arranged'}</strong>
                        </span>
                      </div>
                    </div>
                  )
                )}
              </div>
            </div>

            {/* 4. PAYMENT CLASSIFICATION & ACCRUAL AUDIT */}
            <div className="mb-4 relative z-10">
              <div className="bg-slate-800 text-white px-3 py-1 rounded-t text-[10.5px] font-bold uppercase tracking-wider flex items-center justify-between">
                <span className="flex items-center space-x-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-amber-400" />
                  <span>Section 3: Payment Classification & Accrual Balance Deduction (Article 79)</span>
                </span>
                <span className="text-[10px] font-mono">
                  Statutory Entitlement: {leaveBalanceInfo?.annualEntitlement || 21} d/yr
                </span>
              </div>

              <div className="border border-slate-300 border-t-0 rounded-b p-3 bg-slate-50/50">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  
                  {/* Left: Payment Mode Box */}
                  <div className="border border-slate-200 bg-white p-3 rounded-lg shadow-sm space-y-1.5">
                    <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider block">
                      Payment & Salary Classification:
                    </span>
                    <div className="flex items-center space-x-2">
                      {isRejected && (
                        <div className="flex items-center space-x-1.5 text-rose-700 font-bold text-xs bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-md">
                          <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                          <span>APPLICATION REJECTED (0 Days Deducted)</span>
                        </div>
                      )}
                      {!isRejected && isPaidLeave && (
                        <div className="flex items-center space-x-1.5 text-emerald-700 font-bold text-xs bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-md">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>PAID LEAVE ({paidDaysCount} Days)</span>
                        </div>
                      )}
                      {!isRejected && isLossOfPay && (
                        <div className="flex items-center space-x-1.5 text-rose-700 font-bold text-xs bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-md">
                          <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                          <span>LOSS OF PAY / UNPAID ({unpaidDaysCount} Days)</span>
                        </div>
                      )}
                      {!isRejected && isPartial && (
                        <div className="flex items-center space-x-1.5 text-amber-800 font-bold text-xs bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-md">
                          <Clock className="w-3.5 h-3.5 text-amber-600" />
                          <span>SPLIT: {paidDaysCount}d Paid + {unpaidDaysCount}d LOP</span>
                        </div>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-600 pt-1">
                      {isRejected && 'Leave application was disapproved. Zero (0) days deducted from statutory annual leave accrual. No vacation salary authorized.'}
                      {!isRejected && isPaidLeave && 'Deducted directly from statutory annual leave accrual. Full salary entitlement applies.'}
                      {!isRejected && isLossOfPay && 'Authorized leave without pay. Statutory accrued leave balance is NOT deducted.'}
                      {!isRejected && isPartial && `Custom allocation: Only ${paidDaysCount} paid days deducted from accrual; ${unpaidDaysCount} days marked as Loss of Pay.`}
                    </p>
                  </div>

                  {/* Right: Accrual Deduction Table */}
                  <div className="border border-slate-200 bg-white p-3 rounded-lg shadow-sm">
                    <span className="text-[10px] uppercase font-bold text-slate-500 tracking-wider block mb-1">
                      Accrued Leave Balance Impact:
                    </span>
                    <table className="w-full text-[10.5px]">
                      <tbody>
                        <tr className="border-b border-slate-100">
                          <td className="py-1 text-slate-600">Accrued Balance Prior to Request:</td>
                          <td className="py-1 text-right font-mono font-semibold text-slate-900">{priorBalance.toFixed(1)} Days</td>
                        </tr>
                        <tr className="border-b border-slate-100">
                          <td className="py-1 text-slate-600 font-medium text-emerald-700">
                            {isRejected ? 'Leave Days Deducted (Rejected):' : 'Less: Paid Leave Days Deducted:'}
                          </td>
                          <td className="py-1 text-right font-mono font-bold text-emerald-700">
                            {isRejected ? '0.0 Days' : `-${paidDaysCount.toFixed(1)} Days`}
                          </td>
                        </tr>
                        {!isRejected && unpaidDaysCount > 0 && (
                          <tr className="border-b border-slate-100">
                            <td className="py-1 text-slate-500">Loss of Pay Days (Untouched):</td>
                            <td className="py-1 text-right font-mono text-rose-600">0.0 Days Ded. ({unpaidDaysCount}d LOP)</td>
                          </tr>
                        )}
                        <tr>
                          <td className="py-1 text-slate-900 font-bold">Remaining Accrued Leave Balance:</td>
                          <td className="py-1 text-right font-mono font-extrabold text-amber-700">{balanceAfterLeave.toFixed(1)} Days</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                </div>
              </div>
            </div>

            {/* 5. WORKFLOW APPROVAL AUDIT LOG */}
            <div className="mb-4 relative z-10">
              <div className="bg-slate-800 text-white px-3 py-1 rounded-t text-[10.5px] font-bold uppercase tracking-wider flex items-center justify-between">
                <span className="flex items-center space-x-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
                  <span>Section 4: Verification & Multi-Tier Approval Audit Trail / سجل الموافقات</span>
                </span>
                <span className={`text-[9.5px] font-mono ${isRejected ? 'text-rose-400 font-bold' : 'text-emerald-400'}`}>
                  {isRejected ? 'Status: APPLICATION DISAPPROVED' : 'Status: 100% Final Authorized'}
                </span>
              </div>

              <div className="border border-slate-300 border-t-0 rounded-b p-3 bg-white">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[10.5px]">
                  
                  {/* Step 1: Project / Site In-Charge */}
                  <div className="border border-slate-200 bg-slate-50/70 p-2.5 rounded">
                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-700 mb-1">
                      <span>1. Project / Line Manager</span>
                      {request.projectManagerApproval?.status === 'Rejected' ? (
                        <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                    </div>
                    <span className="text-slate-900 font-medium block">
                      {approverNames.projectManagerName || request.projectManagerApproval?.approverName || 'Project Manager'}
                    </span>
                    <span className="text-[9.5px] text-slate-500 font-mono block">
                      Date: {formatDate(request.projectManagerApproval?.actionDate || request.projectEngineerApproval?.actionDate || request.appliedOn)}
                    </span>
                    <span className={`text-[9.5px] font-semibold block mt-0.5 ${
                      request.projectManagerApproval?.status === 'Rejected' ? 'text-rose-700' : 'text-emerald-700'
                    }`}>
                      {request.projectManagerApproval?.status === 'Rejected' ? '✗ Handover Disapproved' : '✓ Handover & Work Coverage Verified'}
                    </span>
                  </div>

                  {/* Step 2: HR Manager */}
                  <div className="border border-slate-200 bg-slate-50/70 p-2.5 rounded">
                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-700 mb-1">
                      <span>2. Human Resources Dept</span>
                      {request.hrManagerApproval?.status === 'Rejected' ? (
                        <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                    </div>
                    <span className="text-slate-900 font-medium block">
                      {approverNames.hrManagerName || request.hrManagerApproval?.approverName || 'HR Operations Manager'}
                    </span>
                    <span className="text-[9.5px] text-slate-500 font-mono block">
                      Date: {formatDate(request.hrManagerApproval?.actionDate || request.appliedOn)}
                    </span>
                    <span className={`text-[9.5px] font-semibold block mt-0.5 ${
                      request.hrManagerApproval?.status === 'Rejected' ? 'text-rose-700' : 'text-emerald-700'
                    }`}>
                      {request.hrManagerApproval?.status === 'Rejected' ? '✗ Application Rejected by HR' : '✓ Article 79 Accrual Audited & Logged'}
                    </span>
                  </div>

                  {/* Step 3: General Manager */}
                  <div className="border border-slate-200 bg-slate-50/70 p-2.5 rounded">
                    <div className="flex items-center justify-between text-[10px] font-bold text-slate-700 mb-1">
                      <span>3. Executive / General Manager</span>
                      {isRejected ? (
                        <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                    </div>
                    <span className="text-slate-900 font-medium block">
                      {approverNames.generalManagerName || request.generalManagerApproval?.approverName || 'General Manager'}
                    </span>
                    <span className="text-[9.5px] text-slate-500 font-mono block">
                      Date: {formatDate(request.generalManagerApproval?.actionDate || request.appliedOn)}
                    </span>
                    <span className={`text-[9.5px] font-semibold block mt-0.5 ${
                      isRejected ? 'text-rose-700' : 'text-emerald-700'
                    }`}>
                      {isRejected ? '✗ Final Sanction Disapproved' : '✓ Final Sanction & Authorization Issued'}
                    </span>
                  </div>

                </div>
              </div>
            </div>

            {/* 6. STATUTORY UNDERTAKING & NOTICE */}
            <div className={`mb-5 border rounded p-3 text-[10px] leading-normal relative z-10 ${
              isRejected ? 'bg-rose-50/80 border-rose-300 text-rose-950' : 'bg-amber-50/80 border-amber-300 text-slate-800'
            }`}>
              <div className={`font-bold uppercase tracking-wider mb-1 flex items-center space-x-1.5 ${
                isRejected ? 'text-rose-950' : 'text-amber-950'
              }`}>
                <AlertCircle className={`w-3 h-3 ${isRejected ? 'text-rose-700' : 'text-amber-700'}`} />
                <span>
                  {isRejected 
                    ? 'Notice of Leave Disapproval & Duty Attendance (Article 61 of Qatar Labour Law) / إشعار بعدم الموافقة ومباشرة العمل'
                    : 'Employee Undertaking & Resumption Notice / إقرار وتعهد الموظف بمباشرة العمل'}
                </span>
              </div>
              <p>
                {isRejected ? (
                  <>
                    The employee is formally notified that the requested leave from <strong>{formatDate(request.startDate)}</strong> to <strong>{formatDate(request.endDate)}</strong> ({request.days} calendar days) has been <strong>DISAPPROVED</strong> by management. The employee is required to maintain regular duty attendance per their employment agreement. Failure to report for scheduled work or unauthorized absence constitutes a violation under <strong>Article 61 of the Qatar Labour Law No. 14 of 2004</strong> and may result in statutory disciplinary procedures.
                  </>
                ) : (
                  <>
                    I, the undersigned employee, hereby acknowledge receipt of this Approved Leave Authorization Slip. I understand that I am granted leave from <strong>{formatDate(request.startDate)}</strong> to <strong>{formatDate(request.endDate)}</strong> and I must report back for official duty on <strong>{resumptionDate}</strong>. In the event of unforeseen medical or emergency delays, I shall inform the HR Department in writing with verified supporting documents. I acknowledge that failure to report on the stipulated date without prior authorization constitutes unauthorized absence under <strong>Article 61 of the Qatar Labour Law No. 14 of 2004</strong> and may result in administrative disciplinary actions.
                  </>
                )}
              </p>
            </div>

            {/* 7. FORMAL SIGN-OFF BLOCKS (4 COLUMNS) */}
            <div className="pt-2 relative z-10">
              <div className="grid grid-cols-4 gap-3 text-center">
                
                {/* 1. Employee Signature */}
                <div className="border border-slate-300 rounded p-2.5 bg-slate-50 flex flex-col justify-between h-28">
                  <div className="text-[9.5px] font-bold uppercase text-slate-700 border-b border-slate-200 pb-1">
                    Employee Acknowledgment
                  </div>
                  <div className="text-[9px] text-slate-400 italic">Signature & Date</div>
                  <div className="border-t border-slate-300 pt-1 text-[9px] text-slate-600 font-medium truncate">
                    {request.employeeName}
                  </div>
                </div>

                {/* 2. Handover / Reliever */}
                <div className="border border-slate-300 rounded p-2.5 bg-slate-50 flex flex-col justify-between h-28">
                  <div className="text-[9.5px] font-bold uppercase text-slate-700 border-b border-slate-200 pb-1">
                    Reliever / Handover
                  </div>
                  <div className="text-[9px] text-slate-400 italic">Signature & Date</div>
                  <div className="border-t border-slate-300 pt-1 text-[9px] text-slate-600 font-medium truncate">
                    {request.handoverTo || 'Site Reliever'}
                  </div>
                </div>

                {/* 3. Department / Site Head */}
                <div className="border border-slate-300 rounded p-2.5 bg-slate-50 flex flex-col justify-between h-28">
                  <div className="text-[9.5px] font-bold uppercase text-slate-700 border-b border-slate-200 pb-1">
                    Dept / Project Head
                  </div>
                  <div className="text-[9px] text-slate-400 italic">Signature & Date</div>
                  <div className="border-t border-slate-300 pt-1 text-[9px] text-slate-700 font-semibold truncate">
                    {approverNames.projectManagerName || request.projectManagerApproval?.approverName || 'Project Manager'}
                  </div>
                </div>

                {/* 4. HR Dept Official Seal & Signature */}
                <div className="border-2 border-slate-800 rounded p-2.5 bg-slate-50 flex flex-col justify-between h-28 relative overflow-hidden">
                  <div className="text-[9.5px] font-bold uppercase text-slate-900 border-b border-slate-300 pb-1">
                    Human Resources Dept
                  </div>
                  
                  {/* Circular Stamp Graphic */}
                  <div className="my-auto flex items-center justify-center">
                    {isRejected ? (
                      <div className="w-14 h-14 rounded-full border-2 border-rose-800 flex flex-col items-center justify-center text-[7px] font-bold text-rose-800 rotate-[-8deg] leading-tight">
                        <span>ANUPOM</span>
                        <span className="text-[6px] tracking-wider text-rose-900 font-black">HR DEPT</span>
                        <span className="text-[5.5px]">REJECTED</span>
                      </div>
                    ) : (
                      <div className="w-14 h-14 rounded-full border-2 border-emerald-800 flex flex-col items-center justify-center text-[7px] font-bold text-emerald-800 rotate-[-8deg] leading-tight">
                        <span>ANUPOM</span>
                        <span className="text-[6px] tracking-wider text-emerald-900 font-black">HR DEPT</span>
                        <span className="text-[5.5px]">SANCTIONED</span>
                      </div>
                    )}
                  </div>

                  <div className="border-t border-slate-300 pt-1 text-[9px] text-slate-800 font-bold truncate">
                    {approverNames.hrManagerName ? `${approverNames.hrManagerName} (Seal)` : 'Authorized Signatory & Seal'}
                  </div>
                </div>

              </div>

              {/* FOOTER NOTICE */}
              <div className="mt-4 pt-2 border-t border-slate-200 text-center text-[8.5px] text-slate-400 flex items-center justify-between">
                <span>Original Copy: Issued to Employee • Duplicate: Employee Master File (HR)</span>
                <span>System Reference: {request.id} • Printed from Anupom ERP</span>
              </div>
            </div>

          </div>

        </div>

      </div>

    </div>
  );
};

export default ApprovedLeaveApplicationSlipModal;
