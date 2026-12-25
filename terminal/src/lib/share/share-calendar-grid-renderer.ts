import { formatCompactSignedMoney } from '@/lib/history/performance-calendar-utils';
import { drawRoundedRectPath } from './share-card-primitives';
import type { MonthCalendarData } from '@/lib/history/performance-calendar-utils';
import type { SharePrivacyMode } from '@/stores/share-state';

const DAY_HEADERS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

export function drawGradientSparklinePanel(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number,
  values: readonly number[], stroke: string, label: string, rightLabel: string,
): void {
  drawRoundedRectPath(ctx, x, y, w, h, 12);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.03)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#71717a';
  ctx.font = '600 10.5px Inter, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(label, x + 16, y + 12);

  if (rightLabel) {
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '500 10.5px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(rightLabel, x + w - 16, y + 12);
    ctx.textAlign = 'left';
  }

  if (values.length < 2) {
    ctx.fillStyle = '#52525b';
    ctx.font = '500 11px Inter, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('No closed trades in this month yet', x + w / 2, y + h * 0.62);
    ctx.textAlign = 'left';
    return;
  }

  let lo = 0; let hi = 0;
  for (const v of values) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = Math.max(1, hi - lo);
  const px = x + 16; const pw = w - 32; const py = y + 34; const ph = h - 46;
  const toX = (i: number) => px + (i / (values.length - 1)) * pw;
  const toY = (v: number) => py + (1 - (v - lo) / span) * ph;
  const zeroY = toY(0);

  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.beginPath(); ctx.moveTo(px, zeroY); ctx.lineTo(px + pw, zeroY); ctx.stroke();
  ctx.restore();

  const grad = ctx.createLinearGradient(0, py, 0, py + ph);
  grad.addColorStop(0, stroke === '#14d4b0' ? 'rgba(20, 212, 176, 0.26)' : stroke === '#f5505e' ? 'rgba(245, 80, 94, 0.24)' : 'rgba(228,228,231,0.14)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.beginPath();
  values.forEach((v, i) => { if (i === 0) ctx.moveTo(toX(i), toY(v)); else ctx.lineTo(toX(i), toY(v)); });
  ctx.lineTo(px + pw, zeroY); ctx.lineTo(px, zeroY); ctx.closePath();
  ctx.fillStyle = grad; ctx.fill();

  ctx.beginPath();
  values.forEach((v, i) => { if (i === 0) ctx.moveTo(toX(i), toY(v)); else ctx.lineTo(toX(i), toY(v)); });
  ctx.strokeStyle = stroke; ctx.lineWidth = 2.4; ctx.stroke();

  const lastX = toX(values.length - 1);
  const lastY = toY(values[values.length - 1]);
  ctx.save();
  ctx.shadowColor = stroke;
  ctx.shadowBlur = 10;
  ctx.fillStyle = stroke;
  ctx.beginPath(); ctx.arc(lastX, lastY, 4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export function drawMonthlyCalendarPanel(
  ctx: CanvasRenderingContext2D,
  gx: number, gy: number, gw: number, gh: number,
  calendar: MonthCalendarData,
  accountBalance: number,
  privacyMode: SharePrivacyMode,
  monthLabel: string,
): void {
  drawRoundedRectPath(ctx, gx, gy, gw, gh, 16);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.085)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#e4e4e7';
  ctx.font = '600 13px Inter, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(monthLabel, gx + 22, gy + 24);

  ctx.font = '500 10.5px "JetBrains Mono", monospace';
  ctx.fillStyle = '#14d4b0';
  ctx.beginPath(); ctx.arc(gx + gw - 122, gy + 24, 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#a1a1aa';
  ctx.fillText('Win', gx + gw - 113, gy + 24.5);

  ctx.fillStyle = '#f5505e';
  ctx.beginPath(); ctx.arc(gx + gw - 66, gy + 24, 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#a1a1aa';
  ctx.fillText('Loss', gx + gw - 57, gy + 24.5);

  const pad = 20;
  const colGap = 7;
  const colW = (gw - pad * 2 - colGap * 6) / 7;
  ctx.font = '600 10px "JetBrains Mono", monospace';
  ctx.fillStyle = '#71717a';
  ctx.textAlign = 'center';
  for (let c = 0; c < 7; c += 1) {
    ctx.fillText(DAY_HEADERS[c], gx + pad + c * (colW + colGap) + colW / 2, gy + 52);
  }

  const weeks = calendar.weeks.slice(0, 6);
  const rowGap = 7;
  const gridTop = gy + 66;
  const rowH = Math.min(64, (gh - 86 - Math.max(0, weeks.length - 1) * rowGap) / Math.max(1, weeks.length));

  weeks.forEach((wk, r) => {
    wk.days.forEach((day, c) => {
      const cx = gx + pad + c * (colW + colGap);
      const cy = gridTop + r * (rowH + rowGap);
      drawRoundedRectPath(ctx, cx, cy, colW, rowH, 9);

      if (!day.inMonth) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.012)';
        ctx.fill();
        return;
      }

      if (day.tradeCount === 0) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.028)';
        ctx.fill();
        ctx.strokeStyle = day.isToday ? 'rgba(255, 255, 255, 0.28)' : 'rgba(255, 255, 255, 0.05)';
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        const win = day.netPnl >= 0;
        const alpha = 0.14 + day.intensity * 0.24;
        ctx.fillStyle = win ? `rgba(15, 179, 151, ${alpha.toFixed(2)})` : `rgba(242, 54, 69, ${alpha.toFixed(2)})`;
        ctx.fill();
        ctx.strokeStyle = day.isToday
          ? 'rgba(255, 255, 255, 0.48)'
          : win ? 'rgba(20, 212, 176, 0.36)' : 'rgba(245, 80, 94, 0.36)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.fillStyle = day.tradeCount > 0 ? '#fafafa' : '#71717a';
      ctx.font = '600 10.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(String(day.dayOfMonth), cx + 8, cy + 7);

      if (day.tradeCount > 0) {
        ctx.fillStyle = '#a1a1aa';
        ctx.font = '500 9px "JetBrains Mono", monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${day.tradeCount}T`, cx + colW - 7, cy + 8);

        const dayPct = accountBalance > 0 ? (day.netPnl / accountBalance) * 100 : null;
        const valText = privacyMode === 'full'
          ? formatCompactSignedMoney(day.netPnl)
          : dayPct !== null
            ? `${dayPct >= 0 ? '+' : ''}${dayPct.toFixed(1)}%`
            : `${Math.round(day.winRatePct)}%`;

        ctx.fillStyle = day.netPnl >= 0 ? '#14d4b0' : '#f5505e';
        ctx.font = '700 11.5px "JetBrains Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'bottom';
        ctx.fillText(valText.slice(0, 9), cx + 8, cy + rowH - 7);
      }
    });
  });
}
