import React, { useState, useRef } from 'react';
import {
  Paperclip,
  Trash2,
  X,
  Check,
  Printer,
  FileText,
  Image as ImageIcon,
  Upload,
  AlertCircle,
  Download
} from 'lucide-react';
import { CompanyAsset, CompanyProfile, FleetAttachment } from '../../types';
import { compressFleetFileAttachment, ServiceRuleStatus } from '../../utils/fleetUtils';
import { CompanyLogo, COMPANY_LOGO_DATA_URL } from '../CompanyLogo';
import { getQatarTodayISO } from '../../utils/qatarDateMoney';
import { DEFAULT_COMPANY_NAME_EN, getCompanyShortName } from '../../utils/companyBrandSync';

export function formatVehicleLabel(v?: CompanyAsset): string {
  if (!v) return 'Unknown Vehicle';
  const plate = v.plateNumber ? `[${v.plateNumber}] ` : '';
  const model = v.makeModel || v.name;
  const year = v.modelYear ? ` (${v.modelYear})` : '';
  return `${plate}${model}${year}`;
}

export const ServiceStatusBadge: React.FC<{ status: ServiceRuleStatus; reason?: string }> = ({ status, reason }) => {
  const styles: Record<ServiceRuleStatus, string> = {
    OK: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    'Due Soon': 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    Overdue: 'bg-rose-500/20 text-rose-300 border-rose-500/40'
  };
  return (
    <span
      title={reason}
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${styles[status]}`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          status === 'OK' ? 'bg-emerald-400' : status === 'Due Soon' ? 'bg-amber-400' : 'bg-rose-400'
        }`}
      />
      <span>{status}</span>
    </span>
  );
};

interface ConfirmDeleteButtonProps {
  onConfirm: () => void;
  title?: string;
  compact?: boolean;
}

