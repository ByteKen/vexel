import { Clock, Zap } from 'lucide-react';
import { motion } from 'motion/react';
import { formatMoney, formatPrice } from '@/lib/risk/risk-utils';
import { cn } from '@/lib/utils';
import type { OrderSide, OrderType, SymbolSpec } from '@/lib/market/market.types';
import type { SideValidation } from '@/lib/risk/order-ticket-utils';

interface ProtectionInputsViewProps {
  spec: SymbolSpec;
  orderType: OrderType;
  lots: number;
  slEnabled: boolean;
  tpEnabled: boolean;
  slInput: string;
  tpInput: string;
  stopPips: number;
  targetPips: number;
  riskUsd: number;
  rewardUsd: number;
  riskRewardRatio: number;
  buyCheck: SideValidation;
  sellCheck: SideValidation;
  preferredSide: OrderSide | null;
  confirmSide: OrderSide | null;
  submitting: boolean;
  buyPriceRef: React.RefObject<HTMLSpanElement | null>;
  sellPriceRef: React.RefObject<HTMLSpanElement | null>;
  onToggleSl: () => void;
  onToggleTp: () => void;
  onSlChange: (val: string) => void;
  onTpChange: (val: string) => void;
  onSubmit: (side: OrderSide) => void;
}

export function ProtectionInputsView({
  spec, orderType, lots, slEnabled, tpEnabled, slInput, tpInput,
  stopPips, targetPips, riskUsd, rewardUsd, riskRewardRatio,
  buyCheck, sellCheck, preferredSide, confirmSide, submitting,
  buyPriceRef, sellPriceRef, onToggleSl, onToggleTp, onSlChange, onTpChange, onSubmit,
}: ProtectionInputsViewProps) {
  const showRr = slEnabled && tpEnabled && stopPips > 0 && targetPips > 0;
  const total = stopPips + targetPips;
  const riskBarPct = total > 0 ? Math.min(78, Math.max(12, (stopPips / total) * 100)) : 28;
  const isMarket = orderType === 'MARKET';

  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <ProtectionToggleBox
          label="Stop Loss" tone="bear" enabled={slEnabled} value={slInput} step={spec.pipSize}
          summary={slInput.trim() ? `-${stopPips.toFixed(0)}p · -${formatMoney(riskUsd)}` : 'Enter SL'}
          onToggle={onToggleSl} onChange={onSlChange}
        />
        <ProtectionToggleBox
          label="Take Profit" tone="bull" enabled={tpEnabled} value={tpInput} step={spec.pipSize}
          summary={tpInput.trim() ? `+${targetPips.toFixed(0)}p · +${formatMoney(rewardUsd)}` : 'Enter TP'}
          onToggle={onToggleTp} onChange={onTpChange}
        />
      </div>

      {showRr && (
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-[0.08em]">
            <span className="text-ink-muted">Risk : Reward</span>
            <span className="font-num text-ink">R:R 1 : {riskRewardRatio.toFixed(2)}</span>
          </div>
          <div className="flex h-[4px] w-full overflow-hidden rounded-full bg-surface-deep">
            <div className="h-full bg-bear/85 transition-[width] duration-150" style={{ width: `${riskBarPct}%` }} />
            <div className="h-full flex-1 bg-bull/90" />
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1.5 pt-0.5">
        {isMarket ? (
          <>
            <MarketCtaButton
              side="LONG"
              priceRef={buyPriceRef}
              disabled={submitting || !buyCheck.valid}
              confirming={confirmSide === 'LONG'}
              onClick={() => onSubmit('LONG')}
            />
            <MarketCtaButton
              side="SHORT"
              priceRef={sellPriceRef}
              disabled={submitting || !sellCheck.valid}
              confirming={confirmSide === 'SHORT'}
              onClick={() => onSubmit('SHORT')}
            />
          </>
        ) : (
          <>
            <PendingCtaButton
              side="LONG"
              orderType={orderType}
              lots={lots}
              spec={spec}
              check={buyCheck}
              highlighted={preferredSide === 'LONG'}
              confirming={confirmSide === 'LONG'}
              disabled={submitting || !buyCheck.valid}
              onClick={() => onSubmit('LONG')}
            />
            <PendingCtaButton
              side="SHORT"
              orderType={orderType}
              lots={lots}
              spec={spec}
              check={sellCheck}
              highlighted={preferredSide === 'SHORT'}
              confirming={confirmSide === 'SHORT'}
              disabled={submitting || !sellCheck.valid}
              onClick={() => onSubmit('SHORT')}
            />
          </>
        )}
      </div>
    </>
  );
}

function MarketCtaButton({
  side, priceRef, disabled, confirming, onClick,
}: {
  side: OrderSide; priceRef: React.RefObject<HTMLSpanElement | null>;
  disabled: boolean; confirming: boolean; onClick: () => void;
}) {
  const isBuy = side === 'LONG';
  return (
    <motion.button
      type="button"
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.985 }}
      onClick={onClick}
      className={cn(
        'flex h-[38px] w-full items-center justify-between rounded-[4px] border px-3 text-white transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer',
        isBuy
          ? 'border-accent-bright/35 bg-buy shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-buy-hover'
          : 'border-bear-bright/35 bg-sell shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] hover:bg-sell-hover',
        confirming && 'ring-1 ring-white',
      )}
    >
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.04em]">
        <Zap className="h-3 w-3 opacity-85" />
        {confirming ? `CONFIRM ${isBuy ? 'BUY' : 'SELL'} MARKET` : `${isBuy ? 'BUY' : 'SELL'} MARKET`}
      </span>
      <div className="flex items-center gap-2">
        <span ref={priceRef} className="font-num text-[11.5px] font-semibold">—</span>
        <kbd className="rounded-[3px] bg-white/15 px-1 py-0.5 font-num text-[9px] text-white/90">
          {isBuy ? '⇧B' : '⇧S'}
        </kbd>
      </div>
    </motion.button>
  );
}

