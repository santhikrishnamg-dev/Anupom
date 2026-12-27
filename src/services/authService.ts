import { initializeApp, getApps } from 'firebase/app';
import { 
  getAuth, 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  updatePassword,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  User as FirebaseUser
} from 'firebase/auth';
import { 
  doc, 
  getDoc, 
  getDocFromCache,
  getDocFromServer,
  getDocs,
  collection,
  query,
  where,
  limit,
  setDoc, 
  updateDoc,
  initializeFirestore,
  getFirestore,
  Firestore
} from 'firebase/firestore';
import { db, auth, cleanForFirestore, isFirestoreQuotaExhausted, handleFirestoreError, OperationType } from '../firebase';
import firebaseConfig from '../../firebase-applet-config.json';
import { Employee, ExternalUser, UserRole } from '../types';
import {
  generateEmployeePassword,
  DEFAULT_EMPLOYEE_PASSWORD,
  isLegacyPass123,
  buildFirstName2026Password
} from '../utils/passwordUtils';
import { masterEmployees } from '../data/masterEmployees';

/**
 * Reads a Firestore document patiently. A fresh phone on 4G / a new network often needs more than
 * 2 seconds to open its first Firestore connection, and the old 2-second race made the login think
 * the profile "does not exist". This retries once straight from the server and tells the caller
 * whether the database was actually reached (reached=false means "unknown", NOT "missing").
 */
async function readDocPatiently(
  ref: any,
  perTryMs = 10000,
  tries = 2
): Promise<{ snap: any | null; reached: boolean; error?: any }> {
  if (isFirestoreQuotaExhausted()) {
    try {
      const cached = await getDocFromCache(ref);
      if (cached && cached.exists()) return { snap: cached, reached: false };
    } catch (_) {}
    return { snap: null, reached: false };
  }
  let lastError: any = null;
  for (let i = 0; i < tries; i++) {
    if (isFirestoreQuotaExhausted()) break;
    try {
      const snap = await Promise.race([
        i === 0 ? getDocFromServer(ref) : getDoc(ref),
        new Promise<null>(resolve => setTimeout(() => resolve(null), perTryMs))
      ]);
      if (snap) return { snap, reached: !(snap.metadata?.fromCache) };
    } catch (err: any) {
      lastError = err;
      handleFirestoreError(err, OperationType.GET, ref?.path || null);
      if (err?.code === 'permission-denied') return { snap: null, reached: true, error: err };
      if (isFirestoreQuotaExhausted()) break;
    }
    try {
      const cached = await getDocFromCache(ref);
      if (cached && cached.exists()) return { snap: cached, reached: false };
    } catch (_) {}
  }
  return { snap: null, reached: false, error: lastError };
}

async function writeDocWithRetry(
  ref: any,
  data: any,
  options: { merge?: boolean; timeoutMs?: number; retries?: number } = {}
): Promise<void> {
  if (isFirestoreQuotaExhausted()) {
    throw new Error('Firestore write quota paused temporarily.');
  }
  const { merge = false, timeoutMs = 25000, retries = 2 } = options;
  const cleaned = cleanForFirestore(data);
  let lastErr: any = null;

  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      await Promise.race([
        merge ? setDoc(ref, cleaned, { merge: true }) : setDoc(ref, cleaned),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(Object.assign(new Error('Cloud write timed out'), { code: 'deadline-exceeded' })), timeoutMs)
        )
      ]);
      return;
    } catch (err: any) {
      lastErr = err;
      const code = err?.code || '';
      // Do NOT queue duplicate setDoc mutations on local timeout (Firestore already persists & flushes the queued write)
      if (code === 'permission-denied' || code === 'invalid-argument' || code === 'resource-exhausted' || code === 'deadline-exceeded') {
        throw err;
      }
      if (attempt < retries - 1) {
        await new Promise(resolve => setTimeout(resolve, 600 * (attempt + 1)));
      }
    }
  }
  throw lastErr || new Error('Failed to persist Cloud Firestore document');
}

async function safeSetDoc(ref: any, data: any, op: OperationType = OperationType.WRITE, merge = false): Promise<boolean> {
  if (isFirestoreQuotaExhausted()) return false;
  try {
    await writeDocWithRetry(ref, data, { merge, timeoutMs: 10000, retries: 2 });
    return true;
  } catch (err: any) {
    handleFirestoreError(err, op, ref.path || null);
    return false;
  }
}

async function safeUpdateDoc(ref: any, data: any): Promise<boolean> {
  if (isFirestoreQuotaExhausted()) return false;
  try {
    await Promise.race([
      updateDoc(ref, cleanForFirestore(data)),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(Object.assign(new Error('Cloud update timed out'), { code: 'deadline-exceeded' })), 10000)
      )
    ]);
    return true;
  } catch (err: any) {
    handleFirestoreError(err, OperationType.UPDATE, ref.path || null);
    return false;
  }
}

export type FirestoreRole = 'admin' | 'hr' | 'manager' | 'employee';

export interface FirestoreUser {
  uid: string;
  email: string;
  role: FirestoreRole;
  departmentId: string;
  active: boolean;
  isExternalUser?: boolean;
  externalUserId?: string;
  employeeId?: string;
  empNo?: string;
  appRole?: UserRole;
  name?: string;
  username?: string;
  createdAt?: string;
  updatedAt?: string;
}

/**
 * Secondary Firebase Auth + Firestore instance used strictly by Administrators to provision
 * new employee / external accounts without mutating or terminating the current admin's session.
 */
const SECONDARY_AUTH_APP_NAME = 'SecondaryAdminAuthProvisioning';
let secondaryDbInstance: Firestore | null = null;

function getSecondaryApp() {
  const existingApp = getApps().find(app => app.name === SECONDARY_AUTH_APP_NAME);
  return existingApp || initializeApp(firebaseConfig, SECONDARY_AUTH_APP_NAME);
}

function getSecondaryAuth() {
  return getAuth(getSecondaryApp());
}

function getSecondaryFirestore(): Firestore {
  if (secondaryDbInstance) return secondaryDbInstance;
  const secondaryApp = getSecondaryApp();
  const customDbId = (firebaseConfig as any).firestoreDatabaseId && (firebaseConfig as any).firestoreDatabaseId !== '(default)'
    ? (firebaseConfig as any).firestoreDatabaseId
    : undefined;
  try {
    secondaryDbInstance = customDbId
      ? initializeFirestore(secondaryApp, { experimentalAutoDetectLongPolling: true }, customDbId)
      : initializeFirestore(secondaryApp, { experimentalAutoDetectLongPolling: true });
  } catch (_) {
    secondaryDbInstance = customDbId
      ? getFirestore(secondaryApp, customDbId)
      : getFirestore(secondaryApp);
  }
  return secondaryDbInstance;
}

/**
 * Maps Firestore user role to system UI UserRole
 */
export function mapFirestoreRoleToUserRole(role: string | undefined): UserRole {
  switch (role?.toLowerCase()) {
    case 'admin':
      return 'Super Admin';
    case 'hr':
      return 'HR Admin';
    case 'manager':
      return 'Department Manager';
    case 'employee':
    default:
      return 'Employee';
  }
}

/**
 * Maps system UI UserRole to Firestore user role (admin | hr | manager | employee)
 */
export function mapUserRoleToFirestoreRole(role: UserRole | string | undefined): FirestoreRole {
  switch (role) {
    case 'Super Admin':
    case 'General Manager':
      return 'admin';
    case 'Admin':
    case 'HR Admin':
    case 'Finance/Payroll Officer':
    case 'Accounts':
      return 'hr';
    case 'Department Manager':
    case 'HOD':
    case 'Project Manager':
    case 'Project Engineer':
    case 'Site In-Charge':
    case 'Site Coordinator / Site Engineer':
      return 'manager';
    case 'Department User':
    case 'Employee':
    default:
      return 'employee';
  }
}

/**
 * Resolves input identifier (Emp No, Username, QID, or Email) to a valid Firebase email format.
 * IMPORTANT: This only maps identifiers → email. It does NOT grant any privileges.
 * Hardcoded personal Gmail and magic admin aliases have been removed.
 */
export function resolveUserEmail(identifier: string, employees: Employee[]): string {
  let clean = identifier.trim().toLowerCase();
  if (clean.startsWith('@')) {
    clean = clean.slice(1);
  }
  if (clean.includes('@') && clean.includes('.')) {
    return clean;
  }

  // Lookup in existing employee records
  const emp = employees.find(e => {
    const u = (e.username || '').toLowerCase().trim();
    const uNoAt = u.startsWith('@') ? u.slice(1) : u;
    return (
      (u && (u === clean || uNoAt === clean)) ||
      (e.empNo && e.empNo.toLowerCase().trim() === clean) ||
      (e.id && e.id.toLowerCase().trim() === clean) ||
      (e.email && e.email.toLowerCase().trim() === clean) ||
      (e.qid && e.qid.toLowerCase().trim() === clean) ||
      (e.name && e.name.toLowerCase().trim() === clean)
    );
  });

  if (emp && emp.email && emp.email.includes('@')) {
    return emp.email.toLowerCase().trim();
  }

  // Corporate domain fallback for known employee numbers
  const safeIdentifier = clean.replace(/[^a-z0-9._-]/g, '');
  return `${safeIdentifier || 'user'}@anupomtrading.local`;
}


/**
 * Helper to check whether a role is standard User Employee
 * (whose login ID and password are issued from this app)
 * versus Super Admin and Managers (whose login must be from Cloud Firestore).
 */
export function isEmployeeOnlyRole(role?: UserRole | string | null): boolean {
  if (!role) return true;
  const r = String(role).trim().toLowerCase();
  return r === 'employee';
}

