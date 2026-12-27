import React, { useState, useEffect, useRef } from 'react';
import { useHR } from '../context/HRContext';
import { 
  OfficialLetterHead, 
  OfficialLetterRenderer, 
  generateOfficialPrintHTML,
  AUTHORIZED_SIGNATORIES,
  getSignatorySignature,
  OFFICIAL_HR_SIGNATURE_URL,
  OFFICIAL_GM_SIGNATURE_URL
} from './OfficialLetterHead';
import { EmployeeSearchPicker } from './EmployeeSearchPicker';
import { 
  X, 
  FileEdit, 
  Sparkles, 
  Globe, 
  Printer, 
  Copy, 
  Check, 
  Save, 
  RefreshCw, 
  FileText, 
  PenTool,
  CheckCircle2,
  Upload,
  Trash2
} from 'lucide-react';
import { Employee } from '../types';
import { LETTER_TYPES, TARGET_LANGUAGES } from './AdminLettersView';
import { printHtmlViaIframe } from '../utils/printIframe';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

interface LetterGeneratorModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee?: Employee | null;
}

export const LetterGeneratorModal: React.FC<LetterGeneratorModalProps> = ({
  isOpen,
  onClose,
  employee
}) => {
  const { employees, currentUser, addDocument, company } = useHR();

  const [selectedEmpId, setSelectedEmpId] = useState<string>(employee?.id || (employees[0]?.id || ''));
  const [letterType, setLetterType] = useState<string>('warning_1');
  const [subject, setSubject] = useState<string>('First Written Warning – Safety & Worksite Compliance');
  const [incidentDetails, setIncidentDetails] = useState<string>('');

  const [selectedSignatoryId, setSelectedSignatoryId] = useState<string>('nadia_al_mahmoud');
  const [signatoryName, setSignatoryName] = useState<string>('Authorized Signatory');
  const [signatoryTitle, setSignatoryTitle] = useState<string>('HR Manager');
  const [showSignature, setShowSignature] = useState<boolean>(true);
  const [customSignatureUrl, setCustomSignatureUrl] = useState<string>('');
  const [letterDate, setLetterDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [isDesignationAutofilled, setIsDesignationAutofilled] = useState<boolean>(true);

  // Manual Sizing & Alignment States for A4 Format
  const [sealSize, setSealSize] = useState<number>(135); // Standard A4 company stamp size (px)
  const [signatureSize, setSignatureSize] = useState<number>(95); // Standard A4 signature height (px)
  const [sealOffset, setSealOffset] = useState<number>(0); // Center position offset (px)
  const [signatureOffset, setSignatureOffset] = useState<number>(0);
  const [signatureOffsetY, setSignatureOffsetY] = useState<number>(0);
  const [showSizingControls, setShowSizingControls] = useState<boolean>(false);
  const [useLetterhead, setUseLetterhead] = useState<boolean>(true); // Toggle letterhead background graphic vs blank stationery

  const [uploadError, setUploadError] = useState<string | null>(null);

  // Hidden File Input Ref for Custom Signature Upload
  const signatureFileInputRef = useRef<HTMLInputElement | null>(null);

  // Handle Custom Signature File Upload
  const handleSignatureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setUploadError('Please upload a valid image file (PNG, JPG, SVG, or WEBP).');
      return;
    }
    setUploadError(null);

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      if (dataUrl) {
        setCustomSignatureUrl(dataUrl);
        setSelectedSignatoryId('custom');
        setShowSignature(true);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleResetToPresetSignatory = (presetId: 'nadia_al_mahmoud' | 'tariq_al_mansoori') => {
    setCustomSignatureUrl('');
    if (presetId === 'nadia_al_mahmoud') {
      setSignatoryName('Authorized Signatory');
      setSignatoryTitle('HR Manager');
      setSelectedSignatoryId('nadia_al_mahmoud');
    } else {
      setSignatoryName('General Manager');
      setSignatoryTitle('General Manager');
      setSelectedSignatoryId('tariq_al_mansoori');
    }
    setIsDesignationAutofilled(true);
  };

  const handleClearCustomSignature = () => {
    setCustomSignatureUrl('');
    handleResetToPresetSignatory('nadia_al_mahmoud');
  };

  const [targetLang, setTargetLang] = useState<string>('en');
  const [generatedLetter, setGeneratedLetter] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [savedToVault, setSavedToVault] = useState<boolean>(false);

  // Active signature URL based on current signatory name
  const activeSignatureUrl = showSignature
    ? getSignatorySignature(signatoryName, customSignatureUrl || null)
    : null;

  // Handle Signatory Selection and Auto-fill Designation
  const handleSignatoryChange = (sigId: string) => {
    setSelectedSignatoryId(sigId);

    if (sigId === 'current_user' && currentUser) {
      setSignatoryName(currentUser.name);
      setSignatoryTitle(currentUser.designation || currentUser.role || 'Corporate Officer');
      setIsDesignationAutofilled(true);
      return;
    }

    const preset = AUTHORIZED_SIGNATORIES.find(s => s.id === sigId);
    if (preset) {
      setSignatoryName(preset.name);
      setSignatoryTitle(preset.designation);
      setIsDesignationAutofilled(true);
      return;
    }

    const empSignatory = employees.find(e => e.id === sigId);
    if (empSignatory) {
      setSignatoryName(empSignatory.name);
      setSignatoryTitle(empSignatory.designation || empSignatory.role || 'Authorized Signatory');
      setIsDesignationAutofilled(true);
      return;
    }

    if (sigId === 'custom') {
      setIsDesignationAutofilled(false);
    }
  };

  useEffect(() => {
    if (employee) {
      setSelectedEmpId(employee.id);
    }
  }, [employee]);

  useEffect(() => {
    const selectedType = LETTER_TYPES.find(t => t.id === letterType);
    if (selectedType) {
      setSubject(selectedType.defaultSubject);
    }
  }, [letterType]);

  const activeEmp = employees.find(e => e.id === selectedEmpId) || employee;

  const buildStrictEnglishDraft = () => {
    const empName = activeEmp?.name || 'Employee';
    const empNo = activeEmp?.empNo || '—';
    const desig = activeEmp?.designation || '—';
    const dept = activeEmp?.department || '—';
    const cleanSubject = subject.trim() || 'Official Administrative Communication';
    const bodyDetails = incidentDetails.trim();

    return `DATE: ${letterDate}
TO: ${empName}
EMPLOYEE ID: ${empNo}
POSITION: ${desig}
DEPARTMENT: ${dept}
SUBJECT: ${cleanSubject}

${bodyDetails ? `Dear ${empName},\n\n${bodyDetails}` : `Dear ${empName},`}`.trim();
  };

  const handleGenerateLetter = async (overrideLang?: string) => {
    const langToUse = overrideLang || targetLang;
    setCopied(false);
    setSavedToVault(false);

    if (langToUse === 'en') {
      setGeneratedLetter(buildStrictEnglishDraft());
      return;
    }

    setIsGenerating(true);

    const empDetails = activeEmp ? {
      name: activeEmp.name,
      empNo: activeEmp.empNo,
      qid: activeEmp.qid || 'N/A',
      designation: activeEmp.designation,
      department: activeEmp.department,
      basicSalary: activeEmp.basicSalary,
      doj: activeEmp.doj,
      nationality: activeEmp.nationality
    } : {
      name: 'Employee',
      empNo: '—',
      qid: 'N/A',
      designation: '—',
      department: '—',
      basicSalary: 0,
      doj: '',
      nationality: ''
    };

    try {
      const response = await fetch('/api/generate-letter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          letterType,
          subject,
          incidentDetails,
          employeeDetails: empDetails,
          targetLanguage: langToUse,
          signatoryName,
          signatoryTitle,
          letterDate
        })
      });

      const data = await response.json();
      if (data.success && data.letterText) {
        setGeneratedLetter(data.letterText);
      } else {
        setGeneratedLetter('Failed to generate letter. Please try again.');
      }
    } catch (err) {
      console.error('Error generating letter:', err);
      setGeneratedLetter('Error connecting to server. Please try again.');
    } finally {
      setIsGenerating(false);
    }
  };

  useEffect(() => {
    if (isOpen && targetLang === 'en') {
      setGeneratedLetter(buildStrictEnglishDraft());
    }
  }, [isOpen, targetLang, selectedEmpId, subject, incidentDetails, letterDate]);

  const handleCopy = () => {
    navigator.clipboard.writeText(generatedLetter);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveToVault = () => {
    if (!activeEmp) return;
    addDocument({
      employeeId: activeEmp.id,
      docType: 'Other',
      docName: `${subject} (${targetLang.toUpperCase()})`,
      docNumber: `LTR-${Math.floor(1000 + Math.random() * 9000)}`,
      issueDate: letterDate,
      expiryDate: '2099-12-31',
      status: 'Valid',
      notes: `Generated Admin Letter (${targetLang.toUpperCase()}): ${subject}`,
      fileUrl: ''
    });

    setSavedToVault(true);
    setTimeout(() => setSavedToVault(false), 3000);
  };

  const handlePrint = () => {
    const isRtl = targetLang === 'ar';
    const htmlString = generateOfficialPrintHTML({
      title: subject,
      rawText: generatedLetter,
      isRtl,
      refNo: `TC/HR/LTR/2026/${activeEmp?.empNo || '0000'}`,
      dateStr: letterDate,
      employeeDetails: activeEmp ? {
        name: activeEmp.name,
        empNo: activeEmp.empNo,
        qid: activeEmp.qid || 'N/A',
        designation: activeEmp.designation,
        department: activeEmp.department,
        nationality: activeEmp.nationality,
        doj: activeEmp.doj
      } : undefined,
      signatoryName,
      signatoryRole: signatoryTitle,
      signatureUrl: activeSignatureUrl,
      showSignature,
      showSeal: true,
      sealColor: 'blue',
      signatureSize,
      sealSize,
      sealOffset,
      signatureOffset,
      signatureOffsetY,
      letterType,
      lawRef: LETTER_TYPES.find(t => t.id === letterType)?.lawRef || 'Qatar Labour Law (Law No. 14 of 2004)',
      useLetterhead,
      companyName: company?.name,
      companyNameArabic: company?.nameArabic,
      companyCrNumber: company?.crNumber,
      companyTaxNumber: company?.taxNumber,
      companyAddress: company?.address,
      companyCity: company?.city,
      companyCountry: company?.country,
      companyPhone: company?.phone,
      companyEmail: company?.email,
      companyWebsite: company?.website,
      companyPobox: company?.pobox,
      logoUrl: company?.logo || company?.logoUrl
    });

    printHtmlViaIframe(htmlString, 'letter-modal-print-iframe');
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-md">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-[96vw] xl:max-w-[1400px] h-[92vh] overflow-hidden shadow-2xl flex flex-col">
        
        {/* Modal Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between bg-slate-950/80 shrink-0">
          <div className="flex items-center space-x-3 min-w-0">
            <div className="p-2 bg-amber-500/10 text-amber-400 rounded-xl border border-amber-500/30 shrink-0">
              <FileEdit className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-white truncate">
                Issue Official HR Letter
              </h2>
              <p className="text-xs text-slate-400 truncate mt-0.5">
                Drafted strictly from your inserted Incident / Reason Details with Official Letterhead
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[380px_1fr] xl:grid-cols-[420px_1fr] overflow-hidden">
          
          {/* Controls Form */}
          <div className="overflow-y-auto p-4 sm:p-5 space-y-4 text-xs border-b lg:border-b-0 lg:border-r border-slate-800 bg-slate-900/60">
            
            {/* Employee Search Picker */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Select Employee *</label>
              <EmployeeSearchPicker
                employees={employees}
                selectedEmployeeId={selectedEmpId}
                onSelectEmployee={emp => setSelectedEmpId(emp.id)}
                placeholder="Type name, ID (e.g. 1003), QID, or job..."
              />
            </div>

            {/* Letter Type */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Letter Type / Category *</label>
              <select
                value={letterType}
                onChange={e => setLetterType(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 text-amber-300 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              >
                {LETTER_TYPES.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Subject */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Subject</label>
              <input
                type="text"
                value={subject}
                onChange={e => setSubject(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-semibold"
              />
            </div>

            {/* Incident / Reason Details */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Incident / Reason Details *</label>
              <textarea
                rows={4}
                value={incidentDetails}
                onChange={e => setIncidentDetails(e.target.value)}
                placeholder="Enter the exact details to include in this letter..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-slate-100"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Only the details entered above will appear in the letter body. No additional details will be added.
              </p>
            </div>

            {/* Signatory & Signature Selection */}
            <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-200 flex items-center space-x-1">
                  <PenTool className="w-3.5 h-3.5 text-amber-400" />
                  <span>Authorized Signatory & Signature</span>
                </label>
                {isDesignationAutofilled && (
                  <span className="text-[10px] text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded flex items-center space-x-1 border border-emerald-800">
                    <CheckCircle2 className="w-2.5 h-2.5" />
                    <span>Auto-filled</span>
                  </span>
                )}
              </div>

              <div>
                <select
                  value={selectedSignatoryId}
                  onChange={e => handleSignatoryChange(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 font-semibold"
                >
                  <optgroup label="Corporate Signatories">
                    {AUTHORIZED_SIGNATORIES.map(sig => (
                      <option key={sig.id} value={sig.id}>
                        {sig.name} ({sig.designation})
                      </option>
                    ))}
                  </optgroup>
                  {currentUser && (
                    <option value="current_user">
                      {currentUser.name} ({currentUser.designation || currentUser.role})
                    </option>
                  )}
                  <option value="custom">✍️ Custom Signatory</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-0.5">Name</label>
                  <input
                    type="text"
                    value={signatoryName}
                    onChange={e => {
                      setSignatoryName(e.target.value);
                      setSelectedSignatoryId('custom');
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-100 font-medium"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-0.5">Designation</label>
                  <input
                    type="text"
                    value={signatoryTitle}
                    onChange={e => {
                      setSignatoryTitle(e.target.value);
                      setIsDesignationAutofilled(false);
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2 py-1 text-xs text-slate-100 font-medium"
                  />
                </div>
              </div>

              {/* Signature Preview & Actions Panel */}
              <div className="pt-2 border-t border-slate-800 space-y-2.5">
                {/* Hidden File Input for Custom Signature Upload */}
                <input
                  type="file"
                  ref={signatureFileInputRef}
                  onChange={handleSignatureUpload}
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                />

                <div className="flex items-center justify-between">
                  <label className="flex items-center space-x-1.5 cursor-pointer text-xs font-semibold text-slate-200">
                    <input
                      type="checkbox"
                      checked={showSignature}
                      onChange={e => setShowSignature(e.target.checked)}
                      className="rounded border-slate-700 text-amber-500 bg-slate-900"
                    />
                    <span>Attach Official Signatory Signature</span>
                  </label>
                  {showSignature && (
                    <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-2 py-0.5 rounded">
                      {customSignatureUrl ? 'Custom Image' : 'Official Preset'}
                    </span>
                  )}
                </div>

                {uploadError && (
                  <div className="p-2 rounded-lg bg-rose-950/70 border border-rose-500/40 text-rose-300 text-[11px]">
                    {uploadError}
                  </div>
                )}
                {showSignature && (
                  <div className="p-2.5 bg-slate-900 border border-slate-800 rounded-xl space-y-2.5">
                    {/* Top row: Signature canvas preview & signatory identity */}
                    <div className="flex items-center space-x-2.5">
                      <div className="h-12 w-28 bg-white/95 rounded-lg border border-slate-600 flex items-center justify-center p-1 overflow-hidden shadow-inner shrink-0 relative">
                        {activeSignatureUrl ? (() => {
                          const isHrSig = signatoryName.toLowerCase().includes('nadia') || 
                            signatoryName.toLowerCase().includes('mahmoud');
                          return (
                            <img 
                              src={activeSignatureUrl} 
                              alt="Signatory Signature" 
                              className={`h-full w-full object-contain filter contrast-125 ${
                                isHrSig ? 'scale-125' : ''
                              }`}
                            />
                          );
                        })() : (
                          <span className="text-[9px] text-slate-500 italic">No signature</span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="text-[11.5px] font-bold text-slate-100 truncate">
                          {signatoryName}
                        </div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {signatoryTitle}
                        </div>
                      </div>
                    </div>

                    {/* Bottom row: Aligned signature action buttons */}
                    <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => handleResetToPresetSignatory('nadia_al_mahmoud')}
                        className={`text-[10.5px] py-1.5 px-2 rounded-lg font-bold transition border flex items-center justify-center space-x-1 whitespace-nowrap shrink-0 ${
                          !customSignatureUrl && (signatoryName.toLowerCase().includes('nadia') || signatoryName.toLowerCase().includes('mahmoud'))
                            ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm font-extrabold'
                            : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                        }`}
                      >
                        <span>✍️</span>
                        <span className="truncate">Nadia</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleResetToPresetSignatory('tariq_al_mansoori')}
                        className={`text-[10.5px] py-1.5 px-2 rounded-lg font-bold transition border flex items-center justify-center space-x-1 whitespace-nowrap shrink-0 ${
                          !customSignatureUrl && signatoryName.toLowerCase().includes('tariq')
                            ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm font-extrabold'
                            : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                        }`}
                      >
                        <span>✍️</span>
                        <span className="truncate">Tariq</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => signatureFileInputRef.current?.click()}
                        className={`text-[10.5px] py-1.5 px-2 rounded-lg font-bold transition border flex items-center justify-center space-x-1 whitespace-nowrap shrink-0 ${
                          customSignatureUrl
                            ? 'bg-purple-600 text-white border-purple-400 shadow-sm font-extrabold'
                            : 'bg-slate-950 text-purple-300 border-purple-500/40 hover:bg-purple-950/40 hover:text-white'
                        }`}
                      >
                        <Upload className="w-3 h-3" />
                        <span className="truncate">{customSignatureUrl ? 'Change' : 'Upload'}</span>
                      </button>
                    </div>

                    {/* Custom Signature active banner with clear button */}
                    {customSignatureUrl && (
                      <div className="flex items-center justify-between bg-purple-950/40 border border-purple-800/60 rounded-lg p-1.5 text-xs">
                        <div className="flex items-center space-x-1 text-purple-300 text-[10px]">
                          <CheckCircle2 className="w-3 h-3 text-purple-400 shrink-0" />
                          <span className="truncate">Custom sign active</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleClearCustomSignature}
                          className="text-[9.5px] bg-slate-900 hover:bg-red-950 text-slate-300 hover:text-red-300 border border-slate-700 hover:border-red-800 px-1.5 py-0.5 rounded font-bold transition flex items-center space-x-1 shrink-0"
                        >
                          <Trash2 className="w-2.5 h-2.5" />
                          <span>Reset</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Sizing & Offset Sizing Controls Toggle */}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowSizingControls(!showSizingControls)}
                    className="text-[11px] font-bold text-amber-400 hover:text-amber-300 flex items-center space-x-1 transition"
                  >
                    <span>📐</span>
                    <span>{showSizingControls ? 'Hide Size Controls' : 'Manual Seal & Signature Size / Offset'}</span>
                  </button>

                  {showSizingControls && (
                    <div className="mt-2 p-2.5 bg-slate-900 border border-slate-800 rounded-xl space-y-2.5 text-xs">
                      {/* Seal Size */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10.5px]">
                          <span className="text-slate-300 font-semibold">Official Seal Size:</span>
                          <span className="font-mono text-amber-400 font-bold">{sealSize}px</span>
                        </div>
                        <input
                          type="range"
                          min={45}
                          max={260}
                          step={1}
                          value={sealSize}
                          onChange={e => setSealSize(Number(e.target.value))}
                          className="w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-amber-500"
                        />
                      </div>

                      {/* Signature Size */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10.5px]">
                          <span className="text-slate-300 font-semibold">Signature Height:</span>
                          <span className="font-mono text-amber-400 font-bold">{signatureSize}px</span>
                        </div>
                        <input
                          type="range"
                          min={35}
                          max={320}
                          step={1}
                          value={signatureSize}
                          onChange={e => setSignatureSize(Number(e.target.value))}
                          className="w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-amber-500"
                        />
                      </div>

                      {/* Seal Alignment Offset */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10.5px]">
                          <span className="text-slate-300 font-semibold">Seal Alignment:</span>
                          <span className="font-mono text-amber-400 font-bold">
                            {sealOffset === 0 ? 'Standard Left (0px)' : `${sealOffset > 0 ? '+' : ''}${sealOffset}px`}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-240}
                          max={280}
                          step={1}
                          value={sealOffset}
                          onChange={e => setSealOffset(Number(e.target.value))}
                          className="w-full h-1 bg-slate-800 rounded appearance-none cursor-pointer accent-amber-500"
                        />
                      </div>

                      <div className="flex justify-end pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSealSize(135);
                            setSignatureSize(95);
                            setSealOffset(0);
                            setSignatureOffset(0);
                            setSignatureOffsetY(0);
                          }}
                          className="text-[9.5px] text-slate-400 hover:text-amber-300 transition underline"
                        >
                          Reset to Standard A4 Defaults
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Language Selector */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">Convert Language</label>
              <div className="grid grid-cols-5 gap-1.5">
                {TARGET_LANGUAGES.map(lang => (
                  <button
                    key={lang.code}
                    onClick={() => {
                      setTargetLang(lang.code);
                      handleGenerateLetter(lang.code);
                    }}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold border transition ${
                      targetLang === lang.code
                        ? 'bg-amber-500 text-slate-950 border-amber-400 font-extrabold'
                        : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    {lang.flag} {lang.name}
                  </button>
                ))}
              </div>
            </div>

            <button
              onClick={() => handleGenerateLetter()}
              disabled={isGenerating}
              className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 rounded-xl text-xs transition flex items-center justify-center space-x-2 shadow-md"
            >
              {isGenerating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{isGenerating ? 'Generating...' : 'Re-Draft Letter'}</span>
            </button>
          </div>

          {/* Letter Output Preview — Actual A4 Scale */}
          <div className="flex flex-col min-h-0 overflow-hidden bg-slate-950/50">
            
            {/* Preview Action & Letterhead Toolbar */}
            <div className="px-4 py-2.5 border-b border-slate-800 bg-slate-900/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                  Actual HR Letter Preview
                </span>
                <span className="hidden sm:inline text-[10.5px] text-slate-400 font-mono tabular-nums">
                  &middot; Sign: {signatureSize}px &middot; Seal: {sealSize}px
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center bg-slate-950 border border-slate-800 p-0.5 rounded-lg text-[11px]">
                  <button
                    type="button"
                    onClick={() => setUseLetterhead(true)}
                    className={`px-2.5 py-1 rounded font-semibold transition whitespace-nowrap ${
                      useLetterhead ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    With Letterhead
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseLetterhead(false)}
                    className={`px-2.5 py-1 rounded font-semibold transition whitespace-nowrap ${
                      !useLetterhead ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                    }`}
                    title={`Print on pre-printed ${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} official stationery paper`}
                  >
                    Plain Paper
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleCopy}
                  className="bg-slate-800 text-slate-300 hover:text-white px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1 transition whitespace-nowrap"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSaveToVault}
                  className="bg-purple-600 hover:bg-purple-500 text-white px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center space-x-1 transition whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savedToVault ? 'Saved!' : 'Save Vault'}</span>
                </button>

                <button
                  type="button"
                  onClick={handlePrint}
                  className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center space-x-1 shadow transition whitespace-nowrap"
                  title={useLetterhead ? 'Print with Letterhead graphic' : 'Print directly onto pre-printed letterhead paper'}
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / Save PDF</span>
                </button>
              </div>
            </div>

            {/* Full A4 Sheet Stage */}
            <div className="flex-1 min-h-0 overflow-auto p-4 sm:p-6 bg-slate-800/40">
              {isGenerating ? (
                <div className="h-64 flex flex-col items-center justify-center text-slate-400 space-y-2">
                  <RefreshCw className="w-6 h-6 animate-spin text-amber-400" />
                  <span>Drafting legal letter...</span>
                </div>
              ) : (
                <div className="min-w-[700px] max-w-[794px] mx-auto">
                  <OfficialLetterHead
                    isRtl={targetLang === 'ar'}
                    useLetterhead={useLetterhead}
                    companyName={company?.name}
                    companyNameArabic={company?.nameArabic}
                    companyCrNumber={company?.crNumber}
                    companyTaxNumber={company?.taxNumber}
                    companyAddress={company?.address}
                    companyCity={company?.city}
                    companyCountry={company?.country}
                    companyPhone={company?.phone}
                    companyEmail={company?.email}
                    companyWebsite={company?.website}
                    companyPobox={company?.pobox}
                    logoUrl={company?.logo || company?.logoUrl}
                  >
                    <OfficialLetterRenderer
                      rawText={generatedLetter}
                      isRtl={targetLang === 'ar'}
                      refNo={`TC/HR/LTR/2026/${activeEmp?.empNo || '0000'}`}
                      companyName={company?.name}
                      employeeDetails={activeEmp ? {
                        name: activeEmp.name,
                        empNo: activeEmp.empNo,
                        qid: activeEmp.qid || 'N/A',
                        designation: activeEmp.designation,
                        department: activeEmp.department,
                        nationality: activeEmp.nationality,
                        doj: activeEmp.doj
                      } : undefined}
                      signatoryName={signatoryName}
                      signatoryRole={signatoryTitle}
                      signatureUrl={activeSignatureUrl}
                      showSignature={showSignature}
                      showSeal={true}
                      sealColor="blue"
                      signatureSize={signatureSize}
                      sealSize={sealSize}
                      sealOffset={sealOffset}
                      signatureOffset={signatureOffset}
                      signatureOffsetY={signatureOffsetY}
                      onSignatureSizeChange={setSignatureSize}
                      onSignatureOffsetChange={(x, y) => {
                        setSignatureOffset(x);
                        setSignatureOffsetY(y);
                      }}
                      onSealSizeChange={setSealSize}
                      onSealOffsetChange={setSealOffset}
                      letterDate={letterDate}
                      letterType={letterType}
                      lawRef={LETTER_TYPES.find(t => t.id === letterType)?.lawRef}
                    />
                  </OfficialLetterHead>
                </div>
              )}
            </div>
          </div>

        </div>

      </div>
    </div>
  );
};
