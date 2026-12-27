import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  query,
  where,
  Query,
  QuerySnapshot,
  DocumentData
} from 'firebase/firestore';
import { db, cleanForFirestore, handleFirestoreError, OperationType, isFirestoreQuotaExhausted, isFirestoreFatalFailure } from '../firebase';
import { onSnapshot } from '../utils/resilientSnapshot';
import { canonicalStableStringify } from './firestoreSyncService';
import { Employee } from '../types';

export interface EmpChange {
  type: 'added' | 'modified' | 'removed';
  doc: Employee;
  id: string;
}

export interface EmpSnapshotEvent {
  fromCache: boolean;
  all: Employee[];
  changes: EmpChange[];
  /** Ids that were deleted (soft-delete markers) so no device can resurrect them */
  deletedIds: Set<string>;
}

const EMP_META_KEYS = new Set(['_updatedAt', '_deleted', 'updatedAt']);

/**
 * Creates a deterministic fingerprint for an employee record
 * so we can quickly detect actual content modifications while ignoring timestamp changes.
 */
export function empSignature(emp: any): string {
  if (!emp) return '';
  try {
    return canonicalStableStringify(emp, EMP_META_KEYS);
  } catch (_) {
    return `${emp.id || ''}_${emp.updatedAt || ''}_${emp.name || ''}_${emp.status || ''}`;
  }
}

/**
 * Safely reads the last-modified time (epoch ms) of an employee record.
 * Handles numbers, ISO strings and Firestore Timestamp objects; never returns NaN.
 * (Firestore serverTimestamp() fields arrive as Timestamp objects - Date.parse() on
 * those gives NaN, which previously made stale cloud data win over newer local edits.)
 */
export function empTime(e: any): number {
  if (!e) return 0;
  const cands = [e._updatedAt, e.updatedAt];
  for (const v of cands) {
    if (v === undefined || v === null) continue;
    let ms = 0;
    if (typeof v === 'number') ms = v;
    else if (typeof v === 'string') ms = Date.parse(v);
    else if (typeof v?.toMillis === 'function') ms = v.toMillis();
    else if (typeof v?.seconds === 'number') ms = v.seconds * 1000;
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  return 0;
}

/**
 * Subscribes to live employee updates from Cloud Firestore 'employees' collection
 */
export function subscribeEmployees(
  onSnapshotCallback: (ev: EmpSnapshotEvent) => void,
  onError?: (err: Error) => void,
  options?: { sinceMs?: number }
): () => void {
  if (isFirestoreQuotaExhausted() || isFirestoreFatalFailure()) {
    return () => {};
  }
  const baseRef = collection(db, 'employees');
  const sinceMs = options?.sinceMs;
  const colRef: Query<DocumentData> =
    typeof sinceMs === 'number' && sinceMs > 0
      ? query(baseRef, where('_updatedAt', '>', sinceMs))
      : baseRef;
  try {
    return onSnapshot(
      colRef,
      // includeMetadataChanges is REQUIRED: with the offline cache the first snapshot is
      // "fromCache". Without this option Firestore never fires the follow-up "from server"
      // snapshot when nothing differs, so live sync would never switch on.
      { includeMetadataChanges: true },
      (snapshot: QuerySnapshot<DocumentData>) => {
        const all: Employee[] = [];
        const deletedIds = new Set<string>();
        snapshot.forEach(docSnap => {
          const data: any = docSnap.data();
          if (data && data._deleted === true) {
            deletedIds.add(docSnap.id);
            return;
          }
          all.push({ id: docSnap.id, ...data } as Employee);
        });

        const changes: EmpChange[] = snapshot.docChanges().map(ch => {
          const data: any = ch.doc.data();
          const isTomb = !!(data && data._deleted === true);
          return {
            type: (isTomb ? 'removed' : ch.type) as EmpChange['type'],
            id: ch.doc.id,
            doc: { id: ch.doc.id, ...data } as Employee
          };
        });

        onSnapshotCallback({
          fromCache: snapshot.metadata.fromCache,
          all,
          changes,
          deletedIds
        });
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'employees');
        if (onError) onError(error);
      }
    );
  } catch (error: any) {
    handleFirestoreError(error, OperationType.LIST, 'employees');
    if (onError) onError(error);
    return () => {};
  }
}

/**
 * Pushes a single employee document directly to Firestore 'employees' collection
 */
export async function pushEmployeeDoc(emp: Employee, at: number): Promise<void> {
  if (isFirestoreQuotaExhausted()) return;
  if (!emp || !emp.id) return;
  const docRef = doc(db, 'employees', String(emp.id));
  try {
    const sanitized = cleanForFirestore({
      ...emp,
      _updatedAt: at,
      _deleted: false,
      updatedAt: new Date(at).toISOString()
    });
    await setDoc(docRef, sanitized, { merge: true });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `employees/${emp.id}`);
    if (isFirestoreQuotaExhausted()) return;
    throw error;
  }
}

/**
 * Deletes a single employee document from Firestore 'employees' collection
 */
export async function deleteEmployeeDoc(id: string): Promise<void> {
  if (isFirestoreQuotaExhausted()) return;
  if (!id) return;
  const docRef = doc(db, 'employees', String(id));
  try {
    // Soft-delete: leave a tiny tombstone (replaces the whole document) so other
    // browsers/devices that still hold this employee locally don't push it back.
    const at = Date.now();
    await setDoc(docRef, { id: String(id), _deleted: true, _updatedAt: at, updatedAt: new Date(at).toISOString() });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `employees/${id}`);
    if (isFirestoreQuotaExhausted()) return;
    throw error;
  }
}

/**
 * Initial startup reconciliation between local employee state and remote cloud collection.
 */
