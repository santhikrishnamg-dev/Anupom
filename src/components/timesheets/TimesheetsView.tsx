import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Plus,
  Users,
  FileSpreadsheet,
  Fingerprint,
  Printer,
  Settings,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Lock,
  RotateCcw,
  Save,
  Upload,
  History,
  Trash2,
  Download,
  Search,
  Send,
  ShieldCheck,
  X,
  FileText,
  Sparkles,
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import type { Employee } from '../../types';
import type {
  ClientAttachment,
  ClientRecord,
  ClientSiteRecord,
  EmployeeAssignmentRecord,
  ShiftTemplateRecord,
  TimesheetAttendanceFlag,
  TimesheetAuditEntry,
  TimesheetDailyLine,
  TimesheetRecord,
  TimesheetSettings,
  TimesheetStatus,
} from '../../types/operationsTypes';
import {
  areAllClientsContractorApproved,
  buildDefaultPeriodLines,
  canEditTimesheetDirectly,
  DEFAULT_TIMESHEET_SETTINGS,
  formatPerformancePeriodLabel,
  getCalendarMonthPeriod,
  getDayShortLabel,
  getTimesheetId,
  isTimesheetReadyForPayrollAndBilling,
  recalculateTimesheetLines,
  roundHours,
  syncClientApprovalsMap,
  validateDayLineOverlaps,
} from '../../utils/timesheetEngine';
import { enumerateISODates, getQatarTodayISO } from '../../utils/qatarDateMoney';
import { isEmployeeActiveForDirectory } from '../../utils/monthlyInvoiceEngine';
import { convertParsedRowToDailyLine, exportTimesheetToExcel, type TimesheetExcelParseResult } from '../../utils/timesheetExcelUtils';
import {
  printBatchTimesheetsA4,
  printConsolidatedTimesheetsA4,
  printSingleTimesheetA4,
  type TimesheetPrintOptions,
} from '../../utils/timesheetPrintUtils';
import {
  downloadConsolidatedTimesheetPdf,
  downloadIndividualTimesheetsPdf,
  downloadIndividualTimesheetsZip,
} from '../../utils/timesheetPdfExporter';
import { exportTimesheetsBatchExcel } from '../../utils/timesheetBatchExcel';
import { TimesheetPrintOptionsModal, type TimesheetExportRequest } from './TimesheetPrintOptionsModal';
import {
  areAllClientsApprovedForInvoicing,
  approveClientLinesForInvoicing,
  bulkApproveClientBatchForInvoicing,
  getClientDisplayStatus,
  getDisplayTimesheetStatus,
  getWorkedClientIds,
  markTimesheetSentToClient,
  recordTimesheetPrintEvent,
  reopenTimesheetWithReason,
  WORKFLOW_STEPS,
} from '../../utils/timesheetWorkflow';
import {
  loadTimesheetSettings,
  saveTimesheetRecord,
  saveTimesheetRecordsBatch,
  saveTimesheetSettings,
} from '../../services/manpowerOperationsService';
import {
  subscribeClientCatalog,
  subscribeOpsSyncState,
  subscribeShiftTemplates,
  subscribeTimesheetsByPeriod,
  type OpsSyncState,
} from '../../services/operationsLiveSync';
import {
  buildStandardEightPlusOneTimesheets,
  isOutsideSponsoredEmployee,
} from '../../utils/standardTimesheetGenerator';
import {
  isTimesheetEligibleForQuickApprove,
} from '../../utils/timesheetApprovalUtils';
import { resolveEmployeeHourlyRateOnDate } from '../../utils/hourlyPayrollEngine';
import {
  buildLiveAttendanceTimesheets,
  mergeAttendanceIntoTimesheet,
} from '../../utils/attendanceRealtimeBridge';
import type { EmployeeRateHistoryRecord } from '../../types/operationsTypes';
import { TimesheetSettingsModal } from './TimesheetSettingsModal';
import { TimesheetBulkSiteModal, type BulkSiteEntryPayload } from './TimesheetBulkSiteModal';
import { TimesheetExcelModal } from './TimesheetExcelModal';
import { TimesheetHeaderCard } from './TimesheetHeaderCard';
import { TimesheetSignatureSection } from './TimesheetSignatureSection';
import { ClientApprovalModal, type ClientApprovalModalPayload } from './ClientApprovalModal';
import { ShiftTemplatesModal } from './ShiftTemplatesModal';
import { ApplyDefaultTimeModal } from './ApplyDefaultTimeModal';

const MAX_SIGNED_BYTES = 300 * 1024;

