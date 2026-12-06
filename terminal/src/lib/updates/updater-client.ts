import { isTauriRuntime } from '@/lib/bridge/mt5-client';
import { isSafeHttpsUrl } from './changelog-utils';
import { VEXEL_FALLBACK_VERSION } from './update-check-utils';

const SKIPPED_VERSION_KEY = 'vexel.skippedUpdateVersion.v1';

export type UpdateInstallPhase =
  | 'idle'
  | 'downloading'
  | 'verifying'
  | 'installing'
  | 'restarting'
  | 'error';

export interface NativeUpdateCheckDto {
  status: 'unconfigured' | 'up_to_date' | 'update_available';
  currentVersion: string;
  latestVersion: string | null;
  notes: string | null;
  publishedAt: string | null;
  releaseUrl: string | null;
  canInstallInApp: boolean;
  reason: string | null;
}

export interface UpdateProgressEvent {
  phase: Exclude<UpdateInstallPhase, 'idle' | 'error'>;
  downloadedBytes: number;
  totalBytes: number | null;
}

export function loadSkippedUpdateVersion(): string | null {
  try {
    const raw = globalThis.localStorage?.getItem(SKIPPED_VERSION_KEY)?.trim();
    return raw ? raw.replace(/^v/i, '') : null;
  } catch {
    return null;
  }
}

export function saveSkippedUpdateVersion(version: string): void {
  try {
    const clean = version.trim().replace(/^v/i, '');
    if (clean) globalThis.localStorage?.setItem(SKIPPED_VERSION_KEY, clean);
  } catch {
    // Ignore private-mode storage errors
  }
}

export function clearSkippedUpdateVersion(): void {
  try {
    globalThis.localStorage?.removeItem(SKIPPED_VERSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export async function getAppRuntimeVersions(): Promise<{ appVersion: string; tauriVersion: string | null }> {
  if (!isTauriRuntime()) return { appVersion: VEXEL_FALLBACK_VERSION, tauriVersion: null };
  try {
    const { getVersion, getTauriVersion } = await import('@tauri-apps/api/app');
    const [appVersion, tauriVersion] = await Promise.all([
      getVersion().catch(() => VEXEL_FALLBACK_VERSION),
      getTauriVersion().catch(() => null),
    ]);
    return { appVersion, tauriVersion };
  } catch {
    return { appVersion: VEXEL_FALLBACK_VERSION, tauriVersion: null };
  }
}

export async function checkNativeAppUpdate(): Promise<NativeUpdateCheckDto | null> {
  if (!isTauriRuntime()) return null;
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<NativeUpdateCheckDto>('check_app_update');
}

export async function installNativeAppUpdate(
  onProgress: (evt: UpdateProgressEvent) => void,
): Promise<void> {
  const [{ invoke }, { listen }] = await Promise.all([
    import('@tauri-apps/api/core'),
    import('@tauri-apps/api/event'),
  ]);
  const unlisten = await listen<UpdateProgressEvent>('vexel://update-progress', (event) => {
    if (event.payload) onProgress(event.payload);
  });
  try {
    await invoke('install_app_update');
  } finally {
    unlisten();
  }
}

export async function openExternalReleaseUrl(url: string): Promise<void> {
  if (!isSafeHttpsUrl(url)) return;
  if (isTauriRuntime()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('open_external_url', { url });
      return;
    } catch {
      // Fallback to window.open if command fails
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
