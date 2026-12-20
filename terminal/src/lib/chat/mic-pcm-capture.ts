import {
  downsampleMono,
  sampleWaveformBars,
  TARGET_AUDIO_SAMPLE_RATE,
  WAVEFORM_BAR_COUNT,
} from './chat-audio-utils';

export interface MicPcmCaptureOptions {
  reducedMotion: boolean;
  onChunk: (pcm16k: Float32Array) => void;
  onLevels: (levels: number[]) => void;
}

export interface MicPcmSession {
  stop: () => void;
}

export async function startMicPcmCapture({
  reducedMotion,
  onChunk,
  onLevels,
}: MicPcmCaptureOptions): Promise<MicPcmSession> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Microphone recording is unavailable in this environment.');
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Web Audio API is unavailable.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });

  let ctx: AudioContext | null = null;
  let processor: ScriptProcessorNode | null = null;
  let rafId: number | null = null;
  let stopped = false;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (processor) {
      processor.onaudioprocess = null;
      try { processor.disconnect(); } catch { /* ignore */ }
      processor = null;
    }
    for (const track of stream.getTracks()) track.stop();
    if (ctx) {
      void ctx.close().catch(() => {});
      ctx = null;
    }
  };

  try {
    ctx = new AudioCtx();
    if (ctx.state === 'suspended') await ctx.resume();

    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.72;

    processor = ctx.createScriptProcessor(4096, 1, 1);
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;

    const inputRate = ctx.sampleRate;
    processor.onaudioprocess = (ev) => {
      if (stopped) return;
      const mono = ev.inputBuffer.getChannelData(0);
      onChunk(downsampleMono(mono, inputRate, TARGET_AUDIO_SAMPLE_RATE));
    };

    source.connect(analyser);
    source.connect(processor);
    processor.connect(silentGain);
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
