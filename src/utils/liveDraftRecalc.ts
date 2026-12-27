/**
 * Pure helper for Task 2:
 * Recalculates Draft invoices when live approved timesheet hours change,
 * preserving manual adjustments, retention, advances, PO ref, and notes.
 * NEVER modifies Issued, Partially Paid, Paid, or Cancelled invoices.
 */
import type { MonthlyInvoiceRecord } from '../types/operationsTypes';
import { recalculateInvoiceTotals } from './monthlyInvoiceEngine';
import { roundMoney2 } from './clientRegisterUtils';
import { roundHours } from './timesheetEngine';

export interface DraftInvoiceDiffItem {
  invoiceId: string;
  invoiceNo: string;
  clientId: string;
  clientName: string;
  previousHours: number;
  freshHours: number;
  previousSubtotalQAR: number;
  freshSubtotalQAR: number;
  updatedDraft: MonthlyInvoiceRecord;
}

function sumLineHours(inv: Pick<MonthlyInvoiceRecord, 'lines'>): number {
  return roundHours((inv.lines || []).reduce((acc, l) => acc + (Number(l.totalHours) || 0), 0));
}

function draftKey(inv: Pick<MonthlyInvoiceRecord, 'periodKey' | 'clientId' | 'siteFilterId'>): string {
  return `${inv.periodKey}__${inv.clientId}__${inv.siteFilterId || '__all__'}`;
}

/**
 * Compares existing saved Draft invoices against freshly computed drafts from live synced timesheets.
 * Returns only Draft invoices whose hours or line subtotals changed.
 * Issued / Partially Paid / Paid / Cancelled invoices are strictly ignored.
 */
export function detectDraftInvoiceHourChanges(
  savedInvoices: MonthlyInvoiceRecord[],
  freshDrafts: MonthlyInvoiceRecord[],
  actorName: string = 'Live Sync',
  actorRole: string = 'System',
  nowIso: string = new Date().toISOString()
): DraftInvoiceDiffItem[] {
  const freshByKey = new Map<string, MonthlyInvoiceRecord>();
  for (const fd of freshDrafts) {
    freshByKey.set(draftKey(fd), fd);
  }

  const diffs: DraftInvoiceDiffItem[] = [];

  for (const saved of savedInvoices) {
    // Strictly never touch finalized / issued / paid / cancelled invoices!
    if (saved.status !== 'Draft') continue;

    const fresh = freshByKey.get(draftKey(saved));
    if (!fresh) continue;

    const prevHours = sumLineHours(saved);
    const freshHours = sumLineHours(fresh);
    const prevSub = roundMoney2(saved.subtotalLinesQAR || 0);
    const freshSub = roundMoney2(fresh.subtotalLinesQAR || 0);
    const linesCountChanged = (saved.lines?.length || 0) !== (fresh.lines?.length || 0);

    if (
      !linesCountChanged &&
      Math.abs(prevHours - freshHours) < 0.005 &&
      Math.abs(prevSub - freshSub) < 0.005
    ) {
      continue;
    }

    const totals = recalculateInvoiceTotals({
      lines: fresh.lines,
      manualAdjustments: saved.manualAdjustments || [],
      retentionPercent: saved.retentionPercent,
      retentionDeductionQAR: saved.retentionDeductionQAR,
      advanceDeductionQAR: saved.advanceDeductionQAR,
      amountPaidQAR: saved.amountPaidQAR,
      creditedAmountQAR: saved.creditedAmountQAR,
    });

    const updatedDraft: MonthlyInvoiceRecord = {
      ...saved,
      lines: fresh.lines,
      siteSubtotals: totals.siteSubtotals,
      designationSubtotals: totals.designationSubtotals,
      subtotalLinesQAR: totals.subtotalLinesQAR,
      adjustmentsNetQAR: totals.adjustmentsNetQAR,
      grossTotalQAR: totals.grossTotalQAR,
      retentionDeductionQAR: totals.retentionDeductionQAR,
      advanceDeductionQAR: totals.advanceDeductionQAR,
      netReceivableQAR: totals.netReceivableQAR,
      balanceDueQAR: totals.balanceDueQAR,
      estimatedWageCostQAR: totals.estimatedWageCostQAR,
      exceptions: fresh.exceptions,
      updatedAt: nowIso,
      updatedBy: actorName,
      auditLog: [
        ...(saved.auditLog || []),
        {
          id: `aud_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          actorName,
          actorRole,
          action: 'UPDATED',
          summary: `Draft refreshed from live approved hours (${prevHours.toFixed(2)}h -> ${freshHours.toFixed(2)}h, QAR ${prevSub.toFixed(2)} -> QAR ${freshSub.toFixed(2)}).`,
        },
      ],
    };

    diffs.push({
      invoiceId: saved.id,
      invoiceNo: saved.invoiceNo,
      clientId: saved.clientId,
      clientName: saved.clientName,
      previousHours: prevHours,
      freshHours,
      previousSubtotalQAR: prevSub,
      freshSubtotalQAR: freshSub,
      updatedDraft,
    });
  }

  return diffs;
}
