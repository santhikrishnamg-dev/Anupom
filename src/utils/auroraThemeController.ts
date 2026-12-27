import { ThemePalette } from '../types';

export type AuroraGlassMode = 'light' | 'dark' | 'auto';
export type ResolvedAuroraMode = 'light' | 'dark';

export const AURORA_THEME_ID: ThemePalette = 'aurora-glass';
export const AURORA_MODE_STORAGE_KEY = 'anupom_aurora_mode';
export const AURORA_REDUCE_EFFECTS_KEY = 'anupom_aurora_reduce_effects';

export function getStoredAuroraMode(): AuroraGlassMode {
  try {
    const val = localStorage.getItem(AURORA_MODE_STORAGE_KEY);
    if (val === 'light' || val === 'dark' || val === 'auto') {
      return val;
    }
  } catch {
    // ignore storage access issues
  }
  return 'auto';
}

export function setStoredAuroraMode(mode: AuroraGlassMode): void {
  try {
    localStorage.setItem(AURORA_MODE_STORAGE_KEY, mode);
  } catch {
    // ignore
  }
}

export function getStoredReduceEffects(): boolean {
  try {
    return localStorage.getItem(AURORA_REDUCE_EFFECTS_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setStoredReduceEffects(reduce: boolean): void {
  try {
    localStorage.setItem(AURORA_REDUCE_EFFECTS_KEY, String(reduce));
  } catch {
    // ignore
  }
}

export function getSystemPrefersDark(): boolean {
  try {
    return typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return true;
  }
}

export function resolveAuroraMode(mode: AuroraGlassMode, systemPrefersDark = getSystemPrefersDark()): ResolvedAuroraMode {
  if (mode === 'auto') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  return mode;
}

let transitionTimer: number | null = null;

export function triggerThemeCrossFade(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme-transitioning', 'true');
  if (transitionTimer !== null) {
    window.clearTimeout(transitionTimer);
  }
  transitionTimer = window.setTimeout(() => {
    root.removeAttribute('data-theme-transitioning');
    transitionTimer = null;
  }, 270);
}

export function applyAuroraThemeAttributes(params: {
  palette: ThemePalette;
  auroraMode: AuroraGlassMode;
  resolvedAuroraMode: ResolvedAuroraMode;
  reduceEffects: boolean;
}): void {
  if (typeof document === 'undefined') return;
  const { palette, auroraMode, resolvedAuroraMode, reduceEffects } = params;
  const html = document.documentElement;
  const body = document.body;

  // Clear any temporary pre-paint inline colors applied in index.html
  html.style.backgroundColor = '';
  html.style.color = '';

  if (palette === AURORA_THEME_ID) {
    html.setAttribute('data-mode', resolvedAuroraMode);
    body.setAttribute('data-mode', resolvedAuroraMode);
    html.setAttribute('data-aurora-mode-pref', auroraMode);
    html.style.colorScheme = resolvedAuroraMode;
    body.style.colorScheme = resolvedAuroraMode;
  } else {
    html.removeAttribute('data-mode');
    body.removeAttribute('data-mode');
    html.removeAttribute('data-aurora-mode-pref');
    html.style.colorScheme = '';
    body.style.colorScheme = '';
  }

  html.setAttribute('data-reduce-effects', reduceEffects ? 'true' : 'false');
  body.setAttribute('data-reduce-effects', reduceEffects ? 'true' : 'false');
}

export function subscribeAuroraSystemPreference(onChange: (prefersDark: boolean) => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {};
  }
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const handler = (event: MediaQueryListEvent) => {
    onChange(event.matches);
  };
  if (typeof media.addEventListener === 'function') {
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }
  media.addListener(handler);
  return () => media.removeListener(handler);
}

export function initAuroraTabVisibilityPause(): () => void {
  if (typeof document === 'undefined') return () => {};
  const sync = () => {
    const hidden = document.hidden ? 'true' : 'false';
    document.documentElement.setAttribute('data-tab-hidden', hidden);
    if (document.body) {
      document.body.setAttribute('data-tab-hidden', hidden);
    }
  };
  sync();
  document.addEventListener('visibilitychange', sync);
  return () => document.removeEventListener('visibilitychange', sync);
}
