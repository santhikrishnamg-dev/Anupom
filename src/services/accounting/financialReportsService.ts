import { CompanyAsset, CompanyProfile, Employee, FinalSettlementRecord, LoanRecord, MonthlyPayrollApproval, PurchaseOrder, SeparationRequest, Vendor } from '../../types';
import { getQatarTodayISO, roundQAR } from '../../utils/qatarDateMoney';
import {
  AccAccount,
  AccAccountType,
  AccApBill,
  AccApPayment,
  AccArInvoice,
  AccArReceipt,
  AccArWriteOff,
  AccAssetAccounting,
  AccAssetCategoryMapping,
  AccAssetDepreciationRun,
  AccBalance,
  AccBankAccount,
  AccBankStatement,
  AccBankStatementLine,
  AccBudget,
  AccCheque,
  AccComplianceDeadline,
  AccCustomer,
  AccFiscalYear,
  AccJournalVoucher,
  AccPayrollPosting,
  AccPeriod,
  AccRateSettings,
  AccSettings,
  AccTaxComputation,
  AccVendorProfile,
  AccWhtRemittance,
  computeOpeningBalanceSigned,
  formatDDMMYYYY,
} from './accountingTypes';
import { computeApAgeing } from './apService';
import { computeArAgeing } from './arService';
import { computeGlBookBalance } from './bankingService';
import { computeBudgetVsActual, computeOpenPoCommitments, resolveYtdMonthCount } from './budgetService';
import { buildDefaultCategoryMapping, getTotalOverlayAccumDepr } from './fixedAssetsService';
import { computeAccountLedger, getFiscalYearOpeningForAccount } from './ledgerService';
import {
  computeEosbLiabilityReport,
  computePayrollReconciliation,
  formatMonthKeyLabel,
  getLockedApprovedPayrolls,
} from './payrollAccountingService';
import { computeUnreviewedStatutoryRules, getEffectiveRatioBenchmarks } from './rateRulesService';
import { buildWhtRegisterReport, computeComplianceDeadlines } from './taxComplianceService';

// ============================================================================
// REPORT DEFINITIONS & SHARED PRINTABLE SCHEMA
// ============================================================================

export type AccReportId =
  | 'trial-balance'
  | 'income-statement'
  | 'balance-sheet'
  | 'cash-flow'
  | 'equity-changes'
  | 'ifrs-notes'
  | 'general-ledger'
  | 'day-book'
  | 'journal-register'
  | 'ar-ageing'
  | 'ap-ageing'
  | 'bank-reconciliation'
  | 'cheque-register'
  | 'fixed-assets'
  | 'tax-computation'
  | 'wht-register'
  | 'budget-vs-actual'
  | 'dimension-pnl'
  | 'payroll-cost-summary'
  | 'financial-ratios';

export type AccReportCategory =
  | 'Core Statements'
  | 'Books & Registers'
  | 'Sub-Ledgers & Operations'
  | 'Governance & Ratios';

export interface AccReportCatalogItem {
  id: AccReportId;
  category: AccReportCategory;
  titleEn: string;
  titleAr: string;
  subtitle: string;
  includeInManagementPack: boolean;
  salaryConfidential?: boolean;
}

export const ACC_REPORT_CATALOG: AccReportCatalogItem[] = [
  {
    id: 'trial-balance',
    category: 'Core Statements',
    titleEn: 'Trial Balance',
    titleAr: 'ميزان المراجعة',
    subtitle: 'Opening balances, period movements & closing debit/credit balances',
    includeInManagementPack: true,
  },
  {
    id: 'income-statement',
    category: 'Core Statements',
    titleEn: 'Income Statement (P&L)',
    titleAr: 'قائمة الدخل (الأرباح والخسائر)',
    subtitle: 'IFRS statement of profit or loss with comparative variance',
    includeInManagementPack: true,
  },
  {
    id: 'balance-sheet',
    category: 'Core Statements',
    titleEn: 'Statement of Financial Position',
    titleAr: 'قائمة المركز المالي (الميزانية العمومية)',
    subtitle: 'Current & non-current assets, liabilities, equity & balance check',
    includeInManagementPack: true,
  },
  {
    id: 'cash-flow',
    category: 'Core Statements',
    titleEn: 'Cash Flow Statement (Indirect, IAS 7)',
    titleAr: 'قائمة التدفقات النقدية (الطريقة غير المباشرة)',
    subtitle: 'Operating, investing & financing cash flows reconciled to Cash & Bank',
    includeInManagementPack: true,
  },
  {
    id: 'equity-changes',
    category: 'Core Statements',
    titleEn: 'Statement of Changes in Equity',
    titleAr: 'قائمة التغيرات في حقوق الملكية',
    subtitle: 'Share capital, statutory reserve & retained earnings rollforward',
    includeInManagementPack: true,
  },
  {
    id: 'ifrs-notes',
    category: 'Core Statements',
    titleEn: 'Notes to Financial Statements (IFRS)',
    titleAr: 'الإيضاحات المتممة للقوائم المالية',
    subtitle: 'Entity profile, policies, PPE, ECL, EOSB, tax & commitments disclosures',
    includeInManagementPack: true,
  },
  {
    id: 'general-ledger',
    category: 'Books & Registers',
    titleEn: 'General Ledger Summary & Inquiry',
    titleAr: 'دفتر الأستاذ العام',
    subtitle: 'Per-account movement summary with running-balance drill-down',
    includeInManagementPack: false,
  },
  {
    id: 'day-book',
    category: 'Books & Registers',
    titleEn: 'Day Book',
    titleAr: 'دفتر اليومية العام',
    subtitle: 'Chronological register of posted vouchers and daily totals',
    includeInManagementPack: false,
  },
  {
    id: 'journal-register',
    category: 'Books & Registers',
    titleEn: 'Journal Register',
    titleAr: 'سجل القيود المحاسبية',
    subtitle: 'Audit register of vouchers by type, approval status & maker/checker',
    includeInManagementPack: false,
  },
  {
    id: 'ar-ageing',
    category: 'Sub-Ledgers & Operations',
    titleEn: 'AR Ageing Report',
    titleAr: 'أعمار الذمم المدينة',
    subtitle: 'Customer receivables overdue buckets, retention & credit utilization',
    includeInManagementPack: true,
  },
  {
    id: 'ap-ageing',
    category: 'Sub-Ledgers & Operations',
    titleEn: 'AP Ageing Report',
    titleAr: 'أعمار الذمم الدائنة',
    subtitle: 'Supplier payables overdue buckets, retention & advances',
    includeInManagementPack: true,
  },
  {
    id: 'bank-reconciliation',
    category: 'Sub-Ledgers & Operations',
    titleEn: 'Bank Reconciliation Summary',
    titleAr: 'ملخص التسويات البنكية',
    subtitle: 'Bank statement balances vs GL book balances & unmatched items',
    includeInManagementPack: true,
  },
  {
    id: 'cheque-register',
    category: 'Sub-Ledgers & Operations',
    titleEn: 'Cheque & PDC Register',
    titleAr: 'سجل الشيكات والشيكات الآجلة',
    subtitle: 'Issued, received & customer PDC maturity status register',
    includeInManagementPack: false,
  },
  {
    id: 'fixed-assets',
    category: 'Sub-Ledgers & Operations',
    titleEn: 'Fixed-Asset Register & Depreciation',
    titleAr: 'سجل الأصول الثابتة والإهلاك',
    subtitle: 'Cost, accumulated depreciation, NBV & Qatar tax depreciation',
    includeInManagementPack: true,
  },
  {
    id: 'tax-computation',
    category: 'Governance & Ratios',
    titleEn: 'Tax Computation (CIT Law 24/2018)',
    titleAr: 'احتساب ضريبة الدخل للشركات',
    subtitle: 'Accounting profit, adjustments, Qatari/Foreign split & CIT provision',
    includeInManagementPack: true,
  },
  {
    id: 'wht-register',
    category: 'Governance & Ratios',
    titleEn: 'Withholding Tax (WHT) Register',
    titleAr: 'سجل ضريبة الاستقطاع',
    subtitle: 'Non-resident payments withheld, categories & GTA remittance tie-out',
    includeInManagementPack: true,
  },
  {
    id: 'budget-vs-actual',
    category: 'Governance & Ratios',
    titleEn: 'Budget vs Actual & PO Commitments',
    titleAr: 'الموازنة مقابل الفعلي والالتزامات',
    subtitle: 'Approved FY budget vs actuals and open LPO commitments',
    includeInManagementPack: true,
  },
  {
    id: 'dimension-pnl',
    category: 'Governance & Ratios',
    titleEn: 'Project & Cost-Centre P&L',
    titleAr: 'أرباح وخسائر المشاريع ومراكز التكلفة',
    subtitle: 'Profitability breakdown across projects, cost centres & departments',
    includeInManagementPack: true,
  },
  {
    id: 'payroll-cost-summary',
    category: 'Governance & Ratios',
    titleEn: 'Payroll & EOSB Cost Summary',
    titleAr: 'ملخص تكاليف الرواتب ومكافأة نهاية الخدمة',
    subtitle: 'Monthly payroll accrual, WPS SIF payments, EOSB & leave accruals',
    includeInManagementPack: true,
    salaryConfidential: true,
  },
  {
    id: 'financial-ratios',
    category: 'Governance & Ratios',
    titleEn: 'Financial Ratios & KPI Analysis',
    titleAr: 'النسب والمؤشرات المالية',
    subtitle: 'Liquidity, profitability, working capital, DSO, DPO & leverage ratios',
    includeInManagementPack: true,
  },
];

export interface AccReportFilter {
  fiscalYearId: string;
  periodMode: 'FY' | 'THROUGH_PERIOD' | 'SINGLE_PERIOD' | 'DATE_RANGE';
  periodId?: string;
  fromDate?: string;
  toDate?: string;
  comparativeFiscalYearId?: string;
  costCentre?: string;
  project?: string;
  department?: string;
}

export interface PrintableReportColumn {
  key: string;
  label: string;
  labelAr?: string;
  align?: 'left' | 'right' | 'center';
  format?: 'text' | 'currency' | 'percent' | 'number' | 'arabic';
  isArabicColumn?: boolean;
}

export interface PrintableReportRow {
  id: string;
  cells: Record<string, string | number | null | undefined>;
  rowType?: 'section' | 'item' | 'subtotal' | 'total' | 'note';
  indent?: number;
  drillAccountId?: string;
  drillJournalId?: string;
}

export interface PrintableReportDocument {
  reportId: string;
  titleEn: string;
  titleAr: string;
  subtitle: string;
  periodLabel: string;
  comparativeLabel?: string;
  filterSummary: string;
  columns: PrintableReportColumn[];
  rows: PrintableReportRow[];
  summaryCards?: Array<{ label: string; value: string; tone?: 'neutral' | 'positive' | 'negative' | 'warning' }>;
  notes?: string[];
  generatedAtISO: string;
}

export interface AccAccountSnapshotRow {
  account: AccAccount;
  openingDebit: number;
  openingCredit: number;
  openingNet: number;
  periodDebit: number;
  periodCredit: number;
  periodNet: number;
  closingDebit: number;
  closingCredit: number;
  closingNet: number;
  txCount: number;
}

export interface ReportGenerationDataset {
  company: CompanyProfile;
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  customers: AccCustomer[];
  arInvoices: AccArInvoice[];
  arReceipts: AccArReceipt[];
  arWriteOffs: AccArWriteOff[];
  vendors: Vendor[];
  vendorProfiles: AccVendorProfile[];
  apBills: AccApBill[];
  apPayments: AccApPayment[];
  purchaseOrders: PurchaseOrder[];
  bankAccounts: AccBankAccount[];
  bankStatements: AccBankStatement[];
  bankStatementLines: AccBankStatementLine[];
  cheques: AccCheque[];
  assets: CompanyAsset[];
  assetOverlays: AccAssetAccounting[];
  assetCategoryMappings: AccAssetCategoryMapping[];
  depreciationRuns: AccAssetDepreciationRun[];
  taxComputations: AccTaxComputation[];
  whtRemittances: AccWhtRemittance[];
  budgets: AccBudget[];
  employees: Employee[];
  payrollApprovals: Record<string, MonthlyPayrollApproval>;
  payrollPostings: AccPayrollPosting[];
  finalSettlements: FinalSettlementRecord[];
  separationRequests?: SeparationRequest[];
  loans: LoanRecord[];
  canViewPayrollPosting: boolean;
}

// ============================================================================
// INTERNAL SCOPE & BALANCE ENGINE (acc_balances FAST PATH + JOURNAL FALLBACK)
// ============================================================================

function norm(val?: string | null): string {
  return (val || '').trim().toLowerCase();
}

export function resolveReportPeriodScope(params: {
  filter: AccReportFilter;
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
}): {
  fiscalYear: AccFiscalYear | null;
  comparativeFy: AccFiscalYear | null;
  fyPeriods: AccPeriod[];
  targetPeriod: AccPeriod | null;
  fromDate: string;
  toDate: string;
  maxPeriodNumber: number;
  singlePeriodId: string | null;
  periodLabel: string;
  comparativeLabel: string;
  hasDimensionFilter: boolean;
} {
  const { filter, fiscalYears, periods } = params;
  const sortedFys = [...fiscalYears].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const fiscalYear =
    fiscalYears.find(f => f.id === filter.fiscalYearId) ||
    fiscalYears.find(f => f.status === 'Open') ||
    sortedFys[sortedFys.length - 1] ||
    null;

  const fyPeriods = fiscalYear
    ? periods.filter(p => p.fiscalYearId === fiscalYear.id).sort((a, b) => a.periodNumber - b.periodNumber)
    : [];

  let comparativeFy: AccFiscalYear | null = null;
  if (filter.comparativeFiscalYearId && filter.comparativeFiscalYearId !== 'NONE') {
    comparativeFy = fiscalYears.find(f => f.id === filter.comparativeFiscalYearId) || null;
  } else if (filter.comparativeFiscalYearId !== 'NONE' && fiscalYear) {
    const idx = sortedFys.findIndex(f => f.id === fiscalYear.id);
    if (idx > 0) comparativeFy = sortedFys[idx - 1];
  }

  let targetPeriod: AccPeriod | null = null;
  if (filter.periodId) {
    targetPeriod = fyPeriods.find(p => p.id === filter.periodId) || null;
  }
  if (!targetPeriod && fyPeriods.length > 0) {
    const today = getQatarTodayISO();
    targetPeriod =
      fyPeriods.find(p => p.startDate <= today && p.endDate >= today) ||
      fyPeriods[fyPeriods.length - 1];
  }

  let fromDate = fiscalYear?.startDate || `${getQatarTodayISO().slice(0, 4)}-01-01`;
  let toDate = fiscalYear?.endDate || getQatarTodayISO();
  let maxPeriodNumber = 12;
  let singlePeriodId: string | null = null;
  let periodLabel = fiscalYear?.code || 'All Periods';

  if (filter.periodMode === 'THROUGH_PERIOD' && targetPeriod && fiscalYear) {
    fromDate = fiscalYear.startDate;
    toDate = targetPeriod.endDate;
    maxPeriodNumber = targetPeriod.periodNumber;
    periodLabel = `${fiscalYear.code} YTD through ${targetPeriod.label}`;
  } else if (filter.periodMode === 'SINGLE_PERIOD' && targetPeriod && fiscalYear) {
    fromDate = targetPeriod.startDate;
    toDate = targetPeriod.endDate;
    maxPeriodNumber = targetPeriod.periodNumber;
    singlePeriodId = targetPeriod.id;
    periodLabel = `${targetPeriod.label} (${fiscalYear.code})`;
  } else if (filter.periodMode === 'DATE_RANGE') {
    fromDate = filter.fromDate || fromDate;
    toDate = filter.toDate || toDate;
    periodLabel = `${formatDDMMYYYY(fromDate)} – ${formatDDMMYYYY(toDate)}`;
  } else if (fiscalYear) {
    periodLabel = `${fiscalYear.code} (${formatDDMMYYYY(fiscalYear.startDate)} – ${formatDDMMYYYY(fiscalYear.endDate)})`;
  }

  const hasDimensionFilter = Boolean(norm(filter.costCentre) || norm(filter.project) || norm(filter.department));
  const comparativeLabel = comparativeFy ? comparativeFy.code : 'Prior FY (None)';

  return {
    fiscalYear,
    comparativeFy,
    fyPeriods,
    targetPeriod,
    fromDate,
    toDate,
    maxPeriodNumber,
    singlePeriodId,
    periodLabel,
    comparativeLabel,
    hasDimensionFilter,
  };
}

/**
 * Computes account balances primarily from acc_balances (with rollover/COA opening).
 * Uses acc_journals ONLY when dimension filtering, custom date-range filtering, or closing-journal stripping is needed.
 */
