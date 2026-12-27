import React, { useEffect, useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  PurchaseOrder,
  PurchaseOrderItem,
  PurchaseRequest,
  PurchaseRequestItem,
  CompanyProfile,
  Vendor,
  CompanyProject,
  Employee,
  CompanyDepartment
} from '../../types';
import {
  OFFICIAL_SEAL_IMG_URL,
  OFFICIAL_HR_SIGNATURE_URL,
  OFFICIAL_GM_SIGNATURE_URL
} from '../OfficialLetterHead';
import {
  DEFAULT_PO_TERMS,
  DEFAULT_PR_JUSTIFICATION,
  DEFAULT_PR_STAMP_GEOMETRY,
  DEFAULT_PO_STAMP_GEOMETRY,
  formatProcAmountWords,
  getProcurementHeaderMeta
} from '../../utils/procurementDocumentUtils';
import { DEFAULT_COMPANY_NAME_EN, getCompanyShortName } from '../../utils/companyBrandSync';

interface InlineFieldProps {
  editable?: boolean;
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  className?: string;
  multiline?: boolean;
  rows?: number;
  align?: 'left' | 'center' | 'right';
  listId?: string;
  textColor?: string;
}

const InlineField: React.FC<InlineFieldProps> = ({
  editable,
  value,
  onChange,
  placeholder,
  className = '',
  multiline = false,
  rows = 2,
  align = 'left',
  listId,
  textColor
}) => {
  if (!editable) {
    return (
      <span className={className} style={textColor ? { color: textColor } : undefined}>
        {value || placeholder || ''}
      </span>
    );
  }

  const alignClass =
    align === 'right' ? 'text-right' : align === 'center' ? 'text-center' : 'text-left';

  if (multiline) {
    return (
      <textarea
        rows={rows}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        style={textColor ? { color: textColor } : undefined}
        className={`pointer-events-auto w-full rounded-[2px] px-1 py-0.5 resize-none leading-snug focus:outline-none ${alignClass} ${className}`}
      />
    );
  }

  return (
    <input
      type="text"
      list={listId}
      value={value}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      style={textColor ? { color: textColor } : undefined}
      className={`pointer-events-auto w-full min-w-0 rounded-[2px] px-1 py-0 leading-tight focus:outline-none ${alignClass} ${className}`}
    />
  );
};

/* ============================================================================
 * DRAGGABLE & RESIZABLE BEHIND-TEXT STAMP / SIGNATURE OVERLAY
 * ==========================================================================*/

type StampKey = 'prepSig' | 'seal' | 'apprSig';
type HandleCorner = 'move' | 'nw' | 'ne' | 'sw' | 'se';

