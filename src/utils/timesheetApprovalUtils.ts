/**
 * Streamlined Timesheet Approval helpers (delegating strictly to per-client timesheetWorkflow.ts).
 * - Approving Client A NEVER approves Client B.
 * - Requires "Sent to Client", client signatory name, approval date, and signed copy upload.
 * - Bulk approval operates strictly on ONE client/project batch.
 */
import type { ClientAttachment, TimesheetRecord } from '../types/operationsTypes';
import {
  approveClientLinesForInvoicing,
  bulkApproveClientBatchForInvoicing,
  getClientDisplayStatus,
  getWorkedClientIds,
} from './timesheetWorkflow';

/**
 * Returns true if the given client (or any worked client if omitted) is in "Sent to Client"
 * status and eligible for "Approve for Invoicing" (not invoiced/paid/0h).
 */
export function isTimesheetEligibleForQuickApprove(
  sheet: TimesheetRecord,
  clientId?: string
): boolean {
  if (sheet.isPaid) return false;
  if ((sheet.totals?.totalHours || 0) <= 0) return false;
  const targets = clientId
    ? [{ clientId, clientName: '' }]
    : getWorkedClientIds(sheet);
  if (targets.length === 0) return false;
  return targets.some(t => getClientDisplayStatus(sheet, t.clientId) === 'Sent to Client');
}

/**
 * Per-client approval wrapper replacing the old all-clients-at-once approval.
 * Requires Sent to Client status, signatoryName, approvalDate, and signedCopyAttachment.
 */
export function approveTimesheetForInvoicing(
  sheet: TimesheetRecord,
  actorName: string,
  actorRole: string,
  nowIso: string = new Date().toISOString(),
  clientApprovalDetails?: {
    clientId: string;
    clientName?: string;
    signatoryName: string;
    approvalDate: string;
    signedCopyAttachment: ClientAttachment;
    remarks?: string;
  }
): { ok: boolean; sheet?: TimesheetRecord; error?: string } {
  if (!clientApprovalDetails) {
    return {
      ok: false,
      error:
        'Per-client approval requires selecting a client, signatory name, approval date, and uploading the signed copy after marking "Sent to Client".',
    };
  }
  const res = approveClientLinesForInvoicing({
    sheet,
    ...clientApprovalDetails,
    actorName,
    actorRole,
    nowIso,
  });
  return { ok: res.ok, sheet: res.sheet, error: res.error };
}

/**
 * Bulk-approves ONE client/project batch (strictly leaves other clients untouched).
 */
export function batchApproveTimesheetsForInvoicing(params: {
  timesheets: TimesheetRecord[];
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
  skippedCount: number;
  overlapSkippedCount: number;
  error?: string;
} {
  const res = bulkApproveClientBatchForInvoicing({
    sheets: params.timesheets,
    periodStart: params.periodStart,
    periodEnd: params.periodEnd,
    clientId: params.clientId,
    clientName: params.clientName,
    siteId: params.siteId,
    signatoryName: params.signatoryName,
    approvalDate: params.approvalDate,
    signedCopyAttachment: params.signedCopyAttachment,
    actorName: params.actorName,
    actorRole: params.actorRole,
    nowIso: params.nowIso,
  });
  return {
    approved: res.approved,
    skippedCount: res.skippedNotSent + res.skippedAlreadyApproved + res.skippedLocked,
    overlapSkippedCount: res.skippedError,
    error: res.error,
  };
}
