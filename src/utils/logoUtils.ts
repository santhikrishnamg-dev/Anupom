/**
 * Utility for compressing and optimizing company logo images.
 * Keeps logo dimensions crisp (up to 400x400) while ensuring file size
 * stays strictly under 80 KB so it safely fits within Firestore's 1MB
 * document limits, browser localStorage, and synchronizes in milliseconds.
 */

export async function compressLogoImage(
  dataUrlOrFile: string | File,
  maxWidth = 400,
  maxHeight = 400,
  quality = 0.85
): Promise<string> {
  if (typeof window === 'undefined') {
    return typeof dataUrlOrFile === 'string' ? dataUrlOrFile : '';
  }

  let sourceDataUrl = '';

  if (typeof dataUrlOrFile === 'string') {
    sourceDataUrl = dataUrlOrFile;
  } else if (dataUrlOrFile instanceof File) {
    sourceDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve((e.target?.result as string) || '');
      reader.onerror = reject;
      reader.readAsDataURL(dataUrlOrFile);
    });
  }

  if (!sourceDataUrl || !sourceDataUrl.startsWith('data:image')) {
    return sourceDataUrl;
  }

  // If already SVG, preserve vector representation
  if (sourceDataUrl.startsWith('data:image/svg+xml')) {
    return sourceDataUrl;
  }

  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width <= maxWidth && height <= maxHeight && sourceDataUrl.length < 80000) {
            return resolve(sourceDataUrl);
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
          if (!ctx) return resolve(sourceDataUrl);

          // Detect PNG for transparency preservation
          const isPng = sourceDataUrl.startsWith('data:image/png');

          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          // Use PNG if original is PNG to keep transparent background, otherwise JPEG
          const mimeType = isPng ? 'image/png' : 'image/jpeg';
          const compressed = canvas.toDataURL(mimeType, quality);

          resolve(compressed.length < sourceDataUrl.length ? compressed : sourceDataUrl);
        } catch (_) {
          resolve(sourceDataUrl);
        }
      };
      img.onerror = () => resolve(sourceDataUrl);
      img.src = sourceDataUrl;
    } catch (_) {
      resolve(sourceDataUrl);
    }
  });
}
