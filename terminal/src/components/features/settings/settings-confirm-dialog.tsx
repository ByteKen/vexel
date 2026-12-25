import { useEffect, useRef } from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';
import { SETTINGS_FOCUS_RING } from './settings-primitives';
import { formatChangedSections } from './settings-snapshot-utils';
import type { SettingsChangeSection } from './settings-snapshot-utils';

interface SettingsConfirmDialogProps {
  open: boolean;
  changedSections: readonly SettingsChangeSection[];
  onDiscard: () => void;
  onCancel: () => void;
  onSave: () => void;
}

/** Confirmation prompt shown when closing Settings with unsaved changes. */
export function SettingsConfirmDialog({
  open,
  changedSections,
  onDiscard,
  onCancel,
  onSave,
}: SettingsConfirmDialogProps) {
  const reducedMotion = useReducedMotion();
  const saveBtnRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const rafId = requestAnimationFrame(() => saveBtnRef.current?.focus());
    return () => cancelAnimationFrame(rafId);
  }, [open]);

  const sectionText = formatChangedSections(changedSections);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.12 }}
          onClick={onCancel}
          className="absolute inset-0 z-30 flex items-center justify-center bg-black/65 p-4 backdrop-blur-[2px]"
        >
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="settings-confirm-title"
            aria-describedby="settings-confirm-desc"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 4 }}
            transition={{ duration: reducedMotion ? 0 : 0.14, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[392px] overflow-hidden rounded-[8px] border border-line bg-elevated shadow-[0_24px_64px_rgba(0,0,0,0.85)]"
          >
            <div className="p-4">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-amber-500/35 bg-amber-500/12 text-amber-300">
                  <AlertTriangle className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 id="settings-confirm-title" className="text-[13px] font-semibold tracking-tight text-ink">
                    Save changes to Settings?
                  </h3>
                  <p id="settings-confirm-desc" className="mt-1 text-[11.5px] leading-relaxed text-ink-muted">
                    You modified{' '}
                    <span className="font-medium text-ink-secondary">{sectionText || 'your settings'}</span>.
                    Save these changes before closing, or discard them to restore your previous configuration.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-line bg-surface-deep/75 px-4 py-2.5">
              <button
                type="button"
                onClick={onDiscard}
                className={cn(
                  'h-[28px] rounded-[4px] border border-bear/45 bg-bear/10 px-2.5 text-[11px] font-medium text-bear-bright transition-colors hover:border-bear/70 hover:bg-bear/20 cursor-pointer',
                  SETTINGS_FOCUS_RING,
                )}
              >
                Discard
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={onCancel}
                  className={cn(
                    'h-[28px] rounded-[4px] border border-line bg-surface px-2.5 text-[11px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer',
                    SETTINGS_FOCUS_RING,
                  )}
                >
                  Keep Editing
                </button>
                <button
                  ref={saveBtnRef}
                  type="button"
                  onClick={onSave}
                  className={cn(
                    'h-[28px] rounded-[4px] bg-white px-3 text-[11px] font-semibold text-black transition-colors hover:bg-neutral-200 cursor-pointer',
                    SETTINGS_FOCUS_RING,
                  )}
                >
                  Save &amp; Close
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface SettingsUnsavedBarProps {
  isDirty: boolean;
  savedNotice: boolean;
  changedSections: readonly SettingsChangeSection[];
  onDiscard: () => void;
  onSave: () => void;
}

/** Compact bottom footer bar inside Settings showing pending changes or brief saved confirmation. */
export function SettingsUnsavedBar({
  isDirty,
  savedNotice,
  changedSections,
  onDiscard,
  onSave,
}: SettingsUnsavedBarProps) {
  const reducedMotion = useReducedMotion();
  const visible = isDirty || savedNotice;

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          key="settings-unsaved-bar"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
          animate={reducedMotion ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.18, ease: [0.16, 1, 0.3, 1] }}
          className="shrink-0 overflow-hidden"
        >
          <div className="flex min-h-[44px] items-center border-t border-line bg-surface-deep px-4 py-2">
            <AnimatePresence mode="wait" initial={false}>
              {isDirty ? (
                <motion.div
                  key="dirty"
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 2 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -2 }}
                  transition={{ duration: reducedMotion ? 0 : 0.12 }}
                  className="flex w-full items-center justify-between gap-3"
                >
                  <div className="flex min-w-0 items-center gap-2 text-[11px] text-ink-secondary">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
                    <span className="truncate">
                      Unsaved changes in{' '}
                      <span className="font-medium text-ink">{formatChangedSections(changedSections)}</span>
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={onDiscard}
                      className={cn(
                        'h-[27px] rounded-[4px] border border-line bg-surface px-2.5 text-[11px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer',
                        SETTINGS_FOCUS_RING,
                      )}
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      onClick={onSave}
                      className={cn(
                        'h-[27px] rounded-[4px] bg-white px-3 text-[11px] font-semibold text-black transition-colors hover:bg-neutral-200 cursor-pointer',
                        SETTINGS_FOCUS_RING,
                      )}
                    >
                      Save Changes
                    </button>
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key="saved"
                  role="status"
                  aria-live="polite"
                  initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 2 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -2 }}
                  transition={{ duration: reducedMotion ? 0 : 0.12 }}
                  className="flex items-center gap-1.5 text-[11px] text-bull-bright"
                >
                  <Check className="h-3.5 w-3.5 shrink-0" />
                  <span>Settings saved</span>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
