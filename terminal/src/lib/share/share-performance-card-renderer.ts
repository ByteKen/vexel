import { formatMoney, formatSignedMoney, formatSignedPct } from '@/lib/risk/risk-utils';
import {
  drawGradientSparklinePanel,
  drawMonthlyCalendarPanel,
} from './share-calendar-grid-renderer';
import {
  createHiDpiCanvas,
  drawBentoStatTile,
  drawRoundedRectPath,
  drawShareCardBackdrop,
  drawShareCardFooter,
  drawTaviCardHeader,
  SHARE_CARD_H,
  SHARE_CARD_W,
} from './share-card-primitives';
import type { EquityCurvePoint, MonthCalendarData } from '@/lib/history/performance-calendar-utils';
import type { SharePrivacyMode } from '@/stores/share-state';

const FULL_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export interface MonthlyPerformanceCardOptions {
  calendar: MonthCalendarData;
  equityCurve: readonly EquityCurvePoint[];
  accountBalance: number;
  privacyMode: SharePrivacyMode;
  symbolFilter: string;
  logoImg: HTMLImageElement | null;
}

/** Paints Tavi's 1200×675 HiDPI Monthly Performance Card directly onto a target canvas (~2ms, zero PNG encode). */
export function paintCalendarPerformanceCard(
  canvas: HTMLCanvasElement,
  opts: MonthlyPerformanceCardOptions,
): boolean {
  const { calendar, equityCurve, accountBalance, privacyMode, symbolFilter, logoImg } = opts;
  if (canvas.width !== SHARE_CARD_W) canvas.width = SHARE_CARD_W;
  if (canvas.height !== SHARE_CARD_H) canvas.height = SHARE_CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  const w = SHARE_CARD_W;
  const h = SHARE_CARD_H;
  const s = calendar.monthSummary;
  const tone = s.netPnl > 0.004 ? 'bull' : s.netPnl < -0.004 ? 'bear' : 'neutral';
  const heroColor = tone === 'bull' ? '#14d4b0' : tone === 'bear' ? '#f5505e' : '#e4e4e7';
  const monthLabel = `${FULL_MONTHS[calendar.monthIndex]} ${calendar.year}`;
  const headerPill = symbolFilter === 'ALL' ? monthLabel.toUpperCase() : `${symbolFilter} · ${monthLabel.toUpperCase()}`;

  drawShareCardBackdrop(ctx, w, h, tone, logoImg);
  drawTaviCardHeader(ctx, w, 'Monthly Performance', headerPill, logoImg);

  const lx = 52;
  const lw = 472;
  const heroY = 106;
  const heroH = 152;
  drawRoundedRectPath(ctx, lx, heroY, lw, heroH, 14);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.032)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.085)';
  ctx.lineWidth = 1;
  ctx.stroke();

  const retPct = accountBalance > 0 ? (s.netPnl / accountBalance) * 100 : null;
  const heroValue = privacyMode === 'full'
    ? formatSignedMoney(s.netPnl)
    : retPct !== null
      ? formatSignedPct(retPct)
      : `${s.winRatePct.toFixed(1)}% WR`;

  ctx.fillStyle = '#71717a';
  ctx.font = '600 11px Inter, -apple-system, sans-serif';
  ctx.textBaseline = 'top';
  ctx.fillText(privacyMode === 'full' ? 'NET MONTHLY P&L' : 'MONTHLY RETURN', lx + 20, heroY + 16);

  const badgeText = privacyMode === 'full' && retPct !== null
    ? formatSignedPct(retPct)
    : `${s.totalTrades} ${s.totalTrades === 1 ? 'TRADE' : 'TRADES'}`;
  ctx.font = '600 11px "JetBrains Mono", monospace';
  const bw = ctx.measureText(badgeText).width + 18;
  drawRoundedRectPath(ctx, lx + lw - 20 - bw, heroY + 13, bw, 22, 6);
  ctx.fillStyle = tone === 'bull' ? 'rgba(15, 179, 151, 0.14)' : tone === 'bear' ? 'rgba(242, 54, 69, 0.14)' : 'rgba(255, 255, 255, 0.06)';
  ctx.fill();
  ctx.strokeStyle = tone === 'bull' ? 'rgba(20, 212, 176, 0.35)' : tone === 'bear' ? 'rgba(245, 80, 94, 0.35)' : 'rgba(255, 255, 255, 0.12)';
  ctx.stroke();
  ctx.fillStyle = heroColor;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, lx + lw - 20 - 9, heroY + 24.5);
  ctx.textAlign = 'left';

  ctx.save();
  ctx.fillStyle = heroColor;
  ctx.font = '700 54px "JetBrains Mono", monospace';
  ctx.textBaseline = 'top';
  ctx.shadowColor = tone === 'bull' ? 'rgba(15, 179, 151, 0.22)' : tone === 'bear' ? 'rgba(242, 54, 69, 0.22)' : 'transparent';
  ctx.shadowBlur = 18;
  ctx.fillText(heroValue, lx + 18, heroY + 38);
  ctx.restore();

  const grossTot = s.grossProfit + s.grossLoss;
  const winShare = grossTot > 0 ? Math.min(1, Math.max(0, s.grossProfit / grossTot)) : 0.5;
  const barX = lx + 20;
  const barY = heroY + 112;
  const barW = lw - 40;
  drawRoundedRectPath(ctx, barX, barY, barW, 5, 2.5);
  ctx.fillStyle = grossTot > 0 ? 'rgba(242, 54, 69, 0.5)' : 'rgba(255, 255, 255, 0.08)';
  ctx.fill();
  if (grossTot > 0 && winShare > 0) {
    drawRoundedRectPath(ctx, barX, barY, Math.max(4, barW * winShare), 5, 2.5);
    ctx.fillStyle = '#14d4b0';
    ctx.fill();
  }

  ctx.font = '500 11px "JetBrains Mono", monospace';
  ctx.textBaseline = 'top';
  if (privacyMode === 'full') {
    ctx.fillStyle = '#14d4b0';
    ctx.fillText(`+${formatMoney(s.grossProfit)}`, barX, barY + 11);
    ctx.fillStyle = '#f5505e';
    ctx.textAlign = 'right';
    ctx.fillText(`-${formatMoney(s.grossLoss)}`, barX + barW, barY + 11);
    ctx.textAlign = 'left';
  } else {
    ctx.fillStyle = '#14d4b0';
    ctx.fillText(`${s.wins} Wins`, barX, barY + 11);
    ctx.fillStyle = '#f5505e';
    ctx.textAlign = 'right';
    ctx.fillText(`${s.losses} Losses`, barX + barW, barY + 11);
    ctx.textAlign = 'left';
  }

  const pfLabel = s.profitFactor === null ? '∞' : s.profitFactor.toFixed(2);
  const greenDayPct = s.tradingDays > 0 ? (s.winDays / s.tradingDays) * 100 : 0;
  const kw = 230;
  const kh = 88;
  const kg = 12;
  const kpiY = heroY + heroH + 12;

  drawBentoStatTile(
    ctx, lx, kpiY, kw, kh,
    'Win Rate', `${s.winRatePct.toFixed(1)}%`, `${s.wins}W · ${s.losses}L${s.breakeven > 0 ? ` · ${s.breakeven}BE` : ''}`,
    s.winRatePct >= 50 ? '#14d4b0' : '#fafafa', s.winRatePct, '#14d4b0',
  );
  drawBentoStatTile(
    ctx, lx + kw + kg, kpiY, kw, kh,
    'Profit Factor', pfLabel,
    s.avgLoss > 0 ? `Payoff ${(s.avgWin / s.avgLoss).toFixed(2)}×` : `${s.totalTrades} closed deals`,
    s.profitFactor !== null && s.profitFactor >= 1.5 ? '#14d4b0' : '#fafafa',
  );
  drawBentoStatTile(
    ctx, lx, kpiY + kh + kg, kw, kh,
    'Green Days', `${s.winDays} / ${s.tradingDays}`, `${Math.round(greenDayPct)}% profitable days`,
    greenDayPct >= 50 && s.tradingDays > 0 ? '#14d4b0' : '#fafafa', greenDayPct, '#14d4b0',
  );
  drawBentoStatTile(
    ctx, lx + kw + kg, kpiY + kh + kg, kw, kh,
    'Streaks', `+${s.maxWinStreak}W / -${s.maxLossStreak}L`, `${s.tradingDays} active sessions`,
  );

  const spY = kpiY + (kh + kg) * 2;
  const spH = 584 - spY;
  drawGradientSparklinePanel(
    ctx, lx, spY, lw, spH,
    equityCurve.map((p) => p.cumPnl),
    heroColor,
    'CUMULATIVE EQUITY CURVE',
    equityCurve.length > 0 ? `${equityCurve.length} deals` : '',
  );

  drawMonthlyCalendarPanel(ctx, 544, 106, 604, 478, calendar, accountBalance, privacyMode, monthLabel);

  drawShareCardFooter(
    ctx, w, h,
    'TAVI · Local-First MT5 Workstation',
    privacyMode === 'full' ? 'Verified Local Deal Ledger' : 'Privacy Mode · Dollar Amounts Hidden',
  );

  return true;
}

/** Renders Tavi's Monthly Performance Card offscreen and encodes as a PNG data URL. */
export function renderCalendarPerformanceCardPng(opts: MonthlyPerformanceCardOptions): string | null {
  const created = createHiDpiCanvas(SHARE_CARD_W, SHARE_CARD_H);
  if (!created) return null;
  return paintCalendarPerformanceCard(created.canvas, opts) ? created.canvas.toDataURL('image/png') : null;
}