function makeAudit(
  actorName: string,
  actorRole: string,
  action: TimesheetAuditEntry['action'],
  summary: string,
  extra?: { reason?: string; clientId?: string }
): TimesheetAuditEntry {
  return {
    id: `tsaud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    actorName,
    actorRole,
    action,
    summary,
    reason: extra?.reason,
    clientId: extra?.clientId,
  };
}

export const TimesheetsView: React.FC = () => {
  const {
    employees = [],
    projects = [],
    holidays = [],
    attendanceRecords = [],
    leaveRequests = [],
    company,
    currentUser,
    currentRole,
    canViewSalary,
    getUserSubModuleAccess,
  } = useHR();

  const actorName = currentUser?.name || currentRole || 'User';
  const actorRole = String(currentRole || 'User');

  // Permissions
  const isSuperOrAdmin = currentRole === 'Super Admin' || currentRole === 'General Manager';
  const canApproveSupervisor =
    isSuperOrAdmin ||
    currentRole === 'HR Admin' ||
    currentRole === 'Project Manager' ||
    currentRole === 'Site In-Charge' ||
    getUserSubModuleAccess('ts-supervisor-approve', 'timesheets', currentUser, currentRole) === 'edit';
  const canApproveContractor =
    isSuperOrAdmin ||
    currentRole === 'HR Admin' ||
    currentRole === 'Finance/Payroll Officer' ||
    getUserSubModuleAccess('ts-contractor-approve', 'timesheets', currentUser, currentRole) === 'edit';
  const canReopen =
    isSuperOrAdmin ||
    currentRole === 'HR Admin' ||
    currentRole === 'Finance/Payroll Officer' ||
    getUserSubModuleAccess('ts-reopen', 'timesheets', currentUser, currentRole) === 'edit';

  // Period selector (defaults to current Qatar calendar month)
  const todayIso = getQatarTodayISO();
  const [periodMonth, setPeriodMonth] = useState(() => todayIso.slice(0, 7)); // YYYY-MM
  const defaultPeriod = useMemo(() => {
    const [y, m] = periodMonth.split('-').map(Number);
    return getCalendarMonthPeriod(y || 2026, m || 12);
  }, [periodMonth]);
  const [periodStart, setPeriodStart] = useState(defaultPeriod.periodStart);
  const [periodEnd, setPeriodEnd] = useState(defaultPeriod.periodEnd);

  useEffect(() => {
    setPeriodStart(defaultPeriod.periodStart);
    setPeriodEnd(defaultPeriod.periodEnd);
  }, [defaultPeriod.periodStart, defaultPeriod.periodEnd]);

  const periodLabel = formatPerformancePeriodLabel(periodStart, periodEnd);

  // Data state
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [sites, setSites] = useState<ClientSiteRecord[]>([]);
  const [assignments, setAssignments] = useState<EmployeeAssignmentRecord[]>([]);
  const [rateHistory, setRateHistory] = useState<EmployeeRateHistoryRecord[]>([]);
  const [shiftTemplates, setShiftTemplates] = useState<ShiftTemplateRecord[]>([]);
  const [timesheets, setTimesheets] = useState<TimesheetRecord[]>([]);
  const [settings, setSettings] = useState<TimesheetSettings>(DEFAULT_TIMESHEET_SETTINGS);

  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [checkedEmpIds, setCheckedEmpIds] = useState<string[]>([]);
  const [filterClientId, setFilterClientId] = useState<string>('');
  const [filterSiteId, setFilterSiteId] = useState<string>('');
  const [filterStatus, setFilterStatus] = useState<string>('All');
  const [search, setSearch] = useState('');

  // Quick fill bar state
  const [qfClientId, setQfClientId] = useState<string>('');
  const [qfSiteId, setQfSiteId] = useState<string>('');
  const [qfDirectMode, setQfDirectMode] = useState<boolean>(true);
  const [qfDirectHours, setQfDirectHours] = useState<number>(8);
  const [qfTimeIn, setQfTimeIn] = useState<string>('08:00');
  const [qfTimeOut, setQfTimeOut] = useState<string>('17:00');
  const [qfBreak, setQfBreak] = useState<number>(1);
  const [isApplyingStdShift, setIsApplyingStdShift] = useState(false);

  // Active editable draft
  const [draft, setDraft] = useState<TimesheetRecord | null>(null);
  const [overlapErrors, setOverlapErrors] = useState<string[]>([]);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Modals
  const [showSettings, setShowSettings] = useState(false);
  const [showShiftTemplates, setShowShiftTemplates] = useState(false);
  const [showApplyDefaultTime, setShowApplyDefaultTime] = useState(false);
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [showExcelModal, setShowExcelModal] = useState(false);
  const [showReopenModal, setShowReopenModal] = useState(false);
  const [reopenTargetClient, setReopenTargetClient] = useState<{ id: string; name: string } | null>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [printClientFilter, setPrintClientFilter] = useState<string>('');
  const [printModalMode, setPrintModalMode] = useState<'single' | 'batch' | null>(null);
  const [approvalModal, setApprovalModal] = useState<{
    mode: 'single' | 'bulk';
    clientId: string;
    clientName: string;
    siteName?: string;
    employeeCount?: number;
  } | null>(null);

  // Live sync & pagination state (Task 2)
  const [syncState, setSyncState] = useState<OpsSyncState>({ status: 'synced' });
  const [tsHasMore, setTsHasMore] = useState(false);
  const [isSavingLiveAtt, setIsSavingLiveAtt] = useState(false);
  const [activeDraftLiveAttCount, setActiveDraftLiveAttCount] = useState(0);
  const tsLoadMoreRef = React.useRef<() => void>(() => {});

  useEffect(() => subscribeOpsSyncState(setSyncState), []);

  useEffect(() => {
    const unsubCatalog = subscribeClientCatalog({
      onClients: setClients,
      onSites: setSites,
      onAssignments: setAssignments,
      onRateHistory: setRateHistory,
      onError: err => setBanner({ kind: 'error', text: err.message }),
    });
    const unsubTemplates = subscribeShiftTemplates({
      onData: setShiftTemplates,
      onError: err => setBanner({ kind: 'error', text: err.message }),
    });
    loadTimesheetSettings()
      .then(setSettings)
      .catch(() => {});
    return () => {
      unsubCatalog();
      unsubTemplates();
    };
  }, []);

  useEffect(() => {
    const sub = subscribeTimesheetsByPeriod({
      periodKey: periodMonth,
      pageSize: 100,
      onData: (rows, meta) => {
        setTimesheets(rows);
        setTsHasMore(meta.hasMore);
      },
      onError: err => setBanner({ kind: 'error', text: err.message }),
    });
    tsLoadMoreRef.current = sub.loadMore;
    return () => sub.unsubscribe();
  }, [periodMonth]);

  const flash = (kind: 'success' | 'error' | 'info', text: string) => {
    setBanner({ kind, text });
    setTimeout(() => setBanner(null), 5500);
  };

  const approvedLeaveDatesForEmp = (empId: string): Set<string> => {
    const set = new Set<string>();
    for (const lr of leaveRequests || []) {
      if (lr.employeeId !== empId) continue;
      if (!String(lr.status || '').toLowerCase().includes('approved')) continue;
      const dates = enumerateISODates(String(lr.startDate || '').slice(0, 10), String(lr.endDate || lr.startDate || '').slice(0, 10));
      dates.forEach(d => set.add(d));
    }
    return set;
  };

  const buildOrLoadSheetForEmployee = (emp: Employee, sourceList: TimesheetRecord[] = timesheets): TimesheetRecord => {
    const id = getTimesheetId(emp.id, periodStart, periodEnd);
    const existing = sourceList.find(t => t.id === id);
    if (existing) return existing;

    const rawLines = buildDefaultPeriodLines({
      employeeId: emp.id,
      periodStart,
      periodEnd,
      assignments,
      fallbackClient: {
        clientId: emp.clientId,
        clientName: emp.clientName,
        siteId: emp.siteId,
        siteName: emp.siteName,
      },
      holidays,
      defaultBreakHours: settings.defaultBreakHours,
      approvedLeaveDates: approvedLeaveDatesForEmp(emp.id),
    });

    const calc = recalculateTimesheetLines(rawLines, holidays, settings, {
      isShiftWorker: emp.isShiftWorker,
      isRamadanEligible: true,
    });
    const now = new Date().toISOString();
    return {
      id,
      employeeId: emp.id,
      empNo: emp.empNo,
      employeeName: emp.name,
      qid: emp.qid || '',
      designation: emp.designation || '',
      billingDesignation: emp.billingDesignation || emp.designation || '',
      payType: emp.payType || 'Hourly',
      isShiftWorker: emp.isShiftWorker,
      isRamadanEligible: true,
      periodKey: periodMonth,
      periodStart,
      periodEnd,
      periodLabel,
      primaryClientId: emp.clientId,
      primaryClientName: emp.clientName,
      primarySiteId: emp.siteId,
      primarySiteName: emp.siteName,
      lines: calc.lines,
      totals: calc.totals,
      clientSummaries: calc.clientSummaries,
      clientApprovals: syncClientApprovalsMap(calc.clientSummaries),
      status: 'Draft',
      auditLog: [makeAudit(actorName, actorRole, 'CREATED', `Initialized timesheet for ${periodLabel}`)],
      createdAt: now,
      updatedAt: now,
      updatedBy: actorName,
    };
  };

  const activeEmployees = useMemo(
    () => employees.filter(isEmployeeActiveForDirectory),
    [employees]
  );

  const activeEmployeeIdSet = useMemo(
    () => new Set(activeEmployees.map(e => e.id)),
    [activeEmployees]
  );

  // Auto-select first active employee so individual timesheet displays immediately
  useEffect(() => {
    if (activeEmployees.length === 0) {
      if (selectedEmpId) setSelectedEmpId('');
      return;
    }
    if (!selectedEmpId || !activeEmployeeIdSet.has(selectedEmpId)) {
      setSelectedEmpId(activeEmployees[0].id);
    }
  }, [activeEmployees, activeEmployeeIdSet, selectedEmpId]);

  // Live real-time merge of Attendance & Clock records into period timesheets (pure, no Firestore write on render)
  const liveAttendanceMerged = useMemo(
    () =>
      buildLiveAttendanceTimesheets({
        employees: activeEmployees,
        attendanceRecords,
        existingTimesheets: timesheets,
        periodStart,
        periodEnd,
        assignments,
        holidays,
        settings,
        leaveRequests,
      }),
    [activeEmployees, attendanceRecords, timesheets, periodStart, periodEnd, assignments, holidays, settings, leaveRequests]
  );

  const activeSavedSheet = useMemo(
    () =>
      selectedEmpId
        ? timesheets.find(
            t =>
              t.employeeId === selectedEmpId &&
              t.periodStart === periodStart &&
              t.periodEnd === periodEnd
          )
        : undefined,
    [timesheets, selectedEmpId, periodStart, periodEnd]
  );

  // Select employee & load draft when period/selection/saved-sheet/attendance changes, auto-picking up live Attendance updates
  useEffect(() => {
    if (!selectedEmpId) {
      setDraft(null);
      setActiveDraftLiveAttCount(0);
      return;
    }
    const emp = employees.find(e => e.id === selectedEmpId);
    if (!emp) return;
    const base = buildOrLoadSheetForEmployee(emp);
    const merged = mergeAttendanceIntoTimesheet({
      sheet: base,
      attendanceRecords,
      holidays,
      settings,
      employee: emp,
    });
    setDraft(merged.sheet);
    setActiveDraftLiveAttCount(merged.updatedLineCount);
    setQfClientId(merged.sheet.primaryClientId || emp.clientId || '');
    setQfSiteId(merged.sheet.primarySiteId || emp.siteId || '');
    setOverlapErrors(validateDayLineOverlaps(merged.sheet.lines));
    setPrintClientFilter('');
  }, [selectedEmpId, periodStart, periodEnd, activeSavedSheet, attendanceRecords, holidays, settings]);

  const periodSheets = useMemo(
    () => timesheets.filter(t => t.periodStart === periodStart && t.periodEnd === periodEnd),
    [timesheets, periodStart, periodEnd]
  );

  // Live merged sheets include ALL saved timesheets + real-time Attendance & Clock sheets
  // (including employees whose timesheet hasn't been saved to Firestore yet)
  const effectivePeriodSheets = useMemo(
    () =>
      liveAttendanceMerged.timesheets.filter(
        t => t.periodStart === periodStart && t.periodEnd === periodEnd
      ),
    [liveAttendanceMerged.timesheets, periodStart, periodEnd]
  );

  const liveChangedEmpIds = useMemo(
    () => new Set(liveAttendanceMerged.changedSheets.map(s => s.employeeId)),
    [liveAttendanceMerged.changedSheets]
  );

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeEmployees.filter(emp => {
      const sheet = effectivePeriodSheets.find(s => s.employeeId === emp.id);
      if (
        filterClientId &&
        emp.clientId !== filterClientId &&
        !sheet?.lines.some(
          l => l.clientId === filterClientId && l.attendanceFlag === 'Work' && (l.totalHours || 0) > 0
        )
      ) {
        return false;
      }
      if (
        filterSiteId &&
        emp.siteId !== filterSiteId &&
        !sheet?.lines.some(
          l => l.siteId === filterSiteId && l.attendanceFlag === 'Work' && (l.totalHours || 0) > 0
        )
      ) {
        return false;
      }
      if (filterStatus !== 'All') {
        const displaySt = sheet ? getDisplayTimesheetStatus(sheet) : 'Draft';
        if (displaySt !== filterStatus && (sheet?.status || 'Draft') !== filterStatus) return false;
      }
      if (!q) return true;
      return (
        emp.name.toLowerCase().includes(q) ||
        emp.empNo.toLowerCase().includes(q) ||
        (emp.qid || '').toLowerCase().includes(q)
      );
    });
  }, [activeEmployees, effectivePeriodSheets, filterClientId, filterSiteId, filterStatus, search]);

  const kpis = useMemo(() => {
    const readyCount = effectivePeriodSheets.filter(s => s.syncStatus !== 'unsynced' && areAllClientsApprovedForInvoicing(s)).length;
    const totalHours = roundHours(effectivePeriodSheets.reduce((acc, s) => acc + (s.totals?.totalHours || 0), 0));
    const warnings = effectivePeriodSheets.reduce((acc, s) => acc + (s.totals?.warningDaysCount || 0), 0);
    return { count: effectivePeriodSheets.length, readyCount, totalHours, warnings };
  }, [effectivePeriodSheets]);

  const editGuard = draft ? canEditTimesheetDirectly(draft) : { allowed: false, reason: '' };
  const isEditable = Boolean(draft && editGuard.allowed);
  const canViewSalaryFields = canViewSalary(currentRole, currentUser);
  const selectedEmployeeObj = useMemo(
    () => (selectedEmpId ? employees.find(e => e.id === selectedEmpId) : undefined),
    [employees, selectedEmpId]
  );
  const effectiveHourlyRate = useMemo(() => {
    if (!selectedEmployeeObj || !canViewSalaryFields) return null;
    return resolveEmployeeHourlyRateOnDate(selectedEmployeeObj, periodEnd || periodStart, rateHistory);
  }, [selectedEmployeeObj, canViewSalaryFields, periodEnd, periodStart, rateHistory]);
  const showNightOtColumn = Boolean(draft && (draft.totals.nightOtHours > 0 || draft.lines.some(l => l.nightOtHours > 0)));
  const distinctClientsInDraft = useMemo(() => {
    if (!draft) return [];
    const seen = new Map<string, string>();
    for (const s of draft.clientSummaries) {
      if (s.clientId && s.clientId !== '__unassigned__') seen.set(s.clientId, s.clientName);
    }
    return Array.from(seen.entries()).map(([id, name]) => ({ id, name }));
  }, [draft]);

  const applyRecalc = (base: TimesheetRecord, nextLines: TimesheetDailyLine[]): TimesheetRecord => {
    const calc = recalculateTimesheetLines(nextLines, holidays, settings, {
      isShiftWorker: base.isShiftWorker,
      isRamadanEligible: base.isRamadanEligible,
    });
    const errors = validateDayLineOverlaps(calc.lines);
    setOverlapErrors(errors);
    return {
      ...base,
      lines: calc.lines,
      totals: calc.totals,
      clientSummaries: calc.clientSummaries,
      clientApprovals: syncClientApprovalsMap(calc.clientSummaries, base.clientApprovals),
    };
  };

  const handleUpdateLine = (lineId: string, patch: Partial<TimesheetDailyLine>) => {
    if (!draft || !isEditable) return;
    const nextLines = draft.lines.map(ln => (ln.id === lineId ? { ...ln, ...patch } : ln));
    setDraft(applyRecalc(draft, nextLines));
  };

  const handleSplitLineForDate = (sourceLine: TimesheetDailyLine) => {
    if (!draft || !isEditable) return;
    const newLine: TimesheetDailyLine = {
      ...sourceLine,
      id: `ln-${sourceLine.date}-${Date.now()}`,
      timeIn: '',
      timeOut: '',
      breakHours: 0,
      directEntry: false,
      directHoursEntry: 0,
      totalHours: 0,
      normalHours: 0,
      normalOtHours: 0,
      nightOtHours: 0,
      fridayOtHours: 0,
      holidayOtHours: 0,
      remarks: 'Split shift',
      source: 'Manual',
    };
    const idx = draft.lines.findIndex(l => l.id === sourceLine.id);
    const nextLines = [...draft.lines];
    nextLines.splice(idx + 1, 0, newLine);
    setDraft(applyRecalc(draft, nextLines));
  };

  const handleRemoveLine = (lineId: string) => {
    if (!draft || !isEditable) return;
    const target = draft.lines.find(l => l.id === lineId);
    if (!target) return;
    const sameDayCount = draft.lines.filter(l => l.date === target.date).length;
    if (sameDayCount <= 1) return; // keep at least one row per date
    setDraft(applyRecalc(draft, draft.lines.filter(l => l.id !== lineId)));
  };

  const handleSaveDraft = async () => {
    if (!draft) return;
    const errors = validateDayLineOverlaps(draft.lines);
    if (errors.length > 0) {
      setOverlapErrors(errors);
      flash('error', 'Resolve duplicate or overlapping entries before saving.');
      return;
    }
    const now = new Date().toISOString();
    const primarySummary = draft.clientSummaries.find(s => s.clientId !== '__unassigned__');
    const updated: TimesheetRecord = {
      ...draft,
      primaryClientId: primarySummary?.clientId || draft.primaryClientId,
      primaryClientName: primarySummary?.clientName || draft.primaryClientName,
      primarySiteId: primarySummary?.siteId && primarySummary.siteId !== '__all__' ? primarySummary.siteId : draft.primarySiteId,
      primarySiteName: primarySummary?.siteName && primarySummary.siteName !== 'All / Unassigned Site' ? primarySummary.siteName : draft.primarySiteName,
      updatedAt: now,
      updatedBy: actorName,
      auditLog: [...draft.auditLog, makeAudit(actorName, actorRole, 'UPDATED', `Saved timesheet (${draft.totals.totalHours.toFixed(2)} hrs)`)],
    };
    try {
      await saveTimesheetRecord(updated);
      setDraft({ ...updated, syncStatus: 'synced' });
      flash('success', `Saved timesheet for ${updated.employeeName}.`);
    } catch (err: any) {
      setDraft({ ...updated, syncStatus: 'unsynced' });
      flash('error', err?.message || 'Not synced — failed to save timesheet.');
    }
  };

  const handleEmployeeSign = async (signatureDataUrl: string, signerName: string) => {
    if (!draft) return;
    const now = new Date().toISOString();
    const updated: TimesheetRecord = {
      ...draft,
      employeeSignedBy: signerName,
      employeeSignedAt: now,
      employeeSignatureDataUrl: signatureDataUrl,
      updatedAt: now,
      updatedBy: actorName,
      auditLog: [...draft.auditLog, makeAudit(actorName, actorRole, 'UPDATED', `Employee signature recorded (${signerName})`)],
    };
    try {
      await saveTimesheetRecord(updated);
      setDraft({ ...updated, syncStatus: 'synced' });
      flash('success', `Employee signature saved for ${draft.employeeName}.`);
    } catch (err: any) {
      flash('error', err?.message || 'Not synced — employee signature was not saved.');
    }
  };

  const handleClearEmployeeSign = async () => {
    if (!draft) return;
    const now = new Date().toISOString();
    const updated: TimesheetRecord = {
      ...draft,
      employeeSignedBy: undefined,
      employeeSignedAt: undefined,
      employeeSignatureDataUrl: undefined,
      updatedAt: now,
      updatedBy: actorName,
      auditLog: [...draft.auditLog, makeAudit(actorName, actorRole, 'UPDATED', 'Cleared employee signature')],
    };
    try {
      await saveTimesheetRecord(updated);
      setDraft({ ...updated, syncStatus: 'synced' });
    } catch (err: any) {
      flash('error', err?.message || 'Not synced — could not clear signature.');
    }
  };

  const handleQuickFillRegularDays = (onlyBlank: boolean) => {
    if (!draft || !isEditable) return;
    const cli = clients.find(c => c.id === qfClientId);
    const site = sites.find(s => s.id === qfSiteId);
    let filled = 0;
    const nextLines = draft.lines.map(ln => {
      if (ln.dayType !== 'Regular' || ln.attendanceFlag !== 'Work') return ln;
      const isBlank = !ln.timeIn && !ln.timeOut && !ln.directHoursEntry;
      if (onlyBlank && !isBlank) return ln;
      filled += 1;
      return {
        ...ln,
        clientId: cli?.id ?? ln.clientId,
        clientName: cli?.name ?? ln.clientName,
        siteId: site?.id ?? ln.siteId,
        siteName: site?.name ?? ln.siteName,
        directEntry: qfDirectMode,
        directHoursEntry: qfDirectMode ? qfDirectHours : 0,
        timeIn: qfDirectMode ? '' : qfTimeIn,
        timeOut: qfDirectMode ? '' : qfTimeOut,
        breakHours: qfDirectMode ? 0 : qfBreak,
      };
    });
    setDraft(applyRecalc(draft, nextLines));
    flash('info', `Filled ${filled} regular day(s). Review and click Save to persist.`);
  };

  const handleToggleSheetEntryMode = (directMode: boolean) => {
    if (!draft || !isEditable) return;
    const nextLines = draft.lines.map(ln => {
      if (ln.attendanceFlag !== 'Work') return ln;
      if (directMode && !ln.directEntry) {
        return { ...ln, directEntry: true, directHoursEntry: ln.totalHours || 0, breakHours: 0 };
      }
      if (!directMode && ln.directEntry) {
        return { ...ln, directEntry: false };
      }
      return ln;
    });
    setDraft(applyRecalc(draft, nextLines));
    setQfDirectMode(directMode);
  };

  const handleTransitionStatus = async (nextStatus: TimesheetStatus, action: TimesheetAuditEntry['action']) => {
    if (!draft) return;
    if (nextStatus === 'Submitted') {
      const errors = validateDayLineOverlaps(draft.lines);
      if (errors.length > 0) {
        setOverlapErrors(errors);
        flash('error', 'Cannot submit while overlapping entries exist.');
        return;
      }
    }
    if (nextStatus === 'Contractor Approved' && distinctClientsInDraft.length > 1 && !areAllClientsContractorApproved(draft)) {
      flash('error', 'This timesheet covers multiple clients. Approve each client section below first.');
      return;
    }
    const now = new Date().toISOString();
    const updated: TimesheetRecord = {
      ...draft,
      status: nextStatus,
      ...(nextStatus === 'Submitted' ? { submittedBy: actorName, submittedAt: now } : {}),
      ...(nextStatus === 'Supervisor Approved' ? { supervisorApprovedBy: actorName, supervisorApprovedAt: now } : {}),
      ...(nextStatus === 'Contractor Approved' ? { contractorApprovedBy: actorName, contractorApprovedAt: now } : {}),
      ...(nextStatus === 'Locked' ? { lockedBy: actorName, lockedAt: now } : {}),
      updatedAt: now,
      updatedBy: actorName,
      auditLog: [...draft.auditLog, makeAudit(actorName, actorRole, action, `Status changed to ${nextStatus}`)],
    };
    try {
      await saveTimesheetRecord(updated);
      setDraft({ ...updated, syncStatus: 'synced' });
      flash('success', `Timesheet moved to ${nextStatus}.`);
    } catch (err: any) {
      flash('error', err?.message || 'Not synced — status change failed.');
    }
  };

  const handleMarkSentToClient = async (clientId?: string) => {
    if (!draft) return;
    const res = markTimesheetSentToClient(draft, actorName, actorRole, clientId);
    if (!res.ok || !res.sheet) {
      const overlaps = validateDayLineOverlaps(draft.lines);
      if (overlaps.length > 0) setOverlapErrors(overlaps);
      flash('error', res.error || 'Could not mark sent to client.');
      return;
    }
    try {
      await saveTimesheetRecord(res.sheet);
      setDraft({ ...res.sheet, syncStatus: 'synced' });
      flash('success', `Marked as Sent to Client${clientId ? '' : ' (all pending clients)'}.`);
    } catch (err: any) {
      flash('error', err?.message || 'Not synced — could not mark Sent to Client.');
    }
  };

  const openSingleClientApproval = (clientId?: string, clientName?: string) => {
    if (!draft) return;
    const worked = getWorkedClientIds(draft);
    const eligible = clientId
      ? worked.find(c => c.clientId === clientId)
      : worked.find(c => getClientDisplayStatus(draft, c.clientId) === 'Sent to Client');
    if (!eligible) {
      flash('error', 'Mark this timesheet as "Sent to Client" first before approving for invoicing.');
      return;
    }
    if (getClientDisplayStatus(draft, eligible.clientId) !== 'Sent to Client') {
      flash(
        'error',
        `Cannot approve ${eligible.clientName}: status must be "Sent to Client" first.`
      );
      return;
    }
    setApprovalModal({
      mode: 'single',
      clientId: eligible.clientId,
      clientName: clientName || eligible.clientName,
    });
  };

  const pendingApprovableCount = useMemo(() => {
    return effectivePeriodSheets.filter(s => {
      if (!isTimesheetEligibleForQuickApprove(s, filterClientId || undefined)) return false;
      if (filterClientId && s.primaryClientId !== filterClientId && !s.lines.some(l => l.clientId === filterClientId)) {
        return false;
      }
      if (filterSiteId && s.primarySiteId !== filterSiteId && !s.lines.some(l => l.siteId === filterSiteId)) {
        return false;
      }
      return true;
    }).length;
  }, [effectivePeriodSheets, filterClientId, filterSiteId]);

  const handleOpenBulkApproveClient = () => {
    if (!filterClientId) {
      flash('error', 'Select a specific Client / Contractor filter first for bulk client approval.');
      return;
    }
    const clientObj = clients.find(c => c.id === filterClientId);
    const siteObj = filterSiteId ? sites.find(s => s.id === filterSiteId) : undefined;
    setApprovalModal({
      mode: 'bulk',
      clientId: filterClientId,
      clientName: clientObj?.name || 'Selected Client',
      siteName: siteObj?.name,
      employeeCount: pendingApprovableCount,
    });
  };

  const handleConfirmClientApproval = async (payload: ClientApprovalModalPayload) => {
    if (!approvalModal) return;
    if (approvalModal.mode === 'single') {
      if (!draft) return;
      const res = approveClientLinesForInvoicing({
        sheet: draft,
        clientId: approvalModal.clientId,
        clientName: approvalModal.clientName,
        signatoryName: payload.signatoryName,
        approvalDate: payload.approvalDate,
        signedCopyAttachment: payload.signedCopyAttachment,
        actorName,
        actorRole,
        remarks: payload.remarks,
      });
      if (!res.ok || !res.sheet) {
        throw new Error(res.error || 'Approval rejected.');
      }
      await saveTimesheetRecord(res.sheet);
      setDraft({ ...res.sheet, syncStatus: 'synced' });
      setApprovalModal(null);
      flash(
        'success',
        res.allClientsApproved
          ? `Approved ${approvalModal.clientName} — all clients approved, ready for invoicing & payroll.`
          : `Approved ${approvalModal.clientName} for invoicing. Other clients remain pending (payroll waits until all are approved).`
      );
      return;
    }

    const res = bulkApproveClientBatchForInvoicing({
      sheets: periodSheets,
      periodStart,
      periodEnd,
      clientId: approvalModal.clientId,
      clientName: approvalModal.clientName,
      siteId: filterSiteId || undefined,
      signatoryName: payload.signatoryName,
      approvalDate: payload.approvalDate,
      signedCopyAttachment: payload.signedCopyAttachment,
      actorName,
      actorRole,
    });
    if (res.error) {
      throw new Error(res.error);
    }
    if (res.approved.length === 0) {
      throw new Error(
        res.skippedNotSent > 0
          ? `No sheets in "Sent to Client" status (${res.skippedNotSent} not sent yet).`
          : 'No eligible sheets found for bulk approval.'
      );
    }
    await saveTimesheetRecordsBatch(res.approved);
    if (draft) {
      const refreshed = res.approved.find(a => a.id === draft.id);
      if (refreshed) setDraft({ ...refreshed, syncStatus: 'synced' });
    }
    setApprovalModal(null);
    flash(
      'success',
      `Approved ${res.approved.length} sheet(s) for ${approvalModal.clientName}${res.skippedNotSent ? ` (${res.skippedNotSent} skipped — not Sent to Client)` : ''}.`
    );
  };

  const handleReopen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft || !reopenReason.trim()) return;
    const res = reopenTimesheetWithReason(
      draft,
      reopenReason.trim(),
      actorName,
      actorRole,
      reopenTargetClient?.id
    );
    if (!res.ok || !res.sheet) {
      flash('error', res.error || 'Cannot reopen this timesheet.');
      return;
    }
    try {
      await saveTimesheetRecord(res.sheet);
      setDraft({ ...res.sheet, syncStatus: 'synced' });
      setReopenReason('');
      setReopenTargetClient(null);
      setShowReopenModal(false);
      flash('info', 'Timesheet reopened and recorded in audit log.');
    } catch (err: any) {
      flash('error', err?.message || 'Not synced — could not reopen timesheet.');
    }
  };

  const handleSignedCopyUpload = (e: React.ChangeEvent<HTMLInputElement>, clientId?: string) => {
    const file = e.target.files?.[0];
    if (!file || !draft) return;
    if (file.size > MAX_SIGNED_BYTES) {
      flash('error', `Signed copy must be under ${Math.round(MAX_SIGNED_BYTES / 1024)} KB.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const attachment: ClientAttachment = {
        name: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        dataUrl: String(reader.result || ''),
        uploadedAt: new Date().toISOString(),
        uploadedBy: actorName,
      };
      const updated: TimesheetRecord = clientId
        ? {
            ...draft,
            clientApprovals: {
              ...draft.clientApprovals,
              [clientId]: {
                ...(draft.clientApprovals[clientId] || { clientId, clientName: clientId, status: 'Pending' }),
                signedCopyAttachment: attachment,
              },
            },
            auditLog: [
              ...draft.auditLog,
              makeAudit(actorName, actorRole, 'ATTACHMENT_UPLOADED', `Uploaded signed copy "${file.name}"`, { clientId }),
            ],
            updatedAt: new Date().toISOString(),
            updatedBy: actorName,
          }
        : {
            ...draft,
            signedCopyAttachment: attachment,
            auditLog: [
              ...draft.auditLog,
              makeAudit(actorName, actorRole, 'ATTACHMENT_UPLOADED', `Uploaded signed copy "${file.name}"`),
            ],
            updatedAt: new Date().toISOString(),
            updatedBy: actorName,
          };
      try {
        await saveTimesheetRecord(updated);
        setDraft({ ...updated, syncStatus: 'synced' });
        flash('success', `Attached signed copy "${file.name}".`);
      } catch (err: any) {
        flash('error', err?.message || 'Not synced — could not attach signed copy.');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleImportFromAttendance = () => {
    if (!draft || !isEditable) return;
    const emp = employees.find(e => e.id === draft.employeeId);
    const merged = mergeAttendanceIntoTimesheet({
      sheet: draft,
      attendanceRecords,
      holidays,
      settings,
      employee: emp,
      forceOverwriteManual: true,
    });
    if (!merged.hasChanges) {
      flash('info', `No new attendance updates to import for ${draft.employeeName} in ${periodLabel}.`);
      return;
    }
    setDraft(merged.sheet);
    setActiveDraftLiveAttCount(merged.updatedLineCount);
    setOverlapErrors(validateDayLineOverlaps(merged.sheet.lines));
    flash('success', `Synced ${merged.updatedLineCount} day(s) from Attendance & Clock (Friday Off rules applied). Click Save to persist.`);
  };

  const handleSaveLiveAttendanceSheets = async () => {
    if (isSavingLiveAtt || liveAttendanceMerged.changedSheets.length === 0) return;
    setIsSavingLiveAtt(true);
    try {
      const now = new Date().toISOString();
      const toSave = liveAttendanceMerged.changedSheets.map(s => ({
        ...s,
        updatedAt: now,
        updatedBy: actorName,
        auditLog: [
          ...(s.auditLog || []),
          makeAudit(actorName, actorRole, 'UPDATED', `Synced live Attendance & Clock hours (${s.totals.totalHours.toFixed(2)} hrs)`),
        ],
      }));
      const saved = await saveTimesheetRecordsBatch(toSave);
      setTimesheets(saved);
      setActiveDraftLiveAttCount(0);
      flash('success', `Saved live Attendance & Clock hours to ${toSave.length} timesheet(s) (${liveAttendanceMerged.totalLinesChanged} day line(s) updated).`);
    } catch (err: any) {
      flash('error', err?.message || 'Not synced — could not save attendance updates to timesheets.');
    } finally {
      setIsSavingLiveAtt(false);
    }
  };

  const handleBulkSiteApply = async (payload: BulkSiteEntryPayload) => {
    const client = clients.find(c => c.id === payload.clientId);
    const site = sites.find(s => s.id === payload.siteId);
    if (!client) return;

    let workingList = [...timesheets];
    let updatedCount = 0;
    let skippedCount = 0;

    const pendingSaves: TimesheetRecord[] = [];
    for (const empId of payload.employeeIds) {
      const emp = employees.find(e => e.id === empId);
      if (!emp) continue;
      const sheet = buildOrLoadSheetForEmployee(emp, workingList);
      if (!canEditTimesheetDirectly(sheet).allowed) {
        skippedCount += 1;
        continue;
      }

      const newLine: TimesheetDailyLine = {
        id: `blk-${payload.date}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        date: payload.date,
        dayLabel: getDayShortLabel(payload.date),
        dayType: 'Regular',
        attendanceFlag: payload.attendanceFlag,
        clientId: client.id,
        clientName: client.name,
        siteId: site?.id,
        siteName: site?.name,
        timeIn: payload.attendanceFlag === 'Work' && !payload.directEntry ? payload.timeIn : '',
        timeOut: payload.attendanceFlag === 'Work' && !payload.directEntry ? payload.timeOut : '',
        breakHours: payload.breakHours,
        directEntry: payload.directEntry,
        directHoursEntry: payload.directEntry ? payload.directHoursEntry : 0,
        totalHours: 0,
        normalHours: 0,
        normalOtHours: 0,
        nightOtHours: 0,
        fridayOtHours: 0,
        holidayOtHours: 0,
        remarks: payload.remarks,
        source: 'Bulk',
      };

      // Replace blank default line on that date, otherwise append for split-client day
      const existingSameDay = sheet.lines.filter(l => l.date === payload.date);
      const onlyBlank =
        existingSameDay.length === 1 &&
        !existingSameDay[0].timeIn &&
        !existingSameDay[0].timeOut &&
        !existingSameDay[0].directHoursEntry;

      const candidateLines = onlyBlank
        ? sheet.lines.map(l => (l.id === existingSameDay[0].id ? newLine : l))
        : [...sheet.lines, newLine];

      if (validateDayLineOverlaps(candidateLines).length > 0) {
        skippedCount += 1;
        continue;
      }

      const calc = recalculateTimesheetLines(candidateLines, holidays, settings, {
        isShiftWorker: emp.isShiftWorker,
        isRamadanEligible: true,
      });
      const updated: TimesheetRecord = {
        ...sheet,
        lines: calc.lines,
        totals: calc.totals,
        clientSummaries: calc.clientSummaries,
        clientApprovals: syncClientApprovalsMap(calc.clientSummaries, sheet.clientApprovals),
        auditLog: [
          ...sheet.auditLog,
          makeAudit(actorName, actorRole, 'BULK_ENTRY', `Bulk entry for ${payload.date} (${client.name})`),
        ],
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      };
      pendingSaves.push(updated);
      workingList = workingList.some(x => x.id === updated.id)
        ? workingList.map(x => (x.id === updated.id ? updated : x))
        : [updated, ...workingList];
      updatedCount += 1;
    }

    if (pendingSaves.length === 0) {
      flash('info', skippedCount > 0 ? `Skipped ${skippedCount} locked or overlapping timesheet(s).` : 'No matching employees to update.');
      return;
    }
    try {
      await saveTimesheetRecordsBatch(pendingSaves);
      flash('success', `Bulk entry applied to ${updatedCount} employee(s)${skippedCount ? `, skipped ${skippedCount} (locked or overlapping)` : ''}.`);
    } catch (err: any) {
      flash('error', err?.message || 'Not synced — bulk entry was not saved to cloud.');
    }
  };

  const handleExcelImport = async (result: TimesheetExcelParseResult) => {
    let workingList = [...timesheets];
    const byEmpNo = new Map<string, TimesheetDailyLine[]>();
    for (const r of result.validRows) {
      const arr = byEmpNo.get(r.empNo) || [];
      arr.push(convertParsedRowToDailyLine(r, holidays));
      byEmpNo.set(r.empNo, arr);
    }

    let importedSheets = 0;
    let skipped = 0;
    const pendingSaves: TimesheetRecord[] = [];
    for (const [empNo, newLines] of byEmpNo.entries()) {
      const emp = employees.find(e => e.empNo.toLowerCase() === empNo.toLowerCase());
      if (!emp) {
        skipped += 1;
        continue;
      }
      const sheet = buildOrLoadSheetForEmployee(emp, workingList);
      if (!canEditTimesheetDirectly(sheet).allowed) {
        skipped += 1;
        continue;
      }
      const replacedDates = new Set(newLines.map(l => l.date));
      const kept = sheet.lines.filter(l => !replacedDates.has(l.date));
      const merged = [...kept, ...newLines];
      if (validateDayLineOverlaps(merged).length > 0) {
        skipped += 1;
        continue;
      }
      const calc = recalculateTimesheetLines(merged, holidays, settings, {
        isShiftWorker: emp.isShiftWorker,
        isRamadanEligible: true,
      });
      const updated: TimesheetRecord = {
        ...sheet,
        lines: calc.lines,
        totals: calc.totals,
        clientSummaries: calc.clientSummaries,
        clientApprovals: syncClientApprovalsMap(calc.clientSummaries, sheet.clientApprovals),
        auditLog: [
          ...sheet.auditLog,
          makeAudit(actorName, actorRole, 'IMPORTED_EXCEL', `Imported ${newLines.length} row(s) from ${result.fileName}`),
        ],
        updatedAt: new Date().toISOString(),
        updatedBy: actorName,
      };
      pendingSaves.push(updated);
      workingList = workingList.some(x => x.id === updated.id)
        ? workingList.map(x => (x.id === updated.id ? updated : x))
        : [updated, ...workingList];
      importedSheets += 1;
    }

    if (pendingSaves.length === 0) {
      flash('info', skipped > 0 ? `Skipped ${skipped} timesheet(s) (missing employee, locked, or overlapping).` : 'No valid Excel rows to import.');
      return;
    }
    try {
      await saveTimesheetRecordsBatch(pendingSaves);
      flash('success', `Imported Excel timesheets for ${importedSheets} employee(s)${skipped ? ` (${skipped} skipped)` : ''}.`);
    } catch (err: any) {
      flash('error', err?.message || 'Not synced — Excel import was not saved to cloud.');
    }
  };

  const batchPrintTargets = useMemo(
    () =>
      effectivePeriodSheets.filter(s => {
        if (!activeEmployeeIdSet.has(s.employeeId)) return false;
        if (
          filterClientId &&
          s.primaryClientId !== filterClientId &&
          !s.lines.some(l => l.clientId === filterClientId && l.attendanceFlag === 'Work' && (l.totalHours || 0) > 0)
        ) {
          return false;
        }
        if (
          filterSiteId &&
          s.primarySiteId !== filterSiteId &&
          !s.lines.some(l => l.siteId === filterSiteId && l.attendanceFlag === 'Work' && (l.totalHours || 0) > 0)
        ) {
          return false;
        }
        return true;
      }),
    [effectivePeriodSheets, activeEmployeeIdSet, filterClientId, filterSiteId]
  );

  const employeesById = useMemo(
    () => new Map(activeEmployees.map(e => [e.id, e])),
    [activeEmployees]
  );

  const handleBatchPrint = () => {
    if (batchPrintTargets.length === 0) {
      flash('info', 'No timesheets match the current client/site filter to batch print.');
      return;
    }
    setPrintModalMode('batch');
  };

  const handleConfirmPrint = async (opts: TimesheetPrintOptions) => {
    if (printModalMode === 'batch') {
      printBatchTimesheetsA4(batchPrintTargets, company, opts, employeesById);
      const updatedBatch = batchPrintTargets.map(s =>
        recordTimesheetPrintEvent(s, actorName, actorRole, opts.filterClientId, 'Batch printed A4 copy for client approval')
      );
      try {
        await saveTimesheetRecordsBatch(updatedBatch);
      } catch (err: any) {
        flash('error', err?.message || 'Not synced — print event could not be recorded.');
      }
      return;
    }
    if (draft) {
      printSingleTimesheetA4(draft, company, opts, selectedEmployeeObj);
      const stamped = recordTimesheetPrintEvent(draft, actorName, actorRole, opts.filterClientId, 'Printed A4 copy for client approval');
      try {
        await saveTimesheetRecord(stamped);
        setDraft({ ...stamped, syncStatus: 'synced' });
      } catch (err: any) {
        flash('error', err?.message || 'Not synced — print event could not be recorded.');
      }
    }
  };

  const handleDownloadExcelWithAudit = async () => {
    if (!draft) return;
    exportTimesheetToExcel(draft, company?.name, {
      employee: selectedEmployeeObj,
      sites,
      filterClientId: printClientFilter || filterClientId || undefined,
    });
    const stamped = recordTimesheetPrintEvent(draft, actorName, actorRole, printClientFilter || filterClientId || undefined, 'Downloaded Excel copy for client approval');
    try {
      await saveTimesheetRecord(stamped);
      setDraft({ ...stamped, syncStatus: 'synced' });
    } catch (err: any) {
      flash('error', err?.message || 'Not synced — download event could not be recorded.');
    }
  };

  const handleExecuteExport = async (
    req: TimesheetExportRequest,
    onProgress: (done: number, total: number, label: string) => void
  ) => {
    const { action, format, targetSheets, printOptions, scopeClientLabel, scopeProjectLabel, periodLabelForFile } = req;
    if (targetSheets.length === 0) return;

    const pdfOpts = {
      filterClientId: printOptions.filterClientId,
      filterSiteId: printOptions.filterSiteId,
      sites,
      showEmployeeSignature: printOptions.showEmployeeSignature,
      showSiteSupervisorSignature: printOptions.showSiteSupervisorSignature,
      showClientApproval: printOptions.showClientApproval,
      showStampBox: printOptions.showStampBox,
      supervisorNameOverride: printOptions.supervisorNameOverride,
      clientApproverNameOverride: printOptions.clientApproverNameOverride,
      scopeClientLabel,
      scopeProjectLabel,
      periodLabelForFile,
    };

    let auditNote = 'Printed A4 timesheet copy for client approval';
    if (action === 'print') {
      if (format === 'consolidated') {
        printConsolidatedTimesheetsA4(targetSheets, company, printOptions, employeesById);
        auditNote = 'Printed consolidated A4 timesheet for client approval';
      } else if (targetSheets.length === 1) {
        printSingleTimesheetA4(targetSheets[0], company, printOptions, employeesById.get(targetSheets[0].employeeId));
      } else {
        printBatchTimesheetsA4(targetSheets, company, printOptions, employeesById);
        auditNote = 'Batch printed A4 timesheets for client approval';
      }
    } else if (action === 'pdf') {
      if (format === 'consolidated') {
        await downloadConsolidatedTimesheetPdf(targetSheets, company, pdfOpts, employeesById, onProgress);
        auditNote = 'Downloaded consolidated PDF for client approval';
      } else {
        await downloadIndividualTimesheetsPdf(targetSheets, company, pdfOpts, employeesById, onProgress);
        auditNote = targetSheets.length === 1 ? 'Downloaded PDF copy for client approval' : 'Downloaded combined PDF batch';
      }
    } else if (action === 'zip') {
      await downloadIndividualTimesheetsZip(targetSheets, company, pdfOpts, employeesById, onProgress);
      auditNote = 'Downloaded ZIP of separate PDFs';
    } else if (action === 'excel') {
      await exportTimesheetsBatchExcel({
        sheets: targetSheets,
        companyName: company?.name,
        sites,
        employeesById,
        filterClientId: printOptions.filterClientId,
        filterSiteId: printOptions.filterSiteId,
        includeConsolidatedSheet: format === 'consolidated' || targetSheets.length > 1,
        scopeClientLabel,
        scopeProjectLabel,
        periodLabelForFile,
        onProgress,
      });
      auditNote = 'Downloaded Excel workbook for client approval';
    }

    const stamped = targetSheets.map(s =>
      recordTimesheetPrintEvent(s, actorName, actorRole, printOptions.filterClientId, auditNote)
    );
    try {
      await saveTimesheetRecordsBatch(stamped);
      if (draft) {
        const refreshed = stamped.find(x => x.id === draft.id);
        if (refreshed) setDraft({ ...refreshed, syncStatus: 'synced' });
      }
      flash('success', `${action.toUpperCase()} completed for ${targetSheets.length} timesheet(s).`);
    } catch (err: any) {
      flash('error', err?.message || 'Not synced — export completed, but audit date/user could not sync.');
    }
  };

  const handleApplyDefaultSheets = async (generated: TimesheetRecord[]) => {
    const nextList = await saveTimesheetRecordsBatch(generated);
    setTimesheets(nextList);
    if (draft) {
      const refreshed = generated.find(g => g.id === draft.id);
      if (refreshed) {
        setDraft({ ...refreshed, syncStatus: 'synced' });
        setOverlapErrors(validateDayLineOverlaps(refreshed.lines));
      }
    }
    flash('success', `Applied default working time to ${generated.length} timesheet(s).`);
  };

  const outsideSponsorMissingCount = useMemo(() => {
    const approvedIds = new Set(
      timesheets
        .filter(
          t =>
            (t.periodKey === periodMonth || (t.periodStart === periodStart && t.periodEnd === periodEnd)) &&
            (isTimesheetReadyForPayrollAndBilling(t.status) || t.isInvoiced || t.isPaid)
        )
        .map(t => t.employeeId)
    );
    return activeEmployees.filter(
      e => isOutsideSponsoredEmployee(e, company) && !approvedIds.has(e.id)
    ).length;
  }, [activeEmployees, company, timesheets, periodMonth, periodStart, periodEnd]);

  const handleApplyStandardOutsideSponsorTimesheets = async () => {
    if (isApplyingStdShift) return;
    setIsApplyingStdShift(true);
    try {
      const result = buildStandardEightPlusOneTimesheets({
        employees: activeEmployees,
        company,
        periodKey: periodMonth,
        existingTimesheets: timesheets,
        assignments,
        rateHistory,
        holidays,
        settings,
        attendanceRecords,
        leaveRequests,
        actorName,
        actorRole,
        onlyOutsideSponsor: true,
      });
      if (result.generated.length === 0) {
        flash('info', `All outside-sponsorship employees already have approved timesheets for ${periodMonth}.`);
        return;
      }
      const nextList = await saveTimesheetRecordsBatch(result.generated);
      setTimesheets(nextList);
      if (draft) {
        const refreshed = result.generated.find(g => g.id === draft.id || g.employeeId === draft.employeeId);
        if (refreshed) {
          setDraft(refreshed);
          setOverlapErrors(validateDayLineOverlaps(refreshed.lines));
        }
      }
      flash(
        'success',
        `Applied 8h working + 1h lunch (08:00–17:00) timesheets to ${result.generated.length} outside-sponsorship employee(s) (${result.totalHoursGenerated.toFixed(2)}h total).`
      );
    } catch (err: any) {
      flash('error', `Failed to generate timesheets: ${err?.message || 'Unknown error'}`);
    } finally {
      setIsApplyingStdShift(false);
    }
  };

  const filterSitesOptions = useMemo(
    () => (filterClientId ? sites.filter(s => s.clientId === filterClientId) : sites),
    [sites, filterClientId]
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
        <div className="flex items-center gap-3">
          <div className="p-3 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-bold text-white">Timesheets</h1>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                  syncState.status === 'unsynced'
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                    : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                }`}
              >
                {syncState.status === 'unsynced' ? 'Not synced' : 'Live synced'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Performance Period: <strong className="text-cyan-300">{periodLabel}</strong> • Draft &gt; Ready to Print &gt; Sent to Client &gt; Approved for Invoicing &gt; Invoiced / Paid.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            aria-label="Performance month"
            value={periodMonth}
            onChange={e => setPeriodMonth(e.target.value)}
            className="px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-xs text-white"
          />
          <div className="inline-flex items-center gap-1 bg-slate-950 border border-slate-700 rounded-lg px-2 py-1 text-[11px]">
            <span className="text-slate-400">From</span>
            <input
              type="date"
              aria-label="Performance period start"
              value={periodStart}
              onChange={e => setPeriodStart(e.target.value)}
              className="bg-transparent text-white font-mono focus:outline-none"
            />
            <span className="text-slate-500">to</span>
            <input
              type="date"
              aria-label="Performance period end"
              value={periodEnd}
              onChange={e => setPeriodEnd(e.target.value)}
              className="bg-transparent text-white font-mono focus:outline-none"
            />
          </div>
          {outsideSponsorMissingCount > 0 && (
            <button
              type="button"
              disabled={isApplyingStdShift}
              onClick={handleApplyStandardOutsideSponsorTimesheets}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
              title="Generate Contractor Approved 08:00–17:00 (1h lunch = 8h working) timesheets for outside-sponsorship employees"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> 8h+1h Lunch (Outside Sponsor: {outsideSponsorMissingCount})
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowShiftTemplates(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5" /> Shift Templates
          </button>
          <button
            type="button"
            onClick={() => setShowApplyDefaultTime(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" /> Apply Default Time
          </button>
          <button
            type="button"
            onClick={() => setShowBulkModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold cursor-pointer"
          >
            <Users className="w-3.5 h-3.5" /> Bulk Site Entry
          </button>
          <button
            type="button"
            onClick={() => setShowExcelModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 text-xs font-semibold cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel Upload
          </button>
          <button
            type="button"
            onClick={handleBatchPrint}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" /> Print / Download{checkedEmpIds.length > 0 ? ` (${checkedEmpIds.length})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            aria-label="Timesheet settings"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-xs font-semibold cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" /> Settings
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] text-slate-400">Saved Period Sheets</div>
          <div className="text-2xl font-bold text-white mt-1">{kpis.count}</div>
        </div>
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] text-slate-400">Ready for Payroll & Billing</div>
          <div className="text-2xl font-bold text-emerald-400 mt-1">{kpis.readyCount}</div>
        </div>
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] text-slate-400">Total Logged Hours</div>
          <div className="text-2xl font-bold text-cyan-300 mt-1 font-mono">{kpis.totalHours.toFixed(2)}</div>
        </div>
        <div className="bg-slate-900/70 border border-slate-800 rounded-xl p-4">
          <div className="text-[11px] text-slate-400">&gt;{settings.dailyWarningHours}h Warning Days</div>
          <div className="text-2xl font-bold text-amber-400 mt-1">{kpis.warnings}</div>
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm border ${
            banner.kind === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
              : banner.kind === 'error'
              ? 'bg-rose-500/10 border-rose-500/30 text-rose-300'
              : 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
          }`}
        >
          {banner.kind === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{banner.text}</span>
        </div>
      )}

      {liveAttendanceMerged.changedSheets.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl border border-cyan-500/35 bg-cyan-950/25 text-xs">
          <div className="flex items-center gap-2 text-cyan-200">
            <Fingerprint className="w-4 h-4 text-cyan-400 shrink-0" />
            <span>
              <strong>Live from Attendance &amp; Clock:</strong>{' '}
              <strong>{liveAttendanceMerged.changedSheets.length}</strong> employee timesheet(s) have{' '}
              <strong>{liveAttendanceMerged.totalLinesChanged}</strong> updated day(s) auto-loaded
              {activeDraftLiveAttCount > 0 ? ` (${activeDraftLiveAttCount} on open sheet)` : ''}.
            </span>
          </div>
          <button
            type="button"
            disabled={isSavingLiveAtt}
            onClick={handleSaveLiveAttendanceSheets}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-60 text-slate-950 font-bold cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{isSavingLiveAtt ? 'Saving...' : `Save Synced Timesheets (${liveAttendanceMerged.changedSheets.length})`}</span>
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 bg-slate-900/50 border border-slate-800 rounded-xl p-3 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search employee name, ID, or QID..."
            className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
          />
        </div>
        <select
          aria-label="Filter client"
          value={filterClientId}
          onChange={e => {
            setFilterClientId(e.target.value);
            setFilterSiteId('');
          }}
          className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200"
        >
          <option value="">All Clients</option>
          {clients.map(c => (
            <option key={c.id} value={c.id}>{c.code} — {c.name}</option>
          ))}
        </select>
        <select
          aria-label="Filter site"
          value={filterSiteId}
          onChange={e => setFilterSiteId(e.target.value)}
          className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200"
        >
          <option value="">All Sites</option>
          {filterSitesOptions.map(s => (
            <option key={s.id} value={s.id}>{s.code} — {s.name}</option>
          ))}
        </select>
        <select
          aria-label="Filter status"
          value={filterStatus}
          onChange={e => setFilterStatus(e.target.value)}
          className="px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-slate-200"
        >
          <option value="All">All Statuses</option>
          <option value="Draft">Draft</option>
          <option value="Ready to Print">Ready to Print</option>
          <option value="Sent to Client">Sent to Client</option>
          <option value="Approved for Invoicing">Approved for Invoicing</option>
          <option value="Invoiced / Paid">Invoiced / Paid</option>
        </select>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left: Employee List */}
        <div className="xl:col-span-3 bg-slate-900/70 border border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Employees ({filteredEmployees.length})
            </span>
            {canApproveContractor && filterClientId && pendingApprovableCount > 0 && (
              <button
                type="button"
                onClick={handleOpenBulkApproveClient}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer whitespace-nowrap"
                title="Bulk approve this client's Sent-to-Client sheets with a signed copy"
              >
                <CheckCircle2 className="w-3 h-3" /> Bulk Approve ({pendingApprovableCount})
              </button>
            )}
          </div>
          {filteredEmployees.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">
              No employees found. Add or import employees in the Employee Directory first.
            </div>
          ) : (
            <div className="divide-y divide-slate-800/70 max-h-[680px] overflow-y-auto">
              {filteredEmployees.map(emp => {
                const sheet = effectivePeriodSheets.find(s => s.employeeId === emp.id);
                const hasUnsavedLiveAtt = liveChangedEmpIds.has(emp.id);
                const isActive = emp.id === selectedEmpId;
                const isChecked = checkedEmpIds.includes(emp.id);
                const displaySt = sheet ? getDisplayTimesheetStatus(sheet) : 'Draft';
                return (
                  <div
                    key={emp.id}
                    className={`flex items-start gap-2 p-3 transition ${
                      isActive ? 'bg-cyan-500/10 border-l-4 border-cyan-500' : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      aria-label={`Select ${emp.name}`}
                      checked={isChecked}
                      onChange={e => {
                        e.stopPropagation();
                        setCheckedEmpIds(prev =>
                          prev.includes(emp.id) ? prev.filter(id => id !== emp.id) : [...prev, emp.id]
                        );
                      }}
                      className="mt-1 shrink-0 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => setSelectedEmpId(emp.id)}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs text-amber-400 font-bold">{emp.empNo}</span>
                        <div className="flex items-center gap-1">
                          {hasUnsavedLiveAtt && (
                            <span className="text-[9px] px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold">
                              Live
                            </span>
                          )}
                          {sheet?.syncStatus === 'unsynced' && (
                            <span className="text-[9px] px-1 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold">
                              Not synced
                            </span>
                          )}
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                              displaySt === 'Invoiced / Paid'
                                ? 'bg-purple-500/15 text-purple-300'
                                : displaySt === 'Approved for Invoicing'
                                ? 'bg-emerald-500/15 text-emerald-300'
                                : displaySt === 'Sent to Client'
                                ? 'bg-cyan-500/15 text-cyan-300'
                                : displaySt === 'Ready to Print'
                                ? 'bg-amber-500/15 text-amber-300'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {displaySt}
                          </span>
                        </div>
                      </div>
                      <div className="text-sm font-semibold text-white mt-0.5 truncate">{emp.name}</div>
                      <div className="text-[11px] text-slate-400 truncate">
                        {emp.clientName || 'Unassigned'} {sheet ? `• ${sheet.totals.totalHours.toFixed(2)}h` : ''}
                      </div>
                    </button>
                  </div>
                );
              })}
              {tsHasMore && (
                <div className="p-2.5 text-center border-t border-slate-800">
                  <button
                    type="button"
                    onClick={() => tsLoadMoreRef.current()}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 text-xs font-semibold cursor-pointer"
                  >
                    Load more timesheets
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Timesheet Sheet Editor */}
        <div className="xl:col-span-9 bg-slate-900/70 border border-slate-800 rounded-2xl overflow-hidden flex flex-col">
          {!draft ? (
            <div className="p-14 text-center text-sm text-slate-400 space-y-2">
              <Clock className="w-9 h-9 mx-auto text-slate-600" />
              <p>Select an employee on the left to create, edit, approve, or print their monthly timesheet.</p>
            </div>
          ) : (
            <>
              {/* Formal Individual Employee Timesheet Header Card */}
              <TimesheetHeaderCard
                sheet={draft}
                employee={selectedEmployeeObj}
                company={company}
                canViewSalaryFields={canViewSalaryFields}
                effectiveHourlyRate={effectiveHourlyRate}
                showNightOtColumn={showNightOtColumn}
              />

              {/* Sheet Toolbar */}
              <div className="p-4 border-b border-slate-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    {isEditable && (
                      <div className="inline-flex rounded-lg border border-slate-700 overflow-hidden bg-slate-950">
                        <button
                          type="button"
                          onClick={() => handleToggleSheetEntryMode(true)}
                          className={`px-2.5 py-1.5 font-semibold cursor-pointer ${
                            qfDirectMode ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Direct Hours
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleSheetEntryMode(false)}
                          className={`px-2.5 py-1.5 font-semibold cursor-pointer border-l border-slate-700 ${
                            !qfDirectMode ? 'bg-cyan-500/20 text-cyan-200' : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          Time In / Out
                        </button>
                      </div>
                    )}
                    <span className="text-[11px] text-slate-400 ml-1">
                      Worked: <strong className="text-white">{draft.totals.workedDays}d</strong> • Absent:{' '}
                      <strong className="text-rose-300">{draft.totals.absentDays}d</strong> • Leave:{' '}
                      <strong className="text-cyan-300">{draft.totals.leaveDays}d</strong>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {isEditable && (
                      <>
                        <button
                          type="button"
                          onClick={handleImportFromAttendance}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-cyan-300 font-semibold cursor-pointer"
                        >
                          <Fingerprint className="w-3.5 h-3.5" /> Import Punches
                        </button>
                        <button
                          type="button"
                          onClick={handleSaveDraft}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" /> Save
                        </button>
                      </>
                    )}
                    {distinctClientsInDraft.length > 1 && (
                      <select
                        aria-label="Filter print by client"
                        value={printClientFilter}
                        onChange={e => setPrintClientFilter(e.target.value)}
                        className="px-2 py-1.5 bg-slate-950 border border-slate-700 rounded-lg text-slate-200"
                      >
                        <option value="">Print: All Contractors</option>
                        {distinctClientsInDraft.map(c => (
                          <option key={c.id} value={c.id}>Print: {c.name}</option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => setPrintModalMode('single')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" /> Print A4
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadExcelWithAudit}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 font-semibold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" /> Excel
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowAuditLog(p => !p)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold cursor-pointer"
                    >
                      <History className="w-3.5 h-3.5" /> Audit ({draft.auditLog.length})
                    </button>
                  </div>
                </div>

                {/* Quick Fill Regular Days Bar */}
                {isEditable && (
                  <div className="flex flex-wrap items-center gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 text-[11px]">
                    <span className="text-amber-300 font-bold uppercase tracking-wider mr-1">Quick Fill:</span>
                    <select
                      aria-label="Quick fill contractor"
                      value={qfClientId}
                      onChange={e => {
                        setQfClientId(e.target.value);
                        setQfSiteId('');
                      }}
                      className="px-2 py-1 bg-slate-900 border border-slate-700 rounded text-white"
                    >
                      <option value="">Keep Contractor</option>
                      {clients.map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                    <select
                      aria-label="Quick fill site"
                      value={qfSiteId}
                      disabled={!qfClientId}
                      onChange={e => setQfSiteId(e.target.value)}
                      className="px-2 py-1 bg-slate-900 border border-slate-700 rounded text-white disabled:opacity-50"
                    >
                      <option value="">Keep Site</option>
                      {sites.filter(s => s.clientId === qfClientId).map(s => (
                        <option key={s.id} value={s.id}>{s.name}</option>
                      ))}
                    </select>
                    {qfDirectMode ? (
                      <label className="inline-flex items-center gap-1 text-slate-300">
                        Hours:
                        <input
                          type="number"
                          step="0.25"
                          min={0}
                          max={24}
                          value={qfDirectHours}
                          onChange={e => setQfDirectHours(Number(e.target.value))}
                          className="w-16 px-2 py-1 bg-slate-900 border border-cyan-500/40 rounded text-cyan-200 font-mono"
                        />
                      </label>
                    ) : (
                      <>
                        <input
                          type="time"
                          value={qfTimeIn}
                          onChange={e => setQfTimeIn(e.target.value)}
                          className="px-1.5 py-1 bg-slate-900 border border-slate-700 rounded text-white"
                        />
                        <span className="text-slate-500">–</span>
                        <input
                          type="time"
                          value={qfTimeOut}
                          onChange={e => setQfTimeOut(e.target.value)}
                          className="px-1.5 py-1 bg-slate-900 border border-slate-700 rounded text-white"
                        />
                        <label className="inline-flex items-center gap-1 text-slate-400">
                          Brk
                          <input
                            type="number"
                            step="0.25"
                            min={0}
                            value={qfBreak}
                            onChange={e => setQfBreak(Number(e.target.value))}
                            className="w-12 px-1.5 py-1 bg-slate-900 border border-slate-700 rounded text-white font-mono"
                          />
                        </label>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleQuickFillRegularDays(true)}
                      className="px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 font-semibold cursor-pointer"
                    >
                      Fill Blank Days
                    </button>
                    <button
                      type="button"
                      onClick={() => handleQuickFillRegularDays(false)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                    >
                      Fill All Regular
                    </button>
                  </div>
                )}

                {/* 5-Step Status Ladder */}
                <div className="flex flex-wrap items-center gap-1.5 bg-slate-950/80 border border-slate-800 rounded-xl px-3 py-2 text-[11px]">
                  {(() => {
                    const current = getDisplayTimesheetStatus(draft);
                    const currentIdx = WORKFLOW_STEPS.indexOf(current);
                    return WORKFLOW_STEPS.map((step, idx) => (
                      <React.Fragment key={step}>
                        <span
                          className={`px-2 py-0.5 rounded font-semibold ${
                            idx === currentIdx
                              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                              : idx < currentIdx
                              ? 'bg-slate-800 text-emerald-400/90'
                              : 'text-slate-500'
                          }`}
                        >
                          {step}
                        </span>
                        {idx < WORKFLOW_STEPS.length - 1 && <span className="text-slate-600">&gt;</span>}
                      </React.Fragment>
                    ));
                  })()}
                  {draft.printedAt && (
                    <span className="ml-auto text-[10px] text-slate-400 font-mono">
                      Printed: {draft.printedAt.slice(0, 10)} by {draft.printedBy || '—'}
                    </span>
                  )}
                </div>

                {/* Approval Workflow Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    {!draft.isInvoiced &&
                      !draft.isPaid &&
                      getWorkedClientIds(draft).some(
                        c => getClientDisplayStatus(draft, c.clientId) === 'Draft' || getClientDisplayStatus(draft, c.clientId) === 'Ready to Print'
                      ) && (
                        <button
                          type="button"
                          onClick={() => handleMarkSentToClient()}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-semibold cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" /> Mark Sent to Client
                        </button>
                      )}
                    {canApproveContractor &&
                      !draft.isInvoiced &&
                      !draft.isPaid &&
                      getWorkedClientIds(draft).some(
                        c => getClientDisplayStatus(draft, c.clientId) === 'Sent to Client'
                      ) && (
                        <button
                          type="button"
                          onClick={() => openSingleClientApproval()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer shadow"
                          title="Requires client signatory name, approval date, and signed copy upload"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Approve for Invoicing
                        </button>
                      )}
                    {draft.status === 'Submitted' && canApproveSupervisor && (
                      <button
                        type="button"
                        onClick={() => handleTransitionStatus('Supervisor Approved', 'SUPERVISOR_APPROVED')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/30 font-semibold cursor-pointer"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" /> Supervisor Check
                      </button>
                    )}
                    {getDisplayTimesheetStatus(draft) === 'Approved for Invoicing' && canApproveContractor && (
                      <button
                        type="button"
                        onClick={() => handleTransitionStatus('Locked', 'LOCKED')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-500/20 border border-purple-500/40 text-purple-200 hover:bg-purple-500/30 font-semibold cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5" /> Lock Sheet
                      </button>
                    )}
                    {getDisplayTimesheetStatus(draft) !== 'Draft' &&
                      !draft.isInvoiced &&
                      !draft.isPaid &&
                      canReopen && (
                        <button
                          type="button"
                          onClick={() => {
                            setReopenTargetClient(null);
                            setShowReopenModal(true);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-200 hover:bg-rose-500/25 font-semibold cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" /> Reopen with Reason
                        </button>
                      )}
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      {draft.signedCopyAttachment ? 'Replace Signed Copy' : 'Attach Signed Copy'}
                      <input type="file" accept=".pdf,.png,.jpg,.jpeg" className="hidden" onChange={e => handleSignedCopyUpload(e)} />
                    </label>
                    {draft.signedCopyAttachment?.dataUrl && (
                      <a
                        href={draft.signedCopyAttachment.dataUrl}
                        download={draft.signedCopyAttachment.name}
                        className="text-cyan-400 hover:underline inline-flex items-center gap-1"
                      >
                        <FileText className="w-3.5 h-3.5" /> {draft.signedCopyAttachment.name}
                      </a>
                    )}
                  </div>
                </div>

                {/* Multi-Client Per-Client Approval Cards */}
                {distinctClientsInDraft.length > 1 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {distinctClientsInDraft.map(c => {
                      const ap = draft.clientApprovals?.[c.id];
                      const cStatus = getClientDisplayStatus(draft, c.id);
                      const isDone = cStatus === 'Approved for Invoicing' || cStatus === 'Invoiced / Paid';
                      return (
                        <div key={c.id} className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs">
                          <div>
                            <div className="font-semibold text-white">{c.name}</div>
                            <div className={`text-[10px] ${isDone ? 'text-emerald-400' : cStatus === 'Sent to Client' ? 'text-cyan-300' : 'text-amber-400'}`}>
                              {cStatus}{ap?.signatoryName ? ` — ${ap.signatoryName}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {cStatus === 'Draft' || cStatus === 'Ready to Print' ? (
                              <button
                                type="button"
                                onClick={() => handleMarkSentToClient(c.id)}
                                className="px-2 py-1 rounded bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30 text-[10px] font-semibold cursor-pointer"
                              >
                                Mark Sent
                              </button>
                            ) : null}
                            {cStatus === 'Sent to Client' && canApproveContractor && (
                              <button
                                type="button"
                                onClick={() => openSingleClientApproval(c.id, c.name)}
                                className="px-2 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-500 text-[10px] font-semibold cursor-pointer"
                              >
                                Approve for Invoicing
                              </button>
                            )}
                            {cStatus === 'Approved for Invoicing' && canReopen && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReopenTargetClient(c);
                                  setShowReopenModal(true);
                                }}
                                className="px-2 py-1 rounded bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 text-[10px] font-semibold cursor-pointer"
                              >
                                Reopen
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {!editGuard.allowed && (
                  <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>{editGuard.reason}</span>
                  </div>
                )}

                {overlapErrors.length > 0 && (
                  <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs space-y-1">
                    {overlapErrors.map((err, i) => (
                      <div key={i} className="flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>{err}</span>
                      </div>
                    ))}
                  </div>
                )}

                {showAuditLog && (
                  <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 max-h-40 overflow-y-auto text-[11px] space-y-1.5">
                    {draft.auditLog
                      .slice()
                      .reverse()
                      .map(a => (
                        <div key={a.id} className="flex flex-wrap justify-between gap-2 border-b border-slate-800/60 pb-1">
                          <div>
                            <span className="text-amber-300 font-semibold">{a.action}</span>{' '}
                            <span className="text-slate-200">{a.summary}</span>
                            {a.reason && <span className="text-rose-300"> — Reason: {a.reason}</span>}
                          </div>
                          <span className="text-slate-500 font-mono">
                            {a.actorName} • {a.timestamp.slice(0, 16).replace('T', ' ')}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </div>

              {/* Daily Table */}
              <div className="overflow-x-auto flex-1">
                <table className="w-full text-[11px] text-left border-collapse">
                  <thead className="bg-slate-950 text-slate-400 border-b border-slate-800 sticky top-0 z-10">
                    <tr>
                      <th className="py-2 px-2">Date</th>
                      <th className="py-2 px-1">Day</th>
                      <th className="py-2 px-2 min-w-[140px]">Contractor / Project</th>
                      <th className="py-2 px-2 min-w-[120px]">Site Name</th>
                      <th className="py-2 px-1">Status</th>
                      <th className="py-2 px-1">In / Hours</th>
                      <th className="py-2 px-1">Out / Mode</th>
                      <th className="py-2 px-1">Break</th>
                      <th className="py-2 px-1 text-right">Total Hrs</th>
                      <th className="py-2 px-1 text-right text-emerald-300">Normal Hours</th>
                      <th className="py-2 px-1 text-right text-amber-300">Normal OT</th>
                      {showNightOtColumn && <th className="py-2 px-1 text-right text-indigo-300">Night OT</th>}
                      <th className="py-2 px-1 text-right text-cyan-300">Friday OT</th>
                      <th className="py-2 px-1 text-right text-rose-300">Holiday OT</th>
                      <th className="py-2 px-2 min-w-[110px]">Remarks</th>
                      {isEditable && <th className="py-2 px-1 text-center">Split</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {draft.lines.map(ln => {
                      const lineSites = sites.filter(s => s.clientId === ln.clientId);
                      const sameDayCount = draft.lines.filter(x => x.date === ln.date).length;
                      const rowBg =
                        ln.dayType === 'Public Holiday'
                          ? 'bg-amber-500/5'
                          : ln.dayType === 'Friday'
                          ? 'bg-slate-800/30'
                          : ln.exceedsDailyWarning
                          ? 'bg-rose-500/5'
                          : '';
                      return (
                        <tr key={ln.id} className={`${rowBg} hover:bg-slate-800/30`}>
                          <td className="py-1.5 px-2 font-mono text-slate-300 whitespace-nowrap">
                            {ln.date}
                            {ln.exceedsDailyWarning && (
                              <span title={`Exceeds ${settings.dailyWarningHours}h/day`} className="ml-1 text-amber-400">⚠</span>
                            )}
                          </td>
                          <td className="py-1.5 px-1 text-slate-400 whitespace-nowrap">
                            {ln.dayLabel}
                            {ln.dayType === 'Public Holiday' && <span className="ml-1 text-[9px] text-amber-300">HOL</span>}
                          </td>
                          <td className="py-1.5 px-1">
                            <select
                              disabled={!isEditable}
                              value={ln.clientId || ''}
                              onChange={e => {
                                const cli = clients.find(c => c.id === e.target.value);
                                handleUpdateLine(ln.id, {
                                  clientId: cli?.id,
                                  clientName: cli?.name,
                                  siteId: undefined,
                                  siteName: undefined,
                                });
                              }}
                              className="w-full px-1.5 py-1 bg-slate-950 border border-slate-800 rounded text-[11px] text-white disabled:opacity-60"
                            >
                              <option value="">—</option>
                              {clients.map(c => (
                                <option key={c.id} value={c.id}>{c.name}</option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 px-1">
                            <select
                              disabled={!isEditable || !ln.clientId}
                              value={ln.siteId || ''}
                              onChange={e => {
                                const s = lineSites.find(x => x.id === e.target.value);
                                handleUpdateLine(ln.id, { siteId: s?.id, siteName: s?.name });
                              }}
                              className="w-full px-1.5 py-1 bg-slate-950 border border-slate-800 rounded text-[11px] text-white disabled:opacity-60"
                            >
                              <option value="">All Sites</option>
                              {lineSites.map(s => (
                                <option key={s.id} value={s.id}>{s.name}</option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 px-1">
                            <select
                              disabled={!isEditable}
                              value={ln.attendanceFlag}
                              onChange={e =>
                                handleUpdateLine(ln.id, { attendanceFlag: e.target.value as TimesheetAttendanceFlag })
                              }
                              className="px-1 py-1 bg-slate-950 border border-slate-800 rounded text-[11px] text-white disabled:opacity-60"
                            >
                              <option value="Work">Work</option>
                              <option value="Absent">Absent</option>
                              <option value="Leave">Leave</option>
                            </select>
                          </td>
                          <td className="py-1.5 px-1">
                            {ln.attendanceFlag === 'Work' && !ln.directEntry ? (
                              <input
                                type="time"
                                disabled={!isEditable}
                                value={ln.timeIn || ''}
                                onChange={e => handleUpdateLine(ln.id, { timeIn: e.target.value })}
                                className="px-1 py-1 bg-slate-950 border border-slate-800 rounded text-[11px] text-white disabled:opacity-60"
                              />
                            ) : ln.directEntry && ln.attendanceFlag === 'Work' ? (
                              <input
                                type="number"
                                step="0.25"
                                min={0}
                                max={24}
                                disabled={!isEditable}
                                value={ln.directHoursEntry || 0}
                                onChange={e => handleUpdateLine(ln.id, { directHoursEntry: Number(e.target.value) })}
                                className="w-16 px-1 py-1 bg-slate-950 border border-cyan-500/40 rounded text-[11px] text-cyan-300 font-mono"
                              />
                            ) : (
                              <span className="text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-1.5 px-1 whitespace-nowrap">
                            {ln.attendanceFlag === 'Work' && !ln.directEntry ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="time"
                                  disabled={!isEditable}
                                  value={ln.timeOut || ''}
                                  onChange={e => handleUpdateLine(ln.id, { timeOut: e.target.value })}
                                  className="px-1 py-1 bg-slate-950 border border-slate-800 rounded text-[11px] text-white disabled:opacity-60"
                                />
                                {ln.crossesMidnight && (
                                  <span className="text-[9px] text-indigo-300 font-mono">+1d</span>
                                )}
                                {isEditable && (
                                  <button
                                    type="button"
                                    title="Switch this row to Direct Hours entry"
                                    onClick={() => handleUpdateLine(ln.id, { directEntry: true, directHoursEntry: ln.totalHours || 0, breakHours: 0 })}
                                    className="px-1 py-0.5 rounded bg-slate-800 hover:bg-cyan-500/20 text-[9px] text-cyan-300 font-semibold cursor-pointer"
                                  >
                                    Hrs
                                  </button>
                                )}
                              </div>
                            ) : ln.attendanceFlag === 'Work' && ln.directEntry ? (
                              <button
                                type="button"
                                disabled={!isEditable}
                                title="Switch this row back to Time In / Out"
                                onClick={() => handleUpdateLine(ln.id, { directEntry: false })}
                                className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-[9px] text-cyan-300 font-semibold cursor-pointer disabled:opacity-50"
                              >
                                Direct → Time
                              </button>
                            ) : (
                              <span className="text-[10px] text-slate-500">—</span>
                            )}
                          </td>
                          <td className="py-1.5 px-1">
                            <input
                              type="number"
                              step="0.25"
                              min={0}
                              disabled={!isEditable || ln.attendanceFlag !== 'Work' || Boolean(ln.directEntry)}
                              value={ln.breakHours}
                              onChange={e => handleUpdateLine(ln.id, { breakHours: Number(e.target.value) })}
                              className="w-12 px-1 py-1 bg-slate-950 border border-slate-800 rounded text-[11px] text-white font-mono disabled:opacity-50"
                            />
                          </td>
                          <td className="py-1.5 px-1 text-right font-mono font-bold text-white">{ln.totalHours.toFixed(2)}</td>
                          <td className="py-1.5 px-1 text-right font-mono text-emerald-300">{ln.normalHours.toFixed(2)}</td>
                          <td className="py-1.5 px-1 text-right font-mono text-amber-300">{ln.normalOtHours.toFixed(2)}</td>
                          {showNightOtColumn && (
                            <td className="py-1.5 px-1 text-right font-mono text-indigo-300">{ln.nightOtHours.toFixed(2)}</td>
                          )}
                          <td className="py-1.5 px-1 text-right font-mono text-cyan-300">{ln.fridayOtHours.toFixed(2)}</td>
                          <td className="py-1.5 px-1 text-right font-mono text-rose-300">{ln.holidayOtHours.toFixed(2)}</td>
                          <td className="py-1.5 px-1">
                            <input
                              disabled={!isEditable}
                              value={ln.remarks || ''}
                              onChange={e => handleUpdateLine(ln.id, { remarks: e.target.value })}
                              className="w-full px-1.5 py-1 bg-slate-950 border border-slate-800 rounded text-[11px] text-white disabled:opacity-60"
                            />
                          </td>
                          {isEditable && (
                            <td className="py-1.5 px-1 text-center whitespace-nowrap">
                              <button
                                type="button"
                                title="Add second client shift on same date"
                                onClick={() => handleSplitLineForDate(ln)}
                                className="p-1 rounded hover:bg-cyan-500/20 text-cyan-400 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                              {sameDayCount > 1 && (
                                <button
                                  type="button"
                                  title="Remove split line"
                                  onClick={() => handleRemoveLine(ln.id)}
                                  className="p-1 rounded hover:bg-rose-500/20 text-rose-400 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className="bg-slate-950 font-bold text-white border-t-2 border-slate-700">
                      <td colSpan={8} className="py-2.5 px-3 text-right text-xs">
                        PERIOD TOTALS (Worked: {draft.totals.workedDays}d • Absent: {draft.totals.absentDays}d • Leave: {draft.totals.leaveDays}d)
                      </td>
                      <td className="py-2.5 px-1 text-right font-mono">{draft.totals.totalHours.toFixed(2)}</td>
                      <td className="py-2.5 px-1 text-right font-mono text-emerald-300">{draft.totals.normalHours.toFixed(2)}</td>
                      <td className="py-2.5 px-1 text-right font-mono text-amber-300">{draft.totals.normalOtHours.toFixed(2)}</td>
                      {showNightOtColumn && (
                        <td className="py-2.5 px-1 text-right font-mono text-indigo-300">{draft.totals.nightOtHours.toFixed(2)}</td>
                      )}
                      <td className="py-2.5 px-1 text-right font-mono text-cyan-300">{draft.totals.fridayOtHours.toFixed(2)}</td>
                      <td className="py-2.5 px-1 text-right font-mono text-rose-300">{draft.totals.holidayOtHours.toFixed(2)}</td>
                      <td colSpan={isEditable ? 2 : 1}></td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Pro-Rata Contractor Breakdown & On-Screen Signature Areas */}
              <TimesheetSignatureSection
                sheet={draft}
                showNightOtColumn={showNightOtColumn}
                canApproveSupervisor={canApproveSupervisor}
                canApproveContractor={canApproveContractor}
                canReopen={canReopen}
                isEditable={isEditable}
                distinctClientsCount={distinctClientsInDraft.length}
                onEmployeeSign={handleEmployeeSign}
                onClearEmployeeSign={handleClearEmployeeSign}
                onSupervisorApprove={() => handleTransitionStatus('Supervisor Approved', 'SUPERVISOR_APPROVED')}
                onContractorApprove={() => openSingleClientApproval()}
                onMarkClientSent={cId => handleMarkSentToClient(cId)}
                onPerClientApprove={(cId, cName) => openSingleClientApproval(cId, cName)}
                onReopenClient={(cId, cName) => {
                  setReopenTargetClient({ id: cId, name: cName });
                  setShowReopenModal(true);
                }}
                onUploadSignedCopy={handleSignedCopyUpload}
              />
            </>
          )}
        </div>
      </div>

      {/* Modals */}
      <TimesheetSettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        settings={settings}
        actorName={actorName}
        onSave={async next => {
          const saved = await saveTimesheetSettings(next);
          setSettings(saved);
          if (draft) setDraft(applyRecalc(draft, draft.lines));
          flash('success', 'Timesheet settings saved.');
        }}
      />

      <TimesheetBulkSiteModal
        isOpen={showBulkModal}
        onClose={() => setShowBulkModal(false)}
        clients={clients}
        sites={sites}
        employees={activeEmployees}
        assignments={assignments}
        periodStart={periodStart}
        periodEnd={periodEnd}
        defaultBreakHours={settings.defaultBreakHours}
        onApply={handleBulkSiteApply}
      />

      <TimesheetExcelModal
        isOpen={showExcelModal}
        onClose={() => setShowExcelModal(false)}
        companyName={company?.name}
        clients={clients}
        sites={sites}
        periodStart={periodStart}
        periodEnd={periodEnd}
        onImport={handleExcelImport}
      />

      <TimesheetPrintOptionsModal
        isOpen={printModalMode !== null}
        mode={printModalMode || 'single'}
        sheet={draft}
        availableSheets={effectivePeriodSheets}
        preselectedEmployeeIds={checkedEmpIds}
        batchCount={batchPrintTargets.length}
        clientOptions={
          printModalMode === 'batch'
            ? clients.map(c => ({ id: c.id, name: c.name }))
            : distinctClientsInDraft
        }
        siteOptions={sites}
        initialFilterClientId={printModalMode === 'batch' ? filterClientId : printClientFilter}
        initialFilterSiteId={printModalMode === 'batch' ? filterSiteId : ''}
        onClose={() => setPrintModalMode(null)}
        onConfirmPrint={handleConfirmPrint}
        onExecuteExport={handleExecuteExport}
      />

      <ShiftTemplatesModal
        isOpen={showShiftTemplates}
        onClose={() => setShowShiftTemplates(false)}
        templates={shiftTemplates}
        clients={clients}
        sites={sites}
        projects={projects}
        actorName={actorName}
        onTemplatesChanged={setShiftTemplates}
      />

      <ApplyDefaultTimeModal
        isOpen={showApplyDefaultTime}
        onClose={() => setShowApplyDefaultTime(false)}
        periodStart={periodStart}
        periodEnd={periodEnd}
        employees={activeEmployees}
        assignments={assignments}
        clients={clients}
        sites={sites}
        projects={projects}
        existingTimesheets={timesheets}
        templates={shiftTemplates}
        holidays={holidays}
        leaveRequests={leaveRequests}
        settings={settings}
        actorName={actorName}
        actorRole={actorRole}
        onApply={handleApplyDefaultSheets}
      />

      <ClientApprovalModal
        isOpen={approvalModal !== null}
        mode={approvalModal?.mode || 'single'}
        clientId={approvalModal?.clientId || ''}
        clientName={approvalModal?.clientName || ''}
        siteName={approvalModal?.siteName}
        employeeName={draft?.employeeName}
        employeeCount={approvalModal?.employeeCount}
        actorName={actorName}
        existingAttachment={
          approvalModal?.mode === 'single' && draft
            ? draft.clientApprovals?.[approvalModal.clientId]?.signedCopyAttachment
            : undefined
        }
        onClose={() => setApprovalModal(null)}
        onConfirm={handleConfirmClientApproval}
      />

      {showReopenModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <form onSubmit={handleReopen} className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <h3 className="text-base font-bold text-white">
                {reopenTargetClient ? `Reopen ${reopenTargetClient.name}` : 'Reopen Timesheet with Reason'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowReopenModal(false);
                  setReopenTargetClient(null);
                }}
                className="text-slate-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Reason (recorded permanently in audit log) *</span>
              <textarea
                required
                rows={3}
                value={reopenReason}
                onChange={e => setReopenReason(e.target.value)}
                placeholder="Explain why this approved/locked timesheet must be reopened..."
                className="w-full px-3 py-2 bg-slate-950 border border-slate-800 rounded-lg text-white"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowReopenModal(false)} className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-sm cursor-pointer">
                Cancel
              </button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-semibold text-sm cursor-pointer">
                Reopen Sheet
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
