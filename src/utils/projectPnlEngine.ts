/**
 * Pure engine for Task C: Project Profit and Loss.
 *
 * Rules:
 * - Revenue = Issued / Partially Paid / Paid Monthly Invoices LESS Credit Notes.
 * - Direct Costs = non-overhead Project Cost records.
 * - Allocated Overhead = overhead Project Cost records.
 * - Profit = Revenue - Direct Costs - Allocated Overhead.
 * - Margin % = (Profit / Revenue) * 100 (0 when Revenue == 0).
 * - Unbilled Approved Hours are returned SEPARATELY as a memo figure — NEVER included in Revenue.
 * - Every figure links to its exact drill-down source records.
 */
import type { CompanyProject } from '../types';
import type {
  DesignationRateRecord,
  MonthlyInvoiceCreditNoteRecord,
  MonthlyInvoiceRecord,
  TimesheetRecord,
} from '../types/operationsTypes';
import type { ProjectCostRecord } from '../types/projectFinanceTypes';
import { resolveEffectiveDesignationRate } from './clientRegisterUtils';
import { isTimesheetLineClientApproved, resolveProjectRef } from './projectCostEngine';
import { roundQAR } from './qatarDateMoney';

export interface UnbilledApprovedLineDrilldown {
  timesheetId: string;
  lineId: string;
  empNo: string;
  employeeName: string;
  date: string;
  clientId: string;
  clientName: string;
  siteId: string;
  siteName: string;
  designation: string;
  hours: number;
  estimatedRateQAR: number;
  estimatedValueQAR: number;
}

export interface ProjectPnlRow {
  projectId: string;
  projectName: string;
  projectCode: string;
  periodLabel: string;
  grossInvoicedQAR: number;
  creditNotesQAR: number;
  revenueQAR: number;
  directCostsQAR: number;
  allocatedOverheadQAR: number;
  totalCostsQAR: number;
  grossProfitQAR: number;
  netProfitQAR: number;
  marginPct: number;
  /** SEPARATE memo only — NOT included in revenueQAR */
  unbilledApprovedHours: number;
  unbilledEstimatedValueQAR: number;
  // Drill-down source arrays
  revenueInvoices: MonthlyInvoiceRecord[];
  creditNotes: MonthlyInvoiceCreditNoteRecord[];
  directCostRecords: ProjectCostRecord[];
  overheadCostRecords: ProjectCostRecord[];
  unbilledLines: UnbilledApprovedLineDrilldown[];
}

export interface ProjectPnlReport {
  rows: ProjectPnlRow[];
  totals: {
    grossInvoicedQAR: number;
    creditNotesQAR: number;
    revenueQAR: number;
    directCostsQAR: number;
    allocatedOverheadQAR: number;
    totalCostsQAR: number;
    grossProfitQAR: number;
    netProfitQAR: number;
    marginPct: number;
    unbilledApprovedHours: number;
    unbilledEstimatedValueQAR: number;
  };
}

const REVENUE_STATUSES = new Set(['Issued', 'Partially Paid', 'Paid']);

