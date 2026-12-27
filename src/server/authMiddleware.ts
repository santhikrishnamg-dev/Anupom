/**
 * Firebase ID Token verification middleware for the Express server.
 *
 * Usage:
 *   import { requireAuth, requireRole, requireHR, requireAdmin } from './src/server/authMiddleware';
 *   app.post('/api/tenant/license', requireAuth, requireAdmin, handler);
 */

import { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import * as adminNamespace from 'firebase-admin';
import firebaseConfig from '../../firebase-applet-config.json';

const admin = (adminNamespace as any).default || adminNamespace;

let adminInitialized = false;

const FIREBASE_PROJECT_ID =
  (firebaseConfig as any).projectId ||
  process.env.GOOGLE_CLOUD_PROJECT ||
  process.env.GCLOUD_PROJECT ||
  '';

const FIRESTORE_DATABASE_ID =
  (firebaseConfig as any).firestoreDatabaseId || '(default)';

/**
 * Call this once when the Express server starts.
 * Explicitly binds `projectId` from firebase-applet-config.json so `verifyIdToken`
 * never inherits an unrelated host Cloud Run project ID as the expected `aud` claim.
 */
export function initFirebaseAdmin(): void {
  if (adminInitialized) return;

  try {
    const apps = admin.apps || (adminNamespace as any).apps || [];
    if (apps.length === 0) {
      const credPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
      if (credPath) {
        admin.initializeApp({
          credential: admin.credential.cert(credPath),
          projectId: FIREBASE_PROJECT_ID,
        });
      } else {
        admin.initializeApp({
          projectId: FIREBASE_PROJECT_ID,
        });
      }
    }
    adminInitialized = true;
  } catch (err) {
    console.warn('[authMiddleware] Firebase Admin init notice:', err);
    adminInitialized = true;
  }
}

export interface AuthenticatedRequest extends Request {
  user?: (adminNamespace.auth.DecodedIdToken | Record<string, any>) & { role?: string };
}

function mapUiRoleToServerRole(role: string | undefined): string {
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
    default:
      return 'employee';
  }
}

