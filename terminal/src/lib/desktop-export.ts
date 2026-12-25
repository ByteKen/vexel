import { extractErrorMessage, isTauriRuntime } from '@/lib/bridge/mt5-client';
import { useAppPermissionsStore } from '@/stores/app-permissions-state';

export interface DesktopExportResult {
  status: 'saved' | 'cancelled' | 'denied' | 'error';
  path?: string;
  error?: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
}

async function saveViaNativeDialog(filename: string, contentBase64: string): Promise<DesktopExportResult | null> {
  if (!isTauriRuntime()) return null;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    const savedPath = await invoke<string | null>('save_exported_file', {
      defaultName: filename,
      contentBase64,
    });
    return savedPath ? { status: 'saved', path: savedPath } : { status: 'cancelled' };
  } catch (err) {
    return { status: 'error', error: extractErrorMessage(err) };
  }
}

/** Exports UTF-8 text via native Save dialog on desktop (Windows/macOS/Linux), or Blob download on web. */
export async function exportTextFile(
  content: string,
  filename: string,
  mimeType = 'text/plain;charset=utf-8',
): Promise<DesktopExportResult> {
  const allowed = await useAppPermissionsStore.getState().requestPermission('file_export', filename);
  if (!allowed) return { status: 'denied' };

  const encoded = new TextEncoder().encode(content);
  const nativeRes = await saveViaNativeDialog(filename, bytesToBase64(encoded));
  if (nativeRes) return nativeRes;

  try {
    triggerBrowserDownload(new Blob([encoded], { type: mimeType }), filename);
    return { status: 'saved' };
  } catch (err) {
    return { status: 'error', error: extractErrorMessage(err) };
  }
}

/** Exports a data URL (`data:image/png;base64,...`) via native Save dialog on desktop, or Blob download on web. */
export async function exportDataUrlFile(dataUrl: string, filename: string): Promise<DesktopExportResult> {
  const allowed = await useAppPermissionsStore.getState().requestPermission('file_export', filename);
  if (!allowed) return { status: 'denied' };

  const comma = dataUrl.indexOf(',');
  const header = comma > 0 ? dataUrl.slice(0, comma) : '';
  const isBase64 = comma > 0 && header.includes(';base64');
  const b64 = isBase64 ? dataUrl.slice(comma + 1) : '';
  const mime = /^data:([^;,]+)/i.exec(header)?.[1] ?? 'application/octet-stream';

  if (isBase64) {
    const nativeRes = await saveViaNativeDialog(filename, b64);
    if (nativeRes) return nativeRes;
    try {
      triggerBrowserDownload(new Blob([base64ToBytes(b64)], { type: mime }), filename);
      return { status: 'saved' };
    } catch (err) {
      return { status: 'error', error: extractErrorMessage(err) };
    }
  }

  try {
    const res = await fetch(dataUrl);
    triggerBrowserDownload(await res.blob(), filename);
    return { status: 'saved' };
  } catch (err) {
    return { status: 'error', error: extractErrorMessage(err) };
  }
}
