import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useHR } from '../context/HRContext';
import { EmployeeDocument, Employee } from '../types';
import { QRCodeModal } from './QRCodeModal';
import { buildDocumentQRPayload, ValidationPayload } from '../utils/qrCodeGenerator';
import { 
  FileText, 
  AlertTriangle, 
  Search, 
  Plus, 
  Calendar, 
  ShieldAlert, 
  CheckCircle2, 
  Trash2, 
  Clock, 
  Upload, 
  Download, 
  Eye, 
  XCircle, 
  FileCheck, 
  Image as ImageIcon,
  QrCode,
  Building2,
  HardHat,
  Filter,
  CheckCircle,
  AlertCircle,
  ShieldCheck,
  RefreshCw,
  X,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

import {
  getQatarTodayISO,
  diffDaysISO,
  addMonthsISO,
  isValidQatarQID,
  isEmployeeRecordActive
} from '../utils/qatarDateMoney';
import { DEFAULT_COMPANY_NAME_EN } from '../utils/companyBrandSync';

const TRACKED_DOC_TYPES = [
  'QID',
  'Gate Pass',
  'Passport',
  'Visa',
  'Work Permit',
  'Medical Certificate',
  'Employment Contract',
  'Admin Letter',
  'Other'
] as const;

type TrackedDocType = typeof TRACKED_DOC_TYPES[number];

function normalizeTrackedDocType(rawType?: string): TrackedDocType {
  const t = (rawType || '').toLowerCase().trim();
  if (t === 'qid' || t.includes('qatar id')) return 'QID';
  if (t === 'gate pass' || t === 'gatepass' || t.includes('gate pass')) return 'Gate Pass';
  if (t.includes('passport')) return 'Passport';
  if (t.includes('visa')) return 'Visa';
  if (t.includes('work permit') || t.includes('adlsa')) return 'Work Permit';
  if (t.includes('medical') || t.includes('health')) return 'Medical Certificate';
  if (t.includes('contract')) return 'Employment Contract';
  if (t.includes('admin letter') || t.includes('hr letter') || t.includes('certificate')) return 'Admin Letter';
  return 'Other';
}

export const DocumentVaultView: React.FC = () => {
  const { documents, addDocument, updateDocument, deleteDocument, employees, updateEmployee, departments, currentRole, currentUser, company } = useHR();

  // Primary Tracker View Mode: 'all' | 'qid' | 'gate-pass'
  const [trackerMode, setTrackerMode] = useState<'all' | 'qid' | 'gate-pass'>('all');

  // Secondary Filters
  const [expiryWindowFilter, setExpiryWindowFilter] = useState<string>('all');
  const [docTypeFilter, setDocTypeFilter] = useState<string>('All');
  const [verificationFilter, setVerificationFilter] = useState<string>('All');
  const [deptFilter, setDeptFilter] = useState<string>('All');
  const [search, setSearch] = useState('');

  // Pagination (max 15 records per page)
  const PAGE_SIZE = 15;
  const [currentPage, setCurrentPage] = useState(1);
  const registerRef = useRef<HTMLDivElement>(null);

  const [showAddModal, setShowAddModal] = useState(false);
  const [viewingDoc, setViewingDoc] = useState<EmployeeDocument | null>(null);
  const [qrPayload, setQrPayload] = useState<ValidationPayload | null>(null);
  const [showQRModal, setShowQRModal] = useState(false);
  const [pendingDeleteDoc, setPendingDeleteDoc] = useState<EmployeeDocument | null>(null);

  // Quick Expiry Renewal Modal State
  const [editingExpiryDoc, setEditingExpiryDoc] = useState<EmployeeDocument | null>(null);
  const [editExpiryDate, setEditExpiryDate] = useState<string>('');
  const [syncSuccessMsg, setSyncSuccessMsg] = useState<string | null>(null);
  const [vaultError, setVaultError] = useState<string | null>(null);

  // Dynamic Asia/Qatar anchor date (UTC+03:00)
  const todayISO = getQatarTodayISO();
  const defaultOneYearExpiry = addMonthsISO(todayISO, 12);

  // State for Add / Upload Modal
  const [newDoc, setNewDoc] = useState<Omit<EmployeeDocument, 'id'>>({
    employeeId: employees[0]?.id || '',
    employeeName: employees[0]?.name || '',
    docType: 'QID',
    docNumber: employees[0]?.qid || '',
    issueDate: employees[0]?.doj || todayISO,
    expiryDate: employees[0]?.qidExpiry || defaultOneYearExpiry,
    fileName: 'document_scan.pdf',
    fileType: 'application/pdf',
    verificationStatus: 'Verified',
    verifiedBy: currentUser ? currentUser.name : 'HR Compliance Officer',
    verifiedDate: todayISO,
    notes: 'Verified via ADLSA Metrash2 Portal'
  });

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string>('');
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractMessage, setExtractMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!showAddModal && !viewingDoc && !editingExpiryDoc && !pendingDeleteDoc) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowAddModal(false);
        setViewingDoc(null);
        setEditingExpiryDoc(null);
        setEditExpiryDate('');
        setPendingDeleteDoc(null);
        setVaultError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAddModal, viewingDoc, editingExpiryDoc, pendingDeleteDoc]);

  const computeExpiryDays = (expiryStr?: string | null): { daysRemaining: number; hasExpiry: boolean } => {
    if (!expiryStr || !expiryStr.trim()) {
      return { daysRemaining: Number.MAX_SAFE_INTEGER, hasExpiry: false };
    }
    const diff = diffDaysISO(todayISO, expiryStr.trim().slice(0, 10));
    if (diff === null) {
      return { daysRemaining: Number.MAX_SAFE_INTEGER, hasExpiry: false };
    }
    return { daysRemaining: diff, hasExpiry: true };
  };

  // Sync / Synthesize active employee statutory documents into tracked list
  const allTrackedDocs = useMemo(() => {
    const list: (EmployeeDocument & { project?: string; department?: string; daysRemaining: number; hasExpiry: boolean })[] = [];
    const seenKeys = new Set<string>();
    const activeEmployees = employees.filter(isEmployeeRecordActive);

    // 1. Vault documents (all statutory document types)
    // Synchronize expiry dates in real time directly from Employee Directory where applicable
    documents.forEach(doc => {
      const normalizedType = normalizeTrackedDocType(doc.docType);
      const emp = employees.find(e => e.id === doc.employeeId || (e.empNo && e.empNo === doc.empNo) || (doc.id && doc.id.includes(e.id)));

      if (emp && !isEmployeeRecordActive(emp)) return;

      const dedupKey = normalizedType === 'Admin Letter'
        ? `letter_${doc.id}`
        : `${doc.employeeId || emp?.id || doc.id}_${normalizedType}`;
      seenKeys.add(dedupKey);

      let effectiveExpiry = doc.expiryDate || '';
      let effectiveDocNumber = doc.docNumber || '';

      if (emp) {
        if (normalizedType === 'QID') {
          if (emp.qidExpiry) effectiveExpiry = emp.qidExpiry;
          if (emp.qid) effectiveDocNumber = emp.qid;
        } else if (normalizedType === 'Gate Pass') {
          if (emp.gatePassExpiry) effectiveExpiry = emp.gatePassExpiry;
          if (emp.gatePassNo) effectiveDocNumber = emp.gatePassNo;
        } else if (normalizedType === 'Passport') {
          if (emp.passportExpiry) effectiveExpiry = emp.passportExpiry;
          if (emp.passportNo) effectiveDocNumber = emp.passportNo;
        } else if (normalizedType === 'Visa') {
          if (emp.visaExpiry) effectiveExpiry = emp.visaExpiry;
        } else if (normalizedType === 'Work Permit') {
          if (emp.workPermitExpiry) effectiveExpiry = emp.workPermitExpiry;
        }
      }

      const { daysRemaining, hasExpiry } = computeExpiryDays(effectiveExpiry);

      list.push({
        ...doc,
        docType: normalizedType,
        docNumber: effectiveDocNumber || doc.docNumber,
        expiryDate: effectiveExpiry,
        empNo: doc.empNo || emp?.empNo || '—',
        employeeName: emp?.name || doc.employeeName || 'Unknown',
        department: emp?.department || doc.department || 'Operations',
        project: emp?.project || 'General',
        daysRemaining,
        hasExpiry
      });
    });

    // 2. Direct employee profiles (synthesize QID, Gate Pass, Passport, Visa, Work Permit ONLY when actual profile fields exist)
    activeEmployees.forEach(emp => {
      const syncFromProfile = (
        type: TrackedDocType,
        idPrefix: string,
        docNumber: string | undefined,
        expiryDate: string | undefined,
        verifiedBy: string,
        notes: string
      ) => {
        const key = `${emp.id}_${type}`;
        if (seenKeys.has(key)) return;
        if (!docNumber && !expiryDate) return;
        const expStr = (expiryDate || '').trim();
        const { daysRemaining, hasExpiry } = computeExpiryDays(expStr);
        list.push({
          id: `${idPrefix}-${emp.id}`,
          employeeId: emp.id,
          employeeName: emp.name,
          empNo: emp.empNo,
          docType: type,
          docNumber: docNumber || `${type.replace(/\s+/g, '').toUpperCase().slice(0, 3)}-${emp.empNo}`,
          issueDate: emp.doj || todayISO,
          expiryDate: expStr,
          verificationStatus: expStr ? 'Verified' : 'Pending Verification',
          verifiedBy,
          department: emp.department,
          project: emp.project,
          notes,
          daysRemaining,
          hasExpiry
        });
        seenKeys.add(key);
      };

      syncFromProfile('QID', 'doc-qid', emp.qid, emp.qidExpiry, 'Employee Directory Profile', 'Qatar State Civic Residency & Work Permit ID');
      syncFromProfile('Gate Pass', 'doc-gp', emp.gatePassNo, emp.gatePassExpiry, 'Site Security Office', `Site Access & Facility Pass for ${emp.project || 'Project Sites'}`);
      syncFromProfile('Passport', 'doc-pp', emp.passportNo, emp.passportExpiry, 'Employee Directory Profile', 'International Passport');
      syncFromProfile('Visa', 'doc-visa', emp.visaType ? `${emp.visaType} Visa` : undefined, emp.visaExpiry, 'Employee Directory Profile', 'Qatar Entry / Residence Visa');
      syncFromProfile('Work Permit', 'doc-wp', emp.empNo ? `WP-${emp.empNo}` : undefined, emp.workPermitExpiry, 'Employee Directory Profile', 'ADLSA Work Permit');
    });

    return list.sort((a, b) => a.daysRemaining - b.daysRemaining);
  }, [documents, employees, todayISO]);

  // Overall Statistics for QID, Gate Pass, and Total Statutory Tracked Docs
  const stats = useMemo(() => {
    const qidDocs = allTrackedDocs.filter(d => d.docType === 'QID');
    const gpDocs = allTrackedDocs.filter(d => d.docType === 'Gate Pass');

    const computeBreakdown = (docs: typeof allTrackedDocs) => {
      const expirable = docs.filter(d => d.hasExpiry);
      return {
        total: docs.length,
        expired: expirable.filter(d => d.daysRemaining < 0).length,
        within30: expirable.filter(d => d.daysRemaining >= 0 && d.daysRemaining <= 30).length,
        within60: expirable.filter(d => d.daysRemaining > 30 && d.daysRemaining <= 60).length,
        within90: expirable.filter(d => d.daysRemaining > 60 && d.daysRemaining <= 90).length,
        valid: docs.filter(d => !d.hasExpiry || d.daysRemaining > 90).length
      };
    };

    return {
      total: computeBreakdown(allTrackedDocs),
      qid: computeBreakdown(qidDocs),
      gatePass: computeBreakdown(gpDocs)
    };
  }, [allTrackedDocs]);

  // Filtered List based on active Tracker Mode, Expiry Window, Department, and Search
  const filteredDocs = useMemo(() => {
    return allTrackedDocs.filter(doc => {
      // 1. Tracker Mode / Type Filter
      if (trackerMode === 'qid' && doc.docType !== 'QID') return false;
      if (trackerMode === 'gate-pass' && doc.docType !== 'Gate Pass') return false;
      if (docTypeFilter !== 'All' && doc.docType !== docTypeFilter) return false;

      // 2. Expiry Window Filter
      if (expiryWindowFilter === 'expired' && (!doc.hasExpiry || doc.daysRemaining >= 0)) return false;
      if (expiryWindowFilter === '30' && (!doc.hasExpiry || doc.daysRemaining < 0 || doc.daysRemaining > 30)) return false;
      if (expiryWindowFilter === '60' && (!doc.hasExpiry || doc.daysRemaining < 0 || doc.daysRemaining > 60)) return false;
      if (expiryWindowFilter === '90' && (!doc.hasExpiry || doc.daysRemaining < 0 || doc.daysRemaining > 90)) return false;

      // 3. Department / Project Filter
      if (deptFilter !== 'All' && doc.department !== deptFilter && doc.project !== deptFilter) return false;

      // 4. Verification Status
      if (verificationFilter !== 'All' && doc.verificationStatus !== verificationFilter) return false;

      // 5. Search Text
      const q = search.trim().toLowerCase();
      if (q) {
        const matchName = (doc.employeeName || '').toLowerCase().includes(q);
        const matchEmpNo = (doc.empNo || '').toLowerCase().includes(q);
        const matchNum = (doc.docNumber || '').toLowerCase().includes(q);
        const matchDept = (doc.department || '').toLowerCase().includes(q);
        const matchProj = (doc.project || '').toLowerCase().includes(q);
        if (!matchName && !matchEmpNo && !matchNum && !matchDept && !matchProj) return false;
      }

      return true;
    });
  }, [allTrackedDocs, trackerMode, docTypeFilter, expiryWindowFilter, deptFilter, verificationFilter, search]);

  // Pagination: go back to page 1 whenever a filter / tab / search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [trackerMode, docTypeFilter, expiryWindowFilter, deptFilter, verificationFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filteredDocs.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIdx = (safePage - 1) * PAGE_SIZE;
  const pagedDocs = useMemo(
    () => filteredDocs.slice(pageStartIdx, pageStartIdx + PAGE_SIZE),
    [filteredDocs, pageStartIdx]
  );
  const showingFrom = filteredDocs.length === 0 ? 0 : pageStartIdx + 1;
  const showingTo = Math.min(pageStartIdx + PAGE_SIZE, filteredDocs.length);

  // Page number buttons (1 … 4 5 6 … 20)
  const pageNumbers = useMemo<(number | '...')[]>(() => {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);
    const pages: (number | '...')[] = [1];
    if (safePage > 3) pages.push('...');
    for (let i = Math.max(2, safePage - 1); i <= Math.min(totalPages - 1, safePage + 1); i++) pages.push(i);
    if (safePage < totalPages - 2) pages.push('...');
    pages.push(totalPages);
    return pages;
  }, [totalPages, safePage]);

  const goToPage = (page: number) => {
    setCurrentPage(Math.min(Math.max(1, page), totalPages));
    registerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Handle Employee & Document Type selection in modal -> auto-populates from Directory
  const handleEmployeeChangeInModal = (empId: string, currentType: TrackedDocType) => {
    const emp = employees.find(e => e.id === empId) || employees.find(isEmployeeRecordActive) || employees[0];
    if (!emp) return;

    const defaultNumber =
      currentType === 'QID'
        ? (emp.qid || '')
        : currentType === 'Gate Pass'
        ? (emp.gatePassNo || `GP-${emp.empNo}`)
        : currentType === 'Passport'
        ? (emp.passportNo || '')
        : currentType === 'Work Permit'
        ? `WP-${emp.empNo}`
        : `${currentType.slice(0, 3).toUpperCase()}-${emp.empNo}`;

    const defaultExpiry =
      currentType === 'QID'
        ? (emp.qidExpiry || defaultOneYearExpiry)
        : currentType === 'Gate Pass'
        ? (emp.gatePassExpiry || defaultOneYearExpiry)
        : currentType === 'Passport'
        ? (emp.passportExpiry || defaultOneYearExpiry)
        : currentType === 'Visa'
        ? (emp.visaExpiry || defaultOneYearExpiry)
        : currentType === 'Work Permit'
        ? (emp.workPermitExpiry || defaultOneYearExpiry)
        : defaultOneYearExpiry;

    setVaultError(null);
    setNewDoc(prev => ({
      ...prev,
      employeeId: emp.id,
      employeeName: emp.name,
      docType: currentType,
      docNumber: defaultNumber,
      issueDate: emp.doj || todayISO,
      expiryDate: defaultExpiry,
      notes: `${currentType} for ${emp.name} (${emp.designation})`
    }));
  };

  const handleExtractDetails = async () => {
    if (!previewDataUrl && !selectedFile) {
      setVaultError('Please upload or select a scanned document file first.');
      return;
    }

    setVaultError(null);
    setIsExtracting(true);
    setExtractMessage(null);

    try {
      const response = await fetch("/api/extract-document", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileDataUrl: previewDataUrl,
          fileName: selectedFile?.name || "document.pdf",
          docCategory: "employee_doc"
        })
      });

      if (!response.ok) {
        const errPayload = await response.json().catch(async () => ({ error: await response.text().catch(() => '') }));
        throw new Error(errPayload?.error || errPayload?.message || `HTTP ${response.status}`);
      }

      const result = await response.json();

      if (result.success && result.data) {
        const data = result.data;

        const matchedEmp = employees.find(e =>
          data.employeeName && e.name.toLowerCase().includes(String(data.employeeName).toLowerCase())
        );

        const extractedType = normalizeTrackedDocType(data.docType || newDoc.docType);

        setNewDoc(prev => ({
          ...prev,
          docType: extractedType,
          docNumber: data.docNumber || prev.docNumber,
          issueDate: data.issueDate || prev.issueDate,
          expiryDate: data.expiryDate || prev.expiryDate,
          notes: data.notes || prev.notes,
          employeeId: matchedEmp ? matchedEmp.id : prev.employeeId,
          employeeName: matchedEmp ? matchedEmp.name : (data.employeeName || prev.employeeName)
        }));

        setExtractMessage(`✓ Auto-filled ${extractedType} details from OCR scan!`);
      } else {
        setExtractMessage("Could not parse file automatically. Please fill fields manually.");
      }
    } catch (err) {
      console.error("Auto-extraction error:", err);
      setExtractMessage("OCR extraction failed. Please fill details manually.");
    } finally {
      setIsExtracting(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const maxBytes = 10 * 1024 * 1024;
    const isAllowed =
      file.type.startsWith('image/') ||
      file.type === 'application/pdf' ||
      /\.(pdf|png|jpe?g|webp)$/i.test(file.name);

    if (!isAllowed) {
      setVaultError('Unsupported file format. Please upload PDF, PNG, JPG, or WEBP.');
      return;
    }
    if (file.size > maxBytes) {
      setVaultError('File exceeds 10 MB maximum upload limit.');
      return;
    }

    setVaultError(null);
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result as string;
      setPreviewDataUrl(result);
      setNewDoc(prev => ({
        ...prev,
        fileName: file.name,
        fileType: file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'),
        fileDataUrl: result
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setVaultError(null);

    if (newDoc.docType === 'QID' && newDoc.docNumber && !isValidQatarQID(newDoc.docNumber)) {
      setVaultError('Qatar ID (QID) must be exactly 11 numeric digits.');
      return;
    }
    if (newDoc.issueDate && newDoc.expiryDate && newDoc.expiryDate < newDoc.issueDate) {
      setVaultError('Expiry date cannot be earlier than the issue date.');
      return;
    }

    const emp = employees.find(e => e.id === newDoc.employeeId);
    addDocument({
      ...newDoc,
      employeeName: emp ? emp.name : newDoc.employeeName,
      verifiedDate: todayISO,
      fileDataUrl: previewDataUrl || newDoc.fileDataUrl
    });

    // Real-time link back to Employee Directory
    if (emp && newDoc.expiryDate) {
      if (newDoc.docType === 'QID') {
        updateEmployee(emp.id, { qidExpiry: newDoc.expiryDate, qid: newDoc.docNumber || emp.qid });
      } else if (newDoc.docType === 'Gate Pass') {
        updateEmployee(emp.id, { gatePassExpiry: newDoc.expiryDate, gatePassNo: newDoc.docNumber || emp.gatePassNo });
      } else if (newDoc.docType === 'Passport') {
        updateEmployee(emp.id, { passportExpiry: newDoc.expiryDate, passportNo: newDoc.docNumber || emp.passportNo });
      } else if (newDoc.docType === 'Visa') {
        updateEmployee(emp.id, { visaExpiry: newDoc.expiryDate });
      } else if (newDoc.docType === 'Work Permit') {
        updateEmployee(emp.id, { workPermitExpiry: newDoc.expiryDate });
      }
    }

    setSyncSuccessMsg(`✓ ${newDoc.docType} for ${emp ? emp.name : newDoc.employeeName} saved and linked in real time to Employee Directory!`);
    setShowAddModal(false);
    setSelectedFile(null);
    setPreviewDataUrl('');
  };

  const handleSaveExpiryUpdate = () => {
    if (!editingExpiryDoc || !editExpiryDate) return;
    const doc = editingExpiryDoc;
    const emp = employees.find(e => e.id === doc.employeeId || e.empNo === doc.empNo);

    updateDocument(doc.id, {
      expiryDate: editExpiryDate,
      verifiedDate: todayISO,
      notes: `Expiry updated on ${todayISO}. Real-time synced as per Employee Directory.`
    });

    if (emp) {
      if (doc.docType === 'QID') {
        updateEmployee(emp.id, { qidExpiry: editExpiryDate });
      } else if (doc.docType === 'Gate Pass') {
        updateEmployee(emp.id, { gatePassExpiry: editExpiryDate });
      } else if (doc.docType === 'Passport') {
        updateEmployee(emp.id, { passportExpiry: editExpiryDate });
      } else if (doc.docType === 'Visa') {
        updateEmployee(emp.id, { visaExpiry: editExpiryDate });
      } else if (doc.docType === 'Work Permit') {
        updateEmployee(emp.id, { workPermitExpiry: editExpiryDate });
      }
    }

    setSyncSuccessMsg(`✓ Expiry date updated to ${editExpiryDate} for ${doc.employeeName} and linked in real time to Employee Directory!`);
    setEditingExpiryDoc(null);
    setEditExpiryDate('');
  };

  const handleToggleVerification = (doc: EmployeeDocument, status: 'Verified' | 'Pending Verification' | 'Rejected') => {
    updateDocument(doc.id, {
      verificationStatus: status,
      verifiedBy: currentUser ? currentUser.name : 'HR Compliance Officer',
      verifiedDate: todayISO
    });
  };

  const handleDownloadRecordCopy = (doc: EmployeeDocument) => {
    if (doc.fileDataUrl) {
      const a = document.createElement('a');
      a.href = doc.fileDataUrl;
      a.download = doc.fileName || `${doc.docType}_${doc.employeeName}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }
    const summaryText = [
      `${(company?.name?.trim() || DEFAULT_COMPANY_NAME_EN).toUpperCase()} — COMPLIANCE RECORD SUMMARY`,
      `Document Type: ${doc.docType || 'Record'}`,
      `Document Number: ${doc.docNumber || 'N/A'}`,
      `Employee Name: ${doc.employeeName || 'N/A'}`,
      `Employee No: ${doc.empNo || 'N/A'}`,
      `Issue Date: ${doc.issueDate || 'N/A'}`,
      `Expiry Date: ${doc.expiryDate || 'No Expiry'}`,
      `Verification Status: ${doc.verificationStatus || 'Verified'}`,
      `Verified By: ${doc.verifiedBy || 'HR Compliance'}`,
      `Notes: ${doc.notes || ''}`,
      `Exported Date (Asia/Qatar): ${todayISO}`
    ].join('\n');
    const blob = new Blob([summaryText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(doc.docType || 'Doc').replace(/\s+/g, '_')}_${(doc.empNo || doc.employeeName || 'Record').replace(/\s+/g, '_')}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // Get active statistics for the current tab
  const activeStats = trackerMode === 'qid' 
    ? stats.qid 
    : trackerMode === 'gate-pass' 
    ? stats.gatePass 
    : stats.total;

  return (
    <div className="space-y-6">
      
      {/* ========================================================================= */}
      {/* TOP BANNER & ACTIONS */}
      {/* ========================================================================= */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center space-x-2 text-amber-400 text-xs font-semibold uppercase tracking-wider mb-1">
            <ShieldAlert className="w-4 h-4" />
            <span>Statutory Compliance & Expiry Auditing</span>
          </div>
          <h1 className="text-xl font-bold text-white tracking-tight">Expiring Documents & Compliance Vault</h1>
          <p className="text-xs text-slate-400 mt-1 max-w-2xl">
            Statutory compliance monitoring across <strong>QID</strong>, <strong>Gate Passes</strong>, <strong>Passports</strong>, <strong>Visas</strong>, <strong>Work Permits</strong>, <strong>Contracts</strong>, and <strong>Issued HR Letters</strong> with 30 / 60 / 90 day alert thresholds (Asia/Qatar).
          </p>
        </div>

        <div className="flex items-center space-x-2.5">
          {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
            <button
              onClick={() => {
                handleEmployeeChangeInModal(employees[0]?.id || '', 'Gate Pass');
                setShowAddModal(true);
              }}
              className="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
            >
              <HardHat className="w-4 h-4" />
              <span>+ Add Gate Pass</span>
            </button>
          )}

          {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
            <button
              onClick={() => {
                handleEmployeeChangeInModal(employees[0]?.id || '', 'QID');
                setShowAddModal(true);
              }}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-4 py-2 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 shadow"
            >
              <Upload className="w-4 h-4" />
              <span>+ Upload QID Record</span>
            </button>
          )}
        </div>
      </div>

      {/* Real-time synchronization notification */}
      {syncSuccessMsg && (
        <div className="p-3.5 bg-emerald-500/20 border border-emerald-500/40 rounded-2xl text-emerald-200 text-xs flex items-center justify-between shadow-sm">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="font-semibold">{syncSuccessMsg}</span>
          </div>
          <button 
            onClick={() => setSyncSuccessMsg(null)}
            className="text-emerald-400 hover:text-white p-1"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ========================================================================= */}
      {/* DEDICATED TRACKER SELECTOR TABS (Home Menu Style) */}
      {/* ========================================================================= */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-900/80 border border-slate-800/90 p-2 rounded-2xl backdrop-blur-xl shadow-lg">
        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
          
          {/* Tab 1: All Trackers */}
          <button
            onClick={() => {
              setTrackerMode('all');
              setDocTypeFilter('All');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2 ${
              trackerMode === 'all'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <ShieldCheck className={`w-4 h-4 transition-colors ${trackerMode === 'all' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <span>All Expiry Trackers</span>
            <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
              trackerMode === 'all'
                ? 'bg-cyan-400 text-slate-950'
                : 'bg-slate-800/80 text-cyan-300 border border-slate-700/60'
            }`}>
              {stats.total.total}
            </span>
          </button>

          {/* Tab 2: QID Tracker */}
          <button
            onClick={() => {
              setTrackerMode('qid');
              setDocTypeFilter('QID');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2 ${
              trackerMode === 'qid'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <FileText className={`w-4 h-4 transition-colors ${trackerMode === 'qid' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <span>QID Documents Tracker</span>
            <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
              trackerMode === 'qid'
                ? 'bg-cyan-400 text-slate-950'
                : 'bg-slate-800/80 text-cyan-300 border border-slate-700/60'
            }`}>
              {stats.qid.total}
            </span>
          </button>

          {/* Tab 3: Gate Pass Tracker */}
          <button
            onClick={() => {
              setTrackerMode('gate-pass');
              setDocTypeFilter('Gate Pass');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 flex items-center space-x-2 ${
              trackerMode === 'gate-pass'
                ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
                : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
            }`}
          >
            <HardHat className={`w-4 h-4 transition-colors ${trackerMode === 'gate-pass' ? 'text-cyan-300' : 'text-slate-400'}`} />
            <span>Gate Pass Tracker</span>
            <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${
              trackerMode === 'gate-pass'
                ? 'bg-cyan-400 text-slate-950'
                : 'bg-slate-800/80 text-cyan-300 border border-slate-700/60'
            }`}>
              {stats.gatePass.total}
            </span>
          </button>

        </div>

        <div className="flex items-center space-x-3 text-xs text-slate-400 px-2">
          <span className="flex items-center space-x-1.5">
            <span className="w-2 h-2 rounded-full bg-blue-400"></span>
            <span>QID: <strong>{stats.qid.within30 + stats.qid.expired}</strong> Urgent</span>
          </span>
          <span className="text-slate-700">•</span>
          <span className="flex items-center space-x-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
            <span>Gate Pass: <strong>{stats.gatePass.within30 + stats.gatePass.expired}</strong> Urgent</span>
          </span>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* STATS METRIC CARDS */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        
        {/* Expired / Overdue */}
        <div 
          onClick={() => setExpiryWindowFilter(expiryWindowFilter === 'expired' ? 'all' : 'expired')}
          className={`bg-slate-900 border rounded-2xl p-4 cursor-pointer transition ${
            expiryWindowFilter === 'expired' ? 'border-red-500 bg-red-950/20' : 'border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-red-400 font-medium">
            <span className="flex items-center space-x-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Overdue / Expired</span>
            </span>
            <span className="text-[10px] font-mono text-red-500/80">Immediate Action</span>
          </div>
          <p className="text-2xl font-bold text-red-400 font-mono mt-1.5">{activeStats.expired}</p>
          <p className="text-[11px] text-slate-400 mt-1">
            {trackerMode === 'gate-pass' ? 'Site entry barred / OT deducted' : 'MOI fines QAR 10/day'}
          </p>
        </div>

        {/* Expiring in 30 Days */}
        <div 
          onClick={() => setExpiryWindowFilter(expiryWindowFilter === '30' ? 'all' : '30')}
          className={`bg-slate-900 border rounded-2xl p-4 cursor-pointer transition ${
            expiryWindowFilter === '30' ? 'border-amber-500 bg-amber-950/20' : 'border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-amber-400 font-medium">
            <span className="flex items-center space-x-1">
              <Clock className="w-3.5 h-3.5" />
              <span>Expiring in 30 Days</span>
            </span>
            <span className="text-[10px] font-mono text-amber-400/80">Critical</span>
          </div>
          <p className="text-2xl font-bold text-amber-300 font-mono mt-1.5">{activeStats.within30}</p>
          <p className="text-[11px] text-slate-400 mt-1">
            {trackerMode === 'gate-pass' ? 'Security pass renewal queued' : 'Metrash2 application due'}
          </p>
        </div>

        {/* Expiring in 60 Days */}
        <div 
          onClick={() => setExpiryWindowFilter(expiryWindowFilter === '60' ? 'all' : '60')}
          className={`bg-slate-900 border rounded-2xl p-4 cursor-pointer transition ${
            expiryWindowFilter === '60' ? 'border-sky-500 bg-sky-950/20' : 'border-slate-800 hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between text-xs text-sky-400 font-medium">
            <span className="flex items-center space-x-1">
              <Clock className="w-3.5 h-3.5" />
              <span>Expiring in 60 Days</span>
            </span>
            <span className="text-[10px] font-mono text-sky-400/80">Warning</span>
          </div>
          <p className="text-2xl font-bold text-sky-300 font-mono mt-1.5">{activeStats.within60}</p>
          <p className="text-[11px] text-slate-400 mt-1">
            Upcoming renewal preparation
          </p>
        </div>

        {/* Valid & Verified */}
        <div 
          onClick={() => setExpiryWindowFilter('all')}
          className="bg-slate-900 border border-slate-800 rounded-2xl p-4"
        >
          <div className="flex items-center justify-between text-xs text-emerald-400 font-medium">
            <span className="flex items-center space-x-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Active & Valid</span>
            </span>
            <span className="text-[10px] font-mono text-emerald-500/80">Compliant</span>
          </div>
          <p className="text-2xl font-bold text-emerald-400 font-mono mt-1.5">
            {activeStats.valid + activeStats.within90}
          </p>
          <p className="text-[11px] text-slate-400 mt-1">
            Total active records: {activeStats.total}
          </p>
        </div>

      </div>

      {/* ========================================================================= */}
      {/* FILTER AND SEARCH CONTROLS */}
      {/* ========================================================================= */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3 text-xs">
        
        {/* Search */}
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Search by Employee, Emp No, QID, Gate Pass No, Project..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700/80 rounded-xl pl-9 pr-4 py-2 text-slate-100 placeholder-slate-400 focus:outline-none"
          />
        </div>

        {/* Filter Dropdowns */}
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          
          {/* Document Type Dropdown */}
          <select
            value={docTypeFilter}
            onChange={e => setDocTypeFilter(e.target.value)}
            className="bg-slate-800 border border-slate-700 text-slate-200 px-3 py-2 rounded-xl focus:outline-none font-medium"
          >
            <option value="All">All Document Types</option>
            <option value="QID">Qatar ID (QID)</option>
            <option value="Gate Pass">Gate Pass</option>
            <option value="Passport">Passport</option>
            <option value="Visa">Visa</option>
            <option value="Work Permit">Work Permit</option>
            <option value="Medical Certificate">Medical / Health Card</option>
            <option value="Employment Contract">Employment Contract</option>
            <option value="Admin Letter">Issued HR Letters</option>
          </select>

          {/* Expiry Window */}
          <select
            value={expiryWindowFilter}
            onChange={e => setExpiryWindowFilter(e.target.value)}
            className="bg-slate-800 border border-slate-700 text-amber-300 font-bold px-3 py-2 rounded-xl focus:outline-none"
          >
            <option value="all">All Expiry Windows</option>
            <option value="expired">Expired Already</option>
            <option value="30">Critical: Within 30 Days</option>
            <option value="60">Warning: Within 60 Days</option>
            <option value="90">Notice: Within 90 Days</option>
          </select>

          {/* Department Filter */}
          <select
            value={deptFilter}
            onChange={e => setDeptFilter(e.target.value)}
            className="bg-slate-800 border border-slate-700 text-slate-200 px-3 py-2 rounded-xl focus:outline-none"
          >
            <option value="All">All Departments / Projects</option>
            {departments.map(d => (
              <option key={d.id} value={d.name}>{d.name}</option>
            ))}
          </select>

          {/* Verification Status */}
          <select
            value={verificationFilter}
            onChange={e => setVerificationFilter(e.target.value)}
            className="bg-slate-800 border border-slate-700 text-slate-200 px-3 py-2 rounded-xl focus:outline-none"
          >
            <option value="All">All Statuses</option>
            <option value="Verified">Verified Only</option>
            <option value="Pending Verification">Pending</option>
            <option value="Rejected">Rejected</option>
          </select>

          {/* Reset Filters */}
          {(expiryWindowFilter !== 'all' || docTypeFilter !== 'All' || deptFilter !== 'All' || verificationFilter !== 'All' || search) && (
            <button
              onClick={() => {
                setExpiryWindowFilter('all');
                setDocTypeFilter('All');
                setDeptFilter('All');
                setVerificationFilter('All');
                setSearch('');
              }}
              className="px-2.5 py-2 bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white rounded-xl transition text-[11px]"
              title="Clear Filters"
            >
              Reset
            </button>
          )}

        </div>

      </div>

      {/* ========================================================================= */}
      {/* AUDIT ROSTER TABLE (STRICTLY QID AND GATE PASS) */}
      {/* ========================================================================= */}
      <div ref={registerRef} className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden scroll-mt-4">
        <div className="px-5 py-4 border-b border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <FileText className="w-4 h-4 text-amber-400" />
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">
              {trackerMode === 'qid' ? 'Qatar ID (QID) Statutory Compliance Register' : trackerMode === 'gate-pass' ? 'Industrial Site & Facility Gate Pass Compliance Register' : 'Unified QID & Gate Pass Expiry Compliance Register'}
            </h3>
          </div>
          <div className="text-xs text-slate-400 font-mono">
            Showing <strong className="text-amber-400">{showingFrom}–{showingTo}</strong> of {filteredDocs.length}
            {filteredDocs.length !== allTrackedDocs.length ? ` (${allTrackedDocs.length} total)` : ''} Tracked Documents
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-left text-xs text-slate-300">
            <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
              <tr>
                <th className="py-3 px-4">Employee Details</th>
                <th className="py-3 px-4">Tracker / Document Type</th>
                <th className="py-3 px-4">Document / Pass No</th>
                <th className="py-3 px-4">Site / Department</th>
                <th className="py-3 px-4">Expiry Date (As per Directory)</th>
                <th className="py-3 px-4">Days Left</th>
                <th className="py-3 px-4">Audit Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredDocs.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500">
                    <ShieldAlert className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                    <p className="text-sm font-medium text-slate-400">No documents found matching the filter criteria.</p>
                    <p className="text-xs text-slate-500 mt-1">Try clearing search keywords or selecting a broader expiry window.</p>
                  </td>
                </tr>
              ) : (
                pagedDocs.map(doc => {
                  const hasExp = doc.hasExpiry;
                  const isUrgent = hasExp && doc.daysRemaining >= 0 && doc.daysRemaining <= 30;
                  const isExpired = hasExp && doc.daysRemaining < 0;
                  const isWarning = hasExp && doc.daysRemaining > 30 && doc.daysRemaining <= 60;
                  const isQid = doc.docType === 'QID';
                  const isGatePass = doc.docType === 'Gate Pass';

                  return (
                    <tr key={doc.id} className="hover:bg-slate-800/50 transition font-mono">
                      
                      {/* Employee Column */}
                      <td className="py-3 px-4 font-sans">
                        <div className="font-bold text-slate-100 flex items-center space-x-1.5">
                          <span>{doc.employeeName}</span>
                        </div>
                        <div className="text-[11px] text-amber-400/90 font-mono">
                          EMP #{doc.empNo}
                        </div>
                      </td>

                      {/* Tracker / Document Type Badge */}
                      <td className="py-3 px-4 font-sans">
                        {isQid ? (
                          <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-300 text-[11px] font-bold">
                            <FileText className="w-3.5 h-3.5 text-blue-400" />
                            <span>Qatar ID (QID)</span>
                          </div>
                        ) : isGatePass ? (
                          <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold">
                            <HardHat className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Gate Pass (GP)</span>
                          </div>
                        ) : (
                          <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-bold">
                            <FileCheck className="w-3.5 h-3.5 text-amber-400" />
                            <span>{doc.docType || 'Record'}</span>
                          </div>
                        )}
                        {doc.notes && (
                          <div className="text-[10px] text-slate-500 font-sans mt-0.5 truncate max-w-[180px]">
                            {doc.notes}
                          </div>
                        )}
                      </td>

                      {/* Document / Pass Number */}
                      <td className="py-3 px-4">
                        <span className="font-bold text-slate-200 tracking-wider">
                          {doc.docNumber || '—'}
                        </span>
                        {doc.fileDataUrl && (
                          <span className="ml-1.5 px-1 py-0.2 bg-blue-500/20 text-blue-300 rounded text-[9px] font-sans">
                            Scan
                          </span>
                        )}
                      </td>

                      {/* Site / Project / Department */}
                      <td className="py-3 px-4 font-sans text-slate-300">
                        <div className="flex items-center space-x-1 text-slate-200 font-medium">
                          <Building2 className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>{doc.project || doc.department || 'Operations'}</span>
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {doc.department}
                        </div>
                      </td>

                      {/* Expiry Date */}
                      <td className="py-3 px-4">
                        <div className="flex flex-col">
                          <span className="font-bold font-mono text-slate-100 text-sm">
                            {doc.expiryDate || 'No Expiry'}
                          </span>
                          <span className="inline-flex items-center space-x-1 text-[10px] text-emerald-400 font-sans font-medium mt-0.5" title="Direct real-time link with Employee Directory">
                            <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                            <span>{hasExp ? 'As per Directory' : 'Static Record'}</span>
                          </span>
                        </div>
                      </td>

                      {/* Days Remaining */}
                      <td className="py-3 px-4">
                        {!hasExp ? (
                          <span className="px-2.5 py-1 rounded font-bold text-[11px] inline-flex items-center space-x-1 bg-slate-800 text-slate-300 border border-slate-700">
                            <span>N/A</span>
                          </span>
                        ) : (
                          <span className={`px-2.5 py-1 rounded font-bold text-[11px] inline-flex items-center space-x-1 ${
                            isExpired 
                              ? 'bg-red-500/20 text-red-400 border border-red-500/30' 
                              : isUrgent 
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30' 
                              : isWarning 
                              ? 'bg-sky-500/20 text-sky-300 border border-sky-500/30' 
                              : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                          }`}>
                            {isExpired ? (
                              <>
                                <AlertTriangle className="w-3 h-3 text-red-400" />
                                <span>{Math.abs(doc.daysRemaining)}d Overdue</span>
                              </>
                            ) : (
                              <>
                                <Clock className="w-3 h-3" />
                                <span>{doc.daysRemaining} Days Left</span>
                              </>
                            )}
                          </span>
                        )}
                      </td>

                      {/* Audit Status */}
                      <td className="py-3 px-4 font-sans">
                        <div className="flex items-center space-x-1.5">
                          {isExpired ? (
                            <span className="px-2 py-0.5 bg-red-500/15 text-red-400 border border-red-500/30 rounded-full text-[10px] font-bold flex items-center space-x-1">
                              <XCircle className="w-3 h-3" />
                              <span>EXPIRED</span>
                            </span>
                          ) : isUrgent ? (
                            <span className="px-2 py-0.5 bg-amber-500/15 text-amber-300 border border-amber-500/30 rounded-full text-[10px] font-bold flex items-center space-x-1">
                              <AlertCircle className="w-3 h-3" />
                              <span>CRITICAL</span>
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 rounded-full text-[10px] font-bold flex items-center space-x-1">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>VALID</span>
                            </span>
                          )}

                          {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
                            <select
                              value={doc.verificationStatus || 'Verified'}
                              onChange={e => handleToggleVerification(doc, e.target.value as any)}
                              className="bg-slate-950 text-[10px] border border-slate-800 text-slate-300 rounded px-1 py-0.5 focus:outline-none"
                              title="Update Verification Status"
                            >
                              <option value="Verified">Verified</option>
                              <option value="Pending Verification">Pending</option>
                              <option value="Rejected">Rejected</option>
                            </select>
                          )}
                        </div>
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right font-sans whitespace-nowrap">
                        <div className="flex flex-nowrap items-center justify-end gap-1.5">
                          
                          {/* QR Verification Seal */}
                          <button
                            onClick={() => {
                              const payload = buildDocumentQRPayload(doc);
                              setQrPayload(payload);
                              setShowQRModal(true);
                            }}
                            className="p-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 rounded-lg transition flex items-center gap-1 shrink-0 whitespace-nowrap"
                            title="Generate Tamper-Proof QR Validation Seal"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span className="text-[10px] font-bold hidden 2xl:inline whitespace-nowrap">QR Seal</span>
                          </button>

                          {/* Quick Update Expiry & Real-Time Sync */}
                          {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
                            <button
                              onClick={() => {
                                setEditingExpiryDoc(doc);
                                setEditExpiryDate(doc.expiryDate);
                              }}
                              className="p-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 rounded-lg transition flex items-center gap-1 shrink-0 whitespace-nowrap"
                              title="Update Expiry Date & Link in Real-Time to Directory"
                            >
                              <RefreshCw className="w-3.5 h-3.5" />
                              <span className="text-[10px] font-bold hidden 2xl:inline whitespace-nowrap">Renew</span>
                            </button>
                          )}

                          {/* View Scan */}
                          <button
                            onClick={() => setViewingDoc(doc)}
                            className="p-1.5 hover:bg-slate-800 text-amber-400 hover:text-amber-300 rounded transition flex items-center gap-1 shrink-0"
                            title="View Document Details / Scan"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* Download */}
                          <button
                            type="button"
                            onClick={() => handleDownloadRecordCopy(doc)}
                            className="p-1.5 hover:bg-slate-800 text-slate-300 hover:text-white rounded transition shrink-0"
                            title="Download Record Copy"
                          >
                            <Download className="w-4 h-4" />
                          </button>

                          {/* Delete (Admin only) */}
                          {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
                            <button
                              type="button"
                              onClick={() => setPendingDeleteDoc(doc)}
                              className="p-1.5 hover:bg-red-500/20 text-red-400 rounded transition shrink-0"
                              title="Delete Record"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}

                        </div>
                      </td>

                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination controls */}
        {filteredDocs.length > PAGE_SIZE && (
          <div className="px-5 py-3 border-t border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-xs text-slate-400 font-mono">
              Page <strong className="text-amber-400">{safePage}</strong> of {totalPages} · {PAGE_SIZE} records per page
            </div>
            <div className="flex items-center gap-1 flex-wrap justify-center">
              <button
                onClick={() => goToPage(safePage - 1)}
                disabled={safePage === 1}
                className="px-2.5 py-1.5 rounded-lg border border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition flex items-center gap-1 text-xs font-bold"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              {pageNumbers.map((pg, idx) =>
                pg === '...' ? (
                  <span key={`gap-${idx}`} className="px-1.5 text-slate-500 text-xs">…</span>
                ) : (
                  <button
                    key={pg}
                    onClick={() => goToPage(pg)}
                    className={`min-w-[32px] px-2 py-1.5 rounded-lg border text-xs font-bold transition ${
                      pg === safePage
                        ? 'bg-amber-500 border-amber-500 text-slate-950'
                        : 'bg-slate-950 border-slate-800 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {pg}
                  </button>
                )
              )}
              <button
                onClick={() => goToPage(safePage + 1)}
                disabled={safePage === totalPages}
                className="px-2.5 py-1.5 rounded-lg border border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition flex items-center gap-1 text-xs font-bold"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* VIEW SCANNED DOCUMENT MODAL */}
      {/* ========================================================================= */}
      {viewingDoc && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <FileCheck className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-sm font-bold text-white">{viewingDoc.docType} Compliance Record</h3>
                  <p className="text-xs text-slate-400">{viewingDoc.employeeName} — Number: {viewingDoc.docNumber}</p>
                </div>
              </div>
              <button
                onClick={() => setViewingDoc(null)}
                className="text-slate-400 hover:text-white text-base"
              >
                ✕
              </button>
            </div>

            {/* Scanned Preview Display */}
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 flex flex-col items-center justify-center min-h-[260px]">
              {viewingDoc.fileDataUrl ? (
                viewingDoc.fileType?.startsWith('image/') ? (
                  <img 
                    src={viewingDoc.fileDataUrl} 
                    alt="Scanned Document" 
                    className="max-h-[360px] object-contain rounded border border-slate-800"
                  />
                ) : (
                  <iframe 
                    src={viewingDoc.fileDataUrl} 
                    title="Scanned Document PDF" 
                    className="w-full h-80 rounded border border-slate-800"
                  />
                )
              ) : (
                <div className="text-center space-y-3 p-6">
                  <div className="w-16 h-16 bg-amber-500/10 border border-amber-500/30 rounded-full flex items-center justify-center mx-auto text-amber-400">
                    {viewingDoc.docType === 'QID' ? <FileText className="w-8 h-8" /> : <HardHat className="w-8 h-8" />}
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-200">{viewingDoc.fileName || `${viewingDoc.docType}_Record.pdf`}</h4>
                    <p className="text-xs text-slate-400 mt-1">
                      {viewingDoc.docType === 'QID' ? 'Qatar Ministry of Interior (MOI) Verified QID Record' : 'Official Site Security & Yard Access Gate Pass'}
                    </p>
                  </div>
                  <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 text-xs font-mono text-emerald-400 space-y-1">
                    <p>Status: {viewingDoc.verificationStatus || 'Verified'}</p>
                    <p>Verified By: {viewingDoc.verifiedBy || 'HR Compliance'}</p>
                    <p>Expiry Date: {viewingDoc.expiryDate}</p>
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-slate-800 pt-3 text-xs">
              <span className="text-slate-400 font-mono">
                Notes: {viewingDoc.notes || 'Official Compliance Document'}
              </span>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => handleDownloadRecordCopy(viewingDoc)}
                  className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-lg transition flex items-center space-x-1.5"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Record</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewingDoc(null)}
                  className="px-4 py-2 bg-slate-800 text-slate-300 rounded-lg hover:bg-slate-700"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* UPLOAD / ADD DOCUMENT MODAL */}
      {/* ========================================================================= */}
      {showAddModal && (
        <div
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={e => {
            if (e.target === e.currentTarget) {
              setShowAddModal(false);
              setVaultError(null);
            }
          }}
        >
          <form onSubmit={handleAddSubmit} className="bg-slate-900 border border-slate-800 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <h2 className="text-sm font-bold text-white uppercase tracking-wider flex items-center space-x-2 border-b border-slate-800 pb-3">
              <Upload className="w-4 h-4 text-amber-400" />
              <span>Add / Upload Compliance Document Record</span>
            </h2>

            {vaultError && (
              <div className="p-2.5 bg-red-950/50 border border-red-500/40 rounded-xl text-xs text-red-200 flex items-center justify-between gap-2">
                <span>{vaultError}</span>
                <button type="button" onClick={() => setVaultError(null)} className="text-red-300 hover:text-white">
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="space-y-3 text-xs">
              
              {/* Employee Picker */}
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Select Employee</label>
                <select
                  value={newDoc.employeeId || ''}
                  onChange={e => handleEmployeeChangeInModal(e.target.value, normalizeTrackedDocType(newDoc.docType))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                >
                  {employees.filter(isEmployeeRecordActive).map(emp => (
                    <option key={emp.id} value={emp.id}>{emp.name} (EMP #{emp.empNo}) - {emp.department}</option>
                  ))}
                </select>
              </div>

              {/* Document Type */}
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Tracker / Document Type</label>
                <select
                  value={newDoc.docType || 'QID'}
                  onChange={e => handleEmployeeChangeInModal(newDoc.employeeId, normalizeTrackedDocType(e.target.value))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-amber-300 font-bold focus:outline-none"
                >
                  <option value="QID">Qatar ID (QID Card)</option>
                  <option value="Gate Pass">Industrial Site & Facility Gate Pass</option>
                  <option value="Passport">Passport</option>
                  <option value="Visa">Residence / Work Visa</option>
                  <option value="Work Permit">Work Permit (ADLSA)</option>
                  <option value="Medical Certificate">Medical Certificate / Health Card</option>
                  <option value="Employment Contract">Employment Contract</option>
                </select>
              </div>

              {/* File Upload / OCR */}
              <div className="bg-slate-950 p-3.5 rounded-xl border border-dashed border-amber-500/40 text-center space-y-2">
                <label className="block text-amber-400 font-bold mb-1 cursor-pointer">
                  <Upload className="w-5 h-5 mx-auto mb-1 text-amber-400" />
                  <span>Choose Scanned File (PDF, PNG, JPG)</span>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
                {selectedFile ? (
                  <div className="space-y-2">
                    <p className="text-[11px] font-mono text-emerald-400 font-bold">
                      ✓ Attached: {selectedFile.name} ({Math.round(selectedFile.size / 1024)} KB)
                    </p>

                    <button
                      type="button"
                      onClick={handleExtractDetails}
                      disabled={isExtracting}
                      className="w-full py-2 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold rounded-lg text-xs transition flex items-center justify-center space-x-1.5 shadow-lg shadow-amber-500/20 disabled:opacity-50"
                    >
                      {isExtracting ? (
                        <>
                          <Clock className="w-4 h-4 animate-spin" />
                          <span>AI is Scanning & Extracting Document Details...</span>
                        </>
                      ) : (
                        <>
                          <FileCheck className="w-4 h-4" />
                          <span>⚡ Auto-Fill Details from Scanned File (AI OCR)</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : (
                  <p className="text-[10px] text-slate-500">
                    Attach high-resolution scan of QID Card or Gate Pass certificate
                  </p>
                )}

                {extractMessage && (
                  <div className="p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg text-[11px] font-medium text-amber-300 text-left">
                    {extractMessage}
                  </div>
                )}
              </div>

              {/* Document / Pass Number */}
              <div>
                <label className="block text-slate-400 mb-1 font-medium">
                  {newDoc.docType === 'QID' ? 'Qatar ID Number (11 Digits)' : 'Gate Pass Number (e.g. GP-1002)'}
                </label>
                <input
                  type="text"
                  placeholder={newDoc.docType === 'QID' ? 'e.g. 29335612345' : 'e.g. GP-1002'}
                  value={newDoc.docNumber || ''}
                  onChange={e => setNewDoc({ ...newDoc, docNumber: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  required
                />
              </div>

              {/* Dates */}
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Issue Date</label>
                  <input
                    type="date"
                    value={newDoc.issueDate || ''}
                    onChange={e => setNewDoc({ ...newDoc, issueDate: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Expiry Date</label>
                  <input
                    type="date"
                    value={newDoc.expiryDate || ''}
                    onChange={e => setNewDoc({ ...newDoc, expiryDate: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                    required
                  />
                </div>
              </div>

              {/* Verification Status */}
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Verification Status</label>
                <select
                  value={newDoc.verificationStatus || 'Verified'}
                  onChange={e => setNewDoc({ ...newDoc, verificationStatus: e.target.value as any })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                >
                  <option value="Verified">Verified Official Record</option>
                  <option value="Pending Verification">Pending Verification</option>
                  <option value="Rejected">Rejected</option>
                </select>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Notes / Site Location</label>
                <input
                  type="text"
                  placeholder="e.g. Lusail Plaza Site Pass, Valid for Zone A"
                  value={newDoc.notes || ''}
                  onChange={e => setNewDoc({ ...newDoc, notes: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                />
              </div>

            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-5 py-2 rounded-xl text-xs shadow"
              >
                Save Compliance Record
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Universal QR Validation Modal */}
      <QRCodeModal
        isOpen={showQRModal}
        onClose={() => {
          setShowQRModal(false);
          setQrPayload(null);
        }}
        payload={qrPayload}
        title="Document QR Validation Token"
        subtitle="Cryptographic verification seal for physical files & certificates"
      />

      {/* Real-time Expiry Date Renewal Modal */}
      {editingExpiryDoc && (
        <div className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <RefreshCw className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-sm font-bold text-white">Update Expiry Date</h3>
                  <p className="text-xs text-slate-400">{editingExpiryDoc.employeeName} ({editingExpiryDoc.docType})</p>
                </div>
              </div>
              <button
                onClick={() => {
                  setEditingExpiryDoc(null);
                  setEditExpiryDate('');
                }}
                className="text-slate-400 hover:text-white text-base"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3">
              <div className="p-3 bg-slate-950 rounded-xl border border-slate-800 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-400">Document Type:</span>
                  <span className="font-bold text-amber-400">{editingExpiryDoc.docType}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Doc / Pass Number:</span>
                  <span className="font-mono text-slate-200">{editingExpiryDoc.docNumber}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Current Expiry Date:</span>
                  <span className="font-mono text-slate-300">{editingExpiryDoc.expiryDate}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 font-semibold mb-1">
                  New Expiry Date <span className="text-amber-400">*</span>
                </label>
                <input
                  type="date"
                  value={editExpiryDate}
                  onChange={e => setEditExpiryDate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-amber-400"
                />
              </div>

              {/* Quick Increment Buttons */}
              <div className="flex items-center space-x-2 pt-1">
                <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Quick Extend:</span>
                <button
                  type="button"
                  onClick={() => {
                    const baseDate = editExpiryDate || editingExpiryDoc.expiryDate || todayISO;
                    setEditExpiryDate(addMonthsISO(baseDate, 12));
                  }}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-[11px] font-medium border border-slate-700 transition"
                >
                  +1 Year
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const baseDate = editExpiryDate || editingExpiryDoc.expiryDate || todayISO;
                    setEditExpiryDate(addMonthsISO(baseDate, 24));
                  }}
                  className="px-2.5 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-[11px] font-medium border border-slate-700 transition"
                >
                  +2 Years
                </button>
              </div>

              <div className="p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-[11px] text-emerald-300 flex items-start space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Updating this date automatically links in real time to the Employee Directory profile and updates compliance alerts.
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 border-t border-slate-800 pt-3">
              <button
                type="button"
                onClick={() => {
                  setEditingExpiryDoc(null);
                  setEditExpiryDate('');
                }}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveExpiryUpdate}
                disabled={!editExpiryDate}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs shadow disabled:opacity-50 flex items-center space-x-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Save & Real-Time Sync</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {pendingDeleteDoc && (
        <div
          className="fixed inset-0 bg-slate-950/85 backdrop-blur-md z-50 flex items-center justify-center p-4"
          onClick={e => {
            if (e.target === e.currentTarget) setPendingDeleteDoc(null);
          }}
        >
          <div className="bg-slate-900 border border-rose-500/40 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center space-x-2 text-rose-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h3 className="text-sm font-bold text-white">Remove Compliance Document?</h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Remove <strong className="text-white">{pendingDeleteDoc.docType}</strong> ({pendingDeleteDoc.docNumber || 'Record'}) for{' '}
              <strong className="text-white">{pendingDeleteDoc.employeeName}</strong>?
            </p>
            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setPendingDeleteDoc(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteDocument(pendingDeleteDoc.id);
                  setSyncSuccessMsg(`✓ Removed ${pendingDeleteDoc.docType} record for ${pendingDeleteDoc.employeeName}.`);
                  setPendingDeleteDoc(null);
                }}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-500 text-white font-bold rounded-xl text-xs"
              >
                Delete Record
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