async function fetchEmployeeFromFirestore(
  firebaseUser: FirebaseUser,
  cleanIdentifier: string,
  firestoreUser?: FirestoreUser
): Promise<Employee | undefined> {
  if (isFirestoreQuotaExhausted()) return undefined;
  try {
    if (firestoreUser?.employeeId) {
      try {
        const directSnap = await Promise.race([
          getDoc(doc(db, 'employees', firestoreUser.employeeId)),
          new Promise<null>(resolve => setTimeout(() => resolve(null), 6000))
        ]);
        if (directSnap && typeof directSnap.exists === 'function' && directSnap.exists()) {
          return { id: directSnap.id, ...(directSnap.data() as any) } as Employee;
        }
      } catch (err: any) {
        if (err?.code === 'permission-denied') {
          handleFirestoreError(err, OperationType.GET, `employees/${firestoreUser.employeeId}`);
        }
      }
    }

    const fbEmail = (firebaseUser.email || '').toLowerCase().trim();
    const rawFbEmail = (firebaseUser.email || '').trim();
    const lookupFields: Array<{ field: string; val: string }> = [
      { field: 'firebaseUid', val: firebaseUser.uid }
    ];
    if (firestoreUser?.empNo) lookupFields.push({ field: 'empNo', val: firestoreUser.empNo });
    if (cleanIdentifier && !cleanIdentifier.includes('@')) {
      lookupFields.push({ field: 'username', val: cleanIdentifier });
      lookupFields.push({ field: 'empNo', val: cleanIdentifier.toUpperCase() });
      lookupFields.push({ field: 'empNo', val: cleanIdentifier });
    }
    if (fbEmail) {
      lookupFields.push({ field: 'email', val: fbEmail });
      if (rawFbEmail && rawFbEmail !== fbEmail) {
        lookupFields.push({ field: 'email', val: rawFbEmail });
      }
      if (fbEmail.endsWith('@anupomtrading.local')) {
        const localPart = fbEmail.split('@')[0];
        if (localPart) {
          lookupFields.push({ field: 'username', val: localPart });
          lookupFields.push({ field: 'empNo', val: localPart.toUpperCase() });
        }
      }
    }

    for (const { field, val } of lookupFields) {
      if (!val) continue;
      try {
        const snap = await Promise.race([
          getDocs(query(collection(db, 'employees'), where(field, '==', val), limit(1))),
          new Promise<null>(resolve => setTimeout(() => resolve(null), 5000))
        ]);
        if (snap && !snap.empty) {
          const d = snap.docs[0];
          return { id: d.id, ...(d.data() as any) } as Employee;
        }
      } catch (_) {
        // Ignore non-indexed or transient query failures
      }
    }

    // Targeted match helper for local/ledger fallback (avoids reading all employee docs from Firestore)
    const matchesUser = (e: Employee): boolean => {
      const eMail = (e.email || '').toLowerCase().trim();
      const eUser = (e.username || '').toLowerCase().trim().replace(/^@/, '');
      const eEmpNo = (e.empNo || '').toLowerCase().trim();
      const fbLocal = fbEmail.endsWith('@anupomtrading.local') ? fbEmail.split('@')[0] : '';
      return Boolean(
        ((e as any).firebaseUid && (e as any).firebaseUid === firebaseUser.uid) ||
        (fbEmail && eMail === fbEmail) ||
        (fbLocal && (eUser === fbLocal || eEmpNo === fbLocal)) ||
        (cleanIdentifier && (eMail === cleanIdentifier || eUser === cleanIdentifier || eEmpNo === cleanIdentifier))
      );
    };

    // Final fallback: check central company_ledger employees array
    try {
      const ledgerSnap = await Promise.race([
        getDoc(doc(db, 'hrm_central_store', 'company_ledger')),
        new Promise<null>(resolve => setTimeout(() => resolve(null), 6000))
      ]);
      if (ledgerSnap && typeof ledgerSnap.exists === 'function' && ledgerSnap.exists()) {
        const emps = (ledgerSnap.data() as any)?.employees;
        if (Array.isArray(emps)) {
          const found = emps.find(matchesUser);
          if (found) return found;
        }
      }
    } catch (_) {}
  } catch (_) {}
  return undefined;
}

async function fetchExternalUserFromFirestore(
  firebaseUser: FirebaseUser,
  cleanIdentifier: string,
  firestoreUser?: FirestoreUser,
  localExternalUsers: ExternalUser[] = []
): Promise<ExternalUser | undefined> {
  const fbEmail = (firebaseUser.email || '').toLowerCase().trim();
  const cleanId = cleanIdentifier.toLowerCase().trim().replace(/^@/, '');

  const matchFromList = (list: ExternalUser[]): ExternalUser | undefined =>
    list.find(u => {
      if (!u) return false;
      const uname = (u.username || '').toLowerCase().trim().replace(/^@/, '');
      const uAuth = (u.authEmail || '').toLowerCase().trim();
      const uMail = (u.email || '').toLowerCase().trim();
      const uCode = (u.userCode || '').toLowerCase().trim();
      return Boolean(
        (u.firebaseUid && u.firebaseUid === firebaseUser.uid) ||
        (firestoreUser?.externalUserId && u.id === firestoreUser.externalUserId) ||
        (fbEmail && (uAuth === fbEmail || uMail === fbEmail)) ||
        (uname && (uname === cleanId || `${uname}@anupomtrading.local` === fbEmail)) ||
        (uCode && uCode === cleanId)
      );
    });

  const localHit = matchFromList(localExternalUsers);
  if (localHit) return localHit;

  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem('anupom_external_users_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const storageHit = matchFromList(parsed);
          if (storageHit) return storageHit;
        }
      }
    } catch (_) {}
  }

  try {
    const extRead = await readDocPatiently(doc(db, 'app_settings', 'external_users'), 8000, 1);
    const extSnap = extRead.snap;
    if (extSnap && typeof extSnap.exists === 'function' && extSnap.exists()) {
      const data = extSnap.data() as any;
      const rawList = Array.isArray(data?.record?.users)
        ? data.record.users
        : Array.isArray(data?.users)
          ? data.users
          : Array.isArray(data?.value)
            ? data.value
            : [];
      const cloudHit = matchFromList(rawList as ExternalUser[]);
      if (cloudHit) return cloudHit;
    }
  } catch (_) {}

  // Also check company_ledger externalUsers array fallback
  try {
    const ledgerSnap = await Promise.race([
      getDoc(doc(db, 'hrm_central_store', 'company_ledger')),
      new Promise<null>(resolve => setTimeout(() => resolve(null), 6000))
    ]);
    if (ledgerSnap && typeof ledgerSnap.exists === 'function' && ledgerSnap.exists()) {
      const extList = (ledgerSnap.data() as any)?.externalUsers;
      if (Array.isArray(extList)) {
        const hit = matchFromList(extList as ExternalUser[]);
        if (hit) return hit;
      }
    }
  } catch (_) {}

  return undefined;
}

export async function hasSuperAdminClaim(firebaseUser?: FirebaseUser | null): Promise<boolean> {
  if (!firebaseUser) return false;
  try {
    const tokenResult = await firebaseUser.getIdTokenResult(true);
    return tokenResult?.claims?.superAdmin === true;
  } catch (_) {
    return false;
  }
}

/**
 * Ensures the currently authenticated Firebase user has an active `users/{uid}` document
 * in Cloud Firestore. Used both at sign-in AND automatically on session restore / page reload,
 * so Firestore security rules (`isActiveUser()`, `isHR()`, `isManagerOrAbove()`) always pass
 * reliably on static Cloudflare hosting as well as full-stack hosting.
 */
