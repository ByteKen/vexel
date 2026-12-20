import { ArrowRight, ExternalLink, FolderSearch, Minus, RefreshCw, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  handleSplashDragMouseDown, handleTitlebarMouseDown, MacTrafficLights, WindowControls,
} from '@/components/shared/window-controls';
import { VexelMark } from '@/components/ui/vexel-mark';
import { isTauriRuntime } from '@/lib/bridge/mt5-client';
import { isMacDesktop } from '@/lib/platform';
import { cn } from '@/lib/utils';
import { useUpdateStore } from '@/stores/update-state';
import { BootConsentCard } from './boot-consent-card';
import { BootLiquidCanvas } from './boot-liquid-canvas';
import { BootLocatePanel } from './boot-locate-panel';
import { dispatchSplashPreview, PREVIEW_SPLASH_EVENT, useBootSplash } from './use-boot-splash';
import type { BootSplashStage } from './boot-liquid-canvas';

export { dispatchSplashPreview, PREVIEW_SPLASH_EVENT };

const STAGE_COPY: Record<BootSplashStage, { caption: string; pct: number }> = {
  welcome: { caption: 'Local-first MetaTrader 5 workstation', pct: 0 },
  idle: { caption: 'Preparing workspace…', pct: 16 },
  detecting: { caption: 'Locating MetaTrader 5…', pct: 28 },
  locate: { caption: 'MetaTrader 5 not found automatically', pct: 32 },
  launching: { caption: 'Starting MetaTrader 5…', pct: 58 },
  handshake: { caption: 'Syncing VexelBridge…', pct: 84 },
  ready: { caption: 'Workspace ready', pct: 100 },
  error: { caption: 'Startup connection interrupted', pct: 100 },
};

const PREVIEW_STAGES: readonly BootSplashStage[] = ['welcome', 'detecting', 'locate', 'launching', 'handshake', 'ready', 'error'];

