type PendingTask = {
  resolve: (text: string) => void;
  reject: (err: Error) => void;
};

class LocalWhisperEngine {
  private worker: Worker | null = null;
  private readyKey = '';
  private initPromise: Promise<void> | null = null;
  private initResolve: (() => void) | null = null;
  private initReject: ((err: Error) => void) | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingTask>();

  private spawnWorker(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(new URL('./whisper.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (event: MessageEvent) => {
      const msg = event.data as
        | { type: 'ready' }
        | { type: 'result'; id: number; text: string }
        | { type: 'error'; id?: number; message: string };
      if (msg.type === 'ready') {
        const res = this.initResolve;
        this.initResolve = null;
        this.initReject = null;
        this.initPromise = null;
        res?.();
        return;
      }
      if (msg.type === 'result') {
        const task = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        task?.resolve(msg.text);
        return;
      }
      if (msg.type === 'error') {
        const err = new Error(msg.message || 'Local Whisper worker error.');
        if (typeof msg.id === 'number') {
          const task = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          task?.reject(err);
        } else if (this.initReject) {
          const rej = this.initReject;
          this.initResolve = null;
          this.initReject = null;
          this.initPromise = null;
          this.readyKey = '';
          rej(err);
        }
      }
    };
    worker.onerror = (ev) => {
      const err = new Error(ev.message || 'Local Whisper worker crashed.');
      if (this.initReject) {
        const rej = this.initReject;
        this.initResolve = null;
        this.initReject = null;
        this.initPromise = null;
        rej(err);
      }
      for (const task of this.pending.values()) task.reject(err);
      this.pending.clear();
      this.readyKey = '';
    };
    this.worker = worker;
    return worker;
  }

  isLoaded(): boolean {
    return Boolean(this.worker && this.readyKey && !this.initPromise);
  }

  isBusy(): boolean {
    return this.pending.size > 0;
  }

  async ensureReady(modelId: string, baseUrl: string): Promise<void> {
    const key = `${baseUrl}|${modelId}`;
    if (this.worker && this.readyKey === key && !this.initPromise) return;
    if (this.initPromise) return this.initPromise;

    const worker = this.spawnWorker();
    this.initPromise = new Promise<void>((resolve, reject) => {
      this.initResolve = () => {
        this.readyKey = key;
        resolve();
      };
      this.initReject = reject;
      worker.postMessage({ type: 'init', modelId, baseUrl });
    });
    return this.initPromise;
  }

  async transcribe(pcm: Float32Array, isFinal: boolean): Promise<string> {
    if (!this.worker || !this.readyKey) {
      throw new Error('Local Whisper model is not loaded.');
    }
    const id = this.nextId++;
    const copy = new Float32Array(pcm);
    return new Promise<string>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage({ type: 'transcribe', id, pcm: copy, final: isFinal }, [copy.buffer]);
    });
  }

  dispose(): void {
    if (this.worker) {
      try {
        this.worker.postMessage({ type: 'dispose' });
        this.worker.terminate();
      } catch {
        // Ignore teardown errors.
      }
      this.worker = null;
    }
    this.readyKey = '';
    this.initPromise = null;
    this.initResolve = null;
    this.initReject = null;
    for (const task of this.pending.values()) {
      task.reject(new Error('Whisper engine disposed.'));
    }
    this.pending.clear();
  }
}

export const localWhisperEngine = new LocalWhisperEngine();
