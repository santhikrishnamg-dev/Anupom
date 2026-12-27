import ExcelJS from 'exceljs';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { cleanForFirestore, db, isFirestoreQuotaExhausted } from '../../firebase';
import {
  computeAccountBalanceNormal,
  computeBudgetVsActual,
  computeEosbLiabilityReport,
  computeOpenPoCommitments,
  formatDDMMYYYY,
  getFiscalYearOpeningForAccount,
  resolveYtdMonthCount,
} from '../accounting';
import { CompanyProfile, Employee } from '../../types';
import { getEmployeeCategory } from '../../utils/categoryUtils';
import { withEffectiveProjectForPeriod } from '../../utils/careerHistoryUtils';
import { calculateEmployeePayrollRecord } from '../../utils/payrollCalculator';
import {
  daysInCalendarMonth,
  escapeHtml,
  getQatarTodayISO,
  roundQAR,
  sanitizeCsvCell,
} from '../../utils/qatarDateMoney';
import { downloadBlobFile, printHtmlViaIframe } from '../../utils/printIframe';
import { buildCompanyHeaderDetails } from '../../components/OfficialLetterHead';
import {
  LiveAccountingReportingSnapshot,
  LiveHRReportingSnapshot,
  monthKeyToNameYear,
  normalizeMonthKey,
} from './misAndCustomReportService';

export type CustomReportDomain = 'HR' | 'Accounting' | 'Operations';

export type CustomReportDatasetId =
  | 'hr_employees'
  | 'hr_payroll_monthly'
  | 'hr_eosb_settlements'
  | 'hr_attendance_leave'
  | 'hr_documents_compliance'
  | 'hr_separations'
  | 'acc_trial_balance'
  | 'acc_journals'
  | 'acc_ar_invoices'
  | 'acc_ap_bills'
  | 'acc_budgets'
  | 'acc_gl_bridges'
  | 'ops_projects_revenue'
  | 'ops_procurement'
  | 'ops_inventory_assets'
  | 'ops_fleet';

export type CustomColumnType = 'text' | 'number' | 'currency' | 'date' | 'status';

export interface CustomReportColumnDef {
  key: string;
  label: string;
  type: CustomColumnType;
  defaultSelected?: boolean;
  aggregatable?: boolean;
  salaryRestricted?: boolean;
}

export interface CustomReportDatasetDef {
  id: CustomReportDatasetId;
  domain: CustomReportDomain;
  label: string;
  description: string;
  salaryRestricted?: boolean;
  dateFieldKey?: string;
  deptFieldKey?: string;
  columns: CustomReportColumnDef[];
}

export type FilterOperator = 'contains' | 'equals' | 'not_equals' | 'gt' | 'gte' | 'lt' | 'lte';

export interface CustomFilterRule {
  id: string;
  columnKey: string;
  operator: FilterOperator;
  value: string;
}

export interface SavedCustomReportTemplate {
  id: string;
  name: string;
  description?: string;
  datasetId: CustomReportDatasetId;
  selectedColumnKeys: string[];
  filters: CustomFilterRule[];
  groupByKey: string;
  sortByKey: string;
  sortDirection: 'asc' | 'desc';
  monthKey?: string;
  departmentFilter?: string;
  fromDate?: string;
  toDate?: string;
  createdBy: string;
  updatedAt: string;
}

export interface CustomReportRow {
  __rowId: string;
  [key: string]: string | number | boolean | null | undefined;
}

