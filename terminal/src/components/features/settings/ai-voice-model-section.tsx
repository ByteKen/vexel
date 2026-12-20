import { useEffect, useState } from 'react';
import { Check, Download, Loader2, Mic, Trash2, X } from 'lucide-react';
import { formatBytesMb } from '@/lib/chat/chat-audio-utils';
import { extractChatError } from '@/lib/chat/chat-stream-utils';
import { localWhisperEngine } from '@/lib/chat/whisper-engine';
import { whisperModelClient } from '@/lib/chat/whisper-model-client';
import { cn } from '@/lib/utils';
import { SETTINGS_FOCUS_RING, SettingsSection } from './settings-primitives';
import type { WhisperModelStatus } from '@/lib/chat/whisper-model-client';

export function AiVoiceModelSection() {
  const [status, setStatus] = useState<WhisperModelStatus | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [percent, setPercent] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void whisperModelClient.getStatus().then((st) => {
      if (active) setStatus(st);
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  const handleDownload = async () => {
    setError(null);
    setDownloading(true);
    setPercent(0);
    const unsub = await whisperModelClient.subscribeDownloadProgress((p) => {
      setPercent(Math.round(p.percent));
    });
    try {
      const next = await whisperModelClient.downloadModel();
      setStatus(next);
    } catch (err) {
      const msg = extractChatError(err);
      if (!/cancelled/i.test(msg)) setError(msg);
    } finally {
      unsub();
      setDownloading(false);
    }
  };

  const handleDelete = async () => {
    setError(null);
    localWhisperEngine.dispose();
    try {
      setStatus(await whisperModelClient.deleteModel());
    } catch (err) {
      setError(extractChatError(err));
    }
  };

  const sizeLabel = formatBytesMb(status?.installed ? status.installedBytes : (status?.totalBytes ?? 66_910_622));

  return (
    <SettingsSection
      title="Local Voice Dictation (Moonshine Base · English)"
      icon={<Mic className="h-3.5 w-3.5 text-ink" />}
      trailing={
        status?.installed ? (
          <span className="inline-flex items-center gap-1 font-num text-[10px] text-bull-bright">
            <Check className="h-3 w-3" />
            <span>Installed ({sizeLabel})</span>
          </span>
        ) : (
          <span className="font-num text-[10px] text-ink-muted">Not downloaded (~{sizeLabel})</span>
        )
      }
    >
      <div className="space-y-2.5">
        <p className="text-[10.5px] leading-relaxed text-ink-muted">
          Fast 100% offline English speech-to-text built for live dictation (no 30s padding lag). Audio never leaves your machine — zero cloud voice calls.
        </p>

        <div className="flex flex-wrap items-center gap-2">
          {downloading ? (
            <>
              <div className="flex min-w-[180px] flex-1 items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-ink" />
                <div
                  role="progressbar"
                  aria-label="Moonshine Base download progress"
                  aria-valuenow={percent}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  className="h-1.5 flex-1 overflow-hidden rounded-full bg-active"
                >
                  <div className="h-full bg-white transition-[width] duration-150" style={{ width: `${percent}%` }} />
                </div>
                <span className="font-num text-[10.5px] tabular-nums text-ink">{percent}%</span>
              </div>
              <button
                type="button"
                onClick={() => void whisperModelClient.cancelDownload()}
                className={cn(
                  'inline-flex h-[28px] items-center gap-1 rounded-[4px] border border-line bg-surface px-2.5 text-[10.5px] text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer',
                  SETTINGS_FOCUS_RING,
                )}
              >
                <X className="h-3 w-3" /> Cancel
              </button>
            </>
          ) : status?.installed ? (
            <button
              type="button"
              onClick={() => void handleDelete()}
              className={cn(
                'inline-flex h-[28px] items-center gap-1.5 rounded-[4px] border border-line bg-surface px-2.5 text-[10.5px] text-ink-secondary transition-colors hover:border-bear/60 hover:text-bear-bright cursor-pointer',
                SETTINGS_FOCUS_RING,
              )}
            >
              <Trash2 className="h-3 w-3" /> Remove Local Model
            </button>
          ) : (
            <button
              type="button"
              disabled={!whisperModelClient.isNative()}
              onClick={() => void handleDownload()}
              className={cn(
                'inline-flex h-[28px] items-center gap-1.5 rounded-[4px] bg-white px-3 text-[11px] font-semibold text-black transition-colors hover:bg-neutral-200 disabled:opacity-40 cursor-pointer',
                SETTINGS_FOCUS_RING,
              )}
            >
              <Download className="h-3 w-3" /> Download Moonshine Base (~{sizeLabel})
            </button>
          )}
        </div>

        {error && (
          <div role="alert" className="rounded-[4px] border border-bear/45 bg-bear/10 px-2.5 py-1.5 text-[10.5px] text-bear-bright">
            {error}
          </div>
        )}
      </div>
    </SettingsSection>
  );
}