export function computeProjectPnlReport(params: {
  projects: CompanyProject[];
  invoices: MonthlyInvoiceRecord[];
  creditNotes: MonthlyInvoiceCreditNoteRecord[];
  projectCosts: ProjectCostRecord[];
  timesheets: TimesheetRecord[];
  designationRates: DesignationRateRecord[];
  mode: 'monthly' | 'to-date';
  month: string; // YYYY-MM (used when mode === 'monthly', or upper bound for 'to-date')
}): ProjectPnlReport {
  const { projects, invoices, creditNotes, projectCosts, timesheets, designationRates, mode, month } = params;

  const projectCodeMap = new Map(projects.map(p => [p.id, p.code]));
  const bucketMap = new Map<string, ProjectPnlRow>();

  const ensureBucket = (projectId: string, projectName: string): ProjectPnlRow => {
    let row = bucketMap.get(projectId);
    if (!row) {
      row = {
        projectId,
        projectName,
        projectCode: projectCodeMap.get(projectId) || '—',
        periodLabel: mode === 'monthly' ? month : `To Date (${month})`,
        grossInvoicedQAR: 0,
        creditNotesQAR: 0,
        revenueQAR: 0,
        directCostsQAR: 0,
        allocatedOverheadQAR: 0,
        totalCostsQAR: 0,
        grossProfitQAR: 0,
        netProfitQAR: 0,
        marginPct: 0,
        unbilledApprovedHours: 0,
        unbilledEstimatedValueQAR: 0,
        revenueInvoices: [],
        creditNotes: [],
        directCostRecords: [],
        overheadCostRecords: [],
        unbilledLines: [],
      };
      bucketMap.set(projectId, row);
    }
    return row;
  };

  // Seed all active/existing projects so even zero-activity projects appear
  for (const p of projects) {
    ensureBucket(p.id, p.name);
  }

  const periodMatches = (periodKey: string) =>
    mode === 'monthly' ? periodKey === month : periodKey <= month;

  // Build map of invoiced line refs so unbilled approved hours don't double-count billed lines
  const invoicedLineRefs = new Set<string>();
  const invoiceProjectMap = new Map<string, { projectId: string; projectName: string }>();

  for (const inv of invoices) {
    if (!REVENUE_STATUSES.has(inv.status)) continue;
    for (const ln of inv.lines || []) {
      for (const ref of ln.sourceRefs || []) {
        invoicedLineRefs.add(`${ref.timesheetId}::${ref.lineId}`);
      }
    }
    const proj = resolveProjectRef(projects, inv.projectName || inv.siteFilterName || inv.projectCode || inv.clientName);
    invoiceProjectMap.set(inv.id, proj);

    if (!periodMatches(inv.periodKey)) continue;
    const row = ensureBucket(proj.projectId, proj.projectName);
    const invAmount = roundQAR(Number(inv.grossTotalQAR || inv.netReceivableQAR || 0));
    row.grossInvoicedQAR = roundQAR(row.grossInvoicedQAR + invAmount);
    row.revenueInvoices.push(inv);
  }

  // Credit notes reduce Revenue
  for (const cn of creditNotes) {
    const cnMonth = String(cn.creditDate || '').slice(0, 7);
    if (!periodMatches(cnMonth)) continue;
    const proj = invoiceProjectMap.get(cn.invoiceId) || resolveProjectRef(projects, cn.clientName);
    const row = ensureBucket(proj.projectId, proj.projectName);
    const amt = roundQAR(Number(cn.amountQAR || 0));
    row.creditNotesQAR = roundQAR(row.creditNotesQAR + amt);
    row.creditNotes.push(cn);
  }

  // Project costs split into Direct Costs vs Allocated Overhead
  for (const cost of projectCosts) {
    if (!periodMatches(cost.month)) continue;
    const row = ensureBucket(cost.projectId, cost.projectName);
    const amt = roundQAR(Number(cost.amountQAR || 0));
    if (cost.isOverhead) {
      row.allocatedOverheadQAR = roundQAR(row.allocatedOverheadQAR + amt);
      row.overheadCostRecords.push(cost);
    } else {
      row.directCostsQAR = roundQAR(row.directCostsQAR + amt);
      row.directCostRecords.push(cost);
    }
  }

  // Unbilled Approved Hours — strictly separate memo, NOT revenue!
  for (const ts of timesheets) {
    if (!periodMatches(ts.periodKey)) continue;
    for (const ln of ts.lines || []) {
      const refKey = `${ts.id}::${ln.id}`;
      if (invoicedLineRefs.has(refKey) || ln.invoicedInvoiceId) continue;

      const isClientApproved = isTimesheetLineClientApproved(ts, ln);
      if (!isClientApproved) continue;

      const nHrs = Number(ln.normalHours || 0);
      const nOt = Number(ln.normalOtHours || 0);
      const niOt = Number(ln.nightOtHours || 0);
      const fOt = Number(ln.fridayOtHours || 0);
      const hOt = Number(ln.holidayOtHours || 0);
      const totalHrs = roundQAR(nHrs + nOt + niOt + fOt + hOt);
      if (totalHrs <= 0) continue;

      const proj = resolveProjectRef(projects, ln.siteName || ln.clientName);
      const row = ensureBucket(proj.projectId, proj.projectName);
      const clientId = ln.clientId || ts.primaryClientId || '';

      const rateRec = resolveEffectiveDesignationRate(
        designationRates,
        clientId,
        ln.siteId || undefined,
        ts.designation,
        ln.date
      );
      const baseRate = rateRec ? Number(rateRec.normalRateQAR || 0) : 0;
      const estVal = rateRec
        ? roundQAR(
            nHrs * baseRate +
              nOt * Number(rateRec.normalOtRateQAR || baseRate * 1.25) +
              niOt * Number(rateRec.nightOtRateQAR || baseRate * 1.5) +
              fOt * Number(rateRec.fridayOtRateQAR || baseRate * 1.5) +
              hOt * Number(rateRec.holidayOtRateQAR || baseRate * 1.5)
          )
        : 0;

      row.unbilledApprovedHours = roundQAR(row.unbilledApprovedHours + totalHrs);
      row.unbilledEstimatedValueQAR = roundQAR(row.unbilledEstimatedValueQAR + estVal);
      row.unbilledLines.push({
        timesheetId: ts.id,
        lineId: ln.id,
        empNo: ts.empNo,
        employeeName: ts.employeeName,
        date: ln.date,
        clientId,
        clientName: ln.clientName || ts.primaryClientName || '',
        siteId: ln.siteId || '',
        siteName: ln.siteName || '',
        designation: ts.designation,
        hours: totalHrs,
        estimatedRateQAR: roundQAR(baseRate),
        estimatedValueQAR: estVal,
      });
    }
  }

  // Finalize profit & margin calculations
  const rows = Array.from(bucketMap.values())
    .map(r => {
      const revenueQAR = roundQAR(r.grossInvoicedQAR - r.creditNotesQAR);
      const totalCostsQAR = roundQAR(r.directCostsQAR + r.allocatedOverheadQAR);
      const grossProfitQAR = roundQAR(revenueQAR - r.directCostsQAR);
      const netProfitQAR = roundQAR(revenueQAR - totalCostsQAR);
      const marginPct = revenueQAR > 0 ? roundQAR((netProfitQAR / revenueQAR) * 100) : 0;
      return {
        ...r,
        revenueQAR,
        totalCostsQAR,
        grossProfitQAR,
        netProfitQAR,
        marginPct,
      };
    })
    .sort((a, b) => b.revenueQAR - a.revenueQAR || b.totalCostsQAR - a.totalCostsQAR || a.projectName.localeCompare(b.projectName));

  const totGross = roundQAR(rows.reduce((s, r) => s + r.grossInvoicedQAR, 0));
  const totCredit = roundQAR(rows.reduce((s, r) => s + r.creditNotesQAR, 0));
  const totRev = roundQAR(totGross - totCredit);
  const totDirect = roundQAR(rows.reduce((s, r) => s + r.directCostsQAR, 0));
  const totOverhead = roundQAR(rows.reduce((s, r) => s + r.allocatedOverheadQAR, 0));
  const totCosts = roundQAR(totDirect + totOverhead);
  const totGrossProfit = roundQAR(totRev - totDirect);
  const totNetProfit = roundQAR(totRev - totCosts);

  return {
    rows,
    totals: {
      grossInvoicedQAR: totGross,
      creditNotesQAR: totCredit,
      revenueQAR: totRev,
      directCostsQAR: totDirect,
      allocatedOverheadQAR: totOverhead,
      totalCostsQAR: totCosts,
      grossProfitQAR: totGrossProfit,
      netProfitQAR: totNetProfit,
      marginPct: totRev > 0 ? roundQAR((totNetProfit / totRev) * 100) : 0,
      unbilledApprovedHours: roundQAR(rows.reduce((s, r) => s + r.unbilledApprovedHours, 0)),
      unbilledEstimatedValueQAR: roundQAR(rows.reduce((s, r) => s + r.unbilledEstimatedValueQAR, 0)),
    },
  };
}