export const CUSTOM_REPORT_DATASETS: CustomReportDatasetDef[] = [
  // ---- HR DATASETS ----
  {
    id: 'hr_employees',
    domain: 'HR',
    label: 'HR: Employee Master & Compensation',
    description: 'Live active and exited employee directory, contract metadata, QID expiry and pay structure',
    dateFieldKey: 'doj',
    deptFieldKey: 'department',
    columns: [
      { key: 'empNo', label: 'Emp No', type: 'text', defaultSelected: true },
      { key: 'name', label: 'Employee Name', type: 'text', defaultSelected: true },
      { key: 'qid', label: 'QID Number', type: 'text', defaultSelected: true },
      { key: 'qidExpiry', label: 'QID Expiry', type: 'date', defaultSelected: false },
      { key: 'nationality', label: 'Nationality', type: 'text', defaultSelected: true },
      { key: 'department', label: 'Department', type: 'text', defaultSelected: true },
      { key: 'project', label: 'Project / Site', type: 'text', defaultSelected: true },
      { key: 'designation', label: 'Designation', type: 'text', defaultSelected: true },
      { key: 'category', label: 'Staff Category', type: 'text', defaultSelected: true },
      { key: 'doj', label: 'Joining Date', type: 'date', defaultSelected: true },
      { key: 'contractType', label: 'Contract', type: 'text', defaultSelected: false },
      { key: 'status', label: 'Status', type: 'status', defaultSelected: true },
      { key: 'basicSalary', label: 'Basic Salary (QAR)', type: 'currency', defaultSelected: true, aggregatable: true, salaryRestricted: true },
      { key: 'allowances', label: 'Allowances (QAR)', type: 'currency', defaultSelected: false, aggregatable: true, salaryRestricted: true },
      { key: 'grossSalary', label: 'Gross Salary (QAR)', type: 'currency', defaultSelected: true, aggregatable: true, salaryRestricted: true },
      { key: 'iban', label: 'Bank / IBAN', type: 'text', defaultSelected: false, salaryRestricted: true },
    ],
  },
  {
    id: 'hr_payroll_monthly',
    domain: 'HR',
    label: 'HR: Monthly Payroll & WPS Register',
    description: 'Live or GM-locked monthly earnings, overtime, leave salary, deductions and WPS payout',
    salaryRestricted: true,
    deptFieldKey: 'department',
    columns: [
      { key: 'periodLabel', label: 'Payroll Period', type: 'text', defaultSelected: true },
      { key: 'empNo', label: 'Emp No', type: 'text', defaultSelected: true },
      { key: 'name', label: 'Employee Name', type: 'text', defaultSelected: true },
      { key: 'department', label: 'Department', type: 'text', defaultSelected: true },
      { key: 'project', label: 'Project', type: 'text', defaultSelected: false },
      { key: 'daysWorked', label: 'Worked Days', type: 'number', defaultSelected: true, aggregatable: true },
      { key: 'lopDays', label: 'LOP Days', type: 'number', defaultSelected: false, aggregatable: true },
      { key: 'basic', label: 'Basic (QAR)', type: 'currency', defaultSelected: true, aggregatable: true, salaryRestricted: true },
      { key: 'allowances', label: 'Allowances (QAR)', type: 'currency', defaultSelected: true, aggregatable: true, salaryRestricted: true },
      { key: 'otHours', label: 'OT Hours', type: 'number', defaultSelected: false, aggregatable: true },
      { key: 'otAmount', label: 'OT Pay (QAR)', type: 'currency', defaultSelected: true, aggregatable: true, salaryRestricted: true },
      { key: 'leaveSalary', label: 'Leave Salary (QAR)', type: 'currency', defaultSelected: false, aggregatable: true, salaryRestricted: true },
      { key: 'gross', label: 'Gross Earnings (QAR)', type: 'currency', defaultSelected: true, aggregatable: true, salaryRestricted: true },
      { key: 'deductions', label: 'Deductions (QAR)', type: 'currency', defaultSelected: true, aggregatable: true, salaryRestricted: true },
      { key: 'netPay', label: 'Net WPS Pay (QAR)', type: 'currency', defaultSelected: true, aggregatable: true, salaryRestricted: true },
      { key: 'lockStatus', label: 'Approval State', type: 'status', defaultSelected: true },
    ],
  },
  {
    id: 'hr_eosb_settlements',
    domain: 'HR',
    label: 'HR: EOSB Gratuity Liability (Art. 54)',
    description: 'Statutory end-of-service benefit entitlement per employee as of selected period end',
    salaryRestricted: true,
    dateFieldKey: 'doj',
    deptFieldKey: 'department',
    columns: [
      { key: 'empNo', label: 'Emp No', type: 'text', defaultSelected: true },
      { key: 'employeeName', label: 'Employee Name', type: 'text', defaultSelected: true },
      { key: 'department', label: 'Department', type: 'text', defaultSelected: true },
      { key: 'doj', label: 'Joining Date', type: 'date', defaultSelected: true },
      { key: 'serviceYearsFormatted', label: 'Service Tenure', type: 'text', defaultSelected: true },
      { key: 'completedYears', label: 'Completed Years', type: 'number', defaultSelected: true, aggregatable: false },
      { key: 'basicSalaryQAR', label: 'Eligible Basic (QAR)', type: 'currency', defaultSelected: true, aggregatable: true, salaryRestricted: true },
      { key: 'gratuityDays', label: 'Gratuity Days', type: 'number', defaultSelected: true, aggregatable: true },
      { key: 'totalGratuityQAR', label: 'Accrued EOSB (QAR)', type: 'currency', defaultSelected: true, aggregatable: true, salaryRestricted: true },
      { key: 'eligibilityStatus', label: 'Eligibility', type: 'status', defaultSelected: true },
    ],
  },
  {
    id: 'hr_attendance_leave',
    domain: 'HR',
    label: 'HR: Attendance, Overtime & Leave Summary',
    description: 'Employee-wise attendance punches, late arrivals, OT hours and approved leave days for the selected month',
    deptFieldKey: 'department',
    columns: [
      { key: 'periodLabel', label: 'Month', type: 'text', defaultSelected: true },
      { key: 'empNo', label: 'Emp No', type: 'text', defaultSelected: true },
      { key: 'name', label: 'Employee Name', type: 'text', defaultSelected: true },
      { key: 'department', label: 'Department', type: 'text', defaultSelected: true },
      { key: 'project', label: 'Project', type: 'text', defaultSelected: false },
      { key: 'presentDays', label: 'Present Days', type: 'number', defaultSelected: true, aggregatable: true },
      { key: 'lateDays', label: 'Late Days', type: 'number', defaultSelected: true, aggregatable: true },
      { key: 'absentDays', label: 'Absent Days', type: 'number', defaultSelected: true, aggregatable: true },
      { key: 'normalOtHours', label: 'Normal OT Hrs', type: 'number', defaultSelected: true, aggregatable: true },
      { key: 'specialOtHours', label: 'Special OT Hrs', type: 'number', defaultSelected: true, aggregatable: true },
      { key: 'approvedLeaveDays', label: 'Approved Leave Days', type: 'number', defaultSelected: true, aggregatable: true },
      { key: 'pendingLeaveCount', label: 'Pending Leave Req', type: 'number', defaultSelected: false, aggregatable: true },
    ],
  },
  {
    id: 'hr_documents_compliance',
    domain: 'HR',
    label: 'HR: Legal Documents & Expiry Register',
    description: 'QID, Passport, Gate Pass and statutory expiry compliance tracker',
    dateFieldKey: 'expiryDate',
    deptFieldKey: 'department',
    columns: [
      { key: 'empNo', label: 'Emp No', type: 'text', defaultSelected: true },
      { key: 'employeeName', label: 'Employee Name', type: 'text', defaultSelected: true },
      { key: 'department', label: 'Department', type: 'text', defaultSelected: true },
      { key: 'docType', label: 'Document Type', type: 'text', defaultSelected: true },
      { key: 'docNumber', label: 'Document No', type: 'text', defaultSelected: true },
      { key: 'issueDate', label: 'Issue Date', type: 'date', defaultSelected: false },
      { key: 'expiryDate', label: 'Expiry Date', type: 'date', defaultSelected: true },
      { key: 'daysRemaining', label: 'Days Remaining', type: 'number', defaultSelected: true },
      { key: 'auditStatus', label: 'Compliance Status', type: 'status', defaultSelected: true },
    ],
  },
  {
    id: 'hr_separations',
    domain: 'HR',
    label: 'HR: Separations & DCF Exit Register',
    description: 'Resignations, terminations, departmental clearance progress and final settlements',
    dateFieldKey: 'lastWorkingDay',
    deptFieldKey: 'department',
    columns: [
      { key: 'refNo', label: 'Ref No', type: 'text', defaultSelected: true },
      { key: 'empNo', label: 'Emp No', type: 'text', defaultSelected: true },
      { key: 'employeeName', label: 'Employee Name', type: 'text', defaultSelected: true },
      { key: 'department', label: 'Department', type: 'text', defaultSelected: true },
      { key: 'requestType', label: 'Exit Type', type: 'text', defaultSelected: true },
      { key: 'resignationDate', label: 'Notice Date', type: 'date', defaultSelected: true },
      { key: 'lastWorkingDay', label: 'Last Working Day', type: 'date', defaultSelected: true },
      { key: 'status', label: 'Workflow Status', type: 'status', defaultSelected: true },
      { key: 'settlementNetQAR', label: 'Settlement Net (QAR)', type: 'currency', defaultSelected: true, aggregatable: true, salaryRestricted: true },
    ],
  },

  // ---- ACCOUNTING DATASETS ----
  {
    id: 'acc_trial_balance',
    domain: 'Accounting',
    label: 'Accounting: Chart of Accounts & Live Trial Balance',
    description: 'Real-time IFRS account balances including opening, period debits/credits and closing net position',
    columns: [
      { key: 'code', label: 'Account Code', type: 'text', defaultSelected: true },
      { key: 'nameEn', label: 'Account Name', type: 'text', defaultSelected: true },
      { key: 'nameAr', label: 'Account Name (AR)', type: 'text', defaultSelected: false },
      { key: 'level', label: 'CoA Level', type: 'text', defaultSelected: false },
      { key: 'type', label: 'Account Class', type: 'text', defaultSelected: true },
      { key: 'normalBalance', label: 'Normal', type: 'text', defaultSelected: true },
      { key: 'openingNetQAR', label: 'Opening Net (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'periodDebitQAR', label: 'Period Debit (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'periodCreditQAR', label: 'Period Credit (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'closingNetQAR', label: 'Closing Net (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
    ],
  },
  {
    id: 'acc_journals',
    domain: 'Accounting',
    label: 'Accounting: Journal Vouchers & Ledger Lines',
    description: 'Line-level general ledger postings filtered by voucher date, account, source module or department',
    dateFieldKey: 'journalDate',
    deptFieldKey: 'department',
    columns: [
      { key: 'docNo', label: 'Voucher No', type: 'text', defaultSelected: true },
      { key: 'journalDate', label: 'Posting Date', type: 'date', defaultSelected: true },
      { key: 'journalType', label: 'Journal Type', type: 'text', defaultSelected: true },
      { key: 'sourceType', label: 'Source Module', type: 'text', defaultSelected: true },
      { key: 'accountCode', label: 'Account Code', type: 'text', defaultSelected: true },
      { key: 'accountNameEn', label: 'Account Name', type: 'text', defaultSelected: true },
      { key: 'department', label: 'Department', type: 'text', defaultSelected: true },
      { key: 'project', label: 'Project', type: 'text', defaultSelected: false },
      { key: 'narration', label: 'Narration / Line Desc', type: 'text', defaultSelected: true },
      { key: 'debitQAR', label: 'Debit (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'creditQAR', label: 'Credit (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'status', label: 'Status', type: 'status', defaultSelected: true },
    ],
  },
  {
    id: 'acc_ar_invoices',
    domain: 'Accounting',
    label: 'Accounting: Accounts Receivable & Ageing',
    description: 'Customer invoices, credit notes, retention balances and live collections ageing',
    dateFieldKey: 'invoiceDate',
    columns: [
      { key: 'docNo', label: 'AR Doc No', type: 'text', defaultSelected: true },
      { key: 'invoiceDate', label: 'Invoice Date', type: 'date', defaultSelected: true },
      { key: 'dueDate', label: 'Due Date', type: 'date', defaultSelected: true },
      { key: 'customerName', label: 'Customer', type: 'text', defaultSelected: true },
      { key: 'projectName', label: 'Project', type: 'text', defaultSelected: true },
      { key: 'source', label: 'Source', type: 'text', defaultSelected: false },
      { key: 'grossAmountQAR', label: 'Gross (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'netReceivableQAR', label: 'Net Receivable (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'amountReceivedQAR', label: 'Collected (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'balanceReceivableQAR', label: 'Balance Due (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'retentionBalanceQAR', label: 'Retention Held (QAR)', type: 'currency', defaultSelected: false, aggregatable: true },
      { key: 'ageingBucket', label: 'Ageing Bucket', type: 'text', defaultSelected: true },
      { key: 'status', label: 'Status', type: 'status', defaultSelected: true },
    ],
  },
  {
    id: 'acc_ap_bills',
    domain: 'Accounting',
    label: 'Accounting: Accounts Payable & Supplier Bills',
    description: 'Vendor bills, LPO linkage, payments, retention and live payables ageing',
    dateFieldKey: 'billDate',
    columns: [
      { key: 'docNo', label: 'AP Doc No', type: 'text', defaultSelected: true },
      { key: 'supplierInvoiceNo', label: 'Supplier Inv No', type: 'text', defaultSelected: true },
      { key: 'billDate', label: 'Bill Date', type: 'date', defaultSelected: true },
      { key: 'dueDate', label: 'Due Date', type: 'date', defaultSelected: true },
      { key: 'vendorName', label: 'Supplier', type: 'text', defaultSelected: true },
      { key: 'poNumber', label: 'Linked LPO', type: 'text', defaultSelected: true },
      { key: 'grossAmountQAR', label: 'Gross (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'netPayableQAR', label: 'Net Payable (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'amountPaidQAR', label: 'Paid (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'balancePayableQAR', label: 'Balance Due (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'ageingBucket', label: 'Ageing Bucket', type: 'text', defaultSelected: true },
      { key: 'status', label: 'Status', type: 'status', defaultSelected: true },
    ],
  },
  {
    id: 'acc_budgets',
    domain: 'Accounting',
    label: 'Accounting: Budget vs Actuals & Commitments',
    description: 'Approved fiscal year budget lines compared against posted GL actuals and open LPO commitments',
    columns: [
      { key: 'budgetName', label: 'Budget Plan', type: 'text', defaultSelected: false },
      { key: 'accountCode', label: 'Account Code', type: 'text', defaultSelected: true },
      { key: 'accountName', label: 'Account / Budget Line', type: 'text', defaultSelected: true },
      { key: 'accountType', label: 'Class', type: 'text', defaultSelected: true },
      { key: 'costCentre', label: 'Cost Centre', type: 'text', defaultSelected: true },
      { key: 'periodBudgetQAR', label: 'YTD Budget (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'actualQAR', label: 'YTD Actual (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'committedQAR', label: 'Open LPOs (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'remainingQAR', label: 'Remaining (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'utilizationPct', label: 'Utilization %', type: 'number', defaultSelected: true },
      { key: 'alertLevel', label: 'Status', type: 'status', defaultSelected: true },
    ],
  },
  {
    id: 'acc_gl_bridges',
    domain: 'Accounting',
    label: 'Accounting: Payroll, EOSB & Operational GL Sync Register',
    description: 'Cross-module automatic journal sync records from Payroll, EOSB, Petty Cash, Inventory and Fleet',
    dateFieldKey: 'postingDate',
    columns: [
      { key: 'bridgeCategory', label: 'Bridge Domain', type: 'text', defaultSelected: true },
      { key: 'sourceType', label: 'Source Type', type: 'text', defaultSelected: true },
      { key: 'monthKey', label: 'Period', type: 'text', defaultSelected: true },
      { key: 'postingDate', label: 'Posted Date', type: 'date', defaultSelected: true },
      { key: 'sourceLabel', label: 'Description', type: 'text', defaultSelected: true },
      { key: 'journalDocNo', label: 'Journal Doc No', type: 'text', defaultSelected: true },
      { key: 'amountQAR', label: 'Amount (QAR)', type: 'currency', defaultSelected: true, aggregatable: true, salaryRestricted: true },
      { key: 'status', label: 'Sync Status', type: 'status', defaultSelected: true },
    ],
  },

  // ---- OPERATIONS & ALL-MODULE DATASETS ----
  {
    id: 'ops_projects_revenue',
    domain: 'Operations',
    label: 'Projects: Project Billing & Revenue Register',
    description: 'Live project invoices, advances, retentions, collections and receivable balances',
    dateFieldKey: 'invoiceDate',
    columns: [
      { key: 'invoiceNo', label: 'Invoice No', type: 'text', defaultSelected: true },
      { key: 'invoiceDate', label: 'Invoice Date', type: 'date', defaultSelected: true },
      { key: 'month', label: 'Billing Month', type: 'text', defaultSelected: true },
      { key: 'company', label: 'Client Company', type: 'text', defaultSelected: true },
      { key: 'projectName', label: 'Project Name', type: 'text', defaultSelected: true },
      { key: 'invoiceValue', label: 'Invoice Value (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'retention', label: 'Retention (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'receivable', label: 'Net Receivable (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'amountReceived', label: 'Received (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'balanceReceivable', label: 'Balance Due (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'status', label: 'Status', type: 'status', defaultSelected: true },
    ],
  },
  {
    id: 'ops_procurement',
    domain: 'Operations',
    label: 'Procurement: PR & Purchase Orders (LPO) Register',
    description: 'Combined real-time Purchase Requisitions and Local Purchase Orders register',
    dateFieldKey: 'docDate',
    deptFieldKey: 'department',
    columns: [
      { key: 'docKind', label: 'Doc Kind', type: 'text', defaultSelected: true },
      { key: 'docNumber', label: 'PR / LPO Number', type: 'text', defaultSelected: true },
      { key: 'docDate', label: 'Date', type: 'date', defaultSelected: true },
      { key: 'department', label: 'Department', type: 'text', defaultSelected: true },
      { key: 'project', label: 'Project', type: 'text', defaultSelected: true },
      { key: 'party', label: 'Vendor / Requester', type: 'text', defaultSelected: true },
      { key: 'itemCount', label: 'Items', type: 'number', defaultSelected: true, aggregatable: true },
      { key: 'totalAmountQAR', label: 'Amount (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'linkedRef', label: 'Linked PR/PO', type: 'text', defaultSelected: false },
      { key: 'status', label: 'Status', type: 'status', defaultSelected: true },
    ],
  },
  {
    id: 'ops_inventory_assets',
    domain: 'Operations',
    label: 'Assets & Inventory: Stock & Fixed Asset Register',
    description: 'Live warehouse SKU balances, reorder alerts, company equipment and fixed asset values',
    deptFieldKey: 'department',
    columns: [
      { key: 'recordType', label: 'Register', type: 'text', defaultSelected: true },
      { key: 'code', label: 'Code / Tag', type: 'text', defaultSelected: true },
      { key: 'name', label: 'Item / Asset Name', type: 'text', defaultSelected: true },
      { key: 'category', label: 'Category', type: 'text', defaultSelected: true },
      { key: 'department', label: 'Dept / Location', type: 'text', defaultSelected: true },
      { key: 'custodian', label: 'Custodian / Supplier', type: 'text', defaultSelected: true },
      { key: 'quantity', label: 'Balance Qty', type: 'number', defaultSelected: true, aggregatable: true },
      { key: 'valueQAR', label: 'Total Value (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'status', label: 'Status', type: 'status', defaultSelected: true },
    ],
  },
  {
    id: 'ops_fleet',
    domain: 'Operations',
    label: 'Vehicle Fleet: Fuel, Service, Parts & Fines Ledger',
    description: 'Real-time operational fleet spend across fuel logs, workshop services, parts and traffic fines',
    dateFieldKey: 'eventDate',
    columns: [
      { key: 'entryType', label: 'Cost Category', type: 'text', defaultSelected: true },
      { key: 'eventDate', label: 'Date', type: 'date', defaultSelected: true },
      { key: 'vehicleCode', label: 'Plate / Asset Code', type: 'text', defaultSelected: true },
      { key: 'vehicleName', label: 'Vehicle', type: 'text', defaultSelected: true },
      { key: 'driverOrVendor', label: 'Driver / Workshop', type: 'text', defaultSelected: true },
      { key: 'description', label: 'Details', type: 'text', defaultSelected: true },
      { key: 'odometerKm', label: 'Odometer (km)', type: 'number', defaultSelected: false },
      { key: 'costQAR', label: 'Cost (QAR)', type: 'currency', defaultSelected: true, aggregatable: true },
      { key: 'status', label: 'Status', type: 'status', defaultSelected: true },
    ],
  },
];

function computeAgeingBucket(dueDate: string, todayISO: string): string {
  if (!dueDate) return 'Current';
  const d1 = new Date(`${dueDate.slice(0, 10)}T00:00:00Z`).getTime();
  const d2 = new Date(`${todayISO.slice(0, 10)}T00:00:00Z`).getTime();
  if (Number.isNaN(d1) || Number.isNaN(d2)) return 'Current';
  const days = Math.floor((d2 - d1) / 86400000);
  if (days <= 0) return 'Current';
  if (days <= 30) return '1-30 Days';
  if (days <= 60) return '31-60 Days';
  if (days <= 90) return '61-90 Days';
  return '90+ Days';
}

export function buildCustomDatasetRows(params: {
  datasetId: CustomReportDatasetId;
  hr: LiveHRReportingSnapshot;
  acc: LiveAccountingReportingSnapshot;
  canViewFinancial: boolean;
  monthKey: string;
}): CustomReportRow[] {
  const { datasetId, hr, acc, canViewFinancial, monthKey } = params;
  const { monthName, year, monthNum } = monthKeyToNameYear(monthKey);
  const todayISO = getQatarTodayISO();
  const periodEndISO = `${monthKey}-${String(daysInCalendarMonth(year, monthNum)).padStart(2, '0')}`;

  switch (datasetId) {
    case 'hr_employees': {
      return hr.employees.map(emp => {
        const allow =
          Number(emp.housingAllowance || 0) +
          Number(emp.foodAllowance || 0) +
          Number(emp.transportAllowance || 0) +
          Number(emp.otherAllowance || 0) +
          Number(emp.otAllowance || 0);
        return {
          __rowId: emp.id,
          empNo: emp.empNo,
          name: emp.name,
          qid: emp.qid || '—',
          qidExpiry: emp.qidExpiry || '',
          nationality: emp.nationality || '—',
          department: emp.department || 'Unassigned',
          project: emp.project || emp.workLocation || 'Head Office',
          designation: emp.designation || 'Staff',
          category: getEmployeeCategory(emp),
          doj: emp.doj || '',
          contractType: emp.contractType || 'unlimited',
          status: emp.status,
          basicSalary: canViewFinancial ? roundQAR(emp.basicSalary || 0) : 0,
          allowances: canViewFinancial ? roundQAR(allow) : 0,
          grossSalary: canViewFinancial ? roundQAR(emp.grossSalary || 0) : 0,
          iban: canViewFinancial ? emp.iban || emp.bankName || '—' : 'Restricted',
        };
      });
    }

    case 'hr_payroll_monthly': {
      if (!canViewFinancial) return [];
      const approvalKey = `${monthName}_${year}`;
      const approval = hr.payrollApprovals?.[approvalKey];
      const isLocked = Boolean(approval?.locked || approval?.status === 'Approved by GM');
      const empList: Employee[] =
        isLocked && approval?.lockedSnapshot?.employeeIds?.length
          ? approval.lockedSnapshot.employeeIds
              .map(id => {
                const live = hr.employees.find(e => e.id === id);
                const meta = approval.lockedSnapshot?.employeeMeta?.[id];
                const snapRow = approval.lockedSnapshot?.rows?.[id];
                if (live) {
                  return meta ? { ...live, department: meta.department || live.department, project: meta.project ?? live.project } : live;
                }
                if (!meta) return null;
                return {
                  id,
                  empNo: meta.empNo || id,
                  name: meta.name || id,
                  qid: meta.qid || '',
                  qidExpiry: '',
                  passportNo: '',
                  passportExpiry: '',
                  nationality: '',
                  doj: meta.doj || '',
                  designation: meta.designation || '',
                  department: meta.department || '',
                  project: meta.project || '',
                  category: meta.category || 'Site Workers',
                  status: 'Active',
                  basicSalary: snapRow?.contractualBasicSalary ?? snapRow?.basicSalary ?? 0,
                  housingAllowance: snapRow?.housingAllowance ?? 0,
                  foodAllowance: snapRow?.foodAllowance ?? 0,
                  transportAllowance: snapRow?.transportAllowance ?? 0,
                  otherAllowance: snapRow?.otherAllowance ?? 0,
                  otAllowance: snapRow?.fixedOtAllowance ?? 0,
                  grossSalary: snapRow?.grossEarnings ?? 0,
                  bankName: meta.bankName || '',
                  bankShortCode: meta.bankShortCode || '',
                  iban: meta.iban || '',
                  phone: '',
                  email: '',
                  visaType: 'Employment',
                  visaExpiry: '',
                  workPermitExpiry: '',
                  sponsor: '',
                  maritalStatus: 'Single',
                  dependents: 0,
                  contractType: 'unlimited',
                  probationEndDate: '',
                  workLocation: meta.project || 'Head Office',
                  role: 'Employee',
                } as Employee;
              })
              .filter((e): e is Employee => Boolean(e))
          : hr.employees.map(emp =>
              withEffectiveProjectForPeriod(emp, monthName, year, hr.employeeHistory, hr.employeeChangeLogs, undefined, hr.projects)
            );

      return empList.map(emp => {
        const calc = calculateEmployeePayrollRecord({
          emp,
          month: monthName,
          year,
          adjustments: hr.payrollAdjustments,
          loans: hr.loans,
          leaveRequests: hr.leaveRequests,
          attendanceRecords: hr.attendanceRecords,
          employeeHistory: hr.employeeHistory,
          approval,
          payrollApprovals: hr.payrollApprovals,
        });
        const adj = calc.adj;
        const allow =
          (adj.housingAllowance || 0) +
          (adj.foodAllowance || 0) +
          (adj.transportAllowance || 0) +
          (adj.otherAllowance || 0);
        return {
          __rowId: `${monthKey}_${emp.id}`,
          periodLabel: `${monthName} ${year}`,
          empNo: emp.empNo,
          name: emp.name,
          department: emp.department || 'Unassigned',
          project: emp.project || 'Head Office',
          daysWorked: calc.workingDays,
          lopDays: adj.unpaidLeaveDays || 0,
          basic: roundQAR(adj.contractualBasicSalary ?? adj.basicSalary ?? 0),
          allowances: roundQAR(allow),
          otHours: roundQAR((adj.normalOtHours ?? adj.otHoursNormal ?? 0) + (adj.specialOtHours ?? adj.otHoursSpecial ?? 0)),
          otAmount: roundQAR(adj.otAmount || 0),
          leaveSalary: roundQAR(adj.leaveSalaryAmount || 0),
          gross: roundQAR(calc.grossPayable),
          deductions: roundQAR(calc.deductionsTotal),
          netPay: roundQAR(calc.netPayable),
          lockStatus: isLocked ? 'GM Approved & Locked' : approval?.status || 'Draft / Open',
        };
      });
    }

    case 'hr_eosb_settlements': {
      if (!canViewFinancial) return [];
      const report = computeEosbLiabilityReport({
        employees: hr.employees,
        finalSettlements: hr.finalSettlements,
        separationRequests: hr.separationRequests,
        asOfDateISO: periodEndISO,
        companyProfile: hr.company,
        accounts: acc.accounts,
        balances: acc.balances,
        journals: acc.journals,
        settings: acc.settings,
      });
      return report.rows.map(r => ({
        __rowId: r.employeeId,
        empNo: r.empNo,
        employeeName: r.employeeName,
        department: r.department,
        doj: r.doj,
        serviceYearsFormatted: r.serviceYearsFormatted,
        completedYears: r.completedYears,
        basicSalaryQAR: r.basicSalaryQAR,
        gratuityDays: r.gratuityDays,
        totalGratuityQAR: r.totalGratuityQAR,
        eligibilityStatus: r.isEligible ? 'Eligible (Art. 54)' : r.ineligibilityReason || '< 1 Year',
      }));
    }

    case 'hr_attendance_leave': {
      return hr.employees.map(emp => {
        const empAtt = hr.attendanceRecords.filter(
          a => a.employeeId === emp.id && String(a.date || '').slice(0, 7) === monthKey
        );
        const empLeaves = hr.leaveRequests.filter(l => {
          if (l.employeeId !== emp.id) return false;
          const s = String(l.startDate || '').slice(0, 7);
          const e = String(l.endDate || '').slice(0, 7);
          return s === monthKey || (s <= monthKey && e >= monthKey);
        });
        return {
          __rowId: `${monthKey}_att_${emp.id}`,
          periodLabel: `${monthName} ${year}`,
          empNo: emp.empNo,
          name: emp.name,
          department: emp.department || 'Unassigned',
          project: emp.project || 'Head Office',
          presentDays: empAtt.filter(a => a.status === 'Present' || a.status === 'Late').length,
          lateDays: empAtt.filter(a => a.status === 'Late').length,
          absentDays: empAtt.filter(a => a.status === 'Absent').length,
          normalOtHours: roundQAR(empAtt.reduce((s, a) => s + Number(a.overtimeHours || 0), 0)),
          specialOtHours: 0,
          approvedLeaveDays: empLeaves.filter(l => l.status === 'Approved').reduce((s, l) => s + Number(l.days || 0), 0),
          pendingLeaveCount: empLeaves.filter(l => String(l.status).includes('Pending')).length,
        };
      });
    }

    case 'hr_documents_compliance': {
      return hr.documents.map(d => ({
        __rowId: d.id,
        empNo: d.empNo,
        employeeName: d.employeeName,
        department: d.department || 'Unassigned',
        docType: d.docType,
        docNumber: d.docNumber || '—',
        issueDate: d.issueDate || '',
        expiryDate: d.expiryDate || '',
        daysRemaining: d.daysRemaining,
        auditStatus: d.daysRemaining < 0 ? 'EXPIRED' : d.daysRemaining <= 30 ? 'CRITICAL' : d.daysRemaining <= 60 ? 'WARNING' : 'VALID',
      }));
    }

    case 'hr_separations': {
      return hr.separationRequests.map(s => {
        const linked = hr.finalSettlements.find(f => f.employeeId === s.employeeId);
        const net = s.settlement?.netPayable ?? linked?.netSettlementPayout ?? 0;
        return {
          __rowId: s.id,
          refNo: s.refNo,
          empNo: s.empNo,
          employeeName: s.employeeName,
          department: s.department || 'Unassigned',
          requestType: s.requestType,
          resignationDate: s.noticeDate || s.submissionDate || '',
          lastWorkingDay: s.actualLastWorkingDay || s.proposedLastWorkingDay || '',
          status: s.status,
          settlementNetQAR: canViewFinancial ? roundQAR(net) : 0,
        };
      });
    }

    case 'acc_trial_balance': {
      const targetFy =
        acc.fiscalYears.find(f => f.startDate.slice(0, 7) <= monthKey && f.endDate.slice(0, 7) >= monthKey) ||
        acc.fiscalYears.find(f => f.status === 'Open') ||
        acc.fiscalYears[0] ||
        null;
      const targetPeriod = acc.periods.find(p => p.monthKey === monthKey) || null;
      return acc.accounts
        .filter(a => a.level === 'Posting')
        .map(a => {
          const op = targetFy
            ? getFiscalYearOpeningForAccount({
                account: a,
                fiscalYear: targetFy,
                fiscalYears: acc.fiscalYears,
                balances: acc.balances,
              })
            : { openingDebit: a.openingDebit || 0, openingCredit: a.openingCredit || 0, openingBalance: a.openingBalance || 0 };
          let pDebit = 0;
          let pCredit = 0;
          if (targetPeriod) {
            const bal = acc.balances.find(b => b.accountId === a.id && b.periodId === targetPeriod.id);
            if (bal) {
              pDebit = Number(bal.debitTotal || 0);
              pCredit = Number(bal.creditTotal || 0);
            }
          } else {
            acc.journals.forEach(j => {
              if (j.status !== 'Posted' || String(j.journalDate || '').slice(0, 7) !== monthKey) return;
              (j.lines || []).forEach(l => {
                if (l.accountId === a.id) {
                  pDebit += Number(l.debitQAR || 0);
                  pCredit += Number(l.creditQAR || 0);
                }
              });
            });
          }
          const closing = computeAccountBalanceNormal({
            accountId: a.id,
            accounts: acc.accounts,
            balances: acc.balances,
            journals: acc.journals,
          });
          return {
            __rowId: a.id,
            code: a.code,
            nameEn: a.nameEn,
            nameAr: a.nameAr,
            level: a.level,
            type: a.type,
            normalBalance: a.normalBalance,
            openingNetQAR: roundQAR(op.openingBalance),
            periodDebitQAR: roundQAR(pDebit),
            periodCreditQAR: roundQAR(pCredit),
            closingNetQAR: roundQAR(closing),
          };
        });
    }

    case 'acc_journals': {
      const rows: CustomReportRow[] = [];
      acc.journals.forEach(j => {
        (j.lines || []).forEach((line, idx) => {
          rows.push({
            __rowId: `${j.id}_${idx}`,
            docNo: j.docNo,
            journalDate: j.journalDate,
            journalType: j.journalType,
            sourceType: j.sourceType || 'Manual',
            accountCode: line.accountCode,
            accountNameEn: line.accountNameEn,
            department: line.department || line.costCentre || 'Corporate',
            project: line.project || '—',
            narration: line.description || j.narration || '',
            debitQAR: roundQAR(line.debitQAR || 0),
            creditQAR: roundQAR(line.creditQAR || 0),
            status: j.status,
          });
        });
      });
      return rows;
    }

    case 'acc_ar_invoices': {
      return acc.arInvoices.map(inv => ({
        __rowId: inv.id,
        docNo: inv.docNo,
        invoiceDate: inv.invoiceDate,
        dueDate: inv.dueDate,
        customerName: inv.customerNameEn,
        projectName: inv.projectName || 'General',
        source: inv.source,
        grossAmountQAR: roundQAR(inv.grossAmountQAR),
        netReceivableQAR: roundQAR(inv.netReceivableQAR),
        amountReceivedQAR: roundQAR(inv.amountReceivedQAR),
        balanceReceivableQAR: roundQAR(inv.balanceReceivableQAR),
        retentionBalanceQAR: roundQAR(inv.retentionBalanceQAR),
        ageingBucket: inv.balanceReceivableQAR > 0 ? computeAgeingBucket(inv.dueDate, todayISO) : 'Settled',
        status: inv.status,
      }));
    }

    case 'acc_ap_bills': {
      return acc.apBills.map(b => ({
        __rowId: b.id,
        docNo: b.docNo,
        supplierInvoiceNo: b.supplierInvoiceNo,
        billDate: b.billDate,
        dueDate: b.dueDate,
        vendorName: b.vendorName,
        poNumber: b.poNumber || 'Direct Bill',
        grossAmountQAR: roundQAR(b.grossAmountQAR),
        netPayableQAR: roundQAR(b.netPayableQAR),
        amountPaidQAR: roundQAR(b.amountPaidQAR),
        balancePayableQAR: roundQAR(b.balancePayableQAR),
        ageingBucket: b.balancePayableQAR > 0 ? computeAgeingBucket(b.dueDate, todayISO) : 'Settled',
        status: b.status,
      }));
    }

    case 'acc_budgets': {
      const fy =
        acc.fiscalYears.find(f => f.startDate.slice(0, 7) <= monthKey && f.endDate.slice(0, 7) >= monthKey) ||
        acc.fiscalYears.find(f => f.status === 'Open') ||
        acc.fiscalYears[0] ||
        null;
      const approvedBudgets = acc.budgets.filter(b => b.status === 'Approved');
      const targetBudgets = approvedBudgets.length > 0 ? approvedBudgets : acc.budgets.slice(0, 1);
      if (targetBudgets.length === 0 || !fy) return [];
      const openPos = computeOpenPoCommitments({
        purchaseOrders: hr.purchaseOrders,
        apBills: acc.apBills,
      });
      const fyPeriodKeys = acc.periods
        .filter(p => p.fiscalYearId === fy.id)
        .map(p => p.monthKey)
        .filter(Boolean)
        .sort();
      const ytdCount = resolveYtdMonthCount(
        fyPeriodKeys.length > 0 ? fyPeriodKeys : targetBudgets[0]?.periodMonthKeys || [],
        monthKey
      );
      const activeIndices = Array.from({ length: Math.max(1, ytdCount) }, (_, i) => i);
      const rows: CustomReportRow[] = [];
      targetBudgets.forEach(budget => {
        const res = computeBudgetVsActual({
          budget,
          accounts: acc.accounts,
          journals: acc.journals,
          poCommitments: openPos,
          activeMonthIndices: activeIndices,
          groupBy: 'line',
          includeCommitments: true,
        });
        res.rows.forEach(r => {
          rows.push({
            __rowId: `${budget.id}_${r.key}`,
            budgetName: budget.name,
            accountCode: r.accountCode || '',
            accountName: r.accountNameEn || r.label,
            accountType: r.accountType || '',
            costCentre: r.costCentre || 'All',
            periodBudgetQAR: roundQAR(r.budgetQAR),
            actualQAR: roundQAR(r.actualQAR),
            committedQAR: roundQAR(r.committedQAR),
            remainingQAR: roundQAR(r.budgetQAR - r.utilizedQAR),
            utilizationPct: roundQAR(r.utilizationPct ?? 0),
            alertLevel: r.severity,
          });
        });
      });
      return rows;
    }

    case 'acc_gl_bridges': {
      const rows: CustomReportRow[] = [];
      acc.payrollPostings.forEach(p => {
        rows.push({
          __rowId: `pay_${p.id}`,
          bridgeCategory: 'Payroll & HR GL',
          sourceType: p.sourceType,
          monthKey: p.monthKey || '',
          postingDate: p.postingDate,
          sourceLabel: p.sourceLabel,
          journalDocNo: p.journalDocNo || '—',
          amountQAR: canViewFinancial ? roundQAR(p.amountQAR || 0) : 0,
          status: p.journalDocNo ? 'Posted' : 'Pending',
        });
      });
      acc.sourcePostings.forEach(sp => {
        rows.push({
          __rowId: `ops_${sp.id}`,
          bridgeCategory: 'Operations / Petty Cash / Fleet GL',
          sourceType: sp.sourceType,
          monthKey: sp.monthKey || String(sp.postingDate || '').slice(0, 7),
          postingDate: sp.postingDate,
          sourceLabel: sp.sourceLabel,
          journalDocNo: sp.journalDocNo || '—',
          amountQAR: roundQAR(sp.amountQAR || 0),
          status: sp.journalDocNo ? 'Posted' : 'Pending',
        });
      });
      return rows;
    }

    case 'ops_projects_revenue': {
      return hr.projectRevenues.map(r => ({
        __rowId: r.id,
        invoiceNo: r.invoiceNo,
        invoiceDate: r.invoiceDate,
        month: normalizeMonthKey(r.month) || r.month || normalizeMonthKey(r.invoiceDate),
        company: r.company,
        projectName: r.projectName,
        invoiceValue: roundQAR(r.invoiceValue || 0),
        retention: roundQAR(r.retention || 0),
        receivable: roundQAR(r.receivable || 0),
        amountReceived: roundQAR(r.amountReceived || 0),
        balanceReceivable: roundQAR(r.balanceReceivable ?? (r.receivable - (r.amountReceived || 0))),
        status: r.status,
      }));
    }

    case 'ops_procurement': {
      const prRows: CustomReportRow[] = hr.purchaseRequests.map(pr => ({
        __rowId: `pr_${pr.id}`,
        docKind: 'Purchase Request (PR)',
        docNumber: pr.prNumber,
        docDate: pr.requestDate,
        department: pr.department,
        project: pr.projectName,
        party: pr.requesterName,
        itemCount: pr.items?.length || 0,
        totalAmountQAR: roundQAR(pr.totalEstimatedAmount || 0),
        linkedRef: pr.linkedPoNumber || '—',
        status: pr.status,
      }));
      const poRows: CustomReportRow[] = hr.purchaseOrders.map(po => ({
        __rowId: `po_${po.id}`,
        docKind: 'Purchase Order (LPO)',
        docNumber: po.poNumber,
        docDate: po.date,
        department: po.department,
        project: po.project,
        party: po.vendorName,
        itemCount: po.items?.length || 0,
        totalAmountQAR: roundQAR(po.totalAmount || 0),
        linkedRef: po.prReferenceNumber || '—',
        status: po.status,
      }));
      return [...poRows, ...prRows];
    }

    case 'ops_inventory_assets': {
      const invRows: CustomReportRow[] = hr.inventoryItems.map(i => ({
        __rowId: `inv_${i.id}`,
        recordType: 'Inventory Stock',
        code: i.itemCode,
        name: i.name,
        category: i.category,
        department: i.storageLocation,
        custodian: i.brandOrSupplier || i.supplier || 'Warehouse',
        quantity: i.balanceStock,
        valueQAR: roundQAR(i.totalStockValueQAR || i.balanceStock * i.unitPriceQAR || 0),
        status: i.status,
      }));
      const assetRows: CustomReportRow[] = hr.assets.map(a => ({
        __rowId: `ast_${a.id}`,
        recordType: String(a.category || '').toLowerCase().includes('vehicle') ? 'Fleet Vehicle' : 'Fixed Asset',
        code: a.assetCode || a.plateNumber || a.id,
        name: a.name,
        category: a.category,
        department: a.department || a.storageLocation || 'Operations',
        custodian: a.assignedEmployeeName || 'Unassigned',
        quantity: 1,
        valueQAR: roundQAR(Number(a.value ?? a.valueQAR ?? 0)),
        status: a.status,
      }));
      return [...assetRows, ...invRows];
    }

    case 'ops_fleet': {
      const assetMap = new Map(hr.assets.map(a => [a.id, a]));
      const rows: CustomReportRow[] = [];
      hr.fleetFuelEntries.forEach(f => {
        const v = assetMap.get(f.vehicleId);
        rows.push({
          __rowId: `fuel_${f.id}`,
          entryType: 'Fuel Refill',
          eventDate: f.date,
          vehicleCode: v?.plateNumber || v?.assetCode || f.vehicleId,
          vehicleName: v?.name || 'Fleet Vehicle',
          driverOrVendor: f.driverName || f.station || '—',
          description: `${f.litres} L @ ${f.pricePerLitreQAR.toFixed(2)} (${f.station || 'Station'})`,
          odometerKm: f.odometerKm || 0,
          costQAR: roundQAR(f.totalQAR || 0),
          status: f.abnormalConsumptionFlag ? 'Anomaly Flagged' : 'Logged',
        });
      });
      hr.fleetServiceRecords.forEach(sr => {
        const v = assetMap.get(sr.vehicleId);
        rows.push({
          __rowId: `srv_${sr.id}`,
          entryType: `Workshop (${sr.serviceType})`,
          eventDate: sr.outDate || sr.scheduledDate,
          vehicleCode: v?.plateNumber || v?.assetCode || sr.vehicleId,
          vehicleName: v?.name || 'Fleet Vehicle',
          driverOrVendor: sr.workshopVendor || 'Workshop',
          description: sr.workDescription,
          odometerKm: sr.odometerOutKm || sr.odometerInKm || 0,
          costQAR: roundQAR(sr.totalCostQAR || 0),
          status: sr.status,
        });
      });
      hr.fleetPartReplacements.forEach(p => {
        const v = assetMap.get(p.vehicleId);
        rows.push({
          __rowId: `part_${p.id}`,
          entryType: 'Parts Replaced',
          eventDate: p.replacementDate,
          vehicleCode: v?.plateNumber || v?.assetCode || p.vehicleId,
          vehicleName: v?.name || 'Fleet Vehicle',
          driverOrVendor: p.supplier || p.brand || '—',
          description: `${p.partName} (x${p.quantity})`,
          odometerKm: p.odometerKm || 0,
          costQAR: roundQAR(p.totalCostQAR || 0),
          status: p.reason,
        });
      });
      hr.fleetFines.forEach(fn => {
        const v = assetMap.get(fn.vehicleId);
        rows.push({
          __rowId: `fine_${fn.id}`,
          entryType: fn.fineType || 'Traffic Fine',
          eventDate: fn.date,
          vehicleCode: v?.plateNumber || v?.assetCode || fn.vehicleId,
          vehicleName: v?.name || 'Fleet Vehicle',
          driverOrVendor: fn.driverName || fn.authority || '—',
          description: `${fn.fineNumber}: ${fn.violation}`,
          odometerKm: 0,
          costQAR: roundQAR(fn.amountQAR || 0),
          status: fn.paid ? 'Paid' : 'Unpaid',
        });
      });
      return rows;
    }

    default:
      return [];
  }
}

export function applyCustomReportQuery(params: {
  dataset: CustomReportDatasetDef;
  rawRows: CustomReportRow[];
  selectedColumnKeys: string[];
  filters: CustomFilterRule[];
  departmentFilter?: string;
  fromDate?: string;
  toDate?: string;
  searchQuery?: string;
  sortByKey?: string;
  sortDirection?: 'asc' | 'desc';
}): {
  columns: CustomReportColumnDef[];
  rows: CustomReportRow[];
  totals: Record<string, number>;
} {
  const {
    dataset,
    rawRows,
    selectedColumnKeys,
    filters,
    departmentFilter = 'All',
    fromDate = '',
    toDate = '',
    searchQuery = '',
    sortByKey = '',
    sortDirection = 'asc',
  } = params;

  const colMap = new Map(dataset.columns.map(c => [c.key, c]));
  const columns = selectedColumnKeys
    .map(k => colMap.get(k))
    .filter((c): c is CustomReportColumnDef => Boolean(c));

  const qLower = searchQuery.trim().toLowerCase();
  const deptLower = departmentFilter.trim().toLowerCase();

  let filtered = rawRows.filter(row => {
    if (departmentFilter && departmentFilter !== 'All' && dataset.deptFieldKey) {
      const val = String(row[dataset.deptFieldKey] || '').trim().toLowerCase();
      if (!val.includes(deptLower) && !deptLower.includes(val)) return false;
    }

    if ((fromDate || toDate) && dataset.dateFieldKey) {
      const rawDate = String(row[dataset.dateFieldKey] || '').slice(0, 10);
      if (rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
        if (fromDate && rawDate < fromDate) return false;
        if (toDate && rawDate > toDate) return false;
      }
    }

    if (qLower) {
      const hit = columns.some(col =>
        String(row[col.key] ?? '')
          .toLowerCase()
          .includes(qLower)
      );
      if (!hit) return false;
    }

    for (const rule of filters) {
      if (!rule.columnKey || rule.value.trim() === '') continue;
      const cellVal = row[rule.columnKey];
      const cellStr = String(cellVal ?? '').trim().toLowerCase();
      const targetStr = rule.value.trim().toLowerCase();
      const cellNum = Number(cellVal);
      const targetNum = Number(rule.value);

      switch (rule.operator) {
        case 'contains':
          if (!cellStr.includes(targetStr)) return false;
          break;
        case 'equals':
          if (cellStr !== targetStr) return false;
          break;
        case 'not_equals':
          if (cellStr === targetStr) return false;
          break;
        case 'gt':
          if (!Number.isFinite(cellNum) || !Number.isFinite(targetNum) || !(cellNum > targetNum)) return false;
          break;
        case 'gte':
          if (!Number.isFinite(cellNum) || !Number.isFinite(targetNum) || !(cellNum >= targetNum)) return false;
          break;
        case 'lt':
          if (!Number.isFinite(cellNum) || !Number.isFinite(targetNum) || !(cellNum < targetNum)) return false;
          break;
        case 'lte':
          if (!Number.isFinite(cellNum) || !Number.isFinite(targetNum) || !(cellNum <= targetNum)) return false;
          break;
      }
    }

    return true;
  });

  if (sortByKey) {
    filtered = [...filtered].sort((a, b) => {
      const va = a[sortByKey];
      const vb = b[sortByKey];
      let cmp = 0;
      if (typeof va === 'number' && typeof vb === 'number') {
        cmp = va - vb;
      } else {
        cmp = String(va ?? '').localeCompare(String(vb ?? ''), undefined, { numeric: true });
      }
      return sortDirection === 'desc' ? -cmp : cmp;
    });
  }

  const totals: Record<string, number> = {};
  columns.forEach(col => {
    if (col.aggregatable) {
      totals[col.key] = roundQAR(
        filtered.reduce((s, r) => s + (typeof r[col.key] === 'number' ? Number(r[col.key]) : 0), 0)
      );
    }
  });

  return { columns, rows: filtered, totals };
}

// ============================================================================
// TEMPLATE STORAGE (localStorage + Cloud Sync via hrm_central_store)
// ============================================================================

const LOCAL_CUSTOM_TEMPLATES_KEY = 'anupom_custom_report_templates_v1';
const CLOUD_DOC_ID = 'custom_report_templates';

export async function loadSavedCustomReportTemplates(): Promise<SavedCustomReportTemplate[]> {
  let localList: SavedCustomReportTemplate[] = [];
  try {
    const raw = localStorage.getItem(LOCAL_CUSTOM_TEMPLATES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) localList = parsed;
    }
  } catch {
    // ignore
  }

  if (isFirestoreQuotaExhausted()) return localList;

  try {
    const snap = await getDoc(doc(db, 'hrm_central_store', CLOUD_DOC_ID));
    if (snap.exists()) {
      const data = snap.data() as { templates?: SavedCustomReportTemplate[] };
      if (Array.isArray(data.templates)) {
        const mergedMap = new Map<string, SavedCustomReportTemplate>();
        localList.forEach(t => mergedMap.set(t.id, t));
        data.templates.forEach(t => mergedMap.set(t.id, t));
        const merged = Array.from(mergedMap.values()).sort((a, b) =>
          String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))
        );
        try {
          localStorage.setItem(LOCAL_CUSTOM_TEMPLATES_KEY, JSON.stringify(merged));
        } catch {
          // ignore
        }
        return merged;
      }
    }
  } catch {
    // fallback cleanly to local templates
  }
  return localList;
}

export async function saveCustomReportTemplate(
  template: SavedCustomReportTemplate
): Promise<SavedCustomReportTemplate[]> {
  const existing = await loadSavedCustomReportTemplates();
  const next = [template, ...existing.filter(t => t.id !== template.id)];
  try {
    localStorage.setItem(LOCAL_CUSTOM_TEMPLATES_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  if (!isFirestoreQuotaExhausted()) {
    try {
      await setDoc(
        doc(db, 'hrm_central_store', CLOUD_DOC_ID),
        cleanForFirestore({
          id: CLOUD_DOC_ID,
          updatedAt: new Date().toISOString(),
          templates: next,
        })
      );
    } catch {
      // Non-HR users without central_store write permission still keep saved templates locally
    }
  }
  return next;
}

export async function deleteCustomReportTemplate(
  templateId: string
): Promise<SavedCustomReportTemplate[]> {
  const existing = await loadSavedCustomReportTemplates();
  const next = existing.filter(t => t.id !== templateId);
  try {
    localStorage.setItem(LOCAL_CUSTOM_TEMPLATES_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  if (!isFirestoreQuotaExhausted()) {
    try {
      await setDoc(
        doc(db, 'hrm_central_store', CLOUD_DOC_ID),
        cleanForFirestore({
          id: CLOUD_DOC_ID,
          updatedAt: new Date().toISOString(),
          templates: next,
        })
      );
    } catch {
      // ignore permission constraints
    }
  }
  return next;
}

// ============================================================================
// CUSTOM REPORT EXPORTERS (EXCEL, CSV, PDF, PRINT)
// ============================================================================

export function formatCustomCell(val: unknown, type: CustomColumnType): string {
  if (val === null || val === undefined || val === '') return '—';
  if (type === 'currency' && typeof val === 'number') {
    return val.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (type === 'number' && typeof val === 'number') {
    return val.toLocaleString('en-US', { maximumFractionDigits: 2 });
  }
  return String(val);
}

export async function exportCustomReportToExcel(params: {
  title: string;
  subtitle: string;
  columns: CustomReportColumnDef[];
  rows: CustomReportRow[];
  totals: Record<string, number>;
  company: CompanyProfile;
}): Promise<void> {
  const { title, subtitle, columns, rows, totals, company } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = company.name || 'Company';
  wb.created = new Date();
  const ws = wb.addWorksheet('Custom Report');

  const colCount = Math.max(2, columns.length);
  ws.mergeCells(1, 1, 1, colCount);
  const c1 = ws.getCell(1, 1);
  c1.value = sanitizeCsvCell(`${company.name} — ${title}`);
  c1.font = { bold: true, size: 13, color: { argb: 'FF0369A1' } };
  c1.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 22;

  ws.mergeCells(2, 1, 2, colCount);
  const c2 = ws.getCell(2, 1);
  c2.value = sanitizeCsvCell(subtitle);
  c2.font = { size: 9, color: { argb: 'FF475569' } };
  c2.alignment = { horizontal: 'center' };

  const headerRow = ws.getRow(4);
  headerRow.values = columns.map(c => sanitizeCsvCell(c.label));
  headerRow.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
  });

  rows.forEach(row => {
    const r = ws.addRow(
      columns.map(col => {
        const v = row[col.key];
        if (typeof v === 'number') return v;
        return sanitizeCsvCell(String(v ?? ''));
      })
    );
    columns.forEach((col, idx) => {
      if (col.type === 'currency') {
        r.getCell(idx + 1).numFmt = '#,##0.00';
      }
    });
  });

  if (Object.keys(totals).length > 0) {
    const totalRow = ws.addRow(
      columns.map((col, idx) => {
        if (idx === 0) return `TOTAL (${rows.length} rows)`;
        if (col.aggregatable && totals[col.key] !== undefined) return totals[col.key];
        return '';
      })
    );
    totalRow.eachCell((cell, colNumber) => {
      cell.font = { bold: true, color: { argb: 'FF0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
      if (columns[colNumber - 1]?.type === 'currency') {
        cell.numFmt = '#,##0.00';
      }
    });
  }

  columns.forEach((col, idx) => {
    ws.getColumn(idx + 1).width = Math.max(14, Math.min(34, col.label.length + 6));
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const slug = title.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 40);
  downloadBlobFile(blob, `${slug}_${getQatarTodayISO()}.xlsx`);
}

export function exportCustomReportToCsv(params: {
  title: string;
  columns: CustomReportColumnDef[];
  rows: CustomReportRow[];
}): void {
  const { title, columns, rows } = params;
  const header = columns.map(c => `"${sanitizeCsvCell(c.label).replace(/"/g, '""')}"`).join(',');
  const lines = rows.map(row =>
    columns
      .map(col => {
        const raw = row[col.key];
        const txt = sanitizeCsvCell(String(raw ?? ''));
        return `"${txt.replace(/"/g, '""')}"`;
      })
      .join(',')
  );
  const csv = [header, ...lines].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const slug = title.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 40);
  downloadBlobFile(blob, `${slug}_${getQatarTodayISO()}.csv`);
}

export function exportCustomReportToPdf(params: {
  title: string;
  subtitle: string;
  columns: CustomReportColumnDef[];
  rows: CustomReportRow[];
  totals: Record<string, number>;
  company: CompanyProfile;
}): void {
  const { title, subtitle, columns, rows, totals, company } = params;
  const pdf = new jsPDF({
    orientation: columns.length > 6 ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(12);
  pdf.setTextColor(3, 105, 161);
  pdf.text(`${company.name} — ${title}`, 12, 13);
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8.5);
  pdf.setTextColor(71, 85, 105);
  pdf.text(`${subtitle} | Records: ${rows.length} | Date: ${formatDDMMYYYY(getQatarTodayISO())}`, 12, 18.5);

  const body = rows.map(r => columns.map(c => formatCustomCell(r[c.key], c.type)));
  if (Object.keys(totals).length > 0) {
    body.push(
      columns.map((c, idx) =>
        idx === 0
          ? `TOTAL (${rows.length})`
          : c.aggregatable && totals[c.key] !== undefined
            ? formatCustomCell(totals[c.key], c.type)
            : ''
      )
    );
  }

  autoTable(pdf, {
    startY: 22,
    head: [columns.map(c => c.label)],
    body,
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 7.5 },
    bodyStyles: { fontSize: 7.2 },
  });

  const slug = title.replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 40);
  pdf.save(`${slug}_${getQatarTodayISO()}.pdf`);
}

export function printCustomReport(params: {
  title: string;
  subtitle: string;
  columns: CustomReportColumnDef[];
  rows: CustomReportRow[];
  totals: Record<string, number>;
  company: CompanyProfile;
}): void {
  const { title, subtitle, columns, rows, totals, company } = params;
  const hdr = buildCompanyHeaderDetails({
    companyName: company.name,
    companyNameArabic: company.nameArabic,
    companyCrNumber: company.crNumber,
    companyTaxNumber: company.taxNumber,
    companyAddress: company.address,
    companyCity: company.city,
    companyCountry: company.country,
  });

  const thHtml = columns
    .map(
      c =>
        `<th style="text-align:${c.type === 'currency' || c.type === 'number' ? 'right' : 'left'}">${escapeHtml(c.label)}</th>`
    )
    .join('');

  const rowsHtml = rows
    .map(
      r =>
        `<tr>${columns
          .map(
            c =>
              `<td style="text-align:${c.type === 'currency' || c.type === 'number' ? 'right;font-family:monospace' : 'left'}">${escapeHtml(formatCustomCell(r[c.key], c.type))}</td>`
          )
          .join('')}</tr>`
    )
    .join('');

  const totalHtml =
    Object.keys(totals).length > 0
      ? `<tr style="background:#e2e8f0;font-weight:bold;">${columns
          .map((c, idx) =>
            idx === 0
              ? `<td>TOTAL (${rows.length})</td>`
              : `<td style="text-align:${c.type === 'currency' || c.type === 'number' ? 'right;font-family:monospace' : 'left'}">${
                  c.aggregatable && totals[c.key] !== undefined ? escapeHtml(formatCustomCell(totals[c.key], c.type)) : ''
                }</td>`
          )
          .join('')}</tr>`
      : '';

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4 ${columns.length > 6 ? 'landscape' : 'portrait'}; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: Arial, "Segoe UI", sans-serif; color: #0f172a; font-size: 9.5px; margin: 0; }
    .hdr { border-bottom: 2px solid #0f172a; padding-bottom: 6px; margin-bottom: 10px; }
    .title { font-size: 13px; font-weight: 800; color: #0369a1; }
    .sub { font-size: 8.5px; color: #475569; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; }
    th { background: #0f172a; color: #fff; padding: 5px 6px; font-size: 8.5px; }
    td { padding: 4px 6px; border-bottom: 1px solid #e2e8f0; font-size: 8.5px; }
  </style>
</head>
<body>
  <div class="hdr">
    <div class="title">${escapeHtml(hdr.name)} — ${escapeHtml(title)}</div>
    <div class="sub">${escapeHtml(subtitle)} | Records: ${rows.length} | Generated: ${escapeHtml(formatDDMMYYYY(getQatarTodayISO()))}</div>
  </div>
  <table>
    <thead><tr>${thHtml}</tr></thead>
    <tbody>${rowsHtml}${totalHtml}</tbody>
  </table>
</body>
</html>`;

  printHtmlViaIframe(html);
}
