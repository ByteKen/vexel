import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ShieldAlert, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { getSymbolSpec } from '@/constants/symbols';
import { formatPrice } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import { useOrderConfirmStore } from '@/stores/order-confirm-state';

/** Confirmation modal shown before live or hotkey order dispatch when "Confirm before sending order" is enabled. */
export function OrderConfirmModal() {
  const reducedMotion = useReducedMotion();
  const pending = useOrderConfirmStore((s) => s.pending);
  const confirm = useOrderConfirmStore((s) => s.confirm);
  const cancel = useOrderConfirmStore((s) => s.cancel);

  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); }
      else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); confirm(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [pending, confirm, cancel]);

  if (typeof document === 'undefined') return null;

  const spec = pending ? getSymbolSpec(pending.symbol) : null;
  const isBuy = pending?.side === 'LONG';
  const sideLabel = pending ? `${isBuy ? 'BUY' : 'SELL'} ${pending.orderType}` : '';

  return createPortal(
    <AnimatePresence>
      {pending && spec && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0 : 0.12 }}
          onClick={cancel}
          className="fixed inset-0 z-[105] flex items-center justify-center bg-black/58 p-4 backdrop-blur-[2px]"
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="order-confirm-title"
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 6 }}
            transition={{ duration: reducedMotion ? 0 : 0.14, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[360px] overflow-hidden rounded-[8px] border border-line bg-surface shadow-[0_24px_64px_rgba(0,0,0,0.9)]"
          >
            <div className="flex items-center justify-between border-b border-line bg-surface-deep px-4 py-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-ink" />
                <h2 id="order-confirm-title" className="text-[13px] font-semibold text-ink">
                  Confirm {pending.isReplay ? 'Simulated ' : ''}Order
                </h2>
              </div>
              <button type="button" aria-label="Cancel order" onClick={cancel} className="flex h-6 w-6 items-center justify-center rounded-[4px] text-ink-muted hover:bg-hover hover:text-ink cursor-pointer">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="space-y-3 px-4 py-3.5 text-[12px]">
              <div className="flex items-center justify-between rounded-[6px] border border-line bg-elevated px-3 py-2">
                <span className="font-semibold text-ink">{pending.symbol}</span>
                <span
                  className={cn(
                    'rounded-[4px] px-2 py-0.5 font-num text-[10.5px] font-semibold tracking-[0.04em]',
                    isBuy ? 'bg-buy/20 text-accent-bright border border-buy/50' : 'bg-sell/20 text-bear-bright border border-sell/50',
                  )}
                >
                  {sideLabel}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 font-num text-[11.5px]">
                <StatCell label="Volume" value={`${pending.lots.toFixed(2)} lots`} />
                <StatCell label={pending.orderType === 'MARKET' ? 'Est. Entry' : 'Trigger'} value={formatPrice(pending.entry, spec.precision)} />
                <StatCell label="Stop Loss" value={pending.sl > 0 ? formatPrice(pending.sl, spec.precision) : 'None'} tone={pending.sl > 0 ? 'bear' : 'muted'} />
                <StatCell label="Take Profit" value={pending.tp > 0 ? formatPrice(pending.tp, spec.precision) : 'None'} tone={pending.tp > 0 ? 'bull' : 'muted'} />
              </div>

              <p className="text-[10.5px] text-ink-muted">
                {pending.isReplay
                  ? 'Executes inside Bar Replay paper simulation.'
                  : pending.source === 'hotkey'
                    ? 'Triggered by instant order shortcut. Press Enter to send to MT5 or Esc to cancel.'
                    : 'Press Enter to dispatch to MetaTrader 5 or Esc to cancel.'}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-line bg-surface-deep px-4 py-2.5">
              <button
                type="button" onClick={cancel}
                className="h-[32px] rounded-[5px] border border-line bg-elevated px-3.5 text-[11.5px] font-medium text-ink-secondary hover:border-line-focus hover:text-ink cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button" autoFocus onClick={confirm}
                className={cn(
                  'h-[32px] rounded-[5px] px-4 text-[11.5px] font-semibold text-white transition-colors cursor-pointer',
                  isBuy ? 'bg-buy hover:bg-buy-hover' : 'bg-sell hover:bg-sell-hover',
                )}
              >
                Confirm {isBuy ? 'Buy' : 'Sell'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function StatCell({ label, value, tone }: { label: string; value: string; tone?: 'bull' | 'bear' | 'muted' }) {
  return (
    <div className="rounded-[5px] border border-line bg-surface-deep px-2.5 py-1.5">
      <div className="font-sans text-[9.5px] uppercase tracking-[0.06em] text-ink-muted">{label}</div>
      <div className={cn('mt-0.5 font-medium', tone === 'bull' ? 'text-bull-bright' : tone === 'bear' ? 'text-bear-bright' : tone === 'muted' ? 'text-ink-muted' : 'text-ink')}>
        {value}
      </div>
    </div>
  );
}
