import { ExternalLink, RefreshCw } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  handleSplashDragMouseDown,
  handleTitlebarMouseDown,
  WindowControls,
} from '@/components/shared/window-controls';
import { VexelMark } from '@/components/ui/vexel-mark';
import { cn } from '@/lib/utils';
import { useUpdateStore } from '@/stores/update-state';
import { BootLocatePanel } from './boot-locate-panel';
import { BootPhysicsCanvas } from './boot-physics-canvas';
import { BootStepsView } from './boot-steps-view';
import { dispatchSplashPreview, PREVIEW_SPLASH_EVENT, useBootSplash } from './use-boot-splash';
import type { BootPhysicsStage } from './boot-physics-engine';

export { dispatchSplashPreview, PREVIEW_SPLASH_EVENT };

const GRID_MASK_STYLE: React.CSSProperties = {
  backgroundImage:
    'linear-gradient(to right, rgba(255,255,255,0.022) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.022) 1px, transparent 1px)',
  backgroundSize: '48px 48px',
  maskImage: 'radial-gradient(ellipse 68% 64% at 50% 48%, black 18%, transparent 82%)',
  WebkitMaskImage: 'radial-gradient(ellipse 68% 64% at 50% 48%, black 18%, transparent 82%)',
};

const STAGE_COPY: Record<BootPhysicsStage, { code: string; caption: string; pct: number }> = {
  idle: { code: 'STANDBY', caption: 'Preparing local workspace…', pct: 12 },
  detecting: { code: 'SCAN // TERM', caption: 'Locating MetaTrader 5 installation…', pct: 24 },
  locate: { code: 'SETUP // LOCATE', caption: 'MetaTrader 5 not detected automatically', pct: 28 },
  launching: { code: 'INIT // WORKER', caption: 'Spawning hidden background terminal…', pct: 52 },
  handshake: { code: 'SYNC // BRIDGE', caption: 'Connecting to VexelBridge EA…', pct: 80 },
  ready: { code: 'LOCK // LIVE', caption: 'Execution stream synchronized', pct: 100 },
  error: { code: 'HALT // FAULT', caption: 'Startup handshake interrupted', pct: 100 },
};

const PREVIEW_STAGES: readonly BootPhysicsStage[] = ['detecting', 'locate', 'launching', 'handshake', 'ready', 'error'];

