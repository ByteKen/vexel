/// <reference lib="webworker" />
import {
  AutoModelForSpeechSeq2Seq,
  AutoProcessor,
  AutoTokenizer,
  AutomaticSpeechRecognitionPipeline,
  env,
} from '@huggingface/transformers';
import ortMjsUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import ortWasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { cleanWhisperTranscript, computeAudioRms, MIN_SPEECH_RMS } from './chat-audio-utils';

type AsrPipeline = ((
  audio: Float32Array,
  options?: Record<string, unknown>,
) => Promise<{ text?: string } | Array<{ text?: string }>>) & {
  dispose?: () => Promise<void>;
};

type WorkerInMsg =
  | { type: 'init'; modelId: string; baseUrl: string }
  | { type: 'transcribe'; id: number; pcm: Float32Array; final: boolean }
  | { type: 'dispose' };

type WorkerOutMsg =
  | { type: 'ready' }
  | { type: 'result'; id: number; text: string; final: boolean }
  | { type: 'error'; id?: number; message: string };

const MODEL_VIRTUAL_PREFIX = '/__vexel_model__/';
const nativeFetch = globalThis.fetch.bind(globalThis);

let asrPipeline: AsrPipeline | null = null;
let loadedKey = '';
let initPromise: Promise<void> | null = null;

function resolveAssetUrl(raw: string): string {
  const href = typeof self !== 'undefined' ? self.location?.href : '';
  const base = href && !href.startsWith('blob:') ? href : import.meta.url;
  try {
    return new URL(raw, base).href;
  } catch {
    return raw;
  }
}

function rewriteModelUrl(raw: string, protocolBase: string): string {
  const idx = raw.indexOf(MODEL_VIRTUAL_PREFIX);
  if (idx === -1) return raw;
  return `${protocolBase}${raw.slice(idx + MODEL_VIRTUAL_PREFIX.length)}`;
}

function configureOfflineRuntime(baseUrl: string): void {
  const protocolBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  env.allowRemoteModels = false;
  env.allowLocalModels = true;
  env.useBrowserCache = false;
  // Keep localModelPath relative so Transformers.js v4 `_get_file_metadata` treats it as local
  // (it skips `http://` paths), then rewrite via `env.fetch` to the local `vexel-model` protocol.
  env.localModelPath = MODEL_VIRTUAL_PREFIX;
  env.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (typeof input === 'string') {
      return nativeFetch(rewriteModelUrl(input, protocolBase), init);
    }
    if (input instanceof URL) {
      return nativeFetch(rewriteModelUrl(input.href, protocolBase), init);
    }
    const rewritten = rewriteModelUrl(input.url, protocolBase);
    return rewritten === input.url ? nativeFetch(input, init) : nativeFetch(rewritten, init);
  };
  const onnxBackend = env.backends?.onnx as
    | { wasm?: { wasmPaths?: unknown; numThreads?: number; proxy?: boolean } }
    | undefined;
  if (onnxBackend?.wasm) {
    onnxBackend.wasm.wasmPaths = {
      mjs: resolveAssetUrl(ortMjsUrl),
      wasm: resolveAssetUrl(ortWasmUrl),
    };
    onnxBackend.wasm.numThreads = 1;
    onnxBackend.wasm.proxy = false;
  }
}

function post(msg: WorkerOutMsg): void {
  self.postMessage(msg);
}

async function ensurePipeline(modelId: string, baseUrl: string): Promise<void> {
  const key = `${baseUrl}|${modelId}`;
  if (asrPipeline && loadedKey === key) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    if (asrPipeline?.dispose) {
      await asrPipeline.dispose().catch(() => {});
      asrPipeline = null;
    }
    configureOfflineRuntime(baseUrl);
    const localOpts = { local_files_only: true };
    const [tokenizer, processor, model] = await Promise.all([
      AutoTokenizer.from_pretrained(modelId, localOpts),
      AutoProcessor.from_pretrained(modelId, localOpts),
      AutoModelForSpeechSeq2Seq.from_pretrained(modelId, {
        ...localOpts,
        device: 'wasm',
        dtype: 'q8',
      }),
    ]);
    const loaded = new AutomaticSpeechRecognitionPipeline({
      task: 'automatic-speech-recognition',
      model,
      tokenizer,
      processor,
    });
    asrPipeline = loaded as unknown as AsrPipeline;
    loadedKey = key;
  })();

  try {
    await initPromise;
  } finally {
    initPromise = null;
  }
}

self.onmessage = async (event: MessageEvent<WorkerInMsg>) => {
  const msg = event.data;
  if (msg.type === 'init') {
    try {
      await ensurePipeline(msg.modelId, msg.baseUrl);
      post({ type: 'ready' });
    } catch (err) {
      post({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to initialize local Whisper Base model.',
      });
    }
    return;
  }

  if (msg.type === 'dispose') {
    if (asrPipeline?.dispose) {
      await asrPipeline.dispose().catch(() => {});
    }
    asrPipeline = null;
    loadedKey = '';
    return;
  }

  if (msg.type === 'transcribe') {
    try {
      if (!asrPipeline) {
        throw new Error('Local Whisper Base model is not initialized.');
      }
      if (msg.pcm.length < 3200 || computeAudioRms(msg.pcm) < MIN_SPEECH_RMS) {
        post({ type: 'result', id: msg.id, text: '', final: msg.final });
        return;
      }
      const maxNewTokens = Math.max(12, Math.ceil(msg.pcm.length / 16_000) * 6);
      const out = await asrPipeline(msg.pcm, { max_new_tokens: maxNewTokens });
      const rawText = Array.isArray(out) ? out.map((o) => o.text ?? '').join(' ') : (out?.text ?? '');
      post({ type: 'result', id: msg.id, text: cleanWhisperTranscript(rawText), final: msg.final });
    } catch (err) {
      post({
        type: 'error',
        id: msg.id,
        message: err instanceof Error ? err.message : 'Local voice transcription failed.',
      });
    }
  }
};
