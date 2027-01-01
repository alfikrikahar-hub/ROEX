import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { storage } from './firebase';

/**
 * Compresses an image file client-side before uploading to Firebase Storage
 * so mobile camera captures upload reliably and rapidly on cellular networks.
 */
async function compressImage(file: File, maxDimension = 1440, quality = 0.78): Promise<Blob> {
  if (!file.type.startsWith('image/')) {
    return file;
  }

  return new Promise((resolve) => {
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
        resolve(file);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          resolve(blob || file);
        },
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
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
  const storagePath = `evidence/${folderPath}/${stamp}_${safeName.replace(/\.[^.]+$/, '')}.jpg`;

  const compressed = await compressImage(file);
  const storageRef = ref(storage, storagePath);
  await uploadBytes(storageRef, compressed, { contentType: 'image/jpeg' });
  const downloadUrl = await getDownloadURL(storageRef);

  return {
    storagePath,
    downloadUrl,
    fileName: safeName,
    contentType: 'image/jpeg',
    sizeBytes: compressed.size,
  };
}

export async function deleteEvidenceFile(storagePath: string): Promise<void> {
  try {
    const storageRef = ref(storage, storagePath);
    await deleteObject(storageRef);
  } catch (err) {
    console.warn('Storage file delete skipped:', err);
  }
}