export async function ensureFirestoreUserProfile(params: {
  firebaseUser: FirebaseUser;
  employees?: Employee[];
  externalUsers?: ExternalUser[];
  matchedEmployee?: Employee;
  matchedExternalUser?: ExternalUser;
  identifier?: string;
  fallbackSessionUser?: {
    employeeId?: string;
    empNo?: string;
    name?: string;
    username?: string;
    email?: string;
    department?: string;
    departmentId?: string;
    role?: UserRole | string;
    isExternalUser?: boolean;
  };
  isSuperAdminClaim?: boolean;
  allowFallbackProfile?: boolean;
}): Promise<{
  status: 'ok' | 'inactive' | 'not_found' | 'error';
  firestoreUser?: FirestoreUser;
  matchedEmployee?: Employee;
  matchedExternalUser?: ExternalUser;
  isSuperAdminClaim?: boolean;
  repaired?: boolean;
  errorCode?: string;
  message?: string;
}> {
  const { firebaseUser } = params;
  if (!firebaseUser || !firebaseUser.uid) {
    return { status: 'error', message: 'Not signed in to Cloud Auth.' };
  }

  const fbEmail = (firebaseUser.email || '').toLowerCase().trim();
  const isDesignatedSuperAdmin =
    typeof params.isSuperAdminClaim === 'boolean'
      ? params.isSuperAdminClaim
      : await hasSuperAdminClaim(firebaseUser);
  const cleanId = (params.identifier || fbEmail || params.fallbackSessionUser?.username || '').toLowerCase().trim().replace(/^@/, '');
  const userDocRef = doc(db, 'users', firebaseUser.uid);

  const findLocalEmployee = (): Employee | undefined => {
    if (params.matchedEmployee) return params.matchedEmployee;
    const pool = [...(params.employees || []), ...masterEmployees];
    return pool.find(e => {
      if (!e) return false;
      const eMail = (e.email || '').toLowerCase().trim();
      const eUser = (e.username || '').toLowerCase().trim().replace(/^@/, '');
      const eEmpNo = (e.empNo || '').toLowerCase().trim();
      const fbLocal = fbEmail.endsWith('@anupomtrading.local') ? fbEmail.split('@')[0] : '';
      return Boolean(
        ((e as any).firebaseUid && (e as any).firebaseUid === firebaseUser.uid) ||
        (fbEmail && eMail === fbEmail) ||
        (fbLocal && (eUser === fbLocal || eEmpNo === fbLocal)) ||
        (cleanId && (eMail === cleanId || eUser === cleanId || eEmpNo === cleanId))
      );
    });
  };

  const VERIFIED_PROFILE_CACHE_KEY = `__fs_verified_profile:${firebaseUser.uid}`;
  if (params.allowFallbackProfile && typeof window !== 'undefined') {
    try {
      const cachedRaw = sessionStorage.getItem(VERIFIED_PROFILE_CACHE_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        const age = Date.now() - Number(cached?.cachedAt || 0);
        const hasDesignatedAdminMismatch =
          isDesignatedSuperAdmin &&
          (cached?.firestoreUser?.role !== 'admin' || cached?.firestoreUser?.appRole !== 'Super Admin');
        if (
          !hasDesignatedAdminMismatch &&
          cached?.uid === firebaseUser.uid &&
          cached?.firestoreUser?.active === true &&
          cached?.firestoreUser?.role &&
          Number.isFinite(age) &&
          age >= 0 &&
          age < 6 * 60 * 60 * 1000
        ) {
        return {
          status: 'ok',
          firestoreUser: cached.firestoreUser as FirestoreUser,
          isSuperAdminClaim: isDesignatedSuperAdmin
        };
      }
    }
  } catch (_) {}
}

let existingUser: FirestoreUser | undefined;
let cloudReached = false;

try {
  const userRead = await readDocPatiently(userDocRef, 10000, 2);
  cloudReached = userRead.reached;
  const userSnap = userRead.snap;
  if (userSnap && typeof userSnap.exists === 'function' && userSnap.exists()) {
    existingUser = { uid: userSnap.id, ...userSnap.data() } as FirestoreUser;
    // Only force an extra getDocFromServer when an uncached fresh sign-in needs live server confirmation
    if (userSnap.metadata?.fromCache && (!params.allowFallbackProfile || !existingUser.active || !existingUser.role)) {
      try {
        const srv = await Promise.race([
          getDocFromServer(userDocRef),
          new Promise<null>(resolve => setTimeout(() => resolve(null), 6000))
        ]);
        if (srv) {
          cloudReached = true;
          if (!srv.exists()) {
            existingUser = undefined;
          } else {
            existingUser = { uid: srv.id, ...srv.data() } as FirestoreUser;
          }
        }
      } catch (_) {}
    }
  }
} catch (_) {}

if (existingUser) {
  if (isDesignatedSuperAdmin) {
    if (existingUser.active === true && existingUser.role === 'admin' && existingUser.appRole === 'Super Admin') {
      try {
        sessionStorage.setItem(
          VERIFIED_PROFILE_CACHE_KEY,
          JSON.stringify({ uid: firebaseUser.uid, cachedAt: Date.now(), firestoreUser: existingUser })
        );
      } catch (_) {}
      return {
        status: 'ok',
        firestoreUser: existingUser,
        isSuperAdminClaim: true
      };
    }
    const upgradedUser: FirestoreUser = {
      ...existingUser,
      uid: firebaseUser.uid,
      email: fbEmail || existingUser.email,
      role: 'admin',
      appRole: 'Super Admin',
      active: true,
      updatedAt: new Date().toISOString()
    };
    try {
      await writeDocWithRetry(userDocRef, upgradedUser, { merge: true, timeoutMs: 25000, retries: 2 });
      try {
        sessionStorage.setItem(
          VERIFIED_PROFILE_CACHE_KEY,
          JSON.stringify({ uid: firebaseUser.uid, cachedAt: Date.now(), firestoreUser: upgradedUser })
        );
      } catch (_) {}
      return {
        status: 'ok',
        firestoreUser: upgradedUser,
        isSuperAdminClaim: true,
        repaired: true
      };
    } catch (_) {
      return {
        status: 'ok',
        firestoreUser: upgradedUser,
        isSuperAdminClaim: true
      };
    }
  }
  if (existingUser.active === false) {
    try { sessionStorage.removeItem(VERIFIED_PROFILE_CACHE_KEY); } catch (_) {}
    return {
      status: 'inactive',
      firestoreUser: existingUser,
      isSuperAdminClaim: false,
      message: 'Your account has been deactivated or suspended in Cloud Firestore.'
    };
  }
  if (existingUser.active === true && existingUser.role) {
    try {
      sessionStorage.setItem(
        VERIFIED_PROFILE_CACHE_KEY,
        JSON.stringify({ uid: firebaseUser.uid, cachedAt: Date.now(), firestoreUser: existingUser })
      );
    } catch (_) {}
    return {
      status: 'ok',
      firestoreUser: existingUser,
      isSuperAdminClaim: false
    };
  }
  // Incomplete legacy users/{uid} document (missing active: true or role) -> attempt repair
  existingUser = undefined;
}

  // If Cloud Firestore could not be reached to confirm whether users/{uid} exists, do not overwrite it blindly
  if (!cloudReached && params.allowFallbackProfile) {
    return {
      status: 'error',
      errorCode: 'unavailable',
      message: 'Cloud database connection is still initializing. Retrying profile check…'
    };
  }

  // Document does NOT exist in Cloud Firestore — resolve identity and create users/{uid} reliably
  let resolvedExt = params.matchedExternalUser ||
    (await fetchExternalUserFromFirestore(firebaseUser, cleanId, undefined, params.externalUsers || []));
  let resolvedEmp = resolvedExt ? undefined : findLocalEmployee();

  if (!resolvedEmp && !resolvedExt) {
    resolvedEmp = await fetchEmployeeFromFirestore(firebaseUser, cleanId, undefined);
  }

  if (resolvedEmp && !isEmployeeOnlyRole(resolvedEmp.role) && resolvedEmp.loginEnabled === false) {
    return {
      status: 'inactive',
      matchedEmployee: resolvedEmp,
      message: 'Your account login access has been suspended. Please contact HR Administration.'
    };
  }
  if (resolvedExt && resolvedExt.loginEnabled === false) {
    return {
      status: 'inactive',
      matchedExternalUser: resolvedExt,
      message: 'Your external account login access has been suspended. Please contact Administration.'
    };
  }

  // Check bootstrap admin_init record
  let isBootstrapAdmin = false;
  try {
    const adminInitRead = await readDocPatiently(doc(db, 'users', 'admin_init'), 8000, 1);
    cloudReached = cloudReached || adminInitRead.reached;
    const adminInitSnap = adminInitRead.snap;
    const adminInit = adminInitSnap && typeof adminInitSnap.exists === 'function' && adminInitSnap.exists()
      ? adminInitSnap.data()
      : null;
    isBootstrapAdmin = Boolean(
      adminInit &&
      (adminInit.adminUid === firebaseUser.uid ||
        (adminInit.adminEmail && fbEmail && String(adminInit.adminEmail).toLowerCase().trim() === fbEmail))
    );
  } catch (_) {}

  const nowIso = new Date().toISOString();
  let newUserDoc: FirestoreUser | undefined;

  if (isBootstrapAdmin || isDesignatedSuperAdmin) {
    newUserDoc = {
      uid: firebaseUser.uid,
      email: fbEmail || cleanId,
      role: 'admin',
      departmentId: resolvedEmp?.departmentId || resolvedEmp?.department || resolvedExt?.organization || '',
      active: true,
      ...(resolvedExt ? {
        isExternalUser: true,
        externalUserId: resolvedExt.id,
        username: resolvedExt.username,
        name: resolvedExt.name,
        appRole: 'Super Admin' as UserRole
      } : resolvedEmp ? {
        employeeId: resolvedEmp.id,
        empNo: resolvedEmp.empNo,
        username: resolvedEmp.username || resolvedEmp.empNo,
        name: resolvedEmp.name,
        appRole: 'Super Admin' as UserRole
      } : {
        name: params.fallbackSessionUser?.name || 'Super Administrator',
        appRole: 'Super Admin' as UserRole
      }),
      createdAt: nowIso,
      updatedAt: nowIso
    };
  } else if (resolvedExt) {
    newUserDoc = {
      uid: firebaseUser.uid,
      email: fbEmail || resolvedExt.authEmail || cleanId,
      role: mapUserRoleToFirestoreRole(resolvedExt.role),
      departmentId: resolvedExt.organization || 'External Access',
      active: resolvedExt.loginEnabled !== false,
      isExternalUser: true,
      externalUserId: resolvedExt.id,
      appRole: resolvedExt.role,
      name: resolvedExt.name,
      username: resolvedExt.username,
      createdAt: nowIso,
      updatedAt: nowIso
    };
  } else if (resolvedEmp) {
    newUserDoc = {
      uid: firebaseUser.uid,
      email: fbEmail || resolvedEmp.email || `${(resolvedEmp.username || resolvedEmp.empNo || cleanId || 'user').toLowerCase()}@anupomtrading.local`,
      role: mapUserRoleToFirestoreRole(resolvedEmp.role),
      departmentId: resolvedEmp.departmentId || resolvedEmp.department || '',
      active: resolvedEmp.loginEnabled !== false,
      employeeId: resolvedEmp.id,
      empNo: resolvedEmp.empNo,
      username: resolvedEmp.username || resolvedEmp.empNo,
      appRole: resolvedEmp.role || 'Employee',
      name: resolvedEmp.name,
      createdAt: nowIso,
      updatedAt: nowIso
    };
  } else if (params.allowFallbackProfile) {
    // Unmatched authenticated Firebase session without bootstrap admin or superAdmin claim:
    // Provision a least-privilege Employee profile only (satisfies tightened users/{uid} rules).
    newUserDoc = {
      uid: firebaseUser.uid,
      email: fbEmail || params.fallbackSessionUser?.email || cleanId,
      role: 'employee',
      departmentId: params.fallbackSessionUser?.departmentId || params.fallbackSessionUser?.department || '',
      active: true,
      ...(params.fallbackSessionUser?.isExternalUser ? { isExternalUser: true } : {}),
      ...(params.fallbackSessionUser?.employeeId ? { employeeId: params.fallbackSessionUser.employeeId } : {}),
      ...(params.fallbackSessionUser?.empNo ? { empNo: params.fallbackSessionUser.empNo } : {}),
      username: params.fallbackSessionUser?.username || (fbEmail ? fbEmail.split('@')[0] : firebaseUser.uid),
      name: params.fallbackSessionUser?.name || (fbEmail ? fbEmail.split('@')[0] : 'Portal User'),
      appRole: 'Employee',
      createdAt: nowIso,
      updatedAt: nowIso
    };
  }

  if (!newUserDoc) {
    return {
      status: 'not_found',
      message: cloudReached
        ? 'No active Manager or Administrator profile found in Cloud Firestore for this account.'
        : 'Signed in, but the cloud database could not be reached in time (slow or restricted network). Please check your internet connection and press Sign In again.'
    };
  }

  try {
    await writeDocWithRetry(userDocRef, newUserDoc, { merge: true, timeoutMs: 25000, retries: 2 });
    return {
      status: 'ok',
      firestoreUser: newUserDoc,
      matchedEmployee: resolvedEmp,
      matchedExternalUser: resolvedExt,
      isSuperAdminClaim: isDesignatedSuperAdmin,
      repaired: true
    };
  } catch (writeErr: any) {
    handleFirestoreError(writeErr, OperationType.WRITE, userDocRef.path || null);
    const errCode = String(writeErr?.code || '').trim();
    const projectLabel = (firebaseConfig as any)?.projectId || 'your Firebase project';
    const message =
      errCode === 'permission-denied'
        ? `Cloud profile write failed (permission-denied) for users/${firebaseUser.uid}. Publish the updated firestore.rules in Firebase Console for "${projectLabel}" (Firestore Database → Rules → Publish), or ask Super Admin to provision this user.`
        : `Cloud profile write failed (${errCode || writeErr?.message || 'unknown error'}).`;
    return {
      status: 'error',
      errorCode: errCode || 'unknown',
      matchedEmployee: resolvedEmp,
      matchedExternalUser: resolvedExt,
      message
    };
  }
}

