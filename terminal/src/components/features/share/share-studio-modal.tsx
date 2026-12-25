import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CalendarDays, Camera, Eye, EyeOff, Share2, X } from 'lucide-react';
import { loadTaviLogoImage } from '@/lib/share/share-card-primitives';
import { cn } from '@/lib/utils';
import { useShareStore } from '@/stores/share-state';
import { ShareChartTab } from './share-chart-tab';
import { SharePerformanceTab } from './share-performance-tab';
import type { ShareStudioTab } from '@/stores/share-state';

const TABS: ReadonlyArray<{ id: ShareStudioTab; label: string; icon: React.ReactNode }> = [
  { id: 'chart', label: 'Chart & Drawings', icon: <Camera className="h-3 w-3" /> },
  { id: 'performance', label: 'Monthly Performance', icon: <CalendarDays className="h-3 w-3" /> },
];

export function ShareStudioModal() {
  const open = useShareStore((s) => s.open);
  const tab = useShareStore((s) => s.tab);
  const privacyMode = useShareStore((s) => s.privacyMode);
  const closeShare = useShareStore((s) => s.closeShare);
  const setTab = useShareStore((s) => s.setTab);
  const setPrivacyMode = useShareStore((s) => s.setPrivacyMode);

  const [mountedTabs, setMountedTabs] = useState<Record<ShareStudioTab, boolean>>({ chart: false, performance: false });
  const [bodyHeight, setBodyHeight] = useState<number | null>(null);
  const chartPaneRef = useRef<HTMLDivElement>(null);
  const perfPaneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) {
      setMountedTabs({ chart: false, performance: false });
      setBodyHeight(null);
      return;
    }
    void loadTaviLogoImage();
    setMountedTabs((prev) => (prev[tab] ? prev : { ...prev, [tab]: true }));
  }, [open, tab]);

  useEffect(() => {
    if (!open) return;
    const node = tab === 'chart' ? chartPaneRef.current : perfPaneRef.current;
    if (!node) return;
    const measure = () => {
      const h = Math.ceil(node.getBoundingClientRect().height);
      if (h > 0) setBodyHeight(h);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(node);
    return () => ro.disconnect();
  }, [open, tab, mountedTabs]);

  const isPrivate = privacyMode === 'r-pct';

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="share-studio-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) closeShare(); }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4 backdrop-blur-[2px]"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.98, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: 6 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="flex max-h-[90vh] w-full max-w-[1060px] flex-col overflow-hidden rounded-[10px] border border-line bg-surface shadow-2xl"
          >
            <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Share2 className="h-3.5 w-3.5 text-ink-secondary" />
                <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">Share</h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center rounded-[5px] border border-line bg-surface-deep p-0.5 text-[10.5px]">
                  {TABS.map((item) => {
                    const active = tab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setTab(item.id)}
                        className={cn(
                          'relative inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 font-medium transition-colors cursor-pointer',
                          active ? 'text-ink' : 'text-ink-muted hover:text-ink-secondary',
                        )}
                      >
                        {active && (
                          <motion.span
                            layoutId="share-studio-tab-pill"
                            transition={{ type: 'spring', stiffness: 460, damping: 34 }}
                            className="absolute inset-0 rounded-[4px] bg-elevated ring-1 ring-inset ring-line-focus/60"
                          />
                        )}
                        <span className="relative z-10 inline-flex items-center gap-1.5">
                          {item.icon}
                          <span>{item.label}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                <AnimatePresence initial={false}>
                  {tab === 'performance' && (
                    <motion.button
                      key="privacy-toggle"
                      type="button"
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      transition={{ duration: 0.14 }}
                      onClick={() => setPrivacyMode(isPrivate ? 'full' : 'r-pct')}
                      title={isPrivate ? 'Privacy Mode ON: hiding dollar amounts' : 'Showing full dollar P&L'}
                      className={cn(
                        'inline-flex h-[28px] items-center gap-1.5 rounded-[5px] border px-2.5 text-[10.5px] font-medium transition-colors cursor-pointer',
                        isPrivate
                          ? 'border-bull/45 bg-bull/12 text-bull-bright hover:bg-bull/20'
                          : 'border-line bg-elevated text-ink-secondary hover:border-line-focus hover:text-ink',
                      )}
                    >
                      {isPrivate ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      <span>{isPrivate ? 'Hide $' : 'Showing $'}</span>
                    </motion.button>
                  )}
                </AnimatePresence>

                <button
                  type="button"
                  aria-label="Close Share Studio"
                  onClick={closeShare}
                  className="flex h-[28px] w-[28px] items-center justify-center rounded-[5px] border border-line bg-elevated text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </header>

            <motion.div
              initial={false}
              animate={bodyHeight !== null ? { height: bodyHeight } : undefined}
              transition={{ type: 'spring', stiffness: 360, damping: 34, mass: 0.85 }}
              className="relative min-h-0 max-h-[calc(90vh-53px)] overflow-y-auto overflow-x-hidden bg-surface-deep/45"
            >
              {mountedTabs.chart && (
                <motion.div
                  ref={chartPaneRef}
                  initial={false}
                  animate={{ opacity: tab === 'chart' ? 1 : 0, y: tab === 'chart' ? 0 : 6 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  aria-hidden={tab !== 'chart'}
                  className={tab === 'chart' ? 'relative p-4' : 'pointer-events-none invisible absolute inset-x-0 top-0 p-4'}
                >
                  <ShareChartTab />
                </motion.div>
              )}
              {mountedTabs.performance && (
                <motion.div
                  ref={perfPaneRef}
                  initial={false}
                  animate={{ opacity: tab === 'performance' ? 1 : 0, y: tab === 'performance' ? 0 : 6 }}
                  transition={{ duration: 0.18, ease: 'easeOut' }}
                  aria-hidden={tab !== 'performance'}
                  className={tab === 'performance' ? 'relative p-4' : 'pointer-events-none invisible absolute inset-x-0 top-0 p-4'}
                >
                  <SharePerformanceTab />
                </motion.div>
              )}
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
