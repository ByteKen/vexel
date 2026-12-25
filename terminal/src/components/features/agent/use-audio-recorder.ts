import { useCallback, useEffect, useRef, useState } from 'react';
import {
  computeAudioRms,
  concatFloat32Chunks,
  formatMicPermissionError,
  MAX_RECORDING_SECONDS,
  MIN_SPEECH_RMS,
  TARGET_AUDIO_SAMPLE_RATE,
  WAVEFORM_BAR_COUNT,
} from '@/lib/chat/chat-audio-utils';
import { extractChatError } from '@/lib/chat/chat-stream-utils';
import { createUnlockedAudioContext, startMicPcmCapture } from '@/lib/chat/mic-pcm-capture';
import { localWhisperEngine } from '@/lib/chat/whisper-engine';
import { whisperModelClient } from '@/lib/chat/whisper-model-client';
import { useAppPermissionsStore } from '@/stores/app-permissions-state';
import type { MicPcmSession } from '@/lib/chat/mic-pcm-capture';
import type { WhisperModelStatus } from '@/lib/chat/whisper-model-client';

export type AudioRecorderStatus = 'idle' | 'setup' | 'downloading' | 'loading' | 'recording' | 'transcribing';

const IDLE_LEVELS = Array.from({ length: WAVEFORM_BAR_COUNT }, () => 0.14);
const LIVE_WINDOW_SAMPLES = TARGET_AUDIO_SAMPLE_RATE * 30;
const FULL_MAX_SAMPLES = TARGET_AUDIO_SAMPLE_RATE * MAX_RECORDING_SECONDS;

function joinDraft(base: string, spoken: string): string {
  const cleanSpoken = spoken.trim();
  if (!cleanSpoken) return base;
  return base.trim() ? `${base.trimEnd()} ${cleanSpoken}` : cleanSpoken;
}

