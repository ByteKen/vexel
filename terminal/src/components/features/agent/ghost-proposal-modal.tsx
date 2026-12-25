import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ArrowRight, Crosshair, Eye, EyeOff, ShieldCheck, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { getSymbolSpec } from '@/constants/symbols';
import { agentClient } from '@/lib/bridge/agent-client';
import { formatMoney, formatPrice } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import { useAgentStore } from '@/stores/agent-state';
import { useWorkspaceStore } from '@/stores/workspace-state';

const MODAL_SPRING = { type: 'spring' as const, stiffness: 420, damping: 34, mass: 0.8 };

function formatSourceLabel(source: string): string {
  const s = source.trim().toLowerCase();
  if (s === 'mcp') return 'via MCP';
  if (s === 'ai-chat') return 'via AI Chat';
  if (s === 'analyst-dock') return 'via Analyst';
  return s ? `via ${source}` : 'via MCP';
}

export function GhostProposalModal() {
  const reducedMotion = useReducedMotion();
  const ghost = useAgentStore((s) => s.proposedGhost);
  const open = useAgentStore((s) => s.ghostModalOpen);
  const closeGhostModal = useAgentStore((s) => s.closeGhostModal);
  const setProposedGhost = useAgentStore((s) => s.setProposedGhost);

  const activeSymbol = useWorkspaceStore((s) => s.symbol);
  const ghostVisible = useWorkspaceStore((s) => s.ghostSetupVisible);
  const toggleGhostSetup = useWorkspaceStore((s) => s.toggleGhostSetup);
  const setSymbol = useWorkspaceStore((s) => s.setSymbol);
  const loadTicketPreset = useWorkspaceStore((s) => s.loadTicketPreset);

  const visible = Boolean(open && ghost);

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeGhostModal();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [visible, closeGhostModal]);

  if (typeof document === 'undefined') return null;

  const spec = ghost ? getSymbolSpec(ghost.symbol) : null;
  const isLong = ghost?.side === 'LONG';
  const stopPips = ghost && spec ? Math.abs(ghost.entry - ghost.sl) / spec.pipSize : 0;
  const estRiskUsd = ghost && spec ? stopPips * spec.pipValuePerLot * ghost.lots : 0;
  const sameSymbol = Boolean(ghost && ghost.symbol.toUpperCase() === activeSymbol.toUpperCase());
  const linesShownOnActiveChart = sameSymbol && ghostVisible;

  const handleLoadTicket = () => {
    if (!ghost) return;
    loadTicketPreset({
      symbol: ghost.symbol,
      side: ghost.side,
      orderType: ghost.orderType,
      entry: ghost.entry,
      sl: ghost.sl,
      tp: ghost.tp,
      lots: ghost.lots,
    });
    closeGhostModal();
  };

  const handleToggleLines = () => {
    if (!ghost) return;
    if (!sameSymbol) {
      setSymbol(ghost.symbol);
      if (!ghostVisible) toggleGhostSetup();
      return;
    }
    toggleGhostSetup();
  };

  const handleDismiss = () => {
    setProposedGhost(null);
    void agentClient.clearGhost();
  };

  return createPortal(
    <AnimatePresence>
      {visible && ghost && spec && (
        <motion.div
          key="ghost-proposal-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0.08 : 0.14 }}
          onClick={closeGhostModal}
          className="fixed inset-0 z-[65] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="ghost-proposal-modal-title"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.985 }}
            transition={reducedMotion ? { duration: 0.08 } : MODAL_SPRING}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[448px] overflow-hidden rounded-[12px] border border-line bg-elevated shadow-[0_24px_64px_rgba(0,0,0,0.78)]"
          >
            <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
              <div className="flex min-w-0 items-center gap-2">
                <Crosshair className="h-4 w-4 shrink-0 text-ink-secondary" />
                <span className="truncate text-[11px] font-medium uppercase tracking-[0.06em] text-ink-muted">
                  Ghost Setup Proposal
                </span>
                <span className="rounded-[4px] border border-line bg-surface-deep px-1.5 py-0.5 font-num text-[9.5px] text-ink-secondary">
                  {formatSourceLabel(ghost.source)}
                </span>
                {ghost.citedIds && ghost.citedIds.length > 0 && (
                  <span
                    className={cn(
                      'inline-flex items-center gap-0.5 rounded-[4px] border px-1.5 py-0.5 font-num text-[9.5px]',
                      ghost.groundingVerified
                        ? 'border-bull/45 bg-bull/14 text-bull-bright'
                        : 'border-line bg-surface-deep text-ink-muted',
                    )}
                  >
                    <ShieldCheck className="h-2.5 w-2.5" />
                    {ghost.groundingVerified ? 'GROUNDED' : 'CITED'}
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                <kbd className="rounded-[4px] border border-line bg-surface-deep px-1.5 py-0.5 font-num text-[10px] text-ink-muted">
                  Esc
                </kbd>
                <button
                  type="button"
                  aria-label="Close proposal modal"
                  onClick={closeGhostModal}
                  className="flex h-7 w-7 items-center justify-center rounded-[6px] text-ink-muted transition-colors hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="space-y-3.5 px-5 py-4">
              <div className="flex items-baseline justify-between gap-3">
                <h2
                  id="ghost-proposal-modal-title"
                  className="m-0 flex flex-wrap items-baseline gap-x-2 text-[15px] font-semibold tracking-[-0.01em] text-ink"
                >
                  <span className="font-num">{ghost.symbol}</span>
                  <span className={cn('font-num', isLong ? 'text-bull-bright' : 'text-bear-bright')}>
                    {ghost.side} {ghost.orderType}
                  </span>
                  <span className="font-num text-ink-secondary">@ {formatPrice(ghost.entry, spec.precision)}</span>
                </h2>
                <span className="shrink-0 rounded-[5px] border border-line bg-surface-deep px-2 py-0.5 font-num text-[11px] font-semibold text-ink">
                  1:{ghost.riskReward.toFixed(2)}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-[8px] border border-line bg-surface-deep px-3 py-2.5 font-num">
                <div>
                  <div className="text-[9.5px] uppercase tracking-[0.06em] text-ink-muted">Entry</div>
                  <div className="mt-0.5 text-[13px] font-medium text-ink">{formatPrice(ghost.entry, spec.precision)}</div>
                </div>
                <div>
                  <div className="text-[9.5px] uppercase tracking-[0.06em] text-ink-muted">Stop Loss</div>
                  <div className="mt-0.5 text-[13px] font-medium text-bear-bright">{formatPrice(ghost.sl, spec.precision)}</div>
                </div>
                <div>
                  <div className="text-[9.5px] uppercase tracking-[0.06em] text-ink-muted">Take Profit</div>
                  <div className="mt-0.5 text-[13px] font-medium text-bull-bright">{formatPrice(ghost.tp, spec.precision)}</div>
                </div>
              </div>

              {ghost.rationale && (
                <p className="m-0 text-[12.5px] leading-[1.52] text-ink-secondary">{ghost.rationale}</p>
              )}

              {ghost.citedIds && ghost.citedIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-1 font-num text-[10px]">
                  {ghost.citedIds.slice(0, 6).map((id) => (
                    <span key={id} className="rounded-[4px] border border-line bg-surface-deep px-1.5 py-0.5 text-ink-secondary">
                      {id}
                    </span>
                  ))}
                </div>
              )}

              <p className="m-0 font-num text-[11px] text-ink-muted">
                {ghost.lots.toFixed(2)} lots · {stopPips.toFixed(1)} pips (-{formatMoney(estRiskUsd)}) · Non-executing preview — confirm manually in Order Ticket.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-surface-deep/65 px-5 py-3">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleDismiss}
                  className="inline-flex h-[32px] items-center justify-center rounded-[7px] px-3 text-[12px] font-medium text-ink-secondary transition-colors hover:bg-bear/14 hover:text-bear-bright focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer"
                >
                  Dismiss
                </button>
                <button
                  type="button"
                  onClick={handleToggleLines}
                  className={cn(
                    'inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[7px] border px-3 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-line-focus cursor-pointer',
                    linesShownOnActiveChart
                      ? 'border-line-focus bg-hover text-ink'
                      : 'border-line bg-elevated text-ink-secondary hover:border-line-focus hover:text-ink',
                  )}
                >
                  {linesShownOnActiveChart ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  <span>{!sameSymbol ? `Show on ${ghost.symbol}` : linesShownOnActiveChart ? 'Hide Lines' : 'Show Lines'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleLoadTicket}
                className="inline-flex h-[32px] items-center justify-center gap-1.5 rounded-[7px] bg-white px-3.5 text-[12px] font-semibold text-black transition-colors hover:bg-neutral-200 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/60 cursor-pointer"
              >
                <span>Load in Ticket</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
