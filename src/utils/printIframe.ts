/**
 * iFrame-safe printing & Blob download utilities.
 * Avoids window.open() and window.alert() so printing works cleanly inside embedded sandboxes.
 */

export function printHtmlViaIframe(htmlContent: string, frameId: string = 'tc-print-iframe'): boolean {
  if (typeof document === 'undefined') return false;

  try {
    const existing = document.getElementById(frameId);
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }

    const iframe = document.createElement('iframe');
    iframe.id = frameId;
    iframe.style.position = 'fixed';
    iframe.style.left = '-9999px';
    iframe.style.top = '-9999px';
    iframe.style.width = '1120px';
    iframe.style.height = '800px';
    iframe.style.border = '0';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      return false;
    }

    // Prevent embedded scripts inside standalone print templates from firing duplicate auto-prints
    // or attempting window.close(); we trigger print cleanly from the parent once loaded.
    const sanitizedHtml = htmlContent.replace(/window\.print\(\)/g, 'void(0)');

    doc.open();
    doc.write(sanitizedHtml);
    doc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch (err) {
        console.warn('[printIframe] Iframe print fallback triggered:', err);
      } finally {
        setTimeout(() => {
          if (iframe.parentNode) {
            iframe.parentNode.removeChild(iframe);
          }
        }, 6000);
      }
    }, 450);

    return true;
  } catch (err) {
    console.warn('[printIframe] Failed to print via iframe:', err);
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
