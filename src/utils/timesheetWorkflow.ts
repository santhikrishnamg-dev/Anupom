/**
 * Pure Timesheet Approval Workflow Engine (Task 1):
 * Status Ladder: Draft > Ready to Print > Sent to Client > Approved for Invoicing > Invoiced / Paid
 * - Maps legacy statuses ('Submitted', 'Supervisor Approved', 'Contractor Approved', 'Locked') cleanly.
 * - Strictly PER-CLIENT approval: approving Client A NEVER approves Client B.
 * - Requires Sent to Client + client signatory name + approval date + uploaded signed copy.
 * - Supports bulk approval for ONE client/project batch.
 * - Payroll requires ALL distinct clients with worked hours in the period to be approved.
 * - Reopening requires a reason and is blocked for invoiced or paid lines.
 */
import type {
  ClientAttachment,
  TimesheetAuditEntry,
  TimesheetClientApproval,
  TimesheetDisplayStatus,
  TimesheetRecord,
} from '../types/operationsTypes';
import { syncClientApprovalsMap, validateDayLineOverlaps } from './timesheetEngine';

export const WORKFLOW_STEPS: TimesheetDisplayStatus[] = [
  'Draft',
  'Ready to Print',
  'Sent to Client',
  'Approved for Invoicing',
  'Invoiced / Paid',
];

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function makeAudit(
  actorName: string,
  actorRole: string,
  action: TimesheetAuditEntry['action'],
  summary: string,
  extra?: { reason?: string; clientId?: string; timestamp?: string }
): TimesheetAuditEntry {
  return {
    id: `tsaud-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: extra?.timestamp || new Date().toISOString(),
    actorName,
    actorRole,
    action,
    summary,
    ...(extra?.reason ? { reason: extra.reason } : {}),
    ...(extra?.clientId ? { clientId: extra.clientId } : {}),
  };
}

/**
 * Returns distinct client IDs that have at least one Work line with hours > 0.
 */
export function getWorkedClientIds(sheet: TimesheetRecord): Array<{ clientId: string; clientName: string }> {
  const map = new Map<string, string>();
  for (const l of sheet.lines || []) {
    if (l.attendanceFlag !== 'Work' || (Number(l.totalHours) || 0) <= 0) continue;
    const cId = l.clientId || sheet.primaryClientId || '__unassigned__';
    if (!map.has(cId)) {
      map.set(cId, l.clientName || sheet.primaryClientName || 'Unassigned');
    }
  }
  if (map.size === 0) {
    for (const s of sheet.clientSummaries || []) {
      if ((Number(s.totalHours) || 0) > 0 && !map.has(s.clientId)) {
        map.set(s.clientId, s.clientName);
      }
    }
  }
  return Array.from(map.entries()).map(([clientId, clientName]) => ({ clientId, clientName }));
}

function isApprovalStatusApproved(status?: string): boolean {
  return status === 'Approved for Invoicing' || status === 'Contractor Approved';
}

function isLegacyWholeSheetApproved(status?: string): boolean {
  return status === 'Approved for Invoicing' || status === 'Contractor Approved' || status === 'Locked';
}

/**
 * Maps any sheet status (including legacy values) to the 5-step user-facing ladder:
 * Draft > Ready to Print > Sent to Client > Approved for Invoicing > Invoiced / Paid
 */
export function getDisplayTimesheetStatus(
  sheet: Pick<TimesheetRecord, 'status' | 'isInvoiced' | 'isPaid'>
): TimesheetDisplayStatus {
  if (sheet.isPaid || sheet.isInvoiced) return 'Invoiced / Paid';
  if (isLegacyWholeSheetApproved(sheet.status)) return 'Approved for Invoicing';
  if (sheet.status === 'Sent to Client') return 'Sent to Client';
  if (
    sheet.status === 'Ready to Print' ||
    sheet.status === 'Submitted' ||
    sheet.status === 'Supervisor Approved'
  ) {
    return 'Ready to Print';
  }
  return 'Draft';
}

/**
 * Maps a single client's status on a timesheet to the 5-step ladder.
 * Legacy fallback: if the whole sheet is Contractor Approved / Locked and this client has no explicit
 * non-approved entry, treat as Approved for Invoicing.
 */
export function getClientDisplayStatus(sheet: TimesheetRecord, clientId: string): TimesheetDisplayStatus {
  const clientLines = (sheet.lines || []).filter(
    l => (l.clientId || sheet.primaryClientId || '__unassigned__') === clientId
  );
  if (clientLines.some(l => Boolean(l.invoicedInvoiceId))) {
    return 'Invoiced / Paid';
  }
  if (sheet.isPaid) return 'Invoiced / Paid';

  const ap = sheet.clientApprovals?.[clientId];
  if (ap) {
    if (isApprovalStatusApproved(ap.status)) return 'Approved for Invoicing';
    if (ap.status === 'Sent to Client') return 'Sent to Client';
    if (ap.status === 'Ready to Print' || ap.status === 'Supervisor Approved') return 'Ready to Print';
    // Pending on client entry — fall back to sheet-level only for legacy whole-sheet approved status
    // when the sheet is explicitly 'Contractor Approved' / 'Locked' AND no sentToClientAt/printedAt on client?
    // NO! Per-client Pending MUST stay Pending if another client was approved!
    if (ap.printedAt) return 'Ready to Print';
    return 'Draft';
  }

  if (isLegacyWholeSheetApproved(sheet.status)) return 'Approved for Invoicing';
  if (sheet.status === 'Sent to Client') return 'Sent to Client';
  if (sheet.status === 'Ready to Print' || sheet.status === 'Submitted' || sheet.status === 'Supervisor Approved') {
    return 'Ready to Print';
  }
  return 'Draft';
}

/**
 * Strictly checks whether a SPECIFIC client's lines on a timesheet are approved for invoicing.
 * Client A being approved NEVER makes Client B approved!
 */
export function isClientApprovedForInvoicing(sheet: TimesheetRecord, clientId: string): boolean {
  if (!clientId) return false;
  const ap = sheet.clientApprovals?.[clientId];
  if (ap) {
    return isApprovalStatusApproved(ap.status);
  }
  // Backward-compatible fallback for legacy records created before clientApprovals existed
  const approvalKeys = Object.keys(sheet.clientApprovals || {});
  if (approvalKeys.length === 0 && isLegacyWholeSheetApproved(sheet.status)) {
    return true;
  }
  return false;
}

/**
 * Returns the list of client names whose worked lines are NOT yet approved for invoicing.
 * Used by Payroll to gate inclusion (must have ALL clients approved) and display clear exception text.
 */
export function getPendingUnapprovedClients(sheet: TimesheetRecord): Array<{ clientId: string; clientName: string }> {
  const worked = getWorkedClientIds(sheet);
  if (worked.length === 0) {
    return isLegacyWholeSheetApproved(sheet.status) ? [] : [{ clientId: '__unassigned__', clientName: 'Timesheet' }];
  }
  return worked.filter(c => !isClientApprovedForInvoicing(sheet, c.clientId));
}

/**
 * True ONLY when every distinct client with worked hours > 0 on the sheet is approved for invoicing.
 */
export function areAllClientsApprovedForInvoicing(sheet: TimesheetRecord): boolean {
  if (sheet.syncStatus === 'unsynced') return false;
  const worked = getWorkedClientIds(sheet);
  if (worked.length === 0) return isLegacyWholeSheetApproved(sheet.status);
  return worked.every(c => isClientApprovedForInvoicing(sheet, c.clientId));
}

/**
 * Returns true if the specific client's lines on this sheet have already been invoiced or paid.
 */
export function areClientLinesLockedByInvoiceOrPay(sheet: TimesheetRecord, clientId?: string): boolean {
  if (sheet.isPaid) return true;
  if (!clientId) {
    return Boolean(sheet.isInvoiced || (sheet.lines || []).some(l => Boolean(l.invoicedInvoiceId)));
  }
  return (sheet.lines || []).some(
    l => (l.clientId || sheet.primaryClientId || '__unassigned__') === clientId && Boolean(l.invoicedInvoiceId)
  );
}

/**
 * Records a print or download-for-approval event (user & timestamp).
 * Advances Draft -> Ready to Print without downgrading higher statuses.
 */
export function recordTimesheetPrintEvent(
  sheet: TimesheetRecord,
  actorName: string,
  actorRole: string,
  filterClientId?: string,
  actionLabel: string = 'Printed A4 copy for client approval',
  nowIso: string = new Date().toISOString()
): TimesheetRecord {
  const synced = syncClientApprovalsMap(sheet.clientSummaries || [], sheet.clientApprovals);
  const targetKeys = filterClientId ? [filterClientId] : Object.keys(synced);
  for (const key of targetKeys) {
    if (!synced[key]) continue;
    const prev = synced[key];
    synced[key] = {
      ...prev,
      status: prev.status === 'Pending' ? 'Ready to Print' : prev.status,
      printedAt: nowIso,
      printedBy: actorName,
    };
  }
  const nextStatus =
    sheet.status === 'Draft' || sheet.status === 'Submitted' || sheet.status === 'Supervisor Approved'
      ? 'Ready to Print'
      : sheet.status;

  return {
    ...sheet,
    status: nextStatus,
    clientApprovals: synced,
    printedAt: nowIso,
    printedBy: actorName,
    updatedAt: nowIso,
    updatedBy: actorName,
    auditLog: [
      ...(sheet.auditLog || []),
      makeAudit(
        actorName,
        actorRole,
        'PRINTED',
        `${actionLabel}${filterClientId ? ` (${synced[filterClientId]?.clientName || filterClientId})` : ''}.`,
        { clientId: filterClientId, timestamp: nowIso }
      ),
    ],
  };
}

/**
 * User-triggered transition to "Sent to Client" (for a single client or all pending clients on the sheet).
 */
export function markTimesheetSentToClient(
  sheet: TimesheetRecord,
  actorName: string,
  actorRole: string,
  clientId?: string,
  nowIso: string = new Date().toISOString()
): { ok: boolean; sheet?: TimesheetRecord; error?: string } {
  if (areClientLinesLockedByInvoiceOrPay(sheet, clientId)) {
    return { ok: false, error: 'Cannot change status: lines are already invoiced or paid.' };
  }
  if ((sheet.totals?.totalHours || 0) <= 0) {
    return { ok: false, error: 'Cannot send an empty timesheet (0.00 hours) to client.' };
  }
  const overlaps = validateDayLineOverlaps(sheet.lines || []);
  if (overlaps.length > 0) {
    return { ok: false, error: `Fix overlapping shift entries first (${overlaps[0]}).` };
  }

  const synced = syncClientApprovalsMap(sheet.clientSummaries || [], sheet.clientApprovals);
  const targets = clientId ? [clientId] : Object.keys(synced);
  let touched = 0;

  for (const key of targets) {
    const prev = synced[key];
    if (!prev || isApprovalStatusApproved(prev.status)) continue;
    synced[key] = {
      ...prev,
      status: 'Sent to Client',
      sentToClientAt: nowIso,
      sentToClientBy: actorName,
    };
    touched += 1;
  }

  if (clientId && touched === 0) {
    const existing = synced[clientId];
    if (existing && isApprovalStatusApproved(existing.status)) {
      return { ok: false, error: `${existing.clientName} is already approved for invoicing.` };
    }
    return { ok: false, error: 'Client not found on this timesheet.' };
  }

  const allSentOrApproved = Object.values(synced).every(
    a => a.status === 'Sent to Client' || isApprovalStatusApproved(a.status)
  );
  const nextStatus = isLegacyWholeSheetApproved(sheet.status)
    ? sheet.status
    : allSentOrApproved
    ? 'Sent to Client'
    : 'Ready to Print';

  const label = clientId ? synced[clientId]?.clientName || clientId : `${touched} client(s)`;
  return {
    ok: true,
    sheet: {
      ...sheet,
      status: nextStatus,
      clientApprovals: synced,
      sentToClientAt: nowIso,
      sentToClientBy: actorName,
      updatedAt: nowIso,
      updatedBy: actorName,
      auditLog: [
        ...(sheet.auditLog || []),
        makeAudit(actorName, actorRole, 'SENT_TO_CLIENT', `Marked sent to client (${label}).`, {
          clientId,
          timestamp: nowIso,
        }),
      ],
    },
  };
}

export interface ApproveClientLinesInput {
  sheet: TimesheetRecord;
  clientId: string;
  clientName?: string;
  signatoryName: string;
  approvalDate: string; // YYYY-MM-DD
  signedCopyAttachment: ClientAttachment;
  actorName: string;
  actorRole: string;
  remarks?: string;
  nowIso?: string;
}

/**
 * Strictly approves ONE client's lines on a timesheet for invoicing.
 * NEVER approves any other client on the same timesheet!
 * Requires:
 *  - Client status is "Sent to Client"
 *  - Client signatory name
 *  - Approval date (YYYY-MM-DD)
 *  - Uploaded signed copy attachment
 */
export function approveClientLinesForInvoicing(
  input: ApproveClientLinesInput
): { ok: boolean; sheet?: TimesheetRecord; allClientsApproved?: boolean; error?: string } {
  const {
    sheet,
    clientId,
    clientName,
    signatoryName,
    approvalDate,
    signedCopyAttachment,
    actorName,
    actorRole,
    remarks,
    nowIso = new Date().toISOString(),
  } = input;

  if (!clientId) {
    return { ok: false, error: 'Select a specific client to approve for invoicing.' };
  }
  if (clientId === '__unassigned__') {
    return { ok: false, error: 'Assign a client/contractor to these lines before approving for invoicing.' };
  }
  if (areClientLinesLockedByInvoiceOrPay(sheet, clientId)) {
    return { ok: false, error: 'These client lines are already invoiced or paid.' };
  }
  if ((sheet.totals?.totalHours || 0) <= 0) {
    return { ok: false, error: 'Cannot approve an empty timesheet (0.00 hours).' };
  }
  const overlaps = validateDayLineOverlaps(sheet.lines || []);
  if (overlaps.length > 0) {
    return { ok: false, error: `Cannot approve while overlapping entries exist (${overlaps[0]}).` };
  }

  const cleanSignatory = String(signatoryName || '').trim();
  if (!cleanSignatory) {
    return { ok: false, error: "Client's signatory name is required." };
  }
  const cleanDate = String(approvalDate || '').trim().slice(0, 10);
  if (!ISO_DATE_RE.test(cleanDate)) {
    return { ok: false, error: 'A valid approval date (YYYY-MM-DD) is required.' };
  }
  if (!signedCopyAttachment?.name || (!signedCopyAttachment.dataUrl && !signedCopyAttachment.url)) {
    return { ok: false, error: 'Upload of the signed copy is required before approving for invoicing.' };
  }

  const synced = syncClientApprovalsMap(sheet.clientSummaries || [], sheet.clientApprovals);
  const target: TimesheetClientApproval | undefined = synced[clientId];
  if (!target) {
    return { ok: false, error: 'No hours found for the selected client on this timesheet.' };
  }

  const clientDisplay = getClientDisplayStatus(sheet, clientId);
  if (clientDisplay !== 'Sent to Client') {
    if (clientDisplay === 'Approved for Invoicing') {
      return { ok: false, error: `${target.clientName} is already approved for invoicing.` };
    }
    return {
      ok: false,
      error: `Cannot approve ${target.clientName}: status is "${clientDisplay}". Mark as "Sent to Client" first.`,
    };
  }

  const nextApprovals: Record<string, TimesheetClientApproval> = {
    ...synced,
    [clientId]: {
      ...target,
      clientId,
      clientName: clientName || target.clientName,
      status: 'Approved for Invoicing',
      signatoryName: cleanSignatory,
      approvalDate: cleanDate,
      approvedBy: actorName,
      approvedAt: nowIso,
      remarks: remarks?.trim() || target.remarks,
      signedCopyAttachment,
    },
  };

  // Promote whole-sheet status ONLY when EVERY worked client on the sheet is now approved!
  const workedClients = getWorkedClientIds({ ...sheet, clientApprovals: nextApprovals });
  const allApproved =
    workedClients.length > 0 &&
    workedClients.every(c => isApprovalStatusApproved(nextApprovals[c.clientId]?.status));

  const nextSheetStatus = allApproved ? 'Approved for Invoicing' : sheet.status === 'Draft' ? 'Sent to Client' : sheet.status;

  const updated: TimesheetRecord = {
    ...sheet,
    status: nextSheetStatus,
    clientApprovals: nextApprovals,
    ...(allApproved
      ? {
          contractorApprovedBy: cleanSignatory,
          contractorApprovedAt: nowIso,
          signedCopyAttachment: sheet.signedCopyAttachment || signedCopyAttachment,
        }
      : {}),
    updatedAt: nowIso,
    updatedBy: actorName,
    auditLog: [
      ...(sheet.auditLog || []),
      makeAudit(
        actorName,
        actorRole,
        'APPROVED_FOR_INVOICING',
        `Approved ${target.clientName} for invoicing (Signatory: ${cleanSignatory}, Date: ${cleanDate}, File: ${signedCopyAttachment.name}).${allApproved ? ' All clients approved.' : ' Other clients remain pending.'}`,
        { clientId, timestamp: nowIso }
      ),
    ],
  };

  return { ok: true, sheet: updated, allClientsApproved: allApproved };
}

/**
 * Bulk-approves ONE client/project across multiple employees when a single signed batch covers them.
 * Never touches any other client's lines on multi-client sheets!
 */
export function bulkApproveClientBatchForInvoicing(params: {
  sheets: TimesheetRecord[];
  periodStart: string;
  periodEnd: string;
  clientId: string;
  clientName?: string;
  siteId?: string;
  signatoryName: string;
  approvalDate: string;
  signedCopyAttachment: ClientAttachment;
  actorName: string;
  actorRole: string;
  nowIso?: string;
}): {
  approved: TimesheetRecord[];
  skippedNotSent: number;
  skippedAlreadyApproved: number;
  skippedLocked: number;
  skippedError: number;
  error?: string;
} {
  const {
    sheets,
    periodStart,
    periodEnd,
    clientId,
    clientName,
    siteId,
    signatoryName,
    approvalDate,
    signedCopyAttachment,
    actorName,
    actorRole,
    nowIso = new Date().toISOString(),
  } = params;

  if (!clientId) {
    return {
      approved: [],
      skippedNotSent: 0,
      skippedAlreadyApproved: 0,
      skippedLocked: 0,
      skippedError: 0,
      error: 'Select a specific client/contractor for bulk approval.',
    };
  }

  const approved: TimesheetRecord[] = [];
  let skippedNotSent = 0;
  let skippedAlreadyApproved = 0;
  let skippedLocked = 0;
  let skippedError = 0;

  for (const sheet of sheets) {
    if (sheet.periodEnd < periodStart || sheet.periodStart > periodEnd) continue;
    const hasClientLines = (sheet.lines || []).some(
      l =>
        l.attendanceFlag === 'Work' &&
        (Number(l.totalHours) || 0) > 0 &&
        (l.clientId || sheet.primaryClientId) === clientId &&
        (!siteId || (l.siteId || sheet.primarySiteId) === siteId)
    );
    if (!hasClientLines) continue;

    if (areClientLinesLockedByInvoiceOrPay(sheet, clientId)) {
      skippedLocked += 1;
      continue;
    }

    const cStatus = getClientDisplayStatus(sheet, clientId);
    if (cStatus === 'Approved for Invoicing') {
      skippedAlreadyApproved += 1;
      continue;
    }
    if (cStatus !== 'Sent to Client') {
      skippedNotSent += 1;
      continue;
    }

    const res = approveClientLinesForInvoicing({
      sheet,
      clientId,
      clientName,
      signatoryName,
      approvalDate,
      signedCopyAttachment,
      actorName,
      actorRole,
      nowIso,
    });
    if (res.ok && res.sheet) {
      approved.push(res.sheet);
    } else {
      if (res.error && !approved.length && skippedError === 0 && !String(res.error).includes('overlapping')) {
        return {
          approved: [],
          skippedNotSent,
          skippedAlreadyApproved,
          skippedLocked,
          skippedError: skippedError + 1,
          error: res.error,
        };
      }
      skippedError += 1;
    }
  }

  return { approved, skippedNotSent, skippedAlreadyApproved, skippedLocked, skippedError };
}

/**
 * Reopens a timesheet (or one client's approval on it) back to Draft.
 * Requires a non-empty reason and strictly BLOCKS invoiced or paid lines.
 */
export function reopenTimesheetWithReason(
  sheet: TimesheetRecord,
  reason: string,
  actorName: string,
  actorRole: string,
  clientId?: string,
  nowIso: string = new Date().toISOString()
): { ok: boolean; sheet?: TimesheetRecord; error?: string } {
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    return { ok: false, error: 'A reason is required to reopen a timesheet.' };
  }
  if (sheet.isPaid) {
    return { ok: false, error: 'Cannot reopen a paid timesheet.' };
  }
  if (areClientLinesLockedByInvoiceOrPay(sheet, clientId)) {
    return {
      ok: false,
      error: clientId
        ? 'Cannot reopen: lines for this client are already invoiced. Cancel the invoice first.'
        : 'Cannot reopen: this timesheet has invoiced lines. Cancel the invoice first.',
    };
  }

  const synced = syncClientApprovalsMap(sheet.clientSummaries || [], sheet.clientApprovals);
  if (clientId && synced[clientId]) {
    synced[clientId] = {
      ...synced[clientId],
      status: 'Pending',
      signatoryName: undefined,
      approvalDate: undefined,
      approvedBy: undefined,
      approvedAt: undefined,
      sentToClientAt: undefined,
      sentToClientBy: undefined,
    };
  } else {
    for (const key of Object.keys(synced)) {
      synced[key] = {
        ...synced[key],
        status: 'Pending',
        signatoryName: undefined,
        approvalDate: undefined,
        approvedBy: undefined,
        approvedAt: undefined,
        sentToClientAt: undefined,
        sentToClientBy: undefined,
      };
    }
  }

  const nextStatus =
    clientId && Object.values(synced).some(a => a.status === 'Sent to Client')
      ? 'Sent to Client'
      : 'Draft';

  return {
    ok: true,
    sheet: {
      ...sheet,
      status: nextStatus,
      clientApprovals: synced,
      contractorApprovedBy: undefined,
      contractorApprovedAt: undefined,
      updatedAt: nowIso,
      updatedBy: actorName,
      auditLog: [
        ...(sheet.auditLog || []),
        makeAudit(
          actorName,
          actorRole,
          'REOPENED',
          clientId
            ? `Reopened ${synced[clientId]?.clientName || clientId} back to Draft`
            : `Reopened timesheet from ${sheet.status} to Draft`,
          { reason: cleanReason, clientId, timestamp: nowIso }
        ),
      ],
    },
  };
}