export const ConfirmDeleteButton: React.FC<ConfirmDeleteButtonProps> = ({
  onConfirm,
  title = 'Delete record',
  compact = true
}) => {
  const [armed, setArmed] = useState(false);

  if (!armed) {
    return (
      <button
        type="button"
        onClick={() => setArmed(true)}
        title={title}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/25 text-xs font-medium cursor-pointer transition-colors"
      >
        <Trash2 className="w-3.5 h-3.5" />
        {!compact && <span>Delete</span>}
      </button>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 bg-rose-950/90 border border-rose-500/50 rounded-lg px-1.5 py-0.5">
      <button
        type="button"
        onClick={() => {
          setArmed(false);
          onConfirm();
        }}
        className="inline-flex items-center gap-0.5 text-[11px] font-bold text-rose-200 hover:text-white px-1 cursor-pointer"
        title="Confirm delete"
      >
        <Check className="w-3 h-3 text-rose-400" />
        <span>Confirm</span>
      </button>
      <button
        type="button"
        onClick={() => setArmed(false)}
        className="text-slate-400 hover:text-white p-0.5 cursor-pointer"
        title="Cancel"
      >
        <X className="w-3 h-3" />
      </button>
    </span>
  );
};

interface FleetAttachmentPickerProps {
  attachments: FleetAttachment[];
  onChange: (next: FleetAttachment[]) => void;
  disabled?: boolean;
  label?: string;
}

export const FleetAttachmentPicker: React.FC<FleetAttachmentPickerProps> = ({
  attachments,
  onChange,
  disabled = false,
  label = 'Attachments (Photos / Invoices — Auto-compressed <=1280px)'
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<FleetAttachment | null>(null);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErr(null);
    setBusy(true);
    try {
      const next = [...attachments];
      for (let i = 0; i < files.length; i++) {
        const compressed = await compressFleetFileAttachment(files[i]);
        next.push(compressed);
      }
      onChange(next);
    } catch (e: any) {
      setErr(e?.message || 'Failed to process attachment.');
    } finally {
      setBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[11px] font-semibold text-slate-400 flex items-center gap-1.5">
          <Paperclip className="w-3.5 h-3.5 text-teal-400" />
          <span>{label}</span>
        </label>
        {!disabled && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.pdf"
              multiple
              onChange={e => handleFiles(e.target.files)}
              className="hidden"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-teal-300 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{busy ? 'Compressing...' : 'Add Photo / PDF'}</span>
            </button>
          </>
        )}
      </div>

      {err && (
        <div className="flex items-center gap-1.5 text-xs text-rose-300 bg-rose-500/10 border border-rose-500/30 rounded-lg px-2.5 py-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{err}</span>
        </div>
      )}

      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {attachments.map(att => {
            const isImg = att.type.startsWith('image/');
            return (
              <div
                key={att.id}
                className="flex items-center gap-2 bg-slate-950 border border-slate-800 rounded-xl px-2.5 py-1.5 max-w-[240px]"
              >
                <button
                  type="button"
                  onClick={() => setPreviewItem(att)}
                  className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
                >
                  {isImg ? (
                    <img
                      src={att.dataUrl}
                      alt={att.name}
                      className="w-8 h-8 rounded object-cover border border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-8 h-8 rounded bg-slate-800 flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4 text-amber-400" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-[11px] font-medium text-slate-200 truncate">{att.name}</div>
                    <div className="text-[10px] text-slate-500">
                      {att.sizeBytes ? `${Math.round(att.sizeBytes / 1024)} KB` : 'File'}
                    </div>
                  </div>
                </button>
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => onChange(attachments.filter(x => x.id !== att.id))}
                    className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer shrink-0"
                    title="Remove attachment"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {previewItem && (
        <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-white truncate">
                <ImageIcon className="w-4 h-4 text-teal-400" />
                <span className="truncate">{previewItem.name}</span>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={previewItem.dataUrl}
                  download={previewItem.name}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="p-4 overflow-auto flex items-center justify-center bg-slate-950">
              {previewItem.type.startsWith('image/') ? (
                <img src={previewItem.dataUrl} alt={previewItem.name} className="max-h-[72vh] rounded-lg object-contain" />
              ) : (
                <div className="text-center py-10 space-y-3">
                  <FileText className="w-12 h-12 text-amber-400 mx-auto" />
                  <p className="text-sm text-slate-300">Document stored securely ({previewItem.name}).</p>
                  <a
                    href={previewItem.dataUrl}
                    download={previewItem.name}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download File</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

interface PrintA4ReportModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  company: CompanyProfile;
  columns: Array<{ header: string; align?: 'left' | 'right' | 'center' }>;
  rows: Array<Array<string | number>>;
  summaryNote?: string;
}

export const PrintA4ReportModal: React.FC<PrintA4ReportModalProps> = ({
  open,
  onClose,
  title,
  subtitle,
  company,
  columns,
  rows,
  summaryNote
}) => {
  if (!open) return null;

  const today = getQatarTodayISO();
  const logoSrc = company?.logo || company?.logoUrl || COMPANY_LOGO_DATA_URL;

  const escapeHtml = (val: unknown) =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const handlePrint = () => {
    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4 landscape; margin: 12mm; }
    * { box-sizing: border-box; font-family: Arial, Helvetica, sans-serif; }
    body { color: #0f172a; margin: 0; padding: 0; font-size: 11px; }
    .hdr { display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #8B1D24; padding-bottom: 10px; margin-bottom: 12px; }
    .hdr-left { display: flex; align-items: center; gap: 12px; }
    .logo { width: 52px; height: 52px; object-fit: contain; }
    .co-name { font-size: 16px; font-weight: 800; color: #0f172a; }
    .co-meta { font-size: 10px; color: #475569; margin-top: 2px; }
    .rpt-meta { text-align: right; }
    .rpt-title { font-size: 14px; font-weight: 700; color: #8B1D24; }
    .rpt-sub { font-size: 10px; color: #475569; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th { background: #1e293b; color: #ffffff; text-align: left; padding: 6px 8px; font-size: 10px; text-transform: uppercase; border: 1px solid #334155; }
    td { padding: 5px 8px; border: 1px solid #cbd5e1; font-size: 10px; vertical-align: top; }
    tr:nth-child(even) td { background: #f8fafc; }
    .align-right { text-align: right; font-variant-numeric: tabular-nums; }
    .align-center { text-align: center; }
    .summary { margin-top: 10px; padding: 8px 10px; background: #f1f5f9; border-left: 3px solid #0284c7; font-size: 10px; }
    .ftr { margin-top: 16px; display: flex; justify-content: space-between; font-size: 9px; color: #64748b; border-top: 1px solid #cbd5e1; padding-top: 6px; }
  </style>
</head>
<body>
  <div class="hdr">
    <div class="hdr-left">
      <img class="logo" src="${escapeHtml(logoSrc)}" alt="Logo" />
      <div>
        <div class="co-name">${escapeHtml(company?.name || DEFAULT_COMPANY_NAME_EN)}</div>
        <div class="co-meta">${escapeHtml(company?.address || 'Doha, State of Qatar')} ${company?.crNumber ? `• CR: ${escapeHtml(company.crNumber)}` : ''}</div>
      </div>
    </div>
    <div class="rpt-meta">
      <div class="rpt-title">${escapeHtml(title)}</div>
      <div class="rpt-sub">${escapeHtml(subtitle || 'Fleet Management Register')} • Printed ${escapeHtml(today)} (AST)</div>
    </div>
  </div>
  <table>
    <thead>
      <tr>
        ${columns.map(c => `<th class="${c.align === 'right' ? 'align-right' : c.align === 'center' ? 'align-center' : ''}">${escapeHtml(c.header)}</th>`).join('')}
      </tr>
    </thead>
    <tbody>
      ${rows.length === 0
        ? `<tr><td colspan="${columns.length}" class="align-center">No records matched the selected filter criteria.</td></tr>`
        : rows.map(r => `<tr>${r.map((cell, idx) => `<td class="${columns[idx]?.align === 'right' ? 'align-right' : columns[idx]?.align === 'center' ? 'align-center' : ''}">${escapeHtml(cell)}</td>`).join('')}</tr>`).join('')
      }
    </tbody>
  </table>
  ${summaryNote ? `<div class="summary">${escapeHtml(summaryNote)}</div>` : ''}
  <div class="ftr">
    <span>${escapeHtml(getCompanyShortName(company?.name))} HRMIS — Fleet Operations &amp; Compliance</span>
    <span>Total Records: ${rows.length}</span>
  </div>
</body>
</html>`;

    try {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);
      const doc = iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(html);
        doc.close();
        setTimeout(() => {
          try {
            iframe.contentWindow?.focus();
            iframe.contentWindow?.print();
          } catch {
            window.print();
          }
          setTimeout(() => {
            if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
          }, 1500);
        }, 250);
        return;
      }
    } catch {
      // Fallback
    }
    window.print();
  };

  return (
    <div className="fixed inset-0 z-[110] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Printer className="w-5 h-5 text-teal-400" />
            <div>
              <h3 className="text-sm font-bold text-white">{title} — A4 Print Preview</h3>
              <p className="text-xs text-slate-400">{subtitle || 'Ready for A4 landscape printing'}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print A4 Report</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-auto bg-slate-950/70">
          <div className="bg-white text-slate-900 rounded-xl shadow-lg p-6 min-w-[780px] mx-auto">
            <div className="flex items-center justify-between border-b-2 border-[#8B1D24] pb-3 mb-4">
              <div className="flex items-center gap-3">
                <CompanyLogo size={48} shape="rounded" />
                <div>
                  <div className="text-base font-extrabold text-slate-900">{company?.name || DEFAULT_COMPANY_NAME_EN}</div>
                  <div className="text-xs text-slate-600">
                    {company?.address || 'Doha, State of Qatar'}
                    {company?.crNumber ? ` • CR: ${company.crNumber}` : ''}
                  </div>
                </div>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold text-[#8B1D24]">{title}</div>
                <div className="text-[11px] text-slate-500">
                  {subtitle || 'Fleet Register'} • {today}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-800 text-white">
                    {columns.map((col, idx) => (
                      <th
                        key={idx}
                        className={`px-2.5 py-2 border border-slate-700 font-semibold uppercase text-[10px] ${
                          col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                        }`}
                      >
                        {col.header}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={columns.length} className="px-3 py-6 text-center text-slate-500 border border-slate-200">
                        No records match the current filter.
                      </td>
                    </tr>
                  ) : (
                    rows.map((r, rIdx) => (
                      <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                        {r.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={`px-2.5 py-1.5 border border-slate-200 ${
                              columns[cIdx]?.align === 'right'
                                ? 'text-right font-mono tabular-nums'
                                : columns[cIdx]?.align === 'center'
                                  ? 'text-center'
                                  : 'text-left'
                            }`}
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {summaryNote && (
              <div className="mt-4 px-3 py-2 bg-slate-100 border-l-4 border-sky-600 text-xs text-slate-700">
                {summaryNote}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
