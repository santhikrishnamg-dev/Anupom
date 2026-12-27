/**
 * Live cloud mirror for module data stored in browser localStorage:
 *   - CTC report matrix / master overhead matrix / draft CTC positions, matrices & project names
 *   - Contract renewal statuses
 *   - Payslip e-mail schedule and send log
 *   - Custom Procurement vendor categories
 * (SMTP credentials are synced separately in the HR-only `finance/smtp_config` document.)
 *
 * Uses live `onSnapshot` on the Firestore `local_mirror` collection so changes appear across
 * devices automatically and never rely solely on browser storage.
 */
import { doc, setDoc, collection, getDocs } from 'firebase/firestore';
import { onAuthStateChanged } from 'firebase/auth';
import {
  db,
  auth,
  isFirestoreQuotaExhausted,
  getFirestoreQuotaRemainingMs,
  handleFirestoreError,
  OperationType
} from '../firebase';
import { reportPersistenceIssue, clearPersistenceIssue, describeError } from './persistenceGuard';

const COLLECTION = 'local_mirror';
const TS_PREFIX = '__mirror_ts:';
const DEBOUNCE_MS = 1200;
const MAX_BYTES = 900_000; // Firestore document limit is 1 MiB

const EXACT_KEYS = new Set<string>([
  'anupom_hrms_ctc_matrix_v2',
  'anupom_ctc_master_overhead_matrix_v2',
  'anupom_draft_ctc_intl_v2',
  'anupom_draft_ctc_local_v2',
  'anupom_contract_renewals',
  'ATC_MONTHLY_PAYSLIP_SCHEDULE',
  'ATC_PAYSLIP_EMAIL_LOGS',
  'anupom_custom_vendor_categories_v1'
]);
const PREFIXES = ['anupom_draft_matrix_', 'anupom_draft_project_name_'];

export const isMirroredStorageKey = (key: string): boolean =>
  EXACT_KEYS.has(key) || PREFIXES.some((p) => key.startsWith(p));

const docId = (key: string) => key.replace(/\//g, '_');

let started = false;
let signedIn = false;
let mirrorRoleAuthorized = false;
let mirrorUsageActive = false;
let mirrorAllowed = false;
let mirrorPulledForUid: string | null = null;
let pullInFlight: Promise<void> | null = null;
const timers = new Map<string, ReturnType<typeof setTimeout>>();
const retryCounts = new Map<string, number>();
const pendingWhileChecking = new Set<string>();
const hydratedCloudKeys = new Set<string>();
let rawSet: (k: string, v: string) => void = () => {};
let rawRemove: (k: string) => void = () => {};

export const setBrowserMirrorHREnabled = (authorized: boolean): void => {
  mirrorRoleAuthorized = Boolean(authorized);
  if (!started) return;
  if (mirrorRoleAuthorized && signedIn) {
    mirrorAllowed = true;
    if (mirrorUsageActive) void pullMirrorOnce();
  } else {
    mirrorAllowed = false;
    mirrorPulledForUid = null;
    clearAllMirrorTimersAndIssues();
  }
};

export const setBrowserMirrorUsageActive = (active: boolean): void => {
  mirrorUsageActive = Boolean(active);
  if (!started) return;
  if (mirrorUsageActive && mirrorRoleAuthorized && signedIn) {
    mirrorAllowed = true;
    void pullMirrorOnce();
  }
};

export const hasCloudMirrorHydratedKey = (key: string): boolean => hydratedCloudKeys.has(key);

const isPermissionDenied = (err: unknown): boolean => {
  const e = err as any;
  const code = String(e?.code || '').toLowerCase();
  const msg = String(e?.message || '').toLowerCase();
  return (
    code === 'permission-denied' ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions')
  );
};

const clearAllMirrorTimersAndIssues = () => {
  pullInFlight = null;
  timers.forEach((t) => clearTimeout(t));
  timers.clear();
  retryCounts.clear();
  pendingWhileChecking.clear();
  clearPersistenceIssue('cloud:mirror:pull');
  EXACT_KEYS.forEach((k) => clearPersistenceIssue(`cloud:mirror:${k}`));
  clearPersistenceIssue('cloud:mirror:anupom_external_users_v1');
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && isMirroredStorageKey(k)) clearPersistenceIssue(`cloud:mirror:${k}`);
    }
  } catch (_) {}
};

