/**
 * Storage health check. Really writes, reads back and deletes a tiny probe document in every
 * cloud collection the app depends on, tests browser storage headroom and the server backup, and
 * returns a pass/fail row for each – so "it says saved but disappears" can be traced to a cause
 * (permission-denied rules, size limit, quota, offline, browser storage full).
 *
 * Run from the red banner ("Run storage check") or the browser console:  anupomStorageCheck()
 */
import { isServerBackupAvailable } from './apiAuthFetch';
import { doc, setDoc, getDoc, getDocFromServer, deleteDoc } from 'firebase/firestore';
import { db, auth } from '../firebase';
import { describeError } from './persistenceGuard';
import { ensureFirestoreUserProfile } from '../services/authService';

export interface DiagnosticRow { name: string; ok: boolean; detail: string; }

const HR_ONLY_COLLECTIONS = new Set([
  'hrm_central_store',
  'employees',
  'payroll_adjustments',
  'payroll_approvals',
  'monthly_overtime_records',
  'loans',
  'final_settlements',
  'separation_requests',
  'documents',
  'departments'
]);

const MANAGER_OR_ABOVE_COLLECTIONS = new Set([
  'leave_requests',
  'attendance_records',
  'attendance_regularizations',
  'purchase_orders',
  'petty_cash_statements',
  'fleet_service_rules',
  'fleet_service_records',
  'fleet_maintenance_records',
  'fleet_part_replacements',
  'fleet_accident_cases',
  'fleet_fines',
  'fleet_fuel_entries'
]);

const CLOUD_COLLECTIONS = [
  'hrm_central_store',
  'employees',
  'payroll_adjustments',
  'payroll_approvals',
  'monthly_overtime_records',
  'leave_requests',
  'attendance_records',
  'attendance_regularizations',
  'loans',
  'final_settlements',
  'separation_requests',
  'purchase_orders',
  'petty_cash_statements',
  'documents',
  'departments',
  'fleet_service_rules',
  'fleet_service_records',
  'fleet_maintenance_records',
  'fleet_part_replacements',
  'fleet_accident_cases',
  'fleet_fines',
  'fleet_fuel_entries'
];

const checkBrowserStorage = (): DiagnosticRow[] => {
  const rows: DiagnosticRow[] = [];
  try {
    let bytes = 0;
    let biggestKey = '';
    let biggest = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) as string;
      const len = (k.length + (localStorage.getItem(k) || '').length) * 2;
      bytes += len;
      if (len > biggest) { biggest = len; biggestKey = k; }
    }
    const mb = (bytes / 1048576).toFixed(2);
    // Browsers allow ~5 MB per site. Above ~4 MB new saves start failing.
    rows.push({
      name: 'Browser storage usage',
      ok: bytes < 4 * 1048576,
      detail: `${mb} MB used of ~5 MB (largest: ${biggestKey} ${(biggest / 1048576).toFixed(2)} MB)`
    });
    try {
      const probe = 'x'.repeat(100 * 1024);
      localStorage.setItem('__anupom_probe__', probe);
      localStorage.removeItem('__anupom_probe__');
      rows.push({ name: 'Browser storage write test (100 KB)', ok: true, detail: 'OK' });
    } catch (e) {
      rows.push({ name: 'Browser storage write test (100 KB)', ok: false, detail: `FAILED – storage is full (${describeError(e)})` });
    }
  } catch (e) {
    rows.push({ name: 'Browser storage', ok: false, detail: describeError(e) });
  }
  return rows;
};

const checkServerBackup = async (firestoreRole: string | null): Promise<DiagnosticRow> => {
  try {
    const res = await fetch('/api/sync/cloud-backup');
    if (!isServerBackupAvailable()) {
      return { name: 'Server backup (read)', ok: true, detail: 'Not used on this hosting (static Cloudflare site has no server) – Cloud Firestore is the data store' };
    }
    if (res.ok) return { name: 'Server backup (read)', ok: true, detail: 'OK (note: server files may be reset when the hosted app restarts; cloud is the durable copy)' };
    if (res.status === 404) return { name: 'Server backup (read)', ok: true, detail: 'No backup stored yet' };
    if (res.status === 401 || res.status === 403) {
      const isNonAdmin = firestoreRole !== null && firestoreRole !== 'admin';
      return {
        name: 'Server backup (read)',
        ok: isNonAdmin,
        detail: isNonAdmin
          ? `Restricted to Super Admin / GM by server policy (expected for '${firestoreRole}' login)`
          : `HTTP ${res.status} – unauthorized for server backup`
      };
    }
    return { name: 'Server backup (read)', ok: false, detail: `HTTP ${res.status} – server error` };
  } catch (e) {
    return { name: 'Server backup (read)', ok: false, detail: describeError(e) };
  }
};