function PendingCtaButton({
  side, orderType, lots, spec, check, highlighted, confirming, disabled, onClick,
}: {
  side: OrderSide; orderType: Exclude<OrderType, 'MARKET'>; lots: number; spec: SymbolSpec;
  check: SideValidation; highlighted: boolean; confirming: boolean; disabled: boolean; onClick: () => void;
}) {
  const isBuy = side === 'LONG';
  const actionLabel = `${isBuy ? 'BUY' : 'SELL'} ${orderType}`;

  if (!check.valid) {
    return (
      <button
        type="button"
        disabled
        title={check.reason ?? undefined}
        className="flex h-[32px] w-full items-center justify-between gap-2 rounded-[4px] border border-line bg-surface-deep px-3 text-ink-muted opacity-65 cursor-not-allowed"
      >
        <span className="text-[10px] font-semibold tracking-[0.04em]">{actionLabel}</span>
        <span className="truncate font-num text-[9.5px]">{check.reason}</span>
      </button>
    );
  }

  return (
    <motion.button
      type="button"
      disabled={disabled}
      whileTap={disabled ? undefined : { scale: 0.985 }}
      onClick={onClick}
      className={cn(
        'flex w-full flex-col gap-0.5 rounded-[4px] border px-3 py-2 text-white transition-colors disabled:opacity-50 cursor-pointer',
        isBuy
          ? 'border-accent-bright/45 bg-buy shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] hover:bg-buy-hover'
          : 'border-bear-bright/45 bg-sell shadow-[inset_0_1px_0_rgba(255,255,255,0.14)] hover:bg-sell-hover',
        (highlighted || confirming) && 'ring-1 ring-white',
      )}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.04em]">
          <Clock className="h-3 w-3 opacity-90" />
          {confirming ? `CONFIRM ${actionLabel}` : `PLACE ${actionLabel}`}
        </span>
        <span className="font-num text-[11.5px] font-semibold">
          @ {formatPrice(check.triggerPrice, spec.precision)}
        </span>
      </div>
      <div className="flex w-full items-center justify-between font-num text-[9.5px] text-white/80">
        <span>{check.distanceLabel ?? 'Pending order'}</span>
        <span>{lots.toFixed(2)} lots · PENDING</span>
      </div>
    </motion.button>
  );
}

function ProtectionToggleBox({
  label, tone, enabled, value, step, summary, onToggle, onChange,
}: {
  label: string; tone: 'bear' | 'bull'; enabled: boolean; value: string; step: number;
  summary: string; onToggle: () => void; onChange: (val: string) => void;
}) {
  const isBear = tone === 'bear';
  return (
    <div className="flex flex-col gap-1">
      <button type="button" role="switch" aria-checked={enabled} onClick={onToggle} className="flex items-center justify-between text-[9.5px] font-semibold uppercase tracking-[0.08em] cursor-pointer">
        <span className={enabled ? (isBear ? 'text-bear-bright' : 'text-bull-bright') : 'text-ink-muted hover:text-ink-secondary'}>{label}</span>
        <span className={cn('relative h-[13px] w-[22px] rounded-full transition-colors', enabled ? (isBear ? 'bg-bear' : 'bg-bull') : 'bg-[#2a2a2a]')}>
          <span className={cn('absolute top-[2px] h-[9px] w-[9px] rounded-full transition-all', enabled ? 'left-[11px] bg-white' : 'left-[2px] bg-[#787878]')} />
        </span>
      </button>
      {enabled ? (
        <div className={cn('rounded-[4px] border bg-elevated px-2 py-1.5', isBear ? 'border-bear/45 focus-within:border-bear' : 'border-bull/45 focus-within:border-bull')}>
          <input type="number" step={step} value={value} onChange={(e) => onChange(e.target.value)} className={cn('w-full bg-transparent font-num text-[11.5px] font-medium outline-none', isBear ? 'text-bear-bright' : 'text-bull-bright')} />
          <div className="mt-0.5 truncate font-num text-[9.5px] text-ink-muted">{summary}</div>
        </div>
      ) : (
        <button type="button" onClick={onToggle} className={cn('flex h-[46px] flex-col items-start justify-center rounded-[4px] border border-dashed border-line bg-surface-deep px-2 text-left transition-colors cursor-pointer', isBear ? 'hover:border-bear/50' : 'hover:border-bull/50')}>
          <span className="font-num text-[10.5px] text-ink-muted">None</span>
          <span className="text-[8.5px] text-[#525252]">Optional · drag on chart</span>
        </button>
      )}
    </div>
  );
}
