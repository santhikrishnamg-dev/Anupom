import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  ShieldCheck,
  PenLine,
  Upload,
  FileText,
  Eraser,
  X,
  Building2,
} from 'lucide-react';
import type { TimesheetRecord } from '../../types/operationsTypes';
import {
  areClientLinesLockedByInvoiceOrPay,
  getClientDisplayStatus,
  getDisplayTimesheetStatus,
} from '../../utils/timesheetWorkflow';

interface TimesheetSignatureSectionProps {
  sheet: TimesheetRecord;
  showNightOtColumn: boolean;
  canApproveSupervisor: boolean;
  canApproveContractor: boolean;
  canReopen?: boolean;
  isEditable: boolean;
  distinctClientsCount: number;
  onEmployeeSign: (signatureDataUrl: string, signerName: string) => Promise<void> | void;
  onClearEmployeeSign: () => Promise<void> | void;
  onSupervisorApprove: () => void;
  onContractorApprove: () => void;
  onMarkClientSent?: (clientId: string) => void;
  onPerClientApprove: (clientId: string, clientName: string) => void;
  onReopenClient?: (clientId: string, clientName: string) => void;
  onUploadSignedCopy: (e: React.ChangeEvent<HTMLInputElement>, clientId?: string) => void;
}

export const TimesheetSignatureSection: React.FC<TimesheetSignatureSectionProps> = ({
  sheet,
  showNightOtColumn,
  canApproveSupervisor,
  canApproveContractor,
  canReopen,
  distinctClientsCount,
  onEmployeeSign,
  onClearEmployeeSign,
  onSupervisorApprove,
  onContractorApprove,
  onMarkClientSent,
  onPerClientApprove,
  onReopenClient,
  onUploadSignedCopy,
}) => {
  const [showSignPad, setShowSignPad] = useState(false);
  const [signerName, setSignerName] = useState(sheet.employeeName);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);

  const totalHrsAll = sheet.totals.totalHours || 0;
  const sheetDisplayStatus = getDisplayTimesheetStatus(sheet);
  const readyForInvoice =
    sheetDisplayStatus === 'Approved for Invoicing' || sheetDisplayStatus === 'Invoiced / Paid';

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawingRef.current = true;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
  };

  const draw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.stroke();
  };

  const endDraw = () => {
    drawingRef.current = false;
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const saveCanvasSignature = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    await onEmployeeSign(dataUrl, signerName.trim() || sheet.employeeName);
    setShowSignPad(false);
  };

  return (
    <div className="border-t border-slate-800 bg-slate-950/60 p-4 space-y-4">
      {/* Pro-Rata Contractor / Project Summary Table */}
      {sheet.clientSummaries.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-amber-400" />
              Contractor / Project Wise Hours (Pro-Rata Auto-Invoicing)
            </h3>
            {distinctClientsCount > 1 && (
              <span className="text-[10px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded px-2 py-0.5 font-semibold">
                Prorated across {distinctClientsCount} contractors by recorded hours
              </span>
            )}
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-900/50">
            <table className="w-full text-xs text-left">
              <thead className="text-slate-400 bg-slate-950 border-b border-slate-800">
                <tr>
                  <th className="py-2 px-3">Contractor / Project</th>
                  <th className="py-2 px-3">Site Name</th>
                  <th className="py-2 px-3 text-right">Share %</th>
                  <th className="py-2 px-3 text-right">Total Hrs</th>
                  <th className="py-2 px-3 text-right">Normal Hrs</th>
                  <th className="py-2 px-3 text-right">Normal OT</th>
                  {showNightOtColumn && <th className="py-2 px-3 text-right text-indigo-300">Night OT</th>}
                  <th className="py-2 px-3 text-right">Friday OT</th>
                  <th className="py-2 px-3 text-right">Holiday OT</th>
                  <th className="py-2 px-3 text-center">Billing Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {sheet.clientSummaries.map(s => {
                  const sharePct = totalHrsAll > 0 ? (s.totalHours / totalHrsAll) * 100 : 0;
                  const ap = sheet.clientApprovals?.[s.clientId];
                  const cStatus = s.clientId === '__unassigned__' ? 'Draft' : getClientDisplayStatus(sheet, s.clientId);
                  const lockedByInv = areClientLinesLockedByInvoiceOrPay(sheet, s.clientId);
                  return (
                    <tr key={`${s.clientId}_${s.siteId}`} className="hover:bg-slate-800/30">
                      <td className="py-2 px-3 text-white font-semibold">
                        <div>{s.clientName}</div>
                        {ap?.signatoryName && (
                          <div className="text-[10px] font-normal text-emerald-300/90">
                            Signed: {ap.signatoryName} {ap.approvalDate ? `(${ap.approvalDate})` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 text-slate-300">{s.siteName}</td>
                      <td className="py-2 px-3 text-right font-mono text-amber-300">{sharePct.toFixed(1)}%</td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-white">{s.totalHours.toFixed(2)}</td>
                      <td className="py-2 px-3 text-right font-mono text-emerald-300">{s.normalHours.toFixed(2)}</td>
                      <td className="py-2 px-3 text-right font-mono text-amber-300">{s.normalOtHours.toFixed(2)}</td>
                      {showNightOtColumn && (
                        <td className="py-2 px-3 text-right font-mono text-indigo-300">{s.nightOtHours.toFixed(2)}</td>
                      )}
                      <td className="py-2 px-3 text-right font-mono text-cyan-300">{s.fridayOtHours.toFixed(2)}</td>
                      <td className="py-2 px-3 text-right font-mono text-rose-300">{s.holidayOtHours.toFixed(2)}</td>
                      <td className="py-2 px-3 text-center">
                        <div className="flex flex-col items-center gap-1">
                          {lockedByInv || cStatus === 'Invoiced / Paid' ? (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-purple-500/20 text-purple-300">
                              Invoiced / Paid
                            </span>
                          ) : s.clientId === '__unassigned__' ? (
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-amber-500/15 text-amber-300">
                              Assign Contractor
                            </span>
                          ) : cStatus === 'Approved for Invoicing' ? (
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                                Approved for Invoicing
                              </span>
                              {canReopen && onReopenClient && (
                                <button
                                  type="button"
                                  onClick={() => onReopenClient(s.clientId, s.clientName)}
                                  className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 hover:bg-rose-500/25 cursor-pointer"
                                >
                                  Reopen
                                </button>
                              )}
                            </div>
                          ) : cStatus === 'Sent to Client' ? (
                            canApproveContractor ? (
                              <button
                                type="button"
                                onClick={() => onPerClientApprove(s.clientId, s.clientName)}
                                className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                              >
                                Approve for Invoicing
                              </button>
                            ) : (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300">
                                Sent to Client
                              </span>
                            )
                          ) : (
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                                {cStatus}
                              </span>
                              {onMarkClientSent && (
                                <button
                                  type="button"
                                  onClick={() => onMarkClientSent(s.clientId)}
                                  className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30 cursor-pointer"
                                >
                                  Mark Sent
                                </button>
                              )}
                            </div>
                          )}
                          {ap?.signedCopyAttachment?.dataUrl && (
                            <a
                              href={ap.signedCopyAttachment.dataUrl}
                              download={ap.signedCopyAttachment.name}
                              className="text-[9px] text-cyan-400 hover:underline inline-flex items-center gap-0.5"
                            >
                              <FileText className="w-2.5 h-2.5" /> Signed Copy
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3-Column Signatures & Approvals Area */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* 1. Employee Signature Area */}
        <div className="rounded-xl border border-slate-700 bg-slate-900/70 p-3.5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-200">
              1. Employee Signature
            </span>
            {sheet.employeeSignatureDataUrl ? (
              <span className="text-[10px] font-semibold text-emerald-300 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> Signed
              </span>
            ) : (
              <span className="text-[10px] text-slate-500">Signature Area</span>
            )}
          </div>

          <div className="h-16 rounded-lg border border-dashed border-slate-600 bg-slate-950/70 flex items-center justify-center overflow-hidden px-2">
            {sheet.employeeSignatureDataUrl ? (
              <img
                src={sheet.employeeSignatureDataUrl}
                alt="Employee Signature"
                className="max-h-14 max-w-full object-contain bg-white rounded px-2 py-0.5"
              />
            ) : (
              <span className="text-[11px] text-slate-500 italic">Sign here or on printed copy</span>
            )}
          </div>

          <div className="text-[11px] space-y-1 text-slate-400">
            <div className="flex justify-between gap-2">
              <span>Name:</span>
              <span className="text-slate-100 font-semibold truncate">{sheet.employeeSignedBy || sheet.employeeName}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Date:</span>
              <span className="font-mono text-slate-200">{sheet.employeeSignedAt ? sheet.employeeSignedAt.slice(0, 10) : '—'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSignerName(sheet.employeeName);
                setShowSignPad(true);
              }}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-semibold cursor-pointer"
            >
              <PenLine className="w-3 h-3" /> {sheet.employeeSignatureDataUrl ? 'Re-Sign' : 'Draw Signature'}
            </button>
            {sheet.employeeSignatureDataUrl && (
              <button
                type="button"
                onClick={onClearEmployeeSign}
                className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                title="Clear signature"
              >
                <Eraser className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* 2. Supervisor Signature Area */}
        <div className="rounded-xl border border-slate-700 bg-slate-900/70 p-3.5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300">
              2. Supervisor Signature
            </span>
            {sheet.supervisorApprovedBy ? (
              <span className="text-[10px] font-semibold text-cyan-300 inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" /> Approved
              </span>
            ) : (
              <span className="text-[10px] text-slate-500">Pending</span>
            )}
          </div>

          <div className="h-16 rounded-lg border border-dashed border-cyan-500/30 bg-slate-950/70 flex items-center justify-center px-2">
            {sheet.supervisorApprovedBy ? (
              <div className="text-center">
                <div className="text-xs font-bold text-cyan-300 italic">{sheet.supervisorApprovedBy}</div>
                <div className="text-[9px] uppercase tracking-wider text-slate-500 mt-0.5">Electronically Approved</div>
              </div>
            ) : (
              <span className="text-[11px] text-slate-500 italic">Supervisor signature / approval</span>
            )}
          </div>

          <div className="text-[11px] space-y-1 text-slate-400">
            <div className="flex justify-between gap-2">
              <span>Name:</span>
              <span className="text-slate-100 font-semibold truncate">{sheet.supervisorApprovedBy || '—'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Date:</span>
              <span className="font-mono text-slate-200">{sheet.supervisorApprovedAt ? sheet.supervisorApprovedAt.slice(0, 10) : '—'}</span>
            </div>
          </div>

          {(sheet.status === 'Draft' || sheet.status === 'Submitted') && canApproveSupervisor ? (
            <button
              type="button"
              onClick={onSupervisorApprove}
              className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/20 border border-cyan-500/40 hover:bg-cyan-500/30 text-cyan-200 text-[11px] font-semibold cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Supervisor Check
            </button>
          ) : (
            <div className="text-[10px] text-center text-slate-500 py-1.5">
              {sheet.supervisorApprovedBy ? 'Supervisor verification recorded' : 'Optional review step'}
            </div>
          )}
        </div>

        {/* 3. Contractor Approval Area */}
        <div className="rounded-xl border border-slate-700 bg-slate-900/70 p-3.5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              3. Contractor Approval
            </span>
            {readyForInvoice ? (
              <span className="text-[10px] font-semibold text-emerald-300 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> Approved
              </span>
            ) : (
              <span className="text-[10px] text-slate-500">Pending</span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2 h-16 rounded-lg border border-dashed border-emerald-500/30 bg-slate-950/70 flex items-center justify-center px-2">
              {sheet.contractorApprovedBy ? (
                <div className="text-center">
                  <div className="text-xs font-bold text-emerald-300 italic truncate max-w-[140px]">
                    {sheet.contractorApprovedBy}
                  </div>
                  <div className="text-[9px] uppercase tracking-wider text-slate-500 mt-0.5">Authorized Sign-Off</div>
                </div>
              ) : (
                <span className="text-[11px] text-slate-500 italic text-center">Contractor sign-off</span>
              )}
            </div>
            <div className="h-16 rounded-lg border border-dashed border-slate-600 bg-slate-950/50 flex items-center justify-center text-[9px] font-semibold uppercase tracking-wide text-slate-500 text-center px-1">
              Company Stamp
            </div>
          </div>

          <div className="text-[11px] space-y-1 text-slate-400">
            <div className="flex justify-between gap-2">
              <span>Name:</span>
              <span className="text-slate-100 font-semibold truncate">{sheet.contractorApprovedBy || '—'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Date:</span>
              <span className="font-mono text-slate-200">{sheet.contractorApprovedAt ? sheet.contractorApprovedAt.slice(0, 10) : '—'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {sheetDisplayStatus === 'Sent to Client' && !sheet.isInvoiced && !sheet.isPaid && canApproveContractor ? (
              <button
                type="button"
                onClick={onContractorApprove}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve for Invoicing
              </button>
            ) : null}
            <label className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer">
              <Upload className="w-3 h-3" />
              {sheet.signedCopyAttachment ? 'Replace Copy' : 'Signed Copy'}
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg"
                className="hidden"
                onChange={e => onUploadSignedCopy(e)}
              />
            </label>
          </div>
          {sheet.signedCopyAttachment?.dataUrl && (
            <a
              href={sheet.signedCopyAttachment.dataUrl}
              download={sheet.signedCopyAttachment.name}
              className="text-[10px] text-cyan-400 hover:underline inline-flex items-center gap-1 truncate"
            >
              <FileText className="w-3 h-3 shrink-0" /> {sheet.signedCopyAttachment.name}
            </a>
          )}
        </div>
      </div>

      {/* Draw Signature Modal */}
      {showSignPad && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
              <h4 className="text-sm font-bold text-white">Employee Signature</h4>
              <button type="button" onClick={() => setShowSignPad(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="block space-y-1 text-xs">
              <span className="text-slate-400">Signer Name</span>
              <input
                type="text"
                value={signerName}
                onChange={e => setSignerName(e.target.value)}
                className="w-full px-3 py-2 bg-slate-950 border border-slate-700 rounded-lg text-white"
              />
            </label>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Draw signature below</span>
                <button
                  type="button"
                  onClick={clearCanvas}
                  className="text-amber-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Eraser className="w-3 h-3" /> Clear
                </button>
              </div>
              <canvas
                ref={canvasRef}
                width={390}
                height={140}
                onPointerDown={startDraw}
                onPointerMove={draw}
                onPointerUp={endDraw}
                onPointerLeave={endDraw}
                className="w-full h-[140px] bg-white rounded-lg border border-slate-600 cursor-crosshair touch-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSignPad(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveCanvasSignature}
                className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold cursor-pointer"
              >
                Save Signature
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
