import React, { useEffect, useState } from 'react';
import { CheckCircle2, FileText, Upload, X, AlertCircle } from 'lucide-react';
import type { ClientAttachment } from '../../types/operationsTypes';
import { getQatarTodayISO } from '../../utils/qatarDateMoney';

const MAX_SIGNED_BYTES = 450 * 1024;

export interface ClientApprovalModalPayload {
  signatoryName: string;
  approvalDate: string; // YYYY-MM-DD
  signedCopyAttachment: ClientAttachment;
  remarks?: string;
}

interface ClientApprovalModalProps {
  isOpen: boolean;
  mode: 'single' | 'bulk';
  clientId: string;
  clientName: string;
  siteName?: string;
  employeeName?: string;
  employeeCount?: number;
  actorName: string;
  existingAttachment?: ClientAttachment;
  onClose: () => void;
  onConfirm: (payload: ClientApprovalModalPayload) => Promise<void> | void;
}

export const ClientApprovalModal: React.FC<ClientApprovalModalProps> = ({
  isOpen,
  mode,
  clientName,
  siteName,
  employeeName,
  employeeCount,
  actorName,
  existingAttachment,
  onClose,
  onConfirm,
}) => {
  const [signatoryName, setSignatoryName] = useState('');
  const [approvalDate, setApprovalDate] = useState(() => getQatarTodayISO());
  const [attachment, setAttachment] = useState<ClientAttachment | null>(null);
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setSignatoryName('');
      setApprovalDate(getQatarTodayISO());
      setAttachment(existingAttachment?.dataUrl ? existingAttachment : null);
      setRemarks('');
      setError('');
      setSubmitting(false);
    }
  }, [isOpen, existingAttachment]);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_SIGNED_BYTES) {
      setError(`Signed copy must be under ${Math.round(MAX_SIGNED_BYTES / 1024)} KB (compress PDF/image first).`);
      return;
    }
    setError('');
    const reader = new FileReader();
    reader.onload = () => {
      setAttachment({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        dataUrl: String(reader.result || ''),
        uploadedAt: new Date().toISOString(),
        uploadedBy: actorName,
      });
    };
    reader.onerror = () => {
      setError('Could not read the selected file.');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSignatory = signatoryName.trim();
    if (!cleanSignatory) {
      setError("Client's signatory name is required.");
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(approvalDate)) {
      setError('Select a valid approval date.');
      return;
    }
    if (!attachment || (!attachment.dataUrl && !attachment.url)) {
      setError('Upload of the signed copy is required before approving for invoicing.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      await onConfirm({
        signatoryName: cleanSignatory,
        approvalDate,
        signedCopyAttachment: attachment,
        remarks: remarks.trim() || undefined,
      });
    } catch (err: any) {
      setError(err?.message || 'Not synced — approval failed.');
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-lg p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-start justify-between border-b border-slate-800 pb-3 gap-3">
          <div>
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-400" />
              {mode === 'bulk' ? 'Bulk Approve Client Batch' : 'Approve for Invoicing'}
            </h3>
            <p className="text-xs text-slate-400 mt-1">
              Client: <strong className="text-cyan-300">{clientName}</strong>
              {siteName ? <> • Site: <strong className="text-slate-200">{siteName}</strong></> : null}
              {mode === 'single' && employeeName ? (
                <> • Employee: <strong className="text-slate-200">{employeeName}</strong></>
              ) : null}
              {mode === 'bulk' && employeeCount !== undefined ? (
                <> • Eligible Sheets: <strong className="text-emerald-300">{employeeCount}</strong></>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-[11px] text-amber-200">
          Approves <strong>ONLY {clientName}</strong> lines. Other clients on the same timesheet remain untouched until they are separately sent and signed.
        </div>

        {error && (
          <div className="flex items-center gap-2 rounded-lg bg-rose-500/10 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1">
            <span className="text-slate-300 font-semibold">Client Signatory Name *</span>
            <input
              type="text"
              required
              value={signatoryName}
              onChange={e => setSignatoryName(e.target.value)}
              placeholder="Name of approving client rep"
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white focus:border-emerald-500 focus:outline-none"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-300 font-semibold">Approval Date *</span>
            <input
              type="date"
              required
              value={approvalDate}
              onChange={e => setApprovalDate(e.target.value)}
              className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white font-mono focus:border-emerald-500 focus:outline-none"
            />
          </label>
        </div>

        <div className="space-y-1.5 text-xs">
          <span className="text-slate-300 font-semibold block">
            Signed Copy Attachment (PDF / PNG / JPG, max 450 KB) *
          </span>
          <label className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border border-dashed border-slate-600 bg-slate-950/70 hover:border-emerald-500/60 cursor-pointer transition">
            <div className="flex items-center gap-2 min-w-0">
              {attachment ? (
                <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <Upload className="w-4 h-4 text-slate-400 shrink-0" />
              )}
              <span className={`truncate ${attachment ? 'text-emerald-200 font-medium' : 'text-slate-400'}`}>
                {attachment ? attachment.name : 'Choose signed timesheet copy...'}
              </span>
            </div>
            <span className="px-2.5 py-1 rounded bg-slate-800 text-slate-200 text-[11px] font-semibold shrink-0">
              {attachment ? 'Replace' : 'Browse'}
            </span>
            <input
              type="file"
              accept=".pdf,.png,.jpg,.jpeg"
              className="hidden"
              onChange={handleFileChange}
            />
          </label>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">Remarks (optional)</span>
          <input
            type="text"
            value={remarks}
            onChange={e => setRemarks(e.target.value)}
            placeholder="e.g., Signed batch sheet received via email"
            className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white focus:border-emerald-500 focus:outline-none"
          />
        </label>

        <div className="flex justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
          >
            <CheckCircle2 className="w-4 h-4" />
            {submitting
              ? 'Syncing...'
              : mode === 'bulk'
              ? `Approve ${employeeCount ?? 0} Sheet(s)`
              : 'Confirm Approval'}
          </button>
        </div>
      </form>
    </div>
  );
};
