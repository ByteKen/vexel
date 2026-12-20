import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { cn } from '@/lib/utils';
import { DataWindowView } from './data-window-view';
import { useObjectTreeStore } from './object-tree-state';
import { ObjectTreeView } from './object-tree-view';
import type { ObjectTreeSubTab } from './object-tree-state';

const TABS: ReadonlyArray<{ id: ObjectTreeSubTab; label: string }> = [
  { id: 'tree', label: 'Object tree' },
  { id: 'data', label: 'Data window' },
];

export function ObjectTreeDockView() {
  const reducedMotion = useReducedMotion();
  const subTab = useObjectTreeStore((s) => s.subTab);
  const setSubTab = useObjectTreeStore((s) => s.setSubTab);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-surface">
      <div className="shrink-0 border-b border-line px-2.5 py-2">
        <div
          role="tablist"
          aria-label="Object tree and data window"
          className="grid grid-cols-2 gap-0.5 rounded-[8px] border border-white/[0.08] bg-[#121216] p-[3px]"
        >
          {TABS.map((t) => {
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSubTab(t.id)}
                className={cn(
                  'relative h-[28px] rounded-[6px] text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/45 cursor-pointer',
                  active ? 'font-medium text-white' : 'text-[#9296a6] hover:text-[#e2e4ec]',
                )}
              >
                {active && (
                  <motion.span
                    layoutId={reducedMotion ? undefined : 'object-tree-subtab-pill'}
                    transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                    className="pointer-events-none absolute inset-0 rounded-[6px] bg-[#2a2b32] ring-1 ring-inset ring-white/[0.1]"
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          {subTab === 'tree' ? (
            <motion.div
              key="tree"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reducedMotion ? 0.05 : 0.12 }}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <ObjectTreeView />
            </motion.div>
          ) : (
            <motion.div
              key="data"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reducedMotion ? 0.05 : 0.12 }}
              className="flex min-h-0 flex-1 flex-col overflow-hidden"
            >
              <DataWindowView />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