/**
 * Verifies HR-issued employee credentials against the server credential registry.
 * Enables newly onboarded employees or employees with HR-reset passwords to log in
 * from any browser/device seamlessly.
 */
async function verifyWithServerCredentialRegistry(
  identifier: string,
  password: string,
  skipActivityLog = false
): Promise<{
  status: 'matched' | 'denied' | 'not_found' | 'error';
  message?: string;
  employeeMeta?: any;
  personalLock?: any;
  sessionToken?: string;
  sessionId?: string;
}> {
  try {
    const res = await fetch('/api/auth/verify-employee-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password, skipActivityLog })
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.success && data?.employee) {
      return {
        status: 'matched',
        employeeMeta: data.employee,
        personalLock: data.personalLock || null,
        sessionToken: data.sessionToken,
        sessionId: data.sessionId
      };
    }
    if (res.status === 404 || data?.notFound) {
      return { status: 'not_found' };
    }
    if (res.status === 401 || res.status === 403) {
      return { status: 'denied', message: data?.message || 'Invalid credentials.' };
    }
    return { status: 'error' };
  } catch {
    return { status: 'error' };
  }
}

/**
 * Enterprise Authentication Gateway
 * ---------------------------------------------------------------
 * USER EMPLOYEES:
 * Login ID and password are issued directly from this app
 * (stored in the employee record: username, empNo, loginPassword, or default Employee2026).
 * They authenticate against app-issued credentials directly.
 * 
 * SUPER ADMIN & MANAGERS:
 * Must authenticate securely from Cloud Firestore & Firebase Auth (users/{uid}).
 * Unverified in-app plain passwords cannot bypass Firestore security for management roles.
 * ---------------------------------------------------------------
 */
