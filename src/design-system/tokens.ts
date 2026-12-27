/**
 * Liquid Glass UI Design System - Core Design Tokens & System Values
 * 
 * Provides centralized tokens for:
 * - 6 Liquid Glass themes: Ocean Breeze, Sunset Glow, Midnight Glass, Forest Mist, Aurora Light, Crystal Wave
 * - Reusable color tokens (Background, Surface, Glass, Primary, Secondary, Accent, Text, Muted, Border, Shadow, Glow, Semantic)
 * - Dimension tokens (Radius, Card Radius, Spacing, Typography, Blur, Shadows, Transitions, Animations)
 * 
 * Strict Data Safety Guarantee:
 * This design system controls only presentation styling. No business logic, APIs, or database models are affected.
 */

import { ThemePalette } from '../types';

export interface LiquidColorTokens {
  // Backgrounds
  background: string;
  backgroundSecondary: string;
  backgroundGradient: string;

  // Surfaces
  surface: string;
  surfaceHover: string;
  surfaceActive: string;

  // Liquid Glass Surface Tokens
  glassSurface: string;
  glassSurfaceHover: string;
  glassBorder: string;
  glassHighlight: string;
  glassInnerShadow: string;

  // Brand & Accents
  primary: string;
  primaryHover: string;
  primaryText: string;
  primaryGlow: string;

  secondary: string;
  secondaryHover: string;
  secondaryText: string;

  accent: string;
  accentGlow: string;

  // Typography Colors
  text: string;
  textSecondary: string;
  mutedText: string;

  // Structural Borders
  border: string;
  borderSubtle: string;
  borderGlow: string;

  // Shadows & Glows
  shadow: string;
  glow: string;

  // Semantic Feedback Tokens
  success: string;
  successBg: string;
  successBorder: string;

  warning: string;
  warningBg: string;
  warningBorder: string;

  error: string;
  errorBg: string;
  errorBorder: string;

  info: string;
  infoBg: string;
  infoBorder: string;
}

export interface LiquidSystemValues {
  // Border Radius
  borderRadius: {
    none: string;
    xs: string;
    sm: string;
    md: string;
    lg: string;
    xl: string;
    '2xl': string;
    '3xl': string;
    full: string;
  };
  cardRadius: string;
  pillRadius: string;

  // Spacing Scale
  spacing: {
    '2xs': string;
    xs: string;
    sm: string;
    md: string;
    lg: string;
    xl: string;
    '2xl': string;
    '3xl': string;
  };

  // Typography System
  typography: {
    fontFamilySans: string;
    fontFamilyMono: string;
    fontFamilyDisplay: string;
    scaleRatio: number;
    sizes: {
      xs: string;
      sm: string;
      base: string;
      lg: string;
      xl: string;
      '2xl': string;
      '3xl': string;
    };
    lineHeights: {
      tight: string;
      normal: string;
      relaxed: string;
    };
  };

  // Liquid Glass Blur Levels
  blur: {
    none: string;
    subtle: string;  // 6px - for light badges and inputs
    md: string;      // 12px - for card overlays and tooltips
    lg: string;      // 20px - standard liquid glass container
    xl: string;      // 32px - heavy frosted modals and navbar
  };

  // Elevation & Specular Glass Shadows
  shadows: {
    sm: string;
    md: string;
    lg: string;
    xl: string;
    glass: string;
    innerGlow: string;
  };

  // Micro-interaction Transitions & Speeds
  transitions: {
    fast: string;
    normal: string;
    slow: string;
    spring: string;
  };

  // Animation Speeds
  animationSpeed: {
    instant: string;
    fast: string;
    normal: string;
    slow: string;
    pulse: string;
  };
}

export interface LiquidThemeConfig {
  id: ThemePalette;
  name: string;
  nameArabic: string;
  tagline: string;
  mode: 'dark' | 'light';
  colors: LiquidColorTokens;
}

/**
 * Universal Liquid System Values (Geometry, Typography, Blur, Motion)
 */
