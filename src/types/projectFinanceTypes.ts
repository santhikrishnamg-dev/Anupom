/**
 * Types for Project Cost Register, Project Profit & Loss,
 * Legal Recovery, Contract Terms, and Supplier Register extensions.
 *
 * Currency: QAR | Timezone: Asia/Qatar | Precision: 2 decimals
 */

export type ProjectCostSourceType =
  | 'payroll'
  | 'po'
  | 'ap_bill'
  | 'petty_cash'
  | 'fleet'
  | 'asset'
  | 'manual'
  | 'allocation';

export type ProjectCostPaidStatus = 'Unpaid' | 'Partially Paid' | 'Paid';

export interface ProjectCostCategoryRecord {
  id: string;
  name: string;
  code: string;
  isOverhead: boolean;
  isDefault: boolean;
  isActive: boolean;
  sortOrder: number;
  description?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ProjectCostRecord {
  id: string;
  date: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  projectId: string;
  projectName: string;
  siteId?: string;
  siteName?: string;
  categoryId: string;
  categoryName: string;
  isOverhead: boolean;
  description: string;
  supplierId?: string;
  supplierName?: string;
  amountQAR: number;
  reference: string;
  attachmentUrl?: string;
  attachmentName?: string;
  paidStatus: ProjectCostPaidStatus;
  sourceType: ProjectCostSourceType;
  /** Unique deduplication key ensuring PO -> AP bill -> payment counts ONCE */
  sourceKey: string;
  sourceDocId?: string;
  linkedPoId?: string;
  linkedApBillId?: string;
  allocationGroupId?: string;
  allocationMethod?: 'percentage' | 'hours';
  allocationPct?: number;
  allocationHours?: number;
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ProjectContractTermsRecord {
  id: string; // `${projectId}` or `${clientId}__${projectId}`
  clientId: string;
  clientName: string;
  projectId: string;
  projectName: string;
  siteId?: string;
  siteName?: string;
  contractPoNumber: string;
  startDate?: string; // YYYY-MM-DD
  expiryDate?: string; // YYYY-MM-DD
  paymentDays: number;
  retentionPct: number;
  noticePeriodDays: number;
  disputeClause: string;
  governingLaw: string;
  /** Strict guard: letter templates MUST NOT add interest or penalties unless true */
  allowsInterestOrPenalty: boolean;
  interestRatePct?: number;
  penaltyClauseSummary?: string;
  signedCopyUrl?: string;
  signedCopyName?: string;
  clientSignatoryName?: string;
  notes?: string;
  updatedAt: string;
  updatedBy: string;
}

export type LegalRecoveryStage =
  | 'Reminder 1'
  | 'Reminder 2'
  | 'Final Demand'
  | 'Legal Notice'
  | 'Case Filed'
  | 'Judgment/Settlement'
  | 'Recovered'
  | 'Written Off';

export const LEGAL_RECOVERY_STAGES: LegalRecoveryStage[] = [
  'Reminder 1',
  'Reminder 2',
  'Final Demand',
  'Legal Notice',
  'Case Filed',
  'Judgment/Settlement',
  'Recovered',
  'Written Off',
];

export interface LegalRecoveryStageTriggerConfig {
  reminder1Days: number;
  reminder2Days: number;
  finalDemandDays: number;
  legalNoticeDays: number;
  caseFiledDays: number;
  judgmentSettlementDays: number;
  contractExpiryAlertDays: number;
}

export interface LegalRecoverySettings {
  id: 'default';
  triggers: LegalRecoveryStageTriggerConfig;
  defaultGoverningLaw: string;
  updatedAt: string;
  updatedBy: string;
}

export interface LegalRecoveryDocument {
  id: string;
  name: string;
  category: 'Notice' | 'Claim' | 'Evidence' | 'Settlement' | 'Court Filing' | 'Other';
  url?: string;
  uploadedAt: string;
  uploadedBy: string;
}

export interface LegalRecoveryCostItem {
  id: string;
  date: string; // YYYY-MM-DD
  description: string;
  vendorOrCourt: string;
  amountQAR: number;
  reference?: string;
  addedBy: string;
}

export interface LegalRecoveryStageHistoryEntry {
  id: string;
  fromStage: LegalRecoveryStage | 'None';
  toStage: LegalRecoveryStage;
  changedAt: string;
  changedBy: string;
  note?: string;
}

export type DoubtfulDebtProvisionStatus = 'None' | 'Pending Approval' | 'Approved' | 'Rejected';

export interface LegalRecoveryCaseRecord {
  id: string; // keyed by monthly invoice id
  invoiceId: string;
  invoiceNo: string;
  clientId: string;
  clientName: string;
  projectId?: string;
  projectName?: string;
  periodKey: string;
  invoiceDate: string; // YYYY-MM-DD
  dueDate: string; // YYYY-MM-DD
  invoiceAmountQAR: number;
  balanceDueQAR: number;
  stage: LegalRecoveryStage;
  taskOwner: string;
  nextActionDate?: string; // YYYY-MM-DD
  isDisputed: boolean;
  disputeReason?: string;
  documents: LegalRecoveryDocument[];
  legalCostItems: LegalRecoveryCostItem[];
  legalCostsQAR: number;
  stageHistory: LegalRecoveryStageHistoryEntry[];
  doubtfulDebtProvisionQAR: number;
  provisionReason?: string;
  provisionStatus: DoubtfulDebtProvisionStatus;
  provisionEnteredBy?: string;
  provisionEnteredAt?: string;
  provisionApprovedBy?: string;
  provisionApprovedAt?: string;
  provisionRejectionReason?: string;
  notes?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface RecoveryLetterTemplateRecord {
  id: string;
  stage: Exclude<LegalRecoveryStage, 'Recovered' | 'Written Off'>;
  title: string;
  subject: string;
  body: string;
  /** Mandatory disclaimer shown on every preview/print */
  legalReviewNotice: string;
  updatedAt: string;
  updatedBy: string;
}

export type InvoiceTrackerStage =
  | 'Draft'
  | 'Approved'
  | 'Issued'
  | 'Submitted to client'
  | 'Acknowledged'
  | 'Disputed'
  | 'Partially Paid'
  | 'Paid';

export const INVOICE_TRACKER_STAGES: InvoiceTrackerStage[] = [
  'Draft',
  'Approved',
  'Issued',
  'Submitted to client',
  'Acknowledged',
  'Disputed',
  'Partially Paid',
  'Paid',
];

export interface InvoiceTrackerEntryRecord {
  id: string; // keyed by MonthlyInvoiceRecord.id
  invoiceId: string;
  invoiceNo: string;
  clientId: string;
  clientName: string;
  projectName?: string;
  periodKey: string;
  submittedToClient?: boolean;
  submittedDate?: string; // YYYY-MM-DD
  receivedBy?: string;
  acknowledged?: boolean;
  acknowledgedDate?: string; // YYYY-MM-DD
  acknowledgedBy?: string;
  isDisputed?: boolean;
  disputeReason?: string;
  followUpNotes?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ProjectFinanceBackupSnapshot {
  projectCostCategories: ProjectCostCategoryRecord[];
  projectCosts: ProjectCostRecord[];
  projectContracts: ProjectContractTermsRecord[];
  legalRecoveryCases: LegalRecoveryCaseRecord[];
  legalRecoveryTemplates: RecoveryLetterTemplateRecord[];
  legalRecoverySettings: LegalRecoverySettings;
  invoiceTrackerEntries?: InvoiceTrackerEntryRecord[];
}
