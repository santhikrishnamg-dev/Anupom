import React, { useEffect, useRef, useState } from 'react';

const DEFAULT_SEAL_IMG_URL = '';

export interface InteractiveSignatureSealProps {
  companyLabel: string;
  signatoryName: string;
  signatoryRole: string;
  signatureUrl: string | null;
  sealImageUrl?: string;
  showSignature?: boolean;
  showSeal?: boolean;
  sealColor?: 'blue' | 'red' | 'navy';
  signatureSize: number;
  sealSize: number;
  sealOffset?: number;
  signatureOffset?: number;
  signatureOffsetY?: number;
  isRtl?: boolean;
  employeeName: string;
  employeeSubline: string;
  employeePlaceholder?: string;
  acknowledgementTitle?: string;
  onSignatureSizeChange?: (newSize: number) => void;
  onSignatureOffsetChange?: (newX: number, newY: number) => void;
  onSealSizeChange?: (newSize: number) => void;
  onSealOffsetChange?: (newOffset: number) => void;
  compact?: boolean;
}

type DragTarget =
  | { kind: 'sig'; corner: 'nw' | 'ne' | 'sw' | 'se' | 'move' }
  | { kind: 'seal'; corner: 'nw' | 'ne' | 'sw' | 'se' | 'move' };

const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