export async function signInWithFirebaseAuth(
  identifier: string,
  password: string,
  employees: Employee[],
  externalUsers: ExternalUser[] = []
): Promise<{ 
  success: boolean; 
  message: string; 
  firebaseUser?: FirebaseUser; 
  firestoreUser?: FirestoreUser;
  matchedEmployee?: Employee;
  matchedExternalUser?: ExternalUser;
  authSource?: 'app' | 'firestore' | 'external';
  isSuperAdminClaim?: boolean;
  sessionToken?: string;
  sessionId?: string;
  personalLock?: any;
}> {
  const trimmedPass = password.trim();

  if (!identifier.trim()) {
    return {
      success: false,
      message: 'Please enter your assigned Username, Employee ID, or Email.'
    };
  }

  if (!trimmedPass) {
    return {
      success: false,
      message: 'Please enter your account password.'
    };
  }

  // 1. Locate employee in directory (searching live state first, falling back to masterEmployees)
  let clean = identifier.trim().toLowerCase();
  if (clean.startsWith('@')) {
    clean = clean.slice(1);
  }

  const findInList = (list: Employee[]) =>
    list.find(e => {
      const u = (e.username || '').toLowerCase().trim();
      const uNoAt = u.startsWith('@') ? u.slice(1) : u;
      return (
        (u && (u === clean || uNoAt === clean)) ||
        (e.empNo && e.empNo.toLowerCase().trim() === clean) ||
        (e.id && e.id.toLowerCase().trim() === clean) ||
        (e.email && e.email.toLowerCase().trim() === clean) ||
        (e.qid && e.qid.toLowerCase().trim() === clean) ||
        (e.name && e.name.toLowerCase().trim() === clean)
      );
    });

  const findInExternalUsers = (list: ExternalUser[]) =>
    list.find(u => {
      const uname = (u.username || '').toLowerCase().trim();
      const unameNoAt = uname.startsWith('@') ? uname.slice(1) : uname;
      return (
        (uname && (uname === clean || unameNoAt === clean)) ||
        (u.userCode && u.userCode.toLowerCase().trim() === clean) ||
        (u.id && u.id.toLowerCase().trim() === clean) ||
        (u.authEmail && u.authEmail.toLowerCase().trim() === clean) ||
        (u.email && u.email.toLowerCase().trim() === clean) ||
        (u.name && u.name.toLowerCase().trim() === clean)
      );
    });

  const stateMatch = employees && employees.length > 0 ? findInList(employees) : undefined;
  const masterMatch = findInList(masterEmployees);
  const matchedEmployee = stateMatch || masterMatch;
  let matchedExternalUser = !matchedEmployee && externalUsers && externalUsers.length > 0
    ? findInExternalUsers(externalUsers)
    : undefined;

  // Check if account is suspended in the employee directory or external accounts registry
  if (matchedEmployee && matchedEmployee.loginEnabled === false) {
    return {
      success: false,
      message: 'Your account login access has been suspended. Please contact HR Administration.'
    };
  }
  if (matchedExternalUser && matchedExternalUser.loginEnabled === false) {
    return {
      success: false,
      message: 'Your account login access has been suspended. Please contact Administration.'
    };
  }

  // Build candidate emails without ever stripping '@' from literal email logins,
  // while still checking provisioned @anupomtrading.local accounts as fallback when matched.
  const isLiteralEmail = clean.includes('@') && clean.includes('.');
  const candidateEmailList: string[] = [];
  if (isLiteralEmail) {
    candidateEmailList.push(clean);
  }
  if (matchedEmployee?.email && matchedEmployee.email.includes('@')) {
    candidateEmailList.push(matchedEmployee.email.toLowerCase().trim());
  }
  if (matchedExternalUser?.authEmail && matchedExternalUser.authEmail.includes('@')) {
    candidateEmailList.push(matchedExternalUser.authEmail.toLowerCase().trim());
  }
  if (matchedExternalUser?.email && matchedExternalUser.email.includes('@')) {
    candidateEmailList.push(matchedExternalUser.email.toLowerCase().trim());
  }
  if (!isLiteralEmail || matchedEmployee || matchedExternalUser) {
    const uSafe = (matchedEmployee?.username || matchedExternalUser?.username || '').toLowerCase().trim().replace(/^@/, '').replace(/[^a-z0-9._-]/g, '');
    const eSafe = (matchedEmployee?.empNo || matchedExternalUser?.userCode || '').toLowerCase().trim().replace(/[^a-z0-9._-]/g, '');
    const cSafe = !isLiteralEmail ? clean.replace(/[^a-z0-9._-]/g, '') : '';
    [uSafe, eSafe, cSafe].forEach(part => {
      if (part) candidateEmailList.push(`${part}@anupomtrading.local`);
    });
  }
  const candidateEmails = candidateEmailList.filter((v, i, a) => v && a.indexOf(v) === i);

  // =========================================================================
  // PATH A: USER EMPLOYEES (App-Issued Login ID & Password)
  // =========================================================================
  if (matchedEmployee && isEmployeeOnlyRole(matchedEmployee.role)) {
    const issuedPassword =
      matchedEmployee.loginPassword?.trim() ||
      masterMatch?.loginPassword?.trim() ||
      '';
    const generatedPassword = matchedEmployee.name
      ? generateEmployeePassword(matchedEmployee.name, matchedEmployee.empNo)
      : '';
    const defaultPassword = DEFAULT_EMPLOYEE_PASSWORD;

    const validPasswords = [
      issuedPassword,
      generatedPassword,
      defaultPassword
    ].filter(Boolean) as string[];

    let isAppPasswordValid = validPasswords.some(
      vp => vp === trimmedPass || vp.toLowerCase() === trimmedPass.toLowerCase()
    );
    let serverMeta: any = null;
    let serverLock: any = null;
    let serverSessionToken: string | undefined;
    let serverSessionId: string | undefined;

    // Always verify/register session with server credential registry best-effort so employee receives
    // an HttpOnly/Bearer server session + live activity login event + authoritative personal lock state.
    const serverCheck = await verifyWithServerCredentialRegistry(clean, trimmedPass);
    if (serverCheck.status === 'matched' && serverCheck.employeeMeta) {
      isAppPasswordValid = true;
      serverMeta = serverCheck.employeeMeta;
      serverLock = serverCheck.personalLock || null;
      serverSessionToken = serverCheck.sessionToken;
      serverSessionId = serverCheck.sessionId;
    } else if (!isAppPasswordValid && serverCheck.status === 'denied') {
      return {
        success: false,
        message: serverCheck.message || `Incorrect password for ${matchedEmployee.name}.`
      };
    }

    if (!isAppPasswordValid) {
      return {
        success: false,
        message: `Incorrect password for ${matchedEmployee.name}. Please enter your App-Issued login password.`
      };
    }

    const baseEmployee: Employee = serverMeta
      ? {
          ...matchedEmployee,
          username: serverMeta.username || matchedEmployee.username,
          mustChangePassword: Boolean(serverMeta.mustChangePassword),
          credentialIssuedAt: serverMeta.issuedAt || matchedEmployee.credentialIssuedAt,
          credentialIssuedBy: serverMeta.issuedBy || matchedEmployee.credentialIssuedBy,
        }
      : matchedEmployee;

    const hydratedEmployee: Employee = serverLock
      ? {
          ...baseEmployee,
          ...(serverLock.personalData || {}),
          personalDetailsSubmitted: Boolean(serverLock.submitted),
          personalDetailsLocked: Boolean(serverLock.locked),
          personalDetailsSubmittedAt: serverLock.submittedAt || baseEmployee.personalDetailsSubmittedAt,
          personalDetailsSubmittedBy: serverLock.submittedBy || baseEmployee.personalDetailsSubmittedBy,
          personalDetailsUnlockedAt: serverLock.unlockedAt || baseEmployee.personalDetailsUnlockedAt,
          personalDetailsUnlockedBy: serverLock.unlockedBy || baseEmployee.personalDetailsUnlockedBy,
        }
      : baseEmployee;

    // Ensure Firebase Auth & Firestore users/{uid} exist reliably (no premature 2.5s cutoff)
    let firebaseUser: FirebaseUser | undefined;
    let firestoreUser: FirestoreUser | undefined;

    const empCorpEmail = `${(hydratedEmployee.empNo || hydratedEmployee.username || clean).toLowerCase().trim().replace(/[^a-z0-9._-]/g, '') || 'user'}@anupomtrading.local`;
    const empEmails = [...candidateEmails, empCorpEmail].filter((v, i, a) => v && a.indexOf(v) === i);

    for (const candEmail of empEmails) {
      try {
        const cred = await signInWithEmailAndPassword(auth, candEmail, trimmedPass);
        firebaseUser = cred.user;
        break;
      } catch (signInErr: any) {
        const code = signInErr?.code || '';
        if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
          try {
            const robustPass = trimmedPass.length >= 6 ? trimmedPass : `${trimmedPass}2026!`;
            const created = await createUserWithEmailAndPassword(auth, candEmail, robustPass);
            firebaseUser = created.user;
            break;
          } catch (_) {}
        }
      }
    }

    if (!firebaseUser && auth.currentUser) {
      // Clear any stale previous user session so employee never inherits an old token
      await signOut(auth).catch(() => {});
    }

    let isPathASuperAdminClaim = false;
    if (firebaseUser) {
      isPathASuperAdminClaim = await hasSuperAdminClaim(firebaseUser);
      const profileRes = await ensureFirestoreUserProfile({
        firebaseUser,
        matchedEmployee: hydratedEmployee,
        employees,
        externalUsers,
        identifier: clean,
        isSuperAdminClaim: isPathASuperAdminClaim,
        allowFallbackProfile: true
      });
      if (profileRes.status === 'inactive') {
        await signOut(auth).catch(() => {});
        return {
          success: false,
          message: profileRes.message || 'Your account has been deactivated or suspended in Cloud Firestore.'
        };
      }
      firestoreUser = profileRes.firestoreUser;
    }

    return {
      success: true,
      message: `Welcome back, ${hydratedEmployee.name}! Signed in to Employee Self-Service.`,
      firebaseUser,
      firestoreUser,
      matchedEmployee: hydratedEmployee,
      authSource: isPathASuperAdminClaim ? 'firestore' : 'app',
      isSuperAdminClaim: isPathASuperAdminClaim,
      sessionToken: serverSessionToken,
      sessionId: serverSessionId,
      personalLock: serverLock
    };
  }

  // =========================================================================
  // PATH A2: FRESH DEVICE / NEWLY ENROLLED EMPLOYEE VIA SERVER REGISTRY
  // =========================================================================
  if (!matchedEmployee && !matchedExternalUser) {
    const serverCheck = await verifyWithServerCredentialRegistry(clean, trimmedPass);
    if (serverCheck.status === 'denied') {
      return {
        success: false,
        message: serverCheck.message || 'Invalid credentials.'
      };
    }
    if (serverCheck.status === 'matched' && serverCheck.employeeMeta) {
      const meta = serverCheck.employeeMeta;
      const roleFromServer = (meta.role || 'Employee') as UserRole;
      let fbUser: FirebaseUser | undefined;
      let fsUser: FirestoreUser | undefined;
      const tryEmails = [meta.authEmail, meta.email, ...candidateEmails].filter((v, i, a) => v && a.indexOf(v) === i);

      for (const em of tryEmails) {
        try {
          const cred = await signInWithEmailAndPassword(auth, em, trimmedPass);
          fbUser = cred.user;
          break;
        } catch (err: any) {
          if (err?.code === 'auth/user-not-found' || err?.code === 'auth/invalid-credential') {
            try {
              const robustPass = trimmedPass.length >= 6 ? trimmedPass : `${trimmedPass}2026!`;
              const created = await createUserWithEmailAndPassword(auth, em, robustPass);
              fbUser = created.user;
              break;
            } catch (_) {}
          }
        }
      }

      let isPathA2SuperAdminClaim = false;
      if (fbUser) {
        isPathA2SuperAdminClaim = await hasSuperAdminClaim(fbUser);
        const profileRes = await ensureFirestoreUserProfile({
          firebaseUser: fbUser,
          employees,
          externalUsers,
          identifier: clean,
          isSuperAdminClaim: isPathA2SuperAdminClaim,
          fallbackSessionUser: {
            employeeId: meta.employeeId,
            empNo: meta.empNo,
            name: meta.name,
            username: meta.username,
            department: meta.department,
            role: roleFromServer
          },
          allowFallbackProfile: true
        });
        fsUser = profileRes.firestoreUser;
      }

      const cloudEmp = fbUser ? await fetchEmployeeFromFirestore(fbUser, clean, fsUser) : undefined;
      const synthesizedEmployee: Employee = cloudEmp
        ? {
            ...cloudEmp,
            username: meta.username || cloudEmp.username,
            role: (cloudEmp.role || roleFromServer) as UserRole,
            mustChangePassword: Boolean(meta.mustChangePassword),
            credentialIssuedAt: meta.issuedAt,
            credentialIssuedBy: meta.issuedBy
          }
        : {
            id: meta.employeeId || `emp-${meta.empNo || Date.now()}`,
            empNo: meta.empNo || meta.username,
            qid: meta.qid || '',
            name: meta.name || meta.username,
            doj: new Date().toISOString().split('T')[0],
            designation: meta.designation || 'Employee',
            department: meta.department || 'Operations',
            project: meta.department || 'Operations',
            basicSalary: 0,
            foodAllowance: 0,
            housingAllowance: 0,
            transportAllowance: 0,
            otAllowance: 0,
            otherAllowance: 0,
            grossSalary: 0,
            nationality: 'Qatar',
            passportNo: '',
            passportExpiry: '',
            qidExpiry: '',
            visaType: 'Work Visa',
            visaExpiry: '',
            workPermitExpiry: '',
            sponsor: 'Anupom Trading & Contracting Company',
            maritalStatus: 'Single',
            dependents: 0,
            contractType: 'unlimited',
            probationEndDate: '',
            workLocation: 'Doha, Qatar',
            bankName: 'Qatar National Bank',
            iban: '',
            email: meta.email || '',
            phone: '',
            status: 'Active',
            role: roleFromServer,
            username: meta.username,
            loginEnabled: meta.loginEnabled !== false,
            mustChangePassword: Boolean(meta.mustChangePassword),
            credentialIssuedAt: meta.issuedAt,
            credentialIssuedBy: meta.issuedBy
          };

      const serverLockA2 = serverCheck.personalLock || null;
      const mergedSynthEmployee: Employee = serverLockA2
        ? {
            ...synthesizedEmployee,
            ...(serverLockA2.personalData || {}),
            personalDetailsSubmitted: Boolean(serverLockA2.submitted),
            personalDetailsLocked: Boolean(serverLockA2.locked),
            personalDetailsSubmittedAt: serverLockA2.submittedAt || synthesizedEmployee.personalDetailsSubmittedAt,
            personalDetailsSubmittedBy: serverLockA2.submittedBy || synthesizedEmployee.personalDetailsSubmittedBy,
            personalDetailsUnlockedAt: serverLockA2.unlockedAt || synthesizedEmployee.personalDetailsUnlockedAt,
            personalDetailsUnlockedBy: serverLockA2.unlockedBy || synthesizedEmployee.personalDetailsUnlockedBy,
          }
        : synthesizedEmployee;

      return {
        success: true,
        message: `Welcome back, ${mergedSynthEmployee.name}! Signed in with your HR-issued credentials.`,
        firebaseUser: fbUser,
        firestoreUser: fsUser,
        matchedEmployee: mergedSynthEmployee,
        authSource: (isEmployeeOnlyRole(mergedSynthEmployee.role) && !isPathA2SuperAdminClaim) ? 'app' : 'firestore',
        isSuperAdminClaim: isPathA2SuperAdminClaim,
        sessionToken: serverCheck.sessionToken,
        sessionId: serverCheck.sessionId,
        personalLock: serverLockA2
      };
    }
  }

  // =========================================================================
  // PATH B: SUPER ADMIN & MANAGERS (Cloud Firestore & Firebase Authentication)
  // =========================================================================
  let firebaseUser: FirebaseUser | undefined;
  let firestoreUser: FirestoreUser | undefined;
  let lastFirebaseAuthError: any = null;

  for (const candEmail of candidateEmails) {
    try {
      const cred = await signInWithEmailAndPassword(auth, candEmail, trimmedPass);
      firebaseUser = cred.user;
      break;
    } catch (authErr: any) {
      lastFirebaseAuthError = authErr;
      if (authErr?.code === 'auth/too-many-requests' || authErr?.code === 'auth/user-disabled') {
        break;
      }
    }
  }

  // Seamless one-time upgrade if a Manager/Admin's legacy "pass123" was reset to <firstname>@2026
  // on the server/directory while their cloud Firebase Auth record still held "pass123".
  if (!firebaseUser && matchedEmployee && trimmedPass !== 'pass123') {
    const expectedMigratedPass = buildFirstName2026Password(matchedEmployee.name, matchedEmployee.empNo);
    let canUpgradeFromLegacyPass123 =
      isLegacyPass123(matchedEmployee.loginPassword) && trimmedPass === expectedMigratedPass;

    if (!canUpgradeFromLegacyPass123 && trimmedPass === expectedMigratedPass) {
      const serverCheck = await verifyWithServerCredentialRegistry(clean, trimmedPass);
      if (serverCheck.status === 'matched') {
        canUpgradeFromLegacyPass123 = true;
      }
    }

    if (canUpgradeFromLegacyPass123) {
      for (const candEmail of candidateEmails) {
        try {
          const cred = await signInWithEmailAndPassword(auth, candEmail, 'pass123');
          await updatePassword(cred.user, trimmedPass).catch(() => {});
          firebaseUser = cred.user;
          break;
        } catch (_) {}
      }
    }
  }

  // One-time bootstrap ONLY if a known directory Manager/Admin or ExternalUser has not been provisioned in Firebase Auth yet
  // and their entered password strictly matches their stored password.
  if (!firebaseUser && matchedEmployee && !isLiteralEmail) {
    const dirPass = matchedEmployee.loginPassword?.trim() || masterMatch?.loginPassword?.trim() || '';
    const genPass = matchedEmployee.name ? generateEmployeePassword(matchedEmployee.name, matchedEmployee.empNo) : '';
    const isDirPassValid = [dirPass, genPass].filter(Boolean).some(vp => vp === trimmedPass);
    const bootstrapEmail = candidateEmails.find(e => e.endsWith('@anupomtrading.local'));
    if (isDirPassValid && bootstrapEmail) {
      try {
        const robustPass = trimmedPass.length >= 6 ? trimmedPass : `${trimmedPass}2026!`;
        const created = await createUserWithEmailAndPassword(auth, bootstrapEmail, robustPass);
        firebaseUser = created.user;
      } catch (_) {}
    }
  } else if (!firebaseUser && matchedExternalUser) {
    const extPass = (matchedExternalUser.loginPassword || '').trim();
    const bootstrapEmail = matchedExternalUser.authEmail || candidateEmails[0];
    if (extPass && extPass === trimmedPass && bootstrapEmail) {
      try {
        const robustPass = trimmedPass.length >= 6 ? trimmedPass : `${trimmedPass}2026!`;
        const created = await createUserWithEmailAndPassword(auth, bootstrapEmail.toLowerCase().trim(), robustPass);
        firebaseUser = created.user;
      } catch (_) {}
    }
  }

  if (!firebaseUser) {
    const errCode = String(lastFirebaseAuthError?.code || '');
    const displayName = matchedEmployee?.name || matchedExternalUser?.name || identifier;
    const primaryEmail = candidateEmails[0] || identifier;
    let errorMsg = '';

    if (errCode === 'auth/too-many-requests') {
      errorMsg = `Too many failed login attempts for ${displayName}. Please wait a few minutes or click "Forgot / Reset Password" below.`;
    } else if (errCode === 'auth/user-disabled') {
      errorMsg = `Cloud login for ${primaryEmail} has been disabled. Please contact Administration.`;
    } else if (errCode === 'auth/network-request-failed') {
      errorMsg = 'Cannot reach Cloud Authentication. Please check your internet connection and try again.';
    } else if (errCode === 'auth/user-not-found') {
      errorMsg = `No Cloud Auth account found for ${primaryEmail}. Please verify your email or ask HR / Super Admin to issue login credentials.`;
    } else if (matchedEmployee) {
      errorMsg = `Incorrect password for ${matchedEmployee.name} (${primaryEmail}). Enter your registered Manager / Admin password or click "Forgot / Reset Password" below.`;
    } else if (matchedExternalUser) {
      errorMsg = `Incorrect password for ${matchedExternalUser.name}. Please verify your assigned password.`;
    } else {
      errorMsg = 'Invalid credentials. Please verify your User ID, Email, and Password.';
    }

    return {
      success: false,
      message: errorMsg
    };
  }

  const isDesignatedSuperAdminLogin = await hasSuperAdminClaim(firebaseUser);

  // Verify or self-heal Cloud Firestore users/{uid} patiently (never truncate writes with 1.5s timers)
  const profileRes = await ensureFirestoreUserProfile({
    firebaseUser,
    employees,
    externalUsers,
    matchedEmployee,
    matchedExternalUser,
    identifier: clean,
    isSuperAdminClaim: isDesignatedSuperAdminLogin,
    allowFallbackProfile: Boolean(isLiteralEmail)
  });

  if (profileRes.status === 'inactive') {
    await signOut(auth).catch(() => {});
    return {
      success: false,
      message: profileRes.message || 'Your account has been deactivated or suspended in Cloud Firestore.'
    };
  }

  if (profileRes.status === 'not_found') {
    await signOut(auth).catch(() => {});
    return {
      success: false,
      message: profileRes.message || 'No active Manager or Administrator profile found in Cloud Firestore for this account.'
    };
  }

  if (profileRes.status === 'error' && profileRes.errorCode !== 'permission-denied') {
    await signOut(auth).catch(() => {});
    return {
      success: false,
      message: profileRes.message || 'Could not initialize your Cloud Firestore profile. Please verify your connection and try again.'
    };
  }

  firestoreUser = profileRes.firestoreUser;
  if (!matchedExternalUser && profileRes.matchedExternalUser) {
    matchedExternalUser = profileRes.matchedExternalUser;
  }
  const effectiveMatchedEmployee = matchedEmployee || profileRes.matchedEmployee;

  if (!effectiveMatchedEmployee && !matchedExternalUser && firestoreUser?.isExternalUser) {
    const fallbackRole: UserRole =
      firestoreUser.appRole || mapFirestoreRoleToUserRole(firestoreUser.role);
    matchedExternalUser = {
      id: firestoreUser.externalUserId || `ext-${firebaseUser.uid}`,
      userCode: 'EXT-CLOUD',
      name: firestoreUser.name || firestoreUser.username || firestoreUser.email.split('@')[0] || 'External User',
      username: firestoreUser.username || firestoreUser.email,
      authEmail: firestoreUser.email,
      email: firestoreUser.email,
      organization: firestoreUser.departmentId || 'External Access',
      designation: 'External User',
      role: fallbackRole,
      loginEnabled: firestoreUser.active !== false,
      firebaseUid: firebaseUser.uid,
      isExternalUser: true,
      createdAt: firestoreUser.createdAt || new Date().toISOString()
    };
  }

  if (matchedExternalUser && matchedExternalUser.loginEnabled === false && !isDesignatedSuperAdminLogin) {
    await signOut(auth).catch(() => {});
    return {
      success: false,
      message: 'Your external account login access has been suspended. Please contact Administration.'
    };
  }

  if (matchedExternalUser) {
    const elevatedExtUser: ExternalUser = isDesignatedSuperAdminLogin
      ? {
          ...matchedExternalUser,
          role: 'Super Admin',
          loginEnabled: true,
          customPrivileges: undefined,
          allowedModules: undefined
        }
      : matchedExternalUser;
    return {
      success: true,
      message: `Welcome back, ${elevatedExtUser.name}! Signed in as ${elevatedExtUser.role}.`,
      firebaseUser,
      firestoreUser,
      matchedExternalUser: elevatedExtUser,
      authSource: 'external',
      isSuperAdminClaim: isDesignatedSuperAdminLogin
    };
  }

  // Hydrate full employee record from Firestore on fresh devices if Firebase Auth succeeded without an in-memory match
  let resolvedEmployee = effectiveMatchedEmployee;
  if (!resolvedEmployee && firebaseUser) {
    resolvedEmployee = await fetchEmployeeFromFirestore(firebaseUser, clean, firestoreUser);
  }

  if (isDesignatedSuperAdminLogin && resolvedEmployee) {
    resolvedEmployee = {
      ...resolvedEmployee,
      role: 'Super Admin',
      loginEnabled: true,
      customPrivileges: undefined,
      allowedModules: undefined
    };
  }

  const effectiveRole: UserRole = isDesignatedSuperAdminLogin
    ? 'Super Admin'
    : resolvedEmployee &&
      firestoreUser &&
      mapUserRoleToFirestoreRole(resolvedEmployee.role) === firestoreUser.role
      ? resolvedEmployee.role
      : firestoreUser?.appRole
        ? firestoreUser.appRole
        : firestoreUser
          ? mapFirestoreRoleToUserRole(firestoreUser.role)
          : (resolvedEmployee?.role || 'Employee');

  return {
    success: true,
    message: `Welcome back, ${resolvedEmployee?.name || firestoreUser?.name || firestoreUser?.email || identifier}! Signed in as ${effectiveRole}.`,
    firebaseUser,
    firestoreUser,
    matchedEmployee: resolvedEmployee,
    authSource: 'firestore',
    isSuperAdminClaim: isDesignatedSuperAdminLogin
  };
}

