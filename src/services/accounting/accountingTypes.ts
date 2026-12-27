import { ApproverRef } from '../../types';
import { daysInCalendarMonth, formatISODateParts, parseISODateParts, roundQAR } from '../../utils/qatarDateMoney';

export type AccDocType = 'JV' | 'OB' | 'AR' | 'AP' | 'PV' | 'RV' | 'CN' | 'FA' | 'PR' | 'TX';

export type AccPeriodStatus = 'Open' | 'Soft-close' | 'Hard-close';

export type AccCoaLevel = 'Class' | 'Group' | 'Control' | 'Posting';

export type AccAccountType =
  | 'Asset'
  | 'Liability'
  | 'Equity'
  | 'Revenue'
  | 'COGS'
  | 'OperatingExpense'
  | 'FinanceOther';

export type AccNormalBalance = 'Debit' | 'Credit';

export type AccCashFlowClass =
  | 'Operating'
  | 'Investing'
  | 'Financing'
  | 'CashEquivalent'
  | 'None';

export type AccStatementLine =
  | 'BS-CashAndBank'
  | 'BS-TradeAndOtherReceivables'
  | 'BS-PrepaymentsAndAdvances'
  | 'BS-Inventory'
  | 'BS-PropertyPlantEquipment'
  | 'BS-IntangiblesAndROU'
  | 'BS-OtherNonCurrentAssets'
  | 'BS-TradeAndOtherPayables'
  | 'BS-PayrollAndProvisions'
  | 'BS-TaxLiabilities'
  | 'BS-BorrowingsAndLeases'
  | 'BS-NonCurrentProvisionsAndDebt'
  | 'BS-ShareCapitalAndReserves'
  | 'BS-RetainedEarnings'
  | 'IS-Revenue'
  | 'IS-CostOfSales'
  | 'IS-OperatingExpenses'
  | 'IS-DepreciationAmortization'
  | 'IS-FinanceAndOther'
  | 'IS-IncomeTax';

export interface AccActor {
  userId: string;
  empNo: string;
  userName: string;
  role: string;
}

