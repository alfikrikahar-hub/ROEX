/**
 * Compresses an image file client-side and stores it as a compact JPEG data URL
 * so photos persist locally in the browser without requiring Firebase Auth or Storage.
 */
async function compressImageToDataUrl(
  file: File,
  maxDimension = 960,
  quality = 0.68
): Promise<{ dataUrl: string; sizeBytes: number }> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        resolve({ dataUrl: result, sizeBytes: file.size });
      };
      reader.onerror = () => reject(new Error('Failed to read selected file.'));
      reader.readAsDataURL(file);
      return;
    }

    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        if (width >= height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Unable to process image in this browser.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      const approxBytes = Math.round((dataUrl.length * 3) / 4);
      resolve({ dataUrl, sizeBytes: approxBytes });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unable to decode image file.'));
    };
    img.src = objectUrl;
  });
}

export interface UploadedFileResult {
  storagePath: string;
  downloadUrl: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

export async function uploadEvidencePhoto(
  file: File,
  folderPath: string
): Promise<UploadedFileResult> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const stamp = Date.now();
  const storagePath = `local/${folderPath}/${stamp}_${safeName.replace(/\.[^.]+$/, '')}.jpg`;

  const { dataUrl, sizeBytes } = await compressImageToDataUrl(file);

  return {
    storagePath,
    downloadUrl: dataUrl,
    fileName: safeName,
    contentType: 'image/jpeg',
    sizeBytes,
  };
}

export async function deleteEvidenceFile(_storagePath: string): Promise<void> {
  // Local data URLs are removed when the photoEvidence record is deleted.
}