/**
 * Explicit First User Signup for Administrator bootstrap (one-time only)
 */
export async function registerFirstAdmin(
  email: string,
  password: string
): Promise<{ success: boolean; message: string; user?: FirestoreUser }> {
  try {
    if (!password || password.length < 12) {
      return { success: false, message: 'Administrator password must be at least 12 characters.' };
    }

    const adminInitSnap = await getDoc(doc(db, 'users', 'admin_init'));
    if (adminInitSnap.exists()) {
      return {
        success: false,
        message: 'Security Restriction: An Administrator has already been configured. Only an existing Administrator can create new users.'
      };
    }

    const cred = await createUserWithEmailAndPassword(auth, email.toLowerCase().trim(), password);
    const uid = cred.user.uid;

    const firstAdmin: FirestoreUser = {
      uid,
      email: email.toLowerCase().trim(),
      role: 'admin',
      appRole: 'Super Admin',
      departmentId: '',
      active: true,
      createdAt: new Date().toISOString()
    };

    await safeSetDoc(doc(db, 'users', uid), firstAdmin);
    await safeSetDoc(doc(db, 'users', 'admin_init'), {
      adminUid: uid,
      adminEmail: firstAdmin.email,
      createdAt: new Date().toISOString()
    });

    return {
      success: true,
      message: 'Initial Administrator account created successfully.',
      user: firstAdmin
    };
  } catch (error: any) {
    return {
      success: false,
      message: error.message || 'Failed to create administrator account.'
    };
  }
}