export interface AccAccount {
  id: string;
  code: string;
  nameEn: string;
  nameAr: string;
  level: AccCoaLevel;
  type: AccAccountType;
  parentId: string | null;
  normalBalance: AccNormalBalance;
  cashFlowClass: AccCashFlowClass;
  statementLine: AccStatementLine;
  allowManualPosting: boolean;
  costCentreRequired: boolean;
  active: boolean;
  hasTransactions: boolean;
  openingDebit: number;
  openingCredit: number;
  openingBalance: number;
  openingCostCentre?: string;
  isSystemSeeded?: boolean;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AccFiscalYear {
  id: string;
  code: string; // e.g. 'FY2026' or 'FY2026-27'
  label: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  startMonth: number; // 1..12
  status: 'Open' | 'Closing' | 'Closed';
  openingBalancesPosted: boolean;
  openingBalanceDocNo?: string;
  openingBalanceAsOfDate?: string;
  openingBalancePostedAt?: string;
  openingBalancePostedBy?: string;
  openingBalancePostedById?: string;
  openingBalanceCheckerId?: string;
  openingBalanceCheckerName?: string;
  openingBalanceTotalQAR?: number;
  closedAt?: string;
  closedBy?: string;
  closingJournalId?: string;
  closingJournalDocNo?: string;
  closingNetProfitQAR?: number;
  closingLegalReserveTransferQAR?: number;
  rolledForwardToFyId?: string;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AccPeriod {
  id: string;
  fiscalYearId: string;
  fiscalYearCode: string;
  periodNumber: number; // 1..12
  monthKey: string; // YYYY-MM
  label: string; // e.g. 'Jan 2026'
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  status: AccPeriodStatus;
  softClosedAt?: string;
  softClosedBy?: string;
  hardClosedAt?: string;
  hardClosedBy?: string;
  reopenedReason?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AccCounter {
  id: string; // `${fiscalYearCode}_${docType}`
  docType: AccDocType;
  docTypeLabel: string;
  fiscalYearCode: string;
  prefix: string;
  nextNumber: number;
  padding: number;
  lastIssuedNumber?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AccDefaultAccountMappings {
  arControlAccountId: string;
  apControlAccountId: string;
  retainedEarningsAccountId: string;
  currentYearEarningsAccountId: string;
  openingBalanceEquityAccountId: string;
  fxGainLossAccountId: string;
  bankChargesAccountId: string;
  eosbProvisionAccountId: string;
  salariesPayableAccountId: string;
  wpsPayableAccountId: string;
  leaveTicketProvisionAccountId: string;
  pettyCashAccountId: string;
  cashOnHandAccountId: string;
  defaultBankAccountId: string;
  retentionReceivableAccountId: string;
  retentionPayableAccountId: string;
  whtPayableAccountId: string;
  incomeTaxPayableAccountId: string;
  vatInputAccountId: string;
  vatOutputAccountId: string;
  advanceToSuppliersAccountId: string;
  advanceFromCustomersAccountId: string;
  staffLoansAccountId: string;
  depreciationExpenseAccountId: string;
  pdcReceivableAccountId: string;
  eclAllowanceAccountId: string;
  badDebtExpenseAccountId: string;
  defaultRevenueAccountId: string;
  salesDiscountsAccountId: string;
  pdcPayableAccountId: string;
  prepaidVisaAccountId: string;
  visaExpenseAccountId: string;
  defaultExpenseAccountId: string;
  cwipAccountId: string;
  assetDisposalGainLossAccountId: string;
  inventoryAccountId: string;
  inventoryCogsAccountId: string;
  fleetFuelAccountId: string;
  fleetMaintenanceAccountId: string;
}

export interface AccApprovalThresholds {
  autoPostLimitQAR: number;
  financeCheckerAboveQAR: number;
  gmApprovalAboveQAR: number;
  dualSignOffAboveQAR: number;
  supplierPaymentApprovalAboveQAR: number;
  enforceMakerChecker: boolean;
  allowOwnerSelfApproval?: boolean;
}

export interface AccWhtCategory {
  code: string;
  label: string;
  ratePct: number;
  effectiveFrom?: string; // YYYY-MM-DD
  effectiveTo?: string;   // YYYY-MM-DD
  notes?: string;
  active: boolean;
}

export interface AccVatCode {
  code: string;
  label: string;
  scope: 'Output' | 'Input' | 'Both';
  treatment: 'Standard' | 'Zero-Rated' | 'Exempt' | 'Out-of-Scope';
  ratePct: number;
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo?: string;  // YYYY-MM-DD
  active: boolean;
}

export type AccTaxRuleType = 'CIT' | 'WHT' | 'VAT' | 'PILLAR_TWO';

export interface AccTaxRateRule {
  id: string;
  taxType: AccTaxRuleType;
  code: string;
  label: string;
  ratePct: number;
  effectiveFrom: string; // YYYY-MM-DD
  effectiveTo?: string;  // YYYY-MM-DD
  notes?: string;
  active: boolean;
}

export interface AccVisaAmortisationSettings {
  enabled: boolean;
  defaultMonths: number;
}

export interface AccTaxSettings {
  corporateIncomeTaxRatePct: number;
  citEffectiveFrom?: string;
  qatariGccOwnershipPct?: number;
  foreignOwnershipPct?: number;
  ownershipConfirmed?: boolean;
  incomeTaxExpenseAccountId?: string;
  pillarTwoEnabled?: boolean;
  pillarTwoMinRatePct?: number;
  pillarTwoEffectiveFrom?: string;
  defaultWhtRatePct: number;
  whtEffectiveFrom?: string;
  vatEnabled: boolean; // OFF by default (Qatar has not implemented VAT)
  vatRatePct: number;
  vatEffectiveFrom?: string;
  vatCodes?: AccVatCode[];
  rateSchedule?: AccTaxRateRule[];
  citFilingMonthsAfterYearEnd?: number;
  whtFilingDayOfNextMonth?: number;
  wpsMonthlyDueDay?: number;
  recordRetentionYears?: number;
}

export interface AccApproverSettings {
  journalChecker: ApproverRef | null;
  journalGmApprover: ApproverRef | null;
  periodCloseController: ApproverRef | null;
  periodCloseGmSignOff: ApproverRef | null;
  openingBalanceChecker: ApproverRef | null;
  paymentApprover: ApproverRef | null;
}

export interface AccStatutoryReserveSettings {
  legalReservePct: number;
  legalReserveCapPct: number;
  legalReserveAccountId: string;
  shareCapitalAccountId: string;
}

export interface AccEclMatrixSettings {
  currentPct: number;
  days1to30Pct: number;
  days31to60Pct: number;
  days61to90Pct: number;
  days91to120Pct: number;
  over120Pct: number;
}

export type AccRateReviewKey = 'taxDepreciation' | 'eclMatrix' | 'vatCodes' | 'whtCategories';

export interface AccRateReviewStamp {
  reviewedBy: string;
  reviewedById?: string;
  reviewedOn: string; // YYYY-MM-DD
  notes?: string;
}

export interface AccSettings {
  id: 'default';
  tenantId: string;
  baseCurrency: 'QAR';
  fiscalYearStartMonth: number;
  defaultMappings: AccDefaultAccountMappings;
  approvalThresholds: AccApprovalThresholds;
  taxSettings: AccTaxSettings;
  approvers: AccApproverSettings;
  fxRates: Record<string, number>;
  statutoryReserve: AccStatutoryReserveSettings;
  eclMatrix: AccEclMatrixSettings;
  whtCategories: AccWhtCategory[];
  visaAmortisation: AccVisaAmortisationSettings;
  pettyCashCategoryMappings: Record<string, string>;
  payrollMappings: AccPayrollComponentMappings;
  budgetSettings?: AccBudgetSettings;
  rateReviews?: Partial<Record<AccRateReviewKey, AccRateReviewStamp>>;
  updatedAt: string;
  updatedBy: string;
}

export type AccAuditEntityType =
  | 'AccSettings'
  | 'AccAccount'
  | 'AccFiscalYear'
  | 'AccPeriod'
  | 'AccCounter'
  | 'AccOpeningBalance'
  | 'AccJournal'
  | 'AccBalance'
  | 'AccRecurringTemplate'
  | 'AccYearEndClose'
  | 'AccYearEndRequest'
  | 'AccCustomer'
  | 'AccArInvoice'
  | 'AccArReceipt'
  | 'AccArWriteOff'
  | 'AccArEcl'
  | 'AccVendorProfile'
  | 'AccApBill'
  | 'AccApPayment'
  | 'AccBankAccount'
  | 'AccBankStatement'
  | 'AccCheque'
  | 'AccBankTransfer'
  | 'AccSourcePosting'
  | 'AccAssetAccounting'
  | 'AccAssetCategoryMapping'
  | 'AccAssetDepreciationRun'
  | 'AccAssetDisposal'
  | 'AccAssetCwip'
  | 'AccPayrollPosting'
  | 'AccTaxComputation'
  | 'AccWhtRemittance'
  | 'AccVatEntry'
  | 'AccBudget'
  | 'AccRateSettings'
  | 'AccRuleChange';

export interface AccAuditLog {
  id: string;
  authUid?: string;
  userId: string;
  empNo: string;
  userName: string;
  userRole: string;
  timestamp: string;      // ISO UTC
  qatarTimestamp: string; // DD/MM/YYYY HH:mm (Asia/Qatar)
  action: string;
  entityType: AccAuditEntityType;
  entityId: string;
  summary: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}

export interface AccCostCentreRef {
  id: string;
  code: string;
  name: string;
  source: 'CompanyProfile' | 'Project' | 'Department';
  status: string;
}

export interface OpeningBalanceInputLine {
  accountId: string;
  debit: number;
  credit: number;
  costCentre?: string;
}

export type AccJournalType = 'Manual' | 'Recurring' | 'Reversing' | 'Adjusting' | 'Closing';

export type AccJournalStatus = 'Draft' | 'Pending Approval' | 'Posted' | 'Reversed' | 'Rejected';

export interface AccAttachment {
  id: string;
  name: string;
  url: string;
  storagePath?: string;
  mimeType?: string;
  sizeBytes?: number;
  uploadedAt: string;
  uploadedBy: string;
}

export interface AccJournalLine {
  lineNo: number;
  accountId: string;
  accountCode: string;
  accountNameEn: string;
  debitForeign: number;
  creditForeign: number;
  debitQAR: number;
  creditQAR: number;
  costCentre?: string;
  project?: string;
  department?: string;
  description?: string;
}

export interface AccJournalVoucher {
  id: string;
  docNo: string;
  docType: AccDocType;
  journalType: AccJournalType;
  status: AccJournalStatus;
  sourceType: string;
  sourceId: string;
  idempotencyKey: string;
  fiscalYearId: string;
  fiscalYearCode: string;
  periodId: string;
  periodLabel: string;
  monthKey: string;
  journalDate: string; // YYYY-MM-DD
  currency: string;
  exchangeRate: number;
  narration: string;
  referenceNo?: string;
  lines: AccJournalLine[];
  totalDebitForeign: number;
  totalCreditForeign: number;
  totalDebitQAR: number;
  totalCreditQAR: number;
  attachments: AccAttachment[];
  recurringTemplateId?: string;
  recurringRunMonth?: string;
  autoReverseNextPeriod?: boolean;
  autoReversedDone?: boolean;
  reversesJournalId?: string;
  reversesDocNo?: string;
  reversedByJournalId?: string;
  reversedByDocNo?: string;
  reversedAt?: string;
  reversedBy?: string;
  reversalReason?: string;
  makerId: string;
  makerUid?: string;
  makerEmpNo: string;
  makerName: string;
  makerRole: string;
  submittedAt?: string;
  checkerId?: string;
  checkerUid?: string;
  checkerEmpNo?: string;
  checkerName?: string;
  checkedAt?: string;
  gmApproverId?: string;
  gmApproverName?: string;
  gmApprovedAt?: string;
  rejectedReason?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  postedAt?: string;
  postedBy?: string;
  postedById?: string;
  postedByUid?: string;
  systemPosted?: boolean;
  selfApproved?: boolean;
  assignedApprovers?: Record<string, ApproverRef>;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AccBalance {
  id: string;
  fiscalYearId: string;
  fiscalYearCode: string;
  periodId: string;
  periodNumber: number;
  monthKey: string;
  accountId: string;
  accountCode: string;
  accountNameEn: string;
  accountType: AccAccountType;
  normalBalance: AccNormalBalance;
  isOpeningRollover?: boolean;
  debitTotal: number;
  creditTotal: number;
  netChange: number;
  txCount: number;
  updatedAt: string;
  updatedBy: string;
}

export interface AccRecurringTemplate {
  id: string;
  templateName: string;
  description: string;
  journalType: 'Recurring';
  active: boolean;
  currency: string;
  exchangeRate: number;
  dayOfMonth: number;
  startMonthKey: string; // YYYY-MM
  endMonthKey?: string;
  lastGeneratedMonthKey?: string;
  nextRunMonthKey: string;
  lines: AccJournalLine[];
  totalDebitQAR: number;
  totalCreditQAR: number;
  autoSubmitForApproval: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export const DEFAULT_FX_RATES_TO_QAR: Record<string, number> = {
  QAR: 1,
  USD: 3.64,
  EUR: 3.95,
  GBP: 4.62,
  AED: 0.991,
  SAR: 0.971,
  KWD: 11.88,
  BHD: 9.65,
  OMR: 9.45,
};

export const ACC_DOC_TYPE_DEFINITIONS: Array<{
  docType: AccDocType;
  label: string;
  defaultPrefix: string;
  padding: number;
}> = [
  { docType: 'JV', label: 'Journal Voucher', defaultPrefix: 'JV', padding: 5 },
  { docType: 'OB', label: 'Opening Balance Voucher', defaultPrefix: 'OB', padding: 4 },
  { docType: 'AR', label: 'Customer Invoice (AR)', defaultPrefix: 'AR', padding: 5 },
  { docType: 'AP', label: 'Vendor Bill (AP)', defaultPrefix: 'AP', padding: 5 },
  { docType: 'PV', label: 'Payment Voucher', defaultPrefix: 'PV', padding: 5 },
  { docType: 'RV', label: 'Receipt Voucher', defaultPrefix: 'RV', padding: 5 },
  { docType: 'CN', label: 'Credit / Debit Note', defaultPrefix: 'CN', padding: 5 },
  { docType: 'FA', label: 'Fixed Asset Depreciation', defaultPrefix: 'FA', padding: 4 },
  { docType: 'PR', label: 'Payroll GL Batch', defaultPrefix: 'PR', padding: 4 },
  { docType: 'TX', label: 'Tax & WHT Return', defaultPrefix: 'TX', padding: 4 },
];

export const EMPTY_DEFAULT_MAPPINGS: AccDefaultAccountMappings = {
  arControlAccountId: '',
  apControlAccountId: '',
  retainedEarningsAccountId: '',
  currentYearEarningsAccountId: '',
  openingBalanceEquityAccountId: '',
  fxGainLossAccountId: '',
  bankChargesAccountId: '',
  eosbProvisionAccountId: '',
  salariesPayableAccountId: '',
  wpsPayableAccountId: '',
  leaveTicketProvisionAccountId: '',
  pettyCashAccountId: '',
  cashOnHandAccountId: '',
  defaultBankAccountId: '',
  retentionReceivableAccountId: '',
  retentionPayableAccountId: '',
  whtPayableAccountId: '',
  incomeTaxPayableAccountId: '',
  vatInputAccountId: '',
  vatOutputAccountId: '',
  advanceToSuppliersAccountId: '',
  advanceFromCustomersAccountId: '',
  staffLoansAccountId: '',
  depreciationExpenseAccountId: '',
  pdcReceivableAccountId: '',
  eclAllowanceAccountId: '',
  badDebtExpenseAccountId: '',
  defaultRevenueAccountId: '',
  salesDiscountsAccountId: '',
  pdcPayableAccountId: '',
  prepaidVisaAccountId: '',
  visaExpenseAccountId: '',
  defaultExpenseAccountId: '',
  cwipAccountId: '',
  assetDisposalGainLossAccountId: '',
  inventoryAccountId: '',
  inventoryCogsAccountId: '',
  fleetFuelAccountId: '',
  fleetMaintenanceAccountId: '',
};

export const DEFAULT_ECL_MATRIX: AccEclMatrixSettings = {
  currentPct: 0.5,
  days1to30Pct: 1,
  days31to60Pct: 3,
  days61to90Pct: 10,
  days91to120Pct: 25,
  over120Pct: 60,
};

export const DEFAULT_WHT_CATEGORIES: AccWhtCategory[] = [
  { code: 'EXEMPT', label: 'Exempt / Qatar Resident (0%)', ratePct: 0, effectiveFrom: '2019-01-01', active: true },
  { code: 'NR_SERVICES', label: 'Non-Resident Technical & Management Services', ratePct: 5, effectiveFrom: '2019-01-01', active: true },
  { code: 'NR_ROYALTIES', label: 'Non-Resident Royalties & Software Licenses', ratePct: 5, effectiveFrom: '2019-01-01', active: true },
  { code: 'NR_INTEREST', label: 'Non-Resident Interest & Finance Fees', ratePct: 5, effectiveFrom: '2019-01-01', active: true },
  { code: 'NR_RENTAL', label: 'Non-Resident Equipment / Asset Rental', ratePct: 5, effectiveFrom: '2019-01-01', active: true },
  { code: 'NR_OTHER', label: 'Other Non-Resident WHT Payments', ratePct: 5, effectiveFrom: '2019-01-01', active: true },
];

export const DEFAULT_VAT_CODES: AccVatCode[] = [
  { code: 'VAT-STD', label: 'Standard Rated Supply / Purchase', scope: 'Both', treatment: 'Standard', ratePct: 5, effectiveFrom: '2027-01-01', active: true },
  { code: 'VAT-ZERO', label: 'Zero-Rated Export / Supply (0%)', scope: 'Both', treatment: 'Zero-Rated', ratePct: 0, effectiveFrom: '2027-01-01', active: true },
  { code: 'VAT-EX', label: 'Exempt Supply / Purchase', scope: 'Both', treatment: 'Exempt', ratePct: 0, effectiveFrom: '2027-01-01', active: true },
  { code: 'VAT-OOS', label: 'Out of Scope', scope: 'Both', treatment: 'Out-of-Scope', ratePct: 0, effectiveFrom: '2027-01-01', active: true },
];

export const DEFAULT_TAX_RATE_SCHEDULE: AccTaxRateRule[] = [
  { id: 'rule_cit_2019', taxType: 'CIT', code: 'CIT-STD', label: 'Corporate Income Tax — Foreign Share (Law 24/2018)', ratePct: 10, effectiveFrom: '2019-01-01', notes: 'Editable statutory default; confirm with auditor / GTA', active: true },
  { id: 'rule_wht_2019', taxType: 'WHT', code: 'WHT-STD', label: 'Withholding Tax — Non-Resident Payments', ratePct: 5, effectiveFrom: '2019-01-01', notes: 'Applies to payments to non-residents without PE', active: true },
  { id: 'rule_p2_2025', taxType: 'PILLAR_TWO', code: 'GMTT-15', label: 'OECD Pillar Two Global Minimum Tax (Optional)', ratePct: 15, effectiveFrom: '2025-01-01', notes: 'Active only when Pillar Two toggle is enabled', active: true },
];

export const DEFAULT_TAX_SETTINGS: AccTaxSettings = {
  corporateIncomeTaxRatePct: 10,
  citEffectiveFrom: '2019-01-01',
  qatariGccOwnershipPct: 0,
  foreignOwnershipPct: 100,
  ownershipConfirmed: false,
  incomeTaxExpenseAccountId: 'acc_7117',
  pillarTwoEnabled: false,
  pillarTwoMinRatePct: 15,
  pillarTwoEffectiveFrom: '2025-01-01',
  defaultWhtRatePct: 5,
  whtEffectiveFrom: '2019-01-01',
  vatEnabled: false,
  vatRatePct: 0,
  vatEffectiveFrom: '',
  vatCodes: DEFAULT_VAT_CODES.map(c => ({ ...c })),
  rateSchedule: DEFAULT_TAX_RATE_SCHEDULE.map(r => ({ ...r })),
  citFilingMonthsAfterYearEnd: 4,
  whtFilingDayOfNextMonth: 16,
  wpsMonthlyDueDay: 7,
  recordRetentionYears: 10,
};

export const DEFAULT_VISA_AMORTISATION: AccVisaAmortisationSettings = {
  enabled: true,
  defaultMonths: 12,
};

// ============================================================================
// PHASE 3 — ACCOUNTS RECEIVABLE (AR)
// ============================================================================

export interface AccCustomer {
  id: string;
  code: string;
  nameEn: string;
  nameAr?: string;
  crNumber?: string;
  taxId?: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  address?: string;
  paymentTermsDays: number;
  creditLimitQAR: number;
  receivableAccountId: string;
  active: boolean;
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export type AccArInvoiceKind = 'Invoice' | 'CreditNote';

export type AccArInvoiceStatus =
  | 'Posted'
  | 'Partially Paid'
  | 'Paid'
  | 'Written Off'
  | 'Reversed';

export interface AccArInvoiceLine {
  lineNo: number;
  description: string;
  revenueAccountId: string;
  revenueAccountCode: string;
  revenueAccountNameEn: string;
  costCentre?: string;
  project?: string;
  quantity: number;
  unitPriceForeign: number;
  amountForeign: number;
  amountQAR: number;
}

export interface AccArInvoice {
  id: string;
  docNo: string;
  kind: AccArInvoiceKind;
  source: 'Manual' | 'ProjectRevenue';
  sourceProjectRevenueId?: string;
  sourceProjectInvoiceNo?: string;
  projectId?: string;
  projectName?: string;
  linkedCreditForInvoiceId?: string;
  linkedCreditForDocNo?: string;
  customerId: string;
  customerCode: string;
  customerNameEn: string;
  fiscalYearId: string;
  fiscalYearCode: string;
  periodId: string;
  periodLabel: string;
  invoiceDate: string; // YYYY-MM-DD
  dueDate: string;     // YYYY-MM-DD
  currency: string;
  exchangeRate: number;
  grossAmountForeign: number;
  grossAmountQAR: number;
  advanceDeductionQAR: number;
  retentionAmountQAR: number;
  otherDeductionQAR: number;
  otherDeductionAccountId?: string;
  netReceivableQAR: number;
  amountReceivedQAR: number;
  creditedAmountQAR: number;
  writtenOffAmountQAR: number;
  balanceReceivableQAR: number;
  retentionReceivedQAR: number;
  retentionBalanceQAR: number;
  receivableAccountId: string;
  status: AccArInvoiceStatus;
  notes?: string;
  lines: AccArInvoiceLine[];
  journalId: string;
  journalDocNo: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export type AccArPaymentMethod = 'Cash' | 'Bank' | 'Cheque' | 'Transfer' | 'PDC';

export type AccArReceiptKind = 'InvoiceReceipt' | 'AdvanceReceipt' | 'RetentionRelease';

export type AccArPdcStatus = 'NotApplicable' | 'Held' | 'Cleared' | 'Bounced';

export interface AccArReceiptAllocation {
  invoiceId: string;
  invoiceDocNo: string;
  amountQAR: number;
  appliedTo: 'Receivable' | 'Retention';
  allocatedAt?: string;
  journalDocNo?: string;
}

export interface AccArReceipt {
  id: string;
  docNo: string;
  customerId: string;
  customerCode: string;
  customerNameEn: string;
  receiptKind: AccArReceiptKind;
  paymentMethod: AccArPaymentMethod;
  fiscalYearId: string;
  fiscalYearCode: string;
  periodId: string;
  periodLabel: string;
  receiptDate: string; // YYYY-MM-DD
  currency: string;
  exchangeRate: number;
  amountForeign: number;
  amountQAR: number;
  allocatedAmountQAR: number;
  unallocatedAmountQAR: number;
  depositAccountId: string;
  depositAccountLabel: string;
  referenceNo?: string;
  bankName?: string;
  chequeNo?: string;
  chequeDate?: string;
  pdcStatus: AccArPdcStatus;
  pdcClearedDate?: string;
  pdcClearJournalId?: string;
  pdcClearJournalDocNo?: string;
  pdcBounceDate?: string;
  pdcBounceReason?: string;
  pdcBounceJournalId?: string;
  pdcBounceJournalDocNo?: string;
  allocations: AccArReceiptAllocation[];
  status: 'Posted' | 'Reversed';
  journalId: string;
  journalDocNo: string;
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export type AccArWriteOffStatus = 'Pending Approval' | 'Posted' | 'Rejected';

export interface AccArWriteOff {
  id: string;
  docNo: string;
  customerId: string;
  customerCode: string;
  customerNameEn: string;
  invoiceId: string;
  invoiceDocNo: string;
  fiscalYearId: string;
  fiscalYearCode: string;
  periodId: string;
  periodLabel: string;
  writeOffDate: string; // YYYY-MM-DD
  amountQAR: number;
  useEclAllowance: boolean;
  debitAccountId: string;
  creditAccountId: string;
  reason: string;
  status: AccArWriteOffStatus;
  makerId: string;
  makerUid?: string;
  makerEmpNo: string;
  makerName: string;
  makerRole: string;
  checkerId?: string;
  checkerUid?: string;
  checkerEmpNo?: string;
  checkerName?: string;
  selfApproved?: boolean;
  approvedAt?: string;
  rejectedReason?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  assignedApprovers?: Record<string, ApproverRef>;
  journalId?: string;
  journalDocNo?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AccArEclBucketRow {
  bucket: 'current' | 'd1_30' | 'd31_60' | 'd61_90' | 'd91_120' | 'over120';
  label: string;
  exposureQAR: number;
  ratePct: number;
  requiredEclQAR: number;
}

export interface AccArEclRun {
  id: string;
  asOfDate: string;
  fiscalYearId: string;
  fiscalYearCode: string;
  periodId: string;
  periodLabel: string;
  matrix: AccEclMatrixSettings;
  buckets: AccArEclBucketRow[];
  totalExposureQAR: number;
  requiredEclQAR: number;
  existingAllowanceQAR: number;
  adjustmentQAR: number;
  ratePctApplied?: number;
  ruleVersionId?: string;
  journalId?: string;
  journalDocNo?: string;
  notes?: string;
  postedBy: string;
  postedAt: string;
}

// ============================================================================
// PHASE 4 — ACCOUNTS PAYABLE (AP)
// ============================================================================

/** Accounting overlay keyed by existing read-only Vendor.id */
export interface AccVendorProfile {
  vendorId: string;
  payableAccountId: string;
  paymentTermsDays: number;
  bankName?: string;
  bankBranch?: string;
  accountTitle?: string;
  accountNumber?: string;
  iban?: string;
  ibanValid?: boolean;
  swiftCode?: string;
  isNonResident: boolean;
  whtCategoryCode: string;
  defaultExpenseAccountId?: string;
  notes?: string;
  updatedAt: string;
  updatedBy: string;
}

export type AccApBillKind = 'Bill' | 'DebitNote';

export type AccApBillStatus = 'Posted' | 'Partially Paid' | 'Paid' | 'Reversed';

export interface AccApBillLine {
  lineNo: number;
  description: string;
  expenseAccountId: string;
  expenseAccountCode: string;
  expenseAccountNameEn: string;
  costCentre?: string;
  project?: string;
  poQty?: number;
  poUnitPrice?: number;
  quantity: number;
  unitPriceForeign: number;
  amountForeign: number;
  amountQAR: number;
}

export interface AccApBill {
  id: string;
  docNo: string;
  kind: AccApBillKind;
  source: 'Manual' | 'PurchaseOrder';
  poId?: string;
  poNumber?: string;
  poTotalQAR?: number;
  poVarianceQAR?: number;
  linkedDebitForBillId?: string;
  linkedDebitForDocNo?: string;
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  supplierInvoiceNo: string;
  supplierInvoiceNoKey: string; // normalized `${vendorId}__${lowerTrimmed}`
  fiscalYearId: string;
  fiscalYearCode: string;
  periodId: string;
  periodLabel: string;
  billDate: string; // YYYY-MM-DD
  dueDate: string;  // YYYY-MM-DD
  currency: string;
  exchangeRate: number;
  grossAmountForeign: number;
  grossAmountQAR: number;
  advanceDeductionQAR: number;
  retentionAmountQAR: number;
  netPayableQAR: number;
  amountPaidQAR: number;
  debitedAmountQAR: number;
  balancePayableQAR: number;
  retentionPaidQAR: number;
  retentionBalanceQAR: number;
  payableAccountId: string;
  status: AccApBillStatus;
  notes?: string;
  lines: AccApBillLine[];
  journalId: string;
  journalDocNo: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export type AccApPaymentMethod = 'Bank' | 'Cheque' | 'Transfer' | 'PDC';

export type AccApPaymentKind = 'BillPayment' | 'AdvancePayment' | 'RetentionRelease';

export type AccApPaymentStatus = 'Pending Approval' | 'Posted' | 'Rejected' | 'Reversed';

export interface AccApPaymentAllocation {
  billId: string;
  billDocNo: string;
  supplierInvoiceNo: string;
  amountQAR: number;
  appliedTo: 'Payable' | 'Retention';
  allocatedAt?: string;
  journalDocNo?: string;
}

export interface AccApPayment {
  id: string;
  docNo: string;
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  paymentKind: AccApPaymentKind;
  paymentMethod: AccApPaymentMethod;
  fiscalYearId: string;
  fiscalYearCode: string;
  periodId: string;
  periodLabel: string;
  paymentDate: string; // YYYY-MM-DD
  currency: string;
  exchangeRate: number;
  grossAmountForeign: number;
  grossAmountQAR: number;
  whtCategoryCode?: string;
  whtRatePct: number;
  ratePctApplied?: number;
  ruleVersionId?: string;
  whtAmountQAR: number;
  netDisbursedQAR: number;
  allocatedAmountQAR: number;
  unallocatedAmountQAR: number;
  bankAccountId: string;
  bankAccountLabel: string;
  referenceNo?: string;
  chequeNo?: string;
  chequeDate?: string;
  allocations: AccApPaymentAllocation[];
  status: AccApPaymentStatus;
  makerId: string;
  makerUid?: string;
  makerEmpNo: string;
  makerName: string;
  makerRole: string;
  checkerId?: string;
  checkerUid?: string;
  checkerEmpNo?: string;
  checkerName?: string;
  postedByUid?: string;
  systemPosted?: boolean;
  selfApproved?: boolean;
  approvedAt?: string;
  rejectedReason?: string;
  rejectedBy?: string;
  rejectedAt?: string;
  assignedApprovers?: Record<string, ApproverRef>;
  journalId?: string;
  journalDocNo?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// PHASE 5 — BANKING, CHEQUES & PETTY CASH / VISA GL INTEGRATION
// ============================================================================

export interface AccBankAccount {
  id: string;
  code: string;
  accountName: string;
  bankName: string;
  branch?: string;
  accountType: 'Bank' | 'Cash' | 'PettyCash' | 'WPS';
  accountNumber?: string;
  iban?: string;
  ibanValid?: boolean;
  swiftCode?: string;
  currency: string;
  glAccountId: string;
  glAccountCode: string;
  glAccountNameEn: string;
  active: boolean;
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AccBankStatement {
  id: string;
  bankAccountId: string;
  bankAccountName: string;
  glAccountId: string;
  statementLabel: string;
  fromDate: string;
  toDate: string;
  openingBalanceQAR: number;
  closingBalanceQAR: number;
  lineCount: number;
  matchedCount: number;
  fileName?: string;
  importedBy: string;
  importedAt: string;
}

export interface AccBankStatementLine {
  id: string;
  statementId: string;
  bankAccountId: string;
  lineNo: number;
  txDate: string; // YYYY-MM-DD
  description: string;
  reference?: string;
  debitQAR: number;  // money out of bank (withdrawal)
  creditQAR: number; // money into bank (deposit)
  signedAmountQAR: number; // credit - debit
  runningBalanceQAR?: number;
  matchStatus: 'Unmatched' | 'Auto-Matched' | 'Manual-Matched';
  matchedJournalId?: string;
  matchedJournalDocNo?: string;
  matchedJournalLineNo?: number;
  matchedAt?: string;
  matchedBy?: string;
}

export type AccChequeDirection = 'Received' | 'Issued';

export type AccChequeStatus = 'Issued' | 'Presented' | 'Cleared' | 'Bounced' | 'Cancelled';

export interface AccCheque {
  id: string;
  direction: AccChequeDirection;
  isPdc: boolean;
  chequeNo: string;
  chequeDate: string; // Maturity date YYYY-MM-DD
  issueDate: string;  // Entry / received date YYYY-MM-DD
  partyName: string;
  partyType: 'Customer' | 'Vendor' | 'Other';
  partyId?: string;
  bankName: string;
  bankAccountId: string;
  bankGlAccountId: string;
  counterpartAccountId: string;
  counterpartAccountLabel: string;
  pdcControlAccountId?: string;
  amountQAR: number;
  status: AccChequeStatus;
  presentedDate?: string;
  clearedDate?: string;
  bouncedDate?: string;
  cancelledDate?: string;
  statusReason?: string;
  creationJournalId?: string;
  creationJournalDocNo?: string;
  clearJournalId?: string;
  clearJournalDocNo?: string;
  reversalJournalId?: string;
  reversalJournalDocNo?: string;
  referenceNo?: string;
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AccBankTransfer {
  id: string;
  docNo: string;
  transferDate: string;
  fiscalYearId: string;
  fiscalYearCode: string;
  periodId: string;
  periodLabel: string;
  fromBankAccountId: string;
  fromBankLabel: string;
  fromGlAccountId: string;
  toBankAccountId: string;
  toBankLabel: string;
  toGlAccountId: string;
  amountQAR: number;
  bankChargesQAR: number;
  referenceNo?: string;
  notes?: string;
  journalId: string;
  journalDocNo: string;
  createdAt: string;
  createdBy: string;
}

export interface AccSourcePosting {
  id: string;
  sourceType:
    | 'PETTY_CASH_STMT'
    | 'VISA_REQ'
    | 'VISA_AMORT'
    | 'INVENTORY_RESTOCK'
    | 'INVENTORY_ISSUE'
    | 'FLEET_FUEL'
    | 'FLEET_MAINT'
    | 'FLEET_FINE'
    | 'FLEET_ACCIDENT';
  sourceId: string;
  parentSourceId?: string;
  coveredSourceIds?: string[];
  sourceLabel: string;
  monthKey?: string;
  postingDate: string;
  fiscalYearId: string;
  periodId: string;
  periodLabel: string;
  amountQAR: number;
  mode?: 'Prepaid' | 'DirectExpense';
  amortisationMonths?: number;
  amortisationStartMonth?: string; // YYYY-MM
  ratePctApplied?: number;
  ruleVersionId?: string;
  journalId: string;
  journalDocNo: string;
  notes?: string;
  postedBy: string;
  postedAt: string;
}

// ============================================================================
// PHASE 6 — FIXED ASSETS ACCOUNTING OVERLAY
// ============================================================================

export type AccDepreciationMethod = 'StraightLine' | 'ReducingBalance';

export interface AccAssetCategoryMapping {
  id: string; // sanitized category key
  category: string;
  costAccountId: string;
  accumDeprAccountId: string;
  deprExpenseAccountId: string;
  defaultMethod: AccDepreciationMethod;
  defaultUsefulLifeMonths: number;
  defaultAnnualRatePct: number;
  defaultTaxDeprRatePct: number;
  updatedAt: string;
  updatedBy: string;
}

/** Accounting overlay keyed by existing read-only CompanyAsset.id */
export interface AccAssetAccounting {
  assetId: string;
  assetCode: string;
  assetName: string;
  category: string;
  costAccountId: string;
  accumDeprAccountId: string;
  deprExpenseAccountId: string;
  method: AccDepreciationMethod;
  usefulLifeMonths: number;
  annualDeprRatePct: number;
  taxDeprRatePct: number;
  capitalised: boolean;
  capitalisationDate?: string;
  capitalisationJournalId?: string;
  capitalisationJournalDocNo?: string;
  openingAccumDeprQAR: number;
  postedAccumDeprQAR: number;
  postedTaxAccumDeprQAR: number;
  postedMonthKeys: string[]; // idempotency tracker per asset per YYYY-MM
  costCentre?: string;
  disposalPosted?: boolean;
  disposalJournalId?: string;
  disposalJournalDocNo?: string;
  notes?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AccAssetDepreciationLine {
  assetId: string;
  assetCode: string;
  assetName: string;
  category: string;
  method: AccDepreciationMethod;
  costQAR: number;
  salvageValueQAR: number;
  priorAccumDeprQAR: number;
  depreciationQAR: number;
  closingAccumDeprQAR: number;
  closingNbvQAR: number;
  taxDepreciationQAR: number;
  activeDays: number;
  accumDeprAccountId: string;
  deprExpenseAccountId: string;
  costCentre?: string;
}

export interface AccAssetDepreciationRun {
  id: string;
  monthKey: string; // YYYY-MM
  fiscalYearId: string;
  fiscalYearCode: string;
  periodId: string;
  periodLabel: string;
  runDate: string;
  assetCount: number;
  assetIds: string[];
  totalDepreciationQAR: number;
  totalTaxDepreciationQAR: number;
  lines: AccAssetDepreciationLine[];
  ratePctApplied?: number;
  ruleVersionId?: string;
  journalId: string;
  journalDocNo: string;
  notes?: string;
  postedBy: string;
  postedAt: string;
}

export interface AccAssetDisposalPosting {
  id: string;
  assetId: string;
  assetCode: string;
  assetName: string;
  category: string;
  disposalDate: string;
  reason: string;
  buyerOrRecipient?: string;
  costQAR: number;
  accumDeprQAR: number;
  nbvAtDisposalQAR: number;
  saleProceedsQAR: number;
  gainLossQAR: number; // positive = gain, negative = loss
  proceedsAccountId?: string;
  fiscalYearId: string;
  periodId: string;
  periodLabel: string;
  journalId: string;
  journalDocNo: string;
  postedBy: string;
  postedAt: string;
}

export interface AccAssetCwip {
  id: string;
  code: string;
  title: string;
  category: string;
  project?: string;
  costCentre?: string;
  startDate: string;
  cwipAccountId: string;
  accumulatedCostQAR: number;
  status: 'In Progress' | 'Capitalised';
  entries: Array<{
    date: string;
    description: string;
    amountQAR: number;
    offsetAccountId: string;
    journalId: string;
    journalDocNo: string;
  }>;
  capitalisedDate?: string;
  targetCostAccountId?: string;
  linkedAssetId?: string;
  linkedAssetCode?: string;
  transferJournalId?: string;
  transferJournalDocNo?: string;
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

/**
 * Formats an ISO date string (YYYY-MM-DD or full ISO timestamp) as DD/MM/YYYY.
 */
export function formatDDMMYYYY(isoDate?: string | null): string {
  if (!isoDate) return '-';
  const parts = parseISODateParts(String(isoDate).slice(0, 10));
  if (!parts) return String(isoDate);
  return `${String(parts.day).padStart(2, '0')}/${String(parts.month).padStart(2, '0')}/${parts.year}`;
}

export function formatNumberSeriesPreview(
  prefix: string,
  fiscalYearCode: string,
  seqNumber: number,
  padding: number = 5
): string {
  const yrShort = fiscalYearCode.replace(/^FY/i, '');
  return `${prefix}-${yrShort}-${String(Math.max(1, Math.trunc(seqNumber))).padStart(padding, '0')}`;
}

export function computeFiscalPeriodDates(
  startYear: number,
  startMonth: number
): {
  fiscalYearCode: string;
  label: string;
  startDate: string;
  endDate: string;
  periods: Array<{
    periodNumber: number;
    monthKey: string;
    label: string;
    startDate: string;
    endDate: string;
  }>;
} {
  const safeStartMonth = Math.min(12, Math.max(1, Math.trunc(startMonth || 1)));
  const endMonthOffset = safeStartMonth === 1 ? 11 : 11;
  const startDate = formatISODateParts(startYear, safeStartMonth, 1);

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const periods: Array<{
    periodNumber: number;
    monthKey: string;
    label: string;
    startDate: string;
    endDate: string;
  }> = [];

  for (let i = 0; i <= endMonthOffset; i++) {
    const absMonth = safeStartMonth - 1 + i;
    const yr = startYear + Math.floor(absMonth / 12);
    const mo = (absMonth % 12) + 1;
    const lastDay = daysInCalendarMonth(yr, mo);
    periods.push({
      periodNumber: i + 1,
      monthKey: `${yr}-${String(mo).padStart(2, '0')}`,
      label: `${monthNames[mo - 1]} ${yr}`,
      startDate: formatISODateParts(yr, mo, 1),
      endDate: formatISODateParts(yr, mo, lastDay),
    });
  }

  const lastPeriod = periods[periods.length - 1];
  const endYear = Number(lastPeriod.monthKey.slice(0, 4));
  const fiscalYearCode =
    safeStartMonth === 1 ? `FY${startYear}` : `FY${startYear}-${String(endYear).slice(-2)}`;
  const label =
    safeStartMonth === 1
      ? `Fiscal Year ${startYear} (Jan – Dec ${startYear})`
      : `Fiscal Year ${startYear}/${String(endYear).slice(-2)} (${monthNames[safeStartMonth - 1]} ${startYear} – ${monthNames[Number(lastPeriod.monthKey.slice(5, 7)) - 1]} ${endYear})`;

  return {
    fiscalYearCode,
    label,
    startDate,
    endDate: lastPeriod.endDate,
    periods,
  };
}

export function computeOpeningBalanceSigned(
  normalBalance: AccNormalBalance,
  debit: number,
  credit: number
): number {
  const d = roundQAR(debit);
  const c = roundQAR(credit);
  return normalBalance === 'Debit' ? roundQAR(d - c) : roundQAR(c - d);
}

// ============================================================================
// PHASE 7: PAYROLL, EOSB, LEAVE PROVISION, STAFF LOANS & HR PREPAID FEES
// ============================================================================

export interface AccPayrollComponentMappings {
  basicSalaryAccountId: string;
  directLabourAccountId: string;
  splitDirectLabourByHead: boolean;
  housingAllowanceAccountId: string;
  transportAllowanceAccountId: string;
  foodAllowanceAccountId: string;
  otherAllowancesAccountId: string;
  overtimeAccountId: string;
  arrearsLeavePayAccountId: string;
  deductionsOffsetAccountId: string;
  salariesPayableAccountId: string;
  wpsPayableAccountId: string;
  useWpsPayableOnAccrual: boolean;
  wpsBankAccountId: string;
  defaultBankAccountId: string;
  staffLoansAccountId: string;
  eosbExpenseAccountId: string;
  eosbProvisionAccountId: string;
  leaveTicketExpenseAccountId: string;
  leaveTicketProvisionAccountId: string;
  finalSettlementOtherAccountId: string;
  prepaidHrFeesAccountId: string;
  hrFeesExpenseAccountId: string;
  defaultAnnualAirTicketQAR: number;
}

export const DEFAULT_PAYROLL_COMPONENT_MAPPINGS: AccPayrollComponentMappings = {
  basicSalaryAccountId: 'acc_6111',
  directLabourAccountId: 'acc_5111',
  splitDirectLabourByHead: true,
  housingAllowanceAccountId: 'acc_6111',
  transportAllowanceAccountId: 'acc_6111',
  foodAllowanceAccountId: 'acc_6111',
  otherAllowancesAccountId: 'acc_6111',
  overtimeAccountId: 'acc_6111',
  arrearsLeavePayAccountId: 'acc_6111',
  deductionsOffsetAccountId: 'acc_6111',
  salariesPayableAccountId: 'acc_2122',
  wpsPayableAccountId: 'acc_2123',
  useWpsPayableOnAccrual: false,
  wpsBankAccountId: 'acc_1114',
  defaultBankAccountId: 'acc_1113',
  staffLoansAccountId: 'acc_1131',
  eosbExpenseAccountId: 'acc_6112',
  eosbProvisionAccountId: 'acc_2211',
  leaveTicketExpenseAccountId: 'acc_6112',
  leaveTicketProvisionAccountId: 'acc_2124',
  finalSettlementOtherAccountId: 'acc_6111',
  prepaidHrFeesAccountId: 'acc_1132',
  hrFeesExpenseAccountId: 'acc_6116',
  defaultAnnualAirTicketQAR: 0,
};

export type AccPayrollPostingType =
  | 'PAYROLL_MONTH'
  | 'PAYROLL_PAYMENT'
  | 'EOSB_MOVEMENT'
  | 'FINAL_SETTLEMENT'
  | 'LEAVE_TICKET_ACCRUAL'
  | 'LEAVE_SETTLEMENT'
  | 'STAFF_LOAN_DISBURSE'
  | 'HR_PREPAID_FEE'
  | 'HR_PREPAID_AMORT';

export interface AccPayrollPosting {
  id: string;
  sourceType: AccPayrollPostingType;
  sourceId: string;
  parentPostingId?: string;
  monthKey?: string;          // YYYY-MM
  periodKey?: string;         // e.g. October_2026
  sourceLabel: string;
  feeCategory?: 'Visa' | 'QID' | 'Ministry' | 'Medical' | 'Other';
  employeeId?: string;
  employeeName?: string;
  empNo?: string;
  staffCount?: number;
  postingDate: string;        // YYYY-MM-DD
  fiscalYearId: string;
  periodId: string;
  periodLabel: string;
  grossQAR?: number;
  deductionsQAR?: number;
  loanRecoveryQAR?: number;
  amountQAR: number;          // signed delta for EOSB_MOVEMENT; positive for all other types
  glBalanceBeforeQAR?: number;
  computedLiabilityQAR?: number;
  liabilityAccountId?: string;
  bankAccountId?: string;
  sifReference?: string;
  amortisationMonths?: number;
  startMonthKey?: string;
  ratePctApplied?: number;
  ruleVersionId?: string;
  journalId: string;
  journalDocNo: string;
  notes?: string;
  postedBy: string;
  postedAt: string;
}

export interface AccPayrollPreviewLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  costCentre?: string;
  description: string;
  debitQAR: number;
  creditQAR: number;
}

export interface AccPayrollDeptSummary {
  department: string;
  staffCount: number;
  basicQAR: number;
  allowancesQAR: number;
  overtimeQAR: number;
  arrearsLeaveQAR: number;
  grossQAR: number;
  loanRecoveryQAR: number;
  otherDeductionsQAR: number;
  netPayableQAR: number;
}

export interface AccPayrollPreview {
  periodKey: string;
  monthKey: string;
  monthLabel: string;
  staffCount: number;
  liabilityAccountId: string;
  totalBasicQAR: number;
  totalHousingQAR: number;
  totalTransportQAR: number;
  totalFoodQAR: number;
  totalOtherAllowancesQAR: number;
  totalOvertimeQAR: number;
  totalArrearsLeaveQAR: number;
  totalGrossQAR: number;
  totalLoanRecoveriesQAR: number;
  totalOtherDeductionsQAR: number;
  totalNetPayableQAR: number;
  lockedNetPoolQAR: number;
  roundingVarianceQAR: number;
  totalDebitQAR: number;
  totalCreditQAR: number;
  isBalanced: boolean;
  usedTotalsFallback: boolean;
  warnings: string[];
  deptBreakdown: AccPayrollDeptSummary[];
  lines: AccPayrollPreviewLine[];
}

export interface AccEosbEmployeeRow {
  employeeId: string;
  empNo: string;
  employeeName: string;
  department: string;
  doj: string;
  basicSalaryQAR: number;
  serviceYearsFormatted: string;
  completedYears: number;
  gratuityDays: number;
  totalGratuityQAR: number;
  isEligible: boolean;
  ineligibilityReason?: string;
}

export interface AccEosbReport {
  asOfDate: string;
  evaluatedCount: number;
  eligibleCount: number;
  excludedSettledCount: number;
  totalComputedLiabilityQAR: number;
  glProvisionBalanceQAR: number;
  movementDeltaQAR: number;
  rows: AccEosbEmployeeRow[];
}

export interface AccLeaveTicketEmployeeRow {
  employeeId: string;
  empNo: string;
  employeeName: string;
  department: string;
  payrollHead: string;
  basicSalaryQAR: number;
  completedYears: number;
  annualLeaveDays: number;
  monthlyLeaveAccrualQAR: number;
  annualAirTicketQAR: number;
  monthlyTicketAccrualQAR: number;
  monthlyTotalQAR: number;
}

export interface AccLeaveTicketReport {
  asOfDate: string;
  staffCount: number;
  totalMonthlyLeaveQAR: number;
  totalMonthlyTicketQAR: number;
  totalMonthlyAccrualQAR: number;
  deptTotals: Array<{ department: string; staffCount: number; leaveQAR: number; ticketQAR: number; totalQAR: number }>;
  rows: AccLeaveTicketEmployeeRow[];
}

export interface AccPayrollReconMonthRow {
  periodKey: string;
  monthKey: string;
  monthLabel: string;
  staffCount: number;
  hrGrossQAR: number;
  hrDeductionsQAR: number;
  hrNetQAR: number;
  postedGrossQAR: number;
  postedNetQAR: number;
  paidSifQAR: number;
  postingVarianceQAR: number;
  unpaidNetQAR: number;
  prJournalId?: string;
  prJournalDocNo?: string;
  payJournalId?: string;
  payJournalDocNo?: string;
  sifReference?: string;
  status: 'Unposted' | 'Posted - Unpaid' | 'Posted & Paid' | 'Variance';
}

export interface AccPayrollReconciliation {
  asOfDate: string;
  months: AccPayrollReconMonthRow[];
  totalHrGrossQAR: number;
  totalHrNetQAR: number;
  totalPostedNetQAR: number;
  totalPaidSifQAR: number;
  totalUnpaidNetQAR: number;
  glSalariesPayableQAR: number;
  glWpsPayableQAR: number;
  glCombinedPayrollPayableQAR: number;
  payableReconVarianceQAR: number;
  eosbComputedQAR: number;
  eosbGlProvisionQAR: number;
  eosbVarianceQAR: number;
  hrActiveLoansRemainingQAR: number;
  glStaffLoansBalanceQAR: number;
  staffLoansVarianceQAR: number;
  glLeaveTicketProvisionQAR: number;
  glPrepaidHrFeesBalanceQAR: number;
}

// ============================================================================
// PHASE 8: TAX & COMPLIANCE (LAW 24/2018 CIT, WHT, OPTIONAL VAT, RETENTION)
// ============================================================================

export interface AccTaxAdjustmentItem {
  id: string;
  label: string;
  amountQAR: number;
  note?: string;
}

export type AccTaxComputationStatus = 'Draft' | 'Pending Approval' | 'Posted';

export interface AccTaxComputation {
  id: string; // e.g. cit_FY2026
  fiscalYearId: string;
  fiscalYearCode: string;
  periodStartDate: string;
  periodEndDate: string;
  filingDueDate: string;
  revenueTotalQAR: number;
  cogsTotalQAR: number;
  opexTotalQAR: number;
  financeOtherNetQAR: number; // Credit minus Debit excluding Income Tax Expense
  accountingProfitQAR: number;
  nonDeductibleItems: AccTaxAdjustmentItem[];
  nonDeductibleTotalQAR: number;
  exemptIncomeItems: AccTaxAdjustmentItem[];
  exemptIncomeTotalQAR: number;
  bookDepreciationQAR: number;
  taxDepreciationQAR: number;
  depreciationDiffQAR: number; // book - tax (+ add back, - deduct)
  useManualDepreciation: boolean;
  adjustedProfitBeforeLossQAR: number;
  lossCarryForwardAvailableQAR: number;
  lossCarryForwardUtilisedQAR: number;
  lossCarryForwardClosingQAR: number;
  netTaxableIncomeQAR: number;
  qatariGccOwnershipPct: number;
  foreignOwnershipPct: number;
  exemptQatariShareQAR: number;
  taxableForeignShareQAR: number;
  citRatePct: number;
  citRateEffectiveFrom: string;
  ratePctApplied?: number;
  ruleVersionId?: string;
  lossCarryForwardMaxYears?: number;
  lossCarryForwardExpiredQAR?: number;
  currentCitTaxQAR: number;
  pillarTwoEnabled: boolean;
  pillarTwoMinRatePct: number;
  pillarTwoEffectiveRatePct: number;
  pillarTwoTopUpTaxQAR: number;
  pillarTwoReturnRef?: string;
  totalTaxProvisionQAR: number;
  status: AccTaxComputationStatus;
  makerId: string;
  makerUid?: string;
  makerName: string;
  submittedById?: string;
  submittedByUid?: string;
  submittedByName?: string;
  submittedAt?: string;
  assignedChecker?: ApproverRef | null;
  approvedById?: string;
  approvedByUid?: string;
  approvedByName?: string;
  selfApproved?: boolean;
  approvedAt?: string;
  postingPeriodId?: string;
  postingDate?: string;
  journalId?: string;
  journalDocNo?: string;
  notes?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AccWhtRemittance {
  id: string;
  monthKey: string; // YYYY-MM return period
  paymentDate: string; // YYYY-MM-DD
  fiscalYearId: string;
  periodId: string;
  periodLabel: string;
  amountQAR: number;
  bankAccountId: string;
  whtPayableAccountId: string;
  referenceNo: string; // GTA / Dhareeba receipt no
  includedPaymentIds: string[];
  notes?: string;
  journalId: string;
  journalDocNo: string;
  postedBy: string;
  postedAt: string;
}

export interface AccVatEntry {
  id: string;
  entryType: 'Output' | 'Input' | 'Adjustment';
  taxCode: string;
  treatment: 'Standard' | 'Zero-Rated' | 'Exempt' | 'Out-of-Scope';
  ratePct: number;
  ratePctApplied?: number;
  ruleVersionId?: string;
  entryDate: string; // YYYY-MM-DD
  monthKey: string;  // YYYY-MM
  fiscalYearId: string;
  periodId: string;
  periodLabel: string;
  counterpartyName: string;
  counterpartyTin?: string;
  invoiceRef: string;
  taxableAmountQAR: number;
  vatAmountQAR: number;
  offsetAccountId: string;
  vatAccountId: string;
  notes?: string;
  journalId: string;
  journalDocNo: string;
  postedBy: string;
  postedAt: string;
}

export interface AccComplianceDeadline {
  id: string;
  category: 'CIT' | 'WHT' | 'WPS';
  title: string;
  periodLabel: string;
  dueDate: string; // YYYY-MM-DD
  daysRemaining: number;
  status: 'Overdue' | 'Due Soon' | 'Upcoming' | 'Completed';
  detail: string;
  targetSubModule: 'acc-tax' | 'acc-payroll-posting';
  amountQAR?: number;
}

// ---- Phase 9: Budgeting (acc_budgets) ----

export interface AccBudgetSettings {
  warningThresholdPct: number;
  criticalThresholdPct: number;
  includePoCommitmentsInAlerts: boolean;
}

export const DEFAULT_BUDGET_SETTINGS: AccBudgetSettings = {
  warningThresholdPct: 80,
  criticalThresholdPct: 100,
  includePoCommitmentsInAlerts: true,
};

export type AccBudgetStatus = 'Draft' | 'Pending Approval' | 'Approved' | 'Superseded';

export type AccBudgetRevisionAction =
  | 'Created'
  | 'Updated'
  | 'CopiedActuals'
  | 'Submitted'
  | 'Returned'
  | 'Approved'
  | 'NewVersion'
  | 'Superseded';

export interface AccBudgetLine {
  id: string;
  accountId: string;
  accountCode: string;
  accountNameEn: string;
  accountType: AccAccountType;
  costCentre: string; // Empty string = Unallocated / Company-wide
  project: string;    // Empty string = General / Non-project
  months: number[];   // Length 12, aligned to fiscalYear periods 1..12 (QAR)
  annualTotalQAR: number;
  notes?: string;
}

export interface AccBudgetRevision {
  revisionNo: number;
  editedAt: string; // ISO UTC
  editedById: string;
  editedByName: string;
  action: AccBudgetRevisionAction;
  summary: string;
  totalRevenueQAR: number;
  totalExpenseQAR: number;
  netBudgetQAR: number;
}

export interface AccBudget {
  id: string;
  seriesId: string;        // Shared across versions (v1, v2, ...) of the same budget
  name: string;
  fiscalYearId: string;
  fiscalYearCode: string;
  versionNumber: number;
  versionLabel: string;    // e.g. 'v1.0 Original', 'v2.0 Q2 Reforecast'
  status: AccBudgetStatus;
  isActiveBaseline: boolean;
  description?: string;
  periodMonthKeys: string[]; // Length 12 YYYY-MM aligned to FY periods
  warningThresholdPct: number;
  criticalThresholdPct: number;
  ruleVersionId?: string;
  lines: AccBudgetLine[];        // Bounded <= 250
  revisions: AccBudgetRevision[]; // Bounded <= 50
  totalRevenueQAR: number;
  totalCogsQAR: number;
  totalOpexQAR: number;
  totalOtherQAR: number;
  totalExpenseQAR: number;
  netBudgetQAR: number;
  sourceCopiedFromFyCode?: string;
  sourceAdjustmentPct?: number;
  makerId: string;
  makerName: string;
  submittedById?: string;
  submittedByName?: string;
  submittedAt?: string;
  assignedApprovers?: Record<string, ApproverRef>;
  approvedById?: string;
  approvedByName?: string;
  approvedAt?: string;
  returnReason?: string;
  lastActionById: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
}

export interface AccPoCommitmentRow {
  poId: string;
  poNumber: string;
  poDate: string;   // Normalized YYYY-MM-DD when parseable
  monthKey: string; // YYYY-MM
  status: string;
  vendorName: string;
  department: string;
  costCentre: string;
  project: string;
  categoryScope: string;
  totalAmountQAR: number;
  billedAmountQAR: number;
  openCommitmentQAR: number;
}

export type AccBudgetGroupBy = 'line' | 'account' | 'costCentre' | 'project';
export type AccBudgetPeriodMode = 'FY' | 'YTD' | 'MONTH';

export interface AccBudgetVarianceRow {
  key: string;
  label: string;
  accountId?: string;
  accountCode?: string;
  accountNameEn?: string;
  accountType?: AccAccountType;
  isRevenue: boolean;
  costCentre: string;
  project: string;
  monthsBudget: number[];
  monthsActual: number[];
  budgetQAR: number;
  actualQAR: number;
  committedQAR: number;
  utilizedQAR: number;
  varianceQAR: number;       // Positive = favorable (Rev: Actual - Budget; Exp: Budget - Actual)
  varianceWithPoQAR: number; // Positive = favorable including open PO commitments for expenses
  variancePct: number | null;
  utilizationPct: number | null;
  isUnbudgeted: boolean;
  severity: 'ok' | 'warning' | 'over';
}

export interface AccBudgetMonthlyPoint {
  monthIndex: number;
  monthKey: string;
  label: string;
  budgetRevenue: number;
  actualRevenue: number;
  budgetExpense: number;
  actualExpense: number;
  committedExpense: number;
}

export interface AccBudgetAlert {
  id: string;
  budgetId: string;
  budgetName: string;
  fiscalYearCode: string;
  versionLabel: string;
  isDraftPreview: boolean;
  scope: 'Overall' | 'CostCentre' | 'Project' | 'Account';
  label: string;
  monthScopeLabel: string;
  budgetQAR: number;
  actualQAR: number;
  committedQAR: number;
  utilizationPct: number;
  excessQAR: number;
  severity: 'warning' | 'over';
  detail: string;
}

export type AccYearEndCloseRequestStatus = 'Pending' | 'Executed' | 'Rejected';

export interface AccYearEndCloseRequest {
  id: string;
  fiscalYearId: string;
  fiscalYearCode: string;
  nextFiscalYearId: string;
  nextFiscalYearCode: string;
  status: AccYearEndCloseRequestStatus;
  transferLegalReserve: boolean;
  legalReserveTransferAmountQAR: number;
  previewNetProfitQAR: number;
  ratePctApplied?: number;
  ruleVersionId?: string;
  notes?: string;
  makerId: string;
  makerUid: string;
  makerEmpNo: string;
  makerName: string;
  makerRole: string;
  checkerId?: string;
  checkerUid?: string;
  checkerEmpNo?: string;
  checkerName?: string;
  rejectedReason?: string;
  rejectedAt?: string;
  executedAt?: string;
  closingJournalId?: string;
  closingJournalDocNo?: string;
  createdAt: string;
  updatedAt: string;
}

// ============================================================================
// RULES & RATES ENGINE (acc_rate_settings, acc_rule_changes)
// ============================================================================

export const RULES_RESPONSIBILITY_BANNER =
  'Rates are your responsibility: confirm against the current law with your auditor or the General Tax Authority.';

export const STATUTORY_DEFAULTS_PACK_VERSION = 'Statutory defaults pack v1';
export const STATUTORY_DEFAULTS_PACK_LABEL = 'starting values, confirm with your accountant/GTA';

export const DEFAULT_LOSS_CARRY_FORWARD_YEARS = 5;

export type AccRuleCategory = 'statutory' | 'policy';

export type AccRuleType =
  | 'CIT_RATE'
  | 'WHT_CATEGORY'
  | 'VAT_CONFIG'
  | 'PILLAR_TWO'
  | 'LEGAL_RESERVE'
  | 'TAX_DEPRECIATION'
  | 'LOSS_CARRY_FORWARD'
  | 'FILING_DEADLINES'
  | 'RECORD_RETENTION'
  | 'ECL_MATRIX'
  | 'BOOK_DEPRECIATION'
  | 'LEAVE_TICKET_ACCRUAL'
  | 'VISA_AMORTISATION'
  | 'APPROVAL_THRESHOLDS'
  | 'BUDGET_THRESHOLDS'
  | 'RATIO_BENCHMARKS'
  | 'FX_RATE';

export type AccLeaveDaysSource = 'qatar-law-tenure' | 'fixed-21' | 'fixed-28' | 'employee-entitlement';

export interface AccCitRuleValue {
  ratePct: number;
  qatariGccOwnershipPct: number;
  foreignOwnershipPct: number;
}

export interface AccWhtCategoryRuleValue {
  code: string;
  label: string;
  ratePct: number;
  active: boolean;
  notes?: string;
}

export interface AccVatConfigRuleValue {
  enabled: boolean;
  ratePct: number;
  codes: AccVatCode[];
}

export interface AccPillarTwoRuleValue {
  enabled: boolean;
  minRatePct: number;
}

export interface AccLegalReserveRuleValue {
  legalReservePct: number;
  legalReserveCapPct: number;
}

export interface AccTaxDepreciationRuleValue {
  category: string;
  taxDeprRatePct: number;
}

export interface AccLossCarryForwardRuleValue {
  maxYears: number; // 0 = unlimited
}

export interface AccFilingDeadlinesRuleValue {
  citFilingMonthsAfterYearEnd: number;
  whtFilingDayOfNextMonth: number;
  wpsMonthlyDueDay: number;
}

export interface AccRecordRetentionRuleValue {
  recordRetentionYears: number;
}

export interface AccBookDepreciationRuleValue {
  category: string;
  method: AccDepreciationMethod;
  usefulLifeMonths: number;
  annualDeprRatePct: number;
}

export interface AccLeaveTicketPolicySettings {
  annualAirTicketAmountQAR: number;
  leaveDaysSource: AccLeaveDaysSource;
  customAnnualLeaveDays: number;
}

export const DEFAULT_LEAVE_TICKET_POLICY: AccLeaveTicketPolicySettings = {
  annualAirTicketAmountQAR: 0,
  leaveDaysSource: 'qatar-law-tenure',
  customAnnualLeaveDays: 21,
};

export interface AccApprovalThresholdsRuleValue {
  autoPostLimitQAR: number;
  financeCheckerAboveQAR: number;
  gmApprovalAboveQAR: number;
  dualSignOffAboveQAR: number;
  supplierPaymentApprovalAboveQAR: number;
}

export interface AccRatioBenchmarkSettings {
  workingCapitalNote: string;
  currentRatioRange: string;
  quickRatioMin: string;
  cashRatioMin: string;
  dsoMaxDays: string;
  dpoRangeDays: string;
  debtToEquityMax: string;
  debtToAssetsMaxPct: number;
}

export const DEFAULT_RATIO_BENCHMARKS: AccRatioBenchmarkSettings = {
  workingCapitalNote: '> 0 QAR',
  currentRatioRange: '1.50x – 2.50x',
  quickRatioMin: '>= 1.00x',
  cashRatioMin: '>= 0.50x',
  dsoMaxDays: '<= 60 days',
  dpoRangeDays: '30 – 60 days',
  debtToEquityMax: '<= 1.00x',
  debtToAssetsMaxPct: 65,
};

export interface AccFxRateRuleValue {
  currency: string;
  rateToQAR: number;
}

export interface AccRuleVersion<T = unknown> {
  versionId: string;
  effectiveFrom: string; // YYYY-MM-DD
  value: T;
  changedById: string;
  changedByName: string;
  changedByRole: string;
  changedAt: string; // ISO UTC
  approvedById?: string;
  approvedByName?: string;
  approvedAt?: string;
  reason?: string;
  reference?: string;
  sourcePack?: string;
}

export interface AccRuleEntry<T = unknown> {
  ruleKey: string; // `${ruleType}::${code}`
  ruleType: AccRuleType;
  code: string;
  label: string;
  category: AccRuleCategory;
  defaultValue: T;
  versions: AccRuleVersion<T>[];
  lastChangedBy?: string;
  lastChangedById?: string;
  lastChangedAt?: string;
  lastReason?: string;
  lastReference?: string;
  reviewedBy?: string;
  reviewedById?: string;
  reviewedOn?: string; // YYYY-MM-DD
  reviewerNote?: string;
}

export interface AccRateSettings {
  id: 'default';
  baseCurrency: 'QAR'; // locked
  enforceMakerChecker: true; // locked
  requireStatutorySecondApproval: boolean;
  reviewReminderMonths: number;
  defaultsPackVersion: string;
  defaultsPackAppliedAt?: string;
  rules: Record<string, AccRuleEntry<unknown>>;
  updatedAt: string;
  updatedBy: string;
}

export type AccRuleChangeStatus = 'Pending' | 'Approved' | 'Rejected' | 'Applied';

export interface AccRuleChange {
  id: string;
  ruleKey: string;
  ruleType: AccRuleType | 'GOVERNANCE_POLICY';
  code: string;
  label: string;
  category: AccRuleCategory;
  actionKind: 'Edit' | 'Create' | 'ResetDefault' | 'DefaultsPack' | 'GovernanceToggle';
  status: AccRuleChangeStatus;
  effectiveFrom: string; // YYYY-MM-DD
  previousValue: unknown;
  proposedValue: unknown;
  reason?: string;
  reference?: string;
  versionId?: string;
  proposerId: string;
  proposerUid: string;
  proposerEmpNo: string;
  proposerName: string;
  proposerRole: string;
  requestedAt: string; // ISO UTC
  approverId?: string;
  approverUid?: string;
  approverEmpNo?: string;
  approverName?: string;
  approverRole?: string;
  reviewedAt?: string; // ISO UTC
  decisionNote?: string;
}



