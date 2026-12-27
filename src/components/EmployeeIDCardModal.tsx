import React, { useState, useEffect, useRef } from 'react';
import { Employee } from '../types';
import { useHR } from '../context/HRContext';
import { getEmployeeCategory, getCategoryStyle } from '../utils/categoryUtils';
import { buildEmployeeQRPayload, generateQRCodeDataURL } from '../utils/qrCodeGenerator';
import { EmployeePhotoUploader } from './EmployeePhotoUploader';
import { COMPANY_LOGO_URL } from './companyLogoData';
import { 
  printIDCardStandalone, 
  printBatchIDCardsStandalone, 
  downloadSingleIDCardPDF,
  downloadBatchIDCardsPDF
} from '../utils/idCardPdfGenerator';
import { DEFAULT_COMPANY_NAME_EN, getCompanyShortName } from '../utils/companyBrandSync';
import { 
  X, 
  Printer, 
  Download, 
  QrCode, 
  ShieldCheck, 
  CheckCircle2, 
  Building2, 
  User, 
  Phone, 
  Layers, 
  RefreshCw, 
  Eye,
  FileCheck,
  Sparkles,
  Award,
  Camera,
  Clock
} from 'lucide-react';
import { PdfDownloadIcon } from './FileDownloadIcons';

interface EmployeeIDCardModalProps {
  employee: Employee | null;
  isOpen: boolean;
  onClose: () => void;
  allEmployees?: Employee[];
}

