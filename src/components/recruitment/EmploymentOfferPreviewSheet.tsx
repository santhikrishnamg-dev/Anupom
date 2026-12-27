import React, { useEffect, useRef, useState } from 'react';
import {
  CompanyHeaderInfo,
  buildCompanyHeaderDetails,
  OFFICIAL_SEAL_IMG_URL,
  getSignatorySignature
} from '../OfficialLetterHead';
import {
  EmploymentOfferDocumentData,
  formatOfferSalaryDisplay
} from '../../utils/offerLetterTemplateUtils';

interface EmploymentOfferPreviewSheetProps {
  offer: EmploymentOfferDocumentData;
  companyInfo: CompanyHeaderInfo;
  onSignatureSizeChange?: (newSize: number) => void;
  onSignatureOffsetChange?: (newX: number, newY: number) => void;
  onSealSizeChange?: (newSize: number) => void;
  onSealOffsetChange?: (newOffset: number) => void;
}

type DragTarget =
  | { kind: 'sig'; corner: 'nw' | 'ne' | 'sw' | 'se' | 'move' }
  | { kind: 'seal'; corner: 'nw' | 'ne' | 'sw' | 'se' | 'move' };

const A4_WIDTH_PX = 794;
const A4_MIN_HEIGHT_PX = 1123;
const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

