import type { AttachedChatImage } from './chat.types';

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_DIMENSION_PX = 1600;

export function extractImageFileFromTransfer(dt: DataTransfer | null | undefined): File | null {
  if (!dt) return null;
  if (dt.items) {
    for (let i = 0; i < dt.items.length; i += 1) {
      const item = dt.items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) return file;
      }
    }
  }
  if (dt.files) {
    for (let i = 0; i < dt.files.length; i += 1) {
      const file = dt.files[i];
      if (file.type.startsWith('image/')) return file;
    }
  }
  return null;
}

/**
 * Converts any uploaded, pasted, or dropped image file into a clean PNG data URL
 * (clamped to MAX_DIMENSION_PX) so all vision providers accept it uniformly.
 */
export async function imageFileToPngAttachment(file: File): Promise<AttachedChatImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Only image files (PNG, JPG, WebP, GIF) can be attached.');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Image is too large (max 15 MB).');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const name = file.name?.trim() || 'pasted-image.png';

  try {
    const img = await loadHtmlImage(rawDataUrl);
    const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { dataUrl: rawDataUrl, name, width, height };
    }
    ctx.drawImage(img, 0, 0, width, height);
    return {
      dataUrl: canvas.toDataURL('image/png'),
      name,
      width,
      height,
    };
  } catch {
    if (file.type === 'image/png') {
      return { dataUrl: rawDataUrl, name };
    }
    throw new Error('Could not decode that image file.');
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image decode failed.'));
    img.src = src;
  });
}
