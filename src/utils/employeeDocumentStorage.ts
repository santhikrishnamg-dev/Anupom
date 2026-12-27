import { auth } from '../firebase';
import { compressImage, uploadFileToStorage } from '../services/storageService';
import { EmployeeDocument } from '../types';

export interface ProcessedEmployeeDocFile {
  fileName: string;
  fileType: string;
  fileSize: number;
  fileUrl?: string;
  fileDataUrl?: string;
  storagePath?: string;
}

export function formatDocumentFileSize(bytes?: string | number): string {
  if (bytes === undefined || bytes === null || bytes === '') return '';
  if (typeof bytes === 'string' && !/^\d+$/.test(bytes.trim())) return bytes;
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '';
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function sanitizeFileName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_');
}

/**
 * Processes and saves an uploaded employee document file.
 * Uses Firebase Storage (/employees/{employeeId}/{fileName}) for signed-in sessions
 * on images/PDFs under 5 MB, and falls back gracefully to compressed Data URL
 * within Firestore's document size budget when offline or for smaller files.
 */
export async function processAndSaveEmployeeDocumentFile(
  employeeId: string,
  docId: string,
  file: File
): Promise<ProcessedEmployeeDocFile> {
  const safeName = sanitizeFileName(file.name || 'document');
  const mimeType = file.type || (safeName.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/octet-stream');
  const isImage = mimeType.startsWith('image/');
  const isPdf = mimeType === 'application/pdf' || safeName.toLowerCase().endsWith('.pdf');
  const isStorageAllowedType = isImage || isPdf;

  if (file.size > 5 * 1024 * 1024) {
    throw new Error('File exceeds 5 MB maximum upload size. Please upload a smaller file.');
  }

  // Try Firebase Storage first if signed in and file type matches storage.rules
  if (auth.currentUser && isStorageAllowedType) {
    try {
      const storagePath = `employees/${sanitizeFileName(employeeId)}/${sanitizeFileName(docId)}_${safeName}`;
      const uploaded = await Promise.race([
        uploadFileToStorage(storagePath, file, mimeType),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Storage upload timeout')), 12000))
      ]);
      return {
        fileName: file.name,
        fileType: mimeType,
        fileSize: file.size,
        fileUrl: uploaded.downloadURL,
        storagePath: uploaded.storagePath
      };
    } catch (storageErr) {
      console.warn('[EmployeeDocumentStorage] Cloud Storage fallback to embedded file:', storageErr);
    }
  }

  // Embedded DataURL path (compress images to keep under Firestore 1 MiB limit)
  if (isImage) {
    const compressedBlob = await compressImage(file, 1200, 1200, 0.72);
    const dataUrl = await readFileAsDataUrl(compressedBlob);
    if (dataUrl.length > 750_000) {
      const smallerBlob = await compressImage(file, 900, 900, 0.55);
      const smallerUrl = await readFileAsDataUrl(smallerBlob);
      return {
        fileName: file.name,
        fileType: 'image/jpeg',
        fileSize: smallerBlob.size,
        fileDataUrl: smallerUrl
      };
    }
    return {
      fileName: file.name,
      fileType: 'image/jpeg',
      fileSize: compressedBlob.size,
      fileDataUrl: dataUrl
    };
  }

  if (file.size > 650 * 1024) {
    throw new Error(
      'This file is larger than 650 KB and cloud storage upload is currently offline. Please compress the file under 650 KB or sign in with Firebase sync active.'
    );
  }

  const dataUrl = await readFileAsDataUrl(file);
  return {
    fileName: file.name,
    fileType: mimeType,
    fileSize: file.size,
    fileDataUrl: dataUrl
  };
}

export function triggerEmployeeDocumentDownload(doc: EmployeeDocument): void {
  const sourceUrl = doc.fileDataUrl || doc.fileUrl;
  if (!sourceUrl) return;
  const link = document.createElement('a');
  link.href = sourceUrl;
  link.download = doc.fileName || `${doc.docType || 'document'}_${doc.empNo || doc.employeeId}.pdf`;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