export function computeAccountSnapshot(params: {
  accounts: AccAccount[];
  fiscalYear: AccFiscalYear | null;
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  filter: AccReportFilter;
  excludeClosingEntries?: boolean;
}): {
  rows: AccAccountSnapshotRow[];
  byAccountId: Map<string, AccAccountSnapshotRow>;
  usedBalanceFastPath: boolean;
} {
  const {
    accounts,
    fiscalYear,
    fiscalYears,
    periods,
    balances,
    journals,
    filter,
    excludeClosingEntries = false,
  } = params;

  const ccFilter = norm(filter.costCentre);
  const prjFilter = norm(filter.project);
  const deptFilter = norm(filter.department);
  const hasDim = Boolean(ccFilter || prjFilter || deptFilter);
  const isDateRange = filter.periodMode === 'DATE_RANGE';
  const useFastPath = !hasDim && !isDateRange && Boolean(fiscalYear);

  const postingAccounts = accounts
    .filter(a => a.level === 'Posting')
    .sort((a, b) => a.code.localeCompare(b.code));

  const fyPeriods = fiscalYear
    ? periods.filter(p => p.fiscalYearId === fiscalYear.id).sort((a, b) => a.periodNumber - b.periodNumber)
    : [];
  const targetPeriod = filter.periodId ? fyPeriods.find(p => p.id === filter.periodId) || null : null;
  const maxPeriodNumber =
    (filter.periodMode === 'THROUGH_PERIOD' || filter.periodMode === 'SINGLE_PERIOD') && targetPeriod
      ? targetPeriod.periodNumber
      : 12;

  const byAccountId = new Map<string, AccAccountSnapshotRow>();

  if (useFastPath && fiscalYear) {
    // 1. Seed fiscal year opening from rollover or COA opening snapshot
    for (const acc of postingAccounts) {
      const op = getFiscalYearOpeningForAccount({
        account: acc,
        fiscalYear,
        fiscalYears,
        balances,
      });
      byAccountId.set(acc.id, {
        account: acc,
        openingDebit: op.openingDebit,
        openingCredit: op.openingCredit,
        openingNet: op.openingBalance,
        periodDebit: 0,
        periodCredit: 0,
        periodNet: 0,
        closingDebit: op.openingDebit,
        closingCredit: op.openingCredit,
        closingNet: op.openingBalance,
        txCount: 0,
      });
    }

    // 2. Accumulate from acc_balances (no full-ledger scan)
    for (const bal of balances) {
      if (bal.fiscalYearId !== fiscalYear.id || bal.isOpeningRollover) continue;
      const row = byAccountId.get(bal.accountId);
      if (!row) continue;

      if (filter.periodMode === 'SINGLE_PERIOD' && targetPeriod) {
        if (bal.periodNumber < targetPeriod.periodNumber) {
          row.openingDebit = roundQAR(row.openingDebit + (bal.debitTotal || 0));
          row.openingCredit = roundQAR(row.openingCredit + (bal.creditTotal || 0));
        } else if (bal.periodNumber === targetPeriod.periodNumber) {
          row.periodDebit = roundQAR(row.periodDebit + (bal.debitTotal || 0));
          row.periodCredit = roundQAR(row.periodCredit + (bal.creditTotal || 0));
          row.txCount += bal.txCount || 0;
        }
      } else if (bal.periodNumber <= maxPeriodNumber) {
        row.periodDebit = roundQAR(row.periodDebit + (bal.debitTotal || 0));
        row.periodCredit = roundQAR(row.periodCredit + (bal.creditTotal || 0));
        row.txCount += bal.txCount || 0;
      }
    }

    // 3. Strip Year-End Closing journal transfer when building pre-close P&L/Equity statements
    if (excludeClosingEntries) {
      const closingJvs = journals.filter(
        j =>
          j.fiscalYearId === fiscalYear.id &&
          j.journalType === 'Closing' &&
          (j.status === 'Posted' || j.status === 'Reversed')
      );
      for (const cj of closingJvs) {
        const cjPeriod = fyPeriods.find(p => p.id === cj.periodId);
        const cjPNum = cjPeriod?.periodNumber || 12;
        if (filter.periodMode === 'SINGLE_PERIOD' && targetPeriod && cjPNum !== targetPeriod.periodNumber) {
          continue;
        }
        if (cjPNum > maxPeriodNumber) continue;
        for (const l of cj.lines || []) {
          const row = byAccountId.get(l.accountId);
          if (!row) continue;
          row.periodDebit = roundQAR(row.periodDebit - (l.debitQAR || 0));
          row.periodCredit = roundQAR(row.periodCredit - (l.creditQAR || 0));
        }
      }
    }
  } else {
    // Dimension-filtered or custom date-range path via acc_journals
    for (const acc of postingAccounts) {
      const baseOp = hasDim
        ? (
            (!ccFilter || norm(acc.openingCostCentre) === ccFilter)
              ? getFiscalYearOpeningForAccount({ account: acc, fiscalYear, fiscalYears, balances })
              : { openingDebit: 0, openingCredit: 0, openingBalance: 0 }
          )
        : getFiscalYearOpeningForAccount({ account: acc, fiscalYear, fiscalYears, balances });

      byAccountId.set(acc.id, {
        account: acc,
        openingDebit: baseOp.openingDebit,
        openingCredit: baseOp.openingCredit,
        openingNet: baseOp.openingBalance,
        periodDebit: 0,
        periodCredit: 0,
        periodNet: 0,
        closingDebit: baseOp.openingDebit,
        closingCredit: baseOp.openingCredit,
        closingNet: baseOp.openingBalance,
        txCount: 0,
      });
    }

    const fromDate =
      filter.periodMode === 'DATE_RANGE'
        ? filter.fromDate || fiscalYear?.startDate || '0000-01-01'
        : filter.periodMode === 'SINGLE_PERIOD' && targetPeriod
        ? targetPeriod.startDate
        : fiscalYear?.startDate || '0000-01-01';
    const toDate =
      filter.periodMode === 'DATE_RANGE'
        ? filter.toDate || fiscalYear?.endDate || '9999-12-31'
        : (filter.periodMode === 'THROUGH_PERIOD' || filter.periodMode === 'SINGLE_PERIOD') && targetPeriod
        ? targetPeriod.endDate
        : fiscalYear?.endDate || '9999-12-31';

    for (const jv of journals) {
      if (jv.status !== 'Posted' && jv.status !== 'Reversed') continue;
      if (excludeClosingEntries && jv.journalType === 'Closing') continue;
      if (!isDateRange && fiscalYear && jv.fiscalYearId !== fiscalYear.id) continue;
      if (jv.journalDate > toDate) continue;

      for (const line of jv.lines || []) {
        const row = byAccountId.get(line.accountId);
        if (!row) continue;
        if (ccFilter && norm(line.costCentre) !== ccFilter && norm(line.department) !== ccFilter) continue;
        if (prjFilter && norm(line.project) !== prjFilter) continue;
        if (deptFilter && norm(line.department) !== deptFilter && norm(line.costCentre) !== deptFilter) continue;

        if (jv.journalDate < fromDate) {
          row.openingDebit = roundQAR(row.openingDebit + (line.debitQAR || 0));
          row.openingCredit = roundQAR(row.openingCredit + (line.creditQAR || 0));
        } else {
          row.periodDebit = roundQAR(row.periodDebit + (line.debitQAR || 0));
          row.periodCredit = roundQAR(row.periodCredit + (line.creditQAR || 0));
          row.txCount += 1;
        }
      }
    }
  }

  // Finalize signed opening/period/closing net balances
  const rows: AccAccountSnapshotRow[] = [];
  byAccountId.forEach(row => {
    const nb = row.account.normalBalance;
    row.openingNet = computeOpeningBalanceSigned(nb, row.openingDebit, row.openingCredit);
    row.periodNet = computeOpeningBalanceSigned(nb, row.periodDebit, row.periodCredit);
    row.closingDebit = roundQAR(row.openingDebit + row.periodDebit);
    row.closingCredit = roundQAR(row.openingCredit + row.periodCredit);
    row.closingNet = computeOpeningBalanceSigned(nb, row.closingDebit, row.closingCredit);
    rows.push(row);
  });

  return { rows, byAccountId, usedBalanceFastPath: useFastPath };
}

function sumTypeClosing(rows: AccAccountSnapshotRow[], filterFn: (a: AccAccount) => boolean): number {
  let total = 0;
  for (const r of rows) {
    if (!filterFn(r.account)) continue;
    // Always evaluate revenue/credit as positive when normalBalance === Credit and asset/expense as positive when Debit,
    // handling contra accounts (e.g. Accumulated Depreciation or Sales Discounts) correctly!
    total = roundQAR(total + (r.account.normalBalance === 'Credit' ? r.closingNet : -r.closingNet));
  }
  return total;
}

function computePnlSignedForRows(rows: AccAccountSnapshotRow[]): {
  revenue: number;
  cogs: number;
  opexOnly: number;
  depreciation: number;
  financeAndOtherNet: number; // + income / - expense
  incomeTax: number;
  grossProfit: number;
  operatingProfit: number;
  profitBeforeTax: number;
  netProfit: number;
} {
  let revenue = 0;
  let cogs = 0;
  let opexOnly = 0;
  let depreciation = 0;
  let financeAndOtherNet = 0;
  let incomeTax = 0;

  for (const r of rows) {
    const a = r.account;
    // Period balance for P&L accounts: Credit positive for Revenue/Finance income, Debit positive for Cost/Expense
    const creditMinusDebit = roundQAR((r.periodCredit || 0) - (r.periodDebit || 0));
    const debitMinusCredit = roundQAR((r.periodDebit || 0) - (r.periodCredit || 0));

    if (a.type === 'Revenue' || a.statementLine === 'IS-Revenue') {
      revenue = roundQAR(revenue + creditMinusDebit);
    } else if (a.type === 'COGS' || a.statementLine === 'IS-CostOfSales') {
      cogs = roundQAR(cogs + debitMinusCredit);
    } else if (a.statementLine === 'IS-DepreciationAmortization') {
      depreciation = roundQAR(depreciation + debitMinusCredit);
    } else if (a.type === 'OperatingExpense' || a.statementLine === 'IS-OperatingExpenses') {
      opexOnly = roundQAR(opexOnly + debitMinusCredit);
    } else if (a.statementLine === 'IS-IncomeTax') {
      incomeTax = roundQAR(incomeTax + debitMinusCredit);
    } else if (a.type === 'FinanceOther' || a.statementLine === 'IS-FinanceAndOther') {
      financeAndOtherNet = roundQAR(financeAndOtherNet + creditMinusDebit);
    }
  }

  const grossProfit = roundQAR(revenue - cogs);
  const operatingProfit = roundQAR(grossProfit - opexOnly - depreciation);
  const profitBeforeTax = roundQAR(operatingProfit + financeAndOtherNet);
  const netProfit = roundQAR(profitBeforeTax - incomeTax);

  return {
    revenue,
    cogs,
    opexOnly,
    depreciation,
    financeAndOtherNet,
    incomeTax,
    grossProfit,
    operatingProfit,
    profitBeforeTax,
    netProfit,
  };
}

function buildFilterSummaryText(filter: AccReportFilter, periodLabel: string): string {
  const parts = [`Period: ${periodLabel}`];
  if (filter.costCentre) parts.push(`Cost Centre: ${filter.costCentre}`);
  if (filter.project) parts.push(`Project: ${filter.project}`);
  if (filter.department) parts.push(`Department: ${filter.department}`);
  return parts.join('  •  ');
}

function buildCompFilter(compFy: AccFiscalYear | null, base: AccReportFilter): AccReportFilter {
  if (!compFy) return { ...base, fiscalYearId: '__none__' };
  return {
    fiscalYearId: compFy.id,
    periodMode: base.periodMode === 'DATE_RANGE' ? 'FY' : base.periodMode,
    periodId: undefined,
    costCentre: base.costCentre,
    project: base.project,
    department: base.department,
  };
}

function pctDiff(curr: number, prev: number): number | null {
  if (Math.abs(prev) < 0.01) return null;
  return roundQAR(((curr - prev) / Math.abs(prev)) * 100);
}

// ============================================================================
// 20 FINANCIAL REPORT BUILDERS
// ============================================================================

