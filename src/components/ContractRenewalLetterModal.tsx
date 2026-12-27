import React, { useState, useEffect } from 'react';
import { 
  X, 
  Printer, 
  Download, 
  FileCheck, 
  CheckCircle2, 
  Calendar, 
  Building2, 
  User, 
  ShieldCheck, 
  AlertTriangle,
  FileText,
  DollarSign,
  Clock,
  Sparkles,
  QrCode,
  Share2
} from 'lucide-react';
import { Employee, CompanyProfile } from '../types';
import { useHR } from '../context/HRContext';
import { PdfDownloadIcon } from './FileDownloadIcons';
import { 
  generateContractRenewalHTML, 
  printContractRenewalLetter, 
  downloadContractRenewalPdf,
  formatFullDate,
  calculateTenure,
  generateRenewalRefNo
} from '../utils/contractRenewalPdfGenerator';
import { COMPANY_LOGO_URL, COMPANY_LOGO_DATA_URL } from './companyLogoData';
import { 
  OFFICIAL_HR_SIGNATURE_URL, 
  OFFICIAL_GM_SIGNATURE_URL, 
  OFFICIAL_SEAL_IMG_URL 
} from './OfficialLetterHead';
import {
  DEFAULT_COMPANY_NAME_EN,
  DEFAULT_COMPANY_NAME_AR,
  translateCompanyNameToArabic,
} from '../utils/companyBrandSync';

interface ContractRenewalLetterModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee: Employee | null;
  onSavedToVault?: () => void;
  onMarkNoticeServed?: (empId: string, refNo: string, noticeDate: string) => void;
}

