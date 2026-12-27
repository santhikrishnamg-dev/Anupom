/**
 * iFrame-safe printing & Blob download utilities.
 * Avoids window.open() and window.alert() so printing works cleanly inside embedded sandboxes.
 */

export interface PrintIframeOptions {
  onError?: (err: unknown) => void;
  onAfterPrint?: () => void;
}

export function printHtmlViaIframe(
  htmlContent: string,
  frameId: string = 'tc-print-iframe',
  options?: PrintIframeOptions
): boolean {
  if (typeof document === 'undefined') return false;

  const safeFrameId = String(frameId || 'tc-print-iframe').replace(/[^a-zA-Z0-9_-]/g, '-');

  try {
    const existing = document.getElementById(safeFrameId);
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }

    const iframe = document.createElement('iframe');
    iframe.id = safeFrameId;
    iframe.setAttribute('aria-hidden', 'true');
    iframe.title = 'Print Preview';
    // Keep within viewport bounds at minimal opacity so Safari/Chromium do not skip rendering or produce blank print previews.
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '1px';
    iframe.style.height = '1px';
    iframe.style.border = '0';
    iframe.style.opacity = '0.01';
    iframe.style.pointerEvents = 'none';
    iframe.style.zIndex = '-1';
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    const doc = iframe.contentDocument || win?.document;
    if (!doc || !win) {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      options?.onError?.(new Error('Unable to initialize print frame in this browser context.'));
      return false;
    }

    // Prevent embedded scripts inside standalone print templates from firing duplicate auto-prints
    // or attempting window.close(); we trigger print cleanly from the parent once loaded.
    const sanitizedHtml = htmlContent.replace(/window\.print\(\)/g, 'void(0)');

    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      try {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      } catch {}
    };

    const cleanupTimer = setTimeout(cleanup, 60000);

    let printed = false;
    const triggerPrint = () => {
      if (printed) return;
      printed = true;
      try {
        win.addEventListener(
          'afterprint',
          () => {
            clearTimeout(cleanupTimer);
            options?.onAfterPrint?.();
            setTimeout(cleanup, 500);
          },
          { once: true }
        );
      } catch {}

      try {
        win.focus();
        win.print();
      } catch (err) {
        console.warn('[printIframe] Iframe print fallback triggered:', err);
        clearTimeout(cleanupTimer);
        cleanup();
        options?.onError?.(err);
      }
    };

    const waitForImagesAndPrint = () => {
      try {
        const imgs = Array.from(doc.images || []);
        const pending = imgs.filter(img => !img.complete);
        if (pending.length === 0) {
          setTimeout(triggerPrint, 120);
          return;
        }
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          setTimeout(triggerPrint, 100);
        };
        const safety = setTimeout(finish, 1500);
        Promise.all(
          pending.map(
            img =>
              new Promise<void>(resolve => {
                img.addEventListener('load', () => resolve(), { once: true });
                img.addEventListener('error', () => resolve(), { once: true });
              })
          )
        ).then(() => {
          clearTimeout(safety);
          finish();
        });
      } catch {
        setTimeout(triggerPrint, 250);
      }
    };

    doc.open();
    doc.write(sanitizedHtml);
    doc.close();

    // Wait for frame document readiness (and images) with a safe fallback timer.
    let started = false;
    const startOnce = () => {
      if (started) return;
      started = true;
      waitForImagesAndPrint();
    };
    iframe.addEventListener('load', startOnce, { once: true });
    setTimeout(startOnce, 300);

    return true;
  } catch (err) {
    console.warn('[printIframe] Failed to print via iframe:', err);
    options?.onError?.(err);
    return false;
  }
}

export function downloadBlobFile(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (a.parentNode) a.parentNode.removeChild(a);
    URL.revokeObjectURL(url);
  }, 1500);
}

export function openExternalLinkSafely(url: string, newTab: boolean = true): void {
  if (typeof document === 'undefined') return;
  const a = document.createElement('a');
  a.href = url;
  if (newTab) {
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
  }
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    if (a.parentNode) a.parentNode.removeChild(a);
  }, 500);
}
