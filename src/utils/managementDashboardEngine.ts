/**
 * Pure engine for Task A: Management Dashboard (Management & Finance roles only).
 *
 * Guarantees:
 * - AR balances & ageing come directly from Accounts (`computeArAgeing` over `acc_ar_invoices` + `acc_ar_receipts`).
 * - AP balances & ageing come directly from Accounts (`computeApAgeing` over `acc_ap_bills` + `acc_ap_payments`).
 * - So Receivables, Overdue, Payables, and Ageing ALWAYS reconcile exactly with the Accounts module.
 * - Unbilled Approved Hours are displayed separately and NEVER counted as revenue.
 */
import type { CompanyProject, Vendor } from '../types';
import type {
  AccApBill,
  AccApPayment,
  AccArInvoice,
  AccArReceipt,
  AccCustomer,
  AccVendorProfile,
} from '../services/accounting/accountingTypes';
import { computeArAgeing } from '../services/accounting/arService';
import { computeApAgeing } from '../services/accounting/apService';
import type {
  DesignationRateRecord,
  MonthlyInvoiceCreditNoteRecord,
  MonthlyInvoiceRecord,
  TimesheetRecord,
} from '../types/operationsTypes';
import type {
  InvoiceTrackerEntryRecord,
  InvoiceTrackerStage,
  LegalRecoveryCaseRecord,
  ProjectCostRecord,
} from '../types/projectFinanceTypes';
import { isTimesheetLineClientApproved } from './projectCostEngine';
import { computeProjectPnlReport, type ProjectPnlRow } from './projectPnlEngine';
import { diffDaysISO, roundQAR } from './qatarDateMoney';

export interface InvoiceTrackerRow {
  invoice: MonthlyInvoiceRecord;
  tracker?: InvoiceTrackerEntryRecord;
  stage: InvoiceTrackerStage;
  daysOutstanding: number;
  isOverdue: boolean;
  submittedDate?: string;
  receivedBy?: string;
  acknowledgedDate?: string;
  acknowledgedBy?: string;
  disputeReason?: string;
  followUpNotes?: string;
}

export interface ClientArAgeingSummaryRow {
  customerId: string;
  customerName: string;
  current: number;
  d0_30: number; // current + d1_30 (or keep separate current + 1-30 inside breakdown)
  d1_30: number;
  d31_60: number;
  d61_90: number;
  d90Plus: number;
  totalReceivable: number;
  overdueTotal: number;
  unallocatedAdvances: number;
  retentionBalance: number;
  openInvoiceCount: number;
}

export interface SupplierApAgeingSummaryRow {
  vendorId: string;
  vendorName: string;
  current: number;
  d1_30: number;
  d31_60: number;
  d61_90: number;
  d90Plus: number;
  totalPayable: number;
  overdueTotal: number;
  unallocatedAdvances: number;
  earliestDueDate?: string;
  openBillCount: number;
}

export interface PendingClientApprovalRow {
  timesheetId: string;
  empNo: string;
  employeeName: string;
  periodKey: string;
  clientId: string;
  clientName: string;
  siteName: string;
  status: string;
  hours: number;
}

export function resolveInvoiceTrackerStage(
  invoice: MonthlyInvoiceRecord,
  tracker?: InvoiceTrackerEntryRecord,
  recoveryCase?: LegalRecoveryCaseRecord
): InvoiceTrackerStage {
  if (invoice.status === 'Paid') return 'Paid';
  if (invoice.status === 'Partially Paid') return 'Partially Paid';
  if (tracker?.isDisputed || recoveryCase?.isDisputed) return 'Disputed';
  if (invoice.status === 'Draft') return 'Draft';
  if (invoice.status === 'Approved') return 'Approved';
  if (tracker?.acknowledged) return 'Acknowledged';
  if (tracker?.submittedToClient) return 'Submitted to client';
  return 'Issued';
}

export interface ManagementDashboardResult {
  kpis: {
    revenueQAR: number;
    costQAR: number;
    profitQAR: number;
    marginPct: number;
    receivablesQAR: number;
    overdueReceivablesQAR: number;
    payablesQAR: number;
    overduePayablesQAR: number;
    unbilledApprovedHours: number;
    unbilledEstimatedValueQAR: number;
  };
  invoiceTrackerRows: InvoiceTrackerRow[];
  arAgeingRows: ClientArAgeingSummaryRow[];
  arTotals: {
    current: number;
    d0_30: number;
    d31_60: number;
    d61_90: number;
    d90Plus: number;
    totalReceivable: number;
    overdueTotal: number;
    unallocatedAdvances: number;
    retentionBalance: number;
  };
  apAgeingRows: SupplierApAgeingSummaryRow[];
  apTotals: {
    current: number;
    d1_30: number;
    d31_60: number;
    d61_90: number;
    d90Plus: number;
    totalPayable: number;
    overdueTotal: number;
    unallocatedAdvances: number;
  };
  projectProfitRanking: ProjectPnlRow[];
  lossMakingProjects: ProjectPnlRow[];
  activeLegalCases: Array<{
    caseRecord: LegalRecoveryCaseRecord;
    overdueDays: number;
  }>;
  timesheetsAwaitingApproval: PendingClientApprovalRow[];
}

