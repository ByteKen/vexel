import { detectDesktopOs } from '@/lib/platform';

export const TARGET_AUDIO_SAMPLE_RATE = 16_000;
export const MAX_RECORDING_SECONDS = 60;
export const WAVEFORM_BAR_COUNT = 16;
export const MIN_SPEECH_RMS = 0.008;

const WHISPER_NOISE_RE = /\[(?:BLANK_AUDIO|MUSIC|APPLAUSE|LAUGHTER|SILENCE|INAUDIBLE|NOISE|SOUND|FOREIGN)\]/gi;
const WHISPER_PAREN_NOISE_RE = /\((?:music|applause|laughter|silence|inaudible|sighs?|coughing|panting|chuckles?|speaking foreign language)\)/gi;
const WHISPER_HALLUCINATION_EXACT = new Set([
  'thank you.',
  'thank you',
  'thanks for watching.',
  'thanks for watching!',
  'you',
  'bye.',
  'bye',
  '...',
  '.',
]);

export function downsampleMono(
  samples: Float32Array,
  inputRate: number,
  outputRate: number = TARGET_AUDIO_SAMPLE_RATE,
): Float32Array {
  if (samples.length === 0 || outputRate <= 0 || inputRate <= outputRate) {
    return new Float32Array(samples);
  }
  const ratio = inputRate / outputRate;
  const outLength = Math.max(1, Math.round(samples.length / ratio));
  const out = new Float32Array(outLength);
  let offset = 0;
  for (let i = 0; i < outLength; i += 1) {
    const nextOffset = Math.min(samples.length, Math.round((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = offset; j < nextOffset; j += 1) {
      sum += samples[j];
      count += 1;
    }
    out[i] = count > 0 ? sum / count : 0;
    offset = nextOffset;
  }
  return out;
}

export function concatFloat32Chunks(chunks: readonly Float32Array[], maxSamples?: number): Float32Array {
  let total = 0;
  for (const c of chunks) total += c.length;
  if (total === 0) return new Float32Array(0);
  const skip = maxSamples && total > maxSamples ? total - maxSamples : 0;
  const out = new Float32Array(total - skip);
  let cursor = 0;
  let passed = 0;
  for (const chunk of chunks) {
    if (passed + chunk.length <= skip) {
      passed += chunk.length;
      continue;
    }
    const start = Math.max(0, skip - passed);
    const slice = start > 0 ? chunk.subarray(start) : chunk;
    out.set(slice, cursor);
    cursor += slice.length;
    passed += chunk.length;
  }
  return out;
}

export function computeAudioRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i += 1) sumSq += samples[i] * samples[i];
  return Math.sqrt(sumSq / samples.length);
}

export function cleanWhisperTranscript(raw: string): string {
  const cleaned = raw
    .replace(WHISPER_NOISE_RE, ' ')
    .replace(WHISPER_PAREN_NOISE_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (WHISPER_HALLUCINATION_EXACT.has(cleaned.toLowerCase())) return '';
  return cleaned;
}

export function formatRecordingTime(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatBytesMb(bytes: number): string {
  return `${(Math.max(0, bytes) / (1024 * 1024)).toFixed(1)} MB`;
}

export function sampleWaveformBars(freqData: Uint8Array, barCount: number = WAVEFORM_BAR_COUNT): number[] {
  if (barCount <= 0) return [];
  if (freqData.length === 0) return Array.from({ length: barCount }, () => 0.14);
  const usable = Math.max(barCount, Math.floor(freqData.length * 0.72));
  const step = Math.max(1, Math.floor(usable / barCount));
  const bars: number[] = [];
  for (let i = 0; i < barCount; i += 1) {
    let sum = 0;
    const start = i * step;
    const end = Math.min(freqData.length, start + step);
    for (let j = start; j < end; j += 1) sum += freqData[j];
    const avg = end > start ? sum / ((end - start) * 255) : 0;
    bars.push(Number(Math.max(0.14, Math.min(1, avg * 1.65)).toFixed(2)));
  }
  return bars;
}

export function formatMicPermissionError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    const os = detectDesktopOs();
    if (os === 'macos') {
      return 'Microphone access blocked. Allow microphone permission for Vexel in System Settings -> Privacy & Security -> Microphone and retry.';
    }
    if (os === 'linux') {
      return 'Microphone access blocked. Allow microphone permission in your desktop audio settings (PipeWire / PulseAudio) and retry.';
    }
    return 'Microphone access blocked. Allow microphone permission in Windows Privacy settings and retry.';
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'No microphone detected. Connect an input device and try again.';
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'Microphone is in use by another app.';
  }
  return err instanceof Error && err.message ? err.message : 'Could not access microphone.';
}
