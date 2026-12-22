import {
  downsampleMono,
  sampleWaveformBars,
  TARGET_AUDIO_SAMPLE_RATE,
  WAVEFORM_BAR_COUNT,
} from './chat-audio-utils';

export interface MicPcmCaptureOptions {
  reducedMotion: boolean;
  audioContext?: AudioContext | null;
  onChunk: (pcm16k: Float32Array) => void;
  onLevels: (levels: number[]) => void;
}

export interface MicPcmSession {
  stop: () => void;
}

const WORKLET_PROCESSOR_NAME = 'vexel-pcm-capture';
const WORKLET_SOURCE = `
class VexelPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buf = new Float32Array(2048);
    this._offset = 0;
  }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    let i = 0;
    while (i < ch.length) {
      const take = Math.min(ch.length - i, this._buf.length - this._offset);
      this._buf.set(ch.subarray(i, i + take), this._offset);
      this._offset += take;
      i += take;
      if (this._offset >= this._buf.length) {
        const out = this._buf;
        this.port.postMessage(out, [out.buffer]);
        this._buf = new Float32Array(2048);
        this._offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('${WORKLET_PROCESSOR_NAME}', VexelPcmCaptureProcessor);
`;

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

/**
 * Creates and resumes an AudioContext synchronously inside a user click gesture so
 * WKWebView / WebKitGTK never drops transient activation across async IPC or model load.
 */
export function createUnlockedAudioContext(): AudioContext | null {
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  try {
    const ctx = new Ctor();
    if ((ctx.state as string) !== 'running') {
      void ctx.resume().catch(() => {});
    }
    return ctx;
  } catch {
    return null;
  }
}

async function resumeAudioContextSafely(ctx: AudioContext, timeoutMs = 1500): Promise<void> {
  if ((ctx.state as string) === 'running') return;
  await Promise.race([
    ctx.resume().catch(() => {}),
    new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
  ]);
}

async function attachWorkletNode(
  ctx: AudioContext,
  inputRate: number,
  isStopped: () => boolean,
  onChunk: (pcm16k: Float32Array) => void,
): Promise<AudioWorkletNode | null> {
  if (typeof AudioWorkletNode === 'undefined' || !ctx.audioWorklet) return null;
  const blobUrl = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: 'application/javascript' }));
  try {
    await ctx.audioWorklet.addModule(blobUrl);
    const node = new AudioWorkletNode(ctx, WORKLET_PROCESSOR_NAME, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      channelCount: 1,
    });
    node.port.onmessage = (ev: MessageEvent<Float32Array>) => {
      if (isStopped() || !(ev.data instanceof Float32Array)) return;
      onChunk(downsampleMono(ev.data, inputRate, TARGET_AUDIO_SAMPLE_RATE));
    };
    return node;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(blobUrl);
  }
}

export async function startMicPcmCapture({
  reducedMotion,
  audioContext,
  onChunk,
  onLevels,
}: MicPcmCaptureOptions): Promise<MicPcmSession> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone recording is unavailable in this environment.');
  }
  const AudioCtx = getAudioContextCtor();
  if (!AudioCtx) {
    throw new Error('Web Audio API is unavailable.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });

  let ctx: AudioContext | null = audioContext && audioContext.state !== 'closed' ? audioContext : null;
  let rafId: number | null = null;
  let stopped = false;
  // Retain strong references to every Web Audio node until stop() so WebKit GC cannot tear down capture mid-session.
  const retainedNodes: AudioNode[] = [];
  let workletNode: AudioWorkletNode | null = null;
  let scriptNode: ScriptProcessorNode | null = null;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (workletNode) {
      workletNode.port.onmessage = null;
      workletNode = null;
    }
    if (scriptNode) {
      scriptNode.onaudioprocess = null;
      scriptNode = null;
    }
    for (const node of retainedNodes) {
      try { node.disconnect(); } catch { /* ignore */ }
    }
    retainedNodes.length = 0;
    for (const track of stream.getTracks()) track.stop();
    if (ctx) {
      ctx.onstatechange = null;
      if (ctx.state !== 'closed') void ctx.close().catch(() => {});
      ctx = null;
    }
  };

  try {
    if (!ctx) ctx = new AudioCtx();
    await resumeAudioContextSafely(ctx);
    ctx.onstatechange = () => {
      if (stopped || !ctx) return;
      const st = ctx.state as string;
      if (st === 'interrupted' || st === 'suspended') {
        void ctx.resume().catch(() => {});
      }
    };

    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.72;
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;
    retainedNodes.push(source, analyser, silentGain);

    const inputRate = ctx.sampleRate;
    workletNode = await attachWorkletNode(ctx, inputRate, () => stopped, onChunk);
    if (stopped) {
      stop();
      throw new Error('Microphone capture cancelled.');
    }

    source.connect(analyser);
    if (workletNode) {
      retainedNodes.push(workletNode);
      source.connect(workletNode);
      workletNode.connect(silentGain);
    } else {
      scriptNode = ctx.createScriptProcessor(4096, 1, 1);
      scriptNode.onaudioprocess = (ev) => {
        if (stopped) return;
        const mono = ev.inputBuffer.getChannelData(0);
        onChunk(downsampleMono(mono, inputRate, TARGET_AUDIO_SAMPLE_RATE));
      };
      retainedNodes.push(scriptNode);
      source.connect(scriptNode);
      scriptNode.connect(silentGain);
    }
    silentGain.connect(ctx.destination);

    if (!reducedMotion) {
      const freq = new Uint8Array(analyser.frequencyBinCount);
      let lastFrame = 0;
      const tick = (now: number) => {
        if (stopped) return;
        if (now - lastFrame >= 45) {
          lastFrame = now;
          analyser.getByteFrequencyData(freq);
          onLevels(sampleWaveformBars(freq, WAVEFORM_BAR_COUNT));
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    }

    return { stop };
  } catch (err) {
    stop();
    throw err;
  }
}
