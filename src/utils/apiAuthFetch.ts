/**
 * Automatic Firebase ID Token attachment for same-origin `/api/*` requests.
 * Keeps client-side service/component fetches authenticated against Express `requireAuth`
 * without duplicating token-header boilerplate in every component.
 */
import { auth } from '../firebase';
import { createIdempotencyKey, enqueueOfflineAction } from './offlineActionQueue';

let initialized = false;
let inMemoryServerSessionToken: string | null = null;

export function setInMemoryServerSessionToken(token: string | null): void {
  inMemoryServerSessionToken = token && token.trim() ? token.trim() : null;
}

export function getInMemoryServerSessionToken(): string | null {
  return inMemoryServerSessionToken;
}

const nativeFetch: typeof fetch | null =
  typeof window !== 'undefined' && typeof window.fetch === 'function'
    ? window.fetch.bind(window)
    : typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function'
      ? globalThis.fetch.bind(globalThis)
      : null;

/**
 * Optional "server backup" endpoint (Express server.ts). When the app is hosted on a static host
 * such as Cloudflare Pages there is NO Node server, so POST /api/sync/cloud-backup answers
 * 405 (or 404/501, or returns index.html). That is not a data-loss problem – Cloud Firestore is
 * the real database – so we detect it once, remember it for the session, and stop calling it.
 */
const BACKUP_PATH = '/api/sync/cloud-backup';
const BACKUP_FLAG_KEY = 'anupom_server_backup_unavailable';
let serverBackupUnavailable = (() => {
  try { return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(BACKUP_FLAG_KEY) === '1'; } catch { return false; }
})();

export function isServerBackupAvailable(): boolean {
  return !serverBackupUnavailable;
}

function markServerBackupUnavailable(): void {
  serverBackupUnavailable = true;
  try { sessionStorage.setItem(BACKUP_FLAG_KEY, '1'); } catch { /* ignore */ }
}

function isBackupRequest(rawUrl: string): boolean {
  return rawUrl === BACKUP_PATH || rawUrl.startsWith(`${BACKUP_PATH}?`) || rawUrl.endsWith(BACKUP_PATH);
}

function skippedBackupResponse(method: string): Response {
  const headers = { 'Content-Type': 'application/json' };
  if (method === 'GET' || method === 'HEAD') {
    // callers already treat 404 as "no server backup stored" and fall back to Cloud Firestore
    return new Response(JSON.stringify({ status: 'not_found', message: 'Server backup is not available on this hosting' }), { status: 404, headers });
  }
  // writes: report success-with-skip so nothing shows a false "failed" banner
  return new Response(JSON.stringify({ status: 'skipped', message: 'Server backup is not available on this hosting' }), { status: 200, headers });
}

