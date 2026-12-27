import React, { useState, useMemo, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useHR } from '../context/HRContext';
import {
  generateEmployeePassword,
  generateSecureCredentialPassword,
  generateUniqueUsername,
  escapeHtml,
  DEFAULT_EMPLOYEE_PASSWORD,
  isLegacyPass123,
  buildFirstName2026Password
} from '../utils/passwordUtils';
import { Employee, EmployeeCategory, ContractType, EmployeeStatus, UserRole, Pass123ResetRecord, isHRAuthorizedUser } from '../types';
import { AddProjectDepartmentModal } from './AddProjectDepartmentModal';
import { LetterGeneratorModal } from './LetterGeneratorModal';
import { EmployeeIDCardModal } from './EmployeeIDCardModal';
import { QRCodeModal } from './QRCodeModal';
import { EmployeePhotoUploader } from './EmployeePhotoUploader';
import { EmployeeReportModal, ReportType } from './EmployeeReportModal';
import { EmployeeExcelImportModal } from './EmployeeExcelImportModal';
import {
  downloadExcelTemplate,
  downloadCSVTemplate,
  exportEmployeesToExcel,
  buildAllUserCredentialRows,
  exportAllUserCredentialsToExcel,
  UserCredentialSheetRow
} from '../utils/excelEmployeeTemplate';
import { buildEmployeeQRPayload, ValidationPayload } from '../utils/qrCodeGenerator';
import { getEmployeeCategory, getCategoryStyle } from '../utils/categoryUtils';
import { DEFAULT_COMPANY_NAME_EN, getCompanySlug } from '../utils/companyBrandSync';
import { 
  Users, 
  Search, 
  Filter, 
  Plus, 
  User, 
  FileText, 
  Building2, 
  Briefcase,
  Calendar, 
  CreditCard, 
  Eye, 
  EyeOff,
  Edit,
  Trash2,
  X, 
  ChevronRight,
  ShieldCheck,
  Award,
  CheckCircle2,
  Shield,
  Key,
  Clock,
  Sparkles,
  RefreshCw,
  AlertTriangle,
  CheckCircle,
  FileEdit,
  QrCode,
  Printer,
  Camera,
  FileSpreadsheet,
  Download,
  RotateCcw,
  Upload,
  Heart,
  Home,
  MapPin,
  PhoneCall,
  Cake,
  Unlock,
  Lock,
  LogIn,
  TrendingUp,
  UserCheck,
  MoreVertical,
  ChevronDown,
  ChevronLeft,
  SlidersHorizontal,
  Columns,
  Check,
  Copy,
  PartyPopper,
  Network,
  FolderOpen,
  History,
  Truck,
  HardDrive,
  Mail,
  Send,
  Loader2,
  CheckSquare,
  Square
} from 'lucide-react';
import { ExcelDownloadIcon } from './FileDownloadIcons';
import { AssignUserLoginModal } from './AssignUserLoginModal';
import { EmployeeCareerChangeModal } from './EmployeeCareerChangeModal';
import { EmployeeCareerHistoryTab } from './EmployeeCareerHistoryTab';
import { EmployeeChangeLogTab } from './EmployeeChangeLogTab';
import { EmployeeDocumentsTab } from './EmployeeDocumentsTab';
import { EmployeeBillingAssignmentFields } from './EmployeeBillingAssignmentFields';
import { WpsCompensationSection } from './employees/WpsCompensationSection';
import { BulkClientAssignModal } from './employees/BulkClientAssignModal';
import { EmployeeAssignmentHistoryTab } from './EmployeeAssignmentHistoryTab';
import { OrganizationChartView, EmployeeProfileOrgChartCard } from './OrganizationChartView';
import { BirthdayCelebrationModal } from './BirthdayCelebrationModal';
import { isBirthdayToday } from '../utils/birthdayUtils';
import { formatAuditDateTime, wouldCreateOrgCycle } from '../utils/employeeAuditUtils';
import { getEmployeeHeldAssets, getEmployeeCustodyHistory, HeldCustodyItem } from '../utils/assetCustodyUtils';
import {
  commitEmployeeAssignmentsBatch,
  commitEmployeeAssignmentTransfer,
  commitEmployeeRateChange,
  getCachedEmployeeAssignments,
  getCachedEmployeeRateHistory,
  loadClients,
  loadClientSites,
  loadEmployeeAssignments,
  subscribeOperationsUpdates,
} from '../services/manpowerOperationsService';
import type { ClientRecord, ClientSiteRecord, EmployeeAssignmentRecord } from '../types/operationsTypes';
import { planEmployeeAssignmentTransfer, planEmployeeRateChange } from '../utils/clientRegisterUtils';
import { isOutsideSponsoredEmployee } from '../utils/standardTimesheetGenerator';
import type { DirectoryWarningFilter } from './PayrollDashboardView';
import {
  getQatarTodayISO,
  addDaysISO,
  diffDaysISO,
  parseISODateParts,
  isValidQatarQID,
  isValidQatarIBAN,
  sanitizeCsvCell,
  roundQAR
} from '../utils/qatarDateMoney';

