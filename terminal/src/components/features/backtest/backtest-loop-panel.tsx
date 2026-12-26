import { useState } from 'react';
import { AlertCircle, Play, RefreshCw, SlidersHorizontal, Sparkles } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChatLoopCriteriaPicker } from '@/components/features/agent/chat-loop-criteria-picker';
import { formatCriterionValue, getCriterionMeta } from '@/lib/backtest/backtest-loop-criteria';
import { isStrategyCode } from '@/lib/backtest/strategy-backtest-runner';
import { useBacktestLoopStore } from '@/stores/backtest-loop-state';
import { useBacktestStore } from '@/stores/backtest-state';
import { CUSTOM_RULE_ID, useBacktestStressStore } from '@/stores/backtest-stress-state';
import { useChatSkillsStore } from '@/stores/chat-skills-state';
import { useChatStore } from '@/stores/chat-state';
import { useScriptStore } from '@/stores/script-state';
import { useWorkspaceStore } from '@/stores/workspace-state';
import {
  addLoopWinnerToChart, inspectLoopWinnerCode, openLoopWinnerReport, resolveLoopBars,
} from './backtest-loop-actions';
import { BacktestLoopPipeline } from './backtest-loop-pipeline';
import { BacktestLoopRunnerUps } from './backtest-loop-runner-ups';
import { BacktestLoopWinners } from './backtest-loop-winners';
import { BacktestOosSlider } from './backtest-oos-slider';