async function authorizedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const baseFetch = nativeFetch || fetch;
  try {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const isSameOriginApi =
      rawUrl.startsWith('/api/') ||
      (origin !== '' && rawUrl.startsWith(`${origin}/api/`));

    if (isSameOriginApi) {
      const existingHeaders = new Headers(
        init?.headers || (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined)
      );
      if (!existingHeaders.has('Authorization')) {
        const user = auth.currentUser;
        if (user) {
          try {
            const token = await user.getIdToken();
            if (token && token.split('.').length === 3) {
              existingHeaders.set('Authorization', `Bearer ${token}`);
              return baseFetch(input, { ...init, headers: existingHeaders });
            }
          } catch {
            // Fall back to server session token if available
          }
        }
        if (inMemoryServerSessionToken) {
          existingHeaders.set('Authorization', `Bearer ${inMemoryServerSessionToken}`);
          return baseFetch(input, { ...init, headers: existingHeaders });
        }
      }
    }
  } catch {
    // Never break fetch on interceptor errors
  }

  return baseFetch(input, init);
}

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  let rawUrl = '';
  try {
    rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : (input as Request).url;
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    if (origin && rawUrl.startsWith(origin)) rawUrl = rawUrl.slice(origin.length);
  } catch { rawUrl = ''; }

  const method = String(init?.method || (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')).toUpperCase();

  if (
    rawUrl.startsWith('/api/') &&
    !isBackupRequest(rawUrl) &&
    typeof navigator !== 'undefined' &&
    navigator.onLine === false &&
    (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') &&
    typeof init?.body === 'string'
  ) {
    const reqHeaders = new Headers(init?.headers);
    const idempotencyKey = reqHeaders.get('X-Idempotency-Key') || createIdempotencyKey('api');
    const result = await enqueueOfflineAction({
      idempotencyKey,
      endpoint: rawUrl,
      method,
      payload: init.body,
      label: rawUrl,
    });
    if (result.queued) {
      return new Response(
        JSON.stringify({ status: 'queued_offline', queued: true, idempotencyKey: result.idempotencyKey }),
        { status: 202, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  if (!rawUrl || !isBackupRequest(rawUrl)) {
    return authorizedFetch(input, init);
  }

  if (serverBackupUnavailable) return skippedBackupResponse(method);

  const res = await authorizedFetch(input, init);
  try {
    const type = (res.headers.get('content-type') || '').toLowerCase();
    const noServer = res.status === 405 || res.status === 501 || (res.ok && type.includes('text/html'));
    if (noServer) {
      markServerBackupUnavailable();
      console.info('[Persistence] Server backup endpoint not available on this hosting – using Cloud Firestore only.');
      return skippedBackupResponse(method);
    }
  } catch { /* fall through to the real response */ }
  return res;
}

export function initApiAuthFetch(): void {
  if (initialized || typeof window === 'undefined' || !nativeFetch) return;
  initialized = true;

  try {
    const ownDesc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (ownDesc && ownDesc.configurable === false) {
      return;
    }
    // Use Object.defineProperty instead of `window.fetch = ...` because browsers with
    // getter-only fetch descriptors (e.g. Firefox / strict WebViews) throw TypeError on assignment.
    Object.defineProperty(window, 'fetch', {
      value: apiFetch,
      configurable: true,
      writable: true,
      enumerable: ownDesc ? ownDesc.enumerable : true,
    });
  } catch {
    // Do not crash application boot if the runtime locks window.fetch
  }
}

export async function readJsonResponseSafe<T = any>(
  res: Response,
  endpointLabel: string
): Promise<{ data: T | null; errorMessage: string | null; isStaticHost?: boolean }> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  let rawText = '';
  try {
    rawText = await res.text();
  } catch (err: any) {
    return {
      data: null,
      errorMessage: `Unable to read response from ${endpointLabel} (HTTP ${res.status}): ${err?.message || 'Read failed'}.`,
    };
  }

  const trimmed = rawText.trim();
  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html');

  if (res.status === 405 || res.status === 501 || (res.ok && looksLikeHtml)) {
    return {
      data: null,
      isStaticHost: true,
      errorMessage: `${endpointLabel} returned HTTP ${res.status}${looksLikeHtml ? ' (HTML page instead of JSON)' : ' with an empty response'}. This URL is serving static frontend files without the Node/Express email backend. Open or publish the full-stack app (running node dist/server.cjs) to send SMTP emails.`,
    };
  }

  if (!trimmed) {
    return {
      data: null,
      errorMessage: `Server returned an empty response for ${endpointLabel} (HTTP ${res.status} ${res.statusText || ''}). Verify that the Express backend is running and republished, then try again.`.replace(/\s+\)/g, ')'),
    };
  }

  if (looksLikeHtml) {
    return {
      data: null,
      errorMessage: `${endpointLabel} returned an HTML error page instead of JSON (HTTP ${res.status}). Check that the backend server is up to date and republished.`,
    };
  }

  try {
    return { data: JSON.parse(trimmed) as T, errorMessage: null };
  } catch {
    return {
      data: null,
      errorMessage: `${endpointLabel} returned invalid JSON (HTTP ${res.status}): ${trimmed.slice(0, 160)}`,
    };
  }
}

