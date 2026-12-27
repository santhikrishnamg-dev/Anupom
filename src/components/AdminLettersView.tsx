import React, { useState, useEffect, useRef } from 'react';
import { useHR } from '../context/HRContext';
import { 
  OfficialLetterHead, 
  OfficialLetterRenderer, 
  generateOfficialPrintHTML,
  AUTHORIZED_SIGNATORIES,
  getSignatorySignature,
  OFFICIAL_HR_SIGNATURE_URL,
  OFFICIAL_GM_SIGNATURE_URL,
  OFFICIAL_SEAL_IMG_URL
} from './OfficialLetterHead';
import { EmployeeSearchPicker } from './EmployeeSearchPicker';
import { 
  FileEdit, 
  Globe, 
  Sparkles, 
  Printer, 
  Copy, 
  Check, 
  Save, 
  FileText, 
  RefreshCw,
  Search,
  PenTool,
  CheckCircle2,
  Image as ImageIcon,
  Upload,
  Trash2,
  RotateCcw,
  Lock,
  AlertTriangle
} from 'lucide-react';
import { Employee } from '../types';
import { getQatarTodayISO } from '../utils/qatarDateMoney';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

export const LETTER_TYPES = [
  { id: 'contract_renewal', name: '📋 30-Day Contract Renewal Notice (QID Advance)', category: 'Contractual', defaultSubject: '30-Day Advance Notice & Agreement for Employment Contract Renewal', lawRef: 'Qatar Labour Law Art. 38, 40, 54 & Law 21/2015' },
  { id: 'warning_1', name: '⚠️ 1st Disciplinary Warning Letter', category: 'Disciplinary', defaultSubject: 'First Written Warning – Safety & Worksite Compliance', lawRef: 'Qatar Labour Law Art. 61' },
  { id: 'warning_2', name: '⚠️ 2nd Disciplinary Warning Letter', category: 'Disciplinary', defaultSubject: 'Second Written Warning – Repeated Operating Non-Compliance', lawRef: 'Qatar Labour Law Art. 61' },
  { id: 'warning_final', name: '🚫 Final Disciplinary Warning Letter', category: 'Disciplinary', defaultSubject: 'Final Written Warning – Notice of Disciplinary Action', lawRef: 'Qatar Labour Law Art. 61' },
  { id: 'termination', name: '❌ Employment Termination Notice', category: 'Termination', defaultSubject: 'Formal Notice of Employment Termination', lawRef: 'Qatar Labour Law Art. 61 & Art. 54' },
  { id: 'show_cause', name: '🔍 Show Cause & Explanation Request', category: 'Disciplinary', defaultSubject: 'Show Cause Notice – Request for Written Explanation', lawRef: 'Qatar Labour Law Art. 62' },
  { id: 'salary_cert', name: '💰 Official Salary Certificate & NOC', category: 'Administrative', defaultSubject: 'Salary Certificate & Employment Verification', lawRef: 'Qatar WPS Verified' },
  { id: 'experience_cert', name: '💼 Experience & Service Certificate', category: 'Administrative', defaultSubject: 'Certificate of Employment Service', lawRef: 'Qatar Labour Law Art. 53' },
  { id: 'noc', name: '📄 No Objection Certificate (NOC)', category: 'Administrative', defaultSubject: 'No Objection Certificate (NOC) for Sponsorship / License', lawRef: 'Qatar MOI / ADLSA Standard' },
  { id: 'eosb_settlement', name: '🏁 End-of-Service Settlement Letter', category: 'Financial', defaultSubject: 'End of Service Settlement & Final Clearance', lawRef: 'Qatar Labour Law Art. 54' },
  { id: 'custom', name: '📝 Custom Incident Admin Letter', category: 'Custom', defaultSubject: 'Official Administrative Communication', lawRef: 'Company Regulations' }
];

export const TARGET_LANGUAGES = [
  { code: 'en', name: 'English', flag: '🇬🇧', scriptName: 'English (Master)' },
  { code: 'ar', name: 'Arabic', flag: '🇶🇦', scriptName: 'العربية (قطر الرسمية)' },
  { code: 'hi', name: 'Hindi', flag: '🇮🇳', scriptName: 'हिंदी' },
  { code: 'ml', name: 'Malayalam', flag: '🇮🇳', scriptName: 'മലയാളം' },
  { code: 'bn', name: 'Bengali', flag: '🇧🇩', scriptName: 'বাংলা' }
];