export const InteractiveSignatureSeal: React.FC<InteractiveSignatureSealProps> = ({
  companyLabel,
  signatoryName,
  signatoryRole,
  signatureUrl,
  sealImageUrl = DEFAULT_SEAL_IMG_URL,
  showSignature = true,
  showSeal = true,
  sealColor = 'blue',
  signatureSize,
  sealSize,
  sealOffset = 0,
  signatureOffset,
  signatureOffsetY,
  isRtl = false,
  employeeName,
  employeeSubline,
  employeePlaceholder = 'Employee Signature',
  acknowledgementTitle,
  onSignatureSizeChange,
  onSignatureOffsetChange,
  onSealSizeChange,
  onSealOffsetChange,
  compact = false
}) => {
  const [internalSigOffset, setInternalSigOffset] = useState({ x: 0, y: 0 });
  const sigOffsetX = signatureOffset !== undefined ? signatureOffset : internalSigOffset.x;
  const sigOffsetY = signatureOffsetY !== undefined ? signatureOffsetY : internalSigOffset.y;

  const [activeDrag, setActiveDrag] = useState<DragTarget | null>(null);
  const dragStateRef = useRef<{
    target: DragTarget;
    startX: number;
    startY: number;
    startValue: number;
    startValueY?: number;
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

      const dx = e.clientX - state.startX;
      const dy = e.clientY - state.startY;
      const { target, startValue, startValueY = 0 } = state;

      if (target.kind === 'sig') {
        if (target.corner === 'move') {
          const xDelta = isRtl ? -dx : dx;
          const nextX = clamp(Math.round(startValue + xDelta), -120, 480);
          const nextY = clamp(Math.round(startValueY + dy), -120, 80);
          setInternalSigOffset({ x: nextX, y: nextY });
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
          const nextSize = clamp(startValue + delta, 35, 320);
          callbacksRef.current.onSignatureSizeChange?.(nextSize);
        }
      } else if (target.kind === 'seal') {
        if (target.corner === 'move') {
          const offsetDelta = isRtl ? -dx : dx;
          const nextOffset = clamp(Math.round(startValue + offsetDelta), -240, 280);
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
          const nextSize = clamp(startValue + delta, 45, 260);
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
  }, [isRtl]);

  const startDrag = (
    e: React.PointerEvent,
    target: DragTarget,
    startValue: number,
    startValueY = 0
  ) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    dragStateRef.current = {
      target,
      startX: e.clientX,
      startY: e.clientY,
      startValue,
      startValueY
    };
    setActiveDrag(target);
  };

  const canResizeSig = Boolean(onSignatureSizeChange);
  const canResizeSeal = Boolean(onSealSizeChange);
  const canMoveSeal = Boolean(onSealOffsetChange);

  const sealFilterStyle =
    sealColor === 'red'
      ? 'hue-rotate-[140deg] saturate-200'
      : sealColor === 'navy'
      ? 'brightness-50 contrast-125'
      : '';

  const sigHeight = signatureSize || 95;
  const renderedSigH = Math.max(28, Math.round(sigHeight * 0.72));
  const sigZoneHeight = compact ? 64 : 74;
  const stampSize = sealSize || 135;

  const isSigActive = activeDrag?.kind === 'sig';
  const isSealActive = activeDrag?.kind === 'seal';

  return (
    <div
      className={`${
        compact ? 'mt-3.5 pt-2.5 gap-6 text-[10px]' : 'mt-6 pt-4 gap-8 text-[11px]'
      } border-t border-slate-300 grid grid-cols-2 items-start font-sans break-inside-avoid select-none`}
    >
      {/* Left: Authorized Company Signatory + Official Seal */}
      <div className="flex flex-col relative">
        <div className={`${compact ? 'min-h-[20px] mb-1' : 'min-h-[28px] mb-1.5'} flex items-end`}>
          <p className="font-bold text-slate-950 leading-snug">
            {isRtl ? `عن ${companyLabel}` : `For ${companyLabel}`}
          </p>
        </div>

        <div
          className="relative border-b border-slate-400 w-full"
          style={{ height: `${sigZoneHeight}px` }}
        >
          {/* Draggable / Resizable Signature */}
          {showSignature && signatureUrl && (
            <div
              onPointerDown={
                canResizeSig
                  ? e => startDrag(e, { kind: 'sig', corner: 'move' }, sigOffsetX, sigOffsetY)
                  : undefined
              }
              onDragStart={e => e.preventDefault()}
              title={
                canResizeSig
                  ? 'Drag signature to move anywhere · Drag corner handles to resize'
                  : undefined
              }
              style={{
                left: isRtl ? undefined : `${4 + sigOffsetX}px`,
                right: isRtl ? `${4 - sigOffsetX}px` : undefined,
                bottom: `${2 - sigOffsetY}px`,
                width: 'max-content',
                maxWidth: 'none'
              }}
              className={`group absolute ${
                isSigActive ? 'z-40' : isSealActive ? 'z-10' : 'z-30'
              } bg-transparent p-1 inline-flex items-end ${
                canResizeSig
                  ? `touch-none cursor-move rounded border ${
                      isSigActive
                        ? 'border-sky-600'
                        : 'border-dashed border-sky-400/50 hover:border-sky-500 print:border-transparent'
                    }`
                  : ''
              }`}
            >
              <img
                src={signatureUrl}
                alt="Authorized Signature"
                draggable={false}
                onDragStart={e => e.preventDefault()}
                style={{
                  height: `${renderedSigH}px`,
                  width: 'auto',
                  maxWidth: 'none',
                  mixBlendMode: 'multiply',
                  filter: 'brightness(1.06) contrast(1.15)'
                }}
                className="block object-contain pointer-events-none select-none shrink-0"
              />

              {canResizeSig && (
                <>
                  {/* Size Pill Indicator on Hover/Drag */}
                  <span
                    className={`print:hidden absolute -top-5 left-0 px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[9px] font-bold shadow transition-opacity pointer-events-none whitespace-nowrap ${
                      isSigActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    Sign: {sigHeight}px
                  </span>

                  {/* Corner Resize Handles */}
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
                        title="Drag corner to resize signature"
                        className={`print:hidden touch-none absolute ${posClass} w-4 h-4 flex items-center justify-center transition-opacity ${
                          isSigActive
                            ? 'opacity-100'
                            : isPrimary
                            ? 'opacity-85 group-hover:opacity-100'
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

          {/* Draggable / Resizable Round Official Seal */}
          {showSeal && (
            <div
              onPointerDown={
                canMoveSeal
                  ? e => startDrag(e, { kind: 'seal', corner: 'move' }, sealOffset)
                  : canResizeSeal
                  ? e => startDrag(e, { kind: 'seal', corner: 'se' }, stampSize)
                  : undefined
              }
              onDragStart={e => e.preventDefault()}
              title={
                canResizeSeal
                  ? canMoveSeal
                    ? 'Drag corners to resize seal · Drag center to shift horizontally'
                    : 'Drag corners to resize seal'
                  : undefined
              }
              style={{
                width: `${stampSize}px`,
                height: `${stampSize}px`,
                left: isRtl ? undefined : `calc(70% + ${sealOffset}px)`,
                right: isRtl ? `calc(70% - ${sealOffset}px)` : undefined,
                top: '50%',
                transform: isRtl ? 'translate(50%, -46%)' : 'translate(-50%, -46%)'
              }}
              className={`group absolute ${isSealActive ? 'z-40' : 'z-10'} bg-transparent ${
                canResizeSeal || canMoveSeal
                  ? `touch-none ${canMoveSeal ? 'cursor-move' : 'cursor-nwse-resize'} rounded-full border ${
                      isSealActive
                        ? 'border-amber-500'
                        : 'border-transparent hover:border-dashed hover:border-amber-500/80 print:border-transparent'
                    }`
                  : ''
              }`}
            >
              {sealImageUrl ? (
                <img
                  src={sealImageUrl}
                  alt="Official Seal"
                  draggable={false}
                  onDragStart={e => e.preventDefault()}
                  style={{ mixBlendMode: 'multiply' }}
                  className={`w-full h-full object-contain pointer-events-none select-none opacity-90 filter ${sealFilterStyle}`}
                />
              ) : (
                <div className="w-full h-full rounded-full border-2 border-dashed border-slate-400/70 flex flex-col items-center justify-center text-slate-500 pointer-events-none select-none bg-white/40">
                  <span className="font-bold text-[11px] tracking-widest leading-none">ATC</span>
                  <span className="text-[7px] uppercase tracking-wider mt-0.5 leading-none">Seal</span>
                </div>
              )}

              {canResizeSeal && (
                <>
                  {/* Size Pill Indicator on Hover/Drag */}
                  <span
                    className={`print:hidden absolute -top-5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[9px] font-bold shadow transition-opacity pointer-events-none whitespace-nowrap ${
                      isSealActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    Seal: {stampSize}px
                  </span>

                  {/* 4 Corner Resize Handles */}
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
                        title="Drag corner to resize seal"
                        className={`print:hidden touch-none absolute ${posClass} w-4 h-4 flex items-center justify-center transition-opacity z-20 ${
                          isSealActive
                            ? 'opacity-100'
                            : isPrimary
                            ? 'opacity-80 group-hover:opacity-100'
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

        <div className="pt-1.5">
          <p className="text-slate-950 font-bold text-[11px] leading-tight">{signatoryName}</p>
          <p className="text-slate-600 text-[9.5px] font-semibold leading-tight mt-0.5">
            {signatoryRole}
          </p>
        </div>
      </div>

      {/* Right: Employee Acknowledgement (Matching Exact Geometry & Baselines) */}
      <div className="flex flex-col">
        <div className={`${compact ? 'min-h-[20px] mb-1' : 'min-h-[28px] mb-1.5'} flex items-end`}>
          <p className="font-bold text-slate-950 leading-snug">
            {acknowledgementTitle || (isRtl ? 'إقرار استلام الموظف' : 'Employee Acknowledgement')}
          </p>
        </div>

        <div
          className="border-b border-slate-400 w-full flex items-end pb-1"
          style={{ height: `${sigZoneHeight}px` }}
        >
          <span className="text-[9.5px] text-slate-400 font-medium select-none">
            {employeePlaceholder}
          </span>
        </div>

        <div className="pt-1.5">
          <p className="text-slate-950 font-bold text-[11px] leading-tight">{employeeName}</p>
          <p className="text-slate-600 text-[9.5px] font-semibold leading-tight mt-0.5">
            {employeeSubline}
          </p>
        </div>
      </div>
    </div>
  );
};