export function BacktestLoopPanel() {
  const reducedMotion = useReducedMotion();
  const phase = useBacktestLoopStore((s) => s.phase);
  const config = useBacktestLoopStore((s) => s.config);
  const attempts = useBacktestLoopStore((s) => s.attempts);
  const winners = useBacktestLoopStore((s) => s.winners);
  const statusText = useBacktestLoopStore((s) => s.statusText);
  const startedAtMs = useBacktestLoopStore((s) => s.startedAtMs);
  const elapsedMs = useBacktestLoopStore((s) => s.elapsedMs);
  const plannedTotal = useBacktestLoopStore((s) => s.plannedTotal);
  const error = useBacktestLoopStore((s) => s.error);
  const { stopLoop, startLoop, resetToWizard, updateConfig, setCriteria } = useBacktestLoopStore.getState();
  const [showManualCfg, setShowManualCfg] = useState(false);
  const stressRuleName = useBacktestStressStore((s) => {
    const r = s.selectedRuleId === CUSTOM_RULE_ID ? s.customRule : (s.presets.find((p) => p.id === s.selectedRuleId) ?? s.presets[0]);
    return r ? `${r.firm} ${r.name}` : 'FTMO 2-Step';
  });

  const symbol = useWorkspaceStore((s) => s.symbol);
  const timeframe = useWorkspaceStore((s) => s.timeframe);
  const backtestConfig = useBacktestStore((s) => s.config);
  const selectedScriptId = useBacktestStore((s) => s.selectedScriptId);
  const scripts = useScriptStore((s) => s.scripts);
  const activeScript = scripts.find((s) => s.id === selectedScriptId && isStrategyCode(s.code))
    ?? scripts.find((s) => isStrategyCode(s.code))
    ?? null;

  const chatConfig = useChatStore((s) => s.config);
  const presets = useChatStore((s) => s.presets);
  const keyStatuses = useChatStore((s) => s.keyStatuses);
  const activePreset = presets.find((p) => p.id === chatConfig.provider) ?? presets[0];
  const keyStatus = keyStatuses.find((k) => k.provider === chatConfig.provider);
  const aiReady = Boolean(!activePreset?.requiresKey || keyStatus?.configured);
  const running = phase === 'running';
  const bars = resolveLoopBars(symbol, timeframe);
  const isIdle = phase === 'wizard' && attempts.length === 0;

  const openChatWithLoopSkill = () => {
    if (!useChatStore.getState().streaming) {
      const loopSkill = useChatSkillsStore.getState().skills.find((sk) => sk.slug === 'loop');
      if (loopSkill) useChatSkillsStore.getState().attachSkill(loopSkill.id);
    }
    useWorkspaceStore.getState().setRightDockTab('agent');
  };

  return (
    <div className="h-full min-h-0 overflow-y-auto bg-surface-deep/45">
      <AnimatePresence mode="wait" initial={false}>
        {isIdle ? (
          <motion.div
            key="loop-idle"
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="mx-auto flex min-h-full max-w-[668px] flex-col justify-center p-4"
          >
            <div className="apple-ring-border rounded-[21px] p-[2px] shadow-[0_14px_38px_rgba(0,0,0,0.45)]">
              <div className="space-y-3 rounded-[19px] bg-surface/98 p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
                    <RefreshCw className="h-3.5 w-3.5 text-bull-bright" />
                    <span>Autonomous Backtest Loop</span>
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                    Launch <span className="font-num text-ink">/loop</span> in AI Chat so your model designs, evolves, and OOS-validates fresh Pine strategies until winners pass — or run a parameter grid sweep on your selected script.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowManualCfg((v) => !v)}
                  className="inline-flex h-[26px] shrink-0 items-center gap-1 rounded-[5px] border border-line bg-elevated px-2.5 text-[10.5px] font-medium text-ink-secondary transition-colors hover:border-line-focus hover:text-ink cursor-pointer"
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>{showManualCfg ? 'Hide Setup' : 'Customize'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {config.criteria.map((c) => {
                  const meta = getCriterionMeta(c.id);
                  return (
                    <span key={c.id} className="rounded-[4px] border border-line bg-surface-deep px-2 py-0.5 font-num text-[10px] text-ink-secondary">
                      {meta.shortLabel} {c.op === 'gte' ? '≥' : '≤'} {formatCriterionValue(meta, c.threshold)}
                    </span>
                  );
                })}
                <span className="rounded-[4px] border border-bull/35 bg-bull/10 px-2 py-0.5 font-num text-[10px] text-bull-bright">
                  Never seen {config.oosPct}%
                </span>
                <span className="rounded-[4px] border border-line bg-surface-deep px-2 py-0.5 font-num text-[10px] text-ink-muted">
                  Target {config.targetWinners} OOS · {config.timeBudgetMin}m
                </span>
                {config.criteria.some((c) => c.id === 'mcDrawdown95Pct' || c.id === 'ftmoPassRatePct') && (
                  <span className="rounded-[4px] border border-line bg-surface-deep px-2 py-0.5 font-num text-[10px] text-ink-secondary">
                    Rule: {stressRuleName}
                  </span>
                )}
              </div>

              <AnimatePresence initial={false}>
                {showManualCfg && (
                  <motion.div
                    initial={reducedMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={reducedMotion ? { opacity: 1 } : { opacity: 0, height: 0 }}
                    transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                    className="overflow-hidden"
                  >
                    <div className="space-y-3 border-t border-line-muted pt-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div>
                          <div className="text-[10px] font-medium text-ink-muted">Target OOS Winners</div>
                          <div className="mt-1 flex gap-1">
                            {[1, 2, 3, 5].map((n) => (
                              <button key={n} type="button" onClick={() => updateConfig({ targetWinners: n })} className={config.targetWinners === n ? 'h-[24px] flex-1 rounded-[4px] border border-bull/50 bg-bull/14 font-num text-[10px] font-semibold text-bull-bright cursor-pointer' : 'h-[24px] flex-1 rounded-[4px] border border-line bg-surface-deep font-num text-[10px] text-ink-muted hover:text-ink cursor-pointer'}>
                                {n}
                              </button>
                            ))}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] font-medium text-ink-muted">Time Budget</div>
                          <div className="mt-1 flex gap-1">
                            {([15, 30, 60, 120, 240] as const).map((m) => (
                              <button key={m} type="button" onClick={() => updateConfig({ timeBudgetMin: m })} className={config.timeBudgetMin === m ? 'h-[24px] flex-1 rounded-[4px] border border-line-focus bg-elevated font-num text-[10px] font-semibold text-ink cursor-pointer' : 'h-[24px] flex-1 rounded-[4px] border border-line bg-surface-deep font-num text-[10px] text-ink-muted hover:text-ink cursor-pointer'}>
                                {m >= 60 ? `${m / 60}h` : `${m}m`}
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                      <BacktestOosSlider bars={bars} oosPct={config.oosPct} onChange={(oosPct) => updateConfig({ oosPct })} />
                      <ChatLoopCriteriaPicker criteria={config.criteria} onChange={setCriteria} />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {error && (
                <div className="flex items-center gap-2 rounded-[6px] border border-bear/45 bg-bear/12 px-2.5 py-1.5 text-[11px] text-bear-bright">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-muted pt-2.5">
                <span className="font-num text-[10px] text-ink-muted">
                  {symbol} {timeframe} · {bars.length.toLocaleString()} bars ready
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {activeScript && (
                    <button
                      type="button"
                      disabled={bars.length < 120}
                      title="Grid-search numeric inputs on your currently selected Pine script across IS & OOS (no AI)"
                      onClick={() => void startLoop({ symbol, timeframe, bars, baseConfig: backtestConfig, aiReady, optimizeScript: { name: activeScript.name, code: activeScript.code } })}
                      className="inline-flex h-[30px] items-center gap-1.5 rounded-full border border-line bg-elevated px-3.5 text-[11px] font-medium text-ink transition-colors hover:border-line-focus disabled:opacity-40 cursor-pointer"
                    >
                      <Play className="h-3 w-3 fill-current" />
                      <span className="max-w-[190px] truncate">Grid Sweep: {activeScript.name}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openChatWithLoopSkill}
                    className="inline-flex h-[30px] items-center gap-1.5 rounded-full bg-white px-4 text-[11px] font-semibold text-black shadow-[0_2px_10px_rgba(255,255,255,0.14)] transition-all hover:bg-neutral-200 active:scale-[0.98] cursor-pointer"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Start AI /loop in Chat</span>
                  </button>
                </div>
              </div>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="loop-active"
            initial={reducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="space-y-3 p-3 pb-6"
          >
            <BacktestLoopPipeline
              running={running}
              attempts={attempts}
              plannedTotal={plannedTotal}
              config={config}
              statusText={statusText}
              error={error}
              startedAtMs={startedAtMs}
              elapsedMs={elapsedMs}
              onStop={stopLoop}
              onNewLoop={resetToWizard}
            />

            {error && (
              <div className="flex items-center gap-2 rounded-[7px] border border-bear/45 bg-bear/12 px-3 py-2 text-[11px] text-bear-bright">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {(!error || winners.length > 0 || attempts.length > 0) && (
              <BacktestLoopWinners
                winners={winners}
                running={running}
                onAddToChart={(w) => addLoopWinnerToChart(w, symbol, timeframe)}
                onOpenReport={(w) => openLoopWinnerReport(w, symbol, timeframe)}
                onInspectCode={inspectLoopWinnerCode}
              />
            )}

            <BacktestLoopRunnerUps
              attempts={attempts}
              onOpenReport={(r) => openLoopWinnerReport(r, symbol, timeframe)}
              onInspectCode={inspectLoopWinnerCode}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