export function generateFinancialReport(
  reportId: AccReportId,
  filter: AccReportFilter,
  data: ReportGenerationDataset,
  options?: { selectedLedgerAccountId?: string }
): PrintableReportDocument {
  const scope = resolveReportPeriodScope({
    filter,
    fiscalYears: data.fiscalYears,
    periods: data.periods,
  });
  const filterSummary = buildFilterSummaryText(filter, scope.periodLabel);
  const nowISO = new Date().toISOString();

  // Compute current & comparative snapshots
  const excludeClosing =
    reportId === 'income-statement' ||
    reportId === 'cash-flow' ||
    reportId === 'equity-changes' ||
    reportId === 'financial-ratios' ||
    reportId === 'dimension-pnl';

  const currSnap = computeAccountSnapshot({
    accounts: data.accounts,
    fiscalYear: scope.fiscalYear,
    fiscalYears: data.fiscalYears,
    periods: data.periods,
    balances: data.balances,
    journals: data.journals,
    filter,
    excludeClosingEntries: excludeClosing,
  });

  // For Balance Sheet, also obtain pre-close current period P&L so unclosed current-year earnings balance the sheet
  const pnlSnap = excludeClosing
    ? currSnap
    : computeAccountSnapshot({
        accounts: data.accounts,
        fiscalYear: scope.fiscalYear,
        fiscalYears: data.fiscalYears,
        periods: data.periods,
        balances: data.balances,
        journals: data.journals,
        filter,
        excludeClosingEntries: true,
      });

  const compSnap = scope.comparativeFy
    ? computeAccountSnapshot({
        accounts: data.accounts,
        fiscalYear: scope.comparativeFy,
        fiscalYears: data.fiscalYears,
        periods: data.periods,
        balances: data.balances,
        journals: data.journals,
        filter: buildCompFilter(scope.comparativeFy, filter),
        excludeClosingEntries: excludeClosing,
      })
    : null;

  const compPnlSnap = scope.comparativeFy
    ? (excludeClosing
        ? compSnap!
        : computeAccountSnapshot({
            accounts: data.accounts,
            fiscalYear: scope.comparativeFy,
            fiscalYears: data.fiscalYears,
            periods: data.periods,
            balances: data.balances,
            journals: data.journals,
            filter: buildCompFilter(scope.comparativeFy, filter),
            excludeClosingEntries: true,
          }))
    : null;

  const meta = ACC_REPORT_CATALOG.find(r => r.id === reportId)!;

  // -------------------------------------------------------------------------
  // 1. TRIAL BALANCE
  // -------------------------------------------------------------------------
  if (reportId === 'trial-balance') {
    let opDr = 0, opCr = 0, mvDr = 0, mvCr = 0, clDr = 0, clCr = 0;
    const rows: PrintableReportRow[] = [];

    currSnap.rows.forEach(r => {
      const compRow = compSnap?.byAccountId.get(r.account.id);
      const closingNetDrCr = roundQAR(r.closingDebit - r.closingCredit);
      const showClosingDr = closingNetDrCr > 0 ? closingNetDrCr : 0;
      const showClosingCr = closingNetDrCr < 0 ? Math.abs(closingNetDrCr) : 0;
      const openingNetDrCr = roundQAR(r.openingDebit - r.openingCredit);
      const showOpeningDr = openingNetDrCr > 0 ? openingNetDrCr : 0;
      const showOpeningCr = openingNetDrCr < 0 ? Math.abs(openingNetDrCr) : 0;

      if (
        Math.abs(showOpeningDr) < 0.005 &&
        Math.abs(showOpeningCr) < 0.005 &&
        Math.abs(r.periodDebit) < 0.005 &&
        Math.abs(r.periodCredit) < 0.005 &&
        Math.abs(showClosingDr) < 0.005 &&
        Math.abs(showClosingCr) < 0.005
      ) {
        return;
      }

      opDr = roundQAR(opDr + showOpeningDr);
      opCr = roundQAR(opCr + showOpeningCr);
      mvDr = roundQAR(mvDr + r.periodDebit);
      mvCr = roundQAR(mvCr + r.periodCredit);
      clDr = roundQAR(clDr + showClosingDr);
      clCr = roundQAR(clCr + showClosingCr);

      rows.push({
        id: r.account.id,
        rowType: 'item',
        drillAccountId: r.account.id,
        cells: {
          code: r.account.code,
          nameEn: r.account.nameEn,
          nameAr: r.account.nameAr || '',
          type: r.account.type,
          openingDr: showOpeningDr,
          openingCr: showOpeningCr,
          periodDr: r.periodDebit,
          periodCr: r.periodCredit,
          closingDr: showClosingDr,
          closingCr: showClosingCr,
          compClosing: compRow ? compRow.closingNet : null,
        },
      });
    });

    rows.push({
      id: 'tb_total',
      rowType: 'total',
      cells: {
        code: '',
        nameEn: 'TOTAL TRIAL BALANCE (QAR)',
        nameAr: 'إجمالي ميزان المراجعة',
        type: '',
        openingDr: opDr,
        openingCr: opCr,
        periodDr: mvDr,
        periodCr: mvCr,
        closingDr: clDr,
        closingCr: clCr,
        compClosing: null,
      },
    });

    const diff = roundQAR(clDr - clCr);
    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: meta.subtitle,
      periodLabel: scope.periodLabel,
      comparativeLabel: scope.comparativeFy?.code,
      filterSummary,
      columns: [
        { key: 'code', label: 'Code', align: 'left' },
        { key: 'nameEn', label: 'Account Title', align: 'left' },
        { key: 'nameAr', label: 'اسم الحساب', align: 'right', isArabicColumn: true },
        { key: 'openingDr', label: 'Opening Dr', align: 'right', format: 'currency' },
        { key: 'openingCr', label: 'Opening Cr', align: 'right', format: 'currency' },
        { key: 'periodDr', label: 'Period Dr', align: 'right', format: 'currency' },
        { key: 'periodCr', label: 'Period Cr', align: 'right', format: 'currency' },
        { key: 'closingDr', label: 'Closing Dr', align: 'right', format: 'currency' },
        { key: 'closingCr', label: 'Closing Cr', align: 'right', format: 'currency' },
        ...(scope.comparativeFy
          ? [{ key: 'compClosing', label: `${scope.comparativeFy.code} Net`, align: 'right' as const, format: 'currency' as const }]
          : []),
      ],
      rows,
      summaryCards: [
        { label: 'Closing Debit Total', value: `${clDr.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Closing Credit Total', value: `${clCr.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        {
          label: 'Trial Balance Check',
          value: Math.abs(diff) < 0.02 ? 'Balanced (0.00 diff)' : `Variance ${diff.toFixed(2)} QAR`,
          tone: Math.abs(diff) < 0.02 ? 'positive' : 'negative',
        },
      ],
      notes: ['Click any account row to drill down into posted journal vouchers for that account.'],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 2. INCOME STATEMENT (P&L)
  // -------------------------------------------------------------------------
  if (reportId === 'income-statement') {
    const currPnl = computePnlSignedForRows(currSnap.rows);
    const compPnl = compSnap ? computePnlSignedForRows(compSnap.rows) : null;
    const rows: PrintableReportRow[] = [];

    const addSectionAccounts = (
      sectionTitle: string,
      sectionAr: string,
      predicate: (a: AccAccount) => boolean,
      isRevenueSide: boolean
    ) => {
      rows.push({
        id: `sec_${sectionTitle}`,
        rowType: 'section',
        cells: { code: '', lineItem: sectionTitle, lineItemAr: sectionAr, current: null, comparative: null, variance: null, variancePct: null },
      });
      currSnap.rows
        .filter(r => predicate(r.account))
        .forEach(r => {
          const val = isRevenueSide
            ? roundQAR((r.periodCredit || 0) - (r.periodDebit || 0))
            : roundQAR((r.periodDebit || 0) - (r.periodCredit || 0));
          const cRow = compSnap?.byAccountId.get(r.account.id);
          const compVal = cRow
            ? isRevenueSide
              ? roundQAR((cRow.periodCredit || 0) - (cRow.periodDebit || 0))
              : roundQAR((cRow.periodDebit || 0) - (cRow.periodCredit || 0))
            : 0;
          if (Math.abs(val) < 0.005 && Math.abs(compVal) < 0.005) return;
          const variance = roundQAR(val - compVal);
          rows.push({
            id: r.account.id,
            rowType: 'item',
            indent: 1,
            drillAccountId: r.account.id,
            cells: {
              code: r.account.code,
              lineItem: r.account.nameEn,
              lineItemAr: r.account.nameAr || '',
              current: val,
              comparative: compSnap ? compVal : null,
              variance: compSnap ? variance : null,
              variancePct: compSnap ? pctDiff(val, compVal) : null,
            },
          });
        });
    };

    const addSummaryRow = (id: string, en: string, ar: string, val: number, compVal: number | null, rowType: 'subtotal' | 'total') => {
      const variance = compVal !== null ? roundQAR(val - compVal) : null;
      rows.push({
        id,
        rowType,
        cells: {
          code: '',
          lineItem: en,
          lineItemAr: ar,
          current: val,
          comparative: compVal,
          variance,
          variancePct: compVal !== null ? pctDiff(val, compVal) : null,
        },
      });
    };

    addSectionAccounts('Revenue', 'الإيرادات', a => a.type === 'Revenue' || a.statementLine === 'IS-Revenue', true);
    addSummaryRow('sub_rev', 'Total Revenue', 'إجمالي الإيرادات', currPnl.revenue, compPnl ? compPnl.revenue : null, 'subtotal');

    addSectionAccounts('Cost of Sales', 'تكلفة الإيرادات', a => a.type === 'COGS' || a.statementLine === 'IS-CostOfSales', false);
    addSummaryRow('sub_cogs', 'Total Cost of Sales', 'إجمالي تكلفة الإيرادات', currPnl.cogs, compPnl ? compPnl.cogs : null, 'subtotal');
    addSummaryRow('sub_gp', 'Gross Profit', 'مجمل الربح', currPnl.grossProfit, compPnl ? compPnl.grossProfit : null, 'total');

    addSectionAccounts('Operating Expenses', 'المصروفات التشغيلية والإدارية', a => a.type === 'OperatingExpense' && a.statementLine !== 'IS-DepreciationAmortization', false);
    addSummaryRow('sub_opex', 'Total Operating Expenses', 'إجمالي المصروفات التشغيلية', currPnl.opexOnly, compPnl ? compPnl.opexOnly : null, 'subtotal');

    addSectionAccounts('Depreciation & Amortization', 'الإهلاك والإطفاء', a => a.statementLine === 'IS-DepreciationAmortization', false);
    addSummaryRow('sub_depr', 'Total Depreciation & Amortization', 'إجمالي الإهلاك والإطفاء', currPnl.depreciation, compPnl ? compPnl.depreciation : null, 'subtotal');
    addSummaryRow('sub_ebit', 'Operating Profit (EBIT)', 'الربح التشغيلي', currPnl.operatingProfit, compPnl ? compPnl.operatingProfit : null, 'total');

    addSectionAccounts('Finance Costs & Other Income / (Expense)', 'التمويل والإيرادات والأعباء الأخرى', a => a.type === 'FinanceOther' && a.statementLine !== 'IS-IncomeTax', true);
    addSummaryRow('sub_pbt', 'Profit Before Corporate Income Tax', 'الربح قبل ضريبة الدخل', currPnl.profitBeforeTax, compPnl ? compPnl.profitBeforeTax : null, 'subtotal');

    addSectionAccounts('Corporate Income Tax Expense', 'ضريبة الدخل للشركات', a => a.statementLine === 'IS-IncomeTax', false);
    addSummaryRow('tot_net', 'NET PROFIT / (LOSS) FOR THE PERIOD', 'صافي الربح / (الخسارة) للفترة', currPnl.netProfit, compPnl ? compPnl.netProfit : null, 'total');

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: meta.subtitle,
      periodLabel: scope.periodLabel,
      comparativeLabel: scope.comparativeFy?.code,
      filterSummary,
      columns: [
        { key: 'code', label: 'Code', align: 'left' },
        { key: 'lineItem', label: 'Statement Line Item', align: 'left' },
        { key: 'lineItemAr', label: 'البند بالعربية', align: 'right', isArabicColumn: true },
        { key: 'current', label: `${scope.fiscalYear?.code || 'Current'} (QAR)`, align: 'right', format: 'currency' },
        ...(scope.comparativeFy
          ? [
              { key: 'comparative', label: `${scope.comparativeFy.code} (QAR)`, align: 'right' as const, format: 'currency' as const },
              { key: 'variance', label: 'Var (QAR)', align: 'right' as const, format: 'currency' as const },
              { key: 'variancePct', label: 'Var %', align: 'right' as const, format: 'percent' as const },
            ]
          : []),
      ],
      rows,
      summaryCards: [
        { label: 'Total Revenue', value: `${currPnl.revenue.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Gross Profit', value: `${currPnl.grossProfit.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`, tone: currPnl.grossProfit >= 0 ? 'positive' : 'negative' },
        { label: 'Operating Profit', value: `${currPnl.operatingProfit.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Net Profit / (Loss)', value: `${currPnl.netProfit.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`, tone: currPnl.netProfit >= 0 ? 'positive' : 'negative' },
      ],
      notes: ['Prepared under IFRS accrual basis. Year-end closing entries are excluded so P&L performance remains visible across closed fiscal years.'],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 3. STATEMENT OF FINANCIAL POSITION (BALANCE SHEET)
  // -------------------------------------------------------------------------
  if (reportId === 'balance-sheet') {
    const currPnl = computePnlSignedForRows(pnlSnap.rows);
    const compPnl = compPnlSnap ? computePnlSignedForRows(compPnlSnap.rows) : null;
    const isFyClosedAtScope =
      Boolean(scope.fiscalYear?.closingJournalId) &&
      (filter.periodMode === 'FY' || (filter.periodMode === 'THROUGH_PERIOD' && scope.maxPeriodNumber >= 12));
    const isCompClosed = Boolean(scope.comparativeFy?.closingJournalId);

    const rows: PrintableReportRow[] = [];
    const bsValue = (r: AccAccountSnapshotRow, isAsset: boolean) => {
      const debitMinusCredit = roundQAR(r.closingDebit - r.closingCredit);
      return isAsset ? debitMinusCredit : roundQAR(-debitMinusCredit);
    };

    const addBsGroup = (
      titleEn: string,
      titleAr: string,
      predicate: (a: AccAccount) => boolean,
      isAsset: boolean
    ): { currTotal: number; compTotal: number } => {
      rows.push({
        id: `bs_sec_${titleEn}`,
        rowType: 'section',
        cells: { code: '', lineItem: titleEn, lineItemAr: titleAr, current: null, comparative: null, variance: null },
      });
      let currTotal = 0;
      let compTotal = 0;
      currSnap.rows
        .filter(r => predicate(r.account))
        .forEach(r => {
          const val = bsValue(r, isAsset);
          const cRow = compSnap?.byAccountId.get(r.account.id);
          const cVal = cRow ? bsValue(cRow, isAsset) : 0;
          currTotal = roundQAR(currTotal + val);
          compTotal = roundQAR(compTotal + cVal);
          if (Math.abs(val) < 0.005 && Math.abs(cVal) < 0.005) return;
          rows.push({
            id: r.account.id,
            rowType: 'item',
            indent: 1,
            drillAccountId: r.account.id,
            cells: {
              code: r.account.code,
              lineItem: r.account.nameEn,
              lineItemAr: r.account.nameAr || '',
              current: val,
              comparative: compSnap ? cVal : null,
              variance: compSnap ? roundQAR(val - cVal) : null,
            },
          });
        });

      rows.push({
        id: `bs_sub_${titleEn}`,
        rowType: 'subtotal',
        cells: {
          code: '',
          lineItem: `Total ${titleEn}`,
          lineItemAr: `إجمالي ${titleAr}`,
          current: currTotal,
          comparative: compSnap ? compTotal : null,
          variance: compSnap ? roundQAR(currTotal - compTotal) : null,
        },
      });
      return { currTotal, compTotal };
    };

    const isCurrentAsset = (a: AccAccount) =>
      a.type === 'Asset' &&
      (a.statementLine === 'BS-CashAndBank' ||
        a.statementLine === 'BS-TradeAndOtherReceivables' ||
        a.statementLine === 'BS-PrepaymentsAndAdvances' ||
        a.statementLine === 'BS-Inventory');
    const isNonCurrentAsset = (a: AccAccount) => a.type === 'Asset' && !isCurrentAsset(a);

    const isCurrentLiability = (a: AccAccount) =>
      a.type === 'Liability' &&
      (a.statementLine === 'BS-TradeAndOtherPayables' ||
        a.statementLine === 'BS-PayrollAndProvisions' ||
        a.statementLine === 'BS-TaxLiabilities' ||
        a.statementLine === 'BS-BorrowingsAndLeases');
    const isNonCurrentLiability = (a: AccAccount) => a.type === 'Liability' && !isCurrentLiability(a);

    const ca = addBsGroup('Current Assets', 'الأصول المتداولة', isCurrentAsset, true);
    const nca = addBsGroup('Non-Current Assets', 'الأصول غير المتداولة', isNonCurrentAsset, true);
    const totalAssetsCurr = roundQAR(ca.currTotal + nca.currTotal);
    const totalAssetsComp = roundQAR(ca.compTotal + nca.compTotal);
    rows.push({
      id: 'bs_tot_assets',
      rowType: 'total',
      cells: {
        code: '',
        lineItem: 'TOTAL ASSETS',
        lineItemAr: 'إجمالي الأصول',
        current: totalAssetsCurr,
        comparative: compSnap ? totalAssetsComp : null,
        variance: compSnap ? roundQAR(totalAssetsCurr - totalAssetsComp) : null,
      },
    });

    const cl = addBsGroup('Current Liabilities', 'الالتزامات المتداولة', isCurrentLiability, false);
    const ncl = addBsGroup('Non-Current Liabilities', 'الالتزامات غير المتداولة', isNonCurrentLiability, false);
    const eq = addBsGroup('Shareholders Equity', 'حقوق الملكية', a => a.type === 'Equity', false);

    // Unclosed current period profit if Year-End Close has not rolled earnings yet
    const unclosedCurrProfit = isFyClosedAtScope ? 0 : currPnl.netProfit;
    const unclosedCompProfit = compPnl && !isCompClosed ? compPnl.netProfit : 0;
    if (Math.abs(unclosedCurrProfit) >= 0.01 || Math.abs(unclosedCompProfit) >= 0.01) {
      rows.push({
        id: 'bs_unclosed_pnl',
        rowType: 'item',
        indent: 1,
        cells: {
          code: 'P&L',
          lineItem: 'Current Period Net Profit / (Loss) — Unclosed',
          lineItemAr: 'صافي ربح / (خسارة) الفترة الحالية (غير مقفل)',
          current: unclosedCurrProfit,
          comparative: compSnap ? unclosedCompProfit : null,
          variance: compSnap ? roundQAR(unclosedCurrProfit - unclosedCompProfit) : null,
        },
      });
    }

    const totalEquityCurr = roundQAR(eq.currTotal + unclosedCurrProfit);
    const totalEquityComp = roundQAR(eq.compTotal + unclosedCompProfit);
    const totalLiabEqCurr = roundQAR(cl.currTotal + ncl.currTotal + totalEquityCurr);
    const totalLiabEqComp = roundQAR(cl.compTotal + ncl.compTotal + totalEquityComp);

    rows.push({
      id: 'bs_tot_liab_eq',
      rowType: 'total',
      cells: {
        code: '',
        lineItem: 'TOTAL LIABILITIES & EQUITY',
        lineItemAr: 'إجمالي الالتزامات وحقوق الملكية',
        current: totalLiabEqCurr,
        comparative: compSnap ? totalLiabEqComp : null,
        variance: compSnap ? roundQAR(totalLiabEqCurr - totalLiabEqComp) : null,
      },
    });

    const bsDiff = roundQAR(totalAssetsCurr - totalLiabEqCurr);
    const workingCapital = roundQAR(ca.currTotal - cl.currTotal);

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: meta.subtitle,
      periodLabel: scope.periodLabel,
      comparativeLabel: scope.comparativeFy?.code,
      filterSummary,
      columns: [
        { key: 'code', label: 'Code', align: 'left' },
        { key: 'lineItem', label: 'Statement Line Item', align: 'left' },
        { key: 'lineItemAr', label: 'البند بالعربية', align: 'right', isArabicColumn: true },
        { key: 'current', label: `${scope.fiscalYear?.code || 'As Of'} (QAR)`, align: 'right', format: 'currency' },
        ...(scope.comparativeFy
          ? [
              { key: 'comparative', label: `${scope.comparativeFy.code} (QAR)`, align: 'right' as const, format: 'currency' as const },
              { key: 'variance', label: 'Var (QAR)', align: 'right' as const, format: 'currency' as const },
            ]
          : []),
      ],
      rows,
      summaryCards: [
        { label: 'Total Assets', value: `${totalAssetsCurr.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Total Liabilities', value: `${roundQAR(cl.currTotal + ncl.currTotal).toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Total Equity', value: `${totalEquityCurr.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        {
          label: 'Working Capital',
          value: `${workingCapital.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`,
          tone: workingCapital >= 0 ? 'positive' : 'negative',
        },
        {
          label: 'Balance Sheet Check',
          value: Math.abs(bsDiff) < 0.05 ? 'Balanced (A = L + E)' : `Diff ${bsDiff.toFixed(2)} QAR`,
          tone: Math.abs(bsDiff) < 0.05 ? 'positive' : 'negative',
        },
      ],
      notes: ['Classified into Current vs Non-Current per IAS 1. Click any account row to drill down to journal vouchers.'],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 4. CASH FLOW STATEMENT (INDIRECT METHOD, IAS 7)
  // -------------------------------------------------------------------------
  if (reportId === 'cash-flow') {
    const computeCf = (snap: ReturnType<typeof computeAccountSnapshot>) => {
      const pnl = computePnlSignedForRows(snap.rows);
      const sumOpeningMinusClosingAsset = (line: AccAccount['statementLine']) =>
        roundQAR(
          snap.rows
            .filter(r => r.account.statementLine === line && r.account.type === 'Asset')
            .reduce((s, r) => s + ((r.openingDebit - r.openingCredit) - (r.closingDebit - r.closingCredit)), 0)
        );
      const sumClosingMinusOpeningLiabOrEq = (pred: (a: AccAccount) => boolean) =>
        roundQAR(
          snap.rows
            .filter(r => pred(r.account))
            .reduce((s, r) => s + ((r.closingCredit - r.closingDebit) - (r.openingCredit - r.openingDebit)), 0)
        );

      const nonCashDepr = pnl.depreciation;
      const dReceivables = sumOpeningMinusClosingAsset('BS-TradeAndOtherReceivables');
      const dPrepayInv = roundQAR(
        sumOpeningMinusClosingAsset('BS-PrepaymentsAndAdvances') + sumOpeningMinusClosingAsset('BS-Inventory')
      );
      const dPayables = sumClosingMinusOpeningLiabOrEq(
        a =>
          a.type === 'Liability' &&
          (a.statementLine === 'BS-TradeAndOtherPayables' || a.statementLine === 'BS-PayrollAndProvisions')
      );
      const dTaxPayables = sumClosingMinusOpeningLiabOrEq(
        a => a.type === 'Liability' && a.statementLine === 'BS-TaxLiabilities'
      );
      const dNonCurrProvisions = sumClosingMinusOpeningLiabOrEq(
        a => a.type === 'Liability' && a.statementLine === 'BS-NonCurrentProvisionsAndDebt' && a.cashFlowClass === 'Operating'
      );

      // Net Income Tax Paid approx = Income Tax Expense - ΔTaxLiabilities (excluding WHT if pure, kept simple on statementLine)
      const cfoBeforeWc = roundQAR(pnl.profitBeforeTax + nonCashDepr);
      const wcChanges = roundQAR(dReceivables + dPrepayInv + dPayables + dTaxPayables + dNonCurrProvisions);
      const cashGeneratedOps = roundQAR(cfoBeforeWc + wcChanges);
      const taxCashEffect = roundQAR(-pnl.incomeTax);
      const netOperating = roundQAR(cashGeneratedOps + taxCashEffect);

      // Investing: Net outflow on PPE, Intangibles & Other Non-Current Assets (excluding Accum Depr contra accounts)
      const capexGross = roundQAR(
        snap.rows
          .filter(
            r =>
              r.account.type === 'Asset' &&
              r.account.normalBalance === 'Debit' &&
              (r.account.statementLine === 'BS-PropertyPlantEquipment' ||
                r.account.statementLine === 'BS-IntangiblesAndROU' ||
                r.account.statementLine === 'BS-OtherNonCurrentAssets')
          )
          .reduce((s, r) => s + ((r.openingDebit - r.openingCredit) - (r.closingDebit - r.closingCredit)), 0)
      );
      const netInvesting = capexGross;

      // Financing: Debt & Equity movements (excluding Retained Earnings / Current Year Earnings)
      const debtChange = sumClosingMinusOpeningLiabOrEq(
        a =>
          a.type === 'Liability' &&
          (a.statementLine === 'BS-BorrowingsAndLeases' ||
            (a.statementLine === 'BS-NonCurrentProvisionsAndDebt' && a.cashFlowClass === 'Financing'))
      );
      const capitalChange = sumClosingMinusOpeningLiabOrEq(
        a => a.type === 'Equity' && a.statementLine === 'BS-ShareCapitalAndReserves' && a.code !== '3112'
      );
      const netFinancing = roundQAR(debtChange + capitalChange);

      const openingCash = roundQAR(
        snap.rows
          .filter(r => r.account.statementLine === 'BS-CashAndBank')
          .reduce((s, r) => s + (r.openingDebit - r.openingCredit), 0)
      );
      const closingCash = roundQAR(
        snap.rows
          .filter(r => r.account.statementLine === 'BS-CashAndBank')
          .reduce((s, r) => s + (r.closingDebit - r.closingCredit), 0)
      );
      const netChangeComputed = roundQAR(netOperating + netInvesting + netFinancing);
      const actualCashDelta = roundQAR(closingCash - openingCash);
      const reconDiff = roundQAR(actualCashDelta - netChangeComputed);

      return {
        profitBeforeTax: pnl.profitBeforeTax,
        nonCashDepr,
        dReceivables,
        dPrepayInv,
        dPayables,
        dTaxPayables,
        dNonCurrProvisions,
        taxCashEffect,
        netOperating,
        netInvesting,
        debtChange,
        capitalChange,
        netFinancing,
        netChangeComputed,
        openingCash,
        closingCash,
        actualCashDelta,
        reconDiff,
      };
    };

    const curr = computeCf(currSnap);
    const comp = compSnap ? computeCf(compSnap) : null;

    const line = (
      id: string,
      en: string,
      ar: string,
      currVal: number | null,
      compVal: number | null,
      rowType: PrintableReportRow['rowType'] = 'item',
      indent = 0
    ): PrintableReportRow => ({
      id,
      rowType,
      indent,
      cells: { lineItem: en, lineItemAr: ar, current: currVal, comparative: comp ? compVal : null },
    });

    const rows: PrintableReportRow[] = [
      line('cf_s1', 'CASH FLOWS FROM OPERATING ACTIVITIES', 'التدفقات النقدية من الأنشطة التشغيلية', null, null, 'section'),
      line('cf_pbt', 'Profit Before Corporate Income Tax', 'الربح قبل ضريبة الدخل', curr.profitBeforeTax, comp?.profitBeforeTax ?? null, 'item', 1),
      line('cf_da', 'Adjustments for Non-Cash Depreciation & Amortization', 'تعديلات الإهلاك والإطفاء غير النقدي', curr.nonCashDepr, comp?.nonCashDepr ?? null, 'item', 1),
      line('cf_ar', '(Increase) / Decrease in Trade & Other Receivables', 'التغير في الذمم المدينة', curr.dReceivables, comp?.dReceivables ?? null, 'item', 1),
      line('cf_prep', '(Increase) / Decrease in Prepayments & Inventory', 'التغير في المصروفات المدفوعة مقدماً والمخزون', curr.dPrepayInv, comp?.dPrepayInv ?? null, 'item', 1),
      line('cf_ap', 'Increase / (Decrease) in Trade Payables & Payroll Provisions', 'التغير في الذمم الدائنة ومستحقات الرواتب', curr.dPayables, comp?.dPayables ?? null, 'item', 1),
      line('cf_taxp', 'Increase / (Decrease) in Tax Liabilities', 'التغير في الالتزامات الضريبية', curr.dTaxPayables, comp?.dTaxPayables ?? null, 'item', 1),
      line('cf_ncp', 'Increase / (Decrease) in Long-Term EOSB Provisions', 'التغير في مخصص نهاية الخدمة طويل الأجل', curr.dNonCurrProvisions, comp?.dNonCurrProvisions ?? null, 'item', 1),
      line('cf_taxe', 'Income Tax Expense Charge', 'عبء ضريبة الدخل', curr.taxCashEffect, comp?.taxCashEffect ?? null, 'item', 1),
      line('cf_cfo', 'Net Cash from Operating Activities', 'صافي النقد من الأنشطة التشغيلية', curr.netOperating, comp?.netOperating ?? null, 'subtotal'),

      line('cf_s2', 'CASH FLOWS FROM INVESTING ACTIVITIES', 'التدفقات النقدية من الأنشطة الاستثمارية', null, null, 'section'),
      line('cf_inv', 'Additions / Disposals of PPE, Intangibles & Deposits', 'إضافات / استبعادات الأصول الثابتة وغير الملموسة', curr.netInvesting, comp?.netInvesting ?? null, 'item', 1),
      line('cf_cfi', 'Net Cash Used in Investing Activities', 'صافي النقد من الأنشطة الاستثمارية', curr.netInvesting, comp?.netInvesting ?? null, 'subtotal'),

      line('cf_s3', 'CASH FLOWS FROM FINANCING ACTIVITIES', 'التدفقات النقدية من الأنشطة التمويلية', null, null, 'section'),
      line('cf_debt', 'Net Proceeds / (Repayments) of Borrowings & Leases', 'التغير في القروض وعقود الإيجار', curr.debtChange, comp?.debtChange ?? null, 'item', 1),
      line('cf_eq', 'Share Capital & Partners Current Account Movements', 'حركات رأس المال وجاري الشركاء', curr.capitalChange, comp?.capitalChange ?? null, 'item', 1),
      line('cf_cff', 'Net Cash from Financing Activities', 'صافي النقد من الأنشطة التمويلية', curr.netFinancing, comp?.netFinancing ?? null, 'subtotal'),

      line('cf_s4', 'CASH RECONCILIATION', 'مطابقة النقد والأرصدة البنكية', null, null, 'section'),
      line('cf_net', 'Net Increase / (Decrease) in Cash & Cash Equivalents (Computed)', 'صافي التغير في النقد وما في حكمه', curr.netChangeComputed, comp?.netChangeComputed ?? null, 'subtotal'),
      line('cf_unalloc', 'Other Non-Cash / Equity Reserve Movements', 'فروقات تسوية غير نقدية', curr.reconDiff, comp?.reconDiff ?? null, 'item', 1),
      line('cf_open', 'Cash & Bank at Beginning of Period', 'النقد والأرصدة البنكية في بداية الفترة', curr.openingCash, comp?.openingCash ?? null, 'item', 1),
      line('cf_close', 'CASH & BANK AT END OF PERIOD', 'النقد والأرصدة البنكية في نهاية الفترة', curr.closingCash, comp?.closingCash ?? null, 'total'),
    ];

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: meta.subtitle,
      periodLabel: scope.periodLabel,
      comparativeLabel: scope.comparativeFy?.code,
      filterSummary,
      columns: [
        { key: 'lineItem', label: 'Cash Flow Component', align: 'left' },
        { key: 'lineItemAr', label: 'البند بالعربية', align: 'right', isArabicColumn: true },
        { key: 'current', label: `${scope.fiscalYear?.code || 'Current'} (QAR)`, align: 'right', format: 'currency' },
        ...(scope.comparativeFy
          ? [{ key: 'comparative', label: `${scope.comparativeFy.code} (QAR)`, align: 'right' as const, format: 'currency' as const }]
          : []),
      ],
      rows,
      summaryCards: [
        { label: 'Operating Cash Flow', value: `${curr.netOperating.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`, tone: curr.netOperating >= 0 ? 'positive' : 'negative' },
        { label: 'Investing Cash Flow', value: `${curr.netInvesting.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Financing Cash Flow', value: `${curr.netFinancing.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Closing Cash & Bank', value: `${curr.closingCash.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`, tone: 'positive' },
      ],
      notes: ['Prepared under IAS 7 Indirect Method directly from GL acc_balances. Closing Cash ties to BS-CashAndBank accounts (1111–1114).'],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 5. STATEMENT OF CHANGES IN EQUITY
  // -------------------------------------------------------------------------
  if (reportId === 'equity-changes') {
    const currPnl = computePnlSignedForRows(currSnap.rows);
    const equityAccounts = currSnap.rows.filter(r => r.account.type === 'Equity');
    const getCodeRow = (code: string) => equityAccounts.find(r => r.account.code === code);
    const shareCap = getCodeRow('3111');
    const statRes = getCodeRow('3112');
    const retEarn = getCodeRow('3113');
    const partners = getCodeRow('3115');
    const otherEq = equityAccounts.filter(r => !['3111', '3112', '3113', '3114', '3115'].includes(r.account.code));

    const openShare = shareCap ? roundQAR(shareCap.openingCredit - shareCap.openingDebit) : 0;
    const openRes = statRes ? roundQAR(statRes.openingCredit - statRes.openingDebit) : 0;
    const openRet = roundQAR(
      (retEarn ? retEarn.openingCredit - retEarn.openingDebit : 0) +
        (partners ? partners.openingCredit - partners.openingDebit : 0) +
        otherEq.reduce((s, r) => s + (r.openingCredit - r.openingDebit), 0)
    );
    const openTotal = roundQAR(openShare + openRes + openRet);

    const mvShare = shareCap ? roundQAR(shareCap.periodCredit - shareCap.periodDebit) : 0;
    const mvRes = statRes ? roundQAR(statRes.periodCredit - statRes.periodDebit) : 0;
    const mvRetDirect = roundQAR(
      (retEarn ? retEarn.periodCredit - retEarn.periodDebit : 0) +
        (partners ? partners.periodCredit - partners.periodDebit : 0) +
        otherEq.reduce((s, r) => s + (r.periodCredit - r.periodDebit), 0)
    );

    const clShare = roundQAR(openShare + mvShare);
    const clRes = roundQAR(openRes + mvRes);
    const clRet = roundQAR(openRet + mvRetDirect);
    const clProfit = currPnl.netProfit;
    const clTotal = roundQAR(clShare + clRes + clRet + clProfit);

    const rows: PrintableReportRow[] = [
      {
        id: 'eq_open',
        rowType: 'subtotal',
        cells: {
          movement: 'Opening Balance at Start of Period',
          movementAr: 'الرصيد الافتتاحي في بداية الفترة',
          shareCapital: openShare,
          statutoryReserve: openRes,
          retainedAndOther: openRet,
          currentEarnings: 0,
          totalEquity: openTotal,
        },
      },
      {
        id: 'eq_profit',
        rowType: 'item',
        cells: {
          movement: 'Net Profit / (Loss) for the Period',
          movementAr: 'صافي الربح / (الخسارة) للفترة',
          shareCapital: 0,
          statutoryReserve: 0,
          retainedAndOther: 0,
          currentEarnings: clProfit,
          totalEquity: clProfit,
        },
      },
      {
        id: 'eq_cap',
        rowType: 'item',
        cells: {
          movement: 'Capital Injections / Statutory Reserve & Partner Movements',
          movementAr: 'حركات رأس المال والاحتياطي القانوني وجاري الشركاء',
          shareCapital: mvShare,
          statutoryReserve: mvRes,
          retainedAndOther: mvRetDirect,
          currentEarnings: 0,
          totalEquity: roundQAR(mvShare + mvRes + mvRetDirect),
        },
      },
      {
        id: 'eq_close',
        rowType: 'total',
        cells: {
          movement: 'Closing Balance at End of Period',
          movementAr: 'الرصيد الختامي في نهاية الفترة',
          shareCapital: clShare,
          statutoryReserve: clRes,
          retainedAndOther: clRet,
          currentEarnings: clProfit,
          totalEquity: clTotal,
        },
      },
    ];

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: meta.subtitle,
      periodLabel: scope.periodLabel,
      filterSummary,
      columns: [
        { key: 'movement', label: 'Equity Movement', align: 'left' },
        { key: 'movementAr', label: 'البيان', align: 'right', isArabicColumn: true },
        { key: 'shareCapital', label: 'Share Capital', align: 'right', format: 'currency' },
        { key: 'statutoryReserve', label: 'Statutory Reserve', align: 'right', format: 'currency' },
        { key: 'retainedAndOther', label: 'Retained & Partner A/C', align: 'right', format: 'currency' },
        { key: 'currentEarnings', label: 'Current Period Profit', align: 'right', format: 'currency' },
        { key: 'totalEquity', label: 'Total Equity (QAR)', align: 'right', format: 'currency' },
      ],
      rows,
      summaryCards: [
        { label: 'Opening Equity', value: `${openTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Period Net Profit', value: `${clProfit.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`, tone: clProfit >= 0 ? 'positive' : 'negative' },
        { label: 'Closing Total Equity', value: `${clTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`, tone: 'positive' },
      ],
      notes: [`Qatar Commercial Companies Law requires ${data.settings.statutoryReserve.legalReservePct}% transfer of net profits to Statutory Reserve until it reaches ${data.settings.statutoryReserve.legalReserveCapPct}% of Share Capital.`],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 6. NOTES TEMPLATE (IFRS)
  // -------------------------------------------------------------------------
  if (reportId === 'ifrs-notes') {
    const compName = data.company.name || 'Entity Name (Configure in Settings)';
    const ppeCost = roundQAR(
      currSnap.rows
        .filter(r => r.account.statementLine === 'BS-PropertyPlantEquipment' && r.account.normalBalance === 'Debit')
        .reduce((s, r) => s + (r.closingDebit - r.closingCredit), 0)
    );
    const ppeAccum = roundQAR(
      currSnap.rows
        .filter(r => r.account.statementLine === 'BS-PropertyPlantEquipment' && r.account.normalBalance === 'Credit')
        .reduce((s, r) => s + (r.closingCredit - r.closingDebit), 0)
    );
    const arGross = roundQAR(
      currSnap.rows
        .filter(r => r.account.statementLine === 'BS-TradeAndOtherReceivables' && r.account.normalBalance === 'Debit')
        .reduce((s, r) => s + (r.closingDebit - r.closingCredit), 0)
    );
    const eclBal = roundQAR(
      currSnap.rows
        .filter(r => r.account.id === (data.settings.defaultMappings.eclAllowanceAccountId || 'acc_1124'))
        .reduce((s, r) => s + (r.closingCredit - r.closingDebit), 0)
    );
    const eosbGl = roundQAR(
      currSnap.rows
        .filter(r => r.account.id === (data.settings.defaultMappings.eosbProvisionAccountId || 'acc_2211'))
        .reduce((s, r) => s + (r.closingCredit - r.closingDebit), 0)
    );
    const openPos = computeOpenPoCommitments({
      purchaseOrders: data.purchaseOrders,
      apBills: data.apBills,
      fiscalYear: scope.fiscalYear,
    });
    const openPoTotal = roundQAR(openPos.reduce((s, p) => s + p.openCommitmentQAR, 0));

    const rows: PrintableReportRow[] = [
      { id: 'n1', rowType: 'section', cells: { noteNo: 'Note 1', title: 'Corporate Information & Legal Status', titleAr: 'معلومات الشركة والكيان القانوني', amount: null } },
      { id: 'n1a', rowType: 'note', cells: { noteNo: '1.1', title: `Legal Name: ${compName} | CR No: ${data.company.crNumber || '—'} | Tax Card: ${data.company.taxNumber || '—'} | Jurisdiction: ${data.company.country || 'State of Qatar'}`, titleAr: data.company.nameArabic || '', amount: null } },
      { id: 'n2', rowType: 'section', cells: { noteNo: 'Note 2', title: 'Basis of Preparation & Functional Currency', titleAr: 'أسس الإعداد والعملة الوظيفية', amount: null } },
      { id: 'n2a', rowType: 'note', cells: { noteNo: '2.1', title: `Prepared in accordance with International Financial Reporting Standards (IFRS). Presentation & functional currency: Qatari Riyal (QAR). Fiscal year starts month ${data.settings.fiscalYearStartMonth}.`, titleAr: 'تم الإعداد وفقاً للمعايير الدولية للتقارير المالية بالريال القطري', amount: null } },
      { id: 'n3', rowType: 'section', cells: { noteNo: 'Note 3', title: 'Property, Plant & Equipment (IAS 16)', titleAr: 'الممتلكات والمنشآت والمعدات', amount: null } },
      { id: 'n3a', rowType: 'item', cells: { noteNo: '3.1', title: 'Gross Carrying Cost (incl. CWIP)', titleAr: 'التكلفة الإجمالية للأصول الثابتة', amount: ppeCost } },
      { id: 'n3b', rowType: 'item', cells: { noteNo: '3.2', title: 'Accumulated Depreciation', titleAr: 'مجمع الإهلاك المتراكم', amount: -ppeAccum } },
      { id: 'n3c', rowType: 'subtotal', cells: { noteNo: '3.3', title: 'Net Carrying Amount (NBV)', titleAr: 'صافي القيمة الدفترية', amount: roundQAR(ppeCost - ppeAccum) } },
      { id: 'n4', rowType: 'section', cells: { noteNo: 'Note 4', title: 'Trade Receivables & IFRS 9 Expected Credit Losses', titleAr: 'الذمم المدينة ومخصص الخسائر الائتمانية', amount: null } },
      { id: 'n4a', rowType: 'item', cells: { noteNo: '4.1', title: 'Gross Trade, Retention & PDC Receivables', titleAr: 'إجمالي الذمم المدينة والمحتجزات والشيكات', amount: arGross } },
      { id: 'n4b', rowType: 'item', cells: { noteNo: '4.2', title: 'Less: Allowance for Expected Credit Losses (IFRS 9)', titleAr: 'ينزل: مخصص خسائر الائتمان المتوقعة', amount: -eclBal } },
      { id: 'n4c', rowType: 'subtotal', cells: { noteNo: '4.3', title: 'Net Trade & Other Receivables', titleAr: 'صافي الذمم المدينة', amount: roundQAR(arGross - eclBal) } },
      { id: 'n5', rowType: 'section', cells: { noteNo: 'Note 5', title: 'Employee End-of-Service Benefits (Qatar Labour Law No. 14 / 2004)', titleAr: 'مخصص مكافأة نهاية الخدمة', amount: null } },
      { id: 'n5a', rowType: 'item', cells: { noteNo: '5.1', title: 'GL Carrying Provision (Article 54 Gratuity Liability)', titleAr: 'رصيد مخصص نهاية الخدمة في الدفاتر', amount: eosbGl } },
      { id: 'n6', rowType: 'section', cells: { noteNo: 'Note 6', title: 'Income Tax & Statutory Compliance (Qatar Law No. 24 / 2018)', titleAr: 'ضريبة الدخل والامتثال القانوني', amount: null } },
      { id: 'n6a', rowType: 'note', cells: { noteNo: '6.1', title: `CIT Rate: ${data.settings.taxSettings.corporateIncomeTaxRatePct}% on Foreign Ownership (${data.settings.taxSettings.foreignOwnershipPct ?? 100}%). VAT Status: ${data.settings.taxSettings.vatEnabled ? 'Active' : 'Not Enacted (Off)'}.`, titleAr: 'نسبة ضريبة الدخل والوضع الضريبي', amount: null } },
      { id: 'n7', rowType: 'section', cells: { noteNo: 'Note 7', title: 'Capital & Purchase Commitments', titleAr: 'الالتزامات التعاقدية وأوامر الشراء المفتوحة', amount: null } },
      { id: 'n7a', rowType: 'item', cells: { noteNo: '7.1', title: `Open Purchase Order Commitments (${openPos.length} approved/issued POs unbilled)`, titleAr: 'قيمة أوامر الشراء المفتوحة غير المفوترة', amount: openPoTotal } },
    ];

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: meta.subtitle,
      periodLabel: scope.periodLabel,
      filterSummary,
      columns: [
        { key: 'noteNo', label: 'Note', align: 'left' },
        { key: 'title', label: 'Disclosure / Schedule Line', align: 'left' },
        { key: 'titleAr', label: 'الإيضاح بالعربية', align: 'right', isArabicColumn: true },
        { key: 'amount', label: 'Amount (QAR)', align: 'right', format: 'currency' },
      ],
      rows,
      notes: ['All notes pull live figures from CompanyProfile, Accounting Settings, General Ledger acc_balances, and approved POs.'],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 7. GENERAL LEDGER (SUMMARY + ACCOUNT DRILL-DOWN)
  // -------------------------------------------------------------------------
  if (reportId === 'general-ledger') {
    const selectedAcc = options?.selectedLedgerAccountId
      ? data.accounts.find(a => a.id === options.selectedLedgerAccountId) || null
      : null;

    if (selectedAcc) {
      const ledger = computeAccountLedger({
        account: selectedAcc,
        fiscalYear: scope.fiscalYear,
        fiscalYears: data.fiscalYears,
        periods: data.periods,
        balances: data.balances,
        journals: data.journals,
        startDate: scope.fromDate,
        endDate: scope.toDate,
        costCentreFilter: filter.costCentre,
      });

      const rows: PrintableReportRow[] = [
        {
          id: 'gl_open',
          rowType: 'subtotal',
          cells: {
            date: formatDDMMYYYY(scope.fromDate),
            docNo: 'OPENING',
            narration: `Opening Balance — ${selectedAcc.code} ${selectedAcc.nameEn}`,
            costCentre: filter.costCentre || 'All',
            debit: ledger.openingDebit,
            credit: ledger.openingCredit,
            runningBalance: ledger.openingBalance,
          },
        },
        ...ledger.rows.map(lr => ({
          id: lr.id,
          rowType: 'item' as const,
          drillJournalId: lr.journalId,
          cells: {
            date: formatDDMMYYYY(lr.journalDate),
            docNo: lr.docNo,
            narration: lr.lineDescription || lr.narration,
            costCentre: lr.costCentre || '—',
            debit: lr.debitQAR,
            credit: lr.creditQAR,
            runningBalance: lr.runningBalance,
          },
        })),
        {
          id: 'gl_close',
          rowType: 'total',
          cells: {
            date: formatDDMMYYYY(scope.toDate),
            docNo: 'CLOSING',
            narration: `Closing Balance (${selectedAcc.normalBalance})`,
            costCentre: '',
            debit: ledger.closingDebit,
            credit: ledger.closingCredit,
            runningBalance: ledger.closingBalance,
          },
        },
      ];

      return {
        reportId,
        titleEn: `General Ledger — ${selectedAcc.code} ${selectedAcc.nameEn}`,
        titleAr: `${meta.titleAr} — ${selectedAcc.nameAr || ''}`,
        subtitle: `Running balance statement (${selectedAcc.normalBalance} normal balance) — click any voucher row to inspect`,
        periodLabel: scope.periodLabel,
        filterSummary,
        columns: [
          { key: 'date', label: 'Date', align: 'left' },
          { key: 'docNo', label: 'Voucher No', align: 'left' },
          { key: 'narration', label: 'Description / Narration', align: 'left' },
          { key: 'costCentre', label: 'Cost Centre', align: 'left' },
          { key: 'debit', label: 'Debit (QAR)', align: 'right', format: 'currency' },
          { key: 'credit', label: 'Credit (QAR)', align: 'right', format: 'currency' },
          { key: 'runningBalance', label: 'Running Balance', align: 'right', format: 'currency' },
        ],
        rows,
        summaryCards: [
          { label: 'Opening Balance', value: `${ledger.openingBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
          { label: 'Period Debits', value: `${ledger.periodDebit.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
          { label: 'Period Credits', value: `${ledger.periodCredit.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
          { label: 'Closing Balance', value: `${ledger.closingBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`, tone: 'positive' },
        ],
        generatedAtISO: nowISO,
      };
    }

    const rows: PrintableReportRow[] = currSnap.rows
      .filter(r => Math.abs(r.openingDebit) >= 0.01 || Math.abs(r.openingCredit) >= 0.01 || Math.abs(r.periodDebit) >= 0.01 || Math.abs(r.periodCredit) >= 0.01)
      .map(r => ({
        id: r.account.id,
        rowType: 'item',
        drillAccountId: r.account.id,
        cells: {
          code: r.account.code,
          nameEn: r.account.nameEn,
          nameAr: r.account.nameAr || '',
          openingNet: r.openingNet,
          periodDr: r.periodDebit,
          periodCr: r.periodCredit,
          closingNet: r.closingNet,
          txCount: r.txCount,
        },
      }));

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: meta.subtitle,
      periodLabel: scope.periodLabel,
      filterSummary,
      columns: [
        { key: 'code', label: 'Code', align: 'left' },
        { key: 'nameEn', label: 'Account', align: 'left' },
        { key: 'nameAr', label: 'الحساب', align: 'right', isArabicColumn: true },
        { key: 'openingNet', label: 'Opening Net', align: 'right', format: 'currency' },
        { key: 'periodDr', label: 'Period Dr', align: 'right', format: 'currency' },
        { key: 'periodCr', label: 'Period Cr', align: 'right', format: 'currency' },
        { key: 'closingNet', label: 'Closing Net', align: 'right', format: 'currency' },
        { key: 'txCount', label: 'Postings', align: 'right', format: 'number' },
      ],
      rows,
      notes: ['Select a specific account above or click any row to inspect individual GL transactions.'],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 8. DAY BOOK & 9. JOURNAL REGISTER
  // -------------------------------------------------------------------------
  if (reportId === 'day-book' || reportId === 'journal-register') {
    const ccFilter = norm(filter.costCentre);
    const prjFilter = norm(filter.project);
    const deptFilter = norm(filter.department);

    const matchingJvs = data.journals
      .filter(j => {
        if (reportId === 'day-book' && j.status !== 'Posted' && j.status !== 'Reversed') return false;
        if (filter.periodMode !== 'DATE_RANGE' && scope.fiscalYear && j.fiscalYearId !== scope.fiscalYear.id) return false;
        if (j.journalDate < scope.fromDate || j.journalDate > scope.toDate) return false;
        if (ccFilter || prjFilter || deptFilter) {
          return j.lines.some(l => {
            if (ccFilter && norm(l.costCentre) !== ccFilter && norm(l.department) !== ccFilter) return false;
            if (prjFilter && norm(l.project) !== prjFilter) return false;
            if (deptFilter && norm(l.department) !== deptFilter && norm(l.costCentre) !== deptFilter) return false;
            return true;
          });
        }
        return true;
      })
      .sort((a, b) =>
        reportId === 'day-book'
          ? a.journalDate.localeCompare(b.journalDate) || a.docNo.localeCompare(b.docNo)
          : b.journalDate.localeCompare(a.journalDate) || b.docNo.localeCompare(a.docNo)
      );

    let totalDr = 0;
    let totalCr = 0;
    const rows: PrintableReportRow[] = matchingJvs.map(j => {
      totalDr = roundQAR(totalDr + (j.totalDebitQAR || 0));
      totalCr = roundQAR(totalCr + (j.totalCreditQAR || 0));
      const accountsLabel = Array.from(new Set(j.lines.map(l => `${l.accountCode} ${l.accountNameEn}`))).slice(0, 3).join(', ');
      return {
        id: j.id,
        rowType: 'item',
        drillJournalId: j.id,
        cells: {
          date: formatDDMMYYYY(j.journalDate),
          docNo: j.docNo,
          type: reportId === 'day-book' ? j.docType : `${j.docType} / ${j.journalType}`,
          status: j.status,
          accounts: accountsLabel,
          narration: j.narration,
          makerChecker: `${j.makerName}${j.checkerName ? ` / ${j.checkerName}` : ''}`,
          debit: j.totalDebitQAR,
          credit: j.totalCreditQAR,
        },
      };
    });

    rows.push({
      id: `${reportId}_tot`,
      rowType: 'total',
      cells: {
        date: '',
        docNo: `${matchingJvs.length} Vouchers`,
        type: '',
        status: '',
        accounts: '',
        narration: reportId === 'day-book' ? 'TOTAL DAY BOOK' : 'TOTAL JOURNAL REGISTER',
        makerChecker: '',
        debit: totalDr,
        credit: totalCr,
      },
    });

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: meta.subtitle,
      periodLabel: scope.periodLabel,
      filterSummary,
      columns: [
        { key: 'date', label: 'Date', align: 'left' },
        { key: 'docNo', label: 'Doc No', align: 'left' },
        { key: 'type', label: 'Type', align: 'left' },
        ...(reportId === 'journal-register' ? [{ key: 'status', label: 'Status', align: 'left' as const }] : []),
        { key: 'accounts', label: 'Accounts Touched', align: 'left' },
        { key: 'narration', label: 'Narration', align: 'left' },
        ...(reportId === 'journal-register' ? [{ key: 'makerChecker', label: 'Maker / Checker', align: 'left' as const }] : []),
        { key: 'debit', label: 'Debit (QAR)', align: 'right', format: 'currency' },
        { key: 'credit', label: 'Credit (QAR)', align: 'right', format: 'currency' },
      ],
      rows,
      summaryCards: [
        { label: 'Voucher Count', value: `${matchingJvs.length}` },
        { label: 'Total Debits', value: `${totalDr.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Total Credits', value: `${totalCr.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
      ],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 10. AR AGEING REPORT
  // -------------------------------------------------------------------------
  if (reportId === 'ar-ageing') {
    const ar = computeArAgeing({
      customers: data.customers,
      invoices: data.arInvoices,
      receipts: data.arReceipts,
      asOfDate: scope.toDate,
    });
    const activeRows = ar.rows.filter(
      r => Math.abs(r.totalReceivable) >= 0.01 || Math.abs(r.retentionBalance) >= 0.01 || Math.abs(r.unallocatedAdvances) >= 0.01
    );

    const rows: PrintableReportRow[] = [
      ...activeRows.map(r => ({
        id: r.customer.id,
        rowType: 'item' as const,
        cells: {
          code: r.customer.code,
          customer: r.customer.nameEn,
          customerAr: r.customer.nameAr || '',
          current: r.current,
          d1_30: r.d1_30,
          d31_60: r.d31_60,
          d61_90: r.d61_90,
          d91_120: r.d91_120,
          over120: r.over120,
          totalReceivable: r.totalReceivable,
          retention: r.retentionBalance,
          advances: r.unallocatedAdvances,
          netExposure: r.netExposure,
        },
      })),
      {
        id: 'ar_tot',
        rowType: 'total',
        cells: {
          code: '',
          customer: 'TOTAL RECEIVABLES',
          customerAr: 'إجمالي الذمم المدينة',
          current: ar.totals.current,
          d1_30: ar.totals.d1_30,
          d31_60: ar.totals.d31_60,
          d61_90: ar.totals.d61_90,
          d91_120: ar.totals.d91_120,
          over120: ar.totals.over120,
          totalReceivable: ar.totals.totalReceivable,
          retention: ar.totals.retentionBalance,
          advances: ar.totals.unallocatedAdvances,
          netExposure: ar.totals.netExposure,
        },
      },
    ];

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: `${meta.subtitle} (As of ${formatDDMMYYYY(scope.toDate)})`,
      periodLabel: scope.periodLabel,
      filterSummary,
      columns: [
        { key: 'code', label: 'Code', align: 'left' },
        { key: 'customer', label: 'Customer', align: 'left' },
        { key: 'customerAr', label: 'العميل', align: 'right', isArabicColumn: true },
        { key: 'current', label: 'Current', align: 'right', format: 'currency' },
        { key: 'd1_30', label: '1–30d', align: 'right', format: 'currency' },
        { key: 'd31_60', label: '31–60d', align: 'right', format: 'currency' },
        { key: 'd61_90', label: '61–90d', align: 'right', format: 'currency' },
        { key: 'd91_120', label: '91–120d', align: 'right', format: 'currency' },
        { key: 'over120', label: '120+d', align: 'right', format: 'currency' },
        { key: 'totalReceivable', label: 'Total AR', align: 'right', format: 'currency' },
        { key: 'retention', label: 'Retention', align: 'right', format: 'currency' },
        { key: 'netExposure', label: 'Net Exposure', align: 'right', format: 'currency' },
      ],
      rows,
      summaryCards: [
        { label: 'Total Open AR', value: `${ar.totals.totalReceivable.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Overdue > 90 Days', value: `${roundQAR(ar.totals.d91_120 + ar.totals.over120).toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`, tone: ar.totals.d91_120 + ar.totals.over120 > 0 ? 'warning' : 'positive' },
        { label: 'Retention Held', value: `${ar.totals.retentionBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Net AR Exposure', value: `${ar.totals.netExposure.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
      ],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 11. AP AGEING REPORT
  // -------------------------------------------------------------------------
  if (reportId === 'ap-ageing') {
    const ap = computeApAgeing({
      vendors: data.vendors,
      profiles: data.vendorProfiles,
      bills: data.apBills,
      payments: data.apPayments,
      asOfDate: scope.toDate,
    });
    const activeRows = ap.rows.filter(
      r => Math.abs(r.totalPayable) >= 0.01 || Math.abs(r.retentionBalance) >= 0.01 || Math.abs(r.unallocatedAdvances) >= 0.01
    );

    const rows: PrintableReportRow[] = [
      ...activeRows.map(r => ({
        id: r.vendor.id,
        rowType: 'item' as const,
        cells: {
          supplier: r.vendor.name,
          current: r.current,
          d1_30: r.d1_30,
          d31_60: r.d31_60,
          d61_90: r.d61_90,
          d91_120: r.d91_120,
          over120: r.over120,
          totalPayable: r.totalPayable,
          retention: r.retentionBalance,
          advances: r.unallocatedAdvances,
          netPayable: r.netPayable,
        },
      })),
      {
        id: 'ap_tot',
        rowType: 'total',
        cells: {
          supplier: 'TOTAL PAYABLES',
          current: ap.totals.current,
          d1_30: ap.totals.d1_30,
          d31_60: ap.totals.d31_60,
          d61_90: ap.totals.d61_90,
          d91_120: ap.totals.d91_120,
          over120: ap.totals.over120,
          totalPayable: ap.totals.totalPayable,
          retention: ap.totals.retentionBalance,
          advances: ap.totals.unallocatedAdvances,
          netPayable: ap.totals.netPayable,
        },
      },
    ];

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: `${meta.subtitle} (As of ${formatDDMMYYYY(scope.toDate)})`,
      periodLabel: scope.periodLabel,
      filterSummary,
      columns: [
        { key: 'supplier', label: 'Supplier / Vendor', align: 'left' },
        { key: 'current', label: 'Current', align: 'right', format: 'currency' },
        { key: 'd1_30', label: '1–30d', align: 'right', format: 'currency' },
        { key: 'd31_60', label: '31–60d', align: 'right', format: 'currency' },
        { key: 'd61_90', label: '61–90d', align: 'right', format: 'currency' },
        { key: 'd91_120', label: '91–120d', align: 'right', format: 'currency' },
        { key: 'over120', label: '120+d', align: 'right', format: 'currency' },
        { key: 'totalPayable', label: 'Total AP', align: 'right', format: 'currency' },
        { key: 'retention', label: 'Retention', align: 'right', format: 'currency' },
        { key: 'netPayable', label: 'Net Payable', align: 'right', format: 'currency' },
      ],
      rows,
      summaryCards: [
        { label: 'Total Open AP', value: `${ap.totals.totalPayable.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Overdue > 90 Days', value: `${roundQAR(ap.totals.d91_120 + ap.totals.over120).toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Retention Payable', value: `${ap.totals.retentionBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Net Payable', value: `${ap.totals.netPayable.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
      ],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 12. BANK RECONCILIATION SUMMARY
  // -------------------------------------------------------------------------
  if (reportId === 'bank-reconciliation') {
    let totGl = 0;
    let totStmt = 0;
    let totUnmatched = 0;
    const rows: PrintableReportRow[] = data.bankAccounts.map(ba => {
      const glBal = computeGlBookBalance({
        glAccountId: ba.glAccountId,
        accounts: data.accounts,
        balances: data.balances,
        journals: data.journals,
        asOfDate: scope.toDate,
      });
      const stmts = data.bankStatements
        .filter(s => s.bankAccountId === ba.id && s.toDate <= scope.toDate)
        .sort((a, b) => b.toDate.localeCompare(a.toDate));
      const latest = stmts[0] || null;
      const lines = data.bankStatementLines.filter(l => l.bankAccountId === ba.id);
      const unmatched = lines.filter(l => l.matchStatus === 'Unmatched');
      const unmatchedNet = roundQAR(unmatched.reduce((s, l) => s + l.signedAmountQAR, 0));
      const stmtClosing = latest ? roundQAR(latest.closingBalanceQAR) : 0;
      const variance = latest ? roundQAR(stmtClosing - glBal) : 0;

      totGl = roundQAR(totGl + glBal);
      totStmt = roundQAR(totStmt + stmtClosing);
      totUnmatched += unmatched.length;

      return {
        id: ba.id,
        rowType: 'item',
        drillAccountId: ba.glAccountId,
        cells: {
          code: ba.code,
          accountName: `${ba.accountName} (${ba.bankName})`,
          glAccount: `${ba.glAccountCode} — ${ba.glAccountNameEn}`,
          lastStmtDate: latest ? formatDDMMYYYY(latest.toDate) : 'No Statement',
          stmtBalance: latest ? stmtClosing : null,
          glBalance: glBal,
          unmatchedCount: unmatched.length,
          unmatchedNet,
          variance: latest ? variance : null,
        },
      };
    });

    rows.push({
      id: 'bk_tot',
      rowType: 'total',
      cells: {
        code: '',
        accountName: 'TOTAL BANK & CASH ACCOUNTS',
        glAccount: '',
        lastStmtDate: '',
        stmtBalance: totStmt,
        glBalance: totGl,
        unmatchedCount: totUnmatched,
        unmatchedNet: null,
        variance: roundQAR(totStmt - totGl),
      },
    });

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: meta.subtitle,
      periodLabel: scope.periodLabel,
      filterSummary,
      columns: [
        { key: 'code', label: 'Code', align: 'left' },
        { key: 'accountName', label: 'Bank / Cash Account', align: 'left' },
        { key: 'glAccount', label: 'Linked GL', align: 'left' },
        { key: 'lastStmtDate', label: 'Latest Stmt Date', align: 'left' },
        { key: 'stmtBalance', label: 'Bank Stmt Bal', align: 'right', format: 'currency' },
        { key: 'glBalance', label: 'GL Book Bal', align: 'right', format: 'currency' },
        { key: 'unmatchedCount', label: 'Unmatched Lines', align: 'right', format: 'number' },
        { key: 'variance', label: 'Stmt vs GL Diff', align: 'right', format: 'currency' },
      ],
      rows,
      summaryCards: [
        { label: 'Total GL Bank & Cash', value: `${totGl.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Total Latest Statement', value: `${totStmt.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Unmatched Stmt Lines', value: `${totUnmatched}`, tone: totUnmatched > 0 ? 'warning' : 'positive' },
      ],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 13. CHEQUE REGISTER
  // -------------------------------------------------------------------------
  if (reportId === 'cheque-register') {
    const today = getQatarTodayISO();
    const combined: PrintableReportRow[] = [];
    let totalAmount = 0;

    data.cheques.forEach(c => {
      totalAmount = roundQAR(totalAmount + (c.amountQAR || 0));
      combined.push({
        id: c.id,
        rowType: 'item',
        drillJournalId: c.clearJournalId || c.creationJournalId,
        cells: {
          chequeNo: c.chequeNo,
          direction: `${c.direction}${c.isPdc ? ' (PDC)' : ''}`,
          issueDate: formatDDMMYYYY(c.issueDate),
          maturityDate: formatDDMMYYYY(c.chequeDate),
          party: c.partyName,
          bank: c.bankName,
          status: c.status,
          amount: c.amountQAR,
        },
      });
    });

    data.arReceipts
      .filter(r => r.status === 'Posted' && (r.paymentMethod === 'PDC' || r.paymentMethod === 'Cheque'))
      .forEach(r => {
        totalAmount = roundQAR(totalAmount + (r.amountQAR || 0));
        combined.push({
          id: `ar_${r.id}`,
          rowType: 'item',
          drillJournalId: r.pdcClearJournalId || r.journalId,
          cells: {
            chequeNo: r.chequeNo || r.docNo,
            direction: `AR Receipt (${r.paymentMethod})`,
            issueDate: formatDDMMYYYY(r.receiptDate),
            maturityDate: formatDDMMYYYY(r.chequeDate || r.receiptDate),
            party: r.customerNameEn,
            bank: r.bankName || r.depositAccountLabel,
            status: r.paymentMethod === 'PDC' ? `PDC: ${r.pdcStatus}` : 'Posted',
            amount: r.amountQAR,
          },
        });
      });

    combined.push({
      id: 'chq_tot',
      rowType: 'total',
      cells: {
        chequeNo: `${combined.length} Items`,
        direction: '',
        issueDate: '',
        maturityDate: '',
        party: 'TOTAL CHEQUE REGISTER',
        bank: '',
        status: '',
        amount: totalAmount,
      },
    });

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: `${meta.subtitle} (As of ${formatDDMMYYYY(today)})`,
      periodLabel: scope.periodLabel,
      filterSummary,
      columns: [
        { key: 'chequeNo', label: 'Cheque No', align: 'left' },
        { key: 'direction', label: 'Direction / Type', align: 'left' },
        { key: 'issueDate', label: 'Issue / Recd', align: 'left' },
        { key: 'maturityDate', label: 'Maturity Date', align: 'left' },
        { key: 'party', label: 'Party / Counterparty', align: 'left' },
        { key: 'bank', label: 'Bank', align: 'left' },
        { key: 'status', label: 'Status', align: 'left' },
        { key: 'amount', label: 'Amount (QAR)', align: 'right', format: 'currency' },
      ],
      rows: combined,
      summaryCards: [
        { label: 'Total Registered Instruments', value: `${combined.length - 1}` },
        { label: 'Aggregate Cheque Value', value: `${totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
      ],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 14. FIXED-ASSET REGISTER & DEPRECIATION
  // -------------------------------------------------------------------------
  if (reportId === 'fixed-assets') {
    const overlayMap = new Map(data.assetOverlays.map(o => [o.assetId, o]));
    const catMap = new Map(data.assetCategoryMappings.map(m => [m.category.toLowerCase(), m]));
    let totCost = 0;
    let totAccum = 0;
    let totNbv = 0;
    let totTaxAccum = 0;

    const rows: PrintableReportRow[] = data.assets.map(asset => {
      const ov = overlayMap.get(asset.id);
      const map = catMap.get((asset.category || '').toLowerCase()) || buildDefaultCategoryMapping(asset.category || 'Office Equipment');
      const cost = roundQAR(Number(asset.valueQAR ?? asset.value ?? 0));
      const accum = ov ? getTotalOverlayAccumDepr(ov) : 0;
      const nbv = roundQAR(Math.max(0, cost - accum));
      const taxAccum = ov ? roundQAR(ov.postedTaxAccumDeprQAR || 0) : 0;

      totCost = roundQAR(totCost + cost);
      totAccum = roundQAR(totAccum + accum);
      totNbv = roundQAR(totNbv + nbv);
      totTaxAccum = roundQAR(totTaxAccum + taxAccum);

      return {
        id: asset.id,
        rowType: 'item',
        drillAccountId: ov?.costAccountId || map.costAccountId,
        cells: {
          assetCode: asset.assetCode || asset.id,
          name: asset.name,
          category: asset.category,
          method: ov?.method || map.defaultMethod,
          cost,
          accumDepr: accum,
          nbv,
          taxAccumDepr: taxAccum,
          status: ov?.disposalPosted ? 'Disposed (GL)' : ov?.capitalised ? 'Capitalised' : 'HR Tracked Only',
        },
      };
    });

    rows.push({
      id: 'fa_tot',
      rowType: 'total',
      cells: {
        assetCode: `${data.assets.length} Assets`,
        name: 'TOTAL FIXED ASSET REGISTER',
        category: '',
        method: '',
        cost: totCost,
        accumDepr: totAccum,
        nbv: totNbv,
        taxAccumDepr: totTaxAccum,
        status: '',
      },
    });

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: meta.subtitle,
      periodLabel: scope.periodLabel,
      filterSummary,
      columns: [
        { key: 'assetCode', label: 'Asset Code', align: 'left' },
        { key: 'name', label: 'Asset Description', align: 'left' },
        { key: 'category', label: 'Category', align: 'left' },
        { key: 'method', label: 'Method', align: 'left' },
        { key: 'cost', label: 'Gross Cost (QAR)', align: 'right', format: 'currency' },
        { key: 'accumDepr', label: 'Accum Depr (QAR)', align: 'right', format: 'currency' },
        { key: 'nbv', label: 'Net Book Value', align: 'right', format: 'currency' },
        { key: 'taxAccumDepr', label: 'Tax Accum Depr', align: 'right', format: 'currency' },
        { key: 'status', label: 'GL Status', align: 'left' },
      ],
      rows,
      summaryCards: [
        { label: 'Gross Cost', value: `${totCost.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Accumulated Depr.', value: `${totAccum.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Net Book Value (NBV)', value: `${totNbv.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`, tone: 'positive' },
        { label: 'Depr. Runs Recorded', value: `${data.depreciationRuns.length}` },
      ],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 15. TAX COMPUTATION (CIT)
  // -------------------------------------------------------------------------
  if (reportId === 'tax-computation') {
    const saved = scope.fiscalYear
      ? data.taxComputations.find(c => c.fiscalYearId === scope.fiscalYear!.id) || null
      : data.taxComputations[0] || null;
    const pnl = computePnlSignedForRows(pnlSnap.rows);

    const accProfit = saved ? saved.accountingProfitQAR : pnl.profitBeforeTax;
    const nonDed = saved ? saved.nonDeductibleTotalQAR : 0;
    const exemptInc = saved ? saved.exemptIncomeTotalQAR : 0;
    const depDiff = saved ? saved.depreciationDiffQAR : 0;
    const adjProfit = saved ? saved.adjustedProfitBeforeLossQAR : accProfit;
    const lcfUsed = saved ? saved.lossCarryForwardUtilisedQAR : 0;
    const netTaxable = saved ? saved.netTaxableIncomeQAR : Math.max(0, adjProfit);
    const qatariPct = saved ? saved.qatariGccOwnershipPct : (data.settings.taxSettings.qatariGccOwnershipPct ?? 0);
    const foreignPct = saved ? saved.foreignOwnershipPct : roundQAR(100 - qatariPct);
    const foreignShare = saved ? saved.taxableForeignShareQAR : roundQAR(netTaxable * (foreignPct / 100));
    const citRate = saved ? saved.citRatePct : data.settings.taxSettings.corporateIncomeTaxRatePct;
    const citTax = saved ? saved.currentCitTaxQAR : roundQAR(foreignShare * (citRate / 100));
    const pillar2 = saved ? saved.pillarTwoTopUpTaxQAR : 0;
    const totalProv = saved ? saved.totalTaxProvisionQAR : roundQAR(citTax + pillar2);

    const rows: PrintableReportRow[] = [
      { id: 'tx_1', rowType: 'item', cells: { line: 'Accounting Profit / (Loss) Before Tax', lineAr: 'الربح المحاسبي قبل الضريبة', amount: accProfit } },
      { id: 'tx_2', rowType: 'item', cells: { line: 'Add: Non-Deductible Expenses', lineAr: 'يضاف: مصروفات غير جائزة الحسم ضريبياً', amount: nonDed } },
      { id: 'tx_3', rowType: 'item', cells: { line: 'Less: Tax-Exempt Income', lineAr: 'يخصم: إيرادات معفاة من الضريبة', amount: -exemptInc } },
      { id: 'tx_4', rowType: 'item', cells: { line: 'Book vs Tax Depreciation Pool Difference', lineAr: 'فرق الإهلاك الدفتري والضريبي', amount: depDiff } },
      { id: 'tx_5', rowType: 'subtotal', cells: { line: 'Adjusted Profit / (Loss) Before Loss Carry-Forward', lineAr: 'الربح المعدل قبل ترحيل الخسائر', amount: adjProfit } },
      { id: 'tx_6', rowType: 'item', cells: { line: 'Less: Prior Year Tax Losses Utilised', lineAr: 'يخصم: خسائر ضريبية مرحلة مستخدمة', amount: -lcfUsed } },
      { id: 'tx_7', rowType: 'subtotal', cells: { line: 'Net Taxable Income', lineAr: 'صافي الدخل الخاضع للضريبة', amount: netTaxable } },
      { id: 'tx_8', rowType: 'item', cells: { line: `Exempt Qatari / GCC Share (${qatariPct}%)`, lineAr: 'حصة الشركاء القطريين / الخليجيين المعفاة', amount: roundQAR(netTaxable - foreignShare) } },
      { id: 'tx_9', rowType: 'item', cells: { line: `Taxable Foreign Ownership Share (${foreignPct}%)`, lineAr: 'حصة الشريك الأجنبي الخاضعة للضريبة', amount: foreignShare } },
      { id: 'tx_10', rowType: 'item', cells: { line: `Corporate Income Tax @ ${citRate}% (Law 24/2018)`, lineAr: 'ضريبة الدخل للشركات', amount: citTax } },
      { id: 'tx_11', rowType: 'item', cells: { line: 'OECD Pillar Two Top-Up Tax', lineAr: 'الحد الأدنى العالمي للضريبة (الركيزة الثانية)', amount: pillar2 } },
      { id: 'tx_12', rowType: 'total', cells: { line: `TOTAL TAX PROVISION (${saved ? saved.status : 'Live Preview'})`, lineAr: 'إجمالي مخصص الضريبة', amount: totalProv } },
    ];

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: meta.subtitle,
      periodLabel: scope.periodLabel,
      filterSummary,
      columns: [
        { key: 'line', label: 'Tax Schedule Line Item', align: 'left' },
        { key: 'lineAr', label: 'البند بالعربية', align: 'right', isArabicColumn: true },
        { key: 'amount', label: 'Amount (QAR)', align: 'right', format: 'currency' },
      ],
      rows,
      summaryCards: [
        { label: 'Computation Status', value: saved ? saved.status : 'Unsaved Live Preview' },
        { label: 'Net Taxable Income', value: `${netTaxable.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Total Tax Provision', value: `${totalProv.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`, tone: totalProv > 0 ? 'warning' : 'positive' },
      ],
      notes: ['Advisory: Confirm all tax adjustments, Qatari/Foreign ownership ratios & GTA deadlines with your external auditor prior to Dhareeba filing.'],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 16. WHT REGISTER
  // -------------------------------------------------------------------------
  if (reportId === 'wht-register') {
    const wht = buildWhtRegisterReport({
      payments: data.apPayments,
      vendorProfiles: data.vendorProfiles,
      vendors: data.vendors,
      whtCategories: data.settings.whtCategories || [],
      remittances: data.whtRemittances,
      monthFilter: filter.periodMode === 'SINGLE_PERIOD' && scope.targetPeriod ? scope.targetPeriod.monthKey : '',
      fiscalYearFilter: scope.fiscalYear?.id || '',
      categoryFilter: '',
      accounts: data.accounts,
      balances: data.balances,
      journals: data.journals,
      settings: data.settings,
    });

    const rows: PrintableReportRow[] = [
      ...wht.rows.map(r => ({
        id: r.payment.id,
        rowType: 'item' as const,
        drillJournalId: r.payment.journalId,
        cells: {
          date: formatDDMMYYYY(r.payment.paymentDate),
          docNo: r.payment.docNo,
          vendor: r.payment.vendorName,
          tin: r.vendorTaxId,
          category: `${r.categoryCode} (${r.payment.whtRatePct}%)`,
          gross: r.payment.grossAmountQAR,
          wht: r.payment.whtAmountQAR,
          remitted: r.remitted ? `Remitted (${r.remittanceRef || 'Yes'})` : 'Pending',
        },
      })),
      {
        id: 'wht_tot',
        rowType: 'total',
        cells: {
          date: '',
          docNo: `${wht.totalPaymentsCount} Payments`,
          vendor: 'TOTAL WHT REGISTER',
          tin: '',
          category: '',
          gross: wht.totalGrossQAR,
          wht: wht.totalWithheldQAR,
          remitted: `Net Unremitted: ${wht.netPayableInFilterQAR.toFixed(2)}`,
        },
      },
    ];

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: meta.subtitle,
      periodLabel: scope.periodLabel,
      filterSummary,
      columns: [
        { key: 'date', label: 'Payment Date', align: 'left' },
        { key: 'docNo', label: 'Payment Doc', align: 'left' },
        { key: 'vendor', label: 'Vendor / Payee', align: 'left' },
        { key: 'tin', label: 'TIN / Reg', align: 'left' },
        { key: 'category', label: 'Category & Rate', align: 'left' },
        { key: 'gross', label: 'Gross Paid (QAR)', align: 'right', format: 'currency' },
        { key: 'wht', label: 'WHT Withheld', align: 'right', format: 'currency' },
        { key: 'remitted', label: 'GTA Remittance', align: 'left' },
      ],
      rows,
      summaryCards: [
        { label: 'Withheld in Scope', value: `${wht.totalWithheldQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Remitted in Scope', value: `${wht.totalRemittedInFilterQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`, tone: 'positive' },
        { label: 'GL WHT Payable (2131)', value: `${wht.glWhtPayableQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
      ],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 17. BUDGET VS ACTUAL
  // -------------------------------------------------------------------------
  if (reportId === 'budget-vs-actual') {
    const fyBudgets = data.budgets.filter(b => !scope.fiscalYear || b.fiscalYearId === scope.fiscalYear.id);
    const activeBudget =
      fyBudgets.find(b => b.status === 'Approved' && b.isActiveBaseline) ||
      fyBudgets.find(b => b.status === 'Approved') ||
      fyBudgets[0] ||
      null;

    if (!activeBudget) {
      return {
        reportId,
        titleEn: meta.titleEn,
        titleAr: meta.titleAr,
        subtitle: meta.subtitle,
        periodLabel: scope.periodLabel,
        filterSummary,
        columns: [{ key: 'info', label: 'Budget Status', align: 'left' }],
        rows: [{ id: 'no_bdg', rowType: 'note', cells: { info: 'No budget created for the selected fiscal year.' } }],
        generatedAtISO: nowISO,
      };
    }

    const activeIndices =
      filter.periodMode === 'SINGLE_PERIOD' && scope.targetPeriod
        ? [scope.targetPeriod.periodNumber - 1]
        : filter.periodMode === 'THROUGH_PERIOD' && scope.targetPeriod
        ? Array.from({ length: scope.targetPeriod.periodNumber }, (_, i) => i)
        : Array.from({ length: 12 }, (_, i) => i);

    const poCommitments = computeOpenPoCommitments({
      purchaseOrders: data.purchaseOrders,
      apBills: data.apBills,
      fiscalYear: scope.fiscalYear,
    });

    const bva = computeBudgetVsActual({
      budget: activeBudget,
      accounts: data.accounts,
      journals: data.journals,
      poCommitments,
      activeMonthIndices: activeIndices,
      groupBy: 'account',
      costCentreFilter: filter.costCentre,
      projectFilter: filter.project,
      includeCommitments: data.settings.budgetSettings?.includePoCommitmentsInAlerts ?? true,
    });

    const rows: PrintableReportRow[] = [
      ...bva.rows.map(r => ({
        id: r.key,
        rowType: 'item' as const,
        drillAccountId: r.accountId,
        cells: {
          account: r.label,
          kind: r.isRevenue ? 'Revenue' : 'Expense',
          budget: r.budgetQAR,
          actual: r.actualQAR,
          committed: r.committedQAR,
          variance: r.varianceWithPoQAR,
          utilizationPct: r.utilizationPct,
        },
      })),
      {
        id: 'bva_tot',
        rowType: 'total',
        cells: {
          account: `NET PROFIT IMPACT (${activeBudget.name} — ${activeBudget.versionLabel})`,
          kind: activeBudget.status,
          budget: bva.totals.budgetNet,
          actual: bva.totals.actualNet,
          committed: bva.totals.committedExpense,
          variance: roundQAR(bva.totals.netAfterCommitments - bva.totals.budgetNet),
          utilizationPct: null,
        },
      },
    ];

    return {
      reportId,
      titleEn: `${meta.titleEn} — ${activeBudget.name}`,
      titleAr: meta.titleAr,
      subtitle: `${activeBudget.versionLabel} (${activeBudget.status})`,
      periodLabel: scope.periodLabel,
      filterSummary,
      columns: [
        { key: 'account', label: 'Account / Dimension', align: 'left' },
        { key: 'kind', label: 'Class', align: 'left' },
        { key: 'budget', label: 'Budget (QAR)', align: 'right', format: 'currency' },
        { key: 'actual', label: 'Actual (QAR)', align: 'right', format: 'currency' },
        { key: 'committed', label: 'Open POs (QAR)', align: 'right', format: 'currency' },
        { key: 'variance', label: 'Variance (Fav/+)', align: 'right', format: 'currency' },
        { key: 'utilizationPct', label: 'Util %', align: 'right', format: 'percent' },
      ],
      rows,
      summaryCards: [
        { label: 'Budget Revenue', value: `${bva.totals.budgetRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Actual Revenue', value: `${bva.totals.actualRevenue.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Budget Expense', value: `${bva.totals.budgetExpense.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Actual + PO Commitments', value: `${roundQAR(bva.totals.actualExpense + bva.totals.committedExpense).toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
      ],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 18. PROJECT & COST-CENTRE P&L
  // -------------------------------------------------------------------------
  if (reportId === 'dimension-pnl') {
    const accMap = new Map(data.accounts.map(a => [a.id, a]));
    const ccFilter = norm(filter.costCentre);
    const prjFilter = norm(filter.project);
    const deptFilter = norm(filter.department);
    const dimMap = new Map<string, { dimLabel: string; revenue: number; cogs: number; opex: number; otherNet: number }>();

    data.journals
      .filter(
        j =>
          (j.status === 'Posted' || j.status === 'Reversed') &&
          j.journalType !== 'Closing' &&
          (filter.periodMode === 'DATE_RANGE' || !scope.fiscalYear || j.fiscalYearId === scope.fiscalYear.id) &&
          j.journalDate >= scope.fromDate &&
          j.journalDate <= scope.toDate
      )
      .forEach(j => {
        j.lines.forEach(l => {
          const acc = accMap.get(l.accountId);
          if (!acc || !(['Revenue', 'COGS', 'OperatingExpense', 'FinanceOther'] as AccAccountType[]).includes(acc.type)) return;
          if (ccFilter && norm(l.costCentre) !== ccFilter && norm(l.department) !== ccFilter) return;
          if (prjFilter && norm(l.project) !== prjFilter) return;
          if (deptFilter && norm(l.department) !== deptFilter && norm(l.costCentre) !== deptFilter) return;

          const dimLabel = [l.project, l.costCentre || l.department].filter(Boolean).join(' • ') || 'Unallocated / Head Office';
          const bucket = dimMap.get(dimLabel) || { dimLabel, revenue: 0, cogs: 0, opex: 0, otherNet: 0 };
          const dr = l.debitQAR || 0;
          const cr = l.creditQAR || 0;
          if (acc.type === 'Revenue') bucket.revenue = roundQAR(bucket.revenue + (cr - dr));
          else if (acc.type === 'COGS') bucket.cogs = roundQAR(bucket.cogs + (dr - cr));
          else if (acc.type === 'OperatingExpense') bucket.opex = roundQAR(bucket.opex + (dr - cr));
          else bucket.otherNet = roundQAR(bucket.otherNet + (cr - dr));
          dimMap.set(dimLabel, bucket);
        });
      });

    let totRev = 0, totCogs = 0, totOpex = 0, totNet = 0;
    const rows: PrintableReportRow[] = Array.from(dimMap.values())
      .sort((a, b) => b.revenue - b.cogs - b.opex - (a.revenue - a.cogs - a.opex))
      .map(b => {
        const gp = roundQAR(b.revenue - b.cogs);
        const net = roundQAR(gp - b.opex + b.otherNet);
        const marginPct = b.revenue > 0 ? roundQAR((net / b.revenue) * 100) : null;
        totRev = roundQAR(totRev + b.revenue);
        totCogs = roundQAR(totCogs + b.cogs);
        totOpex = roundQAR(totOpex + b.opex);
        totNet = roundQAR(totNet + net);
        return {
          id: `dim_${b.dimLabel}`,
          rowType: 'item',
          cells: {
            dimension: b.dimLabel,
            revenue: b.revenue,
            cogs: b.cogs,
            grossProfit: gp,
            opex: b.opex,
            netProfit: net,
            marginPct,
          },
        };
      });

    rows.push({
      id: 'dim_tot',
      rowType: 'total',
      cells: {
        dimension: 'TOTAL PROJECT / COST CENTRE P&L',
        revenue: totRev,
        cogs: totCogs,
        grossProfit: roundQAR(totRev - totCogs),
        opex: totOpex,
        netProfit: totNet,
        marginPct: totRev > 0 ? roundQAR((totNet / totRev) * 100) : null,
      },
    });

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: meta.subtitle,
      periodLabel: scope.periodLabel,
      filterSummary,
      columns: [
        { key: 'dimension', label: 'Project / Cost Centre / Dept', align: 'left' },
        { key: 'revenue', label: 'Revenue', align: 'right', format: 'currency' },
        { key: 'cogs', label: 'Direct COGS', align: 'right', format: 'currency' },
        { key: 'grossProfit', label: 'Gross Margin', align: 'right', format: 'currency' },
        { key: 'opex', label: 'Operating Exp', align: 'right', format: 'currency' },
        { key: 'netProfit', label: 'Net Profit', align: 'right', format: 'currency' },
        { key: 'marginPct', label: 'Net Margin %', align: 'right', format: 'percent' },
      ],
      rows,
      summaryCards: [
        { label: 'Dimensions Active', value: `${Math.max(0, rows.length - 1)}` },
        { label: 'Total Revenue', value: `${totRev.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Total Net Profit', value: `${totNet.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`, tone: totNet >= 0 ? 'positive' : 'negative' },
      ],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 19. PAYROLL COST SUMMARY (SALARY-CONFIDENTIAL — STRICTLY PERMISSION GATED)
  // -------------------------------------------------------------------------
  if (reportId === 'payroll-cost-summary') {
    if (!data.canViewPayrollPosting) {
      return {
        reportId,
        titleEn: meta.titleEn,
        titleAr: meta.titleAr,
        subtitle: 'Restricted Report',
        periodLabel: scope.periodLabel,
        filterSummary,
        columns: [{ key: 'notice', label: 'Access Control Notice', align: 'left' }],
        rows: [{ id: 'restricted', rowType: 'note', cells: { notice: 'Salary-confidential report: requires Payroll & EOSB GL access.' } }],
        generatedAtISO: nowISO,
      };
    }

    const recon = computePayrollReconciliation({
      approvalsMap: data.payrollApprovals,
      employees: data.employees,
      loans: data.loans,
      finalSettlements: data.finalSettlements,
      separationRequests: data.separationRequests,
      postings: data.payrollPostings,
      accounts: data.accounts,
      balances: data.balances,
      journals: data.journals,
      settings: data.settings,
      asOfDateISO: scope.toDate,
      companyProfile: data.company,
    });

    const rows: PrintableReportRow[] = [
      ...recon.months.map(m => ({
        id: `pay_${m.monthKey}`,
        rowType: 'item' as const,
        drillJournalId: m.prJournalId || m.payJournalId,
        cells: {
          month: m.monthLabel,
          staffCount: m.staffCount,
          gross: m.hrGrossQAR,
          deductions: m.hrDeductionsQAR,
          netPayable: m.hrNetQAR,
          postedNet: m.postedNetQAR,
          paidSif: m.paidSifQAR,
          unpaid: m.unpaidNetQAR,
          status: m.status,
        },
      })),
      {
        id: 'pay_tot',
        rowType: 'total',
        cells: {
          month: 'TOTAL PAYROLL SUMMARY',
          staffCount: null,
          gross: recon.totalHrGrossQAR,
          deductions: roundQAR(recon.totalHrGrossQAR - recon.totalHrNetQAR),
          netPayable: recon.totalHrNetQAR,
          postedNet: recon.totalPostedNetQAR,
          paidSif: recon.totalPaidSifQAR,
          unpaid: recon.totalUnpaidNetQAR,
          status: '',
        },
      },
    ];

    return {
      reportId,
      titleEn: meta.titleEn,
      titleAr: meta.titleAr,
      subtitle: meta.subtitle,
      periodLabel: scope.periodLabel,
      filterSummary,
      columns: [
        { key: 'month', label: 'Payroll Month', align: 'left' },
        { key: 'staffCount', label: 'Staff', align: 'right', format: 'number' },
        { key: 'gross', label: 'Gross Payroll', align: 'right', format: 'currency' },
        { key: 'deductions', label: 'Deductions', align: 'right', format: 'currency' },
        { key: 'netPayable', label: 'Approved Net', align: 'right', format: 'currency' },
        { key: 'postedNet', label: 'Posted to GL', align: 'right', format: 'currency' },
        { key: 'paidSif', label: 'Paid via WPS/SIF', align: 'right', format: 'currency' },
        { key: 'unpaid', label: 'Unpaid Net', align: 'right', format: 'currency' },
        { key: 'status', label: 'GL Status', align: 'left' },
      ],
      rows,
      summaryCards: [
        { label: 'Total Approved Gross', value: `${recon.totalHrGrossQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'Paid via WPS / SIF', value: `${recon.totalPaidSifQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`, tone: 'positive' },
        { label: 'EOSB Article 54 Liability', value: `${recon.eosbComputedQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
        { label: 'EOSB GL Provision Gap', value: `${recon.eosbVarianceQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`, tone: Math.abs(recon.eosbVarianceQAR) > 1 ? 'warning' : 'positive' },
      ],
      generatedAtISO: nowISO,
    };
  }

  // -------------------------------------------------------------------------
  // 20. FINANCIAL RATIOS
  // -------------------------------------------------------------------------
  const currPnl = computePnlSignedForRows(currSnap.rows);
  const compPnl = compSnap ? computePnlSignedForRows(compSnap.rows) : null;

  const sumAssetLine = (snap: ReturnType<typeof computeAccountSnapshot>, pred: (a: AccAccount) => boolean) =>
    roundQAR(snap.rows.filter(r => r.account.type === 'Asset' && pred(r.account)).reduce((s, r) => s + (r.closingDebit - r.closingCredit), 0));
  const sumLiabEqLine = (snap: ReturnType<typeof computeAccountSnapshot>, pred: (a: AccAccount) => boolean) =>
    roundQAR(snap.rows.filter(r => pred(r.account)).reduce((s, r) => s + (r.closingCredit - r.closingDebit), 0));

  const computeRatios = (snap: ReturnType<typeof computeAccountSnapshot>, pnl: ReturnType<typeof computePnlSignedForRows>) => {
    const cash = sumAssetLine(snap, a => a.statementLine === 'BS-CashAndBank');
    const ar = sumAssetLine(snap, a => a.statementLine === 'BS-TradeAndOtherReceivables');
    const prepInv = sumAssetLine(snap, a => a.statementLine === 'BS-PrepaymentsAndAdvances' || a.statementLine === 'BS-Inventory');
    const currAssets = roundQAR(cash + ar + prepInv);
    const totalAssets = sumAssetLine(snap, () => true);

    const ap = sumLiabEqLine(snap, a => a.type === 'Liability' && a.statementLine === 'BS-TradeAndOtherPayables');
    const currLiab = sumLiabEqLine(
      snap,
      a =>
        a.type === 'Liability' &&
        (a.statementLine === 'BS-TradeAndOtherPayables' ||
          a.statementLine === 'BS-PayrollAndProvisions' ||
          a.statementLine === 'BS-TaxLiabilities' ||
          a.statementLine === 'BS-BorrowingsAndLeases')
    );
    const totalLiab = sumLiabEqLine(snap, a => a.type === 'Liability');
    const totalDebt = sumLiabEqLine(snap, a => a.type === 'Liability' && (a.statementLine === 'BS-BorrowingsAndLeases' || (a.statementLine === 'BS-NonCurrentProvisionsAndDebt' && a.cashFlowClass === 'Financing')));
    const totalEquity = roundQAR(sumLiabEqLine(snap, a => a.type === 'Equity') + pnl.netProfit);

    const rev = pnl.revenue;
    const days = 365;
    return {
      workingCapital: roundQAR(currAssets - currLiab),
      currentRatio: currLiab > 0 ? roundQAR(currAssets / currLiab) : null,
      quickRatio: currLiab > 0 ? roundQAR((cash + ar) / currLiab) : null,
      cashRatio: currLiab > 0 ? roundQAR(cash / currLiab) : null,
      grossMarginPct: rev > 0 ? roundQAR((pnl.grossProfit / rev) * 100) : null,
      operatingMarginPct: rev > 0 ? roundQAR((pnl.operatingProfit / rev) * 100) : null,
      netMarginPct: rev > 0 ? roundQAR((pnl.netProfit / rev) * 100) : null,
      roaPct: totalAssets > 0 ? roundQAR((pnl.netProfit / totalAssets) * 100) : null,
      roePct: totalEquity > 0 ? roundQAR((pnl.netProfit / totalEquity) * 100) : null,
      debtToEquity: totalEquity > 0 ? roundQAR(totalDebt / totalEquity) : null,
      debtToAssetsPct: totalAssets > 0 ? roundQAR((totalLiab / totalAssets) * 100) : null,
      dsoDays: rev > 0 ? roundQAR((ar / rev) * days) : null,
      dpoDays: pnl.cogs > 0 ? roundQAR((ap / pnl.cogs) * days) : null,
    };
  };

  const cr = computeRatios(currSnap, currPnl);
  const pr = compSnap && compPnl ? computeRatios(compSnap, compPnl) : null;

  const rRow = (
    id: string,
    ratio: string,
    ratioAr: string,
    currVal: number | null,
    compVal: number | null,
    fmt: 'currency' | 'percent' | 'number',
    benchmark: string
  ): PrintableReportRow => ({
    id,
    rowType: 'item',
    cells: {
      ratio,
      ratioAr,
      current: currVal !== null ? (fmt === 'currency' ? `${currVal.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` : fmt === 'percent' ? `${currVal.toFixed(2)}%` : currVal.toFixed(2)) : 'N/A',
      comparative: pr ? (compVal !== null ? (fmt === 'currency' ? `${compVal.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` : fmt === 'percent' ? `${compVal.toFixed(2)}%` : compVal.toFixed(2)) : 'N/A') : null,
      benchmark,
    },
  });

  const bm = getEffectiveRatioBenchmarks(data.rateSettings, scope.toDate).value;

  const rows: PrintableReportRow[] = [
    { id: 'rat_s1', rowType: 'section', cells: { ratio: 'LIQUIDITY & WORKING CAPITAL', ratioAr: 'السيولة ورأس المال العامل', current: null, comparative: null, benchmark: '' } },
    rRow('r_wc', 'Net Working Capital (Current Assets − Current Liab.)', 'صافي رأس المال العامل', cr.workingCapital, pr?.workingCapital ?? null, 'currency', bm.workingCapitalNote),
    rRow('r_cur', 'Current Ratio (CA / CL)', 'نسبة التداول', cr.currentRatio, pr?.currentRatio ?? null, 'number', bm.currentRatioRange),
    rRow('r_qk', 'Quick / Acid-Test Ratio ((Cash + AR) / CL)', 'نسبة السيولة السريعة', cr.quickRatio, pr?.quickRatio ?? null, 'number', bm.quickRatioMin),
    rRow('r_csh', 'Cash Ratio (Cash & Bank / CL)', 'نسبة النقدية', cr.cashRatio, pr?.cashRatio ?? null, 'number', bm.cashRatioMin),
    { id: 'rat_s2', rowType: 'section', cells: { ratio: 'PROFITABILITY & MARGINS', ratioAr: 'الربحية والهوامش', current: null, comparative: null, benchmark: '' } },
    rRow('r_gm', 'Gross Profit Margin %', 'هامش مجمل الربح', cr.grossMarginPct, pr?.grossMarginPct ?? null, 'percent', 'Higher is better'),
    rRow('r_om', 'Operating Profit (EBIT) Margin %', 'هامش الربح التشغيلي', cr.operatingMarginPct, pr?.operatingMarginPct ?? null, 'percent', 'Higher is better'),
    rRow('r_nm', 'Net Profit Margin %', 'هامش صافي الربح', cr.netMarginPct, pr?.netMarginPct ?? null, 'percent', 'Higher is better'),
    rRow('r_roa', 'Return on Assets (ROA %)', 'العائد على الأصول', cr.roaPct, pr?.roaPct ?? null, 'percent', 'Positive'),
    rRow('r_roe', 'Return on Equity (ROE %)', 'العائد على حقوق الملكية', cr.roePct, pr?.roePct ?? null, 'percent', 'Positive'),
    { id: 'rat_s3', rowType: 'section', cells: { ratio: 'EFFICIENCY & LEVERAGE', ratioAr: 'الكفاءة والرافعة المالية', current: null, comparative: null, benchmark: '' } },
    rRow('r_dso', 'Days Sales Outstanding (DSO Days)', 'متوسط فترة التحصيل بالأيام', cr.dsoDays, pr?.dsoDays ?? null, 'number', bm.dsoMaxDays),
    rRow('r_dpo', 'Days Payable Outstanding (DPO Days)', 'متوسط فترة السداد بالأيام', cr.dpoDays, pr?.dpoDays ?? null, 'number', bm.dpoRangeDays),
    rRow('r_dte', 'Interest-Bearing Debt to Equity', 'الديون إلى حقوق الملكية', cr.debtToEquity, pr?.debtToEquity ?? null, 'number', bm.debtToEquityMax),
    rRow('r_dta', 'Total Liabilities to Total Assets %', 'إجمالي الالتزامات إلى الأصول', cr.debtToAssetsPct, pr?.debtToAssetsPct ?? null, 'percent', `< ${bm.debtToAssetsMaxPct}%`),
  ];

  return {
    reportId: 'financial-ratios',
    titleEn: meta.titleEn,
    titleAr: meta.titleAr,
    subtitle: meta.subtitle,
    periodLabel: scope.periodLabel,
    comparativeLabel: scope.comparativeFy?.code,
    filterSummary,
    columns: [
      { key: 'ratio', label: 'Financial Ratio / Indicator', align: 'left' },
      { key: 'ratioAr', label: 'المؤشر المالي', align: 'right', isArabicColumn: true },
      { key: 'current', label: `${scope.fiscalYear?.code || 'Current'}`, align: 'right' },
      ...(scope.comparativeFy ? [{ key: 'comparative', label: `${scope.comparativeFy.code}`, align: 'right' as const }] : []),
      { key: 'benchmark', label: 'Reference Range', align: 'left' },
    ],
    rows,
    summaryCards: [
      { label: 'Current Ratio', value: cr.currentRatio !== null ? `${cr.currentRatio.toFixed(2)}x` : 'N/A', tone: (cr.currentRatio ?? 0) >= 1.2 ? 'positive' : 'warning' },
      { label: 'Net Margin %', value: cr.netMarginPct !== null ? `${cr.netMarginPct.toFixed(1)}%` : 'N/A', tone: (cr.netMarginPct ?? 0) >= 0 ? 'positive' : 'negative' },
      { label: 'Working Capital', value: `${cr.workingCapital.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR` },
      { label: 'DSO / DPO (Days)', value: `${cr.dsoDays !== null ? cr.dsoDays.toFixed(0) : '—'} / ${cr.dpoDays !== null ? cr.dpoDays.toFixed(0) : '—'}` },
    ],
    generatedAtISO: nowISO,
  };
}

// ============================================================================
// PHASE 11 — ACCOUNTING EXECUTIVE DASHBOARD AGGREGATOR (READS acc_balances)
// ============================================================================

export type AccDashboardAlertSeverity = 'critical' | 'warning' | 'info';

export interface AccDashboardAlertItem {
  id: string;
  category:
    | 'PDC_MATURING'
    | 'OVERDUE_AR'
    | 'UNRECONCILED_BANK'
    | 'PENDING_APPROVAL'
    | 'PERIOD_CLOSE_DUE'
    | 'TAX_DEADLINE'
    | 'EOSB_GAP'
    | 'UNPOSTED_PAYROLL'
    | 'UNREVIEWED_RULES';
  categoryLabel: string;
  title: string;
  detail: string;
  amountQAR?: number;
  severity: AccDashboardAlertSeverity;
  targetSubModule: string;
}

export interface AccountingDashboardSummary {
  fiscalYear: AccFiscalYear | null;
  periodLabel: string;
  asOfDate: string;
  kpis: {
    cashAndBankQAR: number;
    receivablesArQAR: number;
    payablesApQAR: number;
    revenueMtdQAR: number;
    revenueYtdQAR: number;
    expensesYtdQAR: number;
    netProfitYtdQAR: number;
    workingCapitalQAR: number;
  };
  charts: {
    monthlyRevExp: Array<{ month: string; monthKey: string; revenue: number; expense: number; netProfit: number }>;
    cashTrend: Array<{ month: string; monthKey: string; cashBalance: number }>;
    topCustomers: Array<{ name: string; totalAR: number; overdueAR: number }>;
    topSuppliers: Array<{ name: string; totalAP: number; overdueAP: number }>;
    expenseBreakdown: Array<{ name: string; amount: number }>;
    arAgeingBuckets: Array<{ bucket: string; amount: number }>;
    budgetVsActual: Array<{ month: string; budgetExpense: number; actualExpense: number; budgetRevenue: number; actualRevenue: number }>;
  };
  alerts: AccDashboardAlertItem[];
  alertCounts: Record<AccDashboardAlertItem['category'], number>;
}

export function computeAccountingDashboardData(params: {
  fiscalYearId: string;
  throughPeriodId?: string;
  costCentre?: string;
  project?: string;
  accounts: AccAccount[];
  fiscalYears: AccFiscalYear[];
  periods: AccPeriod[];
  balances: AccBalance[];
  journals: AccJournalVoucher[];
  settings: AccSettings;
  rateSettings?: AccRateSettings | null;
  customers: AccCustomer[];
  arInvoices: AccArInvoice[];
  arReceipts: AccArReceipt[];
  arWriteOffs: AccArWriteOff[];
  vendors: Vendor[];
  vendorProfiles: AccVendorProfile[];
  apBills: AccApBill[];
  apPayments: AccApPayment[];
  purchaseOrders: PurchaseOrder[];
  bankAccounts: AccBankAccount[];
  bankStatementLines: AccBankStatementLine[];
  cheques: AccCheque[];
  taxComputations: AccTaxComputation[];
  whtRemittances: AccWhtRemittance[];
  budgets: AccBudget[];
  employees: Employee[];
  companyProfile?: CompanyProfile | null;
  payrollApprovals: Record<string, MonthlyPayrollApproval>;
  payrollPostings: AccPayrollPosting[];
  finalSettlements: FinalSettlementRecord[];
  separationRequests?: SeparationRequest[];
  canViewPayrollPosting: boolean;
}): AccountingDashboardSummary {
  const {
    fiscalYearId,
    throughPeriodId,
    costCentre = '',
    project = '',
    accounts,
    fiscalYears,
    periods,
    balances,
    journals,
    settings,
    rateSettings,
    customers,
    arInvoices,
    arReceipts,
    arWriteOffs,
    vendors,
    vendorProfiles,
    apBills,
    apPayments,
    purchaseOrders,
    bankStatementLines,
    cheques,
    taxComputations,
    whtRemittances,
    budgets,
    employees,
    companyProfile,
    payrollApprovals,
    payrollPostings,
    finalSettlements,
    separationRequests,
    canViewPayrollPosting,
  } = params;

  const todayISO = getQatarTodayISO();
  const sortedFys = [...fiscalYears].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const fiscalYear =
    fiscalYears.find(f => f.id === fiscalYearId) ||
    fiscalYears.find(f => f.status === 'Open') ||
    sortedFys[sortedFys.length - 1] ||
    null;

  const fyPeriods = fiscalYear
    ? periods.filter(p => p.fiscalYearId === fiscalYear.id).sort((a, b) => a.periodNumber - b.periodNumber)
    : [];
  const targetPeriod =
    (throughPeriodId ? fyPeriods.find(p => p.id === throughPeriodId) : null) ||
    fyPeriods.find(p => p.startDate <= todayISO && p.endDate >= todayISO) ||
    fyPeriods[fyPeriods.length - 1] ||
    null;

  const maxPeriodNumber = targetPeriod?.periodNumber || 12;
  const asOfDate = targetPeriod?.endDate || fiscalYear?.endDate || todayISO;
  const periodLabel = fiscalYear
    ? targetPeriod
      ? `${fiscalYear.code} YTD through ${targetPeriod.label}`
      : fiscalYear.code
    : 'All Periods';

  const hasDim = Boolean(norm(costCentre) || norm(project));

  // YTD snapshot (reads acc_balances when no dim filter)
  const ytdSnap = computeAccountSnapshot({
    accounts,
    fiscalYear,
    fiscalYears,
    periods,
    balances,
    journals,
    filter: {
      fiscalYearId: fiscalYear?.id || '',
      periodMode: targetPeriod ? 'THROUGH_PERIOD' : 'FY',
      periodId: targetPeriod?.id,
      costCentre,
      project,
    },
    excludeClosingEntries: true,
  });

  // BS balances (including any posted closing entries if full closed FY)
  const bsSnap = computeAccountSnapshot({
    accounts,
    fiscalYear,
    fiscalYears,
    periods,
    balances,
    journals,
    filter: {
      fiscalYearId: fiscalYear?.id || '',
      periodMode: targetPeriod ? 'THROUGH_PERIOD' : 'FY',
      periodId: targetPeriod?.id,
      costCentre,
      project,
    },
    excludeClosingEntries: false,
  });

  // MTD snapshot for targetPeriod
  const mtdSnap = targetPeriod
    ? computeAccountSnapshot({
        accounts,
        fiscalYear,
        fiscalYears,
        periods,
        balances,
        journals,
        filter: {
          fiscalYearId: fiscalYear?.id || '',
          periodMode: 'SINGLE_PERIOD',
          periodId: targetPeriod.id,
          costCentre,
          project,
        },
        excludeClosingEntries: true,
      })
    : ytdSnap;

  const ytdPnl = computePnlSignedForRows(ytdSnap.rows);
  const mtdPnl = computePnlSignedForRows(mtdSnap.rows);

  const sumBs = (pred: (a: AccAccount) => boolean, isAsset: boolean) =>
    roundQAR(
      bsSnap.rows
        .filter(r => pred(r.account))
        .reduce((s, r) => s + (isAsset ? r.closingDebit - r.closingCredit : r.closingCredit - r.closingDebit), 0)
    );

  const cashAndBankQAR = sumBs(a => a.type === 'Asset' && a.statementLine === 'BS-CashAndBank', true);
  const receivablesArQAR = sumBs(a => a.type === 'Asset' && a.statementLine === 'BS-TradeAndOtherReceivables', true);
  const currentAssetsQAR = sumBs(
    a =>
      a.type === 'Asset' &&
      (a.statementLine === 'BS-CashAndBank' ||
        a.statementLine === 'BS-TradeAndOtherReceivables' ||
        a.statementLine === 'BS-PrepaymentsAndAdvances' ||
        a.statementLine === 'BS-Inventory'),
    true
  );
  const payablesApQAR = sumBs(a => a.type === 'Liability' && a.statementLine === 'BS-TradeAndOtherPayables', false);
  const currentLiabilitiesQAR = sumBs(
    a =>
      a.type === 'Liability' &&
      (a.statementLine === 'BS-TradeAndOtherPayables' ||
        a.statementLine === 'BS-PayrollAndProvisions' ||
        a.statementLine === 'BS-TaxLiabilities' ||
        a.statementLine === 'BS-BorrowingsAndLeases'),
    false
  );
  const workingCapitalQAR = roundQAR(currentAssetsQAR - currentLiabilitiesQAR);

  const expensesYtdQAR = roundQAR(
    ytdPnl.cogs + ytdPnl.opexOnly + ytdPnl.depreciation + ytdPnl.incomeTax + Math.max(0, -ytdPnl.financeAndOtherNet)
  );

  // -------------------------------------------------------------------------
  // MONTHLY SERIES (acc_balances fast path)
  // -------------------------------------------------------------------------
  const accMap = new Map(accounts.map(a => [a.id, a]));
  const ccNorm = norm(costCentre);
  const prjNorm = norm(project);

  // Opening Cash for Cumulative Cash Trend
  let runningCash = roundQAR(
    bsSnap.rows
      .filter(r => r.account.statementLine === 'BS-CashAndBank')
      .reduce((s, r) => s + (r.openingDebit - r.openingCredit), 0)
  );

  const monthlyRevExp: AccountingDashboardSummary['charts']['monthlyRevExp'] = [];
  const cashTrend: AccountingDashboardSummary['charts']['cashTrend'] = [];

  for (const p of fyPeriods) {
    let mRev = 0;
    let mExp = 0;
    let mCashDelta = 0;

    if (!hasDim && fiscalYear) {
      for (const b of balances) {
        if (b.fiscalYearId !== fiscalYear.id || b.periodNumber !== p.periodNumber || b.isOpeningRollover) continue;
        const acc = accMap.get(b.accountId);
        if (!acc) continue;
        const dr = b.debitTotal || 0;
        const cr = b.creditTotal || 0;
        if (acc.statementLine === 'BS-CashAndBank') {
          mCashDelta = roundQAR(mCashDelta + (dr - cr));
        } else if (acc.type === 'Revenue') {
          mRev = roundQAR(mRev + (cr - dr));
        } else if (acc.type === 'COGS' || acc.type === 'OperatingExpense' || acc.type === 'FinanceOther') {
          mExp = roundQAR(mExp + (dr - cr));
        }
      }
      // Subtract closing entry if p is closing period so revenue/expense chart stays accurate
      if (fiscalYear.closingJournalId && p.periodNumber === 12) {
        const cj = journals.find(j => j.id === fiscalYear.closingJournalId);
        if (cj) {
          cj.lines.forEach(l => {
            const acc = accMap.get(l.accountId);
            if (!acc) return;
            if (acc.type === 'Revenue') mRev = roundQAR(mRev - ((l.creditQAR || 0) - (l.debitQAR || 0)));
            else if (acc.type === 'COGS' || acc.type === 'OperatingExpense' || acc.type === 'FinanceOther') {
              mExp = roundQAR(mExp - ((l.debitQAR || 0) - (l.creditQAR || 0)));
            }
          });
        }
      }
    } else if (fiscalYear) {
      for (const jv of journals) {
        if (jv.fiscalYearId !== fiscalYear.id || jv.periodId !== p.id) continue;
        if ((jv.status !== 'Posted' && jv.status !== 'Reversed') || jv.journalType === 'Closing') continue;
        for (const l of jv.lines) {
          if (ccNorm && norm(l.costCentre) !== ccNorm && norm(l.department) !== ccNorm) continue;
          if (prjNorm && norm(l.project) !== prjNorm) continue;
          const acc = accMap.get(l.accountId);
          if (!acc) continue;
          const dr = l.debitQAR || 0;
          const cr = l.creditQAR || 0;
          if (acc.statementLine === 'BS-CashAndBank') mCashDelta = roundQAR(mCashDelta + (dr - cr));
          else if (acc.type === 'Revenue') mRev = roundQAR(mRev + (cr - dr));
          else if (acc.type === 'COGS' || acc.type === 'OperatingExpense' || acc.type === 'FinanceOther') mExp = roundQAR(mExp + (dr - cr));
        }
      }
    }

    runningCash = roundQAR(runningCash + mCashDelta);
    const shortLabel = p.label.slice(0, 3);
    monthlyRevExp.push({
      month: shortLabel,
      monthKey: p.monthKey,
      revenue: mRev,
      expense: Math.max(0, mExp),
      netProfit: roundQAR(mRev - mExp),
    });
    cashTrend.push({
      month: shortLabel,
      monthKey: p.monthKey,
      cashBalance: runningCash,
    });
  }

  // Expense Breakdown top 6 accounts from YTD snapshot
  const expenseBreakdown = ytdSnap.rows
    .filter(r => r.account.type === 'COGS' || r.account.type === 'OperatingExpense' || (r.account.type === 'FinanceOther' && r.account.normalBalance === 'Debit'))
    .map(r => ({
      name: r.account.nameEn.length > 26 ? `${r.account.nameEn.slice(0, 24)}…` : r.account.nameEn,
      amount: roundQAR((r.periodDebit || 0) - (r.periodCredit || 0)),
    }))
    .filter(x => x.amount > 0.01)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, 6);

  // AR & AP Ageing + Top 5 Customers & Suppliers
  const arAge = computeArAgeing({ customers, invoices: arInvoices, receipts: arReceipts, asOfDate });
  const topCustomers = [...arAge.rows]
    .filter(r => r.totalReceivable > 0.01)
    .sort((a, b) => b.totalReceivable - a.totalReceivable)
    .slice(0, 5)
    .map(r => ({
      name: r.customer.nameEn.length > 22 ? `${r.customer.nameEn.slice(0, 20)}…` : r.customer.nameEn,
      totalAR: r.totalReceivable,
      overdueAR: roundQAR(r.totalReceivable - r.current),
    }));

  const apAge = computeApAgeing({ vendors, profiles: vendorProfiles, bills: apBills, payments: apPayments, asOfDate });
  const topSuppliers = [...apAge.rows]
    .filter(r => r.totalPayable > 0.01)
    .sort((a, b) => b.totalPayable - a.totalPayable)
    .slice(0, 5)
    .map(r => ({
      name: r.vendor.name.length > 22 ? `${r.vendor.name.slice(0, 20)}…` : r.vendor.name,
      totalAP: r.totalPayable,
      overdueAP: roundQAR(r.totalPayable - r.current),
    }));

  const arAgeingBuckets = [
    { bucket: 'Current', amount: Math.max(0, arAge.totals.current) },
    { bucket: '1–30d', amount: Math.max(0, arAge.totals.d1_30) },
    { bucket: '31–60d', amount: Math.max(0, arAge.totals.d31_60) },
    { bucket: '61–90d', amount: Math.max(0, arAge.totals.d61_90) },
    { bucket: '91–120d', amount: Math.max(0, arAge.totals.d91_120) },
    { bucket: '120+d', amount: Math.max(0, arAge.totals.over120) },
  ];

  // Budget vs Actual Chart
  const fyBudgets = budgets.filter(b => !fiscalYear || b.fiscalYearId === fiscalYear.id);
  const activeBudget =
    fyBudgets.find(b => b.status === 'Approved' && b.isActiveBaseline) ||
    fyBudgets.find(b => b.status === 'Approved') ||
    fyBudgets[0] ||
    null;

  let budgetVsActual: AccountingDashboardSummary['charts']['budgetVsActual'] = [];
  if (activeBudget) {
    const activeIdx = Array.from({ length: maxPeriodNumber }, (_, i) => i);
    const bva = computeBudgetVsActual({
      budget: activeBudget,
      accounts,
      journals,
      poCommitments: computeOpenPoCommitments({ purchaseOrders, apBills, fiscalYear }),
      activeMonthIndices: activeIdx,
      groupBy: 'account',
      costCentreFilter: costCentre,
      projectFilter: project,
      includeCommitments: false,
    });
    budgetVsActual = bva.monthlySeries.map(pt => ({
      month: pt.label.slice(0, 3),
      budgetExpense: pt.budgetExpense,
      actualExpense: pt.actualExpense,
      budgetRevenue: pt.budgetRevenue,
      actualRevenue: pt.actualRevenue,
    }));
  } else {
    budgetVsActual = monthlyRevExp.map(m => ({
      month: m.month,
      budgetExpense: 0,
      actualExpense: m.expense,
      budgetRevenue: 0,
      actualRevenue: m.revenue,
    }));
  }

  // -------------------------------------------------------------------------
  // ALL 8 REQUIRED ALERT CATEGORIES
  // -------------------------------------------------------------------------
  const alerts: AccDashboardAlertItem[] = [];
  const daysUntil = (iso?: string | null): number => {
    if (!iso) return 999;
    const a = Date.parse(`${todayISO}T00:00:00Z`);
    const b = Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 999;
    return Math.round((b - a) / 86400000);
  };

  // 1. PDCs maturing <= 7 days (or already matured & uncleared)
  const pdcCheques = cheques.filter(
    c => c.isPdc && (c.status === 'Issued' || c.status === 'Presented') && daysUntil(c.chequeDate) <= 7
  );
  const pdcArReceipts = arReceipts.filter(
    r => r.status === 'Posted' && r.paymentMethod === 'PDC' && r.pdcStatus === 'Held' && daysUntil(r.chequeDate) <= 7
  );
  const pdcCount = pdcCheques.length + pdcArReceipts.length;
  if (pdcCount > 0) {
    const pdcAmt = roundQAR(
      pdcCheques.reduce((s, c) => s + (c.amountQAR || 0), 0) +
        pdcArReceipts.reduce((s, r) => s + (r.amountQAR || 0), 0)
    );
    alerts.push({
      id: 'al_pdc_7d',
      category: 'PDC_MATURING',
      categoryLabel: 'PDC Maturing ≤7d',
      title: `${pdcCount} PDC instrument(s) due within 7 days / matured`,
      detail: `${pdcCheques.length} cheque register PDC(s), ${pdcArReceipts.length} customer AR PDC(s)`,
      amountQAR: pdcAmt,
      severity: pdcCheques.some(c => daysUntil(c.chequeDate) < 0) || pdcArReceipts.some(r => daysUntil(r.chequeDate) < 0) ? 'critical' : 'warning',
      targetSubModule: pdcArReceipts.length > 0 && pdcCheques.length === 0 ? 'acc-ar' : 'acc-bank',
    });
  }

  // 2. Overdue AR Invoices
  const overdueInvoices = arInvoices.filter(
    inv =>
      inv.status !== 'Reversed' &&
      inv.kind === 'Invoice' &&
      inv.balanceReceivableQAR > 0.01 &&
      inv.dueDate < todayISO
  );
  if (overdueInvoices.length > 0) {
    const overdueArAmt = roundQAR(overdueInvoices.reduce((s, i) => s + i.balanceReceivableQAR, 0));
    alerts.push({
      id: 'al_overdue_ar',
      category: 'OVERDUE_AR',
      categoryLabel: 'Overdue AR',
      title: `${overdueInvoices.length} overdue customer invoice(s)`,
      detail: `Past due date prior to ${formatDDMMYYYY(todayISO)}`,
      amountQAR: overdueArAmt,
      severity: 'warning',
      targetSubModule: 'acc-ar',
    });
  }

  // 3. Unreconciled Bank Items
  const unmatchedBank = bankStatementLines.filter(l => l.matchStatus === 'Unmatched');
  if (unmatchedBank.length > 0) {
    const unmatchedNet = roundQAR(unmatchedBank.reduce((s, l) => s + Math.abs(l.signedAmountQAR || 0), 0));
    alerts.push({
      id: 'al_bank_unrec',
      category: 'UNRECONCILED_BANK',
      categoryLabel: 'Bank Unreconciled',
      title: `${unmatchedBank.length} unmatched bank statement line(s)`,
      detail: 'Requires auto-match or manual GL voucher matching',
      amountQAR: unmatchedNet,
      severity: 'warning',
      targetSubModule: 'acc-bank',
    });
  }

  // 4. Draft or Unapproved Items across Accounting
  const draftOrPendJvs = journals.filter(j => j.status === 'Draft' || j.status === 'Pending Approval').length;
  const pendApPay = apPayments.filter(p => p.status === 'Pending Approval').length;
  const pendWriteOff = arWriteOffs.filter(w => w.status === 'Pending Approval').length;
  const pendTax = taxComputations.filter(t => t.status === 'Draft' || t.status === 'Pending Approval').length;
  const pendBudgets = budgets.filter(b => b.status === 'Draft' || b.status === 'Pending Approval').length;
  const totalUnapproved = draftOrPendJvs + pendApPay + pendWriteOff + pendTax + pendBudgets;
  if (totalUnapproved > 0) {
    alerts.push({
      id: 'al_pending_appr',
      category: 'PENDING_APPROVAL',
      categoryLabel: 'Draft / Unapproved',
      title: `${totalUnapproved} item(s) in Draft or Pending Checker Approval`,
      detail: [
        draftOrPendJvs ? `${draftOrPendJvs} Journal(s)` : '',
        pendApPay ? `${pendApPay} AP Payment(s)` : '',
        pendWriteOff ? `${pendWriteOff} AR Write-off(s)` : '',
        pendTax ? `${pendTax} CIT Comp(s)` : '',
        pendBudgets ? `${pendBudgets} Budget(s)` : '',
      ]
        .filter(Boolean)
        .join(' • '),
      severity: 'info',
      targetSubModule: draftOrPendJvs > 0 ? 'acc-journals' : pendApPay > 0 ? 'acc-ap' : 'acc-tax',
    });
  }

  // 5. Period Close Due
  const dueClosePeriods = periods.filter(p => p.status === 'Open' && p.endDate <= todayISO);
  if (dueClosePeriods.length > 0) {
    alerts.push({
      id: 'al_period_close',
      category: 'PERIOD_CLOSE_DUE',
      categoryLabel: 'Period Close Due',
      title: `${dueClosePeriods.length} elapsed period(s) still Open`,
      detail: dueClosePeriods.slice(0, 3).map(p => p.label).join(', ') + (dueClosePeriods.length > 3 ? '…' : ''),
      severity: 'warning',
      targetSubModule: 'acc-settings',
    });
  }

  // 6. Tax Deadlines (CIT & WHT, plus WPS gated by canViewPayrollPosting)
  const deadlines: AccComplianceDeadline[] = computeComplianceDeadlines({
    fiscalYears,
    taxComputations,
    whtPayments: apPayments,
    whtRemittances,
    payrollPostings: canViewPayrollPosting ? payrollPostings : [],
    includeWps: canViewPayrollPosting,
    taxSettings: settings.taxSettings,
    rateSettings,
    todayISO,
  });
  deadlines
    .filter(d => d.status === 'Overdue' || d.status === 'Due Soon')
    .slice(0, 4)
    .forEach(d => {
      alerts.push({
        id: `al_${d.id}`,
        category: 'TAX_DEADLINE',
        categoryLabel: `${d.category} Deadline`,
        title: d.title,
        detail: `${d.status} • Due ${formatDDMMYYYY(d.dueDate)} (${d.daysRemaining < 0 ? `${Math.abs(d.daysRemaining)}d overdue` : `in ${d.daysRemaining}d`})`,
        amountQAR: d.amountQAR,
        severity: d.status === 'Overdue' ? 'critical' : 'warning',
        targetSubModule: d.targetSubModule,
      });
    });

  // 7 & 8: Salary-confidential alerts — STRICTLY gated behind canViewPayrollPosting
  if (canViewPayrollPosting) {
    const eosbReport = computeEosbLiabilityReport({
      employees,
      finalSettlements,
      separationRequests,
      asOfDateISO: todayISO,
      companyProfile,
      accounts,
      balances,
      journals,
      settings,
    });
    if (Math.abs(eosbReport.movementDeltaQAR) >= 1) {
      alerts.push({
        id: 'al_eosb_gap',
        category: 'EOSB_GAP',
        categoryLabel: 'EOSB Provision Gap',
        title: `Article 54 EOSB GL Provision Gap: ${eosbReport.movementDeltaQAR.toLocaleString('en-US', { minimumFractionDigits: 2 })} QAR`,
        detail: `HR Liability ${eosbReport.totalComputedLiabilityQAR.toLocaleString('en-US', { minimumFractionDigits: 0 })} vs GL ${eosbReport.glProvisionBalanceQAR.toLocaleString('en-US', { minimumFractionDigits: 0 })} QAR`,
        amountQAR: Math.abs(eosbReport.movementDeltaQAR),
        severity: Math.abs(eosbReport.movementDeltaQAR) > 1000 ? 'warning' : 'info',
        targetSubModule: 'acc-payroll-posting',
      });
    }

    const lockedPayrolls = getLockedApprovedPayrolls(payrollApprovals);
    const reversedJvIds = new Set(
      journals.filter(j => j.status === 'Reversed' || Boolean(j.reversedByJournalId)).map(j => j.id)
    );
    const postedKeys = new Set(
      payrollPostings
        .filter(p => p.sourceType === 'PAYROLL_MONTH' && (!p.journalId || !reversedJvIds.has(p.journalId)))
        .flatMap(p => [p.monthKey, p.sourceId, p.periodKey].filter(Boolean) as string[])
    );
    const unpostedPayrolls = lockedPayrolls.filter(
      lp => !postedKeys.has(lp.monthKey) && !postedKeys.has(lp.periodKey)
    );
    if (unpostedPayrolls.length > 0) {
      const unpostedNet = roundQAR(
        unpostedPayrolls.reduce((s, p) => s + Number(p.approval.lockedSnapshot?.totals?.netPool || 0), 0)
      );
      alerts.push({
        id: 'al_unposted_pay',
        category: 'UNPOSTED_PAYROLL',
        categoryLabel: 'Unposted Payroll',
        title: `${unpostedPayrolls.length} GM-approved payroll month(s) awaiting GL posting`,
        detail: unpostedPayrolls.slice(0, 3).map(u => formatMonthKeyLabel(u.monthKey)).join(', '),
        amountQAR: unpostedNet,
        severity: 'warning',
        targetSubModule: 'acc-payroll-posting',
      });
    }
  }

  // 9. Overdue / Unreviewed Statutory Rules & Rates check
  if (rateSettings) {
    const overdueRules = computeUnreviewedStatutoryRules(rateSettings, todayISO);
    if (overdueRules.length > 0) {
      const neverCount = overdueRules.filter(r => r.monthsSinceReview === null).length;
      alerts.push({
        id: 'al_unreviewed_rules',
        category: 'UNREVIEWED_RULES',
        categoryLabel: 'Statutory Rate Review',
        title: `${overdueRules.length} statutory tax/reserve rule(s) require annual confirmation`,
        detail:
          neverCount > 0
            ? `${neverCount} never confirmed • ${overdueRules.slice(0, 2).map(r => r.code).join(', ')}`
            : `Review overdue (> ${rateSettings.reviewReminderMonths} mo): ${overdueRules.slice(0, 2).map(r => r.code).join(', ')}`,
        severity: 'warning',
        targetSubModule: 'acc-rules',
      });
    }
  }

  const alertCounts: Record<AccDashboardAlertItem['category'], number> = {
    PDC_MATURING: 0,
    OVERDUE_AR: 0,
    UNRECONCILED_BANK: 0,
    PENDING_APPROVAL: 0,
    PERIOD_CLOSE_DUE: 0,
    TAX_DEADLINE: 0,
    EOSB_GAP: 0,
    UNPOSTED_PAYROLL: 0,
    UNREVIEWED_RULES: 0,
  };
  alerts.forEach(a => {
    alertCounts[a.category] = (alertCounts[a.category] || 0) + 1;
  });

  const sevRank: Record<AccDashboardAlertSeverity, number> = { critical: 0, warning: 1, info: 2 };
  alerts.sort((a, b) => sevRank[a.severity] - sevRank[b.severity]);

  return {
    fiscalYear,
    periodLabel,
    asOfDate,
    kpis: {
      cashAndBankQAR,
      receivablesArQAR,
      payablesApQAR,
      revenueMtdQAR: mtdPnl.revenue,
      revenueYtdQAR: ytdPnl.revenue,
      expensesYtdQAR,
      netProfitYtdQAR: ytdPnl.netProfit,
      workingCapitalQAR,
    },
    charts: {
      monthlyRevExp,
      cashTrend,
      topCustomers,
      topSuppliers,
      expenseBreakdown,
      arAgeingBuckets,
      budgetVsActual,
    },
    alerts,
    alertCounts,
  };
}

export function resolveYtdTargetPeriod(fiscalYear: AccFiscalYear | null, periods: AccPeriod[]): AccPeriod | null {
  if (!fiscalYear) return null;
  const fyPeriods = periods
    .filter(p => p.fiscalYearId === fiscalYear.id)
    .sort((a, b) => a.periodNumber - b.periodNumber);
  if (!fyPeriods.length) return null;
  const ytdCount = resolveYtdMonthCount(fyPeriods.map(p => p.monthKey));
  return fyPeriods[Math.min(fyPeriods.length - 1, Math.max(0, ytdCount - 1))];
}
