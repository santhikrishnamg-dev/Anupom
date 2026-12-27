import React, { useState } from 'react';
import { 
  X, 
  FileText, 
  FileSpreadsheet, 
  Printer, 
  Download, 
  CheckCircle2, 
  Loader2, 
  Sparkles, 
  Building2, 
  Calendar,
  Layers,
  ArrowRight
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { exportElementToPDF, exportMISToExcel, exportProjectRevenueToExcel, generateMISDirectPDF, safePrintElement } from '../utils/dashboardExportUtils';
import { useHR } from '../context/HRContext';
import { PdfDownloadIcon, ExcelDownloadIcon } from './FileDownloadIcons';
import { DEFAULT_COMPANY_NAME_EN, getCompanySlug } from '../utils/companyBrandSync';

interface ReportExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  reportType: 'mis' | 'revenue';
  targetElementId: string;
  title: string;
  subtitle?: string;
}

export const ReportExportModal: React.FC<ReportExportModalProps> = ({
  isOpen,
  onClose,
  reportType,
  targetElementId,
  title,
  subtitle
}) => {
  const { projects, projectRevenues, employees, company } = useHR();
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const showToast = (msg: string) => {
    setSuccessMessage(msg);
    setTimeout(() => setSuccessMessage(null), 3500);
  };

  const companySlug = getCompanySlug(company?.name || DEFAULT_COMPANY_NAME_EN);

  const handleExportPDF = async () => {
    setIsExportingPDF(true);
    try {
      const filename = reportType === 'mis' 
        ? `${companySlug}_MIS_Executive_Dashboard_${new Date().toISOString().split('T')[0]}.pdf`
        : `${companySlug}_Project_Revenue_Statement_${new Date().toISOString().split('T')[0]}.pdf`;
      
      const success = await exportElementToPDF(targetElementId, filename, title);
      if (success) {
        showToast('Visual PDF generated and downloaded successfully!');
      } else {
        if (reportType === 'mis') {
          const directSuccess = generateMISDirectPDF(projects, projectRevenues, employees, filename, company);
          if (directSuccess) {
            showToast('MIS Executive Vector PDF generated and downloaded successfully!');
          } else {
            showToast('Failed to generate PDF. Please try safe print.');
          }
        } else {
          showToast('Failed to generate PDF. Please try safe print.');
        }
      }
    } catch (e) {
      console.error(e);
      if (reportType === 'mis') {
        generateMISDirectPDF(projects, projectRevenues, employees, undefined, company);
        showToast('MIS Executive PDF generated and downloaded!');
      } else {
        showToast('Error generating PDF.');
      }
    } finally {
      setIsExportingPDF(false);
    }
  };

  const handleExportExcel = async () => {
    setIsExportingExcel(true);
    showToast('Generating formatted Excel workbook...');
    try {
      if (reportType === 'mis') {
        await exportMISToExcel(projects, projectRevenues, employees, undefined, company);
        showToast('MIS Multi-Sheet Excel Workbook (.xlsx) downloaded successfully!');
      } else {
        const totalInvoiced = projectRevenues.reduce((s, r) => s + (r.invoiceValue || 0), 0);
        const totalAdvance = projectRevenues.reduce((s, r) => s + (r.advance || 0), 0);
        const totalRetention = projectRevenues.reduce((s, r) => s + (r.retention || 0), 0);
        const totalGpMed = projectRevenues.reduce((s, r) => s + (r.gpMedicalExp || 0), 0);
        const totalReceivable = projectRevenues.reduce((s, r) => s + (r.receivable || 0), 0);
        const totalReceived = projectRevenues.reduce((s, r) => s + (r.amountReceived || 0), 0);
        const totalBalance = projectRevenues.reduce((s, r) => s + (r.balanceReceivable ?? Math.max(0, r.receivable - (r.amountReceived || 0))), 0);

        await exportProjectRevenueToExcel(
          projectRevenues,
          {
            totalInvoiced,
            totalAdvance,
            totalRetention,
            totalGpMed,
            totalReceivable,
            totalReceived,
            totalBalance
          },
          'All Active Projects',
          undefined,
          company
        );
        showToast('Project Revenue Statement Excel Workbook (.xlsx) downloaded successfully!');
      }
    } catch (e) {
      console.error(e);
      showToast('Error exporting Excel workbook.');
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleSafePrint = () => {
    safePrintElement(targetElementId, title);
    showToast('Print dialog initiated.');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
      {/* Toast */}
      <AnimatePresence>
        {successMessage && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="fixed top-8 right-8 z-60 bg-emerald-600 text-white px-5 py-3 rounded-xl shadow-2xl flex items-center gap-3 border border-emerald-400/30 text-sm font-semibold"
          >
            <CheckCircle2 className="w-5 h-5 text-emerald-200" />
            {successMessage}
          </motion.div>
        )}
      </AnimatePresence>

      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-2xl shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div className="p-6 border-b border-slate-800 flex items-center justify-between bg-slate-950/50">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center justify-center">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white tracking-tight">{title}</h2>
              <p className="text-xs text-slate-400 mt-0.5">{subtitle || 'Export high-fidelity visual PDF, multi-sheet Excel, or launch print'}</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition-all"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-6 space-y-4">
          <p className="text-sm text-slate-300">
            Choose your preferred export format. Visual PDF captures all charts, KPI cards, badges, and project tables exactly as they appear in the dashboard.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            {/* PDF Card */}
            <div 
              onClick={!isExportingPDF ? handleExportPDF : undefined}
              className={`p-5 rounded-xl border border-rose-500/30 bg-gradient-to-br from-rose-500/10 to-slate-900/60 hover:border-rose-500/60 transition-all cursor-pointer group flex flex-col justify-between ${isExportingPDF ? 'opacity-70 pointer-events-none' : ''}`}
            >
              <div>
                <div className="w-12 h-12 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                  {isExportingPDF ? <Loader2 className="w-6 h-6 animate-spin text-rose-400" /> : <PdfDownloadIcon size={32} />}
                </div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  Visual PDF Document
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 font-mono">EXACT VISUAL</span>
                </h3>
                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                  Generates an exact visual clone of the live dashboard with full graphs, waterfall charts, pie charts, and formatted tables in high resolution (A4 format).
                </p>
              </div>
              <button 
                className="mt-4 w-full py-2.5 px-3 bg-rose-600 hover:bg-rose-500 text-white font-semibold rounded-lg text-xs flex items-center justify-center gap-2 transition-all shadow-md shadow-rose-600/20"
                disabled={isExportingPDF}
              >
                {isExportingPDF ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Capturing Dashboard...
                  </>
                ) : (
                  <>
                    <PdfDownloadIcon size={18} />
                    <span>Download Visual PDF</span>
                  </>
                )}
              </button>
            </div>

            {/* Excel Card */}
            <div 
              onClick={!isExportingExcel ? handleExportExcel : undefined}
              className={`p-5 rounded-xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/10 to-slate-900/60 hover:border-emerald-500/60 transition-all cursor-pointer group flex flex-col justify-between ${isExportingExcel ? 'opacity-70 pointer-events-none' : ''}`}
            >
              <div>
                <div className="w-12 h-12 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
                  {isExportingExcel ? <Loader2 className="w-6 h-6 animate-spin text-emerald-400" /> : <ExcelDownloadIcon size={32} />}
                </div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  Excel Workbook (.xlsx)
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono">MULTI-SHEET</span>
                </h3>
                <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                  Export complete data sheets including Executive KPI Summaries, Project Performance Matrices, Monthly Invoices, and Workforce Deployment with formulas.
                </p>
              </div>
              <button 
                className="mt-4 w-full py-2.5 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold rounded-lg text-xs flex items-center justify-center gap-2 transition-all shadow-md shadow-emerald-600/20"
                disabled={isExportingExcel}
              >
                {isExportingExcel ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Generating Excel...
                  </>
                ) : (
                  <>
                    <ExcelDownloadIcon size={18} />
                    <span>Download Excel (.xlsx)</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Direct Print Bar */}
          <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-between mt-2">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-400 flex items-center justify-center">
                <Printer className="w-4 h-4" />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">Browser Print Dialog</div>
                <div className="text-xs text-slate-400">Send directly to connected printer or system PDF driver</div>
              </div>
            </div>
            <button
              onClick={handleSafePrint}
              className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-2 transition-all"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Now
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold transition-all"
          >
            Close
          </button>
        </div>
      </motion.div>
    </div>
  );
};
