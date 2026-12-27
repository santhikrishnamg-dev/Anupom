import React, { useMemo, useRef, useState } from 'react';
import { Employee, EmployeeDocument } from '../types';
import { useHR } from '../context/HRContext';
import { formatAuditDateTime } from '../utils/employeeAuditUtils';
import {
  formatDocumentFileSize,
  processAndSaveEmployeeDocumentFile,
  triggerEmployeeDocumentDownload,
} from '../utils/employeeDocumentStorage';
import {
  FolderOpen,
  Upload,
  FileText,
  Download,
  Eye,
  Trash2,
  Edit,
  Plus,
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  X,
  FileCheck2,
  RefreshCw,
} from 'lucide-react';

interface EmployeeDocumentsTabProps {
  employee: Employee;
  documents: EmployeeDocument[];
  canEdit: boolean;
  onEmployeePatched?: (patch: Partial<Employee>) => void;
}

const DOC_TYPE_OPTIONS = [
  'QID',
  'Passport',
  'Gate Pass',
  'Visa',
  'Work Permit',
  'Employment Contract',
  'Offer Letter',
  'Medical Certificate',
  'Driving License',
  'Education Certificate',
  'Experience Certificate',
  'Other',
] as const;

function getDocExpiryBadge(doc: EmployeeDocument) {
  if (!doc.expiryDate || doc.expiryDate === 'N/A' || doc.expiryDate === 'No Expiry') {
    return {
      label: 'No Expiry / Permanent',
      cls: 'bg-slate-800 text-slate-300 border-slate-700',
      category: 'valid' as const,
    };
  }
  const exp = new Date(doc.expiryDate);
  if (Number.isNaN(exp.getTime())) {
    return {
      label: doc.expiryDate,
      cls: 'bg-slate-800 text-slate-300 border-slate-700',
      category: 'valid' as const,
    };
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    return {
      label: `Expired (${Math.abs(diffDays)}d ago)`,
      cls: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
      category: 'expired' as const,
    };
  }
  if (diffDays <= 60) {
    return {
      label: `Expiring in ${diffDays}d`,
      cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40',
      category: 'expiring' as const,
    };
  }
  return {
    label: `Valid (${diffDays}d left)`,
    cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
    category: 'valid' as const,
  };
}

function getDefaultDocNumberForType(docType: string, emp: Employee): string {
  switch (docType) {
    case 'QID':
      return emp.qid || '';
    case 'Passport':
      return emp.passportNo || '';
    case 'Gate Pass':
      return emp.gatePassNo || '';
    default:
      return '';
  }
}

function getDefaultExpiryForType(docType: string, emp: Employee): string {
  switch (docType) {
    case 'QID':
      return emp.qidExpiry || '';
    case 'Passport':
      return emp.passportExpiry || '';
    case 'Gate Pass':
      return emp.gatePassExpiry || '';
    case 'Visa':
      return emp.visaExpiry || emp.qidExpiry || '';
    case 'Work Permit':
      return emp.workPermitExpiry || '';
    default:
      return '';
  }
}

