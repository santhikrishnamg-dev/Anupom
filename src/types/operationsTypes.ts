/**
 * Types for:
 * - Task A: Client / Contractor Register, Projects/Sites, Approved Designation Rates
 * - Task B: Employee Assignment History & Hourly Rate History
 * - Prompt 3: Monthly Timesheets, Approvals, Settings & Audit Log
 */

export type ClientType = 'Client' | 'Contractor';
export type ClientStatus = 'Active' | 'Inactive' | 'Suspended';
export type ClientSiteStatus = 'Active' | 'Completed' | 'Upcoming' | 'On Hold';
export type EmployeePayType = 'Hourly' | 'Monthly';

export interface ClientAttachment {
  name: string;
  mimeType?: string;
  sizeBytes?: number;
  dataUrl?: string;
  url?: string;
  uploadedAt: string;
  uploadedBy?: string;
}

export interface ClientRecord {
  id: string;
  code: string; // Auto-generated e.g. ATC-CL-001
  name: string;
  type: ClientType;
  crNumber?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  billingAddress?: string;
  paymentTermsDays: number; // e.g., 30, 45, 60
  status: ClientStatus;
  /** Linked Accounts Receivable customer (acc_customers.id) */
  accCustomerId?: string;
  accCustomerCode?: string;
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ClientSiteRecord {
  id: string;
  clientId: string;
  /** Optional link to existing CompanyProject record */
  projectId?: string;
  projectCode?: string;
  code: string;
  name: string;
  location?: string;
  /** Job / scope description shown on Consolidated Monthly Timesheet header */
  job?: string;
  /** Contract / Purchase Order reference shown on Consolidated Monthly Timesheet header */
  contractPoRef?: string;
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  status: ClientSiteStatus;
  createdAt: string;
  updatedAt: string;
}

export type FatOption = 'With FAT' | 'Without FAT';

export interface DesignationRateRecord {
  id: string;
  clientId: string;
  /** Blank / undefined = applies to ALL sites for this client */
  siteId?: string;
  siteName?: string;
  /** From Designation Master */
  designation: string;
  /** Food, Accommodation & Transport basis shown in invoice description */
  fatOption?: FatOption;
  normalRateQAR: number; // 2 decimals
  normalOtRateQAR: number; // Default normal * 1.25, overridable
  nightOtRateQAR?: number; // Optional override; blank = billed at normalOtRateQAR
  fridayOtRateQAR: number; // Default normal * 1.50, overridable
  holidayOtRateQAR: number; // Default normal * 1.50, overridable
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo?: string; // YYYY-MM-DD (blank = open-ended)
  approvalRef?: string;
  attachment?: ClientAttachment;
  notes?: string;
  createdAt: string;
  createdBy: string;
}

export interface EmployeeAssignmentRecord {
  id: string;
  employeeId: string;
  empNo: string;
  employeeName: string;
  clientId: string;
  clientName: string;
  siteId?: string;
  siteName?: string;
  billingDesignation?: string;
  fatOption?: FatOption;
  fromDate: string; // YYYY-MM-DD
  toDate?: string; // YYYY-MM-DD (blank = currently active)
  remarks?: string;
  createdAt: string;
  createdBy: string;
}

export interface EmployeeRateHistoryRecord {
  id: string;
  employeeId: string;
  empNo: string;
  employeeName: string;
  payType: EmployeePayType;
  hourlyRateQAR: number; // 2 decimals
  basicMonthlyWageQAR: number; // 2 decimals
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo?: string; // YYYY-MM-DD (blank = currently active)
  reason?: string;
  createdAt: string;
  createdBy: string;
}

// ============================================================================
// TIMESHEETS MODULE
// ============================================================================

export type TimesheetStatus =
  | 'Draft'
  | 'Ready to Print'
  | 'Sent to Client'
  | 'Approved for Invoicing'
  | 'Submitted'
  | 'Supervisor Approved'
  | 'Contractor Approved'
  | 'Locked';

export type TimesheetDisplayStatus =
  | 'Draft'
  | 'Ready to Print'
  | 'Sent to Client'
  | 'Approved for Invoicing'
  | 'Invoiced / Paid';

export type TimesheetDayType = 'Regular' | 'Friday' | 'Public Holiday';
export type TimesheetAttendanceFlag = 'Work' | 'Absent' | 'Leave';

export interface TimesheetSettings {
  id: 'default';
  normalDailyHours: number; // Default 8
  ramadanDailyHours: number; // Default 6
  ramadanStartDate?: string; // YYYY-MM-DD
  ramadanEndDate?: string; // YYYY-MM-DD
  nightOtStartHour: number; // Default 21 (9:00 PM)
  nightOtEndHour: number; // Default 3 (3:00 AM)
  dailyWarningHours: number; // Default 10
  normalOtMultiplier: number; // Default 1.25
  nightOtMultiplier: number; // Default 1.50
  fridayOtMultiplier: number; // Default 1.50
  holidayOtMultiplier: number; // Default 1.50
  defaultBreakHours: number; // Default 1
  defaultPeriodStartDay: number; // Default 1 (full calendar month)
  updatedAt: string;
  updatedBy: string;
}

export interface TimesheetDailyLine {
  id: string;
  date: string; // YYYY-MM-DD
  dayLabel: string; // e.g., Mon, Tue, Fri
  dayType: TimesheetDayType;
  attendanceFlag: TimesheetAttendanceFlag;
  clientId?: string;
  clientName?: string;
  siteId?: string;
  siteName?: string;
  timeIn?: string; // HH:mm
  timeOut?: string; // HH:mm (may be earlier than timeIn => crosses midnight)
  crossesMidnight?: boolean;
  breakHours: number; // 2 decimals
  /** When true, directHoursEntry is used instead of timeIn/timeOut */
  directEntry?: boolean;
  directHoursEntry?: number;
  // Computed fields (always 2 decimals)
  totalHours: number;
  normalHours: number;
  normalOtHours: number;
  nightOtHours: number;
  fridayOtHours: number;
  holidayOtHours: number;
  exceedsDailyWarning?: boolean;
  remarks?: string;
  source?: 'Manual' | 'Bulk' | 'Excel' | 'Attendance' | 'DefaultTemplate';
  /** Set when locked by an Issued Monthly Invoice to prevent double billing */
  invoicedInvoiceId?: string;
  invoicedInvoiceNo?: string;
}

export interface TimesheetTotals {
  workedDays: number;
  absentDays: number;
  leaveDays: number;
  totalHours: number;
  normalHours: number;
  normalOtHours: number;
  nightOtHours: number;
  fridayOtHours: number;
  holidayOtHours: number;
  warningDaysCount: number;
}

export interface TimesheetClientSummary {
  clientId: string;
  clientName: string;
  siteId: string;
  siteName: string;
  lineCount: number;
  totalHours: number;
  normalHours: number;
  normalOtHours: number;
  nightOtHours: number;
  fridayOtHours: number;
  holidayOtHours: number;
}

export interface TimesheetClientApproval {
  clientId: string;
  clientName: string;
  status:
    | 'Pending'
    | 'Ready to Print'
    | 'Sent to Client'
    | 'Approved for Invoicing'
    | 'Supervisor Approved'
    | 'Contractor Approved';
  printedAt?: string;
  printedBy?: string;
  sentToClientAt?: string;
  sentToClientBy?: string;
  signatoryName?: string;
  approvalDate?: string; // YYYY-MM-DD
  approvedBy?: string;
  approvedAt?: string;
  remarks?: string;
  signedCopyAttachment?: ClientAttachment;
}

export interface TimesheetAuditEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: string;
  action:
    | 'CREATED'
    | 'UPDATED'
    | 'PRINTED'
    | 'SENT_TO_CLIENT'
    | 'APPROVED_FOR_INVOICING'
    | 'SUBMITTED'
    | 'SUPERVISOR_APPROVED'
    | 'CONTRACTOR_APPROVED'
    | 'CLIENT_APPROVED'
    | 'LOCKED'
    | 'REOPENED'
    | 'ATTACHMENT_UPLOADED'
    | 'IMPORTED_EXCEL'
    | 'IMPORTED_ATTENDANCE'
    | 'BULK_ENTRY';
  summary: string;
  reason?: string;
  clientId?: string;
}