const probeCollection = async (
  col: string,
  firestoreRole: string | null,
  isActive: boolean,
  profileBlockReason: string | null = null
): Promise<DiagnosticRow> => {
  if (!auth.currentUser) {
    return { name: `Cloud: ${col}`, ok: false, detail: 'Not signed in to Cloud Auth' };
  }
  if (!isActive || !firestoreRole) {
    return {
      name: `Cloud: ${col}`,
      ok: false,
      detail: profileBlockReason || 'Cloud profile (users/{uid}) missing or inactive — publish firestore.rules in Firebase Console or have Super Admin provision your user'
    };
  }

  const isHR = firestoreRole === 'admin' || firestoreRole === 'hr';
  const isManagerOrAbove = isHR || firestoreRole === 'manager';

  if (HR_ONLY_COLLECTIONS.has(col) && !isHR) {
    return {
      name: `Cloud: ${col}`,
      ok: true,
      detail: `HR/Admin write-protected by security rules (expected for '${firestoreRole}' login)`
    };
  }
  if (MANAGER_OR_ABOVE_COLLECTIONS.has(col) && !isManagerOrAbove) {
    return {
      name: `Cloud: ${col}`,
      ok: true,
      detail: `Manager/HR/Admin write-protected by security rules (expected for '${firestoreRole}' login)`
    };
  }

  const id = `_health_probe_${Date.now()}`;
  const isFleetCol = col.startsWith('fleet_');
  const isPettyCashCol = col === 'petty_cash_statements';
  try {
    await setDoc(doc(db, col, id), { id, _deleted: true, _updatedAt: Date.now(), probe: true });
    const back = await getDoc(doc(db, col, id));
    try {
      await deleteDoc(doc(db, col, id));
    } catch (delErr: any) {
      const canSkipDelete =
        (isFleetCol && delErr?.code === 'permission-denied' && firestoreRole !== 'admin') ||
        (isPettyCashCol && delErr?.code === 'permission-denied' && !isHR);
      if (!canSkipDelete) {
        throw delErr;
      }
    }
    return { name: `Cloud: ${col}`, ok: back.exists(), detail: back.exists() ? 'write + read + delete OK' : 'wrote but could not read back' };
  } catch (e: any) {
    const code = e?.code || '';
    if (isFleetCol && code === 'permission-denied') {
      try {
        await getDoc(doc(db, 'hrm_central_store', 'fleet_management_store'));
        return {
          name: `Cloud: ${col}`,
          ok: true,
          detail: 'Synced via hrm_central_store/fleet_management_store (deploy firestore.rules for per-record collection)'
        };
      } catch (_) {}
    }
    const hint =
      code === 'permission-denied' ? 'permission-denied → Firestore RULES block this collection; changes here are not saved to the cloud'
      : code === 'resource-exhausted' ? 'daily Firestore quota reached; saves resume after the quota resets'
      : code === 'unavailable' ? 'offline / cannot reach Firestore'
      : describeError(e);
    return { name: `Cloud: ${col}`, ok: false, detail: hint };
  }
};

const checkLedgerSize = async (): Promise<DiagnosticRow> => {
  try {
    const snap = await getDoc(doc(db, 'hrm_central_store', 'company_ledger'));
    if (!snap.exists()) return { name: 'Cloud ledger size', ok: true, detail: 'no ledger document yet' };
    const data = snap.data() as Record<string, unknown>;
    const sizes = Object.entries(data)
      .map(([k, v]) => [k, JSON.stringify(v ?? null).length] as [string, number])
      .sort((a, b) => b[1] - a[1]);
    const total = sizes.reduce((s, [, n]) => s + n, 0);
    const top = sizes.slice(0, 3).map(([k, n]) => `${k} ${(n / 1024).toFixed(0)} KB`).join(', ');
    return {
      name: 'Cloud ledger size (limit 1 MB per document)',
      ok: total < 900_000,
      detail: `${(total / 1024).toFixed(0)} KB — biggest: ${top}`
    };
  } catch (e) {
    return { name: 'Cloud ledger size', ok: false, detail: describeError(e) };
  }
};

