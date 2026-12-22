import { isTauriRuntime } from '@/lib/bridge/mt5-client';
import { isWindowsDesktop } from '@/lib/platform';

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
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

async function saveViaNativeDialog(filename: string, contentBase64: string): Promise<boolean> {
  if (!isTauriRuntime() || isWindowsDesktop()) return false;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke<string | null>('save_exported_file', {
      defaultName: filename,
      contentBase64,
    });
    return true;
  } catch {
    return false;
  }
}

/** Exports UTF-8 text via native Save dialog on macOS/Linux desktop, or Blob download on Windows/web. */
export async function exportTextFile(
  content: string,
  filename: string,
  mimeType = 'text/plain;charset=utf-8',
): Promise<void> {
  const encoded = new TextEncoder().encode(content);
  if (await saveViaNativeDialog(filename, bytesToBase64(encoded))) return;
  triggerBrowserDownload(new Blob([encoded], { type: mimeType }), filename);
}

/** Exports a data URL (`data:image/png;base64,...`) via native Save dialog on macOS/Linux desktop, or Blob download. */
export async function exportDataUrlFile(dataUrl: string, filename: string): Promise<void> {
  const comma = dataUrl.indexOf(',');
  if (comma > 0 && dataUrl.slice(0, comma).includes(';base64')) {
    const b64 = dataUrl.slice(comma + 1);
    if (await saveViaNativeDialog(filename, b64)) return;
  }
  const res = await fetch(dataUrl);
  triggerBrowserDownload(await res.blob(), filename);
}