interface StampGeometry {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface DraggableSheetStampProps {
  id: StampKey;
  label: string;
  src: string;
  geometry: StampGeometry;
  selected: boolean;
  interactive: boolean;
  keepAspectSquare?: boolean;
  opacity?: number;
  accentColor?: 'sky' | 'amber';
  containerRef: React.RefObject<HTMLDivElement | null>;
  onSelect: (id: StampKey) => void;
  onChange: (next: StampGeometry) => void;
}

const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

const DraggableSheetStamp: React.FC<DraggableSheetStampProps> = ({
  id,
  label,
  src,
  geometry,
  selected,
  interactive,
  keepAspectSquare = false,
  opacity = 0.94,
  accentColor = 'sky',
  containerRef,
  onSelect,
  onChange
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const dragRef = useRef<{
    corner: HandleCorner;
    startClientX: number;
    startClientY: number;
    startGeo: StampGeometry;
    scale: number;
  } | null>(null);

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const handleMove = (e: PointerEvent) => {
      const st = dragRef.current;
      if (!st) return;

      const dx = (e.clientX - st.startClientX) / st.scale;
      const dy = (e.clientY - st.startClientY) / st.scale;
      const g = st.startGeo;

      if (st.corner === 'move') {
        const nextX = clamp(Math.round(g.x + dx), -30, 690);
        const nextY = clamp(Math.round(g.y + dy), -45, 70);
        onChangeRef.current({ ...g, x: nextX, y: nextY });
        return;
      }

      // Corner resizing
      const minW = keepAspectSquare ? 34 : 38;
      const maxW = 240;
      const minH = keepAspectSquare ? 34 : 20;
      const maxH = keepAspectSquare ? 240 : 140;

      if (keepAspectSquare) {
        let delta = 0;
        if (st.corner === 'se') delta = (dx + dy) * 0.65;
        else if (st.corner === 'ne') delta = (dx - dy) * 0.65;
        else if (st.corner === 'sw') delta = (-dx + dy) * 0.65;
        else delta = (-dx - dy) * 0.65;

        const nextSize = clamp(Math.round(g.w + delta), minW, maxW);
        const diff = nextSize - g.w;
        let nextX = g.x;
        let nextY = g.y;
        if (st.corner === 'nw' || st.corner === 'sw') nextX = Math.round(g.x - diff);
        if (st.corner === 'nw' || st.corner === 'ne') nextY = Math.round(g.y - diff);
        onChangeRef.current({ x: nextX, y: nextY, w: nextSize, h: nextSize });
      } else {
        let nextW = g.w;
        let nextH = g.h;
        let nextX = g.x;
        let nextY = g.y;

        if (st.corner === 'se') {
          nextW = clamp(Math.round(g.w + dx), minW, maxW);
          nextH = clamp(Math.round(g.h + dy), minH, maxH);
        } else if (st.corner === 'ne') {
          nextW = clamp(Math.round(g.w + dx), minW, maxW);
          nextH = clamp(Math.round(g.h - dy), minH, maxH);
          nextY = Math.round(g.y + (g.h - nextH));
        } else if (st.corner === 'sw') {
          nextW = clamp(Math.round(g.w - dx), minW, maxW);
          nextH = clamp(Math.round(g.h + dy), minH, maxH);
          nextX = Math.round(g.x + (g.w - nextW));
        } else {
          nextW = clamp(Math.round(g.w - dx), minW, maxW);
          nextH = clamp(Math.round(g.h - dy), minH, maxH);
          nextX = Math.round(g.x + (g.w - nextW));
          nextY = Math.round(g.y + (g.h - nextH));
        }
        onChangeRef.current({ x: nextX, y: nextY, w: nextW, h: nextH });
      }
    };

    const handleUp = () => {
      if (dragRef.current) {
        dragRef.current = null;
        setIsDragging(false);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [keepAspectSquare]);

  const startDrag = (e: React.PointerEvent, corner: HandleCorner) => {
    if (!interactive) return;
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    onSelect(id);

    let scale = 1;
    if (containerRef.current && containerRef.current.offsetWidth > 0) {
      const rect = containerRef.current.getBoundingClientRect();
      scale = rect.width / containerRef.current.offsetWidth || 1;
    }

    dragRef.current = {
      corner,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startGeo: { ...geometry },
      scale
    };
    setIsDragging(true);
  };

  const borderActive =
    accentColor === 'amber'
      ? 'border-amber-600 bg-amber-50/15'
      : 'border-sky-600 bg-sky-50/15';
  const handleBg = accentColor === 'amber' ? 'bg-amber-600' : 'bg-sky-600';

  return (
    <div
      onClick={e => {
        if (!interactive) return;
        e.stopPropagation();
        onSelect(id);
      }}
      onPointerDown={e => startDrag(e, 'move')}
      onDragStart={e => e.preventDefault()}
      title={interactive ? `Click & drag to move ${label} · Drag corners to resize` : undefined}
      style={{
        position: 'absolute',
        left: `${geometry.x}px`,
        top: `${geometry.y}px`,
        width: `${geometry.w}px`,
        height: `${geometry.h}px`,
        zIndex: selected || isDragging ? 25 : 1,
        mixBlendMode: 'multiply'
      }}
      className={`group select-none ${
        interactive
          ? `touch-none cursor-move ${
              selected || isDragging
                ? `border border-dashed ${borderActive}`
                : 'border border-transparent hover:border-dashed hover:border-sky-500/60 print:border-transparent'
            }`
          : 'pointer-events-none'
      }`}
    >
      <img
        src={src}
        alt={label}
        draggable={false}
        onDragStart={e => e.preventDefault()}
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          opacity,
          mixBlendMode: 'multiply'
        }}
        className="block pointer-events-none select-none"
      />

      {interactive && selected && (
        <>
          <span
            className="print:hidden absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[8.5px] font-bold shadow pointer-events-none whitespace-nowrap z-30"
            style={{ mixBlendMode: 'normal' }}
          >
            {label}: {geometry.w}×{geometry.h}px
          </span>

          {(['nw', 'ne', 'sw', 'se'] as const).map(corner => {
            const posClass =
              corner === 'nw'
                ? '-top-1.5 -left-1.5 cursor-nwse-resize'
                : corner === 'ne'
                ? '-top-1.5 -right-1.5 cursor-nesw-resize'
                : corner === 'sw'
                ? '-bottom-1.5 -left-1.5 cursor-nesw-resize'
                : '-bottom-1.5 -right-1.5 cursor-nwse-resize';
            return (
              <div
                key={corner}
                onPointerDown={e => startDrag(e, corner)}
                title={`Drag to resize ${label}`}
                style={{ mixBlendMode: 'normal' }}
                className={`print:hidden touch-none absolute ${posClass} w-3.5 h-3.5 flex items-center justify-center z-30`}
              >
                <span className={`w-2.5 h-2.5 rounded-sm ${handleBg} border border-white shadow block`} />
              </div>
            );
          })}
        </>
      )}
    </div>
  );
};

/* ============================================================================
 * 1. PURCHASE REQUISITION (PR-QA-2026-103) LIVE EDITABLE DOCUMENT SHEET
 * ==========================================================================*/

export interface PurchaseRequestDocumentSheetProps {
  pr: PurchaseRequest;
  company?: Partial<CompanyProfile> | null;
  editable?: boolean;
  onChange?: (updated: PurchaseRequest) => void;
  projects?: CompanyProject[];
  employees?: Employee[];
  departments?: CompanyDepartment[];
}

export const PurchaseRequestDocumentSheet: React.FC<PurchaseRequestDocumentSheetProps> = ({
  pr,
  company,
  editable = false,
  onChange,
  projects = [],
  employees = [],
  departments = []
}) => {
  const header = getProcurementHeaderMeta(company);
  const items = pr.items || [];
  const totalEst = items.reduce(
    (s, it) => s + (Number(it.estTotal) || Number(it.quantity) * Number(it.estRate) || 0),
    0
  );
  const words = formatProcAmountWords(totalEst);

  const [selectedStamp, setSelectedStamp] = useState<StampKey | null>(null);
  const signGridRef = useRef<HTMLDivElement | null>(null);
  const canDragStamps = Boolean(onChange);

  const patch = (fields: Partial<PurchaseRequest>) => {
    if (!onChange) return;
    onChange({ ...pr, ...fields });
  };

  const updateItem = (idx: number, field: keyof PurchaseRequestItem, rawVal: string | number) => {
    if (!onChange) return;
    const nextItems = items.map((it, i) => {
      if (i !== idx) return it;
      const updated = { ...it, [field]: rawVal };
      const qty = Number(field === 'quantity' ? rawVal : updated.quantity) || 0;
      const rate = Number(field === 'estRate' ? rawVal : updated.estRate) || 0;
      updated.quantity = qty;
      updated.estRate = rate;
      updated.estTotal = Number((qty * rate).toFixed(2));
      return updated;
    });
    const nextTotal = nextItems.reduce((s, it) => s + (Number(it.estTotal) || 0), 0);
    onChange({ ...pr, items: nextItems, totalEstimatedAmount: nextTotal });
  };

  const addItemRow = () => {
    if (!onChange) return;
    const nextSl = items.length + 1;
    const newRow: PurchaseRequestItem = {
      id: `pri-${Date.now()}-${nextSl}`,
      slno: nextSl,
      itemCode: `ITEM-${String(nextSl).padStart(3, '0')}`,
      description: '',
      unit: 'Pcs',
      quantity: 1,
      estRate: 0,
      estTotal: 0
    };
    onChange({ ...pr, items: [...items, newRow] });
  };

  const removeItemRow = (idx: number) => {
    if (!onChange || items.length <= 1) return;
    const nextItems = items
      .filter((_, i) => i !== idx)
      .map((it, i) => ({ ...it, slno: i + 1 }));
    const nextTotal = nextItems.reduce((s, it) => s + (Number(it.estTotal) || 0), 0);
    onChange({ ...pr, items: nextItems, totalEstimatedAmount: nextTotal });
  };

  const prepGeo: StampGeometry = {
    x: pr.prepSigX ?? DEFAULT_PR_STAMP_GEOMETRY.prepSig.x,
    y: pr.prepSigY ?? DEFAULT_PR_STAMP_GEOMETRY.prepSig.y,
    w: pr.prepSigW ?? DEFAULT_PR_STAMP_GEOMETRY.prepSig.w,
    h: pr.prepSigH ?? DEFAULT_PR_STAMP_GEOMETRY.prepSig.h
  };
  const sealGeo: StampGeometry = {
    x: pr.sealX ?? DEFAULT_PR_STAMP_GEOMETRY.seal.x,
    y: pr.sealY ?? DEFAULT_PR_STAMP_GEOMETRY.seal.y,
    w: pr.sealW ?? DEFAULT_PR_STAMP_GEOMETRY.seal.w,
    h: pr.sealH ?? DEFAULT_PR_STAMP_GEOMETRY.seal.h
  };
  const apprGeo: StampGeometry = {
    x: pr.apprSigX ?? DEFAULT_PR_STAMP_GEOMETRY.apprSig.x,
    y: pr.apprSigY ?? DEFAULT_PR_STAMP_GEOMETRY.apprSig.y,
    w: pr.apprSigW ?? DEFAULT_PR_STAMP_GEOMETRY.apprSig.w,
    h: pr.apprSigH ?? DEFAULT_PR_STAMP_GEOMETRY.apprSig.h
  };

  return (
    <div
      onClick={() => setSelectedStamp(null)}
      className="proc-paper-sheet bg-white text-slate-900 mx-auto border border-slate-300 select-text flex flex-col justify-between"
      style={{
        width: '210mm',
        minHeight: '296mm',
        padding: '8mm 9.5mm 7mm 9.5mm',
        fontFamily: 'Arial, "Helvetica Neue", Helvetica, sans-serif',
        fontSize: '9.5px',
        lineHeight: 1.28,
        backgroundColor: '#ffffff',
        color: '#0f172a'
      }}
    >
      {editable && (
        <>
          <datalist id="sheet-pr-staff-list">
            {employees.map(e => (
              <option key={e.id} value={e.name} />
            ))}
          </datalist>
          <datalist id="sheet-pr-dept-list">
            {departments.map(d => (
              <option key={d.id} value={d.name} />
            ))}
          </datalist>
          <datalist id="sheet-pr-project-list">
            {projects.map(p => (
              <option key={p.id} value={p.name} />
            ))}
          </datalist>
        </>
      )}

      <div className="flex-1 flex flex-col gap-2">
        {/* TOP HEADER BOX */}
        <div className="proc-sheet-box border-[1.5px] border-slate-800 grid grid-cols-[61%_39%] bg-white">
          <div className="p-2.5 flex items-center gap-3">
            <img
              src={header.logo}
              alt={`${header.contractorName} Logo`}
              className="w-12 h-12 object-contain rounded-full shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[8.5px] text-slate-600 italic">Contractor :</div>
              <div className="text-[12px] font-black text-slate-900 leading-tight tracking-tight">
                {header.contractorName}
              </div>
              <div className="text-[9.5px] font-bold text-slate-700" dir="rtl" style={{ textAlign: 'left' }}>
                {header.contractorArabic}
              </div>
              <div className="text-[7.5px] text-slate-600 leading-snug mt-0.5">
                {header.addressLine}
              </div>
            </div>
          </div>

          <div className="border-l-[1.5px] border-slate-800 flex flex-col">
            <div className="text-center text-[11px] font-black underline uppercase py-1 px-1.5 border-b border-slate-800 text-slate-900">
              PURCHASE REQUISITION (PR)
            </div>
            <div className="flex items-center justify-between px-2 py-0.5 border-b border-slate-300 text-[8.5px] gap-2">
              <span className="font-bold shrink-0">Request Date :</span>
              <div className="w-28">
                <InlineField
                  editable={editable}
                  value={pr.requestDate}
                  onChange={v => patch({ requestDate: v })}
                  align="right"
                />
              </div>
            </div>
            <div className="flex items-center justify-between px-2 py-0.5 border-b border-slate-800 text-[8.5px] gap-2">
              <span className="font-bold shrink-0">PR Ref :</span>
              <div className="w-36 font-extrabold">
                <InlineField
                  editable={editable}
                  value={pr.prNumber}
                  onChange={v => patch({ prNumber: v })}
                  align="right"
                  className="font-extrabold"
                />
              </div>
            </div>
            <div className="proc-sheet-band bg-[#c5d9ed] text-slate-900 font-extrabold uppercase text-[8px] text-center py-0.5 border-b border-slate-800 tracking-wide">
              REQUISITION DIVISION
            </div>
            <div className="p-1.5 space-y-0.5 text-[8.5px]">
              <div className="grid grid-cols-[72px_1fr] items-center gap-1">
                <span className="font-bold">Department</span>
                <div className="flex items-center gap-1 min-w-0">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    listId="sheet-pr-dept-list"
                    value={pr.department}
                    onChange={v => patch({ department: v })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-[72px_1fr] items-center gap-1">
                <span className="font-bold">Requester</span>
                <div className="flex items-center gap-1 min-w-0">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    listId="sheet-pr-staff-list"
                    value={pr.requesterName}
                    onChange={v => {
                      const emp = employees.find(e => e.name.toLowerCase() === v.trim().toLowerCase());
                      if (emp) {
                        patch({
                          requesterName: emp.name,
                          requesterDesignation: emp.designation || pr.requesterDesignation,
                          department: emp.department || pr.department,
                          preparedByName: emp.name,
                          preparedByRole: emp.designation || pr.preparedByRole
                        });
                      } else {
                        patch({ requesterName: v });
                      }
                    }}
                  />
                </div>
              </div>
              <div className="grid grid-cols-[72px_1fr] items-center gap-1">
                <span className="font-bold">Designation</span>
                <div className="flex items-center gap-1 min-w-0">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={pr.requesterDesignation}
                    onChange={v => patch({ requesterDesignation: v })}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* TWO-COLUMN PARTICULARS & PROJECT SCHEDULE */}
        <div className="grid grid-cols-2 gap-2">
          <div className="proc-sheet-box border border-slate-800 bg-white">
            <div className="proc-sheet-band bg-[#c5d9ed] font-extrabold uppercase text-[8px] text-center py-0.5 border-b border-slate-800">
              REQUISITION PARTICULARS &amp; CLASSIFICATION
            </div>
            <div className="p-1.5 space-y-0.5 text-[8.5px]">
              <div className="grid grid-cols-[90px_1fr] items-center gap-1">
                <span className="font-bold">Flow / Category</span>
                <div className="flex items-center gap-1">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={pr.flowCategory}
                    onChange={v => patch({ flowCategory: v })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-[90px_1fr] items-center gap-1">
                <span className="font-bold">Sub-Category</span>
                <div className="flex items-center gap-1">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={pr.subCategory}
                    onChange={v => patch({ subCategory: v })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-[90px_1fr] items-center gap-1">
                <span className="font-bold">Priority Status</span>
                <div className="flex items-center gap-1">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={pr.priorityStatus}
                    onChange={v => patch({ priorityStatus: v })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-[90px_1fr] items-center gap-1">
                <span className="font-bold">Approval Status</span>
                <div className="flex items-center gap-1">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={pr.approvalStatusLabel || pr.status}
                    onChange={v => patch({ approvalStatusLabel: v })}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="proc-sheet-box border border-slate-800 bg-white">
            <div className="proc-sheet-band bg-[#c5d9ed] font-extrabold uppercase text-[8px] text-center py-0.5 border-b border-slate-800">
              PROJECT SITE &amp; DELIVERY SCHEDULE
            </div>
            <div className="p-1.5 space-y-0.5 text-[8.5px]">
              <div className="grid grid-cols-[90px_1fr] items-center gap-1">
                <span className="font-bold">Project Name</span>
                <div className="flex items-center gap-1 font-bold">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    listId="sheet-pr-project-list"
                    value={pr.projectName}
                    onChange={v => {
                      const proj = projects.find(p => p.name.toLowerCase() === v.trim().toLowerCase());
                      if (proj) {
                        patch({
                          projectName: proj.name,
                          projectCode: proj.code || pr.projectCode,
                          siteWarehouse: proj.location || pr.siteWarehouse
                        });
                      } else {
                        patch({ projectName: v });
                      }
                    }}
                    className="font-bold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-[90px_1fr] items-center gap-1">
                <span className="font-bold">Project Code</span>
                <div className="flex items-center gap-1">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={pr.projectCode}
                    onChange={v => patch({ projectCode: v })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-[90px_1fr] items-center gap-1">
                <span className="font-bold">Target Date</span>
                <div className="flex items-center gap-1">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={pr.targetDate}
                    onChange={v => patch({ targetDate: v })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-[90px_1fr] items-center gap-1">
                <span className="font-bold">Site / Warehouse</span>
                <div className="flex items-center gap-1">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={pr.siteWarehouse}
                    onChange={v => patch({ siteWarehouse: v })}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 3-COLUMN SUMMARY STRIP */}
        <table className="w-full border-collapse border border-slate-800 text-[8.5px]">
          <thead>
            <tr className="proc-sheet-band bg-[#c5d9ed] font-extrabold text-center">
              <th className="border border-slate-800 py-1 px-2 w-[22%]">PR Reference #</th>
              <th className="border border-slate-800 py-1 px-2 w-[56%]">Requisition Title / Subject</th>
              <th className="border border-slate-800 py-1 px-2 w-[22%]">Target Site Date</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-slate-800 p-1 text-center font-bold">{pr.prNumber}</td>
              <td className="border border-slate-800 p-1 text-center font-bold">
                <InlineField
                  editable={editable}
                  value={pr.titleSubject}
                  onChange={v => patch({ titleSubject: v })}
                  align="center"
                  className="font-bold"
                />
              </td>
              <td className="border border-slate-800 p-1 text-center">
                <InlineField
                  editable={editable}
                  value={pr.targetDate}
                  onChange={v => patch({ targetDate: v })}
                  align="center"
                />
              </td>
            </tr>
          </tbody>
        </table>

        {/* LINE ITEMS TABLE */}
        <div>
          <table className="w-full border-collapse border-[1.5px] border-slate-800 text-[8.5px] table-fixed">
            <thead>
              <tr className="proc-sheet-band bg-[#c5d9ed] font-extrabold uppercase text-[8px]">
                <th className="border border-slate-800 p-1 w-8 text-center">SL.</th>
                <th className="border border-slate-800 p-1 w-20 text-center">ITEM CODE</th>
                <th className="border border-slate-800 p-1 text-left">DESCRIPTION / TECHNICAL SPECIFICATIONS</th>
                <th className="border border-slate-800 p-1 w-12 text-center">U.M.</th>
                <th className="border border-slate-800 p-1 w-14 text-right">QTY.</th>
                <th className="border border-slate-800 p-1 w-20 text-right">EST. RATE (QAR)</th>
                <th className="border border-slate-800 p-1 w-22 text-right">EST. TOTAL (QAR)</th>
                {editable && <th className="border border-slate-800 p-1 w-7 print:hidden"></th>}
              </tr>
            </thead>
            <tbody>
              {items.map((it, idx) => {
                const qty = Number(it.quantity) || 0;
                const rate = Number(it.estRate) || 0;
                const lineTot = Number(it.estTotal) || qty * rate;
                return (
                  <tr key={it.id || idx}>
                    <td className="border border-slate-800 p-1 text-center">{it.slno || idx + 1}</td>
                    <td className="border border-slate-800 p-1 text-center font-mono">
                      <InlineField
                        editable={editable}
                        value={it.itemCode}
                        onChange={v => updateItem(idx, 'itemCode', v)}
                        align="center"
                        className="font-mono"
                      />
                    </td>
                    <td className="border border-slate-800 p-1 font-bold">
                      <InlineField
                        editable={editable}
                        value={it.description}
                        onChange={v => updateItem(idx, 'description', v)}
                        placeholder="Item technical specification..."
                        className="font-bold"
                      />
                    </td>
                    <td className="border border-slate-800 p-1 text-center">
                      <InlineField
                        editable={editable}
                        value={it.unit}
                        onChange={v => updateItem(idx, 'unit', v)}
                        align="center"
                      />
                    </td>
                    <td className="border border-slate-800 p-1 text-right font-bold">
                      {editable ? (
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={it.quantity}
                          onChange={e => updateItem(idx, 'quantity', parseFloat(e.target.value) || 0)}
                          className="w-full text-right rounded-[2px] px-1 font-bold focus:outline-none"
                        />
                      ) : (
                        qty.toLocaleString('en-US')
                      )}
                    </td>
                    <td className="border border-slate-800 p-1 text-right font-mono">
                      {editable ? (
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={it.estRate}
                          onChange={e => updateItem(idx, 'estRate', parseFloat(e.target.value) || 0)}
                          className="w-full text-right rounded-[2px] px-1 font-mono focus:outline-none"
                        />
                      ) : (
                        rate.toFixed(2)
                      )}
                    </td>
                    <td className="border border-slate-800 p-1 text-right font-mono font-extrabold">
                      {lineTot.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    {editable && (
                      <td className="border border-slate-800 p-0.5 text-center print:hidden">
                        <button
                          type="button"
                          onClick={() => removeItemRow(idx)}
                          disabled={items.length <= 1}
                          className="text-slate-500 hover:text-rose-600 disabled:opacity-30 p-0.5"
                          title="Remove row"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {editable && (
            <div className="mt-1 flex justify-end print:hidden">
              <button
                type="button"
                onClick={addItemRow}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700 hover:text-sky-900 bg-sky-50 border border-sky-300 px-2 py-0.5 rounded"
              >
                <Plus className="w-3 h-3" />
                <span>Add Item Line</span>
              </button>
            </div>
          )}
        </div>

        {/* TOTAL ESTIMATED COMMITMENT & AMOUNT IN WORDS */}
        <div className="proc-sheet-box border border-slate-800 bg-white">
          <div className="flex items-center justify-between px-2.5 py-1.5 font-extrabold text-[9.5px] text-slate-900">
            <span>TOTAL ESTIMATED COMMITMENT (QAR)</span>
            <span className="font-mono text-[10.5px]">
              QAR {totalEst.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>
          <div className="border-t border-slate-800 px-2.5 py-1 flex items-center gap-3 text-[8.5px] text-slate-900">
            <span className="font-extrabold shrink-0">Amount in Words:</span>
            <span className="font-extrabold italic">{words}</span>
          </div>
        </div>

        {/* JUSTIFICATION / SCOPE */}
        <div className="proc-sheet-box border border-slate-800 px-2.5 py-1.5 flex items-start gap-3 text-[8.5px] bg-white">
          <span className="font-extrabold shrink-0 mt-0.5">JUSTIFICATION / SCOPE:</span>
          <div className="flex-1 leading-snug">
            <InlineField
              editable={editable}
              multiline
              rows={2}
              value={pr.justificationScope || DEFAULT_PR_JUSTIFICATION}
              onChange={v => patch({ justificationScope: v })}
            />
          </div>
        </div>

        {/* 3-COLUMN APPROVAL SIGN-OFF (Fixed height, behind-text draggable/resizable stamps) */}
        <div className="mt-1">
          <div
            ref={signGridRef}
            className="proc-sheet-box border border-slate-800 grid grid-cols-3 h-[70px] min-h-[70px] relative bg-white overflow-visible"
          >
            {pr.showSignatures !== false && (
              <DraggableSheetStamp
                id="prepSig"
                label="Prepared Sign"
                src={pr.preparedBySignatureUrl || OFFICIAL_HR_SIGNATURE_URL}
                geometry={prepGeo}
                selected={selectedStamp === 'prepSig'}
                interactive={canDragStamps}
                opacity={0.9}
                containerRef={signGridRef}
                onSelect={setSelectedStamp}
                onChange={g => patch({ prepSigX: g.x, prepSigY: g.y, prepSigW: g.w, prepSigH: g.h })}
              />
            )}

            {pr.showSeal !== false && (
              <DraggableSheetStamp
                id="seal"
                label="Official Seal"
                src={pr.sealUrl || OFFICIAL_SEAL_IMG_URL}
                geometry={sealGeo}
                selected={selectedStamp === 'seal'}
                interactive={canDragStamps}
                keepAspectSquare
                opacity={0.92}
                accentColor="amber"
                containerRef={signGridRef}
                onSelect={setSelectedStamp}
                onChange={g => patch({ sealX: g.x, sealY: g.y, sealW: g.w, sealH: g.h })}
              />
            )}

            {(pr.status === 'Approved for PO Issuance' || pr.status === 'PO Issued') && pr.showSignatures !== false && (
              <DraggableSheetStamp
                id="apprSig"
                label="GM Sign"
                src={pr.approvedBySignatureUrl || OFFICIAL_GM_SIGNATURE_URL}
                geometry={apprGeo}
                selected={selectedStamp === 'apprSig'}
                interactive={canDragStamps}
                opacity={0.94}
                containerRef={signGridRef}
                onSelect={setSelectedStamp}
                onChange={g => patch({ apprSigX: g.x, apprSigY: g.y, apprSigW: g.w, apprSigH: g.h })}
              />
            )}

            <div className="p-2 border-r border-slate-800 text-center flex flex-col justify-between items-center relative z-[2] pointer-events-none">
              <span className="font-extrabold text-[8.5px]">Prepared By</span>
              <div className="w-full text-[7.8px] text-slate-700">
                <InlineField
                  editable={editable}
                  value={`${pr.preparedByName || pr.requesterName} (${pr.preparedByRole || pr.requesterDesignation})`}
                  onChange={v => patch({ preparedByName: v })}
                  align="center"
                />
              </div>
            </div>
            <div className="p-2 border-r border-slate-800 text-center flex flex-col justify-between items-center relative z-[2] pointer-events-none">
              <span className="font-extrabold text-[8.5px]">Reviewed By</span>
              <div className="w-full text-[7.8px] text-slate-700">
                <InlineField
                  editable={editable}
                  value={pr.reviewedByName || 'Project Manager / Site In-Charge'}
                  onChange={v => patch({ reviewedByName: v })}
                  align="center"
                />
              </div>
            </div>
            <div className="p-2 text-center flex flex-col justify-between items-center relative z-[2] pointer-events-none">
              <span className="font-extrabold text-[8.5px]">Approved By</span>
              <div className="w-full text-[7.8px] text-slate-700">
                <InlineField
                  editable={editable}
                  value={pr.approvedByRole || 'Management / Finance Director'}
                  onChange={v => patch({ approvedByRole: v })}
                  align="center"
                />
              </div>
            </div>
          </div>
          <div className="text-center font-extrabold text-[7.5px] uppercase py-1 border-b-[1.5px] border-slate-800 text-slate-900">
            ALL PURCHASE REQUESTS SHALL BEAR THE APPROVAL SIGNATURE OF THE MANAGEMENT FOR VALIDATION
          </div>
        </div>
      </div>

      {/* FOOTER */}
      <div className="border-t border-slate-400 pt-1 mt-2 flex items-center justify-between text-[7.8px] text-slate-600">
        <span>Document no.: {pr.prNumber}</span>
        <span>{company?.name?.trim() || DEFAULT_COMPANY_NAME_EN} Requisition System &bull; Page 1 of 1</span>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. PURCHASE ORDER (ATC-QR-1126-1186) LIVE EDITABLE DOCUMENT SHEET
 * ==========================================================================*/

export interface PurchaseOrderDocumentSheetProps {
  po: PurchaseOrder;
  company?: Partial<CompanyProfile> | null;
  editable?: boolean;
  onChange?: (updated: PurchaseOrder) => void;
  vendors?: Vendor[];
  projects?: CompanyProject[];
}

export const PurchaseOrderDocumentSheet: React.FC<PurchaseOrderDocumentSheetProps> = ({
  po,
  company,
  editable = false,
  onChange,
  vendors = [],
  projects = []
}) => {
  const header = getProcurementHeaderMeta(company);
  const items = po.items || [];
  const subtotal = items.reduce(
    (s, it) => s + (Number(it.totalPrice) || Number(it.quantity) * Number(it.unitPrice) || 0),
    0
  );
  const totalAmount = editable ? subtotal : Number(po.totalAmount) > 0 ? Number(po.totalAmount) : subtotal;
  const words = formatProcAmountWords(totalAmount);

  const showPrepSig = po.showPreparedSignature !== false;
  const showApprSig =
    po.showApprovedSignature ?? (po.status === 'Approved' || po.status === 'Issued' || po.status === 'Delivered');
  const showSeal = po.showSeal !== false;

  const [selectedStamp, setSelectedStamp] = useState<StampKey | null>(null);
  const signGridRef = useRef<HTMLDivElement | null>(null);
  const canDragStamps = Boolean(onChange);

  const patch = (fields: Partial<PurchaseOrder>) => {
    if (!onChange) return;
    onChange({ ...po, ...fields });
  };

  const updateItem = (idx: number, field: keyof PurchaseOrderItem, rawVal: string | number) => {
    if (!onChange) return;
    const nextItems = items.map((it, i) => {
      if (i !== idx) return it;
      const updated = { ...it, [field]: rawVal };
      const qty = Number(field === 'quantity' ? rawVal : updated.quantity) || 0;
      const unitP = Number(field === 'unitPrice' ? rawVal : updated.unitPrice) || 0;
      updated.quantity = qty;
      updated.unitPrice = unitP;
      updated.totalPrice = Number((qty * unitP).toFixed(2));
      return updated;
    });
    const nextSub = nextItems.reduce((s, it) => s + (Number(it.totalPrice) || 0), 0);
    onChange({
      ...po,
      items: nextItems,
      subtotal: nextSub,
      totalAmount: nextSub + (Number(po.taxAmount) || 0)
    });
  };

  const addItemRow = () => {
    if (!onChange) return;
    const nextSl = items.length + 1;
    const nextCode = `ITEM-${String(nextSl).padStart(3, '0')}`;
    const newRow: PurchaseOrderItem = {
      id: `poi-${Date.now()}-${nextSl}`,
      slno: nextSl,
      itemCode: nextCode,
      costCode: nextCode,
      description: '',
      unit: 'PCS',
      quantity: 1,
      unitPrice: 0,
      totalPrice: 0
    };
    onChange({ ...po, items: [...items, newRow] });
  };

  const removeItemRow = (idx: number) => {
    if (!onChange || items.length <= 1) return;
    const nextItems = items
      .filter((_, i) => i !== idx)
      .map((it, i) => ({ ...it, slno: i + 1 }));
    const nextSub = nextItems.reduce((s, it) => s + (Number(it.totalPrice) || 0), 0);
    onChange({
      ...po,
      items: nextItems,
      subtotal: nextSub,
      totalAmount: nextSub + (Number(po.taxAmount) || 0)
    });
  };

  const prepGeo: StampGeometry = {
    x: po.prepSigX ?? DEFAULT_PO_STAMP_GEOMETRY.prepSig.x,
    y: po.prepSigY ?? DEFAULT_PO_STAMP_GEOMETRY.prepSig.y,
    w: po.prepSigW ?? DEFAULT_PO_STAMP_GEOMETRY.prepSig.w,
    h: po.prepSigH ?? DEFAULT_PO_STAMP_GEOMETRY.prepSig.h
  };
  const sealGeo: StampGeometry = {
    x: po.sealX ?? DEFAULT_PO_STAMP_GEOMETRY.seal.x,
    y: po.sealY ?? DEFAULT_PO_STAMP_GEOMETRY.seal.y,
    w: po.sealW ?? po.sealSize ?? DEFAULT_PO_STAMP_GEOMETRY.seal.w,
    h: po.sealH ?? po.sealSize ?? DEFAULT_PO_STAMP_GEOMETRY.seal.h
  };
  const apprGeo: StampGeometry = {
    x: po.apprSigX ?? DEFAULT_PO_STAMP_GEOMETRY.apprSig.x,
    y: po.apprSigY ?? DEFAULT_PO_STAMP_GEOMETRY.apprSig.y,
    w: po.apprSigW ?? DEFAULT_PO_STAMP_GEOMETRY.apprSig.w,
    h: po.apprSigH ?? DEFAULT_PO_STAMP_GEOMETRY.apprSig.h
  };

  return (
    <div
      onClick={() => setSelectedStamp(null)}
      className="proc-paper-sheet bg-white text-slate-900 mx-auto border border-slate-300 select-text flex flex-col justify-between"
      style={{
        width: '210mm',
        minHeight: '296mm',
        padding: '8mm 9.5mm 7mm 9.5mm',
        fontFamily: 'Arial, "Helvetica Neue", Helvetica, sans-serif',
        fontSize: '9px',
        lineHeight: 1.28,
        backgroundColor: '#ffffff',
        color: '#0f172a'
      }}
    >
      {editable && (
        <>
          <datalist id="sheet-po-vendor-list">
            {vendors.map(v => (
              <option key={v.id} value={v.name} />
            ))}
          </datalist>
          <datalist id="sheet-po-project-list">
            {projects.map(p => (
              <option key={p.id} value={p.name} />
            ))}
          </datalist>
        </>
      )}

      <div className="flex-1 flex flex-col gap-1.5">
        {/* TOP HEADER BOX */}
        <div className="proc-sheet-box border-[1.5px] border-slate-800 grid grid-cols-[61%_39%] bg-white">
          <div className="p-2 flex items-center gap-2.5">
            <img
              src={header.logo}
              alt={`${po.contractorName || header.contractorName} Logo`}
              className="w-12 h-12 object-contain rounded-full shrink-0"
            />
            <div className="min-w-0 flex-1">
              <div className="text-[8.5px] text-slate-600">Contractor / Buyer:</div>
              <div className="text-[11.5px] font-black text-slate-900 leading-tight">
                {po.contractorName || header.contractorName}
              </div>
              <div className="text-[9px] font-bold text-slate-700" dir="rtl" style={{ textAlign: 'left' }}>
                {po.contractorArabicName || header.contractorArabic}
              </div>
              <div className="text-[7.5px] text-slate-600 leading-snug">{header.addressLine}</div>
              <div className="text-[7.5px] text-slate-600 leading-snug">
                Tax Card: {po.contractorTaxCard || company?.taxNumber || ''} | Web: {po.contractorWeb || company?.website || ''}
              </div>
            </div>
          </div>

          <div className="border-l-[1.5px] border-slate-800 flex flex-col">
            <div className="proc-sheet-band bg-[#c5d9ed] text-slate-900 font-black uppercase text-[10px] text-center py-1 border-b border-slate-800 tracking-wide">
              PURCHASE ORDER
            </div>
            <div className="flex items-center justify-between px-2 py-0.5 border-b border-slate-300 text-[8.2px] gap-2">
              <span className="font-bold shrink-0">PO Ref :</span>
              <div className="w-36 font-extrabold">
                <InlineField
                  editable={editable}
                  value={po.poNumber}
                  onChange={v => patch({ poNumber: v })}
                  align="right"
                  className="font-extrabold"
                />
              </div>
            </div>
            <div className="flex items-center justify-between px-2 py-0.5 border-b border-slate-800 text-[8.2px] gap-2">
              <span className="font-bold shrink-0">Order Date :</span>
              <div className="w-28">
                <InlineField
                  editable={editable}
                  value={po.date}
                  onChange={v => patch({ date: v })}
                  align="right"
                />
              </div>
            </div>
            <div className="proc-sheet-band bg-[#c5d9ed] text-slate-900 font-extrabold uppercase text-[8px] text-center py-0.5 border-b border-slate-800">
              ISSUING DEPARTMENT
            </div>
            <div className="p-1.5 space-y-0.5 text-[8.2px]">
              <div className="grid grid-cols-[72px_1fr] items-center gap-1">
                <span className="font-bold">Contact :</span>
                <InlineField
                  editable={editable}
                  value={po.issuingContact || 'General Manager'}
                  onChange={v => patch({ issuingContact: v })}
                />
              </div>
              <div className="grid grid-cols-[72px_1fr] items-center gap-1">
                <span className="font-bold">Phone / Tel :</span>
                <InlineField
                  editable={editable}
                  value={po.issuingPhone || ''}
                  onChange={v => patch({ issuingPhone: v })}
                />
              </div>
              <div className="grid grid-cols-[72px_1fr] items-center gap-1">
                <span className="font-bold">Email :</span>
                <InlineField
                  editable={editable}
                  value={po.issuingEmail || ''}
                  onChange={v => patch({ issuingEmail: v })}
                />
              </div>
            </div>
          </div>
        </div>

        {/* VENDOR & DELIVERY SPECIFICATIONS */}
        <div className="grid grid-cols-2 gap-2">
          <div className="proc-sheet-box border border-slate-800 bg-white">
            <div className="proc-sheet-band bg-[#c5d9ed] font-extrabold uppercase text-[8px] text-center py-0.5 border-b border-slate-800">
              VENDOR / SUPPLIER INFORMATION
            </div>
            <div className="p-1.5 space-y-0.5 text-[8.2px]">
              <div className="grid grid-cols-[90px_1fr] items-center gap-1">
                <span className="font-bold">Company Name</span>
                <div className="flex items-center gap-1 font-bold">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    listId="sheet-po-vendor-list"
                    value={po.vendorName}
                    onChange={v => {
                      const matched = vendors.find(vn => vn.name.toLowerCase() === v.trim().toLowerCase());
                      if (matched) {
                        patch({
                          vendorId: matched.id,
                          vendorName: matched.name,
                          vendorCR: matched.crNumber || po.vendorCR,
                          vendorTaxCard: matched.taxId || po.vendorTaxCard,
                          vendorContactPerson: matched.contactPerson || po.vendorContactPerson,
                          vendorAddress: matched.address || po.vendorAddress,
                          vendorPhone: matched.phone || po.vendorPhone,
                          paymentTerms: matched.paymentTerms || po.paymentTerms,
                          vendorAcceptanceName: matched.contactPerson || matched.name
                        });
                      } else {
                        patch({ vendorName: v });
                      }
                    }}
                    className="font-bold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-[90px_1fr] items-center gap-1">
                <span className="font-bold">Address / City</span>
                <div className="flex items-center gap-1">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={po.vendorAddress || 'Doha, State of Qatar'}
                    onChange={v => patch({ vendorAddress: v })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-[90px_1fr] items-center gap-1">
                <span className="font-bold">Contact Person</span>
                <div className="flex items-center gap-1">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={po.vendorContactPerson || 'Sales Representative'}
                    onChange={v => patch({ vendorContactPerson: v })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-[90px_1fr] items-center gap-1">
                <span className="font-bold">Telephone / Mob</span>
                <div className="flex items-center gap-1">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={po.vendorPhone || ''}
                    onChange={v => patch({ vendorPhone: v })}
                    placeholder="+974 ..."
                  />
                </div>
              </div>
              <div className="grid grid-cols-[90px_1fr] items-center gap-1">
                <span className="font-bold">CR / Tax Card</span>
                <div className="flex items-center gap-1">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={po.vendorCR || po.vendorTaxCard || ''}
                    onChange={v => patch({ vendorCR: v })}
                    placeholder="CR Number"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="proc-sheet-box border border-slate-800 bg-white">
            <div className="proc-sheet-band bg-[#c5d9ed] font-extrabold uppercase text-[8px] text-center py-0.5 border-b border-slate-800">
              DELIVERY &amp; SITE SPECIFICATIONS
            </div>
            <div className="p-1.5 space-y-0.5 text-[8.2px]">
              <div className="grid grid-cols-[88px_1fr] items-center gap-1">
                <span className="font-bold">Project Name</span>
                <div className="flex items-center gap-1 font-bold">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    listId="sheet-po-project-list"
                    value={po.project}
                    onChange={v => {
                      const matched = projects.find(p => p.name.toLowerCase() === v.trim().toLowerCase());
                      if (matched) {
                        patch({
                          project: matched.name,
                          deliverySite: matched.location || po.deliverySite,
                          deliveryLocation: matched.location || po.deliveryLocation
                        });
                      } else {
                        patch({ project: v });
                      }
                    }}
                    className="font-bold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-[88px_1fr] items-center gap-1">
                <span className="font-bold">Delivery Site</span>
                <div className="flex items-center gap-1">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={po.deliverySite || po.deliveryLocation}
                    onChange={v => patch({ deliverySite: v, deliveryLocation: v })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-[88px_1fr] items-center gap-1">
                <span className="font-bold">Delivery Date</span>
                <div className="flex items-center gap-1">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={po.deliveryDate || po.mobilizationDate || po.date}
                    onChange={v => patch({ deliveryDate: v })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-[88px_1fr] items-center gap-1">
                <span className="font-bold">Site Contact</span>
                <div className="flex items-center gap-1">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={po.siteContact || po.requestedBy || ''}
                    onChange={v => patch({ siteContact: v })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-[88px_1fr] items-center gap-1">
                <span className="font-bold">Dispatch Depot</span>
                <div className="flex items-center gap-1">
                  <span>:</span>
                  <InlineField
                    editable={editable}
                    value={po.dispatchDepot || po.deliveryLocation || 'Raslaffan'}
                    onChange={v => patch({ dispatchDepot: v })}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* TWO-TIER REFERENCE GRID */}
        <div className="proc-sheet-box border border-slate-800 bg-white">
          <table className="w-full border-collapse text-[8.2px] table-fixed">
            <thead>
              <tr className="proc-sheet-band bg-[#c5d9ed] font-extrabold uppercase text-[7.8px] text-center">
                <th className="border-b border-r border-slate-800 py-1 px-2 w-[28%]">PO REFERENCE</th>
                <th className="border-b border-r border-slate-800 py-1 px-2 w-[44%]">PAYMENT TERMS</th>
                <th className="border-b border-slate-800 py-1 px-2 w-[28%]">QUOTATION / OFFER REF.</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border-b border-r border-slate-800 p-1 text-center font-extrabold">
                  {po.poNumber}
                </td>
                <td className="border-b border-r border-slate-800 p-1 text-center">
                  <InlineField
                    editable={editable}
                    value={po.paymentTerms}
                    onChange={v => patch({ paymentTerms: v })}
                    align="center"
                  />
                  {(editable || po.creditPeriodText) && (
                    <div className="proc-blue-text text-[#1d4ed8] font-bold text-[7.5px] mt-0.5">
                      <InlineField
                        editable={editable}
                        value={po.creditPeriodText || ''}
                        onChange={v => patch({ creditPeriodText: v })}
                        placeholder="Credit Period: 90 Days Credit"
                        align="center"
                        textColor="#1d4ed8"
                        className="font-bold text-[7.5px]"
                      />
                    </div>
                  )}
                </td>
                <td className="border-b border-slate-800 p-1 text-center">
                  <InlineField
                    editable={editable}
                    value={po.quotationRef || ''}
                    onChange={v => patch({ quotationRef: v })}
                    placeholder="Quotation Ref"
                    align="center"
                  />
                </td>
              </tr>
            </tbody>
          </table>

          <table className="w-full border-collapse text-[8.2px] table-fixed">
            <thead>
              <tr className="proc-sheet-band bg-[#c5d9ed] font-extrabold uppercase text-[7.8px] text-center">
                <th className="border-b border-r border-slate-800 py-1 px-1.5 w-[22%]">PR REFERENCE #</th>
                <th className="border-b border-r border-slate-800 py-1 px-1.5 w-[28%]">REQUESTED BY</th>
                <th className="border-b border-r border-slate-800 py-1 px-1.5 w-[20%]">COST CENTER</th>
                <th className="border-b border-slate-800 py-1 px-1.5 w-[30%]">CATEGORY / SCOPE</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td className="border-r border-slate-800 p-1 text-center">
                  <InlineField
                    editable={editable}
                    value={po.prReferenceNumber || 'Direct PO'}
                    onChange={v => patch({ prReferenceNumber: v })}
                    align="center"
                  />
                </td>
                <td className="border-r border-slate-800 p-1 text-center">
                  <InlineField
                    editable={editable}
                    value={po.requestedBy}
                    onChange={v => patch({ requestedBy: v })}
                    align="center"
                  />
                </td>
                <td className="border-r border-slate-800 p-1 text-center">
                  <InlineField
                    editable={editable}
                    value={po.costCenter || 'CC-QA-2026-01'}
                    onChange={v => patch({ costCenter: v })}
                    align="center"
                  />
                </td>
                <td className="p-1 text-center">
                  <InlineField
                    editable={editable}
                    value={po.categoryScope || po.scopeOfWork || 'Supply of Material'}
                    onChange={v => patch({ categoryScope: v, scopeOfWork: v })}
                    align="center"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* LINE ITEMS TABLE */}
        <div>
          <table className="w-full border-collapse border-[1.5px] border-slate-800 text-[8.2px] table-fixed">
            <thead>
              <tr className="proc-sheet-band bg-[#c5d9ed] font-extrabold uppercase text-[7.8px]">
                <th className="border border-slate-800 p-1 w-8 text-center">SL.</th>
                <th className="border border-slate-800 p-1 w-20 text-center">ITEM CODE</th>
                <th className="border border-slate-800 p-1 text-left">ITEM DESCRIPTION / SPECIFICATIONS</th>
                <th className="border border-slate-800 p-1 w-12 text-center">U.M.</th>
                <th className="border border-slate-800 p-1 w-14 text-right">QTY.</th>
                <th className="border border-slate-800 p-1 w-18 text-right">UNIT PRICE</th>
                <th className="border border-slate-800 p-1 w-20 text-right">TOTAL (QAR)</th>
                {editable && <th className="border border-slate-800 p-1 w-7 print:hidden"></th>}
              </tr>
            </thead>
            <tbody>
              {items.map((it, idx) => {
                const qty = Number(it.quantity) || 0;
                const unitP = Number(it.unitPrice) || 0;
                const tot = Number(it.totalPrice) || qty * unitP;
                return (
                  <tr key={it.id || idx}>
                    <td className="border border-slate-800 p-1 text-center">{it.slno || idx + 1}</td>
                    <td className="border border-slate-800 p-1 text-center font-mono">
                      <InlineField
                        editable={editable}
                        value={it.itemCode || it.costCode || `ITEM-${String(idx + 1).padStart(3, '0')}`}
                        onChange={v => updateItem(idx, 'itemCode', v)}
                        align="center"
                        className="font-mono"
                      />
                    </td>
                    <td className="border border-slate-800 p-1 font-bold">
                      <InlineField
                        editable={editable}
                        value={it.description}
                        onChange={v => updateItem(idx, 'description', v)}
                        placeholder="Item description & specification..."
                        className="font-bold"
                      />
                    </td>
                    <td className="border border-slate-800 p-1 text-center">
                      <InlineField
                        editable={editable}
                        value={(it.unit || 'PCS').toUpperCase()}
                        onChange={v => updateItem(idx, 'unit', v)}
                        align="center"
                      />
                    </td>
                    <td className="border border-slate-800 p-1 text-right">
                      {editable ? (
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={it.quantity}
                          onChange={e => updateItem(idx, 'quantity', parseFloat(e.target.value) || 0)}
                          className="w-full text-right rounded-[2px] px-1 focus:outline-none"
                        />
                      ) : (
                        qty.toFixed(2)
                      )}
                    </td>
                    <td className="border border-slate-800 p-1 text-right font-mono">
                      {editable ? (
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={it.unitPrice}
                          onChange={e => updateItem(idx, 'unitPrice', parseFloat(e.target.value) || 0)}
                          className="w-full text-right rounded-[2px] px-1 font-mono focus:outline-none"
                        />
                      ) : (
                        unitP.toFixed(2)
                      )}
                    </td>
                    <td className="border border-slate-800 p-1 text-right font-mono font-extrabold">
                      {tot.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    {editable && (
                      <td className="border border-slate-800 p-0.5 text-center print:hidden">
                        <button
                          type="button"
                          onClick={() => removeItemRow(idx)}
                          disabled={items.length <= 1}
                          className="text-slate-500 hover:text-rose-600 disabled:opacity-30 p-0.5"
                          title="Remove row"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={6} className="border border-slate-800 py-1 px-2 text-right font-extrabold">
                  SUB-TOTAL (QAR)
                </td>
                <td className="border border-slate-800 py-1 px-1.5 text-right font-mono font-extrabold">
                  {subtotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
                {editable && <td className="border border-slate-800 print:hidden"></td>}
              </tr>
              <tr>
                <td colSpan={6} className="border border-slate-800 py-1 px-2 text-right font-black text-[8.8px]">
                  TOTAL PURCHASE ORDER VALUE (QAR)
                </td>
                <td className="border border-slate-800 py-1 px-1.5 text-right font-mono font-black text-[9px]">
                  {totalAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </td>
                {editable && <td className="border border-slate-800 print:hidden"></td>}
              </tr>
            </tfoot>
          </table>
          {editable && (
            <div className="mt-1 flex justify-end print:hidden">
              <button
                type="button"
                onClick={addItemRow}
                className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700 hover:text-sky-900 bg-sky-50 border border-sky-300 px-2 py-0.5 rounded"
              >
                <Plus className="w-3 h-3" />
                <span>Add Item Row</span>
              </button>
            </div>
          )}
        </div>

        {/* AMOUNT IN WORDS */}
        <div className="proc-sheet-box border border-slate-800 px-2.5 py-1 flex items-center gap-3 text-[8.2px] bg-white">
          <span className="font-extrabold shrink-0">AMOUNT IN WORDS:</span>
          <span className="font-extrabold italic">{words}</span>
        </div>

        {/* STANDARD PROCUREMENT TERMS & REMARKS */}
        <div className="proc-sheet-box border border-slate-800 bg-white">
          <div className="px-2 pt-1 pb-0.5 font-extrabold text-[8px] uppercase text-slate-900">
            STANDARD PROCUREMENT &amp; SUPPLY TERMS AND CONDITIONS
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 px-2 pb-1.5 text-[7.3px] leading-snug text-slate-800">
            <div>
              <InlineField
                editable={editable}
                multiline
                rows={2}
                value={po.termsClause1 || DEFAULT_PO_TERMS.clause1}
                onChange={v => patch({ termsClause1: v })}
              />
            </div>
            <div>
              <InlineField
                editable={editable}
                multiline
                rows={2}
                value={po.termsClause2 || DEFAULT_PO_TERMS.clause2}
                onChange={v => patch({ termsClause2: v })}
              />
            </div>
            <div>
              <InlineField
                editable={editable}
                multiline
                rows={2}
                value={po.termsClause3 || DEFAULT_PO_TERMS.clause3}
                onChange={v => patch({ termsClause3: v })}
              />
            </div>
            <div>
              <InlineField
                editable={editable}
                multiline
                rows={2}
                value={po.termsClause4 || DEFAULT_PO_TERMS.clause4}
                onChange={v => patch({ termsClause4: v })}
              />
            </div>
          </div>
          <div className="border-t border-slate-800 px-2 py-1 flex items-center gap-1.5 text-[7.6px]">
            <strong className="shrink-0">Remarks:</strong>
            <div className="flex-1">
              <InlineField
                editable={editable}
                value={po.remarks || po.notes || `Official PO raised against ${po.prReferenceNumber || 'Approved Request'}.`}
                onChange={v => patch({ remarks: v, notes: v })}
              />
            </div>
          </div>
        </div>

        {/* 4-COLUMN SIGNATORY & OFFICIAL SEAL FOOTER (Locked 84px height, behind-text floating draggable stamps) */}
        <div className="proc-sheet-box border border-slate-800 bg-white relative">
          <div
            ref={signGridRef}
            className="grid grid-cols-4 h-[84px] min-h-[84px] relative overflow-visible"
          >
            {showPrepSig && (
              <DraggableSheetStamp
                id="prepSig"
                label="Prepared Sign"
                src={po.preparedBySignatureUrl || OFFICIAL_HR_SIGNATURE_URL}
                geometry={prepGeo}
                selected={selectedStamp === 'prepSig'}
                interactive={canDragStamps}
                opacity={0.92}
                containerRef={signGridRef}
                onSelect={setSelectedStamp}
                onChange={g => patch({ prepSigX: g.x, prepSigY: g.y, prepSigW: g.w, prepSigH: g.h })}
              />
            )}

            {showSeal && (
              <DraggableSheetStamp
                id="seal"
                label="Official Seal"
                src={po.sealUrl || OFFICIAL_SEAL_IMG_URL}
                geometry={sealGeo}
                selected={selectedStamp === 'seal'}
                interactive={canDragStamps}
                keepAspectSquare
                opacity={0.95}
                accentColor="amber"
                containerRef={signGridRef}
                onSelect={setSelectedStamp}
                onChange={g =>
                  patch({ sealX: g.x, sealY: g.y, sealW: g.w, sealH: g.h, sealSize: g.w })
                }
              />
            )}

            {showApprSig && (
              <DraggableSheetStamp
                id="apprSig"
                label="GM Sign"
                src={po.signatureUrl || OFFICIAL_GM_SIGNATURE_URL}
                geometry={apprGeo}
                selected={selectedStamp === 'apprSig'}
                interactive={canDragStamps}
                opacity={0.95}
                containerRef={signGridRef}
                onSelect={setSelectedStamp}
                onChange={g => patch({ apprSigX: g.x, apprSigY: g.y, apprSigW: g.w, apprSigH: g.h })}
              />
            )}

            <div className="p-1.5 border-r border-slate-800 flex flex-col justify-between relative z-[2] pointer-events-none">
              <div>
                <div className="font-extrabold text-[7.8px]">Prepared By</div>
                <div className="text-[7px] text-slate-600">({po.preparedByTitle || 'Procurement Dept'})</div>
                <div className="proc-blue-text font-bold text-[7.4px] text-[#1d4ed8] mt-0.5">
                  <InlineField
                    editable={editable}
                    value={po.preparedByName || `Admin ${getCompanyShortName(company?.name)}`}
                    onChange={v => patch({ preparedByName: v })}
                    textColor="#1d4ed8"
                    className="font-bold"
                  />
                </div>
              </div>
              <div className="text-[7px] text-slate-700 border-t border-dotted border-slate-400 pt-0.5">
                Sign &amp; Date:
              </div>
            </div>

            <div className="p-1.5 border-r border-slate-800 flex flex-col justify-between relative z-[2] pointer-events-none">
              <div>
                <div className="font-extrabold text-[7.8px]">Verified By</div>
                <div className="text-[7px] text-slate-600">({po.verifiedByTitle || 'Finance / Cost Control'})</div>
                <div className="proc-blue-text font-bold text-[7.4px] text-[#1d4ed8] mt-0.5">
                  <InlineField
                    editable={editable}
                    value={po.verifiedByName || 'Authorized Management'}
                    onChange={v => patch({ verifiedByName: v })}
                    textColor="#1d4ed8"
                    className="font-bold"
                  />
                </div>
              </div>
              <div className="text-[7px] text-slate-700 border-t border-dotted border-slate-400 pt-0.5">
                Sign &amp; Date:
              </div>
            </div>

            <div className="p-1.5 border-r border-slate-800 flex flex-col justify-between relative z-[2] pointer-events-none">
              <div>
                <div className="font-extrabold text-[7.8px]">Approved By</div>
                <div className="text-[7px] text-slate-600">({po.authorizedSignatoryRole || 'Authorized Management'})</div>
                <div className="proc-blue-text font-bold text-[7.4px] text-[#1d4ed8] mt-0.5">
                  <InlineField
                    editable={editable}
                    value={po.authorizedSignatoryName || 'Authorized Management'}
                    onChange={v => patch({ authorizedSignatoryName: v })}
                    textColor="#1d4ed8"
                    className="font-bold"
                  />
                </div>
              </div>
              <div className="text-[7px] text-slate-700 border-t border-dotted border-slate-400 pt-0.5">
                Sign &amp; Date:
              </div>
            </div>

            <div className="p-1.5 flex flex-col justify-between relative z-[2] pointer-events-none">
              <div>
                <div className="font-extrabold text-[7.8px]">Vendor Acceptance</div>
                <div className="text-[7px] text-slate-600">(Authorized Sign &amp; Stamp)</div>
                <div className="proc-blue-text font-bold text-[7.4px] text-[#1d4ed8] mt-0.5">
                  <InlineField
                    editable={editable}
                    value={po.vendorAcceptanceName || po.vendorContactPerson || po.vendorName}
                    onChange={v => patch({ vendorAcceptanceName: v })}
                    textColor="#1d4ed8"
                    className="font-bold"
                  />
                </div>
              </div>
              <div className="text-[7px] text-slate-700 border-t border-dotted border-slate-400 pt-0.5">
                Stamp:
              </div>
            </div>
          </div>

          <div className="proc-sheet-band bg-[#c5d9ed] border-t border-slate-800 text-center font-extrabold uppercase text-[7.4px] py-1">
            ALL PURCHASE ORDERS SHALL BEAR AUTHORIZED MANAGEMENT APPROVAL AND OFFICIAL VENDOR SIGN-OFF
          </div>
        </div>
      </div>

      {/* FOOTER */}
      <div className="border-t border-slate-400 pt-1 mt-2 flex items-center justify-between text-[7.8px] text-slate-600">
        <span>Document Ref: {po.poNumber}</span>
        <span>Page 1 of 1</span>
        <span>LPO Issue Date: {po.date}</span>
      </div>
    </div>
  );
};
