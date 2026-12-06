import { useEffect, useMemo } from 'react';
import { ArrowUpRight, Download, Loader2, ShieldCheck, Sparkles, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  formatBytes,
  formatReleaseDate,
  parseChangelogMarkdown,
} from '@/lib/updates/changelog-utils';
import { openExternalReleaseUrl } from '@/lib/updates/updater-client';
import { cn } from '@/lib/utils';
import { useUpdateStore } from '@/stores/update-state';
import { ChangelogContentView } from './changelog-content-view';
import type { UpdateInstallPhase } from '@/lib/updates/updater-client';

function phaseCaption(phase: UpdateInstallPhase, downloaded: number, total: number | null): string {
  if (phase === 'downloading') {
    if (total && total > 0) {
      const pct = Math.min(100, Math.round((downloaded / total) * 100));
      return `Downloading update · ${pct}% · ${formatBytes(downloaded)} / ${formatBytes(total)}`;
    }
    return `Downloading update · ${formatBytes(downloaded)}`;
  }
  if (phase === 'verifying') return 'Verifying Ed25519 signature…';
  if (phase === 'installing') return 'Stopping managed MT5 & running in-place upgrade…';
  if (phase === 'restarting') return 'Restarting VEXEL…';
  return '';
}

export function UpdateChangelogModal() {
  const open = useUpdateStore((s) => s.modalOpen);
  const outcome = useUpdateStore((s) => s.outcome);
  const pendingAutoPrompt = useUpdateStore((s) => s.pendingAutoPrompt);
  const splashActive = useUpdateStore((s) => s.splashActive);
  const installPhase = useUpdateStore((s) => s.installPhase);
  const downloadedBytes = useUpdateStore((s) => s.downloadedBytes);
  const totalBytes = useUpdateStore((s) => s.totalBytes);
  const installError = useUpdateStore((s) => s.installError);
  const closeModal = useUpdateStore((s) => s.closeModal);
  const flushAutoPrompt = useUpdateStore((s) => s.flushAutoPrompt);
  const skipUpdateVersion = useUpdateStore((s) => s.skipUpdateVersion);
  const installUpdate = useUpdateStore((s) => s.installUpdate);

  const update = outcome?.status === 'update-available' ? outcome : null;
  const isBusy =
    installPhase === 'downloading' ||
    installPhase === 'verifying' ||
    installPhase === 'installing' ||
    installPhase === 'restarting';

  useEffect(() => {
    if (!pendingAutoPrompt || splashActive) return;
    const timer = window.setTimeout(() => flushAutoPrompt(), 340);
    return () => window.clearTimeout(timer);
  }, [pendingAutoPrompt, splashActive, flushAutoPrompt]);

  useEffect(() => {
    if (!open || isBusy) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isBusy, closeModal]);

  const blocks = useMemo(() => (update?.notes ? parseChangelogMarkdown(update.notes) : []), [update?.notes]);
  const publishedLabel = useMemo(() => formatReleaseDate(update?.publishedAt ?? null), [update?.publishedAt]);
  const progressPct =
    installPhase === 'installing' || installPhase === 'restarting'
      ? 100
      : installPhase === 'verifying'
        ? 96
        : totalBytes && totalBytes > 0
          ? Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))
          : null;

  return (
    <AnimatePresence>
      {open && update && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={isBusy ? undefined : closeModal}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={`VEXEL v${update.latest} update available`}
            initial={{ opacity: 0, scale: 0.98, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 8 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[min(600px,84vh)] w-full max-w-[540px] flex-col overflow-hidden rounded-[8px] border border-line-focus bg-surface shadow-[0_28px_72px_rgba(0,0,0,0.92)]"
          >
            <div className="flex h-[46px] shrink-0 items-center justify-between border-b border-line bg-surface-deep px-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-bull-bright" />
                <span className="text-[12.5px] font-semibold tracking-tight text-ink">Update Available</span>
                <span className="rounded-[3px] border border-bull/40 bg-bull/14 px-1.5 py-0.5 font-num text-[10px] font-semibold text-bull-bright">
                  v{update.current} → v{update.latest}
                </span>
                {publishedLabel && (
                  <span className="hidden sm:inline font-num text-[10px] text-ink-muted">· {publishedLabel}</span>
                )}
              </div>
              <button
                type="button"
                aria-label="Close update dialog"
                disabled={isBusy}
                onClick={closeModal}
                className="flex h-6 w-6 items-center justify-center rounded-[4px] text-ink-muted transition-colors hover:bg-hover hover:text-ink disabled:opacity-40 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3.5">
              <div className="mb-2 flex items-center justify-between">
                <span className="font-num text-[9.5px] font-semibold uppercase tracking-[0.1em] text-ink-muted">
                  Release Notes · v{update.latest}
                </span>
                <button
                  type="button"
                  onClick={() => void openExternalReleaseUrl(update.url)}
                  className="inline-flex items-center gap-1 font-num text-[10px] text-ink-secondary transition-colors hover:text-ink cursor-pointer"
                >
                  Open on GitHub <ArrowUpRight className="h-3 w-3" />
                </button>
              </div>

              <div className="rounded-[6px] border border-line bg-surface-deep px-3.5 py-3 text-[11.5px] leading-relaxed text-ink-secondary">
                <ChangelogContentView blocks={blocks} />
              </div>

              <div className="mt-3 flex items-start gap-2 rounded-[5px] border border-line bg-surface-deep/70 px-3 py-2 text-[10px] leading-snug text-ink-muted">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-secondary" />
                <span>
                  {update.canInstallInApp
                    ? 'Verified Ed25519 in-place upgrade — updates VEXEL and VexelBridge.ex5 automatically without wiping drawings, journal, trade history, or MT5 credentials.'
                    : update.updaterNote ?? 'Running the installer upgrades VEXEL in-place — drawings, journal, trade history, and MT5 credentials are preserved.'}
                </span>
              </div>

              {isBusy && (
                <div className="mt-3 rounded-[5px] border border-line bg-surface-deep px-3 py-2.5">
                  <div className="mb-1.5 flex items-center justify-between gap-2 font-num text-[10px] text-ink">
                    <span className="inline-flex items-center gap-1.5">
                      <Loader2 className="h-3 w-3 animate-spin text-bull-bright" />
                      {phaseCaption(installPhase, downloadedBytes, totalBytes)}
                    </span>
                    {progressPct !== null && <span className="text-ink-muted">{progressPct}%</span>}
                  </div>
                  <div className="h-[3px] w-full overflow-hidden rounded-full bg-line">
                    <div
                      className={cn(
                        'h-full transition-[width] duration-150',
                        installPhase === 'installing' || installPhase === 'restarting' ? 'bg-bull' : 'bg-white',
                        progressPct === null && 'w-1/3 animate-pulse',
                      )}
                      style={progressPct !== null ? { width: `${progressPct}%` } : undefined}
                    />
                  </div>
                </div>
              )}

              {installPhase === 'error' && installError && (
                <div className="mt-3 border-l-2 border-bear bg-bear/10 px-3 py-2 text-[10.5px] text-bear-bright">
                  {installError}
                </div>
              )}
            </div>

            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-deep px-4 py-3">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => skipUpdateVersion(update.latest)}
                className="font-num text-[10px] text-ink-muted transition-colors hover:text-ink disabled:opacity-40 cursor-pointer"
              >
                Skip v{update.latest}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={closeModal}
                  className="h-[30px] rounded-[4px] border border-line bg-surface px-3 text-[11px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink disabled:opacity-40 cursor-pointer"
                >
                  Later
                </button>
                {update.canInstallInApp ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void installUpdate()}
                    className="inline-flex h-[30px] items-center gap-1.5 rounded-[4px] bg-white px-3.5 text-[11px] font-semibold text-black transition-colors hover:bg-neutral-200 disabled:opacity-60 cursor-pointer"
                  >
                    {isBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                    <span>{installPhase === 'error' ? 'Retry Install' : isBusy ? 'Updating…' : 'Install & Restart'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void openExternalReleaseUrl(update.url)}
                    className="inline-flex h-[30px] items-center gap-1.5 rounded-[4px] bg-white px-3.5 text-[11px] font-semibold text-black transition-colors hover:bg-neutral-200 cursor-pointer"
                  >
                    <span>Download Release</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