const upload = async (key: string) => {
  if (!signedIn || !mirrorAllowed) return;
  if (isFirestoreQuotaExhausted()) {
    pendingWhileChecking.add(key);
    return;
  }
  const value = localStorage.getItem(key);
  const ts = Number(localStorage.getItem(TS_PREFIX + key)) || Date.now();
  if (value !== null && value.length * 2 > MAX_BYTES) {
    reportPersistenceIssue(
      `cloud:mirror:${key}`,
      'cloud',
      `"${key}" is too large to back up to the cloud (${Math.round(value.length / 1024)} KB).`
    );
    return;
  }
  try {
    await setDoc(doc(db, COLLECTION, docId(key)), {
      id: docId(key),
      key,
      value: value === null ? '' : value,
      _deleted: value === null,
      updatedAtMs: ts
    });
    retryCounts.delete(key);
    clearPersistenceIssue(`cloud:mirror:${key}`);
  } catch (e) {
    if (isPermissionDenied(e)) {
      mirrorAllowed = false;
      signedIn = false;
      clearAllMirrorTimersAndIssues();
      return;
    }
    handleFirestoreError(e, OperationType.WRITE, `${COLLECTION}/${docId(key)}`);
    if (isFirestoreQuotaExhausted()) {
      clearPersistenceIssue(`cloud:mirror:${key}`);
      pendingWhileChecking.add(key);
      return;
    }
    reportPersistenceIssue(
      `cloud:mirror:${key}`,
      'cloud',
      `"${key}" was NOT backed up to the cloud (${describeError(e)}).`
    );
    const attempt = (retryCounts.get(key) || 0) + 1;
    if (attempt <= 5) {
      retryCounts.set(key, attempt);
      const backoff = Math.min(10 * 60_000, 30_000 * 2 ** (attempt - 1));
      schedule(key, backoff);
    }
  }
};

const schedule = (key: string, delayMs = DEBOUNCE_MS) => {
  if (signedIn && (!mirrorAllowed || isFirestoreQuotaExhausted())) {
    pendingWhileChecking.add(key);
    return;
  }
  const t = timers.get(key);
  if (t) clearTimeout(t);
  timers.set(
    key,
    setTimeout(() => {
      timers.delete(key);
      upload(key);
    }, delayMs)
  );
};

const pullMirrorOnce = async (): Promise<void> => {
  const uid = auth.currentUser?.uid || '';
  if (!signedIn || !mirrorRoleAuthorized || !uid || isFirestoreQuotaExhausted()) return;
  if (mirrorPulledForUid === uid) return;
  if (pullInFlight) return pullInFlight;

  pullInFlight = (async () => {
    try {
      const snap = await getDocs(collection(db, COLLECTION));
      if (!signedIn || !mirrorRoleAuthorized) return;
      mirrorAllowed = true;
      mirrorPulledForUid = uid;
      const cloudKeys = new Set<string>();
      const changedKeys: string[] = [];

      snap.forEach((d) => {
        const data: any = d.data();
        const key = String(data?.key || '');
        if (!key || !isMirroredStorageKey(key)) return;
        cloudKeys.add(key);

        if (data?._deleted === true) {
          const localVal = localStorage.getItem(key);
          const localTs = Number(localStorage.getItem(TS_PREFIX + key)) || 0;
          const cloudTs = Number(data.updatedAtMs) || 0;
          if (localVal !== null && cloudTs > localTs) {
            rawRemove(key);
            rawSet(TS_PREFIX + key, String(cloudTs || Date.now()));
            hydratedCloudKeys.add(key);
            changedKeys.push(key);
          }
          return;
        }

        if (typeof data?.value !== 'string') return;
        const localVal = localStorage.getItem(key);
        const localTs = Number(localStorage.getItem(TS_PREFIX + key)) || 0;
        const cloudTs = Number(data.updatedAtMs) || 0;
        if (localVal === null || (cloudTs > localTs && localVal !== data.value)) {
          rawSet(key, data.value);
          rawSet(TS_PREFIX + key, String(cloudTs || Date.now()));
          hydratedCloudKeys.add(key);
          changedKeys.push(key);
        }
      });

      const toUpload = new Set<string>(pendingWhileChecking);
      pendingWhileChecking.clear();
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) as string;
        if (isMirroredStorageKey(k) && !cloudKeys.has(k)) toUpload.add(k);
      }
      toUpload.forEach((k) => {
        if (!localStorage.getItem(TS_PREFIX + k)) rawSet(TS_PREFIX + k, String(Date.now()));
        schedule(k);
      });

      clearPersistenceIssue('cloud:mirror:pull');
      clearPersistenceIssue('cloud:mirror:anupom_external_users_v1');

      if (changedKeys.length > 0) {
        window.dispatchEvent(
          new CustomEvent('anupom:mirror-hydrated', {
            detail: { restored: changedKeys.length, keys: changedKeys }
          })
        );
      }
    } catch (e: any) {
      if (isPermissionDenied(e)) {
        mirrorAllowed = false;
        signedIn = false;
        clearAllMirrorTimersAndIssues();
        return;
      }
      handleFirestoreError(e, OperationType.LIST, COLLECTION);
      if (isFirestoreQuotaExhausted()) {
        clearPersistenceIssue('cloud:mirror:pull');
        return;
      }
      reportPersistenceIssue(
        'cloud:mirror:pull',
        'cloud',
        `Could not read the cloud backup of CTC / contract-renewal / payslip-schedule data (${describeError(e)}).`
      );
    } finally {
      pullInFlight = null;
    }
  })();

  return pullInFlight;
};

