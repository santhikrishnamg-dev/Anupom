import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, Upload, X } from 'lucide-react';
import type { ClientRecord, ClientSiteRecord } from '../../types/operationsTypes';
import {
  downloadTimesheetExcelTemplate,
  parseTimesheetExcelFile,
  type TimesheetExcelParseResult,
} from '../../utils/timesheetExcelUtils';

interface TimesheetExcelModalProps {
  isOpen: boolean;
  onClose: () => void;
  companyName?: string;
  clients: ClientRecord[];
  sites: ClientSiteRecord[];
  periodStart: string;
  periodEnd: string;
  onImport: (result: TimesheetExcelParseResult) => Promise<void>;
}

export const TimesheetExcelModal: React.FC<TimesheetExcelModalProps> = ({
  isOpen,
  onClose,
  companyName,
  clients,
  sites,
  periodStart,
  periodEnd,
  onImport,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const [result, setResult] = useState<TimesheetExcelParseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  if (!isOpen) return null;

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const parsed = await parseTimesheetExcelFile(file, clients, sites, periodStart, periodEnd);
      setResult(parsed);
    } catch (err: any) {
      setError(err?.message || 'Failed to parse Excel file.');
      setResult(null);
    }
  };

  const handleConfirm = async () => {
    if (!result || result.validRows.length === 0) return;
    setImporting(true);
    try {
      await onImport(result);
      setResult(null);
      onClose();
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
            <h3 className="text-lg font-bold text-white">Timesheet Excel Upload & Template</h3>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto text-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-950 border border-slate-800 rounded-xl p-4">
            <div>
              <div className="text-white font-semibold">Period: {periodStart} to {periodEnd}</div>
              <p className="text-slate-400 mt-0.5">
                Download the template, fill rows (supports multi-client same day & overnight shifts), and upload to validate.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadTimesheetExcelTemplate(companyName, periodStart)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-semibold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Template
              </button>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload .xlsx
              </button>
              <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={handleFile} />
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="space-y-3">
              <div className="flex items-center gap-4 text-xs">
                <span className="text-white font-semibold">File: {result.fileName}</span>
                <span className="text-emerald-400 font-semibold">{result.validRows.length} Valid</span>
                <span className="text-rose-400 font-semibold">{result.invalidRows.length} Invalid</span>
              </div>
              <div className="border border-slate-800 rounded-xl overflow-x-auto max-h-64">
                <table className="w-full text-left">
                  <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
                    <tr>
                      <th className="py-2 px-3">Row</th>
                      <th className="py-2 px-3">Emp ID</th>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Client / Site</th>
                      <th className="py-2 px-3">Hours / Time</th>
                      <th className="py-2 px-3">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {result.rows.map(r => (
                      <tr key={r.rowNumber} className={r.errors.length > 0 ? 'bg-rose-500/5' : ''}>
                        <td className="py-2 px-3 font-mono text-slate-400">{r.rowNumber}</td>
                        <td className="py-2 px-3 font-mono text-amber-400">{r.empNo}</td>
                        <td className="py-2 px-3 text-slate-200">{r.date}</td>
                        <td className="py-2 px-3 text-slate-300">
                          {r.resolvedClientName || r.clientCodeOrName || '—'}
                          {r.resolvedSiteName ? ` / ${r.resolvedSiteName}` : ''}
                        </td>
                        <td className="py-2 px-3 text-slate-300">
                          {r.attendanceFlag !== 'Work'
                            ? r.attendanceFlag
                            : r.directHours !== null && (!r.timeIn || !r.timeOut)
                            ? `${r.directHours}h direct`
                            : `${r.timeIn}-${r.timeOut} (${r.breakHours}h brk)`}
                        </td>
                        <td className="py-2 px-3">
                          {r.errors.length === 0 ? (
                            <span className="inline-flex items-center gap-1 text-emerald-400">
                              <CheckCircle2 className="w-3.5 h-3.5" /> OK
                            </span>
                          ) : (
                            <span className="text-rose-300">{r.errors.join(' ')}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-800 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-sm cursor-pointer">
            Cancel
          </button>
          <button
            type="button"
            disabled={!result || result.validRows.length === 0 || importing}
            onClick={handleConfirm}
            className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-sm cursor-pointer disabled:opacity-50"
          >
            {importing ? 'Importing...' : `Import ${result?.validRows.length || 0} Valid Row(s)`}
          </button>
        </div>
      </div>
    </div>
  );
};