/**
 * Provision or update an employee Firebase Auth + Firestore users/{uid} account
 * using a secondary Auth/Firestore instance so the active Admin/HR session is never interrupted.
 */
export async function provisionEmployeeAuthAccount(
  email: string,
  temporaryPassword: string,
  role: FirestoreRole = 'employee',
  departmentId: string = '',
  meta?: {
    employeeId?: string;
    empNo?: string;
    name?: string;
    username?: string;
    appRole?: UserRole;
    previousPassword?: string;
    previousPasswords?: string[];
    loginEnabled?: boolean;
  }
): Promise<{ success: boolean; message: string; uid?: string }> {
  const secondaryAuth = getSecondaryAuth();
  const secondaryDb = getSecondaryFirestore();
  const normalizedEmail = email.toLowerCase().trim();
  const trimmedPass = (temporaryPassword || '').trim();

  try {
    if (!trimmedPass || trimmedPass.length < 6) {
      return { success: false, message: 'Password must be at least 6 characters.' };
    }

    let uid: string | undefined;

    try {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, normalizedEmail, trimmedPass);
      uid = cred.user.uid;
    } catch (createErr: any) {
      const prevCandidates = [
        meta?.previousPassword,
        ...(meta?.previousPasswords || []),
        meta?.name ? generateEmployeePassword(meta.name, meta.empNo) : undefined,
        DEFAULT_EMPLOYEE_PASSWORD,
        'pass123'
      ]
        .map(p => (p || '').trim())
        .filter((p, idx, arr) => p.length >= 6 && arr.indexOf(p) === idx);

      if (createErr?.code === 'auth/email-already-in-use' && prevCandidates.length > 0) {
        let lastSignErr: any = null;
        for (const prevCand of prevCandidates) {
          try {
            const signCred = await signInWithEmailAndPassword(
              secondaryAuth,
              normalizedEmail,
              prevCand
            );
            uid = signCred.user.uid;
            if (prevCand !== trimmedPass) {
              await updatePassword(signCred.user, trimmedPass);
            }
            break;
          } catch (signErr: any) {
            lastSignErr = signErr;
          }
        }
        if (!uid) {
          await signOut(secondaryAuth).catch(() => {});
          return {
            success: false,
            message: lastSignErr?.message || 'An account with this email already exists.'
          };
        }
      } else {
        await signOut(secondaryAuth).catch(() => {});
        if (createErr?.code === 'auth/email-already-in-use') {
          return { success: false, message: 'An account with this email already exists.' };
        }
        return {
          success: false,
          message: createErr?.message || 'Failed to provision employee account.'
        };
      }
    }

    if (uid) {
      const userDoc: FirestoreUser = {
        uid,
        email: normalizedEmail,
        role,
        departmentId,
        active: meta?.loginEnabled !== false,
        employeeId: meta?.employeeId,
        empNo: meta?.empNo,
        name: meta?.name,
        username: meta?.username,
        appRole: meta?.appRole,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      const cleanedUserDoc = cleanForFirestore(userDoc);
      const canUseOwnerCreate =
        role === 'employee' && (!meta?.appRole || meta.appRole === 'Employee');
      if (!canUseOwnerCreate) {
        // Elevated roles (hr, manager, admin, Accounts, etc.) must be written via Admin session (isAdmin())
        await safeSetDoc(doc(db, 'users', uid), cleanedUserDoc, OperationType.WRITE, true);
      } else {
        const secRef = doc(secondaryDb, 'users', uid);
        try {
          const secSnap = await getDoc(secRef).catch(() => null);
          if (!secSnap || !secSnap.exists()) {
            // Document doesn't exist yet -> employee create satisfies tightened isOwner(userId) in firestore.rules
            await writeDocWithRetry(secRef, cleanedUserDoc, { merge: false, timeoutMs: 10000, retries: 2 });
          } else {
            const adminUpdated = await safeSetDoc(doc(db, 'users', uid), cleanedUserDoc, OperationType.WRITE, true);
            if (!adminUpdated) {
              const { role: _r, active: _a, appRole: _ar, ...safeMeta } = cleanedUserDoc;
              await writeDocWithRetry(secRef, safeMeta, { merge: true, timeoutMs: 8000, retries: 1 }).catch(() => {});
            }
          }
        } catch (_) {
          await safeSetDoc(doc(db, 'users', uid), cleanedUserDoc, OperationType.WRITE, true);
        }
      }
    }

    await signOut(secondaryAuth).catch(() => {});

    return {
      success: true,
      message: `Account provisioned for ${normalizedEmail}.`,
      uid
    };
  } catch (error: any) {
    await signOut(secondaryAuth).catch(() => {});
    return {
      success: false,
      message: error?.message || 'Failed to provision employee account.'
    };
  }
}

/**
 * Allows the currently signed-in employee to update their own Firebase Auth password safely.
 */
export async function changeOwnFirebasePassword(
  currentPassword: string,
  newPassword: string
): Promise<{ success: boolean; message?: string }> {
  const user = auth.currentUser;
  if (!user) {
    return { success: true };
  }
  const cleanNew = newPassword.trim();
  const cleanCurr = currentPassword.trim();
  if (cleanNew.length < 6) {
    return { success: false, message: 'New password must be at least 6 characters.' };
  }
  try {
    await updatePassword(user, cleanNew);
    return { success: true };
  } catch (err: any) {
    if (err?.code === 'auth/requires-recent-login' && user.email && cleanCurr) {
      try {
        const reauth = await signInWithEmailAndPassword(auth, user.email, cleanCurr);
        await updatePassword(reauth.user, cleanNew);
        return { success: true };
      } catch (reErr: any) {
        return { success: false, message: reErr?.message || 'Current password verification failed.' };
      }
    }
    return { success: false, message: err?.message || 'Could not update cloud authentication password.' };
  }
}

/**
 * Normalizes a login ID / username into a valid Firebase Auth email address.
 */
export function resolveExternalAuthEmail(usernameOrEmail: string): string {
  const clean = usernameOrEmail.trim().toLowerCase().replace(/^@/, '');
  if (clean.includes('@') && clean.includes('.')) {
    return clean;
  }
  const safePart = clean.replace(/[^a-z0-9._-]/g, '');
  return `${safePart || `extuser_${Date.now()}`}@anupomtrading.local`;
}

/**
 * Provision a non-employee external user account in Firebase Auth & Firestore users/{uid}.
 * Uses secondaryAuth + secondaryFirestore so the creator can be either Super Admin OR Admin ('hr')
 * without needing admin-only Firestore write access on users/{uid}, and without disturbing the
 * active Super Admin / Admin session.
 */
