import { Code2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import { ScriptEditorView } from './script-editor-view';

export function ScriptEditorModal() {
  const open = useWorkspaceStore((s) => s.scriptModalOpen);
  const setOpen = useWorkspaceStore((s) => s.setScriptModalOpen);
  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const activeCount = useScriptStore((s) => s.scripts.filter((x) => x.enabled).length);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/68 p-4 backdrop-blur-[2px]"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Pine Script Editor"
            initial={{ opacity: 0, scale: 0.985, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.985, y: 6 }}
            transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="flex h-[min(740px,88vh)] w-full max-w-[1080px] flex-col overflow-hidden rounded-[8px] border border-line-focus bg-surface shadow-[0_28px_72px_rgba(0,0,0,0.92)]"
          >
            <div className="flex h-[46px] shrink-0 items-center justify-between gap-3 border-b border-line bg-surface-deep px-4">
              <div className="flex items-center gap-2">
                <Code2 className="h-3.5 w-3.5 text-ink" />
                <span className="text-[12.5px] font-semibold tracking-tight text-ink">Pine Script Editor</span>
                <span className="rounded-[3px] border border-line bg-surface px-1.5 py-0.5 font-num text-[9.5px] text-ink-muted">
                  {symbol} · {timeframe}
                </span>
                {activeCount > 0 && (
                  <span className="rounded-[3px] border border-bull/40 bg-bull/12 px-1.5 py-0.5 font-num text-[9.5px] font-medium text-bull-bright">
                    {activeCount} on chart
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <kbd className="hidden sm:inline rounded-[3px] border border-line bg-elevated px-1.5 py-0.5 font-num text-[9px] text-ink-muted">
                  Ctrl+Enter Run
                </kbd>
                <button
                  type="button"
                  aria-label="Close Pine Script editor"
                  onClick={() => setOpen(false)}
                  className="flex h-6 w-6 items-center justify-center rounded-[4px] text-ink-muted transition-colors hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-hidden">
              <ScriptEditorView />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
