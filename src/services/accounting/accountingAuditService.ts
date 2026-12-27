import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  setDoc,
  Transaction,
  WriteBatch,
} from 'firebase/firestore';
import { auth, cleanForFirestore, db, handleFirestoreError, isFirestoreQuotaExhausted, OperationType } from '../../firebase';
import { getQatarDateTimeParts } from '../../utils/qatarDateMoney';
import { AccActor, AccAuditEntityType, AccAuditLog } from './accountingTypes';

const AUDIT_COLLECTION = 'acc_audit_log';

export interface CreateAuditLogInput {
  actor: AccActor;
  action: string;
  entityType: AccAuditEntityType;
  entityId: string;
  summary: string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

function makeAuditId(): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `aud_${Date.now()}_${rand}`;
}

export function buildAuditLogEntry(input: CreateAuditLogInput): AccAuditLog {
  const dt = getQatarDateTimeParts();
  const id = makeAuditId();
  return cleanForFirestore({
    id,
    authUid: auth.currentUser?.uid || '',
    userId: input.actor.userId || 'unknown',
    empNo: input.actor.empNo || '',
    userName: input.actor.userName || 'System User',
    userRole: input.actor.role || '',
    timestamp: new Date().toISOString(),
    qatarTimestamp: `${dt.dd}/${dt.mm}/${dt.yyyy} ${dt.hh}:${dt.mi} AST`,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    summary: input.summary.slice(0, 400),
    before: input.before ?? null,
    after: input.after ?? null,
  });
}

export function addAuditLogToBatch(batch: WriteBatch, input: CreateAuditLogInput): AccAuditLog {
  const entry = buildAuditLogEntry(input);
  const ref = doc(db, AUDIT_COLLECTION, entry.id);
  batch.set(ref, entry);
  return entry;
}

export function setAuditLogInTransaction(tx: Transaction, input: CreateAuditLogInput): AccAuditLog {
  const entry = buildAuditLogEntry(input);
  const ref = doc(db, AUDIT_COLLECTION, entry.id);
  tx.set(ref, entry);
  return entry;
}

export async function recordStandaloneAuditLog(input: CreateAuditLogInput): Promise<AccAuditLog | null> {
  if (isFirestoreQuotaExhausted()) return null;
  const entry = buildAuditLogEntry(input);
  try {
    await setDoc(doc(db, AUDIT_COLLECTION, entry.id), entry);
    return entry;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `${AUDIT_COLLECTION}/${entry.id}`);
    throw err;
  }
}

export async function fetchAuditLogs(maxEntries: number = 150): Promise<AccAuditLog[]> {
  if (isFirestoreQuotaExhausted()) return [];
  try {
    const q = query(
      collection(db, AUDIT_COLLECTION),
      orderBy('timestamp', 'desc'),
      limit(Math.max(1, Math.min(500, maxEntries)))
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => d.data() as AccAuditLog);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, AUDIT_COLLECTION);
    throw err;
  }
}
