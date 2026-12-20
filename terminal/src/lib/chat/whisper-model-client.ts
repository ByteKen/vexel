import { isTauriRuntime } from '@/lib/bridge/mt5-client';

export interface WhisperModelStatus {
  installed: boolean;
  modelId: string;
  totalBytes: number;
  installedBytes: number;
  baseUrl: string;
}

export interface WhisperDownloadProgress {
  file: string;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  done: boolean;
}

const FALLBACK_STATUS: WhisperModelStatus = {
  installed: false,
  modelId: 'onnx-community/moonshine-base-ONNX',
  totalBytes: 66_910_622,
  installedBytes: 0,
  baseUrl: 'http://vexel-model.localhost/',
};

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

export const whisperModelClient = {
  isNative: isTauriRuntime,

  async getStatus(): Promise<WhisperModelStatus> {
    if (!isTauriRuntime()) return FALLBACK_STATUS;
    return call<WhisperModelStatus>('get_local_whisper_status');
  },

  async downloadModel(): Promise<WhisperModelStatus> {
    if (!isTauriRuntime()) {
      throw new Error('Local Whisper Base model storage requires the Vexel desktop app.');
    }
    return call<WhisperModelStatus>('download_local_whisper_model');
  },

  async cancelDownload(): Promise<boolean> {
    if (!isTauriRuntime()) return false;
    return call<boolean>('cancel_local_whisper_download');
  },

  async deleteModel(): Promise<WhisperModelStatus> {
    if (!isTauriRuntime()) return FALLBACK_STATUS;
    return call<WhisperModelStatus>('delete_local_whisper_model');
  },

  async subscribeDownloadProgress(
    onProgress: (ev: WhisperDownloadProgress) => void,
  ): Promise<() => void> {
    if (!isTauriRuntime()) return () => {};
    const { listen } = await import('@tauri-apps/api/event');
    return listen<WhisperDownloadProgress>('vexel://whisper-download', (e) => onProgress(e.payload));
  },
};