export const EmployeeDirectoryView: React.FC<{
  initialSubTab?: 'directory' | 'orgChart' | 'roleAssignment' | 'documentSync';
  focusEmployeeId?: string | null;
  complianceFilter?: DirectoryWarningFilter | null;
  onClearNavigationFilter?: () => void;
}> = ({
  initialSubTab = 'directory',
  focusEmployeeId = null,
  complianceFilter = null,
  onClearNavigationFilter
}) => {
  const { 
    employees, 
    addEmployee, 
    bulkAddEmployees,
    replaceAllEmployees,
    clearAllEmployees,
    updateEmployee, 
    updateUserRole, 
    setEmployeePassword,
    toggleEmployeeLoginAccess,
    assignUserCredentials,
    batchIssueEmployeeCredentials,
    sendEmployeeCredentialsEmail,
    externalUsers,
    loginAsEmployee,
    deleteEmployee, 
    restoreDefaultEmployees,
    calculateEOSBLiability, 
    calculateAccruedLeave, 
    departments, 
    designations,
    projects,
    manpowerPlans = [],
    employeeCategories,
    canViewHOStaff,
    addCategory,
    addDepartment,
    addProject,
    currentRole, 
    currentUser,
    canViewSalary,
    employeeHistory,
    addCareerHistoryRecord,
    approveCareerHistoryRecord,
    rejectCareerHistoryRecord,
    toggleCareerHistoryProration,
    documents,
    employeeChangeLogs,
    getLastEmployeeNumber,
    getNextEmployeeNumber,
    company,
    updateCompanyProfile,
    assets,
    itemIssuances,
    returnAsset,
    returnIssuedItem,
    separationRequests,
    pass123ResetRecords,
    resetLegacyPass123Users,
    togglePersonalDetailsLock
  } = useHR();

  const canEditEmployeeFiles = isHRAuthorizedUser(currentRole, currentUser);
  const isSuperAdmin = currentRole === 'Super Admin';
  const isAdminPersonalEditor = ['Super Admin', 'Admin', 'HR Admin', 'General Manager'].includes(String(currentRole));
  const canManageCredentials = currentRole === 'Super Admin' || currentRole === 'Admin' || currentRole === 'HR Admin';
  const [lockActionBusy, setLockActionBusy] = useState(false);
  const [lockActionFeedback, setLockActionFeedback] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'directory' | 'orgChart' | 'roleAssignment' | 'documentSync'>(initialSubTab);
  const [careerChangeEmp, setCareerChangeEmp] = useState<Employee | null>(null);
  const [profileSubTab, setProfileSubTab] = useState<'overview' | 'documents' | 'orgChart' | 'assets' | 'history' | 'assignmentHistory' | 'changeLog'>('overview');
  const [showMoreActionsMenu, setShowMoreActionsMenu] = useState(false);

  // Inline Vehicle & Asset Return Modal state inside Employee Profile
  const [returningCustodyItem, setReturningCustodyItem] = useState<HeldCustodyItem | null>(null);
  const [custodyReturnCondition, setCustodyReturnCondition] = useState<'New' | 'Good' | 'Fair' | 'Damaged'>('Good');
  const [custodyReturnOdometer, setCustodyReturnOdometer] = useState<string>('');
  const [custodyReturnDate, setCustodyReturnDate] = useState<string>(() => getQatarTodayISO());
  const [custodyReturnNotes, setCustodyReturnNotes] = useState<string>('');
  const [custodyActionToast, setCustodyActionToast] = useState<string | null>(null);

  // Responsive mobile filters modal & tablet column toggle states
  const [showMobileFiltersModal, setShowMobileFiltersModal] = useState(false);
  const [showLowPriorityCols, setShowLowPriorityCols] = useState(false);
  const [mobileRowActionEmpId, setMobileRowActionEmpId] = useState<string | null>(null);
  const moreActionsMenuRef = useRef<HTMLDivElement>(null);
  const mobileRowActionMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showMoreActionsMenu && !mobileRowActionEmpId) return;
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (showMoreActionsMenu && moreActionsMenuRef.current && !moreActionsMenuRef.current.contains(target)) {
        setShowMoreActionsMenu(false);
      }
      if (mobileRowActionEmpId && mobileRowActionMenuRef.current && !mobileRowActionMenuRef.current.contains(target)) {
        setMobileRowActionEmpId(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowMoreActionsMenu(false);
        setMobileRowActionEmpId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside, true);
    document.addEventListener('touchstart', handleClickOutside, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
      document.removeEventListener('touchstart', handleClickOutside, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [showMoreActionsMenu, mobileRowActionEmpId]);

  // Pagination state (touch-friendly)
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(25);

  React.useEffect(() => {
    if (initialSubTab) {
      setActiveTab(initialSubTab);
    }
  }, [initialSubTab]);

  const [roleMessage, setRoleMessage] = useState<string | null>(null);
  const [docSyncMessage, setDocSyncMessage] = useState<string | null>(null);

  // Assign User Login Modal state
  const [assignLoginEmp, setAssignLoginEmp] = useState<Employee | null>(null);
  const [showAssignLoginModal, setShowAssignLoginModal] = useState<boolean>(false);
  const [loginAccessFilter, setLoginAccessFilter] = useState<'All' | 'Enabled' | 'Suspended'>('All');
  const [revealedPasswordId, setRevealedPasswordId] = useState<string | null>(null);
  const [sendingEmailEmpId, setSendingEmailEmpId] = useState<string | null>(null);

  // Batch Credential Issuance state
  interface BatchCredentialRow {
    employeeId: string;
    empNo: string;
    name: string;
    email: string;
    department: string;
    designation: string;
    role: UserRole;
    username: string;
    password: string;
    loginEnabled: boolean;
    mustChangePassword: boolean;
  }
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);
  const [showBatchModal, setShowBatchModal] = useState<boolean>(false);
  const [batchUsernameMode, setBatchUsernameMode] = useState<'firstLast' | 'empNo'>('firstLast');
  const [batchPasswordMode, setBatchPasswordMode] = useState<'randomStrong' | 'sharedTemp'>('randomStrong');
  const [batchSharedTempPassword, setBatchSharedTempPassword] = useState<string>(DEFAULT_EMPLOYEE_PASSWORD);
  const [batchMustChange, setBatchMustChange] = useState<boolean>(true);
  const [batchRows, setBatchRows] = useState<BatchCredentialRow[]>([]);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchSuccessMsg, setBatchSuccessMsg] = useState<string | null>(null);
  const [batchCommitted, setBatchCommitted] = useState<boolean>(false);
  const [isBatchCommitting, setIsBatchCommitting] = useState<boolean>(false);
  const [batchEmailProgress, setBatchEmailProgress] = useState<string | null>(null);
  const [showPass123ResetModal, setShowPass123ResetModal] = useState<boolean>(false);
  const [isResettingPass123, setIsResettingPass123] = useState<boolean>(false);
  const [pass123ActionMsg, setPass123ActionMsg] = useState<string | null>(null);
  const [copiedPass123Table, setCopiedPass123Table] = useState<boolean>(false);
  const [showAllCredsExcelModal, setShowAllCredsExcelModal] = useState<boolean>(false);
  const [allCredsSearch, setAllCredsSearch] = useState<string>('');
  const [allCredsRoleFilter, setAllCredsRoleFilter] = useState<string>('All');
  const [allCredsStatusFilter, setAllCredsStatusFilter] = useState<'All' | 'Enabled' | 'Suspended'>('All');
  const [copiedAllCredsSheet, setCopiedAllCredsSheet] = useState<boolean>(false);

  // Quick Add Project / Dept / Category Modal state
  const [showQuickAddModal, setShowQuickAddModal] = useState(false);
  const [quickModalTab, setQuickModalTab] = useState<'project' | 'department'>('project');
  const [showBulkClientModal, setShowBulkClientModal] = useState(false);
  const [opsClients, setOpsClients] = useState<ClientRecord[]>([]);
  const [opsSites, setOpsSites] = useState<ClientSiteRecord[]>([]);
  const [opsAssignments, setOpsAssignments] = useState<EmployeeAssignmentRecord[]>([]);

  useEffect(() => {
    let active = true;
    const syncOps = async () => {
      try {
        const [cList, sList, aList] = await Promise.all([
          loadClients(),
          loadClientSites(),
          loadEmployeeAssignments(),
        ]);
        if (!active) return;
        setOpsClients(cList);
        setOpsSites(sList);
        setOpsAssignments(aList);
      } catch (err) {
        console.warn('Could not load clients/sites for Employee Directory:', err);
      }
    };
    void syncOps();
    const unsub = subscribeOperationsUpdates(() => {
      void syncOps();
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const unassignedOutsideCount = useMemo(() => {
    return employees.filter(e => {
      if ((e as any)._deleted === true || e.is_active === false || e.eosbSettled) return false;
      const status = String(e.status || 'Active').trim().toLowerCase();
      if (
        status === 'inactive' ||
        status === 'terminated' ||
        status === 'resigned' ||
        status === 'separated' ||
        status === 'archived'
      ) {
        return false;
      }
      return isOutsideSponsoredEmployee(e, company) && !String(e.clientId || '').trim();
    }).length;
  }, [employees, company]);

  const [showAddCatModal, setShowAddCatModal] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState('');

  // Employee Report Modal state
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportModalType, setReportModalType] = useState<ReportType>('department-wise');

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDept, setSelectedDept] = useState<string>('All');
  const [selectedProject, setSelectedProject] = useState<string>('All');
  const [selectedContract, setSelectedContract] = useState<string>('All');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState<string>('All');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<'ActiveWorkforce' | 'Active' | 'Probation' | 'On Leave' | 'Inactive' | 'All'>('ActiveWorkforce');
  const [activeComplianceFilter, setActiveComplianceFilter] = useState<DirectoryWarningFilter | null>(complianceFilter);

  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);

  useEffect(() => {
    setActiveComplianceFilter(complianceFilter || null);
  }, [complianceFilter]);

  useEffect(() => {
    if (!focusEmployeeId) return;
    const found = employees.find(e => e.id === focusEmployeeId || e.empNo === focusEmployeeId);
    if (found) {
      setActiveTab('directory');
      setSelectedEmployee(found);
      setProfileSubTab('overview');
    }
  }, [focusEmployeeId, employees]);
  const [showAddModal, setShowAddModal] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [addSuccessToast, setAddSuccessToast] = useState<string | null>(null);
  const [isSavingNewEmp, setIsSavingNewEmp] = useState<boolean>(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [deletingEmpId, setDeletingEmpId] = useState<string | null>(null);
  const [letterModalEmp, setLetterModalEmp] = useState<Employee | null>(null);
  const [showLetterModal, setShowLetterModal] = useState<boolean>(false);
  const [idCardModalEmp, setIdCardModalEmp] = useState<Employee | null>(null);
  const [showIDCardModal, setShowIDCardModal] = useState<boolean>(false);
  const [qrModalPayload, setQrModalPayload] = useState<ValidationPayload | null>(null);
  const [showQRModal, setShowQRModal] = useState<boolean>(false);
  const [showExcelModal, setShowExcelModal] = useState<boolean>(false);
  const [showBirthdayModalForSelected, setShowBirthdayModalForSelected] = useState<boolean>(false);

  // Quick Inline Expiry Date Renewal state for selected employee
  const [quickQidExpiry, setQuickQidExpiry] = useState<string>('');
  const [quickPassportExpiry, setQuickPassportExpiry] = useState<string>('');
  const [showRestoreModal, setShowRestoreModal] = useState<boolean>(false);
  const [restoreNotification, setRestoreNotification] = useState<string | null>(null);

  // Quick Inline Login Credentials Edit / Reset state for selected employee profile
  const [isEditingInlineLogin, setIsEditingInlineLogin] = useState<boolean>(false);
  const [inlineUsername, setInlineUsername] = useState<string>('');
  const [inlinePassword, setInlinePassword] = useState<string>('');
  const [showInlinePassword, setShowInlinePassword] = useState<boolean>(false);
  const [inlineLoginMsg, setInlineLoginMsg] = useState<string | null>(null);
  const [inlineCopiedField, setInlineCopiedField] = useState<string | null>(null);

  // Sync inline form values when selected employee changes
  useEffect(() => {
    if (selectedEmployee) {
      setInlineUsername(selectedEmployee.username || selectedEmployee.empNo);
      setInlinePassword(selectedEmployee.loginPassword || generateEmployeePassword(selectedEmployee.name, selectedEmployee.empNo));
      setIsEditingInlineLogin(false);
      setInlineLoginMsg(null);
    }
  }, [selectedEmployee?.id]);

  // Real-time synchronization of selectedEmployee when employees list updates
  useEffect(() => {
    if (selectedEmployee) {
      const fresh = employees.find(e => e.id === selectedEmployee.id || e.empNo === selectedEmployee.empNo);
      if (fresh && (
        fresh.updatedAt !== selectedEmployee.updatedAt ||
        fresh.reportingManagerId !== selectedEmployee.reportingManagerId ||
        fresh.username !== selectedEmployee.username ||
        fresh.loginPassword !== selectedEmployee.loginPassword ||
        fresh.role !== selectedEmployee.role ||
        fresh.loginEnabled !== selectedEmployee.loginEnabled ||
        fresh.status !== selectedEmployee.status ||
        fresh.qidExpiry !== selectedEmployee.qidExpiry ||
        fresh.photoUrl !== selectedEmployee.photoUrl ||
        fresh.sponsor !== selectedEmployee.sponsor ||
        fresh.name !== selectedEmployee.name
      )) {
        setSelectedEmployee(fresh);
      }
    }
  }, [employees]);

  const handleCopyInline = (text: string, field: string) => {
    navigator.clipboard?.writeText(text);
    setInlineCopiedField(field);
    setTimeout(() => setInlineCopiedField(null), 2000);
  };

  const handleQuickResetPassword = (targetPass = DEFAULT_EMPLOYEE_PASSWORD) => {
    if (!selectedEmployee) return;
    setEmployeePassword(selectedEmployee.id, targetPass);
    setSelectedEmployee(prev => prev ? ({ ...prev, loginPassword: targetPass }) : null);
    setInlinePassword(targetPass);
    setInlineLoginMsg(`✓ Password reset to "${targetPass}" and saved!`);
    setTimeout(() => setInlineLoginMsg(null), 3500);
  };

  const handleGenerateRandomPin = () => {
    setInlinePassword(generateSecureCredentialPassword());
  };

  const handleSaveInlineCredentials = () => {
    if (!selectedEmployee || !canManageCredentials) return;
    const cleanUser = inlineUsername.trim().toLowerCase().replace(/^@/, '').replace(/\s+/g, '') || selectedEmployee.empNo.toLowerCase();
    const cleanPass = inlinePassword.trim() || (selectedEmployee ? generateEmployeePassword(selectedEmployee.name, selectedEmployee.empNo) : DEFAULT_EMPLOYEE_PASSWORD);
    const conflictEmp = employees.find(e => e.id !== selectedEmployee.id && (
      (e.username && e.username.toLowerCase() === cleanUser) || e.empNo.toLowerCase() === cleanUser
    ));
    const conflictExt = (externalUsers || []).find(u => (u.username || '').toLowerCase() === cleanUser);
    if (conflictEmp || conflictExt) {
      setInlineLoginMsg(`⚠ Username "@${cleanUser}" is already taken. Choose another Login ID.`);
      return;
    }
    if (cleanPass.length < 6) {
      setInlineLoginMsg('⚠ Password must be at least 6 characters long.');
      return;
    }
    assignUserCredentials(selectedEmployee.id, {
      username: cleanUser,
      password: cleanPass
    });
    setSelectedEmployee(prev => prev ? ({ ...prev, username: cleanUser, loginPassword: cleanPass }) : null);
    setIsEditingInlineLogin(false);
    setInlineLoginMsg(`✓ Issued credentials: Login ID @${cleanUser}, Password "${cleanPass}".`);
    setTimeout(() => setInlineLoginMsg(null), 4000);
  };

  const handleEmailInlineCredentials = async (empToMail: Employee) => {
    if (!canManageCredentials) return;
    if (!empToMail.email || !empToMail.email.includes('@')) {
      setInlineLoginMsg(`⚠ No valid email address recorded for ${empToMail.name}. Print or copy their credential slip instead.`);
      return;
    }
    setSendingEmailEmpId(empToMail.id);
    const res = await sendEmployeeCredentialsEmail(empToMail.id);
    setSendingEmailEmpId(null);
    setInlineLoginMsg(res.success ? `✓ ${res.message}` : `⚠ ${res.message}`);
    setRoleMessage(res.success ? `✓ ${res.message}` : `⚠ ${res.message}`);
  };

  const printCredentialSlips = (items: Array<{
    name: string;
    empNo: string;
    department: string;
    designation: string;
    role: string;
    username: string;
    password: string;
    mustChangePassword?: boolean;
  }>) => {
    if (!items || items.length === 0) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const issuedDate = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    const issuedBy = currentUser?.name || currentRole || 'HR Administration';

    const pagesHtml = items.map((item, idx) => `
      <div class="card" style="${idx > 0 ? 'page-break-before: always; margin-top: 24px;' : ''}">
        <div class="header">
          <div>
            <h1 class="company">${escapeHtml(company.name || 'Anupom Trading & Contracting Company')}</h1>
            <p class="sub">Official Employee Portal Login Credential Slip • Doha, Qatar</p>
          </div>
          <span class="badge">Confidential</span>
        </div>
        <table>
          <tr><th>Employee Name</th><td><strong>${escapeHtml(item.name)}</strong></td></tr>
          <tr><th>Employee ID</th><td>${escapeHtml(item.empNo)}</td></tr>
          <tr><th>Department / Designation</th><td>${escapeHtml(item.department)} — ${escapeHtml(item.designation)}</td></tr>
          <tr><th>System Access Role</th><td>${escapeHtml(item.role || 'Employee')}</td></tr>
          <tr><th>Portal URL</th><td>${escapeHtml(origin)}</td></tr>
        </table>
        <div class="cred-box">
          <div style="margin-bottom:8px;"><strong>Login ID (Username):</strong> <span class="cred-val">${escapeHtml(item.username)}</span></div>
          <div><strong>Issued Password:</strong> <span class="cred-val">${escapeHtml(item.password)}</span></div>
          ${item.mustChangePassword ? '<div style="margin-top:8px;color:#b45309;font-size:11px;font-weight:700;">Status: Temporary password — please change immediately upon first login.</div>' : ''}
        </div>
        <div class="notice">
          Keep these credentials confidential. Sign in at the Portal URL above using your Login ID and Password.
        </div>
        <div class="sig">
          <div>Issued By: <strong>${escapeHtml(issuedBy)}</strong> • Date: ${escapeHtml(issuedDate)}</div>
          <div>Employee Signature: ______________________</div>
        </div>
      </div>
    `).join('');

    const fullHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Employee Credential Slips</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 24px; }
    .card { max-width: 640px; margin: 0 auto 24px; border: 2px solid #0f172a; border-radius: 10px; padding: 22px; }
    .header { border-bottom: 3px solid #8B1D24; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-start; }
    .company { font-size: 16px; font-weight: 800; color: #0f172a; margin: 0; }
    .sub { font-size: 11px; color: #475569; margin: 3px 0 0; }
    .badge { font-size: 10px; font-weight: 700; text-transform: uppercase; background: #fef2f2; color: #8B1D24; border: 1px solid #fecaca; padding: 3px 8px; border-radius: 4px; }
    table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 12px; }
    th, td { text-align: left; padding: 7px 9px; border-bottom: 1px solid #e2e8f0; }
    th { width: 38%; color: #475569; font-weight: 700; background: #f8fafc; }
    .cred-box { background: #f8fafc; border: 1px dashed #334155; border-radius: 8px; padding: 12px; margin: 14px 0; }
    .cred-val { font-family: 'Courier New', monospace; font-size: 15px; font-weight: 800; color: #0f172a; }
    .notice { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; padding: 9px 11px; border-radius: 6px; font-size: 11px; line-height: 1.4; }
    .sig { margin-top: 22px; display: flex; justify-content: space-between; font-size: 11px; color: #475569; }
    @media print { body { margin: 10px; } }
  </style>
</head>
<body>${pagesHtml}</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(fullHtml);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => document.body.removeChild(iframe), 1000);
      }, 150);
    } else {
      document.body.removeChild(iframe);
    }
  };

  const pendingPass123Targets = useMemo(() => {
    const empMatches: Pass123ResetRecord[] = employees
      .filter(e => isLegacyPass123(e.loginPassword))
      .map(e => ({
        id: e.id,
        empNo: e.empNo,
        name: String(e.name || '').replace(/[\r\n]+/g, ' ').trim(),
        username: (e.username || e.empNo || '').trim().toLowerCase().replace(/^@/, ''),
        newPassword: buildFirstName2026Password(e.name, e.empNo),
        previousPassword: 'pass123',
        role: e.role || 'Employee',
        department: e.department || '',
        designation: e.designation || '',
        accountType: 'Employee',
        resetAt: ''
      }));
    const extMatches: Pass123ResetRecord[] = (externalUsers || [])
      .filter(u => isLegacyPass123(u.loginPassword))
      .map(u => ({
        id: u.id,
        empNo: u.userCode || u.username,
        name: String(u.name || '').replace(/[\r\n]+/g, ' ').trim(),
        username: (u.username || u.userCode || '').trim().toLowerCase().replace(/^@/, ''),
        newPassword: buildFirstName2026Password(u.name, u.userCode),
        previousPassword: 'pass123',
        role: u.role || 'Employee',
        department: u.organization || 'External Access',
        designation: u.designation || 'External User',
        accountType: 'External User',
        resetAt: ''
      }));
    return [...empMatches, ...extMatches];
  }, [employees, externalUsers]);

  const printablePass123List = useMemo(() => {
    if (pass123ResetRecords.length > 0 && pendingPass123Targets.length === 0) {
      return pass123ResetRecords;
    }
    const map = new Map<string, Pass123ResetRecord>();
    for (const r of pass123ResetRecords) {
      map.set(`${r.accountType}:${(r.id || r.empNo || r.username).toLowerCase()}`, r);
    }
    for (const p of pendingPass123Targets) {
      map.set(`${p.accountType}:${(p.id || p.empNo || p.username).toLowerCase()}`, p);
    }
    return Array.from(map.values()).sort((a, b) =>
      String(a.empNo || a.name).localeCompare(String(b.empNo || b.name), undefined, { numeric: true })
    );
  }, [pass123ResetRecords, pendingPass123Targets]);

  const handleOpenAndRunPass123Reset = async () => {
    if (!canManageCredentials) return;
    setShowPass123ResetModal(true);
    setPass123ActionMsg(null);
    setIsResettingPass123(true);
    const res = await resetLegacyPass123Users({ silentIfEmpty: false });
    setIsResettingPass123(false);
    if (res.message) {
      setPass123ActionMsg(res.message);
      if (res.resetCount > 0) setRoleMessage(`✓ ${res.message}`);
    }
  };

  const printPass123ResetForm = (records: Pass123ResetRecord[]) => {
    if (!records || records.length === 0) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const issuedDate = new Date().toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
    const issuedBy = currentUser?.name || currentRole || 'HR Administration';

    const rowsHtml = records
      .map(
        (rec, idx) => `
      <tr>
        <td style="text-align:center;color:#475569;font-weight:700;">${idx + 1}</td>
        <td style="font-family:'Courier New',monospace;font-weight:700;color:#92400e;">${escapeHtml(rec.empNo)}</td>
        <td>
          <strong>${escapeHtml(rec.name)}</strong>
          ${rec.designation ? `<div style="font-size:10px;color:#64748b;">${escapeHtml(rec.designation)}</div>` : ''}
        </td>
        <td>
          <div>${escapeHtml(rec.department || '-')}</div>
          <div style="font-size:10px;color:#475569;">${escapeHtml(rec.role)}</div>
        </td>
        <td style="font-family:'Courier New',monospace;font-size:13px;font-weight:800;color:#0f172a;">${escapeHtml(rec.username)}</td>
        <td style="font-family:'Courier New',monospace;font-size:13px;font-weight:800;color:#047857;background:#ecfdf5;">${escapeHtml(rec.newPassword)}</td>
        <td style="font-size:10px;color:#475569;text-align:center;">
          ${rec.resetAt ? 'Reset from pass123' : 'Pending Reset'}
        </td>
      </tr>`
      )
      .join('');

    const fullHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Password Reset List Form - Legacy pass123 Accounts</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 12px; }
    .sheet { width: 100%; }
    .header { border-bottom: 3px solid #8B1D24; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
    .company { font-size: 17px; font-weight: 800; color: #0f172a; margin: 0; }
    .title { font-size: 13px; font-weight: 700; color: #8B1D24; margin: 4px 0 2px; text-transform: uppercase; letter-spacing: 0.4px; }
    .sub { font-size: 11px; color: #475569; margin: 0; }
    .badge { font-size: 10px; font-weight: 700; text-transform: uppercase; background: #fef2f2; color: #8B1D24; border: 1px solid #fecaca; padding: 4px 8px; border-radius: 4px; white-space: nowrap; }
    .meta-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 10px 12px; margin-bottom: 14px; font-size: 11px; }
    .meta-label { color: #64748b; font-size: 10px; text-transform: uppercase; font-weight: 700; display: block; margin-bottom: 2px; }
    .policy-note { background: #fffbeb; border: 1px solid #fde68a; color: #92400e; padding: 8px 11px; border-radius: 6px; font-size: 11px; margin-bottom: 14px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 18px; }
    th, td { text-align: left; padding: 8px 9px; border: 1px solid #cbd5e1; vertical-align: middle; }
    th { background: #0f172a; color: #ffffff; font-size: 10px; text-transform: uppercase; letter-spacing: 0.5px; }
    tr:nth-child(even) td { background: #f8fafc; }
    .footer-sign { margin-top: 24px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; font-size: 11px; color: #475569; }
    .sign-line { border-top: 1px solid #64748b; padding-top: 5px; margin-top: 28px; }
    @media print { body { margin: 0; } tr { page-break-inside: avoid; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1 class="company">${escapeHtml(company.name || 'Anupom Trading & Contracting Company')}</h1>
        <p class="title">User Login &amp; Password Reset Form (Legacy "pass123" Accounts)</p>
        <p class="sub">Portal URL: ${escapeHtml(origin)} • Standardized Rule: &lt;firstname&gt;@2026</p>
      </div>
      <span class="badge">Confidential HR Form</span>
    </div>

    <div class="meta-grid">
      <div><span class="meta-label">Total Reset Users</span><strong>${records.length} Account${records.length === 1 ? '' : 's'}</strong></div>
      <div><span class="meta-label">Authorized By</span><strong>${escapeHtml(issuedBy)}</strong></div>
      <div><span class="meta-label">Generated On</span><strong>${escapeHtml(issuedDate)}</strong></div>
    </div>

    <div class="policy-note">
      <strong>Scope Notice:</strong> Passwords were reset <strong>ONLY</strong> for accounts previously configured with <code>pass123</code>. All other employees' existing passwords remain strictly unchanged.
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:40px;text-align:center;">S.No</th>
          <th style="width:76px;">Emp ID</th>
          <th>Employee Name</th>
          <th>Department &amp; Role</th>
          <th style="width:130px;">Username (Login ID)</th>
          <th style="width:155px;">New Password</th>
          <th style="width:105px;text-align:center;">Status</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="footer-sign">
      <div class="sign-line"><strong>Prepared By (HR / IT Admin)</strong></div>
      <div class="sign-line"><strong>Verified By (HR Manager)</strong></div>
      <div class="sign-line"><strong>Approved By (General Manager)</strong></div>
    </div>
  </div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(fullHtml);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => document.body.removeChild(iframe), 1000);
      }, 150);
    } else {
      document.body.removeChild(iframe);
    }
  };

  const allUserCredentialRows = useMemo(
    () => buildAllUserCredentialRows(employees, externalUsers || []),
    [employees, externalUsers]
  );

  const filteredAllUserCredentialRows = useMemo(() => {
    const q = allCredsSearch.trim().toLowerCase();
    return allUserCredentialRows.filter(rec => {
      if (allCredsRoleFilter !== 'All' && rec.role !== allCredsRoleFilter) return false;
      if (allCredsStatusFilter !== 'All' && rec.loginStatus !== allCredsStatusFilter) return false;
      if (!q) return true;
      return (
        rec.name.toLowerCase().includes(q) ||
        rec.empNo.toLowerCase().includes(q) ||
        rec.username.toLowerCase().includes(q) ||
        rec.department.toLowerCase().includes(q) ||
        rec.designation.toLowerCase().includes(q) ||
        rec.role.toLowerCase().includes(q)
      );
    });
  }, [allUserCredentialRows, allCredsSearch, allCredsRoleFilter, allCredsStatusFilter]);

  const printAllUsersExcelSheet = (rows: UserCredentialSheetRow[]) => {
    if (!rows || rows.length === 0) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const issuedDate = new Date().toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
    const issuedBy = currentUser?.name || currentRole || 'HR Administration';

    const rowsHtml = rows
      .map(
        (rec, idx) => `
      <tr>
        <td style="text-align:center;color:#475569;font-weight:700;">${idx + 1}</td>
        <td style="font-family:'Courier New',monospace;font-weight:700;color:#92400e;white-space:nowrap;">${escapeHtml(rec.empNo)}</td>
        <td>
          <strong>${escapeHtml(rec.name)}</strong>
          ${rec.designation ? `<div style="font-size:9px;color:#64748b;">${escapeHtml(rec.designation)}</div>` : ''}
        </td>
        <td>${escapeHtml(rec.department || '-')}</td>
        <td>${escapeHtml(rec.role)}</td>
        <td style="text-align:center;font-weight:700;color:${rec.loginStatus === 'Enabled' ? '#047857' : '#b91c1c'};">${escapeHtml(rec.loginStatus)}</td>
        <td style="font-family:'Courier New',monospace;font-size:12px;font-weight:800;color:#0369a1;background:#f0f9ff;white-space:nowrap;">${escapeHtml(rec.username)}</td>
        <td style="font-family:'Courier New',monospace;font-size:12px;font-weight:800;color:#047857;background:#ecfdf5;white-space:nowrap;">${escapeHtml(rec.password)}</td>
      </tr>`
      )
      .join('');

    const fullHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>All Users User ID &amp; Password Sheet</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 11px; }
    .sheet { width: 100%; }
    .header { border-bottom: 3px solid #8B1D24; padding-bottom: 8px; margin-bottom: 10px; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
    .company { font-size: 15px; font-weight: 800; color: #0f172a; margin: 0; }
    .title { font-size: 12px; font-weight: 700; color: #8B1D24; margin: 3px 0 2px; text-transform: uppercase; letter-spacing: 0.4px; }
    .sub { font-size: 10px; color: #475569; margin: 0; }
    .badge { font-size: 9px; font-weight: 700; text-transform: uppercase; background: #fef2f2; color: #8B1D24; border: 1px solid #fecaca; padding: 3px 8px; border-radius: 4px; white-space: nowrap; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th, td { text-align: left; padding: 6px 7px; border: 1px solid #cbd5e1; vertical-align: middle; }
    th { background: #0f172a; color: #ffffff; font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.4px; }
    tr:nth-child(even) td { background: #f8fafc; }
    @media print { body { margin: 0; } thead { display: table-header-group; } tr { page-break-inside: avoid; } }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1 class="company">${escapeHtml(company.name || 'Anupom Trading & Contracting Company')}</h1>
        <p class="title">Master User Login ID (Username) &amp; Password Register</p>
        <p class="sub">Portal URL: ${escapeHtml(origin)} • Accounts: ${rows.length} • Generated By: ${escapeHtml(issuedBy)} • Date: ${escapeHtml(issuedDate)}</p>
      </div>
      <span class="badge">Confidential HR / IT Sheet</span>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:36px;text-align:center;">S.No</th>
          <th style="width:68px;">Emp ID</th>
          <th>Employee / User Name</th>
          <th>Department</th>
          <th>System Role</th>
          <th style="width:68px;text-align:center;">Access</th>
          <th style="width:130px;">User ID (Username)</th>
          <th style="width:155px;">Password</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>
  </div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(fullHtml);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => document.body.removeChild(iframe), 1000);
      }, 150);
    } else {
      document.body.removeChild(iframe);
    }
  };

  // Roles that may not see Head Office staff never get an 'HO Staff' filter/card
  const shownCategories = canViewHOStaff ? employeeCategories : employeeCategories.filter(c => c !== 'HO Staff');

  // Category Counts
  const categoryCounts = {
    All: employees.length,
    'HO Staff': employees.filter(e => getEmployeeCategory(e) === 'HO Staff').length,
    'Site Staff': employees.filter(e => getEmployeeCategory(e) === 'Site Staff').length,
    'Site Workers': employees.filter(e => getEmployeeCategory(e) === 'Site Workers').length,
  };

  // Dynamic unique departments and projects collected from definitions & employee records
  const allDepartmentOptions = Array.from(new Set([
    ...departments.map(d => d.name),
    ...employees.map(e => e.department).filter(Boolean)
  ])).filter(Boolean);

  const allProjectOptions = Array.from(new Set([
    ...projects.map(p => p.name),
    ...employees.map(e => e.project).filter(Boolean)
  ])).filter(Boolean);

  // New Employee Form Initial State Generator - strictly continues from the last employee ID
  const getInitialNewEmp = (defaultEmpNo?: string): Omit<Employee, 'id'> => {
    const nextId = defaultEmpNo || getNextEmployeeNumber();
    return {
      empNo: nextId,
      qid: '',
      name: '',
      dob: '',
      doj: getQatarTodayISO(),
      designation: 'MASON',
      department: 'Operations Division',
      project: 'Lusail Marina Infrastructure Phase 2',
      category: 'Site Workers',
      basicSalary: 1200,
      foodAllowance: 300,
      housingAllowance: 500,
      transportAllowance: 0,
      otAllowance: 200,
      otherAllowance: 0,
      grossSalary: 2200,
      nationality: '',
      passportNo: '',
      passportExpiry: '',
      qidExpiry: '',
      visaType: 'Work Visa',
      visaExpiry: '',
      workPermitExpiry: '',
      sponsor: company?.name?.trim() || DEFAULT_COMPANY_NAME_EN,
      maritalStatus: 'Single',
      dependents: 0,
      contractType: 'unlimited',
      probationEndDate: addDaysISO(getQatarTodayISO(), 180),
      workLocation: 'Lusail Site',
      bankName: '',
      iban: '',
      email: '',
      phone: '',
      status: 'Active',
      role: 'Employee',
      username: '',
      loginEnabled: true,
      loginPassword: '',
      payType: 'Hourly',
      billingDesignation: '',
      clientId: '',
      clientName: '',
      siteId: '',
      siteName: '',
      assignmentEffectiveDate: getQatarTodayISO(),
      salaryHourlyRate: undefined,
      salaryHourlyRateEffectiveDate: getQatarTodayISO(),
      isShiftWorker: false,
      familyDetails: {
        spouseName: '',
        spousePhone: '',
        childrenCount: 0,
        childrenDetails: '',
        fatherName: '',
        motherName: '',
        emergencyContactName: '',
        emergencyContactRelation: '',
        emergencyContactPhone: '',
        familyNotes: ''
      },
      homeCountryContact: {
        country: '',
        stateProvince: '',
        cityVillage: '',
        postalCode: '',
        permanentAddress: '',
        homePhone: '',
        homeMobileWhatsApp: '',
        primaryContactPerson: '',
        relationToEmployee: '',
        nearestAirportOrStation: '',
        homeCountryIdOrAadhaar: '',
        contactNotes: ''
      }
    };
  };

  const [newEmp, setNewEmp] = useState<Omit<Employee, 'id'>>(() => getInitialNewEmp());
  const prevCompanyNameForFormRef = useRef<string>(company?.name?.trim() || DEFAULT_COMPANY_NAME_EN);
  useEffect(() => {
    const nextCompName = company?.name?.trim() || DEFAULT_COMPANY_NAME_EN;
    const prevCompName = prevCompanyNameForFormRef.current;
    if (nextCompName !== prevCompName) {
      prevCompanyNameForFormRef.current = nextCompName;
      setNewEmp(prev => {
        const curSponsor = (prev.sponsor || '').trim();
        if (!curSponsor || curSponsor === prevCompName) {
          return { ...prev, sponsor: nextCompName };
        }
        return prev;
      });
    }
  }, [company?.name]);

  // Active workforce strictly includes Active, Probation, and On Leave (excludes Deleted, Inactive, Terminated, Resigned, Separated, settled)
  const activeWorkforceEmployees = useMemo(() => {
    return employees.filter(e => {
      if ((e as any)._deleted === true) return false;
      const st = (e.status || '').toLowerCase().trim();
      return (st === 'active' || st === 'probation' || st === 'on leave') && e.is_active !== false && !e.eosbSettled;
    });
  }, [employees]);

  const filteredEmployees = employees.filter(emp => {
    if ((emp as any)._deleted === true) return false;
    const q = searchQuery.toLowerCase().replace(/^@/, '');
    const matchesSearch = 
      emp.name.toLowerCase().includes(q) ||
      emp.qid.includes(searchQuery) ||
      emp.empNo.toLowerCase().includes(q) ||
      (emp.username && emp.username.toLowerCase().includes(q)) ||
      emp.designation.toLowerCase().includes(q) ||
      (emp.department || '').toLowerCase().includes(q) ||
      (emp.project || '').toLowerCase().includes(q);

    const matchesDept = selectedDept === 'All' || (() => {
      const target = selectedDept.toLowerCase().trim();
      const empDept = (emp.department || '').toLowerCase().trim();
      return empDept === target || empDept.includes(target) || target.includes(empDept);
    })();

    const matchesProject = selectedProject === 'All' || (() => {
      const target = selectedProject.toLowerCase().trim();
      const empProj = (emp.project || '').toLowerCase().trim();
      const empDept = (emp.department || '').toLowerCase().trim();
      if (empProj === target || empProj.includes(target) || target.includes(empProj)) return true;

      // Smart matching for project codes and aliases
      if (target.includes('lusail') || target.includes('marina') || target.includes('phase 2')) {
        if (empProj.includes('lusail') || empProj.includes('marina') || empDept.includes('operations')) return true;
      }
      if (target.includes('west bay') || target.includes('commercial')) {
        if (empProj.includes('west bay') || empProj.includes('commercial') || empDept.includes('engineering')) return true;
      }
      if (target.includes('doha port') || target.includes('dpe')) {
        if (empProj.includes('doha port') || empProj.includes('port') || empDept.includes('procurement') || empDept.includes('logistics')) return true;
      }
      if (target.includes('hq') || target.includes('overhead')) {
        if (empProj.includes('hq') || empDept.includes('admin') || empDept.includes('finance') || empDept.includes('hr')) return true;
      }
      return false;
    })();

    const matchesContract = selectedContract === 'All' || emp.contractType === selectedContract;
    const matchesCategory = selectedCategory === 'All' || getEmployeeCategory(emp) === selectedCategory;

    let matchesStatus = true;
    const empStatusLower = String(emp.status || 'Active').toLowerCase().trim();
    const empIsActiveWorkforce =
      (empStatusLower === 'active' || empStatusLower === 'probation' || empStatusLower === 'on leave') &&
      emp.is_active !== false &&
      !emp.eosbSettled;
    if (selectedStatusFilter === 'ActiveWorkforce') {
      // Default: show strictly Active, Probation, and On Leave (exclude Inactive, Terminated, Resigned, Separated, Settled)
      matchesStatus = empIsActiveWorkforce;
    } else if (selectedStatusFilter === 'Active') {
      matchesStatus = empStatusLower === 'active' && emp.is_active !== false && !emp.eosbSettled;
    } else if (selectedStatusFilter === 'Probation') {
      matchesStatus = empStatusLower === 'probation' && emp.is_active !== false && !emp.eosbSettled;
    } else if (selectedStatusFilter === 'On Leave') {
      matchesStatus = empStatusLower === 'on leave' && emp.is_active !== false && !emp.eosbSettled;
    } else if (selectedStatusFilter === 'Inactive') {
      matchesStatus = !empIsActiveWorkforce;
    } else if ((selectedStatusFilter as any) === 'Separated') {
      matchesStatus = empStatusLower === 'separated';
    } else if (selectedStatusFilter === 'All') {
      matchesStatus = true;
    }

    let matchesCompliance = true;
    if (activeComplianceFilter) {
      const bankClean = (emp.bankName || '').trim();
      const ibanClean = (emp.iban || '').trim().toUpperCase();
      const qidClean = (emp.qid || '').trim();
      const hasBankIssue = !bankClean || !ibanClean || !ibanClean.startsWith('QA') || ibanClean.length < 20;
      const hasQidIssue = !qidClean || !/^\d{11}$/.test(qidClean);

      const todayQatarISO = getQatarTodayISO();
      const calcDays = (d?: string) => {
        if (!d || !d.trim()) return null;
        const iso = d.trim().slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
        return diffDaysISO(todayQatarISO, iso);
      };

      const explicitContractExp = (emp as any).contractEndDate || (emp as any).contractExpiryDate || '';
      const contractDoc = documents.find(d => (d.employeeId === emp.id || (emp.empNo && d.empNo === emp.empNo)) && (d.docType || '').toLowerCase().includes('contract') && Boolean(d.expiryDate));
      const cDays = calcDays(explicitContractExp || contractDoc?.expiryDate);
      const qDays = calcDays(emp.qidExpiry);
      const wpDays = calcDays(emp.workPermitExpiry);
      const probDays = emp.status === 'Probation' ? calcDays(emp.probationEndDate) : null;
      const pDays = calcDays(emp.passportExpiry);
      const gpDays = calcDays(emp.gatePassExpiry);

      const hasContractIssue =
        (cDays !== null && cDays <= 60) ||
        (emp.contractType === 'limited' && ((qDays !== null && qDays <= 60) || (wpDays !== null && wpDays <= 60))) ||
        (probDays !== null && probDays <= 30);
      const hasDocIssue = (qDays !== null && qDays <= 60) || (pDays !== null && pDays <= 60) || (gpDays !== null && gpDays <= 60);

      if (activeComplianceFilter === 'missing-bank') matchesCompliance = hasBankIssue;
      else if (activeComplianceFilter === 'missing-qid') matchesCompliance = hasQidIssue;
      else if (activeComplianceFilter === 'expiring-contract') matchesCompliance = hasContractIssue;
      else if (activeComplianceFilter === 'expiring-docs') matchesCompliance = hasDocIssue;
      else if (activeComplianceFilter === 'all') matchesCompliance = hasBankIssue || hasQidIssue || hasContractIssue || hasDocIssue;
    }

    return matchesSearch && matchesDept && matchesProject && matchesContract && matchesCategory && matchesStatus && matchesCompliance;
  });

  const isAnyFilterActive = searchQuery.trim() !== '' || selectedCategory !== 'All' || selectedDept !== 'All' || selectedProject !== 'All' || selectedStatusFilter !== 'ActiveWorkforce' || selectedContract !== 'All' || Boolean(activeComplianceFilter);
  const activeFiltersCount = (selectedCategory !== 'All' ? 1 : 0) + (selectedDept !== 'All' ? 1 : 0) + (selectedProject !== 'All' ? 1 : 0) + (selectedStatusFilter !== 'ActiveWorkforce' ? 1 : 0) + (selectedContract !== 'All' ? 1 : 0) + (activeComplianceFilter ? 1 : 0);

  const resetAllFilters = () => {
    setSearchQuery('');
    setSelectedDept('All');
    setSelectedCategory('All');
    setSelectedProject('All');
    setSelectedContract('All');
    setSelectedStatusFilter('ActiveWorkforce');
    setActiveComplianceFilter(null);
    onClearNavigationFilter?.();
    setCurrentPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(filteredEmployees.length / (pageSize || 25)));
  const paginatedEmployees = useMemo(() => {
    if (pageSize >= filteredEmployees.length) return filteredEmployees;
    const start = (currentPage - 1) * pageSize;
    return filteredEmployees.slice(start, start + pageSize);
  }, [filteredEmployees, currentPage, pageSize]);

  // Precompute active vehicles & assets held by employees on current page
  const pageHeldAssetsMap = useMemo(() => {
    const map = new Map<string, HeldCustodyItem[]>();
    paginatedEmployees.forEach(e => {
      map.set(e.id, getEmployeeHeldAssets(e.id, e.empNo, assets, itemIssuances));
    });
    return map;
  }, [paginatedEmployees, assets, itemIssuances]);

  const selectedEmpHeldAssets = useMemo(() => {
    if (!selectedEmployee) return [];
    return getEmployeeHeldAssets(selectedEmployee.id, selectedEmployee.empNo, assets, itemIssuances);
  }, [selectedEmployee, assets, itemIssuances]);

  const selectedEmpCustodyHistory = useMemo(() => {
    if (!selectedEmployee) return [];
    return getEmployeeCustodyHistory(selectedEmployee.id, selectedEmployee.empNo, assets, itemIssuances);
  }, [selectedEmployee, assets, itemIssuances]);

  const selectedEmpPendingDCF = useMemo(() => {
    if (!selectedEmployee) return null;
    return (
      separationRequests.find(
        req =>
          req.status !== 'Completed/Closed' &&
          req.status !== 'Completed' &&
          req.status !== 'Rejected' &&
          (req.employeeId === selectedEmployee.id ||
            (req.empNo && selectedEmployee.empNo && req.empNo === selectedEmployee.empNo))
      ) || null
    );
  }, [selectedEmployee, separationRequests]);

  const handleOpenInlineCustodyReturn = (item: HeldCustodyItem) => {
    setReturningCustodyItem(item);
    setCustodyReturnCondition('Good');
    setCustodyReturnOdometer(item.odometerOnIssue !== undefined ? String(item.odometerOnIssue) : '');
    setCustodyReturnDate(getQatarTodayISO());
    setCustodyReturnNotes('');
  };

  const handleConfirmInlineCustodyReturn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!returningCustodyItem) return;
    const odoNum = custodyReturnOdometer ? Number(custodyReturnOdometer) : undefined;
    const actor = currentUser?.name || currentRole || 'HR Officer';
    if (returningCustodyItem.issuanceId && returningCustodyItem.source !== 'asset') {
      returnIssuedItem(
        returningCustodyItem.issuanceId,
        custodyReturnCondition,
        custodyReturnNotes.trim() || 'Returned via Employee Directory Custody Panel',
        {
          odometerOnReturn: odoNum,
          returnedBy: actor,
          returnDate: custodyReturnDate
        }
      );
    } else if (returningCustodyItem.assetId) {
      returnAsset(
        returningCustodyItem.assetId,
        custodyReturnCondition,
        custodyReturnNotes.trim() || 'Returned via Employee Directory Custody Panel',
        {
          odometerOnReturn: odoNum,
          returnedBy: actor,
          returnDate: custodyReturnDate
        }
      );
    } else if (returningCustodyItem.issuanceId) {
      returnIssuedItem(
        returningCustodyItem.issuanceId,
        custodyReturnCondition,
        custodyReturnNotes.trim() || 'Returned via Employee Directory Custody Panel',
        {
          odometerOnReturn: odoNum,
          returnedBy: actor,
          returnDate: custodyReturnDate
        }
      );
    }
    setCustodyActionToast(`✓ ${returningCustodyItem.itemName} (${returningCustodyItem.itemCode}) returned & custody history updated.`);
    setReturningCustodyItem(null);
    setTimeout(() => setCustodyActionToast(null), 4000);
  };

  // Reset to page 1 whenever filters change
  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedDept, selectedProject, selectedContract, selectedCategory, selectedStatusFilter, activeComplianceFilter]);

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEmp.name.trim()) {
      setAddError("Full Name is required.");
      return;
    }

    const qidClean = (newEmp.qid || '').trim();
    if (qidClean && !isValidQatarQID(qidClean)) {
      setAddError("Qatar ID (QID) must be exactly 11 digits starting with 2 or 3.");
      return;
    }
    if (qidClean && employees.some(emp => (emp.qid || '').trim() === qidClean)) {
      setAddError(`Duplicate QID "${qidClean}": another employee is already registered with this QID.`);
      return;
    }

    const ibanClean = (newEmp.iban || '').trim().toUpperCase();
    if (ibanClean && !isValidQatarIBAN(ibanClean)) {
      setAddError("Qatar IBAN must follow the 29-character format starting with QA (e.g. QA31CBQA0000...).");
      return;
    }

    const emailClean = (newEmp.email || '').trim();
    if (emailClean && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
      setAddError("Please enter a valid email address.");
      return;
    }

    const salaryValues = [
      newEmp.basicSalary,
      newEmp.foodAllowance,
      newEmp.housingAllowance,
      newEmp.transportAllowance,
      newEmp.otAllowance,
      newEmp.otherAllowance,
      newEmp.grossSalary,
      newEmp.salaryHourlyRate
    ];
    if (salaryValues.some(v => Number(v || 0) < 0)) {
      setAddError("Salary, hourly rate, and allowance amounts cannot be negative.");
      return;
    }

    try {
      setAddError(null);
      setIsSavingNewEmp(true);

      let targetEmpNo = (newEmp.empNo || '').trim();
      if (!targetEmpNo) {
        targetEmpNo = getNextEmployeeNumber();
      } else if (employees.some(emp => emp.empNo && emp.empNo.trim().toLowerCase() === targetEmpNo.toLowerCase())) {
        setAddError(`Employee No "${targetEmpNo}" already exists. Please use a unique Employee ID.`);
        setIsSavingNewEmp(false);
        return;
      }

      const finalUsername = (newEmp.username || targetEmpNo)
        .trim()
        .toLowerCase()
        .replace(/^@/, '')
        .replace(/\s+/g, '');
      const usernameConflictEmp = employees.some(
        emp => (emp.username && emp.username.toLowerCase() === finalUsername) || emp.empNo.toLowerCase() === finalUsername
      );
      const usernameConflictExt = (externalUsers || []).some(
        u => (u.username || '').toLowerCase() === finalUsername
      );
      if (finalUsername && (usernameConflictEmp || usernameConflictExt)) {
        setAddError(`Login Username "@${finalUsername}" is already in use. Choose a unique Login ID.`);
        setIsSavingNewEmp(false);
        return;
      }

      const toISODate = (v: any): string => {
        if (v === undefined || v === null) return '';
        const s = String(v).trim();
        if (!s) return '';
        if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
        const m = s.match(/^(\d{1,2})[\/\-\s]+(\d{1,2})[\/\-\s]+(\d{4})$/);
        if (m) {
          return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
        }
        const parsed = Date.parse(s);
        if (Number.isFinite(parsed)) return getQatarTodayISO(new Date(parsed));
        return s;
      };

      const finalQidExpiry = toISODate(newEmp.qidExpiry || newEmp.visaExpiry || '');
      const finalVisaExpiry = toISODate(newEmp.visaExpiry || newEmp.qidExpiry || '');

      const assignedPass = (newEmp.loginPassword || '').trim();
      if (assignedPass && assignedPass.length < 6) {
        setAddError('Initial Password / PIN must be at least 6 characters.');
        setIsSavingNewEmp(false);
        return;
      }

      const bankNameClean = (newEmp.bankName || '').trim();
      const phoneClean = (newEmp.phone || '').trim();

      const empToSave: Omit<Employee, 'id'> = {
        ...newEmp,
        empNo: targetEmpNo,
        username: finalUsername,
        loginPassword: assignedPass || generateEmployeePassword(newEmp.name, targetEmpNo),
        role: isSuperAdmin ? (newEmp.role || 'Employee') : 'Employee',
        qid: qidClean,
        iban: ibanClean,
        email: emailClean,
        phone: phoneClean,
        bankName: bankNameClean,
        nationality: (newEmp.nationality || '').trim(),
        passportNo: (newEmp.passportNo || '').trim(),
        sponsor: (newEmp.sponsor || '').trim(),
        workLocation: (newEmp.workLocation || '').trim(),
        dob: toISODate(newEmp.dob),
        doj: toISODate(newEmp.doj) || getQatarTodayISO(),
        qidExpiry: finalQidExpiry,
        visaExpiry: finalVisaExpiry,
        passportExpiry: toISODate(newEmp.passportExpiry),
        workPermitExpiry: toISODate(newEmp.workPermitExpiry) || finalQidExpiry,
        probationEndDate: toISODate(newEmp.probationEndDate),
        basicSalary: Number(newEmp.basicSalary) || 0,
        housingAllowance: Number(newEmp.housingAllowance) || 0,
        foodAllowance: Number(newEmp.foodAllowance) || 0,
        transportAllowance: Number(newEmp.transportAllowance) || 0,
        otAllowance: Number(newEmp.otAllowance) || 0,
        otherAllowance: Number(newEmp.otherAllowance) || 0,
        grossSalary: (Number(newEmp.basicSalary) || 0) + (Number(newEmp.housingAllowance) || 0) + (Number(newEmp.foodAllowance) || 0) + (Number(newEmp.transportAllowance) || 0) + (Number(newEmp.otAllowance) || 0) + (Number(newEmp.otherAllowance) || 0),
        payType: newEmp.payType === 'Monthly' ? 'Monthly' : 'Hourly',
        salaryHourlyRate: (Number(newEmp.salaryHourlyRate) || 0) > 0 ? roundQAR(Number(newEmp.salaryHourlyRate)) : undefined,
        salaryHourlyRateEffectiveDate: toISODate(newEmp.salaryHourlyRateEffectiveDate) || toISODate(newEmp.doj) || getQatarTodayISO(),
        dependents: Number(newEmp.dependents ?? newEmp.familyDetails?.childrenCount) || 0,
        familyDetails: {
          ...(newEmp.familyDetails || {}),
          childrenCount: Number(newEmp.familyDetails?.childrenCount ?? newEmp.dependents) || 0
        },
        name: newEmp.name.trim()
      };

      const saved = addEmployee(empToSave);
      if (saved && empToSave.payType === 'Hourly' && empToSave.salaryHourlyRate && empToSave.salaryHourlyRate > 0) {
        try {
          const plan = planEmployeeRateChange(
            getCachedEmployeeRateHistory(),
            {
              employeeId: saved.id,
              empNo: saved.empNo,
              employeeName: saved.name,
              payType: 'Hourly',
              hourlyRateQAR: empToSave.salaryHourlyRate,
              basicMonthlyWageQAR: roundQAR(Number(empToSave.basicSalary) || 0),
              effectiveFrom: empToSave.salaryHourlyRateEffectiveDate || getQatarTodayISO(),
              reason: 'Initial hourly rate set on employee registration',
            },
            currentUser?.name || currentRole
          );
          void commitEmployeeRateChange(plan.closedUpdates, plan.newRecord);
        } catch (rateErr) {
          console.warn('Could not persist initial hourly rate history:', rateErr);
        }
      }
      setShowAddModal(false);
      setAddSuccessToast(`✓ Employee #${targetEmpNo} (${empToSave.name}) created successfully as continuation of last employee!`);
      setTimeout(() => setAddSuccessToast(null), 6000);

      // Reset filters so the new employee is prominently visible in the directory
      setSearchQuery('');
      setSelectedDept('All');
      setSelectedProject('All');
      setSelectedCategory('All');
      setSelectedStatusFilter('ActiveWorkforce');
      setCurrentPage(1);

      if (saved) {
        setSelectedEmployee(saved);
      }

      // Initialize next employee state with freshly incremented continuation ID
      const nextNextNo = getNextEmployeeNumber();
      setNewEmp(getInitialNewEmp(nextNextNo));
    } catch (err: any) {
      console.error("Error adding employee:", err);
      setAddError(err?.message || "Failed to save employee record.");
    } finally {
      setIsSavingNewEmp(false);
    }
  };

  const [editSalaryEffectiveDate, setEditSalaryEffectiveDate] = useState<string>(() => {
    const p = parseISODateParts(getQatarTodayISO());
    return `${p.year}-${String(p.month).padStart(2, '0')}-01`;
  });
  const [editProjectEffectiveDate, setEditProjectEffectiveDate] = useState<string>(() => {
    const p = parseISODateParts(getQatarTodayISO());
    return `${p.year}-${String(p.month).padStart(2, '0')}-01`;
  });

  // Lock page scroll while the Edit Employee window is open (window is rendered on top of the current view)
  useEffect(() => {
    if (!editingEmployee) {
      setEditError(null);
      return;
    }
    setEditError(null);
    const p = parseISODateParts(getQatarTodayISO());
    const defaultMonthStart = `${p.year}-${String(p.month).padStart(2, '0')}-01`;
    setEditSalaryEffectiveDate(defaultMonthStart);
    setEditProjectEffectiveDate(defaultMonthStart);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [editingEmployee?.id]);

  // Global Escape key handler for EmployeeDirectory modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deletingEmpId) { setDeletingEmpId(null); return; }
      if (returningCustodyItem) { setReturningCustodyItem(null); return; }
      if (editingEmployee) { setEditingEmployee(null); return; }
      if (showAddModal) { setShowAddModal(false); return; }
      if (showExcelModal) { setShowExcelModal(false); return; }
      if (showBirthdayModalForSelected) { setShowBirthdayModalForSelected(false); return; }
      if (showBatchModal) { setShowBatchModal(false); return; }
      if (selectedEmployee) { setSelectedEmployee(null); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deletingEmpId, returningCustodyItem, editingEmployee, showAddModal, showExcelModal, showBirthdayModalForSelected, showBatchModal, selectedEmployee]);

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEmployee) return;
    if (!editingEmployee.name.trim()) {
      setEditError('Full Name is required.');
      return;
    }
    const targetEmpNo = (editingEmployee.empNo || '').trim();
    if (!targetEmpNo) {
      setEditError('Employee No (EmpNo) is required.');
      return;
    }
    if (employees.some(emp => emp.id !== editingEmployee.id && emp.empNo && emp.empNo.trim().toLowerCase() === targetEmpNo.toLowerCase())) {
      setEditError(`Employee No "${targetEmpNo}" is already assigned to another employee.`);
      return;
    }
    const qidClean = (editingEmployee.qid || '').trim();
    if (qidClean && !isValidQatarQID(qidClean)) {
      setEditError('Qatar ID (QID) must be exactly 11 digits starting with 2 or 3.');
      return;
    }
    if (qidClean && employees.some(emp => emp.id !== editingEmployee.id && (emp.qid || '').trim() === qidClean)) {
      setEditError(`Duplicate QID "${qidClean}": already assigned to another employee.`);
      return;
    }
    const ibanClean = (editingEmployee.iban || '').trim().toUpperCase();
    if (ibanClean && !isValidQatarIBAN(ibanClean)) {
      setEditError('Qatar IBAN must follow the 29-character format starting with QA.');
      return;
    }
    const emailClean = (editingEmployee.email || '').trim();
    if (emailClean && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailClean)) {
      setEditError('Please enter a valid email address.');
      return;
    }
    const salaryValues = [
      editingEmployee.basicSalary,
      editingEmployee.foodAllowance,
      editingEmployee.housingAllowance,
      editingEmployee.transportAllowance,
      editingEmployee.otAllowance,
      editingEmployee.otherAllowance,
      editingEmployee.grossSalary,
      editingEmployee.salaryHourlyRate
    ];
    if (salaryValues.some(v => Number(v || 0) < 0)) {
      setEditError('Salary, hourly rate, and allowance amounts cannot be negative.');
      return;
    }
    setEditError(null);

    // Normalize date values to YYYY-MM-DD in Asia/Qatar so they persist cleanly
    const toISODate = (v: any): string => {
      if (v === undefined || v === null) return '';
      const s = String(v).trim();
      if (!s) return '';
      if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
      const m = s.match(/^(\d{1,2})[\/\-\s]+(\d{1,2})[\/\-\s]+(\d{4})$/);
      if (m) {
        return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      }
      const parsed = Date.parse(s);
      if (Number.isFinite(parsed)) return getQatarTodayISO(new Date(parsed));
      return s;
    };

    // Ensure qidExpiry and visaExpiry are strictly synchronized for Qatar legal residency
    const finalQidExpiry = toISODate(editingEmployee.qidExpiry || editingEmployee.visaExpiry || '');
    const finalVisaExpiry = toISODate(editingEmployee.visaExpiry || editingEmployee.qidExpiry || '');

    const originalEmp = employees.find(e => e.id === editingEmployee.id);
    const origEmpNoLower = (originalEmp?.empNo || '').trim().toLowerCase();
    const origUserLower = (originalEmp?.username || '').trim().toLowerCase().replace(/^@/, '');
    const draftUserLower = (editingEmployee.username || '').trim().toLowerCase().replace(/^@/, '').replace(/\s+/g, '');
    const targetEmpNoLower = targetEmpNo.toLowerCase();

    const shouldFollowChangedEmpNo =
      !draftUserLower ||
      (targetEmpNoLower !== origEmpNoLower &&
        (draftUserLower === origEmpNoLower || (!origUserLower && draftUserLower === origEmpNoLower)));

    const cleanUsername = (shouldFollowChangedEmpNo ? targetEmpNoLower : (draftUserLower || targetEmpNoLower))
      .trim()
      .toLowerCase()
      .replace(/^@/, '')
      .replace(/\s+/g, '');
    const usernameConflictEmp = employees.some(
      emp => emp.id !== editingEmployee.id && ((emp.username && emp.username.toLowerCase() === cleanUsername) || emp.empNo.toLowerCase() === cleanUsername)
    );
    const usernameConflictExt = (externalUsers || []).some(u => (u.username || '').toLowerCase() === cleanUsername);
    if (cleanUsername && (usernameConflictEmp || usernameConflictExt)) {
      setEditError(`Login Username "@${cleanUsername}" is already assigned to another user.`);
      return;
    }

    const isSelfEdit = Boolean(currentUser && (currentUser.id === editingEmployee.id || currentUser.empNo === editingEmployee.empNo));
    const safeEditRole: UserRole =
      isSuperAdmin && !isSelfEdit
        ? (editingEmployee.role || 'Employee')
        : (originalEmp?.role || editingEmployee.role || 'Employee');

    const resolvedBankName = (editingEmployee.bankName || '').trim();

    const payload = {
      ...editingEmployee,
      name: editingEmployee.name.trim(),
      empNo: targetEmpNo,
      username: cleanUsername,
      role: safeEditRole,
      qid: qidClean,
      iban: ibanClean,
      email: emailClean,
      bankName: resolvedBankName,
      dob: toISODate(editingEmployee.dob),
      doj: toISODate(editingEmployee.doj),
      qidExpiry: finalQidExpiry,
      visaExpiry: finalVisaExpiry,
      passportExpiry: toISODate(editingEmployee.passportExpiry),
      workPermitExpiry: toISODate(editingEmployee.workPermitExpiry),
      probationEndDate: toISODate(editingEmployee.probationEndDate),
      basicSalary: Number(editingEmployee.basicSalary) || 0,
      housingAllowance: Number(editingEmployee.housingAllowance) || 0,
      foodAllowance: Number(editingEmployee.foodAllowance) || 0,
      transportAllowance: Number(editingEmployee.transportAllowance) || 0,
      otAllowance: Number(editingEmployee.otAllowance) || 0,
      otherAllowance: Number(editingEmployee.otherAllowance) || 0,
      grossSalary: (Number(editingEmployee.basicSalary) || 0) + (Number(editingEmployee.housingAllowance) || 0) + (Number(editingEmployee.foodAllowance) || 0) + (Number(editingEmployee.transportAllowance) || 0) + (Number(editingEmployee.otAllowance) || 0) + (Number(editingEmployee.otherAllowance) || 0),
      payType: (editingEmployee.payType === 'Hourly' ? 'Hourly' : 'Monthly') as 'Hourly' | 'Monthly',
      salaryHourlyRate: (Number(editingEmployee.salaryHourlyRate) || 0) > 0 ? roundQAR(Number(editingEmployee.salaryHourlyRate)) : undefined,
      salaryHourlyRateEffectiveDate: toISODate(editingEmployee.salaryHourlyRateEffectiveDate) || toISODate(editSalaryEffectiveDate) || getQatarTodayISO(),
      dependents: Number(editingEmployee.dependents ?? editingEmployee.familyDetails?.childrenCount) || 0,
      familyDetails: {
        ...(editingEmployee.familyDetails || {}),
        childrenCount: Number(editingEmployee.familyDetails?.childrenCount ?? editingEmployee.dependents) || 0
      },
      salaryEffectiveDate: toISODate(editSalaryEffectiveDate),
      projectEffectiveDate: toISODate(editProjectEffectiveDate)
    };

    const prevRate = Number(originalEmp?.salaryHourlyRate) || 0;
    const prevPayType = originalEmp?.payType === 'Hourly' ? 'Hourly' : 'Monthly';
    const nextRate = payload.salaryHourlyRate || 0;
    const nextPayType = payload.payType;
    const rateOrTypeChanged =
      prevPayType !== nextPayType ||
      Math.abs(prevRate - nextRate) > 0.0001 ||
      (nextPayType === 'Hourly' && toISODate(originalEmp?.salaryHourlyRateEffectiveDate) !== payload.salaryHourlyRateEffectiveDate);

    if (rateOrTypeChanged && nextPayType === 'Hourly' && nextRate > 0) {
      try {
        const plan = planEmployeeRateChange(
          getCachedEmployeeRateHistory(),
          {
            employeeId: editingEmployee.id,
            empNo: targetEmpNo,
            employeeName: payload.name,
            payType: 'Hourly',
            hourlyRateQAR: nextRate,
            basicMonthlyWageQAR: roundQAR(payload.basicSalary),
            effectiveFrom: payload.salaryHourlyRateEffectiveDate || getQatarTodayISO(),
            reason: prevPayType !== 'Hourly' ? 'Switched to Hourly Payment in Employee Register' : 'Hourly rate updated in Employee Register',
          },
          currentUser?.name || currentRole
        );
        void commitEmployeeRateChange(plan.closedUpdates, plan.newRecord);
      } catch (rateErr) {
        console.warn('Could not persist hourly rate history update:', rateErr);
      }
    }

    const assignmentChanged =
      String(originalEmp?.clientId || '') !== String(payload.clientId || '') ||
      String(originalEmp?.siteId || '') !== String(payload.siteId || '') ||
      String(originalEmp?.billingDesignation || '') !== String(payload.billingDesignation || '') ||
      String(originalEmp?.fatOption || '') !== String(payload.fatOption || '') ||
      toISODate(originalEmp?.assignmentEffectiveDate) !== toISODate(payload.assignmentEffectiveDate);

    if (assignmentChanged) {
      const empId = editingEmployee.id;
      const effDate = toISODate(payload.assignmentEffectiveDate) || getQatarTodayISO();
      const nextClientId = payload.clientId || '';
      void (async () => {
        try {
          const latestAssignments = await loadEmployeeAssignments().catch(() =>
            getCachedEmployeeAssignments()
          );
          if (nextClientId) {
            const asgnPlan = planEmployeeAssignmentTransfer(
              latestAssignments,
              {
                employeeId: empId,
                empNo: targetEmpNo,
                employeeName: payload.name,
                clientId: nextClientId,
                clientName: payload.clientName || '',
                siteId: payload.siteId || undefined,
                siteName: payload.siteName || undefined,
                billingDesignation: payload.billingDesignation || payload.designation || undefined,
                fatOption: payload.fatOption || undefined,
                effectiveDate: effDate,
                remarks: 'Updated in Employee Directory',
              },
              currentUser?.name || currentRole
            );
            await commitEmployeeAssignmentTransfer(asgnPlan.closedUpdates, asgnPlan.newRecord);
          } else {
            // Employee set to Unassigned — close any open-ended assignments so stale Client-1 rows stop matching
            const closeUpdates = latestAssignments
              .filter(a => a.employeeId === empId && !a.toDate)
              .map(open => {
                const dayBefore = addDaysISO(effDate, -1);
                const toDate = dayBefore >= open.fromDate ? dayBefore : open.fromDate;
                return { id: open.id, toDate };
              });
            if (closeUpdates.length > 0) {
              await commitEmployeeAssignmentsBatch(closeUpdates, []);
            }
          }
        } catch (asgnErr) {
          console.warn('Could not persist client assignment history update:', asgnErr);
        }
      })();
    }

    updateEmployee(editingEmployee.id, payload);
    if (selectedEmployee?.id === editingEmployee.id) {
      const { salaryEffectiveDate: _ignoreEff, projectEffectiveDate: _ignoreProjEff, ...cleanEmp } = payload;
      setSelectedEmployee(cleanEmp as any);
    }
    setEditingEmployee(null);
    const projChanged = String(originalEmp?.project || '').trim() !== String(editingEmployee.project || '').trim();
    const deptChanged = String(originalEmp?.department || '').trim() !== String(editingEmployee.department || '').trim();
    const extraProjNote = (projChanged || deptChanged)
      ? ` Project/Dept assignment applies from ${editProjectEffectiveDate.slice(0, 7)} onward.`
      : '';
    const payNote = nextPayType === 'Hourly'
      ? `Hourly payroll (${nextRate.toFixed(2)} QAR/hr) applies from ${payload.salaryHourlyRateEffectiveDate}.`
      : `Salary updates apply to CTC & Payroll from ${editSalaryEffectiveDate.slice(0, 7)} onward.`;
    setDocSyncMessage(`✓ Saved details for ${editingEmployee.name}. ${payNote}${extraProjNote}`);
  };

  const handleDeleteConfirm = (id: string) => {
    deleteEmployee(id);
    if (selectedEmployee?.id === id) {
      setSelectedEmployee(null);
    }
    setDeletingEmpId(null);
  };

  const handleEnableAllLogins = () => {
    employees.forEach(emp => {
      toggleEmployeeLoginAccess(emp.id, true);
    });
    setRoleMessage(`✓ Successfully enabled system login access for all ${employees.length} workforce members.`);
  };

  const handleResetAllPasswordsToDefault = () => {
    employees.forEach(emp => {
      setEmployeePassword(emp.id, generateEmployeePassword(emp.name, emp.empNo));
    });
    setRoleMessage(`✓ Reset all ${employees.length} accounts to name-based 12-character passwords.`);
  };

  const exportLoginCredentialsRoster = () => {
    const headers = ['Emp No', 'Employee Name', 'Username', 'QID Number', 'Email', 'Designation', 'Department', 'Project', 'Assigned Role', 'Login Access', 'Default / Assigned Password', 'Last Login'];
    const csvCell = (val: unknown) => {
      const safe = sanitizeCsvCell(val, true);
      return `"${safe.replace(/"/g, '""')}"`;
    };
    const rows = employees.map(e => [
      csvCell(e.empNo),
      csvCell(e.name || ''),
      csvCell(e.username || e.empNo.toLowerCase()),
      csvCell(e.qid || ''),
      csvCell(e.email || ''),
      csvCell(e.designation || ''),
      csvCell(e.department || ''),
      csvCell(e.project || ''),
      csvCell(e.role || 'Employee'),
      csvCell(e.loginEnabled !== false ? 'Enabled' : 'Suspended'),
      csvCell(e.loginPassword || generateEmployeePassword(e.name, e.empNo)),
      csvCell(e.lastLoginAt ? getQatarTodayISO(new Date(e.lastLoginAt)) : 'Never')
    ]);
    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `${getCompanySlug(company?.name)}_User_Login_Roster_${getQatarTodayISO()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setRoleMessage('✓ Downloaded User Login Credentials Roster (.csv)');
  };

  const buildBatchCredentialRows = (
    targets: Employee[],
    uMode: 'firstLast' | 'empNo',
    pMode: 'randomStrong' | 'sharedTemp',
    sharedPass: string,
    mustChange: boolean
  ): BatchCredentialRow[] => {
    const taken = new Set<string>([
      ...employees.map(e => (e.username || '').toLowerCase().replace(/^@/, '')).filter(Boolean),
      ...employees.map(e => (e.empNo || '').toLowerCase()).filter(Boolean),
      ...(externalUsers || []).map(u => (u.username || '').toLowerCase().replace(/^@/, '')).filter(Boolean),
    ]);
    // Free up target employees' own existing usernames if regenerating
    targets.forEach(t => {
      if (t.username) taken.delete(t.username.toLowerCase().replace(/^@/, ''));
      if (t.empNo) taken.delete(t.empNo.toLowerCase());
    });

    return targets.map(emp => {
      let generatedUser = emp.empNo.toLowerCase();
      if (uMode === 'firstLast') {
        generatedUser = generateUniqueUsername(emp.name, emp.empNo, taken);
      }
      taken.add(generatedUser);
      const generatedPass =
        pMode === 'randomStrong'
          ? generateSecureCredentialPassword()
          : (sharedPass.trim() || DEFAULT_EMPLOYEE_PASSWORD);
      return {
        employeeId: emp.id,
        empNo: emp.empNo,
        name: emp.name,
        email: emp.email || '',
        department: emp.department || '',
        designation: emp.designation || '',
        role: emp.role || 'Employee',
        username: generatedUser,
        password: generatedPass,
        loginEnabled: true,
        mustChangePassword: mustChange,
      };
    });
  };

  const handleOpenBatchCredentialModal = (onlyMissingDefault: boolean) => {
    if (!canManageCredentials) return;
    const pool = selectedBatchIds.length > 0 && !onlyMissingDefault
      ? employees.filter(e => selectedBatchIds.includes(e.id))
      : onlyMissingDefault
      ? activeWorkforceEmployees.filter(e => !e.credentialIssuedAt)
      : activeWorkforceEmployees;

    const finalPool = pool.length > 0 ? pool : activeWorkforceEmployees;
    setBatchError(null);
    setBatchSuccessMsg(null);
    setBatchCommitted(false);
    setBatchEmailProgress(null);
    setBatchRows(
      buildBatchCredentialRows(finalPool, batchUsernameMode, batchPasswordMode, batchSharedTempPassword, batchMustChange)
    );
    setShowBatchModal(true);
  };

  const handleRegenerateBatchPreview = (
    nextUMode: 'firstLast' | 'empNo',
    nextPMode: 'randomStrong' | 'sharedTemp',
    nextSharedPass: string,
    nextMustChange: boolean
  ) => {
    const idSet = new Set(batchRows.map(r => r.employeeId));
    const targets = employees.filter(e => idSet.has(e.id));
    setBatchRows(buildBatchCredentialRows(targets, nextUMode, nextPMode, nextSharedPass, nextMustChange));
  };

  const handleCommitBatchCredentials = async () => {
    if (!canManageCredentials || batchRows.length === 0) return;
    setBatchError(null);
    setBatchSuccessMsg(null);

    const seenUsers = new Set<string>();
    const otherTaken = new Set<string>([
      ...employees
        .filter(e => !batchRows.some(r => r.employeeId === e.id))
        .flatMap(e => [e.username?.toLowerCase() || '', e.empNo.toLowerCase()])
        .filter(Boolean),
      ...(externalUsers || []).map(u => (u.username || '').toLowerCase()).filter(Boolean)
    ]);

    for (const row of batchRows) {
      const cleanU = row.username.trim().toLowerCase().replace(/^@/, '').replace(/\s+/g, '');
      const cleanP = row.password.trim();
      if (!cleanU || cleanP.length < 6) {
        setBatchError(`Invalid credentials for ${row.name} (#${row.empNo}): Login ID is required and password must be at least 6 characters.`);
        return;
      }
      if (seenUsers.has(cleanU) || otherTaken.has(cleanU)) {
        setBatchError(`Duplicate Login ID "@${cleanU}" detected for ${row.name}. Please ensure every user has a unique username.`);
        return;
      }
      seenUsers.add(cleanU);
    }

    setIsBatchCommitting(true);
    const res = await batchIssueEmployeeCredentials(
      batchRows.map(r => ({
        employeeId: r.employeeId,
        username: r.username.trim().toLowerCase().replace(/^@/, ''),
        password: r.password.trim(),
        loginEnabled: r.loginEnabled,
        mustChangePassword: r.mustChangePassword
      }))
    );
    setIsBatchCommitting(false);

    if (res.success) {
      setBatchCommitted(true);
      setBatchSuccessMsg(`✓ ${res.message} Print slips, download CSV, or email credentials to staff below.`);
      setRoleMessage(`✓ ${res.message}`);
    } else {
      setBatchError(res.message);
    }
  };

  const handleBatchEmailAll = async () => {
    if (!canManageCredentials) return;
    const validTargets = batchRows.filter(r => r.email && r.email.includes('@'));
    if (validTargets.length === 0) {
      setBatchError('None of the selected employees have a valid email address on file.');
      return;
    }
    let sent = 0;
    let failed = 0;
    for (let i = 0; i < validTargets.length; i++) {
      const r = validTargets[i];
      setBatchEmailProgress(`Sending email ${i + 1} of ${validTargets.length} (${r.name})...`);
      const res = await sendEmployeeCredentialsEmail(r.employeeId, undefined, r.password);
      if (res.success) sent++;
      else failed++;
    }
    setBatchEmailProgress(
      failed === 0
        ? `✓ Delivered login credentials via email to all ${sent} recipient${sent === 1 ? '' : 's'}.`
        : `Sent ${sent} email(s); ${failed} failed (check SMTP settings).`
    );
  };

  const linkedDesignationOptions = useMemo(() => {
    const byKey = new Map<string, string>();
    const addTitle = (raw: unknown) => {
      const clean = String(raw || '').trim().replace(/\s+/g, ' ');
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!byKey.has(key)) byKey.set(key, clean);
    };
    (designations || []).forEach(d => addTitle(d?.title));
    (employees || []).forEach(e => {
      const t = typeof e?.designation === 'object' && e?.designation !== null
        ? (e.designation as any).title || (e.designation as any).name
        : e?.designation;
      addTitle(t);
    });
    (manpowerPlans || []).forEach(pl => addTitle(pl?.roleOrDesignation));
    return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b));
  }, [designations, employees, manpowerPlans]);

  return (
    <div className="space-y-4 sm:space-y-6 directory-main-container min-w-0">
      <datalist id="emp-dir-designations-list">
        {linkedDesignationOptions.map(title => (
          <option key={title} value={title} />
        ))}
      </datalist>
      
      {/* Toast confirmation on new employee addition */}
      {addSuccessToast && (
        <div className="bg-emerald-500/15 border border-emerald-500/40 rounded-2xl p-4 text-emerald-200 flex items-center justify-between shadow-lg animate-in fade-in slide-in-from-top-2 duration-300">
          <div className="flex items-center space-x-3 min-w-0">
            <UserCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            <p className="text-xs font-semibold truncate">{addSuccessToast}</p>
          </div>
          <button
            type="button"
            onClick={() => setAddSuccessToast(null)}
            className="text-emerald-400 hover:text-white text-xs underline font-medium ml-3 shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}
      
      {/* SECTION D: Responsive Page Header & Action Toolbar */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-sm flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4 min-w-0">
        <div className="min-w-0 w-full xl:w-auto">
          <div className="flex items-center gap-2 text-amber-400 text-xs font-semibold uppercase tracking-wider mb-1 min-w-0">
            <Users className="w-4 h-4 shrink-0" />
            <span className="truncate">Qatar Workforce Management & Super Admin Center</span>
          </div>
          <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight truncate" title="Employee Directory & Role Access">
            Employee Directory & Role Access
          </h1>
          <p className="text-xs text-slate-400 mt-1 leading-relaxed">
            Managing {activeWorkforceEmployees.length} active Qatar staff records ({employees.length} total in directory), Super Admin user role assignments & document expiry linkages.
          </p>
        </div>

        {/* Desktop & Tablet Action Toolbar (>=640px: wraps below title on tablet, right-aligned on desktop) */}
        <div className="hidden sm:flex items-center flex-wrap gap-2 w-full xl:w-auto xl:justify-end">
          {/* Excel Template & Bulk Import Center Button */}
          <button
            type="button"
            onClick={() => setShowExcelModal(true)}
            className="bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 shadow-md shadow-amber-500/20 shrink-0 min-h-[40px]"
            title="Download Excel templates (.xlsx / .csv) and bulk import or replace workforce"
          >
            <FileSpreadsheet className="w-4 h-4 shrink-0" />
            <span>Excel Templates & Import</span>
          </button>

          {/* Quick Direct Excel Template Download */}
          <button
            type="button"
            onClick={() => downloadExcelTemplate(company?.name)}
            className="group bg-slate-800 hover:bg-slate-700 text-emerald-300 hover:text-white px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 border border-slate-700 shadow-sm shrink-0 min-h-[40px]"
            title="Instantly download the blank formatted Excel (.xlsx) employee template"
          >
            <ExcelDownloadIcon size={18} />
            <span>Download Template (.xlsx)</span>
          </button>

          {/* Export Current Roster if records exist */}
          {employees.length > 0 && (
            <button
              type="button"
              onClick={() => exportEmployeesToExcel(employees, undefined, canViewSalary(currentRole, currentUser), company?.name)}
              className="group bg-slate-800 hover:bg-slate-700 text-emerald-300 hover:text-white px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 border border-slate-700 shadow-sm shrink-0 min-h-[40px]"
              title="Export current employee roster to Excel (.xlsx)"
            >
              <ExcelDownloadIcon size={18} />
              <span>Export Roster (.xlsx)</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setReportModalType('department-wise');
              setShowReportModal(true);
            }}
            className="bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 border border-slate-700 shadow-sm shrink-0 min-h-[40px]"
            title="Generate Department-wise, Designation-wise and Master Workforce Reports in PDF and Excel formats"
          >
            <FileSpreadsheet className="w-4 h-4 text-slate-400 shrink-0" />
            <span>Reports</span>
          </button>

          {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
            <button
              type="button"
              onClick={() => {
                const nextNo = getNextEmployeeNumber();
                setNewEmp(getInitialNewEmp(nextNo));
                setAddError(null);
                setShowAddModal(true);
              }}
              className="bg-slate-800 hover:bg-slate-700 text-amber-400 hover:text-amber-300 border border-slate-700 px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow shrink-0 min-h-[40px]"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Add Single Employee</span>
            </button>
          )}
        </div>

        {/* Mobile Action Toolbar (<640px): Primary Action Full-Width + "More actions" Dropdown */}
        <div className="flex sm:hidden items-center gap-2 w-full">
          {(currentRole === 'Super Admin' || currentRole === 'HR Admin') ? (
            <button
              type="button"
              onClick={() => {
                const nextNo = getNextEmployeeNumber();
                setNewEmp(getInitialNewEmp(nextNo));
                setAddError(null);
                setShowAddModal(true);
              }}
              className="flex-1 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-slate-950 px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-md min-h-[44px]"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="truncate">Add Single Employee</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setReportModalType('department-wise');
                setShowReportModal(true);
              }}
              className="flex-1 bg-slate-800 hover:bg-slate-700 text-slate-200 px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 border border-slate-700 min-h-[44px]"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="truncate">Workforce Reports</span>
            </button>
          )}

          {/* Mobile "More actions" Dropdown */}
          <div className="relative shrink-0" ref={moreActionsMenuRef}>
            <button
              type="button"
              onClick={() => setShowMoreActionsMenu(prev => !prev)}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 min-h-[44px]"
              aria-label="More actions"
            >
              <MoreVertical className="w-4 h-4 text-amber-400 shrink-0" />
              <span>More actions</span>
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>

            {showMoreActionsMenu && (
              <div className="absolute right-0 mt-2 w-64 max-w-[calc(100vw-2rem)] bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl z-40 p-2 space-y-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreActionsMenu(false);
                    setShowExcelModal(true);
                  }}
                  className="w-full text-start px-3 py-2.5 rounded-xl hover:bg-slate-800 text-amber-300 font-bold flex items-center gap-2.5 transition"
                >
                  <FileSpreadsheet className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="truncate">Excel Templates & Import</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowMoreActionsMenu(false);
                    downloadExcelTemplate(company?.name);
                  }}
                  className="group w-full text-start px-3 py-2.5 rounded-xl hover:bg-slate-800 text-emerald-300 font-semibold flex items-center gap-2.5 transition"
                >
                  <ExcelDownloadIcon size={18} />
                  <span className="truncate">Download Template (.xlsx)</span>
                </button>

                {employees.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreActionsMenu(false);
                      exportEmployeesToExcel(employees, undefined, canViewSalary(currentRole, currentUser), company?.name);
                    }}
                    className="group w-full text-start px-3 py-2.5 rounded-xl hover:bg-slate-800 text-emerald-300 font-semibold flex items-center gap-2.5 transition"
                  >
                    <ExcelDownloadIcon size={18} />
                    <span className="truncate">Export Roster (.xlsx)</span>
                  </button>
                )}

                {canManageCredentials && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowMoreActionsMenu(false);
                      setShowAllCredsExcelModal(true);
                    }}
                    className="group w-full text-start px-3 py-2.5 rounded-xl hover:bg-slate-800 text-cyan-300 font-semibold flex items-center gap-2.5 transition"
                  >
                    <ExcelDownloadIcon size={18} />
                    <span className="truncate">All User IDs &amp; Passwords (.xlsx)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setShowMoreActionsMenu(false);
                    setReportModalType('department-wise');
                    setShowReportModal(true);
                  }}
                  className="w-full text-start px-3 py-2.5 rounded-xl hover:bg-slate-800 text-slate-200 font-semibold flex items-center gap-2.5 transition"
                >
                  <FileSpreadsheet className="w-4 h-4 text-slate-400 shrink-0" />
                  <span className="truncate">Reports (PDF & Excel)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Restore Success Notification */}
      {restoreNotification && (
        <div className="bg-emerald-500/10 border border-emerald-500/40 rounded-2xl p-4 flex items-center justify-between text-emerald-300 animate-in fade-in duration-300">
          <div className="flex items-center space-x-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <p className="text-sm font-bold text-white">Workforce Data Restored Successfully</p>
              <p className="text-xs text-emerald-300/80">{restoreNotification}</p>
            </div>
          </div>
          <button 
            onClick={() => setRestoreNotification(null)}
            className="p-1 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800/50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* SECTION E: Horizontally Scrollable Sub-Tabs with Inline Count Badges */}
      <div className="bg-slate-900/80 p-1.5 rounded-2xl border border-slate-800/90 backdrop-blur-xl responsive-tab-strip gap-1.5 shadow-lg w-full">
        <button
          type="button"
          onClick={() => setActiveTab('directory')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 inline-flex items-center gap-2 shrink-0 whitespace-nowrap min-h-[40px] ${
            activeTab === 'directory'
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <Users className={`w-4 h-4 shrink-0 transition-colors ${activeTab === 'directory' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Workforce Directory</span>
          <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full shrink-0 ${
            activeTab === 'directory'
              ? 'bg-cyan-400 text-slate-950'
              : 'bg-slate-800/80 text-cyan-300 border border-slate-700/60'
          }`}>
            {activeWorkforceEmployees.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('orgChart')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 inline-flex items-center gap-2 shrink-0 whitespace-nowrap min-h-[40px] ${
            activeTab === 'orgChart'
              ? 'bg-gradient-to-r from-indigo-500/25 via-blue-500/15 to-transparent border border-indigo-400/40 text-white font-bold shadow-[0_0_20px_rgba(99,102,241,0.20)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <Network className={`w-4 h-4 shrink-0 transition-colors ${activeTab === 'orgChart' ? 'text-indigo-300' : 'text-slate-400'}`} />
          <span>Organization Chart</span>
          <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full shrink-0 ${
            activeTab === 'orgChart'
              ? 'bg-indigo-400 text-slate-950'
              : 'bg-slate-800/80 text-indigo-300 border border-slate-700/60'
          }`}>
            {employees.filter(e => e.reportingManagerId || employees.some(sub => sub.reportingManagerId === e.id)).length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('roleAssignment')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 inline-flex items-center gap-2 shrink-0 whitespace-nowrap min-h-[40px] ${
            activeTab === 'roleAssignment'
              ? 'bg-gradient-to-r from-purple-500/25 via-indigo-500/15 to-transparent border border-purple-400/40 text-white font-bold shadow-[0_0_20px_rgba(168,85,247,0.20)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <Key className={`w-4 h-4 shrink-0 transition-colors ${activeTab === 'roleAssignment' ? 'text-purple-300' : 'text-slate-400'}`} />
          <span>User Login & Role Assignment</span>
          <span className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full shrink-0 ${
            activeTab === 'roleAssignment'
              ? 'bg-purple-400 text-slate-950'
              : 'bg-slate-800/80 text-purple-300 border border-slate-700/60'
          }`}>
            {employees.filter(e => e.loginEnabled !== false).length}/{employees.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('documentSync')}
          className={`px-3.5 py-2 rounded-xl text-xs transition-all duration-200 inline-flex items-center gap-2 shrink-0 whitespace-nowrap min-h-[40px] ${
            activeTab === 'documentSync'
              ? 'bg-gradient-to-r from-cyan-500/25 via-sky-500/15 to-transparent border border-cyan-400/40 text-white font-bold shadow-[0_0_20px_rgba(6,182,212,0.20)]'
              : 'text-slate-300 hover:text-white hover:bg-slate-800/60 font-medium border border-transparent'
          }`}
        >
          <RefreshCw className={`w-4 h-4 shrink-0 transition-colors ${activeTab === 'documentSync' ? 'text-cyan-300' : 'text-slate-400'}`} />
          <span>Linked Document Expiry Audit</span>
        </button>
      </div>

      {/* TAB 1: WORKFORCE DIRECTORY */}
      {activeTab === 'directory' && (
        <div className="space-y-4">
          
          {/* SECTION F: KPI / Category Cards (auto-fit minmax(160px, 1fr) with wrapping numbers & mobile add button) */}
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Employee Categories ({activeWorkforceEmployees.length})</span>
              </span>
              {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
                <button
                  type="button"
                  onClick={() => setShowAddCatModal(true)}
                  className="bg-slate-800 hover:bg-slate-700 text-amber-400 hover:text-amber-300 px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-700 transition flex items-center justify-center gap-1.5 shadow-sm min-h-[36px] self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Add Category</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-4 xl:grid-cols-4 2xl:grid-cols-6 gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(160px,1fr))]">
              {/* All Workforce Card */}
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                className={`p-3 rounded-2xl border transition-all text-start flex flex-col justify-between bg-slate-900 border-slate-800 cursor-pointer min-h-[84px] ${
                  selectedCategory === 'All' ? 'ring-2 ring-amber-500 shadow-lg scale-[1.01]' : 'hover:border-slate-700 opacity-90 hover:opacity-100'
                }`}
              >
                <div className="flex items-center justify-between w-full gap-1">
                  <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider truncate">Total Employees</span>
                  {selectedCategory === 'All' && <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />}
                </div>
                <div className="flex items-baseline justify-between gap-1 flex-wrap mt-2 w-full">
                  <span className="text-xl font-black text-amber-400 font-mono tabular-nums">{activeWorkforceEmployees.length}</span>
                  <span className="text-[10px] text-slate-400 font-mono shrink-0">100%</span>
                </div>
              </button>

              {/* Dynamic Category Cards */}
              {shownCategories.map((catName) => {
                const count = activeWorkforceEmployees.filter(e => getEmployeeCategory(e) === catName).length;
                const style = getCategoryStyle(catName);
                const isSelected = selectedCategory === catName;
                const pct = activeWorkforceEmployees.length > 0 ? Math.round((count / activeWorkforceEmployees.length) * 100) : 0;
                return (
                  <button
                    key={catName}
                    type="button"
                    onClick={() => setSelectedCategory(catName)}
                    className={`p-3 rounded-2xl border transition-all text-start flex flex-col justify-between cursor-pointer min-h-[84px] ${style.bg} ${
                      isSelected ? 'ring-2 ring-amber-500 shadow-lg scale-[1.01]' : 'hover:border-slate-700 opacity-90 hover:opacity-100'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full gap-1">
                      <span className="text-[10px] font-bold text-slate-200 truncate">{catName}</span>
                      {isSelected && <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />}
                    </div>
                    <div className="flex items-baseline justify-between gap-1 flex-wrap mt-2 w-full">
                      <span className={`text-xl font-black font-mono tabular-nums ${style.text}`}>{count}</span>
                      <span className="text-[10px] text-slate-400 font-mono shrink-0">{pct}%</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* SECTION G: Search and Filters (Full-width Search, Responsive Grid & Mobile Bottom Sheet) */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 sm:p-4 shadow-sm space-y-3">
            
            {/* Row 1: Large High-Contrast Search Bar */}
            <div className="relative w-full">
              <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
                <Search className="w-5 h-5 text-amber-400 shrink-0" />
              </div>
              <input
                type="text"
                placeholder="Search by Name, QID, Emp No, Designation, Department, Nationality..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-slate-950 border-2 border-slate-700/90 rounded-xl pl-11 pr-10 py-2.5 sm:py-3 text-sm sm:text-base font-semibold text-white placeholder-slate-400 focus:outline-none focus:border-amber-400 focus:ring-4 focus:ring-amber-500/20 transition-all shadow-inner min-h-[44px]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-white min-w-[40px] min-h-[44px] justify-center"
                  title="Clear Search"
                  aria-label="Clear Search"
                >
                  <X className="w-5 h-5 p-0.5 rounded-full hover:bg-slate-800" />
                </button>
              )}
            </div>

            {/* Active Search Query Live Status Pill */}
            {searchQuery.trim() && (
              <div className="flex items-center justify-between bg-amber-500/10 border border-amber-500/30 px-3.5 py-1.5 rounded-xl text-xs text-amber-300 gap-2 flex-wrap">
                <div className="flex items-center gap-2 min-w-0">
                  <Search className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span className="truncate">Matching: <strong className="text-white font-mono font-bold">"{searchQuery}"</strong></span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono font-bold text-emerald-400">{filteredEmployees.length} staff found</span>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-amber-400 hover:text-white underline font-semibold text-[11px] cursor-pointer"
                  >
                    Clear Filter
                  </button>
                </div>
              </div>
            )}

            {/* Row 2: Desktop & Tablet Filter Grid (sm:grid) */}
            <div className="hidden sm:grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2 pt-1 text-xs">
              <select
                value={selectedCategory}
                onChange={e => setSelectedCategory(e.target.value)}
                className="bg-slate-950 border border-slate-700 text-amber-300 px-3 py-2 rounded-xl focus:outline-none focus:border-amber-400 text-xs font-semibold min-h-[40px]"
                aria-label="Filter by Category"
              >
                <option value="All">All Categories ({activeWorkforceEmployees.length})</option>
                {shownCategories.map(cat => (
                  <option key={cat} value={cat}>{cat} ({activeWorkforceEmployees.filter(e => getEmployeeCategory(e) === cat).length})</option>
                ))}
              </select>

              <select
                value={selectedDept}
                onChange={e => setSelectedDept(e.target.value)}
                className="bg-slate-950 border border-slate-700 text-cyan-300 px-3 py-2 rounded-xl focus:outline-none focus:border-cyan-400 text-xs font-semibold min-h-[40px]"
                title="Filter employees by Department"
                aria-label="Filter by Department"
              >
                <option value="All">All Departments ({employees.length})</option>
                {allDepartmentOptions.map(deptName => {
                  const count = employees.filter(e => (e.department || '').toLowerCase().includes(deptName.toLowerCase()) || deptName.toLowerCase().includes((e.department || '').toLowerCase())).length;
                  return <option key={deptName} value={deptName}>{deptName} ({count})</option>;
                })}
              </select>

              <select
                value={selectedProject}
                onChange={e => setSelectedProject(e.target.value)}
                className="bg-slate-950 border border-slate-700 text-indigo-300 px-3 py-2 rounded-xl focus:outline-none focus:border-indigo-400 text-xs font-semibold min-h-[40px]"
                title="Filter employees by Project / Site Assignment"
                aria-label="Filter by Project"
              >
                <option value="All">All Projects ({employees.length})</option>
                {allProjectOptions.map(projName => {
                  const pObj = projects.find(p => p.name === projName);
                  return <option key={projName} value={projName}>{pObj ? `${pObj.code} - ${projName}` : projName}</option>;
                })}
              </select>

              <select
                value={selectedStatusFilter}
                onChange={e => setSelectedStatusFilter(e.target.value as any)}
                className="bg-slate-950 border border-slate-700 text-emerald-300 px-3 py-2 rounded-xl focus:outline-none focus:border-amber-400 text-xs font-semibold min-h-[40px]"
                title="Filter employees by Employment Status"
                aria-label="Filter by Status"
              >
                <option value="ActiveWorkforce">Active & On Leave ({activeWorkforceEmployees.length})</option>
                <option value="Active">Active Status Only</option>
                <option value="Probation">On Probation</option>
                <option value="On Leave">On Leave</option>
                <option value="Separated">Separated (Exit Clearance)</option>
                <option value="Inactive">All Inactive</option>
                <option value="All">All Statuses ({employees.length})</option>
              </select>

              <select
                value={selectedContract}
                onChange={e => setSelectedContract(e.target.value)}
                className="bg-slate-950 border border-slate-700 text-slate-200 px-3 py-2 rounded-xl focus:outline-none focus:border-amber-400 text-xs min-h-[40px]"
                aria-label="Filter by Contract Type"
              >
                <option value="All">All Contract Types</option>
                <option value="limited">Limited (Fixed-Term)</option>
                <option value="unlimited">Unlimited (Indefinite)</option>
              </select>
            </div>

            {/* Row 3: Mobile Filter Trigger Button + Secondary Actions Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              
              {/* Mobile Filter Sheet Trigger (<640px) */}
              <div className="flex sm:hidden items-center gap-2 w-full">
                <button
                  type="button"
                  onClick={() => setShowMobileFiltersModal(true)}
                  className={`flex-1 px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 border min-h-[44px] ${
                    isAnyFilterActive
                      ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                      : 'bg-slate-800 text-slate-200 border-slate-700'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>{isAnyFilterActive ? `Filters Active (${activeFiltersCount})` : 'Filters & Categories'}</span>
                </button>

                {isAnyFilterActive && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="p-2.5 rounded-xl bg-slate-800 text-slate-400 hover:text-white border border-slate-700 min-h-[44px] min-w-[44px] flex items-center justify-center"
                    title="Reset All Filters"
                    aria-label="Reset all filters"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>
                )}
              </div>

              {/* Tablet Column Visibility Toggle (768-1279px) */}
              <div className="hidden md:flex 2xl:hidden items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setShowLowPriorityCols(prev => !prev)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 min-h-[38px] ${
                    showLowPriorityCols
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                  }`}
                  title="Toggle visibility of Basic/Gross Wage and QID columns on tablet"
                >
                  <Columns className="w-3.5 h-3.5 shrink-0" />
                  <span>{showLowPriorityCols ? 'Compact Columns' : 'Show Wages & QID'}</span>
                </button>
              </div>

              {/* Secondary Buttons: Employee Reports, ID Badges & QR, + Project/Dept */}
              <div className="flex flex-wrap items-center gap-2 ms-auto w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => {
                    setReportModalType('department-wise');
                    setShowReportModal(true);
                  }}
                  className="bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/40 px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow shrink-0 min-h-[38px]"
                  title="Generate Designation-wise, Department-wise & Master Workforce Reports"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Employee Reports</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIdCardModalEmp(filteredEmployees[0] || employees[0]);
                    setShowIDCardModal(true);
                  }}
                  className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow shrink-0 min-h-[38px]"
                  title="Generate and Print Employee ID Badges (CR80 Smart Cards)"
                >
                  <QrCode className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>ID Badges & QR</span>
                </button>

                {(currentRole === 'Super Admin' || currentRole === 'HR Admin' || currentRole === 'General Manager') && (
                  <button
                    type="button"
                    onClick={() => setShowBulkClientModal(true)}
                    className={`px-3 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow shrink-0 min-h-[38px] cursor-pointer border ${
                      unassignedOutsideCount > 0
                        ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border-amber-500/50'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                    }`}
                    title="Bulk assign Clients / Contractors and Projects from Clients Register to outside-sponsored employees"
                  >
                    <Building2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span>
                      Assign Clients{unassignedOutsideCount > 0 ? ` (${unassignedOutsideCount})` : ''}
                    </span>
                  </button>
                )}

                {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuickModalTab('project');
                      setShowQuickAddModal(true);
                    }}
                    className="bg-purple-600 hover:bg-purple-500 text-white px-3 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1 shadow shrink-0 min-h-[38px]"
                    title="Add new Project or Department to System"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" />
                    <span>+ Project / Dept</span>
                  </button>
                )}
              </div>
            </div>

          </div>

          {activeComplianceFilter && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-amber-200 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="truncate">
                  Payroll Compliance Filter Active:{' '}
                  <strong className="text-white">
                    {activeComplianceFilter === 'missing-bank'
                      ? 'Employees Without Bank Account / IBAN'
                      : activeComplianceFilter === 'missing-qid'
                        ? 'Employees Without Valid QID Number'
                        : activeComplianceFilter === 'expiring-contract'
                          ? 'Employees With Expiring Contracts'
                          : activeComplianceFilter === 'expiring-docs'
                            ? 'Expiring QID / Passport / Gate Pass'
                            : 'All Payroll Compliance Warnings'}
                  </strong>{' '}
                  · {filteredEmployees.length} matching staff
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveComplianceFilter(null);
                  onClearNavigationFilter?.();
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Clear Audit Filter
              </button>
            </div>
          )}

          {/* SECTION H: Data Tables & Mobile Stacked Cards */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden w-full">
            
            {/* Desktop & Tablet Table (>=768px: with Sticky Header & First Sticky Column) */}
            <div className="hidden md:block erp-table-container w-full max-w-full">
              <table className="erp-table text-left text-xs text-slate-300 table-auto w-full">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider erp-sticky-header">
                  <tr>
                    <th className="py-3 px-3.5 whitespace-nowrap erp-sticky-col-first">Emp No</th>
                    <th className="py-3 px-3.5 min-w-[170px]">Employee Name</th>
                    <th className="py-3 px-3 whitespace-nowrap">Category</th>
                    {/* Tablet low-priority QID column */}
                    <th className={`py-3 px-3 whitespace-nowrap ${showLowPriorityCols ? 'table-cell' : 'hidden 2xl:table-cell'}`}>
                      QID Number
                    </th>
                    <th className="py-3 px-3.5 min-w-[140px]">Designation & Dept</th>
                    <th className="py-3 px-3 whitespace-nowrap">Role / Access</th>
                    {/* Tablet low-priority Basic Wage column */}
                    <th className={`py-3 px-3 whitespace-nowrap text-right ${showLowPriorityCols ? 'table-cell' : 'hidden 2xl:table-cell'}`}>
                      Basic Wage
                    </th>
                    {/* Tablet low-priority Gross Wage column */}
                    <th className={`py-3 px-3 whitespace-nowrap text-right ${showLowPriorityCols ? 'table-cell' : 'hidden 2xl:table-cell'}`}>
                      Gross Wage
                    </th>
                    <th className="py-3 px-3.5 text-right whitespace-nowrap">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {paginatedEmployees.map(emp => {
                    const cat = getEmployeeCategory(emp);
                    const catStyle = getCategoryStyle(cat);
                    const heldItems = pageHeldAssetsMap.get(emp.id) || [];
                    const heldVehicles = heldItems.filter(i => i.isVehicle).length;
                    const heldEquip = heldItems.length - heldVehicles;
                    return (
                      <tr key={emp.id} className="hover:bg-slate-800/50 transition">
                        {/* Sticky First Column: Emp No */}
                        <td className="py-2.5 px-3.5 font-mono font-semibold text-amber-400 whitespace-nowrap erp-sticky-col-first">
                          {emp.empNo}
                        </td>
                        <td className="py-2.5 px-3.5 font-bold text-slate-100">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="relative shrink-0">
                              <div className={`w-8 h-8 rounded-xl bg-slate-800 border overflow-hidden flex items-center justify-center font-bold text-xs ${
                                cat === 'Management' ? 'border-purple-500/50 text-purple-300' :
                                cat === 'Staff' ? 'border-blue-500/50 text-blue-300' :
                                'border-amber-500/50 text-amber-300'
                              }`}>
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
                              {emp.photoUrl && (
                                <div className="absolute -bottom-1 -right-1 w-2.5 h-2.5 bg-emerald-500 rounded-full border border-slate-900" title="Photo Linked with ID Card" />
                              )}
                            </div>
                            <div className="flex flex-col min-w-0">
                              <span className="truncate text-xs font-semibold" title={emp.name}>{emp.name}</span>
                              <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-slate-400 font-normal">
                                <span>{emp.nationality}</span>
                                <span>•</span>
                                <span>Joined {emp.doj}</span>
                                {emp.dob && (
                                  <>
                                    <span>•</span>
                                    <span className="inline-flex items-center gap-0.5 text-pink-400/90 font-mono" title={`DOB: ${emp.dob}`}>
                                      <Cake className="w-2.5 h-2.5" />
                                      <span>{emp.dob}</span>
                                    </span>
                                  </>
                                )}
                                {heldItems.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedEmployee(emp);
                                      setProfileSubTab('assets');
                                    }}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 font-semibold text-[9px] transition cursor-pointer"
                                    title={heldItems.map(h => `${h.itemCode}${h.plateNumber ? ` (${h.plateNumber})` : ''} - ${h.itemName}`).join(', ')}
                                  >
                                    {heldVehicles > 0 ? <Truck className="w-2.5 h-2.5 text-cyan-400" /> : <HardDrive className="w-2.5 h-2.5 text-cyan-400" />}
                                    <span>
                                      {heldVehicles > 0 && heldEquip > 0
                                        ? `${heldVehicles} Veh, ${heldEquip} Asset`
                                        : heldVehicles > 0
                                          ? `${heldVehicles} Vehicle${heldVehicles > 1 ? 's' : ''}`
                                          : `${heldEquip} Asset${heldEquip > 1 ? 's' : ''}`}
                                    </span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${catStyle.pill}`}>
                            {cat}
                          </span>
                        </td>
                        <td className={`py-2.5 px-3 font-mono text-slate-300 whitespace-nowrap ${showLowPriorityCols ? 'table-cell' : 'hidden 2xl:table-cell'}`}>
                          {emp.qid || '—'}
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-300">
                          <div className="font-medium text-xs text-slate-200 truncate" title={emp.designation}>{emp.designation}</div>
                          <div className="text-[10px] text-slate-400 truncate" title={emp.department}>{emp.department}</div>
                          {emp.clientName ? (
                            <div
                              className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-[10px] font-semibold text-amber-300 max-w-full truncate"
                              title={`${emp.clientName}${emp.siteName || emp.project ? ` · ${emp.siteName || emp.project}` : ''}`}
                            >
                              <Building2 className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">
                                {emp.clientName}{emp.siteName ? ` · ${emp.siteName}` : ''}
                              </span>
                            </div>
                          ) : isOutsideSponsoredEmployee(emp, company) ? (
                            <div className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.5 rounded bg-rose-500/10 border border-rose-500/25 text-[9px] font-semibold text-rose-300">
                              No Client Assigned
                            </div>
                          ) : null}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (canManageCredentials) {
                                  setAssignLoginEmp(emp);
                                  setShowAssignLoginModal(true);
                                }
                              }}
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border transition ${
                                emp.role === 'Super Admin' ? 'bg-purple-500/20 text-purple-300 border-purple-500/40 hover:bg-purple-500/30' :
                                emp.role === 'Admin' ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 hover:bg-cyan-500/30' :
                                emp.role === 'General Manager' ? 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30' :
                                emp.role === 'HR Admin' ? 'bg-blue-500/20 text-blue-300 border-blue-500/40 hover:bg-blue-500/30' :
                                emp.role === 'Finance/Payroll Officer' ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30' :
                                emp.role === 'Project Manager' ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30' :
                                emp.role === 'Project Engineer' ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40 hover:bg-cyan-500/30' :
                                emp.role === 'Department Manager' ? 'bg-orange-500/20 text-orange-300 border-orange-500/40 hover:bg-orange-500/30' :
                                'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                              }`}
                              title={canManageCredentials ? "Issue Login ID, Password & Access" : emp.role}
                            >
                              {emp.role || 'Employee'}
                            </button>
                            {emp.loginEnabled === false && (
                              <span className="text-[9px] bg-rose-500/20 text-rose-300 border border-rose-500/40 px-1 py-0.2 rounded font-mono font-bold" title="Login Access Suspended">
                                Locked
                              </span>
                            )}
                          </div>
                        </td>
                        <td className={`py-2.5 px-3 font-mono text-slate-200 text-right whitespace-nowrap tabular-nums ${showLowPriorityCols ? 'table-cell' : 'hidden 2xl:table-cell'}`}>
                          {canViewSalary(currentRole, currentUser) ? (
                            <div className="flex flex-col items-end">
                              <span>{`QAR ${emp.basicSalary.toFixed(2)}`}</span>
                              {emp.salaryHourlyRate ? (
                                <span className="text-[10px] text-amber-300">{`QAR ${emp.salaryHourlyRate.toFixed(2)}/hr`}</span>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-slate-500 font-mono text-xs flex items-center justify-end gap-1" title="Salary Confidential - Restricted Access">
                              <Lock className="w-3 h-3 text-slate-500" />
                              <span>••••••</span>
                            </span>
                          )}
                        </td>
                        <td className={`py-2.5 px-3 font-mono font-bold text-emerald-400 text-right whitespace-nowrap tabular-nums ${showLowPriorityCols ? 'table-cell' : 'hidden 2xl:table-cell'}`}>
                          {canViewSalary(currentRole, currentUser) ? (
                            `QAR ${emp.grossSalary.toFixed(2)}`
                          ) : (
                            <span className="text-slate-500 font-mono text-xs flex items-center justify-end gap-1" title="Salary Confidential - Restricted Access">
                              <Lock className="w-3 h-3 text-slate-500" />
                              <span>••••••</span>
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setIdCardModalEmp(emp);
                                setShowIDCardModal(true);
                              }}
                              className="bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 px-2 py-1 rounded-lg font-semibold text-[11px] border border-amber-500/30 transition flex items-center gap-1"
                              title="Generate Smart ID Badge & QR Code"
                            >
                              <QrCode className="w-3 h-3 text-amber-400" />
                              <span className="hidden 2xl:inline">ID Card</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedEmployee(emp);
                                setProfileSubTab('overview');
                              }}
                              className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-2 py-1 rounded-lg font-semibold text-[11px] border border-slate-700/80 transition flex items-center gap-1 cursor-pointer"
                              title="View Full Profile & Audit History"
                            >
                              <Eye className="w-3 h-3" />
                              <span className="hidden 2xl:inline">Profile</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setSelectedEmployee(emp);
                                setProfileSubTab('documents');
                              }}
                              className="bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-1 rounded-lg font-semibold text-[11px] transition flex items-center gap-1 cursor-pointer"
                              title="Upload & Manage Employee Documents"
                            >
                              <FolderOpen className="w-3 h-3 text-emerald-400" />
                              <span className="hidden 2xl:inline">Docs</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setCareerChangeEmp(emp)}
                              className="bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 px-2 py-1 rounded-lg font-semibold text-[11px] transition flex items-center gap-1 cursor-pointer"
                              title="Change Position, Salary, or Department"
                            >
                              <TrendingUp className="w-3 h-3 text-amber-400" />
                              <span className="hidden 2xl:inline">Career</span>
                            </button>

                            {canManageCredentials && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAssignLoginEmp(emp);
                                  setShowAssignLoginModal(true);
                                }}
                                className="bg-purple-600/20 hover:bg-purple-600/30 text-purple-200 border border-purple-500/40 px-2 py-1 rounded-lg font-semibold text-[11px] transition flex items-center gap-1 cursor-pointer"
                                title="Issue Login ID & Password"
                              >
                                <Key className="w-3 h-3 text-purple-400" />
                                <span className="hidden 2xl:inline">Login</span>
                              </button>
                            )}

                            {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
                              <button
                                type="button"
                                onClick={() => setEditingEmployee({ ...emp })}
                                className="bg-slate-800 hover:bg-slate-700 text-blue-300 px-2 py-1 rounded-lg font-semibold text-[11px] border border-slate-700/80 transition flex items-center gap-1"
                                title="Edit Employee Details"
                              >
                                <Edit className="w-3 h-3" />
                                <span className="hidden 2xl:inline">Edit</span>
                              </button>
                            )}

                            {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
                              <button
                                type="button"
                                onClick={() => setDeletingEmpId(emp.id)}
                                className="bg-slate-800 hover:bg-red-900/40 text-red-400 hover:text-red-300 p-1.5 rounded-lg border border-slate-700/80 transition"
                                title="Delete Employee"
                                aria-label="Delete Employee"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Card View (<768px: Zero Horizontal Scroll) */}
            <div className="md:hidden divide-y divide-slate-800/80">
              {paginatedEmployees.map(emp => {
                const cat = getEmployeeCategory(emp);
                const catStyle = getCategoryStyle(cat);
                const isMenuOpen = mobileRowActionEmpId === emp.id;
                const heldItems = pageHeldAssetsMap.get(emp.id) || [];
                return (
                  <div key={emp.id} className="p-3.5 space-y-3 hover:bg-slate-800/30 transition">
                    {/* Card Header: Avatar, Name, Emp No, Category & Action Button */}
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative shrink-0">
                          <div className={`w-10 h-10 rounded-xl bg-slate-800 border overflow-hidden flex items-center justify-center font-bold text-xs ${
                            cat === 'Management' ? 'border-purple-500/50 text-purple-300' :
                            cat === 'Staff' ? 'border-blue-500/50 text-blue-300' :
                            'border-amber-500/50 text-amber-300'
                          }`}>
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
                          {emp.photoUrl && (
                            <div className="absolute -bottom-1 -right-1 w-2.5 h-2.5 bg-emerald-500 rounded-full border border-slate-900" />
                          )}
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-white text-xs sm:text-sm truncate" title={emp.name}>{emp.name}</span>
                            <span className="font-mono text-amber-400 font-bold text-[11px] bg-slate-950 px-1.5 py-0.5 rounded border border-slate-800">
                              #{emp.empNo}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-300 truncate mt-0.5">{emp.designation}</p>
                          <p className="text-[10px] text-slate-400 truncate">{emp.department} • {emp.nationality}</p>
                        </div>
                      </div>

                      {/* Mobile Row Action "⋮" Dropdown Trigger */}
                      <div className="relative shrink-0" ref={isMenuOpen ? mobileRowActionMenuRef : undefined}>
                        <button
                          type="button"
                          onClick={() => setMobileRowActionEmpId(prev => prev === emp.id ? null : emp.id)}
                          className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white border border-slate-700 min-h-[40px] min-w-[40px] flex items-center justify-center"
                          aria-label={`Actions for ${emp.name}`}
                        >
                          <MoreVertical className="w-4 h-4 text-amber-400" />
                        </button>

                        {isMenuOpen && (
                          <div className="absolute right-0 top-full mt-1.5 w-56 bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl z-30 p-2 space-y-1 text-xs animate-in fade-in zoom-in-95 duration-150">
                            <button
                              type="button"
                              onClick={() => {
                                setMobileRowActionEmpId(null);
                                setSelectedEmployee(emp);
                                setProfileSubTab('overview');
                              }}
                              className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-slate-800 text-slate-200 font-semibold flex items-center gap-2"
                            >
                              <Eye className="w-4 h-4 text-cyan-400" />
                              <span>View Profile Record</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setMobileRowActionEmpId(null);
                                setSelectedEmployee(emp);
                                setProfileSubTab('documents');
                              }}
                              className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-slate-800 text-emerald-300 font-semibold flex items-center gap-2"
                            >
                              <FolderOpen className="w-4 h-4 text-emerald-400" />
                              <span>Documents &amp; Files</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setMobileRowActionEmpId(null);
                                setSelectedEmployee(emp);
                                setProfileSubTab('assets');
                              }}
                              className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-slate-800 text-cyan-300 font-semibold flex items-center gap-2"
                            >
                              <Truck className="w-4 h-4 text-cyan-400" />
                              <span>Vehicles &amp; Assets ({heldItems.length})</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setMobileRowActionEmpId(null);
                                setSelectedEmployee(emp);
                                setProfileSubTab('orgChart');
                              }}
                              className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-slate-800 text-indigo-300 font-semibold flex items-center gap-2"
                            >
                              <Network className="w-4 h-4 text-indigo-400" />
                              <span>Org Chart &amp; Manager</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setMobileRowActionEmpId(null);
                                setCareerChangeEmp(emp);
                              }}
                              className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-slate-800 text-amber-300 font-semibold flex items-center gap-2"
                            >
                              <TrendingUp className="w-4 h-4 text-amber-400" />
                              <span>Change Career / Salary</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setMobileRowActionEmpId(null);
                                setIdCardModalEmp(emp);
                                setShowIDCardModal(true);
                              }}
                              className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-slate-800 text-slate-200 font-semibold flex items-center gap-2"
                            >
                              <QrCode className="w-4 h-4 text-amber-400" />
                              <span>ID Card & QR Badge</span>
                            </button>

                            {canManageCredentials && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMobileRowActionEmpId(null);
                                  setAssignLoginEmp(emp);
                                  setShowAssignLoginModal(true);
                                }}
                                className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-slate-800 text-purple-300 font-semibold flex items-center gap-2"
                              >
                                <Key className="w-4 h-4 text-purple-400" />
                                <span>Issue Login &amp; Password</span>
                              </button>
                            )}

                            {(currentRole === 'Super Admin' || currentRole === 'HR Admin' || currentRole === 'Department Manager') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMobileRowActionEmpId(null);
                                  setLetterModalEmp(emp);
                                  setShowLetterModal(true);
                                }}
                                className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-slate-800 text-amber-300 font-semibold flex items-center gap-2"
                              >
                                <FileEdit className="w-4 h-4 text-amber-400" />
                                <span>Issue HR Letter</span>
                              </button>
                            )}

                            {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMobileRowActionEmpId(null);
                                  setEditingEmployee({ ...emp });
                                }}
                                className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-slate-800 text-blue-300 font-semibold flex items-center gap-2"
                              >
                                <Edit className="w-4 h-4 text-blue-400" />
                                <span>Edit Employee</span>
                              </button>
                            )}

                            {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
                              <button
                                type="button"
                                onClick={() => {
                                  setMobileRowActionEmpId(null);
                                  setDeletingEmpId(emp.id);
                                }}
                                className="w-full text-start px-2.5 py-2 rounded-xl hover:bg-rose-950/40 text-rose-400 font-semibold flex items-center gap-2"
                              >
                                <Trash2 className="w-4 h-4 text-rose-400" />
                                <span>Delete Employee</span>
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Card Middle: Badges Row */}
                    <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${catStyle.pill}`}>
                        {cat}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300 border border-slate-700">
                        {emp.role || 'Employee'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono text-slate-400 bg-slate-950 border border-slate-800">
                        QID: {emp.qid || '—'}
                      </span>
                      {emp.clientName && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold text-amber-300 bg-amber-500/10 border border-amber-500/30">
                          {emp.clientName}{emp.siteName ? ` · ${emp.siteName}` : ''}
                        </span>
                      )}
                      {emp.payType && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold text-cyan-300 bg-cyan-500/10 border border-cyan-500/30">
                          {emp.payType}
                        </span>
                      )}
                      {heldItems.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedEmployee(emp);
                            setProfileSubTab('assets');
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                        >
                          <Truck className="w-2.5 h-2.5" />
                          <span>{heldItems.length} Vehicle/Asset</span>
                        </button>
                      )}
                      {emp.loginEnabled === false && (
                        <span className="text-[9px] bg-rose-500/20 text-rose-300 border border-rose-500/40 px-1.5 py-0.5 rounded font-mono font-bold">
                          Locked
                        </span>
                      )}
                    </div>

                    {/* Card Bottom: Wage Info Strip */}
                    <div className="bg-slate-950/80 rounded-xl p-2.5 border border-slate-800/80 flex items-center justify-between gap-2 text-xs">
                      <div>
                        <span className="text-[10px] text-slate-400 block">Basic Wage</span>
                        <span className="font-mono text-slate-200 font-semibold tabular-nums">
                          {canViewSalary(currentRole, currentUser) ? `QAR ${emp.basicSalary.toFixed(2)}` : '••••••'}
                        </span>
                      </div>
                      <div className="text-end">
                        <span className="text-[10px] text-slate-400 block">Gross Wage</span>
                        <span className="font-mono text-emerald-400 font-bold tabular-nums">
                          {canViewSalary(currentRole, currentUser) ? `QAR ${emp.grossSalary.toFixed(2)}` : '••••••'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Empty State */}
            {filteredEmployees.length === 0 && (
              <div className="p-8 sm:p-10 text-center space-y-4">
                <div className="w-16 h-16 bg-slate-800 border border-slate-700 rounded-2xl flex items-center justify-center mx-auto text-amber-400 shadow-inner">
                  <FileSpreadsheet className="w-8 h-8" />
                </div>
                {employees.length === 0 ? (
                  <div className="max-w-md mx-auto space-y-3">
                    <h3 className="text-base font-bold text-white">Workforce Database is Empty</h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      All previous employee records have been cleared. Download the formatted Excel template to prepare your employee list and import it in bulk, or add employees one by one.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => downloadExcelTemplate(company?.name)}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow min-h-[40px]"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>Download Excel Template</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowExcelModal(true)}
                        className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-3.5 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 shadow min-h-[40px]"
                      >
                        <Upload className="w-3.5 h-3.5 shrink-0" />
                        <span>Bulk Import Excel</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="max-w-md mx-auto space-y-2">
                    <h3 className="text-sm font-bold text-white">No Employees Match Filter</h3>
                    <p className="text-xs text-slate-400">
                      Try resetting your search query, department, or category filter to view staff.
                    </p>
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="text-xs text-amber-400 hover:underline font-semibold cursor-pointer"
                    >
                      Reset All Filters
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Pagination Controls Footer (Touch Friendly) */}
            {filteredEmployees.length > 0 && (
              <div className="p-3 sm:p-4 border-t border-slate-800 bg-slate-950/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-slate-400 font-mono text-[11px]">
                  <span>
                    Showing <strong className="text-white font-bold">{Math.min((currentPage - 1) * pageSize + 1, filteredEmployees.length)}</strong> to{' '}
                    <strong className="text-white font-bold">{Math.min(currentPage * pageSize, filteredEmployees.length)}</strong> of{' '}
                    <strong className="text-amber-400 font-bold">{filteredEmployees.length}</strong> employees
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap justify-center sm:justify-end">
                  {/* Page Size Selector */}
                  <div className="flex items-center gap-1.5 text-slate-400">
                    <span className="text-[11px] hidden sm:inline">Per page:</span>
                    <select
                      value={pageSize >= filteredEmployees.length ? 'All' : pageSize}
                      onChange={e => {
                        const val = e.target.value;
                        if (val === 'All') {
                          setPageSize(filteredEmployees.length || 9999);
                        } else {
                          setPageSize(Number(val));
                        }
                        setCurrentPage(1);
                      }}
                      className="bg-slate-900 border border-slate-700 text-slate-200 px-2 py-1.5 rounded-lg text-xs font-mono min-h-[36px]"
                      aria-label="Rows per page"
                    >
                      <option value="10">10</option>
                      <option value="25">25</option>
                      <option value="50">50</option>
                      <option value="100">100</option>
                      <option value="All">All ({filteredEmployees.length})</option>
                    </select>
                  </div>

                  {/* Previous / Next Page Buttons */}
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                      disabled={currentPage <= 1}
                      className="p-2 sm:px-3 sm:py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:hover:bg-slate-800 text-slate-200 border border-slate-700 transition flex items-center gap-1 min-h-[40px] min-w-[40px] justify-center"
                      title="Previous Page"
                      aria-label="Previous Page"
                    >
                      <ChevronLeft className="w-4 h-4 shrink-0" />
                      <span className="hidden sm:inline">Prev</span>
                    </button>

                    <span className="px-2.5 py-1 text-slate-300 font-mono font-semibold text-xs">
                      {currentPage} / {totalPages}
                    </span>

                    <button
                      type="button"
                      onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                      disabled={currentPage >= totalPages}
                      className="p-2 sm:px-3 sm:py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:hover:bg-slate-800 text-slate-200 border border-slate-700 transition flex items-center gap-1 min-h-[40px] min-w-[40px] justify-center"
                      title="Next Page"
                      aria-label="Next Page"
                    >
                      <span className="hidden sm:inline">Next</span>
                      <ChevronRight className="w-4 h-4 shrink-0" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Mobile Filters Bottom Sheet / Modal */}
          {showMobileFiltersModal && (
            <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4">
              <div 
                className="bg-slate-900 border border-slate-700 w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl p-5 space-y-4 shadow-2xl max-h-[85dvh] overflow-y-auto erp-modal-sheet"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-amber-400" />
                    <span className="font-bold text-white text-sm">Filter Workforce Directory</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMobileFiltersModal(false)}
                    className="p-1.5 rounded-xl text-slate-400 hover:text-white"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Employee Category</label>
                    <select
                      value={selectedCategory}
                      onChange={e => setSelectedCategory(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 text-amber-300 p-3 rounded-xl text-xs font-semibold min-h-[44px]"
                    >
                      <option value="All">All Categories ({activeWorkforceEmployees.length})</option>
                      {employeeCategories.map(cat => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Department</label>
                    <select
                      value={selectedDept}
                      onChange={e => setSelectedDept(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 text-cyan-300 p-3 rounded-xl text-xs font-semibold min-h-[44px]"
                    >
                      <option value="All">All Departments ({employees.length})</option>
                      {allDepartmentOptions.map(deptName => (
                        <option key={deptName} value={deptName}>{deptName}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Project Assignment</label>
                    <select
                      value={selectedProject}
                      onChange={e => setSelectedProject(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 text-indigo-300 p-3 rounded-xl text-xs font-semibold min-h-[44px]"
                    >
                      <option value="All">All Projects ({employees.length})</option>
                      {allProjectOptions.map(projName => (
                        <option key={projName} value={projName}>{projName}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Employment Status</label>
                    <select
                      value={selectedStatusFilter}
                      onChange={e => setSelectedStatusFilter(e.target.value as any)}
                      className="w-full bg-slate-950 border border-slate-700 text-emerald-300 p-3 rounded-xl text-xs font-semibold min-h-[44px]"
                    >
                      <option value="ActiveWorkforce">Active & On Leave ({activeWorkforceEmployees.length})</option>
                      <option value="Active">Active Status Only</option>
                      <option value="Probation">On Probation</option>
                      <option value="On Leave">On Leave</option>
                      <option value="Separated">Separated (Exit Clearance)</option>
                      <option value="Inactive">All Inactive</option>
                      <option value="All">All Statuses ({employees.length})</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">Contract Type</label>
                    <select
                      value={selectedContract}
                      onChange={e => setSelectedContract(e.target.value)}
                      className="w-full bg-slate-950 border border-slate-700 text-slate-200 p-3 rounded-xl text-xs min-h-[44px]"
                    >
                      <option value="All">All Contract Types</option>
                      <option value="limited">Limited (Fixed-Term)</option>
                      <option value="unlimited">Unlimited (Indefinite)</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="flex-1 py-3 bg-slate-800 text-slate-300 rounded-xl font-bold min-h-[44px]"
                  >
                    Reset
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMobileFiltersModal(false)}
                    className="flex-1 py-3 bg-amber-500 text-slate-950 rounded-xl font-bold min-h-[44px]"
                  >
                    Apply Filters
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 1B: COMPANY ORGANIZATION CHART */}
      {activeTab === 'orgChart' && (
        <OrganizationChartView
          employees={employees}
          canEdit={canEditEmployeeFiles}
          onAssignManager={(empId, mgrId) => {
            updateEmployee(empId, { reportingManagerId: mgrId });
          }}
          onSelectEmployee={(emp) => {
            setSelectedEmployee(emp);
            setProfileSubTab('orgChart');
          }}
        />
      )}

      {/* TAB 2: SUPER ADMIN USER LOGIN & ROLE ASSIGNMENT CENTER */}
      {activeTab === 'roleAssignment' && (
        <div className="space-y-6">
          {/* Super Admin & HR Admin Banner */}
          <div className="bg-gradient-to-r from-purple-950/80 via-slate-900 to-indigo-950/70 border border-purple-500/40 rounded-2xl p-6 shadow-xl relative overflow-hidden">
            <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
              <div className="flex items-start space-x-4">
                <div className="w-12 h-12 rounded-2xl bg-purple-500/20 border border-purple-400/40 flex items-center justify-center text-purple-300 font-bold text-xl shadow-inner shrink-0">
                  <Key className="w-6 h-6 text-purple-400" />
                </div>
                <div>
                  <div className="flex items-center space-x-2">
                    <h2 className="text-lg font-bold text-white tracking-tight">User Login & Role Assignment Center</h2>
                    <span className="bg-purple-500/20 text-purple-300 border border-purple-500/40 px-2.5 py-0.5 rounded-full text-[11px] font-semibold">
                      Access Governance
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-1 max-w-2xl leading-relaxed">
                    Under Qatar Labour Law compliance and {company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} corporate governance, configure workforce system sign-in capabilities, assign workflow approval roles (Super Admin, GM, HR, Finance, Project Engineers, Dept Managers), and manage individual login credentials.
                  </p>
                </div>
              </div>

              {/* Batch Action Buttons */}
              <div className="flex flex-wrap items-center gap-2">
                {canManageCredentials && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleOpenBatchCredentialModal(selectedBatchIds.length === 0)}
                      className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 text-white text-xs font-bold transition flex items-center space-x-1.5 shadow-md"
                      title="Generate & issue unique Login IDs and Passwords for selected or unissued employees"
                    >
                      <Key className="w-3.5 h-3.5" />
                      <span>
                        {selectedBatchIds.length > 0
                          ? `Batch Issue Selected (${selectedBatchIds.length})`
                          : 'Batch Issue Login IDs & Passwords'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleEnableAllLogins}
                      className="px-3 py-1.5 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 border border-emerald-500/40 text-xs font-bold transition flex items-center space-x-1.5 shadow-sm"
                      title="Grant login access to all active employees"
                    >
                      <Unlock className="w-3.5 h-3.5" />
                      <span>Enable All Active Logins</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleOpenAndRunPass123Reset}
                      className="px-3.5 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/50 text-xs font-bold transition flex items-center space-x-1.5 shadow-sm"
                      title='Reset only users having password "pass123" to firstname@2026 and print list'
                    >
                      <Printer className="w-3.5 h-3.5 text-amber-300" />
                      <span>
                        {pendingPass123Targets.length > 0
                          ? `Reset "pass123" (${pendingPass123Targets.length}) & Print List`
                          : 'Reset "pass123" & Print List'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={handleResetAllPasswordsToDefault}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-bold transition flex items-center space-x-1.5 shadow-sm"
                      title="Reset all user passwords to name-based 12-char password"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Reset All Passwords</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowAllCredsExcelModal(true)}
                      className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-bold transition flex items-center space-x-1.5 shadow-md"
                      title="Open Printable Excel Sheet (.xlsx & A4 Print) for all users' User IDs and Passwords"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Printable Excel Sheet (All Users)</span>
                    </button>

                    <button
                      type="button"
                      onClick={exportLoginCredentialsRoster}
                      className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition flex items-center space-x-1.5 shadow-sm"
                      title="Export roster of employee IDs, usernames, roles, and initial passwords"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Roster (.csv)</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Quick Metrics Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 mt-5 text-[11px] font-mono">
              <div className="bg-slate-900/80 border border-slate-800 px-3 py-2 rounded-xl">
                <span className="text-slate-400 block text-[9px] uppercase font-sans font-semibold">Total Accounts</span>
                <span className="font-bold text-sm text-white">{employees.length}</span>
              </div>
              <div className="bg-emerald-950/40 border border-emerald-500/30 px-3 py-2 rounded-xl text-emerald-200">
                <span className="text-emerald-400 block text-[9px] uppercase font-sans font-semibold">Login Active</span>
                <span className="font-bold text-sm">{employees.filter(e => e.loginEnabled !== false).length}</span>
              </div>
              <div className="bg-rose-950/40 border border-rose-500/30 px-3 py-2 rounded-xl text-rose-200">
                <span className="text-rose-400 block text-[9px] uppercase font-sans font-semibold">Suspended</span>
                <span className="font-bold text-sm">{employees.filter(e => e.loginEnabled === false).length}</span>
              </div>
              <div className="bg-purple-950/40 border border-purple-500/30 px-3 py-2 rounded-xl text-purple-200">
                <span className="text-purple-400 block text-[9px] uppercase font-sans font-semibold">Super Admin</span>
                <span className="font-bold text-sm">{employees.filter(e => e.role === 'Super Admin').length}</span>
              </div>
              <div className="bg-cyan-950/40 border border-cyan-500/30 px-3 py-2 rounded-xl text-cyan-200">
                <span className="text-cyan-400 block text-[9px] uppercase font-sans font-semibold">Admin</span>
                <span className="font-bold text-sm">{employees.filter(e => e.role === 'Admin').length}</span>
              </div>
              <div className="bg-rose-950/40 border border-rose-500/30 px-3 py-2 rounded-xl text-rose-200">
                <span className="text-rose-400 block text-[9px] uppercase font-sans font-semibold">Gen. Manager</span>
                <span className="font-bold text-sm">{employees.filter(e => e.role === 'General Manager').length}</span>
              </div>
              <div className="bg-blue-950/40 border border-blue-500/30 px-3 py-2 rounded-xl text-blue-200">
                <span className="text-blue-400 block text-[9px] uppercase font-sans font-semibold">HR Admin</span>
                <span className="font-bold text-sm">{employees.filter(e => e.role === 'HR Admin').length}</span>
              </div>
              <div className="bg-emerald-950/40 border border-emerald-500/30 px-3 py-2 rounded-xl text-emerald-200">
                <span className="text-emerald-400 block text-[9px] uppercase font-sans font-semibold">Finance/WPS</span>
                <span className="font-bold text-sm">{employees.filter(e => e.role === 'Finance/Payroll Officer').length}</span>
              </div>
              <div className="bg-amber-950/40 border border-amber-500/30 px-3 py-2 rounded-xl text-amber-200">
                <span className="text-amber-400 block text-[9px] uppercase font-sans font-semibold">Projects & Staff</span>
                <span className="font-bold text-sm">{employees.filter(e => e.role === 'Project Manager' || e.role === 'Project Engineer' || e.role === 'Department Manager').length}</span>
              </div>
            </div>

            {roleMessage && (
              <div className="mt-4 p-3 bg-purple-500/20 border border-purple-400/50 rounded-xl text-purple-200 text-xs flex items-center justify-between animate-fade-in">
                <div className="flex items-center space-x-2">
                  <CheckCircle className="w-4 h-4 text-purple-300 shrink-0" />
                  <span className="font-medium">{roleMessage}</span>
                </div>
                <button onClick={() => setRoleMessage(null)} className="text-purple-300 hover:text-white">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Search & Filters Bar */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row items-center justify-between gap-3 text-xs">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Search by staff name, @username, Emp No, QID, designation, or department..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl pl-9 pr-4 py-2 text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-500/50"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
              {/* Role Filter */}
              <select
                value={selectedRoleFilter}
                onChange={e => setSelectedRoleFilter(e.target.value)}
                className="bg-slate-800 border border-slate-700 text-slate-200 px-3 py-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/50 text-xs"
              >
                <option value="All">All Roles (9)</option>
                <option value="Super Admin">Super Admin</option>
                <option value="Admin">Admin</option>
                <option value="General Manager">General Manager</option>
                <option value="HR Admin">HR Admin</option>
                <option value="Finance/Payroll Officer">Finance/Payroll Officer</option>
                <option value="Project Manager">Project Manager</option>
                <option value="Project Engineer">Project Engineer</option>
                <option value="Department Manager">Department Manager</option>
                <option value="Employee">Employee (Self-Service)</option>
              </select>

              {/* Login Access Status Filter */}
              <select
                value={loginAccessFilter}
                onChange={e => setLoginAccessFilter(e.target.value as any)}
                className="bg-slate-800 border border-slate-700 text-slate-200 px-3 py-2 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/50 text-xs"
              >
                <option value="All">All Login Statuses</option>
                <option value="Enabled">Enabled (Permitted)</option>
                <option value="Suspended">Suspended (Locked)</option>
              </select>
            </div>
          </div>

          {/* User Login & Role Assignment Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-3 w-8 text-center">
                      <input
                        type="checkbox"
                        aria-label="Select all visible employees"
                        checked={
                          filteredEmployees.length > 0 &&
                          filteredEmployees
                            .filter(e => selectedRoleFilter === 'All' || e.role === selectedRoleFilter)
                            .every(e => selectedBatchIds.includes(e.id))
                        }
                        onChange={e => {
                          const visibleIds = filteredEmployees
                            .filter(emp => selectedRoleFilter === 'All' || emp.role === selectedRoleFilter)
                            .filter(emp => {
                              if (loginAccessFilter === 'Enabled') return emp.loginEnabled !== false;
                              if (loginAccessFilter === 'Suspended') return emp.loginEnabled === false;
                              return true;
                            })
                            .map(emp => emp.id);
                          if (e.target.checked) {
                            setSelectedBatchIds(Array.from(new Set([...selectedBatchIds, ...visibleIds])));
                          } else {
                            setSelectedBatchIds(prev => prev.filter(id => !visibleIds.includes(id)));
                          }
                        }}
                        className="w-3.5 h-3.5 rounded bg-slate-800 border-slate-600 text-purple-500"
                      />
                    </th>
                    <th className="py-3 px-3">Emp No</th>
                    <th className="py-3 px-4">Employee &amp; Login ID</th>
                    <th className="py-3 px-4">Designation &amp; Department</th>
                    <th className="py-3 px-4">Assigned Role (Approval Workflow)</th>
                    <th className="py-3 px-4 text-center">Login Access</th>
                    <th className="py-3 px-4">Password / Credential Status</th>
                    <th className="py-3 px-4">Last Activity</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredEmployees
                    .filter(e => selectedRoleFilter === 'All' || e.role === selectedRoleFilter)
                    .filter(e => {
                      if (loginAccessFilter === 'Enabled') return e.loginEnabled !== false;
                      if (loginAccessFilter === 'Suspended') return e.loginEnabled === false;
                      return true;
                    })
                    .map(emp => {
                      const isLoginActive = emp.loginEnabled !== false;
                      const isPasswordRevealed = revealedPasswordId === emp.id;
                      const isSelected = selectedBatchIds.includes(emp.id);
                      const isSelfRow = Boolean(currentUser && (currentUser.id === emp.id || currentUser.empNo === emp.empNo));
                      const roleDropdownDisabled = !isSuperAdmin || isSelfRow;
                      const loginHandle = (emp.username || emp.empNo).toLowerCase();

                      return (
                        <tr key={emp.id} className={`hover:bg-slate-800/50 transition ${isSelected ? 'bg-purple-950/20' : ''}`}>
                          <td className="py-3 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={e => {
                                setSelectedBatchIds(prev =>
                                  e.target.checked
                                    ? Array.from(new Set([...prev, emp.id]))
                                    : prev.filter(id => id !== emp.id)
                                );
                              }}
                              aria-label={`Select ${emp.name}`}
                              className="w-3.5 h-3.5 rounded bg-slate-800 border-slate-600 text-purple-500"
                            />
                          </td>

                          {/* Emp No */}
                          <td className="py-3 px-3 font-mono font-bold text-amber-300 whitespace-nowrap">
                            {emp.empNo}
                          </td>

                          {/* Employee & Login Identifiers */}
                          <td className="py-3 px-4">
                            <div className="flex items-center space-x-3">
                              {emp.photoUrl ? (
                                <img
                                  src={emp.photoUrl}
                                  alt={emp.name}
                                  className="w-8 h-8 rounded-lg object-cover border border-purple-500/30 shrink-0"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-lg bg-purple-500/20 text-purple-300 border border-purple-500/30 text-xs font-bold flex items-center justify-center shrink-0">
                                  {emp.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                                </div>
                              )}
                              <div>
                                <p className="font-bold text-slate-100">{emp.name}</p>
                                <div className="flex items-center gap-1.5 text-[10px] text-cyan-300 font-mono">
                                  <span>@{loginHandle}</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(loginHandle);
                                      setRoleMessage(`✓ Copied Login ID "@${loginHandle}" to clipboard.`);
                                    }}
                                    className="text-slate-400 hover:text-cyan-200"
                                    title="Copy Login ID"
                                  >
                                    <Copy className="w-3 h-3" />
                                  </button>
                                  <span className="text-slate-500">• QID: {emp.qid || 'N/A'}</span>
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Designation & Dept */}
                          <td className="py-3 px-4">
                            <p className="text-slate-200 font-medium">{emp.designation}</p>
                            <p className="text-[10px] text-slate-400">{emp.department} {emp.project ? `(${emp.project})` : ''}</p>
                          </td>

                          {/* Assigned Role Dropdown */}
                          <td className="py-3 px-4">
                            <select
                              value={emp.role || 'Employee'}
                              disabled={roleDropdownDisabled}
                              title={roleDropdownDisabled ? (isSelfRow ? 'Self role locked' : 'Only Super Admin can change system roles') : 'Assign system role'}
                              onChange={(e) => {
                                const newRole = e.target.value as UserRole;
                                updateUserRole(emp.id, newRole);
                                setRoleMessage(`✓ Updated system role for "${emp.name}" to "${newRole}".`);
                              }}
                              className="bg-slate-950 border border-purple-500/40 disabled:opacity-60 disabled:cursor-not-allowed text-purple-200 text-xs rounded-xl px-2.5 py-1.5 font-medium focus:outline-none focus:ring-2 focus:ring-purple-400/50 w-full max-w-[210px]"
                            >
                              <option value="Super Admin">Super Admin (Full Access)</option>
                              <option value="Admin">Admin</option>
                              <option value="General Manager">General Manager (Executive)</option>
                              <option value="HR Admin">HR Admin (Records &amp; Leaves)</option>
                              <option value="Finance/Payroll Officer">Finance/Payroll Officer (WPS)</option>
                              <option value="Project Manager">Project Manager (Site Staff)</option>
                              <option value="Project Engineer">Project Engineer (Site Workers)</option>
                              <option value="Department Manager">Department Manager (Team)</option>
                              <option value="Employee">Employee (Self-Service)</option>
                            </select>
                          </td>

                          {/* Login Access Status Toggle */}
                          <td className="py-3 px-4 text-center whitespace-nowrap">
                            <button
                              type="button"
                              disabled={!canManageCredentials}
                              onClick={() => {
                                const newStatus = !isLoginActive;
                                toggleEmployeeLoginAccess(emp.id, newStatus);
                                setRoleMessage(`✓ Set login access for "${emp.name}" to ${newStatus ? 'ENABLED' : 'SUSPENDED'}.`);
                              }}
                              className={`px-3 py-1 rounded-full text-[11px] font-bold border transition flex items-center space-x-1.5 mx-auto disabled:opacity-60 ${
                                isLoginActive 
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30' 
                                  : 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30'
                              }`}
                              title={isLoginActive ? "Click to suspend login access" : "Click to enable login access"}
                            >
                              {isLoginActive ? (
                                <>
                                  <Unlock className="w-3 h-3 text-emerald-400" />
                                  <span>Enabled</span>
                                </>
                              ) : (
                                <>
                                  <Lock className="w-3 h-3 text-rose-400" />
                                  <span>Suspended</span>
                                </>
                              )}
                            </button>
                          </td>

                          {/* Password / PIN Management */}
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="flex flex-col gap-1">
                              <div className="flex items-center space-x-2">
                                <span className="font-mono text-xs bg-slate-950 px-2 py-1 rounded border border-slate-800 text-slate-300">
                                  {isPasswordRevealed ? (emp.loginPassword || (emp.name ? generateEmployeePassword(emp.name, emp.empNo) : DEFAULT_EMPLOYEE_PASSWORD)) : '••••••••'}
                                </span>

                                <button
                                  type="button"
                                  onClick={() => setRevealedPasswordId(isPasswordRevealed ? null : emp.id)}
                                  className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800"
                                  title={isPasswordRevealed ? "Hide password" : "Show password"}
                                >
                                  {isPasswordRevealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                </button>

                                {canManageCredentials && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const nextPass = generateSecureCredentialPassword();
                                      setEmployeePassword(emp.id, nextPass, { mustChangePassword: true });
                                      setRoleMessage(`✓ Issued temporary password "${nextPass}" for "${emp.name}" (@${loginHandle}).`);
                                    }}
                                    className="text-[10px] text-amber-400 hover:text-amber-300 hover:underline font-semibold"
                                    title="Issue fresh secure temporary password"
                                  >
                                    New PIN
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 text-[9px] font-bold">
                                {emp.mustChangePassword ? (
                                  <span className="text-amber-300">Temp • Must Change</span>
                                ) : emp.credentialIssuedAt ? (
                                  <span className="text-emerald-400">Issued {new Date(emp.credentialIssuedAt).toLocaleDateString()}</span>
                                ) : (
                                  <span className="text-slate-500">Default Standard</span>
                                )}
                              </div>
                            </div>
                          </td>

                          {/* Last Activity */}
                          <td className="py-3 px-4 text-[11px] text-slate-400 whitespace-nowrap font-mono">
                            {emp.lastLoginAt ? new Date(emp.lastLoginAt).toLocaleDateString() : 'Never logged in'}
                          </td>

                          {/* Actions */}
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end space-x-1.5">
                              {canManageCredentials && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAssignLoginEmp(emp);
                                    setShowAssignLoginModal(true);
                                  }}
                                  className="bg-purple-600/20 hover:bg-purple-600/30 text-purple-200 border border-purple-500/40 px-2.5 py-1 rounded-lg text-xs font-bold transition flex items-center space-x-1"
                                  title="Issue / Edit Login ID & Password"
                                >
                                  <Key className="w-3 h-3 text-purple-400" />
                                  <span>Issue Login</span>
                                </button>
                              )}

                              {canManageCredentials && emp.email && emp.email.includes('@') && (
                                <button
                                  type="button"
                                  disabled={sendingEmailEmpId === emp.id}
                                  onClick={() => handleEmailInlineCredentials(emp)}
                                  className="bg-cyan-600/20 hover:bg-cyan-600/30 disabled:opacity-50 text-cyan-200 border border-cyan-500/40 p-1.5 rounded-lg text-xs font-bold transition"
                                  title={`Email login credentials to ${emp.email}`}
                                >
                                  {sendingEmailEmpId === emp.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Mail className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}

                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    loginAsEmployee(emp.id);
                                  }}
                                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 px-2 py-1 rounded-lg text-xs font-semibold transition flex items-center space-x-1"
                                  title="Switch session to test this employee's view"
                                >
                                  <LogIn className="w-3 h-3 text-amber-400" />
                                  <span>Login As</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: LINKED DOCUMENT EXPIRY AUDIT */}
      {activeTab === 'documentSync' && (
        <div className="space-y-6">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
            <div className="flex items-center space-x-2 text-emerald-400 text-xs font-semibold uppercase tracking-wider mb-1">
              <RefreshCw className="w-4 h-4" />
              <span>Bi-Directional Directory & Vault Integration</span>
            </div>
            <h2 className="text-lg font-bold text-white tracking-tight">Employee Document Expiry & Automatic Vault Linkage</h2>
            <p className="text-xs text-slate-400 mt-1">
              Any date update made to an employee's QID, Passport, Visa, or Work Permit automatically links to the Document Vault and clears active expiration warnings.
            </p>

            {docSyncMessage && (
              <div className="mt-3 p-3 bg-emerald-500/20 border border-emerald-500/40 rounded-xl text-emerald-200 text-xs flex items-center justify-between">
                <span>{docSyncMessage}</span>
                <button onClick={() => setDocSyncMessage(null)}><X className="w-4 h-4" /></button>
              </div>
            )}
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-300">
                <thead className="bg-slate-950 text-slate-400 uppercase text-[10px] font-bold tracking-wider">
                  <tr>
                    <th className="py-3 px-4">Employee</th>
                    <th className="py-3 px-4">QID Number</th>
                    <th className="py-3 px-4">QID Expiry Date</th>
                    <th className="py-3 px-4">Passport Number</th>
                    <th className="py-3 px-4">Passport Expiry Date</th>
                    <th className="py-3 px-4 text-right">Instant Renewal Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredEmployees.map(emp => {
                    const todayStr = '2026-08-24';
                    const qidExpired = emp.qidExpiry < todayStr;
                    const passExpired = emp.passportExpiry < todayStr;

                    return (
                      <tr key={emp.id} className="hover:bg-slate-800/50 transition">
                        <td className="py-3 px-4">
                          <p className="font-bold text-slate-100">{emp.name}</p>
                          <p className="text-[10px] text-slate-400 font-mono">Emp No: {emp.empNo}</p>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-200">{emp.qid || '—'}</td>
                        <td className="py-3 px-4 font-mono">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                            qidExpired ? 'bg-red-500/20 text-red-300 border border-red-500/30' : 'text-emerald-300'
                          }`}>
                            {emp.qidExpiry || 'Not Set'} {qidExpired ? '(Expired)' : ''}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-200">{emp.passportNo || '—'}</td>
                        <td className="py-3 px-4 font-mono">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                            passExpired ? 'bg-red-500/20 text-red-300 border border-red-500/30' : 'text-slate-300'
                          }`}>
                            {emp.passportExpiry || 'Not Set'} {passExpired ? '(Expired)' : ''}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => {
                              // Quick extend by 1 year
                              const newQidExp = `${parseInt(emp.qidExpiry?.slice(0, 4) || '2026') + 1}${emp.qidExpiry?.slice(4) || '-12-31'}`;
                              const newPassExp = `${parseInt(emp.passportExpiry?.slice(0, 4) || '2028') + 1}${emp.passportExpiry?.slice(4) || '-12-31'}`;
                              updateEmployee(emp.id, { qidExpiry: newQidExp, visaExpiry: newQidExp, passportExpiry: newPassExp });
                              setDocSyncMessage(`✓ Document Expiry renewed for ${emp.name} (QID & Visa: ${newQidExp}, Passport: ${newPassExp})! Real-time synced with Petty Cash Visa Requisitions — employee marked as renewed.`);
                            }}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-3 py-1.5 rounded-xl text-[11px] transition shadow flex items-center space-x-1 ml-auto"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Renew 1 Yr & Sync Requisition</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* FULL EMPLOYEE PROFILE MODAL / DRAWER */}
      {selectedEmployee && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-4xl w-full p-6 space-y-6 shadow-2xl relative my-8">
            <button
              onClick={() => setSelectedEmployee(null)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-white bg-slate-800 rounded-xl"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex flex-col sm:flex-row sm:items-center space-y-3 sm:space-y-0 sm:space-x-4 border-b border-slate-800 pb-4">
              <div className="flex items-center space-x-3">
                <EmployeePhotoUploader
                  currentPhotoUrl={selectedEmployee.photoUrl}
                  employeeName={selectedEmployee.name}
                  category={getEmployeeCategory(selectedEmployee)}
                  size="md"
                  onPhotoChange={(newPhotoUrl) => {
                    const updated = { ...selectedEmployee, photoUrl: newPhotoUrl };
                    setSelectedEmployee(updated);
                    updateEmployee(selectedEmployee.id, { photoUrl: newPhotoUrl });
                  }}
                />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center space-x-2">
                  <h2 className="text-lg font-bold text-white truncate">{selectedEmployee.name}</h2>
                  <span className="bg-amber-500/20 text-amber-300 text-[10px] font-mono px-2 py-0.5 rounded border border-amber-500/30 shrink-0">
                    Emp No: {selectedEmployee.empNo}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-0.5">
                  {selectedEmployee.designation} • {selectedEmployee.department} ({selectedEmployee.project})
                </p>
                <div className="flex flex-wrap items-center gap-2 mt-1.5 text-[11px]">
                  <span className="text-emerald-400 font-medium flex items-center space-x-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Photo Linked with CR80 Security Badge &amp; QR Code</span>
                  </span>
                  <span className="px-2 py-0.5 rounded-lg bg-slate-800/90 border border-slate-700 text-slate-300 font-mono text-[10px]">
                    Created: {formatAuditDateTime(selectedEmployee.createdAt || selectedEmployee.doj).displayDateTime}
                    {selectedEmployee.createdBy ? ` (${selectedEmployee.createdBy})` : ''}
                  </span>
                  {selectedEmployee.updatedAt && (
                    <span className="px-2 py-0.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-300 font-mono text-[10px]">
                      Updated: {formatAuditDateTime(selectedEmployee.updatedAt).displayDateTime}
                      {selectedEmployee.updatedBy ? ` (${selectedEmployee.updatedBy})` : ''}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Birthday Celebration Banner in Employee Profile */}
            {selectedEmployee.dob && isBirthdayToday(selectedEmployee.dob) && (
              <div className="bg-gradient-to-r from-amber-500/20 via-pink-500/20 to-purple-500/20 border border-amber-400/50 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-md animate-pulse">
                <div className="flex items-center space-x-2.5 text-xs font-bold text-amber-300">
                  <span className="text-2xl">🎂</span>
                  <div>
                    <p className="text-white font-extrabold text-sm">Today is {selectedEmployee.name}&apos;s Birthday!</p>
                    <p className="text-[11px] text-amber-200/80">Date of Birth: {selectedEmployee.dob} • Workforce Celebration Active</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBirthdayModalForSelected(true)}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-black bg-gradient-to-r from-amber-500 via-pink-500 to-purple-600 hover:from-amber-400 hover:to-purple-500 text-white transition flex items-center space-x-1.5 shadow-md cursor-pointer"
                >
                  <PartyPopper className="w-4 h-4 text-amber-300" />
                  <span>Launch Birthday Wishes Spectacle</span>
                </button>
              </div>
            )}

            {/* Profile Sub-tabs & Action */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setProfileSubTab('overview')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer ${
                    profileSubTab === 'overview'
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  <span>Profile Overview</span>
                </button>

                <button
                  type="button"
                  onClick={() => setProfileSubTab('documents')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer ${
                    profileSubTab === 'documents'
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300'
                  }`}
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Documents</span>
                  {(() => {
                    const count = documents.filter(d => d.employeeId === selectedEmployee.id || (d.empNo && d.empNo === selectedEmployee.empNo)).length;
                    return count > 0 ? (
                      <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                        profileSubTab === 'documents' ? 'bg-slate-950 text-amber-300' : 'bg-slate-700 text-slate-200'
                      }`}>
                        {count}
                      </span>
                    ) : null;
                  })()}
                </button>

                <button
                  type="button"
                  onClick={() => setProfileSubTab('orgChart')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer ${
                    profileSubTab === 'orgChart'
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300'
                  }`}
                >
                  <Network className="w-3.5 h-3.5" />
                  <span>Org Chart</span>
                  {(() => {
                    const directCount = employees.filter(e => e.reportingManagerId === selectedEmployee.id).length;
                    return directCount > 0 ? (
                      <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                        profileSubTab === 'orgChart' ? 'bg-slate-950 text-amber-300' : 'bg-indigo-600/40 text-indigo-200'
                      }`}>
                        {directCount}
                      </span>
                    ) : null;
                  })()}
                </button>

                <button
                  type="button"
                  onClick={() => setProfileSubTab('assets')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer ${
                    profileSubTab === 'assets'
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300'
                  }`}
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Vehicles &amp; Assets</span>
                  {(selectedEmpHeldAssets.length > 0 || selectedEmpCustodyHistory.length > 0) && (
                    <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                      profileSubTab === 'assets'
                        ? 'bg-slate-950 text-amber-300'
                        : selectedEmpHeldAssets.length > 0
                          ? 'bg-cyan-500/30 text-cyan-200'
                          : 'bg-slate-700 text-slate-200'
                    }`}>
                      {selectedEmpHeldAssets.length > 0 ? `${selectedEmpHeldAssets.length} Active` : selectedEmpCustodyHistory.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setProfileSubTab('history')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer ${
                    profileSubTab === 'history'
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>Career History</span>
                  {(() => {
                    const count = employeeHistory.filter(h => h.employeeId === selectedEmployee.id || h.employeeNumber === selectedEmployee.empNo).length;
                    return count > 0 ? (
                      <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                        profileSubTab === 'history' ? 'bg-slate-950 text-amber-300' : 'bg-slate-700 text-slate-200'
                      }`}>
                        {count}
                      </span>
                    ) : null;
                  })()}
                </button>

                <button
                  type="button"
                  onClick={() => setProfileSubTab('assignmentHistory')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer ${
                    profileSubTab === 'assignmentHistory'
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300'
                  }`}
                >
                  <Building2 className="w-3.5 h-3.5" />
                  <span>Assignment History</span>
                </button>

                <button
                  type="button"
                  onClick={() => setProfileSubTab('changeLog')}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer ${
                    profileSubTab === 'changeLog'
                      ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                      : 'bg-slate-800/80 hover:bg-slate-800 text-slate-300'
                  }`}
                >
                  <History className="w-3.5 h-3.5" />
                  <span>Change Log</span>
                  {(() => {
                    const logCount = employeeChangeLogs.filter(l => l.employeeId === selectedEmployee.id || (l.empNo && l.empNo === selectedEmployee.empNo)).length;
                    return logCount > 0 ? (
                      <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                        profileSubTab === 'changeLog' ? 'bg-slate-950 text-amber-300' : 'bg-slate-700 text-slate-200'
                      }`}>
                        {logCount}
                      </span>
                    ) : null;
                  })()}
                </button>
              </div>

              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setShowBirthdayModalForSelected(true)}
                  className="bg-pink-500/15 hover:bg-pink-500/25 text-pink-300 border border-pink-500/40 px-3 py-1.5 rounded-xl font-bold text-xs transition flex items-center space-x-1.5 cursor-pointer shadow-sm"
                  title="Preview animated birthday celebration with balloons, fireworks, and music"
                >
                  <Cake className="w-3.5 h-3.5 text-pink-400" />
                  <span>Preview Birthday Wishes</span>
                </button>

                <button
                  type="button"
                  onClick={() => setCareerChangeEmp(selectedEmployee)}
                  className="bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 px-3 py-1.5 rounded-xl font-bold text-xs transition flex items-center space-x-1.5 cursor-pointer shadow-sm"
                  title="Change Position, Salary, or Department"
                >
                  <TrendingUp className="w-3.5 h-3.5 text-amber-400" />
                  <span>Change Position / Salary / Dept</span>
                </button>
              </div>
            </div>

            {profileSubTab === 'overview' ? (
              /* Profile Grid Info */
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              
              {/* Personal & Identification */}
              <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 space-y-2">
                <h3 className="font-bold text-amber-400 uppercase text-[11px] border-b border-slate-800 pb-1">
                  Identification & Legal
                </h3>
                <div className="flex justify-between"><span className="text-slate-400">QID Number:</span> <span className="font-mono font-semibold text-slate-200">{selectedEmployee.qid || 'N/A'}</span></div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">QID Expiry:</span>
                  <div className="flex items-center space-x-2">
                    <span className="font-mono text-amber-300 font-bold">{selectedEmployee.qidExpiry}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const newQidExp = `${parseInt(selectedEmployee.qidExpiry?.slice(0, 4) || '2026') + 1}${selectedEmployee.qidExpiry?.slice(4) || '-12-31'}`;
                        const newPassExp = `${parseInt(selectedEmployee.passportExpiry?.slice(0, 4) || '2028') + 1}${selectedEmployee.passportExpiry?.slice(4) || '-12-31'}`;
                        updateEmployee(selectedEmployee.id, { qidExpiry: newQidExp, visaExpiry: newQidExp, passportExpiry: newPassExp });
                        setSelectedEmployee({ ...selectedEmployee, qidExpiry: newQidExp, visaExpiry: newQidExp, passportExpiry: newPassExp });
                        setDocSyncMessage(`✓ Document Expiry renewed for ${selectedEmployee.name} (New QID/Visa Expiry: ${newQidExp})! Real-time synced with Visa Requisitions.`);
                      }}
                      className="text-[10px] bg-emerald-600/90 hover:bg-emerald-500 text-white font-bold px-2 py-0.5 rounded transition shadow flex items-center space-x-1"
                      title="Quick Renew QID & Visa for +1 Year"
                    >
                      <RefreshCw className="w-2.5 h-2.5" />
                      <span>+1 Yr</span>
                    </button>
                  </div>
                </div>
                <div className="flex justify-between"><span className="text-slate-400">Visa Expiry:</span> <span className="font-mono text-amber-300">{selectedEmployee.visaExpiry || selectedEmployee.qidExpiry}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Passport Number:</span> <span className="font-mono text-slate-200">{selectedEmployee.passportNo}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Passport Expiry:</span> <span className="font-mono text-slate-300">{selectedEmployee.passportExpiry}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Nationality:</span> <span className="text-slate-200">{selectedEmployee.nationality}</span></div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400 flex items-center space-x-1">
                    <Cake className="w-3.5 h-3.5 text-pink-400" />
                    <span>Date of Birth:</span>
                  </span> 
                  <span className="font-mono text-slate-200">
                    {selectedEmployee.dob ? (
                      <span className="text-pink-300 font-semibold">{selectedEmployee.dob}</span>
                    ) : (
                      <span className="text-slate-500 italic text-[11px]">Not provided</span>
                    )}
                  </span>
                </div>
                <div className="flex justify-between"><span className="text-slate-400">Visa / Sponsor:</span> <span className="text-slate-300 truncate max-w-[180px]">{selectedEmployee.sponsor}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Email:</span> <span className="text-slate-300 font-mono text-[11px]">{selectedEmployee.email}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Phone:</span> <span className="text-slate-300 font-mono text-[11px]">{selectedEmployee.phone}</span></div>
              </div>

              {/* Employment Contract */}
              <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 space-y-2">
                <h3 className="font-bold text-amber-400 uppercase text-[11px] border-b border-slate-800 pb-1">
                  Qatar Employment Terms
                </h3>
                <div className="flex justify-between items-center">
                  <span className="text-slate-400">Employee Category:</span> 
                  {(() => {
                    const cat = getEmployeeCategory(selectedEmployee);
                    const catStyle = getCategoryStyle(cat);
                    return (
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${catStyle.pill}`}>
                        {cat}
                      </span>
                    );
                  })()}
                </div>
                <div className="flex justify-between"><span className="text-slate-400">Contract Type:</span> <span className="font-mono uppercase text-slate-200">{selectedEmployee.contractType} Contract</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Date of Joining (DOJ):</span> <span className="font-mono text-slate-200">{selectedEmployee.doj}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Probation End Date:</span> <span className="font-mono text-slate-300">{selectedEmployee.probationEndDate}</span></div>
                <div className="flex justify-between"><span className="text-slate-400">Work Location:</span> <span className="text-slate-200">{selectedEmployee.workLocation}</span></div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Status:</span> 
                  <span className={`font-bold ${
                    selectedEmployee.status === 'Separated' 
                      ? 'text-purple-300 bg-purple-950/80 px-2 py-0.5 rounded border border-purple-500/40' 
                      : selectedEmployee.status === 'Active' 
                        ? 'text-emerald-400' 
                        : 'text-amber-400'
                  }`}>
                    {selectedEmployee.status}
                  </span>
                </div>
                <div className="flex justify-between"><span className="text-slate-400">System Role:</span> <span className="text-amber-300 font-semibold">{selectedEmployee.role}</span></div>
              </div>

              {/* Salary Breakdown */}
              <div className="bg-slate-950/60 p-4 rounded-xl border border-slate-800 space-y-2 md:col-span-2">
                <h3 className="font-bold text-emerald-400 uppercase text-[11px] border-b border-slate-800 pb-1 flex justify-between">
                  <span>Wage & WPS Structure ({selectedEmployee.bankName})</span>
                  <span className="font-mono text-slate-300">IBAN: {selectedEmployee.iban}</span>
                </h3>
                {canViewSalary(currentRole, currentUser) ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 pt-1 text-center">
                    <div className="bg-slate-900 p-2 rounded-lg border border-slate-800">
                      <p className="text-[10px] text-slate-400">Basic Wage</p>
                      <p className="font-mono font-bold text-slate-100 text-xs mt-0.5">QAR {(selectedEmployee.basicSalary || 0).toFixed(2)}</p>
                    </div>
                    <div className="bg-slate-900 p-2 rounded-lg border border-slate-800">
                      <p className="text-[10px] text-slate-400">Housing</p>
                      <p className="font-mono font-bold text-slate-100 text-xs mt-0.5">QAR {(selectedEmployee.housingAllowance || 0).toFixed(2)}</p>
                    </div>
                    <div className="bg-slate-900 p-2 rounded-lg border border-slate-800">
                      <p className="text-[10px] text-slate-400">Food</p>
                      <p className="font-mono font-bold text-slate-100 text-xs mt-0.5">QAR {(selectedEmployee.foodAllowance || 0).toFixed(2)}</p>
                    </div>
                    <div className="bg-slate-900 p-2 rounded-lg border border-slate-800">
                      <p className="text-[10px] text-slate-400">Transport</p>
                      <p className="font-mono font-bold text-slate-100 text-xs mt-0.5">QAR {(selectedEmployee.transportAllowance || 0).toFixed(2)}</p>
                    </div>
                    <div className="bg-slate-900 p-2 rounded-lg border border-slate-800">
                      <p className="text-[10px] text-cyan-400">Overtime Allowance</p>
                      <p className="font-mono font-bold text-cyan-200 text-xs mt-0.5">QAR {(selectedEmployee.otAllowance || 0).toFixed(2)}</p>
                    </div>
                    <div className="bg-slate-900 p-2 rounded-lg border border-slate-800">
                      <p className="text-[10px] text-slate-400">Other Allowances</p>
                      <p className="font-mono font-bold text-slate-100 text-xs mt-0.5">QAR {(selectedEmployee.otherAllowance || 0).toFixed(2)}</p>
                    </div>
                    <div className="bg-emerald-950/40 p-2 rounded-lg border border-emerald-500/30 col-span-2 sm:col-span-2 lg:col-span-1">
                      <p className="text-[10px] text-emerald-400 font-bold">Gross Monthly Pay</p>
                      <p className="font-mono font-bold text-emerald-300 text-xs mt-0.5">QAR {(selectedEmployee.grossSalary || 0).toFixed(2)}</p>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 bg-slate-900/80 border border-slate-800 rounded-lg flex items-center space-x-2.5">
                    <Lock className="w-4 h-4 text-amber-400 shrink-0" />
                    <div>
                      <span className="text-xs font-semibold text-slate-200">Wage Details Restricted (Confidential)</span>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Salary and compensation figures are accessible exclusively to Super Admin, General Manager, HR / HR Manager, and Management.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* EOSB Live Calculation */}
              <div className="bg-amber-950/20 p-4 rounded-xl border border-amber-500/30 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-amber-300 text-xs flex items-center space-x-1">
                    <Award className="w-4 h-4 text-amber-400" />
                    <span>Qatar Art. 54 EOSB Gratuity</span>
                  </span>
                  <span className="text-[11px] text-amber-400 font-mono">
                    Service: {calculateEOSBLiability(selectedEmployee).serviceYearsFormatted}
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs pt-1">
                  <span className="text-slate-300">Accrued Gratuity Balance:</span>
                  <span className="text-base font-bold text-amber-300 font-mono">
                    {canViewSalary(currentRole, currentUser) ? (
                      `QAR ${calculateEOSBLiability(selectedEmployee).totalGratuityQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
                    ) : (
                      <span className="text-slate-500 text-xs flex items-center space-x-1">
                        <Lock className="w-3 h-3 inline mr-1" />
                        <span>•••••• (Confidential)</span>
                      </span>
                    )}
                  </span>
                </div>
              </div>

              {/* Accrued Leave Balance (Qatar Labor Law Article 79) */}
              {(() => {
                const leaveCalc = calculateAccruedLeave(selectedEmployee);
                return (
                  <div className="bg-sky-950/20 p-4 rounded-xl border border-sky-500/30 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sky-300 text-xs flex items-center space-x-1">
                        <CheckCircle2 className="w-4 h-4 text-sky-400" />
                        <span>Qatar Art. 79 Accrued Leave</span>
                      </span>
                      <span className="text-[11px] text-sky-400 font-mono">
                        Rate: {leaveCalc.annualEntitlement} days/yr
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-xs pt-1">
                      <span className="text-slate-300">Accrued Leave Balance:</span>
                      <span className="text-base font-bold text-sky-300 font-mono">
                        {leaveCalc.leaveBalance.toFixed(1)} Days <span className="text-[10px] text-slate-400 font-normal">({leaveCalc.totalAccruedDays.toFixed(1)} accrued, {leaveCalc.takenDays} taken)</span>
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* EMPLOYEE FAMILY DETAILS */}
              <div className="bg-slate-950/60 p-4 rounded-xl border border-rose-500/30 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                  <div className="flex items-center space-x-2">
                    <div className="w-6 h-6 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center justify-center">
                      <Heart className="w-3.5 h-3.5 text-rose-400" />
                    </div>
                    <span className="font-bold text-rose-300 text-xs tracking-wide uppercase">
                      Employee Family Details
                    </span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-rose-950/60 border border-rose-500/40 text-rose-200">
                    {selectedEmployee.maritalStatus || 'Single'} • {selectedEmployee.familyDetails?.childrenCount ?? selectedEmployee.dependents ?? 0} Children
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 block text-[11px]">Spouse Name:</span>
                    <span className="font-semibold text-slate-200">
                      {selectedEmployee.familyDetails?.spouseName || 'Not Recorded'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Spouse Contact:</span>
                    <span className="font-mono text-slate-200">
                      {selectedEmployee.familyDetails?.spousePhone || 'N/A'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Children Count & Info:</span>
                    <span className="text-slate-200">
                      {selectedEmployee.familyDetails?.childrenCount 
                        ? `${selectedEmployee.familyDetails.childrenCount} child(ren) — ${selectedEmployee.familyDetails.childrenDetails || 'No details'}`
                        : '0'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Father's Name:</span>
                    <span className="text-slate-200">
                      {selectedEmployee.familyDetails?.fatherName || 'Not Recorded'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Mother's Name:</span>
                    <span className="text-slate-200">
                      {selectedEmployee.familyDetails?.motherName || 'Not Recorded'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Family Emergency Contact:</span>
                    <span className="text-slate-200 font-semibold">
                      {selectedEmployee.familyDetails?.emergencyContactName 
                        ? `${selectedEmployee.familyDetails.emergencyContactName} (${selectedEmployee.familyDetails.emergencyContactRelation || 'Family'})`
                        : (selectedEmployee.emergencyContact?.name 
                            ? `${selectedEmployee.emergencyContact.name} (${selectedEmployee.emergencyContact.relation})` 
                            : 'Not Recorded')}
                    </span>
                    {(selectedEmployee.familyDetails?.emergencyContactPhone || selectedEmployee.emergencyContact?.phone) && (
                      <span className="block font-mono text-[11px] text-rose-400">
                        {selectedEmployee.familyDetails?.emergencyContactPhone || selectedEmployee.emergencyContact?.phone}
                      </span>
                    )}
                  </div>
                </div>

                {selectedEmployee.familyDetails?.familyNotes && (
                  <div className="pt-2 border-t border-slate-800/60 text-[11px] text-slate-400 italic">
                    <span className="font-semibold text-slate-300 not-italic">Notes: </span>
                    {selectedEmployee.familyDetails.familyNotes}
                  </div>
                )}
              </div>

              {/* HOME COUNTRY CONTACT & RESIDENTIAL ADDRESS */}
              <div className="bg-slate-950/60 p-4 rounded-xl border border-teal-500/30 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                  <div className="flex items-center space-x-2">
                    <div className="w-6 h-6 rounded-lg bg-teal-500/20 text-teal-300 border border-teal-500/30 flex items-center justify-center">
                      <Home className="w-3.5 h-3.5 text-teal-400" />
                    </div>
                    <span className="font-bold text-teal-300 text-xs tracking-wide uppercase">
                      Home Country Contact & Permanent Residence
                    </span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-teal-950/60 border border-teal-500/40 text-teal-200">
                    {selectedEmployee.homeCountryContact?.country || selectedEmployee.nationality || 'Not Specified'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                  <div>
                    <span className="text-slate-500 block text-[11px]">Permanent Address:</span>
                    <span className="text-slate-200 leading-relaxed">
                      {selectedEmployee.homeCountryContact?.permanentAddress || 'Not Recorded'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">City / Village / State:</span>
                    <span className="text-slate-200">
                      {[
                        selectedEmployee.homeCountryContact?.cityVillage,
                        selectedEmployee.homeCountryContact?.stateProvince,
                        selectedEmployee.homeCountryContact?.country || selectedEmployee.nationality
                      ].filter(Boolean).join(', ') || 'N/A'}
                    </span>
                    {selectedEmployee.homeCountryContact?.postalCode && (
                      <span className="block font-mono text-[10px] text-slate-400">
                        PIN / ZIP: {selectedEmployee.homeCountryContact.postalCode}
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Home Phone / WhatsApp:</span>
                    <span className="font-mono text-slate-200">
                      {selectedEmployee.homeCountryContact?.homeMobileWhatsApp || selectedEmployee.homeCountryContact?.homePhone || 'N/A'}
                    </span>
                    {selectedEmployee.homeCountryContact?.homePhone && selectedEmployee.homeCountryContact?.homeMobileWhatsApp && (
                      <span className="block font-mono text-[10px] text-slate-400">
                        Landline: {selectedEmployee.homeCountryContact.homePhone}
                      </span>
                    )}
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Primary Contact Person:</span>
                    <span className="text-slate-200 font-semibold">
                      {selectedEmployee.homeCountryContact?.primaryContactPerson 
                        ? `${selectedEmployee.homeCountryContact.primaryContactPerson} (${selectedEmployee.homeCountryContact.relationToEmployee || 'Relative'})`
                        : 'Not Recorded'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Nearest Airport / Station:</span>
                    <span className="text-slate-200">
                      {selectedEmployee.homeCountryContact?.nearestAirportOrStation || 'N/A (Leave travel booking)'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block text-[11px]">Home Citizen ID / Aadhaar:</span>
                    <span className="font-mono text-slate-200 font-semibold">
                      {selectedEmployee.homeCountryContact?.homeCountryIdOrAadhaar || 'N/A'}
                    </span>
                  </div>
                </div>

                {selectedEmployee.homeCountryContact?.contactNotes && (
                  <div className="pt-2 border-t border-slate-800/60 text-[11px] text-slate-400 italic">
                    <span className="font-semibold text-slate-300 not-italic">Notes: </span>
                    {selectedEmployee.homeCountryContact.contactNotes}
                  </div>
                )}
              </div>

              {/* USER LOGIN & SYSTEM ACCESS CARD - VISIBLE TO SUPER ADMIN, ADMIN & HR ADMIN */}
              {canManageCredentials && (
                <div className="bg-slate-950/70 p-4 rounded-xl border border-purple-500/40 space-y-3 shadow-lg">
                  <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                    <div className="flex items-center space-x-2">
                      <div className="w-7 h-7 rounded-lg bg-purple-500/20 text-purple-300 border border-purple-500/40 flex items-center justify-center">
                        <Key className="w-4 h-4 text-purple-400" />
                      </div>
                      <div>
                        <span className="font-bold text-purple-300 text-xs tracking-wide uppercase block">
                          User Login &amp; System Access
                        </span>
                        <span className="text-[10px] text-slate-400">
                          Issue Login ID, password reset, email delivery &amp; credential slip printing
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center space-x-2">
                      <button
                        type="button"
                        onClick={() => {
                          const nextStatus = selectedEmployee.loginEnabled === false;
                          toggleEmployeeLoginAccess(selectedEmployee.id, nextStatus);
                          setSelectedEmployee(prev => prev ? ({ ...prev, loginEnabled: nextStatus }) : null);
                          setInlineLoginMsg(`✓ Login access set to ${nextStatus ? 'ACTIVE' : 'SUSPENDED'}.`);
                          setTimeout(() => setInlineLoginMsg(null), 3000);
                        }}
                        className={`text-[10px] px-2.5 py-1 rounded font-bold border transition cursor-pointer flex items-center space-x-1 ${
                          selectedEmployee.loginEnabled !== false 
                            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30' 
                            : 'bg-rose-500/20 text-rose-300 border-rose-500/40 hover:bg-rose-500/30'
                        }`}
                        title="Click to toggle login authorization"
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${selectedEmployee.loginEnabled !== false ? 'bg-emerald-400 animate-pulse' : 'bg-rose-400'}`} />
                        <span>{selectedEmployee.loginEnabled !== false ? 'Login Active' : 'Login Suspended'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Feedback Notification Banner */}
                  {inlineLoginMsg && (
                    <div className="p-2.5 rounded-lg bg-emerald-950/70 border border-emerald-500/50 text-emerald-300 text-xs font-semibold flex items-center justify-between shadow-sm animate-in fade-in">
                      <div className="flex items-center space-x-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span>{inlineLoginMsg}</span>
                      </div>
                      <button type="button" onClick={() => setInlineLoginMsg(null)} className="text-emerald-400 hover:text-white">
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {!isEditingInlineLogin ? (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs pt-1">
                        <div>
                          <span className="text-slate-500 block text-[11px]">Assigned Role:</span>
                          <span className="font-semibold text-purple-300 text-xs">
                            {selectedEmployee.role || 'Employee'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[11px]">Login User Name:</span>
                          <div className="flex items-center space-x-1.5">
                            <span className="font-mono text-cyan-300 font-bold">
                              @{selectedEmployee.username || selectedEmployee.empNo}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyInline(selectedEmployee.username || selectedEmployee.empNo, 'username')}
                              className="text-slate-500 hover:text-cyan-300 transition"
                              title="Copy username"
                            >
                              {inlineCopiedField === 'username' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            </button>
                          </div>
                          <span className="text-[10px] text-slate-500 font-mono">(Emp ID: {selectedEmployee.empNo})</span>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[11px]">Password / PIN:</span>
                          <div className="flex items-center space-x-1.5 mt-0.5">
                            <span className="font-mono text-emerald-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800 text-xs">
                              {showInlinePassword 
                                ? (selectedEmployee.loginPassword || generateEmployeePassword(selectedEmployee.name, selectedEmployee.empNo)) 
                                : (selectedEmployee.loginPassword ? '••••••••' : DEFAULT_EMPLOYEE_PASSWORD)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowInlinePassword(!showInlinePassword)}
                              className="text-slate-500 hover:text-slate-200 transition"
                              title={showInlinePassword ? "Hide password" : "Show password"}
                            >
                              {showInlinePassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyInline(selectedEmployee.loginPassword || generateEmployeePassword(selectedEmployee.name, selectedEmployee.empNo), 'password')}
                              className="text-slate-500 hover:text-emerald-300 transition"
                              title="Copy password"
                            >
                              {inlineCopiedField === 'password' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            </button>
                          </div>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[11px]">Last Activity:</span>
                          <span className="font-mono text-slate-300 text-[11px]">
                            {selectedEmployee.lastLoginAt ? new Date(selectedEmployee.lastLoginAt).toLocaleDateString() : 'Never logged in'}
                          </span>
                        </div>
                      </div>

                      <div className="pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setIsEditingInlineLogin(true);
                              setInlineUsername(selectedEmployee.username || selectedEmployee.empNo);
                              setInlinePassword(selectedEmployee.loginPassword || generateEmployeePassword(selectedEmployee.name, selectedEmployee.empNo));
                            }}
                            className="px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-200 border border-cyan-500/40 text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer shadow-sm"
                            title="Issue or update login username and password directly"
                          >
                            <FileEdit className="w-3.5 h-3.5 text-cyan-400" />
                            <span>Issue / Edit Credentials</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleQuickResetPassword(generateSecureCredentialPassword())}
                            className="px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/40 text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer shadow-sm"
                            title="Generate & save a secure temporary password"
                          >
                            <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
                            <span>Generate New PIN</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => printCredentialSlips([{
                              name: selectedEmployee.name,
                              empNo: selectedEmployee.empNo,
                              department: selectedEmployee.department,
                              designation: selectedEmployee.designation,
                              role: selectedEmployee.role || 'Employee',
                              username: (selectedEmployee.username || selectedEmployee.empNo).toLowerCase(),
                              password: selectedEmployee.loginPassword || generateEmployeePassword(selectedEmployee.name, selectedEmployee.empNo),
                              mustChangePassword: selectedEmployee.mustChangePassword
                            }])}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer shadow-sm"
                            title="Print official credential slip"
                          >
                            <Printer className="w-3.5 h-3.5 text-amber-400" />
                            <span>Print Slip</span>
                          </button>

                          <button
                            type="button"
                            disabled={sendingEmailEmpId === selectedEmployee.id}
                            onClick={() => handleEmailInlineCredentials(selectedEmployee)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 disabled:opacity-50 text-emerald-200 border border-emerald-500/40 text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer shadow-sm"
                            title={selectedEmployee.email ? `Email login credentials to ${selectedEmployee.email}` : 'No email address on file'}
                          >
                            {sendingEmailEmpId === selectedEmployee.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Mail className="w-3.5 h-3.5" />}
                            <span>Email Credentials</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setAssignLoginEmp(selectedEmployee);
                              setShowAssignLoginModal(true);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 text-purple-200 border border-purple-500/40 text-xs font-bold transition flex items-center space-x-1.5 cursor-pointer shadow-sm"
                            title="Open Full Credential Manager"
                          >
                            <Key className="w-3.5 h-3.5 text-purple-400" />
                            <span>{isSuperAdmin ? 'Manage RBAC & Modules' : 'Credential Manager'}</span>
                          </button>
                        </div>

                        {isSuperAdmin && (
                          <button
                            type="button"
                            onClick={() => {
                              loginAsEmployee(selectedEmployee.id);
                              setSelectedEmployee(null);
                            }}
                            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition flex items-center space-x-1.5 shrink-0 cursor-pointer"
                          >
                            <LogIn className="w-3.5 h-3.5 text-amber-400" />
                            <span>Test Login As User</span>
                          </button>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="p-3 bg-slate-900/90 rounded-xl border border-cyan-500/30 space-y-3 animate-in fade-in">
                      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                        <span className="text-xs font-bold text-cyan-300 flex items-center space-x-1.5">
                          <FileEdit className="w-4 h-4 text-cyan-400" />
                          <span>Direct Edit Credentials for {selectedEmployee.name}</span>
                        </span>
                        <div className="flex items-center space-x-1.5">
                          <button
                            type="button"
                            onClick={() => setInlinePassword(DEFAULT_EMPLOYEE_PASSWORD)}
                            className="px-2 py-0.5 text-[10px] bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 rounded font-bold transition cursor-pointer"
                          >
                            Use Employee2026
                          </button>
                          <button
                            type="button"
                            onClick={handleGenerateRandomPin}
                            className="px-2 py-0.5 text-[10px] bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/40 rounded font-bold transition flex items-center space-x-1 cursor-pointer"
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                            <span>Generate PIN</span>
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <label className="block text-slate-400 mb-1 font-medium">Assigned User Name</label>
                          <div className="relative">
                            <span className="absolute left-2.5 top-2 text-slate-500 font-mono text-xs">@</span>
                            <input
                              type="text"
                              value={inlineUsername}
                              onChange={e => setInlineUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                              placeholder="e.g. nadia, 1003"
                              className="w-full bg-slate-950 border border-slate-700 font-mono text-cyan-300 rounded-lg pl-6 pr-3 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-cyan-500"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-slate-400 mb-1 font-medium">Password / PIN</label>
                          <div className="relative">
                            <input
                              type={showInlinePassword ? 'text' : 'password'}
                              value={inlinePassword}
                              onChange={e => setInlinePassword(e.target.value)}
                              placeholder="Enter new password..."
                              className="w-full bg-slate-950 border border-slate-700 font-mono text-emerald-400 rounded-lg pl-3 pr-8 py-1.5 text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                            />
                            <button
                              type="button"
                              onClick={() => setShowInlinePassword(!showInlinePassword)}
                              className="absolute right-2.5 top-2 text-slate-400 hover:text-white"
                            >
                              {showInlinePassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-end space-x-2 pt-2 border-t border-slate-800">
                        <button
                          type="button"
                          onClick={() => setIsEditingInlineLogin(false)}
                          className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveInlineCredentials}
                          className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white text-xs font-bold shadow flex items-center space-x-1.5 transition cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Save & Commit Credentials</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* ORGANIZATION CHART & REPORTING HIERARCHY CARD */}
              <EmployeeProfileOrgChartCard
                compact
                employee={selectedEmployee}
                employees={employees}
                canEdit={canEditEmployeeFiles}
                onAssignManager={(empId, mgrId) => {
                  updateEmployee(empId, { reportingManagerId: mgrId });
                  setSelectedEmployee(prev => prev && prev.id === empId ? { ...prev, reportingManagerId: mgrId } : prev);
                }}
                onSelectEmployee={(emp) => {
                  setSelectedEmployee(emp);
                  setProfileSubTab('orgChart');
                }}
              />

              {/* ASSIGNED VEHICLES & COMPANY ASSETS SUMMARY CARD (AUTO-LINKED) */}
              <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold text-slate-200 text-xs flex items-center space-x-2">
                    <Truck className="w-4 h-4 text-cyan-400" />
                    <span>Assigned Company Vehicles &amp; Assets (Auto-Linked)</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                      selectedEmpHeldAssets.length > 0
                        ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}>
                      {selectedEmpHeldAssets.length} Active
                    </span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => setProfileSubTab('assets')}
                    className="text-[11px] font-semibold text-cyan-400 hover:text-cyan-300 flex items-center space-x-1 cursor-pointer"
                  >
                    <span>View Custody &amp; History ({selectedEmpCustodyHistory.length})</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {selectedEmpPendingDCF && selectedEmpHeldAssets.length > 0 && (
                  <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-[11px] text-rose-300 flex items-center space-x-2">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>
                      <strong>DCF Clearance Blocker:</strong> Active exit request ({selectedEmpPendingDCF.refNo}) requires returning all {selectedEmpHeldAssets.length} assigned vehicle/asset item(s) before DCF sign-off.
                    </span>
                  </div>
                )}

                {selectedEmpHeldAssets.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    {selectedEmpHeldAssets.map(item => (
                      <div key={item.key} className="bg-slate-900 border border-slate-800 rounded-lg p-3 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 border border-slate-700">
                              {item.itemCode}
                            </span>
                            {item.plateNumber && (
                              <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                                {item.plateNumber}
                              </span>
                            )}
                          </div>
                          <div className="font-semibold text-slate-100 truncate mt-1" title={item.itemName}>
                            {item.itemName}
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Issued: <span className="font-mono text-slate-300">{item.issueDate || '—'}</span>
                            {item.project ? ` • ${item.project}` : ''}
                          </div>
                        </div>
                        {canEditEmployeeFiles && (
                          <button
                            type="button"
                            onClick={() => handleOpenInlineCustodyReturn(item)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 text-emerald-300 hover:text-white border border-emerald-500/30 text-[10px] font-bold shrink-0 transition cursor-pointer"
                          >
                            Return
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400">
                    No unreturned vehicles or company assets currently in custody.{selectedEmpCustodyHistory.length > 0 ? ` ${selectedEmpCustodyHistory.length} historical custody record(s) archived.` : ''}
                  </p>
                )}
              </div>

            </div>
            ) : profileSubTab === 'documents' ? (
              <EmployeeDocumentsTab
                employee={selectedEmployee}
                documents={documents}
                canEdit={canEditEmployeeFiles}
                onEmployeePatched={(patch) => {
                  setSelectedEmployee(prev => prev ? { ...prev, ...patch } : prev);
                }}
              />
            ) : profileSubTab === 'orgChart' ? (
              <EmployeeProfileOrgChartCard
                employee={selectedEmployee}
                employees={employees}
                canEdit={canEditEmployeeFiles}
                onAssignManager={(empId, mgrId) => {
                  updateEmployee(empId, { reportingManagerId: mgrId });
                  setSelectedEmployee(prev => prev && prev.id === empId ? { ...prev, reportingManagerId: mgrId } : prev);
                }}
                onSelectEmployee={(emp) => {
                  setSelectedEmployee(emp);
                  setProfileSubTab('orgChart');
                }}
              />
            ) : profileSubTab === 'assets' ? (
              <div className="space-y-4 text-xs">
                {custodyActionToast && (
                  <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-semibold flex items-center justify-between">
                    <span>{custodyActionToast}</span>
                    <button type="button" onClick={() => setCustodyActionToast(null)} className="text-emerald-200 hover:text-white">
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}

                {selectedEmpPendingDCF && (
                  <div className={`p-3.5 rounded-xl border flex items-start space-x-2.5 ${
                    selectedEmpHeldAssets.length > 0
                      ? 'bg-rose-500/10 border-rose-500/40 text-rose-200'
                      : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                  }`}>
                    {selectedEmpHeldAssets.length > 0 ? (
                      <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-bold">
                        {selectedEmpHeldAssets.length > 0
                          ? `Mandatory DCF Return Pending (${selectedEmpPendingDCF.refNo})`
                          : `DCF Asset Clearance Ready (${selectedEmpPendingDCF.refNo})`}
                      </div>
                      <div className="text-[11px] opacity-90 mt-0.5">
                        {selectedEmpHeldAssets.length > 0
                          ? `All ${selectedEmpHeldAssets.length} active vehicle/asset item(s) below must be returned before Departmental Clearance Form (DCF) Store/Assets sign-off and final separation closure.`
                          : 'All vehicles and company assets have been returned. Store/Assets DCF clearance is unblocked.'}
                      </div>
                    </div>
                  </div>
                )}

                {/* Active Custody Items */}
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold text-slate-100 text-sm flex items-center space-x-2">
                      <Truck className="w-4 h-4 text-cyan-400" />
                      <span>Currently Held Vehicles &amp; Company Assets ({selectedEmpHeldAssets.length})</span>
                    </h4>
                  </div>

                  {selectedEmpHeldAssets.length === 0 ? (
                    <div className="p-5 text-center bg-slate-900/60 border border-slate-800 rounded-xl text-slate-400">
                      No active vehicles or company assets currently assigned to {selectedEmployee.name}.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                            <th className="py-2 px-2.5">Code / Plate</th>
                            <th className="py-2 px-2.5">Vehicle / Asset</th>
                            <th className="py-2 px-2.5">Category</th>
                            <th className="py-2 px-2.5">Issue Date</th>
                            <th className="py-2 px-2.5">Project / Site</th>
                            <th className="py-2 px-2.5">Odometer / Condition</th>
                            <th className="py-2 px-2.5 text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {selectedEmpHeldAssets.map(item => (
                            <tr key={item.key} className="hover:bg-slate-900/60">
                              <td className="py-2.5 px-2.5 font-mono">
                                <div className="font-bold text-amber-300">{item.itemCode}</div>
                                {item.plateNumber && (
                                  <div className="text-[10px] text-cyan-300">{item.plateNumber}</div>
                                )}
                                {item.voucherNumber && (
                                  <div className="text-[10px] text-slate-500">{item.voucherNumber}</div>
                                )}
                              </td>
                              <td className="py-2.5 px-2.5 font-semibold text-slate-100">
                                <div>{item.itemName}</div>
                                {item.serialNumber && (
                                  <div className="text-[10px] font-mono text-slate-400">S/N: {item.serialNumber}</div>
                                )}
                              </td>
                              <td className="py-2.5 px-2.5 text-slate-300">{item.category}</td>
                              <td className="py-2.5 px-2.5 font-mono text-slate-300">{item.issueDate || '—'}</td>
                              <td className="py-2.5 px-2.5 text-slate-300">{item.project || item.storageLocation || '—'}</td>
                              <td className="py-2.5 px-2.5 text-slate-300">
                                <div>{item.condition || 'Good'}</div>
                                {item.odometerOnIssue !== undefined && (
                                  <div className="text-[10px] font-mono text-cyan-300">{item.odometerOnIssue.toLocaleString()} km</div>
                                )}
                              </td>
                              <td className="py-2.5 px-2.5 text-right">
                                {canEditEmployeeFiles ? (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenInlineCustodyReturn(item)}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] inline-flex items-center space-x-1 shadow cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Process Return</span>
                                  </button>
                                ) : (
                                  <span className="text-[10px] text-slate-500">In Custody</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Historical Custody Log */}
                <div className="bg-slate-950/70 border border-slate-800 rounded-xl p-4 space-y-3">
                  <h4 className="font-bold text-slate-100 text-sm flex items-center space-x-2">
                    <History className="w-4 h-4 text-amber-400" />
                    <span>Complete Custody History ({selectedEmpCustodyHistory.length})</span>
                  </h4>

                  {selectedEmpCustodyHistory.length === 0 ? (
                    <div className="p-4 text-center bg-slate-900/50 border border-slate-800 rounded-xl text-slate-500">
                      No past or active vehicle/asset custody records found for {selectedEmployee.name}.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-800 text-[10px] uppercase tracking-wider text-slate-400">
                            <th className="py-2 px-2.5">Status</th>
                            <th className="py-2 px-2.5">Asset / Plate</th>
                            <th className="py-2 px-2.5">Voucher / Project</th>
                            <th className="py-2 px-2.5">Issued → Returned</th>
                            <th className="py-2 px-2.5">Odometer (Out → In)</th>
                            <th className="py-2 px-2.5">Condition &amp; Remarks</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {selectedEmpCustodyHistory.map(hist => (
                            <tr key={hist.id} className="hover:bg-slate-900/50">
                              <td className="py-2.5 px-2.5">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                  hist.status === 'Issued'
                                    ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                }`}>
                                  {hist.status}
                                </span>
                              </td>
                              <td className="py-2.5 px-2.5">
                                <div className="font-semibold text-slate-100">{hist.assetName}</div>
                                <div className="font-mono text-[10px] text-amber-300">
                                  {hist.assetCode}{hist.plateNumber ? ` • ${hist.plateNumber}` : ''}
                                </div>
                              </td>
                              <td className="py-2.5 px-2.5">
                                <div className="font-mono text-[10px] text-slate-300">{hist.voucherNumber || 'Direct Custody'}</div>
                                <div className="text-[10px] text-slate-400">{hist.project || hist.workLocation || '—'}</div>
                              </td>
                              <td className="py-2.5 px-2.5 font-mono text-[11px] text-slate-300">
                                <div>Out: {hist.issueDate || '—'}</div>
                                <div>In: {hist.returnDate || 'Pending'}</div>
                              </td>
                              <td className="py-2.5 px-2.5 font-mono text-[11px] text-slate-300">
                                {hist.odometerOnIssue !== undefined || hist.odometerOnReturn !== undefined
                                  ? `${hist.odometerOnIssue?.toLocaleString() ?? '—'} → ${hist.odometerOnReturn?.toLocaleString() ?? '—'} km`
                                  : '—'}
                              </td>
                              <td className="py-2.5 px-2.5 text-[11px] text-slate-300 max-w-xs">
                                <div>
                                  {hist.conditionOnIssue || '—'}
                                  {hist.conditionOnReturn ? ` → ${hist.conditionOnReturn}` : ''}
                                </div>
                                {(hist.returnNotes || hist.issueNotes) && (
                                  <div className="text-[10px] text-slate-400 truncate" title={hist.returnNotes || hist.issueNotes}>
                                    {hist.returnNotes || hist.issueNotes}
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            ) : profileSubTab === 'assignmentHistory' ? (
              <EmployeeAssignmentHistoryTab
                employee={selectedEmployee}
                onEmployeeUpdated={(updated) => setSelectedEmployee(updated)}
              />
            ) : profileSubTab === 'changeLog' ? (
              <EmployeeChangeLogTab
                employee={selectedEmployee}
                changeLogs={employeeChangeLogs}
                currentRole={currentRole}
              />
            ) : (
              <EmployeeCareerHistoryTab
                employee={selectedEmployee}
                historyRecords={employeeHistory}
                currentRole={currentRole}
                onOpenChangeModal={() => setCareerChangeEmp(selectedEmployee)}
                onApproveRecord={(historyId) => {
                  approveCareerHistoryRecord(historyId, currentUser?.name);
                  const updatedRec = employeeHistory.find(h => h.id === historyId);
                  if (updatedRec && selectedEmployee) {
                    const today = new Date().toISOString().split('T')[0];
                    if (updatedRec.effectiveDate <= today) {
                      setSelectedEmployee(prev => {
                        if (!prev) return prev;
                        const updated = { ...prev };
                        if (updatedRec.newPosition) updated.designation = updatedRec.newPosition;
                        if (updatedRec.newDepartment) updated.department = updatedRec.newDepartment;
                        if (updatedRec.newProject !== undefined) updated.project = updatedRec.newProject;
                        if (updatedRec.newBasicSalary !== undefined) updated.basicSalary = updatedRec.newBasicSalary;
                        if (updatedRec.newAllowances?.housing !== undefined) updated.housingAllowance = updatedRec.newAllowances.housing;
                        if (updatedRec.newAllowances?.transport !== undefined) updated.transportAllowance = updatedRec.newAllowances.transport;
                        if (updatedRec.newAllowances?.food !== undefined) updated.foodAllowance = updatedRec.newAllowances.food;
                        if (updatedRec.newAllowances?.ot !== undefined) updated.otAllowance = updatedRec.newAllowances.ot;
                        if (updatedRec.newAllowances?.other !== undefined) updated.otherAllowance = updatedRec.newAllowances.other;
                        if (updatedRec.newTotalSalary !== undefined) updated.grossSalary = updatedRec.newTotalSalary;
                        return updated;
                      });
                    }
                  }
                }}
                onRejectRecord={(historyId) => {
                  rejectCareerHistoryRecord(historyId, currentUser?.name);
                }}
                onToggleProration={(historyId, prorateMidMonth) => {
                  toggleCareerHistoryProration(historyId, prorateMidMonth);
                }}
              />
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => setCareerChangeEmp(selectedEmployee)}
                  className="bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 transition cursor-pointer shadow"
                  title="Change Position, Salary, or Department"
                >
                  <TrendingUp className="w-4 h-4 text-amber-400" />
                  <span>Change Career</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setIdCardModalEmp(selectedEmployee);
                    setShowIDCardModal(true);
                  }}
                  className="bg-amber-500 hover:bg-amber-400 text-slate-950 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow"
                >
                  <QrCode className="w-4 h-4" />
                  <span>Generate ID Badge & QR</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const payload = buildEmployeeQRPayload(selectedEmployee, company?.name, company?.crNumber);
                    setQrModalPayload(payload);
                    setShowQRModal(true);
                  }}
                  className="bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 px-3 py-2 rounded-xl text-xs font-semibold flex items-center space-x-1.5"
                >
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>QR Validation Token</span>
                </button>

                {canManageCredentials && (
                  <button
                    type="button"
                    onClick={() => {
                      setAssignLoginEmp(selectedEmployee);
                      setShowAssignLoginModal(true);
                    }}
                    className="bg-purple-600 hover:bg-purple-500 text-white px-3.5 py-2 rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow transition"
                    title="Issue Login ID, Password & System Access"
                  >
                    <Key className="w-4 h-4" />
                    <span>Issue Login</span>
                  </button>
                )}

                {(currentRole === 'Super Admin' || currentRole === 'HR Admin') && (
                  <button
                    onClick={() => {
                      setEditingEmployee({ ...selectedEmployee });
                    }}
                    className="bg-blue-600 hover:bg-blue-500 text-white px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center space-x-1.5 shadow"
                  >
                    <Edit className="w-4 h-4" />
                    <span>Edit Profile</span>
                  </button>
                )}
              </div>

              <div className="flex items-center space-x-2 ml-auto">
                <button
                  onClick={() => setSelectedEmployee(null)}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-200 px-4 py-2 rounded-xl text-xs font-semibold"
                >
                  Close Profile
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EDIT EMPLOYEE MODAL */}
      {editingEmployee && createPortal(
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[70] flex items-center justify-center p-2 sm:p-4">
          <form onSubmit={handleEditSubmit} autoComplete="off" className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full p-0 shadow-2xl relative flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] overflow-hidden">
<div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-slate-800 shrink-0 bg-slate-900">
<h2 className="min-w-0 text-base font-bold text-white flex items-center space-x-2">
              <Edit className="w-5 h-5 text-blue-400" />
              <span>Edit Employee Details — {editingEmployee.name} ({editingEmployee.empNo})</span>
            </h2>
<button
              type="button"
              onClick={() => setEditingEmployee(null)}
              className="shrink-0 p-2 text-slate-400 hover:text-white bg-slate-800 rounded-xl"
            >
              <X className="w-5 h-5" />
            </button>
</div>
<div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-5">

            {editError && (
              <div className="bg-red-500/15 border border-red-500/40 rounded-xl p-3 text-xs text-red-200 flex items-center justify-between gap-2">
                <div className="flex items-center space-x-2">
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                  <span>{editError}</span>
                </div>
                <button type="button" onClick={() => setEditError(null)} className="text-red-300 hover:text-white text-[11px] underline">
                  Dismiss
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              
              {/* Photo & ID Card Section */}
              <div className="md:col-span-3 bg-slate-950/70 p-4 rounded-xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center space-x-4">
                  <EmployeePhotoUploader
                    currentPhotoUrl={editingEmployee.photoUrl}
                    employeeName={editingEmployee.name}
                    category={getEmployeeCategory(editingEmployee)}
                    size="md"
                    onPhotoChange={(newUrl) => setEditingEmployee({ ...editingEmployee, photoUrl: newUrl })}
                  />
                  <div>
                    <h4 className="text-xs font-bold text-slate-100 flex items-center space-x-1.5">
                      <Camera className="w-3.5 h-3.5 text-amber-400" />
                      <span>Employee Official Portrait Photo</span>
                    </h4>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Uploaded photo will be automatically synced with the Employee ID Card & Security Verification QR.
                    </p>
                    <p className="text-[10px] text-amber-400/90 font-medium mt-1">
                      Click the photo box above to upload a file, select from presets, or enter a URL.
                    </p>
                  </div>
                </div>
              </div>

              {/* Personal Details Self-Service Lock Control (Admin Only) */}
              <div className={`md:col-span-3 p-3.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                editingEmployee.personalDetailsLocked
                  ? 'bg-emerald-950/30 border-emerald-500/40'
                  : 'bg-slate-950/70 border-slate-800'
              }`}>
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    {editingEmployee.personalDetailsLocked ? (
                      <Lock className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : (
                      <Unlock className="w-4 h-4 text-cyan-400 shrink-0" />
                    )}
                    <span className="text-xs font-bold text-white">
                      Employee Self-Service Personal Details Lock:
                    </span>
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                      editingEmployee.personalDetailsLocked
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                    }`}>
                      {editingEmployee.personalDetailsLocked ? 'SUBMITTED & LOCKED (ADMIN EDIT ONLY)' : 'OPEN FOR EMPLOYEE 1-TIME EDIT'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {editingEmployee.personalDetailsLocked
                      ? `Submitted${editingEmployee.personalDetailsSubmittedAt ? ` on ${new Date(editingEmployee.personalDetailsSubmittedAt).toLocaleString()}` : ''}${editingEmployee.personalDetailsSubmittedBy ? ` by ${editingEmployee.personalDetailsSubmittedBy}` : ''}. Employee cannot re-edit unless Admin unlocks.`
                      : 'Employee can edit and submit personal details (including email) once from their self-service portal.'}
                  </p>
                  {lockActionFeedback && (
                    <p className="text-[11px] text-emerald-300 font-semibold">{lockActionFeedback}</p>
                  )}
                </div>
                {isAdminPersonalEditor && (
                  <button
                    type="button"
                    disabled={lockActionBusy}
                    onClick={async () => {
                      const nextLock = !editingEmployee.personalDetailsLocked;
                      setLockActionBusy(true);
                      setLockActionFeedback(null);
                      const res = await togglePersonalDetailsLock(editingEmployee.id, nextLock);
                      setLockActionBusy(false);
                      setLockActionFeedback(res.message);
                      if (res.success) {
                        setEditingEmployee(prev =>
                          prev
                            ? {
                                ...prev,
                                personalDetailsLocked: nextLock,
                                personalDetailsSubmitted: nextLock,
                              }
                            : prev
                        );
                      }
                    }}
                    className={`px-3 py-2 rounded-lg text-[11px] font-bold shrink-0 flex items-center gap-1.5 transition cursor-pointer ${
                      editingEmployee.personalDetailsLocked
                        ? 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40'
                        : 'bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40'
                    }`}
                  >
                    {lockActionBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : editingEmployee.personalDetailsLocked ? (
                      <Unlock className="w-3.5 h-3.5" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {editingEmployee.personalDetailsLocked
                        ? 'Unlock for Employee Re-Edit'
                        : 'Lock Personal Details'}
                    </span>
                  </button>
                )}
              </div>

              {/* Core Information */}
              <div className="md:col-span-3 font-bold text-amber-400 text-[11px] uppercase border-b border-slate-800 pb-1 mt-1 flex items-center justify-between">
                <span>Personal &amp; Basic Details</span>
                {editingEmployee.personalDetailsLocked && !isAdminPersonalEditor && (
                  <span className="text-[10px] text-rose-400 font-semibold normal-case">
                    Locked after employee submission — only Admin can modify personal fields
                  </span>
                )}
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Full Name</label>
                <input
                  type="text"
                  value={editingEmployee.name || ''}
                  onChange={e => setEditingEmployee({ ...editingEmployee, name: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Employee No (EmpNo)</label>
                <input
                  type="text"
                  value={editingEmployee.empNo || ''}
                  onChange={e => {
                    const nextEmpNo = e.target.value;
                    setEditingEmployee(prev => {
                      if (!prev) return prev;
                      const prevEmpNoClean = (prev.empNo || '').trim().toLowerCase();
                      const prevUsernameClean = (prev.username || '').trim().toLowerCase().replace(/^@/, '');
                      const syncUsername = !prevUsernameClean || prevUsernameClean === prevEmpNoClean;
                      return {
                        ...prev,
                        empNo: nextEmpNo,
                        ...(syncUsername ? { username: nextEmpNo.trim().toLowerCase() } : {})
                      };
                    });
                  }}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Nationality</label>
                <input
                  type="text"
                  disabled={Boolean(editingEmployee.personalDetailsLocked && !isAdminPersonalEditor)}
                  value={editingEmployee.nationality || ''}
                  onChange={e => setEditingEmployee({ ...editingEmployee, nationality: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none disabled:opacity-55"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Email Address</label>
                <input
                  type="email"
                  disabled={Boolean(editingEmployee.personalDetailsLocked && !isAdminPersonalEditor)}
                  value={editingEmployee.email || ''}
                  onChange={e => setEditingEmployee({ ...editingEmployee, email: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none disabled:opacity-55"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Phone Number</label>
                <input
                  type="text"
                  disabled={Boolean(editingEmployee.personalDetailsLocked && !isAdminPersonalEditor)}
                  value={editingEmployee.phone || ''}
                  onChange={e => setEditingEmployee({ ...editingEmployee, phone: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none disabled:opacity-55"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Sponsor Name</label>
                <input
                  type="text"
                  value={editingEmployee.sponsor || ''}
                  onChange={e => setEditingEmployee({ ...editingEmployee, sponsor: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                />
              </div>

              {/* Identification Documents */}
              <div className="md:col-span-3 flex items-center justify-between font-bold text-amber-400 text-[11px] uppercase border-b border-slate-800 pb-1 mt-2">
                <span>Qatar QID & Passport Compliance</span>
                <span className="text-[10px] text-emerald-400 font-mono flex items-center space-x-1">
                  <RefreshCw className="w-3 h-3" />
                  <span>Auto-Synced to Document Vault</span>
                </span>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">QID Number (11 digits)</label>
                <input
                  type="text"
                  value={editingEmployee.qid || ''}
                  onChange={e => setEditingEmployee({ ...editingEmployee, qid: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium flex items-center justify-between">
                  <span>QID Expiry Date</span>
                  <span className="text-[10px] text-emerald-400 font-normal">Real-Time Synced</span>
                </label>
                <input
                  type="date"
                  value={editingEmployee.qidExpiry || ''}
                  onChange={e => {
                    const val = e.target.value;
                    setEditingEmployee({ 
                      ...editingEmployee, 
                      qidExpiry: val,
                      visaExpiry: val
                    });
                  }}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium flex items-center justify-between">
                  <span>Visa Expiry Date</span>
                  <span className="text-[10px] text-emerald-400 font-normal">Auto-Links with QID</span>
                </label>
                <input
                  type="date"
                  value={editingEmployee.visaExpiry ?? editingEmployee.qidExpiry ?? ''}
                  onChange={e => {
                    const val = e.target.value;
                    setEditingEmployee({ 
                      ...editingEmployee, 
                      visaExpiry: val,
                      qidExpiry: val
                    });
                  }}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="md:col-span-3 -mt-1 mb-1">
                <div className="flex items-center space-x-2 text-[11px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 rounded-lg">
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    <strong>Real-Time Link:</strong> Updating QID / Visa Expiry Date indicates the visa has been renewed. The employee will automatically be excluded from the HR Petty Cash Request for Visa / QID Renewal.
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Passport Number</label>
                <input
                  type="text"
                  value={editingEmployee.passportNo || ''}
                  onChange={e => setEditingEmployee({ ...editingEmployee, passportNo: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Passport Expiry Date</label>
                <input
                  type="date"
                  value={editingEmployee.passportExpiry || ''}
                  onChange={e => setEditingEmployee({ ...editingEmployee, passportExpiry: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium flex items-center space-x-1.5">
                  <Cake className="w-3.5 h-3.5 text-pink-400" />
                  <span>Date of Birth (DOB)</span>
                </label>
                <input
                  type="date"
                  value={(editingEmployee.dob || '').toString().slice(0, 10)}
                  onChange={e => setEditingEmployee(prev => prev ? { ...prev, dob: e.target.value } : null)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  title="Employee birth date - links to Dashboard Upcoming Birthdays"
                />
                <span className="text-[10px] text-slate-500 mt-0.5 block">Leave blank if unknown (won't appear in upcoming birthdays)</span>
              </div>

              {/* Job & Designation */}
              <div className="md:col-span-3 font-bold text-amber-400 text-[11px] uppercase border-b border-slate-800 pb-1 mt-2">
                Employment Designation & Terms
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-amber-400 font-bold">Employee Category *</label>
                  <button
                    type="button"
                    onClick={() => setShowAddCatModal(true)}
                    className="text-[10px] text-amber-400 hover:text-amber-300 font-bold flex items-center space-x-1"
                  >
                    <Plus className="w-3 h-3" />
                    <span>+ Add Category</span>
                  </button>
                </div>
                <select
                  value={editingEmployee.category || getEmployeeCategory(editingEmployee)}
                  onChange={e => {
                    if (e.target.value === 'ADD_NEW') {
                      setShowAddCatModal(true);
                    } else {
                      setEditingEmployee({ ...editingEmployee, category: e.target.value });
                    }
                  }}
                  className="w-full bg-slate-800 border border-amber-500/50 rounded-lg px-3 py-2 text-amber-200 font-semibold focus:outline-none"
                >
                  {employeeCategories.map(cat => (
                    <option key={cat} value={cat}>{cat}</option>
                  ))}
                  <option value="ADD_NEW">+ Add New Category...</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">System User Role</label>
                <select
                  value={editingEmployee.role || 'Employee'}
                  onChange={e => setEditingEmployee({ ...editingEmployee, role: e.target.value as UserRole })}
                  className="w-full bg-slate-800 border border-purple-500/50 rounded-lg px-3 py-2 text-purple-200 focus:outline-none"
                >
                  <option value="Super Admin">Super Admin (Full Access)</option>
                  <option value="Admin">Admin</option>
                  <option value="HR Admin">HR Admin</option>
                  <option value="Finance/Payroll Officer">Finance/Payroll Officer</option>
                  <option value="Department Manager">Department Manager</option>
                  <option value="Employee">Employee (Self-Service)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Designation</label>
                <input
                  type="text"
                  list="emp-dir-designations-list"
                  value={editingEmployee.designation || ''}
                  onChange={e => setEditingEmployee({ ...editingEmployee, designation: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-400 font-medium">Project / Department</label>
                  <button
                    type="button"
                    onClick={() => {
                      setQuickModalTab('project');
                      setShowQuickAddModal(true);
                    }}
                    className="text-[10px] text-amber-400 hover:text-amber-300 font-bold flex items-center space-x-0.5"
                  >
                    <Plus className="w-3 h-3" />
                    <span>+ Quick Add</span>
                  </button>
                </div>
                <select
                  value={editingEmployee.project || editingEmployee.department || ''}
                  onChange={e => {
                    const val = e.target.value;
                    const matchedProj = projects.find(p => p.name === val || p.code === val);
                    const matchedDept = departments.find(d => d.name === val || d.code === val);
                    setEditingEmployee({ 
                      ...editingEmployee, 
                      project: matchedProj ? matchedProj.name : val, 
                      department: matchedDept ? matchedDept.name : (matchedProj ? matchedProj.client : val) 
                    });
                  }}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                >
                  <optgroup label="Projects">
                    {projects.map(p => (
                      <option key={p.id} value={p.name}>{p.name} ({p.code})</option>
                    ))}
                  </optgroup>
                  <optgroup label="Departments">
                    {departments.map(d => (
                      <option key={d.id} value={d.name}>{d.name} [{d.code}]</option>
                    ))}
                  </optgroup>
                </select>
                {(() => {
                  const origEditEmp = employees.find(e => e.id === editingEmployee.id);
                  const projOrDeptChanged =
                    String(origEditEmp?.project || '').trim() !== String(editingEmployee.project || '').trim() ||
                    String(origEditEmp?.department || '').trim() !== String(editingEmployee.department || '').trim();
                  return (
                    <div className={`mt-1.5 flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 border ${
                      projOrDeptChanged
                        ? 'bg-cyan-950/40 border-cyan-500/40 text-cyan-200'
                        : 'bg-slate-900/60 border-slate-800 text-slate-400'
                    }`}>
                      <span className="text-[10px] font-medium leading-tight">
                        Project Effective From
                        {projOrDeptChanged && <span className="block text-[9px] text-cyan-300/90">Earlier months stay on prior project</span>}
                      </span>
                      <input
                        type="date"
                        value={editProjectEffectiveDate}
                        onChange={e => setEditProjectEffectiveDate(e.target.value)}
                        className="bg-slate-950 border border-slate-700 rounded px-2 py-0.5 text-[11px] font-mono text-cyan-200 focus:outline-none focus:border-cyan-400 shrink-0"
                      />
                    </div>
                  );
                })()}
              </div>

              <div>
                <label className="block text-indigo-300 mb-1 font-medium flex items-center space-x-1">
                  <Network className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Reporting / Line Manager (Org Chart)</span>
                </label>
                <select
                  value={editingEmployee.reportingManagerId || ''}
                  onChange={e => setEditingEmployee({ ...editingEmployee, reportingManagerId: e.target.value || undefined })}
                  className="w-full bg-slate-800 border border-indigo-500/40 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-400"
                >
                  <option value="">— Unassigned (Top Level) —</option>
                  {employees
                    .filter(m => m.id !== editingEmployee.id && !wouldCreateOrgCycle(employees, editingEmployee.id, m.id))
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map(mgr => (
                      <option key={mgr.id} value={mgr.id}>
                        {mgr.name} (#{mgr.empNo}) — {mgr.designation}
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Contract Type</label>
                <select
                  value={editingEmployee.contractType || 'unlimited'}
                  onChange={e => setEditingEmployee({ ...editingEmployee, contractType: e.target.value as ContractType })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                >
                  <option value="unlimited">Unlimited Contract</option>
                  <option value="limited">Limited Contract</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Date of Joining (DOJ)</label>
                <input
                  type="date"
                  value={editingEmployee.doj || ''}
                  onChange={e => setEditingEmployee({ ...editingEmployee, doj: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Work Location</label>
                <input
                  type="text"
                  value={editingEmployee.workLocation || ''}
                  onChange={e => setEditingEmployee({ ...editingEmployee, workLocation: e.target.value })}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">Employment Status</label>
                <select
                  value={editingEmployee.status || 'Active'}
                  onChange={e => {
                    const st = e.target.value as EmployeeStatus;
                    let finalSt = st;
                    if (st === 'Terminated' || st === 'Resigned') {
                      finalSt = 'Inactive';
                    }
                    setEditingEmployee({ 
                      ...editingEmployee, 
                      status: finalSt,
                      lastWorkingDay: (st === 'Terminated' || st === 'Resigned' || st === 'Inactive' || st === 'Separated' || st === 'On Leave')
                        ? (editingEmployee.lastWorkingDay || getQatarTodayISO())
                        : undefined
                    });
                  }}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                >
                  <option value="Active">Active</option>
                  <option value="Probation">Probation</option>
                  <option value="On Leave">On Leave</option>
                  <option value="Separated">Separated (Exit Clearance Completed)</option>
                  <option value="Terminated">Terminated (Auto-Inactive)</option>
                  <option value="Resigned">Resigned (Auto-Inactive)</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              {(editingEmployee.status === 'Inactive' || editingEmployee.status === 'Terminated' || editingEmployee.status === 'Resigned' || editingEmployee.status === 'Separated' || editingEmployee.status === 'On Leave') && (
                <div>
                  <label className="block text-amber-400 mb-1 font-medium flex items-center space-x-1">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Last Working Day (for Prorated Payroll)</span>
                  </label>
                  <input
                    type="date"
                    value={editingEmployee.lastWorkingDay ?? ''}
                    onChange={e => setEditingEmployee({ ...editingEmployee, lastWorkingDay: e.target.value })}
                    className="w-full bg-slate-800 border border-amber-500/50 rounded-lg px-3 py-2 text-amber-200 font-mono focus:outline-none"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">
                    Payroll calculates up to this date and stops afterwards.
                  </p>
                </div>
              )}

              {/* Salary & WPS Breakdown (Hourly Payment / Monthly Payment) */}
              <WpsCompensationSection
                value={editingEmployee}
                onChange={(patch) => setEditingEmployee(prev => (prev ? { ...prev, ...patch } : prev))}
                canViewSalaryFields={canViewSalary(currentRole, currentUser)}
                mode="edit"
                salaryEffectiveDate={editSalaryEffectiveDate}
                onSalaryEffectiveDateChange={setEditSalaryEffectiveDate}
                fieldPrefix="edit_emp"
              />

              <div className="md:col-span-3">
                <EmployeeBillingAssignmentFields
                  value={editingEmployee}
                  onChange={(patch) => setEditingEmployee(prev => (prev ? { ...prev, ...patch } : prev))}
                  canViewSalaryFields={canViewSalary(currentRole, currentUser)}
                  hidePayTypeFields
                />
              </div>

              {/* ========================================================================= */}
              {/* SECTION: FAMILY DETAILS                                                   */}
              {/* ========================================================================= */}
              <div className="md:col-span-3 pt-4 border-t border-slate-800">
                <div className="flex items-center space-x-2 mb-3">
                  <div className="w-7 h-7 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center justify-center">
                    <Heart className="w-4 h-4 text-rose-400" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-rose-200">Employee Family Details</h4>
                    <p className="text-[11px] text-slate-400">Record spouse, children, parents, and primary family emergency contact</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 bg-slate-950/40 p-3 rounded-xl border border-slate-800">
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Spouse Name</label>
                    <input
                      type="text"
                      value={editingEmployee.familyDetails?.spouseName ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        familyDetails: {
                          ...(editingEmployee.familyDetails || {}),
                          spouseName: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Spouse Phone Number</label>
                    <input
                      type="text"
                      value={editingEmployee.familyDetails?.spousePhone ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        familyDetails: {
                          ...(editingEmployee.familyDetails || {}),
                          spousePhone: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Children Count</label>
                    <input
                      type="number"
                      min="0"
                      value={editingEmployee.familyDetails?.childrenCount ?? editingEmployee.dependents ?? ''}
                      onChange={e => {
                        const raw = e.target.value;
                        const cnt = raw === '' ? undefined : Math.max(0, parseInt(raw, 10) || 0);
                        setEditingEmployee({
                          ...editingEmployee,
                          dependents: cnt as unknown as number,
                          familyDetails: {
                            ...(editingEmployee.familyDetails || {}),
                            childrenCount: cnt
                          }
                        });
                      }}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Children Names & Ages</label>
                    <input
                      type="text"
                      value={editingEmployee.familyDetails?.childrenDetails ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        familyDetails: {
                          ...(editingEmployee.familyDetails || {}),
                          childrenDetails: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Father's Name</label>
                    <input
                      type="text"
                      value={editingEmployee.familyDetails?.fatherName ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        familyDetails: {
                          ...(editingEmployee.familyDetails || {}),
                          fatherName: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Mother's Name</label>
                    <input
                      type="text"
                      value={editingEmployee.familyDetails?.motherName ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        familyDetails: {
                          ...(editingEmployee.familyDetails || {}),
                          motherName: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Family Emergency Contact Person</label>
                    <input
                      type="text"
                      value={editingEmployee.familyDetails?.emergencyContactName ?? editingEmployee.emergencyContact?.name ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        familyDetails: {
                          ...(editingEmployee.familyDetails || {}),
                          emergencyContactName: e.target.value
                        },
                        emergencyContact: {
                          ...(editingEmployee.emergencyContact || { phone: '', relation: 'Family' }),
                          name: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Emergency Relation</label>
                    <input
                      type="text"
                      value={editingEmployee.familyDetails?.emergencyContactRelation ?? editingEmployee.emergencyContact?.relation ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        familyDetails: {
                          ...(editingEmployee.familyDetails || {}),
                          emergencyContactRelation: e.target.value
                        },
                        emergencyContact: {
                          ...(editingEmployee.emergencyContact || { name: '', phone: '' }),
                          relation: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Emergency Phone</label>
                    <input
                      type="text"
                      value={editingEmployee.familyDetails?.emergencyContactPhone ?? editingEmployee.emergencyContact?.phone ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        familyDetails: {
                          ...(editingEmployee.familyDetails || {}),
                          emergencyContactPhone: e.target.value
                        },
                        emergencyContact: {
                          ...(editingEmployee.emergencyContact || { name: '', relation: 'Family' }),
                          phone: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Family / Personal Notes</label>
                    <input
                      type="text"
                      value={editingEmployee.familyDetails?.familyNotes ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        familyDetails: {
                          ...(editingEmployee.familyDetails || {}),
                          familyNotes: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* ========================================================================= */}
              {/* SECTION: HOME COUNTRY CONTACT & RESIDENCE                                 */}
              {/* ========================================================================= */}
              <div className="md:col-span-3 pt-4 border-t border-slate-800">
                <div className="flex items-center space-x-2 mb-3">
                  <div className="w-7 h-7 rounded-lg bg-teal-500/20 text-teal-300 border border-teal-500/30 flex items-center justify-center">
                    <Home className="w-4 h-4 text-teal-400" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-teal-200">Home Country Contact Details</h4>
                    <p className="text-[11px] text-slate-400">Permanent residence, home phone, primary contact person & nearest airport</p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 bg-slate-950/40 p-3 rounded-xl border border-slate-800">
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Home Country</label>
                    <input
                      type="text"
                      value={editingEmployee.homeCountryContact?.country ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        homeCountryContact: {
                          ...(editingEmployee.homeCountryContact || {}),
                          country: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">State / Province</label>
                    <input
                      type="text"
                      value={editingEmployee.homeCountryContact?.stateProvince ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        homeCountryContact: {
                          ...(editingEmployee.homeCountryContact || {}),
                          stateProvince: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">City / Village / District</label>
                    <input
                      type="text"
                      value={editingEmployee.homeCountryContact?.cityVillage ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        homeCountryContact: {
                          ...(editingEmployee.homeCountryContact || {}),
                          cityVillage: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Permanent Residential Address</label>
                    <input
                      type="text"
                      value={editingEmployee.homeCountryContact?.permanentAddress ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        homeCountryContact: {
                          ...(editingEmployee.homeCountryContact || {}),
                          permanentAddress: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Postal Code / PIN / ZIP</label>
                    <input
                      type="text"
                      value={editingEmployee.homeCountryContact?.postalCode ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        homeCountryContact: {
                          ...(editingEmployee.homeCountryContact || {}),
                          postalCode: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Home Mobile / WhatsApp</label>
                    <input
                      type="text"
                      value={editingEmployee.homeCountryContact?.homeMobileWhatsApp ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        homeCountryContact: {
                          ...(editingEmployee.homeCountryContact || {}),
                          homeMobileWhatsApp: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Home Landline Phone</label>
                    <input
                      type="text"
                      value={editingEmployee.homeCountryContact?.homePhone ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        homeCountryContact: {
                          ...(editingEmployee.homeCountryContact || {}),
                          homePhone: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Primary Contact Person in Home Country</label>
                    <input
                      type="text"
                      value={editingEmployee.homeCountryContact?.primaryContactPerson ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        homeCountryContact: {
                          ...(editingEmployee.homeCountryContact || {}),
                          primaryContactPerson: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Relation to Employee</label>
                    <input
                      type="text"
                      value={editingEmployee.homeCountryContact?.relationToEmployee ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        homeCountryContact: {
                          ...(editingEmployee.homeCountryContact || {}),
                          relationToEmployee: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Nearest Airport / Station (Flight Booking)</label>
                    <input
                      type="text"
                      value={editingEmployee.homeCountryContact?.nearestAirportOrStation ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        homeCountryContact: {
                          ...(editingEmployee.homeCountryContact || {}),
                          nearestAirportOrStation: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Home National ID / Aadhaar / Citizen Card</label>
                    <input
                      type="text"
                      value={editingEmployee.homeCountryContact?.homeCountryIdOrAadhaar ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        homeCountryContact: {
                          ...(editingEmployee.homeCountryContact || {}),
                          homeCountryIdOrAadhaar: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-3">
                    <label className="block text-slate-400 mb-1 font-medium text-xs">Home Country Contact Notes</label>
                    <input
                      type="text"
                      value={editingEmployee.homeCountryContact?.contactNotes ?? ''}
                      onChange={e => setEditingEmployee({
                        ...editingEmployee,
                        homeCountryContact: {
                          ...(editingEmployee.homeCountryContact || {}),
                          contactNotes: e.target.value
                        }
                      })}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* USER LOGIN & SYSTEM ROLE ASSIGNMENT (EDIT MODAL) */}
              <div className="bg-slate-950/70 p-4 rounded-xl border border-purple-500/30 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                  <div className="flex items-center space-x-2">
                    <Key className="w-4 h-4 text-purple-400" />
                    <span className="font-bold text-purple-300 text-xs uppercase tracking-wider">
                      User Login, Mail ID &amp; System Role Assignment
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Emp No: {editingEmployee.empNo}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">
                      Assigned System Role {!isSuperAdmin && <span className="text-[10px] text-amber-400">(Super Admin Only)</span>}
                    </label>
                    <select
                      value={editingEmployee.role || 'Employee'}
                      disabled={!isSuperAdmin || (currentUser?.id === editingEmployee.id || currentUser?.empNo === editingEmployee.empNo)}
                      onChange={e => setEditingEmployee({ ...editingEmployee, role: e.target.value as UserRole })}
                      className="w-full bg-slate-800 border border-purple-500/40 disabled:opacity-60 disabled:cursor-not-allowed text-purple-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-purple-400/50"
                    >
                      <option value="Super Admin">Super Admin (Full Access)</option>
                      <option value="Admin">Admin</option>
                      <option value="General Manager">General Manager (Executive)</option>
                      <option value="HR Admin">HR Admin (Records &amp; Leaves)</option>
                      <option value="Finance/Payroll Officer">Finance/Payroll Officer (WPS)</option>
                      <option value="Project Manager">Project Manager (Site Staff)</option>
                      <option value="Project Engineer">Project Engineer (Site Workers)</option>
                      <option value="Department Manager">Department Manager (Team)</option>
                      <option value="Employee">Employee (Self-Service)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Mail ID (Portal Email)</label>
                    <input
                      type="email"
                      value={editingEmployee.email || ''}
                      onChange={e => setEditingEmployee({ ...editingEmployee, email: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 font-mono text-slate-100 rounded-lg px-3 py-2 text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Login Access Permitted</label>
                    <div className="flex items-center space-x-3 mt-1.5">
                      <label className="flex items-center space-x-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editingEmployee.loginEnabled !== false}
                          onChange={e => setEditingEmployee({ ...editingEmployee, loginEnabled: e.target.checked })}
                          className="w-4 h-4 rounded text-purple-600 focus:ring-purple-500 bg-slate-800 border-slate-700"
                        />
                        <span className={`text-xs font-bold ${editingEmployee.loginEnabled !== false ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {editingEmployee.loginEnabled !== false ? 'Access Active' : 'Access Locked'}
                        </span>
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Assigned User Name</label>
                    <input
                      type="text"
                      value={editingEmployee.username !== undefined ? editingEmployee.username : (editingEmployee.empNo || '')}
                      onChange={e => setEditingEmployee({ ...editingEmployee, username: e.target.value.toLowerCase().replace(/\s+/g, '') })}
                      className="w-full bg-slate-800 border border-slate-700 font-mono text-cyan-300 rounded-lg px-3 py-2 text-xs focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-slate-400 font-medium">Password / PIN</label>
                      <button
                        type="button"
                        onClick={() => setEditingEmployee({ ...editingEmployee, loginPassword: generateSecureCredentialPassword() })}
                        className="text-[10px] text-purple-300 hover:text-purple-200 font-semibold"
                      >
                        Generate Strong Password
                      </button>
                    </div>
                    <input
                      type="text"
                      value={editingEmployee.loginPassword !== undefined ? editingEmployee.loginPassword : generateEmployeePassword(editingEmployee.name, editingEmployee.empNo)}
                      onChange={e => setEditingEmployee({ ...editingEmployee, loginPassword: e.target.value })}
                      className="w-full bg-slate-800 border border-slate-700 font-mono text-emerald-400 rounded-lg px-3 py-2 text-xs focus:outline-none"
                    />
                  </div>
                </div>
              </div>

            </div>

            </div>
<div className="shrink-0 px-5 py-3 border-t border-slate-800 bg-slate-900"><div className="flex justify-end space-x-2">
              <button
                type="button"
                onClick={() => setEditingEmployee(null)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="bg-blue-600 hover:bg-blue-500 text-white font-bold px-5 py-2 rounded-xl text-xs shadow flex items-center space-x-1.5"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Save Changes</span>
              </button>
            </div>
          </div>
</form>
        </div>
      , document.body)}

      {/* DELETE CONFIRMATION MODAL */}
      {deletingEmpId && (
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl relative">
            <h3 className="text-base font-bold text-white flex items-center space-x-2">
              <Trash2 className="w-5 h-5 text-red-400" />
              <span>Confirm Record Deletion</span>
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              Are you sure you want to remove this employee record? This action will permanently remove their employment history and active payroll records.
            </p>
            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
              <button
                onClick={() => setDeletingEmpId(null)}
                className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl text-xs font-medium"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDeleteConfirm(deletingEmpId)}
                className="bg-red-600 hover:bg-red-500 text-white font-bold px-4 py-2 rounded-xl text-xs shadow"
              >
                Delete Record
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADD NEW EMPLOYEE MODAL (Full 3-Column Detailed Form Matching Edit Employee Details) */}
      {showAddModal && createPortal(
        <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-[70] flex items-center justify-center p-2 sm:p-4">
          <form onSubmit={handleAddSubmit} autoComplete="off" className="bg-slate-900 border border-slate-800 rounded-2xl max-w-3xl w-full p-0 shadow-2xl relative flex flex-col max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-slate-800 shrink-0 bg-slate-900">
              <h2 className="min-w-0 text-base font-bold text-white flex items-center space-x-2">
                <Plus className="w-5 h-5 text-amber-400" />
                <span>Add Employee Details — {newEmp.name.trim() || 'New Employee'} (#{newEmp.empNo || getNextEmployeeNumber()})</span>
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="shrink-0 p-2 text-slate-400 hover:text-white bg-slate-800 rounded-xl"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-5">
              {/* Error Feedback Banner */}
              {addError && (
                <div className="bg-red-500/15 border border-red-500/40 rounded-xl p-3.5 text-xs text-red-200 flex items-start space-x-3 shadow-md">
                  <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-red-300">Cannot Save Employee Record</p>
                      <button
                        type="button"
                        onClick={() => setAddError(null)}
                        className="text-red-400 hover:text-white text-[11px] underline ml-2"
                      >
                        Dismiss
                      </button>
                    </div>
                    <p className="mt-1 text-red-200/90 leading-relaxed font-mono text-[11px]">{addError}</p>
                    {addError.includes('exceeded the maximum Number of employees') && (
                      <div className="mt-2.5 pt-2 border-t border-red-500/30 flex items-center justify-between gap-2 flex-wrap">
                        {currentRole === 'Super Admin' ? (
                          <>
                            <span className="text-[11px] text-red-200">License active limit reached. Super Admins can switch to Unlimited Tier:</span>
                            <button
                              type="button"
                              onClick={() => {
                                updateCompanyProfile({ is_unlimited: true, max_employee_limit: -1 });
                                setAddError(null);
                              }}
                              className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold px-3 py-1 rounded-lg text-[10px] transition shadow cursor-pointer"
                            >
                              Switch to Unlimited Tier Now
                            </button>
                          </>
                        ) : (
                          <div className="flex items-center gap-1.5 text-[11px] text-amber-300">
                            <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            <span>Active employee limit reached for your organization. Please contact your system Super Admin to upgrade licensing tier.</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                {/* Sequential Employee ID Continuation Banner */}
                <div className="md:col-span-3 bg-slate-950/90 p-3.5 rounded-xl border border-amber-500/40 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-inner">
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-500/50 flex flex-col items-center justify-center text-amber-400 font-bold font-mono shrink-0 shadow-sm">
                      <span className="text-[9px] uppercase tracking-wider text-amber-400/80 -mb-0.5">Emp</span>
                      <span className="text-sm">#{newEmp.empNo || getNextEmployeeNumber()}</span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center space-x-2">
                        <span className="text-xs font-bold text-white truncate">Employee ID (Sequential Continuation)</span>
                        <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-semibold shrink-0">
                          Auto Continuation
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Last registered employee ID is <strong className="text-amber-300 font-mono font-bold">#{getLastEmployeeNumber ? getLastEmployeeNumber() : '1036'}</strong>. Assigned continuation ID: <strong className="text-emerald-400 font-mono font-bold">#{newEmp.empNo || getNextEmployeeNumber()}</strong>.
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center space-x-2 shrink-0 w-full sm:w-auto justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-800">
                    <label className="text-[11px] text-slate-400 font-medium">Emp ID #:</label>
                    <input
                      type="text"
                      value={newEmp.empNo || ''}
                      onChange={e => setNewEmp({ ...newEmp, empNo: e.target.value.trim() })}
                      className="w-24 bg-slate-800 border border-amber-500/60 rounded-lg px-2.5 py-1 text-amber-300 font-mono font-bold text-xs text-center focus:outline-none focus:ring-1 focus:ring-amber-400 shadow-inner"
                      title="Employee ID strictly continues from the last employee record"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const nextId = getNextEmployeeNumber();
                        setNewEmp({ ...newEmp, empNo: nextId });
                      }}
                      className="text-[10px] bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white px-2.5 py-1 rounded-lg border border-slate-700 font-medium transition"
                      title="Reset to next sequential continuation ID"
                    >
                      Auto-Next
                    </button>
                  </div>
                </div>

                {/* Photo & ID Card Section */}
                <div className="md:col-span-3 bg-slate-950/70 p-4 rounded-xl border border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4">
                  <div className="flex items-center space-x-4">
                    <EmployeePhotoUploader
                      currentPhotoUrl={newEmp.photoUrl}
                      employeeName={newEmp.name || 'New Employee'}
                      category={newEmp.category || 'Site Workers'}
                      size="md"
                      onPhotoChange={(newUrl) => setNewEmp({ ...newEmp, photoUrl: newUrl })}
                    />
                    <div>
                      <h4 className="text-xs font-bold text-slate-100 flex items-center space-x-1.5">
                        <Camera className="w-3.5 h-3.5 text-amber-400" />
                        <span>Employee Official Portrait Photo</span>
                      </h4>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Uploaded photo will be automatically synced with the Employee ID Card &amp; Security Verification QR.
                      </p>
                      <p className="text-[10px] text-amber-400/90 font-medium mt-1">
                        Click the photo box above to upload a file, select from presets, or enter a URL.
                      </p>
                    </div>
                  </div>
                </div>

                {/* PERSONAL & BASIC DETAILS */}
                <div className="md:col-span-3 font-bold text-amber-400 text-[11px] uppercase border-b border-slate-800 pb-1 mt-1">
                  Personal &amp; Basic Details
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Full Name *</label>
                  <input
                    type="text"
                    value={newEmp.name || ''}
                    onChange={e => setNewEmp({ ...newEmp, name: e.target.value })}
                    autoComplete="off"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Employee No (EmpNo) *</label>
                  <input
                    type="text"
                    value={newEmp.empNo || ''}
                    onChange={e => setNewEmp({ ...newEmp, empNo: e.target.value })}
                    autoComplete="off"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Nationality</label>
                  <input
                    type="text"
                    value={newEmp.nationality || ''}
                    onChange={e => setNewEmp({ ...newEmp, nationality: e.target.value })}
                    autoComplete="off"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Email Address</label>
                  <input
                    type="email"
                    name="new_emp_email"
                    value={newEmp.email || ''}
                    onChange={e => setNewEmp({ ...newEmp, email: e.target.value })}
                    autoComplete="off"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Phone Number</label>
                  <input
                    type="text"
                    name="new_emp_phone"
                    value={newEmp.phone || ''}
                    onChange={e => setNewEmp({ ...newEmp, phone: e.target.value })}
                    autoComplete="off"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Sponsor Name</label>
                  <input
                    type="text"
                    value={newEmp.sponsor || ''}
                    onChange={e => setNewEmp({ ...newEmp, sponsor: e.target.value })}
                    autoComplete="off"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  />
                </div>

                {/* QATAR QID & PASSPORT COMPLIANCE */}
                <div className="md:col-span-3 flex items-center justify-between font-bold text-amber-400 text-[11px] uppercase border-b border-slate-800 pb-1 mt-2">
                  <span>Qatar QID &amp; Passport Compliance</span>
                  <span className="text-[10px] text-emerald-400 font-mono flex items-center space-x-1">
                    <RefreshCw className="w-3 h-3" />
                    <span>Auto-Synced to Document Vault</span>
                  </span>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">QID Number (11 digits)</label>
                  <input
                    type="text"
                    value={newEmp.qid || ''}
                    onChange={e => setNewEmp({ ...newEmp, qid: e.target.value })}
                    autoComplete="off"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium flex items-center justify-between">
                    <span>QID Expiry Date</span>
                    <span className="text-[10px] text-emerald-400 font-normal">Real-Time Synced</span>
                  </label>
                  <input
                    type="date"
                    value={newEmp.qidExpiry || ''}
                    onChange={e => {
                      const val = e.target.value;
                      setNewEmp({
                        ...newEmp,
                        qidExpiry: val,
                        visaExpiry: val
                      });
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium flex items-center justify-between">
                    <span>Visa Expiry Date</span>
                    <span className="text-[10px] text-emerald-400 font-normal">Auto-Links with QID</span>
                  </label>
                  <input
                    type="date"
                    value={newEmp.visaExpiry ?? newEmp.qidExpiry ?? ''}
                    onChange={e => {
                      const val = e.target.value;
                      setNewEmp({
                        ...newEmp,
                        visaExpiry: val,
                        qidExpiry: val
                      });
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div className="md:col-span-3 -mt-1 mb-1">
                  <div className="flex items-center space-x-2 text-[11px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 rounded-lg">
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      <strong>Real-Time Link:</strong> Updating QID / Visa Expiry Date keeps residency compliance synchronized with Document Vault and HR alerts.
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Passport Number</label>
                  <input
                    type="text"
                    value={newEmp.passportNo || ''}
                    onChange={e => setNewEmp({ ...newEmp, passportNo: e.target.value })}
                    autoComplete="off"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Passport Expiry Date</label>
                  <input
                    type="date"
                    value={newEmp.passportExpiry || ''}
                    onChange={e => setNewEmp({ ...newEmp, passportExpiry: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium flex items-center space-x-1.5">
                    <Cake className="w-3.5 h-3.5 text-pink-400" />
                    <span>Date of Birth (DOB)</span>
                  </label>
                  <input
                    type="date"
                    value={(newEmp.dob || '').toString().slice(0, 10)}
                    onChange={e => setNewEmp({ ...newEmp, dob: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                    title="Employee birth date - links to Dashboard Upcoming Birthdays"
                  />
                  <span className="text-[10px] text-slate-500 mt-0.5 block">Leave blank if unknown (won't appear in upcoming birthdays)</span>
                </div>

                {/* EMPLOYMENT DESIGNATION & TERMS */}
                <div className="md:col-span-3 font-bold text-amber-400 text-[11px] uppercase border-b border-slate-800 pb-1 mt-2">
                  Employment Designation &amp; Terms
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-amber-400 font-bold">Employee Category *</label>
                    <button
                      type="button"
                      onClick={() => setShowAddCatModal(true)}
                      className="text-[10px] text-amber-400 hover:text-amber-300 font-bold flex items-center space-x-1"
                    >
                      <Plus className="w-3 h-3" />
                      <span>+ Add Category</span>
                    </button>
                  </div>
                  <select
                    value={newEmp.category || 'Site Workers'}
                    onChange={e => {
                      if (e.target.value === 'ADD_NEW') {
                        setShowAddCatModal(true);
                      } else {
                        setNewEmp({
                          ...newEmp,
                          category: e.target.value
                        });
                      }
                    }}
                    className="w-full bg-slate-800 border border-amber-500/50 rounded-lg px-3 py-2 text-amber-200 font-semibold focus:outline-none"
                  >
                    {employeeCategories.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                    <option value="ADD_NEW">+ Add New Category...</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">System User Role</label>
                  <select
                    value={isSuperAdmin ? (newEmp.role || 'Employee') : 'Employee'}
                    disabled={!isSuperAdmin}
                    onChange={e => setNewEmp({ ...newEmp, role: e.target.value as UserRole })}
                    className="w-full bg-slate-800 border border-purple-500/50 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg px-3 py-2 text-purple-200 focus:outline-none"
                  >
                    <option value="Employee">Employee (Self-Service)</option>
                    <option value="Department Manager">Department Manager</option>
                    <option value="Project Engineer">Project Engineer</option>
                    <option value="Project Manager">Project Manager</option>
                    <option value="Finance/Payroll Officer">Finance/Payroll Officer</option>
                    <option value="HR Admin">HR Admin</option>
                    <option value="General Manager">General Manager</option>
                    <option value="Admin">Admin</option>
                    <option value="Super Admin">Super Admin (Full Access)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Designation</label>
                  <input
                    type="text"
                    list="emp-dir-designations-list"
                    value={newEmp.designation || ''}
                    onChange={e => setNewEmp({ ...newEmp, designation: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-slate-400 font-medium">Project / Department</label>
                    <button
                      type="button"
                      onClick={() => {
                        setQuickModalTab('project');
                        setShowQuickAddModal(true);
                      }}
                      className="text-[10px] text-amber-400 hover:text-amber-300 font-bold flex items-center space-x-0.5"
                    >
                      <Plus className="w-3 h-3" />
                      <span>+ Quick Add</span>
                    </button>
                  </div>
                  <select
                    value={newEmp.project || newEmp.department || ''}
                    onChange={e => {
                      const val = e.target.value;
                      const matchedProj = projects.find(p => p.name === val || p.code === val);
                      const matchedDept = departments.find(d => d.name === val || d.code === val);
                      setNewEmp({
                        ...newEmp,
                        project: matchedProj ? matchedProj.name : val,
                        department: matchedDept ? matchedDept.name : (matchedProj ? matchedProj.client : val)
                      });
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  >
                    <optgroup label="Projects">
                      {projects.map(p => (
                        <option key={p.id} value={p.name}>{p.name} ({p.code})</option>
                      ))}
                    </optgroup>
                    <optgroup label="Departments">
                      {departments.map(d => (
                        <option key={d.id} value={d.name}>{d.name} [{d.code}]</option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="block text-indigo-300 mb-1 font-medium flex items-center space-x-1">
                    <Network className="w-3.5 h-3.5 text-indigo-400" />
                    <span>Reporting / Line Manager (Org Chart)</span>
                  </label>
                  <select
                    value={newEmp.reportingManagerId || ''}
                    onChange={e => setNewEmp({ ...newEmp, reportingManagerId: e.target.value || undefined })}
                    className="w-full bg-slate-800 border border-indigo-500/40 rounded-lg px-3 py-2 text-slate-100 focus:outline-none focus:border-indigo-400"
                  >
                    <option value="">— Unassigned (Top Level) —</option>
                    {[...employees]
                      .sort((a, b) => a.name.localeCompare(b.name))
                      .map(mgr => (
                        <option key={mgr.id} value={mgr.id}>
                          {mgr.name} (#{mgr.empNo}) — {mgr.designation}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Contract Type</label>
                  <select
                    value={newEmp.contractType || 'unlimited'}
                    onChange={e => setNewEmp({ ...newEmp, contractType: e.target.value as ContractType })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  >
                    <option value="unlimited">Unlimited Contract</option>
                    <option value="limited">Limited Contract</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Date of Joining (DOJ)</label>
                  <input
                    type="date"
                    value={newEmp.doj || ''}
                    onChange={e => setNewEmp({ ...newEmp, doj: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Work Location</label>
                  <input
                    type="text"
                    value={newEmp.workLocation || ''}
                    onChange={e => setNewEmp({ ...newEmp, workLocation: e.target.value })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1 font-medium">Employment Status</label>
                  <select
                    value={newEmp.status || 'Active'}
                    onChange={e => {
                      const st = e.target.value as EmployeeStatus;
                      let finalSt = st;
                      if (st === 'Terminated' || st === 'Resigned') {
                        finalSt = 'Inactive';
                      }
                      setNewEmp({
                        ...newEmp,
                        status: finalSt,
                        lastWorkingDay: (st === 'Terminated' || st === 'Resigned' || st === 'Inactive' || st === 'Separated' || st === 'On Leave')
                          ? (newEmp.lastWorkingDay || getQatarTodayISO())
                          : undefined
                      });
                    }}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 focus:outline-none"
                  >
                    <option value="Active">Active</option>
                    <option value="Probation">Probation</option>
                    <option value="On Leave">On Leave</option>
                    <option value="Separated">Separated (Exit Clearance Completed)</option>
                    <option value="Terminated">Terminated (Auto-Inactive)</option>
                    <option value="Resigned">Resigned (Auto-Inactive)</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>

                {(newEmp.status === 'Inactive' || newEmp.status === 'Terminated' || newEmp.status === 'Resigned' || newEmp.status === 'Separated' || newEmp.status === 'On Leave') && (
                  <div>
                    <label className="block text-amber-400 mb-1 font-medium flex items-center space-x-1">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Last Working Day (for Prorated Payroll)</span>
                    </label>
                    <input
                      type="date"
                      value={newEmp.lastWorkingDay ?? ''}
                      onChange={e => setNewEmp({ ...newEmp, lastWorkingDay: e.target.value })}
                      className="w-full bg-slate-800 border border-amber-500/50 rounded-lg px-3 py-2 text-amber-200 font-mono focus:outline-none"
                    />
                    <p className="text-[10px] text-slate-400 mt-1">
                      Payroll calculates up to this date and stops afterwards.
                    </p>
                  </div>
                )}

                {/* WPS COMPENSATION & ALL ALLOWANCES (Hourly Payment / Monthly Payment) */}
                <WpsCompensationSection
                  value={newEmp}
                  onChange={(patch) => setNewEmp(prev => ({ ...prev, ...patch }))}
                  canViewSalaryFields={canViewSalary(currentRole, currentUser)}
                  mode="add"
                  fieldPrefix="new_emp"
                />

                <div className="md:col-span-3">
                  <EmployeeBillingAssignmentFields
                    value={newEmp}
                    onChange={(patch) => setNewEmp(prev => ({ ...prev, ...patch }))}
                    canViewSalaryFields={canViewSalary(currentRole, currentUser)}
                    hidePayTypeFields
                  />
                </div>

                {/* SECTION: FAMILY DETAILS (NEW EMPLOYEE) */}
                <div className="md:col-span-3 pt-4 border-t border-slate-800">
                  <div className="flex items-center space-x-2 mb-3">
                    <div className="w-7 h-7 rounded-lg bg-rose-500/20 text-rose-300 border border-rose-500/30 flex items-center justify-center">
                      <Heart className="w-4 h-4 text-rose-400" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-rose-200">Employee Family Details</h4>
                      <p className="text-[11px] text-slate-400">Record spouse, children, parents, and primary family emergency contact</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 bg-slate-950/40 p-3 rounded-xl border border-slate-800">
                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Spouse Name</label>
                      <input
                        type="text"
                        value={newEmp.familyDetails?.spouseName ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          familyDetails: {
                            ...(newEmp.familyDetails || {}),
                            spouseName: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Spouse Phone Number</label>
                      <input
                        type="text"
                        value={newEmp.familyDetails?.spousePhone ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          familyDetails: {
                            ...(newEmp.familyDetails || {}),
                            spousePhone: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Children Count</label>
                      <input
                        type="number"
                        min="0"
                        value={newEmp.familyDetails?.childrenCount ?? newEmp.dependents ?? ''}
                        onChange={e => {
                          const raw = e.target.value;
                          const cnt = raw === '' ? undefined : Math.max(0, parseInt(raw, 10) || 0);
                          setNewEmp({
                            ...newEmp,
                            dependents: cnt as unknown as number,
                            familyDetails: {
                              ...(newEmp.familyDetails || {}),
                              childrenCount: cnt
                            }
                          });
                        }}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Children Names &amp; Ages</label>
                      <input
                        type="text"
                        value={newEmp.familyDetails?.childrenDetails ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          familyDetails: {
                            ...(newEmp.familyDetails || {}),
                            childrenDetails: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Father's Name</label>
                      <input
                        type="text"
                        value={newEmp.familyDetails?.fatherName ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          familyDetails: {
                            ...(newEmp.familyDetails || {}),
                            fatherName: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Mother's Name</label>
                      <input
                        type="text"
                        value={newEmp.familyDetails?.motherName ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          familyDetails: {
                            ...(newEmp.familyDetails || {}),
                            motherName: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Family Emergency Contact Person</label>
                      <input
                        type="text"
                        value={newEmp.familyDetails?.emergencyContactName ?? newEmp.emergencyContact?.name ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          familyDetails: {
                            ...(newEmp.familyDetails || {}),
                            emergencyContactName: e.target.value
                          },
                          emergencyContact: {
                            ...(newEmp.emergencyContact || { phone: '', relation: 'Family' }),
                            name: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Emergency Relation</label>
                      <input
                        type="text"
                        value={newEmp.familyDetails?.emergencyContactRelation ?? newEmp.emergencyContact?.relation ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          familyDetails: {
                            ...(newEmp.familyDetails || {}),
                            emergencyContactRelation: e.target.value
                          },
                          emergencyContact: {
                            ...(newEmp.emergencyContact || { name: '', phone: '' }),
                            relation: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Emergency Phone</label>
                      <input
                        type="text"
                        value={newEmp.familyDetails?.emergencyContactPhone ?? newEmp.emergencyContact?.phone ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          familyDetails: {
                            ...(newEmp.familyDetails || {}),
                            emergencyContactPhone: e.target.value
                          },
                          emergencyContact: {
                            ...(newEmp.emergencyContact || { name: '', relation: 'Family' }),
                            phone: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Family / Personal Notes</label>
                      <input
                        type="text"
                        value={newEmp.familyDetails?.familyNotes ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          familyDetails: {
                            ...(newEmp.familyDetails || {}),
                            familyNotes: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION: HOME COUNTRY CONTACT & RESIDENCE (NEW EMPLOYEE) */}
                <div className="md:col-span-3 pt-4 border-t border-slate-800">
                  <div className="flex items-center space-x-2 mb-3">
                    <div className="w-7 h-7 rounded-lg bg-teal-500/20 text-teal-300 border border-teal-500/30 flex items-center justify-center">
                      <Home className="w-4 h-4 text-teal-400" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-teal-200">Home Country Contact Details</h4>
                      <p className="text-[11px] text-slate-400">Permanent residence, home phone, primary contact person &amp; nearest airport</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 bg-slate-950/40 p-3 rounded-xl border border-slate-800">
                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Home Country</label>
                      <input
                        type="text"
                        value={newEmp.homeCountryContact?.country ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          homeCountryContact: {
                            ...(newEmp.homeCountryContact || {}),
                            country: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">State / Province</label>
                      <input
                        type="text"
                        value={newEmp.homeCountryContact?.stateProvince ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          homeCountryContact: {
                            ...(newEmp.homeCountryContact || {}),
                            stateProvince: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">City / Village / District</label>
                      <input
                        type="text"
                        value={newEmp.homeCountryContact?.cityVillage ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          homeCountryContact: {
                            ...(newEmp.homeCountryContact || {}),
                            cityVillage: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Permanent Residential Address</label>
                      <input
                        type="text"
                        value={newEmp.homeCountryContact?.permanentAddress ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          homeCountryContact: {
                            ...(newEmp.homeCountryContact || {}),
                            permanentAddress: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Postal Code / PIN / ZIP</label>
                      <input
                        type="text"
                        value={newEmp.homeCountryContact?.postalCode ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          homeCountryContact: {
                            ...(newEmp.homeCountryContact || {}),
                            postalCode: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Home Mobile / WhatsApp</label>
                      <input
                        type="text"
                        value={newEmp.homeCountryContact?.homeMobileWhatsApp ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          homeCountryContact: {
                            ...(newEmp.homeCountryContact || {}),
                            homeMobileWhatsApp: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Home Landline Phone</label>
                      <input
                        type="text"
                        value={newEmp.homeCountryContact?.homePhone ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          homeCountryContact: {
                            ...(newEmp.homeCountryContact || {}),
                            homePhone: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Primary Contact Person in Home Country</label>
                      <input
                        type="text"
                        value={newEmp.homeCountryContact?.primaryContactPerson ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          homeCountryContact: {
                            ...(newEmp.homeCountryContact || {}),
                            primaryContactPerson: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Relation to Employee</label>
                      <input
                        type="text"
                        value={newEmp.homeCountryContact?.relationToEmployee ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          homeCountryContact: {
                            ...(newEmp.homeCountryContact || {}),
                            relationToEmployee: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Nearest Airport / Station (Flight Booking)</label>
                      <input
                        type="text"
                        value={newEmp.homeCountryContact?.nearestAirportOrStation ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          homeCountryContact: {
                            ...(newEmp.homeCountryContact || {}),
                            nearestAirportOrStation: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Home National ID / Aadhaar / Citizen Card</label>
                      <input
                        type="text"
                        value={newEmp.homeCountryContact?.homeCountryIdOrAadhaar ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          homeCountryContact: {
                            ...(newEmp.homeCountryContact || {}),
                            homeCountryIdOrAadhaar: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 font-mono text-xs focus:outline-none"
                      />
                    </div>

                    <div className="md:col-span-3">
                      <label className="block text-slate-400 mb-1 font-medium text-xs">Home Country Contact Notes</label>
                      <input
                        type="text"
                        value={newEmp.homeCountryContact?.contactNotes ?? ''}
                        onChange={e => setNewEmp({
                          ...newEmp,
                          homeCountryContact: {
                            ...(newEmp.homeCountryContact || {}),
                            contactNotes: e.target.value
                          }
                        })}
                        className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-slate-100 text-xs focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* USER LOGIN, MAIL ID & SYSTEM ROLE ASSIGNMENT (ADD MODAL) */}
              <div className="bg-slate-950/70 p-4 rounded-xl border border-purple-500/30 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                  <div className="flex items-center space-x-2">
                    <Key className="w-4 h-4 text-purple-400" />
                    <span className="font-bold text-purple-300 text-xs uppercase tracking-wider">
                      User Login, Mail ID &amp; System Role Assignment
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono">
                    Emp No: {newEmp.empNo || getNextEmployeeNumber()}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">
                      Assigned System Role {!isSuperAdmin && <span className="text-[10px] text-amber-400">(Super Admin Only)</span>}
                    </label>
                    <select
                      value={isSuperAdmin ? (newEmp.role || 'Employee') : 'Employee'}
                      disabled={!isSuperAdmin}
                      onChange={e => setNewEmp({ ...newEmp, role: e.target.value as UserRole })}
                      className="w-full bg-slate-800 border border-purple-500/40 disabled:opacity-60 disabled:cursor-not-allowed text-purple-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-purple-400/50"
                    >
                      <option value="Super Admin">Super Admin (Full Access)</option>
                      <option value="Admin">Admin</option>
                      <option value="General Manager">General Manager (Executive)</option>
                      <option value="HR Admin">HR Admin (Records &amp; Leaves)</option>
                      <option value="Finance/Payroll Officer">Finance/Payroll Officer (WPS)</option>
                      <option value="Project Manager">Project Manager (Site Staff)</option>
                      <option value="Project Engineer">Project Engineer (Site Workers)</option>
                      <option value="Department Manager">Department Manager (Team)</option>
                      <option value="Employee">Employee (Self-Service)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Mail ID (Portal Email)</label>
                    <input
                      type="email"
                      name="new_emp_login_email"
                      value={newEmp.email || ''}
                      onChange={e => setNewEmp({ ...newEmp, email: e.target.value })}
                      autoComplete="off"
                      className="w-full bg-slate-800 border border-slate-700 font-mono text-slate-100 rounded-lg px-3 py-2 text-xs focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Login Access Permitted</label>
                    <div className="flex items-center space-x-3 mt-1.5">
                      <label className="flex items-center space-x-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newEmp.loginEnabled !== false}
                          onChange={e => setNewEmp({ ...newEmp, loginEnabled: e.target.checked })}
                          className="w-4 h-4 rounded text-purple-600 focus:ring-purple-500 bg-slate-800 border-slate-700"
                        />
                        <span className={`text-xs font-bold ${newEmp.loginEnabled !== false ? 'text-emerald-400' : 'text-rose-400'}`}>
                          {newEmp.loginEnabled !== false ? 'Access Active' : 'Access Locked'}
                        </span>
                      </label>
                    </div>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-medium">Assigned User Name</label>
                    <input
                      type="text"
                      name="new_emp_username"
                      value={newEmp.username || ''}
                      onChange={e => setNewEmp({ ...newEmp, username: e.target.value.toLowerCase().replace(/\s+/g, '') })}
                      autoComplete="off"
                      className="w-full bg-slate-800 border border-slate-700 font-mono text-cyan-300 rounded-lg px-3 py-2 text-xs focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-slate-400 font-medium">Password / PIN</label>
                      <button
                        type="button"
                        onClick={() => setNewEmp({ ...newEmp, loginPassword: generateSecureCredentialPassword() })}
                        className="text-[10px] text-purple-300 hover:text-purple-200 font-semibold"
                      >
                        Generate Strong Password
                      </button>
                    </div>
                    <input
                      type="text"
                      name="new_emp_login_password"
                      value={newEmp.loginPassword || ''}
                      onChange={e => setNewEmp({ ...newEmp, loginPassword: e.target.value })}
                      autoComplete="new-password"
                      className="w-full bg-slate-800 border border-slate-700 font-mono text-emerald-400 rounded-lg px-3 py-2 text-xs focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="shrink-0 px-5 py-3 border-t border-slate-800 bg-slate-900">
              <div className="flex justify-end space-x-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="bg-slate-800 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-xl text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingNewEmp}
                  className="bg-blue-600 hover:bg-blue-500 text-white font-bold px-5 py-2 rounded-xl text-xs shadow flex items-center space-x-1.5 disabled:opacity-50 transition cursor-pointer"
                >
                  {isSavingNewEmp ? (
                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>{isSavingNewEmp ? 'Saving Record...' : 'Save Employee Record'}</span>
                </button>
              </div>
            </div>
          </form>
        </div>
      , document.body)}

      {/* QUICK ADD PROJECT / DEPARTMENT MODAL */}
      <AddProjectDepartmentModal
        isOpen={showQuickAddModal}
        onClose={() => setShowQuickAddModal(false)}
        defaultTab={quickModalTab}
        onCreated={(type, name) => {
          if (type === 'project') {
            if (editingEmployee) {
              setEditingEmployee({ ...editingEmployee, project: name });
            } else if (showAddModal) {
              setNewEmp({ ...newEmp, project: name });
            } else {
              setSelectedDept(name);
            }
          } else {
            if (editingEmployee) {
              setEditingEmployee({ ...editingEmployee, department: name });
            } else if (showAddModal) {
              setNewEmp({ ...newEmp, department: name });
            } else {
              setSelectedDept(name);
            }
          }
        }}
      />

      {/* QUICK ADD CATEGORY MODAL */}
      {showAddCatModal && createPortal(
        <div className="fixed inset-0 z-[100] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl animate-in fade-in zoom-in duration-150">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-white flex items-center space-x-2">
                <Briefcase className="w-4 h-4 text-amber-400" />
                <span>Add New Employee Category</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowAddCatModal(false)}
                className="text-slate-400 hover:text-slate-200 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div>
              <label className="block text-xs text-slate-300 font-medium mb-1">
                Category Name *
              </label>
              <input
                type="text"
                value={newCategoryInput}
                onChange={e => setNewCategoryInput(e.target.value)}
                placeholder="e.g. Supply Worker, Heavy Equipment Operator..."
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500/50 text-xs font-semibold"
                autoFocus
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (newCategoryInput.trim()) {
                      const trimmed = newCategoryInput.trim();
                      addCategory(trimmed);
                      if (editingEmployee) {
                        setEditingEmployee({ ...editingEmployee, category: trimmed });
                      } else if (showAddModal) {
                        setNewEmp({ ...newEmp, category: trimmed });
                      }
                      setNewCategoryInput('');
                      setShowAddCatModal(false);
                    }
                  }
                }}
              />
              <p className="text-[10px] text-slate-400 mt-1">
                This category will be saved and available across employee records, directory filters, and reports.
              </p>
            </div>

            <div className="flex justify-end space-x-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddCatModal(false)}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (newCategoryInput.trim()) {
                    const trimmed = newCategoryInput.trim();
                    addCategory(trimmed);
                    if (editingEmployee) {
                      setEditingEmployee({ ...editingEmployee, category: trimmed });
                    } else if (showAddModal) {
                      setNewEmp({ ...newEmp, category: trimmed });
                    }
                    setNewCategoryInput('');
                    setShowAddCatModal(false);
                  }
                }}
                disabled={!newCategoryInput.trim()}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold transition shadow"
              >
                Save Category
              </button>
            </div>
          </div>
        </div>
      , document.body)}

      {/* Letter Generator Modal */}
      <LetterGeneratorModal
        isOpen={showLetterModal}
        onClose={() => setShowLetterModal(false)}
        employee={letterModalEmp}
      />

      {/* Employee ID Badge & Smart Card Modal */}
      <EmployeeIDCardModal
        isOpen={showIDCardModal}
        onClose={() => {
          setShowIDCardModal(false);
          setIdCardModalEmp(null);
        }}
        employee={idCardModalEmp}
        allEmployees={employees}
      />

      {/* Universal QR Validation Modal */}
      <QRCodeModal
        isOpen={showQRModal}
        onClose={() => {
          setShowQRModal(false);
          setQrModalPayload(null);
        }}
        payload={qrModalPayload}
        title="Employee Validation Token"
        subtitle="Cryptographic verification token for on-site security inspection"
      />

      {/* Employee Report Modal (PDF & Excel, Department & Designation Wise) */}
      <EmployeeReportModal
        isOpen={showReportModal}
        onClose={() => setShowReportModal(false)}
        initialReportType={reportModalType}
      />

      {/* Restore Confirmation Modal */}
      {showRestoreModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-lg overflow-hidden shadow-2xl">
            <div className="bg-slate-950 p-5 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center text-amber-400">
                  <RotateCcw className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">No Pre-Defined Seed Roster Available</h3>
                  <p className="text-xs text-slate-400">All legacy employee seed data has been removed for Anupom Trading &amp; Contracting Company.</p>
                </div>
              </div>
              <button
                onClick={() => setShowRestoreModal(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 text-xs text-amber-200 space-y-2">
                <div className="flex items-center space-x-2 font-bold text-amber-300">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Clean Company Setup</span>
                </div>
                <p>
                  No legacy employee records are bundled with this application. Please add employees manually or import your roster using the Excel Employee Import tool.
                </p>
              </div>
            </div>

            <div className="p-4 bg-slate-950 border-t border-slate-800 flex items-center justify-end space-x-3">
              <button
                type="button"
                onClick={() => setShowRestoreModal(false)}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-300 hover:bg-slate-800 transition"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowRestoreModal(false);
                  setShowExcelModal(true);
                }}
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white transition flex items-center space-x-2"
              >
                <span>Open Excel Import</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Excel Employee Template & Bulk Import Modal */}
      <EmployeeExcelImportModal
        isOpen={showExcelModal}
        onClose={() => setShowExcelModal(false)}
      />

      {/* User Login & Credentials Modal - Available to Super Admin, Admin & HR Admin */}
      {showAssignLoginModal && assignLoginEmp && canManageCredentials && (
        <AssignUserLoginModal
          isOpen={showAssignLoginModal}
          employee={assignLoginEmp}
          onClose={() => {
            setShowAssignLoginModal(false);
            setAssignLoginEmp(null);
          }}
          onSuccess={(msg, updatedData) => {
            setRoleMessage(msg);
            if (updatedData && selectedEmployee && (selectedEmployee.id === assignLoginEmp.id || selectedEmployee.empNo === assignLoginEmp.empNo)) {
              setSelectedEmployee(prev => prev ? ({ ...prev, ...updatedData }) : null);
            }
          }}
        />
      )}

      {/* Batch Issue Login IDs & Passwords Modal */}
      {showBatchModal && canManageCredentials && createPortal(
        <div
          className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-[75] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setShowBatchModal(false)}
        >
          <div
            className="bg-slate-900 border border-purple-500/40 rounded-2xl max-w-4xl w-full p-5 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] flex flex-col text-slate-100"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3 shrink-0">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-purple-600 to-cyan-600 text-white flex items-center justify-center shadow">
                  <Key className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Batch Issue Login IDs &amp; Passwords</h3>
                  <p className="text-xs text-slate-400">
                    Review, customize, commit, print slips, or email portal credentials for {batchRows.length} employee{batchRows.length === 1 ? '' : 's'}.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowBatchModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {batchError && (
              <div className="p-3 bg-rose-500/15 border border-rose-500/40 rounded-xl text-rose-200 text-xs flex items-center space-x-2 shrink-0">
                <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{batchError}</span>
              </div>
            )}
            {batchSuccessMsg && (
              <div className="p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-emerald-200 text-xs flex items-center space-x-2 shrink-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{batchSuccessMsg}</span>
              </div>
            )}
            {batchEmailProgress && (
              <div className="p-2.5 bg-cyan-500/15 border border-cyan-500/40 rounded-xl text-cyan-200 text-xs font-medium shrink-0">
                {batchEmailProgress}
              </div>
            )}

            {/* Presets Bar */}
            {!batchCommitted && (
              <div className="p-3 bg-slate-950/70 border border-slate-800 rounded-xl grid grid-cols-1 md:grid-cols-3 gap-3 text-xs shrink-0">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Username Format</label>
                  <select
                    value={batchUsernameMode}
                    onChange={e => {
                      const val = e.target.value as 'firstLast' | 'empNo';
                      setBatchUsernameMode(val);
                      handleRegenerateBatchPreview(val, batchPasswordMode, batchSharedTempPassword, batchMustChange);
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  >
                    <option value="firstLast">Unique first.last (auto-deduped)</option>
                    <option value="empNo">Employee ID (e.g. 1005)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Password Generation</label>
                  <select
                    value={batchPasswordMode}
                    onChange={e => {
                      const val = e.target.value as 'randomStrong' | 'sharedTemp';
                      setBatchPasswordMode(val);
                      handleRegenerateBatchPreview(batchUsernameMode, val, batchSharedTempPassword, batchMustChange);
                    }}
                    className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white"
                  >
                    <option value="randomStrong">Strong Unique Passwords (CSPRNG)</option>
                    <option value="sharedTemp">Shared Temporary Password</option>
                  </select>
                </div>

                <div className="flex flex-col justify-between">
                  {batchPasswordMode === 'sharedTemp' ? (
                    <div>
                      <label className="block text-slate-400 font-semibold mb-1">Temporary Password</label>
                      <input
                        type="text"
                        value={batchSharedTempPassword}
                        onChange={e => {
                          setBatchSharedTempPassword(e.target.value);
                          handleRegenerateBatchPreview(batchUsernameMode, batchPasswordMode, e.target.value, batchMustChange);
                        }}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 font-mono text-emerald-300"
                      />
                    </div>
                  ) : (
                    <div className="pt-5">
                      <label className="flex items-center space-x-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={batchMustChange}
                          onChange={e => {
                            const val = e.target.checked;
                            setBatchMustChange(val);
                            setBatchRows(prev => prev.map(r => ({ ...r, mustChangePassword: val })));
                          }}
                          className="w-3.5 h-3.5 rounded bg-slate-800 border-slate-600 text-amber-500"
                        />
                        <span className="text-slate-300">Require password change on login</span>
                      </label>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Editable Credential Preview Table */}
            <div className="flex-1 overflow-y-auto overflow-x-auto border border-slate-800 rounded-xl bg-slate-950/60">
              <table className="w-full min-w-[600px] text-left text-xs">
                <thead className="bg-slate-950 text-slate-400 text-[10px] uppercase sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3">Emp ID</th>
                    <th className="py-2.5 px-3">Employee</th>
                    <th className="py-2.5 px-3">Login ID (@username)</th>
                    <th className="py-2.5 px-3">Issued Password</th>
                    <th className="py-2.5 px-3">Email</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {batchRows.map((row, idx) => (
                    <tr key={row.employeeId} className="hover:bg-slate-900/50">
                      <td className="py-2 px-3 font-mono font-bold text-amber-300">{row.empNo}</td>
                      <td className="py-2 px-3">
                        <span className="font-semibold text-white block">{row.name}</span>
                        <span className="text-[10px] text-slate-400">{row.department}</span>
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          disabled={batchCommitted}
                          value={row.username}
                          onChange={e => {
                            const nextVal = e.target.value.toLowerCase().replace(/\s+/g, '');
                            setBatchRows(prev => prev.map((r, i) => (i === idx ? { ...r, username: nextVal } : r)));
                          }}
                          className="w-full bg-slate-900 border border-slate-700 disabled:opacity-70 rounded-lg px-2 py-1 font-mono text-cyan-300"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          disabled={batchCommitted}
                          value={row.password}
                          onChange={e => {
                            const nextVal = e.target.value;
                            setBatchRows(prev => prev.map((r, i) => (i === idx ? { ...r, password: nextVal } : r)));
                          }}
                          className="w-full bg-slate-900 border border-slate-700 disabled:opacity-70 rounded-lg px-2 py-1 font-mono text-emerald-300"
                        />
                      </td>
                      <td className="py-2 px-3 text-[11px] font-mono text-slate-400">
                        {row.email && row.email.includes('@') ? row.email : <span className="text-slate-600 italic">No email</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                {batchCommitted && (
                  <>
                    <button
                      type="button"
                      onClick={() => printCredentialSlips(batchRows)}
                      className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 text-xs font-bold flex items-center space-x-1.5"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print All Credential Slips</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleBatchEmailAll}
                      className="px-3 py-2 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 text-cyan-200 border border-cyan-500/40 text-xs font-bold flex items-center space-x-1.5"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Email Employees ({batchRows.filter(r => r.email && r.email.includes('@')).length})</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const headers = ['Emp No', 'Name', 'Login ID', 'Issued Password', 'Role', 'Email'];
                        const csvCell = (val: unknown) => `"${sanitizeCsvCell(val, true).replace(/"/g, '""')}"`;
                        const lines = batchRows.map(r => [
                          csvCell(r.empNo), csvCell(r.name), csvCell(r.username), csvCell(r.password), csvCell(r.role), csvCell(r.email)
                        ].join(','));
                        const uri = 'data:text/csv;charset=utf-8,' + encodeURIComponent([headers.join(','), ...lines].join('\n'));
                        const link = document.createElement('a');
                        link.href = uri;
                        link.download = `Issued_Employee_Credentials_${getQatarTodayISO()}.csv`;
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);
                      }}
                      className="px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-200 border border-emerald-500/40 text-xs font-bold flex items-center space-x-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Issued CSV</span>
                    </button>
                  </>
                )}
              </div>

              <div className="flex items-center space-x-2 ml-auto">
                <button
                  type="button"
                  onClick={() => setShowBatchModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs font-semibold"
                >
                  {batchCommitted ? 'Done' : 'Cancel'}
                </button>
                {!batchCommitted && (
                  <button
                    type="button"
                    disabled={isBatchCommitting || batchRows.length === 0}
                    onClick={handleCommitBatchCredentials}
                    className="px-5 py-2 bg-gradient-to-r from-purple-600 to-cyan-600 hover:from-purple-500 hover:to-cyan-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center space-x-1.5 shadow-lg"
                  >
                    {isBatchCommitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                    <span>{isBatchCommitting ? 'Issuing...' : `Commit & Issue All (${batchRows.length})`}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Legacy "pass123" -> <firstname>@2026 Reset & Printable Credentials Form Modal */}
      {showPass123ResetModal && canManageCredentials && createPortal(
        <div
          className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-[76] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setShowPass123ResetModal(false)}
        >
          <div
            className="bg-slate-900 border border-amber-500/40 rounded-2xl max-w-5xl w-full p-4 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] flex flex-col text-slate-100"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3 shrink-0">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center shrink-0">
                  <Printer className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Printable Reset Roster — Legacy &quot;pass123&quot; Users (&lt;firstname&gt;@2026)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Resets ONLY accounts configured with &quot;pass123&quot;. All other employees&apos; passwords remain strictly unchanged.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPass123ResetModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pass123ActionMsg && (
              <div className="p-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl text-emerald-200 text-xs flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center space-x-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{pass123ActionMsg}</span>
                </div>
                <span className="font-mono font-bold text-emerald-300 shrink-0">
                  {printablePass123List.length} user{printablePass123List.length === 1 ? '' : 's'}
                </span>
              </div>
            )}

            {/* Printable Form Preview Sheet */}
            <div className="flex-1 overflow-y-auto rounded-xl border border-slate-700 bg-white text-slate-900 p-4 sm:p-6 shadow-inner">
              <div className="border-b-2 border-[#8B1D24] pb-3 mb-4 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm sm:text-base font-extrabold text-slate-900">
                    {company.name || 'Anupom Trading & Contracting Company'}
                  </h4>
                  <p className="text-xs font-bold text-[#8B1D24] uppercase tracking-wide mt-0.5">
                    Password Reset Credentials List (Legacy &quot;pass123&quot; → firstname@2026)
                  </p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Portal: {typeof window !== 'undefined' ? window.location.origin : ''} • Total Listed: {printablePass123List.length}
                  </p>
                </div>
                <span className="self-start text-[10px] font-bold uppercase bg-rose-50 text-[#8B1D24] border border-rose-200 px-2.5 py-1 rounded">
                  Confidential Printable Form
                </span>
              </div>

              {isResettingPass123 ? (
                <div className="py-12 flex flex-col items-center justify-center text-slate-600 text-xs space-y-2">
                  <Loader2 className="w-6 h-6 animate-spin text-amber-600" />
                  <span>Checking and resetting accounts with &quot;pass123&quot;...</span>
                </div>
              ) : printablePass123List.length === 0 ? (
                <div className="py-10 text-center text-slate-500 text-xs border border-dashed border-slate-300 rounded-lg">
                  No users with legacy password &quot;pass123&quot; were found in the directory or backup.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-900 text-white text-[10px] uppercase">
                        <th className="py-2.5 px-2.5 border border-slate-700 text-center w-12">S.No</th>
                        <th className="py-2.5 px-2.5 border border-slate-700">Emp ID</th>
                        <th className="py-2.5 px-2.5 border border-slate-700">Employee Name</th>
                        <th className="py-2.5 px-2.5 border border-slate-700">Department / Role</th>
                        <th className="py-2.5 px-2.5 border border-slate-700">Username (Login ID)</th>
                        <th className="py-2.5 px-2.5 border border-slate-700">New Password</th>
                      </tr>
                    </thead>
                    <tbody>
                      {printablePass123List.map((rec, idx) => (
                        <tr key={`${rec.accountType}-${rec.id}-${idx}`} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                          <td className="py-2 px-2.5 border border-slate-300 text-center font-bold text-slate-600">
                            {idx + 1}
                          </td>
                          <td className="py-2 px-2.5 border border-slate-300 font-mono font-bold text-amber-800 whitespace-nowrap">
                            {rec.empNo}
                          </td>
                          <td className="py-2 px-2.5 border border-slate-300">
                            <span className="font-bold text-slate-900 block">{rec.name}</span>
                            {rec.designation && (
                              <span className="text-[10px] text-slate-500">{rec.designation}</span>
                            )}
                          </td>
                          <td className="py-2 px-2.5 border border-slate-300 text-[11px] text-slate-700">
                            <span className="block">{rec.department || '-'}</span>
                            <span className="text-[10px] text-slate-500">{rec.role}</span>
                          </td>
                          <td className="py-2 px-2.5 border border-slate-300 font-mono font-bold text-slate-900 whitespace-nowrap">
                            {rec.username}
                          </td>
                          <td className="py-2 px-2.5 border border-slate-300 font-mono font-extrabold text-emerald-800 bg-emerald-50 whitespace-nowrap">
                            {rec.newPassword}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Footer Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={printablePass123List.length === 0}
                  onClick={() => printPass123ResetForm(printablePass123List)}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold flex items-center space-x-1.5 shadow-lg"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Printable Form (A4)</span>
                </button>

                <button
                  type="button"
                  disabled={printablePass123List.length === 0}
                  onClick={() =>
                    printCredentialSlips(
                      printablePass123List.map(r => ({
                        name: r.name,
                        empNo: r.empNo,
                        department: r.department,
                        designation: r.designation,
                        role: r.role,
                        username: r.username,
                        password: r.newPassword,
                        mustChangePassword: false
                      }))
                    )
                  }
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-amber-300 border border-slate-700 text-xs font-bold flex items-center space-x-1.5"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Print Individual Slips</span>
                </button>

                <button
                  type="button"
                  disabled={printablePass123List.length === 0}
                  onClick={() => {
                    const headers = ['S.No', 'Emp ID', 'Employee Name', 'Department', 'Role', 'Username', 'New Password'];
                    const csvCell = (val: unknown) => `"${sanitizeCsvCell(val, true).replace(/"/g, '""')}"`;
                    const lines = printablePass123List.map((r, i) =>
                      [
                        csvCell(i + 1),
                        csvCell(r.empNo),
                        csvCell(r.name),
                        csvCell(r.department),
                        csvCell(r.role),
                        csvCell(r.username),
                        csvCell(r.newPassword)
                      ].join(',')
                    );
                    const uri = 'data:text/csv;charset=utf-8,' + encodeURIComponent([headers.join(','), ...lines].join('\n'));
                    const link = document.createElement('a');
                    link.href = uri;
                    link.download = `Reset_Pass123_Users_List_${getQatarTodayISO()}.csv`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                  }}
                  className="px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 disabled:opacity-50 text-emerald-200 border border-emerald-500/40 text-xs font-bold flex items-center space-x-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download CSV</span>
                </button>

                <button
                  type="button"
                  disabled={printablePass123List.length === 0}
                  onClick={() => {
                    const text = printablePass123List
                      .map((r, i) => `${i + 1}. ${r.name} (${r.empNo}) | Username: ${r.username} | Password: ${r.newPassword}`)
                      .join('\n');
                    navigator.clipboard?.writeText(text);
                    setCopiedPass123Table(true);
                    setTimeout(() => setCopiedPass123Table(false), 2000);
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-cyan-300 border border-slate-700 text-xs font-bold flex items-center space-x-1.5"
                >
                  {copiedPass123Table ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedPass123Table ? 'Copied!' : 'Copy List'}</span>
                </button>
              </div>

              <div className="flex items-center space-x-2 ml-auto">
                <button
                  type="button"
                  disabled={isResettingPass123}
                  onClick={handleOpenAndRunPass123Reset}
                  className="px-3 py-2 bg-purple-600/25 hover:bg-purple-600/35 text-purple-200 border border-purple-500/40 rounded-xl text-xs font-bold flex items-center space-x-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isResettingPass123 ? 'animate-spin' : ''}`} />
                  <span>Re-Scan</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPass123ResetModal(false)}
                  className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-semibold"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* All Users Printable Excel Sheet Modal (User ID & Password Master Sheet) */}
      {showAllCredsExcelModal && canManageCredentials && createPortal(
        <div
          className="fixed inset-0 bg-slate-950/85 backdrop-blur-sm z-[76] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setShowAllCredsExcelModal(false)}
        >
          <div
            className="bg-slate-900 border border-emerald-500/40 rounded-2xl max-w-6xl w-full p-4 sm:p-6 space-y-4 shadow-2xl max-h-[92vh] flex flex-col text-slate-100"
            onClick={e => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3 shrink-0">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    Printable Excel Sheet — All Users&apos; User ID &amp; Password ({filteredAllUserCredentialRows.length} Accounts)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Download as a print-ready formatted Excel workbook (.xlsx with A4 Landscape fit-to-width setup) or print directly from this sheet.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowAllCredsExcelModal(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Filter Bar */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs shrink-0">
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={allCredsSearch}
                  onChange={e => setAllCredsSearch(e.target.value)}
                  placeholder="Filter by name, User ID, Emp No, dept..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl pl-8 pr-3 py-2 text-white placeholder-slate-400 focus:outline-none focus:border-emerald-400"
                />
              </div>
              <select
                value={allCredsRoleFilter}
                onChange={e => setAllCredsRoleFilter(e.target.value)}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-400"
              >
                <option value="All">All System Roles ({allUserCredentialRows.length})</option>
                <option value="Super Admin">Super Admin</option>
                <option value="Admin">Admin</option>
                <option value="General Manager">General Manager</option>
                <option value="HR Admin">HR Admin</option>
                <option value="Finance/Payroll Officer">Finance/Payroll Officer</option>
                <option value="Project Manager">Project Manager</option>
                <option value="Project Engineer">Project Engineer</option>
                <option value="Department Manager">Department Manager</option>
                <option value="Employee">Employee</option>
              </select>
              <select
                value={allCredsStatusFilter}
                onChange={e => setAllCredsStatusFilter(e.target.value as 'All' | 'Enabled' | 'Suspended')}
                className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-400"
              >
                <option value="All">All Access Statuses</option>
                <option value="Enabled">Enabled Only</option>
                <option value="Suspended">Suspended Only</option>
              </select>
            </div>

            {/* Printable Excel-Styled Preview Table */}
            <div className="flex-1 overflow-y-auto rounded-xl border border-slate-700 bg-white text-slate-900 p-3 sm:p-5 shadow-inner">
              <div className="border-b-2 border-[#8B1D24] pb-2.5 mb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900">
                    {company.name || 'Anupom Trading & Contracting Company'}
                  </h4>
                  <p className="text-[11px] font-bold text-[#8B1D24] uppercase tracking-wide">
                    Master User Login ID (Username) &amp; Password Printable Excel Sheet
                  </p>
                </div>
                <span className="text-[10px] font-bold uppercase bg-rose-50 text-[#8B1D24] border border-rose-200 px-2.5 py-1 rounded self-start">
                  Showing {filteredAllUserCredentialRows.length} of {allUserCredentialRows.length} Users
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-900 text-white text-[10px] uppercase">
                      <th className="py-2 px-2 border border-slate-700 text-center w-10">S.No</th>
                      <th className="py-2 px-2 border border-slate-700">Emp ID</th>
                      <th className="py-2 px-2 border border-slate-700">Employee / User Name</th>
                      <th className="py-2 px-2 border border-slate-700">Department</th>
                      <th className="py-2 px-2 border border-slate-700">System Role</th>
                      <th className="py-2 px-2 border border-slate-700 text-center">Access</th>
                      <th className="py-2 px-2 border border-slate-700">User ID (Username)</th>
                      <th className="py-2 px-2 border border-slate-700">Password</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAllUserCredentialRows.map((rec, idx) => (
                      <tr key={`${rec.accountType}-${rec.empNo}-${rec.username}-${idx}`} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                        <td className="py-1.5 px-2 border border-slate-300 text-center font-bold text-slate-600">{idx + 1}</td>
                        <td className="py-1.5 px-2 border border-slate-300 font-mono font-bold text-amber-800 whitespace-nowrap">{rec.empNo}</td>
                        <td className="py-1.5 px-2 border border-slate-300">
                          <span className="font-bold text-slate-900 block">{rec.name}</span>
                          {rec.designation && <span className="text-[10px] text-slate-500">{rec.designation}</span>}
                        </td>
                        <td className="py-1.5 px-2 border border-slate-300 text-slate-700">{rec.department || '-'}</td>
                        <td className="py-1.5 px-2 border border-slate-300 text-slate-700">{rec.role}</td>
                        <td className="py-1.5 px-2 border border-slate-300 text-center font-bold">
                          <span className={rec.loginStatus === 'Enabled' ? 'text-emerald-700' : 'text-rose-700'}>
                            {rec.loginStatus}
                          </span>
                        </td>
                        <td className="py-1.5 px-2 border border-slate-300 font-mono font-bold text-sky-800 bg-sky-50 whitespace-nowrap">{rec.username}</td>
                        <td className="py-1.5 px-2 border border-slate-300 font-mono font-bold text-emerald-800 bg-emerald-50 whitespace-nowrap">{rec.password}</td>
                      </tr>
                    ))}
                    {filteredAllUserCredentialRows.length === 0 && (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-500 border border-slate-300">
                          No matching user accounts found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Footer Controls */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={filteredAllUserCredentialRows.length === 0}
                  onClick={() => {
                    exportAllUserCredentialsToExcel(filteredAllUserCredentialRows, {
                      companyName: company.name,
                      generatedBy: currentUser?.name || currentRole || 'HR Admin'
                    });
                    setRoleMessage(`✓ Downloaded Printable Excel Sheet (.xlsx) for ${filteredAllUserCredentialRows.length} users.`);
                  }}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white text-xs font-extrabold flex items-center space-x-1.5 shadow-lg"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Download Printable Excel (.xlsx)</span>
                </button>

                <button
                  type="button"
                  disabled={filteredAllUserCredentialRows.length === 0}
                  onClick={() => printAllUsersExcelSheet(filteredAllUserCredentialRows)}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-extrabold flex items-center space-x-1.5 shadow-lg"
                >
                  <Printer className="w-4 h-4" />
                  <span>Print Sheet (A4 Landscape)</span>
                </button>

                <button
                  type="button"
                  disabled={filteredAllUserCredentialRows.length === 0}
                  onClick={() => {
                    const headers = ['S.No', 'Emp ID', 'Employee Name', 'Department', 'Designation', 'Role', 'Account Type', 'Access', 'User ID', 'Password'];
                    const csvCell = (val: unknown) => `"${sanitizeCsvCell(val, true).replace(/"/g, '""')}"`;
                    const lines = filteredAllUserCredentialRows.map((r, i) =>
                      [
                        csvCell(i + 1),
                        csvCell(r.empNo),
                        csvCell(r.name),
                        csvCell(r.department),
                        csvCell(r.designation),
                        csvCell(r.role),
                        csvCell(r.accountType),
                        csvCell(r.loginStatus),
                        csvCell(r.username),
                        csvCell(r.password)
                      ].join(',')
                    );
                    const uri = 'data:text/csv;charset=utf-8,' + encodeURIComponent([headers.join(','), ...lines].join('\n'));
                    const link = document.createElement('a');
                    link.href = uri;
                    link.download = `${getCompanySlug(company?.name)}_All_Users_ID_Password_${getQatarTodayISO()}.csv`;
                    document.body.appendChild(link);
                    link.click();
                    document.body.removeChild(link);
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-emerald-300 border border-slate-700 text-xs font-bold flex items-center space-x-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>

                <button
                  type="button"
                  disabled={filteredAllUserCredentialRows.length === 0}
                  onClick={() => {
                    const header = 'S.No\tEmp ID\tName\tDepartment\tRole\tAccess\tUser ID\tPassword';
                    const body = filteredAllUserCredentialRows
                      .map((r, i) => `${i + 1}\t${r.empNo}\t${r.name}\t${r.department}\t${r.role}\t${r.loginStatus}\t${r.username}\t${r.password}`)
                      .join('\n');
                    navigator.clipboard?.writeText(`${header}\n${body}`);
                    setCopiedAllCredsSheet(true);
                    setTimeout(() => setCopiedAllCredsSheet(false), 2000);
                  }}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-cyan-300 border border-slate-700 text-xs font-bold flex items-center space-x-1.5"
                >
                  {copiedAllCredsSheet ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedAllCredsSheet ? 'Copied!' : 'Copy for Excel'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowAllCredsExcelModal(false)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white rounded-xl text-xs font-semibold ml-auto"
              >
                Close
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Employee Career Change Modal (Position, Salary, Department) */}
      {careerChangeEmp && (
        <EmployeeCareerChangeModal
          isOpen={!!careerChangeEmp}
          onClose={() => setCareerChangeEmp(null)}
          employee={careerChangeEmp}
          departments={departments}
          designations={designations}
          currentRole={currentRole}
          currentUserName={currentUser?.name || 'HR Admin'}
          onSave={(record) => {
            addCareerHistoryRecord(record);
            if (selectedEmployee && (selectedEmployee.id === record.employeeId || selectedEmployee.empNo === record.employeeNumber)) {
              const today = new Date().toISOString().split('T')[0];
              if (record.approvalStatus === 'Approved' && record.effectiveDate <= today) {
                setSelectedEmployee(prev => {
                  if (!prev) return prev;
                  const updated = { ...prev };
                  if (record.newPosition) updated.designation = record.newPosition;
                  if (record.newDepartment) updated.department = record.newDepartment;
                  if (record.newProject !== undefined) updated.project = record.newProject;
                  if (record.newBasicSalary !== undefined) updated.basicSalary = record.newBasicSalary;
                  if (record.newAllowances?.housing !== undefined) updated.housingAllowance = record.newAllowances.housing;
                  if (record.newAllowances?.transport !== undefined) updated.transportAllowance = record.newAllowances.transport;
                  if (record.newAllowances?.food !== undefined) updated.foodAllowance = record.newAllowances.food;
                  if (record.newAllowances?.ot !== undefined) updated.otAllowance = record.newAllowances.ot;
                  if (record.newAllowances?.other !== undefined) updated.otherAllowance = record.newAllowances.other;
                  if (record.newTotalSalary !== undefined) updated.grossSalary = record.newTotalSalary;
                  return updated;
                });
              }
            }
            setDocSyncMessage(`✓ Career change recorded for ${record.employeeName} (${record.changeType}: ${record.reason})! Status: ${record.approvalStatus}.`);
          }}
        />
      )}

      {/* Birthday Celebration Modal for Selected Employee */}
      {showBirthdayModalForSelected && selectedEmployee && (
        <BirthdayCelebrationModal
          isOpen={showBirthdayModalForSelected}
          onClose={() => setShowBirthdayModalForSelected(false)}
          celebrantEmployee={selectedEmployee}
          isSelfCelebration={selectedEmployee.id === currentUser?.id || selectedEmployee.empNo === currentUser?.empNo}
        />
      )}

      {/* Inline Vehicle & Asset Return Modal from Employee Directory Profile */}
      {returningCustodyItem && selectedEmployee && createPortal(
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-sm">
          <form onSubmit={handleConfirmInlineCustodyReturn} className="bg-slate-900 border border-slate-700 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center space-x-2">
                <RotateCcw className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="text-sm font-bold text-white">Return Vehicle / Asset to Store</h3>
                  <p className="text-[11px] text-slate-400">
                    {returningCustodyItem.itemCode}{returningCustodyItem.plateNumber ? ` (${returningCustodyItem.plateNumber})` : ''} — {returningCustodyItem.itemName}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setReturningCustodyItem(null)} className="text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 text-slate-300">
                Returning from: <strong className="text-white">{selectedEmployee.name}</strong> (#{selectedEmployee.empNo})
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Return Date</label>
                  <input
                    type="date"
                    value={custodyReturnDate}
                    onChange={e => setCustodyReturnDate(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100 font-mono"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Return Condition</label>
                  <select
                    value={custodyReturnCondition}
                    onChange={e => setCustodyReturnCondition(e.target.value as 'New' | 'Good' | 'Fair' | 'Damaged')}
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100 font-semibold"
                  >
                    <option value="New">New / Like New</option>
                    <option value="Good">Good</option>
                    <option value="Fair">Fair</option>
                    <option value="Damaged">Damaged / Needs Service</option>
                  </select>
                </div>
              </div>

              {returningCustodyItem.isVehicle && (
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">Return Odometer Reading (km)</label>
                  <input
                    type="number"
                    min={0}
                    value={custodyReturnOdometer}
                    onChange={e => setCustodyReturnOdometer(e.target.value)}
                    placeholder="Enter vehicle mileage on return..."
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100 font-mono"
                  />
                </div>
              )}

              <div>
                <label className="block text-slate-400 font-semibold mb-1">Inspection &amp; Handover Notes</label>
                <textarea
                  rows={2}
                  value={custodyReturnNotes}
                  onChange={e => setCustodyReturnNotes(e.target.value)}
                  placeholder="Keys, Istimara, condition inspection remarks..."
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-2 text-slate-100"
                />
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => setReturningCustodyItem(null)}
                className="px-3 py-1.5 text-xs text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow cursor-pointer"
              >
                Confirm Return &amp; Sync Custody
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}

      <BulkClientAssignModal
        open={showBulkClientModal}
        onClose={() => setShowBulkClientModal(false)}
        employees={employees}
        company={company}
        clients={opsClients}
        sites={opsSites}
        assignments={opsAssignments}
        actorName={currentUser?.name || currentRole}
        onApplyEmployeePatch={(empId, patch) => updateEmployee(empId, patch)}
        onCompleted={msg => {
          setAddSuccessToast(msg);
          setTimeout(() => setAddSuccessToast(null), 9000);
        }}
      />

    </div>
  );
};
