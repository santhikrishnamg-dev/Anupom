import React from 'react';
import { useHR } from '../context/HRContext';

/**
 * LiquidBackground
 * Provides subtle, decorative flowing liquid glass shapes for the Ocean Breeze theme.
 * Completely non-intrusive (pointer-events: none, z-0) with zero interference
 * with text, buttons, forms, tables, or navigation.
 * Respects prefers-reduced-motion.
 */
export const LiquidBackground: React.FC = React.memo(() => {
  const { themePalette } = useHR();

  const isAuroraGlass = themePalette === 'aurora-glass';
  const isExecutiveLight = themePalette === 'executive-light';

  // Active on midnight-glass, ocean-breeze, or default
  const isDarkGlass = !themePalette || [
    'midnight-glass',
    'ocean-breeze',
    'obsidian-gold',
    'sapphire-navy',
    'emerald-pine',
    'forest-mist',
    'sunset-glow'
  ].includes(themePalette);

  if (isAuroraGlass) {
    return (
      <div
        className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none ag-aurora-canvas"
        aria-hidden="true"
      >
        <div
          className="absolute -top-44 -start-28 w-[640px] h-[640px] rounded-full ag-aurora-blob-1"
          style={{ filter: 'blur(96px)' }}
        />
        <div
          className="absolute -top-32 -end-24 w-[620px] h-[620px] rounded-full ag-aurora-blob-2"
          style={{ filter: 'blur(104px)' }}
        />
        <div
          className="absolute -bottom-48 start-[22%] w-[680px] h-[680px] rounded-full ag-aurora-blob-3"
          style={{ filter: 'blur(108px)' }}
        />
      </div>
    );
  }

  if (isExecutiveLight) {
    return (
      <div
        className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none exec-ambient-canvas"
        aria-hidden="true"
      >
        {/* Ultra-Clean Soft Pine-Mint Top Wash */}
        <div
          className="absolute -top-48 -left-24 w-[820px] h-[820px] rounded-full exec-aurora-a"
          style={{
            background: 'radial-gradient(circle at 42% 42%, rgba(22, 56, 52, 0.035) 0%, rgba(43, 147, 91, 0.02) 48%, transparent 72%)',
          }}
        />

        {/* Subtle Cool Alabaster Ambient Wash */}
        <div
          className="absolute -top-36 right-[-6%] w-[720px] h-[720px] rounded-full exec-aurora-b"
          style={{
            background: 'radial-gradient(circle at 50% 45%, rgba(43, 147, 91, 0.03) 0%, rgba(109, 74, 255, 0.018) 48%, transparent 72%)',
          }}
        />

        {/* Subtle Lower Slate-Mint Depth */}
        <div
          className="absolute -bottom-52 left-[24%] w-[840px] h-[840px] rounded-full exec-aurora-c"
          style={{
            background: 'radial-gradient(circle at 50% 50%, rgba(22, 56, 52, 0.028) 0%, transparent 72%)',
          }}
        />
      </div>
    );
  }

  if (!isDarkGlass) {
    return null;
  }

  return (
    <div 
      className="fixed inset-0 pointer-events-none overflow-hidden z-0 select-none" 
      aria-hidden="true"
    >
      {/* Aurora Glow 1 - Top Left Behind Sidebar & Logo (Pure radial-gradient, zero Gaussian blur cost) */}
      <div 
        className="absolute -top-40 -left-28 w-[760px] h-[760px] rounded-full"
        style={{
          background: 'radial-gradient(circle at 40% 40%, rgba(16, 185, 129, 0.12) 0%, rgba(20, 184, 166, 0.06) 38%, transparent 70%)',
        }}
      />

      {/* Aurora Glow 2 - Top Center-Right Sky Blue / Cyan Ambient Glow */}
      <div 
        className="absolute -top-48 right-0 w-[720px] h-[720px] rounded-full"
        style={{
          background: 'radial-gradient(circle at 50% 45%, rgba(6, 182, 212, 0.13) 0%, rgba(56, 189, 248, 0.05) 45%, transparent 70%)',
        }}
      />

      {/* Aurora Glow 3 - Bottom Center Deep Sapphire & Indigo Fluid Glow */}
      <div 
        className="absolute -bottom-44 left-1/4 w-[860px] h-[860px] rounded-full"
        style={{
          background: 'radial-gradient(circle at 50% 50%, rgba(2, 132, 199, 0.10) 0%, rgba(30, 58, 138, 0.14) 48%, transparent 72%)',
        }}
      />

      {/* Aurora Glow 4 - Mid-Right Subtle Ice Aqua Shimmer */}
      <div 
        className="absolute top-1/2 -right-40 w-[680px] h-[680px] rounded-full"
        style={{
          background: 'radial-gradient(circle at 45% 45%, rgba(56, 189, 248, 0.09) 0%, rgba(6, 182, 212, 0.04) 45%, transparent 70%)',
        }}
      />

      {/* Subtle Specular Top Horizon Refraction Line */}
      <div 
        className="absolute top-0 left-0 right-0 h-[1px] opacity-35"
        style={{
          background: 'linear-gradient(90deg, transparent 0%, rgba(20, 184, 166, 0.3) 20%, rgba(6, 182, 212, 0.6) 50%, rgba(56, 189, 248, 0.3) 80%, transparent 100%)',
        }}
      />
    </div>
  );
});