export function useAudioRecorder(
  getDraft: () => string,
  onDraftChange: (v: string) => void,
  onFocusInput: () => void,
  reducedMotion: boolean,
) {
  const [status, setStatus] = useState<AudioRecorderStatus>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [downloadPct, setDownloadPct] = useState(0);
  const [modelBytes, setModelBytes] = useState(66_910_622);
  const [levels, setLevels] = useState<number[]>(IDLE_LEVELS);
  const [error, setError] = useState<string | null>(null);

  const getDraftRef = useRef(getDraft);
  const onDraftRef = useRef(onDraftChange);
  const onFocusRef = useRef(onFocusInput);
  getDraftRef.current = getDraft;
  onDraftRef.current = onDraftChange;
  onFocusRef.current = onFocusInput;

  const micRef = useRef<MicPcmSession | null>(null);
  const unlockedCtxRef = useRef<AudioContext | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const sampleCountRef = useRef(0);
  const lastLiveSamplesRef = useRef(0);
  const baseDraftRef = useRef('');
  const liveTextRef = useRef('');
  const sessionIdRef = useRef(0);
  const timerRef = useRef<number | null>(null);
  const liveLoopRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const releasePendingCtx = useCallback(() => {
    const ctx = unlockedCtxRef.current;
    unlockedCtxRef.current = null;
    if (ctx && ctx.state !== 'closed') void ctx.close().catch(() => {});
  }, []);

  const teardownCapture = useCallback(() => {
    if (timerRef.current !== null) { window.clearInterval(timerRef.current); timerRef.current = null; }
    if (liveLoopRef.current !== null) { window.clearInterval(liveLoopRef.current); liveLoopRef.current = null; }
    if (micRef.current) { micRef.current.stop(); micRef.current = null; }
    releasePendingCtx();
  }, [releasePendingCtx]);

  const finishRecording = useCallback(() => {
    const sid = sessionIdRef.current;
    const chunks = chunksRef.current;
    chunksRef.current = [];
    teardownCapture();
    if (!mountedRef.current) return;
    setLevels(IDLE_LEVELS);
    const pcm = concatFloat32Chunks(chunks, FULL_MAX_SAMPLES);
    if (pcm.length < 3200 || computeAudioRms(pcm) < MIN_SPEECH_RMS) {
      if (!liveTextRef.current) setError('No speech detected in the recording.');
      setStatus('idle');
      return;
    }
    setStatus('transcribing');
    void localWhisperEngine.transcribe(pcm, true).then((finalText) => {
      if (!mountedRef.current || sessionIdRef.current !== sid) return;
      const chosen = finalText || liveTextRef.current;
      if (chosen) { onDraftRef.current(joinDraft(baseDraftRef.current, chosen)); onFocusRef.current(); }
      else setError('No speech detected in the recording.');
    }).catch((err) => {
      if (mountedRef.current && sessionIdRef.current === sid) setError(extractChatError(err));
    }).finally(() => {
      if (mountedRef.current && sessionIdRef.current === sid) setStatus('idle');
    });
  }, [teardownCapture]);

  const beginCaptureWithModel = useCallback(async (modelStatus: WhisperModelStatus) => {
    const sid = ++sessionIdRef.current;
    setError(null);
    try {
      if (!localWhisperEngine.isLoaded()) {
        setStatus('loading');
        await localWhisperEngine.ensureReady(modelStatus.modelId, modelStatus.baseUrl);
        if (!mountedRef.current || sessionIdRef.current !== sid) return;
      }

      baseDraftRef.current = getDraftRef.current();
      liveTextRef.current = '';
      chunksRef.current = [];
      sampleCountRef.current = 0;
      lastLiveSamplesRef.current = 0;

      const preUnlockedCtx = unlockedCtxRef.current;
      unlockedCtxRef.current = null;
      const session = await startMicPcmCapture({
        reducedMotion,
        audioContext: preUnlockedCtx,
        onChunk: (pcm16k) => { chunksRef.current.push(pcm16k); sampleCountRef.current += pcm16k.length; },
        onLevels: (bars) => { if (mountedRef.current && sessionIdRef.current === sid) setLevels(bars); },
      });
      if (!mountedRef.current || sessionIdRef.current !== sid) { session.stop(); return; }
      micRef.current = session;

      const startedAt = Date.now();
      setElapsedSec(0);
      setStatus('recording');

      timerRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - startedAt) / 1000);
        setElapsedSec(secs);
        if (secs >= MAX_RECORDING_SECONDS) finishRecording();
      }, 250);

      liveLoopRef.current = window.setInterval(() => {
        if (sessionIdRef.current !== sid || localWhisperEngine.isBusy()) return;
        const count = sampleCountRef.current;
        if (count - lastLiveSamplesRef.current < TARGET_AUDIO_SAMPLE_RATE * 0.35) return;
        const windowPcm = concatFloat32Chunks(chunksRef.current, LIVE_WINDOW_SAMPLES);
        if (windowPcm.length < 4000 || computeAudioRms(windowPcm) < MIN_SPEECH_RMS) return;
        lastLiveSamplesRef.current = count;
        void localWhisperEngine.transcribe(windowPcm, false).then((partial) => {
          if (!mountedRef.current || sessionIdRef.current !== sid || !partial) return;
          liveTextRef.current = partial;
          onDraftRef.current(joinDraft(baseDraftRef.current, partial));
        }).catch(() => {});
      }, 650);
    } catch (err) {
      teardownCapture();
      if (mountedRef.current && sessionIdRef.current === sid) {
        setStatus('idle');
        setError(formatMicPermissionError(err));
      }
    }
  }, [finishRecording, reducedMotion, teardownCapture]);

  const startRecording = useCallback(async () => {
    if (status !== 'idle') return;
    setError(null);
    if (!whisperModelClient.isNative()) {
      setError('Local Moonshine voice dictation requires the Tavi desktop app.');
      return;
    }
    const permStore = useAppPermissionsStore.getState();
    const alreadyAllowed = permStore.isAllowed('microphone');
    // Unlock AudioContext synchronously if permission is already granted; otherwise wait for user approval first.
    if (alreadyAllowed) {
      releasePendingCtx();
      unlockedCtxRef.current = createUnlockedAudioContext();
    } else {
      const allowed = await permStore.requestPermission('microphone', 'AI Chat local voice dictation');
      if (!allowed || !mountedRef.current) return;
      releasePendingCtx();
      unlockedCtxRef.current = createUnlockedAudioContext();
    }
    try {
      const st = await whisperModelClient.getStatus();
      setModelBytes(st.totalBytes);
      if (!st.installed) { releasePendingCtx(); setStatus('setup'); return; }
      await beginCaptureWithModel(st);
    } catch (err) {
      releasePendingCtx();
      if (mountedRef.current) { setStatus('idle'); setError(extractChatError(err)); }
    }
  }, [status, beginCaptureWithModel, releasePendingCtx]);

  const downloadAndStart = useCallback(async () => {
    if (status !== 'setup') return;
    setError(null);
    setDownloadPct(0);
    setStatus('downloading');
    releasePendingCtx();
    unlockedCtxRef.current = createUnlockedAudioContext();
    const unsub = await whisperModelClient.subscribeDownloadProgress((p) => {
      if (mountedRef.current) setDownloadPct(Math.round(p.percent));
    });
    try {
      const st = await whisperModelClient.downloadModel();
      if (!mountedRef.current) return;
      if (st.installed) await beginCaptureWithModel(st);
      else { releasePendingCtx(); setStatus('idle'); }
    } catch (err) {
      releasePendingCtx();
      if (mountedRef.current) {
        const msg = extractChatError(err);
        if (!/cancelled/i.test(msg)) setError(msg);
        setStatus('idle');
      }
    } finally {
      unsub();
    }
  }, [status, beginCaptureWithModel, releasePendingCtx]);

  const cancelRecording = useCallback(() => {
    const prevStatus = status;
    sessionIdRef.current += 1;
    chunksRef.current = [];
    teardownCapture();
    setLevels(IDLE_LEVELS);
    if (prevStatus === 'downloading') void whisperModelClient.cancelDownload();
    if (prevStatus === 'recording' || prevStatus === 'transcribing') {
      onDraftRef.current(baseDraftRef.current);
    }
    setStatus('idle');
  }, [status, teardownCapture]);

  useEffect(() => {
    if (status === 'idle') return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); cancelRecording(); }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [status, cancelRecording]);

  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; sessionIdRef.current += 1; teardownCapture(); };
  }, [teardownCapture]);

  return {
    status, elapsedSec, downloadPct, modelBytes, levels, error,
    clearError: useCallback(() => setError(null), []),
    startRecording, downloadAndStart, cancelRecording, finishRecording,
  };
}
