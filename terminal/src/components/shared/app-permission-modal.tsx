import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Download, Mic, ShieldCheck, X } from 'lucide-react';
import { useAppPermissionsStore } from '@/stores/app-permissions-state';
import type { AppPermissionKind } from '@/stores/app-permissions-state';

const COPY: Record<
  AppPermissionKind,
  { title: string; subtitle: string; body: string; allowLabel: string; badge: string }
> = {
  file_export: {
    title: 'Allow Tavi to save files?',
    subtitle: 'Local File Export Permission',
    body: 'Tavi wants to open your system Save dialog to write exported PNG cards, chart snapshots, setup files, or CSV/Pine scripts to your computer.',
    allowLabel: 'Allow Saving',
    badge: '100% local · zero cloud upload',
  },
  microphone: {
    title: 'Allow microphone access?',
    subtitle: 'AI Chat Voice Dictation',
    body: 'Tavi wants to record audio from your microphone for offline speech-to-text in AI Chat. Audio is transcribed locally on your device and never uploaded.',
    allowLabel: 'Allow Microphone',
    badge: '100% offline · stays on your device',
  },
};

export function AppPermissionModal() {
  const pending = useAppPermissionsStore((s) => s.pending);
  const respond = useAppPermissionsStore((s) => s.respond);
  const [remember, setRemember] = useState(true);

  useEffect(() => {
    if (pending) setRemember(true);
  }, [pending]);

  const meta = pending ? COPY[pending.kind] : null;

  return (
    <AnimatePresence>
      {pending && meta && (
        <motion.div
          key="app-permission-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) respond(false, false); }}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/72 p-4 backdrop-blur-[2px]"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="tavi-perm-title"
            initial={{ opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="flex w-full max-w-[404px] flex-col overflow-hidden rounded-[10px] border border-line bg-surface shadow-2xl"
          >
            <header className="flex items-start justify-between gap-3 border-b border-line-muted px-4 py-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[7px] border border-line bg-elevated text-ink">
                  {pending.kind === 'microphone' ? (
                    <Mic className="h-4 w-4" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <h3 id="tavi-perm-title" className="text-[12.5px] font-semibold leading-tight text-ink">
                    {meta.title}
                  </h3>
                  <p className="mt-0.5 text-[10px] text-ink-muted">{meta.subtitle}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close permission prompt"
                onClick={() => respond(false, false)}
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[5px] text-ink-secondary transition-colors hover:bg-hover hover:text-ink cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </header>

            <div className="flex flex-col gap-3 px-4 py-3.5">
              <p className="text-[11.5px] leading-relaxed text-ink-secondary">{meta.body}</p>

              {pending.detail && (
                <div className="flex items-center gap-2 rounded-[6px] border border-line-muted bg-surface-deep px-2.5 py-1.5">
                  <span className="text-[10px] uppercase tracking-wider text-ink-muted">
                    {pending.kind === 'microphone' ? 'Feature' : 'File'}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-num text-[10.5px] text-ink">
                    {pending.detail}
                  </span>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <label className="inline-flex items-center gap-2 text-[11px] text-ink-secondary select-none cursor-pointer">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                    className="h-3.5 w-3.5 rounded-[3px] accent-white cursor-pointer"
                  />
                  <span>Always allow on this device</span>
                </label>
              </div>

              <div className="flex items-center gap-1.5 text-[10px] text-ink-muted">
                <ShieldCheck className="h-3 w-3 shrink-0 text-bull-bright" />
                <span>{meta.badge} · Change anytime in Settings</span>
              </div>
            </div>

            <footer className="flex items-center justify-end gap-2 border-t border-line-muted bg-surface-deep/50 px-4 py-2.5">
              <button
                type="button"
                onClick={() => respond(false, false)}
                className="inline-flex h-[30px] items-center rounded-[5px] border border-line bg-elevated px-3 text-[11px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
              >
                Don&apos;t Allow
              </button>
              <button
                type="button"
                onClick={() => respond(true, remember)}
                className="inline-flex h-[30px] items-center rounded-[5px] bg-white px-3.5 text-[11px] font-semibold text-black transition-colors hover:bg-neutral-200 cursor-pointer"
              >
                {meta.allowLabel}
              </button>
            </footer>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