export async function provisionExternalUserAuthAccount(
  authEmail: string,
  password: string,
  role: FirestoreRole,
  organization: string = 'External Access',
  meta: {
    externalUserId: string;
    name: string;
    username: string;
    appRole: UserRole;
  }
): Promise<{ success: boolean; message: string; uid?: string; code?: string }> {
  const secondaryAuth = getSecondaryAuth();
  try {
    if (!password || password.trim().length < 6) {
      return { success: false, message: 'Password must be at least 6 characters.' };
    }

    const normalizedEmail = authEmail.toLowerCase().trim();
    const cred = await createUserWithEmailAndPassword(secondaryAuth, normalizedEmail, password.trim());
    const uid = cred.user.uid;

    // Write users/{uid} while signed in as the newly created user (satisfies isOwner(userId) in firestore.rules)
    const userDoc: FirestoreUser = {
      uid,
      email: normalizedEmail,
      role,
      departmentId: organization || 'External Access',
      active: true,
      isExternalUser: true,
      externalUserId: meta.externalUserId,
      appRole: meta.appRole,
      name: meta.name,
      username: meta.username,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    const canUseOwnerCreate = role === 'employee' && meta.appRole === 'Employee';
    if (!canUseOwnerCreate) {
      // Elevated roles require isAdmin() per tightened users/{uid} rules
      await safeSetDoc(doc(db, 'users', uid), userDoc, OperationType.WRITE, false);
    } else {
      try {
        const secondaryDb = getSecondaryFirestore();
        await writeDocWithRetry(doc(secondaryDb, 'users', uid), userDoc, { merge: false, timeoutMs: 10000, retries: 2 });
      } catch (_) {
        await safeSetDoc(doc(db, 'users', uid), userDoc, OperationType.WRITE, false);
      }
    }

    await signOut(secondaryAuth).catch(() => {});

    return {
      success: true,
      message: `External login account provisioned for ${meta.username}.`,
      uid
    };
  } catch (error: any) {
    await signOut(secondaryAuth).catch(() => {});
    if (error?.code === 'auth/email-already-in-use') {
      return {
        success: false,
        code: 'auth/email-already-in-use',
        message: 'This Login ID / Email is already registered in Firebase Authentication.'
      };
    }
    return {
      success: false,
      code: error?.code,
      message: error?.message || 'Failed to provision external login account.'
    };
  }
}

/**
 * Updates an external user's Firebase Auth password via the secondary Auth instance
 * without disturbing the active Super Admin / Admin session.
 */
export async function updateExternalUserAuthPassword(
  authEmail: string,
  previousPassword: string | undefined,
  newPassword: string
): Promise<{ success: boolean; message: string; uid?: string }> {
  const secondaryAuth = getSecondaryAuth();
  const normalizedEmail = authEmail.toLowerCase().trim();
  const trimmedNew = newPassword.trim();

  if (!trimmedNew || trimmedNew.length < 6) {
    return { success: false, message: 'New password must be at least 6 characters.' };
  }

  try {
    if (previousPassword && previousPassword.trim()) {
      try {
        const cred = await signInWithEmailAndPassword(secondaryAuth, normalizedEmail, previousPassword.trim());
        await updatePassword(cred.user, trimmedNew);
        const uid = cred.user.uid;
        await signOut(secondaryAuth).catch(() => {});
        return { success: true, message: 'Firebase Auth password updated.', uid };
      } catch (signInErr: any) {
        const code = signInErr?.code || '';
        if (code === 'auth/user-not-found') {
          const created = await createUserWithEmailAndPassword(secondaryAuth, normalizedEmail, trimmedNew);
          const uid = created.user.uid;
          await signOut(secondaryAuth).catch(() => {});
          return { success: true, message: 'Firebase Auth account provisioned with new password.', uid };
        }
        await signOut(secondaryAuth).catch(() => {});
        return {
          success: false,
          message: 'Could not sync password change to Firebase Auth (previous password mismatch).'
        };
      }
    } else {
      // No previous password stored locally — try creating if never provisioned
      try {
        const created = await createUserWithEmailAndPassword(secondaryAuth, normalizedEmail, trimmedNew);
        const uid = created.user.uid;
        await signOut(secondaryAuth).catch(() => {});
        return { success: true, message: 'Firebase Auth account provisioned.', uid };
      } catch (err: any) {
        await signOut(secondaryAuth).catch(() => {});
        return {
          success: false,
          message: err?.code === 'auth/email-already-in-use'
            ? 'Previous password not cached locally; password updated in directory records.'
            : (err?.message || 'Password sync failed.')
        };
      }
    }
  } catch (error: any) {
    await signOut(secondaryAuth).catch(() => {});
    return { success: false, message: error?.message || 'Failed to update password.' };
  }
}

async function resolveTargetUserDocIds(targetUidOrEmpId: string): Promise<string[]> {
  const clean = (targetUidOrEmpId || '').trim();
  if (!clean) return [];
  const directSnap = await getDoc(doc(db, 'users', clean)).catch(() => null);
  if (directSnap && directSnap.exists()) return [clean];
  const ids: string[] = [];
  try {
    const qEmp = await getDocs(query(collection(db, 'users'), where('employeeId', '==', clean), limit(3)));
    qEmp.docs.forEach(d => { if (!ids.includes(d.id)) ids.push(d.id); });
  } catch (_) {}
  try {
    const qExt = await getDocs(query(collection(db, 'users'), where('externalUserId', '==', clean), limit(3)));
    qExt.docs.forEach(d => { if (!ids.includes(d.id)) ids.push(d.id); });
  } catch (_) {}
  return ids;
}

/**
 * Update a user's role (Admin only). This is the only place role should change.
 */
export async function updateUserRole(
  targetUid: string,
  newRole: FirestoreRole
): Promise<{ success: boolean; message: string }> {
  try {
    const docIds = await resolveTargetUserDocIds(targetUid);
    if (docIds.length === 0) {
      return { success: false, message: 'No Cloud Auth user document found yet for this user.' };
    }
    for (const uid of docIds) {
      const ref = doc(db, 'users', uid);
      await safeUpdateDoc(ref, {
        role: newRole,
        updatedAt: new Date().toISOString()
      });
    }
    return { success: true, message: `Role updated to ${newRole}.` };
  } catch (error: any) {
    return { success: false, message: error.message || 'Failed to update role.' };
  }
}

/**
 * Deactivate / reactivate a user account
 */
export async function setUserActive(
  targetUid: string,
  active: boolean
): Promise<{ success: boolean; message: string }> {
  try {
    const docIds = await resolveTargetUserDocIds(targetUid);
    if (docIds.length === 0) {
      return { success: false, message: 'No Cloud Auth user document found yet for this user.' };
    }
    for (const uid of docIds) {
      const ref = doc(db, 'users', uid);
      await safeUpdateDoc(ref, {
        active,
        updatedAt: new Date().toISOString()
      });
    }
    return { 
      success: true, 
      message: active ? 'Account reactivated.' : 'Account deactivated.' 
    };
  } catch (error: any) {
    return { success: false, message: error.message || 'Failed to update account status.' };
  }
}

/**
 * Sends a Firebase Auth password reset link to the user's registered email address.
 */
export async function resetFirebasePasswordByEmail(
  identifier: string,
  employees: Employee[] = [],
  externalUsers: ExternalUser[] = []
): Promise<{ success: boolean; message: string }> {
  const clean = (identifier || '').trim().toLowerCase().replace(/^@/, '');
  if (!clean) {
    return { success: false, message: 'Enter your registered Email, Employee ID, or User ID first.' };
  }

  let targetEmail = clean.includes('@') && clean.includes('.') ? clean : '';
  if (!targetEmail) {
    const emp = [...employees, ...masterEmployees].find(e =>
      (e.username && e.username.toLowerCase().trim().replace(/^@/, '') === clean) ||
      (e.empNo && e.empNo.toLowerCase().trim() === clean) ||
      (e.id && e.id.toLowerCase().trim() === clean) ||
      (e.qid && e.qid.toLowerCase().trim() === clean)
    );
    if (emp?.email && emp.email.includes('@')) {
      targetEmail = emp.email.toLowerCase().trim();
    } else {
      const ext = externalUsers.find(u =>
        (u.username && u.username.toLowerCase().trim().replace(/^@/, '') === clean) ||
        (u.userCode && u.userCode.toLowerCase().trim() === clean) ||
        (u.id && u.id.toLowerCase().trim() === clean)
      );
      if (ext?.email && ext.email.includes('@')) targetEmail = ext.email.toLowerCase().trim();
      else if (ext?.authEmail && ext.authEmail.includes('@')) targetEmail = ext.authEmail.toLowerCase().trim();
    }
  }

  if (!targetEmail) {
    return {
      success: false,
      message: 'No email address is registered for that ID. Please enter your registered email address or contact HR / Super Admin.'
    };
  }

  try {
    await sendPasswordResetEmail(auth, targetEmail);
    return {
      success: true,
      message: `Password reset link sent to ${targetEmail}. Check your inbox (and spam folder), set your new password, and sign in.`
    };
  } catch (err: any) {
    const code = String(err?.code || '');
    if (code === 'auth/user-not-found') {
      return { success: false, message: `No Cloud Auth login found for ${targetEmail}. Contact HR / Super Admin.` };
    }
    if (code === 'auth/invalid-email') {
      return { success: false, message: `"${targetEmail}" is not a valid email address.` };
    }
    if (code === 'auth/too-many-requests') {
      return { success: false, message: 'Too many reset emails requested. Please wait a few minutes and try again.' };
    }
    return { success: false, message: err?.message || 'Could not send password reset email.' };
  }
}

/**
 * Allows an authenticated Super Admin (`isAdmin()`) to backfill missing `users/{uid}` documents
 * for employees that already have a `firebaseUid`, even before updated firestore.rules are published.
 */
export async function ensureUserProfilesAsAdmin(employees: Employee[]): Promise<void> {
  if (!auth.currentUser || isFirestoreQuotaExhausted()) return;
  const VERIFIED_UIDS_KEY = '__fs_admin_verified_uids_v1';
  let verifiedMap: Record<string, number> = {};
  try {
    const raw = localStorage.getItem(VERIFIED_UIDS_KEY);
    if (raw) verifiedMap = JSON.parse(raw) || {};
  } catch (_) {}

  const nowMs = Date.now();
  const ONE_DAY_MS = 24 * 60 * 60 * 1000;
  let dirty = false;

  for (const emp of employees) {
    const uid = (emp as any)?.firebaseUid;
    if (!uid || typeof uid !== 'string') continue;
    const verifiedAt = Number(verifiedMap[uid] || 0);
    if (verifiedAt && nowMs - verifiedAt < ONE_DAY_MS) continue;
    try {
      const ref = doc(db, 'users', uid);
      const snap = await getDoc(ref);
      if (!snap.exists() || snap.data()?.active === undefined || !snap.data()?.role) {
        const nowIso = new Date().toISOString();
        const docPayload: FirestoreUser = {
          uid,
          email: (emp.email || `${(emp.username || emp.empNo || 'user').toLowerCase()}@anupomtrading.local`).toLowerCase().trim(),
          role: mapUserRoleToFirestoreRole(emp.role),
          departmentId: emp.departmentId || emp.department || '',
          active: emp.loginEnabled !== false,
          employeeId: emp.id,
          empNo: emp.empNo,
          username: emp.username || emp.empNo,
          appRole: emp.role || 'Employee',
          name: emp.name,
          createdAt: snap.exists() ? (snap.data()?.createdAt || nowIso) : nowIso,
          updatedAt: nowIso
        };
        await setDoc(ref, cleanForFirestore(docPayload), { merge: true });
      }
      verifiedMap[uid] = Date.now();
      dirty = true;
    } catch (_) {
      // Stop silently on non-admin or quota issues
    }
  }

  if (dirty) {
    try {
      localStorage.setItem(VERIFIED_UIDS_KEY, JSON.stringify(verifiedMap));
    } catch (_) {}
  }
}

/**
 * Sign out the current user
 */
export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

/**
 * Subscribe to auth state changes
 */
export function onAuthStateChange(callback: (user: FirebaseUser | null) => void) {
  return onAuthStateChanged(auth, callback);
}