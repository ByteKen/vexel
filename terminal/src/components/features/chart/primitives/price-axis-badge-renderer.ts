import type { ISeriesApi } from 'lightweight-charts';

export interface PriceAxisBadgeState {
  price: number;
  priceText: string;
  countdownText: string;
  color: string;
}

const AXIS_FONT_SIZE = 12;
const TICK_LENGTH = 5;
const BORDER_SIZE = 1;
const PAD_H = (AXIS_FONT_SIZE / 12) * TICK_LENGTH;
const TEXT_X = Math.round(BORDER_SIZE + TICK_LENGTH + PAD_H);
const PRICE_ROW_H = 18;
const TIMER_ROW_H = 14;
const BOTTOM_PAD = 3;

export function priceBadgeEquals(
  a: PriceAxisBadgeState | null,
  b: PriceAxisBadgeState | null,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.price === b.price &&
    a.priceText === b.priceText &&
    a.countdownText === b.countdownText &&
    a.color === b.color
  );
}

/**
 * Draws a single seamless TradingView-style two-line pill (live price + next-candle countdown)
 * directly on lightweight-charts' right price-axis canvas (above grid ticks, below crosshair label).
 */
export function renderPriceAxisBadge(
  ctx: CanvasRenderingContext2D,
  mediaWidth: number,
  mediaHeight: number,
  series: ISeriesApi<'Candlestick'>,
  badge: PriceAxisBadgeState | null,
): void {
  if (!badge || mediaWidth < 24 || mediaHeight < 20) return;

  const rawY = series.priceToCoordinate(badge.price);
  if (rawY === null) return;
  const y = Number(rawY);
  if (!Number.isFinite(y) || y < -16 || y > mediaHeight + 16) return;

  const hasTimer = badge.countdownText.length > 0;
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  ctx.font = '500 12px "JetBrains Mono", monospace';
  const priceW = Math.ceil(ctx.measureText(badge.priceText).width);

  let timerW = 0;
  if (hasTimer) {
    ctx.font = '400 10.5px "JetBrains Mono", monospace';
    timerW = Math.ceil(ctx.measureText(badge.countdownText).width);
  }

  const contentW = Math.max(priceW, timerW);
  const pillW = Math.min(mediaWidth - 2, Math.ceil(TEXT_X + contentW + PAD_H + 1));
  const pillH = hasTimer ? PRICE_ROW_H + TIMER_ROW_H + BOTTOM_PAD : PRICE_ROW_H + 3;
  // Center the top price row vertically on the live price coordinate so the dotted line aligns cleanly
  const pillTop = Math.round(y - (hasTimer ? PRICE_ROW_H / 2 + 0.5 : pillH / 2));

  // Crisp dark cutout halo keeps the live candle pill visually separated above any underlying BUY/SL/TP label
  ctx.fillStyle = badge.color;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.82)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(0, pillTop, pillW, pillH, [0, 2, 2, 0]);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.font = '500 12px "JetBrains Mono", monospace';
  ctx.fillText(badge.priceText, TEXT_X, pillTop + (hasTimer ? PRICE_ROW_H / 2 + 1 : pillH / 2 + 0.5));

  if (hasTimer) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.font = '400 10.5px "JetBrains Mono", monospace';
    ctx.fillText(badge.countdownText, TEXT_X, pillTop + PRICE_ROW_H + TIMER_ROW_H / 2 + 0.5);
  }

  ctx.restore();
}