export function computeManagementDashboardData(params: {
  fromMonth: string; // YYYY-MM
  toMonth: string;   // YYYY-MM
  clientFilterId: string; // 'ALL' or clientId
  projectFilterId: string; // 'ALL' or projectId
  todayISO: string;
  projects: CompanyProject[];
  invoices: MonthlyInvoiceRecord[];
  creditNotes: MonthlyInvoiceCreditNoteRecord[];
  trackerEntries: InvoiceTrackerEntryRecord[];
  projectCosts: ProjectCostRecord[];
  timesheets: TimesheetRecord[];
  designationRates: DesignationRateRecord[];
  legalCases: LegalRecoveryCaseRecord[];
  // Exact Accounts sub-ledger sources
  accCustomers: AccCustomer[];
  arInvoices: AccArInvoice[];
  arReceipts: AccArReceipt[];
  vendors: Vendor[];
  vendorProfiles: AccVendorProfile[];
  apBills: AccApBill[];
  apPayments: AccApPayment[];
}): ManagementDashboardResult {
  const {
    fromMonth,
    toMonth,
    clientFilterId,
    projectFilterId,
    todayISO,
    projects,
    invoices,
    creditNotes,
    trackerEntries,
    projectCosts,
    timesheets,
    designationRates,
    legalCases,
    accCustomers,
    arInvoices,
    arReceipts,
    vendors,
    vendorProfiles,
    apBills,
    apPayments,
  } = params;

  const inRange = (ym: string) => {
    const m = String(ym || '').slice(0, 7);
    if (!m) return false;
    if (fromMonth && m < fromMonth) return false;
    if (toMonth && m > toMonth) return false;
    return true;
  };

  // Filter operational datasets by date range + client + project
  const filteredInvoices = invoices.filter(inv => {
    if (!inRange(inv.periodKey)) return false;
    if (clientFilterId !== 'ALL' && inv.clientId !== clientFilterId) return false;
    return true;
  });

  const filteredCreditNotes = creditNotes.filter(cn => {
    if (!inRange(cn.creditDate)) return false;
    if (clientFilterId !== 'ALL' && cn.clientId !== clientFilterId) return false;
    return true;
  });

  const filteredCosts = projectCosts.filter(c => {
    if (!inRange(c.month)) return false;
    if (projectFilterId !== 'ALL' && c.projectId !== projectFilterId) return false;
    return true;
  });

  const filteredTimesheets = timesheets.filter(ts => inRange(ts.periodKey));

  // Project P&L across range
  const pnlRange = computeProjectPnlReport({
    projects: projectFilterId === 'ALL' ? projects : projects.filter(p => p.id === projectFilterId),
    invoices: filteredInvoices.filter(i => i.status !== 'Cancelled'),
    creditNotes: filteredCreditNotes,
    projectCosts: filteredCosts,
    timesheets: filteredTimesheets,
    designationRates,
    mode: 'to-date',
    month: toMonth || '9999-12',
  });

  const scopedPnlRows = pnlRange.rows.filter(r =>
    projectFilterId === 'ALL' ? true : r.projectId === projectFilterId
  );

  const revenueQAR = roundQAR(scopedPnlRows.reduce((s, r) => s + r.revenueQAR, 0));
  const costQAR = roundQAR(scopedPnlRows.reduce((s, r) => s + r.totalCostsQAR, 0));
  const profitQAR = roundQAR(revenueQAR - costQAR);
  const marginPct = revenueQAR > 0 ? roundQAR((profitQAR / revenueQAR) * 100) : 0;
  const unbilledApprovedHours = roundQAR(scopedPnlRows.reduce((s, r) => s + r.unbilledApprovedHours, 0));
  const unbilledEstimatedValueQAR = roundQAR(scopedPnlRows.reduce((s, r) => s + r.unbilledEstimatedValueQAR, 0));

  // AR Ageing DIRECTLY from Accounts engine
  const arRaw = computeArAgeing({
    customers: accCustomers,
    invoices: arInvoices,
    receipts: arReceipts,
    asOfDate: todayISO,
  });

  const arAgeingRows: ClientArAgeingSummaryRow[] = arRaw.rows
    .map(r => {
      const d90Plus = roundQAR(r.d91_120 + r.over120);
      const overdueTotal = roundQAR(r.d1_30 + r.d31_60 + r.d61_90 + d90Plus);
      return {
        customerId: r.customer.id,
        customerName: r.customer.nameEn,
        current: r.current,
        d0_30: roundQAR(r.current + r.d1_30),
        d1_30: r.d1_30,
        d31_60: r.d31_60,
        d61_90: r.d61_90,
        d90Plus,
        totalReceivable: r.totalReceivable,
        overdueTotal,
        unallocatedAdvances: r.unallocatedAdvances,
        retentionBalance: r.retentionBalance,
        openInvoiceCount: r.openInvoiceCount,
      };
    })
    .filter(r => Math.abs(r.totalReceivable) > 0.004 || Math.abs(r.unallocatedAdvances) > 0.004 || r.openInvoiceCount > 0)
    .sort((a, b) => b.totalReceivable - a.totalReceivable);

  const arTotalsD90Plus = roundQAR(arRaw.totals.d91_120 + arRaw.totals.over120);
  const arTotalsOverdue = roundQAR(arRaw.totals.d1_30 + arRaw.totals.d31_60 + arRaw.totals.d61_90 + arTotalsD90Plus);

  // AP Ageing DIRECTLY from Accounts engine + earliest due date per supplier
  const apRaw = computeApAgeing({
    vendors,
    profiles: vendorProfiles,
    bills: apBills,
    payments: apPayments,
    asOfDate: todayISO,
  });

  const earliestDueMap = new Map<string, string>();
  for (const b of apBills) {
    if (b.status === 'Reversed' || b.status === 'Paid') continue;
    if (Math.abs(b.balancePayableQAR || 0) < 0.005) continue;
    const prev = earliestDueMap.get(b.vendorId);
    if (!prev || b.dueDate < prev) earliestDueMap.set(b.vendorId, b.dueDate);
  }

  const apAgeingRows: SupplierApAgeingSummaryRow[] = apRaw.rows
    .map(r => {
      const d90Plus = roundQAR(r.d91_120 + r.over120);
      const overdueTotal = roundQAR(r.d1_30 + r.d31_60 + r.d61_90 + d90Plus);
      return {
        vendorId: r.vendor.id,
        vendorName: r.vendor.name,
        current: r.current,
        d1_30: r.d1_30,
        d31_60: r.d31_60,
        d61_90: r.d61_90,
        d90Plus,
        totalPayable: r.totalPayable,
        overdueTotal,
        unallocatedAdvances: r.unallocatedAdvances,
        earliestDueDate: earliestDueMap.get(r.vendor.id),
        openBillCount: r.openBillCount,
      };
    })
    .filter(r => Math.abs(r.totalPayable) > 0.004 || Math.abs(r.unallocatedAdvances) > 0.004 || r.openBillCount > 0)
    .sort((a, b) => b.totalPayable - a.totalPayable);

  const apTotalsD90Plus = roundQAR(apRaw.totals.d91_120 + apRaw.totals.over120);
  const apTotalsOverdue = roundQAR(apRaw.totals.d1_30 + apRaw.totals.d31_60 + apRaw.totals.d61_90 + apTotalsD90Plus);

  // Invoice Tracker rows (8 stages)
  const trackerMap = new Map(trackerEntries.map(t => [t.invoiceId, t]));
  const caseMap = new Map(legalCases.map(c => [c.invoiceId, c]));

  const invoiceTrackerRows: InvoiceTrackerRow[] = filteredInvoices
    .filter(inv => inv.status !== 'Cancelled')
    .filter(inv => {
      if (projectFilterId === 'ALL') return true;
      const proj = projects.find(p => p.id === projectFilterId);
      if (!proj) return true;
      const hay = `${inv.projectName || ''} ${inv.projectCode || ''} ${inv.siteFilterName || ''}`.toLowerCase();
      return hay.includes(proj.name.toLowerCase()) || hay.includes(proj.code.toLowerCase());
    })
    .map(inv => {
      const tracker = trackerMap.get(inv.id);
      const rc = caseMap.get(inv.id);
      const stage = resolveInvoiceTrackerStage(inv, tracker, rc);
      const refDate = inv.status === 'Paid' ? inv.updatedAt.slice(0, 10) : todayISO;
      const daysOutstanding = Math.max(0, diffDaysISO(inv.invoiceDate, refDate) ?? 0);
      const isOverdue = inv.status !== 'Paid' && inv.balanceDueQAR > 0.005 && (diffDaysISO(inv.dueDate, todayISO) ?? 0) > 0;
      return {
        invoice: inv,
        tracker,
        stage,
        daysOutstanding,
        isOverdue,
        submittedDate: tracker?.submittedDate,
        receivedBy: tracker?.receivedBy,
        acknowledgedDate: tracker?.acknowledgedDate,
        acknowledgedBy: tracker?.acknowledgedBy,
        disputeReason: tracker?.disputeReason || rc?.disputeReason,
        followUpNotes: tracker?.followUpNotes,
      };
    })
    .sort((a, b) => b.daysOutstanding - a.daysOutstanding);

  // Project ranking & loss-making projects
  const projectProfitRanking = [...scopedPnlRows]
    .filter(r => r.revenueQAR !== 0 || r.totalCostsQAR !== 0 || r.unbilledApprovedHours > 0)
    .sort((a, b) => b.netProfitQAR - a.netProfitQAR);

  const lossMakingProjects = projectProfitRanking
    .filter(r => r.netProfitQAR < -0.005)
    .sort((a, b) => a.netProfitQAR - b.netProfitQAR);

  // Active Legal Recovery cases (exclude Recovered & Written Off)
  const activeLegalCases = legalCases
    .filter(c => c.stage !== 'Recovered' && c.stage !== 'Written Off')
    .filter(c => (clientFilterId === 'ALL' ? true : c.clientId === clientFilterId))
    .map(c => ({
      caseRecord: c,
      overdueDays: Math.max(0, diffDaysISO(c.dueDate, todayISO) ?? 0),
    }))
    .sort((a, b) => b.overdueDays - a.overdueDays);

  // Timesheets awaiting client approval
  const pendingApprovalMap = new Map<string, PendingClientApprovalRow>();
  for (const ts of filteredTimesheets) {
    for (const ln of ts.lines || []) {
      const cid = ln.clientId || ts.primaryClientId || '';
      if (clientFilterId !== 'ALL' && cid !== clientFilterId) continue;
      if (isTimesheetLineClientApproved(ts, ln)) continue;
      const hrs =
        Number(ln.normalHours || 0) +
        Number(ln.normalOtHours || 0) +
        Number(ln.nightOtHours || 0) +
        Number(ln.fridayOtHours || 0) +
        Number(ln.holidayOtHours || 0);
      if (hrs <= 0) continue;
      const key = `${ts.id}::${cid}`;
      const existing = pendingApprovalMap.get(key);
      if (existing) {
        existing.hours = roundQAR(existing.hours + hrs);
      } else {
        const clientApprovalStatus = cid && ts.clientApprovals?.[cid]?.status;
        pendingApprovalMap.set(key, {
          timesheetId: ts.id,
          empNo: ts.empNo,
          employeeName: ts.employeeName,
          periodKey: ts.periodKey,
          clientId: cid,
          clientName: ln.clientName || ts.primaryClientName || '—',
          siteName: ln.siteName || '—',
          status: clientApprovalStatus || ts.status,
          hours: roundQAR(hrs),
        });
      }
    }
  }

  return {
    kpis: {
      revenueQAR,
      costQAR,
      profitQAR,
      marginPct,
      receivablesQAR: arRaw.totals.totalReceivable,
      overdueReceivablesQAR: arTotalsOverdue,
      payablesQAR: apRaw.totals.totalPayable,
      overduePayablesQAR: apTotalsOverdue,
      unbilledApprovedHours,
      unbilledEstimatedValueQAR,
    },
    invoiceTrackerRows,
    arAgeingRows,
    arTotals: {
      current: arRaw.totals.current,
      d0_30: roundQAR(arRaw.totals.current + arRaw.totals.d1_30),
      d31_60: arRaw.totals.d31_60,
      d61_90: arRaw.totals.d61_90,
      d90Plus: arTotalsD90Plus,
      totalReceivable: arRaw.totals.totalReceivable,
      overdueTotal: arTotalsOverdue,
      unallocatedAdvances: arRaw.totals.unallocatedAdvances,
      retentionBalance: arRaw.totals.retentionBalance,
    },
    apAgeingRows,
    apTotals: {
      current: apRaw.totals.current,
      d1_30: apRaw.totals.d1_30,
      d31_60: apRaw.totals.d31_60,
      d61_90: apRaw.totals.d61_90,
      d90Plus: apTotalsD90Plus,
      totalPayable: apRaw.totals.totalPayable,
      overdueTotal: apTotalsOverdue,
      unallocatedAdvances: apRaw.totals.unallocatedAdvances,
    },
    projectProfitRanking,
    lossMakingProjects,
    activeLegalCases,
    timesheetsAwaitingApproval: Array.from(pendingApprovalMap.values()).sort(
      (a, b) => b.periodKey.localeCompare(a.periodKey) || a.clientName.localeCompare(b.clientName)
    ),
  };
}
