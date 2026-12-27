import React, { useState } from 'react';
import { Employee } from '../types';
import { 
  CertificateData, 
  getDefaultCertificateData, 
  printCertificateStandalone, 
  downloadCertificatePDF 
} from '../utils/certificatePdfGenerator';
import { 
  X, 
  Printer, 
  Download, 
  ExternalLink, 
  Award, 
  Sparkles, 
  CheckCircle2, 
  Building2, 
  FileText 
} from 'lucide-react';
import { PdfDownloadIcon } from './FileDownloadIcons';
import { COMPANY_LOGO_URL } from './companyLogoData';
import { useHR } from '../context/HRContext';
import {
  DEFAULT_COMPANY_NAME_EN,
  DEFAULT_COMPANY_NAME_AR,
  getCompanyShortName,
  translateCompanyNameToArabic,
} from '../utils/companyBrandSync';

interface AppreciationCertificateModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee: Employee | null;
  meritData?: Partial<CertificateData>;
}

export const AppreciationCertificateModal: React.FC<AppreciationCertificateModalProps> = ({
  isOpen,
  onClose,
  employee,
  meritData
}) => {
  const { company } = useHR();
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [printSuccessMsg, setPrintSuccessMsg] = useState<string | null>(null);

  if (!isOpen || !employee) return null;

  const compNameEn = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const compNameAr =
    company?.nameArabic?.trim() ||
    (company?.name?.trim() ? translateCompanyNameToArabic(company.name) : DEFAULT_COMPANY_NAME_AR);
  const compShortUpper = getCompanyShortName(compNameEn).toUpperCase();
  const certData = getDefaultCertificateData(employee, { ...meritData, company });

  const handlePrint = async () => {
    try {
      setPrintSuccessMsg('Opening print dialogue in landscape format...');
      await printCertificateStandalone(certData);
      setTimeout(() => setPrintSuccessMsg(null), 4000);
    } catch (err) {
      console.error('Print failed, trying window.print', err);
      window.print();
    }
  };

  const handleInPagePrint = () => {
    // Direct in-page print
    window.print();
  };

  const handleDownloadPDF = async () => {
    try {
      setIsGeneratingPdf(true);
      await downloadCertificatePDF(certData);
    } catch (err) {
      console.error('PDF generation failed:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-md overflow-y-auto animate-fadeIn print:p-0 print:bg-white print:static">
      
      {/* Printable Wrapper */}
      <div 
        id="printable-appreciation-certificate-modal"
        className="bg-slate-900 border border-slate-800 rounded-3xl max-w-5xl w-full p-4 sm:p-6 shadow-2xl space-y-4 sm:space-y-5 relative my-auto print:border-none print:shadow-none print:bg-white print:p-0 print:m-0 print:max-w-none"
      >
        {/* Top Modal Controls (Hidden in Print) */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-3 border-b border-slate-800 gap-3 print:hidden">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center justify-center">
              <Award className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  Executive Certificate of Appreciation
                </h2>
                <span className="bg-amber-500/20 text-amber-300 text-[10px] font-semibold px-2 py-0.5 rounded border border-amber-500/30 flex items-center space-x-1">
                  <Sparkles className="w-3 h-3" />
                  <span>Corporate Merit Honor Roll</span>
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Official Qatar corporate merit citation designed for high-resolution A4 landscape printing
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2 self-end sm:self-center">
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition"
              title="Close Certificate"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {printSuccessMsg && (
          <div className="bg-emerald-950/40 border border-emerald-500/30 p-2.5 rounded-xl text-xs text-emerald-300 flex items-center space-x-2 print:hidden">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{printSuccessMsg}</span>
          </div>
        )}

        {/* Certificate Landscape Preview & Print Stage */}
        <div className="w-full overflow-x-auto pb-2 print:overflow-visible print:pb-0">
          
          <div 
            id="printable-appreciation-certificate"
            className="printable-appreciation-certificate mx-auto w-[920px] h-[650px] bg-white rounded-xl shadow-2xl relative select-none shrink-0 overflow-hidden flex flex-col justify-between p-8 sm:p-10 text-slate-900 border border-slate-200 print:shadow-none print:border-none print:w-[297mm] print:h-[210mm] print:rounded-none print:m-0"
          >
            {/* Left Geometric Design — Deep Navy & Gold */}
            <div 
              className="absolute left-0 top-0 bottom-0 w-36 bg-gradient-to-b from-[#0b1c36] to-[#081224] z-0"
              style={{ clipPath: 'polygon(0 0, 100% 0, 45% 100%, 0% 100%)' }}
            />
            <div 
              className="absolute left-0 top-0 bottom-0 w-40 bg-gradient-to-b from-amber-500 to-amber-600 z-[-1]"
              style={{ clipPath: 'polygon(0 0, 100% 0, 44% 100%, 0% 100%)' }}
            />
            <div 
              className="absolute left-0 bottom-0 w-24 h-48 bg-gradient-to-tr from-blue-900 to-slate-900 z-0 opacity-80"
              style={{ clipPath: 'polygon(0 40%, 100% 100%, 0 100%)' }}
            />

            {/* Frame Gold Borders */}
            <div className="absolute inset-5 border-2 border-[#d4af37] pointer-events-none z-10" />
            <div className="absolute inset-7 border border-[#c5a059] pointer-events-none z-10" />
            
            {/* Corner Decorative Accents */}
            <div className="absolute top-6 left-6 w-5 h-5 border-t-2 border-l-2 border-[#b45309] z-20" />
            <div className="absolute top-6 right-6 w-5 h-5 border-t-2 border-r-2 border-[#b45309] z-20" />
            <div className="absolute bottom-6 left-6 w-5 h-5 border-b-2 border-l-2 border-[#b45309] z-20" />
            <div className="absolute bottom-6 right-6 w-5 h-5 border-b-2 border-r-2 border-[#b45309] z-20" />

            {/* Inner Certificate Content Body */}
            <div className="relative z-20 ml-20 h-full flex flex-col justify-between text-center">
              
              {/* Brand Header */}
              <div className="flex items-center justify-center space-x-3 pt-1">
                <img 
                  src={company?.logo || company?.logoUrl || COMPANY_LOGO_URL} 
                  alt={`${compNameEn} Logo`} 
                  className="w-14 h-14 object-contain"
                />
                <div>
                  <p className="text-xs font-bold text-[#8b1d24] font-serif tracking-wide leading-tight">
                    {compNameAr}
                  </p>
                  <h3 className="text-xs font-black text-[#0b1c36] uppercase tracking-wider mt-0.5">
                    {compNameEn.toUpperCase()}
                  </h3>
                  <p className="text-[9px] text-slate-500 font-semibold tracking-wider">
                    {company?.city || 'Doha'}, {company?.country || 'State of Qatar'} • Commercial Registration No. {company?.crNumber || ''}
                  </p>
                </div>
              </div>

              {/* Title Section */}
              <div className="space-y-1">
                <h1 className="text-3xl font-black text-[#0b1c36] tracking-widest uppercase font-serif drop-shadow-sm">
                  {certData.title}
                </h1>
                <p className="text-xs font-bold text-[#c5a059] font-serif">
                  شهادة شكر وتقدير وتكريم الأداء المتميز
                </p>
                
                {/* Gold Flourish Divider */}
                <div className="flex items-center justify-center space-x-2 max-w-sm mx-auto my-1">
                  <div className="flex-1 h-0.5 bg-gradient-to-r from-transparent via-[#d4af37] to-[#d4af37]" />
                  <div className="w-2 h-2 bg-[#d4af37] rotate-45" />
                  <div className="flex-1 h-0.5 bg-gradient-to-l from-transparent via-[#d4af37] to-[#d4af37]" />
                </div>

                <p className="text-[10px] font-bold tracking-widest text-slate-500 uppercase">
                  {certData.subtitle}
                </p>
              </div>

              {/* Recipient Details */}
              <div className="py-1">
                <h2 className="text-2xl font-black text-[#8b1d24] font-serif tracking-wide">
                  {employee.name}
                </h2>
                <div className="w-56 h-0.5 bg-[#c5a059] mx-auto my-1.5" />
                <p className="text-xs font-bold text-slate-800">
                  <span>{employee.designation}</span> • 
                  <span className="text-slate-600 font-normal"> {employee.department}</span>
                  {employee.project ? <span className="text-slate-600 font-normal"> ({employee.project})</span> : ''}
                </p>
                <p className="text-[10px] font-mono text-slate-500 mt-0.5 font-medium">
                  Emp No: <strong className="text-slate-800">#{employee.empNo}</strong> | 
                  Qatar ID (QID): <strong className="text-slate-800">{employee.qid || 'N/A'}</strong>
                </p>
              </div>

              {/* Citation Body */}
              <p className="text-xs text-slate-600 max-w-xl mx-auto leading-relaxed italic px-4 font-serif">
                "{certData.citation}"
              </p>

              {/* Distinction Badges */}
              <div className="flex items-center justify-center gap-3">
                <div className="bg-amber-50 border border-amber-200 px-3 py-1 rounded-full text-[9px] font-bold text-amber-900 flex items-center space-x-1 shadow-sm">
                  <span className="text-amber-500">★</span>
                  <span>Corporate Merit Honor Roll (Rank #{certData.meritRank})</span>
                </div>
                <div className="bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full text-[9px] font-bold text-emerald-900 flex items-center space-x-1 shadow-sm">
                  <span className="text-emerald-500">✓</span>
                  <span>100% Attendance ({certData.attendanceDays} Days Logged • 0 Absences)</span>
                </div>
                <div className="bg-slate-50 border border-slate-200 px-3 py-1 rounded-full text-[9px] font-bold text-slate-800 flex items-center space-x-1 shadow-sm">
                  <span>⚖</span>
                  <span>Excellence Rating: {certData.weightedScore}% Weighted Score</span>
                </div>
              </div>

              {/* Signatures & Seal Grid */}
              <div className="grid grid-cols-3 items-end pt-3 border-t border-slate-200 mt-2 text-[10px]">
                
                {/* Left: Issue Details */}
                <div className="text-left text-slate-500 text-[9px] space-y-0.5">
                  <p className="font-bold text-slate-800">Certificate No:</p>
                  <p className="font-mono text-[10px] font-bold text-[#8b1d24]">{certData.certificateNo}</p>
                  <p>Issue Date: <strong className="text-slate-700">{certData.issueDate}</strong></p>
                  <p className="text-emerald-700 font-semibold text-[8px] flex items-center space-x-1">
                    <span>✓ Qatar HR Database Certified</span>
                  </p>
                </div>

                {/* Center: Gold Medallion */}
                <div className="flex flex-col items-center justify-center">
                  <div className="w-16 h-16 rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-amber-700 shadow-md border-2 border-dashed border-white flex flex-col items-center justify-center text-slate-950 relative">
                    <span className="text-xs">★</span>
                    <span className="text-[6px] font-black uppercase tracking-tighter leading-tight text-center">
                      {compShortUpper}<br/>EXCELLENCE
                    </span>
                  </div>
                  <div className="flex space-x-1 -mt-1.5">
                    <div className="w-2 h-4 bg-[#0b1c36]" style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%)' }} />
                    <div className="w-2 h-4 bg-[#8b1d24]" style={{ clipPath: 'polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%)' }} />
                  </div>
                </div>

                {/* Right: Dual Signatures */}
                <div className="flex justify-end space-x-6 text-center">
                  <div>
                    <p className="font-serif italic text-slate-800 text-sm h-6 leading-6">
                      {certData.signatory1Name}
                    </p>
                    <div className="w-28 h-0.5 bg-slate-400 mx-auto mb-1" />
                    <p className="font-bold text-[9px] text-slate-900 uppercase">{certData.signatory1Name}</p>
                    <p className="text-[8px] text-slate-500">{certData.signatory1Title}</p>
                  </div>

                  <div>
                    <p className="font-serif italic text-slate-800 text-sm h-6 leading-6">
                      {certData.signatory2Name}
                    </p>
                    <div className="w-28 h-0.5 bg-slate-400 mx-auto mb-1" />
                    <p className="font-bold text-[9px] text-slate-900 uppercase">{certData.signatory2Name}</p>
                    <p className="text-[8px] text-slate-500">{certData.signatory2Title}</p>
                  </div>
                </div>

              </div>

            </div>
          </div>

        </div>

        {/* Modal Action Bar (Hidden in Print) */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-800 text-xs print:hidden">
          <div className="text-slate-400 flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>Format optimized for standard A4 landscape printers and archival vector PDF export.</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-end sm:self-center">
            <button
              onClick={handleDownloadPDF}
              disabled={isGeneratingPdf}
              className="group bg-slate-800 hover:bg-slate-700 text-rose-300 border border-slate-700 font-bold px-3.5 py-2 rounded-xl transition flex items-center space-x-2 shadow disabled:opacity-50"
              title="Download vector PDF file"
            >
              <PdfDownloadIcon size={18} className={isGeneratingPdf ? 'animate-bounce' : ''} />
              <span>{isGeneratingPdf ? 'Exporting PDF...' : 'Download Vector PDF'}</span>
            </button>

            <button
              onClick={handlePrint}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-black px-4 py-2 rounded-xl transition flex items-center space-x-1.5 shadow"
              title="Direct Landscape Print"
            >
              <Printer className="w-4 h-4" />
              <span>Print Certificate (A4 Landscape)</span>
            </button>

            <button
              onClick={onClose}
              className="bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold px-4 py-2 rounded-xl transition"
            >
              Close
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