export interface TimesheetRecord {
  id: string; // Deterministic: `${employeeId}__${periodStart}__${periodEnd}`
  employeeId: string;
  empNo: string;
  employeeName: string;
  qid: string;
  designation: string;
  billingDesignation?: string;
  payType: EmployeePayType;
  isShiftWorker?: boolean;
  isRamadanEligible?: boolean;
  periodKey: string; // e.g., 2026-12
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  periodLabel: string; // e.g., 1 Dec 2026 to 31 Dec 2026
  primaryClientId?: string;
  primaryClientName?: string;
  primarySiteId?: string;
  primarySiteName?: string;
  lines: TimesheetDailyLine[];
  totals: TimesheetTotals;
  clientSummaries: TimesheetClientSummary[];
  /** Keyed by clientId (or '__unassigned__') when multiple clients exist in one period */
  clientApprovals: Record<string, TimesheetClientApproval>;
  status: TimesheetStatus;
  /** Feed/lock flags set by Payroll / Accounts invoicing */
  isPaid?: boolean;
  isInvoiced?: boolean;
  paidRef?: string;
  invoicedRef?: string;
  signedCopyAttachment?: ClientAttachment;
  submittedBy?: string;
  submittedAt?: string;
  printedBy?: string;
  printedAt?: string;
  sentToClientBy?: string;
  sentToClientAt?: string;
  employeeSignedBy?: string;
  employeeSignedAt?: string;
  employeeSignatureDataUrl?: string;
  supervisorApprovedBy?: string;
  supervisorApprovedAt?: string;
  supervisorSignatureDataUrl?: string;
  contractorApprovedBy?: string;
  contractorApprovedAt?: string;
  contractorSignatureDataUrl?: string;
  lockedBy?: string;
  lockedAt?: string;
  /** Runtime Firestore confirmation state — 'unsynced' records must NOT feed payroll or invoices */
  syncStatus?: 'synced' | 'unsynced';
  auditLog: TimesheetAuditEntry[];
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
}

