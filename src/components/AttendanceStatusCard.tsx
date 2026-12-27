import React, { useRef, useState } from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'motion/react';

export interface AttendanceStatusCardProps {
  children: React.ReactNode;
  index?: number;
  className?: string;
  as?: 'button' | 'div';
  onClick?: React.MouseEventHandler<HTMLButtonElement | HTMLDivElement>;
  title?: string;
  ariaPressed?: boolean;
  /** Maximum tilt angle in degrees on each axis */
  maxTilt?: number;
  /** Accent tint for the subtle pointer-tracking sheen */
  glowColor?: string;
}

const SPRING_CONFIG = { stiffness: 280, damping: 24, mass: 0.6 };
const ENTRANCE_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

function isReducedEffectsActive(): boolean {
  if (typeof document === 'undefined') return false;
  return (
    document.documentElement.getAttribute('data-reduce-effects') === 'true' ||
    document.body?.getAttribute('data-reduce-effects') === 'true'
  );
}

/**
 * Attendance status/KPI card with staggered GPU-accelerated entrance animation
 * and subtle spring-smoothed 3D hover tilt with pointer-tracking glass sheen.
 * Automatically disables motion under prefers-reduced-motion or Low GPU mode.
 */
export const AttendanceStatusCard: React.FC<AttendanceStatusCardProps> = ({
  children,
  index = 0,
  className = '',
  as = 'div',
  onClick,
  title,
  ariaPressed,
  maxTilt = 6.5,
  glowColor = 'rgba(255, 255, 255, 0.14)',
}) => {
  const prefersReducedMotion = useReducedMotion();
  const cardRef = useRef<HTMLElement | null>(null);
  const [isHovered, setIsHovered] = useState(false);

  const rotateXRaw = useMotionValue(0);
  const rotateYRaw = useMotionValue(0);
  const glareXRaw = useMotionValue(50);
  const glareYRaw = useMotionValue(50);

  const rotateX = useSpring(rotateXRaw, SPRING_CONFIG);
  const rotateY = useSpring(rotateYRaw, SPRING_CONFIG);
  const glareX = useSpring(glareXRaw, { stiffness: 240, damping: 28 });
  const glareY = useSpring(glareYRaw, { stiffness: 240, damping: 28 });

  const sheenBackground = useMotionTemplate`radial-gradient(220px circle at ${glareX}% ${glareY}%, ${glowColor}, transparent 72%)`;

  const shouldSkipMotion = Boolean(prefersReducedMotion) || isReducedEffectsActive();

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (shouldSkipMotion || e.pointerType === 'touch') return;
    const el = cardRef.current;
    if (!el) return;

    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const relX = (e.clientX - rect.left) / rect.width;
    const relY = (e.clientY - rect.top) / rect.height;

    const clampedX = Math.max(0, Math.min(1, relX));
    const clampedY = Math.max(0, Math.min(1, relY));

    // Tilt away/toward cursor smoothly
    rotateYRaw.set((clampedX - 0.5) * 2 * maxTilt);
    rotateXRaw.set((0.5 - clampedY) * 2 * (maxTilt * 0.85));
    glareXRaw.set(clampedX * 100);
    glareYRaw.set(clampedY * 100);
  };

  const handlePointerEnter = (e: React.PointerEvent<HTMLElement>) => {
    if (shouldSkipMotion || e.pointerType === 'touch') return;
    setIsHovered(true);
  };

  const handlePointerLeave = () => {
    setIsHovered(false);
    rotateXRaw.set(0);
    rotateYRaw.set(0);
    glareXRaw.set(50);
    glareYRaw.set(50);
  };

  const sharedMotionProps = {
    initial: shouldSkipMotion ? false : { opacity: 0, y: 16, scale: 0.96 },
    animate: { opacity: 1, y: 0, scale: 1 },
    transition: shouldSkipMotion
      ? { duration: 0 }
      : {
          duration: 0.42,
          delay: Math.min(index * 0.045, 0.36),
          ease: ENTRANCE_EASE,
        },
    whileHover: shouldSkipMotion
      ? undefined
      : {
          y: -3,
          scale: 1.022,
          transition: { type: 'spring' as const, stiffness: 360, damping: 24 },
        },
    whileTap:
      shouldSkipMotion || as !== 'button'
        ? undefined
        : {
            scale: 0.982,
            y: -1,
            transition: { type: 'spring' as const, stiffness: 500, damping: 30 },
          },
    onPointerMove: handlePointerMove,
    onPointerEnter: handlePointerEnter,
    onPointerLeave: handlePointerLeave,
    style: shouldSkipMotion
      ? undefined
      : {
          rotateX,
          rotateY,
          transformPerspective: 850,
          transformStyle: 'preserve-3d' as const,
          willChange: isHovered ? 'transform' : 'auto',
        },
  };

  const innerContent = (
    <>
      {!shouldSkipMotion && (
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-200"
          style={{
            background: sheenBackground,
            opacity: isHovered ? 1 : 0,
          }}
        />
      )}
      <span className="relative z-[1] block w-full">{children}</span>
    </>
  );

  const mergedClassName = `relative overflow-hidden ${className}`;

  if (as === 'button') {
    return (
      <motion.button
        ref={(node) => {
          cardRef.current = node;
        }}
        type="button"
        onClick={onClick}
        title={title}
        aria-pressed={ariaPressed}
        className={mergedClassName}
        {...sharedMotionProps}
      >
        {innerContent}
      </motion.button>
    );
  }

  return (
    <motion.div
      ref={(node) => {
        cardRef.current = node;
      }}
      onClick={onClick}
      title={title}
      className={mergedClassName}
      {...sharedMotionProps}
    >
      {innerContent}
    </motion.div>
  );
};