export const initBrowserDataCloudMirror = (): void => {
  if (started || typeof window === 'undefined') return;
  started = true;

  const proto = Storage.prototype;
  const originalGet = proto.getItem;
  const originalSet = proto.setItem;
  const originalRemove = proto.removeItem;
  rawSet = (k, v) => originalSet.call(window.localStorage, k, v);
  rawRemove = (k) => originalRemove.call(window.localStorage, k);

  proto.setItem = function (this: Storage, key: string, value: string) {
    let prevVal: string | null = null;
    const isMirrorTarget = this === window.localStorage && isMirroredStorageKey(key);
    if (isMirrorTarget) {
      try {
        prevVal = originalGet.call(this, key);
      } catch (_) {}
    }
    originalSet.call(this, key, value);
    try {
      if (isMirrorTarget && prevVal !== value) {
        originalSet.call(this, TS_PREFIX + key, String(Date.now()));
        hydratedCloudKeys.add(key);
        schedule(key);
      }
    } catch (_) {
      /* never break the caller's save */
    }
  };

  proto.removeItem = function (this: Storage, key: string) {
    let hadPrev = true;
    const isMirrorTarget = this === window.localStorage && isMirroredStorageKey(key);
    if (isMirrorTarget) {
      try {
        hadPrev = originalGet.call(this, key) !== null;
      } catch (_) {}
    }
    originalRemove.call(this, key);
    try {
      if (isMirrorTarget && hadPrev) {
        originalSet.call(this, TS_PREFIX + key, String(Date.now()));
        schedule(key);
      }
    } catch (_) {
      /* never break caller */
    }
  };

  const flushPendingAfterQuota = () => {
    if (!signedIn || !mirrorAllowed || isFirestoreQuotaExhausted()) return;
    const keys = Array.from(pendingWhileChecking);
    pendingWhileChecking.clear();
    keys.forEach((k, idx) => schedule(k, DEBOUNCE_MS + idx * 250 + Math.min(2000, getFirestoreQuotaRemainingMs())));
  };
  window.addEventListener('anupom:quota-reset', flushPendingAfterQuota);

  const flushAll = () => {
    if (document.visibilityState !== 'hidden' || !mirrorAllowed || isFirestoreQuotaExhausted()) return;
    timers.forEach((t, key) => {
      clearTimeout(t);
      timers.delete(key);
      upload(key);
    });
  };
  document.addEventListener('visibilitychange', flushAll);
  window.addEventListener('pagehide', flushAll);

  onAuthStateChanged(auth, (user) => {
    signedIn = !!user;
    if (user && mirrorRoleAuthorized) {
      mirrorAllowed = true;
      if (mirrorUsageActive) void pullMirrorOnce();
    } else {
      mirrorAllowed = false;
      mirrorPulledForUid = null;
      clearAllMirrorTimersAndIssues();
    }
  });
};