export const EmploymentOfferPreviewSheet: React.FC<EmploymentOfferPreviewSheetProps> = ({
  offer,
  companyInfo,
  onSignatureSizeChange,
  onSignatureOffsetChange,
  onSealSizeChange,
  onSealOffsetChange
}) => {
  const header = buildCompanyHeaderDetails(companyInfo);

  const activeSigUrl = offer.includeSignature
    ? getSignatorySignature(offer.hrManagerName)
    : null;
  const sigHeight = offer.signatureSize || 78;
  const renderedSigH = Math.max(28, Math.round(sigHeight * 0.72));
  const stampSize = offer.sealSize || 96;
  const stampOffset = offer.sealOffset || 0;
  const sigOffX = offer.signatureOffset || 0;
  const sigOffY = offer.signatureOffsetY || 0;
  const salaryLabel =
    offer.remunerationText?.trim() || formatOfferSalaryDisplay(offer.offeredSalary);

  // Exact proportional viewport scaling so the 794px A4 sheet matches print word-wrapping 1:1
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(A4_WIDTH_PX);
  const [sheetHeight, setSheetHeight] = useState<number>(A4_MIN_HEIGHT_PX);
  const [zoomMode, setZoomMode] = useState<'fit' | 'actual'>('fit');

  useEffect(() => {
    const vpEl = viewportRef.current;
    const shEl = sheetRef.current;
    if (!vpEl || typeof ResizeObserver === 'undefined') return;

    const ro = new ResizeObserver(entries => {
      for (const entry of entries) {
        if (entry.target === vpEl) {
          setContainerWidth(entry.contentRect.width);
        } else if (entry.target === shEl) {
          setSheetHeight(Math.max(A4_MIN_HEIGHT_PX, entry.target.scrollHeight));
        }
      }
    });

    ro.observe(vpEl);
    if (shEl) ro.observe(shEl);
    return () => ro.disconnect();
  }, []);

  const activeScale =
    zoomMode === 'actual'
      ? 1
      : containerWidth > 0
      ? Math.min(1, containerWidth / A4_WIDTH_PX)
      : 1;

  // Click-and-drag resize / reposition state for signature & official seal
  const [activeDrag, setActiveDrag] = useState<DragTarget | null>(null);
  const dragStateRef = useRef<{
    target: DragTarget;
    startX: number;
    startY: number;
    startValue: number;
    startValueY: number;
    scaleFactor: number;
  } | null>(null);

  const callbacksRef = useRef({
    onSignatureSizeChange,
    onSignatureOffsetChange,
    onSealSizeChange,
    onSealOffsetChange
  });
  callbacksRef.current = {
    onSignatureSizeChange,
    onSignatureOffsetChange,
    onSealSizeChange,
    onSealOffsetChange
  };

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const state = dragStateRef.current;
      if (!state) return;

      const scale = state.scaleFactor || 1;
      const dx = (e.clientX - state.startX) / scale;
      const dy = (e.clientY - state.startY) / scale;
      const { target, startValue, startValueY } = state;

      if (target.kind === 'sig') {
        if (target.corner === 'move') {
          const nextX = clamp(Math.round(startValue + dx), -40, 420);
          const nextY = clamp(Math.round(startValueY + dy), -80, 60);
          callbacksRef.current.onSignatureOffsetChange?.(nextX, nextY);
        } else {
          let delta = 0;
          if (target.corner === 'se') {
            delta = Math.round((dx + dy) * 1.15);
          } else if (target.corner === 'ne') {
            delta = Math.round((dx - dy) * 1.15);
          } else if (target.corner === 'sw') {
            delta = Math.round((-dx + dy) * 1.15);
          } else {
            delta = Math.round((-dx - dy) * 1.15);
          }
          const nextSize = clamp(startValue + delta, 35, 240);
          callbacksRef.current.onSignatureSizeChange?.(nextSize);
        }
      } else if (target.kind === 'seal') {
        if (target.corner === 'move') {
          const nextOffset = clamp(Math.round(startValue + dx), -140, 260);
          callbacksRef.current.onSealOffsetChange?.(nextOffset);
        } else {
          let delta = 0;
          if (target.corner === 'se') {
            delta = Math.round((dx + dy) * 0.9);
          } else if (target.corner === 'ne') {
            delta = Math.round((dx - dy) * 0.9);
          } else if (target.corner === 'sw') {
            delta = Math.round((-dx + dy) * 0.9);
          } else {
            delta = Math.round((-dx - dy) * 0.9);
          }
          const nextSize = clamp(startValue + delta, 45, 220);
          callbacksRef.current.onSealSizeChange?.(nextSize);
        }
      }
    };

    const handlePointerUp = () => {
      if (dragStateRef.current) {
        dragStateRef.current = null;
        setActiveDrag(null);
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, []);

  const startDrag = (
    e: React.PointerEvent,
    target: DragTarget,
    startValue: number,
    startValueY = 0
  ) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const rectWidth = sheetRef.current?.getBoundingClientRect().width;
    const scaleFactor =
      rectWidth && rectWidth > 100 ? rectWidth / A4_WIDTH_PX : activeScale || 1;

    dragStateRef.current = {
      target,
      startX: e.clientX,
      startY: e.clientY,
      startValue,
      startValueY,
      scaleFactor
    };
    setActiveDrag(target);
  };

  const canResizeSig = Boolean(onSignatureSizeChange);
  const canMoveSig = Boolean(onSignatureOffsetChange);
  const canResizeSeal = Boolean(onSealSizeChange);
  const canMoveSeal = Boolean(onSealOffsetChange);
  const isSigActive = activeDrag?.kind === 'sig';
  const isSealActive = activeDrag?.kind === 'seal';

  const clauses = [
    { num: '2', title: 'Accommodation', body: offer.accommodationText },
    { num: '3', title: 'Transportation', body: offer.transportationText },
    { num: '4', title: 'Food Allowance', body: offer.foodAllowanceText },
    { num: '5', title: 'Hours of Work', body: offer.hoursOfWorkText },
    { num: '6', title: 'Air Ticket', body: offer.airTicketText },
    { num: '7', title: 'Probation Period', body: offer.probationText },
    { num: '8', title: 'Annual Leave Provisions', body: offer.annualLeaveText },
    { num: '9', title: 'Sick Leave Entitlement', body: offer.sickLeaveText },
    { num: '10', title: 'Medical Coverage', body: offer.medicalCoverageText },
    { num: '11', title: 'Workmen’s Compensation Insurance', body: offer.workmensCompText },
    { num: '12', title: 'End of Service Benefits', body: offer.eosbText }
  ];

  const renderOfferBody = () => (
    <>
      {/* Title */}
      <div style={{ textAlign: 'center', marginBottom: '14px' }}>
        <span
          style={{
            fontSize: '14px',
            fontWeight: 700,
            textDecoration: 'underline',
            letterSpacing: '0.6px',
            color: '#000000',
            textTransform: 'uppercase'
          }}
        >
          EMPLOYMENT OFFER
        </span>
      </div>

      {/* Greeting & Date Row */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'baseline',
          marginBottom: '10px',
          fontSize: '11px'
        }}
      >
        <div>
          Dear <strong>{offer.candidateName || '«Name_»'}</strong>
        </div>
        <div>
          Date: <strong>{offer.date || '«Date»'}</strong>
        </div>
      </div>

      {/* Opening Paragraph */}
      <p
        style={{
          margin: '0 0 10px 0',
          fontSize: '11px',
          lineHeight: 1.45,
          color: '#000000'
        }}
      >
        {offer.openingText}
      </p>

      {/* Section 1: Position/Title, Salary and Benefits */}
      <div
        style={{
          fontWeight: 700,
          fontSize: '11px',
          marginBottom: '4px',
          color: '#000000'
        }}
      >
        1. &nbsp; Position/Title, Salary and Benefits
      </div>

      <table
        style={{
          width: 'calc(100% - 14px)',
          borderCollapse: 'collapse',
          marginLeft: '14px',
          marginBottom: '8px',
          fontSize: '10.8px'
        }}
      >
        <tbody>
          <tr>
            <td style={{ width: '30px', fontWeight: 500, padding: '1.5px 4px', verticalAlign: 'top' }}>
              1.1.
            </td>
            <td style={{ width: '195px', padding: '1.5px 4px', verticalAlign: 'top' }}>
              Position/Title:
            </td>
            <td style={{ color: '#000000', padding: '1.5px 4px', verticalAlign: 'top' }}>
              {offer.jobTrade || '«Job_Trade»'}
            </td>
          </tr>
          <tr>
            <td style={{ width: '30px', fontWeight: 500, padding: '1.5px 4px', verticalAlign: 'top' }}>
              1.2.
            </td>
            <td style={{ width: '195px', padding: '1.5px 4px', verticalAlign: 'top' }}>
              Date of Joining:
            </td>
            <td style={{ color: '#000000', padding: '1.5px 4px', verticalAlign: 'top' }}>
              {offer.dateOfJoining || 'ASAP'}
            </td>
          </tr>
          <tr>
            <td style={{ width: '30px', fontWeight: 500, padding: '1.5px 4px', verticalAlign: 'top' }}>
              1.3.
            </td>
            <td style={{ width: '195px', padding: '1.5px 4px', verticalAlign: 'top' }}>
              Passport No.
            </td>
            <td style={{ color: '#000000', padding: '1.5px 4px', verticalAlign: 'top' }}>
              {offer.passportNo || '«Passport_No»'}
            </td>
          </tr>
          <tr>
            <td style={{ width: '30px', fontWeight: 500, padding: '1.5px 4px', verticalAlign: 'top' }}>
              1.4.
            </td>
            <td style={{ width: '195px', padding: '1.5px 4px', verticalAlign: 'top' }}>
              Contract Duration:
            </td>
            <td style={{ color: '#000000', padding: '1.5px 4px', verticalAlign: 'top' }}>
              {offer.contractDuration || '1 year'}
            </td>
          </tr>
          <tr>
            <td style={{ width: '30px', fontWeight: 500, padding: '1.5px 4px', verticalAlign: 'top' }}>
              1.5.
            </td>
            <td style={{ width: '195px', padding: '1.5px 4px', verticalAlign: 'top' }}>
              Contract Type:
            </td>
            <td style={{ color: '#000000', padding: '1.5px 4px', verticalAlign: 'top' }}>
              {offer.contractType || 'Full-time, Single Contract'}
            </td>
          </tr>
          <tr>
            <td style={{ width: '30px', fontWeight: 500, padding: '1.5px 4px', verticalAlign: 'top' }}>
              1.6.
            </td>
            <td style={{ width: '195px', padding: '1.5px 4px', verticalAlign: 'top' }}>
              Sponsorship:
            </td>
            <td style={{ color: '#000000', padding: '1.5px 4px', verticalAlign: 'top' }}>
              {offer.sponsorship || 'Company'}
            </td>
          </tr>
          <tr>
            <td
              style={{
                width: '30px',
                fontWeight: 500,
                padding: '3px 4px 1.5px 4px',
                verticalAlign: 'top'
              }}
            >
              1.7.
            </td>
            <td
              style={{
                width: '195px',
                padding: '3px 4px 1.5px 4px',
                verticalAlign: 'top'
              }}
            >
              Monthly Total Remuneration:
            </td>
            <td
              style={{
                color: '#000000',
                padding: '3px 4px 1.5px 4px',
                verticalAlign: 'top'
              }}
            >
              <strong>{salaryLabel}</strong>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Clauses 2 to 12 */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '4.5px',
          fontSize: '10.8px',
          lineHeight: 1.42,
          marginTop: '4px',
          color: '#000000'
        }}
      >
        {clauses.map(clause => (
          <div
            key={clause.num}
            style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}
          >
            <span style={{ width: '20px', flexShrink: 0, fontWeight: 700 }}>
              {clause.num}.
            </span>
            <div style={{ flex: 1 }}>
              <strong>{clause.title}:</strong> {clause.body}
            </div>
          </div>
        ))}
      </div>

      {/* Closing Policy */}
      <p
        style={{
          margin: '10px 0 10px 0',
          fontSize: '10.8px',
          lineHeight: 1.42,
          color: '#000000'
        }}
      >
        {offer.closingPolicyText}
      </p>

      {/* Company Sign-off with Click-and-Drag Resizable Signature & Seal */}
      <div style={{ marginTop: '4px', breakInside: 'avoid' }}>
        <div
          style={{
            fontWeight: 700,
            fontSize: '11px',
            marginBottom: '4px',
            color: '#000000'
          }}
        >
          {offer.forCompanyLabel}
        </div>

        <div
          style={{
            position: 'relative',
            width: '260px',
            height: '56px',
            userSelect: 'none'
          }}
        >
          {/* Draggable / Corner-Resizable Digital Signature */}
          {activeSigUrl && (
            <div
              onPointerDown={
                canMoveSig
                  ? e => startDrag(e, { kind: 'sig', corner: 'move' }, sigOffX, sigOffY)
                  : canResizeSig
                  ? e => startDrag(e, { kind: 'sig', corner: 'se' }, sigHeight)
                  : undefined
              }
              onDragStart={e => e.preventDefault()}
              title={
                canResizeSig || canMoveSig
                  ? 'Drag signature to reposition · Click & drag any corner handle to resize'
                  : undefined
              }
              style={{
                position: 'absolute',
                left: `${4 + sigOffX}px`,
                bottom: `${2 - sigOffY}px`,
                zIndex: isSigActive ? 40 : isSealActive ? 15 : 25,
                lineHeight: 0
              }}
              className={`group inline-flex items-end ${
                canResizeSig || canMoveSig
                  ? `touch-none ${canMoveSig ? 'cursor-move' : 'cursor-nwse-resize'} rounded outline outline-1 ${
                      isSigActive
                        ? 'outline-sky-600 bg-sky-500/5'
                        : 'outline-dashed outline-sky-500/45 hover:outline-sky-600 print:outline-none'
                    }`
                  : ''
              }`}
            >
              <img
                src={activeSigUrl}
                alt="Authorized Signature"
                draggable={false}
                onDragStart={e => e.preventDefault()}
                style={{
                  height: `${renderedSigH}px`,
                  width: 'auto',
                  maxWidth: 'none',
                  objectFit: 'contain',
                  mixBlendMode: 'multiply',
                  filter: 'brightness(1.06) contrast(1.15)',
                  display: 'block'
                }}
                className="pointer-events-none select-none shrink-0"
              />

              {canResizeSig && (
                <>
                  <span
                    className={`print:hidden absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[9px] font-bold leading-none shadow transition-opacity pointer-events-none whitespace-nowrap ${
                      isSigActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    Sign: {sigHeight}px
                  </span>

                  {(['nw', 'ne', 'sw', 'se'] as const).map(corner => {
                    const posClass =
                      corner === 'nw'
                        ? '-top-2 -left-2 cursor-nwse-resize'
                        : corner === 'ne'
                        ? '-top-2 -right-2 cursor-nesw-resize'
                        : corner === 'sw'
                        ? '-bottom-2 -left-2 cursor-nesw-resize'
                        : '-bottom-2 -right-2 cursor-nwse-resize';
                    const isPrimary = corner === 'se' || corner === 'ne';
                    return (
                      <div
                        key={corner}
                        onPointerDown={e => startDrag(e, { kind: 'sig', corner }, sigHeight)}
                        title="Click and drag corner to resize signature"
                        className={`print:hidden touch-none absolute ${posClass} w-4 h-4 flex items-center justify-center transition-opacity ${
                          isSigActive
                            ? 'opacity-100'
                            : isPrimary
                            ? 'opacity-90 group-hover:opacity-100'
                            : 'opacity-50 group-hover:opacity-100'
                        }`}
                      >
                        <span className="w-2.5 h-2.5 rounded-sm bg-sky-600 border border-white shadow-sm block" />
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}

          {/* Draggable / Corner-Resizable Official Seal */}
          {offer.includeSeal && (
            <div
              onPointerDown={
                canMoveSeal
                  ? e => startDrag(e, { kind: 'seal', corner: 'move' }, stampOffset)
                  : canResizeSeal
                  ? e => startDrag(e, { kind: 'seal', corner: 'se' }, stampSize)
                  : undefined
              }
              onDragStart={e => e.preventDefault()}
              title={
                canResizeSeal || canMoveSeal
                  ? 'Drag seal horizontally to reposition · Drag corner handles to resize'
                  : undefined
              }
              style={{
                position: 'absolute',
                left: `${155 + stampOffset}px`,
                top: '50%',
                transform: 'translate(-50%, -48%)',
                width: `${stampSize}px`,
                height: `${stampSize}px`,
                zIndex: isSealActive ? 40 : 10
              }}
              className={`group ${
                canResizeSeal || canMoveSeal
                  ? `touch-none ${canMoveSeal ? 'cursor-move' : 'cursor-nwse-resize'} rounded-full outline outline-1 ${
                      isSealActive
                        ? 'outline-amber-500 bg-amber-500/5'
                        : 'outline-transparent hover:outline-dashed hover:outline-amber-500/80 print:outline-none'
                    }`
                  : ''
              }`}
            >
              <img
                src={OFFICIAL_SEAL_IMG_URL}
                alt="Official Seal"
                draggable={false}
                onDragStart={e => e.preventDefault()}
                style={{
                  width: `${stampSize}px`,
                  height: `${stampSize}px`,
                  maxWidth: `${stampSize}px`,
                  maxHeight: `${stampSize}px`,
                  objectFit: 'contain',
                  opacity: 0.88,
                  mixBlendMode: 'multiply',
                  display: 'block'
                }}
                className="pointer-events-none select-none"
              />

              {canResizeSeal && (
                <>
                  <span
                    className={`print:hidden absolute -top-5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[9px] font-bold leading-none shadow transition-opacity pointer-events-none whitespace-nowrap ${
                      isSealActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    Seal: {stampSize}px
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
                    const isPrimary = corner === 'se' || corner === 'ne';
                    return (
                      <div
                        key={corner}
                        onPointerDown={e => startDrag(e, { kind: 'seal', corner }, stampSize)}
                        title="Click and drag corner to resize official seal"
                        className={`print:hidden touch-none absolute ${posClass} w-4 h-4 flex items-center justify-center transition-opacity z-20 ${
                          isSealActive
                            ? 'opacity-100'
                            : isPrimary
                            ? 'opacity-85 group-hover:opacity-100'
                            : 'opacity-45 group-hover:opacity-100'
                        }`}
                      >
                        <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 border border-white shadow-sm block" />
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}
        </div>

        <div
          style={{
            width: '190px',
            borderTop: '1px solid #000000',
            marginBottom: '3px'
          }}
        />
        {offer.showSignatoryName && offer.hrManagerName && (
          <div style={{ fontWeight: 700, fontSize: '10.5px', color: '#000000' }}>
            {offer.hrManagerName}
          </div>
        )}
        <div style={{ fontSize: '10.8px', fontWeight: 500, color: '#000000' }}>
          {offer.hrManagerTitle}
        </div>
      </div>

      {/* Employee Acknowledgment & Acceptance */}
      <div
        style={{
          marginTop: '16px',
          breakInside: 'avoid',
          fontSize: '10.8px',
          color: '#000000'
        }}
      >
        <div
          style={{
            fontWeight: 700,
            textDecoration: 'underline',
            marginBottom: '8px',
            fontSize: '11px'
          }}
        >
          Employee Acknowledgment &amp; Acceptance
        </div>
        <div style={{ fontWeight: 700, marginBottom: '14px' }}>
          Employee Name: <strong>{offer.candidateName || '«Name_»'}</strong>
        </div>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            fontWeight: 700,
            gap: '16px'
          }}
        >
          <span>Signature: ________________________________________</span>
          <span>Date: _____________________</span>
        </div>
      </div>
    </>
  );

  const scaledWidth = Math.round(A4_WIDTH_PX * activeScale);
  const scaledHeight = Math.round(sheetHeight * activeScale);

  return (
    <div ref={viewportRef} className="w-full flex flex-col items-center">
      {/* Compact WYSIWYG Scale & Interactive Signature Hint Bar */}
      <div className="print:hidden w-full max-w-[794px] mb-2.5 px-2.5 py-1.5 bg-slate-900/90 border border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
        <div className="flex items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-400 whitespace-nowrap">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
            Exact A4 Print Preview ({Math.round(activeScale * 100)}%)
          </span>
          {(canResizeSig || canResizeSeal) && (
            <span className="hidden sm:inline text-slate-400 truncate">
              &middot; Click &amp; drag signature/seal corners to resize or drag to reposition
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 bg-slate-950 p-0.5 rounded border border-slate-800 text-[10px]">
          <button
            type="button"
            onClick={() => setZoomMode('fit')}
            className={`px-2 py-0.5 rounded font-semibold transition ${
              zoomMode === 'fit'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Fit Width
          </button>
          <button
            type="button"
            onClick={() => setZoomMode('actual')}
            className={`px-2 py-0.5 rounded font-semibold transition ${
              zoomMode === 'actual'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            100% Actual
          </button>
        </div>
      </div>

      {/* Scrollable outer box when 100% Actual is wider than narrow panes */}
      <div className="w-full overflow-x-auto flex justify-center">
        <div
          style={{
            width: `${scaledWidth}px`,
            height: `${scaledHeight}px`,
            position: 'relative',
            flexShrink: 0
          }}
        >
          <div
            ref={sheetRef}
            dir="ltr"
            className="select-text shadow-2xl print:shadow-none"
            style={{
              width: `${A4_WIDTH_PX}px`,
              minHeight: `${A4_MIN_HEIGHT_PX}px`,
              backgroundColor: '#ffffff',
              color: '#000000',
              fontFamily: 'Arial, "Helvetica Neue", Helvetica, sans-serif',
              fontSize: '11px',
              lineHeight: 1.42,
              boxSizing: 'border-box',
              padding: offer.useLetterhead ? '10mm' : '38mm 18mm 26mm 18mm',
              position: 'relative',
              transform: activeScale !== 1 ? `scale(${activeScale})` : undefined,
              transformOrigin: 'top left'
            }}
          >
            {offer.useLetterhead ? (
              <div
                style={{
                  width: '100%',
                  minHeight: '277mm',
                  border: '1.5px solid #000000',
                  display: 'flex',
                  flexDirection: 'column',
                  backgroundColor: '#ffffff',
                  boxSizing: 'border-box'
                }}
              >
                {/* Exact Salary Statement Boxed Header matching generateEmploymentOfferPrintHTML */}
                <div
                  dir="ltr"
                  style={{
                    width: '100%',
                    display: 'grid',
                    gridTemplateColumns: '56px 1fr 24px',
                    alignItems: 'center',
                    gap: '6px',
                    padding: '10px 10px',
                    backgroundColor: '#ffffff',
                    boxSizing: 'border-box'
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'flex-start'
                    }}
                  >
                    <img
                      src={header.logo}
                      alt={header.name}
                      style={{
                        maxHeight: '52px',
                        maxWidth: '56px',
                        width: 'auto',
                        objectFit: 'contain',
                        display: 'block'
                      }}
                    />
                  </div>
                  <div style={{ textAlign: 'center', minWidth: 0 }}>
                    <div
                      style={{
                        fontFamily: '"Helvetica Neue", Arial, Helvetica, sans-serif',
                        fontSize: '16.5px',
                        fontWeight: 800,
                        color: '#6b0f1a',
                        margin: 0,
                        textTransform: 'uppercase',
                        letterSpacing: '0px',
                        lineHeight: 1.2,
                        whiteSpace: 'nowrap'
                      }}
                    >
                      {header.name}
                    </div>
                    {header.nameArabic && (
                      <div
                        dir="rtl"
                        style={{
                          fontSize: '11.5px',
                          fontWeight: 700,
                          color: '#0f172a',
                          margin: '2px 0 0 0',
                          lineHeight: 1.3
                        }}
                      >
                        {header.nameArabic}
                      </div>
                    )}
                    <div
                      style={{
                        fontSize: '10px',
                        color: '#000000',
                        margin: '3px 0 0 0',
                        fontWeight: 500,
                        lineHeight: 1.35
                      }}
                    >
                      {header.crAndAddressLine}
                    </div>
                    {header.contactLine && (
                      <div
                        style={{
                          fontSize: '9px',
                          color: '#475569',
                          margin: '2px 0 0 0',
                          fontWeight: 500,
                          lineHeight: 1.3
                        }}
                      >
                        {header.contactLine}
                      </div>
                    )}
                  </div>
                  <div style={{ width: '24px' }} aria-hidden="true" />
                </div>

                <div style={{ borderTop: '1px solid #000000', width: '100%' }} />

                <div
                  style={{
                    padding: '16px 28px 18px 28px',
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    boxSizing: 'border-box'
                  }}
                >
                  {renderOfferBody()}
                </div>
              </div>
            ) : (
              <>
                <div className="print:hidden select-none absolute top-2 left-4 right-4 text-[9px] font-mono text-slate-400 border-b border-slate-200 pb-1 flex items-center justify-between">
                  <span className="flex items-center space-x-1">
                    <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
                    <span className="font-semibold text-slate-600">
                      Stationery Mode (Plain Paper / Pre-printed Company Letterhead)
                    </span>
                  </span>
                  <span>Clean Top &amp; Bottom Margins</span>
                </div>
                <div
                  style={{
                    padding: 0,
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column'
                  }}
                >
                  {renderOfferBody()}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