export const EmployeeIDCardModal: React.FC<EmployeeIDCardModalProps> = ({
  employee,
  isOpen,
  onClose,
  allEmployees = []
}) => {
  const { company, updateEmployee } = useHR();
  const [selectedEmp, setSelectedEmp] = useState<Employee | null>(employee);
  const [cardSide, setCardSide] = useState<'both' | 'front' | 'back'>('both');
  const [orientation, setOrientation] = useState<'vertical' | 'horizontal'>('vertical');
  const [qrCodeUrl, setQrCodeUrl] = useState<string>('');
  const [isBatchMode, setIsBatchMode] = useState<boolean>(false);
  const [batchDept, setBatchDept] = useState<string>('All');
  const [batchQrs, setBatchQrs] = useState<Record<string, string>>({});
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  const [printStatus, setPrintStatus] = useState<string | null>(null);

  useEffect(() => {
    if (employee) {
      setSelectedEmp(employee);
    }
  }, [employee]);

  useEffect(() => {
    if (selectedEmp) {
      const payload = buildEmployeeQRPayload(selectedEmp, company?.name, company?.crNumber);
      generateQRCodeDataURL(payload, 280).then(url => {
        setQrCodeUrl(url);
      });
    }
  }, [selectedEmp, company?.name, company?.crNumber]);

  // Generate batch QR codes if in batch mode
  useEffect(() => {
    if (isBatchMode && allEmployees.length > 0) {
      const filtered = batchDept === 'All' 
        ? allEmployees 
        : allEmployees.filter(e => e.department === batchDept || e.project === batchDept);

      Promise.all(
        filtered.map(async emp => {
          const payload = buildEmployeeQRPayload(emp, company?.name, company?.crNumber);
          const url = await generateQRCodeDataURL(payload, 200);
          return { empNo: emp.empNo, url };
        })
      ).then(results => {
        const map: Record<string, string> = {};
        results.forEach(r => {
          map[r.empNo] = r.url;
        });
        setBatchQrs(map);
      });
    }
  }, [isBatchMode, batchDept, allEmployees, company?.name, company?.crNumber]);

  const cardCompanyName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const cardCompanyShort = getCompanyShortName(cardCompanyName).toUpperCase();
  const cardCompanySubtitle = cardCompanyName.toUpperCase().startsWith(cardCompanyShort)
    ? cardCompanyName.slice(cardCompanyShort.length).trim().toUpperCase()
    : '';
  const cardCr = company?.crNumber || '';
  const cardAddress = company?.address || '';
  const cardPhone = company?.phone || '';
  const cardEmail = company?.email || '';
  const cardWebsite = company?.website || '';

  if (!isOpen || (!selectedEmp && !isBatchMode)) return null;

  const currentEmp = selectedEmp || allEmployees[0];
  const cat = currentEmp ? getEmployeeCategory(currentEmp) : 'Worker';
  const catStyle = getCategoryStyle(cat);

  const batchList = batchDept === 'All'
    ? allEmployees
    : allEmployees.filter(e => e.department === batchDept || e.project === batchDept);

  const handlePrint = async () => {
    try {
      setPrintStatus('Opening high-definition badge print view...');
      document.body.classList.add('is-printing-id-card');
      if (isBatchMode) {
        await printBatchIDCardsStandalone(batchList, company);
      } else if (currentEmp) {
        await printIDCardStandalone(currentEmp, company, cardSide);
      }
      setTimeout(() => {
        setPrintStatus(null);
        document.body.classList.remove('is-printing-id-card');
      }, 5000);
    } catch (err) {
      console.error('Standalone print failed, triggering direct print', err);
      handleDirectBrowserPrint();
    }
  };

  const handleDirectBrowserPrint = () => {
    document.body.classList.add('is-printing-id-card');
    setPrintStatus('Opening browser print dialogue...');
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        document.body.classList.remove('is-printing-id-card');
        setPrintStatus(null);
      }, 2000);
    }, 150);
  };

  const handleDownloadPDF = async () => {
    try {
      setIsExportingPDF(true);
      if (isBatchMode) {
        await downloadBatchIDCardsPDF(batchList, company);
      } else if (currentEmp) {
        await downloadSingleIDCardPDF(currentEmp, company, cardSide);
      }
    } catch (err) {
      console.error('Error generating ID card PDF:', err);
    } finally {
      setIsExportingPDF(false);
    }
  };

  return (
    <div id="printable-id-card-modal-backdrop" className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-50 flex items-center justify-center p-3 md:p-6 overflow-y-auto print:p-0 print:bg-white print:static">
      <div 
        id="printable-id-card-modal-container"
        className="bg-slate-900 border border-slate-800 rounded-2xl max-w-4xl w-full p-6 space-y-6 shadow-2xl relative my-auto print:bg-white print:border-none print:shadow-none print:p-0 print:m-0 print:max-w-none"
      >
        
        {/* Modal Header Controls (Hidden on Print) */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between pb-4 border-b border-slate-800 gap-4 print:hidden">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center justify-center">
              <QrCode className="w-6 h-6 text-amber-400" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base md:text-lg font-bold text-white tracking-tight">
                  Official Employee ID Badge & QR Code
                </h2>
                <span className="bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold px-2 py-0.5 rounded border border-emerald-500/30 flex items-center space-x-1">
                  <ShieldCheck className="w-3 h-3" />
                  <span>DB Verifiable</span>
                </span>
              </div>
              <p className="text-xs text-slate-400">
                CR80 standard smart security badge with high-density database verification QR code
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2 self-end sm:self-center">
            {/* Batch Toggle */}
            <button
              onClick={() => setIsBatchMode(!isBatchMode)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition flex items-center space-x-1.5 ${
                isBatchMode 
                  ? 'bg-purple-600 text-white border-purple-500' 
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{isBatchMode ? 'Single Mode' : 'Batch Badges'}</span>
            </button>

            {/* PDF Download Button (Available in both single and batch modes) */}
            <button
              onClick={handleDownloadPDF}
              disabled={isExportingPDF}
              className="group bg-slate-800 hover:bg-slate-700 text-rose-300 border border-slate-700 font-bold px-3.5 py-1.5 rounded-xl text-xs transition flex items-center space-x-1.5 shadow disabled:opacity-50"
              title={isBatchMode ? `Download all ${batchList.length} badges as PDF` : "Download Vector PDF ID Badge"}
            >
              {isExportingPDF ? (
                <>
                  <Clock className="w-4 h-4 animate-spin text-rose-400" />
                  <span>Saving PDF...</span>
                </>
              ) : (
                <>
                  <PdfDownloadIcon size={16} />
                  <span>{isBatchMode ? `Download PDF (${batchList.length})` : 'Download PDF'}</span>
                </>
              )}
            </button>

            {/* Print Button */}
            <button
              onClick={handlePrint}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
              title={isBatchMode ? `Print all ${batchList.length} badges` : "Print ID Badge"}
            >
              <Printer className="w-4 h-4" />
              <span>{isBatchMode ? `Print All (${batchList.length})` : 'Print Badge'}</span>
            </button>

            {/* Direct In-Page Print Fallback */}
            <button
              onClick={handleDirectBrowserPrint}
              className="bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 px-3 py-1.5 rounded-xl text-xs font-semibold transition"
              title="Print directly using browser print dialogue"
            >
              Direct Print
            </button>

            {/* Close Button */}
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {printStatus && (
          <div className="bg-emerald-950/40 border border-emerald-500/30 p-2.5 rounded-xl text-xs text-emerald-300 flex items-center space-x-2 print:hidden">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{printStatus}</span>
          </div>
        )}

        {/* Toolbar & Filters (Hidden on Print) */}
        {!isBatchMode ? (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs bg-slate-950/60 p-3 rounded-xl border border-slate-800 print:hidden">
            {/* Employee Selector */}
            <div className="flex items-center space-x-2">
              <span className="text-slate-400 font-medium">Select Staff:</span>
              <select
                value={currentEmp?.id || ''}
                onChange={e => {
                  const found = allEmployees.find(emp => emp.id === e.target.value);
                  if (found) setSelectedEmp(found);
                }}
                className="bg-slate-800 border border-slate-700 text-slate-100 rounded-lg px-2.5 py-1 text-xs focus:outline-none"
              >
                {allEmployees.map(emp => (
                  <option key={emp.id} value={emp.id}>
                    {emp.empNo} — {emp.name} ({emp.designation})
                  </option>
                ))}
              </select>
            </div>

            {/* View Sides */}
            <div className="flex items-center space-x-1 bg-slate-900 p-1 rounded-lg border border-slate-800">
              <button
                onClick={() => setCardSide('both')}
                className={`px-2.5 py-1 rounded text-xs font-medium transition ${
                  cardSide === 'both' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                Front & Back
              </button>
              <button
                onClick={() => setCardSide('front')}
                className={`px-2.5 py-1 rounded text-xs font-medium transition ${
                  cardSide === 'front' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                Front Only
              </button>
              <button
                onClick={() => setCardSide('back')}
                className={`px-2.5 py-1 rounded text-xs font-medium transition ${
                  cardSide === 'back' ? 'bg-amber-500 text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                Back Only
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs bg-purple-950/30 p-3 rounded-xl border border-purple-500/30 print:hidden">
            <div className="flex items-center space-x-2">
              <span className="text-purple-200 font-medium">Filter Batch by Department / Project:</span>
              <select
                value={batchDept}
                onChange={e => setBatchDept(e.target.value)}
                className="bg-slate-800 border border-slate-700 text-slate-100 rounded-lg px-2.5 py-1 text-xs focus:outline-none"
              >
                <option value="All">All Departments ({allEmployees.length} Cards)</option>
                {Array.from(new Set(allEmployees.map(e => {
                  if (typeof e.department === 'object' && e.department !== null) {
                    return (e.department as any).name || (e.department as any).code || 'Site Operations';
                  }
                  return String(e.department || '');
                }))).filter(Boolean).map(d => (
                  <option key={String(d)} value={String(d)}>{String(d)}</option>
                ))}
                {Array.from(new Set(allEmployees.map(e => {
                  if (typeof e.project === 'object' && e.project !== null) {
                    return (e.project as any).name || (e.project as any).code || '';
                  }
                  return String(e.project || '');
                }))).filter(Boolean).map(p => (
                  <option key={String(p)} value={String(p)}>Project: {String(p)}</option>
                ))}
              </select>
            </div>
            <div className="text-xs text-purple-300 font-medium">
              Generating {batchList.length} ID Badges (Print ready A4 grid)
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* SINGLE BADGE PREVIEW & CANVAS */}
        {/* ========================================================================= */}
        {!isBatchMode && currentEmp && (
          <div id="printable-id-card-area" className="flex flex-col md:flex-row items-center justify-center gap-8 py-4 print:py-0 print:gap-4">
            
            {/* FRONT SIDE CARD (CR80: 85.6mm x 53.98mm approx 320px x 490px vertical) */}
            {(cardSide === 'both' || cardSide === 'front') && (
              <div className="w-[310px] min-h-[470px] bg-white rounded-2xl border-2 border-slate-300 shadow-2xl overflow-hidden flex flex-col justify-between text-slate-900 relative select-none print:shadow-none print:border-slate-800 print:break-inside-avoid">
                
                {/* Top Maroon Header with Official Brand Logo & Sub-banner */}
                <div className="bg-[#8B1D24] text-white p-3 pt-3.5 text-center relative shadow-sm">
                  {/* Subtle Qatar Geometric Pattern overlay */}
                  <div className="flex items-center justify-between px-1">
                    <img 
                      src={company?.logo || COMPANY_LOGO_URL} 
                      alt={`${cardCompanyName} Logo`} 
                      className="w-10 h-10 object-contain filter brightness-0 invert"
                    />
                    <div className="text-right">
                      <div className="text-xs font-black tracking-tight leading-none uppercase">{cardCompanyShort}</div>
                      {cardCompanySubtitle && (
                        <div className="text-[7.5px] font-bold text-amber-200 tracking-tight mt-0.5">{cardCompanySubtitle}</div>
                      )}
                      <div className="text-[6.5px] text-slate-200 mt-0.5">C.R. No: {cardCr} • Doha, Qatar</div>
                    </div>
                  </div>

                  {/* Category Ribbon */}
                  <div className={`mt-2 py-0.5 px-3 rounded-full text-[8.5px] font-extrabold uppercase tracking-widest text-center shadow-inner ${
                    cat === 'Management' ? 'bg-purple-900 text-purple-100 border border-purple-400' :
                    cat === 'Staff' ? 'bg-blue-900 text-blue-100 border border-blue-400' :
                    'bg-amber-600 text-white border border-amber-300'
                  }`}>
                    {cat} IDENTITY CARD
                  </div>
                </div>

                {/* Body Content */}
                <div className="p-4 flex-1 flex flex-col items-center justify-between text-center space-y-2">
                  
                  {/* Photo / Avatar with Category Ring & Instant Uploader */}
                  <div className="relative mt-1">
                    <div className={`w-24 h-24 rounded-2xl bg-slate-100 border-2 p-0.5 overflow-hidden flex items-center justify-center text-slate-700 font-black text-2xl shadow-md ${
                      cat === 'Management' ? 'border-purple-600 text-purple-900' :
                      cat === 'Staff' ? 'border-blue-600 text-blue-900' :
                      'border-amber-600 text-amber-900'
                    }`}>
                      {currentEmp.photoUrl ? (
                        <img 
                          src={currentEmp.photoUrl} 
                          alt={currentEmp.name} 
                          className="w-full h-full object-cover object-center rounded-xl"
                          onError={(e) => {
                            (e.target as HTMLElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        <span>{currentEmp.name.split(' ').map(n => n[0]).join('').slice(0, 2)}</span>
                      )}
                    </div>
                    <div className="absolute -bottom-2 -right-1 bg-emerald-600 text-white rounded-full p-1 border-2 border-white shadow">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </div>

                    {/* Quick In-Modal Photo Editor Trigger */}
                    <div className="absolute -top-1 -right-2 print:hidden">
                      <EmployeePhotoUploader
                        currentPhotoUrl={currentEmp.photoUrl}
                        employeeName={currentEmp.name}
                        category={cat}
                        size="sm"
                        onPhotoChange={(newUrl) => {
                          const updated = { ...currentEmp, photoUrl: newUrl };
                          setSelectedEmp(updated);
                          updateEmployee(currentEmp.id, { photoUrl: newUrl });
                        }}
                      />
                    </div>
                  </div>

                  {/* Employee Name & Job Designation */}
                  <div className="space-y-0.5 w-full">
                    <h3 className="font-extrabold text-sm text-slate-900 leading-tight uppercase truncate px-1" title={currentEmp.name}>
                      {currentEmp.name}
                    </h3>
                    <p className="text-[11px] font-bold text-[#8B1D24] uppercase truncate">
                      {currentEmp.designation}
                    </p>
                    <p className="text-[9.5px] text-slate-600 font-medium">
                      {currentEmp.department}
                    </p>
                  </div>

                  {/* Identity Data Matrix Grid */}
                  <div className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-[9.5px] space-y-1 text-left font-sans">
                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 font-medium">Employee No:</span>
                      <span className="font-mono font-bold text-slate-900">{currentEmp.empNo}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 font-medium">Qatar ID (QID):</span>
                      <span className="font-mono font-bold text-slate-900">{currentEmp.qid || 'N/A'}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 font-medium">Project Site:</span>
                      <span className="font-semibold text-slate-800 truncate max-w-[130px]">{currentEmp.project || 'General Operations'}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 font-medium">Joined / Expiry:</span>
                      <span className="font-mono text-[8.5px] text-slate-700">{currentEmp.doj} / {currentEmp.qidExpiry}</span>
                    </div>
                  </div>

                  {/* Embedded Dynamic QR Code */}
                  <div className="flex items-center justify-between w-full pt-1 px-1 border-t border-slate-200">
                    <div className="text-left space-y-0.5">
                      <div className="text-[7.5px] font-bold text-slate-500 uppercase tracking-tighter">VALIDATION CODE</div>
                      <div className="font-mono text-[8px] font-black text-[#8B1D24]">
                        {buildEmployeeQRPayload(currentEmp).hash}
                      </div>
                      <div className="text-[6.5px] text-emerald-700 font-bold flex items-center space-x-0.5">
                        <ShieldCheck className="w-2.5 h-2.5" />
                        <span>Qatar Labour Verified</span>
                      </div>
                    </div>

                    {qrCodeUrl ? (
                      <img 
                        src={qrCodeUrl} 
                        alt="Employee Verification QR Code" 
                        className="w-14 h-14 border border-slate-300 rounded p-0.5 bg-white shadow-sm"
                      />
                    ) : (
                      <div className="w-14 h-14 bg-slate-100 flex items-center justify-center text-[8px] text-slate-400">
                        Generating...
                      </div>
                    )}
                  </div>

                </div>

                {/* Bottom Red Footer Strip */}
                <div className="bg-[#8B1D24] text-white py-1 px-3 text-center text-[7px] font-bold tracking-wider uppercase">
                  State of Qatar • ISO 9001:2015 Certified Company
                </div>
              </div>
            )}

            {/* BACK SIDE CARD */}
            {(cardSide === 'both' || cardSide === 'back') && (
              <div className="w-[310px] min-h-[470px] bg-white rounded-2xl border-2 border-slate-300 shadow-2xl overflow-hidden flex flex-col justify-between text-slate-900 relative select-none print:shadow-none print:border-slate-800 print:break-inside-avoid">
                
                {/* Magnetic Strip Representation */}
                <div className="w-full h-8 bg-slate-900 mt-3" />

                {/* Back Content */}
                <div className="p-4 flex-1 flex flex-col justify-between text-[8.5px] space-y-2">
                  
                  {/* Terms & Conditions */}
                  <div className="space-y-1 text-slate-700 leading-tight">
                    <p className="font-bold text-slate-900 uppercase text-[9px] border-b border-slate-300 pb-0.5">
                      Terms of Identification Card
                    </p>
                    <p>1. This card is the property of <strong className="text-slate-900">{cardCompanyName}</strong></p>
                    <p>2. The cardholder must carry and visibly display this badge on all client project sites and company premises.</p>
                    <p>3. If found, please return this card to the HR Directorate or drop it in any Qatar Post mailbox.</p>
                  </div>

                  {/* Company Address & Emergency Contacts */}
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2 space-y-1 text-slate-800">
                    <div className="font-bold text-[#8B1D24] text-[9px] uppercase">
                      {cardCompanyName} Head Office
                    </div>
                    <p>📍 {cardAddress}</p>
                    <p>📞 Phone: <span className="font-mono font-bold">{cardPhone}</span></p>
                    <p>✉️ Email: <span className="font-mono">{cardEmail}</span> | <span className="font-mono">{cardWebsite}</span></p>
                    <p>💳 Commercial Registration: <span className="font-bold font-mono">{cardCr}</span></p>
                  </div>

                  {/* Barcode Graphic of EmpNo */}
                  <div className="flex flex-col items-center justify-center p-1 bg-white border border-slate-300 rounded">
                    {/* Simulated Code 128 Barcode */}
                    <div className="flex items-center space-x-0.5 h-7">
                      {Array.from({ length: 38 }).map((_, i) => (
                        <div 
                          key={i} 
                          className={`bg-slate-950 ${i % 3 === 0 ? 'w-1' : i % 5 === 0 ? 'w-0.5' : 'w-1.5'} h-full`} 
                        />
                      ))}
                    </div>
                    <span className="font-mono font-bold text-[8.5px] text-slate-800 mt-0.5 tracking-widest">
                      *{currentEmp.empNo}*
                    </span>
                  </div>

                  {/* Signatures & Certification Badges */}
                  <div className="flex items-center justify-between pt-1 border-t border-slate-300">
                    <div className="text-left">
                      <div className="w-20 h-6 border-b border-dashed border-slate-500 flex items-end">
                        <span className="font-serif italic text-[7.5px] text-slate-600">Authorized Signatory</span>
                      </div>
                      <span className="text-[7px] font-bold text-slate-600 uppercase block">HR Director</span>
                    </div>

                    <div className="text-right">
                      <div className="text-[7px] font-bold text-slate-800">ISO 9001:2015</div>
                      <div className="text-[6.5px] text-slate-500">Certified Quality Standard</div>
                    </div>
                  </div>

                </div>

                {/* Bottom Strip */}
                <div className="bg-slate-900 text-white py-1 px-3 text-center text-[7px] font-medium tracking-wider">
                  EMERGENCY HELPLINE: 
                </div>
              </div>
            )}

          </div>
        )}

        {/* ========================================================================= */}
        {/* BATCH PRINT GRID VIEW */}
        {/* ========================================================================= */}
        {isBatchMode && (
          <div className="py-2 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 max-h-[600px] overflow-y-auto p-2 print:grid-cols-2 print:max-h-none print:overflow-visible print:gap-4">
              {batchList.map(emp => {
                const empCat = getEmployeeCategory(emp);
                const empQr = batchQrs[emp.empNo];
                return (
                  <div 
                    key={emp.id} 
                    className="w-full bg-white rounded-xl border border-slate-300 shadow-md p-3 text-slate-900 text-[10px] space-y-2 relative flex flex-col justify-between print:shadow-none print:border-slate-800 print:break-inside-avoid"
                  >
                    {/* Header */}
                    <div className="bg-[#8B1D24] text-white p-2 rounded-lg flex items-center justify-between">
                      <div className="flex items-center space-x-1.5">
                        <img 
                          src={COMPANY_LOGO_URL} 
                          alt="Logo" 
                          className="w-6 h-6 object-contain filter brightness-0 invert" 
                        />
                        <div className="leading-tight">
                          <p className="font-extrabold text-[9px] uppercase">ANUPOM</p>
                          <p className="text-[6.5px] text-amber-200"></p>
                        </div>
                      </div>
                      <span className="bg-white/20 text-white text-[7px] font-bold px-1.5 py-0.5 rounded uppercase">
                        {empCat}
                      </span>
                    </div>

                    {/* Body */}
                    <div className="flex items-center space-x-2.5">
                      <div className="w-14 h-14 rounded-xl bg-slate-100 border border-slate-300 font-bold text-base flex items-center justify-center text-slate-800 shrink-0 overflow-hidden">
                        {emp.photoUrl ? (
                          <img 
                            src={emp.photoUrl} 
                            alt={emp.name} 
                            className="w-full h-full object-cover object-center" 
                            onError={(e) => {
                              (e.target as HTMLElement).style.display = 'none';
                            }}
                          />
                        ) : (
                          <span>{emp.name.split(' ').map(n => n[0]).join('').slice(0, 2)}</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-black text-slate-900 text-xs truncate uppercase">{emp.name}</p>
                        <p className="text-[9px] font-bold text-[#8B1D24] truncate uppercase">{emp.designation}</p>
                        <p className="text-[8px] text-slate-600 truncate">{emp.department}</p>
                        <p className="text-[8px] font-mono text-slate-800 font-semibold mt-0.5">Emp: {emp.empNo} | QID: {emp.qid || 'N/A'}</p>
                      </div>
                    </div>

                    {/* Footer with QR */}
                    <div className="flex items-center justify-between pt-1 border-t border-slate-200">
                      <div className="text-[7px] text-slate-600">
                        <p className="font-bold text-emerald-700">✓ Qatar DB Verifiable</p>
                        <p className="font-mono">{buildEmployeeQRPayload(emp).hash}</p>
                      </div>
                      {empQr && (
                        <img src={empQr} alt="QR" className="w-10 h-10 border border-slate-300 rounded p-0.5" />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Footer Actions (Hidden on Print) */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-800 text-xs print:hidden">
          <div className="text-slate-400 flex items-center space-x-1.5">
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>QR Codes encode encrypted cryptographic verification signatures for on-site security inspection.</span>
          </div>

          <div className="flex items-center space-x-2">
            {!isBatchMode && (
              <button
                onClick={handleDownloadPDF}
                disabled={isExportingPDF}
                className="group bg-slate-800 hover:bg-slate-700 text-rose-300 border border-slate-700 font-bold px-4 py-2 rounded-xl transition flex items-center space-x-1.5 shadow disabled:opacity-50"
              >
                {isExportingPDF ? (
                  <>
                    <Clock className="w-4 h-4 animate-spin text-rose-400" />
                    <span>Generating PDF...</span>
                  </>
                ) : (
                  <>
                    <PdfDownloadIcon size={16} />
                    <span>Download PDF</span>
                  </>
                )}
              </button>
            )}
            <button
              onClick={handlePrint}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2 rounded-xl transition flex items-center space-x-1.5 shadow"
            >
              <Printer className="w-4 h-4" />
              <span>Print {isBatchMode ? `All ${batchList.length} Badges` : 'ID Card'}</span>
            </button>
            <button
              onClick={onClose}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-4 py-2 rounded-xl font-semibold transition"
            >
              Close
            </button>
          </div>
        </div>

      </div>
    </div>
  );
};