export function BootSplashOverlay() {
  const boot = useBootSplash();
  const appVersion = useUpdateStore((s) => s.appVersion);
  const checkingUpdate = useUpdateStore((s) => s.checking);
  const updateOutcome = useUpdateStore((s) => s.outcome);
  const skippedVersion = useUpdateStore((s) => s.skippedVersion);
  const { stage, previewMode, isUpdating } = boot;
  const meta = STAGE_COPY[stage];

  const showRecoveryFooter = !previewMode && (stage === 'error' || boot.slowBoot);

  return (
    <AnimatePresence>
      {boot.visible && (
        <motion.div
          initial={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.992 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          onMouseDown={previewMode ? undefined : handleSplashDragMouseDown}
          className={cn(
            'fixed inset-0 z-[60] flex flex-col overflow-hidden bg-surface text-ink select-none',
            !previewMode && 'border border-line',
          )}
        >
          <div className="pointer-events-none absolute inset-0" style={GRID_MASK_STYLE} />

          {previewMode && (
            <div
              onMouseDown={handleTitlebarMouseDown}
              className="relative z-10 flex h-[44px] w-full shrink-0 items-center justify-between pl-4"
            >
              <span className="font-num text-[9.5px] uppercase tracking-[0.14em] text-ink-muted">
                PREVIEW // SPRING OSCILLOGRAPH
              </span>
              <WindowControls />
            </div>
          )}

          <div
            className={cn(
              'relative z-10 flex flex-1 flex-col items-center justify-center',
              previewMode ? 'px-6 pb-4' : 'px-5 py-6',
            )}
          >
            <div className="w-full max-w-[700px]">
              <div className="mb-1.5 flex items-center justify-between pl-[18px] pr-[68px] font-num text-[9px] uppercase tracking-[0.14em]">
                <span className={cn(stage === 'error' ? 'text-bear-bright' : stage === 'ready' ? 'text-bull-bright' : 'text-ink-muted')}>
                  {meta.code}
                </span>
                <span className="text-[#4a4a4a]">
                  <span className="hidden sm:inline">MOVE OR CLICK CHART · </span>
                  T+{boot.elapsedSec.toFixed(1).padStart(4, '0')}S
                </span>
              </div>

              <BootPhysicsCanvas
                key={boot.canvasKey}
                stage={stage}
                className={cn('w-full transition-[height] duration-300', stage === 'locate' ? 'h-[152px]' : 'h-[236px]')}
              />

              <div className="mx-[18px] h-[1px] overflow-hidden bg-line-muted">
                <motion.div
                  className={cn('h-full', stage === 'error' ? 'bg-bear' : stage === 'ready' ? 'bg-bull' : 'bg-white')}
                  initial={{ width: '0%' }}
                  animate={{ width: `${meta.pct}%` }}
                  transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                />
              </div>

              <div className="mt-5 grid grid-cols-1 gap-6 px-[18px] sm:grid-cols-[1.15fr_1fr] sm:items-end">
                <div className="flex flex-col">
                  <div className="flex items-baseline gap-2.5">
                    <div className="flex items-center gap-2.5">
                      <VexelMark className="h-6 w-6" />
                      <span className="font-num text-[22px] font-semibold tracking-[0.06em] text-ink">Vexel</span>
                    </div>
                    <span className="font-num text-[9.5px] tracking-[0.08em] text-ink-muted">v{appVersion}</span>
                  </div>
                  <p className="mt-2.5 text-[11px] text-ink-secondary">
                    {isUpdating ? 'Installing MetaTrader 5 LiveUpdate…' : meta.caption}
                  </p>
                  <div className="mt-1.5 flex items-center gap-2.5 font-num text-[9.5px] uppercase tracking-[0.1em] text-ink-muted">
                    <span>{String(meta.pct).padStart(3, '0')}%</span>
                    <span className="h-2 w-[1px] bg-line" />
                    <span className="truncate">{previewMode ? 'INTERACTIVE DEMO' : boot.targetLabel ?? 'INITIALIZING'}</span>
                  </div>
                </div>

                <BootStepsView
                  stage={stage}
                  isUpdatingMt5={isUpdating}
                  previewMode={previewMode}
                  appVersion={appVersion}
                  checkingUpdate={checkingUpdate}
                  updateOutcome={updateOutcome}
                  skippedVersion={skippedVersion}
                />
              </div>

              {stage === 'locate' && (
                <BootLocatePanel
                  manualPath={boot.manualPath}
                  scanning={boot.scanningFolder}
                  notice={boot.scanNotice}
                  terminals={boot.locatedTerminals}
                  onManualPathChange={boot.setManualPath}
                  onBrowse={() => void boot.browseMt5Folder()}
                  onScan={(p) => void boot.scanManualFolder(p)}
                  onSelectTerminal={(t) => void boot.selectLocatedTerminal(t)}
                />
              )}

              {boot.bootError && (
                <div className="mx-[18px] mt-4 border-l-2 border-bear bg-bear/10 px-3 py-2 font-num text-[10px] text-bear-bright">
                  {boot.bootError}
                </div>
              )}

              {boot.slowBoot && !boot.bootError && !previewMode && (
                <p className="mx-[18px] mt-3 font-num text-[9.5px] text-ink-muted">
                  Waiting on MetaTrader 5 — broker auth or LiveUpdate may be running in background.
                </p>
              )}
            </div>
          </div>

          {(previewMode || showRecoveryFooter) && (
            <div className="relative z-10 flex h-[40px] shrink-0 flex-wrap items-center justify-center gap-x-4 gap-y-1 px-6 text-[10px] text-ink-muted">
              {previewMode ? (
                <>
                  {PREVIEW_STAGES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => boot.selectPreviewStage(st)}
                      className={cn(
                        'font-num text-[9.5px] uppercase tracking-[0.1em] transition-colors cursor-pointer',
                        stage === st ? 'text-ink' : 'text-ink-muted hover:text-ink-secondary',
                      )}
                    >
                      {st}
                    </button>
                  ))}
                  <span className="h-2.5 w-[1px] bg-line" />
                  <button type="button" onClick={boot.runPreviewSequence} className="inline-flex items-center gap-1 text-ink-secondary hover:text-ink cursor-pointer">
                    <RefreshCw className="h-2.5 w-2.5" /> Replay
                  </button>
                  <span className="h-2.5 w-[1px] bg-line" />
                  <button type="button" onClick={boot.dismiss} className="text-ink hover:text-white cursor-pointer">
                    Close preview (Esc)
                  </button>
                </>
              ) : (
                <>
                  {stage === 'error' && (
                    <button type="button" onClick={() => void boot.startAutoBoot()} className="inline-flex items-center gap-1 font-medium text-ink hover:text-white cursor-pointer">
                      <RefreshCw className="h-3 w-3" /> Retry
                    </button>
                  )}
                  {stage === 'error' && <span className="h-2.5 w-[1px] bg-line" />}
                  <button type="button" onClick={boot.showMt5Window} className="inline-flex items-center gap-1 text-ink-secondary hover:text-ink cursor-pointer">
                    <ExternalLink className="h-3 w-3" /> Show MT5
                  </button>
                </>
              )}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