export const EmployeeDocumentsTab: React.FC<EmployeeDocumentsTabProps> = ({
  employee,
  documents,
  canEdit,
  onEmployeePatched,
}) => {
  const { addDocument, updateDocument, deleteDocument, updateEmployee, currentUser } = useHR();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const editFileInputRef = useRef<HTMLInputElement | null>(null);

  const [showUploadForm, setShowUploadForm] = useState(false);
  const [filterType, setFilterType] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Upload form state
  const [docType, setDocType] = useState<string>('QID');
  const [docTitle, setDocTitle] = useState<string>('');
  const [docNumber, setDocNumber] = useState<string>(() => getDefaultDocNumberForType('QID', employee));
  const [issueDate, setIssueDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [expiryDate, setExpiryDate] = useState<string>(() => getDefaultExpiryForType('QID', employee));
  const [noExpiry, setNoExpiry] = useState<boolean>(false);
  const [notes, setNotes] = useState<string>('');
  const [syncProfileFields, setSyncProfileFields] = useState<boolean>(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // Preview, Edit, Delete state
  const [previewDoc, setPreviewDoc] = useState<EmployeeDocument | null>(null);
  const [editingDoc, setEditingDoc] = useState<EmployeeDocument | null>(null);
  const [editReplacementFile, setEditReplacementFile] = useState<File | null>(null);
  const [isUpdatingDoc, setIsUpdatingDoc] = useState<boolean>(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const empDocuments = useMemo(() => {
    return documents
      .filter(
        (d) =>
          d.employeeId === employee.id ||
          (d.empNo && employee.empNo && d.empNo === employee.empNo)
      )
      .sort((a, b) => {
        const ta = new Date(a.uploadedAt || a.issueDate || 0).getTime() || 0;
        const tb = new Date(b.uploadedAt || b.issueDate || 0).getTime() || 0;
        return tb - ta;
      });
  }, [documents, employee.id, employee.empNo]);

  const counts = useMemo(() => {
    let valid = 0;
    let expiring = 0;
    let expired = 0;
    empDocuments.forEach((doc) => {
      const cat = getDocExpiryBadge(doc).category;
      if (cat === 'expired') expired++;
      else if (cat === 'expiring') expiring++;
      else valid++;
    });
    return { total: empDocuments.length, valid, expiring, expired };
  }, [empDocuments]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return empDocuments.filter((doc) => {
      const typeVal = doc.docType || doc.type || 'Other';
      if (filterType !== 'All' && typeVal !== filterType) return false;
      if (!q) return true;
      return (
        typeVal.toLowerCase().includes(q) ||
        (doc.title || doc.docName || '').toLowerCase().includes(q) ||
        (doc.docNumber || doc.documentNumber || '').toLowerCase().includes(q) ||
        (doc.fileName || '').toLowerCase().includes(q) ||
        (doc.notes || '').toLowerCase().includes(q)
      );
    });
  }, [empDocuments, filterType, searchQuery]);

  const handleDocTypeChange = (nextType: string) => {
    setDocType(nextType);
    const defaultNo = getDefaultDocNumberForType(nextType, employee);
    const defaultExp = getDefaultExpiryForType(nextType, employee);
    setDocNumber(defaultNo);
    setExpiryDate(defaultExp);
    const nonExpiringDefaults = ['Employment Contract', 'Offer Letter', 'Education Certificate', 'Experience Certificate'];
    setNoExpiry(nonExpiringDefaults.includes(nextType));
  };

  const resetUploadForm = () => {
    setDocType('QID');
    setDocTitle('');
    setDocNumber(getDefaultDocNumberForType('QID', employee));
    setIssueDate(new Date().toISOString().split('T')[0]);
    setExpiryDate(getDefaultExpiryForType('QID', employee));
    setNoExpiry(false);
    setNotes('');
    setSyncProfileFields(false);
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setStatusMessage({ type: 'error', text: 'Please select a file (PDF or Image under 5 MB) to upload and save.' });
      return;
    }

    setIsSaving(true);
    setStatusMessage(null);
    const docId = `doc-emp-${employee.id}-${Date.now()}`;

    try {
      const processed = await processAndSaveEmployeeDocumentFile(employee.id, docId, selectedFile);
      const nowIso = new Date().toISOString();
      const finalExpiry = noExpiry ? 'No Expiry' : expiryDate || 'No Expiry';
      const badge = getDocExpiryBadge({ expiryDate: finalExpiry } as EmployeeDocument);

      const newDoc: EmployeeDocument = {
        id: docId,
        employeeId: employee.id,
        employeeName: employee.name,
        empNo: employee.empNo,
        department: employee.department,
        docType,
        title: docTitle.trim() || `${docType} — ${employee.name}`,
        docName: docTitle.trim() || selectedFile.name,
        docNumber: docNumber.trim() || undefined,
        issueDate: issueDate || nowIso.split('T')[0],
        expiryDate: finalExpiry,
        fileName: processed.fileName,
        fileType: processed.fileType,
        fileSize: processed.fileSize,
        fileUrl: processed.fileUrl || '#',
        fileDataUrl: processed.fileDataUrl,
        storagePath: processed.storagePath,
        verificationStatus: badge.category === 'expired' ? 'Expired' : 'Verified',
        notes: notes.trim() || undefined,
        uploadedAt: nowIso,
        uploadedBy: currentUser?.name || 'HR Admin',
        syncToProfile: syncProfileFields,
      };

      addDocument(newDoc);

      if (syncProfileFields) {
        const patch: Partial<Employee> = {};
        if (docType === 'QID') {
          if (docNumber.trim()) patch.qid = docNumber.trim();
          if (!noExpiry && expiryDate) {
            patch.qidExpiry = expiryDate;
            patch.visaExpiry = expiryDate;
          }
        } else if (docType === 'Passport') {
          if (docNumber.trim()) patch.passportNo = docNumber.trim();
          if (!noExpiry && expiryDate) patch.passportExpiry = expiryDate;
        } else if (docType === 'Gate Pass') {
          if (docNumber.trim()) patch.gatePassNo = docNumber.trim();
          if (!noExpiry && expiryDate) patch.gatePassExpiry = expiryDate;
        } else if (docType === 'Visa' && !noExpiry && expiryDate) {
          patch.visaExpiry = expiryDate;
          patch.qidExpiry = expiryDate;
        } else if (docType === 'Work Permit' && !noExpiry && expiryDate) {
          patch.workPermitExpiry = expiryDate;
        }

        if (Object.keys(patch).length > 0) {
          updateEmployee(employee.id, patch);
          onEmployeePatched?.(patch);
        }
      }

      setStatusMessage({
        type: 'success',
        text: `✓ Saved "${processed.fileName}" in ${employee.name}'s directory with timestamp.`,
      });
      resetUploadForm();
      setShowUploadForm(false);
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Failed to upload and save document.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveEditDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc) return;
    setIsUpdatingDoc(true);
    setStatusMessage(null);

    try {
      const patch: Partial<EmployeeDocument> = {
        docType: editingDoc.docType,
        title: editingDoc.title,
        docNumber: editingDoc.docNumber,
        issueDate: editingDoc.issueDate,
        expiryDate: editingDoc.expiryDate,
        verificationStatus: editingDoc.verificationStatus,
        notes: editingDoc.notes,
      };

      if (editReplacementFile) {
        const processed = await processAndSaveEmployeeDocumentFile(
          employee.id,
          editingDoc.id,
          editReplacementFile
        );
        patch.fileName = processed.fileName;
        patch.fileType = processed.fileType;
        patch.fileSize = processed.fileSize;
        patch.fileUrl = processed.fileUrl || '#';
        patch.fileDataUrl = processed.fileDataUrl;
        patch.storagePath = processed.storagePath;
        patch.uploadedAt = new Date().toISOString();
        patch.uploadedBy = currentUser?.name || 'HR Admin';
      }

      updateDocument(editingDoc.id, patch);
      setEditingDoc(null);
      setEditReplacementFile(null);
      setStatusMessage({
        type: 'success',
        text: `✓ Updated document "${patch.title || patch.docType}" in employee directory.`,
      });
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err?.message || 'Failed to update document.',
      });
    } finally {
      setIsUpdatingDoc(false);
    }
  };

  const canSyncType = ['QID', 'Passport', 'Gate Pass', 'Visa', 'Work Permit'].includes(docType);

  return (
    <div className="space-y-4">
      {/* Header Banner & Summary Stats */}
      <div className="bg-slate-950/70 border border-slate-800 rounded-2xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
              <FolderOpen className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                Employee Personal Document Directory
              </h3>
              <p className="text-[11px] text-slate-400">
                Upload, store, preview, and manage QID, Passport, Gate Pass, Contracts &amp; Certificates for {employee.name} (#{employee.empNo}).
              </p>
            </div>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={() => {
                setShowUploadForm((prev) => !prev);
                setStatusMessage(null);
              }}
              className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition flex items-center gap-1.5 shadow cursor-pointer shrink-0 self-start sm:self-auto"
            >
              {showUploadForm ? <X className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
              <span>{showUploadForm ? 'Close Upload Form' : 'Upload & Save Document'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-2.5">
            <span className="text-[10px] text-slate-400 uppercase font-semibold block">Total Saved</span>
            <span className="text-lg font-black font-mono text-white">{counts.total}</span>
          </div>
          <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-2.5">
            <span className="text-[10px] text-emerald-400 uppercase font-semibold block">Valid / Active</span>
            <span className="text-lg font-black font-mono text-emerald-300">{counts.valid}</span>
          </div>
          <div className="bg-amber-950/30 border border-amber-500/30 rounded-xl p-2.5">
            <span className="text-[10px] text-amber-400 uppercase font-semibold block">Expiring ≤ 60d</span>
            <span className="text-lg font-black font-mono text-amber-300">{counts.expiring}</span>
          </div>
          <div className="bg-rose-950/30 border border-rose-500/30 rounded-xl p-2.5">
            <span className="text-[10px] text-rose-400 uppercase font-semibold block">Expired</span>
            <span className="text-lg font-black font-mono text-rose-300">{counts.expired}</span>
          </div>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            statusMessage.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusMessage.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span>{statusMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            className="text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Upload & Save Form */}
      {showUploadForm && canEdit && (
        <form
          onSubmit={handleUploadSubmit}
          className="bg-slate-950/90 border border-amber-500/40 rounded-2xl p-4 space-y-4 text-xs shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <span className="font-bold text-amber-300 flex items-center gap-2">
              <Plus className="w-4 h-4 text-amber-400" />
              <span>Upload &amp; Save Document to {employee.name}&apos;s Directory</span>
            </span>
            <span className="text-[10px] text-slate-400 font-mono">Max 5 MB • PDF, JPG, PNG, WebP</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-slate-400 mb-1 font-semibold">Document Type *</label>
              <select
                value={docType}
                onChange={(e) => handleDocTypeChange(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-semibold focus:outline-none focus:border-amber-400"
              >
                {DOC_TYPE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-semibold">Document Title / Label</label>
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                placeholder={`e.g. ${docType} Scan 2026`}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-semibold">Document / Reference Number</label>
              <input
                type="text"
                value={docNumber}
                onChange={(e) => setDocNumber(e.target.value)}
                placeholder="e.g. 29100000001"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-semibold">Issue Date</label>
              <input
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-slate-400 font-semibold">Expiry Date</label>
                <label className="inline-flex items-center gap-1 text-[10px] text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={noExpiry}
                    onChange={(e) => setNoExpiry(e.target.checked)}
                    className="rounded border-slate-600 bg-slate-800 text-amber-500"
                  />
                  <span>No Expiry</span>
                </label>
              </div>
              <input
                type="date"
                disabled={noExpiry}
                value={noExpiry ? '' : expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-amber-400 disabled:opacity-40"
              />
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-semibold">Notes / Remarks</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional remarks..."
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 focus:outline-none focus:border-amber-400"
              />
            </div>
          </div>

          {/* File Selector Dropzone */}
          <div className="bg-slate-900/80 border-2 border-dashed border-slate-700 hover:border-amber-500/60 rounded-xl p-4 transition">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
                  <FileCheck2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  {selectedFile ? (
                    <>
                      <p className="font-bold text-emerald-300 truncate">{selectedFile.name}</p>
                      <p className="text-[11px] text-slate-400 font-mono">
                        {formatDocumentFileSize(selectedFile.size)} • {selectedFile.type || 'Document'}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="font-semibold text-slate-200">Select file from your computer</p>
                      <p className="text-[11px] text-slate-400">
                        Accepts PDF, PNG, JPG, JPEG, WebP up to 5 MB. Stored directly in {employee.name}&apos;s directory.
                      </p>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,image/*"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 font-bold transition cursor-pointer"
                >
                  {selectedFile ? 'Change File' : 'Browse File'}
                </button>
              </div>
            </div>
          </div>

          {canSyncType && (
            <label className="flex items-center gap-2 text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={syncProfileFields}
                onChange={(e) => setSyncProfileFields(e.target.checked)}
                className="rounded border-slate-600 bg-slate-800 text-emerald-500"
              />
              <RefreshCw className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>
                Also update {docType} number &amp; expiry date on {employee.name}&apos;s profile record (logged with date &amp; time).
              </span>
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={() => {
                resetUploadForm();
                setShowUploadForm(false);
              }}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || !selectedFile}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-bold flex items-center gap-1.5 shadow cursor-pointer"
            >
              {isSaving && <span className="w-3.5 h-3.5 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />}
              <span>{isSaving ? 'Uploading & Saving...' : 'Save Document'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-xl px-3 py-1.5 text-xs text-slate-200 font-semibold focus:outline-none focus:border-amber-400"
          >
            <option value="All">All Document Types ({empDocuments.length})</option>
            {DOC_TYPE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search saved documents..."
            className="w-full bg-slate-950 border border-slate-800 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400"
          />
        </div>
      </div>

      {/* Saved Documents List */}
      {filteredDocs.length === 0 ? (
        <div className="bg-slate-950/60 border border-slate-800 rounded-2xl p-8 text-center space-y-3">
          <FolderOpen className="w-9 h-9 text-slate-500 mx-auto" />
          <p className="text-sm font-bold text-slate-200">No Documents Found in Directory</p>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Upload scanned QID, Passport, Gate Pass, Employment Contract, Medical Certificates, or other employee files here so they are permanently saved inside {employee.name}&apos;s directory.
          </p>
          {canEdit && !showUploadForm && (
            <button
              type="button"
              onClick={() => setShowUploadForm(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload First Document</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[50vh] overflow-y-auto pr-1">
          {filteredDocs.map((doc) => {
            const expiryBadge = getDocExpiryBadge(doc);
            const hasAttachedFile = Boolean(doc.fileDataUrl || (doc.fileUrl && doc.fileUrl !== '#'));
            const uploadedInfo = doc.uploadedAt ? formatAuditDateTime(doc.uploadedAt) : null;
            const sizeText = formatDocumentFileSize(doc.fileSize);
            const displayTitle = doc.title || doc.docName || `${doc.docType || doc.type || 'Document'}`;

            return (
              <div
                key={doc.id}
                className="bg-slate-950/75 border border-slate-800 rounded-2xl p-4 flex flex-col justify-between gap-3 hover:border-slate-700 transition"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-700 flex items-center justify-center text-amber-400 shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                            {doc.docType || doc.type || 'Document'}
                          </span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${expiryBadge.cls}`}>
                            {expiryBadge.label}
                          </span>
                        </div>
                        <h4 className="text-xs font-bold text-white mt-1 truncate" title={displayTitle}>
                          {displayTitle}
                        </h4>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] bg-slate-900/70 rounded-xl p-2.5 border border-slate-800/80">
                    <div>
                      <span className="text-slate-500">Doc No:</span>{' '}
                      <span className="font-mono text-slate-200">{doc.docNumber || doc.documentNumber || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Expiry:</span>{' '}
                      <span className="font-mono text-slate-200">{doc.expiryDate || 'No Expiry'}</span>
                    </div>
                    <div className="col-span-2 truncate">
                      <span className="text-slate-500">File:</span>{' '}
                      <span className="font-mono text-cyan-300">
                        {doc.fileName || (hasAttachedFile ? 'Attached Document' : 'Metadata Entry Only')}
                      </span>
                      {sizeText ? <span className="text-slate-500"> ({sizeText})</span> : null}
                    </div>
                    {uploadedInfo && (
                      <div className="col-span-2 flex items-center gap-1 text-[10px] text-slate-400">
                        <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                        <span>
                          Saved {uploadedInfo.displayDateTime}
                          {doc.uploadedBy ? ` by ${doc.uploadedBy}` : ''}
                        </span>
                      </div>
                    )}
                  </div>

                  {doc.notes && (
                    <p className="text-[11px] text-slate-400 italic line-clamp-2">{doc.notes}</p>
                  )}
                </div>

                {/* Actions */}
                {confirmDeleteId === doc.id ? (
                  <div className="flex items-center justify-between gap-2 bg-rose-950/40 border border-rose-500/40 rounded-xl p-2 text-[11px]">
                    <span className="text-rose-200 font-semibold">Delete this document?</span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 font-semibold"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          deleteDocument(doc.id);
                          setConfirmDeleteId(null);
                          setStatusMessage({
                            type: 'success',
                            text: `✓ Deleted "${displayTitle}" from ${employee.name}'s directory.`,
                          });
                        }}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold"
                      >
                        Confirm Delete
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      {hasAttachedFile ? (
                        <>
                          <button
                            type="button"
                            onClick={() => setPreviewDoc(doc)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>Preview</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerEmployeeDocumentDownload(doc)}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Download className="w-3 h-3" />
                            <span>Download</span>
                          </button>
                        </>
                      ) : (
                        <span className="text-[10px] text-slate-500 italic">No file binary attached</span>
                      )}
                    </div>

                    {canEdit && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingDoc({ ...doc });
                            setEditReplacementFile(null);
                          }}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 cursor-pointer"
                          title="Edit metadata or replace file"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(doc.id)}
                          className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/40 text-rose-400 border border-slate-700 cursor-pointer"
                          title="Delete document"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Document Preview Modal */}
      {previewDoc && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur-sm z-[70] flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="p-4 border-b border-slate-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h4 className="text-sm font-bold text-white truncate">
                  {previewDoc.title || previewDoc.fileName || previewDoc.docType}
                </h4>
                <p className="text-[11px] text-slate-400 truncate">
                  {previewDoc.docType} • {previewDoc.fileName || 'Document'} • Employee #{employee.empNo} ({employee.name})
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => triggerEmployeeDocumentDownload(previewDoc)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewDoc(null)}
                  className="p-1.5 rounded-xl bg-slate-800 text-slate-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-950 p-4 overflow-auto flex items-center justify-center min-h-[420px]">
              {(() => {
                const src = previewDoc.fileDataUrl || previewDoc.fileUrl;
                if (!src || src === '#') {
                  return <p className="text-xs text-slate-400">No previewable file attached.</p>;
                }
                const isImage =
                  (previewDoc.fileType || '').startsWith('image/') ||
                  src.startsWith('data:image/') ||
                  /\.(png|jpe?g|webp|gif)(\?|$)/i.test(previewDoc.fileName || src);
                const isPdf =
                  previewDoc.fileType === 'application/pdf' ||
                  previewDoc.fileType === 'PDF' ||
                  src.startsWith('data:application/pdf') ||
                  /\.pdf(\?|$)/i.test(previewDoc.fileName || src);

                if (isImage) {
                  return (
                    <img
                      src={src}
                      alt={previewDoc.fileName || 'Document preview'}
                      className="max-w-full max-h-[72vh] object-contain rounded-lg border border-slate-800"
                    />
                  );
                }
                if (isPdf) {
                  return (
                    <iframe
                      src={src}
                      title={previewDoc.fileName || 'PDF Preview'}
                      className="w-full h-[72vh] rounded-lg border border-slate-800 bg-white"
                    />
                  );
                }
                return (
                  <div className="text-center space-y-3">
                    <FileText className="w-12 h-12 text-amber-400 mx-auto" />
                    <p className="text-xs text-slate-300">
                      Inline browser preview is not available for this file type. Use the Download button above to open it locally.
                    </p>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* Edit Document Metadata / Replace File Modal */}
      {editingDoc && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-[70] flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveEditDoc}
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-lg w-full p-5 space-y-4 text-xs shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h4 className="text-sm font-bold text-white">Edit Saved Document</h4>
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Document Type</label>
                <select
                  value={editingDoc.docType || 'Other'}
                  onChange={(e) => setEditingDoc({ ...editingDoc, docType: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                >
                  {DOC_TYPE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Document Title</label>
                <input
                  type="text"
                  value={editingDoc.title || editingDoc.docName || ''}
                  onChange={(e) => setEditingDoc({ ...editingDoc, title: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Document Number</label>
                <input
                  type="text"
                  value={editingDoc.docNumber || ''}
                  onChange={(e) => setEditingDoc({ ...editingDoc, docNumber: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-semibold">Expiry Date</label>
                <input
                  type="text"
                  value={editingDoc.expiryDate || ''}
                  onChange={(e) => setEditingDoc({ ...editingDoc, expiryDate: e.target.value })}
                  placeholder="YYYY-MM-DD or No Expiry"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1 font-semibold">Notes</label>
                <input
                  type="text"
                  value={editingDoc.notes || ''}
                  onChange={(e) => setEditingDoc({ ...editingDoc, notes: e.target.value })}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-slate-400 mb-1 font-semibold">Replace Attached File (Optional)</label>
                <input
                  ref={editFileInputRef}
                  type="file"
                  accept="application/pdf,image/*"
                  onChange={(e) => setEditReplacementFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
                <div className="flex items-center justify-between bg-slate-950 border border-slate-700 rounded-xl px-3 py-2">
                  <span className="font-mono text-slate-300 truncate">
                    {editReplacementFile ? editReplacementFile.name : editingDoc.fileName || 'No replacement selected'}
                  </span>
                  <button
                    type="button"
                    onClick={() => editFileInputRef.current?.click()}
                    className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold shrink-0 ml-2"
                  >
                    Choose File
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isUpdatingDoc}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold disabled:opacity-50"
              >
                {isUpdatingDoc ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
