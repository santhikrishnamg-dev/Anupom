/**
 * Persistence guard – makes save failures VISIBLE.
 *
 * Before this, every storage layer (browser storage, server backup, Firestore ledger, per-record
 * sync) swallowed its errors, so the screen said "saved" / "Live Synced" while nothing was stored.
 * Now any layer calls reportPersistenceIssue() on failure and clearPersistenceIssue() on success;
 * while at least one issue is open a red banner is shown with the details, a "Retry save" button
 * and a "Run storage check" button (see persistenceDiagnostics.ts).
 *
 * This file has no imports, so any module (including firebase.ts) can use it safely.
 */

export interface PersistenceIssue {
  id: string;            // stable key, e.g. "cloud:payroll_adjustments"
  layer: 'browser' | 'cloud' | 'server';
  message: string;
  at: number;
}

const issues = new Map<string, PersistenceIssue>();
let root: HTMLDivElement | null = null;
let expanded = false;

export const RETRY_SAVE_EVENT = 'anupom:retry-save';

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

const layerLabel = (l: PersistenceIssue['layer']) =>
  l === 'browser' ? 'This browser' : l === 'cloud' ? 'Cloud database' : 'Server backup';

const render = () => {
  if (typeof document === 'undefined') return;

  if (issues.size === 0) {
    if (root) { root.remove(); root = null; }
    return;
  }

  if (!root) {
    root = document.createElement('div');
    root.id = 'anupom-persistence-banner';
    root.setAttribute('style', [
      'position:fixed', 'left:12px', 'bottom:12px', 'z-index:2147483000', 'max-width:min(560px,calc(100vw - 24px))',
      'background:#7f1d1d', 'color:#fff', 'border:1px solid #fca5a5', 'border-radius:12px',
      'box-shadow:0 10px 30px rgba(0,0,0,.5)', 'font:12px/1.45 system-ui,sans-serif', 'padding:10px 12px'
    ].join(';'));
    document.body.appendChild(root);
    root.addEventListener('click', (e) => {
      const t = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
      if (!t) return;
      const act = t.getAttribute('data-act');
      if (act === 'toggle') { expanded = !expanded; render(); }
      if (act === 'retry') window.dispatchEvent(new CustomEvent(RETRY_SAVE_EVENT));
      if (act === 'check') {
        t.textContent = 'Checking…';
        const runner = typeof window !== 'undefined' ? (window as any).anupomStorageCheck : null;
        Promise.resolve(typeof runner === 'function' ? runner() : [])
          .then((rows: Array<{ name: string; ok: boolean; detail: string }>) => {
            const box = root?.querySelector('[data-diag]') as HTMLElement | null;
            if (box) {
              box.innerHTML = Array.isArray(rows) && rows.length > 0
                ? rows
                    .map((r) => `<div style="color:${r.ok ? '#bbf7d0' : '#fecaca'}">${r.ok ? '✓' : '✕'} ${esc(r.name)} — ${esc(r.detail)}</div>`)
                    .join('')
                : '<div style="color:#fde68a">Storage diagnostics are not initialized yet.</div>';
            }
            t.textContent = 'Run storage check';
          })
          .catch(() => { t.textContent = 'Run storage check'; });
      }
      if (act === 'dismiss') { expanded = false; issues.clear(); render(); }
    });
  }

  const btn = 'background:#fff;color:#7f1d1d;border:0;border-radius:8px;padding:3px 9px;font-weight:700;cursor:pointer;margin-left:6px';
  const list = Array.from(issues.values())
    .map((i) => `<li><b>${layerLabel(i.layer)}</b>: ${esc(i.message)}</li>`)
    .join('');

  root.innerHTML =
    `<div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">` +
    `<span style="font-weight:700">⚠ ${issues.size} problem(s) saving data — recent changes may be LOST after you log out.</span>` +
    `<span style="margin-left:auto"><button data-act="toggle" style="${btn}">${expanded ? 'Hide' : 'Details'}</button>` +
    `<button data-act="retry" style="${btn}">Retry save</button></span></div>` +
    (expanded
      ? `<ul style="margin:8px 0 6px 16px;padding:0">${list}</ul>` +
        `<div><button data-act="check" style="${btn};margin-left:0">Run storage check</button>` +
        `<button data-act="dismiss" style="${btn}">Dismiss</button></div>` +
        `<div data-diag style="margin-top:8px;font-family:ui-monospace,monospace;font-size:11px"></div>`
      : '');
};

export const clearAllPersistenceIssues = (): void => {
  issues.clear();
  render();
};

export const reportPersistenceIssue = (
  id: string,
  layer: PersistenceIssue['layer'],
  message: string
): void => {
  // If user is not authenticated yet (on login screen), ignore cloud permission/connection issues
  if (layer === 'cloud' && (
    message.toLowerCase().includes('permission') ||
    message.toLowerCase().includes('cannot connect') ||
    message.toLowerCase().includes('not connected') ||
    message.toLowerCase().includes('offline or blocked')
  )) {
    let isAuth = false;
    if (typeof window !== 'undefined') {
      try {
        const raw =
          sessionStorage.getItem('anupom_auth_session_v2') ||
          localStorage.getItem('anupom_auth_session_v2') ||
          sessionStorage.getItem('anupom_auth_session') ||
          localStorage.getItem('anupom_auth_session');
        if (raw) {
          const parsed = JSON.parse(raw);
          isAuth = Boolean(parsed && parsed.authenticated === true);
        }
      } catch {
        isAuth = false;
      }
    }
    if (!isAuth) {
      console.warn(`[Persistence - Login Screen Filtered] ${id}: ${message}`);
      return;
    }
  }

  try {
    const isTransientNotice =
      id === 'cloud:quota' ||
      id === 'cloud:fatal' ||
      message.toLowerCase().includes('not connected to the cloud database yet') ||
      message.toLowerCase().includes('daily usage limit');
    if (isTransientNotice) {
      console.warn(`[Persistence] ${layerLabel(layer)} – ${message}`);
    } else {
      console.error(`[Persistence] ${layerLabel(layer)} – ${message}`);
    }
    issues.set(id, { id, layer, message, at: Date.now() });
    render();
  } catch (_) { /* never let reporting break saving */ }
};

export const clearPersistenceIssue = (id: string): void => {
  if (!issues.has(id)) return;
  issues.delete(id);
  render();
};

export const hasPersistenceIssues = (): boolean => issues.size > 0;

export const describeError = (err: unknown): string => {
  const e = err as any;
  const code = e?.code ? `${e.code}: ` : '';
  return `${code}${String(e?.message || err || 'unknown error').slice(0, 220)}`;
};