export const AdminLettersView: React.FC<{ initialEmployeeId?: string }> = ({ initialEmployeeId }) => {
  const { employees, currentUser, currentRole, canViewSalary, addDocument, company } = useHR();
  const canViewFinancial = canViewSalary(currentRole, currentUser);

  // Selected Employee State
  const [selectedEmpId, setSelectedEmpId] = useState<string>(initialEmployeeId || (employees[0]?.id || ''));
  const [isManualEntry, setIsManualEntry] = useState<boolean>(false);

  useEffect(() => {
    if (!selectedEmpId && employees.length > 0) {
      setSelectedEmpId(initialEmployeeId || employees[0].id);
    }
  }, [employees, initialEmployeeId, selectedEmpId]);

  // Form Fields
  const [letterType, setLetterType] = useState<string>('warning_1');
  const [subject, setSubject] = useState<string>('First Written Warning – Safety & Worksite Compliance');
  const [incidentDetails, setIncidentDetails] = useState<string>('');
  
  // Custom Employee Details (if manual entry is active)
  const [manualEmpName, setManualEmpName] = useState<string>('');
  const [manualEmpNo, setManualEmpNo] = useState<string>('');
  const [manualQid, setManualQid] = useState<string>('');
  const [manualDesignation, setManualDesignation] = useState<string>('');
  const [manualDepartment, setManualDepartment] = useState<string>('');
  const [manualSalary, setManualSalary] = useState<number>(0);
  const [manualDoj, setManualDoj] = useState<string>('');
  const [manualNationality, setManualNationality] = useState<string>('');

  // Signatory & Signature Settings (Authorized Signatory as standard default HR Manager)
  const [selectedSignatoryId, setSelectedSignatoryId] = useState<string>('nadia_al_mahmoud');
  const [signatoryName, setSignatoryName] = useState<string>('Authorized Signatory');
  const [signatoryTitle, setSignatoryTitle] = useState<string>('HR Manager');
  const [showSignature, setShowSignature] = useState<boolean>(true);
  const [customSignatureUrl, setCustomSignatureUrl] = useState<string>('');
  const [letterDate, setLetterDate] = useState<string>(() => getQatarTodayISO());
  const [showSeal, setShowSeal] = useState<boolean>(true);
  const [sealColor, setSealColor] = useState<'blue' | 'red' | 'navy'>('blue');
  const [isDesignationAutofilled, setIsDesignationAutofilled] = useState<boolean>(true);

  // Manual Sizing & Alignment States for A4 Format
  const [sealSize, setSealSize] = useState<number>(135); // Standard A4 company stamp size (px)
  const [signatureSize, setSignatureSize] = useState<number>(95); // Standard A4 signature height (px)
  const [sealOffset, setSealOffset] = useState<number>(0); // Center position offset (px)
  const [signatureOffset, setSignatureOffset] = useState<number>(0);
  const [signatureOffsetY, setSignatureOffsetY] = useState<number>(0);
  const [showSizingPanel, setShowSizingPanel] = useState<boolean>(false);
  const [useLetterhead, setUseLetterhead] = useState<boolean>(true); // Toggle letterhead background graphic vs blank stationery

  // Hidden File Input Ref for Custom Signature Upload
  const signatureFileInputRef = useRef<HTMLInputElement | null>(null);
  const [letterError, setLetterError] = useState<string | null>(null);

  // Handle Custom Signature File Upload
  const handleSignatureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setLetterError('Please upload a valid signature image file (PNG, JPG, SVG, or WEBP).');
      e.target.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setLetterError('Signature image exceeds 5 MB limit. Please choose a smaller image.');
      e.target.value = '';
      return;
    }
    setLetterError(null);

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

  // Multi-Language Output State
  const [targetLang, setTargetLang] = useState<string>('en');
  const [generatedLetter, setGeneratedLetter] = useState<string>('');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [savedToVault, setSavedToVault] = useState<boolean>(false);
  const [editMode, setEditMode] = useState<boolean>(false);

  // Find active employee object
  const activeEmployee = employees.find(e => e.id === selectedEmpId);
  const activeLetterType = LETTER_TYPES.find(t => t.id === letterType);

  // Dynamically resolve active signature URL matching the selected signatory
  const activeSignatureUrl = showSignature
    ? getSignatorySignature(signatoryName, customSignatureUrl || null)
    : null;

  // Handle Signatory Selection and Auto-fill Designation & Signature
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

  // Sync subject when letter type changes
  useEffect(() => {
    const selectedType = LETTER_TYPES.find(t => t.id === letterType);
    if (selectedType) {
      setSubject(selectedType.defaultSubject);
    }
  }, [letterType]);

  // Construct target employee details
  const getEmployeeDetailsObj = () => {
    if (!isManualEntry && activeEmployee) {
      return {
        name: activeEmployee.name,
        empNo: activeEmployee.empNo,
        qid: activeEmployee.qid || 'N/A',
        designation: activeEmployee.designation,
        department: activeEmployee.department,
        basicSalary: canViewFinancial ? activeEmployee.basicSalary : 0,
        doj: activeEmployee.doj,
        nationality: activeEmployee.nationality
      };
    }
    return {
      name: manualEmpName,
      empNo: manualEmpNo,
      qid: manualQid,
      designation: manualDesignation,
      department: manualDepartment,
      basicSalary: canViewFinancial ? manualSalary : 0,
      doj: manualDoj,
      nationality: manualNationality
    };
  };

  // Build strict English draft directly from inserted Incident / Reason Details (no added details)
  const buildStrictEnglishDraft = () => {
    const emp = getEmployeeDetailsObj();
    const empName = emp.name || 'Employee';
    const empNo = emp.empNo || '—';
    const desig = emp.designation || '—';
    const dept = emp.department || '—';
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

  // Generate Letter Handler
  const handleGenerateLetter = async (overrideLang?: string) => {
    const langToUse = overrideLang || targetLang;
    setCopied(false);
    setSavedToVault(false);
    setLetterError(null);

    if (langToUse === 'en') {
      setGeneratedLetter(buildStrictEnglishDraft());
      return;
    }

    setIsGenerating(true);
    const empDetails = getEmployeeDetailsObj();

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

      const data = await response.json().catch(() => ({}));
      if (response.ok && data.success && data.letterText) {
        setGeneratedLetter(data.letterText);
      } else {
        setLetterError(data?.error || `Translation service failed (HTTP ${response.status}). Your current draft has been preserved.`);
      }
    } catch (err) {
      console.error('Error generating letter:', err);
      setLetterError('Unable to reach letter translation service. Your current draft has been preserved.');
    } finally {
      setIsGenerating(false);
    }
  };

  // Live-sync preview in English strictly from inserted Incident / Reason Details without adding extra details
  useEffect(() => {
    if (!editMode && targetLang === 'en') {
      setGeneratedLetter(buildStrictEnglishDraft());
    }
  }, [
    editMode,
    targetLang,
    selectedEmpId,
    isManualEntry,
    manualEmpName,
    manualEmpNo,
    manualDesignation,
    manualDepartment,
    subject,
    incidentDetails,
    letterDate
  ]);

  const unfilledPlaceholders = React.useMemo(() => {
    const matches = generatedLetter.match(/\[[A-Za-z0-9_\s/.,-]{2,40}\]/g) || [];
    return Array.from(new Set(matches));
  }, [generatedLetter]);

  // Handle Copy to Clipboard
  const handleCopy = () => {
    if (!generatedLetter.trim()) {
      setLetterError('Nothing to copy yet. Please enter letter details first.');
      return;
    }
    navigator.clipboard.writeText(generatedLetter).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Handle Save to Employee Vault
  const handleSaveToVault = () => {
    const empDetails = getEmployeeDetailsObj();
    if (unfilledPlaceholders.length > 0) {
      setLetterError(`Please fill unresolved placeholders (${unfilledPlaceholders.join(', ')}) before archiving to Vault.`);
      return;
    }
    setLetterError(null);
    const empIdToUse = (!isManualEntry && activeEmployee) ? activeEmployee.id : 'emp-manual';
    const refYear = letterDate.slice(0, 4) || getQatarTodayISO().slice(0, 4);

    addDocument({
      employeeId: empIdToUse,
      employeeName: empDetails.name || 'Employee',
      empNo: empDetails.empNo || '',
      docType: 'Admin Letter',
      docName: `${subject} (${targetLang.toUpperCase()})`,
      docNumber: `ATC-LTR-${refYear}-${empDetails.empNo || '000'}`,
      issueDate: letterDate,
      expiryDate: '',
      verificationStatus: 'Verified',
      verifiedBy: currentUser?.name || signatoryName || 'HR Compliance',
      verifiedDate: getQatarTodayISO(),
      notes: `Generated Admin Letter (${targetLang.toUpperCase()}): ${subject}`,
      fileUrl: ''
    });

    setSavedToVault(true);
    setTimeout(() => setSavedToVault(false), 3000);
  };

  // Print Handler via invisible iframe (iFrame/CSP-safe, avoids window.open)
  const handlePrint = () => {
    if (unfilledPlaceholders.length > 0) {
      setLetterError(`Unfilled placeholders remain in letter (${unfilledPlaceholders.join(', ')}). Edit text before printing.`);
      return;
    }
    setLetterError(null);

    const empDetails = getEmployeeDetailsObj();
    const isRtl = targetLang === 'ar';
    const refYear = letterDate.slice(0, 4) || getQatarTodayISO().slice(0, 4);
    const htmlString = generateOfficialPrintHTML({
      title: subject,
      rawText: generatedLetter,
      isRtl,
      refNo: `TC/HR/LTR/${refYear}/${empDetails.empNo || '0000'}`,
      dateStr: letterDate,
      employeeDetails: empDetails,
      signatoryName,
      signatoryRole: signatoryTitle,
      signatureUrl: activeSignatureUrl,
      showSignature,
      showSeal,
      sealColor,
      signatureSize,
      sealSize,
      sealOffset,
      signatureOffset,
      signatureOffsetY,
      letterType,
      lawRef: activeLetterType?.lawRef || 'Qatar Labour Law (Law No. 14 of 2004)',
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

    const existing = document.getElementById('hr-letter-print-iframe');
    if (existing) existing.remove();
    const iframe = document.createElement('iframe');
    iframe.id = 'hr-letter-print-iframe';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      iframe.remove();
      setLetterError('Print preview frame blocked by browser policy.');
      return;
    }
    doc.open();
    doc.write(htmlString);
    doc.close();
    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch (err) {
        console.error('Letter print failed:', err);
        setLetterError('Unable to open browser print dialog.');
      }
    }, 350);
    setTimeout(() => iframe.remove(), 6000);
  };

  return (
    <div className="space-y-6">
      
      {/* HEADER BAR */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2">
            <span className="p-1.5 bg-amber-500/10 text-amber-400 rounded-lg">
              <FileEdit className="w-5 h-5" />
            </span>
            <span className="text-xs font-bold text-amber-400 uppercase tracking-wider">
              Issue Letter &amp; Official Administrative Notices
            </span>
            <span className="text-slate-600" aria-hidden="true">&middot;</span>
            <span className="text-[11px] text-purple-300 font-semibold">
              Multi-Lang Letter Builder
            </span>
          </div>
          <h1 className="text-2xl font-black text-white tracking-tight mt-1">
            Issue Letter
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Draft, preview, translate, and print official HR letters strictly based on your inserted Incident / Reason Details using the Salary Statement letterhead format.
          </p>
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          <button
            onClick={() => handleGenerateLetter()}
            disabled={isGenerating}
            className="bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-xs transition shadow flex items-center space-x-2"
          >
            {isGenerating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{isGenerating ? 'Drafting Letter...' : 'Re-Draft Letter'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[410px_1fr] gap-6 items-start">
        
        {/* LEFT FORM PANEL */}
        <div className="space-y-5">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-lg space-y-4">
            
            <div className="border-b border-slate-800 pb-3 flex items-center justify-between">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-200 flex items-center space-x-1.5">
                <FileText className="w-4 h-4 text-amber-400" />
                <span>Letter Parameters & Subject</span>
              </h2>
              <span className="text-[10px] bg-slate-800 text-slate-400 px-2 py-0.5 rounded font-mono">STEP 1</span>
            </div>

            {/* 1. Letter Type Selector */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Select Admin Letter Category *
              </label>
              <select
                value={letterType}
                onChange={e => setLetterType(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 text-amber-300 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              >
                {LETTER_TYPES.filter(t => canViewFinancial || (t.id !== 'salary_cert' && t.id !== 'eosb_settlement')).map(t => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Employee Selection with Search Box */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-slate-300">
                  Select Employee *
                </label>
                <button
                  type="button"
                  onClick={() => setIsManualEntry(!isManualEntry)}
                  className="text-[10px] font-bold text-amber-400 hover:underline"
                >
                  {isManualEntry ? '← Search Directory' : '+ Manual Entry'}
                </button>
              </div>

              {!isManualEntry ? (
                <EmployeeSearchPicker
                  employees={employees}
                  selectedEmployeeId={selectedEmpId}
                  onSelectEmployee={emp => setSelectedEmpId(emp.id)}
                  placeholder="Search by name, ID (e.g. 1003), QID, or job..."
                  label=""
                />
              ) : (
                <div className="grid grid-cols-2 gap-2 p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs">
                  <div>
                    <span className="text-[10px] text-slate-400 block">Name:</span>
                    <input
                      type="text"
                      value={manualEmpName}
                      onChange={e => setManualEmpName(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded p-1 text-white font-semibold text-xs"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Emp No / QID:</span>
                    <input
                      type="text"
                      value={manualEmpNo}
                      onChange={e => setManualEmpNo(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded p-1 text-white font-semibold text-xs"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Designation:</span>
                    <input
                      type="text"
                      value={manualDesignation}
                      onChange={e => setManualDesignation(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded p-1 text-white font-semibold text-xs"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-slate-400 block">Department:</span>
                    <input
                      type="text"
                      value={manualDepartment}
                      onChange={e => setManualDepartment(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded p-1 text-white font-semibold text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Selected Employee Quick Preview Card */}
            {!isManualEntry && activeEmployee && (
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 flex items-center justify-between text-xs">
                <div>
                  <span className="font-bold text-white block">{activeEmployee.name}</span>
                  <span className="text-slate-400 text-[11px]">{activeEmployee.designation} • {activeEmployee.department}</span>
                </div>
                <div className="text-right font-mono text-[11px]">
                  <span className="text-amber-400 font-bold block">QID: {activeEmployee.qid || 'N/A'}</span>
                  {canViewFinancial ? (
                    <span className="text-slate-400">Salary: QAR {activeEmployee.basicSalary}</span>
                  ) : (
                    <span className="text-slate-500 inline-flex items-center space-x-1">
                      <Lock className="w-3 h-3" />
                      <span>Salary Confidential</span>
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* 3. Subject Input */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Subject Line *
              </label>
              <input
                type="text"
                value={subject}
                onChange={e => setSubject(e.target.value)}
                placeholder="e.g. First Written Warning – Safety & Worksite Compliance"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/50"
              />
            </div>

            {/* 4. Incident / Details Textarea */}
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1">
                Incident / Reason Details *
              </label>
              <textarea
                rows={5}
                value={incidentDetails}
                onChange={e => setIncidentDetails(e.target.value)}
                placeholder="Enter the exact incident details, warning reason, or certificate content to include in this letter..."
                className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-slate-100 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/50 leading-relaxed font-sans"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Only the details entered above will appear in the letter body. No additional details or extra clauses will be added.
              </p>
            </div>

            {/* 5. Signatory Selection & Signature Mapping Section */}
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-slate-200 flex items-center space-x-1.5">
                  <PenTool className="w-3.5 h-3.5 text-amber-400" />
                  <span>Authorized Signatory & Signature</span>
                </label>
                {isDesignationAutofilled && (
                  <span className="text-[10px] font-bold text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-2 py-0.5 rounded flex items-center space-x-1">
                    <CheckCircle2 className="w-2.5 h-2.5" />
                    <span>Auto-mapped</span>
                  </span>
                )}
              </div>

              {/* Signatory Dropdown */}
              <div>
                <label className="block text-[11px] font-medium text-slate-400 mb-1">
                  Select Signatory Official
                </label>
                <select
                  value={selectedSignatoryId}
                  onChange={e => handleSignatoryChange(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-2 text-xs text-slate-100 font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                >
                  <optgroup label="🏢 Corporate Authorized Signatories">
                    {AUTHORIZED_SIGNATORIES.map(sig => (
                      <option key={sig.id} value={sig.id}>
                        {sig.name} — {sig.designation}
                      </option>
                    ))}
                  </optgroup>

                  {currentUser && (
                    <optgroup label="👤 Current Logged-in User">
                      <option value="current_user">
                        {currentUser.name} — {currentUser.designation || currentUser.role}
                      </option>
                    </optgroup>
                  )}

                  <optgroup label="👥 Management & Staff Directory">
                    {employees
                      .filter(e => !AUTHORIZED_SIGNATORIES.some(s => s.name.toLowerCase() === e.name.toLowerCase()))
                      .slice(0, 10)
                      .map(emp => (
                        <option key={emp.id} value={emp.id}>
                          {emp.name} — {emp.designation || emp.role}
                        </option>
                      ))}
                  </optgroup>

                  <optgroup label="✏️ Custom Entry">
                    <option value="custom">✍️ Custom Signatory (Enter manually below)</option>
                  </optgroup>
                </select>
              </div>

              {/* Signatory Name & Auto-filled Designation Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 mb-0.5">
                    Signatory Full Name
                  </label>
                  <input
                    type="text"
                    value={signatoryName}
                    onChange={e => {
                      setSignatoryName(e.target.value);
                      setSelectedSignatoryId('custom');
                    }}
                    placeholder="e.g. Authorized Signatory"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 font-medium focus:ring-1 focus:ring-amber-500"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-0.5">
                    <label className="block text-[10px] font-bold text-slate-400">
                      Designation / Title
                    </label>
                    <span className="text-[9px] text-amber-400/80 font-mono">Auto-filled</span>
                  </div>
                  <input
                    type="text"
                    value={signatoryTitle}
                    onChange={e => {
                      setSignatoryTitle(e.target.value);
                      setIsDesignationAutofilled(false);
                    }}
                    placeholder="e.g. HR Manager"
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 font-medium focus:ring-1 focus:ring-amber-500"
                  />
                </div>
              </div>

              {/* Signature Options with Name, Upload & Live Image Preview */}
              <div className="pt-2 border-t border-slate-800/80 space-y-2.5">
                {/* Hidden File Input for Custom Signature Upload */}
                <input
                  type="file"
                  ref={signatureFileInputRef}
                  onChange={handleSignatureUpload}
                  accept="image/png,image/jpeg,image/webp,image/svg+xml"
                  className="hidden"
                />

                <div className="flex items-center justify-between">
                  <label className="flex items-center space-x-2 cursor-pointer text-xs font-semibold text-slate-200">
                    <input
                      type="checkbox"
                      checked={showSignature}
                      onChange={e => setShowSignature(e.target.checked)}
                      className="rounded border-slate-700 text-amber-500 focus:ring-amber-500 bg-slate-900"
                    />
                    <span>Attach Official Signatory Signature</span>
                  </label>
                  {showSignature && (
                    <span className="text-[10px] font-mono text-emerald-400 bg-emerald-950/60 border border-emerald-800/60 px-2 py-0.5 rounded">
                      {customSignatureUrl ? '✨ Custom Uploaded Sign' : `Sign: ${signatoryName}`}
                    </span>
                  )}
                </div>

                {/* Signature Preview & Actions Panel */}
                {showSignature && (
                  <div className="p-3 bg-slate-900/90 border border-slate-800 rounded-xl space-y-3">
                    
                    {/* Top row: Signature canvas preview & signatory identity */}
                    <div className="flex items-center space-x-3">
                      <div className="h-14 w-32 bg-white/95 rounded-lg border border-slate-600 flex items-center justify-center p-1 overflow-hidden shadow-inner shrink-0 relative">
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
                        <div className="text-[12px] font-bold text-slate-100 truncate">
                          {signatoryName}
                        </div>
                        <div className="text-[10.5px] text-slate-400 truncate">
                          {signatoryTitle}
                        </div>
                        <div className="mt-1 flex items-center space-x-1.5">
                          <span className="text-[9px] px-1.5 py-0.2 font-mono rounded bg-slate-800 text-amber-400 border border-slate-700">
                            {customSignatureUrl ? 'Custom Image' : 'Official Preset'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Bottom row: Neatly aligned signature action buttons */}
                    <div className="grid grid-cols-3 gap-1.5 pt-1 border-t border-slate-800/80">
                      <button
                        type="button"
                        onClick={() => handleResetToPresetSignatory('nadia_al_mahmoud')}
                        className={`text-[11px] py-1.5 px-2 rounded-lg font-bold transition border flex items-center justify-center space-x-1 whitespace-nowrap shrink-0 ${
                          !customSignatureUrl && (signatoryName.toLowerCase().includes('nadia') || signatoryName.toLowerCase().includes('mahmoud'))
                            ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm font-extrabold'
                            : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                        }`}
                      >
                        <span>✍️</span>
                        <span className="truncate">Nadia (HR)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleResetToPresetSignatory('tariq_al_mansoori')}
                        className={`text-[11px] py-1.5 px-2 rounded-lg font-bold transition border flex items-center justify-center space-x-1 whitespace-nowrap shrink-0 ${
                          !customSignatureUrl && signatoryName.toLowerCase().includes('tariq')
                            ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-sm font-extrabold'
                            : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                        }`}
                      >
                        <span>✍️</span>
                        <span className="truncate">Tariq (GM)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => signatureFileInputRef.current?.click()}
                        className={`text-[11px] py-1.5 px-2 rounded-lg font-bold transition border flex items-center justify-center space-x-1 whitespace-nowrap shrink-0 ${
                          customSignatureUrl
                            ? 'bg-purple-600 text-white border-purple-400 shadow-sm font-extrabold'
                            : 'bg-slate-950 text-purple-300 border-purple-500/40 hover:bg-purple-950/40 hover:text-white'
                        }`}
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span className="truncate">{customSignatureUrl ? 'Change Sign' : 'Upload Sign'}</span>
                      </button>
                    </div>

                    {/* Custom Signature active banner with clear button */}
                    {customSignatureUrl && (
                      <div className="flex items-center justify-between bg-purple-950/40 border border-purple-800/60 rounded-lg p-2 text-xs">
                        <div className="flex items-center space-x-1.5 text-purple-300 text-[10.5px]">
                          <CheckCircle2 className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                          <span className="truncate">Custom signature active on letterhead</span>
                        </div>
                        <button
                          type="button"
                          onClick={handleClearCustomSignature}
                          className="text-[10px] bg-slate-900 hover:bg-red-950/80 text-slate-300 hover:text-red-300 border border-slate-700 hover:border-red-800 px-2 py-0.5 rounded font-bold transition flex items-center space-x-1 shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Reset</span>
                        </button>
                      </div>
                    )}

                  </div>
                )}
              </div>

              {/* Issue Date */}
              <div>
                <label className="block text-[10px] font-bold text-slate-400 mb-0.5">
                  Official Issue Date
                </label>
                <input
                  type="date"
                  value={letterDate}
                  onChange={e => setLetterDate(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100 font-mono font-medium focus:ring-1 focus:ring-amber-500"
                />
              </div>
            </div>

            {/* Submit Auto Draft Button */}
            <button
              type="button"
              onClick={() => handleGenerateLetter()}
              disabled={isGenerating}
              className="w-full bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 font-bold py-3 rounded-xl text-xs transition shadow-lg flex items-center justify-center space-x-2"
            >
              {isGenerating ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Drafting & Translating Legal Letter...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Generate Official Letter Now</span>
                </>
              )}
            </button>

          </div>
        </div>

        {/* RIGHT PREVIEW & MULTI-LANGUAGE CONVERTER PANEL */}
        <div className="min-w-0 space-y-4">
          
          {/* Multi-Language Selector Toolbar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-lg space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center space-x-1.5">
                <Globe className="w-4 h-4 text-amber-400" />
                <span>Target Language Converter:</span>
              </span>
              <span className="text-[10px] text-slate-400 font-mono">
                Active Script: <strong className="text-amber-300">{TARGET_LANGUAGES.find(l => l.code === targetLang)?.scriptName}</strong>
              </span>
            </div>

            {/* Language Pills */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {TARGET_LANGUAGES.map(lang => {
                const isActive = targetLang === lang.code;
                return (
                  <button
                    key={lang.code}
                    onClick={() => {
                      setTargetLang(lang.code);
                      handleGenerateLetter(lang.code);
                    }}
                    disabled={isGenerating}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-1.5 border ${
                      isActive
                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-md font-extrabold'
                        : 'bg-slate-950 text-slate-300 border-slate-800 hover:border-slate-700 hover:text-white'
                    }`}
                  >
                    <span>{lang.flag}</span>
                    <span>{lang.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* DOCUMENT LETTERHEAD CONTAINER */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-xl overflow-hidden space-y-0">
            
            {/* Top Customizer Bar */}
            <div className="bg-slate-950 px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
              
              {/* Left: Letterhead Format, Seal, Ink & Sizing options */}
              <div className="flex items-center flex-wrap gap-2.5">
                
                {/* Letterhead Print Mode Toggle */}
                <div className="flex items-center space-x-1 bg-slate-900 border border-slate-800 p-0.5 rounded-lg">
                  <span className="text-[11px] font-bold text-slate-300 px-1.5">📄 Format:</span>
                  <button
                    type="button"
                    onClick={() => setUseLetterhead(true)}
                    className={`px-2 py-0.5 text-[10.5px] rounded font-bold transition ${
                      useLetterhead
                        ? 'bg-amber-500 text-slate-950 font-extrabold shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    With Letterhead
                  </button>
                  <button
                    type="button"
                    onClick={() => setUseLetterhead(false)}
                    className={`px-2 py-0.5 text-[10.5px] rounded font-bold transition ${
                      !useLetterhead
                        ? 'bg-amber-500 text-slate-950 font-extrabold shadow-sm'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title={`Print on pre-printed ${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} official stationery paper`}
                  >
                    Plain Paper
                  </button>
                </div>

                <label className="flex items-center space-x-1.5 cursor-pointer text-slate-300 font-medium">
                  <input
                    type="checkbox"
                    checked={showSeal}
                    onChange={e => setShowSeal(e.target.checked)}
                    className="rounded border-slate-700 text-amber-500 focus:ring-amber-500 bg-slate-900"
                  />
                  <span>Official QR Seal</span>
                </label>

                {showSeal && (
                  <div className="flex items-center space-x-1 bg-slate-900 px-2 py-0.5 rounded-lg border border-slate-800">
                    <span className="text-[10px] text-slate-400 uppercase font-bold mr-0.5">Ink:</span>
                    {(['blue', 'red', 'navy'] as const).map(color => (
                      <button
                        key={color}
                        onClick={() => setSealColor(color)}
                        className={`text-[10px] px-1.5 py-0.5 rounded font-bold transition uppercase ${
                          sealColor === color
                            ? color === 'red' ? 'bg-red-600 text-white' : color === 'navy' ? 'bg-slate-700 text-white' : 'bg-blue-600 text-white'
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {color}
                      </button>
                    ))}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setShowSizingPanel(!showSizingPanel)}
                  className={`text-[11px] px-2.5 py-1 rounded-lg font-bold border transition flex items-center space-x-1.5 ${
                    showSizingPanel
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-slate-900 text-slate-300 border-slate-800 hover:text-white hover:border-slate-700'
                  }`}
                >
                  <PenTool className="w-3 h-3 text-amber-400" />
                  <span>📐 Resize Stamp & Sign ({sealSize}px / {signatureSize}px)</span>
                </button>
              </div>

              {/* Right: Actions Toolbar */}
              <div className="flex items-center space-x-2">
                <button
                  onClick={() => setEditMode(!editMode)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition border ${
                    editMode
                      ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  {editMode ? 'Preview Mode' : '✏️ Edit Text'}
                </button>

                <button
                  onClick={handleCopy}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center space-x-1"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
                  <span>{copied ? 'Copied!' : 'Copy'}</span>
                </button>

                <button
                  onClick={handleSaveToVault}
                  className="bg-purple-600 hover:bg-purple-500 text-white px-3 py-1 rounded-lg text-xs font-bold transition flex items-center space-x-1 border border-purple-400/40 shadow"
                >
                  {savedToVault ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{savedToVault ? 'Saved!' : 'Save to Vault'}</span>
                </button>

                <button
                  onClick={handlePrint}
                  className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-3 py-1 rounded-lg text-xs font-bold transition flex items-center space-x-1 shadow font-bold"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / PDF</span>
                </button>
              </div>
            </div>

            {(letterError || unfilledPlaceholders.length > 0) && (
              <div className={`px-4 py-2 border-b text-xs flex items-center justify-between gap-2 ${
                letterError
                  ? 'bg-red-950/60 border-red-800/70 text-red-200'
                  : 'bg-amber-950/50 border-amber-800/60 text-amber-200'
              }`}>
                <div className="flex items-center space-x-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    {letterError || `Unresolved placeholder(s) detected: ${unfilledPlaceholders.join(', ')}. Switch to Edit Text to replace before printing or saving.`}
                  </span>
                </div>
                {letterError && (
                  <button
                    type="button"
                    onClick={() => setLetterError(null)}
                    className="text-[11px] font-bold px-2 py-0.5 rounded bg-slate-900/70 hover:bg-slate-800"
                  >
                    Dismiss
                  </button>
                )}
              </div>
            )}

            {/* Manual Sizing & Positioning Control Sub-Panel */}
            {showSizingPanel && (
              <div className="bg-slate-950/95 border-b border-slate-800 px-4 py-3 text-xs space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  
                  {/* Seal Stamp Size Slider */}
                  <div className="space-y-1.5 bg-slate-900/80 p-2.5 rounded-xl border border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-300 text-[11px]">Seal Stamp Size</span>
                      <span className="font-mono text-amber-400 font-bold text-[11px] tabular-nums">{sealSize} px</span>
                    </div>
                    <input
                      type="range"
                      min={45}
                      max={260}
                      step={1}
                      value={sealSize}
                      onChange={e => setSealSize(Number(e.target.value))}
                      className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-500"
                    />
                    <div className="flex items-center justify-between gap-1 pt-1">
                      {[
                        { label: 'Compact', size: 100 },
                        { label: 'Standard A4', size: 135 },
                        { label: 'Large', size: 165 },
                        { label: 'Max', size: 200 }
                      ].map(preset => (
                        <button
                          key={preset.size}
                          type="button"
                          onClick={() => setSealSize(preset.size)}
                          className={`text-[9.5px] px-1.5 py-0.5 rounded transition ${
                            sealSize === preset.size
                              ? 'bg-amber-500 text-slate-950 font-bold'
                              : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Signature Height Slider */}
                  <div className="space-y-1.5 bg-slate-900/80 p-2.5 rounded-xl border border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-300 text-[11px]">Signature Size</span>
                      <span className="font-mono text-amber-400 font-bold text-[11px] tabular-nums">{signatureSize} px</span>
                    </div>
                    <input
                      type="range"
                      min={35}
                      max={320}
                      step={1}
                      value={signatureSize}
                      onChange={e => setSignatureSize(Number(e.target.value))}
                      className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-500"
                    />
                    <div className="flex items-center justify-between gap-1 pt-1">
                      {[
                        { label: 'Compact', size: 70 },
                        { label: 'Standard A4', size: 95 },
                        { label: 'Large', size: 125 },
                        { label: 'Max', size: 160 }
                      ].map(preset => (
                        <button
                          key={preset.size}
                          type="button"
                          onClick={() => setSignatureSize(preset.size)}
                          className={`text-[9.5px] px-1.5 py-0.5 rounded transition ${
                            signatureSize === preset.size
                              ? 'bg-amber-500 text-slate-950 font-bold'
                              : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Seal Horizontal Alignment Offset */}
                  <div className="space-y-1.5 bg-slate-900/80 p-2.5 rounded-xl border border-slate-800">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-300 text-[11px]">Seal Alignment Offset</span>
                      <span className="font-mono text-amber-400 font-bold text-[11px] tabular-nums">
                        {sealOffset === 0 ? 'Standard (0px)' : `${sealOffset > 0 ? '+' : ''}${sealOffset}px`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-240}
                      max={280}
                      step={1}
                      value={sealOffset}
                      onChange={e => setSealOffset(Number(e.target.value))}
                      className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-500"
                    />
                    <div className="flex items-center justify-between gap-1 pt-1">
                      {[
                        { label: 'Left (-30)', val: -30 },
                        { label: 'Standard (0)', val: 0 },
                        { label: 'Right (+30)', val: 30 },
                        { label: 'Reset All', val: 'reset' }
                      ].map((preset, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            if (preset.val === 'reset') {
                              setSealSize(135);
                              setSignatureSize(95);
                              setSealOffset(0);
                              setSignatureOffset(0);
                              setSignatureOffsetY(0);
                            } else {
                              setSealOffset(preset.val as number);
                            }
                          }}
                          className={`text-[9.5px] px-1.5 py-0.5 rounded transition ${
                            preset.val === 'reset'
                              ? 'bg-slate-800 hover:bg-slate-700 text-amber-300 font-bold'
                              : sealOffset === preset.val
                              ? 'bg-amber-500 text-slate-950 font-bold'
                              : 'bg-slate-950 text-slate-400 hover:text-slate-200 border border-slate-800'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>

                </div>
                <p className="text-[10.5px] text-slate-400">
                  Tip: Drag the signature anywhere inside the footer to position it, drag any corner handle to resize signature or seal, or drag the seal center horizontally.
                </p>
              </div>
            )}

            {/* LETTER PAPER BODY — Actual A4 Proportions */}
            <div className="p-4 sm:p-6 bg-slate-800/40 overflow-auto">
              {isGenerating ? (
                <div className="h-96 w-full flex flex-col items-center justify-center space-y-3 text-slate-400">
                  <RefreshCw className="w-8 h-8 animate-spin text-amber-400" />
                  <p className="text-xs font-bold">Translating and drafting legal administrative document...</p>
                </div>
              ) : editMode ? (
                <textarea
                  rows={24}
                  value={generatedLetter}
                  onChange={e => setGeneratedLetter(e.target.value)}
                  className="w-full h-full bg-slate-900 border border-slate-700 rounded-xl p-4 text-xs font-mono text-slate-100 focus:outline-none focus:ring-2 focus:ring-amber-500/50 leading-relaxed"
                />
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
                      refNo={`TC/HR/LTR/2026/${getEmployeeDetailsObj().empNo || '0000'}`}
                      companyName={company?.name}
                      employeeDetails={getEmployeeDetailsObj()}
                      signatoryName={signatoryName}
                      signatoryRole={signatoryTitle}
                      signatureUrl={activeSignatureUrl}
                      showSignature={showSignature}
                      showSeal={showSeal}
                      sealColor={sealColor}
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
                      lawRef={activeLetterType?.lawRef}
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
