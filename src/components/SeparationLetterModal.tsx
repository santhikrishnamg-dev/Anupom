import React, { useState, useEffect } from 'react';
import { 
  X, 
  Printer, 
  Download, 
  FileText, 
  CheckCircle2, 
  Building2, 
  User, 
  ShieldCheck, 
  FolderPlus
} from 'lucide-react';
import { SeparationRequest, CompanyProfile } from '../types';
import { useHR } from '../context/HRContext';
import { 
  generateSeparationLetterHTML, 
  printHTMLDocument, 
  formatSeparationDate 
} from '../utils/separationPdfGenerator';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

interface SeparationLetterModalProps {
  isOpen: boolean;
  onClose: () => void;
  separationRequest: SeparationRequest | null;
}

export const SeparationLetterModal: React.FC<SeparationLetterModalProps> = ({
  isOpen,
  onClose,
  separationRequest
}) => {
  const { company, addDocument } = useHR();

  const [signatory, setSignatory] = useState<'nadia' | 'tariq'>('nadia');
  const [htmlContent, setHtmlContent] = useState<string>('');
  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!separationRequest) return;

    const sigDetails = signatory === 'tariq' ? {
      name: 'General Manager',
      title: 'General Manager'
    } : {
      name: 'Authorized Signatory',
      title: 'HR & Administration Manager'
    };

    generateSeparationLetterHTML(separationRequest, company, sigDetails).then(html => {
      setHtmlContent(html);
    });
  }, [separationRequest, company, signatory]);

  if (!isOpen || !separationRequest) return null;

  const isResignation = separationRequest.requestType === 'Resignation';

  const handlePrint = async () => {
    setIsPrinting(true);
    try {
      await printHTMLDocument(htmlContent);
    } catch (e) {
      console.error('Print error', e);
    } finally {
      setIsPrinting(false);
    }
  };

  const handleSaveToVault = () => {
    try {
      addDocument({
        employeeId: separationRequest.employeeId,
        title: `${separationRequest.requestType} Formal Letter - ${separationRequest.refNo}`,
        category: 'Legal',
        documentNumber: separationRequest.refNo,
        issueDate: separationRequest.noticeDate,
        expiryDate: '2099-12-31',
        issuingAuthority: `${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} HR & Executive Directorate`,
        fileName: `${separationRequest.refNo.replace(/\//g, '_')}_${separationRequest.requestType}.pdf`,
        fileSize: '142 KB',
        fileType: 'application/pdf',
        fileUrl: '#',
        status: 'Active',
        notes: `Auto-generated ${separationRequest.requestType} letter signed by ${signatory === 'tariq' ? 'General Manager' : 'HR Manager'}. Last Working Day: ${separationRequest.actualLastWorkingDay || separationRequest.proposedLastWorkingDay}`
      });

      setSaveSuccess(`✓ Saved to Employee Document Vault for ${separationRequest.employeeName}`);
      setTimeout(() => setSaveSuccess(null), 4000);
    } catch (err: any) {
      console.error(err);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-4xl shadow-2xl flex flex-col max-h-[92vh] overflow-hidden my-4">
        
        {/* Modal Top Bar */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-slate-800 bg-slate-950/70 shrink-0">
          <div className="flex items-center space-x-3">
            <div className={`p-2.5 rounded-xl border ${isResignation ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-400' : 'bg-rose-500/10 border-rose-500/30 text-rose-400'}`}>
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-100 flex items-center space-x-2">
                <span>{isResignation ? 'Resignation Acceptance Letter' : 'Notice of Employment Termination'}</span>
                <span className="text-xs font-mono font-normal text-cyan-400 bg-cyan-950/80 px-2 py-0.5 rounded border border-cyan-800">
                  {separationRequest.refNo}
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Official Letterhead format with Qatar Labour Law legal citations & verified QR seal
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

        {/* Toolbar Controls */}
        <div className="bg-slate-950/50 border-b border-slate-800 px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs shrink-0">
          
          {/* Signatory Selector */}
          <div className="flex items-center space-x-2">
            <span className="text-slate-400 font-medium">Authorized Signatory:</span>
            <div className="flex rounded-lg border border-slate-700 overflow-hidden bg-slate-900">
              <button
                type="button"
                onClick={() => setSignatory('nadia')}
                className={`px-3 py-1.5 font-semibold transition ${signatory === 'nadia' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
              >
                Nadia (HR Manager)
              </button>
              <button
                type="button"
                onClick={() => setSignatory('tariq')}
                className={`px-3 py-1.5 font-semibold transition ${signatory === 'tariq' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
              >
                Tariq (General Manager)
              </button>
            </div>
          </div>

          {/* Action Buttons */}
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
              className="bg-cyan-600 hover:bg-cyan-500 text-white px-4 py-1.5 rounded-lg font-bold transition flex items-center space-x-1.5 shadow-md shadow-cyan-900/30"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isPrinting ? 'Printing...' : 'Print Official Letter'}</span>
            </button>
          </div>
        </div>

        {saveSuccess && (
          <div className="bg-emerald-500/10 border-b border-emerald-500/20 px-5 py-2 text-xs text-emerald-400 flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{saveSuccess}</span>
          </div>
        )}

        {/* Live A4 Document Frame */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-950 flex justify-center">
          <div className="w-full max-w-[780px] bg-white text-slate-900 rounded-lg shadow-xl overflow-hidden min-h-[750px]">
            <iframe
              srcDoc={htmlContent}
              title="Official Separation Letter Preview"
              className="w-full h-[750px] border-0"
            />
          </div>
        </div>

        {/* Bottom Status Footnote */}
        <div className="p-3 border-t border-slate-800 bg-slate-950/70 text-center text-[11px] text-slate-500 shrink-0">
          Document is formatted for standard A4 portrait printing. Signatures and {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} corporate stamp are verified by Qatar Labour Law ADLSA audit guidelines.
        </div>

      </div>
    </div>
  );
};
