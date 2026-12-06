import { AnimatePresence, motion } from 'motion/react';
import { BellRing, X } from 'lucide-react';
import { conditionLabel } from '@/lib/alerts/alert-utils';
import { formatPrice } from '@/lib/risk/risk-utils';
import { useAlertStore } from '@/stores/alert-state';
import { useWorkspaceStore } from '@/stores/workspace-state';

export function AlertToastStack() {
  const toasts = useAlertStore((s) => s.toasts);
  const dismissToast = useAlertStore((s) => s.dismissToast);
  const setSymbol = useWorkspaceStore((s) => s.setSymbol);

  return (
    <div className="pointer-events-none fixed right-4 top-[56px] z-[90] flex w-[320px] flex-col gap-2">
      <AnimatePresence>
        {toasts.map(({ id, log }) => (
          <motion.div
            key={id}
            initial={{ opacity: 0, x: 18, scale: 0.97 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 18, scale: 0.96 }}
            transition={{ duration: 0.16 }}
            className="pointer-events-auto flex items-start gap-2.5 rounded-[7px] border border-[#e5b84b]/55 bg-[#0d0d0d]/96 px-3.5 py-2.5 shadow-[0_14px_40px_rgba(0,0,0,0.92)] backdrop-blur-md"
          >
            <BellRing className="mt-0.5 h-4 w-4 shrink-0 text-[#e5b84b]" />
            <button
              type="button"
              onClick={() => { setSymbol(log.symbol); dismissToast(id); }}
              className="min-w-0 flex-1 text-left cursor-pointer"
            >
              <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-white">
                <span>{log.name || `${log.symbol} Alert`}</span>
              </div>
              <p className="mt-0.5 font-num text-[10.5px] text-ink-secondary">
                {conditionLabel(log.condition)} {formatPrice(log.targetPrice, log.precision)} · now{' '}
                <span className="text-[#e5b84b]">{formatPrice(log.triggeredPrice, log.precision)}</span>
              </p>
              {log.message && (
                <p className="mt-0.5 truncate text-[10px] text-ink-muted">{log.message}</p>
              )}
            </button>
            <button
              type="button"
              aria-label="Dismiss alert"
              onClick={() => dismissToast(id)}
              className="text-ink-muted hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