export const ContractRenewalLetterModal: React.FC<ContractRenewalLetterModalProps> = ({
  isOpen,
  onClose,
  employee,
  onSavedToVault,
  onMarkNoticeServed
}) => {
  const { company, addDocument, currentUser } = useHR();

  // Form & Customization States
  const [noticeDate, setNoticeDate] = useState<string>('');
  const [proposedDurationYears, setProposedDurationYears] = useState<number>(1);
  const [proposedContractType, setProposedContractType] = useState<'limited' | 'unlimited'>('limited');
  const [renewalStartDate, setRenewalStartDate] = useState<string>('');
  const [revisedBasic, setRevisedBasic] = useState<number>(0);
  const [revisedHousing, setRevisedHousing] = useState<number>(0);
  const [revisedTransport, setRevisedTransport] = useState<number>(0);
  const [revisedFood, setRevisedFood] = useState<number>(0);
  const [revisedOther, setRevisedOther] = useState<number>(0);
  const [signatoryId, setSignatoryId] = useState<string>('nadia');
  const [customNotes, setCustomNotes] = useState<string>('');

  // UI States
  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [isSavingDoc, setIsSavingDoc] = useState<boolean>(false);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Initialize values when employee changes or modal opens
  useEffect(() => {
    if (!employee) return;

    // Notice date calculation: 30 days prior to QID expiry or today
    const todayStr = '2026-08-24'; // Standard system anchor date
    let defaultNoticeDate = todayStr;
    if (employee.qidExpiry) {
      const qidExp = new Date(employee.qidExpiry);
      const thirtyDaysBefore = new Date(qidExp);
      thirtyDaysBefore.setDate(thirtyDaysBefore.getDate() - 30);
      defaultNoticeDate = thirtyDaysBefore.toISOString().split('T')[0];
    }
    setNoticeDate(defaultNoticeDate);

    // Renewal start date: Day after current QID expiry
    if (employee.qidExpiry) {
      const qidExp = new Date(employee.qidExpiry);
      const dayAfter = new Date(qidExp);
      dayAfter.setDate(dayAfter.getDate() + 1);
      setRenewalStartDate(dayAfter.toISOString().split('T')[0]);
    } else {
      setRenewalStartDate('2026-10-01');
    }

    setProposedContractType(employee.contractType || 'limited');
    setProposedDurationYears(employee.contractType === 'unlimited' ? 0 : 1);
    setRevisedBasic(employee.basicSalary || 0);
    setRevisedHousing(employee.housingAllowance || 0);
    setRevisedTransport(employee.transportAllowance || 0);
    setRevisedFood(employee.foodAllowance || 0);
    setRevisedOther(employee.otherAllowance || 0);
    setSignatoryId('nadia');
    setActionSuccess(null);
  }, [employee, isOpen]);

  if (!isOpen || !employee) return null;

  const compNameEn = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
  const compNameAr = company?.nameArabic?.trim() || (company?.name?.trim() ? translateCompanyNameToArabic(company.name.trim()) : DEFAULT_COMPANY_NAME_AR);
  const grossSalary = revisedBasic + revisedHousing + revisedTransport + revisedFood + revisedOther;
  const signatoryName = signatoryId === 'tariq' ? 'General Manager' : 'Authorized Signatory';
  const signatoryTitle = signatoryId === 'tariq' ? 'General Manager' : 'HR & Admin Manager';
  const signatureUrl = signatoryId === 'tariq' ? OFFICIAL_GM_SIGNATURE_URL : OFFICIAL_HR_SIGNATURE_URL;
  const tenure = calculateTenure(employee.doj, noticeDate);
  const refNo = generateRenewalRefNo(employee.empNo, noticeDate);

  // Renewal End Date
  let renewalEndDate = '';
  if (proposedContractType === 'limited' && proposedDurationYears > 0 && renewalStartDate) {
    const endObj = new Date(renewalStartDate);
    endObj.setFullYear(endObj.getFullYear() + proposedDurationYears);
    endObj.setDate(endObj.getDate() - 1);
    renewalEndDate = endObj.toISOString().split('T')[0];
  }

  const letterOptions = {
    noticeDate,
    proposedDurationYears,
    proposedContractType,
    renewalStartDate,
    renewalEndDate,
    revisedBasicSalary: revisedBasic,
    revisedHousingAllowance: revisedHousing,
    revisedTransportAllowance: revisedTransport,
    revisedFoodAllowance: revisedFood,
    revisedOtherAllowance: revisedOther,
    signatoryName,
    signatoryTitle,
    customNotes,
    refNo
  };

  // Print Handler
  const handlePrint = async () => {
    setIsPrinting(true);
    try {
      await printContractRenewalLetter(employee, letterOptions, company);
      if (onMarkNoticeServed) {
        onMarkNoticeServed(employee.id, refNo, noticeDate);
      }
      setActionSuccess('Print dialog initialized. Official renewal notice rendered.');
      setTimeout(() => setActionSuccess(null), 4000);
    } catch (e) {
      console.error(e);
    } finally {
      setIsPrinting(false);
    }
  };

  // PDF Download Handler
  const handleDownloadPdf = async () => {
    setIsDownloading(true);
    try {
      await downloadContractRenewalPdf(employee, letterOptions, company);
      if (onMarkNoticeServed) {
        onMarkNoticeServed(employee.id, refNo, noticeDate);
      }
      setActionSuccess('Contract renewal notice PDF downloaded successfully.');
      setTimeout(() => setActionSuccess(null), 4000);
    } catch (e) {
      console.error(e);
    } finally {
      setIsDownloading(false);
    }
  };

  // Save to Employee Document Vault
  const handleSaveToVault = () => {
    setIsSavingDoc(true);
    try {
      addDocument({
        employeeId: employee.id,
        empNo: employee.empNo,
        employeeName: employee.name,
        docType: 'Employment Contract',
        title: `Contract Renewal Notice (30d QID Advance) - ${refNo}`,
        docNumber: refNo,
        issueDate: noticeDate,
        expiryDate: renewalEndDate || employee.qidExpiry,
        fileUrl: COMPANY_LOGO_URL,
        verified: true,
        verifiedBy: currentUser?.name || signatoryName,
        verifiedDate: noticeDate,
        notes: `Automated 30-Day Advance Contract Renewal Notice generated as per Qatar Labour Law No. 14 of 2004 (Articles 38, 40, 54) based on QID expiry (${employee.qidExpiry}). Proposed term: ${proposedDurationYears > 0 ? `${proposedDurationYears} Year(s)` : 'Unlimited'}. Gross: QAR ${grossSalary}.`
      });

      if (onMarkNoticeServed) {
        onMarkNoticeServed(employee.id, refNo, noticeDate);
      }

      setActionSuccess('Contract renewal notice permanently archived in Employee Document Vault!');
      if (onSavedToVault) onSavedToVault();
      setTimeout(() => setActionSuccess(null), 4500);
    } catch (e) {
      console.error(e);
    } finally {
      setIsSavingDoc(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-3 md:p-6">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        
        {/* MODAL HEADER */}
        <div className="p-4 md:p-5 bg-gradient-to-r from-slate-900 via-slate-800 to-amber-950/40 border-b border-slate-700 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shadow-inner">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base md:text-lg font-bold text-white tracking-wide">
                  Qatar Labour Law Contract Renewal Letter
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/40">
                  30-Day QID Advance Notice
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Compliant with Qatar Labour Law No. (14) of 2004 (Articles 38, 40, 54) & Law No. (21) of 2015
              </p>
            </div>
          </div>

          <div className="flex items-center space-x-2">
            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition"
              title="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* NOTIFICATION TOAST */}
        {actionSuccess && (
          <div className="bg-emerald-500/20 border-b border-emerald-500/30 text-emerald-300 px-4 py-2.5 text-xs font-semibold flex items-center justify-between animate-in fade-in">
            <div className="flex items-center space-x-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              <span>{actionSuccess}</span>
            </div>
            <button onClick={() => setActionSuccess(null)} className="text-emerald-400 hover:text-emerald-200 text-xs">
              Dismiss
            </button>
          </div>
        )}

        {/* MAIN BODY: 2 COLUMNS (CONTROLS & LIVE A4 PREVIEW) */}
        <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-800">
          
          {/* LEFT COLUMN: CUSTOMIZATION & RENEWAL PARAMETERS (4 COLS) */}
          <div className="lg:col-span-4 p-4 md:p-5 overflow-y-auto space-y-4 bg-slate-900/60 custom-scrollbar">
            
            {/* Employee Card */}
            <div className="p-3.5 rounded-xl bg-slate-800/80 border border-slate-700/70 shadow-sm space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">Employee Profile</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-slate-700 text-slate-300 font-mono">#{employee.empNo}</span>
              </div>
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-lg bg-slate-700 border border-slate-600 flex items-center justify-center text-white font-bold">
                  {employee.name.charAt(0)}
                </div>
                <div>
                  <h4 className="text-sm font-bold text-white">{employee.name}</h4>
                  <p className="text-xs text-slate-400">{employee.designation}</p>
                  <p className="text-[11px] text-slate-500">{employee.department}</p>
                </div>
              </div>
              
              <div className="pt-2 border-t border-slate-700/60 grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-slate-400 block text-[10px]">QID Number:</span>
                  <span className="font-mono font-bold text-sky-400">{employee.qid}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">QID Expiry Date:</span>
                  <span className="font-semibold text-amber-400">{employee.qidExpiry || 'N/A'}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Date of Joining:</span>
                  <span className="text-slate-300">{employee.doj}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Tenure (Service):</span>
                  <span className="text-emerald-400 font-medium">{tenure.text}</span>
                </div>
              </div>
            </div>

            {/* Statutory Window Banner */}
            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs space-y-1">
              <div className="flex items-center space-x-1.5 font-bold text-amber-300">
                <ShieldCheck className="w-4 h-4" />
                <span>Qatar Labour Law Statutory Mandate</span>
              </div>
              <p className="text-[11px] text-amber-200/90 leading-relaxed">
                Articles 38 & 40 require written mutually agreed renewal. Employer must serve 30 days advance notice prior to QID expiry to guarantee seamless legal residency and continuous EOSB (Art. 54).
              </p>
            </div>

            {/* Renewal Parameters Form */}
            <div className="space-y-3">
              <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center space-x-1.5">
                <Calendar className="w-3.5 h-3.5 text-amber-400" />
                <span>Notice & Renewal Period</span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Notice Issue Date (30d Advance)
                  </label>
                  <input
                    type="date"
                    value={noticeDate}
                    onChange={(e) => setNoticeDate(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Renewal Start Date
                  </label>
                  <input
                    type="date"
                    value={renewalStartDate}
                    onChange={(e) => setRenewalStartDate(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Proposed Contract Type
                  </label>
                  <select
                    value={proposedContractType}
                    onChange={(e) => {
                      const val = e.target.value as 'limited' | 'unlimited';
                      setProposedContractType(val);
                      if (val === 'unlimited') setProposedDurationYears(0);
                      else if (proposedDurationYears === 0) setProposedDurationYears(1);
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
                  >
                    <option value="limited">Limited (محدد المدة)</option>
                    <option value="unlimited">Unlimited (غير محدد المدة)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    Extension Duration
                  </label>
                  <select
                    value={proposedDurationYears}
                    onChange={(e) => setProposedDurationYears(Number(e.target.value))}
                    disabled={proposedContractType === 'unlimited'}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500 disabled:opacity-50"
                  >
                    <option value={1}>1 Year (12 Months)</option>
                    <option value={2}>2 Years (24 Months)</option>
                    <option value={3}>3 Years (36 Months)</option>
                    <option value={0}>Unlimited / Indefinite</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Remuneration & Wages Form */}
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
                <div className="flex items-center space-x-1.5">
                  <DollarSign className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Wage Schedule (QAR / Month)</span>
                </div>
                <span className="text-[11px] font-mono text-emerald-400 font-bold">
                  Total: {grossSalary.toLocaleString()} QAR
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <label className="block text-[10px] text-slate-400 mb-0.5">Basic Wage</label>
                  <input
                    type="number"
                    value={revisedBasic}
                    onChange={(e) => setRevisedBasic(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-0.5">Housing Allowance</label>
                  <input
                    type="number"
                    value={revisedHousing}
                    onChange={(e) => setRevisedHousing(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-0.5">Transport Allowance</label>
                  <input
                    type="number"
                    value={revisedTransport}
                    onChange={(e) => setRevisedTransport(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] text-slate-400 mb-0.5">Food Allowance</label>
                  <input
                    type="number"
                    value={revisedFood}
                    onChange={(e) => setRevisedFood(Number(e.target.value))}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-xs text-white font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Authorized Signatory */}
            <div className="space-y-2 pt-2 border-t border-slate-800">
              <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider">
                Authorized Signatory
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSignatoryId('nadia')}
                  className={`p-2.5 rounded-xl border text-left transition text-xs ${
                    signatoryId === 'nadia'
                      ? 'bg-amber-500/10 border-amber-500 text-white font-bold'
                      : 'bg-slate-800/60 border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="font-semibold text-white">Authorized Signatory</div>
                  <div className="text-[10px] text-slate-400">HR Manager</div>
                </button>
                <button
                  type="button"
                  onClick={() => setSignatoryId('tariq')}
                  className={`p-2.5 rounded-xl border text-left transition text-xs ${
                    signatoryId === 'tariq'
                      ? 'bg-amber-500/10 border-amber-500 text-white font-bold'
                      : 'bg-slate-800/60 border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <div className="font-semibold text-white">General Manager</div>
                  <div className="text-[10px] text-slate-400">General Manager</div>
                </button>
              </div>
            </div>

            {/* Quick Actions Panel */}
            <div className="pt-3 border-t border-slate-800 space-y-2">
              <button
                onClick={handlePrint}
                disabled={isPrinting}
                className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition flex items-center justify-center space-x-2 shadow-lg shadow-amber-500/20 active:scale-98 disabled:opacity-60"
              >
                <Printer className="w-4 h-4" />
                <span>{isPrinting ? 'Preparing Print...' : 'Print Contract Renewal Letter (A4)'}</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={handleDownloadPdf}
                  disabled={isDownloading}
                  className="group py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-semibold text-xs transition flex items-center justify-center space-x-1.5 active:scale-98 disabled:opacity-60"
                >
                  <PdfDownloadIcon size={16} />
                  <span>Download PDF</span>
                </button>

                <button
                  onClick={handleSaveToVault}
                  disabled={isSavingDoc}
                  className="py-2 px-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-semibold text-xs transition flex items-center justify-center space-x-1.5 active:scale-98 disabled:opacity-60"
                >
                  <FileCheck className="w-3.5 h-3.5 text-emerald-200" />
                  <span>Save to Vault</span>
                </button>
              </div>
            </div>

          </div>

          {/* RIGHT COLUMN: LIVE HIGH-RESOLUTION DOCUMENT PREVIEW (8 COLS) */}
          <div className="lg:col-span-8 p-4 md:p-6 bg-slate-950 overflow-y-auto custom-scrollbar flex justify-center items-start">
            
            {/* PAPER REPLICA CONTAINER */}
            <div 
              id="renewal-letter-preview-paper"
              className="w-full max-w-[760px] bg-white text-slate-900 rounded-xl shadow-2xl p-7 md:p-9 border border-slate-200 text-[11px] leading-relaxed transition-all font-sans select-text"
            >
              {/* 1. LETTERHEAD */}
              <div className="border-b-2 border-amber-600 pb-3 mb-3 flex items-center justify-between">
                <div className="flex items-center space-x-3">
                  <img 
                    src={company?.logo || COMPANY_LOGO_DATA_URL || COMPANY_LOGO_URL} 
                    alt={`${compNameEn} Logo`} 
                    className="w-14 h-14 object-contain"
                  />
                  <div>
                    <h1 className="text-sm font-black text-slate-950 uppercase tracking-tight">
                      {compNameEn}
                    </h1>
                    <div className="text-xs font-bold text-amber-700 font-sans" dir="rtl">
                      {compNameAr}
                    </div>
                    <p className="text-[9.5px] text-slate-500 mt-0.5">
                      C.R. No: <strong>{company?.crNumber || ''}</strong> | Tax Card: <strong>{company?.taxNumber || ''}</strong> | Doha, State of Qatar
                    </p>
                  </div>
                </div>

                <div className="text-right text-[9px] text-slate-500">
                  <div className="font-semibold text-slate-700">Doha Head Office</div>
                  <div>Tel: {company?.phone || ''}</div>
                  <div className="text-amber-700 font-bold mt-0.5">Qatar Labour Law Compliant</div>
                </div>
              </div>

              {/* 2. META BAR */}
              <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 mb-3 text-[10.5px]">
                <div>
                  <span className="text-slate-500">Ref No: </span>
                  <strong className="text-slate-900 font-mono">{refNo}</strong>
                </div>
                <div className="text-amber-700 font-bold">
                  Statutory 30-Day Advance Notice Window
                </div>
                <div>
                  <span className="text-slate-500">Notice Date: </span>
                  <strong className="text-slate-900">{formatFullDate(noticeDate)}</strong>
                </div>
              </div>

              {/* 3. TITLE BANNER */}
              <div className="text-center bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white rounded-lg p-2.5 mb-3 border-l-4 border-amber-500 shadow-sm">
                <h2 className="text-xs md:text-[13px] font-black uppercase tracking-wide">
                  30-Day Advance Notice & Employment Contract Renewal Agreement
                </h2>
                <div className="text-amber-300 font-bold text-xs mt-0.5" dir="rtl">
                  إشعار مسبق قبل ثلاثين يوماً واتفاقية تجديد عقد العمل وفقاً لأحكام قانون العمل القطري
                </div>
                <p className="text-[9px] text-slate-300 mt-0.5">
                  Pursuant to Qatar Labour Law No. (14) of 2004 (Articles 38, 40, 54) & Law No. (21) of 2015
                </p>
              </div>

              {/* 4. EMPLOYEE & CONTRACT PARTICULARS */}
              <div className="mb-3">
                <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-800 border-b border-slate-300 pb-1 mb-2 uppercase">
                  <span>Part I: Employee Identification & Renewal Terms</span>
                  <span className="text-[9px] text-slate-500 normal-case">بيانات الموظف وشروط التجديد</span>
                </div>

                <table className="w-full border-collapse border border-slate-300 text-[10px]">
                  <tbody>
                    <tr className="border-b border-slate-200">
                      <td className="bg-slate-100 p-1.5 font-bold text-slate-700 w-1/4">Employee Name / الاسم:</td>
                      <td className="p-1.5 font-black text-slate-900 w-1/4">{employee.name}</td>
                      <td className="bg-slate-100 p-1.5 font-bold text-slate-700 w-1/4">Employee No / الرقم:</td>
                      <td className="p-1.5 font-mono font-bold text-slate-900 w-1/4">{employee.empNo}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="bg-slate-100 p-1.5 font-bold text-slate-700">QID / RP No / الإقامة:</td>
                      <td className="p-1.5 font-mono font-bold text-sky-700">{employee.qid}</td>
                      <td className="bg-slate-100 p-1.5 font-bold text-slate-700">Current QID Expiry / الانتهاء:</td>
                      <td className="p-1.5 font-bold text-amber-700 bg-amber-50">
                        {formatFullDate(employee.qidExpiry)} (30d Advance)
                      </td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="bg-slate-100 p-1.5 font-bold text-slate-700">Nationality / الجنسية:</td>
                      <td className="p-1.5 text-slate-800">{employee.nationality || 'N/A'}</td>
                      <td className="bg-slate-100 p-1.5 font-bold text-slate-700">Passport No / رقم الجواز:</td>
                      <td className="p-1.5 font-mono text-slate-800">{employee.passportNo || 'N/A'}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="bg-slate-100 p-1.5 font-bold text-slate-700">Designation / المهنة:</td>
                      <td className="p-1.5 font-semibold text-slate-800">{employee.designation}</td>
                      <td className="bg-slate-100 p-1.5 font-bold text-slate-700">Department / Project:</td>
                      <td className="p-1.5 text-slate-800">{employee.project || employee.department}</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="bg-slate-100 p-1.5 font-bold text-slate-700">Date of Joining / الالتحاق:</td>
                      <td className="p-1.5 text-slate-800">{formatFullDate(employee.doj)}</td>
                      <td className="bg-slate-100 p-1.5 font-bold text-slate-700">Continuous Service / الخدمة:</td>
                      <td className="p-1.5 font-bold text-emerald-700">{tenure.text} (Continuous)</td>
                    </tr>
                    <tr className="border-b border-slate-200">
                      <td className="bg-slate-100 p-1.5 font-bold text-slate-700">Proposed Renewal Term:</td>
                      <td className="p-1.5 font-bold text-amber-700">
                        {proposedDurationYears > 0 ? `${proposedDurationYears} Year(s) (${proposedContractType})` : 'Unlimited / Indefinite'}
                      </td>
                      <td className="bg-slate-100 p-1.5 font-bold text-slate-700">Renewal Effective Date:</td>
                      <td className="p-1.5 font-bold text-emerald-700">{formatFullDate(renewalStartDate)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* 5. REMUNERATION TABLE */}
              <div className="mb-3">
                <div className="flex items-center justify-between text-[10.5px] font-bold text-slate-800 border-b border-slate-300 pb-1 mb-1.5 uppercase">
                  <span>Part II: Remuneration & Monthly Wage Structure (QAR - WPS Compliant)</span>
                  <span className="text-[9px] text-slate-500 normal-case">جدول الأجور والبدلات الشهرية</span>
                </div>

                <table className="w-full border-collapse border border-slate-300 text-center text-[10px]">
                  <thead>
                    <tr className="bg-slate-900 text-white">
                      <th className="p-1.5">Basic Wage<br/><span className="text-[8px] font-normal">الأساسي</span></th>
                      <th className="p-1.5">Housing<br/><span className="text-[8px] font-normal">السكن</span></th>
                      <th className="p-1.5">Transport<br/><span className="text-[8px] font-normal">المواصلات</span></th>
                      <th className="p-1.5">Food<br/><span className="text-[8px] font-normal">الغذاء</span></th>
                      <th className="p-1.5">Other<br/><span className="text-[8px] font-normal">أخرى</span></th>
                      <th className="p-1.5 bg-amber-600">Gross Wage<br/><span className="text-[8px] font-normal">الإجمالي</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="font-semibold text-slate-900 bg-slate-50">
                      <td className="p-1.5 border border-slate-200">{revisedBasic.toLocaleString()} QAR</td>
                      <td className="p-1.5 border border-slate-200">{revisedHousing.toLocaleString()} QAR</td>
                      <td className="p-1.5 border border-slate-200">{revisedTransport.toLocaleString()} QAR</td>
                      <td className="p-1.5 border border-slate-200">{revisedFood.toLocaleString()} QAR</td>
                      <td className="p-1.5 border border-slate-200">{revisedOther.toLocaleString()} QAR</td>
                      <td className="p-1.5 border border-slate-200 bg-amber-100 text-amber-900 font-black text-[11px]">
                        {grossSalary.toLocaleString()} QAR
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* 6. STATUTORY CLAUSES */}
              <div className="mb-3 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-[9.5px] text-slate-700 space-y-2">
                <div className="flex items-start space-x-1.5">
                  <span className="font-bold text-amber-700 min-w-[14px]">1.</span>
                  <div>
                    <strong>30-Day Advance Renewal Notification (إشعار التجديد المسبق):</strong> Pursuant to Article (40) of Qatar Labour Law No. (14) of 2004, the Company formally issues this 30-day advance notice offering to renew the Employee's contract under the terms stipulated above.
                    <span className="block text-slate-500 mt-0.5" dir="rtl">تخطر الشركة الموظف رسمياً قبل 30 يوماً من انتهاء الإقامة/العقد برغبتها في تجديد عقد العمل وفقاً لأحكام القانون.</span>
                  </div>
                </div>

                <div className="flex items-start space-x-1.5">
                  <span className="font-bold text-amber-700 min-w-[14px]">2.</span>
                  <div>
                    <strong>Continuous Service & EOSB Accrual (استمرارية الخدمة ومكافأة نهاية الخدمة):</strong> Renewal maintains continuous tenure from <strong>{formatFullDate(employee.doj)}</strong>. Accrued End of Service Gratuity under <strong>Article (54)</strong> remains continuous and will be computed upon ultimate exit based on the final basic wage.
                    <span className="block text-slate-500 mt-0.5" dir="rtl">تعتبر الخدمة مستمرة دون أي انقطاع، وتظل كافة حقوق مكافأة نهاية الخدمة بموجب المادة (54) محفوظة ومستمرة التراكم.</span>
                  </div>
                </div>

                <div className="flex items-start space-x-1.5">
                  <span className="font-bold text-amber-700 min-w-[14px]">3.</span>
                  <div>
                    <strong>Statutory Employer Liability for QID & Visa Expenses (تحمل صاحب العمل لرسوم الإقامة):</strong> As mandated by <strong>Article (33)</strong> and <strong>Law No. (21) of 2015</strong>, {compNameEn} bears 100% of all Metrash2 QID renewal fees, medical examination costs, and labour authentication charges without any payroll deduction.
                    <span className="block text-slate-500 mt-0.5" dir="rtl">تتحمل الشركة حصرياً كافة رسوم تجديد الإقامة والبطاقة الشخصية والفحص الطبي دون أي استقطاع من راتب الموظف.</span>
                  </div>
                </div>

                <div className="flex items-start space-x-1.5">
                  <span className="font-bold text-amber-700 min-w-[14px]">4.</span>
                  <div>
                    <strong>Annual Leave & Repatriation Airfare (الإجازة السنوية وتذاكر السفر):</strong> Governed by <strong>Article (79)</strong> with full paid leave and return economy airfare upon completion of contractual leave eligibility cycles.
                  </div>
                </div>
              </div>

              {/* 7. EXECUTION SIGNATURES */}
              <div className="grid grid-cols-2 gap-4 pt-2 border-t border-slate-300">
                {/* Employee Signature */}
                <div className="border border-slate-200 rounded-lg p-2.5 bg-slate-50/50">
                  <div className="text-[10px] font-bold text-slate-900 uppercase">Employee Acknowledgment & Consent</div>
                  <div className="text-[9px] text-slate-500" dir="rtl">إقرار وموافقة الموظف</div>
                  <p className="text-[8.5px] text-slate-500 my-1">
                    I hereby accept the renewal of my employment contract under the terms and wage structure specified above.
                  </p>
                  <div className="border-b border-dashed border-slate-400 h-6 my-2"></div>
                  <div className="text-[9px] text-slate-700 space-y-0.5">
                    <div><strong>Name:</strong> {employee.name}</div>
                    <div><strong>QID:</strong> {employee.qid}</div>
                    <div><strong>Date:</strong> _____ / _____ / 2026</div>
                  </div>
                </div>

                {/* Company Authorized Signatory */}
                <div className="border border-slate-200 rounded-lg p-2.5 bg-slate-50/50 relative">
                  <div className="text-[10px] font-bold text-slate-900 uppercase">For {compNameEn}</div>
                  <div className="text-[9px] text-slate-500" dir="rtl">عن {compNameAr}</div>
                  
                  <div className="h-10 flex items-center my-1 relative">
                    <img src={signatureUrl} alt="Signature" className="h-8 object-contain" />
                    <img src={OFFICIAL_SEAL_IMG_URL} alt="Seal" className="h-10 absolute left-24 opacity-80 pointer-events-none" />
                  </div>

                  <div className="text-[9px] text-slate-700 space-y-0.5">
                    <div><strong>Signatory:</strong> {signatoryName}</div>
                    <div><strong>Designation:</strong> {signatoryTitle}</div>
                    <div><strong>Corporate Office:</strong> Doha, State of Qatar</div>
                  </div>
                </div>
              </div>

              {/* 8. FOOTER */}
              <div className="pt-2 mt-3 border-t border-slate-200 flex items-center justify-between text-[8px] text-slate-400">
                <div>Digital Verification ID: <strong>{refNo}</strong> | {compNameEn} Human Resources</div>
                <div>Qatar Labour Law Compliant (Law 14/2004 & Law 21/2015)</div>
                <div>Page 1 of 1</div>
              </div>

            </div>
          </div>

        </div>

      </div>
    </div>
  );
};