export function reconcileFirst(
  localList: Employee[],
  remoteList: Employee[],
  options: { hadLocalData: boolean; browserEditedAt: number; deletedIds?: Set<string> }
): {
  next?: Employee[];
  sigs: Map<string, string>;
  times: Map<string, number>;
} {
  const sigs = new Map<string, string>();
  const times = new Map<string, number>();

  // 1. Cloud collection is empty
  if (!remoteList || remoteList.length === 0) {
    // If browser already had saved local employees, keep them so the push effect uploads them
    if (options.hadLocalData && localList && localList.length > 0) {
      const keep = options.deletedIds ? localList.filter(e => !options.deletedIds!.has(e.id)) : localList;
      if (keep.length !== localList.length) {
        keep.forEach(e => times.set(e.id, options.browserEditedAt || Date.now()));
        return { next: keep, sigs, times };
      }
      localList.forEach(e => {
        times.set(e.id, options.browserEditedAt || Date.now());
        // Deliberately do not set sigs so the push effect sees a delta and pushes to cloud
      });
      return { sigs, times };
    }
    return { sigs, times };
  }

  // 2. Cloud has data, but local had no previous data or was empty
  if (!options.hadLocalData || !localList || localList.length === 0) {
    remoteList.forEach(e => {
      const sig = empSignature(e);
      const at = empTime(e) || Date.now();
      sigs.set(e.id, sig);
      times.set(e.id, at);
    });
    return { next: remoteList, sigs, times };
  }

  // 3. Both local and remote have data: merge by ID and timestamp
  const localMap = new Map<string, Employee>();
  localList.forEach(e => localMap.set(e.id, e));

  const merged: Employee[] = [];
  const processedIds = new Set<string>();

  remoteList.forEach(remoteEmp => {
    processedIds.add(remoteEmp.id);
    const localEmp = localMap.get(remoteEmp.id);

    if (!localEmp) {
      // Cloud has an employee not present locally
      merged.push(remoteEmp);
      sigs.set(remoteEmp.id, empSignature(remoteEmp));
      const at = empTime(remoteEmp) || Date.now();
      times.set(remoteEmp.id, at);
    } else {
      // Exists in both: compare edit timestamps
      const remoteTime = empTime(remoteEmp);
      const localTime = empTime(localEmp);

      if (localTime > remoteTime && localTime > 0) {
        // Local is strictly newer; keep local version and prepare to push to cloud
        merged.push(localEmp);
        times.set(localEmp.id, localTime);
      } else {
        // Remote is newer or equal; accept remote version (preserve local photo if remote lacks it)
        const withPhoto = (!remoteEmp.photoUrl && localEmp.photoUrl)
          ? { ...remoteEmp, photoUrl: localEmp.photoUrl }
          : remoteEmp;
        merged.push(withPhoto);
        sigs.set(remoteEmp.id, empSignature(withPhoto));
        times.set(remoteEmp.id, remoteTime || Date.now());
      }
    }
  });

  // Include any local employees that were not in the remote collection yet
  localList.forEach(localEmp => {
    if (options.deletedIds && options.deletedIds.has(localEmp.id)) return; // deleted on another device
    if (!processedIds.has(localEmp.id)) {
      merged.push(localEmp);
      times.set(localEmp.id, empTime(localEmp) || Date.now());
      // Not in sigs, so push effect will upload it to cloud
    }
  });

  return { next: merged, sigs, times };
}

/**
 * Applies an incremental document change from Firestore to the local employee list.
 */
export function applyRemoteChange(
  list: Employee[],
  change: EmpChange,
  sigs: Map<string, string>,
  times: Map<string, number>
): Employee[] | null {
  if (!change || !change.id) return null;

  if (change.type === 'removed') {
    sigs.delete(change.id);
    times.delete(change.id);
    const exists = list.some(e => e.id === change.id);
    if (!exists) return null;
    return list.filter(e => e.id !== change.id);
  }

  // 'added' or 'modified'
  const remoteSig = empSignature(change.doc);
  // Check if this update matches our last pushed signature (echo of our own write)
  if (sigs.get(change.id) === remoteSig) {
    return null;
  }

  const remoteTime = empTime(change.doc);
  sigs.set(change.id, remoteSig);
  times.set(change.id, remoteTime || Date.now());

  const index = list.findIndex(e => e.id === change.id);
  if (index >= 0) {
    const nextList = [...list];
    // Preserve local photo if remote lacks it
    const existing = list[index];
    const incoming = change.doc;
    const finalDoc = (!incoming.photoUrl && existing.photoUrl)
      ? { ...incoming, photoUrl: existing.photoUrl }
      : incoming;
    nextList[index] = finalDoc;
    return nextList;
  } else {
    return [...list, change.doc];
  }
}

/**
 * Compresses very large embedded data URL photos down to lightweight dimensions
 * so that individual Firestore employee documents remain well under the 1MB limit.
 */
export async function compressDataUrlImage(
  dataUrl: string,
  maxWidth = 300,
  maxHeight = 300,
  quality = 0.7
): Promise<string> {
  if (typeof window === 'undefined' || !dataUrl || !dataUrl.startsWith('data:image')) {
    return dataUrl;
  }

  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width <= maxWidth && height <= maxHeight && dataUrl.length < 80000) {
            return resolve(dataUrl);
          }

          if (width > maxWidth || height > maxHeight) {
            if (width / height > maxWidth / maxHeight) {
              height = Math.round((height * maxWidth) / width);
              width = maxWidth;
            } else {
              width = Math.round((width * maxHeight) / height);
              height = maxHeight;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(dataUrl);

          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const compressed = canvas.toDataURL('image/jpeg', quality);
          resolve(compressed.length < dataUrl.length ? compressed : dataUrl);
        } catch (_) {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    } catch (_) {
      resolve(dataUrl);
    }
  });
}
