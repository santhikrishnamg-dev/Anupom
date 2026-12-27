import { useEffect, useState } from 'react';

export type DeviceTier =
  | 'xs'       // < 480px (Compact Phones)
  | 'sm'       // 480px - 639px (Large Phones)
  | 'md'       // 640px - 767px (Phablets / Foldables)
  | 'lg'       // 768px - 1023px (Tablets Portrait)
  | 'xl'       // 1024px - 1279px (Tablets Landscape / Small Laptops)
  | 'desktop'  // 1280px - 1919px (Laptops / FHD Monitors)
  | 'ultrawide'; // >= 1920px (2K / 4K / Ultrawide)

export type ViewportOrientation = 'portrait' | 'landscape';

export interface ViewportState {
  width: number;
  height: number;
  visualHeight: number;
  dpr: number;
  tier: DeviceTier;
  orientation: ViewportOrientation;
  isTouch: boolean;
  isMobile: boolean;
  isTablet: boolean;
  isDesktop: boolean;
  isUltrawide: boolean;
  isKeyboardOpen: boolean;
}

export function getDeviceTier(width: number): DeviceTier {
  if (width < 480) return 'xs';
  if (width < 640) return 'sm';
  if (width < 768) return 'md';
  if (width < 1024) return 'lg';
  if (width < 1280) return 'xl';
  if (width < 1920) return 'desktop';
  return 'ultrawide';
}

function readViewportState(): ViewportState {
  if (typeof window === 'undefined') {
    return {
      width: 1440,
      height: 900,
      visualHeight: 900,
      dpr: 1,
      tier: 'desktop',
      orientation: 'landscape',
      isTouch: false,
      isMobile: false,
      isTablet: false,
      isDesktop: true,
      isUltrawide: false,
      isKeyboardOpen: false,
    };
  }

  const width = window.innerWidth;
  const height = window.innerHeight;
  const visualHeight = window.visualViewport?.height ?? height;
  const dpr = window.devicePixelRatio || 1;
  const tier = getDeviceTier(width);
  const orientation: ViewportOrientation = width >= height ? 'landscape' : 'portrait';
  const isTouch =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window
      : false;

  // Detect virtual on-screen keyboard opening on mobile/tablet
  const isKeyboardOpen =
    isTouch &&
    width < 1024 &&
    height > 0 &&
    visualHeight < height * 0.74;

  return {
    width,
    height,
    visualHeight,
    dpr,
    tier,
    orientation,
    isTouch,
    isMobile: width < 768,
    isTablet: width >= 768 && width < 1280,
    isDesktop: width >= 1280,
    isUltrawide: width >= 1920,
    isKeyboardOpen,
  };
}

function syncDocumentViewportAttributes(state: ViewportState) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--app-vw', `${state.width}px`);
  root.style.setProperty('--app-vh', `${state.height}px`);
  root.style.setProperty('--app-dvh', `${state.visualHeight}px`);
  root.dataset.deviceTier = state.tier;
  root.dataset.orientation = state.orientation;
  root.dataset.touch = state.isTouch ? 'true' : 'false';
  root.dataset.keyboardOpen = state.isKeyboardOpen ? 'true' : 'false';
}

/**
 * Tracks viewport resolution, orientation, touch capability, and virtual keyboard state,
 * while continuously updating CSS root variables (--app-vw, --app-vh, --app-dvh)
 * and data-* attributes so CSS and React views adapt automatically across every device.
 */
export function useViewport(): ViewportState {
  const [viewport, setViewport] = useState<ViewportState>(() => {
    const initial = readViewportState();
    syncDocumentViewportAttributes(initial);
    return initial;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let rafId = 0;
    const handleUpdate = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        const next = readViewportState();
        syncDocumentViewportAttributes(next);
        setViewport(prev => {
          if (
            prev.width === next.width &&
            prev.height === next.height &&
            prev.visualHeight === next.visualHeight &&
            prev.dpr === next.dpr &&
            prev.tier === next.tier &&
            prev.orientation === next.orientation &&
            prev.isTouch === next.isTouch &&
            prev.isKeyboardOpen === next.isKeyboardOpen
          ) {
            return prev;
          }
          return next;
        });
      });
    };

    handleUpdate();

    window.addEventListener('resize', handleUpdate, { passive: true });
    window.addEventListener('orientationchange', handleUpdate, { passive: true });
    window.visualViewport?.addEventListener('resize', handleUpdate, { passive: true });

    const pointerMq =
      typeof window.matchMedia === 'function' ? window.matchMedia('(pointer: coarse)') : null;
    pointerMq?.addEventListener?.('change', handleUpdate);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('resize', handleUpdate);
      window.removeEventListener('orientationchange', handleUpdate);
      window.visualViewport?.removeEventListener('resize', handleUpdate);
      pointerMq?.removeEventListener?.('change', handleUpdate);
    };
  }, []);

  return viewport;
}

/**
 * Observes a DOM element's height (such as the sticky Navbar header) and writes it
 * to a CSS custom property on documentElement so dependent sticky/fixed elements
 * (Sidebar, dropdowns, drawers) align cleanly at any resolution or zoom scale.
 */
export function useCssVarElementHeight(
  ref: React.RefObject<HTMLElement | null>,
  cssVarName: string,
  fallbackPx?: number
) {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;

    const updateHeight = () => {
      const el = ref.current;
      const measured = el ? Math.round(el.getBoundingClientRect().height) : fallbackPx;
      if (measured && measured > 0) {
        document.documentElement.style.setProperty(cssVarName, `${measured}px`);
      }
    };

    updateHeight();

    const el = ref.current;
    let observer: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateHeight);
      observer.observe(el);
    }

    window.addEventListener('resize', updateHeight, { passive: true });
    window.addEventListener('orientationchange', updateHeight, { passive: true });

    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateHeight);
      window.removeEventListener('orientationchange', updateHeight);
    };
  }, [ref, cssVarName, fallbackPx]);
}
