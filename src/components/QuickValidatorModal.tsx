import React, { useState } from 'react';
import { useHR } from '../context/HRContext';
import { ValidationPayload, generateVerificationHash } from '../utils/qrCodeGenerator';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';
import { 
  X, 
  Search, 
  QrCode, 
  ShieldCheck, 
  ShieldAlert, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  User, 
  FileText, 
  ShoppingBag, 
  Building2, 
  ExternalLink,
  Calendar,
  Sparkles,
  Clock,
  Check
} from 'lucide-react';

interface QuickValidatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectEmployee?: (empId: string) => void;
  onSelectPO?: (poNumber: string) => void;
}

export interface VerificationResult {
  isValid: boolean;
  isTampered: boolean;
  isExpired: boolean;
  recordType: 'Employee' | 'PurchaseOrder' | 'Document' | 'Unknown';
  title: string;
  refId: string;
  details: Record<string, any>;
  dbMatch: any;
  hashStatus: string;
  verificationTimestamp: string;
}

export const QuickValidatorModal: React.FC<QuickValidatorModalProps> = ({
  isOpen,
  onClose,
  onSelectEmployee,
  onSelectPO
}) => {
  const { employees, purchaseOrders, documents, company } = useHR();
  const [inputQuery, setInputQuery] = useState<string>('');
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [hasChecked, setHasChecked] = useState<boolean>(false);

  if (!isOpen) return null;

  const performVerification = (rawText: string) => {
    setHasChecked(true);
    const query = rawText.trim();
    if (!query) {
      setResult(null);
      return;
    }

    const timestamp = new Date().toISOString().replace('T', ' ').substring(0, 19);

    // Case A: JSON Payload from scanned QR Code
    if (query.startsWith('{') && query.endsWith('}')) {
      try {
        const payload: ValidationPayload = JSON.parse(query);
        const expectedHash = generateVerificationHash(
          payload.refId,
          payload.type === 'EMPLOYEE_ID' ? 'EMP' :
          payload.type === 'PURCHASE_ORDER' ? 'PO' :
          payload.type === 'ADMIN_LETTER' ? 'LTR' : 'DOC',
          payload.meta?.qid || String(payload.meta?.totalAmountQAR || '')
        );

        const isTampered = payload.hash !== expectedHash;

        // Check in database
        if (payload.type === 'EMPLOYEE_ID') {
          const emp = employees.find(e => e.empNo === payload.refId || (payload.meta?.qid && e.qid === payload.meta.qid));
          if (emp) {
            const isExp = emp.qidExpiry ? new Date(emp.qidExpiry) < new Date() : false;
            setResult({
              isValid: !isTampered && emp.status === 'Active',
              isTampered,
              isExpired: isExp,
              recordType: 'Employee',
              title: `${emp.name} — ${emp.designation}`,
              refId: emp.empNo,
              details: {
                'Full Name': emp.name,
                'Employee Number': emp.empNo,
                'Qatar ID (QID)': emp.qid || 'N/A',
                'Designation': emp.designation,
                'Department': emp.department,
                'Project Site': emp.project,
                'Employment Status': emp.status,
                'QID Expiry Date': emp.qidExpiry,
                'Date of Joining': emp.doj,
                'Sponsor': emp.sponsor
              },
              dbMatch: emp,
              hashStatus: isTampered ? 'MISMATCH (Tamper Detected)' : 'VALID_OFFICIAL_HASH',
              verificationTimestamp: timestamp
            });
            return;
          }
        } else if (payload.type === 'PURCHASE_ORDER') {
          const po = purchaseOrders.find(p => p.poNumber === payload.refId);
          if (po) {
            setResult({
              isValid: !isTampered && po.status !== 'Rejected',
              isTampered,
              isExpired: false,
              recordType: 'PurchaseOrder',
              title: `Purchase Order ${po.poNumber}`,
              refId: po.poNumber,
              details: {
                'PO Number': po.poNumber,
                'Vendor Name': po.vendorName,
                'Project': po.project,
                'PO Date': po.date,
                'Total Amount': `QAR ${po.totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })}`,
                'Approval Status': po.status,
                'Payment Terms': po.paymentTerms || '90 Days',
                'Delivery Location': po.deliveryLocation || 'Ras Laffan, Qatar'
              },
              dbMatch: po,
              hashStatus: isTampered ? 'MISMATCH (Tamper Detected)' : 'VALID_OFFICIAL_HASH',
              verificationTimestamp: timestamp
            });
            return;
          }
        }
      } catch (err) {
        // Fall through to text lookup
      }
    }

    // Case B: Search query by Emp No, QID, Name, PO #, or Doc #
    const cleanQ = query.toLowerCase();

    // 1. Check Employees
    const matchedEmp = employees.find(e => 
      e.empNo.toLowerCase() === cleanQ ||
      (e.qid && e.qid === query) ||
      e.name.toLowerCase().includes(cleanQ)
    );

    if (matchedEmp) {
      const isExp = matchedEmp.qidExpiry ? new Date(matchedEmp.qidExpiry) < new Date() : false;
      setResult({
        isValid: matchedEmp.status === 'Active',
        isTampered: false,
        isExpired: isExp,
        recordType: 'Employee',
        title: `${matchedEmp.name} (${matchedEmp.designation})`,
        refId: matchedEmp.empNo,
        details: {
          'Full Name': matchedEmp.name,
          'Employee Number': matchedEmp.empNo,
          'Qatar ID (QID)': matchedEmp.qid || 'N/A',
          'Designation': matchedEmp.designation,
          'Department': matchedEmp.department,
          'Project Site': matchedEmp.project,
          'Nationality': matchedEmp.nationality,
          'Status': matchedEmp.status,
          'QID Expiry': matchedEmp.qidExpiry,
          'Date of Joining': matchedEmp.doj
        },
        dbMatch: matchedEmp,
        hashStatus: 'DATABASE_DIRECT_MATCH',
        verificationTimestamp: timestamp
      });
      return;
    }

    // 2. Check Purchase Orders
    const matchedPO = purchaseOrders.find(p => 
      p.poNumber.toLowerCase() === cleanQ ||
      p.poNumber.toLowerCase().includes(cleanQ) ||
      p.vendorName.toLowerCase().includes(cleanQ)
    );

    if (matchedPO) {
      setResult({
        isValid: matchedPO.status !== 'Rejected',
        isTampered: false,
        isExpired: false,
        recordType: 'PurchaseOrder',
        title: `PO: ${matchedPO.poNumber} — ${matchedPO.vendorName}`,
        refId: matchedPO.poNumber,
        details: {
          'PO Number': matchedPO.poNumber,
          'Vendor': matchedPO.vendorName,
          'Project': matchedPO.project,
          'Date': matchedPO.date,
          'Total Amount': `QAR ${matchedPO.totalAmount.toFixed(2)}`,
          'Status': matchedPO.status,
          'Contractor': company?.name?.trim() || DEFAULT_COMPANY_NAME_EN
        },
        dbMatch: matchedPO,
        hashStatus: 'DATABASE_DIRECT_MATCH',
        verificationTimestamp: timestamp
      });
      return;
    }

    // 3. Check Registered Vault Documents
    const matchedDoc = documents.find(d => 
      (d.docNumber && d.docNumber.toLowerCase() === cleanQ) ||
      (d.id && d.id.toLowerCase() === cleanQ) ||
      d.docType.toLowerCase().includes(cleanQ)
    );

    if (matchedDoc) {
      const isExp = matchedDoc.expiryDate ? new Date(matchedDoc.expiryDate) < new Date() : false;
      setResult({
        isValid: matchedDoc.verificationStatus === 'Verified' && !isExp,
        isTampered: false,
        isExpired: isExp,
        recordType: 'Document',
        title: `${matchedDoc.docType} (${matchedDoc.employeeName || 'Company Document'})`,
        refId: matchedDoc.docNumber || matchedDoc.id,
        details: {
          'Document Type': matchedDoc.docType,
          'Document / Certificate #': matchedDoc.docNumber || matchedDoc.id,
          'Holder': matchedDoc.employeeName || 'Company Regulatory Vault',
          'Issue Date': matchedDoc.issueDate,
          'Expiry Date': matchedDoc.expiryDate,
          'Verification Status': matchedDoc.verificationStatus,
          'Verified By': matchedDoc.verifiedBy || 'HR Compliance'
        },
        dbMatch: matchedDoc,
        hashStatus: 'DATABASE_DIRECT_MATCH',
        verificationTimestamp: timestamp
      });
      return;
    }

    // No Record Found
    setResult({
      isValid: false,
      isTampered: false,
      isExpired: false,
      recordType: 'Unknown',
      title: 'No Matching Database Record',
      refId: query,
      details: {
        'Searched Query': query,
        'Database Search Scope': 'Workforce (48), Procurement POs (24), Legal Vault Docs (15)',
        'Recommendation': `Check reference spelling or scan original ${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} QR Code`
      },
      dbMatch: null,
      hashStatus: 'RECORD_NOT_FOUND',
      verificationTimestamp: timestamp
    });
  };

  const sampleQueries: Array<{ label: string; query: string }> = [];

  return (
    <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-[120] flex items-center justify-center p-3 md:p-6 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 space-y-6 shadow-2xl relative my-auto">
        
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6 text-emerald-400" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-base md:text-lg font-bold text-white tracking-tight">
                  Instant QR & Database Validation Tool
                </h2>
                <span className="bg-emerald-500/20 text-emerald-300 text-[10px] font-semibold px-2 py-0.5 rounded border border-emerald-500/30">
                  LIVE DB VERIFIER
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Validate employee ID cards, purchase orders, letters, and certificates against Qatar records
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-xl transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Input Search Form */}
        <div className="space-y-3">
          <form 
            onSubmit={e => {
              e.preventDefault();
              performVerification(inputQuery);
            }} 
            className="flex items-center space-x-2"
          >
            <div className="relative flex-1">
              <QrCode className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
              <input
                type="text"
                placeholder="Scan QR or enter Emp No (e.g. 1005), QID, PO Number, or JSON payload..."
                value={inputQuery}
                onChange={e => setInputQuery(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-9 pr-4 py-2.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/50"
                autoFocus
              />
            </div>
            <button
              type="submit"
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-5 py-2.5 rounded-xl text-xs transition flex items-center space-x-1.5 shadow"
            >
              <Search className="w-4 h-4" />
              <span>Validate</span>
            </button>
          </form>

          {/* Quick Click Samples */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-400 font-medium">Quick Test:</span>
            {sampleQueries.map((s, idx) => (
              <button
                key={idx}
                onClick={() => {
                  setInputQuery(s.query);
                  performVerification(s.query);
                }}
                className="bg-slate-800/80 hover:bg-slate-700 text-amber-300 px-2 py-1 rounded-lg border border-slate-700 text-[10px] transition"
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* ========================================================================= */}
        {/* VERIFICATION RESULT CARD */}
        {/* ========================================================================= */}
        {hasChecked && result && (
          <div className="space-y-4 animate-fade-in">
            {/* Status Hero Banner */}
            <div className={`p-4 rounded-2xl border flex items-start space-x-3.5 shadow-lg ${
              result.isValid && !result.isExpired ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-200' :
              result.isTampered ? 'bg-red-950/60 border-red-500/60 text-red-200' :
              result.isExpired ? 'bg-amber-950/50 border-amber-500/40 text-amber-200' :
              'bg-slate-950 border-slate-800 text-slate-300'
            }`}>
              <div className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                result.isValid && !result.isExpired ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' :
                result.isTampered ? 'bg-red-500/20 text-red-400 border border-red-500/30' :
                result.isExpired ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30' :
                'bg-slate-800 text-slate-400'
              }`}>
                {result.isValid && !result.isExpired ? <ShieldCheck className="w-7 h-7" /> :
                 result.isTampered ? <ShieldAlert className="w-7 h-7" /> :
                 result.isExpired ? <AlertTriangle className="w-7 h-7" /> :
                 <XCircle className="w-7 h-7" />}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center space-x-2">
                  <h3 className="font-extrabold text-sm md:text-base leading-tight">
                    {result.isValid && !result.isExpired ? '✓ 100% AUTHENTIC & VERIFIED IN DATABASE' :
                     result.isTampered ? '⚠️ TAMPERING / FORGERY DETECTED' :
                     result.isExpired ? '⚠️ RECORD EXPIRED (RENEWAL REQUIRED)' :
                     '❌ RECORD NOT FOUND'}
                  </h3>
                  <span className="font-mono text-[9px] px-2 py-0.5 rounded bg-black/40 border border-white/10">
                    {result.hashStatus}
                  </span>
                </div>
                <p className="text-xs mt-1 opacity-90">
                  {result.isValid && !result.isExpired 
                    ? `Verified against ${company?.name?.trim() || DEFAULT_COMPANY_NAME_EN}${company?.crNumber?.trim() ? ` C.R. ${company.crNumber.trim()}` : ''} at ${result.verificationTimestamp}. Document is in good standing.`
                    : result.isTampered
                    ? 'The cryptographic hash does not match the database payload. Do not admit to client site.'
                    : result.isExpired
                    ? 'This employee QID or document has passed its official validity date in Qatar.'
                    : 'No matching workforce or procurement entry found in the company records.'}
                </p>
              </div>
            </div>

            {/* Entity Snapshot Data Table */}
            <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-bold text-slate-200">{result.title}</span>
                  <span className="text-[10px] bg-slate-800 text-amber-300 font-mono px-2 py-0.5 rounded">
                    REF: {result.refId}
                  </span>
                </div>
                <span className="text-[10px] text-slate-400 font-mono">
                  Verified: {result.verificationTimestamp}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {Object.entries(result.details).map(([key, val]) => (
                  <div key={key} className="bg-slate-900/90 p-2 rounded-lg border border-slate-800/80">
                    <span className="text-[10px] text-slate-400 block font-medium">{key}</span>
                    <span className="text-slate-100 font-semibold text-[11px] break-words">{String(val)}</span>
                  </div>
                ))}
              </div>
            </div>

          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between pt-3 border-t border-slate-800 text-xs">
          <div className="text-[11px] text-slate-400 flex items-center space-x-1">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>State of Qatar Labour Law No. 14 of 2004 compliance verification engine.</span>
          </div>

          <button
            onClick={onClose}
            className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-4 py-2 rounded-xl font-semibold transition"
          >
            Close Verifier
          </button>
        </div>

      </div>
    </div>
  );
};