export const LIQUID_SYSTEM_VALUES: LiquidSystemValues = {
  borderRadius: {
    none: '0px',
    xs: '4px',
    sm: '6px',
    md: '10px',
    lg: '14px',
    xl: '18px',
    '2xl': '24px',
    '3xl': '32px',
    full: '9999px',
  },
  cardRadius: '16px',
  pillRadius: '9999px',

  spacing: {
    '2xs': '4px',
    xs: '8px',
    sm: '12px',
    md: '16px',
    lg: '24px',
    xl: '32px',
    '2xl': '48px',
    '3xl': '64px',
  },

  typography: {
    fontFamilySans: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
    fontFamilyMono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
    fontFamilyDisplay: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
    scaleRatio: 1.25,
    sizes: {
      xs: '0.75rem',    // 12px
      sm: '0.875rem',   // 14px
      base: '1rem',      // 16px (baseline readability)
      lg: '1.125rem',   // 18px
      xl: '1.25rem',    // 20px
      '2xl': '1.5rem',   // 24px
      '3xl': '1.875rem', // 30px
    },
    lineHeights: {
      tight: '1.25',
      normal: '1.5',
      relaxed: '1.65',
    },
  },

  blur: {
    none: '0px',
    subtle: '6px',
    md: '12px',
    lg: '20px',
    xl: '32px',
  },

  shadows: {
    sm: '0 1px 2px 0 rgba(0, 0, 0, 0.05)',
    md: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1)',
    lg: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1)',
    xl: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)',
    glass: '0 8px 32px 0 rgba(0, 0, 0, 0.37), inset 0 0 0 1px rgba(255, 255, 255, 0.08)',
    innerGlow: 'inset 0 1px 1px 0 rgba(255, 255, 255, 0.15)',
  },

  transitions: {
    fast: 'all 150ms cubic-bezier(0.4, 0, 0.2, 1)',
    normal: 'all 250ms cubic-bezier(0.4, 0, 0.2, 1)',
    slow: 'all 400ms cubic-bezier(0.16, 1, 0.3, 1)',
    spring: 'all 300ms cubic-bezier(0.34, 1.56, 0.64, 1)',
  },

  animationSpeed: {
    instant: '100ms',
    fast: '200ms',
    normal: '350ms',
    slow: '600ms',
    pulse: '2s infinite ease-in-out',
  },
};

/**
 * 6 Centralized Liquid Glass Visual Themes
 */
