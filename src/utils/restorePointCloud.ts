/**
 * Cloud storage for full database restore point snapshots.
 * 
 * Snapshots hold the complete database state and can easily exceed 500 KB - 2 MB.
 * Rather than putting oversized snapshots into browser localStorage (which is capped at ~5 MB),
 * or exceeding single Firestore document limits (1 MiB), snapshots are:
 *   1. Optionally compressed via Gzip + Base64
 *   2. Chunked into sub-documents of ~500 KB
 *   3. Stored in the `system_restore_point_chunks` collection
 *   4. Reassembled and decompressed seamlessly when restoring or downloading.
 */
import { doc, setDoc, getDoc, deleteDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, isFirestoreQuotaExhausted } from '../firebase';

const COLLECTION = 'system_restore_point_chunks';
const CHUNK_CHAR_SIZE = 500_000; // Safe chunk size (Firestore limit is 1,048,576 bytes)

export interface UploadRestorePointResult {
  chunkCount: number;
  encoding: 'gzip-b64' | 'json';
  rawBytes: number;
}

async function compressString(str: string): Promise<{ data: string; encoding: 'gzip-b64' | 'json' }> {
  if (typeof CompressionStream !== 'undefined' && typeof btoa !== 'undefined') {
    try {
      const stream = new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'));
      const res = new Response(stream);
      const arrayBuf = await res.arrayBuffer();
      const bytes = new Uint8Array(arrayBuf);
      let binary = '';
      const len = bytes.byteLength;
      for (let i = 0; i < len; i += 8192) {
        binary += String.fromCharCode(...bytes.subarray(i, Math.min(i + 8192, len)));
      }
      return { data: btoa(binary), encoding: 'gzip-b64' };
    } catch (_) {
      // Fallback to plain JSON string
    }
  }
  return { data: str, encoding: 'json' };
}

async function decompressString(data: string, encoding: 'gzip-b64' | 'json'): Promise<string> {
  if (encoding === 'gzip-b64' && typeof DecompressionStream !== 'undefined' && typeof atob !== 'undefined') {
    const binary = atob(data);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    const res = new Response(stream);
    return await res.text();
  }
  return data;
}

export async function uploadRestorePointData(
  restorePointId: string,
  data: any
): Promise<UploadRestorePointResult> {
  if (isFirestoreQuotaExhausted()) {
    throw Object.assign(new Error('Firestore daily quota paused'), { code: 'resource-exhausted' });
  }
  const jsonStr = JSON.stringify(data);
  const rawBytes = jsonStr.length * 2;

  const { data: processedStr, encoding } = await compressString(jsonStr);

  const chunks: string[] = [];
  for (let i = 0; i < processedStr.length; i += CHUNK_CHAR_SIZE) {
    chunks.push(processedStr.slice(i, i + CHUNK_CHAR_SIZE));
  }

  const chunkCount = chunks.length;

  for (let idx = 0; idx < chunkCount; idx++) {
    if (isFirestoreQuotaExhausted()) {
      throw Object.assign(new Error('Firestore daily quota paused'), { code: 'resource-exhausted' });
    }
    const chunkId = `${restorePointId}_chunk_${idx}`;
    try {
      await setDoc(doc(db, COLLECTION, chunkId), {
        id: chunkId,
        restorePointId,
        chunkIndex: idx,
        totalChunks: chunkCount,
        encoding,
        payload: chunks[idx],
        updatedAt: Date.now()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `${COLLECTION}/${chunkId}`);
      throw err;
    }
  }

  return {
    chunkCount,
    encoding,
    rawBytes
  };
}

export async function downloadRestorePointData(
  restorePointId: string,
  chunkCount: number,
  encoding: 'gzip-b64' | 'json' = 'gzip-b64'
): Promise<any | null> {
  if (!chunkCount || chunkCount <= 0) return null;

  const chunkPromises = [];
  for (let idx = 0; idx < chunkCount; idx++) {
    const chunkId = `${restorePointId}_chunk_${idx}`;
    chunkPromises.push(getDoc(doc(db, COLLECTION, chunkId)));
  }

  const snapshots = await Promise.all(chunkPromises);
  const parts: string[] = [];

  for (let idx = 0; idx < snapshots.length; idx++) {
    const snap = snapshots[idx];
    if (!snap.exists()) {
      throw new Error(`Missing chunk #${idx} for restore point "${restorePointId}"`);
    }
    const snapData = snap.data();
    parts.push(snapData?.payload || '');
  }

  const combined = parts.join('');
  const decompressed = await decompressString(combined, encoding);
  return JSON.parse(decompressed);
}

export async function deleteRestorePointData(
  restorePointId: string,
  chunkCount: number
): Promise<void> {
  if (!chunkCount || chunkCount <= 0 || isFirestoreQuotaExhausted()) return;
  const deletePromises = [];
  for (let idx = 0; idx < chunkCount; idx++) {
    const chunkId = `${restorePointId}_chunk_${idx}`;
    deletePromises.push(
      deleteDoc(doc(db, COLLECTION, chunkId)).catch((err) => {
        handleFirestoreError(err, OperationType.DELETE, `${COLLECTION}/${chunkId}`);
      })
    );
  }
  await Promise.all(deletePromises);
}