async function fetchFirestoreDocWithBearer(
  collectionPath: string,
  docId: string,
  idToken: string
): Promise<Record<string, any> | null> {
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(FIREBASE_PROJECT_ID)}/databases/${encodeURIComponent(FIRESTORE_DATABASE_ID)}/documents/${collectionPath}/${encodeURIComponent(docId)}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${idToken}` },
    });
    if (!res.ok) return null;
    const json: any = await res.json();
    const fields = json?.fields;
    if (!fields || typeof fields !== 'object') return null;
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries<any>(fields)) {
      if ('stringValue' in v) out[k] = v.stringValue;
      else if ('booleanValue' in v) out[k] = v.booleanValue;
      else if ('integerValue' in v) out[k] = Number(v.integerValue);
      else if ('doubleValue' in v) out[k] = Number(v.doubleValue);
    }
    return out;
  } catch {
    return null;
  }
}

function resolveRoleFromDirectoryEmail(email: string | undefined): string | undefined {
  if (!email) return undefined;
  const normalized = email.toLowerCase().trim();
  const matchFromList = (list: any[]): any =>
    list.find((e) => {
      if (!e || e.loginEnabled === false) return false;
      const directEmail = (e.email || '').toLowerCase().trim();
      const authEmail = (e.authEmail || '').toLowerCase().trim();
      const uSafe = (e.username || '').toLowerCase().trim().replace(/^@/, '').replace(/[^a-z0-9._-]/g, '');
      const eSafe = (e.empNo || '').toLowerCase().trim().replace(/[^a-z0-9._-]/g, '');
      return (
        (directEmail && directEmail === normalized) ||
        (authEmail && authEmail === normalized) ||
        (uSafe && `${uSafe}@anupomtrading.local` === normalized) ||
        (eSafe && `${eSafe}@anupomtrading.local` === normalized)
      );
    });

  try {
    const credPath = path.join(process.cwd(), 'data-backup', 'employee-credentials.json');
    if (fs.existsSync(credPath)) {
      const rawCred = JSON.parse(fs.readFileSync(credPath, 'utf-8'));
      const records = Array.isArray(rawCred?.records) ? rawCred.records : [];
      const credMatch = matchFromList(records);
      if (credMatch) return mapUiRoleToServerRole(credMatch.role);
    }
  } catch {
    // non-fatal
  }

  try {
    const backupPath = path.join(process.cwd(), 'data-backup', 'central-ledger-backup.json');
    if (fs.existsSync(backupPath)) {
      const rawBackup = JSON.parse(fs.readFileSync(backupPath, 'utf-8'));
      const emps = Array.isArray(rawBackup?.employees) ? rawBackup.employees : [];
      const empMatch = matchFromList(emps);
      if (empMatch) return mapUiRoleToServerRole(empMatch.role);
    }
  } catch {
    // non-fatal
  }

  return undefined;
}

/**
 * Verifies the Firebase ID token from the Authorization: Bearer <token> header.
 * On success attaches the decoded token to req.user.
 */
export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Missing or invalid Authorization header. Expected: Bearer <Firebase ID token>',
    });
    return;
  }

  const idToken = header.slice(7).trim();
  if (!idToken || idToken === 'null' || idToken === 'undefined' || idToken.split('.').length !== 3) {
    res.status(401).json({ error: 'Invalid authentication token format' });
    return;
  }

  try {
    initFirebaseAdmin();
    // Only invoke Identity Toolkit checkRevoked when explicit service-account credentials are configured
    const checkRevoked = Boolean(process.env.GOOGLE_APPLICATION_CREDENTIALS);
    const decoded = await admin.auth().verifyIdToken(idToken, checkRevoked);
    let role = (decoded.role || (decoded as any).claims?.role) as string | undefined;
    let isActive = true;

    // Resolve role from Firestore 'users' collection if not embedded in custom claims
    if (!role && decoded.uid) {
      if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
        try {
          const userDoc = await admin.firestore().collection('users').doc(decoded.uid).get();
          if (userDoc.exists) {
            const data = userDoc.data();
            if (data?.active === false) isActive = false;
            role = data?.role;
          }
        } catch (dbErr) {
          console.warn('[authMiddleware] Could not read user role from Firestore:', dbErr);
        }
      } else {
        const userDoc = await fetchFirestoreDocWithBearer('users', decoded.uid, idToken);
        if (userDoc) {
          if (userDoc.active === false) isActive = false;
          if (typeof userDoc.role === 'string' && userDoc.role) {
            role = userDoc.role;
          }
        }
      }

      if (!isActive) {
        res.status(403).json({ error: 'Account deactivated in Firestore' });
        return;
      }

      // Check one-time bootstrap admin record (users/admin_init)
      if (!role) {
        const adminInit = await fetchFirestoreDocWithBearer('users', 'admin_init', idToken);
        if (
          adminInit &&
          (adminInit.adminUid === decoded.uid ||
            (adminInit.adminEmail &&
              decoded.email &&
              String(adminInit.adminEmail).toLowerCase() === decoded.email.toLowerCase()))
        ) {
          role = 'admin';
        }
      }

      // Fallback to verified corporate email role mapping when users/{uid} doc isn't created yet
      if (!role && decoded.email) {
        role = resolveRoleFromDirectoryEmail(decoded.email);
      }
    }

    const hasSuperAdminClaim =
      decoded.superAdmin === true || (decoded as any).claims?.superAdmin === true;
    if (hasSuperAdminClaim) {
      role = 'admin';
    }

    req.user = { ...decoded, role: role || 'employee' };
    next();
  } catch (err: any) {
    console.warn('[authMiddleware] Token verification failed:', err.code || err.message);
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

/**
 * Restricts access to callers whose custom claim "role" is in the allowed list.
 * Must be used AFTER requireAuth.
 *
 * Example: requireRole('admin', 'hr')
 */
export function requireRole(...allowedRoles: string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: 'Not authenticated' });
      return;
    }

    const role = (user.role || (user as any).claims?.role || '') as string;
    if (!allowedRoles.includes(role)) {
      res.status(403).json({
        error: 'Insufficient permissions',
        required: allowedRoles,
        actual: role || '(none)',
      });
      return;
    }
    next();
  };
}

/**
 * Convenience: require any HR-level role (admin or hr)
 */
export const requireHR = requireRole('admin', 'hr');

/**
 * Convenience: require full administrator
 */
export const requireAdmin = requireRole('admin');