import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { storage } from '../firebase';

/**
 * Compresses an image to max dimensions (default 800px) and JPEG quality (0.7)
 * to comply with Firebase Storage optimization and avoid bloat.
 */
export async function compressImage(
  input: File | Blob | string,
  maxWidth = 800,
  maxHeight = 800,
  quality = 0.7
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    // If input is non-image (e.g. PDF), return original Blob if possible
    if (input instanceof File && input.type === 'application/pdf') {
      return resolve(input);
    }

    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = () => {
      let { width, height } = img;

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
      if (!ctx) {
        return reject(new Error('Canvas 2D context unavailable'));
      }

      // Fill white background for transparent images converted to JPEG
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      canvas.toBlob(
        (blob) => {
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Canvas toBlob compression failed'));
          }
        },
        'image/jpeg',
        quality
      );
    };

    img.onerror = (e) => reject(new Error(`Failed to load image for compression: ${e}`));

    if (typeof input === 'string') {
      img.src = input;
    } else {
      const reader = new FileReader();
      reader.onload = (e) => {
        img.src = e.target?.result as string;
      };
      reader.onerror = (e) => reject(e);
      reader.readAsDataURL(input);
    }
  });
}

/**
 * Uploads a file/blob to Firebase Storage and returns its download URL and storage path.
 */
export async function uploadFileToStorage(
  storagePath: string,
  fileOrBlob: File | Blob | string,
  contentType = 'image/jpeg'
): Promise<{ downloadURL: string; storagePath: string }> {
  let blobToUpload: Blob;

  if (typeof fileOrBlob === 'string') {
    // Base64 string or data URL
    if (fileOrBlob.startsWith('data:image/') || fileOrBlob.startsWith('data:application/pdf')) {
      const compressed = await compressImage(fileOrBlob);
      blobToUpload = compressed;
    } else {
      // Raw string -> convert to Blob
      blobToUpload = new Blob([fileOrBlob], { type: contentType });
    }
  } else if (fileOrBlob.type.startsWith('image/')) {
    blobToUpload = await compressImage(fileOrBlob);
  } else {
    blobToUpload = fileOrBlob;
  }

  const storageRef = ref(storage, storagePath);
  const metadata = {
    contentType: blobToUpload.type || contentType,
    customMetadata: {
      uploadedAt: new Date().toISOString()
    }
  };

  await uploadBytes(storageRef, blobToUpload, metadata);
  const downloadURL = await getDownloadURL(storageRef);

  return { downloadURL, storagePath };
}

/**
 * Deletes a file from Firebase Storage
 */
export async function deleteFileFromStorage(storagePath: string): Promise<void> {
  try {
    const storageRef = ref(storage, storagePath);
    await deleteObject(storageRef);
  } catch (error) {
    console.warn(`Storage delete note for path ${storagePath}:`, error);
  }
}
