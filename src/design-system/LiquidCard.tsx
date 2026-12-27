import React from 'react';

export interface LiquidCardProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
  className?: string;
  variant?: 'glass' | 'surface' | 'glow' | 'subtle';
  interactive?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  glowColor?: 'primary' | 'accent' | 'warning' | 'emerald' | 'none';
}

/**
 * LiquidCard: Reusable Liquid Glass Container
 * 
 * Provides:
 * - Frosted glass backdrop blur (backdrop-blur-md)
 * - Soft specular border highlight (border-white/10 or dynamic token)
 * - Subtle inner shadow for glass depth
 * - Smooth transition states on hover
 * - Zero data logic: pure presentational wrapper
 */
export const LiquidCard: React.FC<LiquidCardProps> = ({
  children,
  className = '',
  variant = 'glass',
  interactive = false,
  padding = 'md',
  glowColor = 'none',
  ...rest
}) => {
  const paddingClasses = {
    none: 'p-0',
    sm: 'p-3',
    md: 'p-5',
    lg: 'p-6 md:p-8',
  }[padding];

  const variantClasses = {
    glass: 'liquid-glass shadow-xl',
    surface: 'liquid-surface shadow-lg',
    glow: 'liquid-glass liquid-glow shadow-2xl',
    subtle: 'bg-slate-900/40 backdrop-blur-sm border border-slate-800/60 shadow-md',
  }[variant];

  const glowClasses = {
    none: '',
    primary: 'hover:shadow-[0_0_24px_rgba(6,182,212,0.25)]',
    accent: 'hover:shadow-[0_0_24px_rgba(45,212,191,0.25)]',
    warning: 'hover:shadow-[0_0_24px_rgba(245,158,11,0.25)]',
    emerald: 'hover:shadow-[0_0_24px_rgba(16,185,129,0.25)]',
  }[glowColor];

  const interactiveClasses = interactive
    ? 'cursor-pointer hover:-translate-y-0.5 hover:border-slate-600/60 transition-all duration-200'
    : '';

  return (
    <div
      className={`rounded-2xl relative overflow-hidden transition-all duration-200 ${variantClasses} ${paddingClasses} ${glowClasses} ${interactiveClasses} ${className}`}
      {...rest}
    >
      {/* Subtle top-edge specular highlight reflection */}
      <div 
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent opacity-70" 
        aria-hidden="true" 
      />
      {children}
    </div>
  );
};