export type ShiftTemplateScopeType = 'Site' | 'Project' | 'Client' | 'Location';

export interface ShiftTemplateRecord {
  id: string;
  name: string;
  scopeType: ShiftTemplateScopeType;
  /** Client ID, Project ID, or Site ID when scopeType is Client/Project/Site */
  scopeId?: string;
  /** Display name for the assigned Client/Project/Site */
  scopeName?: string;
  /** Location string when scopeType is Location */
  location?: string;
  timeIn: string; // HH:mm
  timeOut: string; // HH:mm (may be earlier than timeIn => crosses midnight)
  breakHours: number; // 2 decimals
  /** 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri (default), 6=Sat */
  weeklyOffDay: number;
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo?: string; // YYYY-MM-DD (blank = open-ended)
  isActive: boolean;
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export type OtherChargeUnit = 'HR' | 'Day' | 'Month' | 'Lump Sum';

export interface OtherChargeRateRecord {
  id: string;
  clientId: string;
  clientName?: string;
  siteId?: string;
  siteName?: string;
  description: string;
  unit: OtherChargeUnit;
  /** Decimals allowed (e.g., 1.9 months) */
  quantity: number;
  unitRateQAR: number; // 2 decimals
  /** Billing period YYYY-MM this charge applies to */
  billingPeriodKey: string;
  poRef?: string;
  notes?: string;
  /** Lock fields populated when included on an Issued Monthly Invoice */
  billedInvoiceId?: string;
  billedInvoiceNo?: string;
  billedPeriodKey?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface MonthlyInvoiceOtherChargeLine {
  id: string;
  otherChargeId: string;
  siteId?: string;
  siteName?: string;
  description: string;
  unit: OtherChargeUnit;
  quantity: number;
  unitRateQAR: number;
  amountQAR: number;
  billingPeriodKey: string;
}

export interface OperationsBackupSnapshot {
  clients: ClientRecord[];
  clientSites: ClientSiteRecord[];
  clientDesignationRates: DesignationRateRecord[];
  employeeAssignments: EmployeeAssignmentRecord[];
  employeeRateHistory: EmployeeRateHistoryRecord[];
  timesheets: TimesheetRecord[];
  timesheetSettings: TimesheetSettings;
  payrollSettings?: PayrollSettings;
  shiftTemplates?: ShiftTemplateRecord[];
  otherCharges?: OtherChargeRateRecord[];
  monthlyInvoices?: MonthlyInvoiceRecord[];
  monthlyInvoiceCreditNotes?: MonthlyInvoiceCreditNoteRecord[];
}

// ============================================================================
// HOURLY PAYROLL SETTINGS & COMPUTATION
// ============================================================================

export interface PayrollSettings {
  id: 'default';
  normalOtMultiplier: number; // Default 1.25
  nightOtMultiplier: number; // Default 1.50
  fridayOtMultiplier: number; // Default 1.50
  holidayOtMultiplier: number; // Default 1.50
  minWageBasicQAR: number; // Default 1000
  minWageHousingQAR: number; // Default 500
  minWageFoodQAR: number; // Default 300
  updatedAt: string;
  updatedBy: string;
}

export type HourlyPayrollExceptionCode =
  | 'NO_TIMESHEET'
  | 'UNAPPROVED_TIMESHEET'
  | 'MISSING_RATE';

export interface HourlyPayrollException {
  employeeId: string;
  empNo: string;
  employeeName: string;
  periodKey: string;
  timesheetId?: string;
  timesheetStatus?: string;
  code: HourlyPayrollExceptionCode;
  message: string;
  missingDates?: string[];
}

export interface HourlyPayrollRateBucket {
  date: string;
  rateQAR: number;
  normalHours: number;
  normalPay: number;
  normalOtHours: number;
  normalOtPay: number;
  nightOtHours: number;
  nightOtPay: number;
  fridayOtHours: number;
  fridayOtPay: number;
  holidayOtHours: number;
  holidayOtPay: number;
  totalHours: number;
  totalPay: number;
}

export interface HourlyPayrollManualAdditions {
  approvedPaidLeave: number;
  allowances: number;
  minWageAdjustment: number;
  notes?: string;
}

export interface HourlyPayrollClientSiteBreakdown {
  clientId: string;
  clientName: string;
  siteId?: string;
  siteName: string;
  workedDays: number;
  normalHours: number;
  normalOtHours: number;
  nightOtHours: number;
  fridayOtHours: number;
  holidayOtHours: number;
  totalHours: number;
  totalPayQAR: number;
}

export interface HourlyPayrollResult {
  employeeId: string;
  periodKey: string;
  timesheetId: string;
  timesheetStatus: TimesheetStatus;
  workedDays: number;
  effectiveRates: number[];
  primaryHourlyRateQAR: number;
  normalHours: number;
  normalPay: number;
  normalOtHours: number;
  normalOtPay: number;
  nightOtHours: number;
  nightOtPay: number;
  fridayOtHours: number;
  fridayOtPay: number;
  holidayOtHours: number;
  holidayOtPay: number;
  totalHours: number;
  totalWorkPay: number;
  manualAdditions: HourlyPayrollManualAdditions;
  totalManualAdditions: number;
  grossPay: number;
  isFullMonth: boolean;
  minWageThresholdQAR: number;
  belowMinimumWage: boolean;
  minWageShortfallQAR: number;
  dailyBuckets: HourlyPayrollRateBucket[];
  clientSiteBreakdown: HourlyPayrollClientSiteBreakdown[];
}

// ============================================================================
// MONTHLY INVOICE MODULE
// ============================================================================

export type MonthlyInvoiceStatus =
  | 'Draft'
  | 'Approved'
  | 'Issued'
  | 'Partially Paid'
  | 'Paid'
  | 'Cancelled';

export interface MonthlyInvoiceEmployeeLine {
  id: string;
  siteId: string;
  siteName: string;
  employeeId: string;
  empNo: string;
  employeeName: string;
  qid: string;
  billingDesignation: string;
  /** Food, Accommodation & Transport option used on the invoice description */
  fatOption?: FatOption;
  /** Rate bucket key showing effective rates (separate rows if mid-period change) */
  rateEffectiveFrom?: string;
  rateEffectiveTo?: string;
  rateRevisionLabel?: string;
  normalHours: number;
  normalRateQAR: number;
  normalAmountQAR: number;
  normalOtHours: number;
  normalOtRateQAR: number;
  normalOtAmountQAR: number;
  nightOtHours: number;
  nightOtRateQAR: number;
  nightOtAmountQAR: number;
  fridayOtHours: number;
  fridayOtRateQAR: number;
  fridayOtAmountQAR: number;
  holidayOtHours: number;
  holidayOtRateQAR: number;
  holidayOtAmountQAR: number;
  totalHours: number;
  lineTotalQAR: number;
  /** References to underlying timesheet & daily line IDs locked upon issuing */
  sourceRefs: Array<{ timesheetId: string; lineId: string; date: string }>;
  /** Internal cost basis for margin dashboard (finance roles only) */
  estimatedWageCostQAR: number;
}

/** Daily timesheet entry strictly filtered to the client/project billed on this invoice */
export interface MonthlyInvoiceTimesheetEntry {
  employeeId: string;
  empNo: string;
  employeeName: string;
  qid?: string;
  billingDesignation: string;
  siteId: string;
  siteName: string;
  date: string; // YYYY-MM-DD
  dayLabel: string;
  dayType?: string;
  normalHours: number;
  normalOtHours: number;
  nightOtHours: number;
  fridayOtHours: number;
  holidayOtHours: number;
  totalHours: number;
  remarks?: string;
}

export interface MonthlyInvoiceManualAdjustment {
  id: string;
  type: 'Addition' | 'Deduction';
  description: string;
  reason: string;
  amountQAR: number;
}

export interface MonthlyInvoiceSiteSubtotal {
  siteId: string;
  siteName: string;
  totalHours: number;
  amountQAR: number;
}

export interface MonthlyInvoiceDesignationSubtotal {
  billingDesignation: string;
  employeeCount: number;
  normalHours: number;
  normalOtHours: number;
  nightOtHours: number;
  fridayOtHours: number;
  holidayOtHours: number;
  totalHours: number;
  amountQAR: number;
}

export interface MonthlyInvoiceException {
  clientId: string;
  clientName: string;
  siteId: string;
  siteName: string;
  employeeId: string;
  empNo: string;
  employeeName: string;
  billingDesignation: string;
  date: string;
  timesheetId: string;
  lineId: string;
  message: string;
}

export interface MonthlyInvoiceAuditEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: string;
  action: 'CREATED' | 'UPDATED' | 'APPROVED' | 'ISSUED' | 'PAYMENT_RECORDED' | 'CANCELLED' | 'CREDIT_NOTE_ISSUED';
  summary: string;
  reason?: string;
}

export interface MonthlyInvoiceRecord {
  id: string;
  invoiceNo: string; // ATC-INV-YYYYMM-0001
  clientId: string;
  clientName: string;
  clientCode?: string;
  clientCrNumber?: string;
  clientAddress?: string;
  clientContactPerson?: string;
  accCustomerId?: string;
  /** Optional site/project filter when generated for a single project/site */
  siteFilterId?: string;
  siteFilterName?: string;
  projectName?: string;
  projectCode?: string;
  periodKey: string; // YYYY-MM
  periodStart: string; // YYYY-MM-DD
  periodEnd: string; // YYYY-MM-DD
  periodLabel: string;
  invoiceDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  paymentTermsDays: number;
  clientPoRef?: string;
  lines: MonthlyInvoiceEmployeeLine[];
  /** Daily working-hour entries strictly for this invoice's client/project & applicable employees */
  attachedTimesheetEntries?: MonthlyInvoiceTimesheetEntry[];
  otherChargeLines?: MonthlyInvoiceOtherChargeLine[];
  subtotalOtherChargesQAR?: number;
  siteSubtotals: MonthlyInvoiceSiteSubtotal[];
  designationSubtotals: MonthlyInvoiceDesignationSubtotal[];
  manualAdjustments: MonthlyInvoiceManualAdjustment[];
  subtotalLinesQAR: number;
  adjustmentsNetQAR: number;
  grossTotalQAR: number;
  retentionPercent?: number;
  retentionDeductionQAR: number;
  advanceDeductionQAR: number;
  netReceivableQAR: number;
  amountPaidQAR: number;
  creditedAmountQAR: number;
  balanceDueQAR: number;
  estimatedWageCostQAR: number;
  exceptions: MonthlyInvoiceException[];
  status: MonthlyInvoiceStatus;
  /** Linked Accounts Receivable invoice & posted GL journal */
  arInvoiceId?: string;
  arInvoiceDocNo?: string;
  arJournalId?: string;
  arJournalDocNo?: string;
  cancelReversalJournalId?: string;
  cancelReversalDocNo?: string;
  notes?: string;
  auditLog: MonthlyInvoiceAuditEntry[];
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
  approvedAt?: string;
  approvedBy?: string;
  issuedAt?: string;
  issuedBy?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  cancelReason?: string;
}

export interface MonthlyInvoiceCreditNoteRecord {
  id: string;
  creditNoteNo: string; // ATC-CN-YYYYMM-0001
  invoiceId: string;
  invoiceNo: string;
  clientId: string;
  clientName: string;
  creditDate: string;
  amountQAR: number;
  reason: string;
  arCreditNoteId?: string;
  arCreditNoteDocNo?: string;
  arJournalId?: string;
  createdAt: string;
  createdBy: string;
}