export const LIQUID_THEMES: Record<string, LiquidThemeConfig> = {
  // 1. Ocean Breeze (Deep marine frosted cyan glass)
  'ocean-breeze': {
    id: 'ocean-breeze',
    name: 'Ocean Breeze',
    nameArabic: 'نسيم المحيط السائل',
    tagline: 'Deep oceanic marine canvas with luminous aquamarine & ice sapphire frosted surfaces',
    mode: 'dark',
    colors: {
      background: '#061325',
      backgroundSecondary: '#0a1d37',
      backgroundGradient: 'radial-gradient(ellipse 80% 50% at 50% -20%, rgba(6, 182, 212, 0.15), transparent 70%), linear-gradient(180deg, #061325 0%, #030a14 100%)',

      surface: 'rgba(10, 29, 55, 0.75)',
      surfaceHover: 'rgba(14, 42, 79, 0.85)',
      surfaceActive: 'rgba(18, 54, 102, 0.95)',

      glassSurface: 'rgba(10, 29, 55, 0.60)',
      glassSurfaceHover: 'rgba(14, 42, 79, 0.75)',
      glassBorder: 'rgba(56, 189, 248, 0.20)',
      glassHighlight: 'rgba(255, 255, 255, 0.12)',
      glassInnerShadow: 'inset 0 1px 1px 0 rgba(255, 255, 255, 0.10)',

      primary: '#06b6d4',
      primaryHover: '#0891b2',
      primaryText: '#ecfeff',
      primaryGlow: 'rgba(6, 182, 212, 0.35)',

      secondary: '#38bdf8',
      secondaryHover: '#0284c7',
      secondaryText: '#f0f9ff',

      accent: '#2dd4bf',
      accentGlow: 'rgba(45, 212, 191, 0.30)',

      text: '#f8fafc',
      textSecondary: '#cbd5e1',
      mutedText: '#64748b',

      border: 'rgba(30, 58, 95, 0.60)',
      borderSubtle: 'rgba(56, 189, 248, 0.15)',
      borderGlow: 'rgba(6, 182, 212, 0.40)',

      shadow: '0 8px 32px 0 rgba(3, 10, 20, 0.65)',
      glow: '0 0 24px 0 rgba(6, 182, 212, 0.25)',

      success: '#10b981',
      successBg: 'rgba(16, 185, 129, 0.15)',
      successBorder: 'rgba(16, 185, 129, 0.35)',

      warning: '#f59e0b',
      warningBg: 'rgba(245, 158, 11, 0.15)',
      warningBorder: 'rgba(245, 158, 11, 0.35)',

      error: '#f43f5e',
      errorBg: 'rgba(244, 63, 94, 0.15)',
      errorBorder: 'rgba(244, 63, 94, 0.35)',

      info: '#38bdf8',
      infoBg: 'rgba(56, 189, 248, 0.15)',
      infoBorder: 'rgba(56, 189, 248, 0.35)',
    },
  },

  // 2. Sunset Glow (Dusk amber & rose frosted glass)
  'sunset-glow': {
    id: 'sunset-glow',
    name: 'Sunset Glow',
    nameArabic: 'وهج الغروب المخملي',
    tagline: 'Warm twilight plum canvas with rich sunset amber, coral and rose specular highlights',
    mode: 'dark',
    colors: {
      background: '#130a16',
      backgroundSecondary: '#211026',
      backgroundGradient: 'radial-gradient(ellipse 80% 50% at 50% -20%, rgba(249, 115, 22, 0.18), transparent 70%), linear-gradient(180deg, #130a16 0%, #0a040b 100%)',

      surface: 'rgba(33, 16, 38, 0.75)',
      surfaceHover: 'rgba(46, 22, 54, 0.85)',
      surfaceActive: 'rgba(61, 29, 71, 0.95)',

      glassSurface: 'rgba(33, 16, 38, 0.62)',
      glassSurfaceHover: 'rgba(46, 22, 54, 0.75)',
      glassBorder: 'rgba(251, 113, 133, 0.22)',
      glassHighlight: 'rgba(255, 255, 255, 0.14)',
      glassInnerShadow: 'inset 0 1px 1px 0 rgba(255, 255, 255, 0.12)',

      primary: '#f97316',
      primaryHover: '#ea580c',
      primaryText: '#fff7ed',
      primaryGlow: 'rgba(249, 115, 22, 0.35)',

      secondary: '#fb7185',
      secondaryHover: '#f43f5e',
      secondaryText: '#fff1f2',

      accent: '#fbbf24',
      accentGlow: 'rgba(251, 191, 36, 0.30)',

      text: '#fdf4ff',
      textSecondary: '#e2d3e8',
      mutedText: '#86728e',

      border: 'rgba(74, 34, 85, 0.55)',
      borderSubtle: 'rgba(251, 113, 133, 0.16)',
      borderGlow: 'rgba(249, 115, 22, 0.40)',

      shadow: '0 8px 32px 0 rgba(10, 4, 11, 0.70)',
      glow: '0 0 24px 0 rgba(249, 115, 22, 0.25)',

      success: '#10b981',
      successBg: 'rgba(16, 185, 129, 0.15)',
      successBorder: 'rgba(16, 185, 129, 0.35)',

      warning: '#fbbf24',
      warningBg: 'rgba(251, 191, 36, 0.15)',
      warningBorder: 'rgba(251, 191, 36, 0.35)',

      error: '#f43f5e',
      errorBg: 'rgba(244, 63, 94, 0.15)',
      errorBorder: 'rgba(244, 63, 94, 0.35)',

      info: '#f97316',
      infoBg: 'rgba(249, 115, 22, 0.15)',
      infoBorder: 'rgba(249, 115, 22, 0.35)',
    },
  },

  // 3. Midnight Glass (Smoky obsidian & champagne gold glass)
  'midnight-glass': {
    id: 'midnight-glass',
    name: 'Midnight Glass',
    nameArabic: 'زجاج منتصف الليل الفاخر',
    tagline: 'Deep smoke carbon canvas with subtle champagne gold trim and crystal-clear borders',
    mode: 'dark',
    colors: {
      background: '#090d16',
      backgroundSecondary: '#111827',
      backgroundGradient: 'radial-gradient(ellipse 80% 50% at 50% -20%, rgba(245, 158, 11, 0.12), transparent 70%), linear-gradient(180deg, #090d16 0%, #04060a 100%)',

      surface: 'rgba(17, 24, 39, 0.78)',
      surfaceHover: 'rgba(24, 33, 53, 0.88)',
      surfaceActive: 'rgba(31, 41, 68, 0.98)',

      glassSurface: 'rgba(17, 24, 39, 0.62)',
      glassSurfaceHover: 'rgba(24, 33, 53, 0.75)',
      glassBorder: 'rgba(255, 255, 255, 0.10)',
      glassHighlight: 'rgba(255, 255, 255, 0.14)',
      glassInnerShadow: 'inset 0 1px 1px 0 rgba(255, 255, 255, 0.08)',

      primary: '#f59e0b',
      primaryHover: '#d97706',
      primaryText: '#0f172a',
      primaryGlow: 'rgba(245, 158, 11, 0.35)',

      secondary: '#94a3b8',
      secondaryHover: '#cbd5e1',
      secondaryText: '#f8fafc',

      accent: '#10b981',
      accentGlow: 'rgba(16, 185, 129, 0.30)',

      text: '#f8fafc',
      textSecondary: '#cbd5e1',
      mutedText: '#64748b',

      border: 'rgba(30, 41, 59, 0.70)',
      borderSubtle: 'rgba(255, 255, 255, 0.08)',
      borderGlow: 'rgba(245, 158, 11, 0.35)',

      shadow: '0 8px 32px 0 rgba(4, 6, 10, 0.80)',
      glow: '0 0 24px 0 rgba(245, 158, 11, 0.22)',

      success: '#10b981',
      successBg: 'rgba(16, 185, 129, 0.15)',
      successBorder: 'rgba(16, 185, 129, 0.35)',

      warning: '#f59e0b',
      warningBg: 'rgba(245, 158, 11, 0.15)',
      warningBorder: 'rgba(245, 158, 11, 0.35)',

      error: '#ef4444',
      errorBg: 'rgba(239, 68, 68, 0.15)',
      errorBorder: 'rgba(239, 68, 68, 0.35)',

      info: '#38bdf8',
      infoBg: 'rgba(56, 189, 248, 0.15)',
      infoBorder: 'rgba(56, 189, 248, 0.35)',
    },
  },

  // 4. Forest Mist (Deep emerald & jade frosted mist)
  'forest-mist': {
    id: 'forest-mist',
    name: 'Forest Mist',
    nameArabic: 'ضباب الغابة الزمردي',
    tagline: 'Deep botanical jade mist canvas with sovereign emerald and soft mint frosted surfaces',
    mode: 'dark',
    colors: {
      background: '#04140f',
      backgroundSecondary: '#08251c',
      backgroundGradient: 'radial-gradient(ellipse 80% 50% at 50% -20%, rgba(16, 185, 129, 0.16), transparent 70%), linear-gradient(180deg, #04140f 0%, #020a07 100%)',

      surface: 'rgba(8, 37, 28, 0.75)',
      surfaceHover: 'rgba(12, 53, 40, 0.85)',
      surfaceActive: 'rgba(17, 72, 54, 0.95)',

      glassSurface: 'rgba(8, 37, 28, 0.60)',
      glassSurfaceHover: 'rgba(12, 53, 40, 0.74)',
      glassBorder: 'rgba(52, 211, 153, 0.20)',
      glassHighlight: 'rgba(255, 255, 255, 0.12)',
      glassInnerShadow: 'inset 0 1px 1px 0 rgba(255, 255, 255, 0.10)',

      primary: '#10b981',
      primaryHover: '#059669',
      primaryText: '#ecfdf5',
      primaryGlow: 'rgba(16, 185, 129, 0.35)',

      secondary: '#34d399',
      secondaryHover: '#10b981',
      secondaryText: '#f0fdf4',

      accent: '#6ee7b7',
      accentGlow: 'rgba(110, 231, 183, 0.28)',

      text: '#f0fdf4',
      textSecondary: '#c7e9d7',
      mutedText: '#5e8571',

      border: 'rgba(19, 64, 49, 0.60)',
      borderSubtle: 'rgba(52, 211, 153, 0.15)',
      borderGlow: 'rgba(16, 185, 129, 0.38)',

      shadow: '0 8px 32px 0 rgba(2, 10, 7, 0.70)',
      glow: '0 0 24px 0 rgba(16, 185, 129, 0.25)',

      success: '#10b981',
      successBg: 'rgba(16, 185, 129, 0.15)',
      successBorder: 'rgba(16, 185, 129, 0.35)',

      warning: '#f59e0b',
      warningBg: 'rgba(245, 158, 11, 0.15)',
      warningBorder: 'rgba(245, 158, 11, 0.35)',

      error: '#f43f5e',
      errorBg: 'rgba(244, 63, 94, 0.15)',
      errorBorder: 'rgba(244, 63, 94, 0.35)',

      info: '#2dd4bf',
      infoBg: 'rgba(45, 212, 191, 0.15)',
      infoBorder: 'rgba(45, 212, 191, 0.35)',
    },
  },

  // 5. Aurora Light (Crisp Arctic daylight porcelain glass)
  'aurora-light': {
    id: 'aurora-light',
    name: 'Aurora Light',
    nameArabic: 'أورورا الصباحي الناصع',
    tagline: 'High-contrast frosted arctic daylight porcelain with royal sapphire and crisp micro-borders',
    mode: 'light',
    colors: {
      background: '#f4f7fb',
      backgroundSecondary: '#ffffff',
      backgroundGradient: 'radial-gradient(ellipse 80% 50% at 50% -20%, rgba(37, 99, 235, 0.08), transparent 70%), linear-gradient(180deg, #f4f7fb 0%, #e8eef6 100%)',

      surface: 'rgba(255, 255, 255, 0.85)',
      surfaceHover: 'rgba(255, 255, 255, 0.95)',
      surfaceActive: '#ffffff',

      glassSurface: 'rgba(255, 255, 255, 0.72)',
      glassSurfaceHover: 'rgba(255, 255, 255, 0.85)',
      glassBorder: 'rgba(148, 163, 184, 0.35)',
      glassHighlight: 'rgba(255, 255, 255, 0.90)',
      glassInnerShadow: 'inset 0 1px 2px 0 rgba(255, 255, 255, 0.80)',

      primary: '#2563eb',
      primaryHover: '#1d4ed8',
      primaryText: '#ffffff',
      primaryGlow: 'rgba(37, 99, 235, 0.25)',

      secondary: '#4f46e5',
      secondaryHover: '#4338ca',
      secondaryText: '#ffffff',

      accent: '#0284c7',
      accentGlow: 'rgba(2, 132, 199, 0.25)',

      text: '#0f172a',
      textSecondary: '#334155',
      mutedText: '#64748b',

      border: '#cbd5e1',
      borderSubtle: 'rgba(148, 163, 184, 0.30)',
      borderGlow: 'rgba(37, 99, 235, 0.35)',

      shadow: '0 8px 30px 0 rgba(15, 23, 42, 0.08)',
      glow: '0 0 24px 0 rgba(37, 99, 235, 0.15)',

      success: '#059669',
      successBg: 'rgba(5, 150, 105, 0.10)',
      successBorder: 'rgba(5, 150, 105, 0.30)',

      warning: '#d97706',
      warningBg: 'rgba(217, 119, 6, 0.10)',
      warningBorder: 'rgba(217, 119, 6, 0.30)',

      error: '#e11d48',
      errorBg: 'rgba(225, 29, 72, 0.10)',
      errorBorder: 'rgba(225, 29, 72, 0.30)',

      info: '#0284c7',
      infoBg: 'rgba(2, 132, 199, 0.10)',
      infoBorder: 'rgba(2, 132, 199, 0.30)',
    },
  },

  // 6. Crystal Wave (Luminous pearl & aquamarine daylight glass)
  'crystal-wave': {
    id: 'crystal-wave',
    name: 'Crystal Wave',
    nameArabic: 'موجة الكريستال الساحلية',
    tagline: 'Luminous coastal pearl canvas with shimmering crystal teal and ocean glass depth',
    mode: 'light',
    colors: {
      background: '#f8fafc',
      backgroundSecondary: '#ffffff',
      backgroundGradient: 'radial-gradient(ellipse 80% 50% at 50% -20%, rgba(13, 148, 136, 0.08), transparent 70%), linear-gradient(180deg, #f8fafc 0%, #edf2f7 100%)',

      surface: 'rgba(255, 255, 255, 0.85)',
      surfaceHover: 'rgba(255, 255, 255, 0.95)',
      surfaceActive: '#ffffff',

      glassSurface: 'rgba(255, 255, 255, 0.72)',
      glassSurfaceHover: 'rgba(255, 255, 255, 0.85)',
      glassBorder: 'rgba(45, 212, 191, 0.35)',
      glassHighlight: 'rgba(255, 255, 255, 0.90)',
      glassInnerShadow: 'inset 0 1px 2px 0 rgba(255, 255, 255, 0.80)',

      primary: '#0d9488',
      primaryHover: '#0f766e',
      primaryText: '#ffffff',
      primaryGlow: 'rgba(13, 148, 136, 0.25)',

      secondary: '#0284c7',
      secondaryHover: '#0369a1',
      secondaryText: '#ffffff',

      accent: '#14b8a6',
      accentGlow: 'rgba(20, 184, 166, 0.25)',

      text: '#0f172a',
      textSecondary: '#334155',
      mutedText: '#64748b',

      border: '#cbd5e1',
      borderSubtle: 'rgba(45, 212, 191, 0.25)',
      borderGlow: 'rgba(13, 148, 136, 0.35)',

      shadow: '0 8px 30px 0 rgba(15, 23, 42, 0.08)',
      glow: '0 0 24px 0 rgba(13, 148, 136, 0.15)',

      success: '#059669',
      successBg: 'rgba(5, 150, 105, 0.10)',
      successBorder: 'rgba(5, 150, 105, 0.30)',

      warning: '#d97706',
      warningBg: 'rgba(217, 119, 6, 0.10)',
      warningBorder: 'rgba(217, 119, 6, 0.30)',

      error: '#e11d48',
      errorBg: 'rgba(225, 29, 72, 0.10)',
      errorBorder: 'rgba(225, 29, 72, 0.30)',

      info: '#0d9488',
      infoBg: 'rgba(13, 148, 136, 0.10)',
      infoBorder: 'rgba(13, 148, 136, 0.30)',
    },
  },

  // 7. Executive Light (Alabaster Canvas + Crisp White Cards + Deep Pine-Teal Sidebar & Accents)
  'executive-light': {
    id: 'executive-light',
    name: 'Executive Light',
    nameArabic: 'الوضع التنفيذي الفاتح',
    tagline: 'Crisp alabaster canvas with pure white cards, deep pine-teal accents, and clean emerald, violet, and ochre highlights',
    mode: 'light',
    colors: {
      background: '#F5F7F9',
      backgroundSecondary: '#F8FAFC',
      backgroundGradient: 'linear-gradient(180deg, #F6F8FA 0%, #EEF2F5 100%)',

      surface: '#FFFFFF',
      surfaceHover: '#FFFFFF',
      surfaceActive: '#F1F5F8',

      glassSurface: 'rgba(255, 255, 255, 0.98)',
      glassSurfaceHover: '#FFFFFF',
      glassBorder: '#E4E9F0',
      glassHighlight: 'rgba(255, 255, 255, 0.98)',
      glassInnerShadow: 'inset 0 1px 0 0 rgba(255, 255, 255, 0.95)',

      primary: '#163834',
      primaryHover: '#1E4D47',
      primaryText: '#FFFFFF',
      primaryGlow: 'rgba(22, 56, 52, 0.18)',

      secondary: '#0F212E',
      secondaryHover: '#183042',
      secondaryText: '#FFFFFF',

      accent: '#2B935B',
      accentGlow: 'rgba(43, 147, 91, 0.18)',

      text: '#0F1E2A',
      textSecondary: '#334155',
      mutedText: '#5E6D82',

      border: '#E4E9F0',
      borderSubtle: '#EDF1F6',
      borderGlow: 'rgba(22, 56, 52, 0.25)',

      shadow: '0 1px 3px 0 rgba(15, 23, 42, 0.04), 0 6px 16px -6px rgba(15, 23, 42, 0.06)',
      glow: '0 4px 14px 0 rgba(22, 56, 52, 0.14)',

      success: '#2B935B',
      successBg: '#ECFDF5',
      successBorder: '#A7F3D0',

      warning: '#D9822B',
      warningBg: '#FFFBEB',
      warningBorder: '#FDE68A',

      error: '#DC2626',
      errorBg: '#FEF2F2',
      errorBorder: '#FECACA',

      info: '#6D4AFF',
      infoBg: '#F5F3FF',
      infoBorder: '#DDD6FE',
    },
  },

  // 8. Aurora Glass (Adaptive Aurora Glass Dark / Light / Auto)
  'aurora-glass': {
    id: 'aurora-glass',
    name: 'Aurora Glass',
    nameArabic: 'زجاج أورورا التكيفي',
    tagline: 'Deep obsidian-indigo aurora glass with adaptive Light, Dark & Auto OS mode',
    mode: 'dark',
    colors: {
      background: '#0B0A1F',
      backgroundSecondary: '#0F1530',
      backgroundGradient: 'linear-gradient(135deg, #0B0A1F 0%, #0F1530 55%, #0A1F26 100%)',

      surface: 'rgba(28, 26, 64, 0.88)',
      surfaceHover: 'rgba(28, 26, 64, 0.94)',
      surfaceActive: 'rgba(165, 180, 252, 0.18)',

      glassSurface: 'rgba(22, 20, 52, 0.72)',
      glassSurfaceHover: 'rgba(28, 26, 64, 0.80)',
      glassBorder: 'rgba(255, 255, 255, 0.12)',
      glassHighlight: 'rgba(165, 180, 252, 0.35)',
      glassInnerShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.08)',

      primary: '#A5B4FC',
      primaryHover: '#C7D2FE',
      primaryText: '#12103A',
      primaryGlow: 'rgba(165, 180, 252, 0.16)',

      secondary: '#5EEAD4',
      secondaryHover: '#99F6E4',
      secondaryText: '#12103A',

      accent: '#C7D2FE',
      accentGlow: 'rgba(165, 180, 252, 0.16)',

      text: '#F5F3FF',
      textSecondary: '#C4BFE8',
      mutedText: '#8E88B8',

      border: 'rgba(255, 255, 255, 0.12)',
      borderSubtle: 'rgba(255, 255, 255, 0.08)',
      borderGlow: 'rgba(165, 180, 252, 0.35)',

      shadow: '0 12px 32px rgba(0, 0, 0, 0.45)',
      glow: '0 0 0 1px rgba(165, 180, 252, 0.10)',

      success: '#86EFAC',
      successBg: 'rgba(22, 101, 52, 0.30)',
      successBorder: 'rgba(134, 239, 172, 0.32)',

      warning: '#FCD34D',
      warningBg: 'rgba(146, 64, 14, 0.32)',
      warningBorder: 'rgba(252, 211, 77, 0.34)',

      error: '#FCA5A5',
      errorBg: 'rgba(185, 28, 28, 0.30)',
      errorBorder: 'rgba(252, 165, 165, 0.32)',

      info: '#93C5FD',
      infoBg: 'rgba(29, 78, 216, 0.30)',
      infoBorder: 'rgba(147, 197, 253, 0.32)',
    },
  },
};

/**
 * Returns the LiquidThemeConfig for any given palette ID,
 * with safe fallback to Ocean Breeze or Midnight Glass.
 */
export function getLiquidTheme(paletteId: string): LiquidThemeConfig {
  if (LIQUID_THEMES[paletteId]) {
    return LIQUID_THEMES[paletteId];
  }
  // Safe mapping for legacy keys
  if (paletteId === 'obsidian-gold') return LIQUID_THEMES['midnight-glass'];
  if (paletteId === 'sapphire-navy') return LIQUID_THEMES['ocean-breeze'];
  if (paletteId === 'emerald-pine') return LIQUID_THEMES['forest-mist'];
  if (paletteId === 'qatar-maroon') return LIQUID_THEMES['sunset-glow'];
  if (paletteId === 'nordic-light') return LIQUID_THEMES['aurora-light'];
  if (paletteId === 'sand-gold-light') return LIQUID_THEMES['crystal-wave'];

  return LIQUID_THEMES['ocean-breeze'];
}

/**
 * Returns all 6 Liquid Glass theme configurations as an ordered list.
 */
export function getAllLiquidThemes(): LiquidThemeConfig[] {
  return Object.values(LIQUID_THEMES);
}
