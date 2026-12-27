/**
 * Global modal / sub-window anchoring fix.
 *
 * PROBLEM
 *  Most pop-up windows in the app are `fixed inset-0` overlays rendered INLINE inside the page.
 *  A `position: fixed` element is only anchored to the screen if none of its ancestors has a
 *  transform, filter, backdrop-filter, perspective, contain, clip-path, will-change … The theme CSS
 *  (Ocean Breeze glass cards, `.shadow-2xl`, Tailwind `backdrop-blur-*`, `animate-*` wrappers) puts
 *  exactly those properties on page cards. Inside such a card the "fixed" overlay is positioned
 *  relative to the CARD, so the window appears below/above the visible screen and you have to scroll
 *  to find it. In addition, a tall window centred with `items-center` inside a scrolling overlay
 *  has its top cut off and cannot be scrolled to.
 *
 * FIX (no per-module edits, React DOM is never moved)
 *  1. A MutationObserver finds every open overlay and tags its ancestors with `data-modal-anchor`;
 *     CSS neutralises the containing-block-creating properties on those ancestors while the window
 *     is open, so the overlay is always positioned against the screen.
 *  2. Overlays are tagged `data-modal-overlay`: they scroll internally and use safe centring
 *     (centred when it fits, top-aligned + scrollable when taller than the screen).
 *  3. Page scroll is locked while a window is open, so it always opens in the same on-screen position.
 *
 * Call `initModalAnchoring()` once at start-up (see main.tsx). It is idempotent.
 */

const STYLE_ID = 'anupom-modal-anchoring-style';

const CSS = `
@media screen {
  /* 1. Ancestors of an open window must not create a containing block / stacking context */
  [data-modal-anchor] {
    transform: none !important;
    translate: none !important;
    scale: none !important;
    rotate: none !important;
    filter: none !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    perspective: none !important;
    will-change: auto !important;
    contain: none !important;
    clip-path: none !important;
    mask: none !important;
    mix-blend-mode: normal !important;
    opacity: 1 !important;
    isolation: auto !important;
    z-index: auto !important;
  }

  /* 2. Safe centring: centred when it fits, top-aligned and scrollable when taller than the screen */
  [data-modal-overlay] {
    overflow-y: auto !important;
    overscroll-behavior: contain;
    align-items: flex-start !important;
  }
  [data-modal-overlay] > :first-child {
    margin-top: auto;
    margin-bottom: auto;
  }

  /* 3. Page behind an open window does not scroll */
  html[data-modal-open],
  html[data-modal-open] body {
    overflow: hidden !important;
  }
}
`;

const isOpenOverlay = (el: Element): el is HTMLElement => {
  if (!(el instanceof HTMLElement)) return false;
  const cl = el.classList;
  if (!cl.contains('fixed') || !cl.contains('inset-0')) return false;
  // Not an overlay: decorative background, transparent click-catcher for dropdowns
  if (cl.contains('pointer-events-none') || cl.contains('bg-transparent')) return false;
  const cs = getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return false;
  return true;
};

let scheduled = false;

const scan = () => {
  scheduled = false;
  if (typeof document === 'undefined') return;

  const overlays = Array.from(document.querySelectorAll('.fixed.inset-0')).filter(isOpenOverlay);

  const anchors = new Set<HTMLElement>();
  const centred = new Set<HTMLElement>();

  const overlaySet = new Set<Element>(overlays);

  overlays.forEach((ov) => {
    const cs = getComputedStyle(ov);
    if (cs.display === 'flex' && (cs.alignItems === 'center' || ov.hasAttribute('data-modal-overlay'))) {
      centred.add(ov);
    }
    let p = ov.parentElement;
    while (p && p !== document.body && p !== document.documentElement) {
      // An outer overlay keeps its own stacking order; only plain page containers are neutralised
      if (!overlaySet.has(p)) anchors.add(p);
      p = p.parentElement;
    }
  });

  // Remove stale tags
  document.querySelectorAll('[data-modal-anchor]').forEach((el) => {
    if (!anchors.has(el as HTMLElement)) el.removeAttribute('data-modal-anchor');
  });
  document.querySelectorAll('[data-modal-overlay]').forEach((el) => {
    if (!centred.has(el as HTMLElement)) el.removeAttribute('data-modal-overlay');
  });

  anchors.forEach((el) => {
    if (!el.hasAttribute('data-modal-anchor')) el.setAttribute('data-modal-anchor', '');
  });
  centred.forEach((el) => {
    if (!el.hasAttribute('data-modal-overlay')) el.setAttribute('data-modal-overlay', '');
  });

  const root = document.documentElement;
  if (overlays.length > 0) {
    if (!root.hasAttribute('data-modal-open')) root.setAttribute('data-modal-open', '');
  } else if (root.hasAttribute('data-modal-open')) {
    root.removeAttribute('data-modal-open');
  }
};

const schedule = () => {
  if (scheduled) return;
  scheduled = true;
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(scan);
  else setTimeout(scan, 0);
};

let started = false;

const nodeHasPotentialOverlay = (node: Node): boolean => {
  if (!(node instanceof HTMLElement)) return false;
  if (node.classList.contains('fixed') && node.classList.contains('inset-0')) {
    return true;
  }
  return node.querySelector('.fixed.inset-0') !== null;
};

export const initModalAnchoring = (): void => {
  if (started || typeof document === 'undefined') return;
  started = true;

  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const observer = new MutationObserver((mutations) => {
    const isCurrentlyOpen = document.documentElement.hasAttribute('data-modal-open');
    for (const m of mutations) {
      if (m.type !== 'childList') continue;
      if (m.addedNodes.length > 0) {
        for (let i = 0; i < m.addedNodes.length; i++) {
          if (nodeHasPotentialOverlay(m.addedNodes[i])) {
            schedule();
            return;
          }
        }
      }
      if (isCurrentlyOpen && m.removedNodes.length > 0) {
        for (let i = 0; i < m.removedNodes.length; i++) {
          if (nodeHasPotentialOverlay(m.removedNodes[i])) {
            schedule();
            return;
          }
        }
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  schedule();
};