export function BootSplashOverlay() {
  const boot = useBootSplash();
  const appVersion = useUpdateStore((s) => s.appVersion);
  const { stage, previewMode, isUpdating } = boot;
  const meta = STAGE_COPY[stage];

  const isCompactHero = stage === 'welcome' || stage === 'locate';
  const showProgressBar = stage !== 'welcome' && stage !== 'locate';
  const showRecoveryFooter = !previewMode && (stage === 'locate' || stage === 'error' || boot.slowBoot);

  return (
    <AnimatePresence>
      {boot.visible && (
        <motion.div
          initial={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 0.992 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
          onMouseDown={previewMode ? undefined : handleSplashDragMouseDown}
          className={cn(
            'fixed inset-0 z-[60] flex flex-col overflow-hidden bg-[#04070f] text-ink select-none',
            !previewMode && 'border border-white/10',
          )}
        >
          <BootLiquidCanvas stage={stage} />
          {!previewMode && <SplashWindowControls />}

          {previewMode && (
            <div onMouseDown={handleTitlebarMouseDown} className="relative z-10 flex h-[44px] w-full shrink-0 items-center justify-between pl-4">
              <div className="flex items-center gap-2">
                <MacTrafficLights />
                <span className="font-num text-[9.5px] uppercase tracking-[0.14em] text-white/55">PREVIEW // SPLASH</span>
              </div>
              <WindowControls />
            </div>
          )}

          <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 py-6">
            <motion.div
              layout
              transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
              className="flex w-full max-w-[620px] flex-col items-center text-center"
            >
              {/* Minimal frosted glass logo badge */}
              <motion.div
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className={cn(
                  'relative flex items-center justify-center rounded-[18px] border border-white/15 bg-black/38 shadow-[0_14px_44px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.16)] backdrop-blur-xl transition-all duration-300',
                  isCompactHero ? 'h-[52px] w-[52px]' : 'h-[68px] w-[68px]',
                )}
              >
                <VexelMark className={cn('transition-all duration-300', isCompactHero ? 'h-7 w-7' : 'h-9 w-9')} />
              </motion.div>

              <div className={cn('flex items-baseline gap-2', isCompactHero ? 'mt-3' : 'mt-4')}>
                <h1 className={cn('font-semibold tracking-[0.14em] text-white uppercase', isCompactHero ? 'text-[17px]' : 'text-[20px]')}>
                  Vexel
                </h1>
                <span className="font-num text-[10px] tracking-[0.06em] text-white/45">v{appVersion}</span>
              </div>

              <p className={cn('mt-1.5 text-[11.5px] transition-colors', stage === 'error' ? 'text-bear-bright' : stage === 'ready' ? 'text-bull-bright' : 'text-white/65')}>
                {isUpdating ? 'Installing MetaTrader 5 LiveUpdate…' : meta.caption}
              </p>

              {boot.targetLabel && stage !== 'welcome' && stage !== 'locate' && (
                <p className="mt-1 font-num text-[10px] tracking-[0.06em] text-white/40">{boot.targetLabel}</p>
              )}

              {showProgressBar && (
                <div className="mt-5 h-[2px] w-[148px] overflow-hidden rounded-full bg-white/12">
                  <motion.div
                    className={cn(
                      'h-full rounded-full',
                      stage === 'error'
                        ? 'bg-bear-bright'
                        : stage === 'ready'
                          ? 'bg-bull-bright'
                          : 'bg-gradient-to-r from-sky-400/70 via-white to-sky-300/80',
                    )}
                    initial={{ width: '0%' }}
                    animate={{ width: `${meta.pct}%` }}
                    transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
                  />
                </div>
              )}

              {stage === 'welcome' && <BootConsentCard onAccept={boot.acceptConsent} />}

              {stage === 'locate' && (
                <div
                  data-no-drag="true"
                  onMouseDown={(e) => e.stopPropagation()}
                  className="mt-4 w-full rounded-[12px] border border-white/12 bg-black/52 pb-4 text-left shadow-[0_24px_64px_rgba(0,0,0,0.65)] backdrop-blur-xl"
                >
                  <BootLocatePanel
                    manualPath={boot.manualPath} scanning={boot.scanningFolder} notice={boot.scanNotice}
                    terminals={boot.locatedTerminals} onManualPathChange={boot.setManualPath}
                    onBrowse={() => void boot.browseMt5Folder()} onScan={(p) => void boot.scanManualFolder(p)}
                    onSelectTerminal={(t) => void boot.selectLocatedTerminal(t)}
                  />
                </div>
              )}

              {boot.bootError && (
                <div className="mt-4 max-w-[460px] rounded-[8px] border border-bear/40 bg-black/55 px-3.5 py-2 font-num text-[10.5px] text-bear-bright backdrop-blur-md">
                  {boot.bootError}
                </div>
              )}

              {boot.slowBoot && !boot.bootError && !previewMode && stage !== 'welcome' && (
                <p className="mt-3 text-[10.5px] text-white/45">
                  Waiting on MetaTrader 5 — broker login or LiveUpdate may be running in background.
                </p>
              )}
            </motion.div>
          </div>

          {(previewMode || showRecoveryFooter) && (
            <div className="relative z-10 flex h-[42px] shrink-0 flex-wrap items-center justify-center gap-x-4 gap-y-1 px-6 text-[10.5px] text-white/55">
              {previewMode ? (
                <>
                  {PREVIEW_STAGES.map((st) => (
                    <button
                      key={st} type="button" onClick={() => boot.selectPreviewStage(st)}
                      className={cn('font-num text-[9.5px] uppercase tracking-[0.1em] transition-colors cursor-pointer', stage === st ? 'text-white' : 'text-white/45 hover:text-white/80')}
                    >
                      {st}
                    </button>
                  ))}
                  <span className="h-2.5 w-[1px] bg-white/15" />
                  <button type="button" onClick={boot.runPreviewSequence} className="inline-flex items-center gap-1 text-white/75 hover:text-white cursor-pointer">
                    <RefreshCw className="h-2.5 w-2.5" /> Replay
                  </button>
                  <span className="h-2.5 w-[1px] bg-white/15" />
                  <button type="button" onClick={boot.dismiss} className="text-white hover:text-sky-200 cursor-pointer">Close (Esc)</button>
                </>
              ) : (
                <>
                  {stage === 'error' && (
                    <button type="button" onClick={() => void boot.startAutoBoot()} className="inline-flex items-center gap-1 font-medium text-white hover:text-sky-200 cursor-pointer">
                      <RefreshCw className="h-3 w-3" /> Retry
                    </button>
                  )}
                  {stage === 'error' && <span className="h-2.5 w-[1px] bg-white/15" />}
                  {(stage === 'locate' || stage === 'error') && (
                    <button
                      type="button"
                      onClick={stage === 'locate' ? () => void boot.browseMt5Folder() : boot.openLocateStage}
                      className="inline-flex items-center gap-1 text-white/70 hover:text-white cursor-pointer"
                    >
                      <FolderSearch className="h-3 w-3" /> Change Folder
                    </button>
                  )}
                  {(stage === 'locate' || stage === 'error') && <span className="h-2.5 w-[1px] bg-white/15" />}
                  <button
                    type="button"
                    onClick={boot.continueWithoutMt5}
                    title="Open Vexel workspace for offline charts or external MT5 over TCP 127.0.0.1:7410"
                    className="inline-flex items-center gap-1 font-medium text-white hover:text-sky-200 cursor-pointer"
                  >
                    <span>Continue without MT5</span>
                    <ArrowRight className="h-3 w-3" />
                  </button>
                  {stage !== 'locate' && (
                    <>
                      <span className="h-2.5 w-[1px] bg-white/15" />
                      <button type="button" onClick={boot.showMt5Window} className="inline-flex items-center gap-1 text-white/70 hover:text-white cursor-pointer">
                        <ExternalLink className="h-3 w-3" /> Show MT5
                      </button>
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function SplashWindowControls() {
  if (!isTauriRuntime()) return null;
  const invokeWin = (action: 'min' | 'close') => {
    void import('@tauri-apps/api/window').then(({ getCurrentWindow }) => {
      const win = getCurrentWindow();
      if (action === 'min') void win.minimize();
      else void win.close();
    });
  };
  if (isMacDesktop()) {
    return (
      <div data-no-drag="true" className="group absolute left-3 top-2.5 z-20 flex items-center gap-[7px]">
        <button type="button" aria-label="Close Vexel" title="Close" onClick={() => invokeWin('close')} className="flex h-[12px] w-[12px] items-center justify-center rounded-full bg-[#ff5f57]/90 text-[8px] font-bold leading-none text-black/0 transition-colors hover:bg-[#ff5f57] group-hover:text-black/75 cursor-pointer">×</button>
        <button type="button" aria-label="Minimize window" title="Minimize" onClick={() => invokeWin('min')} className="flex h-[12px] w-[12px] items-center justify-center rounded-full bg-[#febc2e]/90 text-[8px] font-bold leading-none text-black/0 transition-colors hover:bg-[#febc2e] group-hover:text-black/75 cursor-pointer">−</button>
      </div>
    );
  }
  return (
    <div data-no-drag="true" className="absolute right-0 top-0 z-20 flex items-stretch">
      <button type="button" aria-label="Minimize window" title="Minimize" onClick={() => invokeWin('min')} className="flex h-[30px] w-[36px] items-center justify-center text-white/60 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"><Minus className="h-3.5 w-3.5 stroke-[1.6]" /></button>
      <button type="button" aria-label="Close Vexel" title="Close Vexel" onClick={() => invokeWin('close')} className="flex h-[30px] w-[38px] items-center justify-center text-white/60 transition-colors hover:bg-[#f23645] hover:text-white cursor-pointer"><X className="h-3.5 w-3.5 stroke-[1.7]" /></button>
    </div>
  );
}