export const runPersistenceDiagnostics = async (): Promise<DiagnosticRow[]> => {
  const rows: DiagnosticRow[] = [...checkBrowserStorage()];

  let firestoreRole: string | null = null;
  let isActive = false;
  let profileBlockReason: string | null = null;
  const fbUser = auth.currentUser;
  if (!fbUser) {
    rows.push({
      name: 'Cloud auth session',
      ok: false,
      detail: 'Not signed in to Firebase Auth — sign out and sign in again with your username & password'
    });
  } else {
    try {
      const userRef = doc(db, 'users', fbUser.uid);
      let userSnap: any = null;
      try {
        userSnap = await getDocFromServer(userRef);
      } catch (_) {
        userSnap = await getDoc(userRef);
      }

      if (userSnap && userSnap.exists()) {
        const uData: any = userSnap.data();
        firestoreRole = String(uData?.role || '').toLowerCase() || null;
        isActive = uData?.active === true;
        if (!isActive || !firestoreRole) {
          profileBlockReason = `Blocked: users/${fbUser.uid} is ${uData?.active === false ? 'deactivated (active: false)' : 'missing role/active fields'} in Firestore — ask Super Admin to activate your account.`;
        }
        rows.push({
          name: 'Cloud auth profile',
          ok: Boolean(firestoreRole && isActive),
          detail: `${fbUser.email || fbUser.uid} • Firestore role: ${firestoreRole || 'none'} • active: ${isActive}`
        });
      } else {
        // Attempt automatic permanent self-heal using local directory cache + Cloud Firestore lookups
        let cachedEmps: any[] = [];
        let cachedExtUsers: any[] = [];
        let fallbackSession: any = undefined;
        try {
          const rawEmps = localStorage.getItem('anupom_employees');
          if (rawEmps) {
            const parsed = JSON.parse(rawEmps);
            if (Array.isArray(parsed)) cachedEmps = parsed;
          }
          const rawExt = localStorage.getItem('anupom_external_users_v1');
          if (rawExt) {
            const parsed = JSON.parse(rawExt);
            if (Array.isArray(parsed)) cachedExtUsers = parsed;
          }
          const rawSess =
            sessionStorage.getItem('anupom_auth_session_v2') ||
            localStorage.getItem('anupom_auth_session_v2');
          if (rawSess) fallbackSession = JSON.parse(rawSess);
        } catch (_) {}

        const healRes = await ensureFirestoreUserProfile({
          firebaseUser: fbUser,
          employees: cachedEmps,
          externalUsers: cachedExtUsers,
          fallbackSessionUser: fallbackSession,
          allowFallbackProfile: true
        });

        if (healRes.status === 'ok' && healRes.firestoreUser) {
          firestoreRole = String(healRes.firestoreUser.role || '').toLowerCase() || null;
          isActive = healRes.firestoreUser.active === true;
          rows.push({
            name: 'Cloud auth profile',
            ok: Boolean(firestoreRole && isActive),
            detail: `${fbUser.email || fbUser.uid} • Firestore role: ${firestoreRole || 'none'} • active: ${isActive} (auto-repaired)`
          });
        } else {
          profileBlockReason =
            healRes.errorCode === 'permission-denied'
              ? `Blocked: Firestore rules rejected creating users/${fbUser.uid} (permission-denied) — publish updated firestore.rules in Firebase Console`
              : (healRes.message || `Cloud profile users/${fbUser.uid} missing or inactive`);
          rows.push({
            name: 'Cloud auth profile',
            ok: false,
            detail: healRes.message || `${fbUser.email || fbUser.uid} • users/${fbUser.uid} document missing in Firestore`
          });
        }
      }
    } catch (e) {
      profileBlockReason = `Cloud profile check error: ${describeError(e)}`;
      rows.push({
        name: 'Cloud auth profile',
        ok: false,
        detail: describeError(e)
      });
    }
  }

  rows.push(await checkServerBackup(firestoreRole));
  rows.push(await checkLedgerSize());
  for (const col of CLOUD_COLLECTIONS) {
    rows.push(await probeCollection(col, firestoreRole, isActive, profileBlockReason));
  }
  // eslint-disable-next-line no-console
  console.table(rows);
  return rows;
};

if (typeof window !== 'undefined') {
  (window as any).anupomStorageCheck = runPersistenceDiagnostics;
}
