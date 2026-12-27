import React, { useState, useEffect } from 'react';
import { 
  X, 
  Printer, 
  Download, 
  ShieldCheck, 
  CheckCircle2, 
  Building2, 
  FileCheck2,
  FolderPlus
} from 'lucide-react';
import { SeparationRequest } from '../types';
import { useHR } from '../context/HRContext';
import { generateDCFPrintHTML, printHTMLDocument } from '../utils/separationPdfGenerator';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

interface DCFPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  separationRequest: SeparationRequest | null;
}

export const DCFPrintModal: React.FC<DCFPrintModalProps> = ({
  isOpen,
  onClose,
  separationRequest
}) => {
  const { company, addDocument } = useHR();
  const [htmlContent, setHtmlContent] = useState<string>('');
  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!separationRequest || !separationRequest.dcf) return;
    generateDCFPrintHTML(separationRequest, company).then(html => {
      setHtmlContent(html);
    });
  }, [separationRequest, company]);

  if (!isOpen || !separationRequest || !separationRequest.dcf) return null;

  const dcf = separationRequest.dcf;

  const handlePrint = async () => {
    setIsPrinting(true);
    try {
      await printHTMLDocument(htmlContent);
    } catch (e) {
      console.error('Print DCF error', e);
    } finally {
      setIsPrinting(false);
    }
  };

  const handleSaveToVault = () => {
    try {
      addDocument({
        employeeId: separationRequest.employeeId,
        title: `Departmental Clearance Form (DCF) - ${dcf.dcfNumber}`,
        category: 'Legal',
        documentNumber: dcf.dcfNumber,
        issueDate: dcf.clearedDate || dcf.generatedDate,
        expiryDate: '2099-12-31',
        issuingAuthority: `${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} HR & Administration`,
        fileName: `${dcf.dcfNumber.replace(/\//g, '_')}_Departmental_Clearance.pdf`,
        fileSize: '185 KB',
        fileType: 'application/pdf',
        fileUrl: '#',
        status: 'Active',
        notes: `Official Departmental Clearance Form with 5 departmental sign-offs (Site, Store, IT, Accounts, HR). All Cleared: ${dcf.allCleared ? 'YES' : 'NO'}`
      });

      setSaveSuccess(`✓ Saved DCF to Employee Document Vault for ${separationRequest.employeeName}`);
      setTimeout(() => setSaveSuccess(null), 4000);
    } catch (err: any) {
      console.error(err);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-4xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden my-4">
        
        {/* Top Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800 bg-slate-950/70 shrink-0">
          <div className="flex items-center space-x-3">
            <div className={`p-2.5 rounded-xl border ${dcf.allCleared ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' : 'bg-amber-500/10 border-amber-500/30 text-amber-400'}`}>
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-100 flex items-center space-x-2">
                <span>Departmental Clearance Form (DCF)</span>
                <span className="text-xs font-mono font-normal text-cyan-400 bg-cyan-950/80 px-2 py-0.5 rounded border border-cyan-800">
                  {dcf.dcfNumber}
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Mandatory 5-Department Sign-off Sheet • Surrender of Site, Store/Assets, IT, Accounts & HR Assets
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Toolbar */}
        <div className="bg-slate-950/50 border-b border-slate-800 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          <div className="flex items-center space-x-2">
            <span className={`px-2.5 py-1 rounded-full font-bold text-[11px] border ${
              dcf.allCleared 
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30' 
                : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
            }`}>
              {dcf.allCleared ? '✓ 100% Cleared (All 5 Departments Signed)' : '⚠ In Progress (Sign-offs Pending)'}
            </span>
            <span className="text-slate-400">Employee: <strong>{separationRequest.employeeName}</strong> (#{separationRequest.empNo})</span>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={handleSaveToVault}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-3 py-1.5 rounded-lg border border-slate-700 font-semibold transition flex items-center space-x-1.5"
            >
              <FolderPlus className="w-3.5 h-3.5 text-amber-400" />
              <span>Save to Vault</span>
            </button>

            <button
              onClick={handlePrint}
              disabled={isPrinting}
              className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-1.5 rounded-lg font-bold transition flex items-center space-x-1.5 shadow-md shadow-emerald-900/30"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isPrinting ? 'Printing...' : 'Print Official DCF'}</span>
            </button>
          </div>
        </div>

        {saveSuccess && (
          <div className="bg-emerald-500/10 border-b border-emerald-500/20 px-5 py-2 text-xs text-emerald-400 flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{saveSuccess}</span>
          </div>
        )}

        {/* Live A4 Frame */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-950 flex justify-center">
          <div className="w-full max-w-[800px] bg-white text-slate-900 rounded-lg shadow-xl overflow-hidden min-h-[750px]">
            <iframe
              srcDoc={htmlContent}
              title="Official DCF Preview"
              className="w-full h-[750px] border-0"
            />
          </div>
        </div>

        {/* Footnote */}
        <div className="p-3 border-t border-slate-800 bg-slate-950/70 text-center text-[11px] text-slate-500 shrink-0">
          This document is generated automatically under ISO 9001 quality compliance and Qatar Labour Law No. 14 of 2004.
        </div>

      </div>
    </div>
  );
};
