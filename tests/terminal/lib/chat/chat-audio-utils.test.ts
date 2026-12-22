import { describe, expect, it } from 'vitest';
import {
  cleanWhisperTranscript,
  computeAudioRms,
  concatFloat32Chunks,
  downsampleMono,
  formatBytesMb,
  formatMicPermissionError,
  formatRecordingTime,
  sampleWaveformBars,
} from '@/lib/chat/chat-audio-utils';

describe('chat-audio-utils', () => {
  it('downsamples 48kHz PCM cleanly to 16kHz and concatenates rolling windows', () => {
    const input = new Float32Array(480).fill(0.5);
    const down = downsampleMono(input, 48_000, 16_000);
    expect(down.length).toBe(160);
    expect(down[0]).toBeCloseTo(0.5, 5);

    const joined = concatFloat32Chunks(
      [new Float32Array([1, 2, 3]), new Float32Array([4, 5])],
      3,
    );
    expect(Array.from(joined)).toEqual([3, 4, 5]);
    expect(computeAudioRms(new Float32Array([0.5, -0.5]))).toBeCloseTo(0.5, 5);
  });

  it('strips Whisper non-speech tags and silence hallucinations', () => {
    expect(cleanWhisperTranscript('[BLANK_AUDIO]')).toBe('');
    expect(cleanWhisperTranscript('  Thank you.  ')).toBe('');
    expect(cleanWhisperTranscript('[MUSIC] Check GOLD 15m levels (silence)')).toBe(
      'Check GOLD 15m levels',
    );
  });

  it('formats elapsed times, MB sizes, and waveform levels safely', () => {
    expect(formatRecordingTime(0)).toBe('0:00');
    expect(formatRecordingTime(9)).toBe('0:09');
    expect(formatRecordingTime(65)).toBe('1:05');
    expect(formatBytesMb(79_753_655)).toBe('76.1 MB');

    const bars = sampleWaveformBars(new Uint8Array(64).fill(128), 16);
    expect(bars).toHaveLength(16);
    expect(bars.every((v) => v >= 0.14 && v <= 1)).toBe(true);
  });

  it('localizes microphone permission errors per OS', () => {
    const origNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const setPlatform = (platform: string) =>
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { platform, userAgent: platform } });
    try {
      const denied = new DOMException('denied', 'NotAllowedError');
      setPlatform('MacIntel');
      expect(formatMicPermissionError(denied)).toContain('System Settings');
      setPlatform('Linux x86_64');
      expect(formatMicPermissionError(denied)).toContain('PipeWire');
      setPlatform('Win32');
      expect(formatMicPermissionError(denied)).toContain('Windows Privacy');
    } finally {
      if (origNav) Object.defineProperty(globalThis, 'navigator', origNav);
    }
  });
});
